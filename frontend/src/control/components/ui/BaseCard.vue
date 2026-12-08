<script setup lang="ts">
defineProps<{ title?: string }>()
</script>

<template>
  <section class="rounded-xl border border-slate-800 bg-slate-900/60 p-5 shadow-sm">
    <header v-if="title || $slots.actions" class="mb-4 flex items-center justify-between gap-3">
      <h2 class="text-sm font-semibold text-slate-200">{{ title }}</h2>
      <slot name="actions" />
    </header>
    <slot />
  </section>
</template>
