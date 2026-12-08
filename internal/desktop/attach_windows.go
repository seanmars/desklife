package desktop

import (
	"errors"
	"fmt"
	"sync"
	"time"

	"desklife/internal/win32"

	"golang.org/x/sys/windows"
)

const msgSpawnWorkerW = 0x052C

var (
	classProgman = win32.UTF16("Progman")
	classWorkerW = win32.UTF16("WorkerW")
	classDefView = win32.UTF16("SHELLDLL_DefView")
)

type Attachment struct {
	Mode      Mode
	Wallpaper win32.HWND
	Parent    win32.HWND
	ZAnchor   win32.HWND
	Bounds    Bounds
}

func PrimaryScreenBounds() Bounds {
	if r, ok := win32.PrimaryMonitorRect(); ok {
		return Bounds{X: r.Left, Y: r.Top, Width: r.Width(), Height: r.Height()}
	}
	cx, cy := win32.PrimaryScreenSize()
	return Bounds{Width: cx, Height: cy}
}

var (
	defViewHostMu    sync.Mutex
	defViewHostFound win32.HWND
	defViewHostProc  = windows.NewCallback(func(hwnd win32.HWND, _ uintptr) uintptr {
		if win32.FindWindowEx(hwnd, 0, classDefView) != 0 {
			defViewHostFound = hwnd
			return 0
		}
		return 1
	})
)

func findTopLevelDefViewHost() win32.HWND {
	defViewHostMu.Lock()
	defer defViewHostMu.Unlock()
	defViewHostFound = 0
	win32.EnumWindows(defViewHostProc)
	return defViewHostFound
}

func FindDefView() win32.HWND {
	if progman := win32.FindWindow(classProgman); progman != 0 {
		if defView := win32.FindWindowEx(progman, 0, classDefView); defView != 0 {
			return defView
		}
	}
	host := findTopLevelDefViewHost()
	if host == 0 {
		return 0
	}
	return win32.FindWindowEx(host, 0, classDefView)
}

func findClassicWorker() win32.HWND {
	host := findTopLevelDefViewHost()
	if host == 0 {
		return 0
	}
	return win32.FindWindowEx(0, host, classWorkerW)
}

func hasProgmanWorker(progman win32.HWND) bool {
	return win32.FindWindowEx(progman, 0, classWorkerW) != 0
}

func requestWorkerW(progman win32.HWND, ready func() bool) {
	_, _ = win32.SendMessageTimeout(progman, msgSpawnWorkerW, 0xD, 1, win32.SMTONormal, 1000)
	for range 20 {
		if ready() {
			return
		}
		time.Sleep(100 * time.Millisecond)
	}
}

func applyChildStyle(hwnd win32.HWND) {
	style := win32.GetWindowLong(hwnd, win32.GWLStyle)
	frame := win32.WSPopup | win32.WSCaption | win32.WSThickFrame | win32.WSMinimizeBox | win32.WSMaximizeBox | win32.WSSysMenu
	win32.SetWindowLong(hwnd, win32.GWLStyle, (style&^frame)|win32.WSChild|win32.WSVisible)
}

func applyRaisedExStyle(hwnd win32.HWND) error {
	ex := win32.GetWindowLong(hwnd, win32.GWLExStyle)
	win32.SetWindowLong(hwnd, win32.GWLExStyle,
		(ex&^win32.WSExAppWindow)|win32.WSExLayered|win32.WSExToolWindow|win32.WSExNoActivate)
	if err := win32.SetLayeredWindowAttributes(hwnd, 255, win32.LWAAlpha); err != nil {
		return fmt.Errorf("SetLayeredWindowAttributes 失敗: %w", err)
	}
	return nil
}

func applyClassicExStyle(hwnd win32.HWND) {
	ex := win32.GetWindowLong(hwnd, win32.GWLExStyle)
	win32.SetWindowLong(hwnd, win32.GWLExStyle, (ex&^win32.WSExAppWindow)|win32.WSExToolWindow|win32.WSExNoActivate)
}

func Attach(wallpaper win32.HWND) (Attachment, error) {
	if !win32.IsWindow(wallpaper) {
		return Attachment{}, errors.New("無效的桌布視窗 HWND")
	}

	progman := win32.FindWindow(classProgman)
	if progman == 0 {
		return Attachment{}, errors.New("找不到 Windows 桌面管理器 Progman")
	}

	a := Attachment{Wallpaper: wallpaper, Bounds: PrimaryScreenBounds()}

	if defView := win32.FindWindowEx(progman, 0, classDefView); defView != 0 {
		if !hasProgmanWorker(progman) {
			requestWorkerW(progman, func() bool { return hasProgmanWorker(progman) })
		}
		if err := applyRaisedExStyle(wallpaper); err != nil {
			return Attachment{}, err
		}
		a.Mode, a.Parent, a.ZAnchor = ModeRaised24H2, progman, defView
	} else {
		worker := findClassicWorker()
		if worker == 0 {
			requestWorkerW(progman, func() bool { return findClassicWorker() != 0 })
			worker = findClassicWorker()
		}
		if worker == 0 {
			return Attachment{}, errors.New("觸發 0x052C 後仍找不到經典桌面 WorkerW")
		}
		applyClassicExStyle(wallpaper)
		a.Mode, a.Parent = ModeClassic, worker
	}

	applyChildStyle(wallpaper)
	win32.SetParent(wallpaper, a.Parent)
	if actual := win32.GetAncestor(wallpaper, win32.GAParent); actual != a.Parent {
		return Attachment{}, fmt.Errorf("SetParent 失敗: 實際父視窗 0x%X != 預期 0x%X", actual, a.Parent)
	}

	if err := place(a); err != nil {
		return Attachment{}, err
	}
	EnsureZOrder(a)
	return a, nil
}

func Reposition(a Attachment, bounds Bounds) (Attachment, error) {
	if !win32.IsWindow(a.Wallpaper) || !win32.IsWindow(a.Parent) {
		return a, errors.New("視窗控制代碼已失效,無法重新定位")
	}
	a.Bounds = bounds
	if err := place(a); err != nil {
		return a, err
	}
	EnsureZOrder(a)
	return a, nil
}

func place(a Attachment) error {
	pt := win32.ScreenToClient(a.Parent, win32.Point{X: a.Bounds.X, Y: a.Bounds.Y})
	err := win32.SetWindowPos(a.Wallpaper, a.ZAnchor, pt.X, pt.Y, a.Bounds.Width, a.Bounds.Height,
		win32.SWPNoActivate|win32.SWPShowWindow|win32.SWPFrameChanged)
	if err != nil {
		return fmt.Errorf("SetWindowPos 失敗: %w", err)
	}
	return nil
}

func EnsureZOrder(a Attachment) {
	if a.Mode != ModeRaised24H2 || !win32.IsWindow(a.ZAnchor) || !win32.IsWindow(a.Wallpaper) {
		return
	}

	const flags = win32.SWPNoMove | win32.SWPNoSize | win32.SWPNoActivate
	if win32.GetWindow(a.ZAnchor, win32.GWHwndNext) != a.Wallpaper {
		_ = win32.SetWindowPos(a.Wallpaper, a.ZAnchor, 0, 0, 0, 0, flags)
	}

	for worker := win32.FindWindowEx(a.Parent, 0, classWorkerW); worker != 0; worker = win32.FindWindowEx(a.Parent, worker, classWorkerW) {
		if win32.GetWindow(worker, win32.GWHwndNext) != 0 {
			_ = win32.SetWindowPos(worker, win32.HWNDBottom, 0, 0, 0, 0, flags)
		}
	}
}

func IsHealthy(a Attachment) bool {
	if !win32.IsWindow(a.Wallpaper) || !win32.IsWindow(a.Parent) {
		return false
	}
	if win32.GetAncestor(a.Wallpaper, win32.GAParent) != a.Parent {
		return false
	}
	if a.Mode == ModeRaised24H2 {
		return win32.IsWindow(a.ZAnchor) && win32.FindWindow(classProgman) == a.Parent
	}
	return true
}

func IsWindowAlive(hwnd win32.HWND) bool {
	return win32.IsWindow(hwnd)
}

func Detach(a Attachment) {
	if win32.IsWindow(a.Wallpaper) {
		win32.ShowWindow(a.Wallpaper, win32.SWHide)
		win32.SetParent(a.Wallpaper, 0)
		style := win32.GetWindowLong(a.Wallpaper, win32.GWLStyle)
		win32.SetWindowLong(a.Wallpaper, win32.GWLStyle, (style&^win32.WSChild)|win32.WSPopup)
	}
	if win32.IsWindow(a.Parent) {
		win32.RedrawWindow(a.Parent, win32.RDWInvalidate|win32.RDWErase|win32.RDWAllChildren|win32.RDWUpdateNow)
	}
}
