package host

import (
	"fmt"
	"slices"

	"desklife/internal/config"
	"desklife/internal/desktop"
	"desklife/internal/win32"
)

func hwndText(h win32.HWND) string {
	return fmt.Sprintf("0x%X", uintptr(h))
}

func iconsEqual(a, b desktop.Icons) bool {
	return a.Visible == b.Visible && slices.Equal(a.Rects, b.Rects)
}

func (s *Service) pauseLocked() PausePayload {
	switch {
	case s.state.manual:
		return PausePayload{Paused: true, Reason: desktop.PauseManual}
	case s.state.autoPause != desktop.PauseNone:
		return PausePayload{Paused: true, Reason: s.state.autoPause}
	default:
		return PausePayload{Reason: desktop.PauseNone}
	}
}

func (s *Service) renderStateLocked() WallpaperRenderState {
	cfg := s.state.config
	return WallpaperRenderState{
		MonitorID:       config.PrimaryMonitorID,
		Wallpaper:       cfg.PrimaryMonitor(),
		ShowDebugBadge:  cfg.General.ShowDebugBadge,
		ShowIconOverlay: cfg.General.ShowIconOverlay,
	}
}

func (s *Service) statusLocked() HostStatus {
	pause := s.pauseLocked()
	status := HostStatus{
		Mode:             desktop.ModeDetached,
		Paused:           pause.Paused,
		ManualPaused:     s.state.manual,
		AutoPaused:       s.state.autoPause != desktop.PauseNone,
		PauseReason:      pause.Reason,
		IconCount:        len(s.state.icons.Rects),
		IconsVisible:     s.state.icons.Visible,
		RestartCount:     s.state.watchdog.TotalRestarts(),
		CircuitBroken:    s.state.watchdog.CircuitBroken(),
		WallpaperHwnd:    hwndText(0),
		ParentHwnd:       hwndText(0),
		ConfigPath:       s.configPath,
		LogPath:          s.logPath,
		AutostartEnabled: s.state.autostart,
		Error:            s.state.lastError,
	}

	bounds := desktop.PrimaryScreenBounds()
	if a := s.state.attachment; a != nil {
		status.Attached = true
		status.Mode = a.Mode
		status.WallpaperHwnd = hwndText(a.Wallpaper)
		status.ParentHwnd = hwndText(a.Parent)
		bounds = a.Bounds
	}
	status.ScreenX, status.ScreenY = bounds.X, bounds.Y
	status.ScreenWidth, status.ScreenHeight = bounds.Width, bounds.Height
	return status
}
