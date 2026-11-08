import { describe, expect, it } from 'vitest';
import { agentsInOrder, initialState, openQuestions, project, reduce, reviewDebt } from './reduce.js';
import { A, ev, spawn, stamp } from './test-helpers.js';

describe('reduce', () => {
  it('spawns an agent in the planning state', () => {
    const s = project(stamp([spawn()]));
    expect(s.agents[A]).toMatchObject({ name: 'Validator', state: 'planning', now: 'Starting up' });
    expect(s.lastSeq).toBe(1);
  });

  it('tracks state, the "now" sentence and when the state began', () => {
    const events = stamp([
      spawn(),
      ev('agent.state_changed', { to: 'working' }),
      ev('agent.now_changed', { now: 'Editing SignupForm.vue' }),
    ]);
    const s = project(events);
    expect(s.agents[A]).toMatchObject({ state: 'working', now: 'Editing SignupForm.vue' });
    expect(s.agents[A]!.stateSince).toBe(events[1]!.ts);
  });

  it('keeps touched files unique and sums line counts', () => {
    const s = project(
      stamp([
        spawn(),
        ev('file.read', { path: 'a.ts' }),
        ev('file.read', { path: 'a.ts' }),
        ev('file.written', { path: 'b.ts', linesAdded: 3, linesRemoved: 1 }),
        ev('file.written', { path: 'b.ts', linesAdded: 2, linesRemoved: 0 }),
      ]),
    );
    expect(s.agents[A]).toMatchObject({
      filesRead: ['a.ts'],
      filesWritten: ['b.ts'],
      linesAdded: 5,
      linesRemoved: 1,
    });
  });

  it('ticks plan steps', () => {
    const s = project(
      stamp([
        spawn(),
        ev('plan.proposed', { steps: [{ id: 's1', text: 'Read' }, { id: 's2', text: 'Write' }] }),
        ev('plan.step_ticked', { stepId: 's1' }),
      ]),
    );
    expect(s.agents[A]!.plan.map((p) => p.done)).toEqual([true, false]);
  });

  it('opens a question, then closes it on the first answer only', () => {
    const q = {
      questionId: 'q1',
      text: 'Mock or real?',
      options: ['mock', 'real'],
      recommended: 'mock',
      costIfWrong: 'low',
      blocks: 2,
    };
    const s = project(
      stamp([
        spawn(),
        ev('question.asked', q),
        ev('question.answered', { questionId: 'q1', answer: 'real' }),
        ev('question.defaulted', { questionId: 'q1', answer: 'mock' }), // too late: ignored
      ]),
    );
    expect(s.questions.q1).toMatchObject({ status: 'answered', answer: 'real' });
    expect(s.agents[A]!.openQuestionId).toBeUndefined();
    expect(openQuestions(s)).toEqual([]);
  });

  it('closes a withdrawn question without an answer', () => {
    const q = { questionId: 'q1', text: '?', options: ['a', 'b'], recommended: 'a', costIfWrong: 'low', blocks: 1 };
    const s = project(
      stamp([spawn(), ev('question.asked', q), ev('question.withdrawn', { questionId: 'q1', reason: 'restart' })]),
    );
    expect(s.questions.q1).toMatchObject({ status: 'withdrawn', answer: undefined });
    expect(s.agents[A]!.openQuestionId).toBeUndefined();
    expect(openQuestions(s)).toEqual([]);
  });

  it('ranks open questions by cost if wrong, then by work blocked', () => {
    const ask = (id: string, costIfWrong: string, blocks: number) =>
      ev('question.asked', { questionId: id, text: id, options: ['a', 'b'], recommended: 'a', costIfWrong, blocks });
    const s = project(stamp([spawn(), ask('cheap', 'low', 9), ask('risky', 'high', 1), ask('mid', 'medium', 1)]));
    expect(openQuestions(s).map((q) => q.id)).toEqual(['risky', 'mid', 'cheap']);
  });

  it('counts review debt and clears it when reviewed', () => {
    const done = stamp([spawn(), ev('agent.state_changed', { to: 'done_unreviewed' })]);
    expect(reviewDebt(project(done))).toBe(1);
    const reviewed = [...done, ...stamp([ev('review.marked', { agentId: A }, undefined)], 3)];
    expect(project(reviewed).agents[A]!.state).toBe('done');
    expect(reviewDebt(project(reviewed))).toBe(0);
  });

  it('is idempotent: replaying an old event changes nothing', () => {
    const events = stamp([spawn(), ev('agent.state_changed', { to: 'working' })]);
    const s = project(events);
    expect(reduce(s, events[0]!)).toBe(s);
  });

  it('ignores events for agents it has never seen', () => {
    const s = project(stamp([ev('agent.now_changed', { now: 'ghost' }, 'nobody')]));
    expect(s.agents).toEqual({});
    expect(s.lastSeq).toBe(1);
  });

  it('keeps agents in spawn order', () => {
    const s = project(stamp([spawn('b', 'B'), spawn('a', 'A')]));
    expect(agentsInOrder(s).map((a) => a.id)).toEqual(['b', 'a']);
  });

  it('gives the same state whether folded in one go or event by event', () => {
    const events = stamp([spawn(), ev('agent.state_changed', { to: 'working' }), ev('file.read', { path: 'x' })]);
    let incremental = initialState();
    for (const e of events) incremental = reduce(incremental, e);
    expect(incremental).toEqual(project(events));
  });
});
