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
import type { AgentColorToken, AgentRole, AgentState, Cost, Mode } from './domain.js';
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

    default:
      // Events from later phases (checkpoints, scoring, land…) are kept in the
      // log but do not change Phase-1 screens yet.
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
