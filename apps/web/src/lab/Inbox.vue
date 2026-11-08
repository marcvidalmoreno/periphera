<script setup lang="ts">
/**
 * Rough question inbox ("what needs me"): every open question from every
 * agent, ranked by cost if wrong, then by work blocked. The recommended
 * answer is the one-tap button.
 */
import type { AgentView, QuestionView } from '@periphera/core';
import { api } from '../api';

const props = defineProps<{ questions: QuestionView[]; agents: AgentView[] }>();
const agent = (id: string) => props.agents.find((a) => a.id === id);
const ordered = (q: QuestionView) => [q.recommended, ...q.options.filter((o) => o !== q.recommended)];
</script>

<template>
  <section class="inbox" aria-label="Needs you">
    <h2 class="title">Needs you <span class="count">{{ questions.length }}</span></h2>
    <p v-if="!questions.length" class="muted empty">Nothing needs you right now.</p>
    <article
      v-for="q in questions"
      :key="q.id"
      class="card"
      :style="{ '--agent': `var(--${agent(q.agentId)?.colorToken ?? 'agent-5'})` }"
    >
      <p class="who">{{ agent(q.agentId)?.name }} asks</p>
      <p class="text">{{ q.text }}</p>
      <div class="actions">
        <button
          v-for="(o, i) in ordered(q)"
          :key="o"
          type="button"
          class="btn"
          :class="i === 0 ? 'btn-accent' : 'btn-quiet'"
          @click="api.answer(q.id, o)"
        >
          {{ o }}
        </button>
      </div>
      <p class="meta">Cost if wrong: {{ q.costIfWrong }} · blocks {{ q.blocks }}</p>
    </article>
  </section>
</template>

<style scoped>
.inbox {
  display: flex;
  flex-direction: column;
  gap: var(--space-2);
}
.title {
  font-size: var(--text-xs);
  font-weight: 600;
  letter-spacing: 0.04em;
  text-transform: uppercase;
  color: var(--text-muted);
}
.count {
  font-weight: 400;
}
.card {
  display: grid;
  gap: var(--space-2);
  padding: var(--space-3);
  border: 1px solid var(--accent);
  border-left: 3px solid var(--agent);
  border-radius: var(--radius);
  background: var(--surface-1);
}
.who,
.meta {
  font-size: var(--text-xs);
  color: var(--text-muted);
}
.text {
  font-weight: 600;
}
.actions {
  display: flex;
  flex-wrap: wrap;
  gap: var(--space-2);
}
.empty {
  font-size: var(--text-xs);
}
</style>
