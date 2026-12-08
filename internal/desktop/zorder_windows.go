package desktop

import (
	"sync/atomic"

	"desklife/internal/win32"

	"golang.org/x/sys/windows"
)

var (
	guardTarget  atomic.Pointer[Attachment]
	winEventProc = windows.NewCallback(func(_, _, _, idObject, _, _, _ uintptr) uintptr {
		if int32(idObject) == win32.ObjIDWindow {
			EnforceZOrder()
		}
		return 0
	})
)

type ZOrderGuard struct {
	hook uintptr
}

// InstallZOrderGuard must run on a thread with a message loop (the Wails main thread),
// because WINEVENT_OUTOFCONTEXT callbacks are delivered through that thread's queue.
func InstallZOrderGuard(a Attachment) *ZOrderGuard {
	if a.Mode != ModeRaised24H2 {
		guardTarget.Store(nil)
		return &ZOrderGuard{}
	}

	guardTarget.Store(&a)
	pid := win32.GetWindowProcessID(a.Parent)
	if pid == 0 {
		return &ZOrderGuard{}
	}
	hook := win32.SetWinEventHook(win32.EventObjectCreate, win32.EventObjectReorder, winEventProc, pid, win32.WinEventOutOfCtx)
	return &ZOrderGuard{hook: hook}
}

func (g *ZOrderGuard) Uninstall() {
	guardTarget.Store(nil)
	if g.hook != 0 {
		win32.UnhookWinEvent(g.hook)
		g.hook = 0
	}
}

func EnforceZOrder() {
	if a := guardTarget.Load(); a != nil {
		EnsureZOrder(*a)
	}
}
