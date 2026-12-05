use crate::config::schema::MonitorWallpaperConfig;
use serde::{Deserialize, Serialize};

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum DesktopMode {
    #[serde(rename = "raised_24h2")]
    Raised24h2,
    Classic,
    Detached,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct HostStatus {
    pub attached: bool,
    pub mode: DesktopMode,
    pub screen_x: i32,
    pub screen_y: i32,
    pub screen_width: i32,
    pub screen_height: i32,
    pub paused: bool,
    pub manual_paused: bool,
    pub auto_paused: bool,
    pub pause_reason: String,
    pub icon_count: usize,
    pub icons_visible: bool,
    pub restart_count: u32,
    pub circuit_broken: bool,
    pub wallpaper_hwnd: String,
    pub parent_hwnd: String,
    pub config_path: String,
    pub log_path: String,
    pub autostart_enabled: bool,
    pub error: Option<String>,
}

impl Default for HostStatus {
    fn default() -> Self {
        Self {
            attached: false,
            mode: DesktopMode::Detached,
            screen_x: 0,
            screen_y: 0,
            screen_width: 0,
            screen_height: 0,
            paused: false,
            manual_paused: false,
            auto_paused: false,
            pause_reason: String::new(),
            icon_count: 0,
            icons_visible: false,
            restart_count: 0,
            circuit_broken: false,
            wallpaper_hwnd: "0x0".to_string(),
            parent_hwnd: "0x0".to_string(),
            config_path: String::new(),
            log_path: String::new(),
            autostart_enabled: false,
            error: None,
        }
    }
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct WallpaperRenderState {
    pub monitor_id: String,
    pub wallpaper: MonitorWallpaperConfig,
    pub show_debug_badge: bool,
    pub show_icon_overlay: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct PausePayload {
    pub paused: bool,
    pub reason: String,
}

#[derive(Debug, Clone, Default, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct IconsPayload {
    pub visible: bool,
    pub rects: Vec<[i32; 4]>,
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn desktop_mode_serializes_to_ts_contract() {
        assert_eq!(
            serde_json::to_string(&DesktopMode::Raised24h2).unwrap(),
            "\"raised_24h2\""
        );
        assert_eq!(
            serde_json::to_string(&DesktopMode::Classic).unwrap(),
            "\"classic\""
        );
        assert_eq!(
            serde_json::to_string(&DesktopMode::Detached).unwrap(),
            "\"detached\""
        );
    }
}
