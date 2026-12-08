package logger

import (
	"fmt"
	"io"
	"log/slog"
	"os"
	"path/filepath"

	"desklife/internal/config"
)

const (
	fileName    = "desklife.log"
	maxLogBytes = 2 * 1024 * 1024
)

type Logger struct {
	path string
	file *os.File
}

func DefaultDir() (string, error) {
	dir, err := os.UserCacheDir()
	if err != nil {
		return "", fmt.Errorf("無法取得日誌目錄: %w", err)
	}
	return filepath.Join(dir, config.AppIdentifier, "logs"), nil
}

// Init installs a slog default logger that writes to the log file and stderr.
func Init(dir string) (*Logger, error) {
	if err := os.MkdirAll(dir, 0o755); err != nil {
		return nil, fmt.Errorf("建立日誌目錄失敗: %w", err)
	}
	path := filepath.Join(dir, fileName)
	rotateIfTooLarge(path)

	file, err := os.OpenFile(path, os.O_CREATE|os.O_APPEND|os.O_WRONLY, 0o644)
	if err != nil {
		return nil, fmt.Errorf("開啟日誌檔失敗: %w", err)
	}
	handler := slog.NewTextHandler(io.MultiWriter(file, os.Stderr), &slog.HandlerOptions{Level: slog.LevelInfo})
	slog.SetDefault(slog.New(handler))
	return &Logger{path: path, file: file}, nil
}

func rotateIfTooLarge(path string) {
	info, err := os.Stat(path)
	if err != nil || info.Size() <= maxLogBytes {
		return
	}
	backup := path + ".old"
	_ = os.Remove(backup)
	_ = os.Rename(path, backup)
}

func (l *Logger) Path() string {
	if l == nil {
		return ""
	}
	return l.path
}

func (l *Logger) Close() {
	if l != nil && l.file != nil {
		_ = l.file.Close()
	}
}
