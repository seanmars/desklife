use crate::desktop::attach::{ensure_z_order, AttachmentInfo};
use crate::models::DesktopMode;

#[cfg(windows)]
mod imp {
    use super::*;
    use std::ffi::c_void;
    use std::sync::atomic::{AtomicBool, AtomicIsize, Ordering};
    use windows::Win32::Foundation::{HMODULE, HWND};
    use windows::Win32::UI::Accessibility::{SetWinEventHook, UnhookWinEvent, HWINEVENTHOOK};
    use windows::Win32::UI::WindowsAndMessaging::{
        GetWindowThreadProcessId, WINEVENT_OUTOFCONTEXT,
    };

    const EVENT_OBJECT_CREATE: u32 = 0x8000;
    const EVENT_OBJECT_REORDER: u32 = 0x8004;

    static GUARD_ACTIVE: AtomicBool = AtomicBool::new(false);
    static GUARD_WALLPAPER_HWND: AtomicIsize = AtomicIsize::new(0);
    static GUARD_PARENT_HWND: AtomicIsize = AtomicIsize::new(0);
    static GUARD_Z_ANCHOR: AtomicIsize = AtomicIsize::new(0);

    unsafe extern "system" fn win_event_proc(
        _hook: HWINEVENTHOOK,
        _event: u32,
        _hwnd: HWND,
        id_object: i32,
        _id_child: i32,
        _event_thread: u32,
        _event_time: u32,
    ) {
        if id_object == 0 && GUARD_ACTIVE.load(Ordering::Acquire) {
            enforce_global_z_order();
        }
    }

    pub fn enforce_global_z_order() {
        if !GUARD_ACTIVE.load(Ordering::Acquire) {
            return;
        }
        let info = AttachmentInfo {
            mode: DesktopMode::Raised24h2,
            wallpaper_hwnd: GUARD_WALLPAPER_HWND.load(Ordering::Acquire),
            parent_hwnd: GUARD_PARENT_HWND.load(Ordering::Acquire),
            z_anchor: GUARD_Z_ANCHOR.load(Ordering::Acquire),
            bounds: Default::default(),
        };
        ensure_z_order(&info);
    }

    pub struct ZOrderGuard {
        hook_raw: isize,
    }

    impl ZOrderGuard {
        /// 必須在擁有 Win32 訊息迴圈的主執行緒上呼叫
        pub fn install(info: &AttachmentInfo) -> Self {
            if info.mode != DesktopMode::Raised24h2 {
                return Self { hook_raw: 0 };
            }

            GUARD_WALLPAPER_HWND.store(info.wallpaper_hwnd, Ordering::Release);
            GUARD_PARENT_HWND.store(info.parent_hwnd, Ordering::Release);
            GUARD_Z_ANCHOR.store(info.z_anchor, Ordering::Release);
            GUARD_ACTIVE.store(true, Ordering::Release);

            let parent = HWND(info.parent_hwnd as *mut c_void);
            let mut pid: u32 = 0;
            unsafe {
                GetWindowThreadProcessId(parent, Some(&mut pid));
            }

            let hook = if pid != 0 {
                unsafe {
                    SetWinEventHook(
                        EVENT_OBJECT_CREATE,
                        EVENT_OBJECT_REORDER,
                        HMODULE::default(),
                        Some(win_event_proc),
                        pid,
                        0,
                        WINEVENT_OUTOFCONTEXT,
                    )
                }
            } else {
                HWINEVENTHOOK::default()
            };

            Self {
                hook_raw: hook.0 as isize,
            }
        }

        pub fn uninstall(&mut self) {
            GUARD_ACTIVE.store(false, Ordering::Release);
            if self.hook_raw != 0 {
                unsafe {
                    let _ = UnhookWinEvent(HWINEVENTHOOK(self.hook_raw as *mut c_void));
                }
                self.hook_raw = 0;
            }
        }
    }

    impl Drop for ZOrderGuard {
        fn drop(&mut self) {
            self.uninstall();
        }
    }
}

#[cfg(windows)]
pub use imp::{enforce_global_z_order, ZOrderGuard};

#[cfg(not(windows))]
pub fn enforce_global_z_order() {}

#[cfg(not(windows))]
pub struct ZOrderGuard;

#[cfg(not(windows))]
impl ZOrderGuard {
    pub fn install(_info: &AttachmentInfo) -> Self {
        Self
    }

    pub fn uninstall(&mut self) {}
}
