<script setup lang="ts">
import { computed, toRef } from 'vue'
import { optionBoolean, optionNumber, optionString } from '@/shared/options'
import type { WidgetProps } from '../types'
import { useNow } from '../useNow'

const props = defineProps<WidgetProps>()
const now = useNow(1000, toRef(props, 'paused'))

const hour24 = computed(() => optionBoolean(props.widgetProps, 'hour24', true))
const showSeconds = computed(() => optionBoolean(props.widgetProps, 'showSeconds', true))
const showDate = computed(() => optionBoolean(props.widgetProps, 'showDate', true))
const glassCard = computed(() => optionBoolean(props.widgetProps, 'glassCard', false))
const scale = computed(() => optionNumber(props.widgetProps, 'scale', 1))
const accent = computed(() => optionString(props.widgetProps, 'accentColor', '#38bdf8'))

const timeText = computed(() =>
  now.value.toLocaleTimeString('zh-TW', {
    hour: '2-digit',
    minute: '2-digit',
    second: showSeconds.value ? '2-digit' : undefined,
    hour12: !hour24.value,
  }),
)

const dateText = computed(() =>
  now.value.toLocaleDateString('zh-TW', {
    year: 'numeric',
    month: 'long',
    day: 'numeric',
    weekday: 'long',
  }),
)
</script>

<template>
  <div
    class="rounded-2xl px-6 py-4 text-center text-slate-50/95"
    :class="{ 'border border-slate-400/20 bg-slate-900/35 backdrop-blur-md': glassCard }"
  >
    <div
      class="leading-none font-extralight tracking-wide whitespace-nowrap tabular-nums"
      :style="{
        fontSize: `${Math.round(78 * scale)}px`,
        textShadow: `0 0 36px ${accent}55`,
      }"
    >
      {{ timeText }}
    </div>
    <div
      v-if="showDate"
      class="mt-2 tracking-wider whitespace-nowrap text-slate-200/80"
      :style="{ fontSize: `${Math.round(18 * scale)}px` }"
    >
      {{ dateText }}
    </div>
  </div>
</template>
