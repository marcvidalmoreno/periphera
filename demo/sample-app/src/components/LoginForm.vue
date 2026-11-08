<script setup lang="ts">
import { ref } from 'vue';
import TextField from './TextField.vue';
import { login } from '../auth/session';

const emit = defineEmits<{ switch: [] }>();

const email = ref('');
const password = ref('');
const failed = ref(false);

function submit() {
  failed.value = !login(email.value, password.value);
}
</script>

<template>
  <form class="login" @submit.prevent="submit">
    <h1>Log in</h1>
    <TextField v-model="email" label="Email" type="email" />
    <TextField v-model="password" label="Password" type="password" />
    <p v-if="failed" role="alert">That email and password don't match.</p>
    <button type="submit">Log in</button>
    <button type="button" class="link" @click="emit('switch')">Create an account</button>
  </form>
</template>
