<script setup lang="ts">
/**
 * The main screen, in the hybrid "Calm Control Room" layout (BRIEF §9.1,
 * chosen in /lab). Each region answers one question, always in the same place:
 *
 *   left    who            the Phase 1 rail (questions answered in the row)
 *   centre  where          glance strip + code map
 *   right   what changed   the step under the playhead, or each task's changes
 *   bottom  when           the time river, which is also the time control
 *
 * Scrubbing (`[` `]`, a click on a dot, Esc for now) only takes the CENTRE
 * back in time, inside a tinted frame with a banner. The rail, the panel and
 * the river stay live, so a question waiting on you never disappears from
 * the screen while you look at the past (common region: inside the frame =
 * then, outside = now).
 */
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue';
import { isLive } from '@periphera/core';
import TopBar from '../components/TopBar.vue';
import AgentRail from '../components/AgentRail.vue';
import ActivityDrawer from '../components/ActivityDrawer.vue';
import GlanceSummary from '../components/GlanceSummary.vue';
import LiveAnnouncer from '../components/LiveAnnouncer.vue';
import StartRun from '../components/StartRun.vue';
import CodeMap from '../components/CodeMap.vue';
import TimeRiver from '../components/TimeRiver.vue';
import StepPanel from '../components/StepPanel.vue';
import { STATIC_DEMO } from '../demo';
import { useLog } from '../stores/log';
import { useSessionTree } from '../stores/useSessionTree';

const log = useLog();
const tree = useSessionTree();
const selectedId = ref<string | null>(null);
const panel = ref<InstanceType<typeof StepPanel> | null>(null);
const selected = computed(() => log.agents.find((a) => a.id === selectedId.value) ?? null);

const liveIds = computed(() => new Set(log.checkpoints.filter((c) => isLive(log.state, c.id)).map((c) => c.id)));
const scrubTitle = computed(() => {
  const cp = log.scrubbed;
  if (!cp) return '';
  const time = new Date(cp.ts).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' });
  if (cp.kind === 'baseline') return `Before any change · ${time}`;
  if (cp.kind === 'revert') return `Right after a revert · ${time}`;
  const total = log.checkpoints.filter((c) => c.taskId === cp.taskId && c.kind === 'write').length;
  return `Right after step ${cp.step} of ${total} · ${time}`;
});

function open(agentId: string) {
  selectedId.value = selectedId.value === agentId ? null : agentId;
}

function close() {
  const id = selectedId.value;
  selectedId.value = null;
  // Return focus to the row that opened the drawer.
  requestAnimationFrame(() =>
    document.querySelector<HTMLButtonElement>(`[data-agent-id="${id}"] .row-main`)?.focus(),
  );
}

/** Page-wide keys for time: [ and ] scrub, Esc returns to now, u undoes the last step. */
function onKey(e: KeyboardEvent) {
  if (e.defaultPrevented || e.ctrlKey || e.metaKey || e.altKey) return;
  const el = e.target as HTMLElement | null;
  if (el?.closest('input, textarea, select, dialog, [contenteditable="true"]')) return;
  if (e.key === '[' || e.key === ']') {
    e.preventDefault();
    log.scrubBy(e.key === '[' ? -1 : 1);
  } else if (e.key === 'u') {
    e.preventDefault();
    void panel.value?.undoLast();
  } else if (e.key === 'Escape' && log.scrubbed && !selectedId.value) {
    e.preventDefault();
    log.scrubTo(null);
  }
}
onMounted(() => window.addEventListener('keydown', onKey));
onBeforeUnmount(() => window.removeEventListener('keydown', onKey));
// A new session starts at "now".
watch(
  () => log.sessionId,
  () => log.scrubTo(null),
);
</script>

<template>
  <div class="shell">
    <TopBar>
      <!-- Starting again is a session-level action: it lives with the session picker. -->
      <StartRun v-if="log.agents.length && !log.running" compact />
    </TopBar>
    <div v-if="log.agents.length" class="room">
      <div class="upper">
        <AgentRail
          :agents="log.agents"
          :questions="log.questions"
          :selected-id="selectedId"
          :debt="log.debt"
          @open="open"
        />

        <main class="centre" :class="{ past: log.scrubbed }" :aria-label="log.scrubbed ? 'The code as it was' : 'Where the agents work'">
          <!-- Same height either way, so the map never re-lays itself out (spatial memory). -->
          <div v-if="log.scrubbed" class="centre-top banner" role="status">
            <span><strong>{{ scrubTitle }}</strong> · this is how it was. Nothing changes until you act.</span>
            <button class="btn btn-quiet" type="button" @click="log.scrubTo(null)">Back to now <kbd>Esc</kbd></button>
          </div>
          <div v-else class="centre-top centre-head">
            <h1 class="session-name">{{ log.session?.name }}</h1>
            <p class="muted">
              {{ log.tasks.length }} {{ log.tasks.length === 1 ? 'task' : 'tasks' }}, each in its own worktree ·
              {{ log.running ? 'running' : 'finished' }}
            </p>
          </div>
          <GlanceSummary :agents="log.viewAgents" :questions="log.viewQuestions" :events="log.viewEvents" />
          <div class="map">
            <CodeMap :tree="tree" :agents="log.viewAgents" :events="log.viewEvents" :focus-paths="log.scrubbed?.files ?? []" />
          </div>
        </main>

        <aside class="side" aria-label="What changed">
          <StepPanel ref="panel" />
        </aside>

        <Transition name="drawer">
          <div v-if="selected" class="drawer-slot">
            <ActivityDrawer :agent="selected" :events="log.sessionEvents" @close="close" />
          </div>
        </Transition>
      </div>

      <footer class="river">
        <p class="river-hint muted">
          Time · <kbd>[</kbd> <kbd>]</kbd> step back and forward · <kbd>Esc</kbd> now · <kbd>u</kbd> undo the last step
        </p>
        <TimeRiver
          interactive
          :agents="log.agents"
          :events="log.sessionEvents"
          :questions="log.questions"
          :checkpoints="log.checkpoints"
          :live-ids="liveIds"
          :scrubbed-id="log.scrubbed?.id ?? null"
          :highlight="log.highlight"
          @scrub="log.scrubTo"
          @step="log.scrubBy"
        />
      </footer>
    </div>

    <main v-else class="empty-wrap">
      <section v-if="log.connection !== 'connecting'" class="empty">
        <h1>Nothing is running</h1>
        <p v-if="STATIC_DEMO" class="muted">
          This is a recording of a real mock run: start it, answer the one question, then look back in time, revert a
          step and land the result. Each action releases the next recorded steps.
        </p>
        <p v-else class="muted">
          Start a mock run to watch agents work. No tokens are spent: a MockAgent replays a recorded run, and the
          files really change in a throwaway copy of the demo app.
        </p>
        <StartRun />
      </section>
    </main>
    <LiveAnnouncer :agents="log.agents" />
  </div>
</template>

<style scoped>
.shell {
  display: grid;
  grid-template-rows: auto 1fr;
  height: 100%;
}
.room {
  display: grid;
  grid-template-rows: 1fr auto;
  min-height: 0;
}
.upper {
  position: relative;
  display: grid;
  grid-template-columns: var(--rail-width) minmax(0, 1fr) var(--side-width);
  min-height: 0;
}
.centre {
  display: flex;
  flex-direction: column;
  gap: var(--space-3);
  min-width: 0;
  min-height: 0;
  padding: var(--space-4) var(--space-6);
  border: 2px solid transparent;
}
/* The past, framed: a tint and an outline, no motion (one moving thing). */
.centre.past {
  border-color: var(--border-strong);
  background: var(--surface-2);
}
.centre-top {
  flex: none;
  height: 48px;
  overflow: hidden;
}
.centre-head {
  display: flex;
  align-items: center;
  gap: var(--space-2) var(--space-4);
}
.session-name {
  flex: none;
  font-size: var(--text-lg);
  font-weight: 600;
}
.centre-head p {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.banner {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: var(--space-2);
  padding: var(--space-2) var(--space-3);
  border-radius: var(--radius);
  background: var(--surface-1);
}
.map {
  flex: 1;
  min-height: 160px;
}
.side {
  min-height: 0;
  padding: var(--space-4);
  border-left: 1px solid var(--border);
  background: var(--surface-0);
  overflow-y: auto;
}
.river {
  padding: var(--space-2) var(--space-4) var(--space-3);
  border-top: 1px solid var(--border);
  background: var(--surface-1);
}
.river-hint {
  font-size: var(--text-xs);
  margin-bottom: var(--space-1);
}
.empty-wrap {
  display: flex;
  align-items: center;
  justify-content: center;
  padding: var(--space-6);
}
.empty {
  display: grid;
  gap: var(--space-3);
  max-width: 560px;
}
.empty h1 {
  font-size: var(--text-lg);
}
.drawer-slot {
  position: absolute;
  top: 0;
  bottom: 0;
  left: var(--rail-width);
  width: min(var(--drawer-width), calc(100% - var(--rail-width)));
  z-index: 2;
}
.drawer-enter-active,
.drawer-leave-active {
  transition:
    transform var(--dur-state) var(--ease-out),
    opacity var(--dur-state) var(--ease-out);
}
.drawer-enter-from,
.drawer-leave-to {
  transform: translateX(-12px);
  opacity: 0;
}
/* Narrower screens: the side panel moves under the map instead of squeezing it. */
@media (max-width: 1199px) {
  .upper {
    grid-template-columns: var(--rail-width) minmax(0, 1fr);
    grid-template-rows: 1fr auto;
  }
  .side {
    grid-column: 2;
    border-left: 0;
    border-top: 1px solid var(--border);
    max-height: 40vh;
  }
}
/* Phones: one column that scrolls, in reading order (who, where, what changed, when). */
@media (max-width: 759px) {
  .shell {
    height: auto;
    min-height: 100%;
    grid-template-columns: minmax(0, 1fr);
    grid-template-rows: auto auto;
  }
  .room {
    display: block;
  }
  .upper {
    display: flex;
    flex-direction: column;
  }
  .centre {
    padding: var(--space-3) var(--space-4);
  }
  .centre-top {
    height: auto;
    min-height: 48px;
  }
  .centre-head {
    flex-wrap: wrap;
  }
  .centre-head p {
    white-space: normal;
  }
  .map {
    flex: none;
    height: 300px;
  }
  .side {
    max-height: none;
    border-top: 1px solid var(--border);
  }
  .drawer-slot {
    left: 0;
    width: 100%;
  }
}
</style>
