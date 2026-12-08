<script setup lang="ts">
import { computed, toRef } from 'vue'
import { optionBoolean, optionString } from '@/shared/options'
import type { WidgetProps } from '../types'
import { useNow } from '../useNow'
import { dayProgress, yearProgress } from './progress'

const props = defineProps<WidgetProps>()
const now = useNow(15_000, toRef(props, 'paused'))

const label = computed(() => optionString(props.widgetProps, 'label', '時間進度'))
const accent = computed(() => optionString(props.widgetProps, 'accentColor', '#38bdf8'))

const bars = computed(() => {
  const list: { label: string; value: number }[] = []
  if (optionBoolean(props.widgetProps, 'showDayProgress', true)) {
    list.push({ label: '今日進度', value: dayProgress(now.value) })
  }
  if (optionBoolean(props.widgetProps, 'showYearProgress', true)) {
    list.push({ label: `${now.value.getFullYear()} 年度進度`, value: yearProgress(now.value) })
  }
  return list
})
</script>

<template>
  <section
    class="flex flex-col gap-3 rounded-2xl border border-slate-400/20 bg-slate-900/40 px-5 py-4 text-slate-100 backdrop-blur-md"
  >
    <h3
      v-if="label"
      class="text-[11px] font-semibold tracking-[0.14em] text-slate-400/90 uppercase"
    >
      {{ label }}
    </h3>
    <div v-for="bar in bars" :key="bar.label" class="flex flex-col gap-1.5">
      <div class="flex justify-between text-xs text-slate-200/90">
        <span>{{ bar.label }}</span>
        <span class="font-mono">{{ bar.value.toFixed(1) }}%</span>
      </div>
      <div class="h-1.5 overflow-hidden rounded-full bg-slate-400/20">
        <div
          class="h-full rounded-full transition-[width] duration-500"
          :style="{ width: `${bar.value}%`, background: accent }"
        />
      </div>
    </div>
  </section>
</template>
