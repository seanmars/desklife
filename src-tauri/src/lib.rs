pub mod commands;
pub mod config;
pub mod desktop;
pub mod host;
pub mod logger;
pub mod models;
pub mod tray;

use crate::desktop::icon_reader::IconReader;
use crate::desktop::watchdog::WatchdogAction;
use crate::desktop::zorder_guard::enforce_global_z_order;
use crate::host::WallpaperHostState;
use crate::tray::{open_or_focus_control_window, CONTROL_WINDOW_LABEL};
use std::thread;
use std::time::Duration;
use tauri::{Manager, RunEvent};
use tauri_plugin_autostart::MacosLauncher;

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    let launched_by_autostart = std::env::args().any(|a| a == "--autostart");

    let app = tauri::Builder::default()
        .plugin(tauri_plugin_single_instance::init(|app, _args, _cwd| {
            open_or_focus_control_window(app);
        }))
        .plugin(tauri_plugin_autostart::init(
            MacosLauncher::LaunchAgent,
            Some(vec!["--autostart"]),
        ))
        .manage(WallpaperHostState::new())
        .invoke_handler(tauri::generate_handler![
            commands::get_host_status,
            commands::get_config,
            commands::get_icons,
            commands::preview_config,
            commands::save_config,
            commands::reset_config,
            commands::set_autostart,
            commands::open_config_dir,
            commands::open_log_dir,
            commands::set_manual_pause,
            commands::reattach_wallpaper,
            commands::detach_wallpaper,
            commands::wallpaper_ready,
        ])
        .setup(move |app| {
            let handle = app.handle();
            logger::init(handle);
            tray::setup_tray(handle)?;

            let state = app.state::<WallpaperHostState>();
            // 1. 載入磁碟設定檔並與系統開機自動啟動狀態同步
            state.init_config(handle);

            // 若由 Windows 開機自動啟動 (--autostart)，或使用者關閉啟動時顯示面板，
            // 直接關閉控制面板視窗，常駐於系統托盤與桌布底層
            if launched_by_autostart || !state.config().general.open_control_on_launch {
                if let Some(main_win) = handle.get_webview_window(CONTROL_WINDOW_LABEL) {
                    let _ = main_win.close();
                }
            }

            // 2. 在主執行緒執行首次桌面掛載並安裝 Z-Order WinEventHook
            let _ = state.attach_on_main_thread(handle, true);

            // 背景執行緒 A (400ms)：Z-Order 兜底守衛 + 跨進程 SysListView32 圖示讀取
            let icon_handle = handle.clone();
            thread::spawn(move || {
                let mut reader = IconReader::new();
                loop {
                    thread::sleep(Duration::from_millis(400));
                    let state = icon_handle.state::<WallpaperHostState>();
                    if state.is_explicit_exit() {
                        break;
                    }
                    enforce_global_z_order();

                    let bounds = state.current_screen_bounds();
                    if let Some(payload) = reader.read(bounds) {
                        state.update_icons_if_changed(&icon_handle, payload);
                    }
                }
                drop(reader);
            });

            // 背景執行緒 B (500ms)：螢幕解析度/DPI 變更自適應 + Watchdog 自癒 + 前景自動暫停
            let watch_handle = handle.clone();
            thread::spawn(move || loop {
                thread::sleep(Duration::from_millis(500));
                let state = watch_handle.state::<WallpaperHostState>();
                if state.is_explicit_exit() {
                    break;
                }

                if state.poll_watchdog(&watch_handle) == WatchdogAction::RetryNow {
                    let h = watch_handle.clone();
                    let _ = watch_handle.run_on_main_thread(move || {
                        let st = h.state::<WallpaperHostState>();
                        if !st.is_explicit_exit() {
                            let _ = st.attach_on_main_thread(&h, false);
                        }
                    });
                } else if let Some(new_bounds) = state.detect_display_bounds_change() {
                    let h = watch_handle.clone();
                    let _ = watch_handle.run_on_main_thread(move || {
                        let st = h.state::<WallpaperHostState>();
                        if !st.is_explicit_exit() {
                            st.reposition_on_main_thread(&h, new_bounds);
                        }
                    });
                }

                state.poll_foreground(&watch_handle);
            });

            Ok(())
        })
        .build(tauri::generate_context!())
        .expect("error while building DeskLife application");

    app.run(|app_handle, event| match event {
        RunEvent::ExitRequested { api, .. } => {
            let state = app_handle.state::<WallpaperHostState>();
            if !state.is_explicit_exit() {
                api.prevent_exit();
            }
        }
        RunEvent::Exit => {
            let state = app_handle.state::<WallpaperHostState>();
            state.mark_explicit_exit();
            state.shutdown_on_main_thread(app_handle);
        }
        _ => {}
    });
}
