/**
 * SandboxFs: the only way an agent's writes reach the disk (BRIEF §14).
 *
 * "Nothing is written outside the task's worktree. The server enforces this,
 * not the prompt." Every path goes through resolve(), which refuses:
 *   - anything that resolves outside the worktree (../, absolute paths elsewhere)
 *   - anything that escapes through a symlink
 *   - .git internals (history is the server's business, not the agent's)
 *   - secrets: any file whose name starts with .env
 */
import { mkdir, readFile, realpath, rm, writeFile } from 'node:fs/promises';
import { existsSync, realpathSync } from 'node:fs';
import path from 'node:path';
import { applyChange, diffStat, type TextChange } from '@periphera/core';

export class SandboxViolation extends Error {
  constructor(
    message: string,
    readonly requestedPath: string,
  ) {
    super(message);
    this.name = 'SandboxViolation';
  }
}

/**
 * Real path of `p`, even if it doesn't exist yet: resolve the nearest
 * existing ancestor for real (links, short names), then re-attach the rest.
 */
function canonical(p: string): string {
  let existing = p;
  const rest: string[] = [];
  while (!existsSync(existing)) {
    rest.unshift(path.basename(existing));
    const parent = path.dirname(existing);
    if (parent === existing) break;
    existing = parent;
  }
  return path.join(realpathSync.native(existing), ...rest);
}

function isInside(root: string, candidate: string): boolean {
  const rel = path.relative(root, candidate);
  return rel !== '' && !rel.startsWith('..') && !path.isAbsolute(rel);
}

export class SandboxFs {
  readonly root: string;

  constructor(root: string) {
    // Compare real paths, so a symlinked worktree location still works. Use the
    // native resolver everywhere: on Windows the JS one keeps 8.3 short names
    // (C:\Users\ABC~1) while fs.promises.realpath expands them.
    this.root = realpathSync.native(path.resolve(root));
  }

  /**
   * Turn an agent-supplied path (relative, or absolute inside the worktree,
   * with / or \) into a safe absolute path. Throws SandboxViolation otherwise.
   */
  resolve(requested: string): string {
    const normalised = requested.replace(/\\/g, '/');
    // canonical() follows links and expands Windows short names, so the
    // inside/outside check compares like with like. A link pointing outside
    // the worktree therefore fails the same check as "../".
    const abs = canonical(path.resolve(this.root, normalised));
    if (!isInside(this.root, abs)) {
      throw new SandboxViolation(`Outside the worktree (directly or through a link): ${requested}`, requested);
    }
    const segments = path.relative(this.root, abs).split(path.sep);
    if (segments.includes('.git')) {
      throw new SandboxViolation(`Git internals are off limits: ${requested}`, requested);
    }
    if (path.basename(abs).toLowerCase().startsWith('.env')) {
      throw new SandboxViolation(`Secrets are off limits: ${requested}`, requested);
    }
    return abs;
  }

  /** Repo-relative, forward-slash form of a path, as the event log stores it. */
  relative(requested: string): string {
    return path.relative(this.root, this.resolve(requested)).split(path.sep).join('/');
  }

  async read(requested: string): Promise<string | null> {
    const abs = this.resolve(requested);
    try {
      return await readFile(abs, 'utf8');
    } catch (err) {
      if ((err as NodeJS.ErrnoException).code === 'ENOENT') return null;
      throw err;
    }
  }

  /** Apply a change and report lines added/removed. */
  async apply(requested: string, change: TextChange): Promise<{ linesAdded: number; linesRemoved: number }> {
    const abs = this.resolve(requested);
    const before = await this.read(requested);
    const after = applyChange(before, change);
    await mkdir(path.dirname(abs), { recursive: true });
    // Re-check after mkdir: a directory we just created can't be a link, but
    // an existing one could have been swapped in the meantime.
    const realDir = await realpath(path.dirname(abs));
    if (realDir !== this.root && !isInside(this.root, realDir)) {
      throw new SandboxViolation(`Escapes the worktree through a link: ${requested}`, requested);
    }
    await writeFile(abs, after, 'utf8');
    return diffStat(before, after);
  }

  /**
   * Delete a file (a revert taking back a file the agent created). Same
   * checks as a write: only inside the worktree, never .git or secrets.
   */
  async remove(requested: string): Promise<void> {
    await rm(this.resolve(requested), { force: true });
  }
}
