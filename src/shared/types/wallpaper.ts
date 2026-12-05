export type DesktopMode = "raised_24h2" | "classic" | "detached";

export type MonitorId = "primary" | string;

export type WidgetAnchor =
  | "top-left"
  | "center"
  | "top-right"
  | "bottom-left"
  | "bottom-right";

export interface GeneralSettings {
  launchAtStartup: boolean;
  openControlOnLaunch: boolean;
  pauseOnFullscreen: boolean;
  pauseOnMaximized: boolean;
  showDebugBadge: boolean;
  showIconOverlay: boolean;
}

export interface WidgetLayout {
  x: number;
  y: number;
  width: number;
  anchor: WidgetAnchor;
}

export interface WidgetInstance {
  id: string;
  type: string;
  enabled: boolean;
  layout: WidgetLayout;
  avoidIcons: boolean;
  props: Record<string, unknown>;
}

export interface MonitorWallpaperConfig {
  enabled: boolean;
  themeId: string;
  themeOptions: Record<string, unknown>;
  widgets: WidgetInstance[];
}

export interface AppConfig {
  schemaVersion: number;
  general: GeneralSettings;
  monitors: Record<MonitorId, MonitorWallpaperConfig>;
}

export interface WallpaperRenderState {
  monitorId: MonitorId;
  wallpaper: MonitorWallpaperConfig;
  showDebugBadge: boolean;
  showIconOverlay: boolean;
}

export interface HostStatus {
  attached: boolean;
  mode: DesktopMode;
  screenX: number;
  screenY: number;
  screenWidth: number;
  screenHeight: number;
  paused: boolean;
  manualPaused: boolean;
  autoPaused: boolean;
  pauseReason: string;
  iconCount: number;
  iconsVisible: boolean;
  restartCount: number;
  circuitBroken: boolean;
  wallpaperHwnd: string;
  parentHwnd: string;
  configPath: string;
  logPath: string;
  autostartEnabled: boolean;
  error: string | null;
}

export interface PausePayload {
  paused: boolean;
  reason: string;
}

export interface IconsPayload {
  visible: boolean;
  /** 每個圖示為相對於主螢幕左上角的實體像素矩形 [left, top, right, bottom] */
  rects: [number, number, number, number][];
}

export interface CssIconRect {
  x: number;
  y: number;
  w: number;
  h: number;
}
