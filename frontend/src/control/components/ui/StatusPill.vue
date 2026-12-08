<script setup lang="ts">
import type { PillTone } from '../../labels'

defineProps<{ tone: PillTone }>()

const TONES: Record<PillTone, string> = {
  ok: 'border-emerald-500/40 bg-emerald-500/10 text-emerald-300',
  warn: 'border-amber-500/40 bg-amber-500/10 text-amber-300',
  error: 'border-rose-500/40 bg-rose-500/10 text-rose-300',
}
</script>

<template>
  <span class="rounded-full border px-3 py-1 text-xs font-medium" :class="TONES[tone]">
    <slot />
  </span>
</template>
