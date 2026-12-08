import { onMounted, onUnmounted, ref } from 'vue'
import {
  notifyWallpaperReady,
  onWallpaperIcons,
  onWallpaperPause,
  onWallpaperState,
} from '@/shared/ipc/host'
import { emptyIcons } from '@/shared/ipc/normalize'
import type { WallpaperRenderState } from '@/shared/types/wallpaper'
import { getThemeDefinition } from '@/themes/registry'

function initialRenderState(): WallpaperRenderState {
  const theme = getThemeDefinition('aurora')
  return {
    monitorId: 'primary',
    wallpaper: {
      enabled: true,
      themeId: theme.id,
      themeOptions: { ...theme.defaultOptions },
      widgets: [],
    },
    showDebugBadge: false,
    showIconOverlay: false,
  }
}

/** Subscribes to host events, then tells the host it can push the initial state. */
export function useWallpaperBridge() {
  const render = ref(initialRenderState())
  const paused = ref(false)
  const pauseReason = ref('')
  const icons = ref(emptyIcons())
  const unsubscribers: (() => void)[] = []

  onMounted(() => {
    unsubscribers.push(
      onWallpaperState((state) => (render.value = state)),
      onWallpaperPause((payload) => {
        paused.value = payload.paused
        pauseReason.value = payload.reason
      }),
      onWallpaperIcons((payload) => (icons.value = payload)),
    )
    void notifyWallpaperReady()
  })

  onUnmounted(() => unsubscribers.forEach((off) => off()))

  return { render, paused, pauseReason, icons }
}
