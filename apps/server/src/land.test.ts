import { readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { liveSteps } from '@periphera/core';
import { LandError } from './land.js';
import { makeFixture } from './test-fixtures.js';
import { git } from './workspace.js';

const spawn = { do: 'spawn', agent: 'a1', name: 'Tester', model: 'mock', color: 'agent-1' };

describe('land: the only way out of the sandbox', () => {
  let fx: ReturnType<typeof makeFixture>;
  let taskId: string;
  let repo: string;
  let baseRef: string;

  beforeEach(async () => {
    fx = makeFixture();
    fx.writeScript('edit', [
      { script: 'edit', title: 'Edit the form' },
      spawn,
      { do: 'write', agent: 'a1', path: 'src/form.ts', replace: { find: 'form = {}', with: 'form = { a: 1 }' }, intent: 'Set a' },
      { do: 'write', agent: 'a1', path: 'docs/notes.md', content: '# Notes\n', intent: 'Add notes' },
      { do: 'finish', agent: 'a1' },
    ]);
    taskId = (await fx.orchestrator.startScenario('edit')).tasks[0]!.taskId;
    await fx.orchestrator.idle();
    repo = fx.orchestrator.history.paths(taskId).repo;
    baseRef = fx.projection.state.tasks[taskId]!.baseRef;
  });
  afterEach(() => fx.cleanup());

  it('suggests a fresh branch named after the task', async () => {
    expect(await fx.orchestrator.landing.branches(taskId)).toEqual({ branches: ['main'], suggested: 'periphera/edit-the-form' });
  });

  it('into a new branch: one commit on top of the baseline, and main stays where it was', async () => {
    const r = await fx.orchestrator.landing.land(taskId, 'periphera/edit-the-form', true);
    expect(r.status).toBe('applied');
    if (r.status !== 'applied') return;
    expect(await git(repo, 'rev-parse', 'periphera/edit-the-form')).toBe(r.commit);
    expect(await git(repo, 'rev-parse', `${r.commit}^`)).toBe(baseRef);
    expect(await git(repo, 'show', `${r.commit}:src/form.ts`)).toBe('export const form = { a: 1 };');
    expect(await git(repo, 'log', '-1', '--format=%B', r.commit)).toContain('Landed from Periphera: 2 steps');
    expect(await git(repo, 'rev-parse', 'main')).toBe(baseRef);
    expect(fx.log.since(0).slice(-2).map((e) => e.type)).toEqual(['land.requested', 'land.applied']);
    expect(fx.projection.state.lands[r.landId]).toMatchObject({ status: 'applied', newBranch: true });
    // A second branch suggestion avoids the name now taken.
    expect((await fx.orchestrator.landing.branches(taskId)).suggested).toBe('periphera/edit-the-form-2');
  });

  it('into main, which is checked out in the repo: the files there follow, and nothing is left dirty', async () => {
    const r = await fx.orchestrator.landing.land(taskId, 'main', false);
    expect(r.status).toBe('applied');
    expect(readFileSync(path.join(repo, 'src', 'form.ts'), 'utf8')).toBe('export const form = { a: 1 };\n');
    expect(readFileSync(path.join(repo, 'docs', 'notes.md'), 'utf8')).toBe('# Notes\n');
    expect(await git(repo, 'status', '--porcelain')).toBe('');
  });

  it('refuses when the branch already has a conflicting change, and names the file', async () => {
    writeFileSync(path.join(repo, 'src', 'form.ts'), 'export const form = { b: 2 };\n');
    await git(repo, 'commit', '-q', '-am', 'Someone else changed the form');
    const before = await git(repo, 'rev-parse', 'main');
    const r = await fx.orchestrator.landing.land(taskId, 'main', false);
    expect(r).toMatchObject({ status: 'refused', files: ['src/form.ts'] });
    expect(await git(repo, 'rev-parse', 'main')).toBe(before);
    expect(fx.log.since(0).at(-1)!.type).toBe('land.refused');
  });

  it('merges cleanly when the branch moved elsewhere', async () => {
    writeFileSync(path.join(repo, 'README.md'), '# Demo, edited elsewhere\n');
    await git(repo, 'commit', '-q', '-am', 'Edit the readme');
    const r = await fx.orchestrator.landing.land(taskId, 'main', false);
    expect(r.status).toBe('applied');
    expect(readFileSync(path.join(repo, 'README.md'), 'utf8')).toBe('# Demo, edited elsewhere\n');
    expect(readFileSync(path.join(repo, 'src', 'form.ts'), 'utf8')).toBe('export const form = { a: 1 };\n');
  });

  it('has nothing to land once every step is taken back', async () => {
    const steps = liveSteps(fx.projection.state, taskId);
    for (const s of [...steps].reverse()) await fx.orchestrator.undo.revert(taskId, 'step', s.id, [s.id]);
    const r = await fx.orchestrator.landing.land(taskId, 'periphera/empty', true);
    expect(r).toMatchObject({ status: 'refused' });
    expect(await git(repo, 'branch', '--list', 'periphera/empty')).toBe('');
  });

  it.each([
    ['bad name', true],
    ['-x', true],
    ['refs/heads/../x', true],
    ['main', true], // exists already, so it can't be "new"
    ['nope', false], // doesn't exist, so it can't be "existing"
  ])('refuses the branch %s (new: %s) before logging anything', async (branch, newBranch) => {
    const count = fx.log.since(0).length;
    await expect(fx.orchestrator.landing.land(taskId, branch, newBranch)).rejects.toBeInstanceOf(LandError);
    expect(fx.log.since(0).length).toBe(count);
  });
});
