<script setup lang="ts">
import type { User } from '../auth/session';
import { formatDate, daysBetween } from '../utils/date';

const props = defineProps<{ user: User }>();
const memberFor = daysBetween(props.user.joinedAt, new Date().toISOString());
</script>

<template>
  <section class="profile">
    <h2>{{ user.name }}</h2>
    <p>{{ user.email }}</p>
    <p>Member since {{ formatDate(user.joinedAt) }} ({{ memberFor }} days)</p>
  </section>
</template>
