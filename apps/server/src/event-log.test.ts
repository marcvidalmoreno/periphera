import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { EventValidationError, type PeripheraEvent } from '@periphera/core';
import { openDatabase } from './db.js';
import { EventLog, LiveProjection } from './event-log.js';

const created = (sessionId = 's1') => ({
  type: 'session.created' as const,
  sessionId,
  payload: { name: 'Demo', repoPath: '.periphera/repos/s1' },
});

describe('EventLog', () => {
  const dirs: string[] = [];
  afterEach(() => dirs.splice(0).forEach((d) => rmSync(d, { recursive: true, force: true })));

  it('stamps events with an increasing seq, an id and a timestamp', () => {
    const log = new EventLog(openDatabase(':memory:'), () => new Date('2026-11-08T10:00:00Z'));
    const a = log.append(created());
    const b = log.append(created());
    expect([a.seq, b.seq]).toEqual([1, 2]);
    expect(a.id).not.toBe(b.id);
    expect(a.ts).toBe('2026-11-08T10:00:00.000Z');
    expect(log.since(1)).toEqual([b]);
  });

  it('refuses invalid events before they reach the table', () => {
    const log = new EventLog(openDatabase(':memory:'));
    expect(() => log.append({ type: 'file.read', sessionId: 's1', payload: {} })).toThrow(EventValidationError);
    expect(log.since(0)).toEqual([]);
  });

  it('is append-only at the database level: UPDATE and DELETE are aborted', () => {
    const db = openDatabase(':memory:');
    new EventLog(db).append(created());
    expect(() => db.exec(`UPDATE events SET type = 'x'`)).toThrow(/append-only/);
    expect(() => db.exec(`DELETE FROM events`)).toThrow(/append-only/);
  });

  it('notifies subscribers, and stops after unsubscribe', () => {
    const log = new EventLog(openDatabase(':memory:'));
    const seen: PeripheraEvent[] = [];
    const off = log.subscribe((e) => seen.push(e));
    log.append(created());
    off();
    log.append(created());
    expect(seen.map((e) => e.seq)).toEqual([1]);
  });

  it('survives a restart: reopening the file gives back the same events', () => {
    const dir = mkdtempSync(path.join(tmpdir(), 'periphera-log-'));
    dirs.push(dir);
    const file = path.join(dir, 'p.db');
    const db1 = openDatabase(file);
    const first = new EventLog(db1);
    first.append(created());
    first.append(created('s2'));
    db1.close();
    const db2 = openDatabase(file);
    expect(new EventLog(db2).since(0).map((e) => e.sessionId)).toEqual(['s1', 's2']);
    db2.close(); // Windows can't delete an open file
  });
});

describe('LiveProjection', () => {
  it('rebuilds from the log on start and follows new events', () => {
    const log = new EventLog(openDatabase(':memory:'));
    log.append(created('s1'));
    const projection = new LiveProjection(log);
    expect(Object.keys(projection.state.sessions)).toEqual(['s1']);
    log.append(created('s2'));
    expect(Object.keys(projection.state.sessions)).toEqual(['s1', 's2']);
    expect(projection.state.lastSeq).toBe(2);
  });
});
