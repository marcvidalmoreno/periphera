/**
 * The projection: events in, screen state out (BRIEF §3 principle 7).
 *
 *     state = events.reduce(reduce, initialState())
 *
 * This one function is the reason "reload the page and see the same state"
 * works: the browser simply refolds the log. The server uses the same function,
 * so the two can never disagree about what an event means.
 *
 * Rules for this file:
 *   - Pure: no clocks, no randomness, no I/O. Time comes from event.ts.
 *   - Total: an unknown or out-of-order event must not throw; it is ignored.
 *   - Immutable at the top level, so Vue/Pinia can detect changes cheaply.
 */
import type { AgentColorToken, AgentRole, AgentState, CheckpointKind, Cost, Mode } from './domain.js';
import type { PeripheraEvent } from './events.js';

export interface SessionView {
  id: string;
  name: string;
  repoPath: string;
  createdAt: string;
}

export interface TaskView {
  id: string;
  sessionId: string;
  title: string;
  worktreePath: string;
  baseRef: string;
  mode: Mode;
  createdAt: string;
}

export interface PlanStep {
  id: string;
  text: string;
  done: boolean;
}

export interface AgentView {
  id: string;
  sessionId: string;
  taskId: string;
  runId: string;
  name: string;
  role: AgentRole;
  model: string;
  colorToken: AgentColorToken;
  state: AgentState;
  /** One present-tense sentence: what the agent is doing right now. */
  now: string;
  stateSince: string;
  lastActivity: string;
  plan: PlanStep[];
  /** Unique paths, in first-touched order. The code map reads these. */
  filesRead: string[];
  filesWritten: string[];
  linesAdded: number;
  linesRemoved: number;
  /** Id of the agent's open question, if it is waiting on the human. */
  openQuestionId?: string;
  lastTest?: { passed: number; failed: number; summary: string };
}

export interface QuestionView {
  id: string;
  agentId: string;
  taskId?: string;
  text: string;
  options: string[];
  recommended: string;
  costIfWrong: Cost;
  blocks: number;
  timeoutSec?: number;
  askedAt: string;
  status: 'open' | 'answered' | 'defaulted' | 'withdrawn';
  answer?: string;
}

export interface RunView {
  id: string;
  taskId: string;
  runtime: 'mock' | 'sdk';
  script?: string;
  startedAt: string;
  finishedAt?: string;
  outcome?: 'done' | 'failed' | 'cancelled';
}

/** A snapshot on a hidden ref. A "step" is a checkpoint of kind `write`. */
export interface CheckpointView {
  id: string;
  taskId: string;
  /** Who made it: the agent for a write; nobody (the human) for a revert or the baseline. */
  agentId?: string;
  n: number;
  ref: string;
  commit: string;
  kind: CheckpointKind;
  /** 1-based number among the task's writes ("step 3 of 8"); undefined for other kinds. */
  step?: number;
  stepId?: string;
  label: string;
  files: string[];
  seq: number;
  ts: string;
  /** Set when a later revert took this change back. Read liveness with isLive(). */
  revertedBy?: string;
  /** For a revert checkpoint: the checkpoints it took back. */
  reverts?: string[];
}

export interface RevertView {
  id: string;
  taskId: string;
  scope: 'step' | 'file';
  target: string;
  checkpointIds: string[];
  status: 'requested' | 'applied' | 'refused';
  checkpointId?: string;
  reason?: string;
}

export interface LandView {
  id: string;
  taskId: string;
  branch: string;
  newBranch: boolean;
  checkpointId: string;
  status: 'requested' | 'applied' | 'refused';
  commit?: string;
  reason?: string;
  files?: string[];
}

export interface ProjectionState {
  /** Seq of the last event folded in. Lets a client resume a stream. */
  lastSeq: number;
  sessions: Record<string, SessionView>;
  tasks: Record<string, TaskView>;
  runs: Record<string, RunView>;
  agents: Record<string, AgentView>;
  /** Agent ids in spawn order: the rail keeps a stable order (spatial memory). */
  agentOrder: string[];
  questions: Record<string, QuestionView>;
  checkpoints: Record<string, CheckpointView>;
  /** Checkpoint ids per task, oldest first (index = n). */
  taskCheckpoints: Record<string, string[]>;
  reverts: Record<string, RevertView>;
  lands: Record<string, LandView>;
}

export function initialState(): ProjectionState {
  return {
    lastSeq: 0,
    sessions: {},
    tasks: {},
    runs: {},
    agents: {},
    agentOrder: [],
    questions: {},
    checkpoints: {},
    taskCheckpoints: {},
    reverts: {},
    lands: {},
  };
}

function pushUnique(list: string[], value: string): string[] {
  return list.includes(value) ? list : [...list, value];
}

/** Return a new state with one agent replaced; ignores unknown agents. */
function updateAgent(
  state: ProjectionState,
  agentId: string | undefined,
  ts: string,
  fn: (a: AgentView) => Partial<AgentView>,
): ProjectionState {
  if (!agentId) return state;
  const agent = state.agents[agentId];
  if (!agent) return state;
  return {
    ...state,
    agents: { ...state.agents, [agentId]: { ...agent, ...fn(agent), lastActivity: ts } },
  };
}

export function reduce(state: ProjectionState, e: PeripheraEvent): ProjectionState {
  // Idempotence: replaying an event we already folded changes nothing.
  // (A reconnecting SSE stream may resend the last event.)
  if (e.seq <= state.lastSeq) return state;
  const next = apply(state, e);
  return next === state ? { ...state, lastSeq: e.seq } : { ...next, lastSeq: e.seq };
}

function apply(state: ProjectionState, e: PeripheraEvent): ProjectionState {
  switch (e.type) {
    case 'session.created':
      return {
        ...state,
        sessions: {
          ...state.sessions,
          [e.sessionId]: { id: e.sessionId, createdAt: e.ts, ...e.payload },
        },
      };

    case 'task.created': {
      if (!e.taskId) return state;
      const { parentTaskId: _ignored, ...rest } = e.payload;
      return {
        ...state,
        tasks: {
          ...state.tasks,
          [e.taskId]: { id: e.taskId, sessionId: e.sessionId, createdAt: e.ts, ...rest },
        },
      };
    }

    case 'run.started':
      if (!e.taskId) return state;
      return {
        ...state,
        runs: {
          ...state.runs,
          [e.payload.runId]: {
            id: e.payload.runId,
            taskId: e.taskId,
            runtime: e.payload.runtime,
            script: e.payload.script,
            startedAt: e.ts,
          },
        },
      };

    case 'run.finished': {
      const run = state.runs[e.payload.runId];
      if (!run) return state;
      return {
        ...state,
        runs: {
          ...state.runs,
          [run.id]: { ...run, finishedAt: e.ts, outcome: e.payload.outcome },
        },
      };
    }

    case 'agent.spawned': {
      if (!e.agentId || !e.taskId || state.agents[e.agentId]) return state;
      const agent: AgentView = {
        id: e.agentId,
        sessionId: e.sessionId,
        taskId: e.taskId,
        runId: e.payload.runId,
        name: e.payload.name,
        role: e.payload.role,
        model: e.payload.model,
        colorToken: e.payload.colorToken,
        state: 'planning',
        now: 'Starting up',
        stateSince: e.ts,
        lastActivity: e.ts,
        plan: [],
        filesRead: [],
        filesWritten: [],
        linesAdded: 0,
        linesRemoved: 0,
      };
      return {
        ...state,
        agents: { ...state.agents, [agent.id]: agent },
        agentOrder: [...state.agentOrder, agent.id],
      };
    }

    case 'agent.state_changed':
      return updateAgent(state, e.agentId, e.ts, (a) =>
        a.state === e.payload.to ? {} : { state: e.payload.to, stateSince: e.ts },
      );

    case 'agent.now_changed':
      return updateAgent(state, e.agentId, e.ts, () => ({ now: e.payload.now }));

    case 'plan.proposed':
      return updateAgent(state, e.agentId, e.ts, () => ({
        plan: e.payload.steps.map((s) => ({ ...s, done: false })),
      }));

    case 'plan.step_ticked':
      return updateAgent(state, e.agentId, e.ts, (a) => ({
        plan: a.plan.map((s) => (s.id === e.payload.stepId ? { ...s, done: true } : s)),
      }));

    case 'file.read':
      return updateAgent(state, e.agentId, e.ts, (a) => ({
        filesRead: pushUnique(a.filesRead, e.payload.path),
      }));

    case 'file.written':
      return updateAgent(state, e.agentId, e.ts, (a) => ({
        filesWritten: pushUnique(a.filesWritten, e.payload.path),
        linesAdded: a.linesAdded + e.payload.linesAdded,
        linesRemoved: a.linesRemoved + e.payload.linesRemoved,
      }));

    case 'test.ran':
      return updateAgent(state, e.agentId, e.ts, () => ({ lastTest: { ...e.payload } }));

    case 'question.asked': {
      if (!e.agentId) return state;
      const q: QuestionView = {
        id: e.payload.questionId,
        agentId: e.agentId,
        taskId: e.taskId,
        text: e.payload.text,
        options: e.payload.options,
        recommended: e.payload.recommended,
        costIfWrong: e.payload.costIfWrong,
        blocks: e.payload.blocks,
        timeoutSec: e.payload.timeoutSec,
        askedAt: e.ts,
        status: 'open',
      };
      const withQ = { ...state, questions: { ...state.questions, [q.id]: q } };
      return updateAgent(withQ, e.agentId, e.ts, () => ({ openQuestionId: q.id }));
    }

    case 'question.answered':
    case 'question.defaulted':
    case 'question.withdrawn': {
      const q = state.questions[e.payload.questionId];
      if (!q || q.status !== 'open') return state; // first answer wins
      const status =
        e.type === 'question.answered' ? 'answered' : e.type === 'question.defaulted' ? 'defaulted' : 'withdrawn';
      const answer = 'answer' in e.payload ? e.payload.answer : undefined;
      const withQ = {
        ...state,
        questions: { ...state.questions, [q.id]: { ...q, status, answer } },
      } satisfies ProjectionState;
      return updateAgent(withQ, q.agentId, e.ts, (a) =>
        a.openQuestionId === q.id ? { openQuestionId: undefined } : {},
      );
    }

    case 'review.marked':
      return updateAgent(state, e.payload.agentId, e.ts, (a) =>
        a.state === 'done_unreviewed' ? { state: 'done', stateSince: e.ts } : {},
      );

    case 'checkpoint.created': {
      if (!e.taskId || state.checkpoints[e.payload.checkpointId]) return state;
      const ids = state.taskCheckpoints[e.taskId] ?? [];
      const p = e.payload;
      const writesSoFar = ids.filter((id) => state.checkpoints[id]?.kind === 'write').length;
      const cp: CheckpointView = {
        id: p.checkpointId,
        taskId: e.taskId,
        agentId: e.agentId,
        n: p.n,
        ref: p.ref,
        commit: p.commit,
        kind: p.kind,
        step: p.kind === 'write' ? writesSoFar + 1 : undefined,
        stepId: p.stepId,
        label: p.label,
        files: p.files,
        seq: e.seq,
        ts: e.ts,
      };
      return {
        ...state,
        checkpoints: { ...state.checkpoints, [cp.id]: cp },
        taskCheckpoints: { ...state.taskCheckpoints, [e.taskId]: [...ids, cp.id] },
      };
    }

    case 'revert.requested': {
      if (!e.taskId) return state;
      const { revertId, ...rest } = e.payload;
      const r: RevertView = { id: revertId, taskId: e.taskId, ...rest, status: 'requested' };
      return { ...state, reverts: { ...state.reverts, [r.id]: r } };
    }

    case 'revert.applied': {
      const r = state.reverts[e.payload.revertId];
      const made = state.checkpoints[e.payload.checkpointId];
      if (!r || r.status !== 'requested' || !made) return state;
      // The new checkpoint remembers what it took back, and each change taken
      // back remembers who did it. Restoring = reverting the revert checkpoint.
      const checkpoints = { ...state.checkpoints, [made.id]: { ...made, reverts: r.checkpointIds } };
      for (const id of r.checkpointIds) {
        const c = checkpoints[id];
        if (c) checkpoints[id] = { ...c, revertedBy: made.id };
      }
      return {
        ...state,
        checkpoints,
        reverts: { ...state.reverts, [r.id]: { ...r, status: 'applied', checkpointId: made.id } },
      };
    }

    case 'revert.refused': {
      const r = state.reverts[e.payload.revertId];
      if (!r || r.status !== 'requested') return state;
      return { ...state, reverts: { ...state.reverts, [r.id]: { ...r, status: 'refused', reason: e.payload.reason } } };
    }

    case 'land.requested': {
      if (!e.taskId) return state;
      const { landId, ...rest } = e.payload;
      const l: LandView = { id: landId, taskId: e.taskId, ...rest, status: 'requested' };
      return { ...state, lands: { ...state.lands, [l.id]: l } };
    }

    case 'land.applied':
    case 'land.refused': {
      const l = state.lands[e.payload.landId];
      if (!l || l.status !== 'requested') return state;
      const next: LandView =
        e.type === 'land.applied'
          ? { ...l, status: 'applied', commit: e.payload.commit }
          : { ...l, status: 'refused', reason: e.payload.reason, files: e.payload.files };
      return { ...state, lands: { ...state.lands, [l.id]: next } };
    }

    default:
      // Events from later phases (scoring, mode changes…) are kept in the log
      // but do not change today's screens yet.
      return state;
  }
}

export function project(events: readonly PeripheraEvent[]): ProjectionState {
  return events.reduce(reduce, initialState());
}

// ── Small selectors the UIs share ────────────────────────────────────────────

export function agentsInOrder(state: ProjectionState): AgentView[] {
  return state.agentOrder.map((id) => state.agents[id]).filter((a): a is AgentView => !!a);
}

export function openQuestions(state: ProjectionState): QuestionView[] {
  return Object.values(state.questions)
    .filter((q) => q.status === 'open')
    .sort(
      // Ranked by what a wrong guess costs, then by how much work it blocks.
      (a, b) => costRank(b.costIfWrong) - costRank(a.costIfWrong) || b.blocks - a.blocks,
    );
}

/** Review debt: finished work nobody has looked at yet (BRIEF §3 principle 9). */
export function reviewDebt(state: ProjectionState): number {
  return Object.values(state.agents).filter((a) => a.state === 'done_unreviewed').length;
}

function costRank(c: Cost): number {
  return c === 'high' ? 2 : c === 'medium' ? 1 : 0;
}

// ── Undo selectors (Phase 2) ────────────────────────────────────────────────

/** A task's checkpoints, oldest first. */
export function checkpointsOf(state: ProjectionState, taskId: string): CheckpointView[] {
  return (state.taskCheckpoints[taskId] ?? [])
    .map((id) => state.checkpoints[id])
    .filter((c): c is CheckpointView => !!c);
}

/**
 * Is this checkpoint's change still in the worktree? It is, unless a revert
 * took it back and that revert was not itself taken back (a "restore").
 */
export function isLive(state: ProjectionState, checkpointId: string): boolean {
  let id: string | undefined = checkpointId;
  let live = true;
  // Walk the chain: reverted, restored, reverted again… each hop flips.
  for (let hops = 0; id && hops < 100; hops++) {
    const by: string | undefined = state.checkpoints[id]?.revertedBy;
    if (!by) break;
    live = !live;
    id = by;
  }
  return live;
}

/** The steps (agent writes) still in the worktree, oldest first. */
export function liveSteps(state: ProjectionState, taskId: string): CheckpointView[] {
  return checkpointsOf(state, taskId).filter((c) => c.kind === 'write' && isLive(state, c.id));
}

/** The newest checkpoint of a task: what Land would take out. */
export function latestCheckpoint(state: ProjectionState, taskId: string): CheckpointView | undefined {
  return checkpointsOf(state, taskId).at(-1);
}

/** Is an agent still running in this task? Reverts and Land wait for it. */
export function taskIsRunning(state: ProjectionState, taskId: string): boolean {
  return Object.values(state.runs).some((r) => r.taskId === taskId && !r.finishedAt);
}

/**
 * What `u` undoes: the newest live agent step across these tasks, skipping
 * tasks that are still running. A last step has no later dependents, so it
 * can be taken back at once.
 */
export function lastUndoableStep(state: ProjectionState, taskIds: string[]): CheckpointView | undefined {
  let best: CheckpointView | undefined;
  for (const taskId of taskIds) {
    if (taskIsRunning(state, taskId)) continue;
    const last = liveSteps(state, taskId).at(-1);
    if (last && (!best || last.seq > best.seq)) best = last;
  }
  return best;
}

/** The state as it was right after event `seq`. Scrubbing is the log, cut short. */
export function projectUntil(events: readonly PeripheraEvent[], seq: number): ProjectionState {
  let state = initialState();
  for (const e of events) {
    if (e.seq > seq) break;
    state = reduce(state, e);
  }
  return state;
}
