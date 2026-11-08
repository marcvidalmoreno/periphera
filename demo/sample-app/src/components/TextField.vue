<script setup lang="ts">
defineProps<{ label: string; type?: string; error?: string }>();
const model = defineModel<string>({ default: '' });
</script>

<template>
  <label class="field">
    <span>{{ label }}</span>
    <input v-model="model" :type="type ?? 'text'" :aria-invalid="!!error" />
    <small v-if="error" class="field-error">{{ error }}</small>
  </label>
</template>
