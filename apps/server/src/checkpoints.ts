/**
 * Checkpoints: a snapshot of a task's worktree after every agent write,
 * stored as a commit on a hidden ref (BRIEF §5, principle 4).
 *
 *   refs/handshake/<task>/0    the baseline: the worktree as the agent found it
 *   refs/handshake/<task>/1    after the first write
 *   refs/handshake/<task>/n    after write (or revert) n
 *
 * So checkpoint n-1 is always the state just before change n: every write
 * has its way back before it lands on top of anything else.
 *
 * Hidden refs are ordinary git refs outside refs/heads and refs/tags: no
 * branch list, log or checkout shows them, yet they keep their commits safe
 * from garbage collection. Worktrees of one repo share them.
 *
 * A snapshot never touches HEAD, the worktree's index or any branch: it
 * stages into a temporary index file, writes a tree, and makes a commit
 * whose parent is the previous checkpoint.
 *
 *   GIT_INDEX_FILE=tmp git read-tree <previous>   start from the last snapshot
 *   GIT_INDEX_FILE=tmp git add -A                 stage what is on disk now
 *   git write-tree → git commit-tree → git update-ref
 */
import { randomUUID } from 'node:crypto';
import { rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { git, gitRaw } from './workspace.js';

export const checkpointRef = (taskId: string, n: number) => `refs/handshake/${taskId}/${n}`;

/** Git's way to say "this ref must not exist yet" to update-ref. */
const MUST_NOT_EXIST = '';

export class Checkpoints {
  /** Contents never change for a given commit, so they can be cached forever. */
  private readonly cache = new Map<string, string | null>();

  /** Checkpoint 0: point the hidden ref at the commit the worktree started from. */
  async baseline(worktree: string, taskId: string, baseCommit: string): Promise<{ ref: string; commit: string }> {
    const ref = checkpointRef(taskId, 0);
    await git(worktree, 'update-ref', ref, baseCommit, MUST_NOT_EXIST);
    return { ref, commit: baseCommit };
  }

  /** Snapshot whatever is in the worktree now as checkpoint n. */
  async snapshot(
    worktree: string,
    taskId: string,
    n: number,
    parent: string,
    message: string,
  ): Promise<{ ref: string; commit: string }> {
    const index = path.join(tmpdir(), `periphera-index-${randomUUID()}`);
    const env = { GIT_INDEX_FILE: index };
    try {
      await gitRaw(worktree, ['read-tree', parent], { env });
      await gitRaw(worktree, ['add', '-A'], { env });
      const tree = (await gitRaw(worktree, ['write-tree'], { env })).trim();
      const commit = await git(worktree, 'commit-tree', tree, '-p', parent, '-m', message);
      const ref = checkpointRef(taskId, n);
      await git(worktree, 'update-ref', ref, commit, MUST_NOT_EXIST);
      return { ref, commit };
    } finally {
      await rm(index, { force: true });
    }
  }

  /** A file as it was in a checkpoint; null if it did not exist there. */
  async contentAt(cwd: string, commit: string, file: string): Promise<string | null> {
    const key = `${commit}:${file}`;
    if (this.cache.has(key)) return this.cache.get(key)!;
    let content: string | null;
    try {
      content = await gitRaw(cwd, ['show', `${commit}:${file}`]);
    } catch {
      content = null; // "does not exist in <commit>"
    }
    this.cache.set(key, content);
    return content;
  }

  /** The unified diff between two checkpoints, for the step card. */
  async diff(cwd: string, from: string, to: string): Promise<string> {
    return gitRaw(cwd, ['diff', '--no-color', '--no-ext-diff', from, to]);
  }
}
