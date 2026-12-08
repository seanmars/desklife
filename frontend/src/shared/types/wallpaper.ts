import type { GeneralSettings } from '@bindings/desklife/internal/config'

export type { GeneralSettings }
export type { HostStatus, PausePayload } from '@bindings/desklife/internal/host'
export { Mode, PauseReason } from '@bindings/desklife/internal/desktop'

export const PRIMARY_MONITOR_ID = 'primary'

export type WidgetAnchor = 'top-left' | 'center' | 'top-right' | 'bottom-left' | 'bottom-right'

export type OptionValues = Record<string, unknown>

export interface WidgetLayout {
  x: number
  y: number
  width: number
  anchor: WidgetAnchor
}

export interface WidgetInstance {
  id: string
  type: string
  enabled: boolean
  layout: WidgetLayout
  avoidIcons: boolean
  props: OptionValues
}

export interface MonitorWallpaperConfig {
  enabled: boolean
  themeId: string
  themeOptions: OptionValues
  widgets: WidgetInstance[]
}

export interface AppConfig {
  schemaVersion: number
  general: GeneralSettings
  monitors: Record<string, MonitorWallpaperConfig>
}

export interface WallpaperRenderState {
  monitorId: string
  wallpaper: MonitorWallpaperConfig
  showDebugBadge: boolean
  showIconOverlay: boolean
}

/** Physical-pixel rect relative to the primary screen: [left, top, right, bottom]. */
export type IconRect = [number, number, number, number]

export interface IconsPayload {
  visible: boolean
  rects: IconRect[]
}

export interface CssRect {
  x: number
  y: number
  w: number
  h: number
}
