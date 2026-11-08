/**
 * Which later steps depend on a step? (BRIEF §10, Phase 2)
 *
 * Before the human reverts step 3 of 8, the app must show which later steps
 * rely on it. Reverting a step on its own can apply cleanly as text and still
 * break the program, so we look for two kinds of dependency:
 *
 *   rewrites   a later step changed lines this step wrote.
 *              A text fact, so it is labelled *verified*.
 *   uses       a later step uses a name this step introduced
 *              (const, function, class, type, an import…).
 *              A heuristic over the text, so it is labelled *inferred*.
 *
 * Dependencies are followed through chains: if step 4 uses step 3, and step 6
 * uses step 4, reverting step 3 lists both.
 *
 * Pure: the server reads file contents from the checkpoints and passes them in.
 */
import type { Confidence } from './domain.js';
import { diffLines } from './text-change.js';

/** One live step: a single agent write to one file. */
export interface StepChange {
  id: string;
  step: number;
  label: string;
  path: string;
  /** File content before and after the write; null = the file did not exist. */
  before: string | null;
  after: string | null;
}

export type DependencyReason =
  | { kind: 'rewrites'; on: string; confidence: Extract<Confidence, 'verified'> }
  | { kind: 'uses'; on: string; name: string; confidence: Extract<Confidence, 'inferred'> };

export interface Dependent {
  id: string;
  step: number;
  label: string;
  path: string;
  reasons: DependencyReason[];
}

const IDENT = '[A-Za-z_$][\\w$]*';
const DECLARATION = new RegExp(
  `\\b(export\\s+)?(?:default\\s+)?(?:async\\s+)?(?:const|let|var|function\\*?|class|interface|type|enum)\\s+(${IDENT})`,
  'g',
);
const IMPORT = /\bimport\s+(?:type\s+)?([^'";]*?)\s+from\s+['"][^'"]+['"]/g;
const EXPORT_LIST = /\bexport\s*\{([^}]*)\}/g;

export interface Declarations {
  /** Names declared locally (const, function…). */
  local: Set<string>;
  /** Names brought in by an import: the file now relies on another file. */
  imported: Set<string>;
  /** The subset of local names other files can use. */
  exported: Set<string>;
}

/** Strip `// comments` so a name mentioned in a comment doesn't count as a use. */
function code(text: string): string {
  return text.replace(/(^|[^:'"`])\/\/.*$/gm, '$1');
}

function splitNames(list: string): string[] {
  return list
    .split(',')
    .map((part) => part.trim().replace(/^type\s+/, ''))
    .filter(Boolean)
    .map((part) => part.split(/\s+as\s+/).at(-1)!.trim())
    .filter((name) => new RegExp(`^${IDENT}$`).test(name));
}

/** The names a piece of TypeScript (or a Vue <script>) declares. A heuristic, not a parser. */
export function declarations(text: string | null): Declarations {
  const result: Declarations = { local: new Set(), imported: new Set(), exported: new Set() };
  if (!text) return result;
  const src = code(text);
  // Imports first, then take them out of the text: in 'import { type T }',
  // T is not a local type declaration.
  for (const m of src.matchAll(IMPORT)) {
    const clause = m[1]!;
    const braces = /\{([^}]*)\}/.exec(clause);
    if (braces) splitNames(braces[1]!).forEach((n) => result.imported.add(n));
    const outside = clause.replace(/\{[^}]*\}/, '').replace(/\*\s+as\s+/, '');
    splitNames(outside).forEach((n) => result.imported.add(n));
  }
  const rest = src.replace(IMPORT, '');
  for (const m of rest.matchAll(DECLARATION)) {
    result.local.add(m[2]!);
    if (m[1]) result.exported.add(m[2]!);
  }
  for (const m of rest.matchAll(EXPORT_LIST)) splitNames(m[1]!).forEach((n) => result.exported.add(n));
  return result;
}

interface Analysed extends StepChange {
  added: string[];
  removed: string[];
  addedCode: string;
  /** Names that exist after this step and did not before, in this file. */
  introduced: Set<string>;
  /** The introduced names other files can import. */
  exportedIntroduced: Set<string>;
  /** Names this step (re)defines locally in its added lines: a redefinition is not a use. */
  redefines: Set<string>;
}

function analyse(c: StepChange): Analysed {
  const { added, removed } = diffLines(c.before, c.after);
  const before = declarations(c.before);
  const after = declarations(c.after);
  const had = new Set([...before.local, ...before.imported]);
  const introduced = new Set([...after.local, ...after.imported].filter((n) => !had.has(n)));
  const addedCode = code(added.join('\n'));
  return {
    ...c,
    added,
    removed,
    addedCode,
    introduced,
    exportedIntroduced: new Set([...introduced].filter((n) => after.exported.has(n))),
    redefines: declarations(addedCode).local,
  };
}

const mentions = (text: string, name: string) =>
  new RegExp(`(^|[^\\w$])${name.replace(/\$/g, '\\$')}($|[^\\w$])`).test(text);

/** Why `later` depends on `earlier`, or an empty list if it doesn't. */
function reasonsBetween(earlier: Analysed, later: Analysed): DependencyReason[] {
  const reasons: DependencyReason[] = [];
  if (earlier.path === later.path) {
    const wrote = new Set(earlier.added.map((l) => l.trim()).filter(Boolean));
    if (later.removed.some((l) => wrote.has(l.trim()))) {
      reasons.push({ kind: 'rewrites', on: earlier.id, confidence: 'verified' });
    }
  }
  // Inside the same file every introduced name is visible; across files only
  // the exported ones are (and the later file has to mention them).
  const visible = earlier.path === later.path ? earlier.introduced : earlier.exportedIntroduced;
  for (const name of visible) {
    if (later.redefines.has(name)) continue;
    if (mentions(later.addedCode, name)) {
      reasons.push({ kind: 'uses', on: earlier.id, name, confidence: 'inferred' });
    }
  }
  return reasons;
}

/**
 * The later steps that depend on any of `targetIds`, directly or through a
 * chain, oldest first. `changes` are the task's live steps, oldest first.
 * The targets themselves are not in the result.
 */
export function findDependents(changes: readonly StepChange[], targetIds: readonly string[]): Dependent[] {
  const analysed = changes.map(analyse);
  const inSet = new Set(targetIds);
  const firstTarget = analysed.findIndex((c) => inSet.has(c.id));
  if (firstTarget < 0) return [];
  const members: Analysed[] = [analysed[firstTarget]!];
  const dependents: Dependent[] = [];
  // Dependencies only point back in time, so one forward pass finds chains.
  for (const later of analysed.slice(firstTarget + 1)) {
    if (inSet.has(later.id)) {
      members.push(later);
      continue;
    }
    const reasons = members.flatMap((earlier) => reasonsBetween(earlier, later));
    if (reasons.length) {
      dependents.push({ id: later.id, step: later.step, label: later.label, path: later.path, reasons });
      members.push(later);
    }
  }
  return dependents;
}

/** One short human sentence per dependent: "uses emailMessage", "changes lines step 3 wrote". */
export function describeReasons(reasons: readonly DependencyReason[], stepOf: (id: string) => number | undefined): string {
  const uses = [...new Set(reasons.filter((r) => r.kind === 'uses').map((r) => (r as { name: string }).name))];
  const rewrites = [...new Set(reasons.filter((r) => r.kind === 'rewrites').map((r) => stepOf(r.on)))];
  const parts: string[] = [];
  if (rewrites.length) parts.push(`changes lines step ${rewrites.join(' and ')} wrote`);
  if (uses.length) parts.push(`uses ${uses.join(', ')}`);
  return parts.join('; ');
}
