<script setup lang="ts">
/**
 * One of the six agent states (principle 3): shape + colour + word, never
 * colour alone. The shapes stay distinct in greyscale and for colour-blind
 * eyes:
 *
 *   Planning          dashed ring       (thinking, not acting yet)
 *   Working           solid dot         (busy, nothing for you)
 *   Waiting on you    accent dot + ring (the ONLY thing that moves)
 *   Blocked           square            (stopped)
 *   Done (unreviewed) hollow check      (finished, not yet judged)
 *   Done              filled check
 */
import { AGENT_STATE_LABEL, type AgentState } from '@periphera/core';

withDefaults(defineProps<{ state: AgentState; showLabel?: boolean; size?: number }>(), {
  showLabel: true,
  size: 16,
});
</script>

<template>
  <span class="glyph" :class="`glyph--${state}`">
    <svg :width="size" :height="size" viewBox="0 0 16 16" aria-hidden="true">
      <circle v-if="state === 'planning'" cx="8" cy="8" r="5.5" fill="none" stroke="currentColor" stroke-width="1.6" stroke-dasharray="2.6 2.2" />
      <circle v-else-if="state === 'working'" cx="8" cy="8" r="4.5" fill="currentColor" />
      <g v-else-if="state === 'waiting'">
        <circle class="pulse" cx="8" cy="8" r="6.5" fill="none" stroke="currentColor" stroke-width="1.4" />
        <circle cx="8" cy="8" r="3.8" fill="currentColor" />
      </g>
      <rect v-else-if="state === 'blocked'" x="3" y="3" width="10" height="10" rx="1.5" fill="currentColor" />
      <g v-else-if="state === 'done_unreviewed'">
        <circle cx="8" cy="8" r="6" fill="none" stroke="currentColor" stroke-width="1.6" />
        <path d="M5.2 8.2l2 2 3.8-4" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" />
      </g>
      <g v-else>
        <circle cx="8" cy="8" r="6.5" fill="currentColor" />
        <path d="M5.2 8.2l2 2 3.8-4" fill="none" stroke="var(--surface-1)" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" />
      </g>
    </svg>
    <span v-if="showLabel" class="label">{{ AGENT_STATE_LABEL[state] }}</span>
    <span v-else class="sr-only">{{ AGENT_STATE_LABEL[state] }}</span>
  </span>
</template>

<style scoped>
.glyph {
  display: inline-flex;
  align-items: center;
  gap: var(--space-1);
  font-size: var(--text-xs);
  white-space: nowrap;
  transition: color var(--dur-state) var(--ease-out);
}
.glyph svg {
  flex: none;
}
.glyph--planning {
  color: var(--text-muted);
}
.glyph--working {
  color: var(--text);
}
.glyph--waiting {
  color: var(--accent);
  font-weight: 600;
}
.glyph--blocked {
  color: var(--critical);
}
.glyph--done_unreviewed,
.glyph--done {
  color: var(--good);
}
.label {
  color: inherit;
}

/* The one moving thing on screen (principle 2): slow, and it stops when you
   look at it (hover) or when you asked for less motion. */
.pulse {
  transform-origin: 8px 8px;
  animation: pulse var(--dur-pulse) ease-in-out infinite;
}
/* Containers pause it too: any ancestor with .pauses-motion, on hover/focus. */
.glyph:hover .pulse,
:global(.pauses-motion:hover) .pulse,
:global(.pauses-motion:focus-within) .pulse {
  animation-play-state: paused;
}
@keyframes pulse {
  0%,
  100% {
    opacity: 0.25;
    transform: scale(0.8);
  }
  50% {
    opacity: 1;
    transform: scale(1);
  }
}
@media (prefers-reduced-motion: reduce) {
  .pulse {
    animation: none;
    opacity: 1;
  }
}
</style>
