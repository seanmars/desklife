<script setup lang="ts">
import { computed } from 'vue'

const props = withDefaults(
  defineProps<{
    variant?: 'default' | 'primary' | 'danger'
    size?: 'sm' | 'md'
    disabled?: boolean
  }>(),
  { variant: 'default', size: 'md', disabled: false },
)

const VARIANTS = {
  default: 'border-slate-700 bg-slate-800 text-slate-100 hover:bg-slate-700',
  primary: 'border-sky-500 bg-sky-500 text-slate-950 hover:bg-sky-400',
  danger: 'border-rose-500/60 bg-rose-500/10 text-rose-200 hover:bg-rose-500/20',
} as const

const SIZES = {
  sm: 'px-2.5 py-1 text-xs',
  md: 'px-3.5 py-2 text-sm',
} as const

const classes = computed(() => [VARIANTS[props.variant], SIZES[props.size]])
</script>

<template>
  <button
    type="button"
    class="inline-flex items-center gap-1.5 rounded-lg border font-medium transition-colors disabled:cursor-not-allowed disabled:opacity-50"
    :class="classes"
    :disabled="disabled"
  >
    <slot />
  </button>
</template>
