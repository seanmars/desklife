import { invoke } from "@tauri-apps/api/core";
import { listen, type UnlistenFn } from "@tauri-apps/api/event";
import type {
  AppConfig,
  HostStatus,
  IconsPayload,
  PausePayload,
  WallpaperRenderState,
} from "../types/wallpaper";

export const EVENTS = {
  WALLPAPER_STATE: "wallpaper:state",
  WALLPAPER_PAUSE: "wallpaper:pause",
  WALLPAPER_ICONS: "wallpaper:icons",
  HOST_STATUS: "host:status",
} as const;

export function getHostStatus(): Promise<HostStatus> {
  return invoke<HostStatus>("get_host_status");
}

export function getConfig(): Promise<AppConfig> {
  return invoke<AppConfig>("get_config");
}

export function getIcons(): Promise<IconsPayload> {
  return invoke<IconsPayload>("get_icons");
}

export function previewConfig(config: AppConfig): Promise<void> {
  return invoke<void>("preview_config", { config });
}

export function saveConfig(config: AppConfig): Promise<void> {
  return invoke<void>("save_config", { config });
}

export function resetConfig(): Promise<AppConfig> {
  return invoke<AppConfig>("reset_config");
}

export function setAutostart(enabled: boolean): Promise<HostStatus> {
  return invoke<HostStatus>("set_autostart", { enabled });
}

export function openConfigDir(): Promise<void> {
  return invoke<void>("open_config_dir");
}

export function openLogDir(): Promise<void> {
  return invoke<void>("open_log_dir");
}

export function setManualPause(paused: boolean): Promise<HostStatus> {
  return invoke<HostStatus>("set_manual_pause", { paused });
}

export function reattachWallpaper(): Promise<HostStatus> {
  return invoke<HostStatus>("reattach_wallpaper");
}

export function detachWallpaper(): Promise<HostStatus> {
  return invoke<HostStatus>("detach_wallpaper");
}

export function notifyWallpaperReady(): Promise<void> {
  return invoke<void>("wallpaper_ready");
}

export function onWallpaperState(
  handler: (state: WallpaperRenderState) => void,
): Promise<UnlistenFn> {
  return listen<WallpaperRenderState>(EVENTS.WALLPAPER_STATE, (e) =>
    handler(e.payload),
  );
}

export function onWallpaperPause(
  handler: (payload: PausePayload) => void,
): Promise<UnlistenFn> {
  return listen<PausePayload>(EVENTS.WALLPAPER_PAUSE, (e) =>
    handler(e.payload),
  );
}

export function onWallpaperIcons(
  handler: (payload: IconsPayload) => void,
): Promise<UnlistenFn> {
  return listen<IconsPayload>(EVENTS.WALLPAPER_ICONS, (e) =>
    handler(e.payload),
  );
}

export function onHostStatus(
  handler: (status: HostStatus) => void,
): Promise<UnlistenFn> {
  return listen<HostStatus>(EVENTS.HOST_STATUS, (e) => handler(e.payload));
}
