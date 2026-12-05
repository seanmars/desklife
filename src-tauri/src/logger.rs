use std::fs::{self, OpenOptions};
use std::io::Write;
use std::path::PathBuf;
use std::sync::OnceLock;
use std::time::{SystemTime, UNIX_EPOCH};
use tauri::{AppHandle, Manager};

const LOG_FILE_NAME: &str = "desklife.log";
const MAX_LOG_BYTES: u64 = 2 * 1024 * 1024; // 2 MB 簡易輪替上限

static LOG_PATH: OnceLock<PathBuf> = OnceLock::new();

pub fn init(app: &AppHandle) -> Option<PathBuf> {
    let dir = app.path().app_log_dir().ok()?;
    let _ = fs::create_dir_all(&dir);
    let path = dir.join(LOG_FILE_NAME);

    // 超過上限時備份為 .old 避免無限制膨脹
    if let Ok(meta) = fs::metadata(&path) {
        if meta.len() > MAX_LOG_BYTES {
            let backup = dir.join("desklife.log.old");
            let _ = fs::remove_file(&backup);
            let _ = fs::rename(&path, &backup);
        }
    }

    let _ = LOG_PATH.set(path.clone());
    info("DeskLife logger initialized");
    Some(path)
}

pub fn log_path_string() -> String {
    LOG_PATH
        .get()
        .map(|p| p.display().to_string())
        .unwrap_or_default()
}

pub fn info(msg: &str) {
    write_line("INFO", msg);
}

pub fn warn(msg: &str) {
    write_line("WARN", msg);
}

pub fn error(msg: &str) {
    write_line("ERROR", msg);
}

fn write_line(level: &str, msg: &str) {
    let secs = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| d.as_secs())
        .unwrap_or(0);
    let line = format!("[{secs}] [{level}] {msg}");

    #[cfg(debug_assertions)]
    eprintln!("[DeskLife] {line}");

    if let Some(path) = LOG_PATH.get() {
        if let Ok(mut file) = OpenOptions::new().create(true).append(true).open(path) {
            let _ = writeln!(file, "{line}");
        }
    }
}
