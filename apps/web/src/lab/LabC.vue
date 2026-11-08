<script setup lang="ts">
/** C · The Score: lanes per agent like a DAW; playhead = now; map as a small inset. */
import River from '../components/TimeRiver.vue';
import Treemap from '../components/CodeMap.vue';
import Inbox from './Inbox.vue';
import LabNote from './LabNote.vue';
import { useSessionTree } from '../stores/useSessionTree';
import { useLog } from '../stores/log';

const log = useLog();
const tree = useSessionTree();
</script>

<template>
  <div class="variant">
    <div class="score">
      <div class="lanes">
        <River :agents="log.agents" :events="log.sessionEvents" :questions="log.questions" />
        <p class="legend muted">
          tick = read · dot = write (a future checkpoint) · square = tests · diamond = question · hollow = plan ahead
        </p>
        <Inbox :questions="log.questions" :agents="log.agents" />
      </div>
      <div class="inset" aria-label="Code map (inset)">
        <Treemap :tree="tree" :agents="log.agents" :events="log.sessionEvents" :labels="false" />
      </div>
    </div>
    <LabNote
      optimises="when: rhythm, parallel timing and what comes next (the plan ahead, right of 'now'). The natural home for checkpoints, scrubbing and undo."
      costs="a new metaphor to learn; weak on where (the inset is too small to read); a playhead that follows the clock would be a second moving thing, so here it snaps to the latest event."
      verdict="use the score as the bottom band of the screen: time read left to right needs no legend, and Phase 2's scrubbing lives here."
    />
  </div>
</template>

<style scoped>
.variant {
  display: grid;
  grid-template-rows: 1fr auto;
  height: 100%;
}
.score {
  display: grid;
  grid-template-columns: 1fr 260px;
  gap: var(--space-4);
  min-height: 0;
  padding: var(--space-6);
  overflow-y: auto;
}
.lanes {
  display: grid;
  align-content: start;
  gap: var(--space-4);
}
.legend {
  font-size: var(--text-xs);
}
.inset {
  height: 180px;
  border: 1px solid var(--border);
  border-radius: var(--radius);
  background: var(--surface-1);
}
</style>
