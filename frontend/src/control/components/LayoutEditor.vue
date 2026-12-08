<script setup lang="ts">
import { computed, ref } from 'vue'
import { clamp } from '@/shared/options'
import type { IconsPayload, WidgetAnchor, WidgetInstance } from '@/shared/types/wallpaper'
import { getWidgetDefinition } from '@/widgets/registry'

const props = defineProps<{
  widgets: WidgetInstance[]
  selectedId: string | null
  icons: IconsPayload
  screenWidth: number
  screenHeight: number
  previewGradient: string
}>()

const emit = defineEmits<{
  select: [id: string]
  move: [id: string, x: number, y: number]
  commit: []
}>()

const ANCHOR_TRANSFORM: Record<WidgetAnchor, string> = {
  'top-left': 'translate(0, 0)',
  center: 'translate(-50%, -50%)',
  'top-right': 'translate(-100%, 0)',
  'bottom-left': 'translate(0, -100%)',
  'bottom-right': 'translate(-100%, -100%)',
}

const stageRef = ref<HTMLElement | null>(null)
const draggingId = ref<string | null>(null)

const aspectRatio = computed(() =>
  props.screenWidth > 0 && props.screenHeight > 0
    ? `${props.screenWidth} / ${props.screenHeight}`
    : '16 / 9',
)

const iconBoxes = computed(() => {
  if (!props.icons.visible || props.screenWidth <= 0 || props.screenHeight <= 0) return []
  const pct = (value: number, total: number) => `${(value / total) * 100}%`
  return props.icons.rects.map(([l, t, r, b]) => ({
    left: pct(l, props.screenWidth),
    top: pct(t, props.screenHeight),
    width: pct(r - l, props.screenWidth),
    height: pct(b - t, props.screenHeight),
  }))
})

function onPointerDown(widget: WidgetInstance, event: PointerEvent) {
  emit('select', widget.id)
  draggingId.value = widget.id
  ;(event.currentTarget as HTMLElement).setPointerCapture(event.pointerId)
}

function onPointerMove(event: PointerEvent) {
  const stage = stageRef.value?.getBoundingClientRect()
  if (!draggingId.value || !stage || stage.width <= 0 || stage.height <= 0) return
  const x = clamp((event.clientX - stage.left) / stage.width, 0.02, 0.98)
  const y = clamp((event.clientY - stage.top) / stage.height, 0.04, 0.94)
  emit('move', draggingId.value, Number(x.toFixed(3)), Number(y.toFixed(3)))
}

function onPointerUp(event: PointerEvent) {
  if (!draggingId.value) return
  draggingId.value = null
  const target = event.currentTarget as HTMLElement
  if (target.hasPointerCapture(event.pointerId)) target.releasePointerCapture(event.pointerId)
  emit('commit')
}
</script>

<template>
  <div class="flex flex-col gap-2">
    <p class="text-xs text-slate-400">
      拖曳卡片即可即時移動桌面小工具位置 (淡藍區塊是你目前真實桌面上的圖示位置)
    </p>
    <div
      ref="stageRef"
      class="relative w-full overflow-hidden rounded-lg border border-slate-700 select-none"
      :style="{ aspectRatio, background: previewGradient }"
    >
      <div
        v-for="(box, index) in iconBoxes"
        :key="index"
        class="pointer-events-none absolute rounded-sm border border-sky-400/45 bg-sky-400/15"
        :style="box"
        title="桌面圖示區域"
      />
      <div
        v-for="w in widgets"
        :key="w.id"
        class="absolute flex min-h-9 flex-col justify-center gap-0.5 rounded-lg border-[1.5px] bg-slate-900/70 px-2 py-1.5 text-slate-50 backdrop-blur-sm"
        :class="[
          w.id === selectedId ? 'border-sky-400 ring-2 ring-sky-400/30' : 'border-slate-400/55',
          w.enabled ? '' : 'border-dashed opacity-40',
          w.id === draggingId ? 'cursor-grabbing' : 'cursor-grab',
        ]"
        :style="{
          left: `${w.layout.x * 100}%`,
          top: `${w.layout.y * 100}%`,
          width: `${Math.max(12, w.layout.width * 100)}%`,
          transform: ANCHOR_TRANSFORM[w.layout.anchor],
        }"
        @pointerdown="onPointerDown(w, $event)"
        @pointermove="onPointerMove"
        @pointerup="onPointerUp"
      >
        <span class="truncate text-[11px] font-semibold">
          {{ getWidgetDefinition(w.type)?.name ?? w.type }}
        </span>
        <span class="font-mono text-[10px] text-slate-400">
          {{ Math.round(w.layout.x * 100) }}%, {{ Math.round(w.layout.y * 100) }}%
        </span>
      </div>
    </div>
  </div>
</template>
