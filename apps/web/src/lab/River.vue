<script setup lang="ts">
/**
 * Rough time river (BRIEF §9.1): one lane per agent, time left to right.
 *   tick       a file read
 *   dot        a file written (Phase 2: each one becomes a checkpoint)
 *   square     a test run (good/critical)
 *   diamond    a question (accent while open)
 *   hollow dot plan steps still ahead, to the right of "now"
 * "Now" snaps to the latest event instead of following a ticking clock, so
 * the river stays still between events (principle 2: one moving thing).
 */
import { computed, onBeforeUnmount, onMounted, ref } from 'vue';
import { scaleLinear } from 'd3-scale';
import type { AgentView, PeripheraEvent, QuestionView } from '@periphera/core';

const props = defineProps<{ agents: AgentView[]; events: PeripheraEvent[]; questions: QuestionView[] }>();

const LANE = 34;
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

const t0 = computed(() => (props.events[0] ? Date.parse(props.events[0].ts) : 0));
const tNow = computed(() => (props.events.length ? Date.parse(props.events.at(-1)!.ts) : 0));
const x = computed(() =>
  scaleLinear()
    .domain([t0.value, Math.max(tNow.value, t0.value + 1000)])
    .range([LEFT, Math.max(LEFT + 50, width.value - AHEAD)]),
);
const height = computed(() => props.agents.length * LANE + 24);
const openIds = computed(() => new Set(props.questions.map((q) => q.id)));

const lanes = computed(() =>
  props.agents.map((agent, i) => {
    const y = 12 + i * LANE + LANE / 2;
    const marks = props.events
      .filter((e) => e.agentId === agent.id)
      .flatMap((e) => {
        const cx = x.value(Date.parse(e.ts));
        switch (e.type) {
          case 'file.read':
            return [{ kind: 'read', cx, key: e.id, label: `Read ${e.payload.path}` }];
          case 'file.written':
            return [{ kind: 'write', cx, key: e.id, label: `Wrote ${e.payload.path}` }];
          case 'test.ran':
            return [{ kind: e.payload.failed ? 'test-bad' : 'test-ok', cx, key: e.id, label: `Tests ${e.payload.passed}/${e.payload.passed + e.payload.failed}` }];
          case 'question.asked':
            return [{ kind: openIds.value.has(e.payload.questionId) ? 'ask-open' : 'ask', cx, key: e.id, label: e.payload.text }];
          default:
            return [];
        }
      });
    const ahead = agent.plan.filter((s) => !s.done).map((s, j) => ({ key: s.id, cx: x.value(tNow.value) + 18 + j * 22, label: s.text }));
    return { agent, y, marks, ahead };
  }),
);
</script>

<template>
  <div ref="box" class="river">
    <svg :width="width" :height="height" role="img" aria-label="Time river: one lane per agent">
      <g v-for="lane in lanes" :key="lane.agent.id">
        <line :x1="LEFT" :x2="width - 8" :y1="lane.y" :y2="lane.y" class="lane" />
        <text x="8" :y="lane.y + 4" class="lane-name" :style="{ fill: `var(--${lane.agent.colorToken})` }">
          {{ lane.agent.name }}
        </text>
        <g v-for="m in lane.marks" :key="m.key">
          <title>{{ m.label }}</title>
          <line v-if="m.kind === 'read'" :x1="m.cx" :x2="m.cx" :y1="lane.y - 4" :y2="lane.y + 4" class="read" />
          <circle v-else-if="m.kind === 'write'" :cx="m.cx" :cy="lane.y" r="4.5" :fill="`var(--${lane.agent.colorToken})`" />
          <rect v-else-if="m.kind.startsWith('test')" :x="m.cx - 4" :y="lane.y - 4" width="8" height="8" :class="m.kind" />
          <path v-else :d="`M${m.cx} ${lane.y - 6}l6 6-6 6-6-6z`" :class="m.kind" />
        </g>
        <g v-for="s in lane.ahead" :key="s.key">
          <title>Planned: {{ s.label }}</title>
          <circle :cx="s.cx" :cy="lane.y" r="4" class="ahead" />
        </g>
      </g>
      <g v-if="events.length">
        <line :x1="x(tNow)" :x2="x(tNow)" y1="4" :y2="height - 4" class="now" />
        <text :x="x(tNow) + 4" y="10" class="now-label">now</text>
      </g>
    </svg>
  </div>
</template>

<style scoped>
.river {
  width: 100%;
  overflow: hidden;
}
svg {
  display: block;
  font-family: var(--font);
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
.now {
  stroke: var(--text);
  stroke-dasharray: 3 3;
}
.now-label {
  font-size: 10px;
  fill: var(--text-muted);
}
</style>
