<script setup lang="ts">
/**
 * Land: the only way out of the sandbox, and always a human click
 * (BRIEF §3 principle 4, §14). A modal on purpose: this is the one moment
 * the work leaves the safe place, so it deserves the full attention a
 * modal takes (and a native <dialog> traps focus and closes on Esc).
 *
 * It says BEFORE the click whether the move can be undone:
 *   new branch       reversible: delete the branch (the default)
 *   existing branch  Periphera can't take it back; you'd revert it in git
 */
import { computed, nextTick, ref, watch } from 'vue';
import { liveSteps } from '@periphera/core';
import { api, type LandResult } from '../api';
import { useLog } from '../stores/log';

const props = defineProps<{ taskId: string | null }>();
const emit = defineEmits<{ close: []; landed: [result: Extract<LandResult, { status: 'applied' }>] }>();

const log = useLog();
const dialog = ref<HTMLDialogElement | null>(null);
const mode = ref<'new' | 'existing'>('new');
const newName = ref('');
const existing = ref('');
const branches = ref<string[]>([]);
const busy = ref(false);
const refused = ref<{ reason: string; files: string[] } | null>(null);
const error = ref('');

const task = computed(() => (props.taskId ? log.state.tasks[props.taskId] : undefined));
const steps = computed(() => (props.taskId ? liveSteps(log.state, props.taskId) : []));
const files = computed(() => [...new Set(steps.value.flatMap((s) => s.files))].sort());
const branch = computed(() => (mode.value === 'new' ? newName.value.trim() : existing.value));

watch(
  () => props.taskId,
  async (id) => {
    refused.value = null;
    error.value = '';
    if (!id) {
      dialog.value?.close();
      return;
    }
    await nextTick();
    dialog.value?.showModal();
    try {
      const choice = await api.branches(id);
      branches.value = choice.branches;
      newName.value = choice.suggested;
      existing.value = choice.branches.includes('main') ? 'main' : (choice.branches[0] ?? '');
      mode.value = 'new';
    } catch (e) {
      error.value = (e as Error).message;
    }
  },
);

async function land() {
  if (!props.taskId || !branch.value || busy.value) return;
  busy.value = true;
  refused.value = null;
  error.value = '';
  try {
    const r = await api.land(props.taskId, branch.value, mode.value === 'new');
    if (r.status === 'applied') emit('landed', r);
    else refused.value = { reason: r.reason, files: r.files };
  } catch (e) {
    error.value = (e as Error).message;
  } finally {
    busy.value = false;
  }
}
</script>

<template>
  <dialog ref="dialog" class="land" aria-labelledby="land-title" @close="emit('close')">
    <form v-if="task" method="dialog" @submit.prevent="land">
      <h2 id="land-title">Land “{{ task.title }}”</h2>
      <p class="muted">
        {{ steps.length }} {{ steps.length === 1 ? 'step' : 'steps' }} in {{ files.length }}
        {{ files.length === 1 ? 'file' : 'files' }} leave the sandbox as one commit:
      </p>
      <ul class="files">
        <li v-for="f in files" :key="f">{{ f }}</li>
      </ul>

      <fieldset>
        <legend>Where to</legend>
        <label class="choice" :class="{ on: mode === 'new' }">
          <input v-model="mode" type="radio" value="new" name="mode" />
          <span>
            <strong>A new branch</strong>
            <input v-model="newName" class="name" type="text" aria-label="New branch name" :disabled="mode !== 'new'" spellcheck="false" />
            <span class="rev good">Reversible: to undo, delete the branch.</span>
          </span>
        </label>
        <label class="choice" :class="{ on: mode === 'existing' }">
          <input v-model="mode" type="radio" value="existing" name="mode" :disabled="!branches.length" />
          <span>
            <strong>An existing branch</strong>
            <select v-model="existing" aria-label="Existing branch" :disabled="mode !== 'existing'">
              <option v-for="b in branches" :key="b" :value="b">{{ b }}</option>
            </select>
            <span class="rev warn">Can't be undone from Periphera. Once it lands, the commit is on {{ existing || 'that branch' }}; to undo it, revert that commit in git.</span>
          </span>
        </label>
      </fieldset>

      <div v-if="refused" class="refused" role="alert">
        <strong>Nothing was landed.</strong> {{ refused.reason }}
        <span v-if="refused.files.length"> {{ refused.files.join(', ') }}</span>
      </div>
      <p v-if="error" class="refused" role="alert">{{ error }}</p>

      <div class="actions">
        <button class="btn btn-primary" type="submit" :disabled="busy || !branch">Land on {{ branch || '…' }}</button>
        <button class="btn btn-quiet" type="button" @click="dialog?.close()">Cancel</button>
      </div>
    </form>
  </dialog>
</template>

<style scoped>
.land {
  width: min(520px, calc(100vw - 32px));
  padding: var(--space-6);
  border: 1px solid var(--border-strong);
  border-radius: var(--radius);
  background: var(--surface-1);
  color: var(--text);
  box-shadow: var(--shadow-panel);
}
.land::backdrop {
  background: rgb(0 0 0 / 0.35);
}
form {
  display: grid;
  gap: var(--space-3);
}
h2 {
  font-size: var(--text-lg);
}
.files {
  margin: 0;
  padding-left: var(--space-4);
  font-family: var(--font-mono);
  font-size: var(--text-xs);
  color: var(--text-muted);
}
fieldset {
  display: grid;
  gap: var(--space-2);
  margin: 0;
  padding: 0;
  border: 0;
}
legend {
  margin-bottom: var(--space-2);
  font-size: var(--text-xs);
  font-weight: 600;
  letter-spacing: 0.04em;
  text-transform: uppercase;
  color: var(--text-muted);
}
.choice {
  display: grid;
  grid-template-columns: auto 1fr;
  gap: var(--space-2);
  padding: var(--space-3);
  border: 1px solid var(--border);
  border-radius: var(--radius);
  cursor: pointer;
}
.choice.on {
  border-color: var(--text);
}
.choice > span {
  display: grid;
  gap: var(--space-1);
}
.name,
select {
  font: inherit;
  font-family: var(--font-mono);
  font-size: var(--text-xs);
  padding: var(--space-1) var(--space-2);
  border: 1px solid var(--border-strong);
  border-radius: var(--radius-sm);
  background: var(--surface-1);
  color: var(--text);
}
.rev {
  font-size: var(--text-xs);
  padding-left: var(--space-2);
  border-left: 3px solid var(--good);
}
.rev.warn {
  border-left-color: var(--warning);
}
.refused {
  padding: var(--space-2) var(--space-3);
  border-left: 3px solid var(--critical);
  background: var(--critical-soft);
  font-size: var(--text-xs);
}
.actions {
  display: flex;
  gap: var(--space-2);
}
.muted {
  color: var(--text-muted);
}
</style>
