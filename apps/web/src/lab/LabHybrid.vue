<script setup lang="ts">
/**
 * Hybrid · Calm Control Room (BRIEF §9.1). Each region answers one question:
 *   left    who      (rail, from A)
 *   centre  where    (map, from B)
 *   bottom  when     (river, from C)
 *   right   what needs me (the only call to action)
 */
import { MODE_LABEL } from '@periphera/core';
import StateGlyph from '../components/StateGlyph.vue';
import Treemap from '../components/CodeMap.vue';
import River from '../components/TimeRiver.vue';
import Inbox from './Inbox.vue';
import LabNote from './LabNote.vue';
import { useSessionTree } from '../stores/useSessionTree';
import { useLog } from '../stores/log';

const log = useLog();
const tree = useSessionTree();
</script>

<template>
  <div class="variant">
    <div class="room">
      <div class="top">
        <strong>{{ log.session?.name ?? 'No session' }}</strong>
        <span v-if="log.tasks[0]" class="muted">· {{ MODE_LABEL[log.tasks[0].mode] }}</span>
        <span class="muted">· review debt {{ log.debt }}</span>
      </div>
      <nav class="rail" aria-label="Agents">
        <div v-for="a in log.agents" :key="a.id" class="row pauses-motion" :style="{ '--agent': `var(--${a.colorToken})` }">
          <div class="row-head">
            <strong>{{ a.name }}</strong>
            <StateGlyph :state="a.state" />
          </div>
          <p class="now">{{ a.now }}</p>
        </div>
      </nav>
      <main class="map">
        <Treemap :tree="tree" :agents="log.agents" :events="log.sessionEvents" />
      </main>
      <aside class="inbox">
        <Inbox :questions="log.questions" :agents="log.agents" />
      </aside>
      <footer class="river">
        <River :agents="log.agents" :events="log.sessionEvents" :questions="log.questions" />
      </footer>
    </div>
    <LabNote
      optimises="each question in its own place: who (left), where (centre), when (bottom), what needs me (right). Common regions (Gestalt) make each one findable without reading."
      costs="four regions to learn on day one, and the discipline to keep each one quiet so it doesn't turn into four dashboards. Needs width: below ~1200 px the inbox should fold into the rail."
      verdict="go with the hybrid. Build Phase 2 (river and undo) and Phase 4 (map) straight into this layout, and keep the Phase 1 rail and drawer as they are."
    />
  </div>
</template>

<style scoped>
.variant {
  display: grid;
  grid-template-rows: 1fr auto;
  height: 100%;
}
.room {
  display: grid;
  grid-template-columns: 260px 1fr 300px;
  grid-template-rows: auto 1fr auto;
  grid-template-areas:
    'top top top'
    'rail map inbox'
    'river river river';
  min-height: 0;
}
.top {
  grid-area: top;
  display: flex;
  gap: var(--space-2);
  padding: var(--space-2) var(--space-4);
  border-bottom: 1px solid var(--border);
}
.rail {
  grid-area: rail;
  display: grid;
  align-content: start;
  gap: var(--space-2);
  padding: var(--space-3);
  border-right: 1px solid var(--border);
  overflow: hidden auto;
}
.row {
  min-width: 0;
  padding: var(--space-2) var(--space-3);
  border-left: 3px solid var(--agent);
  border-radius: 0 var(--radius) var(--radius) 0;
  background: var(--surface-1);
}
.row-head {
  display: flex;
  justify-content: space-between;
  gap: var(--space-2);
}
.now {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  font-size: var(--text-xs);
  color: var(--text-muted);
}
.map {
  grid-area: map;
  min-height: 0;
  padding: var(--space-2);
}
.inbox {
  grid-area: inbox;
  padding: var(--space-3);
  border-left: 1px solid var(--border);
  overflow-y: auto;
}
.river {
  grid-area: river;
  padding: var(--space-2) var(--space-3);
  border-top: 1px solid var(--border);
  background: var(--surface-1);
}
</style>
