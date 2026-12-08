<script setup lang="ts">
import { computed, onMounted, onUnmounted, reactive } from 'vue'
import type { CssRect, WidgetInstance } from '@/shared/types/wallpaper'
import { getWidgetDefinition } from '@/widgets/registry'
import { anchorTopLeft, computeAvoidanceOffset } from '../iconAvoidance'

const props = defineProps<{
  widgets: WidgetInstance[]
  icons: CssRect[]
  paused: boolean
  viewportW: number
  viewportH: number
}>()

const MIN_WIDGET_WIDTH = 180
const FALLBACK_HEIGHT = 120

const renderable = computed(() =>
  props.widgets.flatMap((widget) => {
    const def = getWidgetDefinition(widget.type)
    return widget.enabled && def ? [{ widget, component: def.component }] : []
  }),
)

const sizes = reactive<Record<string, { w: number; h: number }>>({})
const observed = new Map<string, HTMLElement>()
const observer = new ResizeObserver((entries) => {
  for (const entry of entries) {
    const el = entry.target as HTMLElement
    const id = el.dataset.widgetId
    if (id) sizes[id] = { w: el.offsetWidth, h: el.offsetHeight }
  }
})

function trackElement(id: string, el: unknown) {
  const previous = observed.get(id)
  if (previous && previous !== el) {
    observer.unobserve(previous)
    observed.delete(id)
  }
  if (el instanceof HTMLElement && previous !== el) {
    observed.set(id, el)
    observer.observe(el)
  }
}

onMounted(() => observed.forEach((el) => observer.observe(el)))
onUnmounted(() => observer.disconnect())

function widgetStyle(widget: WidgetInstance) {
  const width = Math.max(MIN_WIDGET_WIDTH, Math.round(widget.layout.width * props.viewportW))
  const size = sizes[widget.id] ?? { w: width, h: FALLBACK_HEIGHT }
  const base = anchorTopLeft(
    widget.layout.x * props.viewportW,
    widget.layout.y * props.viewportH,
    size.w,
    size.h,
    widget.layout.anchor,
  )
  const offset = widget.avoidIcons
    ? computeAvoidanceOffset(
        { ...base, w: size.w, h: size.h },
        props.icons,
        props.viewportW,
        props.viewportH,
      )
    : { dx: 0, dy: 0 }

  return {
    width: `${width}px`,
    transform: `translate3d(${Math.round(base.x + offset.dx)}px, ${Math.round(base.y + offset.dy)}px, 0)`,
  }
}
</script>

<template>
  <div class="pointer-events-none absolute inset-0 overflow-hidden">
    <div
      v-for="{ widget, component } in renderable"
      :key="widget.id"
      :ref="(el) => trackElement(widget.id, el)"
      :data-widget-id="widget.id"
      class="absolute top-0 left-0 transition-transform duration-300 ease-out will-change-transform"
      :style="widgetStyle(widget)"
    >
      <component :is="component" :widget-props="widget.props" :paused="paused" />
    </div>
  </div>
</template>
