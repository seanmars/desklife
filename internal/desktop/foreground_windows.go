package desktop

import (
	"desklife/internal/win32"
)

var shellClasses = map[string]bool{
	"Progman":                true,
	"WorkerW":                true,
	"Shell_TrayWnd":          true,
	"Shell_SecondaryTrayWnd": true,
}

func DetectForegroundPause(wallpaper win32.HWND, screen Bounds, onFullscreen, onMaximized bool) PauseReason {
	if !onFullscreen && !onMaximized {
		return PauseNone
	}

	fg := win32.GetForegroundWindow()
	if fg == 0 || fg == wallpaper || !win32.IsWindowVisible(fg) || win32.IsCloaked(fg) {
		return PauseNone
	}
	if shellClasses[win32.GetClassName(fg)] {
		return PauseNone
	}

	wr, ok := win32.GetWindowRect(fg)
	if !ok {
		return PauseNone
	}

	right := screen.X + screen.Width
	bottom := screen.Y + screen.Height
	cx := (wr.Left + wr.Right) / 2
	cy := (wr.Top + wr.Bottom) / 2
	if cx < screen.X || cx >= right || cy < screen.Y || cy >= bottom {
		return PauseNone
	}

	coversScreen := wr.Left <= screen.X && wr.Top <= screen.Y && wr.Right >= right && wr.Bottom >= bottom
	if onFullscreen && coversScreen {
		return PauseFullscreen
	}
	if onMaximized && win32.IsZoomed(fg) {
		return PauseMaximized
	}
	return PauseNone
}
