pub mod schema;

use crate::config::schema::AppConfig;
use std::fs;
use std::path::{Path, PathBuf};
use tauri::{AppHandle, Manager};

pub const CONFIG_FILE_NAME: &str = "config.json";

pub fn resolve_config_path(app: &AppHandle) -> Result<PathBuf, String> {
    let dir = app
        .path()
        .app_config_dir()
        .map_err(|e| format!("無法取得設定目錄: {e}"))?;
    Ok(dir.join(CONFIG_FILE_NAME))
}

pub fn load_config_from_path(path: &Path) -> AppConfig {
    let Ok(raw) = fs::read_to_string(path) else {
        return AppConfig::default();
    };

    match serde_json::from_str::<AppConfig>(&raw) {
        Ok(mut cfg) => {
            cfg.ensure_primary_monitor();
            cfg
        }
        Err(err) => {
            eprintln!("[DeskLife] 設定檔解析失敗，回退預設值: {err}");
            AppConfig::default()
        }
    }
}

/// 原子寫入設定檔：先寫入暫存檔，再 rename 覆蓋正式設定檔，避免異常中斷造成檔案毀損
pub fn save_config_to_path(path: &Path, config: &AppConfig) -> Result<(), String> {
    if let Some(parent) = path.parent() {
        fs::create_dir_all(parent).map_err(|e| format!("建立設定目錄失敗: {e}"))?;
    }

    let payload = serde_json::to_string_pretty(config)
        .map_err(|e| format!("序列化設定檔失敗: {e}"))?;

    let tmp_path = path.with_extension("json.tmp");
    fs::write(&tmp_path, payload).map_err(|e| format!("寫入暫存設定檔失敗: {e}"))?;

    // Windows 上 rename 覆蓋既有檔在標準庫有時會受限，先嘗試 rename，失敗則移除目標後再 rename
    if fs::rename(&tmp_path, path).is_err() {
        if path.exists() {
            let _ = fs::remove_file(path);
        }
        fs::rename(&tmp_path, path).map_err(|e| format!("原子替換設定檔失敗: {e}"))?;
    }

    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn atomic_save_and_load_roundtrip() {
        let dir = std::env::temp_dir().join(format!(
            "desklife_cfg_test_{}",
            std::process::id()
        ));
        let path = dir.join("config.json");

        let mut cfg = AppConfig::default();
        cfg.general.show_debug_badge = true;
        cfg.monitors.get_mut("primary").unwrap().theme_id = "particles".to_string();

        save_config_to_path(&path, &cfg).expect("save failed");
        let loaded = load_config_from_path(&path);
        assert!(loaded.general.show_debug_badge);
        assert_eq!(loaded.primary_monitor().theme_id, "particles");

        let _ = fs::remove_dir_all(&dir);
    }
}
