<script setup lang="ts">
/**
 * Principle 1, "glance in 3 seconds": six counts that answer the six
 * questions (what is running, waiting, changed, failed, needs approval,
 * unverified) without a scroll or a click.
 *
 * Zero is drawn muted so the eye skips it; only non-zero numbers carry
 * weight. Accent appears only on "needs you", critical only on "failed".
 */
import { computed } from 'vue';
import type { AgentView, PeripheraEvent, QuestionView } from '@periphera/core';

const props = defineProps<{ agents: AgentView[]; questions: QuestionView[]; events: PeripheraEvent[] }>();

const tiles = computed(() => {
  const a = props.agents;
  const changed = new Set(a.flatMap((x) => x.filesWritten)).size;
  const failed = a.filter((x) => x.state === 'blocked' || (x.lastTest?.failed ?? 0) > 0).length;
  // A change is unverified unless the agent said it verified it.
  const unverified = props.events.filter(
    (e) => e.type === 'file.written' && e.payload.confidence !== 'verified',
  ).length;
  return [
    { key: 'running', label: 'Running', value: a.filter((x) => x.state === 'working' || x.state === 'planning').length, tone: '' },
    { key: 'waiting', label: 'Needs you', value: props.questions.length, tone: 'accent' },
    { key: 'changed', label: 'Files changed', value: changed, tone: '' },
    { key: 'failed', label: 'Failing or blocked', value: failed, tone: 'critical' },
    { key: 'review', label: 'Unreviewed', value: a.filter((x) => x.state === 'done_unreviewed').length, tone: '' },
    { key: 'unverified', label: 'Unverified changes', value: unverified, tone: '' },
  ];
});
</script>

<template>
  <section class="glance" aria-label="At a glance">
    <dl>
      <div v-for="t in tiles" :key="t.key" class="tile" :class="[t.value ? `on tone-${t.tone}` : 'off']" :data-tile="t.key">
        <dt>{{ t.label }}</dt>
        <dd>{{ t.value }}</dd>
      </div>
    </dl>
  </section>
</template>

<style scoped>
dl {
  display: grid;
  grid-template-columns: repeat(6, minmax(0, 1fr));
  gap: var(--space-2);
  margin: 0;
}
.tile {
  display: flex;
  flex-direction: column-reverse;
  gap: 2px;
  padding: var(--space-3);
  border: 1px solid var(--border);
  border-radius: var(--radius);
  background: var(--surface-1);
}
dt {
  font-size: var(--text-xs);
  color: var(--text-muted);
}
dd {
  margin: 0;
  font-size: var(--text-lg);
  font-weight: 600;
  font-variant-numeric: tabular-nums;
}
.off dd {
  color: var(--text-faint);
  font-weight: 400;
}
.on.tone-accent {
  border-color: var(--accent);
  background: var(--accent-soft);
}
.on.tone-accent dd,
.on.tone-accent dt {
  color: var(--accent);
}
.on.tone-critical dd {
  color: var(--critical);
}
@media (max-width: 1100px) {
  dl {
    grid-template-columns: repeat(3, minmax(0, 1fr));
  }
}
</style>
