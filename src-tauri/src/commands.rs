use crate::config::schema::AppConfig;
use crate::host::WallpaperHostState;
use crate::models::{HostStatus, IconsPayload};
use std::process::Command;
use std::sync::mpsc;
use tauri::{AppHandle, Manager, State};

#[tauri::command]
pub fn get_host_status(state: State<'_, WallpaperHostState>) -> HostStatus {
    state.status()
}

#[tauri::command]
pub fn get_config(state: State<'_, WallpaperHostState>) -> AppConfig {
    state.config()
}

#[tauri::command]
pub fn get_icons(state: State<'_, WallpaperHostState>) -> IconsPayload {
    state.last_icons()
}

#[tauri::command]
pub fn preview_config(
    app: AppHandle,
    state: State<'_, WallpaperHostState>,
    config: AppConfig,
) -> Result<(), String> {
    state.apply_config(&app, config, false)
}

#[tauri::command]
pub fn save_config(
    app: AppHandle,
    state: State<'_, WallpaperHostState>,
    config: AppConfig,
) -> Result<(), String> {
    state.apply_config(&app, config, true)
}

#[tauri::command]
pub fn reset_config(
    app: AppHandle,
    state: State<'_, WallpaperHostState>,
) -> Result<AppConfig, String> {
    state.reset_config(&app)
}

#[tauri::command]
pub fn set_autostart(
    app: AppHandle,
    state: State<'_, WallpaperHostState>,
    enabled: bool,
) -> Result<HostStatus, String> {
    state.set_autostart(&app, enabled)
}

#[tauri::command]
pub fn open_config_dir(state: State<'_, WallpaperHostState>) -> Result<(), String> {
    let dir = state
        .config_dir()
        .ok_or_else(|| "找不到設定檔資料夾".to_string())?;
    let _ = std::fs::create_dir_all(&dir);
    #[cfg(windows)]
    {
        Command::new("explorer")
            .arg(&dir)
            .spawn()
            .map_err(|e| format!("開啟資料夾失敗: {e}"))?;
    }
    Ok(())
}

#[tauri::command]
pub fn open_log_dir(app: AppHandle) -> Result<(), String> {
    let dir = app
        .path()
        .app_log_dir()
        .map_err(|e| format!("找不到日誌資料夾: {e}"))?;
    let _ = std::fs::create_dir_all(&dir);
    #[cfg(windows)]
    {
        Command::new("explorer")
            .arg(&dir)
            .spawn()
            .map_err(|e| format!("開啟日誌資料夾失敗: {e}"))?;
    }
    Ok(())
}

#[tauri::command]
pub fn set_manual_pause(
    app: AppHandle,
    state: State<'_, WallpaperHostState>,
    paused: bool,
) -> HostStatus {
    state.set_manual_pause(&app, paused)
}

#[tauri::command]
pub fn wallpaper_ready(app: AppHandle, state: State<'_, WallpaperHostState>) {
    state.push_initial_state_to_wallpaper(&app);
}

#[tauri::command]
pub fn reattach_wallpaper(app: AppHandle) -> Result<HostStatus, String> {
    let (tx, rx) = mpsc::channel();
    let handle = app.clone();
    app.run_on_main_thread(move || {
        let state = handle.state::<WallpaperHostState>();
        let status = state.attach_on_main_thread(&handle, true);
        let _ = tx.send(status);
    })
    .map_err(|e| format!("排程主執行緒掛載失敗: {e}"))?;

    rx.recv()
        .map_err(|e| format!("等待主執行緒掛載結果失敗: {e}"))
}

#[tauri::command]
pub fn detach_wallpaper(app: AppHandle) -> Result<HostStatus, String> {
    let (tx, rx) = mpsc::channel();
    let handle = app.clone();
    app.run_on_main_thread(move || {
        let state = handle.state::<WallpaperHostState>();
        let status = state.detach_on_main_thread(&handle);
        let _ = tx.send(status);
    })
    .map_err(|e| format!("排程主執行緒還原失敗: {e}"))?;

    rx.recv()
        .map_err(|e| format!("等待主執行緒還原結果失敗: {e}"))
}
