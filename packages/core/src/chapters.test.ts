import { describe, expect, it } from 'vitest';
import { chaptersFor, dominantFolder, folderOf } from './chapters.js';
import { A, ev, spawn, stamp } from './test-helpers.js';

describe('folders', () => {
  it('finds the folder of a path, with either slash', () => {
    expect(folderOf('src/auth/session.ts')).toBe('src/auth');
    expect(folderOf('src\\auth\\session.ts')).toBe('src/auth');
    expect(folderOf('README.md')).toBe('.');
  });

  it('names the dominant folder and how many others', () => {
    expect(dominantFolder(['src/a/1', 'src/a/2', 'src/b/3'])).toBe('src/a and 1 more');
  });
});

describe('chaptersFor', () => {
  it('chunks reads into one line (the BRIEF §3 example)', () => {
    const reads = Array.from({ length: 14 }, (_, i) => ev('file.read', { path: `src/auth/f${i}.ts` }));
    const ch = chaptersFor(stamp([spawn(), ...reads]), A);
    expect(ch.map((c) => c.title)).toEqual(['Explored src/auth: 14 files read, 0 changed']);
  });

  it('closes an activity chapter when a plan step is ticked, and attaches the step', () => {
    const ch = chaptersFor(
      stamp([
        spawn(),
        ev('plan.proposed', { steps: [{ id: 's1', text: 'Add validator' }] }),
        ev('file.read', { path: 'src/components/Form.vue' }),
        ev('file.written', {
          path: 'src/utils/validate.ts',
          linesAdded: 10,
          linesRemoved: 0,
          intent: 'Add isEmail()',
        }),
        ev('plan.step_ticked', { stepId: 's1' }),
      ]),
      A,
    );
    expect(ch.map((c) => c.title)).toEqual([
      'Proposed a plan: 1 step',
      'Edited src/utils: 1 file changed, 1 read',
    ]);
    expect(ch[1]!.step).toBe('Add validator');
    expect(ch[1]!.detail).toEqual(['Add isEmail()']);
  });

  it('attaches a step ticked after a milestone to that milestone, not a new line', () => {
    const ch = chaptersFor(
      stamp([
        spawn(),
        ev('plan.proposed', { steps: [{ id: 's1', text: 'Test it' }] }),
        ev('test.ran', { passed: 3, failed: 0, summary: 'ok' }),
        ev('plan.step_ticked', { stepId: 's1' }),
      ]),
      A,
    );
    expect(ch.map((c) => [c.title, c.step])).toEqual([
      ['Proposed a plan: 1 step', undefined],
      ['Tests: 3 passed, 0 failed', 'Test it'],
    ]);
  });

  it('gives milestones their own chapter with a tone', () => {
    const ch = chaptersFor(
      stamp([
        spawn(),
        ev('file.read', { path: 'a/b.ts' }),
        ev('test.ran', { passed: 4, failed: 1, summary: 'email format test failed' }),
        ev('agent.state_changed', { to: 'done_unreviewed' }),
      ]),
      A,
    );
    expect(ch.map((c) => [c.kind, c.tone])).toEqual([
      ['activity', 'neutral'],
      ['test', 'critical'],
      ['state', 'good'],
    ]);
  });

  it('annotates a question with the human answer, or with the default taken', () => {
    const ask = (id: string) =>
      ev('question.asked', {
        questionId: id,
        text: 'Mock?',
        options: ['mock', 'real'],
        recommended: 'mock',
        costIfWrong: 'low',
        blocks: 1,
      });
    const ch = chaptersFor(
      stamp([
        spawn(),
        ask('q1'),
        ev('question.answered', { questionId: 'q1', answer: 'real' }, undefined),
        ask('q2'),
        ev('question.defaulted', { questionId: 'q2', answer: 'mock' }, undefined),
      ]),
      A,
    );
    expect(ch[0]!.title).toBe('Asked: Mock? → You chose "real"');
    expect(ch[1]!.title).toMatch(/No answer in time: took the recommended "mock".*assumption/);
    expect(ch.every((c) => c.tone === 'neutral')).toBe(true);
  });

  it('ignores other agents', () => {
    const ch = chaptersFor(stamp([spawn(), spawn('other'), ev('file.read', { path: 'x/y' }, 'other')]), A);
    expect(ch).toEqual([]);
  });
});
