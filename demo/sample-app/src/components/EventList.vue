<script setup lang="ts">
import { formatDate, parseDate } from '../utils/date';

const events = [
  { id: 1, title: 'Design review', date: '2026-11-12' },
  { id: 2, title: 'Usability test', date: '2026-11-19' },
  { id: 3, title: 'Retro', date: '2026-11-26' },
];

const upcoming = events.filter((e) => parseDate(e.date) >= new Date());
</script>

<template>
  <section class="events">
    <h2>Upcoming</h2>
    <ul>
      <li v-for="e in upcoming" :key="e.id">{{ e.title }}, {{ formatDate(e.date) }}</li>
    </ul>
  </section>
</template>
