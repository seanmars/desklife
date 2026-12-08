package config

const (
	SchemaVersion    = 1
	PrimaryMonitorID = "primary"
)

type AppConfig struct {
	SchemaVersion int                               `json:"schemaVersion"`
	General       GeneralSettings                   `json:"general"`
	Monitors      map[string]MonitorWallpaperConfig `json:"monitors"`
}

type GeneralSettings struct {
	LaunchAtStartup    bool `json:"launchAtStartup"`
	OpenControlOnStart bool `json:"openControlOnLaunch"`
	PauseOnFullscreen  bool `json:"pauseOnFullscreen"`
	PauseOnMaximized   bool `json:"pauseOnMaximized"`
	ShowDebugBadge     bool `json:"showDebugBadge"`
	ShowIconOverlay    bool `json:"showIconOverlay"`
}

type MonitorWallpaperConfig struct {
	Enabled      bool             `json:"enabled"`
	ThemeID      string           `json:"themeId"`
	ThemeOptions map[string]any   `json:"themeOptions"`
	Widgets      []WidgetInstance `json:"widgets"`
}

type WidgetInstance struct {
	ID         string         `json:"id"`
	Type       string         `json:"type"`
	Enabled    bool           `json:"enabled"`
	Layout     WidgetLayout   `json:"layout"`
	AvoidIcons bool           `json:"avoidIcons"`
	Props      map[string]any `json:"props"`
}

type WidgetLayout struct {
	X      float64 `json:"x"`
	Y      float64 `json:"y"`
	Width  float64 `json:"width"`
	Anchor string  `json:"anchor"`
}

func (c AppConfig) PrimaryMonitor() MonitorWallpaperConfig {
	if m, ok := c.Monitors[PrimaryMonitorID]; ok {
		return m
	}
	return DefaultMonitor()
}

// Normalize fills the gaps a hand-edited or older config file may have, so the
// frontend never receives null maps or slices.
func (c *AppConfig) Normalize() {
	if c.SchemaVersion == 0 {
		c.SchemaVersion = SchemaVersion
	}
	if c.Monitors == nil {
		c.Monitors = map[string]MonitorWallpaperConfig{}
	}
	if _, ok := c.Monitors[PrimaryMonitorID]; !ok {
		c.Monitors[PrimaryMonitorID] = DefaultMonitor()
	}
	for id, m := range c.Monitors {
		if m.ThemeOptions == nil {
			m.ThemeOptions = map[string]any{}
		}
		if m.Widgets == nil {
			m.Widgets = []WidgetInstance{}
		}
		for i := range m.Widgets {
			if m.Widgets[i].Props == nil {
				m.Widgets[i].Props = map[string]any{}
			}
		}
		c.Monitors[id] = m
	}
}
