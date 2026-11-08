/**
 * Server entry point: wire the pieces together and listen.
 *
 *   SQLite ─► EventLog ─► LiveProjection
 *                │
 *                ├─► Orchestrator (Workspace + MockAgent)
 *                └─► HTTP app (SSE + commands)
 */
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { serve } from '@hono/node-server';
import { createApp } from './app.js';
import { openDatabase } from './db.js';
import { EventLog, LiveProjection } from './event-log.js';
import { Orchestrator } from './orchestrator.js';
import { MockAgent } from './runtime/mock-agent.js';
import { Workspace } from './workspace.js';

const here = path.dirname(fileURLToPath(import.meta.url));
const projectRoot = path.resolve(here, '../../..');
const dataDir = path.resolve(projectRoot, process.env.PERIPHERA_DATA_DIR ?? '.periphera');
const scriptsDir = path.resolve(here, '../mock-scripts');
const templateDir = path.resolve(projectRoot, 'demo/sample-app');
// Not plain PORT: tools that launch "pnpm dev" often set PORT for the web app.
const port = Number(process.env.PERIPHERA_PORT ?? 4317);
const defaultSpeed = Number(process.env.PERIPHERA_SPEED ?? 1);

const log = new EventLog(openDatabase(path.join(dataDir, 'periphera.db')));
const projection = new LiveProjection(log);
const orchestrator = new Orchestrator({
  log,
  projection,
  workspace: new Workspace(dataDir, templateDir),
  runtime: new MockAgent(scriptsDir),
  scriptsDir,
  projectRoot,
  defaultSpeed,
});
orchestrator.recoverInterruptedRuns();

const app = createApp({ log, projection, orchestrator, projectRoot });
const server = serve({ fetch: app.fetch, port }, () => {
  console.log(`Periphera server on http://localhost:${port} · ${projection.state.lastSeq} events in the log`);
});

async function stop() {
  await orchestrator.shutdown();
  server.close();
  process.exit(0);
}
process.on('SIGINT', stop);
process.on('SIGTERM', stop);
