<script setup lang="ts">
/**
 * The activity drawer: one agent's work as chapters, collapsed by default
 * (principle 8). It opens from a rail row instead of being a permanent column,
 * so the main screen stays a glance, and the detail is one click away.
 */
import { computed, onMounted, ref, watch } from 'vue';
import { chaptersFor, type AgentView, type PeripheraEvent } from '@periphera/core';
import StateGlyph from './StateGlyph.vue';

const props = defineProps<{ agent: AgentView; events: PeripheraEvent[] }>();
const emit = defineEmits<{ close: [] }>();

const chapters = computed(() => chaptersFor(props.events, props.agent.id));
const expanded = ref(new Set<string>());
const panel = ref<HTMLElement | null>(null);

function toggle(id: string) {
  const next = new Set(expanded.value);
  if (next.has(id)) next.delete(id);
  else next.add(id);
  expanded.value = next;
}

const clock = (iso: string) =>
  new Date(iso).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23' });

onMounted(() => panel.value?.focus());
watch(
  () => props.agent.id,
  () => {
    expanded.value = new Set();
    panel.value?.focus();
  },
);
</script>

<template>
  <aside
    ref="panel"
    class="drawer"
    tabindex="-1"
    :aria-label="`Activity of ${agent.name}`"
    :style="{ '--agent': `var(--${agent.colorToken})` }"
    @keydown.esc="emit('close')"
  >
    <header class="drawer-head">
      <div>
        <h2 class="title">{{ agent.name }}</h2>
        <p class="sub">
          <StateGlyph :state="agent.state" />
          <span class="model" title="Model doing this agent's work">{{ agent.model }}</span>
          <span class="muted">{{ agent.linesAdded }}+ {{ agent.linesRemoved }}− lines</span>
        </p>
      </div>
      <button type="button" class="btn btn-quiet" aria-label="Close activity" @click="emit('close')">
        Close <kbd>Esc</kbd>
      </button>
    </header>

    <section v-if="agent.plan.length" class="plan" aria-label="Plan">
      <h3 class="section-title">Plan</h3>
      <ol>
        <li v-for="step in agent.plan" :key="step.id" :class="{ done: step.done }">
          <span aria-hidden="true">{{ step.done ? '✓' : '○' }}</span>
          <span class="sr-only">{{ step.done ? 'Done:' : 'To do:' }}</span>
          {{ step.text }}
        </li>
      </ol>
    </section>

    <section class="chapters" aria-label="Activity">
      <h3 class="section-title">Activity</h3>
      <p v-if="!chapters.length" class="muted">Nothing yet.</p>
      <ol>
        <li v-for="ch in chapters" :key="ch.id" class="chapter" :class="`tone-${ch.tone}`" :data-kind="ch.kind">
          <button
            type="button"
            class="chapter-head"
            :aria-expanded="expanded.has(ch.id)"
            :disabled="!ch.detail.length && !ch.filesWritten.length && !ch.filesRead.length"
            @click="toggle(ch.id)"
          >
            <span class="when">{{ clock(ch.startTs) }}</span>
            <span class="what">
              {{ ch.title }}
              <span v-if="ch.step" class="step">· step “{{ ch.step }}”</span>
            </span>
          </button>
          <div v-if="expanded.has(ch.id)" class="chapter-body">
            <p v-for="line in ch.detail" :key="line">{{ line }}</p>
            <p v-if="ch.filesWritten.length" class="files">Changed: {{ ch.filesWritten.join(', ') }}</p>
            <p v-if="ch.filesRead.length" class="files muted">Read: {{ ch.filesRead.join(', ') }}</p>
          </div>
        </li>
      </ol>
    </section>
  </aside>
</template>

<style scoped>
.drawer {
  display: flex;
  flex-direction: column;
  gap: var(--space-4);
  height: 100%;
  padding: var(--space-4) var(--space-4) var(--space-6);
  border-left: 3px solid var(--agent);
  background: var(--surface-1);
  box-shadow: var(--shadow-panel);
  overflow-y: auto;
}
.drawer:focus {
  outline: none;
}
.drawer-head {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
}
.title {
  font-size: var(--text-lg);
  font-weight: 600;
}
.sub {
  display: flex;
  align-items: center;
  gap: var(--space-3);
  margin-top: 2px;
  font-size: var(--text-xs);
}
.model {
  font-family: var(--font-mono);
  color: var(--text-muted);
}
.section-title {
  margin-bottom: var(--space-2);
  font-size: var(--text-xs);
  font-weight: 600;
  letter-spacing: 0.04em;
  text-transform: uppercase;
  color: var(--text-muted);
}
ol {
  margin: 0;
  padding: 0;
  list-style: none;
}
.plan li {
  display: flex;
  gap: var(--space-2);
  padding: 2px 0;
}
.plan li.done {
  color: var(--text-muted);
}
.chapters ol {
  display: grid;
  gap: 2px;
}
.chapter {
  border-left: 2px solid transparent;
}
.chapter.tone-good {
  border-left-color: var(--good);
}
.chapter.tone-warning {
  border-left-color: var(--warning);
}
.chapter.tone-critical {
  border-left-color: var(--critical);
}
.chapter.tone-accent {
  border-left-color: var(--accent);
}
.chapter-head {
  display: grid;
  grid-template-columns: 64px 1fr;
  gap: var(--space-2);
  width: 100%;
  padding: var(--space-1) var(--space-2);
  border: 0;
  border-radius: var(--radius-sm);
  background: none;
  text-align: left;
  cursor: pointer;
}
.chapter-head:hover:not(:disabled) {
  background: var(--surface-2);
}
.chapter-head:disabled {
  cursor: default;
}
.when {
  font-family: var(--font-mono);
  font-size: var(--text-xs);
  color: var(--text-muted);
  padding-top: 1px;
}
.step {
  color: var(--text-muted);
}
.chapter-body {
  display: grid;
  gap: var(--space-1);
  padding: 0 var(--space-2) var(--space-2) calc(64px + var(--space-4));
  font-size: var(--text-xs);
}
.files {
  font-family: var(--font-mono);
  word-break: break-word;
}
</style>
