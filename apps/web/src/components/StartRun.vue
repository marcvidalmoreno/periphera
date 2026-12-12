<script setup lang="ts">
/**
 * Start a mock run. No tokens are spent: the MockAgent replays a recorded
 * script, but files really change in a throwaway worktree.
 */
import { onMounted, ref } from 'vue';
import { api, type Scenario } from '../api';
import { useLog } from '../stores/log';
import { STATIC_DEMO } from '../demo';

const props = withDefaults(defineProps<{ only?: string; compact?: boolean }>(), { only: undefined, compact: false });
const emit = defineEmits<{ started: [sessionId: string] }>();

const log = useLog();
const scenarios = ref<Scenario[]>([]);
const pace = ref(1);
const busy = ref(false);
const error = ref('');

onMounted(async () => {
  try {
    const all = await api.scenarios();
    scenarios.value = props.only ? all.filter((s) => s.id === props.only) : all;
  } catch (e) {
    error.value = `Can't reach the server: ${(e as Error).message}`;
  }
});

async function start(id: string) {
  busy.value = true;
  error.value = '';
  try {
    const { sessionId } = await api.start(id, pace.value);
    log.pickSession(null); // follow the newest session: the one we just started
    emit('started', sessionId);
  } catch (e) {
    error.value = (e as Error).message;
  } finally {
    busy.value = false;
  }
}
</script>

<template>
  <div class="start" :class="{ compact }">
    <div class="buttons">
      <button
        v-for="(s, i) in scenarios"
        :key="s.id"
        type="button"
        class="btn"
        :class="i === 0 && !compact ? 'btn-primary' : ''"
        :disabled="busy"
        :title="s.description"
        :data-scenario="s.id"
        @click="start(s.id)"
      >
        Start: {{ s.title.toLowerCase() }}
      </button>
    </div>
    <label v-if="!STATIC_DEMO" class="pace">
      Pace
      <select v-model.number="pace">
        <option :value="1">Recorded (about 1 min)</option>
        <option :value="0.25">Fast (4×)</option>
      </select>
    </label>
    <p v-if="error" class="error" role="alert">{{ error }}</p>
  </div>
</template>

<style scoped>
.start {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: var(--space-3);
}
.buttons {
  display: flex;
  flex-wrap: wrap;
  gap: var(--space-2);
}
.pace {
  display: inline-flex;
  align-items: center;
  gap: var(--space-2);
  font-size: var(--text-xs);
  color: var(--text-muted);
}
.pace select {
  font: inherit;
  padding: var(--space-1) var(--space-2);
  border: 1px solid var(--border-strong);
  border-radius: var(--radius-sm);
  background: var(--surface-1);
  color: var(--text);
}
.error {
  flex-basis: 100%;
  color: var(--critical);
  font-size: var(--text-xs);
}
</style>
