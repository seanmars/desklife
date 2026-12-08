import { Events } from '@wailsio/runtime'
import { Service } from '@bindings/desklife/internal/host'
import * as HostEvents from '@bindings/events'
import type {
  AppConfig,
  HostStatus,
  IconsPayload,
  PausePayload,
  WallpaperRenderState,
} from '@/shared/types/wallpaper'
import { toAppConfig, toIcons, toRenderState } from './normalize'

type Unsubscribe = () => void

export const getStatus = (): Promise<HostStatus> => Service.Status()
export const getConfig = async (): Promise<AppConfig> => toAppConfig(await Service.Config())
export const getIcons = async (): Promise<IconsPayload> => toIcons(await Service.Icons())
export const previewConfig = (config: AppConfig): Promise<void> => Service.PreviewConfig(config)
export const saveConfig = (config: AppConfig): Promise<void> => Service.SaveConfig(config)
export const resetConfig = async (): Promise<AppConfig> => toAppConfig(await Service.ResetConfig())
export const setAutostart = (enabled: boolean): Promise<HostStatus> => Service.SetAutostart(enabled)
export const setManualPause = (paused: boolean): Promise<HostStatus> =>
  Service.SetManualPause(paused)
export const reattachWallpaper = (): Promise<HostStatus> => Service.Reattach()
export const detachWallpaper = (): Promise<HostStatus> => Service.Detach()
export const openConfigDir = (): Promise<void> => Service.OpenConfigDir()
export const openLogDir = (): Promise<void> => Service.OpenLogDir()
export const notifyWallpaperReady = (): Promise<void> => Service.WallpaperReady()

export const onHostStatus = (handler: (status: HostStatus) => void): Unsubscribe =>
  Events.On(HostEvents.HostStatus, (ev) => handler(ev.data))

export const onWallpaperState = (handler: (state: WallpaperRenderState) => void): Unsubscribe =>
  Events.On(HostEvents.WallpaperState, (ev) => handler(toRenderState(ev.data)))

export const onWallpaperPause = (handler: (payload: PausePayload) => void): Unsubscribe =>
  Events.On(HostEvents.WallpaperPause, (ev) => handler(ev.data))

export const onWallpaperIcons = (handler: (icons: IconsPayload) => void): Unsubscribe =>
  Events.On(HostEvents.WallpaperIcons, (ev) => handler(toIcons(ev.data)))

export function errorMessage(err: unknown): string {
  if (err instanceof Error) return err.message
  return String(err)
}
