<script setup lang="ts">
import { computed } from 'vue'
import { clamp, optionNumber, optionString } from '@/shared/options'
import type { WidgetProps } from '../types'

const props = defineProps<WidgetProps>()

const ALIGN_CLASS = { left: 'text-left', center: 'text-center', right: 'text-right' } as const
type Align = keyof typeof ALIGN_CLASS

const title = computed(() => optionString(props.widgetProps, 'title', 'FOCUS'))
const content = computed(() =>
  optionString(props.widgetProps, 'content', 'Stay calm, build with craft.'),
)
const alignClass = computed(() => {
  const value = optionString(props.widgetProps, 'align', 'left')
  return value in ALIGN_CLASS ? ALIGN_CLASS[value as Align] : ALIGN_CLASS.left
})
const opacity = computed(() => clamp(optionNumber(props.widgetProps, 'opacity', 0.42), 0, 0.85))
</script>

<template>
  <article
    class="rounded-2xl border border-slate-400/20 px-5 py-4 text-slate-100 backdrop-blur-md"
    :class="alignClass"
    :style="{ background: `rgba(15, 23, 42, ${opacity})` }"
  >
    <h3
      v-if="title"
      class="mb-2 text-[11px] font-semibold tracking-[0.16em] text-slate-400/90 uppercase"
    >
      {{ title }}
    </h3>
    <p class="text-[15px] leading-relaxed break-words whitespace-pre-wrap text-slate-100/90">
      {{ content }}
    </p>
  </article>
</template>
