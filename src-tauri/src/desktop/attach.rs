use crate::desktop::{primary_screen_bounds, ScreenBounds};
use crate::models::DesktopMode;

#[derive(Debug, Clone, Copy)]
pub struct AttachmentInfo {
    pub mode: DesktopMode,
    pub wallpaper_hwnd: isize,
    pub parent_hwnd: isize,
    pub z_anchor: isize,
    pub bounds: ScreenBounds,
}

#[cfg(windows)]
mod imp {
    use super::*;
    use std::ffi::c_void;
    use std::thread;
    use std::time::Duration;
    use windows::core::{w, PCWSTR};
    use windows::Win32::Foundation::{BOOL, COLORREF, HWND, LPARAM, POINT, WPARAM};
    use windows::Win32::Graphics::Gdi::{
        RedrawWindow, ScreenToClient, RDW_ALLCHILDREN, RDW_ERASE, RDW_INVALIDATE, RDW_UPDATENOW,
    };
    use windows::Win32::UI::WindowsAndMessaging::{
        EnumWindows, FindWindowExW, FindWindowW, GetAncestor, GetWindow, GetWindowLongW, IsWindow,
        SendMessageTimeoutW, SetLayeredWindowAttributes, SetParent, SetWindowLongW, SetWindowPos,
        ShowWindow, GA_PARENT, GWL_EXSTYLE, GWL_STYLE, GW_HWNDNEXT, HWND_BOTTOM, LWA_ALPHA,
        SMTO_NORMAL, SWP_FRAMECHANGED, SWP_NOACTIVATE, SWP_NOMOVE, SWP_NOSIZE, SWP_SHOWWINDOW,
        SW_HIDE, WS_CAPTION, WS_CHILD, WS_EX_APPWINDOW, WS_EX_LAYERED, WS_EX_NOACTIVATE,
        WS_EX_TOOLWINDOW, WS_MAXIMIZEBOX, WS_MINIMIZEBOX, WS_POPUP, WS_SYSMENU, WS_THICKFRAME,
        WS_VISIBLE,
    };

    #[inline]
    pub fn hwnd_from_isize(raw: isize) -> HWND {
        HWND(raw as *mut c_void)
    }

    #[inline]
    pub fn hwnd_to_isize(hwnd: HWND) -> isize {
        hwnd.0 as isize
    }

    /// 請檔案總管生成桌布層（只發一次 wParam=0xD, lParam=1；不可再發 0xD, 0）
    fn request_worker_w<F: Fn() -> bool>(progman: HWND, ready: F) {
        unsafe {
            let mut result: usize = 0;
            let _ = SendMessageTimeoutW(
                progman,
                0x052C,
                WPARAM(0xD),
                LPARAM(1),
                SMTO_NORMAL,
                1000,
                Some(&mut result),
            );
        }

        for _ in 0..20 {
            if ready() {
                break;
            }
            thread::sleep(Duration::from_millis(100));
        }
    }

    /// 尋找經典結構（Win10 / Win11 23H2）中緊跟在含 SHELLDLL_DefView 視窗後的 WorkerW
    fn find_classic_worker() -> HWND {
        unsafe extern "system" fn enum_proc(hwnd: HWND, lparam: LPARAM) -> BOOL {
            let found_def = FindWindowExW(
                hwnd,
                HWND::default(),
                w!("SHELLDLL_DefView"),
                PCWSTR::null(),
            );
            if let Ok(def) = found_def {
                if !def.is_invalid() {
                    let slot = &mut *(lparam.0 as *mut isize);
                    *slot = hwnd_to_isize(hwnd);
                    return BOOL(0); // 找到包含圖示層的視窗即停止
                }
            }
            BOOL(1)
        }

        let mut host_raw: isize = 0;
        unsafe {
            let _ = EnumWindows(Some(enum_proc), LPARAM(&mut host_raw as *mut isize as isize));
            if host_raw == 0 {
                return HWND::default();
            }
            FindWindowExW(
                HWND::default(),
                hwnd_from_isize(host_raw),
                w!("WorkerW"),
                PCWSTR::null(),
            )
            .unwrap_or_default()
        }
    }

    fn has_progman_worker_w(progman: HWND) -> bool {
        unsafe {
            FindWindowExW(progman, HWND::default(), w!("WorkerW"), PCWSTR::null())
                .map(|h| !h.is_invalid())
                .unwrap_or(false)
        }
    }

    pub fn attach_window_to_desktop(hwnd_raw: isize) -> Result<AttachmentInfo, String> {
        let hwnd = hwnd_from_isize(hwnd_raw);
        if hwnd.is_invalid() {
            return Err("無效的桌布視窗 HWND".to_string());
        }

        let bounds = primary_screen_bounds();
        let progman = unsafe { FindWindowW(w!("Progman"), PCWSTR::null()).unwrap_or_default() };
        if progman.is_invalid() {
            return Err("找不到 Windows 桌面管理器 Progman".to_string());
        }

        let def_view = unsafe {
            FindWindowExW(
                progman,
                HWND::default(),
                w!("SHELLDLL_DefView"),
                PCWSTR::null(),
            )
            .unwrap_or_default()
        };
        let raised = !def_view.is_invalid();

        let (mode, parent_hwnd, insert_after, z_anchor) = if raised {
            // Win11 24H2+ 抬高的桌面：掛載為 Progman 的分層子視窗，位於 SHELLDLL_DefView 正下方
            if !has_progman_worker_w(progman) {
                request_worker_w(progman, || has_progman_worker_w(progman));
            }

            unsafe {
                let ex = GetWindowLongW(hwnd, GWL_EXSTYLE);
                let new_ex = (ex & !(WS_EX_APPWINDOW.0 as i32))
                    | (WS_EX_LAYERED.0 as i32)
                    | (WS_EX_TOOLWINDOW.0 as i32)
                    | (WS_EX_NOACTIVATE.0 as i32);
                SetWindowLongW(hwnd, GWL_EXSTYLE, new_ex);
                SetLayeredWindowAttributes(hwnd, COLORREF(0), 255, LWA_ALPHA)
                    .map_err(|e| format!("SetLayeredWindowAttributes 失敗: {e}"))?;
            }

            (DesktopMode::Raised24h2, progman, def_view, def_view)
        } else {
            // Win10 / Win11 23H2 經典結構：掛載進頂層桌布 WorkerW
            let mut worker = find_classic_worker();
            if worker.is_invalid() {
                request_worker_w(progman, || !find_classic_worker().is_invalid());
                worker = find_classic_worker();
            }
            if worker.is_invalid() {
                return Err("觸發 0x052C 後仍找不到經典桌面 WorkerW".to_string());
            }

            unsafe {
                let ex = GetWindowLongW(hwnd, GWL_EXSTYLE);
                let new_ex = (ex & !(WS_EX_APPWINDOW.0 as i32))
                    | (WS_EX_TOOLWINDOW.0 as i32)
                    | (WS_EX_NOACTIVATE.0 as i32);
                SetWindowLongW(hwnd, GWL_EXSTYLE, new_ex);
            }

            (DesktopMode::Classic, worker, HWND::default(), HWND::default())
        };

        unsafe {
            // 1. 轉換為子視窗樣式並建立父子掛載關係
            let style = GetWindowLongW(hwnd, GWL_STYLE);
            let strip = (WS_POPUP.0
                | WS_CAPTION.0
                | WS_THICKFRAME.0
                | WS_MINIMIZEBOX.0
                | WS_MAXIMIZEBOX.0
                | WS_SYSMENU.0) as i32;
            let new_style = (style & !strip) | (WS_CHILD.0 as i32) | (WS_VISIBLE.0 as i32);
            SetWindowLongW(hwnd, GWL_STYLE, new_style);

            // SetParent 在原視窗沒有父視窗（頂層視窗）時會回傳 NULL，
            // windows-rs 0.58 會將 NULL 包裝成 Err("操作成功完成")，
            // 因此必須以 GetAncestor(GA_PARENT) 驗證實際父視窗是否掛載成功。
            let set_parent_res = SetParent(hwnd, parent_hwnd);
            let actual_parent = GetAncestor(hwnd, GA_PARENT);
            if actual_parent != parent_hwnd {
                let detail = match set_parent_res {
                    Err(e) => e.to_string(),
                    Ok(_) => format!(
                        "實際父視窗 0x{:X} != 預期 0x{:X}",
                        hwnd_to_isize(actual_parent),
                        hwnd_to_isize(parent_hwnd)
                    ),
                };
                return Err(format!("SetParent 失敗: {detail}"));
            }

            // 2. 實體螢幕座標 → 父視窗客戶區座標，並套用尺寸與 Z-Order（不搶焦點）
            let mut pt = POINT {
                x: bounds.x,
                y: bounds.y,
            };
            let _ = ScreenToClient(parent_hwnd, &mut pt);

            SetWindowPos(
                hwnd,
                insert_after,
                pt.x,
                pt.y,
                bounds.width,
                bounds.height,
                SWP_NOACTIVATE | SWP_SHOWWINDOW | SWP_FRAMECHANGED,
            )
            .map_err(|e| format!("SetWindowPos 失敗: {e}"))?;
        }

        let info = AttachmentInfo {
            mode,
            wallpaper_hwnd: hwnd_raw,
            parent_hwnd: hwnd_to_isize(parent_hwnd),
            z_anchor: hwnd_to_isize(z_anchor),
            bounds,
        };

        ensure_z_order(&info);
        Ok(info)
    }

    pub fn ensure_z_order(info: &AttachmentInfo) {
        if info.mode != DesktopMode::Raised24h2 {
            return;
        }
        let hwnd = hwnd_from_isize(info.wallpaper_hwnd);
        let parent = hwnd_from_isize(info.parent_hwnd);
        let z_anchor = hwnd_from_isize(info.z_anchor);

        unsafe {
            if z_anchor.is_invalid()
                || !IsWindow(z_anchor).as_bool()
                || hwnd.is_invalid()
                || !IsWindow(hwnd).as_bool()
            {
                return;
            }

            // 1. 確保 SHELLDLL_DefView 的下一個兄弟視窗 (GW_HWNDNEXT) 仍是桌布視窗
            let next = GetWindow(z_anchor, GW_HWNDNEXT).unwrap_or_default();
            if next != hwnd {
                let _ = SetWindowPos(
                    hwnd,
                    z_anchor,
                    0,
                    0,
                    0,
                    0,
                    SWP_NOMOVE | SWP_NOSIZE | SWP_NOACTIVATE,
                );
            }

            // 2. 將 Progman 下所有系統 WorkerW 推到最底層 (HWND_BOTTOM)
            let mut worker =
                FindWindowExW(parent, HWND::default(), w!("WorkerW"), PCWSTR::null())
                    .unwrap_or_default();
            while !worker.is_invalid() {
                let after = GetWindow(worker, GW_HWNDNEXT).unwrap_or_default();
                if !after.is_invalid() {
                    let _ = SetWindowPos(
                        worker,
                        HWND_BOTTOM,
                        0,
                        0,
                        0,
                        0,
                        SWP_NOMOVE | SWP_NOSIZE | SWP_NOACTIVATE,
                    );
                }
                worker = FindWindowExW(parent, worker, w!("WorkerW"), PCWSTR::null())
                    .unwrap_or_default();
            }
        }
    }

    pub fn is_attachment_healthy(info: &AttachmentInfo) -> bool {
        let hwnd = hwnd_from_isize(info.wallpaper_hwnd);
        let parent = hwnd_from_isize(info.parent_hwnd);

        unsafe {
            if hwnd.is_invalid()
                || parent.is_invalid()
                || !IsWindow(hwnd).as_bool()
                || !IsWindow(parent).as_bool()
            {
                return false;
            }

            // 檢查父視窗是否仍為當初掛載的對象（Explorer 重啟後會失效或變更）
            let current_parent = GetAncestor(hwnd, GA_PARENT);
            if current_parent != parent {
                return false;
            }

            if info.mode == DesktopMode::Raised24h2 {
                let z_anchor = hwnd_from_isize(info.z_anchor);
                if z_anchor.is_invalid() || !IsWindow(z_anchor).as_bool() {
                    return false;
                }
                let current_progman =
                    FindWindowW(w!("Progman"), PCWSTR::null()).unwrap_or_default();
                if current_progman != parent {
                    return false;
                }
            }

            true
        }
    }

    pub fn reposition_attached_window(
        info: &mut AttachmentInfo,
        new_bounds: ScreenBounds,
    ) -> Result<(), String> {
        let hwnd = hwnd_from_isize(info.wallpaper_hwnd);
        let parent = hwnd_from_isize(info.parent_hwnd);
        let insert_after = if info.mode == DesktopMode::Raised24h2 {
            hwnd_from_isize(info.z_anchor)
        } else {
            HWND::default()
        };

        unsafe {
            if hwnd.is_invalid()
                || parent.is_invalid()
                || !IsWindow(hwnd).as_bool()
                || !IsWindow(parent).as_bool()
            {
                return Err("視窗控制代碼已失效，無法重新定位".to_string());
            }

            let mut pt = POINT {
                x: new_bounds.x,
                y: new_bounds.y,
            };
            let _ = ScreenToClient(parent, &mut pt);

            SetWindowPos(
                hwnd,
                insert_after,
                pt.x,
                pt.y,
                new_bounds.width,
                new_bounds.height,
                SWP_NOACTIVATE | SWP_SHOWWINDOW | SWP_FRAMECHANGED,
            )
            .map_err(|e| format!("SetWindowPos 重新定位失敗: {e}"))?;
        }

        info.bounds = new_bounds;
        ensure_z_order(info);
        Ok(())
    }

    pub fn detach_window_from_desktop(info: &AttachmentInfo) {
        let hwnd = hwnd_from_isize(info.wallpaper_hwnd);
        let parent = hwnd_from_isize(info.parent_hwnd);

        unsafe {
            if !hwnd.is_invalid() && IsWindow(hwnd).as_bool() {
                let _ = ShowWindow(hwnd, SW_HIDE);
                let _ = SetParent(hwnd, HWND::default());
                let style = GetWindowLongW(hwnd, GWL_STYLE);
                let new_style = (style & !(WS_CHILD.0 as i32)) | (WS_POPUP.0 as i32);
                SetWindowLongW(hwnd, GWL_STYLE, new_style);
            }

            if !parent.is_invalid() && IsWindow(parent).as_bool() {
                let _ = RedrawWindow(
                    parent,
                    None,
                    None,
                    RDW_INVALIDATE | RDW_ERASE | RDW_ALLCHILDREN | RDW_UPDATENOW,
                );
            }
        }
    }
}

#[cfg(windows)]
pub use imp::{
    attach_window_to_desktop, detach_window_from_desktop, ensure_z_order, is_attachment_healthy,
    reposition_attached_window,
};

#[cfg(not(windows))]
pub fn attach_window_to_desktop(_hwnd_raw: isize) -> Result<AttachmentInfo, String> {
    Err("桌面嵌入僅支援 Windows 平台".to_string())
}

#[cfg(not(windows))]
pub fn ensure_z_order(_info: &AttachmentInfo) {}

#[cfg(not(windows))]
pub fn is_attachment_healthy(_info: &AttachmentInfo) -> bool {
    true
}

#[cfg(not(windows))]
pub fn reposition_attached_window(
    info: &mut AttachmentInfo,
    new_bounds: ScreenBounds,
) -> Result<(), String> {
    info.bounds = new_bounds;
    Ok(())
}

#[cfg(not(windows))]
pub fn detach_window_from_desktop(_info: &AttachmentInfo) {}
