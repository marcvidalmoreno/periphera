import { readFileSync } from 'node:fs';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { checkpointsOf } from '@periphera/core';
import { makeFixture } from './test-fixtures.js';
import { git } from './workspace.js';

const spawn = { do: 'spawn', agent: 'a1', name: 'Tester', model: 'mock', color: 'agent-1' };
const write = (p: string, append: string, intent: string) => ({ do: 'write', agent: 'a1', path: p, append, intent });

describe('checkpoints on hidden refs', () => {
  let fx: ReturnType<typeof makeFixture>;
  beforeEach(() => {
    fx = makeFixture();
    fx.writeScript('three', [
      { script: 'three', title: 'Three writes' },
      spawn,
      { do: 'plan', agent: 'a1', steps: ['Edit the form', 'Add docs'] },
      write('src/form.ts', 'export const a = 1;\n', 'Add a'),
      write('src/form.ts', 'export const b = a;\n', 'Add b'),
      { do: 'tick', agent: 'a1', step: 1 },
      write('docs/new.md', '# New\n', 'Add docs'),
      { do: 'finish', agent: 'a1' },
    ]);
  });
  afterEach(() => fx.cleanup());

  async function runIt() {
    const { tasks } = await fx.orchestrator.startScenario('three');
    await fx.orchestrator.idle();
    const taskId = tasks[0]!.taskId;
    const task = fx.projection.state.tasks[taskId]!;
    return { taskId, task, worktree: path.join(fx.root, task.worktreePath) };
  }

  it('makes a baseline, then one checkpoint per write, numbered in order', async () => {
    const { taskId, task } = await runIt();
    const cps = checkpointsOf(fx.projection.state, taskId);
    expect(cps.map((c) => [c.n, c.kind, c.step, c.label])).toEqual([
      [0, 'baseline', undefined, 'As the agent found it'],
      [1, 'write', 1, 'Add a'],
      [2, 'write', 2, 'Add b'],
      [3, 'write', 3, 'Add docs'],
    ]);
    expect(cps[0]!.commit).toBe(task.baseRef);
    expect(cps.map((c) => c.ref)).toEqual([0, 1, 2, 3].map((n) => `refs/handshake/${taskId}/${n}`));
    // The plan step that was open at the time of each write.
    expect(cps.map((c) => c.stepId?.replace(/^.*-/, ''))).toEqual([undefined, 's1', 's1', 's2']);
  });

  it('records the write first, then its checkpoint', async () => {
    await runIt();
    const types = fx.log.since(0).map((e) => e.type).filter((t) => t === 'file.written' || t === 'checkpoint.created');
    expect(types).toEqual(['checkpoint.created', 'file.written', 'checkpoint.created', 'file.written', 'checkpoint.created', 'file.written', 'checkpoint.created']);
  });

  it('each checkpoint is a commit whose parent is the previous one, holding exactly that state', async () => {
    const { taskId, worktree } = await runIt();
    const cps = checkpointsOf(fx.projection.state, taskId);
    for (const cp of cps.slice(1)) {
      expect(await git(worktree, 'rev-parse', `${cp.commit}^`)).toBe(cps[cp.n - 1]!.commit);
      expect(await git(worktree, 'rev-parse', cp.ref)).toBe(cp.commit);
    }
    const history = fx.orchestrator.history.git;
    expect(await history.contentAt(worktree, cps[1]!.commit, 'src/form.ts')).toBe('export const form = {};\nexport const a = 1;\n');
    expect(await history.contentAt(worktree, cps[2]!.commit, 'docs/new.md')).toBeNull();
    // Files on disk are byte-identical to the last checkpoint (no CRLF surprises).
    expect(readFileSync(path.join(worktree, 'src', 'form.ts'), 'utf8')).toBe(
      await history.contentAt(worktree, cps[3]!.commit, 'src/form.ts'),
    );
  });

  it('never touches HEAD, the index or any branch', async () => {
    const { task, worktree } = await runIt();
    expect(await git(worktree, 'rev-parse', 'HEAD')).toBe(task.baseRef); // still detached at the baseline
    expect(await git(worktree, 'diff', '--cached', '--name-only')).toBe(''); // nothing staged
    expect(await git(worktree, 'status', '--porcelain')).toContain('src/form.ts'); // changes are just on disk
    expect(await git(worktree, 'for-each-ref', '--format=%(refname)', 'refs/heads')).toBe('refs/heads/main');
    expect(await git(worktree, 'rev-parse', 'main')).toBe(task.baseRef);
    // `git log --all` style listings of branches and tags don't show checkpoints.
    expect(await git(worktree, 'branch', '--all')).not.toContain('handshake');
  });
});
