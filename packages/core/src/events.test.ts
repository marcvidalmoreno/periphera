import { describe, expect, it } from 'vitest';
import { EventValidationError, validateNewEvent } from './events.js';

describe('validateNewEvent', () => {
  it('accepts a well-formed event and applies payload defaults', () => {
    const e = validateNewEvent({
      type: 'tool.requested',
      sessionId: 's',
      payload: { toolUseId: 't1', tool: 'Read' },
    });
    expect(e.payload).toEqual({ toolUseId: 't1', tool: 'Read', paths: [] });
  });

  it.each([
    ['an unknown type', { type: 'agent.danced', sessionId: 's', payload: {} }],
    ['a missing session', { type: 'file.read', payload: { path: 'a' } }],
    ['a wrong payload field', { type: 'file.read', sessionId: 's', payload: { file: 'a' } }],
    ['a seventh state', { type: 'agent.state_changed', sessionId: 's', payload: { to: 'sleeping' } }],
    [
      'a question with one option',
      {
        type: 'question.asked',
        sessionId: 's',
        payload: { questionId: 'q', text: '?', options: ['only'], recommended: 'only', costIfWrong: 'low', blocks: 1 },
      },
    ],
  ])('rejects %s', (_label, input) => {
    expect(() => validateNewEvent(input)).toThrow(EventValidationError);
  });
});
