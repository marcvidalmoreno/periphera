<script setup lang="ts">
/**
 * Shown only in the static demo build. One calm line, always the same place,
 * saying plainly what this is (a recording) and what is real (the app, the fold).
 */
</script>

<template>
  <p class="demo-banner" role="note">
    <strong>Recorded demo.</strong>
    <span>
      A real mock run, replayed as you act. The full app runs locally with a real server:
      <a href="https://github.com/marcvidalmoreno/periphera">source and setup</a>.
    </span>
  </p>
</template>

<style scoped>
.demo-banner {
  display: flex;
  flex-wrap: wrap;
  align-items: baseline;
  justify-content: center;
  gap: var(--space-1) var(--space-2);
  padding: var(--space-1) var(--space-4);
  font-size: var(--text-sm);
  color: var(--text);
  background: var(--accent-soft);
  border-bottom: 1px solid var(--border);
  text-align: center;
}
.demo-banner a {
  color: var(--accent);
}
</style>
