import { describe, expect, it } from 'vitest';
import { declarations, describeReasons, findDependents, type StepChange } from './dependencies.js';
import { diffLines } from './text-change.js';

/** Build a chain of steps; each step's `before` is the previous content of its file. */
function steps(...writes: { path: string; after: string | null; label?: string }[]): StepChange[] {
  const current = new Map<string, string | null>();
  return writes.map((w, i) => {
    const before = current.get(w.path) ?? null;
    current.set(w.path, w.after);
    return { id: `s${i + 1}`, step: i + 1, label: w.label ?? `step ${i + 1}`, path: w.path, before, after: w.after };
  });
}

const VALIDATE = "export function isEmail(v: string) { return /@/.test(v); }\nexport function emailError(v: string) { return isEmail(v) ? '' : 'Bad'; }\nconst INTERNAL = 1;\n";
const FORM0 = "import { ref } from 'vue';\nconst email = ref('');\nconst nameError = ref('');\nfunction submit() {\n  if (nameError.value) return;\n}\n";
const FORM1 = FORM0.replace("import { ref } from 'vue';", "import { ref } from 'vue';\nimport { emailError } from './validate';");
const FORM2 = FORM1.replace("const nameError = ref('');", "const nameError = ref('');\nconst emailMessage = emailError(email.value);");
const FORM3 = FORM2.replace('if (nameError.value) return;', 'if (nameError.value || emailMessage) return;');

describe('diffLines', () => {
  it('reports added and removed lines by content', () => {
    expect(diffLines('a\nb\nc\n', 'a\nB\nc\nd\n')).toEqual({ added: ['B', 'd'], removed: ['b'] });
    expect(diffLines(null, 'x\n')).toEqual({ added: ['x'], removed: [] });
  });
});

describe('declarations', () => {
  it.each([
    ['const a = 1; let b; var c;', ['a', 'b', 'c'], [], []],
    ['export function f() {}\nexport const g = 1;\nclass K {}', ['f', 'g', 'K'], ['f', 'g'], []],
    ["import { x, y as z, type T } from './m';", [], [], ['x', 'z', 'T']],
    ["import D, { e } from 'v';\nimport * as ns from 'n';", [], [], ['D', 'e', 'ns']],
    ['const a = 1;\nexport { a };', ['a'], ['a'], []],
    ['// const commented = 1\nconst real = 2;', ['real'], [], []],
  ])('%s', (src, local, exported, imported) => {
    const d = declarations(src);
    expect([...d.local].sort()).toEqual([...local].sort());
    expect([...d.exported].sort()).toEqual([...exported].sort());
    expect([...d.imported].sort()).toEqual([...imported].sort());
  });
});

describe('findDependents', () => {
  const chain = steps(
    { path: 'validate.ts', after: VALIDATE, label: 'Add isEmail and emailError' },
    { path: 'Form.vue', after: FORM1, label: 'Import emailError' },
    { path: 'Form.vue', after: FORM2, label: 'Compute the email message' },
    { path: 'Form.vue', after: FORM3, label: 'Block submit while the email is invalid' },
    { path: 'README.md', after: '# Docs\n', label: 'Unrelated docs' },
  );

  it('step 3 of 5: the step that uses its new name depends on it; the unrelated one does not', () => {
    const deps = findDependents(chain, ['s3']);
    expect(deps.map((d) => d.step)).toEqual([4]);
    expect(deps[0]!.reasons).toEqual([{ kind: 'uses', on: 's3', name: 'emailMessage', confidence: 'inferred' }]);
  });

  it('follows chains: reverting step 1 takes the import and everything built on it', () => {
    const deps = findDependents(chain, ['s1']);
    expect(deps.map((d) => d.step)).toEqual([2, 3, 4]);
    expect(deps[0]!.reasons[0]).toMatchObject({ kind: 'uses', name: 'emailError', on: 's1' });
  });

  it('the last step has no dependents', () => {
    expect(findDependents(chain, ['s5'])).toEqual([]);
  });

  it('a later step that changes lines this step wrote depends on it (verified)', () => {
    const fix = steps(
      { path: 'v.ts', after: 'const RULE = /a/;\n' },
      { path: 'v.ts', after: 'const RULE = /b/;\n' },
    );
    expect(findDependents(fix, ['s1'])[0]!.reasons).toEqual([{ kind: 'rewrites', on: 's1', confidence: 'verified' }]);
  });

  it('a private name is invisible from another file', () => {
    const other = steps(
      { path: 'validate.ts', after: VALIDATE },
      { path: 'other.ts', after: 'const x = INTERNAL;\n' },
    );
    expect(findDependents(other, ['s1'])).toEqual([]);
  });

  it('declaring the same name again elsewhere is not a use', () => {
    const twice = steps(
      { path: 'Signup.vue', after: 'const emailMessage = 1;\n' },
      { path: 'Signup.vue', after: 'const emailMessage = 1;\nconst x = 2;\n' },
      { path: 'Login.vue', after: 'const emailMessage = 3;\n' },
    );
    expect(findDependents(twice, ['s1'])).toEqual([]);
  });

  it('a file revert targets several steps; only the others are listed', () => {
    const deps = findDependents(chain, ['s2', 's3', 's4']);
    expect(deps).toEqual([]);
  });

  it('says it in one short sentence', () => {
    const sentence = describeReasons(
      [
        { kind: 'uses', on: 's1', name: 'RULE', confidence: 'inferred' },
        { kind: 'rewrites', on: 's1', confidence: 'verified' },
        { kind: 'uses', on: 's2', name: 'RULE', confidence: 'inferred' },
      ],
      (id) => Number(id.slice(1)),
    );
    expect(sentence).toBe('changes lines step 1 wrote; uses RULE');
  });
});
