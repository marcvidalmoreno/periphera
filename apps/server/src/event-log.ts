/**
 * The event log: the only place where facts are written.
 *
 * append() validates, stamps (id, seq, ts, v), stores, then notifies
 * subscribers (the SSE stream, the live projection, waiting runs).
 * Nothing else in the server mutates state; everything else reads.
 */
import { randomUUID } from 'node:crypto';
import type { DatabaseSync, StatementSync } from 'node:sqlite';
import {
  SCHEMA_VERSION,
  initialState,
  reduce,
  validateNewEvent,
  type NewEvent,
  type PeripheraEvent,
  type ProjectionState,
} from '@periphera/core';

type Row = {
  seq: number;
  id: string;
  ts: string;
  v: number;
  session_id: string;
  task_id: string | null;
  agent_id: string | null;
  type: string;
  payload: string;
};

function fromRow(r: Row): PeripheraEvent {
  return {
    seq: Number(r.seq),
    id: r.id,
    ts: r.ts,
    v: Number(r.v),
    sessionId: r.session_id,
    ...(r.task_id ? { taskId: r.task_id } : {}),
    ...(r.agent_id ? { agentId: r.agent_id } : {}),
    type: r.type,
    payload: JSON.parse(r.payload),
  } as PeripheraEvent;
}

export type Listener = (event: PeripheraEvent) => void;

export class EventLog {
  private readonly listeners = new Set<Listener>();
  private readonly insert: StatementSync;
  private readonly selectSince: StatementSync;

  constructor(
    private readonly db: DatabaseSync,
    private readonly now: () => Date = () => new Date(),
  ) {
    this.insert = db.prepare(
      `INSERT INTO events (id, ts, v, session_id, task_id, agent_id, type, payload)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?) RETURNING seq`,
    );
    this.selectSince = db.prepare(`SELECT * FROM events WHERE seq > ? ORDER BY seq`);
  }

  /** Validate and store one event. Throws EventValidationError on bad input. */
  append(input: NewEvent | unknown): PeripheraEvent {
    const e = validateNewEvent(input);
    const id = randomUUID();
    const ts = this.now().toISOString();
    const { seq } = this.insert.get(
      id,
      ts,
      SCHEMA_VERSION,
      e.sessionId,
      e.taskId ?? null,
      e.agentId ?? null,
      e.type,
      JSON.stringify(e.payload),
    ) as { seq: number };
    const stored = { ...e, id, ts, v: SCHEMA_VERSION, seq: Number(seq) } as PeripheraEvent;
    for (const listener of this.listeners) listener(stored);
    return stored;
  }

  /** Every event after `seq` (0 = from the beginning), in order. */
  since(seq = 0): PeripheraEvent[] {
    return (this.selectSince.all(seq) as Row[]).map(fromRow);
  }

  /** Subscribe to new events. Returns the unsubscribe function. */
  subscribe(listener: Listener): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }
}

/**
 * The server's own copy of the projection, kept current as events arrive.
 * Built with the same reduce() the browser uses.
 */
export class LiveProjection {
  private current: ProjectionState;

  constructor(log: EventLog) {
    this.current = log.since(0).reduce(reduce, initialState());
    log.subscribe((e) => {
      this.current = reduce(this.current, e);
    });
  }

  get state(): ProjectionState {
    return this.current;
  }
}
