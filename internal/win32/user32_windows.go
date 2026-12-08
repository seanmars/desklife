package win32

import (
	"unsafe"

	"golang.org/x/sys/windows"
)

var (
	user32 = windows.NewLazySystemDLL("user32.dll")

	procFindWindowW                = user32.NewProc("FindWindowW")
	procFindWindowExW              = user32.NewProc("FindWindowExW")
	procSendMessageTimeoutW        = user32.NewProc("SendMessageTimeoutW")
	procGetWindowLongW             = user32.NewProc("GetWindowLongW")
	procSetWindowLongW             = user32.NewProc("SetWindowLongW")
	procSetLayeredWindowAttributes = user32.NewProc("SetLayeredWindowAttributes")
	procSetParent                  = user32.NewProc("SetParent")
	procGetAncestor                = user32.NewProc("GetAncestor")
	procGetWindow                  = user32.NewProc("GetWindow")
	procIsWindow                   = user32.NewProc("IsWindow")
	procIsZoomed                   = user32.NewProc("IsZoomed")
	procScreenToClient             = user32.NewProc("ScreenToClient")
	procClientToScreen             = user32.NewProc("ClientToScreen")
	procGetWindowRect              = user32.NewProc("GetWindowRect")
	procSetWindowPos               = user32.NewProc("SetWindowPos")
	procShowWindow                 = user32.NewProc("ShowWindow")
	procRedrawWindow               = user32.NewProc("RedrawWindow")
	procMonitorFromPoint           = user32.NewProc("MonitorFromPoint")
	procGetMonitorInfoW            = user32.NewProc("GetMonitorInfoW")
	procGetSystemMetrics           = user32.NewProc("GetSystemMetrics")
	procSetWinEventHook            = user32.NewProc("SetWinEventHook")
	procUnhookWinEvent             = user32.NewProc("UnhookWinEvent")
)

func UTF16(s string) *uint16 {
	p, err := windows.UTF16PtrFromString(s)
	if err != nil {
		panic(err)
	}
	return p
}

func FindWindow(class *uint16) HWND {
	r, _, _ := procFindWindowW.Call(uintptr(unsafe.Pointer(class)), 0)
	return HWND(r)
}

func FindWindowEx(parent, childAfter HWND, class *uint16) HWND {
	r, _, _ := procFindWindowExW.Call(uintptr(parent), uintptr(childAfter), uintptr(unsafe.Pointer(class)), 0)
	return HWND(r)
}

func EnumWindows(callback uintptr) {
	_ = windows.EnumWindows(callback, nil)
}

func SendMessageTimeout(hwnd HWND, msg uint32, wParam, lParam uintptr, flags, timeoutMs uint32) (uintptr, bool) {
	var result uintptr
	r, _, _ := procSendMessageTimeoutW.Call(
		uintptr(hwnd), uintptr(msg), wParam, lParam,
		uintptr(flags), uintptr(timeoutMs), uintptr(unsafe.Pointer(&result)),
	)
	return result, r != 0
}

func GetWindowLong(hwnd HWND, index int32) uint32 {
	r, _, _ := procGetWindowLongW.Call(uintptr(hwnd), uintptr(index))
	return uint32(r)
}

func SetWindowLong(hwnd HWND, index int32, value uint32) {
	_, _, _ = procSetWindowLongW.Call(uintptr(hwnd), uintptr(index), uintptr(value))
}

func SetLayeredWindowAttributes(hwnd HWND, alpha byte, flags uint32) error {
	r, _, err := procSetLayeredWindowAttributes.Call(uintptr(hwnd), 0, uintptr(alpha), uintptr(flags))
	if r == 0 {
		return err
	}
	return nil
}

func SetParent(child, parent HWND) {
	_, _, _ = procSetParent.Call(uintptr(child), uintptr(parent))
}

func GetAncestor(hwnd HWND, flags uint32) HWND {
	r, _, _ := procGetAncestor.Call(uintptr(hwnd), uintptr(flags))
	return HWND(r)
}

func GetWindow(hwnd HWND, cmd uint32) HWND {
	r, _, _ := procGetWindow.Call(uintptr(hwnd), uintptr(cmd))
	return HWND(r)
}

func IsWindow(hwnd HWND) bool {
	if hwnd == 0 {
		return false
	}
	r, _, _ := procIsWindow.Call(uintptr(hwnd))
	return r != 0
}

func IsWindowVisible(hwnd HWND) bool {
	return windows.IsWindowVisible(hwnd)
}

func IsZoomed(hwnd HWND) bool {
	r, _, _ := procIsZoomed.Call(uintptr(hwnd))
	return r != 0
}

func ScreenToClient(hwnd HWND, pt Point) Point {
	_, _, _ = procScreenToClient.Call(uintptr(hwnd), uintptr(unsafe.Pointer(&pt)))
	return pt
}

func ClientToScreen(hwnd HWND, pt Point) Point {
	_, _, _ = procClientToScreen.Call(uintptr(hwnd), uintptr(unsafe.Pointer(&pt)))
	return pt
}

func GetWindowRect(hwnd HWND) (Rect, bool) {
	var r Rect
	ok, _, _ := procGetWindowRect.Call(uintptr(hwnd), uintptr(unsafe.Pointer(&r)))
	return r, ok != 0
}

func SetWindowPos(hwnd, insertAfter HWND, x, y, cx, cy int32, flags uint32) error {
	r, _, err := procSetWindowPos.Call(
		uintptr(hwnd), uintptr(insertAfter),
		uintptr(x), uintptr(y), uintptr(cx), uintptr(cy),
		uintptr(flags),
	)
	if r == 0 {
		return err
	}
	return nil
}

func ShowWindow(hwnd HWND, cmd int32) {
	_, _, _ = procShowWindow.Call(uintptr(hwnd), uintptr(cmd))
}

func RedrawWindow(hwnd HWND, flags uint32) {
	_, _, _ = procRedrawWindow.Call(uintptr(hwnd), 0, 0, uintptr(flags))
}

func PrimaryMonitorRect() (Rect, bool) {
	const packedOriginPoint uintptr = 0
	const monitorDefaultToPrimary uintptr = 1
	monitor, _, _ := procMonitorFromPoint.Call(packedOriginPoint, monitorDefaultToPrimary)
	info := monitorInfo{CbSize: uint32(unsafe.Sizeof(monitorInfo{}))}
	r, _, _ := procGetMonitorInfoW.Call(monitor, uintptr(unsafe.Pointer(&info)))
	return info.RcMonitor, r != 0
}

func PrimaryScreenSize() (int32, int32) {
	const smCxScreen, smCyScreen = 0, 1
	cx, _, _ := procGetSystemMetrics.Call(smCxScreen)
	cy, _, _ := procGetSystemMetrics.Call(smCyScreen)
	return int32(cx), int32(cy)
}

func GetWindowProcessID(hwnd HWND) uint32 {
	var pid uint32
	_, _ = windows.GetWindowThreadProcessId(hwnd, &pid)
	return pid
}

func GetForegroundWindow() HWND {
	return windows.GetForegroundWindow()
}

func GetClassName(hwnd HWND) string {
	buf := make([]uint16, 256)
	n, err := windows.GetClassName(hwnd, &buf[0], int32(len(buf)))
	if err != nil || n <= 0 {
		return ""
	}
	return windows.UTF16ToString(buf[:n])
}

func IsCloaked(hwnd HWND) bool {
	var cloaked int32
	err := windows.DwmGetWindowAttribute(hwnd, DWMWACloaked, unsafe.Pointer(&cloaked), uint32(unsafe.Sizeof(cloaked)))
	return err == nil && cloaked != 0
}

func SetWinEventHook(eventMin, eventMax uint32, callback uintptr, pid uint32, flags uint32) uintptr {
	r, _, _ := procSetWinEventHook.Call(uintptr(eventMin), uintptr(eventMax), 0, callback, uintptr(pid), 0, uintptr(flags))
	return r
}

func UnhookWinEvent(hook uintptr) {
	_, _, _ = procUnhookWinEvent.Call(hook)
}
