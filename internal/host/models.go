package host

import (
	"desklife/internal/config"
	"desklife/internal/desktop"

	"github.com/wailsapp/wails/v3/pkg/application"
)

const (
	EventWallpaperState = "wallpaper:state"
	EventWallpaperPause = "wallpaper:pause"
	EventWallpaperIcons = "wallpaper:icons"
	EventHostStatus     = "host:status"
)

func init() {
	application.RegisterEvent[WallpaperRenderState](EventWallpaperState)
	application.RegisterEvent[PausePayload](EventWallpaperPause)
	application.RegisterEvent[desktop.Icons](EventWallpaperIcons)
	application.RegisterEvent[HostStatus](EventHostStatus)
}

type HostStatus struct {
	Attached         bool                `json:"attached"`
	Mode             desktop.Mode        `json:"mode"`
	ScreenX          int32               `json:"screenX"`
	ScreenY          int32               `json:"screenY"`
	ScreenWidth      int32               `json:"screenWidth"`
	ScreenHeight     int32               `json:"screenHeight"`
	Paused           bool                `json:"paused"`
	ManualPaused     bool                `json:"manualPaused"`
	AutoPaused       bool                `json:"autoPaused"`
	PauseReason      desktop.PauseReason `json:"pauseReason"`
	IconCount        int                 `json:"iconCount"`
	IconsVisible     bool                `json:"iconsVisible"`
	RestartCount     int                 `json:"restartCount"`
	CircuitBroken    bool                `json:"circuitBroken"`
	WallpaperHwnd    string              `json:"wallpaperHwnd"`
	ParentHwnd       string              `json:"parentHwnd"`
	ConfigPath       string              `json:"configPath"`
	LogPath          string              `json:"logPath"`
	AutostartEnabled bool                `json:"autostartEnabled"`
	Error            string              `json:"error"`
}

type WallpaperRenderState struct {
	MonitorID       string                        `json:"monitorId"`
	Wallpaper       config.MonitorWallpaperConfig `json:"wallpaper"`
	ShowDebugBadge  bool                          `json:"showDebugBadge"`
	ShowIconOverlay bool                          `json:"showIconOverlay"`
}

type PausePayload struct {
	Paused bool                `json:"paused"`
	Reason desktop.PauseReason `json:"reason"`
}
