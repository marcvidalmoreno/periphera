import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { checkpointsOf, liveSteps } from '@periphera/core';
import { makeFixture } from './test-fixtures.js';
import { UndoError } from './undo.js';

const spawn = { do: 'spawn', agent: 'a1', name: 'Tester', model: 'mock', color: 'agent-1' };
const w = (p: string, change: object, intent: string) => ({ do: 'write', agent: 'a1', path: p, intent, ...change });

/** Five steps. Step 4 uses the name step 3 introduced; the others are independent. */
const FIVE = [
  { script: 'five', title: 'Five steps' },
  spawn,
  w('src/form.ts', { append: 'export const a = 1;\n' }, 'Add a'),
  w('docs/new.md', { content: '# New\n' }, 'Add docs'),
  w('src/form.ts', { append: 'export const b = a + 1;\n' }, 'Add b'),
  w('src/other.ts', { content: "import { b } from './form';\nexport const c = b;\n" }, 'Use b'),
  w('README.md', { append: 'More\n' }, 'Extend the readme'),
  { do: 'finish', agent: 'a1' },
];

describe('undo: revert by step and by file', () => {
  let fx: ReturnType<typeof makeFixture>;
  beforeEach(() => {
    fx = makeFixture();
  });
  afterEach(() => fx.cleanup());

  async function play(script: object[]) {
    const name = (script[0] as { script: string }).script;
    fx.writeScript(name, script);
    const { tasks } = await fx.orchestrator.startScenario(name);
    await fx.orchestrator.idle();
    const taskId = tasks[0]!.taskId;
    const worktree = path.join(fx.root, fx.projection.state.tasks[taskId]!.worktreePath);
    const step = (n: number) => liveSteps(fx.projection.state, taskId).find((c) => c.step === n)!;
    const read = (p: string) => (existsSync(path.join(worktree, p)) ? readFileSync(path.join(worktree, p), 'utf8') : null);
    return { taskId, step, read };
  }

  it('step 3 of 5: the preview lists the later step that uses it, and writes nothing', async () => {
    const { taskId, step, read } = await play(FIVE);
    const before = fx.log.since(0).length;
    const p = await fx.orchestrator.undo.preview(taskId, 'step', step(3).id);
    expect(p.targets.map((t) => t.step)).toEqual([3]);
    expect(p.dependents.map((d) => [d.step, d.sentence])).toEqual([[4, 'uses b']]);
    expect(p.applies).toEqual({ withDependents: true, alone: true });
    expect(p.running).toBe(false);
    expect(fx.log.since(0).length).toBe(before); // a preview is not an event
    expect(read('src/other.ts')).toContain('export const c = b');
  });

  it('reverting step 3 with its dependent: files go back, a revert checkpoint is made, and the log says so', async () => {
    const { taskId, step, read } = await play(FIVE);
    const result = await fx.orchestrator.undo.revert(taskId, 'step', step(3).id, [step(3).id, step(4).id]);
    expect(result.status).toBe('applied');

    expect(read('src/form.ts')).toBe('export const form = {};\nexport const a = 1;\n');
    expect(read('src/other.ts')).toBeNull(); // step 4 created it, so taking it back deletes it
    expect(read('README.md')).toBe('# Demo\nMore\n'); // step 5 is untouched

    const state = fx.projection.state;
    expect(liveSteps(state, taskId).map((c) => c.step)).toEqual([1, 2, 5]);
    const made = checkpointsOf(state, taskId).at(-1)!;
    expect(made).toMatchObject({ kind: 'revert', n: 6, label: 'Reverted step 3 and 1 later step', agentId: undefined });
    expect([...made.files].sort()).toEqual(['src/form.ts', 'src/other.ts']);
    const tail = fx.log.since(0).slice(-3).map((e) => e.type);
    expect(tail).toEqual(['revert.requested', 'checkpoint.created', 'revert.applied']);
  });

  it('a revert can be taken back: restore brings the steps back', async () => {
    const { taskId, step, read } = await play(FIVE);
    const r = await fx.orchestrator.undo.revert(taskId, 'step', step(5).id, [step(5).id]);
    expect(read('README.md')).toBe('# Demo\n');
    if (r.status !== 'applied') throw new Error('expected applied');
    await fx.orchestrator.undo.revert(taskId, 'step', r.checkpointId, [r.checkpointId]);
    expect(read('README.md')).toBe('# Demo\nMore\n');
    expect(liveSteps(fx.projection.state, taskId)).toHaveLength(5);
    expect(checkpointsOf(fx.projection.state, taskId).at(-1)!.label).toBe('Restored 1 step');
  });

  it('by file: every step on the file goes, plus what uses it elsewhere', async () => {
    const { taskId, read } = await play(FIVE);
    const p = await fx.orchestrator.undo.preview(taskId, 'file', 'src/form.ts');
    expect(p.targets.map((t) => t.step)).toEqual([1, 3]);
    expect(p.dependents.map((d) => d.step)).toEqual([4]);
    await fx.orchestrator.undo.revert(taskId, 'file', 'src/form.ts', [...p.targets.map((t) => t.id), p.dependents[0]!.id]);
    expect(read('src/form.ts')).toBe('export const form = {};\n');
    expect(read('src/other.ts')).toBeNull();
    expect(checkpointsOf(fx.projection.state, taskId).at(-1)!.label).toBe('Reverted form.ts (2 steps) and 1 later step');
  });

  it('when a later step rewrote the same lines, reverting alone is refused and nothing is written', async () => {
    const { taskId, step, read } = await play([
      { script: 'rewrite', title: 'Rewrite' },
      spawn,
      w('src/form.ts', { append: 'export const x = 1;\n' }, 'Add x'),
      w('src/form.ts', { replace: { find: 'x = 1', with: 'x = 2' } }, 'Change x'),
      { do: 'finish', agent: 'a1' },
    ]);
    const p = await fx.orchestrator.undo.preview(taskId, 'step', step(1).id);
    expect(p.dependents[0]!.reasons[0]).toMatchObject({ kind: 'rewrites', confidence: 'verified' });
    expect(p.applies).toEqual({ withDependents: true, alone: false });
    expect(p.conflicts.alone).toEqual(['src/form.ts']);

    const r = await fx.orchestrator.undo.revert(taskId, 'step', step(1).id, [step(1).id]);
    expect(r).toMatchObject({ status: 'refused' });
    expect(read('src/form.ts')).toBe('export const form = {};\nexport const x = 2;\n');
    expect(fx.log.since(0).at(-1)!.type).toBe('revert.refused');
    expect(liveSteps(fx.projection.state, taskId)).toHaveLength(2);
  });

  it('waits while an agent is still working in the task, and logs nothing', async () => {
    fx.writeScript('asks', [
      { script: 'asks', title: 'Asks' },
      spawn,
      w('src/form.ts', { append: 'export const a = 1;\n' }, 'Add a'),
      { do: 'ask', agent: 'a1', id: 'q', text: 'Go on?', options: ['Yes', 'No'], recommended: 'Yes', cost: 'low' },
      { do: 'finish', agent: 'a1' },
    ]);
    const { tasks } = await fx.orchestrator.startScenario('asks');
    const taskId = tasks[0]!.taskId;
    while (!Object.values(fx.projection.state.questions).some((q) => q.status === 'open')) {
      await new Promise((r) => setTimeout(r, 5));
    }
    const step1 = liveSteps(fx.projection.state, taskId)[0]!;
    const count = fx.log.since(0).length;
    await expect(fx.orchestrator.undo.revert(taskId, 'step', step1.id, [step1.id])).rejects.toMatchObject({ code: 'busy' });
    expect(fx.log.since(0).length).toBe(count);
  });

  it('refuses a set that skips the target or adds unrelated steps', async () => {
    const { taskId, step } = await play(FIVE);
    await expect(fx.orchestrator.undo.revert(taskId, 'step', step(3).id, [step(4).id])).rejects.toBeInstanceOf(UndoError);
    await expect(
      fx.orchestrator.undo.revert(taskId, 'step', step(3).id, [step(3).id, step(5).id]),
    ).rejects.toMatchObject({ code: 'invalid' });
  });

  it('shows the diff of one step', async () => {
    const { step } = await play(FIVE);
    const diff = await fx.orchestrator.undo.diff(step(3).id);
    expect(diff).toContain('+export const b = a + 1;');
    expect(diff).not.toContain('docs/new.md');
  });
});
