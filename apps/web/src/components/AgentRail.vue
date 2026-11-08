<script setup lang="ts">
/**
 * The agent rail: every agent of the session, one row each, in spawn order
 * (a stable order builds spatial memory: "the Refactorer is second").
 * Keyboard: ↑/↓ move between rows, Enter opens the activity, 1/2/3 answer.
 */
import { nextTick, ref } from 'vue';
import type { AgentView, QuestionView } from '@periphera/core';
import AgentRow from './AgentRow.vue';

const props = defineProps<{
  agents: AgentView[];
  questions: QuestionView[];
  selectedId: string | null;
  debt: number;
}>();
const emit = defineEmits<{ open: [agentId: string] }>();

const list = ref<HTMLElement | null>(null);

function questionFor(agent: AgentView) {
  return agent.openQuestionId ? props.questions.find((q) => q.id === agent.openQuestionId) : undefined;
}

async function move(delta: number, e: KeyboardEvent) {
  const buttons = [...(list.value?.querySelectorAll<HTMLButtonElement>('.row-main') ?? [])];
  const i = buttons.indexOf(document.activeElement as HTMLButtonElement);
  if (i < 0) return;
  e.preventDefault();
  await nextTick();
  buttons[Math.max(0, Math.min(buttons.length - 1, i + delta))]?.focus();
}
</script>

<template>
  <nav class="rail" aria-label="Agents">
    <h2 class="rail-title">Agents <span class="count">{{ agents.length }}</span></h2>
    <ul ref="list" class="rows" @keydown.down="move(1, $event)" @keydown.up="move(-1, $event)">
      <AgentRow
        v-for="agent in agents"
        :key="agent.id"
        :agent="agent"
        :question="questionFor(agent)"
        :selected="agent.id === selectedId"
        @open="emit('open', agent.id)"
      />
    </ul>
    <p v-if="agents.length" class="debt" :class="{ owed: debt > 0 }">
      Review debt: {{ debt }} {{ debt === 1 ? 'change' : 'changes' }} waiting for your review
    </p>
  </nav>
</template>

<style scoped>
.rail {
  display: flex;
  flex-direction: column;
  gap: var(--space-3);
  min-height: 0;
  padding: var(--space-4);
  border-right: 1px solid var(--border);
  background: var(--surface-0);
  overflow-y: auto;
}
.rail-title {
  font-size: var(--text-xs);
  font-weight: 600;
  letter-spacing: 0.04em;
  text-transform: uppercase;
  color: var(--text-muted);
}
.count {
  font-weight: 400;
}
.rows {
  display: grid;
  gap: var(--space-2);
  margin: 0;
  padding: 0;
}
.debt {
  margin-top: auto;
  font-size: var(--text-xs);
  color: var(--text-muted);
}
.debt.owed {
  color: var(--text);
}
</style>
