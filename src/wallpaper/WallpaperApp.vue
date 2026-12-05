<script setup lang="ts">
import { computed, onMounted, onUnmounted, reactive, ref } from "vue";
import type { UnlistenFn } from "@tauri-apps/api/event";
import type {
  CssIconRect,
  IconsPayload,
  MonitorWallpaperConfig,
  WallpaperRenderState,
} from "../shared/types/wallpaper";
import {
  notifyWallpaperReady,
  onWallpaperIcons,
  onWallpaperPause,
  onWallpaperState,
} from "../shared/ipc/wallpaper";
import BackgroundHost from "./components/BackgroundHost.vue";
import WidgetCanvas from "./components/WidgetCanvas.vue";

const wallpaper = ref<MonitorWallpaperConfig>({
  enabled: true,
  themeId: "aurora",
  themeOptions: {
    palette: "aurora",
    accentColor: "#38bdf8",
    speed: 1.0,
    glowIntensity: 0.28,
  },
  widgets: [],
});

const showDebugBadge = ref(false);
const showIconOverlay = ref(false);
const paused = ref(false);
const pauseReason = ref("");
const rawIcons = ref<IconsPayload>({ visible: false, rects: [] });

const viewport = reactive({
  cssW: window.innerWidth,
  cssH: window.innerHeight,
  dpr: window.devicePixelRatio || 1,
});

const cssIcons = computed<CssIconRect[]>(() => {
  if (!rawIcons.value.visible) return [];
  const dpr = viewport.dpr || 1;
  return rawIcons.value.rects.map(([l, t, r, b]) => ({
    x: l / dpr,
    y: t / dpr,
    w: (r - l) / dpr,
    h: (b - t) / dpr,
  }));
});

let unlistenState: UnlistenFn | null = null;
let unlistenPause: UnlistenFn | null = null;
let unlistenIcons: UnlistenFn | null = null;

function handleResize() {
  viewport.cssW = window.innerWidth;
  viewport.cssH = window.innerHeight;
  viewport.dpr = window.devicePixelRatio || 1;
}

function applyRenderState(state: WallpaperRenderState) {
  wallpaper.value = state.wallpaper;
  showDebugBadge.value = state.showDebugBadge;
  showIconOverlay.value = state.showIconOverlay;
}

onMounted(async () => {
  handleResize();
  window.addEventListener("resize", handleResize);

  unlistenState = await onWallpaperState(applyRenderState);
  unlistenPause = await onWallpaperPause((payload) => {
    paused.value = payload.paused;
    pauseReason.value = payload.reason;
  });
  unlistenIcons = await onWallpaperIcons((payload) => {
    rawIcons.value = payload;
  });

  await notifyWallpaperReady();
});

onUnmounted(() => {
  window.removeEventListener("resize", handleResize);
  unlistenState?.();
  unlistenPause?.();
  unlistenIcons?.();
});
</script>

<template>
  <div
    class="wallpaper-root"
    :class="{ 'is-paused': paused }"
    @contextmenu.prevent
  >
    <BackgroundHost
      :theme-id="wallpaper.themeId"
      :options="wallpaper.themeOptions"
      :paused="paused"
      :icons="cssIcons"
    />

    <div v-if="showIconOverlay" class="icon-overlay">
      <div
        v-for="(icon, idx) in cssIcons"
        :key="idx"
        class="icon-box"
        :style="{
          transform: `translate(${icon.x}px, ${icon.y}px)`,
          width: `${icon.w}px`,
          height: `${icon.h}px`,
        }"
      />
    </div>

    <WidgetCanvas
      :widgets="wallpaper.widgets"
      :icons="cssIcons"
      :paused="paused"
      :viewport-w="viewport.cssW"
      :viewport-h="viewport.cssH"
    />

    <aside v-if="showDebugBadge" class="debug-badge">
      <span>DeskLife · {{ wallpaper.themeId }}</span>
      <span>
        CSS {{ viewport.cssW }}×{{ viewport.cssH }} · DPR
        {{ viewport.dpr.toFixed(2) }} · Phys
        {{ Math.round(viewport.cssW * viewport.dpr) }}×{{
          Math.round(viewport.cssH * viewport.dpr)
        }}
      </span>
      <span>Icons: {{ rawIcons.visible ? cssIcons.length : "hidden" }}</span>
      <span v-if="paused" class="paused-tag">PAUSED ({{ pauseReason }})</span>
    </aside>
  </div>
</template>

<style>
html,
body,
#app {
  width: 100%;
  height: 100%;
  margin: 0;
  padding: 0;
  overflow: hidden;
  background: #050e1d;
  user-select: none;
  font-family: "Segoe UI Variable", "Segoe UI", system-ui, sans-serif;
}

.wallpaper-root {
  position: relative;
  width: 100vw;
  height: 100vh;
  overflow: hidden;
}

.wallpaper-root.is-paused * {
  animation-play-state: paused !important;
}

.icon-overlay {
  position: absolute;
  inset: 0;
  pointer-events: none;
}

.icon-box {
  position: absolute;
  top: 0;
  left: 0;
  box-sizing: border-box;
  border: 1.5px dashed #38bdf8;
  border-radius: 8px;
  background: rgba(56, 189, 248, 0.12);
}

.debug-badge {
  position: absolute;
  right: 20px;
  bottom: 56px;
  display: flex;
  flex-direction: column;
  align-items: flex-end;
  gap: 2px;
  padding: 8px 12px;
  border-radius: 8px;
  background: rgba(2, 6, 23, 0.48);
  border: 1px solid rgba(148, 163, 184, 0.22);
  color: rgba(226, 232, 240, 0.8);
  font-size: 12px;
  font-family: ui-monospace, Consolas, monospace;
}

.paused-tag {
  color: #fbbf24;
  font-weight: 600;
}
</style>
