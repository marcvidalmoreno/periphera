/** The undo and land routes, over HTTP, against a real orchestrator and real git. */
import { rmSync } from 'node:fs';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { liveSteps } from '@periphera/core';
import { createApp } from './app.js';
import { makeFixture } from './test-fixtures.js';

const spawn = { do: 'spawn', agent: 'a1', name: 'Tester', model: 'mock', color: 'agent-1' };
const w = (p: string, append: string, intent: string) => ({ do: 'write', agent: 'a1', path: p, append, intent });

describe('undo and land routes', () => {
  let fx: ReturnType<typeof makeFixture>;
  let app: ReturnType<typeof createApp>;
  let taskId: string;
  const json = (body: unknown) => ({
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(body),
  });

  beforeEach(async () => {
    fx = makeFixture();
    fx.writeScript('two', [
      { script: 'two', title: 'Two steps' },
      spawn,
      w('src/form.ts', 'export const a = 1;\n', 'Add a'),
      w('src/form.ts', 'export const b = a;\n', 'Add b'),
      { do: 'finish', agent: 'a1' },
    ]);
    taskId = (await fx.orchestrator.startScenario('two')).tasks[0]!.taskId;
    await fx.orchestrator.idle();
    app = createApp({ log: fx.log, projection: fx.projection, orchestrator: fx.orchestrator, projectRoot: fx.root });
  });
  afterEach(() => fx.cleanup());

  const step = (n: number) => liveSteps(fx.projection.state, taskId).find((c) => c.step === n)!;

  it('previews, then reverts with the confirmed set', async () => {
    const preview = await app.request(`/api/tasks/${taskId}/revert-preview?scope=step&target=${step(1).id}`);
    expect(preview.status).toBe(200);
    const body = (await preview.json()) as { dependents: { id: string; sentence: string }[] };
    expect(body.dependents.map((d) => d.sentence)).toEqual(['uses a']);

    const res = await app.request(
      `/api/tasks/${taskId}/revert`,
      json({ scope: 'step', target: step(1).id, checkpointIds: [step(1).id, body.dependents[0]!.id] }),
    );
    expect(res.status).toBe(200);
    expect(await res.json()).toMatchObject({ status: 'applied' });
    expect(liveSteps(fx.projection.state, taskId)).toHaveLength(0);
  });

  it('answers bad input with 400 and unknown things with 404', async () => {
    expect((await app.request(`/api/tasks/${taskId}/revert-preview?scope=hunk&target=x`)).status).toBe(400);
    expect((await app.request(`/api/tasks/nope/revert-preview?scope=step&target=x`)).status).toBe(404);
    expect((await app.request(`/api/tasks/${taskId}/revert`, json({ scope: 'step', target: step(1).id }))).status).toBe(400);
    expect((await app.request('/api/checkpoints/nope/diff')).status).toBe(404);
  });

  it('lists branches, then lands on the suggested new one', async () => {
    const choice = (await (await app.request(`/api/tasks/${taskId}/branches`)).json()) as { suggested: string };
    expect(choice.suggested).toBe('periphera/two-steps');
    const res = await app.request(`/api/tasks/${taskId}/land`, json({ branch: choice.suggested, newBranch: true }));
    expect(res.status).toBe(200);
    expect(await res.json()).toMatchObject({ status: 'applied', branch: 'periphera/two-steps' });
    expect((await app.request(`/api/tasks/${taskId}/land`, json({ branch: 'x' }))).status).toBe(400);
    expect((await app.request(`/api/tasks/${taskId}/land`, json({ branch: 'main', newBranch: true }))).status).toBe(400);
  });

  it('an old session whose demo repo was cleaned up has no map: 404, not a server error', async () => {
    const sessionId = fx.projection.state.tasks[taskId]!.sessionId;
    expect((await app.request(`/api/sessions/${sessionId}/tree`)).status).toBe(200);
    rmSync(fx.orchestrator.history.paths(taskId).repo, { recursive: true, force: true, maxRetries: 3 });
    expect((await app.request(`/api/sessions/${sessionId}/tree`)).status).toBe(404);
  });

  it('serves one step as a diff', async () => {
    const res = await app.request(`/api/checkpoints/${step(2).id}/diff`);
    expect(((await res.json()) as { diff: string }).diff).toContain('+export const b = a;');
  });
});
