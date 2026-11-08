<script setup lang="ts">
/** A · Control Room: a grid of agent cards, one per agent. */
import type { AgentView } from '@periphera/core';
import StateGlyph from '../components/StateGlyph.vue';
import LabNote from './LabNote.vue';
import { api } from '../api';
import { useLog } from '../stores/log';

const log = useLog();
const question = (a: AgentView) => log.questions.find((q) => q.id === a.openQuestionId);
</script>

<template>
  <div class="variant">
    <div class="grid">
      <article
        v-for="a in log.agents"
        :key="a.id"
        class="card pauses-motion"
        :class="{ waiting: a.state === 'waiting' }"
        :style="{ '--agent': `var(--${a.colorToken})` }"
      >
        <header>
          <h2>{{ a.name }}</h2>
          <StateGlyph :state="a.state" />
        </header>
        <p class="now">{{ a.now }}</p>
        <div v-if="a.plan.length" class="plan" :aria-label="`Plan ${a.plan.filter((s) => s.done).length} of ${a.plan.length}`">
          <span v-for="s in a.plan" :key="s.id" class="seg" :class="{ done: s.done }" :title="s.text" />
        </div>
        <p class="meta">{{ a.filesWritten.length }} changed · {{ a.filesRead.length }} read · {{ a.model }}</p>
        <div v-if="question(a)" class="q">
          <p>{{ question(a)!.text }}</p>
          <button type="button" class="btn btn-accent" @click="api.answer(question(a)!.id, question(a)!.recommended)">
            {{ question(a)!.recommended }}
          </button>
        </div>
      </article>
      <p v-if="!log.agents.length" class="muted">Start the parallel run to fill the room.</p>
    </div>
    <LabNote
      optimises="many agents in parallel at one glance; each card is a complete, self-contained status."
      costs="every card competes for attention (n cards, n focal points), scanning grows with the number of agents, and nothing says where in the code the change happened."
      verdict="keep the one-row-per-agent idea, but as a narrow rail for 'who'. A grid of cards spends the whole screen on the question that matters least once you trust the agents."
    />
  </div>
</template>

<style scoped>
.variant {
  display: grid;
  grid-template-rows: 1fr auto;
  height: 100%;
}
.grid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(300px, 1fr));
  align-content: start;
  gap: var(--space-4);
  padding: var(--space-6);
  overflow-y: auto;
}
.card {
  display: grid;
  gap: var(--space-2);
  padding: var(--space-4);
  border: 1px solid var(--border);
  border-top: 4px solid var(--agent);
  border-radius: var(--radius);
  background: var(--surface-1);
}
.card.waiting {
  border-color: var(--accent);
}
header {
  display: flex;
  justify-content: space-between;
  align-items: center;
}
h2 {
  font-size: var(--text-md);
}
.plan {
  display: flex;
  gap: 3px;
}
.seg {
  flex: 1;
  height: 6px;
  border-radius: 3px;
  background: var(--surface-2);
}
.seg.done {
  background: var(--agent);
}
.meta {
  font-size: var(--text-xs);
  color: var(--text-muted);
}
.q {
  display: grid;
  gap: var(--space-2);
  padding-top: var(--space-2);
  border-top: 1px solid var(--border);
  font-weight: 600;
}
.q .btn {
  justify-self: start;
}
</style>
