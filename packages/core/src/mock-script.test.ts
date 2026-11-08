import { describe, expect, it } from 'vitest';
import type { EventType } from './events.js';
import { ScriptParseError, parseScript, playScript, type ScriptContext } from './mock-script.js';

const SCRIPT = [
  '# A tiny script: comments and blank lines are allowed.',
  '',
  '{"script":"tiny","title":"Tiny"}',
  '{"do":"spawn","agent":"a1","name":"Tiny","model":"m","color":"agent-1"}',
  '{"after":100,"do":"plan","agent":"a1","steps":["Look","Change"]}',
  '{"do":"read","agent":"a1","path":"src/a.ts"}',
  '{"do":"tick","agent":"a1","step":1}',
  '{"do":"write","agent":"a1","path":"src/a.ts","append":"x\\n","intent":"Add x"}',
  '{"do":"ask","agent":"a1","id":"q1","text":"Ok?","options":["yes","no"],"recommended":"yes","cost":"low"}',
  '{"do":"finish","agent":"a1"}',
].join('\n');

function fakeContext(answer = 'yes') {
  const emitted: { type: EventType; payload: unknown }[] = [];
  const slept: number[] = [];
  const ctx: ScriptContext = {
    spawnAgent: (alias) => `real-${alias}`,
    emit: (_id, type, payload) => void emitted.push({ type, payload }),
    // The host records each write (the server also checkpoints it).
    writeFile: async (_id, path, _change, meta) => void emitted.push({ type: 'file.written', payload: { path, ...meta } }),
    ask: async (_id, q) => {
      emitted.push({ type: 'question.asked', payload: q });
      return { answer, defaulted: false };
    },
    sleep: async (ms) => void slept.push(ms),
    questionId: (id) => `run1-${id}`,
  };
  return { ctx, emitted, slept };
}

describe('parseScript', () => {
  it('reads the header and steps, applying defaults', () => {
    const s = parseScript(SCRIPT);
    expect(s.header.script).toBe('tiny');
    expect(s.steps).toHaveLength(7);
    expect(s.steps[0]).toMatchObject({ do: 'spawn', role: 'lead', after: 0 });
  });

  it('reports the line number of a bad step', () => {
    const bad = '{"script":"x","title":"X"}\n{"do":"teleport","agent":"a1"}';
    expect(() => parseScript(bad)).toThrow(ScriptParseError);
    expect(() => parseScript(bad)).toThrow(/line 2/);
  });
});

describe('playScript', () => {
  it('turns steps into events, in order', async () => {
    const { ctx, emitted } = fakeContext();
    await playScript(parseScript(SCRIPT), ctx, { speed: 0 });
    expect(emitted.map((e) => e.type)).toEqual([
      'plan.proposed',
      'file.read',
      'plan.step_ticked',
      'file.written',
      'agent.state_changed', // → waiting
      'question.asked',
      'agent.state_changed', // → working
      'agent.now_changed',
      'agent.state_changed', // → done_unreviewed
    ]);
    expect(emitted.at(-1)!.payload).toEqual({ to: 'done_unreviewed', reason: undefined });
    expect(emitted[5]!.payload).toMatchObject({ questionId: 'run1-q1' });
  });

  it('scales delays by speed', async () => {
    const { ctx, slept } = fakeContext();
    await playScript(parseScript(SCRIPT), ctx, { speed: 0.5 });
    expect(slept).toEqual([50]);
  });

  it('plays a conditional step only when the earlier answer matches', async () => {
    const branching = [
      '{"script":"b","title":"B"}',
      '{"do":"spawn","agent":"a1","name":"B","model":"m","color":"agent-1"}',
      '{"do":"ask","agent":"a1","id":"q","text":"?","options":["yes","no"],"recommended":"yes","cost":"low"}',
      '{"do":"notice","agent":"a1","if":{"q":"q","is":"yes"},"text":"went yes"}',
      '{"do":"notice","agent":"a1","if":{"q":"q","is":"no"},"text":"went no"}',
    ].join('\n');
    const { ctx, emitted } = fakeContext('no');
    await playScript(parseScript(branching), ctx, { speed: 0 });
    const notices = emitted.filter((e) => e.type === 'rule.notice').map((e) => e.payload);
    expect(notices).toEqual([{ text: 'went no' }]);
  });

  it('stops when aborted', async () => {
    const { ctx, emitted } = fakeContext();
    await playScript(parseScript(SCRIPT), ctx, { speed: 0, signal: { aborted: true } });
    expect(emitted).toEqual([]);
  });
});
