<script setup lang="ts">
defineProps<{ label: string; disabled?: boolean }>()
const checked = defineModel<boolean>({ required: true })
</script>

<template>
  <label class="flex cursor-pointer items-center gap-2.5 text-sm text-slate-300 select-none">
    <input
      v-model="checked"
      type="checkbox"
      class="size-4 rounded accent-sky-500"
      :disabled="disabled"
    />
    <span>{{ label }}</span>
  </label>
</template>
