<script setup lang="ts">
import { computed, ref } from "vue";
import type {
  IconsPayload,
  WidgetAnchor,
  WidgetInstance,
} from "../../shared/types/wallpaper";
import { getWidgetDefinition } from "../../widgets/registry";

const props = defineProps<{
  widgets: WidgetInstance[];
  selectedId: string | null;
  icons: IconsPayload;
  screenWidth: number;
  screenHeight: number;
  previewGradient: string;
}>();

const emit = defineEmits<{
  (e: "select", id: string): void;
  (e: "move", id: string, x: number, y: number): void;
  (e: "commit"): void;
}>();

const stageRef = ref<HTMLElement | null>(null);
const draggingId = ref<string | null>(null);

const aspectRatio = computed(() => {
  if (props.screenWidth > 0 && props.screenHeight > 0) {
    return `${props.screenWidth} / ${props.screenHeight}`;
  }
  return "16 / 9";
});

const normalizedIcons = computed(() => {
  if (!props.icons.visible || props.screenWidth <= 0 || props.screenHeight <= 0) {
    return [];
  }
  return props.icons.rects.map(([l, t, r, b]) => ({
    left: `${(l / props.screenWidth) * 100}%`,
    top: `${(t / props.screenHeight) * 100}%`,
    width: `${((r - l) / props.screenWidth) * 100}%`,
    height: `${((b - t) / props.screenHeight) * 100}%`,
  }));
});

function anchorTransform(anchor: WidgetAnchor): string {
  switch (anchor) {
    case "center":
      return "translate(-50%, -50%)";
    case "top-right":
      return "translate(-100%, 0)";
    case "bottom-left":
      return "translate(0, -100%)";
    case "bottom-right":
      return "translate(-100%, -100%)";
    case "top-left":
    default:
      return "translate(0, 0)";
  }
}

function clamp(v: number, min: number, max: number) {
  return Math.min(max, Math.max(min, v));
}

function onPointerDown(widget: WidgetInstance, e: PointerEvent) {
  emit("select", widget.id);
  draggingId.value = widget.id;
  (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
}

function onPointerMove(e: PointerEvent) {
  if (!draggingId.value || !stageRef.value) return;
  const rect = stageRef.value.getBoundingClientRect();
  if (rect.width <= 0 || rect.height <= 0) return;

  const nx = clamp((e.clientX - rect.left) / rect.width, 0.02, 0.98);
  const ny = clamp((e.clientY - rect.top) / rect.height, 0.04, 0.94);
  emit("move", draggingId.value, Number(nx.toFixed(3)), Number(ny.toFixed(3)));
}

function onPointerUp(e: PointerEvent) {
  if (!draggingId.value) return;
  draggingId.value = null;
  if ((e.currentTarget as HTMLElement).hasPointerCapture(e.pointerId)) {
    (e.currentTarget as HTMLElement).releasePointerCapture(e.pointerId);
  }
  emit("commit");
}

function widgetName(type: string): string {
  return getWidgetDefinition(type)?.name ?? type;
}
</script>

<template>
  <div class="editor-wrap">
    <div class="editor-hint">
      拖曳下方卡片即可即時移動桌面小工具位置（淡藍區塊代表你目前真實桌面上的圖示位置）
    </div>
    <div
      ref="stageRef"
      class="stage"
      :style="{ aspectRatio, background: previewGradient }"
    >
      <!-- 真實桌面圖示縮圖 -->
      <div
        v-for="(icon, idx) in normalizedIcons"
        :key="idx"
        class="mini-icon"
        :style="icon"
        title="桌面圖示區域"
      />

      <!-- 小工具拖曳方塊 -->
      <div
        v-for="w in widgets"
        :key="w.id"
        class="widget-chip"
        :class="{
          selected: w.id === selectedId,
          disabled: !w.enabled,
          dragging: w.id === draggingId,
        }"
        :style="{
          left: `${w.layout.x * 100}%`,
          top: `${w.layout.y * 100}%`,
          width: `${Math.max(12, w.layout.width * 100)}%`,
          transform: anchorTransform(w.layout.anchor),
        }"
        @pointerdown="onPointerDown(w, $event)"
        @pointermove="onPointerMove"
        @pointerup="onPointerUp"
      >
        <span class="chip-title">{{ widgetName(w.type) }}</span>
        <span class="chip-meta">
          {{ Math.round(w.layout.x * 100) }}%, {{ Math.round(w.layout.y * 100) }}%
        </span>
      </div>
    </div>
  </div>
</template>

<style scoped>
.editor-wrap {
  display: flex;
  flex-direction: column;
  gap: 8px;
}

.editor-hint {
  font-size: 12px;
  color: #94a3b8;
}

.stage {
  position: relative;
  width: 100%;
  border-radius: 10px;
  border: 1px solid #334155;
  overflow: hidden;
  user-select: none;
}

.mini-icon {
  position: absolute;
  border: 1px solid rgba(56, 189, 248, 0.45);
  background: rgba(56, 189, 248, 0.16);
  border-radius: 3px;
  pointer-events: none;
}

.widget-chip {
  position: absolute;
  min-height: 36px;
  padding: 6px 8px;
  border-radius: 8px;
  background: rgba(15, 23, 42, 0.72);
  border: 1.5px solid rgba(148, 163, 184, 0.55);
  color: #f8fafc;
  cursor: grab;
  display: flex;
  flex-direction: column;
  justify-content: center;
  gap: 2px;
  backdrop-filter: blur(6px);
}

.widget-chip.selected {
  border-color: #38bdf8;
  box-shadow: 0 0 0 2px rgba(56, 189, 248, 0.3);
}

.widget-chip.disabled {
  opacity: 0.4;
  border-style: dashed;
}

.widget-chip.dragging {
  cursor: grabbing;
}

.chip-title {
  font-size: 11px;
  font-weight: 600;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.chip-meta {
  font-size: 10px;
  color: #94a3b8;
  font-family: ui-monospace, Consolas, monospace;
}
</style>
