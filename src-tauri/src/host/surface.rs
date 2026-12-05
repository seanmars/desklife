use crate::desktop::attach::{
    attach_window_to_desktop, detach_window_from_desktop, reposition_attached_window,
    AttachmentInfo,
};
use crate::desktop::ScreenBounds;
use tauri::{AppHandle, Manager, WebviewUrl, WebviewWindow, WebviewWindowBuilder};

pub const WALLPAPER_WINDOW_LABEL: &str = "wallpaper";

/// 桌布宿主抽象層：Phase 0 採用方案 A (Tauri WebviewWindow)，
/// 未來若有 Win11 24H2+ 相容性需求可直接抽換為方案 B (原生 Win32 + webview2-com)。
pub trait WallpaperSurface: Send {
    fn attach(&mut self, app: &AppHandle) -> Result<AttachmentInfo, String>;
    fn reposition(&mut self, new_bounds: ScreenBounds) -> Result<AttachmentInfo, String>;
    fn detach(&mut self);
    fn destroy(&mut self, app: &AppHandle);
    fn attachment(&self) -> Option<AttachmentInfo>;
}

pub struct TauriWallpaperSurface {
    attachment: Option<AttachmentInfo>,
}

impl TauriWallpaperSurface {
    pub fn new() -> Self {
        Self { attachment: None }
    }

    fn get_or_create_window(&self, app: &AppHandle) -> Result<WebviewWindow, String> {
        if let Some(existing) = app.get_webview_window(WALLPAPER_WINDOW_LABEL) {
            #[cfg(windows)]
            let alive = existing
                .hwnd()
                .map(|h| unsafe {
                    windows::Win32::UI::WindowsAndMessaging::IsWindow(
                        windows::Win32::Foundation::HWND(h.0),
                    )
                    .as_bool()
                })
                .unwrap_or(false);
            #[cfg(not(windows))]
            let alive = true;

            if alive {
                return Ok(existing);
            }
            let _ = existing.destroy();
        }

        // 先以小尺寸 + 隱藏建立，待 SetWindowPos 套用主螢幕實體像素尺寸時
        // 必然觸發 WM_SIZE，確保 WebView2 Controller 邊界精準同步。
        WebviewWindowBuilder::new(
            app,
            WALLPAPER_WINDOW_LABEL,
            WebviewUrl::App("wallpaper.html".into()),
        )
        .title("DeskLife Wallpaper")
        .decorations(false)
        .skip_taskbar(true)
        .resizable(false)
        .shadow(false)
        .focused(false)
        .visible(false)
        .disable_drag_drop_handler()
        .zoom_hotkeys_enabled(false)
        .inner_size(120.0, 120.0)
        .build()
        .map_err(|e| format!("建立桌布視窗失敗: {e}"))
    }
}

impl WallpaperSurface for TauriWallpaperSurface {
    fn attach(&mut self, app: &AppHandle) -> Result<AttachmentInfo, String> {
        if let Some(prev) = self.attachment.take() {
            detach_window_from_desktop(&prev);
        }

        let window = self.get_or_create_window(app)?;
        #[cfg(windows)]
        let hwnd_raw = {
            let hwnd = window
                .hwnd()
                .map_err(|e| format!("取得桌布視窗 HWND 失敗: {e}"))?;
            hwnd.0 as isize
        };
        #[cfg(not(windows))]
        let hwnd_raw = 0isize;

        let info = attach_window_to_desktop(hwnd_raw)?;
        self.attachment = Some(info);
        Ok(info)
    }

    fn reposition(&mut self, new_bounds: ScreenBounds) -> Result<AttachmentInfo, String> {
        let Some(info) = self.attachment.as_mut() else {
            return Err("桌布尚未掛載".to_string());
        };
        reposition_attached_window(info, new_bounds)?;
        Ok(*info)
    }

    fn detach(&mut self) {
        if let Some(info) = self.attachment.take() {
            detach_window_from_desktop(&info);
        }
    }

    fn destroy(&mut self, app: &AppHandle) {
        self.detach();
        if let Some(window) = app.get_webview_window(WALLPAPER_WINDOW_LABEL) {
            let _ = window.destroy();
        }
    }

    fn attachment(&self) -> Option<AttachmentInfo> {
        self.attachment
    }
}
