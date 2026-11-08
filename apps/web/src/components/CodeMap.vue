<script setup lang="ts">
/**
 * Rough code map (BRIEF §9.2): folder = region, file = tile, area ∝ lines.
 *   unread by any agent   faded ("fog of war": claims here are guesses)
 *   read                  outline in the agent's colour
 *   written               filled with the agent's colour
 *   written by 2+ agents  hatched (overlap, before any merge conflict)
 *   the file a waiting agent asks about: the only pulsing tile
 * Presence marks (agent initials) sit on each agent's last-touched file.
 * focusPaths (Phase 2): the file(s) of the step the river is scrubbed to get
 * a solid outline, so "which file was that?" is answered where files live.
 */
import { computed, onBeforeUnmount, onMounted, ref } from 'vue';
import { hierarchy, treemap, type HierarchyRectangularNode } from 'd3-hierarchy';
import type { AgentView, PeripheraEvent } from '@periphera/core';
import type { TreeNode } from '../api';

const props = withDefaults(
  defineProps<{
    tree: TreeNode | null;
    agents: AgentView[];
    events: PeripheraEvent[];
    labels?: boolean;
    focusPaths?: string[];
  }>(),
  { labels: true, focusPaths: () => [] },
);

const box = ref<HTMLElement | null>(null);
const size = ref({ w: 600, h: 400 });
let observer: ResizeObserver | null = null;
onMounted(() => {
  observer = new ResizeObserver(([entry]) => {
    if (entry) size.value = { w: entry.contentRect.width, h: entry.contentRect.height };
  });
  if (box.value) observer.observe(box.value);
});
onBeforeUnmount(() => observer?.disconnect());

const byPath = computed(() => {
  const read = new Map<string, string[]>();
  const written = new Map<string, string[]>();
  const add = (m: Map<string, string[]>, p: string, id: string) => {
    const list = m.get(p) ?? [];
    if (!list.includes(id)) m.set(p, [...list, id]);
  };
  const last = new Map<string, string>(); // agent → last touched path
  for (const e of props.events) {
    if (!e.agentId) continue;
    if (e.type === 'file.read') add(read, e.payload.path, e.agentId);
    if (e.type === 'file.written') add(written, e.payload.path, e.agentId);
    if (e.type === 'file.read' || e.type === 'file.written') last.set(e.agentId, e.payload.path);
  }
  return { read, written, last };
});

const color = (agentId: string) => {
  const a = props.agents.find((x) => x.id === agentId);
  return a ? `var(--${a.colorToken})` : 'var(--text-muted)';
};

const layout = computed(() => {
  if (!props.tree) return null;
  const root = hierarchy(props.tree)
    .sum((d) => (d.children ? 0 : (d.lines ?? 1)))
    .sort((a, b) => (b.value ?? 0) - (a.value ?? 0));
  return treemap<TreeNode>()
    .size([Math.max(size.value.w, 10), Math.max(size.value.h, 10)])
    .paddingOuter(3)
    .paddingTop((d) => (props.labels && d.depth >= 1 && d.depth <= 2 ? 16 : 3))
    .paddingInner(2)
    .round(true)(root);
});

const folders = computed(() => (layout.value?.descendants() ?? []).filter((d) => d.children && d.depth > 0));
const leaves = computed(() => layout.value?.leaves() ?? []);

const waitingPaths = computed(() => {
  const set = new Set<string>();
  for (const a of props.agents) if (a.state === 'waiting') {
    const p = byPath.value.last.get(a.id);
    if (p) set.add(p);
  }
  return set;
});

function tile(d: HierarchyRectangularNode<TreeNode>) {
  const p = d.data.path;
  const writers = byPath.value.written.get(p) ?? [];
  const readers = byPath.value.read.get(p) ?? [];
  return {
    writers,
    readers,
    fog: !writers.length && !readers.length,
    overlap: writers.length > 1,
    waiting: waitingPaths.value.has(p),
  };
}

const presence = computed(() =>
  props.agents
    .map((a, i) => {
      const p = byPath.value.last.get(a.id);
      const leaf = p ? leaves.value.find((l) => l.data.path === p) : undefined;
      if (!leaf) return null;
      return { id: a.id, initial: a.name[0] ?? '?', x: leaf.x0 + 10 + i * 18, y: leaf.y0 + 10, color: `var(--${a.colorToken})` };
    })
    .filter((m): m is NonNullable<typeof m> => !!m),
);
</script>

<template>
  <div ref="box" class="treemap">
    <svg v-if="layout" :width="size.w" :height="size.h" role="img" aria-label="Code map of the demo repo">
      <defs>
        <pattern id="hatch" width="6" height="6" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
          <rect width="6" height="6" fill="var(--warning-soft)" />
          <line x1="0" y1="0" x2="0" y2="6" stroke="var(--warning)" stroke-width="2" />
        </pattern>
      </defs>
      <g v-for="f in folders" :key="f.data.path">
        <rect :x="f.x0" :y="f.y0" :width="f.x1 - f.x0" :height="f.y1 - f.y0" class="folder" />
        <text v-if="labels && f.depth <= 2 && f.x1 - f.x0 > 40" :x="f.x0 + 4" :y="f.y0 + 12" class="folder-label">
          {{ f.data.name }}
        </text>
      </g>
      <g v-for="d in leaves" :key="d.data.path" :data-path="d.data.path">
        <title>{{ d.data.path }} · {{ d.data.lines }} lines</title>
        <rect
          :x="d.x0"
          :y="d.y0"
          :width="Math.max(0, d.x1 - d.x0)"
          :height="Math.max(0, d.y1 - d.y0)"
          rx="2"
          class="file"
          :class="{ fog: tile(d).fog, waiting: tile(d).waiting }"
          :fill="tile(d).overlap ? 'url(#hatch)' : tile(d).writers.length ? color(tile(d).writers[0]!) : 'var(--surface-1)'"
          :fill-opacity="tile(d).writers.length && !tile(d).overlap ? 0.45 : 1"
          :stroke="tile(d).waiting ? 'var(--accent)' : tile(d).readers.length ? color(tile(d).readers[0]!) : 'var(--border)'"
          :stroke-width="tile(d).waiting ? 3 : tile(d).readers.length ? 1.6 : 1"
        />
        <text
          v-if="labels && d.x1 - d.x0 > 64 && d.y1 - d.y0 > 18"
          :x="d.x0 + 4"
          :y="d.y0 + 13"
          class="file-label"
          :class="{ fog: tile(d).fog }"
        >
          {{ d.data.name }}
        </text>
      </g>
      <g v-for="d in leaves.filter((l) => focusPaths.includes(l.data.path))" :key="'focus-' + d.data.path" class="focus">
        <rect :x="d.x0 - 1" :y="d.y0 - 1" :width="Math.max(0, d.x1 - d.x0 + 2)" :height="Math.max(0, d.y1 - d.y0 + 2)" rx="3" />
      </g>
      <g v-for="m in presence" :key="m.id" class="presence">
        <circle :cx="m.x" :cy="m.y" r="8" :fill="m.color" />
        <text :x="m.x" :y="m.y + 3.5" text-anchor="middle">{{ m.initial }}</text>
      </g>
    </svg>
    <p v-else class="muted loading">Start a run to draw the map.</p>
  </div>
</template>

<style scoped>
.treemap {
  position: relative;
  width: 100%;
  height: 100%;
  min-height: 120px;
  overflow: hidden;
}
svg {
  display: block;
  font-family: var(--font);
}
.folder {
  fill: var(--surface-0);
  stroke: var(--border);
}
.folder-label {
  font-size: 10px;
  fill: var(--text-muted);
  text-transform: uppercase;
  letter-spacing: 0.04em;
}
.file {
  transition:
    fill var(--dur-state) var(--ease-out),
    stroke var(--dur-state) var(--ease-out);
}
.file.fog {
  opacity: 0.4;
}
.file.waiting {
  animation: tile-pulse var(--dur-pulse) ease-in-out infinite;
}
.treemap:hover .file.waiting {
  animation-play-state: paused;
}
@keyframes tile-pulse {
  50% {
    stroke-opacity: 0.25;
  }
}
@media (prefers-reduced-motion: reduce) {
  .file.waiting {
    animation: none;
  }
}
.file-label {
  font-size: 10px;
  fill: var(--text);
  pointer-events: none;
}
.file-label.fog {
  fill: var(--text-faint);
}
.focus rect {
  fill: none;
  stroke: var(--text);
  stroke-width: 2.5;
  pointer-events: none;
}
.presence text {
  font-size: 10px;
  font-weight: 700;
  fill: var(--surface-1);
  pointer-events: none;
}
.loading {
  padding: var(--space-4);
}
</style>
