<script setup lang="ts">
/**
 * One agent, one row (the "who" region). Read top to bottom in ~1 second:
 *   name + state          → is it fine?
 *   the "now" sentence    → what is it doing?
 *   a quiet meta line     → how far along?
 * When it waits on you, the row grows to hold the question and a one-tap
 * recommended answer: the decision sits next to the one who asked.
 */
import { computed, ref } from 'vue';
import type { AgentView, QuestionView } from '@periphera/core';
import StateGlyph from './StateGlyph.vue';
import { api } from '../api';

const props = defineProps<{ agent: AgentView; question?: QuestionView; selected: boolean }>();
const emit = defineEmits<{ open: [] }>();

const busy = ref(false);
const error = ref('');

const planDone = computed(() => props.agent.plan.filter((s) => s.done).length);
const meta = computed(() => {
  const parts: string[] = [];
  if (props.agent.plan.length) parts.push(`plan ${planDone.value}/${props.agent.plan.length}`);
  parts.push(`${props.agent.filesWritten.length} changed`);
  parts.push(`${props.agent.filesRead.length} read`);
  return parts.join(' · ');
});
/** Options with the recommended one first: it becomes the primary button. */
const options = computed(() => {
  const q = props.question;
  if (!q) return [];
  return [q.recommended, ...q.options.filter((o) => o !== q.recommended)];
});

async function answer(option: string) {
  if (!props.question || busy.value) return;
  busy.value = true;
  error.value = '';
  try {
    await api.answer(props.question.id, option);
  } catch (e) {
    error.value = (e as Error).message;
  } finally {
    busy.value = false;
  }
}

async function review() {
  busy.value = true;
  try {
    await api.review(props.agent.id);
  } finally {
    busy.value = false;
  }
}

/** Keys 1/2/3 answer the focused row's question (BRIEF §9.3). */
function onKey(e: KeyboardEvent) {
  const n = Number(e.key);
  if (props.question && n >= 1 && n <= options.value.length) {
    e.preventDefault();
    void answer(options.value[n - 1]!);
  }
}

defineExpose({ answer });
</script>

<template>
  <li
    class="row pauses-motion"
    :class="{ selected, waiting: agent.state === 'waiting' }"
    :style="{ '--agent': `var(--${agent.colorToken})` }"
    :data-agent-id="agent.id"
    :data-state="agent.state"
  >
    <button
      class="row-main"
      type="button"
      :aria-expanded="selected"
      :aria-label="`${agent.name}. Open activity`"
      @click="emit('open')"
      @keydown="onKey"
    >
      <span class="head">
        <span class="name">{{ agent.name }}</span>
        <StateGlyph :state="agent.state" />
      </span>
      <span class="now" :title="agent.now">{{ agent.now }}</span>
      <span class="meta">
        {{ meta }}
        <span v-if="agent.lastTest" :class="agent.lastTest.failed ? 'test-bad' : 'test-ok'">
          · tests {{ agent.lastTest.passed }}/{{ agent.lastTest.passed + agent.lastTest.failed }}
        </span>
      </span>
    </button>

    <div v-if="question" class="question" role="group" :aria-label="`Question from ${agent.name}`">
      <p class="q-text">{{ question.text }}</p>
      <div class="q-actions">
        <button
          v-for="(option, i) in options"
          :key="option"
          type="button"
          class="btn"
          :class="i === 0 ? 'btn-accent' : 'btn-quiet'"
          :disabled="busy"
          @click="answer(option)"
        >
          <kbd v-if="i === 0" class="k-on-accent">{{ i + 1 }}</kbd>
          <kbd v-else>{{ i + 1 }}</kbd>
          {{ option }}
          <span v-if="i === 0" class="sr-only">(recommended)</span>
        </button>
      </div>
      <p class="q-meta">
        Recommended · cost if wrong: {{ question.costIfWrong }} · blocks {{ question.blocks }}
        {{ question.blocks === 1 ? 'step' : 'steps' }}
        <template v-if="question.timeoutSec"> · takes the recommended answer after {{ question.timeoutSec }} s</template>
      </p>
      <p v-if="error" class="q-error" role="alert">{{ error }}</p>
    </div>

    <div v-else-if="agent.state === 'done_unreviewed'" class="review">
      <button type="button" class="btn btn-quiet" :disabled="busy" @click="review">Mark as reviewed</button>
    </div>
  </li>
</template>

<style scoped>
.row {
  list-style: none;
  border-left: 3px solid var(--agent);
  border-radius: 0 var(--radius) var(--radius) 0;
  background: var(--surface-1);
  transition: background var(--dur-state) var(--ease-out);
}
.row.selected {
  background: var(--surface-2);
}
.row.waiting {
  box-shadow: inset 0 0 0 1px var(--accent);
}
.row-main {
  display: grid;
  gap: 2px;
  width: 100%;
  padding: var(--space-3) var(--space-3) var(--space-2);
  border: 0;
  background: none;
  text-align: left;
  cursor: pointer;
}
.row-main:focus-visible {
  outline-offset: -2px;
}
.head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: var(--space-2);
}
.name {
  font-size: var(--text-md);
  font-weight: 600;
}
.now {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.meta {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  font-size: var(--text-xs);
  color: var(--text-muted);
}
.test-bad {
  color: var(--critical);
}
.question {
  display: grid;
  gap: var(--space-2);
  padding: 0 var(--space-3) var(--space-3);
}
.q-text {
  font-weight: 600;
}
.q-actions {
  display: flex;
  flex-wrap: wrap;
  gap: var(--space-2);
}
.q-meta {
  font-size: var(--text-xs);
  color: var(--text-muted);
}
.q-error {
  color: var(--critical);
  font-size: var(--text-xs);
}
.k-on-accent {
  color: var(--on-accent);
  border-color: color-mix(in srgb, var(--on-accent) 50%, transparent);
}
.review {
  padding: 0 var(--space-3) var(--space-2);
}
</style>
