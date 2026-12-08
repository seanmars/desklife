<script setup lang="ts">
import type { CssRect } from '@/shared/types/wallpaper'

defineProps<{ icons: CssRect[] }>()
</script>

<template>
  <div class="pointer-events-none absolute inset-0">
    <div
      v-for="(icon, index) in icons"
      :key="index"
      class="absolute top-0 left-0 rounded-lg border-[1.5px] border-dashed border-sky-400 bg-sky-400/10"
      :style="{
        transform: `translate(${icon.x}px, ${icon.y}px)`,
        width: `${icon.w}px`,
        height: `${icon.h}px`,
      }"
    />
  </div>
</template>
