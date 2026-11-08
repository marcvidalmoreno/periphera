import { describe, expect, it } from 'vitest';
import { openDatabase } from './db.js';
import { EventLog, LiveProjection } from './event-log.js';
import { createApp } from './app.js';
import type { Orchestrator } from './orchestrator.js';

const created = (sessionId: string) => ({
  type: 'session.created' as const,
  sessionId,
  payload: { name: sessionId, repoPath: 'x' },
});

function setup() {
  const log = new EventLog(openDatabase(':memory:'));
  const projection = new LiveProjection(log);
  const orchestrator = { answer: () => 'unknown_question' } as unknown as Orchestrator;
  const app = createApp({ log, projection, orchestrator, projectRoot: '.', heartbeatMs: 60_000 });
  return { log, app };
}

/** Read SSE frames until `count` events have arrived, then hang up. */
async function readEvents(res: Response, count: number): Promise<{ id: string; seq: number }[]> {
  const reader = res.body!.getReader();
  const decoder = new TextDecoder();
  let buffer = '';
  const out: { id: string; seq: number }[] = [];
  while (out.length < count) {
    const { value, done } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });
    let end: number;
    while ((end = buffer.indexOf('\n\n')) >= 0) {
      const frame = buffer.slice(0, end);
      buffer = buffer.slice(end + 2);
      const id = /^id: (.*)$/m.exec(frame)?.[1];
      const data = /^data: (.*)$/m.exec(frame)?.[1];
      if (id && data) out.push({ id, seq: JSON.parse(data).seq });
    }
  }
  await reader.cancel();
  return out;
}

describe('GET /api/stream', () => {
  it('replays the whole log to a fresh client, then streams live events', async () => {
    const { log, app } = setup();
    log.append(created('a'));
    log.append(created('b'));
    const res = await app.request('/api/stream');
    expect(res.headers.get('content-type')).toContain('text/event-stream');
    setTimeout(() => log.append(created('c')), 20);
    expect(await readEvents(res, 3)).toEqual([
      { id: '1', seq: 1 },
      { id: '2', seq: 2 },
      { id: '3', seq: 3 },
    ]);
  });

  it('resumes after Last-Event-ID, so a reconnect gets no duplicates and no gaps', async () => {
    const { log, app } = setup();
    for (const s of ['a', 'b', 'c']) log.append(created(s));
    const res = await app.request('/api/stream', { headers: { 'Last-Event-ID': '2' } });
    expect(await readEvents(res, 1)).toEqual([{ id: '3', seq: 3 }]);
  });
});

describe('commands', () => {
  it('rejects an answer without a string body', async () => {
    const { app } = setup();
    const res = await app.request('/api/questions/q1/answer', { method: 'POST', body: '{}' });
    expect(res.status).toBe(400);
  });

  it('404s an unknown question', async () => {
    const { app } = setup();
    const res = await app.request('/api/questions/q1/answer', {
      method: 'POST',
      body: JSON.stringify({ answer: 'mock' }),
      headers: { 'content-type': 'application/json' },
    });
    expect(res.status).toBe(404);
  });
});
