package main

import (
	"github.com/wailsapp/wails/v3/pkg/application"
)

const controlWindowName = "control"

type controlWindow struct {
	app *application.App
}

// open focuses the existing control panel or creates a new one. Closing the
// panel destroys it, so the background process only keeps the wallpaper alive.
func (c *controlWindow) open() {
	if existing, ok := c.app.Window.GetByName(controlWindowName); ok {
		existing.UnMinimise()
		existing.Show()
		existing.Focus()
		return
	}
	c.app.Window.NewWithOptions(application.WebviewWindowOptions{
		Name:             controlWindowName,
		Title:            "DeskLife 控制面板",
		Width:            960,
		Height:           780,
		MinWidth:         760,
		MinHeight:        560,
		InitialPosition:  application.WindowCentered,
		BackgroundColour: application.NewRGB(2, 6, 23),
		URL:              "/",
	})
}
