/**
 * The event schema (BRIEF §7): the single source of truth.
 *
 * Every fact in Periphera is an event appended to a log. Nothing is updated or
 * deleted. Agents, the handshake engine, the sandbox AND the human (answering,
 * reverting, turning the dial) all speak in events. Every screen is a
 * projection of this log (see reduce.ts).
 *
 * Each event type has a zod schema for its payload. The schemas validate at
 * the edges (server append, mock-script load), and give us TypeScript types
 * for free via z.infer.
 */
import { z } from 'zod';
import {
  AGENT_COLOR_TOKENS,
  AGENT_STATES,
  CHECKPOINT_KINDS,
  CONFIDENCES,
  COSTS,
  DECISIONS,
  MODES,
  REVERSIBILITIES,
} from './domain.js';

/** Bumped when an envelope or payload changes shape incompatibly. */
export const SCHEMA_VERSION = 1;

const agentState = z.enum(AGENT_STATES);
const cost = z.enum(COSTS);

/** Payload schema per event type. Phase-1 events are strict; later ones are sketched. */
export const payloadSchemas = {
  // Session and task lifecycle
  'session.created': z.object({ name: z.string(), repoPath: z.string() }),
  'task.created': z.object({
    title: z.string(),
    worktreePath: z.string(),
    baseRef: z.string(),
    mode: z.enum(MODES),
    parentTaskId: z.string().optional(),
  }),
  'run.started': z.object({
    runId: z.string(),
    runtime: z.enum(['mock', 'sdk']),
    script: z.string().optional(),
  }),
  'run.finished': z.object({
    runId: z.string(),
    outcome: z.enum(['done', 'failed', 'cancelled']),
  }),

  // Agents
  'agent.spawned': z.object({
    name: z.string(),
    role: z.enum(['lead', 'worker']),
    model: z.string(),
    colorToken: z.enum(AGENT_COLOR_TOKENS),
    runId: z.string(),
  }),
  'agent.state_changed': z.object({ to: agentState, reason: z.string().optional() }),
  'agent.now_changed': z.object({ now: z.string() }),

  // Plan
  'plan.proposed': z.object({
    steps: z.array(z.object({ id: z.string(), text: z.string() })).min(1),
  }),
  'plan.step_ticked': z.object({ stepId: z.string() }),
  'plan.drift': z.object({ reason: z.string() }),

  // Tool calls and the handshake engine (Phase 3)
  'tool.requested': z.object({
    toolUseId: z.string(),
    tool: z.string(),
    paths: z.array(z.string()).default([]),
  }),
  'tool.scored': z.object({
    toolUseId: z.string(),
    reversibility: z.enum(REVERSIBILITIES),
    blastRadius: z.number().int().nonnegative(),
    visibility: z.enum(['local', 'shared', 'public']),
    cost,
    decision: z.enum(DECISIONS),
    rule: z.string(),
  }),
  'tool.allowed': z.object({ toolUseId: z.string() }),
  'tool.denied': z.object({ toolUseId: z.string(), rule: z.string() }),

  // Files and tests
  'file.read': z.object({ path: z.string() }),
  'file.written': z.object({
    path: z.string(),
    linesAdded: z.number().int().nonnegative(),
    linesRemoved: z.number().int().nonnegative(),
    intent: z.string().optional(),
    confidence: z.enum(CONFIDENCES).optional(),
  }),
  'test.ran': z.object({
    passed: z.number().int().nonnegative(),
    failed: z.number().int().nonnegative(),
    summary: z.string(),
  }),

  // Undo (Phase 2)
  /**
   * A snapshot of the task's worktree, stored as a commit on a hidden ref
   * (refs/handshake/<task>/<n>), never on a branch. n = 0 is the baseline
   * ("as the agent found it"); every agent write adds one, and so does every
   * revert. So checkpoint n-1 is always the state just before step n.
   */
  'checkpoint.created': z.object({
    checkpointId: z.string(),
    n: z.number().int().nonnegative(),
    ref: z.string(),
    commit: z.string(),
    kind: z.enum(CHECKPOINT_KINDS),
    /** The plan step that was open when the write happened. */
    stepId: z.string().optional(),
    label: z.string(),
    files: z.array(z.string()),
  }),
  /**
   * The human asked to take steps back. `checkpointIds` is the full set that
   * will be reverted: the target plus the later steps that depend on it, as
   * the human confirmed them. A file revert targets every step on that file.
   */
  'revert.requested': z.object({
    revertId: z.string(),
    scope: z.enum(['step', 'file']),
    target: z.string(),
    checkpointIds: z.array(z.string()).min(1),
  }),
  /** Done: the worktree is back, and the new state is checkpoint `checkpointId`. */
  'revert.applied': z.object({ revertId: z.string(), checkpointId: z.string() }),
  /** Nothing was written (for example, the text no longer merges cleanly). */
  'revert.refused': z.object({ revertId: z.string(), reason: z.string() }),
  /** Land: the only way out of the sandbox, always a human click. */
  'land.requested': z.object({
    landId: z.string(),
    branch: z.string(),
    newBranch: z.boolean(),
    checkpointId: z.string(),
  }),
  'land.applied': z.object({ landId: z.string(), branch: z.string(), commit: z.string() }),
  'land.refused': z.object({ landId: z.string(), reason: z.string(), files: z.array(z.string()).default([]) }),

  // Questions: the only thing that asks for the human's attention
  'question.asked': z.object({
    questionId: z.string(),
    text: z.string(),
    options: z.array(z.string()).min(2),
    recommended: z.string(),
    costIfWrong: cost,
    blocks: z.number().int().nonnegative(),
    timeoutSec: z.number().int().positive().optional(),
    appliesTo: z.array(z.string()).optional(),
  }),
  'question.answered': z.object({ questionId: z.string(), answer: z.string() }),
  'question.defaulted': z.object({ questionId: z.string(), answer: z.string() }),
  /** The asker went away (run interrupted or stopped): nobody can answer any more. */
  'question.withdrawn': z.object({ questionId: z.string(), reason: z.string() }),

  // One-line explanations, errors, autonomy
  'rule.notice': z.object({ text: z.string() }),
  'error.flagged': z.object({ message: z.string(), undo: z.string().optional() }),
  'mode.changed': z.object({ mode: z.enum(MODES) }),
  'handshake.updated': z.object({ version: z.number().int(), diff: z.string() }),
  'review.marked': z.object({ agentId: z.string() }),
} as const;

export type EventType = keyof typeof payloadSchemas;
export const EVENT_TYPES = Object.keys(payloadSchemas) as EventType[];

export type PayloadOf<T extends EventType> = z.infer<(typeof payloadSchemas)[T]>;

/** What a producer hands to the log. The log adds id, seq, ts and v. */
export type NewEvent<T extends EventType = EventType> = {
  [K in T]: {
    type: K;
    sessionId: string;
    taskId?: string;
    agentId?: string;
    payload: PayloadOf<K>;
  };
}[T];

/** A stored event. `seq` is the log's own counter: strictly increasing, no gaps. */
export type PeripheraEvent<T extends EventType = EventType> = {
  [K in T]: NewEvent<K> & {
    id: string;
    seq: number;
    ts: string; // ISO 8601
    v: number;
  };
}[T];

export class EventValidationError extends Error {
  constructor(
    message: string,
    readonly issues: unknown,
  ) {
    super(message);
    this.name = 'EventValidationError';
  }
}

/**
 * Validate an event before it enters the log. Returns the event with its
 * payload parsed (defaults applied). Throws EventValidationError otherwise.
 */
export function validateNewEvent(input: unknown): NewEvent {
  const base = z
    .object({
      type: z.enum(EVENT_TYPES as [EventType, ...EventType[]]),
      sessionId: z.string().min(1),
      taskId: z.string().optional(),
      agentId: z.string().optional(),
      payload: z.unknown(),
    })
    .safeParse(input);
  if (!base.success) {
    throw new EventValidationError('Invalid event envelope', base.error.issues);
  }
  const schema = payloadSchemas[base.data.type];
  const payload = schema.safeParse(base.data.payload);
  if (!payload.success) {
    throw new EventValidationError(`Invalid payload for ${base.data.type}`, payload.error.issues);
  }
  return { ...base.data, payload: payload.data } as NewEvent;
}

/** Narrowing helper: `if (is(e, 'file.read')) e.payload.path` */
export function is<T extends EventType>(e: PeripheraEvent, type: T): e is Extract<PeripheraEvent, { type: T }> {
  return e.type === type;
}
