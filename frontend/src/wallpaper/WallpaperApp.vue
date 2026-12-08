<script setup lang="ts">
import { computed } from 'vue'
import { getThemeDefinition } from '@/themes/registry'
import DebugBadge from './components/DebugBadge.vue'
import IconOverlay from './components/IconOverlay.vue'
import WidgetCanvas from './components/WidgetCanvas.vue'
import { toCssRects } from './iconAvoidance'
import { useViewport } from './useViewport'
import { useWallpaperBridge } from './useWallpaperBridge'

const { render, paused, pauseReason, icons } = useWallpaperBridge()
const viewport = useViewport()

const wallpaper = computed(() => render.value.wallpaper)
const theme = computed(() => getThemeDefinition(wallpaper.value.themeId))
const cssIcons = computed(() => toCssRects(icons.value, viewport.dpr))
</script>

<template>
  <div
    class="relative h-screen w-screen overflow-hidden"
    :class="{ '[&_*]:[animation-play-state:paused]!': paused }"
    @contextmenu.prevent
  >
    <component
      :is="theme.component"
      :key="theme.id"
      :options="wallpaper.themeOptions"
      :paused="paused"
      :icons="cssIcons"
    />

    <IconOverlay v-if="render.showIconOverlay" :icons="cssIcons" />

    <WidgetCanvas
      :widgets="wallpaper.widgets"
      :icons="cssIcons"
      :paused="paused"
      :viewport-w="viewport.width"
      :viewport-h="viewport.height"
    />

    <DebugBadge
      v-if="render.showDebugBadge"
      :theme-id="wallpaper.themeId"
      :width="viewport.width"
      :height="viewport.height"
      :dpr="viewport.dpr"
      :icon-count="icons.visible ? cssIcons.length : null"
      :paused="paused"
      :pause-reason="pauseReason"
    />
  </div>
</template>
