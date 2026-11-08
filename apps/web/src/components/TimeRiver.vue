<script setup lang="ts">
/**
 * The time river (BRIEF §9.1): the "when" region. One lane per agent, time
 * left to right.
 *   tick          a file read
 *   filled dot    a step: one agent write, with a checkpoint before it
 *   struck dot    a step that was taken back
 *   ↶ dot         a revert (itself a checkpoint, so it can be restored)
 *   small square  the baseline: the worktree as the agent found it
 *   band          the plan step those writes belong to
 *   square        a test run (good/critical)
 *   diamond       a question (accent while open)
 *   hollow dot    plan steps still ahead, right of "now"
 *
 * Time is drawn as ORDER, not duration: dots are spaced by event, so a burst
 * of writes in 50 ms stays clickable and a two-minute wait for you doesn't
 * push everything off screen. "Now" snaps to the latest event, so the river
 * is still between events (principle 2: one moving thing).
 *
 * When `interactive`, the river is the time control: click a dot, or focus it
 * and use ←/→ (or [ and ] anywhere on the page). It is a slider for
 * assistive tech, and its value is spoken as "Step 3 of 8: <intent>".
 */
import { computed, onBeforeUnmount, onMounted, ref } from 'vue';
import { scaleLinear } from 'd3-scale';
import type { AgentView, CheckpointView, PeripheraEvent, QuestionView } from '@periphera/core';

const props = withDefaults(
  defineProps<{
    agents: AgentView[];
    events: PeripheraEvent[];
    questions: QuestionView[];
    checkpoints?: CheckpointView[];
    /** Checkpoint ids whose change is still in the worktree. */
    liveIds?: Set<string>;
    scrubbedId?: string | null;
    /** While a revert is previewed: what would go, and what depends on it. */
    highlight?: { targets: string[]; dependents: string[] } | null;
    interactive?: boolean;
  }>(),
  { checkpoints: () => [], liveIds: () => new Set<string>(), scrubbedId: null, highlight: null, interactive: false },
);
const emit = defineEmits<{ scrub: [checkpointId: string | null]; step: [delta: number] }>();

const LANE = 34;
const TOP = 18; // room for the playhead labels
const LEFT = 108;
const AHEAD = 120; // room for the plan ahead
const box = ref<HTMLElement | null>(null);
const width = ref(800);
let observer: ResizeObserver | null = null;
onMounted(() => {
  observer = new ResizeObserver(([e]) => e && (width.value = e.contentRect.width));
  if (box.value) observer.observe(box.value);
});
onBeforeUnmount(() => observer?.disconnect());

/** Ordinal time: event seq → position in the session's log. */
const order = computed(() => new Map(props.events.map((e, i) => [e.seq, i])));
const x = computed(() =>
  scaleLinear()
    .domain([0, Math.max(props.events.length - 1, 1)])
    .range([LEFT + 10, Math.max(LEFT + 60, width.value - AHEAD)]),
);
const xOf = (seq: number) => x.value(order.value.get(seq) ?? props.events.length - 1);
const height = computed(() => TOP + props.agents.length * LANE + 8);
const openIds = computed(() => new Set(props.questions.map((q) => q.id)));
const laneY = (i: number) => TOP + i * LANE + LANE / 2;

/** Each task's checkpoints go on the lane of the agent working in it. */
const laneOfTask = computed(() => {
  const m = new Map<string, number>();
  props.agents.forEach((a, i) => m.has(a.taskId) || m.set(a.taskId, i));
  return m;
});
const writesPerTask = computed(() => {
  const m = new Map<string, number>();
  for (const c of props.checkpoints) if (c.kind === 'write') m.set(c.taskId, (m.get(c.taskId) ?? 0) + 1);
  return m;
});

function describe(c: CheckpointView): string {
  if (c.kind === 'baseline') return 'Before any change: as the agent found it';
  if (c.kind === 'revert') return c.label;
  const taken = props.liveIds.has(c.id) ? '' : ' (taken back)';
  return `Step ${c.step} of ${writesPerTask.value.get(c.taskId) ?? '?'}: ${c.label}${taken}`;
}

const dots = computed(() =>
  props.checkpoints
    .map((c) => {
      const lane = c.agentId ? props.agents.findIndex((a) => a.id === c.agentId) : (laneOfTask.value.get(c.taskId) ?? -1);
      if (lane < 0) return null;
      const live = props.liveIds.has(c.id);
      const h = props.highlight;
      return {
        c,
        cx: xOf(c.seq),
        cy: laneY(lane),
        live,
        color: c.agentId ? `var(--${props.agents[lane]!.colorToken})` : 'var(--text-muted)',
        label: describe(c),
        ring: h?.targets.includes(c.id) ? 'target' : h?.dependents.includes(c.id) ? 'dependent' : null,
      };
    })
    .filter((d): d is NonNullable<typeof d> => !!d),
);

/** A faint band behind the writes of each plan step, so steps read as groups. */
const bands = computed(() => {
  const out: { key: string; x: number; w: number; y: number; label: string; odd: boolean }[] = [];
  props.agents.forEach((agent, i) => {
    agent.plan.forEach((step, j) => {
      const xs = dots.value.filter((d) => d.c.agentId === agent.id && d.c.stepId === step.id).map((d) => d.cx);
      if (!xs.length) return;
      const x0 = Math.min(...xs) - 9;
      out.push({ key: step.id, x: x0, w: Math.max(...xs) + 9 - x0, y: laneY(i) - 11, label: step.text, odd: j % 2 === 1 });
    });
  });
  return out;
});

const lanes = computed(() =>
  props.agents.map((agent, i) => {
    const y = laneY(i);
    const marks = props.events
      .filter((e) => e.agentId === agent.id)
      .flatMap((e) => {
        const cx = xOf(e.seq);
        switch (e.type) {
          case 'file.read':
            return [{ kind: 'read', cx, key: e.id, label: `Read ${e.payload.path}` }];
          case 'test.ran':
            return [{ kind: e.payload.failed ? 'test-bad' : 'test-ok', cx, key: e.id, label: `Tests ${e.payload.passed}/${e.payload.passed + e.payload.failed}` }];
          case 'question.asked':
            return [{ kind: openIds.value.has(e.payload.questionId) ? 'ask-open' : 'ask', cx, key: e.id, label: e.payload.text }];
          default:
            return [];
        }
      });
    const nowX = props.events.length ? x.value(props.events.length - 1) : LEFT;
    const ahead = agent.plan.filter((s) => !s.done).map((s, j) => ({ key: s.id, cx: nowX + 18 + j * 22, label: s.text }));
    return { agent, y, marks, ahead };
  }),
);

const nowX = computed(() => (props.events.length ? x.value(props.events.length - 1) : LEFT));
const scrubbedDot = computed(() => dots.value.find((d) => d.c.id === props.scrubbedId) ?? null);
const scrubLabel = computed(() => {
  const c = scrubbedDot.value?.c;
  if (!c) return '';
  if (c.kind === 'baseline') return 'Before any change';
  if (c.kind === 'revert') return 'Revert';
  return `Step ${c.step} of ${writesPerTask.value.get(c.taskId) ?? '?'}`;
});

// Slider semantics: stops are the checkpoints, plus "now" at the end.
const valueNow = computed(() => {
  const i = props.checkpoints.findIndex((c) => c.id === props.scrubbedId);
  return i < 0 ? props.checkpoints.length : i;
});
const valueText = computed(() => (scrubbedDot.value ? scrubbedDot.value.label : 'Now: the latest state'));

function onKey(e: KeyboardEvent) {
  if (!props.interactive) return;
  const keys: Record<string, () => void> = {
    ArrowLeft: () => emit('step', -1),
    ArrowRight: () => emit('step', 1),
    Home: () => emit('scrub', props.checkpoints[0]?.id ?? null),
    End: () => emit('scrub', null),
  };
  const fn = keys[e.key];
  if (fn) {
    e.preventDefault();
    fn();
  }
}
</script>

<template>
  <div
    ref="box"
    class="river"
    :class="{ interactive }"
    :tabindex="interactive ? 0 : undefined"
    :role="interactive ? 'slider' : undefined"
    :aria-label="interactive ? 'Time river: steps and checkpoints' : undefined"
    :aria-valuemin="interactive ? 0 : undefined"
    :aria-valuemax="interactive ? checkpoints.length : undefined"
    :aria-valuenow="interactive ? valueNow : undefined"
    :aria-valuetext="interactive ? valueText : undefined"
    @keydown="onKey"
  >
    <svg :width="width" :height="height" :role="interactive ? 'presentation' : 'img'" :aria-label="interactive ? undefined : 'Time river: one lane per agent'">
      <g class="bands">
        <rect v-for="b in bands" :key="b.key" :x="b.x" :y="b.y" :width="b.w" height="22" rx="6" :class="{ odd: b.odd }">
          <title>Plan step: {{ b.label }}</title>
        </rect>
      </g>
      <g v-for="lane in lanes" :key="lane.agent.id">
        <line :x1="LEFT" :x2="width - 8" :y1="lane.y" :y2="lane.y" class="lane" />
        <text x="8" :y="lane.y + 4" class="lane-name" :style="{ fill: `var(--${lane.agent.colorToken})` }">
          {{ lane.agent.name }}
        </text>
        <g v-for="m in lane.marks" :key="m.key">
          <title>{{ m.label }}</title>
          <line v-if="m.kind === 'read'" :x1="m.cx" :x2="m.cx" :y1="lane.y - 4" :y2="lane.y + 4" class="read" />
          <rect v-else-if="m.kind.startsWith('test')" :x="m.cx - 4" :y="lane.y - 4" width="8" height="8" :class="m.kind" />
          <path v-else :d="`M${m.cx} ${lane.y - 6}l6 6-6 6-6-6z`" :class="m.kind" />
        </g>
        <g v-for="s in lane.ahead" :key="s.key">
          <title>Planned: {{ s.label }}</title>
          <circle :cx="s.cx" :cy="lane.y" r="4" class="ahead" />
        </g>
      </g>

      <g
        v-for="d in dots"
        :key="d.c.id"
        class="dot"
        :class="[`kind-${d.c.kind}`, { live: d.live, taken: !d.live, scrubbed: d.c.id === scrubbedId }]"
        :data-checkpoint="d.c.id"
        :data-step="d.c.step"
        @click="interactive && emit('scrub', d.c.id === scrubbedId ? null : d.c.id)"
      >
        <title>{{ d.label }}</title>
        <circle v-if="d.ring" :cx="d.cx" :cy="d.cy" r="9" class="ring" :class="`ring-${d.ring}`" />
        <rect v-if="d.c.kind === 'baseline'" :x="d.cx - 3.5" :y="d.cy - 3.5" width="7" height="7" class="baseline" />
        <template v-else-if="d.c.kind === 'revert'">
          <circle :cx="d.cx" :cy="d.cy" r="5.5" class="revert" />
          <text :x="d.cx" :y="d.cy + 3.5" text-anchor="middle" class="revert-glyph">↶</text>
        </template>
        <template v-else>
          <circle :cx="d.cx" :cy="d.cy" r="5" :fill="d.live ? d.color : 'var(--surface-1)'" :stroke="d.color" stroke-width="1.6" />
          <line v-if="!d.live" :x1="d.cx - 6" :y1="d.cy + 6" :x2="d.cx + 6" :y2="d.cy - 6" :stroke="d.color" stroke-width="1.6" />
        </template>
        <!-- A bigger invisible target: small dots are hard to hit (Fitts). -->
        <circle v-if="interactive" :cx="d.cx" :cy="d.cy" r="11" class="hit" />
      </g>

      <g v-if="events.length">
        <line :x1="nowX" :x2="nowX" :y1="TOP - 4" :y2="height - 4" class="now" />
        <text :x="nowX + 4" :y="TOP - 6" class="now-label">now</text>
      </g>
      <g v-if="scrubbedDot" class="playhead">
        <line :x1="scrubbedDot.cx" :x2="scrubbedDot.cx" :y1="TOP - 4" :y2="height - 4" />
        <circle :cx="scrubbedDot.cx" :cy="scrubbedDot.cy" r="8.5" class="playhead-ring" />
        <text :x="scrubbedDot.cx + 5" :y="TOP - 6">{{ scrubLabel }}</text>
      </g>
    </svg>
  </div>
</template>

<style scoped>
.river {
  width: 100%;
  overflow: hidden;
  border-radius: var(--radius-sm);
}
.river.interactive:focus-visible {
  outline-offset: 0;
}
svg {
  display: block;
  font-family: var(--font);
}
.bands rect {
  fill: var(--surface-2);
}
.bands rect.odd {
  fill: var(--surface-0);
  stroke: var(--surface-2);
}
.lane {
  stroke: var(--border);
}
.lane-name {
  font-size: var(--text-xs);
  font-weight: 600;
}
.read {
  stroke: var(--text-faint);
}
.test-ok {
  fill: var(--good);
}
.test-bad {
  fill: var(--critical);
}
.ask {
  fill: none;
  stroke: var(--text-muted);
  stroke-width: 1.4;
}
.ask-open {
  fill: var(--accent);
}
.ahead {
  fill: var(--surface-1);
  stroke: var(--text-muted);
  stroke-width: 1.4;
}
.interactive .dot {
  cursor: pointer;
}
.hit {
  fill: transparent;
}
.baseline {
  fill: var(--surface-1);
  stroke: var(--text-muted);
  stroke-width: 1.4;
}
.revert {
  fill: var(--surface-1);
  stroke: var(--text-muted);
  stroke-width: 1.4;
}
.revert-glyph {
  font-size: 9px;
  font-weight: 700;
  fill: var(--text-muted);
  pointer-events: none;
}
.ring {
  fill: none;
  stroke-width: 2;
}
.ring-target {
  stroke: var(--text);
}
.ring-dependent {
  stroke: var(--warning);
  stroke-dasharray: 3 2;
}
.now {
  stroke: var(--text);
  stroke-dasharray: 3 3;
}
.now-label,
.playhead text {
  font-size: 10px;
  fill: var(--text-muted);
}
.playhead line {
  stroke: var(--text);
  stroke-width: 1.5;
}
.playhead text {
  fill: var(--text);
  font-weight: 600;
}
.playhead-ring {
  fill: none;
  stroke: var(--text);
  stroke-width: 2;
}
</style>
