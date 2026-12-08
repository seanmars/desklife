<script setup lang="ts">
import { computed } from 'vue'

const props = defineProps<{
  themeId: string
  width: number
  height: number
  dpr: number
  iconCount: number | null
  paused: boolean
  pauseReason: string
}>()

const physical = computed(
  () => `${Math.round(props.width * props.dpr)}×${Math.round(props.height * props.dpr)}`,
)
</script>

<template>
  <aside
    class="absolute right-5 bottom-14 flex flex-col items-end gap-0.5 rounded-lg border border-slate-400/20 bg-slate-950/50 px-3 py-2 font-mono text-xs text-slate-200/80"
  >
    <span>DeskLife · {{ themeId }}</span>
    <span> CSS {{ width }}×{{ height }} · DPR {{ dpr.toFixed(2) }} · Phys {{ physical }} </span>
    <span>Icons: {{ iconCount ?? 'hidden' }}</span>
    <span v-if="paused" class="font-semibold text-amber-400">PAUSED ({{ pauseReason }})</span>
  </aside>
</template>
