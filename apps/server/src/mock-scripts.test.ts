/**
 * The bundled mock scripts must play to the end against the real demo
 * template, for every answer to every question. This catches a "replace"
 * whose anchor text drifted away from demo/sample-app.
 */
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterEach, describe, expect, it } from 'vitest';
import { agentsInOrder, chaptersFor, checkpointsOf, liveSteps } from '@periphera/core';
import { openDatabase } from './db.js';
import { EventLog, LiveProjection } from './event-log.js';
import { Orchestrator, SCENARIOS } from './orchestrator.js';
import { MockAgent, listScripts } from './runtime/mock-agent.js';
import { Workspace } from './workspace.js';

const here = path.dirname(fileURLToPath(import.meta.url));
const scriptsDir = path.resolve(here, '../mock-scripts');
const templateDir = path.resolve(here, '../../../demo/sample-app');

function setup() {
  const root = mkdtempSync(path.join(tmpdir(), 'periphera-scripts-'));
  const log = new EventLog(openDatabase(':memory:'));
  const projection = new LiveProjection(log);
  const orchestrator = new Orchestrator({
    log,
    projection,
    workspace: new Workspace(path.join(root, '.periphera'), templateDir),
    runtime: new MockAgent(scriptsDir),
    scriptsDir,
    projectRoot: root,
    defaultSpeed: 0,
  });
  return { root, log, projection, orchestrator };
}

/** Answer every open question with option `pick` (0 = recommended first option) until the runs end. */
async function runAnswering(o: ReturnType<typeof setup>, scenario: string, pick: number) {
  await o.orchestrator.startScenario(scenario);
  const done = o.orchestrator.idle();
  let finished = false;
  void done.then(() => (finished = true));
  while (!finished) {
    for (const q of Object.values(o.projection.state.questions)) {
      if (q.status === 'open') o.orchestrator.answer(q.id, q.options[pick]!);
    }
    await new Promise((r) => setTimeout(r, 5));
  }
}

describe('bundled mock scripts', () => {
  const roots: string[] = [];
  afterEach(() => roots.splice(0).forEach((r) => rmSync(r, { recursive: true, force: true, maxRetries: 3 })));

  it('lists both scripts with their headers', async () => {
    expect((await listScripts(scriptsDir)).map((h) => h.script)).toEqual(['date-utils-refactor', 'email-validation']);
  });

  it.each([0, 1])('the parallel scenario completes when every question gets option %i', async (pick) => {
    const o = setup();
    roots.push(o.root);
    await runAnswering(o, 'parallel', pick);

    const state = o.projection.state;
    const agents = agentsInOrder(state);
    expect(agents.map((a) => a.state)).toEqual(['done_unreviewed', 'done_unreviewed']);
    expect(Object.values(state.runs).map((r) => r.outcome)).toEqual(['done', 'done']);
    // Distinct colours, assigned in spawn order.
    expect(new Set(agents.map((a) => a.colorToken)).size).toBe(2);
    // Both agents touched SignupForm.vue: the overlap the brief asks for.
    for (const a of agents) expect(a.filesWritten).toContain('src/components/SignupForm.vue');
    // Chapters stay few (a calm drawer, not a raw log): about 40 events
    // per agent collapse into at most 14 lines.
    for (const a of agents) expect(chaptersFor(o.log.since(0), a.id).length).toBeLessThanOrEqual(14);
    // Every write left a checkpoint (principle 4), on top of each task's baseline.
    const events = o.log.since(0);
    for (const t of Object.values(state.tasks)) {
      const writes = events.filter((e) => e.taskId === t.id && e.type === 'file.written').length;
      expect(checkpointsOf(state, t.id).map((c) => c.kind)).toEqual(['baseline', ...Array(writes).fill('write')]);
    }

    const validator = agents.find((a) => a.name === 'Validator')!;
    const task = state.tasks[validator.taskId]!;
    const validate = readFileSync(path.join(o.root, task.worktreePath, 'src/utils/validate.ts'), 'utf8');
    // The file really reflects the answer that was chosen.
    expect(validate.includes('[^\\s@+]+@')).toBe(pick === 1);
  });

  it('email script: step 3 lists steps 4 and 5 as dependents, and taking them back restores the form', async () => {
    const o = setup();
    roots.push(o.root);
    await runAnswering(o, 'single', 0);
    const taskId = Object.keys(o.projection.state.tasks)[0]!;
    const steps = liveSteps(o.projection.state, taskId);
    expect(steps).toHaveLength(8);
    const step3 = steps[2]!;
    expect(step3.label).toBe('Compute the email message next to the name message');

    const p = await o.orchestrator.undo.preview(taskId, 'step', step3.id);
    expect(p.dependents.map((d) => [d.step, d.sentence])).toEqual([
      [4, 'uses emailMessage'],
      [5, 'uses emailMessage'],
    ]);
    // As text, step 3 alone would take back cleanly; only the name check catches the breakage.
    expect(p.applies).toEqual({ withDependents: true, alone: true });

    await o.orchestrator.undo.revert(taskId, 'step', step3.id, [step3.id, ...p.dependents.map((d) => d.id)]);
    const task = o.projection.state.tasks[taskId]!;
    const form = readFileSync(path.join(o.root, task.worktreePath, 'src/components/SignupForm.vue'), 'utf8');
    expect(form).not.toContain('emailMessage');
    expect(form).toContain("import { emailError } from '../utils/validate';"); // step 2 stays

    // Step 1 (the validator itself) underpins everything still live after it
    // (steps 3, 4 and 5 were taken back just above).
    const p1 = await o.orchestrator.undo.preview(taskId, 'step', steps[0]!.id);
    expect(p1.dependents.map((d) => d.step)).toEqual([2, 6, 7, 8]);
  });

  it('every scenario refers only to scripts that exist', async () => {
    const names = (await listScripts(scriptsDir)).map((h) => h.script);
    for (const s of SCENARIOS) for (const script of s.scripts) expect(names).toContain(script);
  });
});
