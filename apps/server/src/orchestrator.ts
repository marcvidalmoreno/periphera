/**
 * The orchestrator turns human commands into runs, and runs into events.
 *
 *   startScenario()  session.created → task.created (+ worktree, checkpoint 0)
 *                    → run.started
 *                    → the runtime plays → run.finished
 *   answer()         question.answered, then wakes the waiting agent
 *   (timeout)        question.defaulted (shown as a one-line notice)
 *
 * Every user command is appended as an event before anything else happens
 * (principle 7: user commands are events too).
 */
import { randomUUID } from 'node:crypto';
import path from 'node:path';
import { AGENT_COLOR_TOKENS, agentsInOrder, type Mode, type QuestionSpec } from '@periphera/core';
import type { EventLog, LiveProjection } from './event-log.js';
import { TaskHistory } from './history.js';
import { Undo } from './undo.js';
import { Landing } from './land.js';
import { SandboxFs } from './sandbox-fs.js';
import { loadScript } from './runtime/mock-agent.js';
import type { AgentRuntime, RuntimeHost } from './runtime/types.js';
import type { Workspace } from './workspace.js';

export interface Scenario {
  id: string;
  title: string;
  description: string;
  scripts: string[];
}

export const SCENARIOS: Scenario[] = [
  {
    id: 'single',
    title: 'One agent',
    description: 'Add email validation to the forms: reads, writes, a failing test, one question.',
    scripts: ['email-validation'],
  },
  {
    id: 'parallel',
    title: 'Two agents in parallel',
    description: 'Email validation plus a wide date-utils refactor that overlaps it on one file.',
    scripts: ['email-validation', 'date-utils-refactor'],
  },
];

const newId = (prefix: string) => `${prefix}_${randomUUID().slice(0, 8)}`;

interface Pending {
  agentId: string;
  sessionId: string;
  taskId: string;
  recommended: string;
  options: string[];
  timeoutSec?: number;
  timer?: NodeJS.Timeout;
  resolve: (r: { answer: string; defaulted: boolean }) => void;
}

export type AnswerResult = 'ok' | 'unknown_question' | 'invalid_answer';

export interface OrchestratorDeps {
  log: EventLog;
  projection: LiveProjection;
  workspace: Workspace;
  runtime: AgentRuntime;
  scriptsDir: string;
  /** Paths in events are stored relative to this folder (no user names in the log). */
  projectRoot: string;
  defaultSpeed: number;
  defaultMode?: Mode;
  /** What can be started. Defaults to SCENARIOS; tests pass their own. */
  scenarios?: Scenario[];
}

export class Orchestrator {
  private readonly pending = new Map<string, Pending>();
  private readonly controllers = new Set<AbortController>();
  private readonly active = new Set<Promise<void>>();

  readonly scenarios: Scenario[];
  /** Checkpoints per task: every write, revert and restore is snapshotted here. */
  readonly history: TaskHistory;
  /** Revert by step and by file (see undo.ts). */
  readonly undo: Undo;
  /** Land: the only way out of the sandbox (see land.ts). */
  readonly landing: Landing;

  constructor(private readonly deps: OrchestratorDeps) {
    this.scenarios = deps.scenarios ?? SCENARIOS;
    this.history = new TaskHistory(deps);
    this.undo = new Undo({ ...deps, history: this.history });
    this.landing = new Landing({ ...deps, history: this.history });
  }

  /** Start every script of a scenario in one new session, each in its own task + worktree. */
  async startScenario(scenarioId: string, opts: { speed?: number } = {}) {
    const scenario = this.scenarios.find((s) => s.id === scenarioId);
    if (!scenario) throw new Error(`Unknown scenario: ${scenarioId}`);
    const speed = opts.speed ?? this.deps.defaultSpeed;
    const { log, workspace } = this.deps;

    // Load every script first: a typo should fail before anything is created.
    const scripts = await Promise.all(scenario.scripts.map((s) => loadScript(this.deps.scriptsDir, s)));

    const sessionId = newId('ses');
    const repo = await workspace.createSessionRepo(sessionId);
    log.append({
      type: 'session.created',
      sessionId,
      payload: { name: scenario.title, repoPath: this.rel(repo) },
    });

    const started: { taskId: string; runId: string }[] = [];
    for (const script of scripts) {
      const taskId = newId('tsk');
      const { worktreePath, baseRef } = await workspace.createWorktree(repo, taskId);
      log.append({
        type: 'task.created',
        sessionId,
        taskId,
        payload: {
          title: script.header.title,
          worktreePath: this.rel(worktreePath),
          baseRef,
          mode: this.deps.defaultMode ?? 'big_stuff',
        },
      });
      await this.history.baseline(taskId);
      const runId = newId('run');
      log.append({
        type: 'run.started',
        sessionId,
        taskId,
        payload: { runId, runtime: this.deps.runtime.kind, script: script.header.script },
      });
      this.launch({ sessionId, taskId, runId, worktreePath, script: script.header.script, speed });
      started.push({ taskId, runId });
    }
    return { sessionId, tasks: started };
  }

  private launch(r: { sessionId: string; taskId: string; runId: string; worktreePath: string; script: string; speed: number }) {
    const { log } = this.deps;
    const controller = new AbortController();
    this.controllers.add(controller);
    const spawned: string[] = [];
    const fs = new SandboxFs(r.worktreePath);

    const host: RuntimeHost = {
      sessionId: r.sessionId,
      taskId: r.taskId,
      runId: r.runId,
      fs,
      signal: controller.signal,
      // One write path: write, record, checkpoint. The checkpoint before
      // this write already exists (the previous one), so every change can be
      // taken back (principle 4: undo before action).
      writeFile: async (agentId, requested, change, meta) => {
        const stat = await fs.apply(requested, change);
        const file = fs.relative(requested);
        log.append({
          type: 'file.written',
          sessionId: r.sessionId,
          taskId: r.taskId,
          agentId,
          payload: { path: file, ...stat, ...meta },
        });
        const agent = this.deps.projection.state.agents[agentId];
        await this.history.record(r.taskId, {
          kind: 'write',
          agentId,
          label: meta.intent ?? `Wrote ${file}`,
          files: [file],
          stepId: agent?.plan.find((s) => !s.done)?.id,
        });
      },
      spawnAgent: (_alias, spec) => {
        const agentId = newId('agt');
        log.append({
          type: 'agent.spawned',
          sessionId: r.sessionId,
          taskId: r.taskId,
          agentId,
          payload: { ...spec, colorToken: this.nextColor(r.sessionId), runId: r.runId },
        });
        spawned.push(agentId);
        return agentId;
      },
      emit: (agentId, type, payload) => {
        log.append({ type, sessionId: r.sessionId, taskId: r.taskId, agentId, payload } as never);
      },
      ask: (agentId, q) => this.ask(r.sessionId, r.taskId, agentId, q, r.speed, controller.signal),
    };

    const finish = (outcome: 'done' | 'failed' | 'cancelled'): void => {
      log.append({ type: 'run.finished', sessionId: r.sessionId, taskId: r.taskId, payload: { runId: r.runId, outcome } });
    };

    const promise: Promise<void> = this.deps.runtime
      .run(host, { script: r.script, speed: r.speed })
      .then(() => {
        if (controller.signal.aborted) {
          this.withdrawOpenQuestions(r.runId, 'the run was stopped');
          finish('cancelled');
        } else {
          finish('done');
        }
      })
      .catch((err: unknown) => {
        // Honest failure: say what broke, and leave the agents visibly Blocked.
        const message = err instanceof Error ? err.message : String(err);
        const agentId = spawned.at(-1);
        if (agentId) {
          log.append({
            type: 'error.flagged',
            sessionId: r.sessionId,
            taskId: r.taskId,
            agentId,
            payload: { message, undo: 'Nothing left the worktree; discard the task to undo.' },
          });
          for (const id of spawned) {
            log.append({
              type: 'agent.state_changed',
              sessionId: r.sessionId,
              taskId: r.taskId,
              agentId: id,
              payload: { to: 'blocked', reason: message },
            });
          }
        }
        finish('failed');
      })
      .finally(() => {
        this.controllers.delete(controller);
        this.active.delete(promise);
      });
    this.active.add(promise);
  }

  /** Agents in one session get distinct colours, in spawn order. */
  private nextColor(sessionId: string) {
    const count = agentsInOrder(this.deps.projection.state).filter((a) => a.sessionId === sessionId).length;
    return AGENT_COLOR_TOKENS[count % AGENT_COLOR_TOKENS.length]!;
  }

  private ask(
    sessionId: string,
    taskId: string,
    agentId: string,
    q: QuestionSpec,
    speed: number,
    signal: AbortSignal,
  ): Promise<{ answer: string; defaulted: boolean }> {
    this.deps.log.append({ type: 'question.asked', sessionId, taskId, agentId, payload: q });
    return new Promise((resolve) => {
      const p: Pending = {
        agentId,
        sessionId,
        taskId,
        recommended: q.recommended,
        options: q.options,
        timeoutSec: q.timeoutSec,
        resolve,
      };
      // Default on timeout (BRIEF §8.1): reversible questions only, scaled with
      // the run's speed. At speed 0 (tests) there is no timer.
      if (q.timeoutSec && speed > 0) {
        p.timer = setTimeout(() => this.takeDefault(q.questionId), q.timeoutSec * 1000 * speed);
      }
      this.pending.set(q.questionId, p);
      // On abort, unblock the player so the run can end. The question is then
      // withdrawn in the log (see launch), never silently answered.
      signal.addEventListener('abort', () => {
        clearTimeout(p.timer);
        resolve({ answer: q.recommended, defaulted: true });
      });
    });
  }

  /** A human answer. Appended as an event first, then the agent wakes up. */
  answer(questionId: string, answer: string): AnswerResult {
    const p = this.pending.get(questionId);
    if (!p) return 'unknown_question';
    if (!p.options.includes(answer)) return 'invalid_answer';
    this.pending.delete(questionId);
    clearTimeout(p.timer);
    this.deps.log.append({
      type: 'question.answered',
      sessionId: p.sessionId,
      taskId: p.taskId,
      agentId: p.agentId,
      payload: { questionId, answer },
    });
    p.resolve({ answer, defaulted: false });
    return 'ok';
  }

  /**
   * Default on timeout. question.defaulted is itself the one-line rule notice
   * ("no answer in time: took the recommended X, labelled as an assumption");
   * a second rule.notice would say the same thing twice.
   */
  private takeDefault(questionId: string) {
    const p = this.pending.get(questionId);
    if (!p) return;
    this.pending.delete(questionId);
    this.deps.log.append({
      type: 'question.defaulted',
      sessionId: p.sessionId,
      taskId: p.taskId,
      agentId: p.agentId,
      payload: { questionId, answer: p.recommended },
    });
    p.resolve({ answer: p.recommended, defaulted: true });
  }

  /** The human has looked at a finished agent's work: Done (unreviewed) → Done. */
  markReviewed(agentId: string): boolean {
    const agent = this.deps.projection.state.agents[agentId];
    if (!agent || agent.state !== 'done_unreviewed') return false;
    this.deps.log.append({
      type: 'review.marked',
      sessionId: agent.sessionId,
      taskId: agent.taskId,
      payload: { agentId },
    });
    return true;
  }

  /**
   * After a restart, runs that were mid-flight can't resume (their timers and
   * promises lived in memory). Say so honestly instead of showing "Working"
   * forever.
   */
  recoverInterruptedRuns() {
    const { state } = this.deps.projection;
    for (const run of Object.values(state.runs)) {
      if (run.finishedAt) continue;
      const task = state.tasks[run.taskId];
      if (!task) continue;
      this.withdrawOpenQuestions(run.id, 'the server restarted, so the run that asked was interrupted');
      for (const agent of Object.values(state.agents)) {
        if (agent.runId !== run.id || agent.state === 'done' || agent.state === 'done_unreviewed') continue;
        this.deps.log.append({
          type: 'agent.state_changed',
          sessionId: task.sessionId,
          taskId: task.id,
          agentId: agent.id,
          payload: { to: 'blocked', reason: 'The server restarted, so this mock run was interrupted' },
        });
      }
      this.deps.log.append({
        type: 'run.finished',
        sessionId: task.sessionId,
        taskId: task.id,
        payload: { runId: run.id, outcome: 'cancelled' },
      });
    }
  }

  /** Close the open questions of a run that can no longer hear an answer. */
  private withdrawOpenQuestions(runId: string, reason: string) {
    const { state } = this.deps.projection;
    for (const q of Object.values(state.questions)) {
      const agent = state.agents[q.agentId];
      if (q.status !== 'open' || agent?.runId !== runId) continue;
      this.pending.delete(q.id);
      this.deps.log.append({
        type: 'question.withdrawn',
        sessionId: agent.sessionId,
        taskId: agent.taskId,
        agentId: agent.id,
        payload: { questionId: q.id, reason },
      });
    }
  }

  /** Resolves when every active run has finished (used by tests). */
  async idle(): Promise<void> {
    while (this.active.size) await Promise.allSettled([...this.active]);
  }

  /** Stop everything (server shutdown, end of a test). */
  async shutdown(): Promise<void> {
    for (const c of this.controllers) c.abort();
    for (const p of this.pending.values()) clearTimeout(p.timer);
    await this.idle();
  }

  private rel(abs: string): string {
    return path.relative(this.deps.projectRoot, abs).split(path.sep).join('/');
  }
}
