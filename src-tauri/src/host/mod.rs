pub mod surface;

use crate::config::schema::{AppConfig, PRIMARY_MONITOR_ID};
use crate::config::{load_config_from_path, resolve_config_path, save_config_to_path};
use crate::desktop::attach::{is_attachment_healthy, AttachmentInfo};
use crate::desktop::foreground::detect_foreground_pause;
use crate::desktop::primary_screen_bounds;
use crate::desktop::watchdog::{Watchdog, WatchdogAction};
use crate::desktop::zorder_guard::ZOrderGuard;
use crate::desktop::ScreenBounds;
use crate::host::surface::{TauriWallpaperSurface, WallpaperSurface, WALLPAPER_WINDOW_LABEL};
use crate::logger;
use crate::models::{DesktopMode, HostStatus, IconsPayload, PausePayload, WallpaperRenderState};
use std::path::PathBuf;
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::Mutex;
use tauri::{AppHandle, Emitter};
use tauri_plugin_autostart::ManagerExt;

pub const EVENT_WALLPAPER_STATE: &str = "wallpaper:state";
pub const EVENT_WALLPAPER_PAUSE: &str = "wallpaper:pause";
pub const EVENT_WALLPAPER_ICONS: &str = "wallpaper:icons";
pub const EVENT_HOST_STATUS: &str = "host:status";

struct HostInner {
    surface: Box<dyn WallpaperSurface>,
    z_guard: Option<ZOrderGuard>,
    watchdog: Watchdog,
    desired_attached: bool,
    config_path: Option<PathBuf>,
    config: AppConfig,
    autostart_enabled: bool,
    manual_paused: bool,
    auto_pause_reason: Option<String>,
    last_icons: IconsPayload,
    last_error: Option<String>,
}

pub struct WallpaperHostState {
    inner: Mutex<HostInner>,
    explicit_exit: AtomicBool,
}

impl WallpaperHostState {
    pub fn new() -> Self {
        Self {
            inner: Mutex::new(HostInner {
                surface: Box::new(TauriWallpaperSurface::new()),
                z_guard: None,
                watchdog: Watchdog::new(),
                desired_attached: false,
                config_path: None,
                config: AppConfig::default(),
                autostart_enabled: false,
                manual_paused: false,
                auto_pause_reason: None,
                last_icons: IconsPayload::default(),
                last_error: None,
            }),
            explicit_exit: AtomicBool::new(false),
        }
    }

    pub fn init_config(&self, app: &AppHandle) {
        let os_autostart = app.autolaunch().is_enabled().unwrap_or(false);

        match resolve_config_path(app) {
            Ok(path) => {
                let mut loaded = load_config_from_path(&path);
                loaded.general.launch_at_startup = os_autostart;

                let mut inner = self.inner.lock().expect("host mutex poisoned");
                inner.config_path = Some(path.clone());
                inner.config = loaded;
                inner.autostart_enabled = os_autostart;
                logger::info(&format!(
                    "設定檔已載入: {} (autostart={})",
                    path.display(),
                    os_autostart
                ));
            }
            Err(err) => {
                logger::error(&format!("無法解析設定檔路徑: {err}"));
            }
        }
    }

    pub fn is_explicit_exit(&self) -> bool {
        self.explicit_exit.load(Ordering::Acquire)
    }

    pub fn mark_explicit_exit(&self) {
        self.explicit_exit.store(true, Ordering::Release);
    }

    pub fn attach_on_main_thread(&self, app: &AppHandle, manual: bool) -> HostStatus {
        let mut inner = self.inner.lock().expect("host mutex poisoned");
        inner.desired_attached = true;
        if manual {
            inner.watchdog.reset();
        }

        if let Some(mut guard) = inner.z_guard.take() {
            guard.uninstall();
        }

        match inner.surface.attach(app) {
            Ok(info) => {
                logger::info(&format!(
                    "桌布掛載成功: mode={:?} hwnd=0x{:X} parent=0x{:X} bounds={}x{}",
                    info.mode,
                    info.wallpaper_hwnd,
                    info.parent_hwnd,
                    info.bounds.width,
                    info.bounds.height
                ));
                inner.z_guard = Some(ZOrderGuard::install(&info));
                inner.last_error = None;
            }
            Err(err) => {
                logger::error(&format!("桌布掛載失敗: {err}"));
                inner.last_error = Some(err);
            }
        }

        let status = Self::build_status(&inner);
        drop(inner);
        let _ = app.emit(EVENT_HOST_STATUS, &status);
        status
    }

    /// 偵測到螢幕解析度／DPI 縮放變更時，不重開 WebView2 直接原地重算邊界
    pub fn reposition_on_main_thread(&self, app: &AppHandle, new_bounds: ScreenBounds) {
        let mut inner = self.inner.lock().expect("host mutex poisoned");
        match inner.surface.reposition(new_bounds) {
            Ok(info) => {
                logger::info(&format!(
                    "偵測螢幕變更，已重新定位桌布: {}x{} ({}, {})",
                    info.bounds.width, info.bounds.height, info.bounds.x, info.bounds.y
                ));
                let status = Self::build_status(&inner);
                drop(inner);
                let _ = app.emit(EVENT_HOST_STATUS, &status);
            }
            Err(err) => {
                logger::warn(&format!("重新定位桌布失敗，將由 Watchdog 接手重建: {err}"));
            }
        }
    }

    pub fn detach_on_main_thread(&self, app: &AppHandle) -> HostStatus {
        let mut inner = self.inner.lock().expect("host mutex poisoned");
        inner.desired_attached = false;
        inner.auto_pause_reason = None;
        if let Some(mut guard) = inner.z_guard.take() {
            guard.uninstall();
        }
        inner.surface.detach();
        inner.last_error = None;
        logger::info("已解除桌布掛載並觸發系統原桌布重繪");

        let status = Self::build_status(&inner);
        drop(inner);
        let _ = app.emit(EVENT_HOST_STATUS, &status);
        status
    }

    pub fn shutdown_on_main_thread(&self, app: &AppHandle) {
        let mut inner = self.inner.lock().expect("host mutex poisoned");
        inner.desired_attached = false;
        if let Some(mut guard) = inner.z_guard.take() {
            guard.uninstall();
        }
        inner.surface.destroy(app);
        logger::info("DeskLife 優雅退出完成");
    }

    pub fn status(&self) -> HostStatus {
        let inner = self.inner.lock().expect("host mutex poisoned");
        Self::build_status(&inner)
    }

    pub fn config(&self) -> AppConfig {
        let inner = self.inner.lock().expect("host mutex poisoned");
        inner.config.clone()
    }

    pub fn config_dir(&self) -> Option<PathBuf> {
        let inner = self.inner.lock().expect("host mutex poisoned");
        inner
            .config_path
            .as_ref()
            .and_then(|p| p.parent().map(PathBuf::from))
    }

    pub fn last_icons(&self) -> IconsPayload {
        let inner = self.inner.lock().expect("host mutex poisoned");
        inner.last_icons.clone()
    }

    pub fn current_screen_bounds(&self) -> ScreenBounds {
        let inner = self.inner.lock().expect("host mutex poisoned");
        inner
            .surface
            .attachment()
            .map(|a| a.bounds)
            .unwrap_or_else(primary_screen_bounds)
    }

    /// 檢查主螢幕解析度或座標是否與目前掛載矩形不同
    pub fn detect_display_bounds_change(&self) -> Option<ScreenBounds> {
        let inner = self.inner.lock().expect("host mutex poisoned");
        let attached = inner.surface.attachment()?;
        let current = primary_screen_bounds();
        if current.width > 0 && current.height > 0 && current != attached.bounds {
            Some(current)
        } else {
            None
        }
    }

    pub fn set_autostart(&self, app: &AppHandle, enabled: bool) -> Result<HostStatus, String> {
        let manager = app.autolaunch();
        if enabled {
            manager
                .enable()
                .map_err(|e| format!("啟用開機自動啟動失敗: {e}"))?;
        } else {
            manager
                .disable()
                .map_err(|e| format!("停用開機自動啟動失敗: {e}"))?;
        }

        let actual = manager.is_enabled().unwrap_or(enabled);
        let (status, cfg_to_save, path_to_save) = {
            let mut inner = self.inner.lock().expect("host mutex poisoned");
            inner.autostart_enabled = actual;
            inner.config.general.launch_at_startup = actual;
            (
                Self::build_status(&inner),
                inner.config.clone(),
                inner.config_path.clone(),
            )
        };

        if let Some(path) = path_to_save {
            let _ = save_config_to_path(&path, &cfg_to_save);
        }

        logger::info(&format!("開機自動啟動已更新: enabled={actual}"));
        let _ = app.emit(EVENT_HOST_STATUS, &status);
        Ok(status)
    }

    pub fn apply_config(
        &self,
        app: &AppHandle,
        mut next: AppConfig,
        persist: bool,
    ) -> Result<(), String> {
        next.ensure_primary_monitor();

        let (render_state, emit_pause, path_to_save) = {
            let mut inner = self.inner.lock().expect("host mutex poisoned");
            let prev_eff = Self::effective_pause(&inner);

            // 保持 autostart 欄位與系統實際狀態同步
            next.general.launch_at_startup = inner.autostart_enabled;

            if !next.general.pause_on_fullscreen
                && inner.auto_pause_reason.as_deref() == Some("fullscreen")
            {
                inner.auto_pause_reason = None;
            }
            if !next.general.pause_on_maximized
                && inner.auto_pause_reason.as_deref() == Some("maximized")
            {
                inner.auto_pause_reason = None;
            }

            inner.config = next.clone();
            let render_state = Self::build_render_state(&inner.config);
            let new_eff = Self::effective_pause(&inner);
            let emit_pause = if prev_eff != new_eff {
                Some((new_eff, Self::build_status(&inner)))
            } else {
                None
            };
            let path = if persist {
                inner.config_path.clone()
            } else {
                None
            };

            (render_state, emit_pause, path)
        };

        let _ = app.emit_to(WALLPAPER_WINDOW_LABEL, EVENT_WALLPAPER_STATE, &render_state);

        if let Some(((paused, reason), status)) = emit_pause {
            let _ = app.emit_to(
                WALLPAPER_WINDOW_LABEL,
                EVENT_WALLPAPER_PAUSE,
                &PausePayload { paused, reason },
            );
            let _ = app.emit(EVENT_HOST_STATUS, &status);
        }

        if let Some(path) = path_to_save {
            save_config_to_path(&path, &next)?;
        }

        Ok(())
    }

    pub fn reset_config(&self, app: &AppHandle) -> Result<AppConfig, String> {
        let mut default_cfg = AppConfig::default();
        default_cfg.general.launch_at_startup = {
            let inner = self.inner.lock().expect("host mutex poisoned");
            inner.autostart_enabled
        };
        self.apply_config(app, default_cfg.clone(), true)?;
        logger::info("已重設桌布設定為預設值");
        Ok(default_cfg)
    }

    pub fn set_manual_pause(&self, app: &AppHandle, paused: bool) -> HostStatus {
        let (eff_paused, eff_reason, status) = {
            let mut inner = self.inner.lock().expect("host mutex poisoned");
            inner.manual_paused = paused;
            let (ep, er) = Self::effective_pause(&inner);
            (ep, er, Self::build_status(&inner))
        };

        let _ = app.emit_to(
            WALLPAPER_WINDOW_LABEL,
            EVENT_WALLPAPER_PAUSE,
            &PausePayload {
                paused: eff_paused,
                reason: eff_reason,
            },
        );
        let _ = app.emit(EVENT_HOST_STATUS, &status);
        status
    }

    pub fn toggle_manual_pause(&self, app: &AppHandle) -> HostStatus {
        let next = {
            let inner = self.inner.lock().expect("host mutex poisoned");
            !inner.manual_paused
        };
        self.set_manual_pause(app, next)
    }

    pub fn update_icons_if_changed(&self, app: &AppHandle, payload: IconsPayload) {
        let changed_status = {
            let mut inner = self.inner.lock().expect("host mutex poisoned");
            if inner.last_icons == payload {
                return;
            }
            inner.last_icons = payload.clone();
            Self::build_status(&inner)
        };

        let _ = app.emit(EVENT_WALLPAPER_ICONS, &payload);
        let _ = app.emit(EVENT_HOST_STATUS, &changed_status);
    }

    pub fn poll_foreground(&self, app: &AppHandle) {
        let snapshot: Option<(AttachmentInfo, bool, bool)> = {
            let inner = self.inner.lock().expect("host mutex poisoned");
            inner.surface.attachment().map(|info| {
                (
                    info,
                    inner.config.general.pause_on_fullscreen,
                    inner.config.general.pause_on_maximized,
                )
            })
        };

        let Some((info, on_full, on_max)) = snapshot else {
            return;
        };

        let detected = detect_foreground_pause(info.wallpaper_hwnd, info.bounds, on_full, on_max)
            .map(str::to_string);

        let changed = {
            let mut inner = self.inner.lock().expect("host mutex poisoned");
            if inner.auto_pause_reason == detected {
                return;
            }
            let prev_eff = Self::effective_pause(&inner);
            inner.auto_pause_reason = detected;
            let new_eff = Self::effective_pause(&inner);
            (prev_eff != new_eff, new_eff, Self::build_status(&inner))
        };

        let (pause_changed, (paused, reason), status) = changed;
        if pause_changed {
            let _ = app.emit_to(
                WALLPAPER_WINDOW_LABEL,
                EVENT_WALLPAPER_PAUSE,
                &PausePayload { paused, reason },
            );
        }
        let _ = app.emit(EVENT_HOST_STATUS, &status);
    }

    pub fn poll_watchdog(&self, app: &AppHandle) -> WatchdogAction {
        let (action, broken_status) = {
            let mut inner = self.inner.lock().expect("host mutex poisoned");
            if !inner.desired_attached || self.is_explicit_exit() {
                return WatchdogAction::None;
            }

            let healthy = inner
                .surface
                .attachment()
                .map(|info| is_attachment_healthy(&info))
                .unwrap_or(false);

            let action = inner.watchdog.evaluate(healthy);
            let broken_status = if action == WatchdogAction::CircuitBroken {
                logger::error("Watchdog 觸發熔斷保護（60 秒內異常重建超過 5 次）");
                inner.last_error = Some(
                    "桌面層在 60 秒內異常重建超過 5 次，已觸發熔斷保護；請點選「重新掛載桌布」手動恢復"
                        .to_string(),
                );
                Some(Self::build_status(&inner))
            } else {
                if action == WatchdogAction::RetryNow {
                    logger::warn("偵測到桌面父視窗或桌布視窗失效，開始自動重新掛載");
                }
                None
            };
            (action, broken_status)
        };

        if let Some(status) = broken_status {
            let _ = app.emit(EVENT_HOST_STATUS, &status);
        }

        action
    }

    pub fn push_initial_state_to_wallpaper(&self, app: &AppHandle) {
        let (render_state, (paused, reason), icons) = {
            let inner = self.inner.lock().expect("host mutex poisoned");
            (
                Self::build_render_state(&inner.config),
                Self::effective_pause(&inner),
                inner.last_icons.clone(),
            )
        };
        let _ = app.emit_to(WALLPAPER_WINDOW_LABEL, EVENT_WALLPAPER_STATE, &render_state);
        let _ = app.emit_to(
            WALLPAPER_WINDOW_LABEL,
            EVENT_WALLPAPER_PAUSE,
            &PausePayload { paused, reason },
        );
        let _ = app.emit_to(WALLPAPER_WINDOW_LABEL, EVENT_WALLPAPER_ICONS, &icons);
    }

    fn build_render_state(config: &AppConfig) -> WallpaperRenderState {
        WallpaperRenderState {
            monitor_id: PRIMARY_MONITOR_ID.to_string(),
            wallpaper: config.primary_monitor(),
            show_debug_badge: config.general.show_debug_badge,
            show_icon_overlay: config.general.show_icon_overlay,
        }
    }

    fn effective_pause(inner: &HostInner) -> (bool, String) {
        if inner.manual_paused {
            (true, "manual".to_string())
        } else if let Some(reason) = &inner.auto_pause_reason {
            (true, reason.clone())
        } else {
            (false, String::new())
        }
    }

    fn build_status(inner: &HostInner) -> HostStatus {
        let (paused, pause_reason) = Self::effective_pause(inner);
        let auto_paused = inner.auto_pause_reason.is_some();
        let config_path = inner
            .config_path
            .as_ref()
            .map(|p| p.display().to_string())
            .unwrap_or_default();
        let log_path = logger::log_path_string();

        if let Some(info) = inner.surface.attachment() {
            HostStatus {
                attached: true,
                mode: info.mode,
                screen_x: info.bounds.x,
                screen_y: info.bounds.y,
                screen_width: info.bounds.width,
                screen_height: info.bounds.height,
                paused,
                manual_paused: inner.manual_paused,
                auto_paused,
                pause_reason,
                icon_count: inner.last_icons.rects.len(),
                icons_visible: inner.last_icons.visible,
                restart_count: inner.watchdog.total_restarts(),
                circuit_broken: inner.watchdog.is_circuit_broken(),
                wallpaper_hwnd: format!("0x{:X}", info.wallpaper_hwnd),
                parent_hwnd: format!("0x{:X}", info.parent_hwnd),
                config_path,
                log_path,
                autostart_enabled: inner.autostart_enabled,
                error: inner.last_error.clone(),
            }
        } else {
            let bounds = primary_screen_bounds();
            HostStatus {
                attached: false,
                mode: DesktopMode::Detached,
                screen_x: bounds.x,
                screen_y: bounds.y,
                screen_width: bounds.width,
                screen_height: bounds.height,
                paused,
                manual_paused: inner.manual_paused,
                auto_paused,
                pause_reason,
                icon_count: inner.last_icons.rects.len(),
                icons_visible: inner.last_icons.visible,
                restart_count: inner.watchdog.total_restarts(),
                circuit_broken: inner.watchdog.is_circuit_broken(),
                wallpaper_hwnd: "0x0".to_string(),
                parent_hwnd: "0x0".to_string(),
                config_path,
                log_path,
                autostart_enabled: inner.autostart_enabled,
                error: inner.last_error.clone(),
            }
        }
    }
}
