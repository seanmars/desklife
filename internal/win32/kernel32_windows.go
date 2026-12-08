package win32

import (
	"unsafe"

	"golang.org/x/sys/windows"
)

var (
	kernel32 = windows.NewLazySystemDLL("kernel32.dll")

	procVirtualAllocEx = kernel32.NewProc("VirtualAllocEx")
	procVirtualFreeEx  = kernel32.NewProc("VirtualFreeEx")
)

const processVMAccess = windows.PROCESS_VM_OPERATION | windows.PROCESS_VM_READ | windows.PROCESS_VM_WRITE

type RemoteBuffer struct {
	process windows.Handle
	address uintptr
}

func OpenRemoteBuffer(pid uint32, size uintptr) (*RemoteBuffer, error) {
	process, err := windows.OpenProcess(processVMAccess, false, pid)
	if err != nil {
		return nil, err
	}
	addr, _, callErr := procVirtualAllocEx.Call(
		uintptr(process), 0, size,
		windows.MEM_COMMIT|windows.MEM_RESERVE, windows.PAGE_READWRITE,
	)
	if addr == 0 {
		_ = windows.CloseHandle(process)
		return nil, callErr
	}
	return &RemoteBuffer{process: process, address: addr}, nil
}

func (b *RemoteBuffer) Address() uintptr {
	return b.address
}

func (b *RemoteBuffer) WriteRect(r Rect) error {
	return windows.WriteProcessMemory(b.process, b.address, (*byte)(unsafe.Pointer(&r)), unsafe.Sizeof(r), nil)
}

func (b *RemoteBuffer) ReadRect() (Rect, error) {
	var r Rect
	err := windows.ReadProcessMemory(b.process, b.address, (*byte)(unsafe.Pointer(&r)), unsafe.Sizeof(r), nil)
	return r, err
}

func (b *RemoteBuffer) Close() {
	if b.address != 0 {
		_, _, _ = procVirtualFreeEx.Call(uintptr(b.process), b.address, 0, windows.MEM_RELEASE)
		b.address = 0
	}
	if b.process != 0 {
		_ = windows.CloseHandle(b.process)
		b.process = 0
	}
}
