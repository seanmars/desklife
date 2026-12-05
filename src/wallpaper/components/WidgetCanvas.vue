<script setup lang="ts">
import { computed, onBeforeUpdate, onMounted, onUnmounted, reactive } from "vue";
import type { CssIconRect, WidgetInstance } from "../../shared/types/wallpaper";
import { getWidgetDefinition } from "../../widgets/registry";
import {
  anchorTopLeft,
  computeAvoidanceOffset,
} from "../composables/useIconAvoidance";

const props = defineProps<{
  widgets: WidgetInstance[];
  icons: CssIconRect[];
  paused: boolean;
  viewportW: number;
  viewportH: number;
}>();

const enabledWidgets = computed(() =>
  props.widgets.filter((w) => w.enabled && getWidgetDefinition(w.type)),
);

const elMap = new Map<string, HTMLElement>();
const sizes = reactive<Record<string, { w: number; h: number }>>({});
let resizeObserver: ResizeObserver | null = null;

function setWidgetEl(id: string, el: unknown) {
  if (el instanceof HTMLElement) {
    elMap.set(id, el);
    resizeObserver?.observe(el);
    sizes[id] = { w: el.offsetWidth, h: el.offsetHeight };
  } else {
    const prev = elMap.get(id);
    if (prev) resizeObserver?.unobserve(prev);
    elMap.delete(id);
  }
}

onBeforeUpdate(() => {
  // Keep observer synced with measured elements
});

onMounted(() => {
  resizeObserver = new ResizeObserver((entries) => {
    for (const entry of entries) {
      const target = entry.target as HTMLElement;
      const id = target.dataset.widgetId;
      if (id) {
        sizes[id] = {
          w: target.offsetWidth,
          h: target.offsetHeight,
        };
      }
    }
  });
  for (const [, el] of elMap) {
    resizeObserver.observe(el);
  }
});

onUnmounted(() => {
  resizeObserver?.disconnect();
  resizeObserver = null;
});

function widgetStyle(widget: WidgetInstance) {
  const widthPx = Math.max(180, Math.round(widget.layout.width * props.viewportW));
  const measured = sizes[widget.id] ?? { w: widthPx, h: 120 };
  const anchorX = widget.layout.x * props.viewportW;
  const anchorY = widget.layout.y * props.viewportH;

  const base = anchorTopLeft(
    anchorX,
    anchorY,
    measured.w,
    measured.h,
    widget.layout.anchor,
  );

  const offset = widget.avoidIcons
    ? computeAvoidanceOffset(
        { x: base.x, y: base.y, w: measured.w, h: measured.h },
        props.icons,
        props.viewportW,
        props.viewportH,
      )
    : { dx: 0, dy: 0 };

  return {
    width: `${widthPx}px`,
    transform: `translate3d(${Math.round(base.x + offset.dx)}px, ${Math.round(base.y + offset.dy)}px, 0)`,
  };
}
</script>

<template>
  <div class="widget-canvas">
    <div
      v-for="widget in enabledWidgets"
      :key="widget.id"
      :ref="(el) => setWidgetEl(widget.id, el)"
      :data-widget-id="widget.id"
      class="widget-slot"
      :style="widgetStyle(widget)"
    >
      <component
        :is="getWidgetDefinition(widget.type)!.component"
        :widget-props="widget.props"
        :paused="paused"
      />
    </div>
  </div>
</template>

<style scoped>
.widget-canvas {
  position: absolute;
  inset: 0;
  pointer-events: none;
  overflow: hidden;
}

.widget-slot {
  position: absolute;
  top: 0;
  left: 0;
  will-change: transform;
  transition: transform 0.28s cubic-bezier(0.22, 1, 0.36, 1);
}
</style>
