/**
 * The agent runtime interface (BRIEF §5).
 *
 * A runtime drives one task's agents. It never touches the log, the disk or
 * the human directly; it only gets this host object. Today there is one
 * implementation (MockAgent). Phase 3 adds a Claude Agent SDK runtime behind
 * the same interface, gated by the handshake engine in a PreToolUse hook.
 */
import type { AgentColorToken, EventType, PayloadOf, QuestionSpec } from '@periphera/core';
import type { SandboxFs } from '../sandbox-fs.js';

export interface AgentSpec {
  name: string;
  role: 'lead' | 'worker';
  model: string;
  colorToken: AgentColorToken;
}

export interface RuntimeHost {
  readonly sessionId: string;
  readonly taskId: string;
  readonly runId: string;
  /** The task's worktree. The only way to write. */
  readonly fs: SandboxFs;
  readonly signal: AbortSignal;
  spawnAgent(alias: string, spec: AgentSpec): string;
  emit<T extends EventType>(agentId: string, type: T, payload: PayloadOf<T>): void;
  /** Ask the human. Resolves with their answer, or the recommended one on timeout. */
  ask(agentId: string, question: QuestionSpec): Promise<{ answer: string; defaulted: boolean }>;
}

export interface RunInput {
  /** Mock runtime: which recorded script to replay. */
  script?: string;
  /** Mock runtime: delay multiplier (1 = recorded pace, 0 = instant). */
  speed: number;
}

export interface AgentRuntime {
  readonly kind: 'mock' | 'sdk';
  run(host: RuntimeHost, input: RunInput): Promise<void>;
}
