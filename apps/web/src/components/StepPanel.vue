<script setup lang="ts">
/**
 * The right-hand region in Phase 2: decisions about changes.
 *
 *   scrubbed to a checkpoint   that step: its intent, file, diff, and
 *                              Revert step… / Revert file… (preview first)
 *   at "now"                   each task's changes in one line, and Land…
 *   after an undo              one quiet line saying what happened, with
 *                              Restore (a revert is a checkpoint too)
 *
 * `u` (wired in MainView) calls undoLast(): it takes back the newest live
 * step at once. A last step has no later dependents and the undo is itself
 * undoable, so the cost of being wrong is low: act, and say so. That's the
 * handshake's own rule, applied to the human's commands.
 *
 * Questions still live in the rail rows (D10) until the Phase 3 inbox.
 */
import { computed, ref, watch } from 'vue';
import { isLive, lastUndoableStep, liveSteps, taskIsRunning, type CheckpointView } from '@periphera/core';
import DiffView from './DiffView.vue';
import RevertPreview from './RevertPreview.vue';
import LandDialog from './LandDialog.vue';
import { api, type RevertPreview as Preview } from '../api';
import { useLog } from '../stores/log';

const log = useLog();

const cp = computed(() => log.scrubbed);
const agent = computed(() => (cp.value?.agentId ? log.state.agents[cp.value.agentId] : undefined));
const taskAgent = (taskId: string) => log.agents.find((a) => a.taskId === taskId);
const taskWrites = computed(() => (cp.value ? log.checkpoints.filter((c) => c.taskId === cp.value!.taskId && c.kind === 'write').length : 0));
const live = computed(() => (cp.value ? isLive(log.state, cp.value.id) : false));
const running = computed(() => (cp.value ? taskIsRunning(log.state, cp.value.taskId) : false));
const fileSteps = computed(() => {
  const file = cp.value?.files[0];
  return file ? liveSteps(log.state, cp.value!.taskId).filter((s) => s.files.includes(file)).length : 0;
});
const when = (ts: string) => new Date(ts).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' });

const tasks = computed(() =>
  log.tasks.map((t) => {
    const steps = liveSteps(log.state, t.id);
    const files = new Set(steps.flatMap((s) => s.files));
    const lands = Object.values(log.state.lands).filter((l) => l.taskId === t.id && l.status !== 'requested');
    return { task: t, steps: steps.length, files: files.size, running: taskIsRunning(log.state, t.id), land: lands.at(-1) };
  }),
);

// ── Land: the only way out ──────────────────────────────────────────────────

const landTaskId = ref<string | null>(null);
function landed(r: { branch: string; commit: string }) {
  landTaskId.value = null;
  notice.value = { text: `Landed on ${r.branch} as ${r.commit.slice(0, 7)}.` };
}

// ── Revert, with a preview first ────────────────────────────────────────────

const preview = ref<Preview | null>(null);
const busy = ref(false);
/** One quiet line after an action. `restoreId` = the checkpoint whose revert takes it back again. */
const notice = ref<{ text: string; restoreId?: string; taskId?: string; action?: string; tone?: 'warn' } | null>(null);

async function ask(scope: 'step' | 'file', target: string) {
  if (!cp.value) return;
  busy.value = true;
  notice.value = null;
  try {
    preview.value = await api.revertPreview(cp.value.taskId, scope, target);
    log.highlight = {
      targets: preview.value.targets.map((t) => t.id),
      dependents: preview.value.dependents.map((d) => d.id),
    };
  } catch (e) {
    notice.value = { text: (e as Error).message, tone: 'warn' };
  } finally {
    busy.value = false;
  }
}

function cancel() {
  preview.value = null;
  log.highlight = null;
}

/** Send the revert; on success go back to "now", where the result is. */
async function apply(taskId: string, scope: 'step' | 'file', target: string, ids: string[], text: string, action = 'Restore') {
  busy.value = true;
  try {
    const r = await api.revert(taskId, scope, target, ids);
    if (r.status === 'applied') {
      notice.value = { text, restoreId: r.checkpointId, taskId, action };
      cancel();
      log.scrubTo(null);
    } else {
      notice.value = { text: r.reason, tone: 'warn' };
    }
  } catch (e) {
    notice.value = { text: (e as Error).message, tone: 'warn' };
  } finally {
    busy.value = false;
  }
}

function confirm(ids: string[]) {
  const p = preview.value;
  if (!p) return;
  const extra = ids.length - p.targets.length;
  const head = p.scope === 'file' ? `Reverted ${p.target.split('/').at(-1)}` : `Reverted step ${p.targets[0]!.step}`;
  void apply(p.taskId, p.scope, p.target, ids, extra ? `${head} and ${extra} later ${extra === 1 ? 'step' : 'steps'}.` : `${head}.`);
}

/** Restore = revert the revert checkpoint. */
function restore(c: Pick<CheckpointView, 'id' | 'taskId'>) {
  void apply(c.taskId, 'step', c.id, [c.id], 'Restored. The steps are back.', 'Undo');
}

/** The `u` key: take back the newest live step right away. */
async function undoLast() {
  if (busy.value) return;
  const target = lastUndoableStep(
    log.state,
    log.tasks.map((t) => t.id),
  );
  if (!target) {
    const anyRunning = log.tasks.some((t) => taskIsRunning(log.state, t.id));
    notice.value = { text: anyRunning ? 'Undo waits until the agents stop working.' : 'Nothing left to undo.' };
    return;
  }
  await apply(target.taskId, 'step', target.id, [target.id], `Undid step ${target.step}: ${target.label}.`);
}

// A new playhead position closes an open preview: it was about another step.
watch(
  () => log.scrubSeq,
  () => cancel(),
);

defineExpose({ undoLast });
</script>

<template>
  <section class="panel" aria-label="Changes">
    <div v-if="notice" class="notice" :class="notice.tone" role="status" data-notice>
      <span>{{ notice.text }}</span>
      <button
        v-if="notice.restoreId"
        class="btn btn-quiet"
        type="button"
        :disabled="busy"
        @click="restore({ id: notice.restoreId, taskId: notice.taskId! })"
      >
        {{ notice.action ?? 'Restore' }}
      </button>
      <button class="close" type="button" aria-label="Dismiss" @click="notice = null">×</button>
    </div>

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
        <p v-if="cp.kind !== 'baseline' && !live" class="taken">Taken back by a later revert.</p>
      </header>
      <DiffView v-if="cp.kind !== 'baseline'" :checkpoint-id="cp.id" />
      <p v-else class="muted">Every step of this task starts from here: the demo app as the agent found it.</p>

      <RevertPreview
        v-if="preview"
        :preview="preview"
        :busy="busy"
        :agent-name="taskAgent(cp.taskId)?.name"
        @apply="confirm"
        @cancel="cancel"
      />
      <div v-else-if="cp.kind === 'write' && live" class="actions">
        <button class="btn" type="button" :disabled="busy" @click="ask('step', cp.id)">Revert this step…</button>
        <button v-if="fileSteps > 1" class="btn" type="button" :disabled="busy" @click="ask('file', cp.files[0]!)">
          Revert all of {{ cp.files[0]!.split('/').at(-1) }} ({{ fileSteps }} steps)…
        </button>
        <p v-if="running" class="muted small">Reverts wait until {{ taskAgent(cp.taskId)?.name ?? 'the agent' }} stops.</p>
      </div>
      <div v-else-if="cp.kind === 'revert' && live" class="actions">
        <button class="btn" type="button" :disabled="busy" @click="restore(cp)">
          Restore {{ cp.reverts?.length ?? '' }} {{ cp.reverts?.length === 1 ? 'step' : 'steps' }}
        </button>
      </div>
      <div v-else-if="cp.kind === 'write' && cp.revertedBy" class="actions">
        <button class="btn btn-quiet" type="button" @click="log.scrubTo(cp.revertedBy)">Go to the revert that took it back</button>
      </div>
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
          <span v-if="t.land?.status === 'applied'" class="landed">Landed on {{ t.land.branch }} · {{ t.land.commit?.slice(0, 7) }}</span>
          <span v-else-if="t.land?.status === 'refused'" class="muted">Last land refused: {{ t.land.reason }}</span>
          <button
            class="btn land-btn"
            type="button"
            :disabled="t.running || !t.steps"
            :title="t.running ? 'Land waits until the agent stops' : !t.steps ? 'Nothing to land' : 'Take these changes out of the sandbox'"
            @click="landTaskId = t.task.id"
          >
            Land…
          </button>
        </li>
      </ul>
      <p class="hint muted">
        Look back at any step: <kbd>[</kbd> <kbd>]</kbd> on the river below, <kbd>Esc</kbd> for now.
        <kbd>u</kbd> undoes the last step.
      </p>
    </template>
    <LandDialog :task-id="landTaskId" @close="landTaskId = null" @landed="landed" />
  </section>
</template>

<style scoped>
.panel {
  display: flex;
  flex-direction: column;
  gap: var(--space-3);
  min-height: 0;
}
.notice {
  display: flex;
  align-items: center;
  gap: var(--space-2);
  padding: var(--space-2) var(--space-3);
  border: 1px solid var(--border);
  border-left: 3px solid var(--good);
  border-radius: var(--radius);
  background: var(--surface-1);
  font-size: var(--text-xs);
}
.notice.warn {
  border-left-color: var(--warning);
}
.notice span {
  flex: 1;
}
.close {
  border: 0;
  background: none;
  color: var(--text-muted);
  font-size: var(--text-md);
  cursor: pointer;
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
.actions {
  display: flex;
  flex-wrap: wrap;
  gap: var(--space-2);
}
.small {
  font-size: var(--text-xs);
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
.land-btn {
  justify-self: start;
  margin-top: var(--space-1);
}
.landed {
  font-size: var(--text-xs);
  padding-left: var(--space-2);
  border-left: 3px solid var(--good);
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
