import { mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { SandboxFs, SandboxViolation } from './sandbox-fs.js';

describe('SandboxFs', () => {
  let base: string;
  let root: string;
  let fs: SandboxFs;

  beforeEach(() => {
    base = mkdtempSync(path.join(tmpdir(), 'periphera-sandbox-'));
    root = path.join(base, 'worktree');
    mkdirSync(path.join(root, 'src'), { recursive: true });
    writeFileSync(path.join(root, 'src', 'a.ts'), 'one\n');
    fs = new SandboxFs(root);
  });
  afterEach(() => rmSync(base, { recursive: true, force: true }));

  it('writes inside the worktree and reports the diff stat', async () => {
    expect(await fs.apply('src/a.ts', { kind: 'append', text: 'two\n' })).toEqual({ linesAdded: 1, linesRemoved: 0 });
    expect(readFileSync(path.join(root, 'src', 'a.ts'), 'utf8')).toBe('one\ntwo\n');
  });

  it('creates missing folders for new files', async () => {
    await fs.apply('src/new/deep.ts', { kind: 'content', content: 'x\n' });
    expect(readFileSync(path.join(root, 'src', 'new', 'deep.ts'), 'utf8')).toBe('x\n');
  });

  it('accepts Windows separators and absolute paths that stay inside', () => {
    expect(fs.relative('src\\a.ts')).toBe('src/a.ts');
    expect(fs.relative(path.join(root, 'src', 'a.ts'))).toBe('src/a.ts');
  });

  it.each([
    ['a parent-directory escape', '../outside.txt'],
    ['a sneaky escape', 'src/../../outside.txt'],
    ['an absolute path elsewhere', path.join(tmpdir(), 'elsewhere.txt')],
    ['the worktree root itself', '.'],
    ['git internals', '.git/config'],
    ['a secrets file', '.env'],
    ['a nested secrets file', 'config/.env.local'],
  ])('refuses %s', async (_label, requested) => {
    await expect(fs.apply(requested, { kind: 'content', content: 'x' })).rejects.toThrow(SandboxViolation);
  });

  it('refuses to follow a link that points outside', async (ctx) => {
    const outside = path.join(base, 'outside');
    mkdirSync(outside);
    try {
      symlinkSync(outside, path.join(root, 'link'), 'junction');
    } catch {
      ctx.skip(); // creating links can need extra rights on Windows
    }
    await expect(fs.apply('link/evil.txt', { kind: 'content', content: 'x' })).rejects.toThrow(SandboxViolation);
  });
});
