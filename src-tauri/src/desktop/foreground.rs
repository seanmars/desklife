use crate::desktop::ScreenBounds;

#[cfg(windows)]
mod imp {
    use super::*;
    use std::ffi::c_void;
    use windows::Win32::Foundation::RECT;
    use windows::Win32::Graphics::Dwm::{DwmGetWindowAttribute, DWMWA_CLOAKED};
    use windows::Win32::UI::WindowsAndMessaging::{
        GetClassNameW, GetForegroundWindow, GetWindowRect, IsWindowVisible, IsZoomed,
    };

    /// 偵測前景視窗是否以全螢幕或最大化遮擋目標螢幕（含 DWMWA_CLOAKED 與外殼視窗過濾）
    pub fn detect_foreground_pause(
        wallpaper_hwnd: isize,
        screen: ScreenBounds,
        pause_on_fullscreen: bool,
        pause_on_maximized: bool,
    ) -> Option<&'static str> {
        if !pause_on_fullscreen && !pause_on_maximized {
            return None;
        }

        unsafe {
            let fg = GetForegroundWindow();
            if fg.is_invalid() || (fg.0 as isize) == wallpaper_hwnd {
                return None;
            }

            if !IsWindowVisible(fg).as_bool() {
                return None;
            }

            // 過濾被 DWM 隱藏 (Cloaked) 的 UWP / 虛擬桌面視窗
            let mut cloaked: i32 = 0;
            let dwm_res = DwmGetWindowAttribute(
                fg,
                DWMWA_CLOAKED,
                &mut cloaked as *mut i32 as *mut c_void,
                std::mem::size_of::<i32>() as u32,
            );
            if dwm_res.is_ok() && cloaked != 0 {
                return None;
            }

            // 排除 Windows 桌面與工作列外殼視窗
            let mut class_buf = [0u16; 64];
            let len = GetClassNameW(fg, &mut class_buf);
            if len > 0 {
                let cls = String::from_utf16_lossy(&class_buf[..len as usize]);
                if matches!(
                    cls.as_str(),
                    "Progman" | "WorkerW" | "Shell_TrayWnd" | "Shell_SecondaryTrayWnd"
                ) {
                    return None;
                }
            }

            let mut wr = RECT::default();
            if GetWindowRect(fg, &mut wr).is_err() {
                return None;
            }

            let screen_right = screen.x + screen.width;
            let screen_bottom = screen.y + screen.height;

            let cx = (wr.left + wr.right) / 2;
            let cy = (wr.top + wr.bottom) / 2;
            let center_in_screen =
                cx >= screen.x && cx < screen_right && cy >= screen.y && cy < screen_bottom;
            if !center_in_screen {
                return None;
            }

            let covers_screen = wr.left <= screen.x
                && wr.top <= screen.y
                && wr.right >= screen_right
                && wr.bottom >= screen_bottom;

            if pause_on_fullscreen && covers_screen {
                return Some("fullscreen");
            }

            if pause_on_maximized && IsZoomed(fg).as_bool() {
                return Some("maximized");
            }

            None
        }
    }
}

#[cfg(windows)]
pub use imp::detect_foreground_pause;

#[cfg(not(windows))]
pub fn detect_foreground_pause(
    _wallpaper_hwnd: isize,
    _screen: ScreenBounds,
    _pause_on_fullscreen: bool,
    _pause_on_maximized: bool,
) -> Option<&'static str> {
    None
}
