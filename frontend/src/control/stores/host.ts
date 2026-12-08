import { defineStore } from 'pinia'
import { computed, ref } from 'vue'
import * as ipc from '@/shared/ipc/host'
import { emptyIcons } from '@/shared/ipc/normalize'
import {
  PRIMARY_MONITOR_ID,
  type AppConfig,
  type HostStatus,
  type IconsPayload,
  type MonitorWallpaperConfig,
  type WidgetLayout,
} from '@/shared/types/wallpaper'
import { getThemeDefinition } from '@/themes/registry'
import { createWidgetInstance } from '@/widgets/registry'

export type SaveState = 'idle' | 'saving' | 'saved'

const SAVE_DEBOUNCE_MS = 450

export const useHostStore = defineStore('host', () => {
  const status = ref<HostStatus | null>(null)
  const config = ref<AppConfig | null>(null)
  const icons = ref<IconsPayload>(emptyIcons())
  const saveState = ref<SaveState>('idle')
  const message = ref('')
  const busy = ref(false)

  let saveTimer = 0
  const unsubscribers: (() => void)[] = []

  const primary = computed<MonitorWallpaperConfig | null>(
    () => config.value?.monitors[PRIMARY_MONITOR_ID] ?? null,
  )
  const errorText = computed(() => status.value?.error || message.value)

  async function init() {
    try {
      const [st, cfg, ic] = await Promise.all([ipc.getStatus(), ipc.getConfig(), ipc.getIcons()])
      status.value = st
      config.value = cfg
      icons.value = ic
    } catch (err) {
      message.value = ipc.errorMessage(err)
    }
    unsubscribers.push(
      ipc.onHostStatus((next) => (status.value = next)),
      ipc.onWallpaperIcons((next) => (icons.value = next)),
    )
  }

  function dispose() {
    window.clearTimeout(saveTimer)
    unsubscribers.splice(0).forEach((off) => off())
  }

  async function persistNow() {
    if (!config.value) return
    window.clearTimeout(saveTimer)
    saveState.value = 'saving'
    try {
      await ipc.saveConfig(config.value)
      saveState.value = 'saved'
    } catch (err) {
      message.value = ipc.errorMessage(err)
      saveState.value = 'idle'
    }
  }

  /** Pushes a live preview to the wallpaper and schedules (or forces) a save. */
  async function commit(saveImmediately = false) {
    if (!config.value) return
    try {
      await ipc.previewConfig(config.value)
    } catch (err) {
      message.value = ipc.errorMessage(err)
      return
    }
    if (saveImmediately) {
      await persistNow()
      return
    }
    window.clearTimeout(saveTimer)
    saveState.value = 'saving'
    saveTimer = window.setTimeout(() => void persistNow(), SAVE_DEBOUNCE_MS)
  }

  function selectTheme(themeId: string) {
    if (!primary.value) return
    const def = getThemeDefinition(themeId)
    primary.value.themeId = def.id
    primary.value.themeOptions = { ...def.defaultOptions }
    void commit(true)
  }

  function updateThemeOption(key: string, value: unknown) {
    if (!primary.value) return
    primary.value.themeOptions[key] = value
    void commit()
  }

  function addWidget(type: string): string | null {
    if (!primary.value) return null
    const widget = createWidgetInstance(type)
    primary.value.widgets.push(widget)
    void commit(true)
    return widget.id
  }

  function removeWidget(id: string) {
    if (!primary.value) return
    primary.value.widgets = primary.value.widgets.filter((w) => w.id !== id)
    void commit(true)
  }

  function findWidget(id: string) {
    return primary.value?.widgets.find((w) => w.id === id)
  }

  function updateWidget(
    id: string,
    patch: { enabled?: boolean; avoidIcons?: boolean },
    save = true,
  ) {
    const widget = findWidget(id)
    if (!widget) return
    Object.assign(widget, patch)
    void commit(save)
  }

  function updateWidgetLayout(id: string, patch: Partial<WidgetLayout>, save = false) {
    const widget = findWidget(id)
    if (!widget) return
    Object.assign(widget.layout, patch)
    void commit(save)
  }

  function updateWidgetProp(id: string, key: string, value: unknown) {
    const widget = findWidget(id)
    if (!widget) return
    widget.props[key] = value
    void commit()
  }

  function updateGeneral(patch: Partial<AppConfig['general']>) {
    if (!config.value) return
    Object.assign(config.value.general, patch)
    void commit(true)
  }

  async function runHostAction(action: () => Promise<HostStatus>) {
    busy.value = true
    message.value = ''
    try {
      status.value = await action()
    } catch (err) {
      message.value = ipc.errorMessage(err)
    } finally {
      busy.value = false
    }
  }

  const reattach = () => runHostAction(ipc.reattachWallpaper)
  const detach = () => runHostAction(ipc.detachWallpaper)
  const toggleManualPause = () =>
    runHostAction(() => ipc.setManualPause(!(status.value?.manualPaused ?? false)))

  async function setAutostart(enabled: boolean) {
    await runHostAction(() => ipc.setAutostart(enabled))
    if (config.value && status.value) {
      config.value.general.launchAtStartup = status.value.autostartEnabled
    }
  }

  async function resetConfig() {
    busy.value = true
    message.value = ''
    try {
      config.value = await ipc.resetConfig()
      saveState.value = 'saved'
    } catch (err) {
      message.value = ipc.errorMessage(err)
    } finally {
      busy.value = false
    }
  }

  async function openFolder(open: () => Promise<void>) {
    try {
      await open()
    } catch (err) {
      message.value = ipc.errorMessage(err)
    }
  }

  return {
    status,
    config,
    icons,
    saveState,
    busy,
    primary,
    errorText,
    init,
    dispose,
    persistNow,
    selectTheme,
    updateThemeOption,
    addWidget,
    removeWidget,
    updateWidget,
    updateWidgetLayout,
    updateWidgetProp,
    updateGeneral,
    reattach,
    detach,
    toggleManualPause,
    setAutostart,
    resetConfig,
    openConfigDir: () => openFolder(ipc.openConfigDir),
    openLogDir: () => openFolder(ipc.openLogDir),
  }
})
