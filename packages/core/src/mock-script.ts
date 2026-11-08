/**
 * Mock scripts: recorded agent *behaviour*, replayed with realistic timing.
 *
 * A script is a JSONL file, one step per line. It describes what an agent
 * does ("read this file", "write that", "ask this"), not raw log events. The
 * player turns each step into calls on a ScriptContext (emit an event, write
 * a file, wait for an answer). That context is the same surface a real agent
 * runtime uses, so the mock exercises the real code paths: the sandbox really
 * writes files, questions really wait for a human.
 *
 *     # comments start with "#"
 *     {"do":"spawn","agent":"a1","name":"Validator","role":"lead","model":"claude-sonnet-5-5","color":"agent-1"}
 *     {"after":800,"do":"read","agent":"a1","path":"src/components/SignupForm.vue"}
 *
 * `after` is a delay in milliseconds since the previous step. Relative delays
 * let you insert a line without renumbering the rest of the file.
 *
 * `if` makes a step depend on an earlier answer, so the mock stays honest
 * when you pick the non-recommended option:
 *
 *     {"do":"write","agent":"a1","if":{"q":"plus","is":"No, reject it"},...}
 */
import { z } from 'zod';
import { AGENT_COLOR_TOKENS, AGENT_STATES, CONFIDENCES, COSTS } from './domain.js';
import type { EventType, PayloadOf } from './events.js';
import type { TextChange } from './text-change.js';

const base = {
  after: z.number().nonnegative().default(0),
  agent: z.string().min(1),
  /** Only play this step if an earlier question got this answer: {"q":"q1","is":"Yes"}. */
  if: z.object({ q: z.string(), is: z.string() }).optional(),
};

export const scriptStepSchema = z.discriminatedUnion('do', [
  z.object({
    ...base,
    do: z.literal('spawn'),
    name: z.string(),
    role: z.enum(['lead', 'worker']).default('lead'),
    model: z.string(),
    color: z.enum(AGENT_COLOR_TOKENS),
  }),
  z.object({ ...base, do: z.literal('state'), to: z.enum(AGENT_STATES), reason: z.string().optional() }),
  z.object({ ...base, do: z.literal('now'), text: z.string() }),
  z.object({ ...base, do: z.literal('plan'), steps: z.array(z.string()).min(1) }),
  z.object({ ...base, do: z.literal('tick'), step: z.number().int().positive() }),
  z.object({ ...base, do: z.literal('drift'), reason: z.string() }),
  z.object({ ...base, do: z.literal('read'), path: z.string() }),
  z.object({
    ...base,
    do: z.literal('write'),
    path: z.string(),
    content: z.string().optional(),
    append: z.string().optional(),
    replace: z.object({ find: z.string(), with: z.string() }).optional(),
    intent: z.string().optional(),
    confidence: z.enum(CONFIDENCES).optional(),
  }),
  z.object({
    ...base,
    do: z.literal('test'),
    passed: z.number().int().nonnegative(),
    failed: z.number().int().nonnegative(),
    summary: z.string(),
  }),
  z.object({
    ...base,
    do: z.literal('ask'),
    id: z.string(),
    text: z.string(),
    options: z.array(z.string()).min(2),
    recommended: z.string(),
    cost: z.enum(COSTS),
    blocks: z.number().int().nonnegative().default(1),
    timeoutSec: z.number().int().positive().optional(),
  }),
  z.object({ ...base, do: z.literal('notice'), text: z.string() }),
  z.object({ ...base, do: z.literal('error'), message: z.string(), undo: z.string().optional() }),
  z.object({
    ...base,
    do: z.literal('finish'),
    outcome: z.enum(['done', 'blocked']).default('done'),
    reason: z.string().optional(),
  }),
]);
export type ScriptStep = z.infer<typeof scriptStepSchema>;

export const scriptHeaderSchema = z.object({
  script: z.string(),
  title: z.string(),
  description: z.string().optional(),
});
export type ScriptHeader = z.infer<typeof scriptHeaderSchema>;

export interface MockScript {
  header: ScriptHeader;
  steps: ScriptStep[];
}

export class ScriptParseError extends Error {
  constructor(
    message: string,
    readonly line: number,
  ) {
    super(`line ${line}: ${message}`);
    this.name = 'ScriptParseError';
  }
}

/** Parse a JSONL script. The first non-comment line is the header. */
export function parseScript(text: string): MockScript {
  let header: ScriptHeader | null = null;
  const steps: ScriptStep[] = [];
  const raw = text.split(/\r?\n/);
  for (let i = 0; i < raw.length; i++) {
    const line = raw[i]!.trim();
    if (!line || line.startsWith('#')) continue;
    let json: unknown;
    try {
      json = JSON.parse(line);
    } catch {
      throw new ScriptParseError('not valid JSON', i + 1);
    }
    if (!header) {
      const h = scriptHeaderSchema.safeParse(json);
      if (!h.success) throw new ScriptParseError('first line must be a header {script, title}', i + 1);
      header = h.data;
      continue;
    }
    const step = scriptStepSchema.safeParse(json);
    if (!step.success) {
      throw new ScriptParseError(step.error.issues.map((x) => `${x.path.join('.')}: ${x.message}`).join('; '), i + 1);
    }
    steps.push(step.data);
  }
  if (!header) throw new ScriptParseError('empty script', 1);
  return { header, steps };
}

// ── Playing a script ────────────────────────────────────────────────────────

export interface QuestionSpec {
  questionId: string;
  text: string;
  options: string[];
  recommended: string;
  costIfWrong: (typeof COSTS)[number];
  blocks: number;
  timeoutSec?: number;
}

/** What a write is for: shown on the step, and used as the checkpoint label. */
export interface WriteMeta {
  intent?: string;
  confidence?: (typeof CONFIDENCES)[number];
}

/** What the player needs from its host. The server implements it for real. */
export interface ScriptContext {
  spawnAgent(alias: string, spec: { name: string; role: 'lead' | 'worker'; model: string; colorToken: (typeof AGENT_COLOR_TOKENS)[number] }): string;
  emit<T extends EventType>(agentId: string, type: T, payload: PayloadOf<T>): void;
  /**
   * Apply a change inside the sandbox. The host records it (file.written)
   * and checkpoints it, so a runtime can't forget either. May throw.
   */
  writeFile(agentId: string, path: string, change: TextChange, meta: WriteMeta): Promise<void>;
  /** Emits question.asked and resolves when answered or defaulted. */
  ask(agentId: string, question: QuestionSpec): Promise<{ answer: string; defaulted: boolean }>;
  sleep(ms: number): Promise<void>;
  /** Questions are namespaced per run so two runs can share a script. */
  questionId(scriptLocalId: string): string;
}

export interface PlayOptions {
  /** Multiplies every `after` delay. 1 = recorded pace, 0 = instant. */
  speed: number;
  /** Anything with `aborted`, e.g. an AbortSignal. Kept structural so core needs no DOM/Node types. */
  signal?: { readonly aborted: boolean };
}

function toChange(step: Extract<ScriptStep, { do: 'write' }>): TextChange {
  if (step.content !== undefined) return { kind: 'content', content: step.content };
  if (step.replace) return { kind: 'replace', find: step.replace.find, with: step.replace.with };
  if (step.append !== undefined) return { kind: 'append', text: step.append };
  throw new Error(`write step for ${step.path} needs content, replace or append`);
}

export async function playScript(script: MockScript, ctx: ScriptContext, opts: PlayOptions): Promise<void> {
  const agents = new Map<string, string>(); // script alias → real agent id
  const planIds = new Map<string, string[]>(); // agent id → step ids
  const answers = new Map<string, string>(); // script-local question id → answer

  const idFor = (alias: string): string => {
    const id = agents.get(alias);
    if (!id) throw new Error(`Script uses agent "${alias}" before spawning it`);
    return id;
  };

  for (const step of script.steps) {
    if (opts.signal?.aborted) return;
    if (step.if && answers.get(step.if.q) !== step.if.is) continue;
    if (step.after > 0 && opts.speed > 0) await ctx.sleep(step.after * opts.speed);
    if (opts.signal?.aborted) return;

    if (step.do === 'spawn') {
      agents.set(
        step.agent,
        ctx.spawnAgent(step.agent, { name: step.name, role: step.role, model: step.model, colorToken: step.color }),
      );
      continue;
    }

    const agentId = idFor(step.agent);
    switch (step.do) {
      case 'state':
        ctx.emit(agentId, 'agent.state_changed', { to: step.to, reason: step.reason });
        break;
      case 'now':
        ctx.emit(agentId, 'agent.now_changed', { now: step.text });
        break;
      case 'plan': {
        const steps = step.steps.map((text, i) => ({ id: `${agentId}-s${i + 1}`, text }));
        planIds.set(agentId, steps.map((s) => s.id));
        ctx.emit(agentId, 'plan.proposed', { steps });
        break;
      }
      case 'tick': {
        const stepId = planIds.get(agentId)?.[step.step - 1];
        if (!stepId) throw new Error(`tick ${step.step}: agent has no such plan step`);
        ctx.emit(agentId, 'plan.step_ticked', { stepId });
        break;
      }
      case 'drift':
        ctx.emit(agentId, 'plan.drift', { reason: step.reason });
        break;
      case 'read':
        ctx.emit(agentId, 'file.read', { path: step.path });
        break;
      case 'write': {
        await ctx.writeFile(agentId, step.path, toChange(step), { intent: step.intent, confidence: step.confidence });
        break;
      }
      case 'test':
        ctx.emit(agentId, 'test.ran', { passed: step.passed, failed: step.failed, summary: step.summary });
        break;
      case 'ask': {
        ctx.emit(agentId, 'agent.state_changed', { to: 'waiting', reason: step.text });
        const { answer } = await ctx.ask(agentId, {
          questionId: ctx.questionId(step.id),
          text: step.text,
          options: step.options,
          recommended: step.recommended,
          costIfWrong: step.cost,
          blocks: step.blocks,
          timeoutSec: step.timeoutSec,
        });
        if (opts.signal?.aborted) return;
        answers.set(step.id, answer);
        ctx.emit(agentId, 'agent.state_changed', { to: 'working' });
        ctx.emit(agentId, 'agent.now_changed', { now: `Continuing with "${answer}"` });
        break;
      }
      case 'notice':
        ctx.emit(agentId, 'rule.notice', { text: step.text });
        break;
      case 'error':
        ctx.emit(agentId, 'error.flagged', { message: step.message, undo: step.undo });
        break;
      case 'finish':
        // The "now" sentence becomes the outcome, so a glance at a finished
        // row says what was achieved, not the last thing it was doing.
        if (step.reason) ctx.emit(agentId, 'agent.now_changed', { now: step.reason });
        ctx.emit(agentId, 'agent.state_changed', {
          to: step.outcome === 'done' ? 'done_unreviewed' : 'blocked',
          reason: step.reason,
        });
        break;
    }
  }
}
