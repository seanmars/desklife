use crate::desktop::ScreenBounds;
use crate::models::IconsPayload;

#[cfg(windows)]
mod imp {
    use super::*;
    use std::ffi::c_void;
    use windows::core::{w, PCWSTR};
    use windows::Win32::Foundation::{
        CloseHandle, BOOL, HANDLE, HWND, LPARAM, POINT, RECT, WPARAM,
    };
    use windows::Win32::Graphics::Gdi::ClientToScreen;
    use windows::Win32::System::Diagnostics::Debug::{ReadProcessMemory, WriteProcessMemory};
    use windows::Win32::System::Memory::{
        VirtualAllocEx, VirtualFreeEx, MEM_COMMIT, MEM_RELEASE, MEM_RESERVE, PAGE_READWRITE,
    };
    use windows::Win32::System::Threading::{
        OpenProcess, PROCESS_VM_OPERATION, PROCESS_VM_READ, PROCESS_VM_WRITE,
    };
    use windows::Win32::UI::WindowsAndMessaging::{
        EnumWindows, FindWindowExW, FindWindowW, GetWindowThreadProcessId, IsWindow,
        IsWindowVisible, SendMessageW,
    };

    const LVM_GETITEMCOUNT: u32 = 0x1004;
    const LVM_GETITEMRECT: u32 = 0x100E;

    fn find_list_view() -> HWND {
        unsafe {
            let progman = FindWindowW(w!("Progman"), PCWSTR::null()).unwrap_or_default();
            let mut def_view = if !progman.is_invalid() {
                FindWindowExW(
                    progman,
                    HWND::default(),
                    w!("SHELLDLL_DefView"),
                    PCWSTR::null(),
                )
                .unwrap_or_default()
            } else {
                HWND::default()
            };

            if def_view.is_invalid() {
                unsafe extern "system" fn enum_proc(hwnd: HWND, lparam: LPARAM) -> BOOL {
                    if let Ok(d) = FindWindowExW(
                        hwnd,
                        HWND::default(),
                        w!("SHELLDLL_DefView"),
                        PCWSTR::null(),
                    ) {
                        if !d.is_invalid() {
                            let slot = &mut *(lparam.0 as *mut isize);
                            *slot = d.0 as isize;
                            return BOOL(0);
                        }
                    }
                    BOOL(1)
                }

                let mut raw: isize = 0;
                let _ = EnumWindows(Some(enum_proc), LPARAM(&mut raw as *mut isize as isize));
                if raw != 0 {
                    def_view = HWND(raw as *mut c_void);
                }
            }

            if def_view.is_invalid() {
                return HWND::default();
            }

            FindWindowExW(
                def_view,
                HWND::default(),
                w!("SysListView32"),
                PCWSTR::null(),
            )
            .unwrap_or_default()
        }
    }

    pub struct IconReader {
        list_view: HWND,
        proc_handle: HANDLE,
        remote_mem: *mut c_void,
    }

    // IconReader 僅由單一背景輪詢執行緒持有，跨執行緒傳遞所有權安全
    unsafe impl Send for IconReader {}

    impl IconReader {
        pub fn new() -> Self {
            Self {
                list_view: HWND::default(),
                proc_handle: HANDLE::default(),
                remote_mem: std::ptr::null_mut(),
            }
        }

        fn open(&mut self) -> bool {
            self.close();

            let lv = find_list_view();
            if lv.is_invalid() {
                return false;
            }

            let mut pid: u32 = 0;
            unsafe {
                GetWindowThreadProcessId(lv, Some(&mut pid));
            }
            if pid == 0 {
                return false;
            }

            let access = PROCESS_VM_OPERATION | PROCESS_VM_READ | PROCESS_VM_WRITE;
            let proc_handle = match unsafe { OpenProcess(access, false, pid) } {
                Ok(h) if !h.is_invalid() => h,
                _ => return false,
            };

            let remote_mem = unsafe {
                VirtualAllocEx(
                    proc_handle,
                    None,
                    64,
                    MEM_COMMIT | MEM_RESERVE,
                    PAGE_READWRITE,
                )
            };
            if remote_mem.is_null() {
                unsafe {
                    let _ = CloseHandle(proc_handle);
                }
                return false;
            }

            self.list_view = lv;
            self.proc_handle = proc_handle;
            self.remote_mem = remote_mem;
            true
        }

        /// 讀取桌面圖示並轉換為相對於目標螢幕左上角的實體像素矩形
        pub fn read(&mut self, screen: ScreenBounds) -> Option<IconsPayload> {
            unsafe {
                if self.list_view.is_invalid()
                    || self.remote_mem.is_null()
                    || !IsWindow(self.list_view).as_bool()
                {
                    if !self.open() {
                        return None;
                    }
                }

                let visible = IsWindowVisible(self.list_view).as_bool();
                if !visible {
                    return Some(IconsPayload {
                        visible: false,
                        rects: Vec::new(),
                    });
                }

                let count =
                    SendMessageW(self.list_view, LVM_GETITEMCOUNT, WPARAM(0), LPARAM(0)).0;
                if count <= 0 {
                    return Some(IconsPayload {
                        visible: true,
                        rects: Vec::new(),
                    });
                }

                let mut origin = POINT { x: 0, y: 0 };
                let _ = ClientToScreen(self.list_view, &mut origin);

                let count = (count as usize).min(512);
                let mut rects = Vec::with_capacity(count);
                let rect_size = std::mem::size_of::<RECT>();

                for i in 0..count {
                    // Left = 0 (LVIR_BOUNDS)：包含圖示與檔名文字的完整外接矩形
                    let mut r = RECT::default();
                    let mut written: usize = 0;
                    if WriteProcessMemory(
                        self.proc_handle,
                        self.remote_mem,
                        &r as *const RECT as *const c_void,
                        rect_size,
                        Some(&mut written),
                    )
                    .is_err()
                    {
                        self.close();
                        return None;
                    }

                    let _ = SendMessageW(
                        self.list_view,
                        LVM_GETITEMRECT,
                        WPARAM(i),
                        LPARAM(self.remote_mem as isize),
                    );

                    let mut read_bytes: usize = 0;
                    if ReadProcessMemory(
                        self.proc_handle,
                        self.remote_mem,
                        &mut r as *mut RECT as *mut c_void,
                        rect_size,
                        Some(&mut read_bytes),
                    )
                    .is_err()
                    {
                        self.close();
                        return None;
                    }

                    let left = r.left + origin.x - screen.x;
                    let top = r.top + origin.y - screen.y;
                    let right = r.right + origin.x - screen.x;
                    let bottom = r.bottom + origin.y - screen.y;

                    // 過濾掉完全不在目前目標螢幕內的圖示（多螢幕環境）
                    if right > 0 && bottom > 0 && left < screen.width && top < screen.height {
                        rects.push([left, top, right, bottom]);
                    }
                }

                Some(IconsPayload {
                    visible: true,
                    rects,
                })
            }
        }

        pub fn close(&mut self) {
            unsafe {
                if !self.remote_mem.is_null() && !self.proc_handle.is_invalid() {
                    let _ = VirtualFreeEx(self.proc_handle, self.remote_mem, 0, MEM_RELEASE);
                }
                if !self.proc_handle.is_invalid() {
                    let _ = CloseHandle(self.proc_handle);
                }
            }
            self.remote_mem = std::ptr::null_mut();
            self.proc_handle = HANDLE::default();
            self.list_view = HWND::default();
        }
    }

    impl Drop for IconReader {
        fn drop(&mut self) {
            self.close();
        }
    }
}

#[cfg(windows)]
pub use imp::IconReader;

#[cfg(not(windows))]
pub struct IconReader;

#[cfg(not(windows))]
impl IconReader {
    pub fn new() -> Self {
        Self
    }

    pub fn read(&mut self, _screen: ScreenBounds) -> Option<IconsPayload> {
        Some(IconsPayload {
            visible: false,
            rects: Vec::new(),
        })
    }

    pub fn close(&mut self) {}
}
