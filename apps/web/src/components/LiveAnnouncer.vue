<script setup lang="ts">
/**
 * Screen-reader announcements for state changes (BRIEF §9.3), politely: they
 * wait until the user is idle. Only state changes are announced, not every
 * file read, for the same reason the screen shows chapters, not a raw log.
 */
import { ref, watch } from 'vue';
import { AGENT_STATE_LABEL, type AgentView } from '@periphera/core';

const props = defineProps<{ agents: AgentView[] }>();
const message = ref('');
const seen = new Map<string, string>();

watch(
  () => props.agents.map((a) => [a.id, a.name, a.state] as const),
  (now) => {
    const changes: string[] = [];
    for (const [id, name, state] of now) {
      const before = seen.get(id);
      if (before !== undefined && before !== state) changes.push(`${name}: ${AGENT_STATE_LABEL[state]}`);
      seen.set(id, state);
    }
    if (changes.length) message.value = changes.join('. ');
  },
  { immediate: true },
);
</script>

<template>
  <div class="sr-only" role="status" aria-live="polite" aria-atomic="true">{{ message }}</div>
</template>
