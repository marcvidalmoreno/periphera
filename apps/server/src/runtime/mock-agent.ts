/**
 * MockAgent: replays a recorded script through the real host.
 *
 * Writes go through SandboxFs (so files really change in the worktree),
 * questions go through the real question flow (so they really wait).
 * Only the "thinking" is fake.
 */
import { readdir, readFile } from 'node:fs/promises';
import path from 'node:path';
import { parseScript, playScript, type MockScript, type ScriptContext, type ScriptHeader } from '@periphera/core';
import type { AgentRuntime, RunInput, RuntimeHost } from './types.js';

const SCRIPT_NAME = /^[a-z0-9-]+$/; // no dots, no slashes: no path tricks

export async function loadScript(dir: string, name: string): Promise<MockScript> {
  if (!SCRIPT_NAME.test(name)) throw new Error(`Invalid script name: ${name}`);
  return parseScript(await readFile(path.join(dir, `${name}.jsonl`), 'utf8'));
}

export async function listScripts(dir: string): Promise<ScriptHeader[]> {
  const files = (await readdir(dir)).filter((f) => f.endsWith('.jsonl')).sort();
  return Promise.all(files.map(async (f) => (await loadScript(dir, f.replace(/\.jsonl$/, ''))).header));
}

function abortableSleep(ms: number, signal: AbortSignal): Promise<void> {
  return new Promise((resolve) => {
    if (signal.aborted) return resolve();
    const timer = setTimeout(done, ms);
    function done() {
      clearTimeout(timer);
      signal.removeEventListener('abort', done);
      resolve();
    }
    signal.addEventListener('abort', done, { once: true });
  });
}

export class MockAgent implements AgentRuntime {
  readonly kind = 'mock' as const;

  constructor(private readonly scriptsDir: string) {}

  async run(host: RuntimeHost, input: RunInput): Promise<void> {
    if (!input.script) throw new Error('MockAgent needs a script name');
    const script = await loadScript(this.scriptsDir, input.script);
    const ctx: ScriptContext = {
      spawnAgent: (alias, spec) => host.spawnAgent(alias, spec),
      emit: (agentId, type, payload) => host.emit(agentId, type, payload),
      writeFile: (agentId, p, change, meta) => host.writeFile(agentId, p, change, meta),
      ask: (agentId, q) => host.ask(agentId, q),
      sleep: (ms) => abortableSleep(ms, host.signal),
      questionId: (id) => `${host.runId}-${id}`,
    };
    await playScript(script, ctx, { speed: input.speed, signal: host.signal });
  }
}
