<script setup lang="ts">
/** The 3-line judgement note under each /lab variant (BRIEF §11). */
defineProps<{ optimises: string; costs: string; verdict: string }>();
</script>

<template>
  <aside class="note" aria-label="Design note">
    <p><strong>Optimises for:</strong> {{ optimises }}</p>
    <p><strong>Costs the user:</strong> {{ costs }}</p>
    <p><strong>My recommendation:</strong> {{ verdict }}</p>
  </aside>
</template>

<style scoped>
.note {
  display: grid;
  gap: 2px;
  padding: var(--space-3) var(--space-4);
  border-top: 1px solid var(--border);
  background: var(--surface-1);
  font-size: var(--text-xs);
  color: var(--text-muted);
}
strong {
  color: var(--text);
  font-weight: 600;
}
</style>
