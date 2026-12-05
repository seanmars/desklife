use serde::{Deserialize, Serialize};
use serde_json::{json, Value};
use std::collections::HashMap;

pub const PRIMARY_MONITOR_ID: &str = "primary";

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", default)]
pub struct AppConfig {
    pub schema_version: u32,
    pub general: GeneralSettings,
    pub monitors: HashMap<String, MonitorWallpaperConfig>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", default)]
pub struct GeneralSettings {
    pub launch_at_startup: bool,
    pub open_control_on_launch: bool,
    pub pause_on_fullscreen: bool,
    pub pause_on_maximized: bool,
    pub show_debug_badge: bool,
    pub show_icon_overlay: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", default)]
pub struct MonitorWallpaperConfig {
    pub enabled: bool,
    pub theme_id: String,
    pub theme_options: HashMap<String, Value>,
    pub widgets: Vec<WidgetInstance>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", default)]
pub struct WidgetInstance {
    pub id: String,
    #[serde(rename = "type")]
    pub widget_type: String,
    pub enabled: bool,
    pub layout: WidgetLayout,
    pub avoid_icons: bool,
    pub props: HashMap<String, Value>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", default)]
pub struct WidgetLayout {
    pub x: f64,
    pub y: f64,
    pub width: f64,
    pub anchor: String,
}

impl Default for GeneralSettings {
    fn default() -> Self {
        Self {
            launch_at_startup: false,
            open_control_on_launch: true,
            pause_on_fullscreen: true,
            pause_on_maximized: true,
            show_debug_badge: false,
            show_icon_overlay: false,
        }
    }
}

impl Default for WidgetLayout {
    fn default() -> Self {
        Self {
            x: 0.5,
            y: 0.45,
            width: 0.28,
            anchor: "center".to_string(),
        }
    }
}

impl Default for WidgetInstance {
    fn default() -> Self {
        Self {
            id: "widget-default".to_string(),
            widget_type: "clock".to_string(),
            enabled: true,
            layout: WidgetLayout::default(),
            avoid_icons: true,
            props: HashMap::new(),
        }
    }
}

impl Default for MonitorWallpaperConfig {
    fn default() -> Self {
        let mut theme_options = HashMap::new();
        theme_options.insert("palette".to_string(), json!("aurora"));
        theme_options.insert("accentColor".to_string(), json!("#38bdf8"));
        theme_options.insert("speed".to_string(), json!(1.0));
        theme_options.insert("glowIntensity".to_string(), json!(0.28));

        let mut clock_props = HashMap::new();
        clock_props.insert("hour24".to_string(), json!(true));
        clock_props.insert("showSeconds".to_string(), json!(true));
        clock_props.insert("showDate".to_string(), json!(true));
        clock_props.insert("scale".to_string(), json!(1.0));
        clock_props.insert("accentColor".to_string(), json!("#38bdf8"));
        clock_props.insert("glassCard".to_string(), json!(false));

        let mut note_props = HashMap::new();
        note_props.insert("title".to_string(), json!("FOCUS"));
        note_props.insert("content".to_string(), json!("Stay calm, build with craft."));
        note_props.insert("align".to_string(), json!("left"));
        note_props.insert("opacity".to_string(), json!(0.42));

        let mut progress_props = HashMap::new();
        progress_props.insert("label".to_string(), json!("時間進度"));
        progress_props.insert("showDayProgress".to_string(), json!(true));
        progress_props.insert("showYearProgress".to_string(), json!(true));
        progress_props.insert("accentColor".to_string(), json!("#38bdf8"));

        Self {
            enabled: true,
            theme_id: "aurora".to_string(),
            theme_options,
            widgets: vec![
                WidgetInstance {
                    id: "clock-main".to_string(),
                    widget_type: "clock".to_string(),
                    enabled: true,
                    layout: WidgetLayout {
                        x: 0.5,
                        y: 0.44,
                        width: 0.36,
                        anchor: "center".to_string(),
                    },
                    avoid_icons: true,
                    props: clock_props,
                },
                WidgetInstance {
                    id: "note-main".to_string(),
                    widget_type: "note".to_string(),
                    enabled: true,
                    layout: WidgetLayout {
                        x: 0.84,
                        y: 0.16,
                        width: 0.22,
                        anchor: "top-right".to_string(),
                    },
                    avoid_icons: true,
                    props: note_props,
                },
                WidgetInstance {
                    id: "progress-main".to_string(),
                    widget_type: "progress".to_string(),
                    enabled: false,
                    layout: WidgetLayout {
                        x: 0.84,
                        y: 0.38,
                        width: 0.22,
                        anchor: "top-right".to_string(),
                    },
                    avoid_icons: true,
                    props: progress_props,
                },
            ],
        }
    }
}

impl Default for AppConfig {
    fn default() -> Self {
        let mut monitors = HashMap::new();
        monitors.insert(
            PRIMARY_MONITOR_ID.to_string(),
            MonitorWallpaperConfig::default(),
        );
        Self {
            schema_version: 1,
            general: GeneralSettings::default(),
            monitors,
        }
    }
}

impl AppConfig {
    pub fn primary_monitor(&self) -> MonitorWallpaperConfig {
        self.monitors
            .get(PRIMARY_MONITOR_ID)
            .cloned()
            .unwrap_or_default()
    }

    pub fn ensure_primary_monitor(&mut self) {
        self.monitors
            .entry(PRIMARY_MONITOR_ID.to_string())
            .or_default();
    }
}
