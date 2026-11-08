/**
 * Workspaces: where agents work, far away from your real branches.
 *
 *   demo/sample-app/                  tracked template (in this repo)
 *        │ copy + git init (once per session)
 *        ▼
 *   .periphera/repos/<session>/       throwaway repo, gitignored
 *        │ git worktree add --detach (once per task)
 *        ▼
 *   .periphera/worktrees/<task>/      the only place an agent may write
 *
 * Worktrees are created with --detach, so no branch is created anywhere.
 * Checkpoints are hidden refs (refs/handshake/<task>/<n>): see checkpoints.ts.
 */
import { execFile } from 'node:child_process';
import { cp, mkdir, readdir, readFile, stat } from 'node:fs/promises';
import path from 'node:path';
import { promisify } from 'node:util';

const run = promisify(execFile);

/** Placeholder identity for commits inside the throwaway demo repos. */
const DEMO_GIT_IDENTITY = ['-c', 'user.name=Periphera demo', '-c', 'user.email=demo@periphera.invalid'];

/** Never copied into a workspace and never shown on the map. */
const EXCLUDED = new Set(['node_modules', '.git', 'dist']);
const isSecret = (name: string) => name.toLowerCase().startsWith('.env');

export async function git(cwd: string, ...args: string[]): Promise<string> {
  return (await gitRaw(cwd, args)).trim();
}

/**
 * git with options: extra environment (a temporary index, for example), and
 * the output untrimmed (file contents keep their final newline).
 */
export async function gitRaw(cwd: string, args: string[], opts: { env?: Record<string, string> } = {}): Promise<string> {
  const { stdout } = await run('git', ['-C', cwd, ...DEMO_GIT_IDENTITY, ...args], {
    windowsHide: true,
    maxBuffer: 16 * 1024 * 1024,
    env: opts.env ? { ...process.env, ...opts.env } : undefined,
  });
  return stdout;
}

export interface TreeNode {
  name: string;
  path: string; // repo-relative, forward slashes
  lines?: number; // files only
  children?: TreeNode[]; // folders only
}

export class Workspace {
  readonly reposDir: string;
  readonly worktreesDir: string;

  constructor(
    dataDir: string,
    private readonly templateDir: string,
  ) {
    this.reposDir = path.join(dataDir, 'repos');
    this.worktreesDir = path.join(dataDir, 'worktrees');
  }

  /** Copy the template into a fresh repo with one "baseline" commit. */
  async createSessionRepo(sessionId: string): Promise<string> {
    const repo = path.join(this.reposDir, sessionId);
    await mkdir(repo, { recursive: true });
    await cp(this.templateDir, repo, {
      recursive: true,
      filter: (src) => {
        const name = path.basename(src);
        return !EXCLUDED.has(name) && !isSecret(name);
      },
    });
    await git(repo, 'init', '-q', '-b', 'main');
    // Files on disk must be byte-identical to the checkpoints, or undo would
    // compare CRLF with LF. A global core.autocrlf=true (common on Windows)
    // would otherwise convert on checkout. This setting is local to the
    // throwaway repo and its worktrees.
    await git(repo, 'config', 'core.autocrlf', 'false');
    await git(repo, 'add', '-A');
    await git(repo, 'commit', '-q', '-m', 'Baseline: demo app as the agents found it');
    return repo;
  }

  /** One detached worktree per task. Returns its path and the commit it starts from. */
  async createWorktree(repo: string, taskId: string): Promise<{ worktreePath: string; baseRef: string }> {
    const worktreePath = path.join(this.worktreesDir, taskId);
    await mkdir(this.worktreesDir, { recursive: true });
    await git(repo, 'worktree', 'add', '-q', '--detach', worktreePath, 'HEAD');
    const baseRef = await git(worktreePath, 'rev-parse', 'HEAD');
    return { worktreePath, baseRef };
  }
}

/** File tree with line counts, for the code map. Skips secrets and tooling folders. */
export async function readTree(root: string, rel = ''): Promise<TreeNode> {
  const abs = path.join(root, rel);
  const entries = await readdir(abs, { withFileTypes: true });
  const children: TreeNode[] = [];
  for (const entry of entries.sort((a, b) => a.name.localeCompare(b.name))) {
    if (EXCLUDED.has(entry.name) || isSecret(entry.name)) continue;
    const childRel = rel ? `${rel}/${entry.name}` : entry.name;
    if (entry.isDirectory()) {
      children.push(await readTree(root, childRel));
    } else if (entry.isFile()) {
      const size = (await stat(path.join(root, childRel))).size;
      const lines = size > 512_000 ? 1 : (await readFile(path.join(root, childRel), 'utf8')).split('\n').length;
      children.push({ name: entry.name, path: childRel, lines });
    }
  }
  return { name: rel ? path.basename(rel) : '.', path: rel, children };
}
