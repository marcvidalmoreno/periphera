import type { NewEvent, PeripheraEvent } from './events.js';

/**
 * Turns NewEvents into stored events the way the log would: adds seq, id, ts.
 * Time advances one second per event so chapters get distinct timestamps.
 */
export function stamp(events: NewEvent[], startSeq = 1): PeripheraEvent[] {
  const t0 = Date.parse('2026-11-08T10:00:00Z');
  return events.map(
    (e, i) =>
      ({
        ...e,
        id: `e${startSeq + i}`,
        seq: startSeq + i,
        ts: new Date(t0 + (startSeq + i) * 1000).toISOString(),
        v: 1,
      }) as PeripheraEvent,
  );
}

export const S = 'sess-1';
export const T = 'task-1';
export const A = 'agent-1';

export function spawn(agentId = A, name = 'Validator'): NewEvent {
  return {
    type: 'agent.spawned',
    sessionId: S,
    taskId: T,
    agentId,
    payload: { name, role: 'lead', model: 'claude-sonnet-5-5', colorToken: 'agent-1', runId: 'run-1' },
  };
}

/** Shorthand for an event from agent A (or another agent, or the human: null). */
export function ev(type: NewEvent['type'], payload: unknown, agentId: string | null = A): NewEvent {
  return { type, sessionId: S, taskId: T, agentId: agentId ?? undefined, payload } as NewEvent;
}
