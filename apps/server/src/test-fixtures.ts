import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { openDatabase } from './db.js';
import { EventLog, LiveProjection } from './event-log.js';
import { Orchestrator, type Scenario } from './orchestrator.js';
import { MockAgent } from './runtime/mock-agent.js';
import { Workspace } from './workspace.js';

/** A throwaway project: a tiny template, a scripts folder and a data folder. */
export function makeFixture() {
  const root = mkdtempSync(path.join(tmpdir(), 'periphera-fixture-'));
  const template = path.join(root, 'template');
  mkdirSync(path.join(template, 'src'), { recursive: true });
  writeFileSync(path.join(template, 'src', 'form.ts'), 'export const form = {};\n');
  writeFileSync(path.join(template, 'README.md'), '# Demo\n');
  writeFileSync(path.join(template, '.env'), 'SECRET=placeholder\n'); // must never be copied
  const scriptsDir = path.join(root, 'scripts');
  mkdirSync(scriptsDir);
  const dataDir = path.join(root, '.periphera');
  const scenarios: Scenario[] = [];

  const log = new EventLog(openDatabase(':memory:'));
  const projection = new LiveProjection(log);
  const workspace = new Workspace(dataDir, template);
  const orchestrator = new Orchestrator({
    log,
    projection,
    workspace,
    runtime: new MockAgent(scriptsDir),
    scriptsDir,
    projectRoot: root,
    defaultSpeed: 0,
    scenarios,
  });

  return {
    root,
    scriptsDir,
    log,
    projection,
    workspace,
    orchestrator,
    /** Write a script file and register a one-script scenario with the same id. */
    writeScript(name: string, lines: object[]) {
      writeFileSync(path.join(scriptsDir, `${name}.jsonl`), lines.map((l) => JSON.stringify(l)).join('\n'));
      scenarios.push({ id: name, title: name, description: '', scripts: [name] });
    },
    async cleanup() {
      await orchestrator.shutdown();
      rmSync(root, { recursive: true, force: true, maxRetries: 3 });
    },
  };
}
