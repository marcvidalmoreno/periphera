/**
 * The browser's copy of the event log, and its projection.
 *
 * On page load we open an EventSource with no Last-Event-ID, so the server
 * replays the whole log; we fold it with the SAME reduce() the server uses.
 * That is the entire "reload and see the same state" mechanism. There is no
 * other client state worth saving (hover, selection and zoom are view state).
 *
 * Scrubbing the time river (Phase 2) is view state too: `scrubSeq` cuts the
 * log short, and `view` is the same reduce() folded only that far. The
 * centre of the screen (glance strip, map) reads `view`; the rail, the
 * questions and the river always read the live state.
 */
import { defineStore } from 'pinia';
import { computed, ref, shallowRef, triggerRef } from 'vue';
import {
  agentsInOrder,
  checkpointsOf,
  initialState,
  openQuestions,
  projectUntil,
  reduce,
  reviewDebt,
  type CheckpointView,
  type PeripheraEvent,
  type ProjectionState,
} from '@periphera/core';
import { api } from '../api';
import { attachDemo, STATIC_DEMO } from '../demo';

export type Connection = 'connecting' | 'live' | 'offline';

export const useLog = defineStore('log', () => {
  const state = shallowRef<ProjectionState>(initialState());
  // A plain array mutated in place; triggerRef tells Vue it changed.
  // (Copying the whole array per event would cost O(n²) during a replay.)
  const events = shallowRef<PeripheraEvent[]>([]);
  const connection = ref<Connection>('connecting');
  /** null = follow the newest session automatically. */
  const pickedSessionId = ref<string | null>(null);

  let source: EventSource | null = null;
  let pending: PeripheraEvent[] = [];
  let timer: ReturnType<typeof setTimeout> | undefined;

  /**
   * Batch events in short windows: a 2,000-event replay renders once, not
   * 2,000 times. A timer rather than requestAnimationFrame, because rAF is
   * paused in background tabs and the state would freeze there.
   */
  function flush() {
    timer = undefined;
    let next = state.value;
    for (const e of pending) {
      if (e.seq <= next.lastSeq) continue;
      next = reduce(next, e);
      events.value.push(e);
    }
    pending = [];
    state.value = next;
    triggerRef(events);
  }

  function receive(e: PeripheraEvent) {
    pending.push(e);
    timer ??= setTimeout(flush, 30);
  }

  function reset() {
    state.value = initialState();
    events.value = [];
    pending = [];
  }

  function connect() {
    if (STATIC_DEMO) {
      // No server: the recording feeds the same receive(), one action at a time.
      attachDemo(receive);
      connection.value = 'live';
      return;
    }
    source?.close();
    connection.value = 'connecting';
    source = new EventSource('/api/stream');
    source.addEventListener('event', (m) => receive(JSON.parse((m as MessageEvent<string>).data)));
    source.onopen = async () => {
      // If the server's log was wiped (pnpm reset:data), our seq numbers are
      // ahead of it. Start over rather than silently ignoring new events.
      const { lastSeq } = await api.health().catch(() => ({ lastSeq: Infinity }));
      if (lastSeq < state.value.lastSeq) {
        reset();
        connect();
        return;
      }
      connection.value = 'live';
    };
    source.onerror = () => {
      // EventSource retries by itself and sends Last-Event-ID when it does.
      connection.value = source?.readyState === EventSource.CLOSED ? 'offline' : 'connecting';
    };
  }

  // ── Views of the projection, scoped to the session on screen ──────────────

  const sessions = computed(() =>
    Object.values(state.value.sessions).sort((a, b) => b.createdAt.localeCompare(a.createdAt)),
  );
  const sessionId = computed(() => pickedSessionId.value ?? sessions.value[0]?.id ?? null);
  const session = computed(() => (sessionId.value ? state.value.sessions[sessionId.value] : undefined));
  const agents = computed(() => agentsInOrder(state.value).filter((a) => a.sessionId === sessionId.value));
  const questions = computed(() =>
    openQuestions(state.value).filter((q) => state.value.agents[q.agentId]?.sessionId === sessionId.value),
  );
  const tasks = computed(() => Object.values(state.value.tasks).filter((t) => t.sessionId === sessionId.value));
  const sessionEvents = computed(() => events.value.filter((e) => e.sessionId === sessionId.value));
  const debt = computed(() => {
    const scoped = { ...state.value, agents: Object.fromEntries(agents.value.map((a) => [a.id, a])) };
    return reviewDebt(scoped);
  });
  const running = computed(() =>
    Object.values(state.value.runs).some(
      (r) => !r.finishedAt && state.value.tasks[r.taskId]?.sessionId === sessionId.value,
    ),
  );

  function pickSession(id: string | null) {
    pickedSessionId.value = id;
    scrubSeq.value = null;
  }

  // ── Time: checkpoints and scrubbing (Phase 2) ─────────────────────────────

  /** Every checkpoint of the session on screen, in log order. These are the river's stops. */
  const checkpoints = computed<CheckpointView[]>(() =>
    tasks.value.flatMap((t) => checkpointsOf(state.value, t.id)).sort((a, b) => a.seq - b.seq),
  );

  /** null = now. Otherwise the seq of the checkpoint being looked at. */
  const scrubSeq = ref<number | null>(null);
  const scrubbed = computed(() =>
    scrubSeq.value === null ? null : (checkpoints.value.find((c) => c.seq === scrubSeq.value) ?? null),
  );
  /** The projection as it was at the scrubbed checkpoint (or now). */
  const view = computed<ProjectionState>(() =>
    scrubSeq.value === null ? state.value : projectUntil(events.value, scrubSeq.value),
  );
  const viewAgents = computed(() => agentsInOrder(view.value).filter((a) => a.sessionId === sessionId.value));
  const viewEvents = computed(() =>
    scrubSeq.value === null ? sessionEvents.value : sessionEvents.value.filter((e) => e.seq <= scrubSeq.value!),
  );
  const viewQuestions = computed(() =>
    openQuestions(view.value).filter((q) => view.value.agents[q.agentId]?.sessionId === sessionId.value),
  );

  /** While a revert is previewed: what would go, and what depends on it (the river rings them). */
  const highlight = ref<{ targets: string[]; dependents: string[] } | null>(null);

  function scrubTo(checkpointId: string | null) {
    const cp = checkpointId ? checkpoints.value.find((c) => c.id === checkpointId) : undefined;
    scrubSeq.value = cp ? cp.seq : null;
  }

  /** Step through the stops: -1 = back in time, +1 = forward. Past the newest is "now". */
  function scrubBy(delta: number) {
    const stops = checkpoints.value;
    if (!stops.length) return;
    const at = scrubSeq.value === null ? stops.length : stops.findIndex((c) => c.seq === scrubSeq.value);
    const next = Math.max(0, Math.min(stops.length, at + delta));
    scrubSeq.value = next === stops.length ? null : stops[next]!.seq;
  }

  return {
    state,
    events,
    connection,
    connect,
    sessions,
    pickedSessionId,
    sessionId,
    session,
    agents,
    questions,
    tasks,
    sessionEvents,
    debt,
    running,
    pickSession,
    checkpoints,
    scrubSeq,
    scrubbed,
    view,
    viewAgents,
    viewEvents,
    viewQuestions,
    scrubTo,
    scrubBy,
    highlight,
  };
});
