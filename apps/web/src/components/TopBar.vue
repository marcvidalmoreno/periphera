<script setup lang="ts">
/**
 * Top bar: which session, which autonomy mode, is the stream live.
 * The budget meter from BRIEF §9.1 arrives with the real SDK (Phase 3);
 * a mock run costs nothing, so we don't fake a number.
 */
import { computed } from 'vue';
import { RouterLink } from 'vue-router';
import { MODE_LABEL } from '@periphera/core';
import { useLog } from '../stores/log';

const log = useLog();
const mode = computed(() => {
  const task = log.tasks[0];
  return task ? MODE_LABEL[task.mode] : null;
});
const connectionLabel = computed(
  () => ({ live: 'Live', connecting: 'Connecting…', offline: 'Offline' })[log.connection],
);

function onPick(e: Event) {
  const value = (e.target as HTMLSelectElement).value;
  log.pickSession(value === '__latest' ? null : value);
}
</script>

<template>
  <header class="topbar">
    <strong class="brand">Periphera</strong>

    <label v-if="log.sessions.length" class="session">
      <span class="sr-only">Session</span>
      <select :value="log.pickedSessionId ?? '__latest'" @change="onPick">
        <option v-for="(s, i) in log.sessions" :key="s.id" :value="i === 0 ? '__latest' : s.id">
          {{ s.name }} · {{ new Date(s.createdAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) }}
          {{ i === 0 ? '(latest)' : '' }}
        </option>
      </select>
    </label>

    <span v-if="mode" class="chip" title="Autonomy mode (set in handshake.yaml from Phase 3)">Mode: {{ mode }}</span>

    <span class="spacer" />

    <slot />

    <RouterLink class="btn btn-quiet" to="/lab">Lab</RouterLink>
    <span class="conn" :class="`conn--${log.connection}`" role="status">
      <span class="dot" aria-hidden="true" />{{ connectionLabel }}
    </span>
  </header>
</template>

<style scoped>
.topbar {
  display: flex;
  align-items: center;
  gap: var(--space-3);
  height: 52px;
  padding: 0 var(--space-4);
  border-bottom: 1px solid var(--border);
  background: var(--surface-1);
}
.brand {
  font-size: var(--text-md);
  letter-spacing: 0.01em;
}
.session select {
  font: inherit;
  max-width: 320px;
  padding: var(--space-1) var(--space-2);
  border: 1px solid var(--border);
  border-radius: var(--radius-sm);
  background: var(--surface-1);
  color: var(--text);
}
.chip {
  padding: 2px var(--space-2);
  border: 1px solid var(--border);
  border-radius: 999px;
  font-size: var(--text-xs);
  color: var(--text-muted);
}
.spacer {
  flex: 1;
}
a.btn {
  text-decoration: none;
}
.conn {
  display: inline-flex;
  align-items: center;
  gap: var(--space-1);
  font-size: var(--text-xs);
  color: var(--text-muted);
}
.dot {
  width: 8px;
  height: 8px;
  border-radius: 50%;
  background: var(--text-faint);
}
.conn--live .dot {
  background: var(--good);
}
.conn--offline .dot {
  background: var(--critical);
}
@media (max-width: 759px) {
  .topbar {
    flex-wrap: wrap;
    height: auto;
    min-height: 52px;
    padding-block: var(--space-2);
  }
  .session select {
    max-width: 100%;
  }
}
</style>
