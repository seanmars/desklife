<script setup lang="ts">
import { onMounted, onUnmounted, ref, watch } from 'vue'

import { createIslandScene, type IslandScene } from './createIslandScene'

const props = withDefaults(defineProps<{ paused?: boolean }>(), { paused: false })

const containerRef = ref<HTMLDivElement | null>(null)
let islandScene: IslandScene | null = null
let resizeObserver: ResizeObserver | null = null

onMounted(() => {
  const container = containerRef.value
  if (!container) return
  islandScene = createIslandScene(container)
  islandScene.resize(container.clientWidth, container.clientHeight)
  islandScene.setPaused(props.paused)
  resizeObserver = new ResizeObserver(([entry]) => {
    if (entry) islandScene?.resize(entry.contentRect.width, entry.contentRect.height)
  })
  resizeObserver.observe(container)
})

watch(
  () => props.paused,
  (paused) => islandScene?.setPaused(paused),
)

onUnmounted(() => {
  resizeObserver?.disconnect()
  islandScene?.dispose()
  islandScene = null
})
</script>

<template>
  <div ref="containerRef" class="tropical-island" />
</template>

<style scoped>
.tropical-island {
  position: absolute;
  inset: 0;
  overflow: hidden;
}
</style>
