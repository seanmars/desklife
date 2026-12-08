package win32

import "golang.org/x/sys/windows"

type HWND = windows.HWND

type Point struct {
	X, Y int32
}

type Rect struct {
	Left, Top, Right, Bottom int32
}

func (r Rect) Width() int32  { return r.Right - r.Left }
func (r Rect) Height() int32 { return r.Bottom - r.Top }

type monitorInfo struct {
	CbSize    uint32
	RcMonitor Rect
	RcWork    Rect
	DwFlags   uint32
}

const (
	GWLStyle   int32 = -16
	GWLExStyle int32 = -20

	WSPopup       uint32 = 0x80000000
	WSChild       uint32 = 0x40000000
	WSVisible     uint32 = 0x10000000
	WSCaption     uint32 = 0x00C00000
	WSSysMenu     uint32 = 0x00080000
	WSThickFrame  uint32 = 0x00040000
	WSMinimizeBox uint32 = 0x00020000
	WSMaximizeBox uint32 = 0x00010000

	WSExToolWindow uint32 = 0x00000080
	WSExAppWindow  uint32 = 0x00040000
	WSExLayered    uint32 = 0x00080000
	WSExNoActivate uint32 = 0x08000000

	LWAAlpha uint32 = 0x2

	SMTONormal      uint32 = 0x0
	SMTOAbortIfHung uint32 = 0x2

	GAParent   uint32 = 1
	GWHwndNext uint32 = 2
	HWNDBottom HWND   = 1

	SWPNoSize       uint32 = 0x0001
	SWPNoMove       uint32 = 0x0002
	SWPNoActivate   uint32 = 0x0010
	SWPFrameChanged uint32 = 0x0020
	SWPShowWindow   uint32 = 0x0040

	SWHide int32 = 0

	RDWInvalidate  uint32 = 0x0001
	RDWErase       uint32 = 0x0004
	RDWAllChildren uint32 = 0x0080
	RDWUpdateNow   uint32 = 0x0100

	DWMWACloaked uint32 = 14

	EventObjectCreate  uint32 = 0x8000
	EventObjectReorder uint32 = 0x8004
	WinEventOutOfCtx   uint32 = 0x0000
	ObjIDWindow        int32  = 0
)
