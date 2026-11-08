<script setup lang="ts">
/**
 * /lab: three rough directions plus the hybrid, all fed by the same live
 * event stream, so they can be compared on the same run. Deliberately
 * greyscale-ish: agent colours become greys, so we judge layout and
 * attention, not palette. The accent ("needs you") keeps its colour,
 * because it is the one cue every variant must get right.
 */
import { RouterLink, RouterView } from 'vue-router';
import StartRun from '../components/StartRun.vue';
import { useLog } from '../stores/log';

const log = useLog();
const variants = [
  { to: '/lab/a', label: 'A · Control Room' },
  { to: '/lab/b', label: 'B · Living Canvas' },
  { to: '/lab/c', label: 'C · The Score' },
  { to: '/lab/hybrid', label: 'Hybrid · Calm Control Room' },
];
</script>

<template>
  <div class="lab">
    <header class="lab-bar">
      <RouterLink to="/" class="back">← Periphera</RouterLink>
      <strong>Lab</strong>
      <nav aria-label="Variants">
        <RouterLink v-for="v in variants" :key="v.to" :to="v.to" class="tab" active-class="active">{{ v.label }}</RouterLink>
      </nav>
      <span class="spacer" />
      <span v-if="log.session" class="muted session">{{ log.session.name }}</span>
      <StartRun only="parallel" compact />
    </header>
    <div class="lab-body">
      <RouterView />
    </div>
  </div>
</template>

<style scoped>
.lab {
  /* Greyscale-ish agent identities for judging layout, not colour. */
  --agent-1: #3d3d3a;
  --agent-2: #7a7a74;
  --agent-3: #5a5a55;
  --agent-4: #9a9a93;
  --agent-5: #2a2a28;
  display: grid;
  grid-template-rows: auto 1fr;
  height: 100%;
}
@media (prefers-color-scheme: dark) {
  .lab {
    --agent-1: #d8d8d2;
    --agent-2: #9a9a93;
    --agent-3: #bdbdb6;
    --agent-4: #7a7a74;
    --agent-5: #ecece7;
  }
}
.lab-bar {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: var(--space-3);
  padding: var(--space-2) var(--space-4);
  border-bottom: 1px solid var(--border);
  background: var(--surface-1);
}
.back {
  color: var(--text-muted);
  text-decoration: none;
}
nav {
  display: flex;
  gap: var(--space-1);
}
.tab {
  padding: var(--space-1) var(--space-2);
  border-radius: var(--radius-sm);
  color: var(--text-muted);
  text-decoration: none;
}
.tab:hover {
  background: var(--surface-2);
}
.tab.active {
  background: var(--text);
  color: var(--surface-1);
}
.spacer {
  flex: 1;
}
.session {
  font-size: var(--text-xs);
}
.lab-body {
  min-height: 0;
}
</style>
