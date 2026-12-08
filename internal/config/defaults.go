package config

func Default() AppConfig {
	return AppConfig{
		SchemaVersion: SchemaVersion,
		General: GeneralSettings{
			OpenControlOnStart: true,
			PauseOnFullscreen:  true,
			PauseOnMaximized:   true,
		},
		Monitors: map[string]MonitorWallpaperConfig{
			PrimaryMonitorID: DefaultMonitor(),
		},
	}
}

func DefaultMonitor() MonitorWallpaperConfig {
	return MonitorWallpaperConfig{
		Enabled: true,
		ThemeID: "aurora",
		ThemeOptions: map[string]any{
			"palette":       "aurora",
			"accentColor":   "#38bdf8",
			"speed":         1.0,
			"glowIntensity": 0.28,
		},
		Widgets: []WidgetInstance{
			{
				ID:         "clock-main",
				Type:       "clock",
				Enabled:    true,
				Layout:     WidgetLayout{X: 0.5, Y: 0.44, Width: 0.36, Anchor: "center"},
				AvoidIcons: true,
				Props: map[string]any{
					"hour24":      true,
					"showSeconds": true,
					"showDate":    true,
					"scale":       1.0,
					"accentColor": "#38bdf8",
					"glassCard":   false,
				},
			},
			{
				ID:         "note-main",
				Type:       "note",
				Enabled:    true,
				Layout:     WidgetLayout{X: 0.84, Y: 0.16, Width: 0.22, Anchor: "top-right"},
				AvoidIcons: true,
				Props: map[string]any{
					"title":   "FOCUS",
					"content": "Stay calm, build with craft.",
					"align":   "left",
					"opacity": 0.42,
				},
			},
			{
				ID:         "progress-main",
				Type:       "progress",
				Enabled:    false,
				Layout:     WidgetLayout{X: 0.84, Y: 0.38, Width: 0.22, Anchor: "top-right"},
				AvoidIcons: true,
				Props: map[string]any{
					"label":            "時間進度",
					"showDayProgress":  true,
					"showYearProgress": true,
					"accentColor":      "#38bdf8",
				},
			},
		},
	}
}
