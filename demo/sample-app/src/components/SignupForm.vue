<script setup lang="ts">
import { computed, ref } from 'vue';
import TextField from './TextField.vue';
import { signup } from '../auth/session';
import { formatDate } from '../utils/date';

const emit = defineEmits<{ switch: [] }>();

const name = ref('');
const email = ref('');
const birthDate = ref('');

const nameError = computed(() => (name.value.trim() ? '' : 'Please enter your name'));
const birthPreview = computed(() => (birthDate.value ? formatDate(birthDate.value) : ''));

function submit() {
  if (nameError.value) return;
  signup({ name: name.value, email: email.value });
}
</script>

<template>
  <form class="signup" @submit.prevent="submit">
    <h1>Create an account</h1>
    <TextField v-model="name" label="Name" :error="nameError" />
    <TextField v-model="email" label="Email" type="email" />
    <TextField v-model="birthDate" label="Birth date" type="date" />
    <p v-if="birthPreview">You were born on {{ birthPreview }}.</p>
    <button type="submit">Sign up</button>
    <button type="button" class="link" @click="emit('switch')">I already have an account</button>
  </form>
</template>
