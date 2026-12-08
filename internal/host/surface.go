package host

import (
	"desklife/internal/desktop"
	"desklife/internal/win32"

	"github.com/wailsapp/wails/v3/pkg/application"
)

const WallpaperWindowName = "wallpaper"

// surface owns the wallpaper window and its desktop attachment.
// Every method must run on the Wails main thread.
type surface struct {
	app        *application.App
	window     *application.WebviewWindow
	guard      *desktop.ZOrderGuard
	attachment *desktop.Attachment
}

func (s *surface) hwnd() win32.HWND {
	if s.window == nil {
		return 0
	}
	return win32.HWND(uintptr(s.window.NativeWindow()))
}

func (s *surface) ensureWindow() {
	if s.window != nil && desktop.IsWindowAlive(s.hwnd()) {
		return
	}
	if s.window != nil {
		s.window.Close()
	}
	s.attachment = nil
	s.window = s.app.Window.NewWithOptions(application.WebviewWindowOptions{
		Name:                       WallpaperWindowName,
		Title:                      "DeskLife Wallpaper",
		Width:                      120,
		Height:                     120,
		Frameless:                  true,
		Hidden:                     true,
		DisableResize:              true,
		DefaultContextMenuDisabled: true,
		BackgroundColour:           application.NewRGB(5, 14, 29),
		URL:                        "/wallpaper.html",
		Windows: application.WindowsWindow{
			HiddenOnTaskbar:                   true,
			DisableFramelessWindowDecorations: true,
			DisableMenu:                       true,
		},
	})
}

func (s *surface) attach() (desktop.Attachment, error) {
	s.uninstallGuard()
	if s.attachment != nil {
		desktop.Detach(*s.attachment)
		s.attachment = nil
	}
	s.ensureWindow()

	a, err := desktop.Attach(s.hwnd())
	if err != nil {
		return desktop.Attachment{}, err
	}
	s.window.Show()
	s.attachment = &a
	s.guard = desktop.InstallZOrderGuard(a)
	return a, nil
}

func (s *surface) reposition(bounds desktop.Bounds) (desktop.Attachment, error) {
	if s.attachment == nil {
		return desktop.Attachment{}, errNotAttached
	}
	a, err := desktop.Reposition(*s.attachment, bounds)
	if err != nil {
		return a, err
	}
	s.attachment = &a
	s.uninstallGuard()
	s.guard = desktop.InstallZOrderGuard(a)
	return a, nil
}

func (s *surface) detach() {
	s.uninstallGuard()
	if s.attachment == nil {
		return
	}
	desktop.Detach(*s.attachment)
	s.attachment = nil
	if s.window != nil {
		s.window.Hide()
	}
}

func (s *surface) uninstallGuard() {
	if s.guard != nil {
		s.guard.Uninstall()
		s.guard = nil
	}
}
