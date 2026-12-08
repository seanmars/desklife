<script setup lang="ts" generic="T extends string">
defineProps<{ tabs: { id: T; label: string }[] }>()
const active = defineModel<T>({ required: true })
</script>

<template>
  <nav class="flex gap-1 rounded-xl border border-slate-800 bg-slate-900/60 p-1">
    <button
      v-for="tab in tabs"
      :key="tab.id"
      type="button"
      class="flex-1 rounded-lg px-4 py-2 text-sm font-medium transition-colors"
      :class="
        active === tab.id ? 'bg-sky-500 text-slate-950' : 'text-slate-400 hover:text-slate-100'
      "
      @click="active = tab.id"
    >
      {{ tab.label }}
    </button>
  </nav>
</template>
