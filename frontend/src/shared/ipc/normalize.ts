import type * as config from '@bindings/desklife/internal/config'
import type * as desktop from '@bindings/desklife/internal/desktop'
import type * as host from '@bindings/desklife/internal/host'
import type {
  AppConfig,
  IconRect,
  IconsPayload,
  MonitorWallpaperConfig,
  WallpaperRenderState,
  WidgetAnchor,
  WidgetInstance,
} from '@/shared/types/wallpaper'

const ANCHORS: readonly WidgetAnchor[] = [
  'top-left',
  'center',
  'top-right',
  'bottom-left',
  'bottom-right',
]

export function toAnchor(value: string): WidgetAnchor {
  return ANCHORS.find((a) => a === value) ?? 'center'
}

function toWidget(raw: config.WidgetInstance): WidgetInstance {
  return {
    id: raw.id,
    type: raw.type,
    enabled: raw.enabled,
    layout: { ...raw.layout, anchor: toAnchor(raw.layout.anchor) },
    avoidIcons: raw.avoidIcons,
    props: { ...raw.props },
  }
}

export function toMonitor(raw: config.MonitorWallpaperConfig): MonitorWallpaperConfig {
  return {
    enabled: raw.enabled,
    themeId: raw.themeId,
    themeOptions: { ...raw.themeOptions },
    widgets: (raw.widgets ?? []).map(toWidget),
  }
}

export function toAppConfig(raw: config.AppConfig): AppConfig {
  const monitors: Record<string, MonitorWallpaperConfig> = {}
  for (const [id, monitor] of Object.entries(raw.monitors ?? {})) {
    if (monitor) monitors[id] = toMonitor(monitor)
  }
  return { schemaVersion: raw.schemaVersion, general: { ...raw.general }, monitors }
}

export function toRenderState(raw: host.WallpaperRenderState): WallpaperRenderState {
  return { ...raw, wallpaper: toMonitor(raw.wallpaper) }
}

function toIconRect(raw: desktop.IconRect): IconRect {
  const [left = 0, top = 0, right = 0, bottom = 0] = raw
  return [left, top, right, bottom]
}

export function toIcons(raw: desktop.Icons): IconsPayload {
  return { visible: raw.visible, rects: (raw.rects ?? []).map(toIconRect) }
}

export function emptyIcons(): IconsPayload {
  return { visible: false, rects: [] }
}
