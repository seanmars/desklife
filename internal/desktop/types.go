package desktop

type Mode string

const (
	ModeRaised24H2 Mode = "raised_24h2"
	ModeClassic    Mode = "classic"
	ModeDetached   Mode = "detached"
)

type Bounds struct {
	X      int32 `json:"x"`
	Y      int32 `json:"y"`
	Width  int32 `json:"width"`
	Height int32 `json:"height"`
}

func (b Bounds) IsEmpty() bool {
	return b.Width <= 0 || b.Height <= 0
}

type PauseReason string

const (
	PauseNone       PauseReason = ""
	PauseManual     PauseReason = "manual"
	PauseFullscreen PauseReason = "fullscreen"
	PauseMaximized  PauseReason = "maximized"
)

type IconRect [4]int32

type Icons struct {
	Visible bool       `json:"visible"`
	Rects   []IconRect `json:"rects"`
}

func NoIcons() Icons {
	return Icons{Rects: []IconRect{}}
}
