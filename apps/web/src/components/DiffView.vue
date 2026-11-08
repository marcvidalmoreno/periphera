<script setup lang="ts">
/**
 * One step's diff, read from its checkpoint (git diff n-1 → n). Small and
 * quiet: added lines on a soft green, removed on a soft red, each with a
 * +/− sign so colour is never the only carrier of meaning.
 */
import { ref, watch } from 'vue';
import { api } from '../api';

const props = defineProps<{ checkpointId: string }>();
const lines = ref<{ kind: 'add' | 'del' | 'hunk' | 'file' | 'ctx'; text: string }[]>([]);
const error = ref('');
const loading = ref(true);

watch(
  () => props.checkpointId,
  async (id) => {
    lines.value = [];
    error.value = '';
    loading.value = true;
    try {
      const { diff } = await api.diff(id);
      if (id !== props.checkpointId) return; // scrubbed on meanwhile: a newer answer is coming
      loading.value = false;
      lines.value = diff
        .split('\n')
        .filter((l) => l && !l.startsWith('index ') && !l.startsWith('--- ') && !l.startsWith('+++ ') && !l.startsWith('new file') && !l.startsWith('deleted file'))
        .map((l) => {
          if (l.startsWith('diff --git')) return { kind: 'file' as const, text: l.replace(/^diff --git a\/(\S+) b\/.*$/, '$1') };
          if (l.startsWith('@@')) return { kind: 'hunk' as const, text: '⋯' };
          if (l.startsWith('+')) return { kind: 'add' as const, text: l };
          if (l.startsWith('-')) return { kind: 'del' as const, text: l };
          return { kind: 'ctx' as const, text: l };
        });
    } catch (e) {
      loading.value = false;
      error.value = (e as Error).message;
    }
  },
  { immediate: true },
);
</script>

<template>
  <div class="diff" aria-label="What this step changed">
    <p v-if="error" class="muted">{{ error }}</p>
    <p v-else-if="loading" class="muted">Reading the change…</p>
    <p v-else-if="!lines.length" class="muted">No change to show.</p>
    <pre v-else><code><span v-for="(l, i) in lines" :key="i" :class="l.kind">{{ l.text }}
</span></code></pre>
  </div>
</template>

<style scoped>
.diff {
  max-height: 260px;
  overflow: auto;
  border: 1px solid var(--border);
  border-radius: var(--radius-sm);
  background: var(--surface-1);
}
pre {
  margin: 0;
  padding: var(--space-2) 0;
  font-family: var(--font-mono);
  font-size: 11.5px;
  line-height: 1.5;
}
span {
  display: block;
  padding: 0 var(--space-2);
  white-space: pre;
}
.add {
  background: var(--good-soft);
}
.del {
  background: var(--critical-soft);
}
.hunk {
  color: var(--text-faint);
}
.file {
  margin-top: var(--space-1);
  font-family: var(--font);
  font-weight: 600;
  color: var(--text-muted);
}
.file:first-child {
  margin-top: 0;
}
.ctx {
  color: var(--text-muted);
}
.muted {
  padding: var(--space-2);
}
</style>
