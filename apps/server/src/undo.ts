/**
 * Undo: revert by step and by file, dependency-aware (BRIEF §10, Phase 2).
 *
 *   preview()   which steps would go, which later steps depend on them, and
 *               whether the text still takes back cleanly. Writes nothing.
 *   revert()    revert.requested → merge in memory → write through SandboxFs
 *               → a new checkpoint (kind "revert") → revert.applied.
 *               Or revert.refused, with nothing written.
 *
 * Taking a change back is a 3-way merge per file, done by `git merge-file`:
 * apply "after → before" of that change onto what the file is now. Later
 * changes elsewhere in the file survive; overlapping ones become a conflict,
 * and a conflict refuses the whole revert. Steps are taken back newest
 * first, all in memory, so a refusal never leaves a half-reverted worktree.
 *
 * A revert is itself a checkpoint, so it can be taken back too: reverting a
 * revert checkpoint is a "restore".
 */
import { execFile } from 'node:child_process';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { promisify } from 'node:util';
import { randomUUID } from 'node:crypto';
import {
  describeReasons,
  findDependents,
  isLive,
  liveSteps,
  taskIsRunning,
  type CheckpointView,
  type Dependent,
  type StepChange,
} from '@periphera/core';
import type { EventLog, LiveProjection } from './event-log.js';
import type { TaskHistory } from './history.js';
import { SandboxFs } from './sandbox-fs.js';

const run = promisify(execFile);

export type RevertScope = 'step' | 'file';

export interface StepSummary {
  id: string;
  step?: number;
  label: string;
  files: string[];
}

export interface RevertPreview {
  taskId: string;
  scope: RevertScope;
  target: string;
  /** What the human pointed at: one step, every step on a file, or a revert to restore. */
  targets: StepSummary[];
  /** Later steps that rely on the targets, with the reasons in one line each. */
  dependents: (Dependent & { sentence: string })[];
  /** Does the text still take back cleanly? With the dependents, and without them. */
  applies: { withDependents: boolean; alone: boolean };
  /** Files that would conflict, if any. */
  conflicts: { withDependents: string[]; alone: string[] };
  /** Reverts wait while an agent is still writing in this task. */
  running: boolean;
}

export type RevertResult =
  | { status: 'applied'; revertId: string; checkpointId: string }
  | { status: 'refused'; revertId: string; reason: string };

export class UndoError extends Error {
  constructor(
    message: string,
    readonly code: 'not_found' | 'invalid' | 'busy',
  ) {
    super(message);
    this.name = 'UndoError';
  }
}

type Plan = { ok: true; files: Map<string, string | null> } | { ok: false; conflicts: string[] };

export class Undo {
  constructor(private readonly deps: { log: EventLog; projection: LiveProjection; history: TaskHistory }) {}

  private get state() {
    return this.deps.projection.state;
  }

  /** The checkpoints a scope + target point at. Throws UndoError if there are none. */
  private targetsOf(taskId: string, scope: RevertScope, target: string): CheckpointView[] {
    if (!this.state.tasks[taskId]) throw new UndoError(`Unknown task: ${taskId}`, 'not_found');
    if (scope === 'file') {
      const steps = liveSteps(this.state, taskId).filter((c) => c.files.includes(target));
      if (!steps.length) throw new UndoError(`No live step changed ${target}`, 'not_found');
      return steps;
    }
    const cp = this.state.checkpoints[target];
    if (!cp || cp.taskId !== taskId || cp.kind === 'baseline') {
      throw new UndoError('No such step in this task', 'not_found');
    }
    if (!isLive(this.state, cp.id)) throw new UndoError('That step is already taken back', 'invalid');
    return [cp];
  }

  /** Each live step as before/after text, read from the checkpoints. */
  private async stepChanges(taskId: string): Promise<StepChange[]> {
    const { worktree } = this.deps.history.paths(taskId);
    const git = this.deps.history.git;
    return Promise.all(
      liveSteps(this.state, taskId).map(async (c) => {
        const file = c.files[0]!; // a write checkpoint is one write to one file
        const prev = this.deps.history.previous(c)!;
        return {
          id: c.id,
          step: c.step!,
          label: c.label,
          path: file,
          before: await git.contentAt(worktree, prev.commit, file),
          after: await git.contentAt(worktree, c.commit, file),
        };
      }),
    );
  }

  private async dependentsOf(taskId: string, targets: CheckpointView[]) {
    // Restoring a revert brings old steps back; nothing later relies on the revert.
    if (targets.some((t) => t.kind === 'revert')) return [];
    const changes = await this.stepChanges(taskId);
    const stepOf = (id: string) => this.state.checkpoints[id]?.step;
    return findDependents(
      changes,
      targets.map((t) => t.id),
    ).map((d) => ({ ...d, sentence: describeReasons(d.reasons, stepOf) }));
  }

  async preview(taskId: string, scope: RevertScope, target: string): Promise<RevertPreview> {
    const targets = this.targetsOf(taskId, scope, target);
    const dependents = await this.dependentsOf(taskId, targets);
    const alone = await this.plan(taskId, targets);
    const all = dependents.length
      ? await this.plan(taskId, [...targets, ...dependents.map((d) => this.state.checkpoints[d.id]!)])
      : alone;
    return {
      taskId,
      scope,
      target,
      targets: targets.map(summary),
      dependents,
      applies: { withDependents: all.ok, alone: alone.ok },
      conflicts: { withDependents: all.ok ? [] : all.conflicts, alone: alone.ok ? [] : alone.conflicts },
      running: taskIsRunning(this.state, taskId),
    };
  }

  /**
   * Take steps back. `checkpointIds` is what the human confirmed: the targets,
   * plus none, some or all of their dependents.
   */
  async revert(taskId: string, scope: RevertScope, target: string, checkpointIds: string[]): Promise<RevertResult> {
    const targets = this.targetsOf(taskId, scope, target);
    if (taskIsRunning(this.state, taskId)) {
      throw new UndoError('An agent is still working in this task; revert when it stops', 'busy');
    }
    const dependents = await this.dependentsOf(taskId, targets);
    const allowed = new Set([...targets, ...dependents].map((c) => c.id));
    const chosen = new Set(checkpointIds);
    if (targets.some((t) => !chosen.has(t.id)) || [...chosen].some((id) => !allowed.has(id))) {
      throw new UndoError('checkpointIds must hold the targets and only their dependents', 'invalid');
    }

    const task = this.state.tasks[taskId]!;
    const revertId = `rev_${randomUUID().slice(0, 8)}`;
    const base = { sessionId: task.sessionId, taskId };
    return this.deps.history.serial(taskId, async () => {
      // The command is in the log before anything happens (principle 7).
      this.deps.log.append({
        ...base,
        type: 'revert.requested',
        payload: { revertId, scope, target, checkpointIds: [...chosen] },
      });
      const refuse = (reason: string): RevertResult => {
        this.deps.log.append({ ...base, type: 'revert.refused', payload: { revertId, reason } });
        return { status: 'refused', revertId, reason };
      };

      const cps = [...chosen].map((id) => this.state.checkpoints[id]!);
      const plan = await this.plan(taskId, cps);
      if (!plan.ok) {
        return refuse(`Can't take it back cleanly: ${plan.conflicts.join(', ')} changed since. Revert the later steps too.`);
      }
      const fs = new SandboxFs(this.deps.history.paths(taskId).worktree);
      try {
        for (const [file, content] of plan.files) {
          if (content === null) await fs.remove(file);
          else await fs.apply(file, { kind: 'content', content });
        }
      } catch (err) {
        return refuse(`Writing failed: ${err instanceof Error ? err.message : String(err)}`);
      }
      const made = await this.deps.history.recordNow(taskId, {
        kind: 'revert',
        label: this.labelFor(scope, target, targets, cps.length),
        files: [...plan.files.keys()],
      });
      this.deps.log.append({ ...base, type: 'revert.applied', payload: { revertId, checkpointId: made.id } });
      return { status: 'applied', revertId, checkpointId: made.id };
    });
  }

  /** The unified diff of one checkpoint against the one before it. */
  async diff(checkpointId: string): Promise<string> {
    const cp = this.state.checkpoints[checkpointId];
    if (!cp) throw new UndoError('Unknown checkpoint', 'not_found');
    const prev = this.deps.history.previous(cp);
    if (!prev) return '';
    return this.deps.history.git.diff(this.deps.history.paths(cp.taskId).worktree, prev.commit, cp.commit);
  }

  private labelFor(scope: RevertScope, target: string, targets: CheckpointView[], count: number): string {
    const first = targets[0]!;
    if (first.kind === 'revert') {
      const back = first.reverts?.length ?? 1;
      return `Restored ${back} ${back === 1 ? 'step' : 'steps'}`;
    }
    const extra = count - targets.length;
    const more = extra ? ` and ${extra} later ${extra === 1 ? 'step' : 'steps'}` : '';
    if (scope === 'file') return `Reverted ${path.posix.basename(target)} (${targets.length} ${targets.length === 1 ? 'step' : 'steps'})${more}`;
    return `Reverted step ${first.step}${more}`;
  }

  /**
   * Work out the files after taking `cps` back, newest first, in memory.
   * Nothing touches the disk here.
   */
  private async plan(taskId: string, cps: CheckpointView[]): Promise<Plan> {
    const { worktree } = this.deps.history.paths(taskId);
    const git = this.deps.history.git;
    const fs = new SandboxFs(worktree);
    const files = new Map<string, string | null>();
    const conflicts: string[] = [];
    for (const cp of [...cps].sort((a, b) => b.n - a.n)) {
      const prev = this.deps.history.previous(cp)!;
      for (const file of cp.files) {
        const current = files.has(file) ? files.get(file)! : await fs.read(file);
        const after = await git.contentAt(worktree, cp.commit, file);
        const before = await git.contentAt(worktree, prev.commit, file);
        const merged = await takeBack(current, after, before);
        if (merged === CONFLICT) {
          if (!conflicts.includes(file)) conflicts.push(file);
        } else {
          files.set(file, merged);
        }
      }
    }
    return conflicts.length ? { ok: false, conflicts } : { ok: true, files };
  }
}

const CONFLICT = Symbol('conflict');

/**
 * Undo one change (after → before) on top of `current`, line by line.
 * null means "the file does not exist".
 */
async function takeBack(current: string | null, after: string | null, before: string | null): Promise<string | null | typeof CONFLICT> {
  if (current === after) return before; // nothing happened since: just go back
  if (after === before) return current; // the change didn't touch this file
  const dir = await mkdtemp(path.join(tmpdir(), 'periphera-merge-'));
  try {
    const [cur, base, other] = ['current', 'after', 'before'].map((n) => path.join(dir, n));
    await writeFile(cur!, current ?? '');
    await writeFile(base!, after ?? '');
    await writeFile(other!, before ?? '');
    let merged: string;
    try {
      ({ stdout: merged } = await run('git', ['merge-file', '-p', '-q', cur!, base!, other!], { windowsHide: true }));
    } catch (err) {
      // merge-file exits with the number of conflicts; anything else is a real error.
      const code = (err as { code?: unknown }).code;
      if (typeof code === 'number' && code > 0 && code < 128) return CONFLICT;
      throw err;
    }
    // Taking back a change that created the file, with nothing else left in it: delete it.
    return before === null && merged === '' ? null : merged;
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}

function summary(c: CheckpointView): StepSummary {
  return { id: c.id, step: c.step, label: c.label, files: c.files };
}
