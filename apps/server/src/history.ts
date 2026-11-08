/**
 * A task's history: git snapshots (checkpoints.ts) turned into events.
 *
 * Everything that changes a worktree after its creation goes through
 * record(): an agent write, a revert, a restore. It snapshots the worktree on
 * the next hidden ref and appends checkpoint.created, one task at a time
 * (a per-task queue), so n always matches the order in the log.
 */
import { randomUUID } from 'node:crypto';
import path from 'node:path';
import {
  checkpointsOf,
  latestCheckpoint,
  type CheckpointKind,
  type CheckpointView,
  type PayloadOf,
} from '@periphera/core';
import { Checkpoints } from './checkpoints.js';
import type { EventLog, LiveProjection } from './event-log.js';

export interface RecordSpec {
  kind: Exclude<CheckpointKind, 'baseline'>;
  agentId?: string;
  label: string;
  files: string[];
  stepId?: string;
}

export class TaskHistory {
  readonly git = new Checkpoints();
  private readonly queues = new Map<string, Promise<unknown>>();

  constructor(
    private readonly deps: { log: EventLog; projection: LiveProjection; projectRoot: string },
  ) {}

  /** Absolute paths of a task's worktree and of its session's repo. */
  paths(taskId: string): { worktree: string; repo: string } {
    const { state } = this.deps.projection;
    const task = state.tasks[taskId];
    const session = task && state.sessions[task.sessionId];
    if (!task || !session) throw new Error(`Unknown task: ${taskId}`);
    return {
      worktree: path.resolve(this.deps.projectRoot, task.worktreePath),
      repo: path.resolve(this.deps.projectRoot, session.repoPath),
    };
  }

  /** Run `fn` after every earlier job of this task has finished. */
  serial<T>(taskId: string, fn: () => Promise<T>): Promise<T> {
    const previous = this.queues.get(taskId) ?? Promise.resolve();
    const next = previous.catch(() => undefined).then(fn);
    this.queues.set(taskId, next);
    return next;
  }

  /** Checkpoint 0, right after the worktree is created. */
  async baseline(taskId: string): Promise<void> {
    const task = this.deps.projection.state.tasks[taskId]!;
    const { ref, commit } = await this.git.baseline(this.paths(taskId).worktree, taskId, task.baseRef);
    this.append(taskId, undefined, {
      checkpointId: newCheckpointId(),
      n: 0,
      ref,
      commit,
      kind: 'baseline',
      label: 'As the agent found it',
      files: [],
    });
  }

  /** Snapshot the worktree as the task's next checkpoint, and say so in the log. */
  record(taskId: string, spec: RecordSpec): Promise<CheckpointView> {
    return this.serial(taskId, () => this.recordNow(taskId, spec));
  }

  /** record() for a caller already running inside serial() for this task (a revert). */
  async recordNow(taskId: string, spec: RecordSpec): Promise<CheckpointView> {
    const { state } = this.deps.projection;
    const previous = latestCheckpoint(state, taskId);
    if (!previous) throw new Error(`Task ${taskId} has no baseline checkpoint`);
    const n = checkpointsOf(state, taskId).length;
    const { ref, commit } = await this.git.snapshot(this.paths(taskId).worktree, taskId, n, previous.commit, spec.label);
    const checkpointId = newCheckpointId();
    this.append(taskId, spec.agentId, {
      checkpointId,
      n,
      ref,
      commit,
      kind: spec.kind,
      stepId: spec.stepId,
      label: spec.label,
      files: spec.files,
    });
    return this.deps.projection.state.checkpoints[checkpointId]!;
  }

  /** The checkpoint just before this one (n - 1): the state to go back to. */
  previous(cp: CheckpointView): CheckpointView | undefined {
    return checkpointsOf(this.deps.projection.state, cp.taskId)[cp.n - 1];
  }

  private append(
    taskId: string,
    agentId: string | undefined,
    payload: PayloadOf<'checkpoint.created'>,
  ) {
    const task = this.deps.projection.state.tasks[taskId]!;
    this.deps.log.append({ type: 'checkpoint.created', sessionId: task.sessionId, taskId, agentId, payload });
  }
}

const newCheckpointId = () => `cp_${randomUUID().slice(0, 8)}`;
