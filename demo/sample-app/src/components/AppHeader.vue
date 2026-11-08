<script setup lang="ts">
import type { User } from '../auth/session';
import { logout } from '../auth/session';

defineProps<{ user: User | null }>();
</script>

<template>
  <header class="app-header">
    <strong>Sample app</strong>
    <button v-if="user" type="button" @click="logout">Log out</button>
  </header>
</template>
