import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { agentsInOrder } from '@periphera/core';
import { makeFixture } from './test-fixtures.js';
import { Orchestrator } from './orchestrator.js';
import { git } from './workspace.js';

const header = (script: string) => ({ script, title: `Task ${script}` });
const spawn = { do: 'spawn', agent: 'a1', name: 'Tester', model: 'mock', color: 'agent-1' };

describe('Orchestrator with the MockAgent', () => {
  let fx: ReturnType<typeof makeFixture>;
  beforeEach(() => {
    fx = makeFixture();
  });
  afterEach(() => fx.cleanup());

  it('runs a script in its own worktree, and the files really change', async () => {
    fx.writeScript('edit', [
      header('edit'),
      spawn,
      { do: 'state', agent: 'a1', to: 'working' },
      { do: 'read', agent: 'a1', path: 'src/form.ts' },
      { do: 'write', agent: 'a1', path: 'src/form.ts', append: 'export const email = true;\n' },
      { do: 'finish', agent: 'a1' },
    ]);

    const { sessionId, tasks } = await fx.orchestrator.startScenario('edit');
    await fx.orchestrator.idle();

    const state = fx.projection.state;
    const task = state.tasks[tasks[0]!.taskId]!;
    const worktree = path.join(fx.root, task.worktreePath);
    expect(readFileSync(path.join(worktree, 'src', 'form.ts'), 'utf8')).toContain('email = true');
    expect(existsSync(path.join(worktree, '.env'))).toBe(false); // secrets never copied

    // Paths in the log are relative to the project: no user folder names.
    expect(task.worktreePath.startsWith('.periphera/worktrees/')).toBe(true);
    expect(state.sessions[sessionId]!.repoPath.startsWith('.periphera/repos/')).toBe(true);

    // The session repo's main branch is untouched; the worktree is detached.
    const repo = path.join(fx.root, state.sessions[sessionId]!.repoPath);
    expect(await git(repo, 'branch', '--list')).toBe('* main');
    expect(await git(repo, 'status', '--porcelain')).toBe('');

    const [agent] = agentsInOrder(state);
    expect(agent).toMatchObject({ state: 'done_unreviewed', filesWritten: ['src/form.ts'], linesAdded: 1 });
    expect(state.runs[tasks[0]!.runId]!.outcome).toBe('done');
  });

  it('waits for a human answer, then continues', async () => {
    fx.writeScript('ask', [
      header('ask'),
      spawn,
      { do: 'ask', agent: 'a1', id: 'q1', text: 'Mock?', options: ['mock', 'real'], recommended: 'mock', cost: 'low' },
      { do: 'finish', agent: 'a1' },
    ]);

    const { tasks } = await fx.orchestrator.startScenario('ask');
    await new Promise((r) => setTimeout(r, 50));
    const [agent] = agentsInOrder(fx.projection.state);
    expect(agent!.state).toBe('waiting');
    const questionId = agent!.openQuestionId!;

    expect(fx.orchestrator.answer(questionId, 'maybe')).toBe('invalid_answer');
    expect(fx.orchestrator.answer('nope', 'mock')).toBe('unknown_question');
    expect(fx.orchestrator.answer(questionId, 'real')).toBe('ok');
    await fx.orchestrator.idle();

    const state = fx.projection.state;
    expect(state.questions[questionId]).toMatchObject({ status: 'answered', answer: 'real' });
    expect(agentsInOrder(state)[0]!.state).toBe('done_unreviewed');
    expect(state.runs[tasks[0]!.runId]!.outcome).toBe('done');
  });

  it('takes the recommended answer on timeout and moves on', async () => {
    fx.writeScript('timeout', [
      header('timeout'),
      spawn,
      { do: 'ask', agent: 'a1', id: 'q1', text: 'Mock?', options: ['mock', 'real'], recommended: 'mock', cost: 'low', timeoutSec: 1 },
      { do: 'finish', agent: 'a1' },
    ]);

    await fx.orchestrator.startScenario('timeout', { speed: 0.01 }); // 1 s × 0.01 = 10 ms
    await fx.orchestrator.idle();

    const defaulted = fx.log.since(0).find((e) => e.type === 'question.defaulted');
    expect(defaulted?.payload).toMatchObject({ answer: 'mock' });
    expect(agentsInOrder(fx.projection.state)[0]!.state).toBe('done_unreviewed');
  });

  it('blocks the agent and flags the error when a write leaves the sandbox', async () => {
    fx.writeScript('escape', [
      header('escape'),
      spawn,
      { do: 'write', agent: 'a1', path: '../../outside.txt', content: 'nope' },
      { do: 'finish', agent: 'a1' },
    ]);

    const { tasks } = await fx.orchestrator.startScenario('escape');
    await fx.orchestrator.idle();

    const state = fx.projection.state;
    expect(agentsInOrder(state)[0]!.state).toBe('blocked');
    expect(state.runs[tasks[0]!.runId]!.outcome).toBe('failed');
    expect(fx.log.since(0).some((e) => e.type === 'error.flagged')).toBe(true);
    expect(existsSync(path.join(fx.root, 'outside.txt'))).toBe(false);
  });

  it('withdraws the open question when a run is stopped', async () => {
    fx.writeScript('stopped', [
      header('stopped'),
      spawn,
      { do: 'ask', agent: 'a1', id: 'q1', text: 'Wait', options: ['a', 'b'], recommended: 'a', cost: 'low' },
      { do: 'finish', agent: 'a1' },
    ]);
    await fx.orchestrator.startScenario('stopped');
    await new Promise((r) => setTimeout(r, 50));
    await fx.orchestrator.shutdown();
    const state = fx.projection.state;
    expect(Object.values(state.questions)[0]!.status).toBe('withdrawn');
    expect(Object.values(state.runs)[0]!.outcome).toBe('cancelled');
  });

  it('after a restart, marks interrupted runs as blocked instead of "working" forever', async () => {
    fx.writeScript('slow', [
      header('slow'),
      spawn,
      { do: 'state', agent: 'a1', to: 'working' },
      { do: 'ask', agent: 'a1', id: 'q1', text: 'Wait', options: ['a', 'b'], recommended: 'a', cost: 'low' },
    ]);
    await fx.orchestrator.startScenario('slow');
    await new Promise((r) => setTimeout(r, 50));

    // Simulate a restart: a fresh orchestrator over the same log.
    const fresh = new Orchestrator(fx.orchestrator['deps']);
    fresh.recoverInterruptedRuns();

    const [agent] = agentsInOrder(fx.projection.state);
    expect(agent!.state).toBe('blocked');
    expect(Object.values(fx.projection.state.runs)[0]!.outcome).toBe('cancelled');
    // Its question can no longer be answered, so it stops asking for attention.
    expect(Object.values(fx.projection.state.questions)[0]!.status).toBe('withdrawn');
  });
});
