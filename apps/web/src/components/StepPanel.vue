<script setup lang="ts">
/**
 * The right-hand region in Phase 2: decisions about changes.
 *
 *   scrubbed to a checkpoint   that step: its intent, file, diff
 *   at "now"                   each task's changes, in one line
 *
 * Questions still live in the rail rows (D10) until the Phase 3 inbox moves
 * them here; this panel never hides them.
 */
import { computed } from 'vue';
import { isLive, liveSteps, taskIsRunning } from '@periphera/core';
import DiffView from './DiffView.vue';
import { useLog } from '../stores/log';

const log = useLog();

const cp = computed(() => log.scrubbed);
const agent = computed(() => (cp.value?.agentId ? log.state.agents[cp.value.agentId] : undefined));
const taskWrites = computed(() => (cp.value ? log.checkpoints.filter((c) => c.taskId === cp.value!.taskId && c.kind === 'write').length : 0));
const live = computed(() => (cp.value ? isLive(log.state, cp.value.id) : false));
const when = (ts: string) => new Date(ts).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' });

const tasks = computed(() =>
  log.tasks.map((t) => {
    const steps = liveSteps(log.state, t.id);
    const files = new Set(steps.flatMap((s) => s.files));
    return { task: t, steps: steps.length, files: files.size, running: taskIsRunning(log.state, t.id) };
  }),
);
</script>

<template>
  <section class="panel" aria-label="Changes">
    <template v-if="cp">
      <header class="card-head">
        <p class="eyebrow">
          <template v-if="cp.kind === 'write'">Step {{ cp.step }} of {{ taskWrites }}</template>
          <template v-else-if="cp.kind === 'revert'">A revert</template>
          <template v-else>Before any change</template>
          <span v-if="agent" class="who" :style="{ '--agent': `var(--${agent.colorToken})` }">{{ agent.name }}</span>
          <span class="muted">· {{ when(cp.ts) }}</span>
        </p>
        <h2 class="intent">{{ cp.label }}</h2>
        <p v-if="cp.files.length" class="files">{{ cp.files.join(', ') }}</p>
        <p v-if="cp.kind === 'write' && !live" class="taken">Taken back by a later revert.</p>
      </header>
      <DiffView v-if="cp.kind !== 'baseline'" :checkpoint-id="cp.id" />
      <p v-else class="muted">Every step of this task starts from here: the demo app as the agent found it.</p>
    </template>

    <template v-else>
      <h2 class="title">Changes</h2>
      <ul class="tasks">
        <li v-for="t in tasks" :key="t.task.id" class="task" :data-task-id="t.task.id">
          <strong>{{ t.task.title }}</strong>
          <span class="muted">
            {{ t.steps }} {{ t.steps === 1 ? 'step' : 'steps' }} · {{ t.files }} {{ t.files === 1 ? 'file' : 'files' }} changed
            <template v-if="t.running"> · still working</template>
          </span>
        </li>
      </ul>
      <p class="hint muted">
        Look back at any step: <kbd>[</kbd> <kbd>]</kbd> on the river below, <kbd>Esc</kbd> for now.
      </p>
    </template>
  </section>
</template>

<style scoped>
.panel {
  display: flex;
  flex-direction: column;
  gap: var(--space-3);
  min-height: 0;
}
.eyebrow {
  display: flex;
  flex-wrap: wrap;
  align-items: baseline;
  gap: var(--space-2);
  font-size: var(--text-xs);
  font-weight: 600;
  color: var(--text-muted);
}
.who {
  padding-left: var(--space-2);
  border-left: 3px solid var(--agent);
  color: var(--text);
}
.intent {
  margin-top: var(--space-1);
  font-size: var(--text-md);
  font-weight: 600;
}
.files {
  font-family: var(--font-mono);
  font-size: var(--text-xs);
  color: var(--text-muted);
  overflow-wrap: anywhere;
}
.taken {
  margin-top: var(--space-1);
  font-size: var(--text-xs);
  color: var(--text-muted);
}
.title {
  font-size: var(--text-xs);
  font-weight: 600;
  letter-spacing: 0.04em;
  text-transform: uppercase;
  color: var(--text-muted);
}
.tasks {
  display: grid;
  gap: var(--space-2);
  margin: 0;
  padding: 0;
  list-style: none;
}
.task {
  display: grid;
  gap: 2px;
  padding: var(--space-2) var(--space-3);
  border: 1px solid var(--border);
  border-radius: var(--radius);
  background: var(--surface-1);
}
.task .muted {
  font-size: var(--text-xs);
}
.hint {
  font-size: var(--text-xs);
}
.muted {
  color: var(--text-muted);
}
</style>
