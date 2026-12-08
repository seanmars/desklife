package main

import (
	"embed"
	"log/slog"
	"os"

	"desklife/internal/config"
	"desklife/internal/host"
	"desklife/internal/logger"

	"github.com/wailsapp/wails/v3/pkg/application"
)

//go:embed all:frontend/dist
var assets embed.FS

//go:embed build/appicon.png
var trayIcon []byte

func main() {
	logDir, err := logger.DefaultDir()
	if err != nil {
		slog.Error("無法取得日誌目錄", "error", err)
	}
	log, err := logger.Init(logDir)
	if err != nil {
		slog.Error("日誌初始化失敗", "error", err)
	}
	defer log.Close()

	configPath, err := config.DefaultPath()
	if err != nil {
		slog.Error("無法取得設定檔路徑", "error", err)
		os.Exit(1)
	}
	cfg, err := config.Load(configPath)
	if err != nil {
		slog.Warn("設定檔載入異常", "error", err)
	}
	slog.Info("設定檔已載入", "path", configPath)

	var controls *controlWindow
	app := application.New(application.Options{
		Name:        "DeskLife",
		Description: "DeskLife - WebView2 Live Desktop Wallpaper",
		Assets: application.AssetOptions{
			Handler: application.AssetFileServerFS(assets),
		},
		SingleInstance: &application.SingleInstanceOptions{
			UniqueID: config.AppIdentifier,
			OnSecondInstanceLaunch: func(application.SecondInstanceData) {
				controls.open()
			},
		},
		Windows: application.WindowsOptions{
			DisableQuitOnLastWindowClosed: true,
		},
	})
	controls = &controlWindow{app: app}

	svc := host.New(host.Options{
		App:        app,
		Config:     cfg,
		ConfigPath: configPath,
		LogDir:     logDir,
		LogPath:    log.Path(),
	})
	app.RegisterService(application.NewService(svc))
	setupTray(app, svc, controls)

	if cfg.General.OpenControlOnStart && !host.IsAutostartLaunch(os.Args[1:]) {
		controls.open()
	}

	if err := app.Run(); err != nil {
		slog.Error("DeskLife 執行失敗", "error", err)
		os.Exit(1)
	}
}
