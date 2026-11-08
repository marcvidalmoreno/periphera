/**
 * Domain vocabulary (BRIEF §6).
 *
 * These are the nouns the whole product speaks. They are plain string unions
 * on purpose: they serialise to JSON unchanged, so the event log, the server
 * and the browser all agree on spelling without any mapping layer.
 */

/** The six agent states (BRIEF §3, principle 3). Never more. */
export const AGENT_STATES = [
  'planning',
  'working',
  'waiting',
  'blocked',
  'done_unreviewed',
  'done',
] as const;
export type AgentState = (typeof AGENT_STATES)[number];

/** Human words for each state. The UI always shows the word next to the shape. */
export const AGENT_STATE_LABEL: Record<AgentState, string> = {
  planning: 'Planning',
  working: 'Working',
  waiting: 'Waiting on you',
  blocked: 'Blocked',
  done_unreviewed: 'Done (unreviewed)',
  done: 'Done',
};

export const CONFIDENCES = ['verified', 'inferred', 'guessed'] as const;
export type Confidence = (typeof CONFIDENCES)[number];

export const REVERSIBILITIES = ['reversible', 'recoverable', 'irreversible'] as const;
export type Reversibility = (typeof REVERSIBILITIES)[number];

export const DECISIONS = ['act', 'ask', 'stop'] as const;
export type Decision = (typeof DECISIONS)[number];

export const COSTS = ['low', 'medium', 'high'] as const;
export type Cost = (typeof COSTS)[number];

/** Autonomy modes, expressed as the human's available attention (BRIEF §8). */
export const MODES = ['pair', 'check_in', 'big_stuff', 'show_at_end', 'away'] as const;
export type Mode = (typeof MODES)[number];

export const MODE_LABEL: Record<Mode, string> = {
  pair: 'Pair with me',
  check_in: 'Check in',
  big_stuff: 'Ask on big stuff',
  show_at_end: 'Show me at the end',
  away: 'Away',
};

export type AgentRole = 'lead' | 'worker';

/**
 * What made a checkpoint (Phase 2). A "step" in the UI is one `write`
 * checkpoint: one agent write, labelled with its intent.
 */
export const CHECKPOINT_KINDS = ['baseline', 'write', 'revert'] as const;
export type CheckpointKind = (typeof CHECKPOINT_KINDS)[number];

/** Five categorical agent colours; the web app maps each token to a CSS variable. */
export const AGENT_COLOR_TOKENS = ['agent-1', 'agent-2', 'agent-3', 'agent-4', 'agent-5'] as const;
export type AgentColorToken = (typeof AGENT_COLOR_TOKENS)[number];
