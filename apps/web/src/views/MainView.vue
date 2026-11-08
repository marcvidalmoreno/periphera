<script setup lang="ts">
/**
 * Phase 1 main screen: the "who" rail on the left, a glance summary in the
 * centre, and the activity drawer sliding in from the rail. The code map,
 * inbox and time river join this layout in later phases (see /lab/hybrid).
 */
import { computed, ref } from 'vue';
import TopBar from '../components/TopBar.vue';
import AgentRail from '../components/AgentRail.vue';
import ActivityDrawer from '../components/ActivityDrawer.vue';
import GlanceSummary from '../components/GlanceSummary.vue';
import LiveAnnouncer from '../components/LiveAnnouncer.vue';
import StartRun from '../components/StartRun.vue';
import { useLog } from '../stores/log';

const log = useLog();
const selectedId = ref<string | null>(null);
const selected = computed(() => log.agents.find((a) => a.id === selectedId.value) ?? null);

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
</script>

<template>
  <div class="shell">
    <TopBar />
    <div class="body">
      <AgentRail
        v-if="log.agents.length"
        :agents="log.agents"
        :questions="log.questions"
        :selected-id="selectedId"
        :debt="log.debt"
        @open="open"
      />

      <main class="main" :class="{ 'is-empty': !log.agents.length }">
        <template v-if="log.agents.length">
          <div class="main-head">
            <h1 class="session-name">{{ log.session?.name }}</h1>
            <p class="muted">
              {{ log.tasks.length }} {{ log.tasks.length === 1 ? 'task' : 'tasks' }}, each in its own worktree ·
              {{ log.running ? 'running' : 'finished' }}
            </p>
          </div>
          <GlanceSummary :agents="log.agents" :questions="log.questions" :events="log.sessionEvents" />
          <p class="hint muted">
            Select an agent to read its activity. <kbd>↑</kbd> <kbd>↓</kbd> move, <kbd>1</kbd> <kbd>2</kbd> answer a
            question.
          </p>
          <div v-if="!log.running" class="again">
            <StartRun compact />
          </div>
        </template>

        <section v-else-if="log.connection !== 'connecting'" class="empty">
          <h1>Nothing is running</h1>
          <p class="muted">
            Start a mock run to watch agents work. No tokens are spent: a MockAgent replays a recorded run, and the
            files really change in a throwaway copy of the demo app.
          </p>
          <StartRun />
        </section>
      </main>

      <Transition name="drawer">
        <div v-if="selected" class="drawer-slot">
          <ActivityDrawer :agent="selected" :events="log.sessionEvents" @close="close" />
        </div>
      </Transition>
    </div>
    <LiveAnnouncer :agents="log.agents" />
  </div>
</template>

<style scoped>
.shell {
  display: grid;
  grid-template-rows: auto 1fr;
  height: 100%;
}
.body {
  position: relative;
  display: grid;
  grid-template-columns: var(--rail-width) 1fr;
  min-height: 0;
}
.main {
  display: flex;
  flex-direction: column;
  gap: var(--space-4);
  padding: var(--space-6);
  overflow-y: auto;
}
.main.is-empty {
  grid-column: 1 / -1;
  align-items: center;
  justify-content: center;
}
.session-name {
  font-size: var(--text-lg);
  font-weight: 600;
}
.hint {
  font-size: var(--text-xs);
}
.again {
  margin-top: var(--space-2);
}
.empty {
  display: grid;
  gap: var(--space-3);
  max-width: 560px;
  text-align: left;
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
</style>
