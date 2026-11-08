<script setup lang="ts">
/**
 * "Before reverting step 3 of 8, show which later steps depend on it"
 * (BRIEF §10). Nothing is applied until a button here is pressed.
 *
 *   what goes          the step (or every step on a file)
 *   what depends on it each later step, with its reason in plain words and
 *                      a confidence tag: "changes lines it wrote" is a text
 *                      fact (verified); "uses emailMessage" is read from
 *                      names (inferred), so it may be wrong
 *   the choices        all of them (default), only the target (says what may
 *                      break; disabled when the text can't take back
 *                      cleanly), or cancel
 *
 * It also says, before anything runs, that this can be undone.
 */
import { computed, nextTick, onMounted, ref } from 'vue';
import type { RevertPreview } from '../api';

const props = defineProps<{ preview: RevertPreview; busy: boolean; agentName?: string }>();
const emit = defineEmits<{ apply: [checkpointIds: string[]]; cancel: [] }>();

const heading = ref<HTMLElement | null>(null);
onMounted(() => nextTick(() => heading.value?.focus()));

const p = computed(() => props.preview);
const n = computed(() => p.value.dependents.length);
const what = computed(() => {
  if (p.value.scope === 'file') {
    const k = p.value.targets.length;
    return `${p.value.target.split('/').at(-1)} (${k} ${k === 1 ? 'step' : 'steps'})`;
  }
  const t = p.value.targets[0]!;
  return t.step ? `step ${t.step}` : 'this revert';
});
const title = computed(() =>
  n.value
    ? `Reverting ${what.value} also affects ${n.value} later ${n.value === 1 ? 'step' : 'steps'}`
    : `Nothing later depends on ${what.value}`,
);
const allIds = computed(() => [...p.value.targets.map((t) => t.id), ...p.value.dependents.map((d) => d.id)]);
const targetIds = computed(() => p.value.targets.map((t) => t.id));
const total = computed(() => allIds.value.length);
const confidence = (d: RevertPreview['dependents'][number]) =>
  d.reasons.some((r) => r.confidence === 'verified') ? 'verified' : 'inferred';
</script>

<template>
  <section class="preview" aria-labelledby="revert-title" @keydown.esc.stop="emit('cancel')">
    <h3 id="revert-title" ref="heading" tabindex="-1" class="title">{{ title }}</h3>

    <ol class="steps">
      <li v-for="t in p.targets" :key="t.id" class="step target" :data-target="t.step">
        <span class="mark" aria-hidden="true" />
        <span><strong>{{ t.step ? `Step ${t.step}` : 'Revert' }}</strong> · {{ t.label }}</span>
      </li>
      <li v-for="d in p.dependents" :key="d.id" class="step dependent" :data-dependent="d.step">
        <span class="mark" aria-hidden="true" />
        <span>
          <strong>Step {{ d.step }}</strong> · {{ d.label }}
          <span class="why">
            {{ d.sentence }}
            <span
              class="conf"
              :class="`conf-${confidence(d)}`"
              :title="confidence(d) === 'verified' ? 'A text fact: it changed lines the step wrote.' : 'Read from the names in the code; it may be wrong.'"
            >{{ confidence(d) }}</span>
          </span>
        </span>
      </li>
    </ol>

    <p class="safe">You can undo this too: a revert is a checkpoint, and Restore brings the steps back.</p>
    <p v-if="p.running" class="note">Waits until {{ agentName ?? 'the agent' }} stops working in this task.</p>
    <p v-else-if="!p.applies.withDependents" class="note">
      Can't take it back cleanly: {{ p.conflicts.withDependents.join(', ') }} changed since.
    </p>

    <div class="actions">
      <button
        class="btn btn-primary"
        type="button"
        :disabled="busy || p.running || !p.applies.withDependents"
        @click="emit('apply', allIds)"
      >
        {{ n ? `Revert all ${total}` : p.scope === 'file' ? `Revert ${total} ${total === 1 ? 'step' : 'steps'}` : `Revert ${what}` }}
      </button>
      <button v-if="n" class="btn" type="button" :disabled="busy || p.running || !p.applies.alone" @click="emit('apply', targetIds)">
        Only {{ what }}
      </button>
      <button class="btn btn-quiet" type="button" @click="emit('cancel')">Cancel</button>
    </div>
    <p v-if="n && p.applies.alone" class="warn">
      "Only {{ what }}" may break the app: {{ n }} later {{ n === 1 ? 'step relies' : 'steps rely' }} on it.
    </p>
    <p v-else-if="n" class="warn">"Only {{ what }}" is off: later steps rewrote its lines.</p>
  </section>
</template>

<style scoped>
.preview {
  display: grid;
  gap: var(--space-3);
  padding: var(--space-3);
  border: 1px solid var(--border-strong);
  border-radius: var(--radius);
  background: var(--surface-1);
}
.title {
  font-size: var(--text-md);
  font-weight: 600;
}
.title:focus {
  outline: none;
}
.steps {
  display: grid;
  gap: var(--space-2);
  margin: 0;
  padding: 0;
  list-style: none;
}
.step {
  display: grid;
  grid-template-columns: 14px 1fr;
  gap: var(--space-2);
  align-items: start;
}
/* The same rings the river draws, so list and timeline read as one thing. */
.mark {
  width: 12px;
  height: 12px;
  margin-top: 3px;
  border-radius: 50%;
  border: 2px solid var(--text);
}
.dependent .mark {
  border: 2px dashed var(--warning);
}
.why {
  display: block;
  font-size: var(--text-xs);
  color: var(--text-muted);
}
.conf {
  margin-left: var(--space-1);
  padding: 0 var(--space-1);
  border: 1px solid var(--border-strong);
  border-radius: var(--radius-sm);
  font-size: 11px;
}
.conf-inferred {
  border-style: dashed;
}
.safe,
.note,
.warn {
  font-size: var(--text-xs);
  color: var(--text-muted);
}
.note {
  color: var(--text);
}
.actions {
  display: flex;
  flex-wrap: wrap;
  gap: var(--space-2);
}
</style>
