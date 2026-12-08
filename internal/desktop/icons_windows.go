package desktop

import (
	"desklife/internal/win32"
)

const (
	lvmGetItemCount = 0x1004
	lvmGetItemRect  = 0x100E

	maxIcons         = 512
	remoteBufferSize = 64
	sendTimeoutMs    = 200
)

var classListView = win32.UTF16("SysListView32")

type IconReader struct {
	listView win32.HWND
	buffer   *win32.RemoteBuffer
}

func NewIconReader() *IconReader {
	return &IconReader{}
}

func (r *IconReader) open() bool {
	r.Close()

	defView := FindDefView()
	if defView == 0 {
		return false
	}
	lv := win32.FindWindowEx(defView, 0, classListView)
	if lv == 0 {
		return false
	}
	pid := win32.GetWindowProcessID(lv)
	if pid == 0 {
		return false
	}
	buf, err := win32.OpenRemoteBuffer(pid, remoteBufferSize)
	if err != nil {
		return false
	}
	r.listView = lv
	r.buffer = buf
	return true
}

func (r *IconReader) send(msg uint32, wParam, lParam uintptr) (uintptr, bool) {
	return win32.SendMessageTimeout(r.listView, msg, wParam, lParam, win32.SMTOAbortIfHung, sendTimeoutMs)
}

// Read returns desktop icon rects in physical pixels relative to the screen's top-left corner.
func (r *IconReader) Read(screen Bounds) (Icons, bool) {
	if r.buffer == nil || !win32.IsWindow(r.listView) {
		if !r.open() {
			return Icons{}, false
		}
	}

	if !win32.IsWindowVisible(r.listView) {
		return NoIcons(), true
	}

	count, ok := r.send(lvmGetItemCount, 0, 0)
	if !ok {
		return Icons{}, false
	}
	icons := Icons{Visible: true, Rects: make([]IconRect, 0, min(int(count), maxIcons))}
	origin := win32.ClientToScreen(r.listView, win32.Point{})

	for i := range min(int(count), maxIcons) {
		rect, ok := r.readItemRect(i)
		if !ok {
			r.Close()
			return Icons{}, false
		}
		left := rect.Left + origin.X - screen.X
		top := rect.Top + origin.Y - screen.Y
		right := rect.Right + origin.X - screen.X
		bottom := rect.Bottom + origin.Y - screen.Y
		if right > 0 && bottom > 0 && left < screen.Width && top < screen.Height {
			icons.Rects = append(icons.Rects, IconRect{left, top, right, bottom})
		}
	}
	return icons, true
}

func (r *IconReader) readItemRect(index int) (win32.Rect, bool) {
	if err := r.buffer.WriteRect(win32.Rect{}); err != nil {
		return win32.Rect{}, false
	}
	if _, ok := r.send(lvmGetItemRect, uintptr(index), r.buffer.Address()); !ok {
		return win32.Rect{}, false
	}
	rect, err := r.buffer.ReadRect()
	return rect, err == nil
}

func (r *IconReader) Close() {
	if r.buffer != nil {
		r.buffer.Close()
		r.buffer = nil
	}
	r.listView = 0
}
