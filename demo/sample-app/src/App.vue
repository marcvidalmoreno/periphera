<script setup lang="ts">
import { ref } from 'vue';
import AppHeader from './components/AppHeader.vue';
import SignupForm from './components/SignupForm.vue';
import LoginForm from './components/LoginForm.vue';
import ProfileCard from './components/ProfileCard.vue';
import EventList from './components/EventList.vue';
import { currentUser } from './auth/session';

const view = ref<'signup' | 'login'>('signup');
</script>

<template>
  <AppHeader :user="currentUser" />
  <main>
    <template v-if="currentUser">
      <ProfileCard :user="currentUser" />
      <EventList />
    </template>
    <template v-else>
      <SignupForm v-if="view === 'signup'" @switch="view = 'login'" />
      <LoginForm v-else @switch="view = 'signup'" />
    </template>
  </main>
</template>
