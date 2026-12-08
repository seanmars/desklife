package host

import (
	"fmt"
	"log/slog"
	"os"
	"os/exec"
	"path/filepath"

	"desklife/internal/config"
	"desklife/internal/desktop"

	"github.com/wailsapp/wails/v3/pkg/application"
)

func (s *Service) Status() HostStatus {
	s.mu.Lock()
	defer s.mu.Unlock()
	return s.statusLocked()
}

func (s *Service) Config() config.AppConfig {
	s.mu.Lock()
	defer s.mu.Unlock()
	return s.state.config
}

func (s *Service) Icons() desktop.Icons {
	s.mu.Lock()
	defer s.mu.Unlock()
	return s.state.icons
}

func (s *Service) PreviewConfig(next config.AppConfig) error {
	return s.applyConfig(next, false)
}

func (s *Service) SaveConfig(next config.AppConfig) error {
	return s.applyConfig(next, true)
}

func (s *Service) ResetConfig() (config.AppConfig, error) {
	cfg := config.Default()
	if err := s.applyConfig(cfg, true); err != nil {
		return cfg, err
	}
	slog.Info("已重設桌布設定為預設值")
	return s.Config(), nil
}

func (s *Service) applyConfig(next config.AppConfig, persist bool) error {
	next.Normalize()

	s.mu.Lock()
	before := s.pauseLocked()
	next.General.LaunchAtStartup = s.state.autostart
	if !next.General.PauseOnFullscreen && s.state.autoPause == desktop.PauseFullscreen {
		s.state.autoPause = desktop.PauseNone
	}
	if !next.General.PauseOnMaximized && s.state.autoPause == desktop.PauseMaximized {
		s.state.autoPause = desktop.PauseNone
	}
	s.state.config = next
	render := s.renderStateLocked()
	after := s.pauseLocked()
	status := s.statusLocked()
	s.mu.Unlock()

	s.emit(EventWallpaperState, render)
	if before != after {
		s.emit(EventWallpaperPause, after)
		s.emitStatus(status)
	}
	if persist {
		return config.Save(s.configPath, next)
	}
	return nil
}

func (s *Service) SetAutostart(enabled bool) (HostStatus, error) {
	var err error
	if enabled {
		err = s.app.Autostart.EnableWithOptions(application.AutostartOptions{Arguments: []string{autostartArg}})
	} else {
		err = s.app.Autostart.Disable()
	}
	if err != nil {
		return s.Status(), fmt.Errorf("更新開機自動啟動失敗: %w", err)
	}

	actual, statusErr := s.app.Autostart.IsEnabled()
	if statusErr != nil {
		actual = enabled
	}

	s.mu.Lock()
	s.state.autostart = actual
	s.state.config.General.LaunchAtStartup = actual
	cfg := s.state.config
	status := s.statusLocked()
	s.mu.Unlock()

	if saveErr := config.Save(s.configPath, cfg); saveErr != nil {
		slog.Warn("儲存設定檔失敗", "error", saveErr)
	}
	slog.Info("開機自動啟動已更新", "enabled", actual)
	s.emitStatus(status)
	return status, nil
}

func (s *Service) SetManualPause(paused bool) HostStatus {
	s.mu.Lock()
	s.state.manual = paused
	pause := s.pauseLocked()
	status := s.statusLocked()
	s.mu.Unlock()

	s.emit(EventWallpaperPause, pause)
	s.emitStatus(status)
	return status
}

func (s *Service) ToggleManualPause() HostStatus {
	s.mu.Lock()
	next := !s.state.manual
	s.mu.Unlock()
	return s.SetManualPause(next)
}

func (s *Service) Reattach() HostStatus {
	status := application.InvokeSyncWithResult(func() HostStatus { return s.attachOnMain(true) })
	s.emitStatus(status)
	return status
}

func (s *Service) Detach() HostStatus {
	status := application.InvokeSyncWithResult(s.detachOnMain)
	s.emitStatus(status)
	return status
}

// WallpaperReady is called by the wallpaper page after it registers its event
// listeners, so the initial state is never emitted before anyone listens.
func (s *Service) WallpaperReady() {
	s.mu.Lock()
	render := s.renderStateLocked()
	pause := s.pauseLocked()
	icons := s.state.icons
	s.mu.Unlock()

	s.emit(EventWallpaperState, render)
	s.emit(EventWallpaperPause, pause)
	s.emit(EventWallpaperIcons, icons)
}

func (s *Service) OpenConfigDir() error {
	return openFolder(filepath.Dir(s.configPath))
}

func (s *Service) OpenLogDir() error {
	return openFolder(s.logDir)
}

func openFolder(dir string) error {
	if err := os.MkdirAll(dir, 0o755); err != nil {
		return fmt.Errorf("建立資料夾失敗: %w", err)
	}
	if err := exec.Command("explorer", dir).Start(); err != nil {
		return fmt.Errorf("開啟資料夾失敗: %w", err)
	}
	return nil
}
