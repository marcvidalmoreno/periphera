/**
 * Pure helpers for file changes: apply a change to some text, and count the
 * lines it added and removed. Kept here (not in the server) so a future
 * in-browser demo can run mock scripts against in-memory files.
 */

export type TextChange =
  | { kind: 'content'; content: string }
  | { kind: 'replace'; find: string; with: string }
  | { kind: 'append'; text: string };

export class ChangeNotApplicableError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'ChangeNotApplicableError';
  }
}

/** `before` is null when the file does not exist yet. */
export function applyChange(before: string | null, change: TextChange): string {
  switch (change.kind) {
    case 'content':
      return change.content;
    case 'append':
      return (before ?? '') + change.text;
    case 'replace': {
      if (before === null) throw new ChangeNotApplicableError('Cannot replace text in a file that does not exist');
      const at = before.indexOf(change.find);
      if (at < 0) throw new ChangeNotApplicableError(`Text to replace not found: "${change.find.slice(0, 40)}"`);
      return before.slice(0, at) + change.with + before.slice(at + change.find.length);
    }
  }
}

function lines(text: string | null): string[] {
  if (!text) return [];
  const l = text.split('\n');
  if (l.at(-1) === '') l.pop(); // trailing newline is not a line
  return l;
}

/**
 * Which lines a change added and removed (by content), using the longest
 * common subsequence. The dependency analysis compares these between steps.
 */
export function diffLines(before: string | null, after: string | null): { added: string[]; removed: string[] } {
  const a = lines(before);
  const b = lines(after);
  // Full table so we can walk back through it; demo files are small.
  const t: number[][] = Array.from({ length: a.length + 1 }, () => new Array<number>(b.length + 1).fill(0));
  for (let i = a.length - 1; i >= 0; i--) {
    for (let j = b.length - 1; j >= 0; j--) {
      t[i]![j] = a[i] === b[j] ? t[i + 1]![j + 1]! + 1 : Math.max(t[i + 1]![j]!, t[i]![j + 1]!);
    }
  }
  const added: string[] = [];
  const removed: string[] = [];
  let i = 0;
  let j = 0;
  while (i < a.length && j < b.length) {
    if (a[i] === b[j]) {
      i++;
      j++;
    } else if (t[i + 1]![j]! >= t[i]![j + 1]!) {
      removed.push(a[i++]!);
    } else {
      added.push(b[j++]!);
    }
  }
  while (i < a.length) removed.push(a[i++]!);
  while (j < b.length) added.push(b[j++]!);
  return { added, removed };
}

/**
 * Lines added/removed, like `git diff --stat`. Uses the longest common
 * subsequence of lines; fine for the small files agents touch in the demo.
 */
export function diffStat(before: string | null, after: string): { linesAdded: number; linesRemoved: number } {
  const a = lines(before);
  const b = lines(after);
  // Classic DP table, one row at a time to keep memory small.
  let prev = new Array<number>(b.length + 1).fill(0);
  for (let i = 1; i <= a.length; i++) {
    const row = new Array<number>(b.length + 1).fill(0);
    for (let j = 1; j <= b.length; j++) {
      row[j] = a[i - 1] === b[j - 1] ? prev[j - 1]! + 1 : Math.max(prev[j]!, row[j - 1]!);
    }
    prev = row;
  }
  const common = prev[b.length]!;
  return { linesAdded: b.length - common, linesRemoved: a.length - common };
}
