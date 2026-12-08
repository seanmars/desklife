package main

import (
	"desklife/internal/host"

	"github.com/wailsapp/wails/v3/pkg/application"
)

func setupTray(app *application.App, svc *host.Service, controls *controlWindow) {
	menu := application.NewMenu()
	menu.Add("開啟控制面板").OnClick(func(*application.Context) { controls.open() })
	menu.Add("暫停 / 恢復動畫").OnClick(func(*application.Context) { svc.ToggleManualPause() })
	menu.Add("重新掛載桌布").OnClick(func(*application.Context) { svc.Reattach() })
	menu.AddSeparator()
	menu.Add("退出並還原桌布").OnClick(func(*application.Context) { app.Quit() })

	tray := app.SystemTray.New()
	tray.SetIcon(trayIcon)
	tray.SetTooltip("DeskLife 動態桌布")
	tray.SetMenu(menu)
	tray.OnClick(controls.open)
}
