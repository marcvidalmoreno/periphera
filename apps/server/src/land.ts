/**
 * Land: the only way out of the sandbox (BRIEF §3 principle 4, §14).
 *
 * Always a human click, and the UI says beforehand what can't be undone. Land
 * takes the task's newest checkpoint and lands its net change, as one
 * commit, on a branch the human picks in the session's repo:
 *
 *   new branch       a commit on top of the baseline. Reversible: delete
 *                    the branch.
 *   existing branch  a 3-way merge of the task's change into that branch
 *                    (`git merge-tree --write-tree`), committed on top of it.
 *                    Periphera can't take it back; you'd revert the commit
 *                    in git. Conflicts are refused, with the file names.
 *
 * No worktree's files are touched to build the commit (merge-tree and
 * commit-tree work on git objects). The branch then moves with update-ref,
 * which checks it still points where we read it. If that branch is checked
 * out somewhere, its files follow with `git read-tree -m -u`.
 */
import { randomUUID } from 'node:crypto';
import { latestCheckpoint, liveSteps, taskIsRunning } from '@periphera/core';
import type { EventLog, LiveProjection } from './event-log.js';
import type { TaskHistory } from './history.js';
import { git } from './workspace.js';

export interface BranchChoice {
  /** Branches that exist in the session's repo. */
  branches: string[];
  /** A fresh branch name for this task: the reversible default. */
  suggested: string;
}

export type LandResult =
  | { status: 'applied'; landId: string; branch: string; commit: string }
  | { status: 'refused'; landId: string; reason: string; files: string[] };

export class LandError extends Error {
  constructor(
    message: string,
    readonly code: 'not_found' | 'invalid' | 'busy',
  ) {
    super(message);
    this.name = 'LandError';
  }
}

const slug = (text: string) =>
  text
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 40) || 'task';

export class Landing {
  constructor(private readonly deps: { log: EventLog; projection: LiveProjection; history: TaskHistory }) {}

  private task(taskId: string) {
    const task = this.deps.projection.state.tasks[taskId];
    if (!task) throw new LandError(`Unknown task: ${taskId}`, 'not_found');
    return task;
  }

  private async branchList(repo: string): Promise<string[]> {
    const out = await git(repo, 'for-each-ref', '--format=%(refname:short)', 'refs/heads');
    return out ? out.split('\n') : [];
  }

  async branches(taskId: string): Promise<BranchChoice> {
    const task = this.task(taskId);
    const branches = await this.branchList(this.deps.history.paths(taskId).repo);
    const base = `periphera/${slug(task.title)}`;
    let suggested = base;
    for (let i = 2; branches.includes(suggested); i++) suggested = `${base}-${i}`;
    return { branches, suggested };
  }

  async land(taskId: string, branch: string, newBranch: boolean): Promise<LandResult> {
    const task = this.task(taskId);
    const { state } = this.deps.projection;
    const { repo } = this.deps.history.paths(taskId);
    if (taskIsRunning(state, taskId)) throw new LandError('An agent is still working in this task', 'busy');
    // A real branch name, checked by git itself; never a ref outside refs/heads.
    const valid = await git(repo, 'check-ref-format', '--branch', branch).catch(() => null);
    if (!valid || valid !== branch || branch.startsWith('-')) throw new LandError(`Not a valid branch name: ${branch}`, 'invalid');
    const exists = (await this.branchList(repo)).includes(branch);
    if (newBranch && exists) throw new LandError(`Branch ${branch} already exists`, 'invalid');
    if (!newBranch && !exists) throw new LandError(`No branch called ${branch}`, 'invalid');
    const tip = latestCheckpoint(state, taskId);
    if (!tip) throw new LandError('This task has no checkpoints', 'invalid');

    const landId = `land_${randomUUID().slice(0, 8)}`;
    const base = { sessionId: task.sessionId, taskId };
    return this.deps.history.serial(taskId, async () => {
      this.deps.log.append({
        ...base,
        type: 'land.requested',
        payload: { landId, branch, newBranch, checkpointId: tip.id },
      });
      const refuse = (reason: string, files: string[] = []): LandResult => {
        this.deps.log.append({ ...base, type: 'land.refused', payload: { landId, reason, files } });
        return { status: 'refused', landId, reason, files };
      };

      const tipTree = await git(repo, 'rev-parse', `${tip.commit}^{tree}`);
      if (tipTree === (await git(repo, 'rev-parse', `${task.baseRef}^{tree}`))) {
        return refuse('Nothing to land: every change in this task has been taken back.');
      }

      const steps = liveSteps(state, taskId).length;
      const message = `${task.title}\n\nLanded from Periphera: ${steps} ${steps === 1 ? 'step' : 'steps'}, checkpoint ${tip.ref}.`;
      const ref = `refs/heads/${branch}`;
      let parent: string;
      let tree: string;
      if (newBranch) {
        parent = task.baseRef;
        tree = tipTree;
      } else {
        parent = await git(repo, 'rev-parse', ref);
        if (parent === task.baseRef) {
          tree = tipTree; // the branch hasn't moved: no merge needed
        } else {
          const merged = await mergeTree(repo, task.baseRef, parent, tip.commit);
          if ('conflicts' in merged) {
            return refuse(`It conflicts with what is already on ${branch}.`, merged.conflicts);
          }
          tree = merged.tree;
        }
      }
      const commit = await git(repo, 'commit-tree', tree, '-p', parent, '-m', message);

      // If the branch is checked out somewhere, move its files along (only
      // works when that checkout has no local edits; otherwise refuse).
      const checkout = await checkedOutAt(repo, ref);
      if (checkout) {
        try {
          await git(checkout, 'read-tree', '-m', '-u', parent, commit);
        } catch {
          return refuse(`${branch} is checked out with local changes; nothing was landed.`);
        }
      }
      try {
        // Create (old value must be empty) or move (old value must still be `parent`).
        await git(repo, 'update-ref', ref, commit, newBranch ? '' : parent);
      } catch {
        if (checkout) await git(checkout, 'read-tree', '-m', '-u', commit, parent).catch(() => undefined);
        return refuse(`${branch} moved while landing; nothing was landed.`);
      }
      this.deps.log.append({ ...base, type: 'land.applied', payload: { landId, branch, commit } });
      return { status: 'applied', landId, branch, commit };
    });
  }
}

/** 3-way merge of two commits on git objects only. */
async function mergeTree(
  repo: string,
  base: string,
  ours: string,
  theirs: string,
): Promise<{ tree: string } | { conflicts: string[] }> {
  try {
    const out = await git(repo, 'merge-tree', '--write-tree', '--name-only', '--no-messages', `--merge-base=${base}`, ours, theirs);
    return { tree: out.split('\n')[0]! };
  } catch (err) {
    // Exit code 1 = conflicts: the first line is a tree, then the conflicted files.
    const e = err as { code?: number; stdout?: string };
    if (e.code === 1 && e.stdout) {
      const [, ...files] = e.stdout.trim().split('\n');
      return { conflicts: files.filter(Boolean) };
    }
    throw err;
  }
}

/** The worktree that has this branch checked out, if any. */
async function checkedOutAt(repo: string, ref: string): Promise<string | null> {
  const out = await git(repo, 'worktree', 'list', '--porcelain');
  let current: string | null = null;
  for (const line of out.split('\n')) {
    if (line.startsWith('worktree ')) current = line.slice('worktree '.length);
    if (line === `branch ${ref}`) return current;
  }
  return null;
}
