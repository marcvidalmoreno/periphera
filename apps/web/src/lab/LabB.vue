<script setup lang="ts">
/** B · Living Canvas: the code map fills the screen; agents are presence marks. */
import Treemap from '../components/CodeMap.vue';
import Inbox from './Inbox.vue';
import LabNote from './LabNote.vue';
import StateGlyph from '../components/StateGlyph.vue';
import { useSessionTree } from '../stores/useSessionTree';
import { useLog } from '../stores/log';

const log = useLog();
const tree = useSessionTree();
</script>

<template>
  <div class="variant">
    <div class="canvas">
      <Treemap :tree="tree" :agents="log.agents" :events="log.sessionEvents" />
      <ul class="legend" aria-label="Agents">
        <li v-for="a in log.agents" :key="a.id" :style="{ '--agent': `var(--${a.colorToken})` }">
          <span class="mark">{{ a.name[0] }}</span> {{ a.name }} <StateGlyph :state="a.state" :show-label="false" :size="12" />
        </li>
      </ul>
      <div class="floating">
        <Inbox :questions="log.questions" :agents="log.agents" />
      </div>
    </div>
    <LabNote
      optimises="where: change by place, using spatial memory ('auth is top left'). Fog of war shows where the agent is blind. Strong for UI work."
      costs="time and undo are invisible; agent state shrinks to a dot that's easy to miss; a backend refactor lights up the map evenly, which says little; the floating inbox covers part of the map."
      verdict="make the map the centre of the screen, never the whole screen. It answers 'where'; it can't also answer 'who' and 'when'."
    />
  </div>
</template>

<style scoped>
.variant {
  display: grid;
  grid-template-rows: 1fr auto;
  height: 100%;
}
.canvas {
  position: relative;
  min-height: 0;
  padding: var(--space-3);
}
.legend {
  position: absolute;
  top: var(--space-4);
  left: var(--space-4);
  display: flex;
  gap: var(--space-3);
  margin: 0;
  padding: var(--space-1) var(--space-2);
  border-radius: var(--radius);
  background: color-mix(in srgb, var(--surface-1) 90%, transparent);
  list-style: none;
  font-size: var(--text-xs);
}
.legend li {
  display: flex;
  align-items: center;
  gap: var(--space-1);
}
.mark {
  display: inline-grid;
  place-items: center;
  width: 16px;
  height: 16px;
  border-radius: 50%;
  background: var(--agent);
  color: var(--surface-1);
  font-size: 10px;
  font-weight: 700;
}
.floating {
  position: absolute;
  right: var(--space-6);
  bottom: var(--space-6);
  width: 340px;
  padding: var(--space-3);
  border-radius: var(--radius);
  background: var(--surface-1);
  box-shadow: var(--shadow-panel);
}
</style>
