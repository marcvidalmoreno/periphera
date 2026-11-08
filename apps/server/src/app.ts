/**
 * HTTP surface. Reads are projections of the log; writes are commands that
 * append events. Hono keeps this small and gives us an SSE helper.
 *
 *   GET  /api/stream              SSE: the log, replayed from Last-Event-ID, then live
 *   GET  /api/events?since=N      the same, as one JSON array (debugging, tests)
 *   GET  /api/state               the server's projection (debugging)
 *   GET  /api/scenarios           what the "Start" button can run
 *   GET  /api/sessions/:id/tree   file tree + line counts, for the code map
 *   POST /api/scenarios/:id/start start a mock run
 *   POST /api/questions/:id/answer   { answer }
 *   POST /api/agents/:id/review   mark finished work as reviewed
 *
 *   Undo (Phase 2)
 *   GET  /api/tasks/:id/revert-preview?scope=step|file&target=…
 *                                 what would go, and which later steps depend on it
 *   POST /api/tasks/:id/revert    { scope, target, checkpointIds }
 *   GET  /api/checkpoints/:id/diff   one step's diff, for the step card
 *   GET  /api/tasks/:id/branches  where Land can go (and a suggested new branch)
 *   POST /api/tasks/:id/land      { branch, newBranch }: the only way out of the sandbox
 */
import { existsSync } from 'node:fs';
import path from 'node:path';
import { Hono } from 'hono';
import { streamSSE } from 'hono/streaming';
import { EventValidationError, type PeripheraEvent } from '@periphera/core';
import type { EventLog, LiveProjection } from './event-log.js';
import type { Orchestrator } from './orchestrator.js';
import { LandError } from './land.js';
import { UndoError, type RevertScope } from './undo.js';
import { readTree } from './workspace.js';

export interface AppDeps {
  log: EventLog;
  projection: LiveProjection;
  orchestrator: Orchestrator;
  projectRoot: string;
  /** Keep-alive comment interval for SSE, in ms. */
  heartbeatMs?: number;
}

function parseSeq(value: string | undefined | null): number {
  const n = Number(value);
  return Number.isInteger(n) && n > 0 ? n : 0;
}

export function createApp(deps: AppDeps): Hono {
  const { log, projection, orchestrator } = deps;
  const app = new Hono();

  app.onError((err, c) => {
    if (err instanceof EventValidationError) return c.json({ error: err.message, issues: err.issues }, 400);
    if (err instanceof UndoError || err instanceof LandError) {
      return c.json({ error: err.message }, err.code === 'not_found' ? 404 : err.code === 'busy' ? 409 : 400);
    }
    console.error(err);
    return c.json({ error: err.message }, 500);
  });

  app.get('/api/health', (c) => c.json({ ok: true, lastSeq: projection.state.lastSeq }));

  app.get('/api/events', (c) => c.json(log.since(parseSeq(c.req.query('since')))));

  app.get('/api/state', (c) => c.json(projection.state));

  app.get('/api/scenarios', (c) => c.json(orchestrator.scenarios));

  app.get('/api/stream', (c) => {
    // A reconnecting EventSource sends Last-Event-ID automatically; a fresh
    // page load sends nothing and gets the whole log (that's the "reload
    // rebuilds the same state" guarantee).
    const since = parseSeq(c.req.header('Last-Event-ID') ?? c.req.query('since'));
    return streamSSE(c, async (stream) => {
      // Read the backlog and subscribe in the same synchronous tick, so no
      // event can slip between them. Writes are async, so queue them in order.
      const queue: PeripheraEvent[] = [...log.since(since)];
      let wake: (() => void) | null = null;
      const unsubscribe = log.subscribe((e) => {
        queue.push(e);
        wake?.();
      });
      const heartbeat = setInterval(() => {
        void stream.write(': keep-alive\n\n');
      }, deps.heartbeatMs ?? 15_000);
      stream.onAbort(() => {
        unsubscribe();
        clearInterval(heartbeat);
        wake?.();
      });
      // Send a first chunk right away. Proxies (Vite's dev proxy included)
      // hold back the response headers until a body chunk arrives, so with an
      // empty log the browser would wait forever for the stream to "open".
      await stream.write(': connected\n\n');
      while (!stream.aborted) {
        const e = queue.shift();
        if (e) {
          await stream.writeSSE({ id: String(e.seq), event: 'event', data: JSON.stringify(e) });
        } else {
          await new Promise<void>((resolve) => (wake = resolve));
          wake = null;
        }
      }
    });
  });

  app.post('/api/scenarios/:id/start', async (c) => {
    const body = (await c.req.json().catch(() => ({}))) as { speed?: unknown };
    const speed = typeof body.speed === 'number' && body.speed >= 0 && body.speed <= 10 ? body.speed : undefined;
    const id = c.req.param('id');
    if (!orchestrator.scenarios.some((s) => s.id === id)) return c.json({ error: `Unknown scenario: ${id}` }, 404);
    return c.json(await orchestrator.startScenario(id, { speed }), 201);
  });

  app.post('/api/questions/:id/answer', async (c) => {
    const body = (await c.req.json().catch(() => ({}))) as { answer?: unknown };
    if (typeof body.answer !== 'string') return c.json({ error: 'answer must be a string' }, 400);
    const result = orchestrator.answer(c.req.param('id'), body.answer);
    if (result === 'unknown_question') return c.json({ error: 'No open question with that id' }, 404);
    if (result === 'invalid_answer') return c.json({ error: 'That is not one of the options' }, 400);
    return c.json({ ok: true });
  });

  app.post('/api/agents/:id/review', (c) =>
    orchestrator.markReviewed(c.req.param('id'))
      ? c.json({ ok: true })
      : c.json({ error: 'Agent is not waiting for review' }, 409),
  );

  // ── Undo ──────────────────────────────────────────────────────────────────

  const scopeOf = (value: unknown): RevertScope | null => (value === 'step' || value === 'file' ? value : null);

  app.get('/api/tasks/:id/revert-preview', async (c) => {
    const scope = scopeOf(c.req.query('scope'));
    const target = c.req.query('target');
    if (!scope || !target) return c.json({ error: 'scope (step|file) and target are required' }, 400);
    return c.json(await orchestrator.undo.preview(c.req.param('id'), scope, target));
  });

  app.post('/api/tasks/:id/revert', async (c) => {
    const body = (await c.req.json().catch(() => ({}))) as { scope?: unknown; target?: unknown; checkpointIds?: unknown };
    const scope = scopeOf(body.scope);
    const ids = Array.isArray(body.checkpointIds) ? body.checkpointIds.filter((x): x is string => typeof x === 'string') : [];
    if (!scope || typeof body.target !== 'string' || !ids.length) {
      return c.json({ error: 'scope, target and checkpointIds are required' }, 400);
    }
    const result = await orchestrator.undo.revert(c.req.param('id'), scope, body.target, ids);
    return c.json(result, result.status === 'applied' ? 200 : 409);
  });

  app.get('/api/checkpoints/:id/diff', async (c) => c.json({ diff: await orchestrator.undo.diff(c.req.param('id')) }));

  // ── Land ──────────────────────────────────────────────────────────────────

  app.get('/api/tasks/:id/branches', async (c) => c.json(await orchestrator.landing.branches(c.req.param('id'))));

  app.post('/api/tasks/:id/land', async (c) => {
    const body = (await c.req.json().catch(() => ({}))) as { branch?: unknown; newBranch?: unknown };
    if (typeof body.branch !== 'string' || typeof body.newBranch !== 'boolean') {
      return c.json({ error: 'branch (string) and newBranch (boolean) are required' }, 400);
    }
    const result = await orchestrator.landing.land(c.req.param('id'), body.branch, body.newBranch);
    return c.json(result, result.status === 'applied' ? 200 : 409);
  });

  app.get('/api/sessions/:id/tree', async (c) => {
    const session = projection.state.sessions[c.req.param('id')];
    if (!session) return c.json({ error: 'Unknown session' }, 404);
    const repo = path.resolve(deps.projectRoot, session.repoPath);
    // The log outlives the throwaway repos (cleaned by the e2e setup, or by
    // hand): an old session simply has no map any more. Not a server error.
    if (!existsSync(repo)) return c.json({ error: "This session's demo repo was cleaned up" }, 404);
    return c.json(await readTree(repo));
  });

  return app;
}
