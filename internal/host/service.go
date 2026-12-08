package host

import (
	"context"
	"errors"
	"log/slog"
	"sync"
	"sync/atomic"
	"time"

	"desklife/internal/config"
	"desklife/internal/desktop"
	"desklife/internal/watchdog"

	"github.com/wailsapp/wails/v3/pkg/application"
	"github.com/wailsapp/wails/v3/pkg/events"
)

const (
	iconPollInterval  = 400 * time.Millisecond
	watchPollInterval = 500 * time.Millisecond
	autostartArg      = "--autostart"
)

var errNotAttached = errors.New("桌布尚未掛載")

type Options struct {
	App        *application.App
	Config     config.AppConfig
	ConfigPath string
	LogDir     string
	LogPath    string
}

// Service is the Wails-bound wallpaper host. Its exported methods form the
// frontend API (see api.go).
//
// Locking rule: mu guards state and is never held while calling into the
// Wails main thread or emitting events, because ServiceShutdown runs on the
// main thread and takes mu.
type Service struct {
	app        *application.App
	configPath string
	logDir     string
	logPath    string

	mu    sync.Mutex
	state state

	surface *surface
	cancel  context.CancelFunc
	closing atomic.Bool
}

type state struct {
	config     config.AppConfig
	autostart  bool
	manual     bool
	autoPause  desktop.PauseReason
	icons      desktop.Icons
	lastError  string
	desired    bool
	attachment *desktop.Attachment
	watchdog   *watchdog.Watchdog
}

func New(opts Options) *Service {
	return &Service{
		app:        opts.App,
		configPath: opts.ConfigPath,
		logDir:     opts.LogDir,
		logPath:    opts.LogPath,
		surface:    &surface{app: opts.App},
		state: state{
			config:   opts.Config,
			icons:    desktop.NoIcons(),
			watchdog: watchdog.New(),
		},
	}
}

func (s *Service) ServiceStartup(ctx context.Context, _ application.ServiceOptions) error {
	enabled, err := s.app.Autostart.IsEnabled()
	if err != nil {
		slog.Warn("讀取開機自動啟動狀態失敗", "error", err)
	}
	s.mu.Lock()
	s.state.autostart = enabled
	s.state.config.General.LaunchAtStartup = enabled
	s.mu.Unlock()

	loopCtx, cancel := context.WithCancel(ctx)
	s.cancel = cancel

	s.app.Event.OnApplicationEvent(events.Common.ApplicationStarted, func(*application.ApplicationEvent) {
		s.emitStatus(application.InvokeSyncWithResult(func() HostStatus { return s.attachOnMain(true) }))
		go s.runEvery(loopCtx, iconPollInterval, s.newIconPoller())
		go s.runEvery(loopCtx, watchPollInterval, s.pollWatch)
	})
	return nil
}

// ServiceShutdown runs on the Wails main thread before windows are closed.
func (s *Service) ServiceShutdown() error {
	s.closing.Store(true)
	if s.cancel != nil {
		s.cancel()
	}
	s.surface.detach()
	s.mu.Lock()
	s.state.desired = false
	s.state.attachment = nil
	s.mu.Unlock()
	slog.Info("DeskLife 優雅退出完成")
	return nil
}

func (s *Service) runEvery(ctx context.Context, interval time.Duration, poll func()) {
	ticker := time.NewTicker(interval)
	defer ticker.Stop()
	for {
		select {
		case <-ctx.Done():
			return
		case <-ticker.C:
			if !s.closing.Load() {
				poll()
			}
		}
	}
}

func (s *Service) attachOnMain(manual bool) HostStatus {
	a, err := s.surface.attach()

	s.mu.Lock()
	defer s.mu.Unlock()
	s.state.desired = true
	if manual {
		s.state.watchdog.Reset()
	}
	if err != nil {
		slog.Error("桌布掛載失敗", "error", err)
		s.state.attachment = nil
		s.state.lastError = err.Error()
	} else {
		slog.Info("桌布掛載成功", "mode", a.Mode, "hwnd", hwndText(a.Wallpaper), "parent", hwndText(a.Parent),
			"width", a.Bounds.Width, "height", a.Bounds.Height)
		s.state.attachment = &a
		s.state.lastError = ""
	}
	return s.statusLocked()
}

func (s *Service) detachOnMain() HostStatus {
	s.surface.detach()

	s.mu.Lock()
	defer s.mu.Unlock()
	s.state.desired = false
	s.state.autoPause = desktop.PauseNone
	s.state.attachment = nil
	s.state.lastError = ""
	slog.Info("已解除桌布掛載並觸發系統原桌布重繪")
	return s.statusLocked()
}

func (s *Service) repositionOnMain(bounds desktop.Bounds) {
	a, err := s.surface.reposition(bounds)
	if err != nil {
		slog.Warn("重新定位桌布失敗,將由 watchdog 接手重建", "error", err)
		return
	}
	slog.Info("偵測螢幕變更,已重新定位桌布", "width", a.Bounds.Width, "height", a.Bounds.Height, "x", a.Bounds.X, "y", a.Bounds.Y)
	s.mu.Lock()
	s.state.attachment = &a
	s.mu.Unlock()
}

func (s *Service) newIconPoller() func() {
	reader := desktop.NewIconReader()
	return func() {
		icons, ok := reader.Read(s.currentBounds())
		if ok {
			s.updateIcons(icons)
		}
	}
}

func (s *Service) currentBounds() desktop.Bounds {
	s.mu.Lock()
	defer s.mu.Unlock()
	if s.state.attachment != nil {
		return s.state.attachment.Bounds
	}
	return desktop.PrimaryScreenBounds()
}

func (s *Service) updateIcons(icons desktop.Icons) {
	s.mu.Lock()
	if iconsEqual(s.state.icons, icons) {
		s.mu.Unlock()
		return
	}
	s.state.icons = icons
	status := s.statusLocked()
	s.mu.Unlock()

	s.emit(EventWallpaperIcons, icons)
	s.emitStatus(status)
}

func (s *Service) pollWatch() {
	switch s.evaluateWatchdog() {
	case watchdog.ActionRetryNow:
		slog.Warn("偵測到桌面父視窗或桌布視窗失效,開始自動重新掛載")
		s.emitStatus(application.InvokeSyncWithResult(func() HostStatus { return s.attachOnMain(false) }))
	case watchdog.ActionCircuitBroken:
		s.emitStatus(s.Status())
	default:
		if bounds, changed := s.displayBoundsChanged(); changed {
			application.InvokeSync(func() { s.repositionOnMain(bounds) })
			s.emitStatus(s.Status())
		}
		application.InvokeAsync(desktop.EnforceZOrder)
	}
	s.pollForeground()
}

func (s *Service) evaluateWatchdog() watchdog.Action {
	s.mu.Lock()
	defer s.mu.Unlock()
	if !s.state.desired {
		return watchdog.ActionNone
	}
	healthy := s.state.attachment != nil && desktop.IsHealthy(*s.state.attachment)
	action := s.state.watchdog.Evaluate(healthy, time.Now())
	if action == watchdog.ActionCircuitBroken {
		slog.Error("watchdog 觸發熔斷保護 (60 秒內異常重建超過 5 次)")
		s.state.lastError = "桌面層在 60 秒內異常重建超過 5 次,已觸發熔斷保護;請點選 \"重新掛載桌布\" 手動恢復"
	}
	return action
}

func (s *Service) displayBoundsChanged() (desktop.Bounds, bool) {
	s.mu.Lock()
	defer s.mu.Unlock()
	if s.state.attachment == nil {
		return desktop.Bounds{}, false
	}
	current := desktop.PrimaryScreenBounds()
	return current, !current.IsEmpty() && current != s.state.attachment.Bounds
}

func (s *Service) pollForeground() {
	s.mu.Lock()
	if s.state.attachment == nil {
		s.mu.Unlock()
		return
	}
	a := *s.state.attachment
	general := s.state.config.General
	s.mu.Unlock()

	detected := desktop.DetectForegroundPause(a.Wallpaper, a.Bounds, general.PauseOnFullscreen, general.PauseOnMaximized)

	s.mu.Lock()
	if s.state.autoPause == detected {
		s.mu.Unlock()
		return
	}
	before := s.pauseLocked()
	s.state.autoPause = detected
	after := s.pauseLocked()
	status := s.statusLocked()
	s.mu.Unlock()

	if before != after {
		s.emit(EventWallpaperPause, after)
	}
	s.emitStatus(status)
}

func (s *Service) emit(name string, data any) {
	s.app.Event.Emit(name, data)
}

func (s *Service) emitStatus(status HostStatus) {
	s.emit(EventHostStatus, status)
}

func IsAutostartLaunch(args []string) bool {
	for _, a := range args {
		if a == autostartArg {
			return true
		}
	}
	return false
}
