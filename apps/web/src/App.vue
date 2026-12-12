<script setup lang="ts">
import { RouterView } from 'vue-router';
import DemoBanner from './components/DemoBanner.vue';
import { STATIC_DEMO } from './demo';
</script>

<template>
  <div v-if="STATIC_DEMO" class="demo-frame">
    <DemoBanner />
    <div class="demo-body"><RouterView /></div>
  </div>
  <RouterView v-else />
</template>

<style scoped>
.demo-frame {
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  grid-template-rows: auto minmax(0, 1fr);
  height: 100%;
}
.demo-body {
  min-width: 0;
  min-height: 0;
}
</style>
