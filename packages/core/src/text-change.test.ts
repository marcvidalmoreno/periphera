import { describe, expect, it } from 'vitest';
import { ChangeNotApplicableError, applyChange, diffStat } from './text-change.js';

describe('applyChange', () => {
  it('creates, appends and replaces', () => {
    expect(applyChange(null, { kind: 'content', content: 'a\n' })).toBe('a\n');
    expect(applyChange('a\n', { kind: 'append', text: 'b\n' })).toBe('a\nb\n');
    expect(applyChange('let x = 1;', { kind: 'replace', find: '1', with: '2' })).toBe('let x = 2;');
  });

  it('refuses a replace whose anchor text is missing', () => {
    expect(() => applyChange('abc', { kind: 'replace', find: 'zzz', with: 'y' })).toThrow(ChangeNotApplicableError);
    expect(() => applyChange(null, { kind: 'replace', find: 'a', with: 'b' })).toThrow(ChangeNotApplicableError);
  });
});

describe('diffStat', () => {
  it.each([
    ['a new file', null, 'a\nb\n', 2, 0],
    ['no change', 'a\nb\n', 'a\nb\n', 0, 0],
    ['one line edited', 'a\nb\nc\n', 'a\nB\nc\n', 1, 1],
    ['a line inserted', 'a\nc\n', 'a\nb\nc\n', 1, 0],
    ['an emptied file', 'a\nb\n', '', 0, 2],
  ] as const)('counts %s', (_label, before, after, added, removed) => {
    expect(diffStat(before, after)).toEqual({ linesAdded: added, linesRemoved: removed });
  });
});
