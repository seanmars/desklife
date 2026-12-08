package config

import (
	"encoding/json"
	"errors"
	"fmt"
	"io/fs"
	"os"
	"path/filepath"
)

const (
	AppIdentifier = "app.seanmars.desklife"
	fileName      = "config.json"
)

func DefaultPath() (string, error) {
	dir, err := os.UserConfigDir()
	if err != nil {
		return "", fmt.Errorf("無法取得設定目錄: %w", err)
	}
	return filepath.Join(dir, AppIdentifier, fileName), nil
}

// Load never fails: a missing or broken file falls back to defaults, and the
// returned error only reports why the fallback happened.
func Load(path string) (AppConfig, error) {
	raw, err := os.ReadFile(path)
	if errors.Is(err, fs.ErrNotExist) {
		return Default(), nil
	}
	if err != nil {
		return Default(), fmt.Errorf("讀取設定檔失敗: %w", err)
	}

	cfg := Default()
	cfg.Monitors = nil
	if err := json.Unmarshal(raw, &cfg); err != nil {
		return Default(), fmt.Errorf("設定檔解析失敗,回退預設值: %w", err)
	}
	cfg.Normalize()
	return cfg, nil
}

// Save writes to a temp file first and renames it over the target, so a crash
// mid-write never leaves a truncated config behind.
func Save(path string, cfg AppConfig) error {
	if err := os.MkdirAll(filepath.Dir(path), 0o755); err != nil {
		return fmt.Errorf("建立設定目錄失敗: %w", err)
	}
	payload, err := json.MarshalIndent(cfg, "", "  ")
	if err != nil {
		return fmt.Errorf("序列化設定檔失敗: %w", err)
	}
	tmp := path + ".tmp"
	if err := os.WriteFile(tmp, payload, 0o644); err != nil {
		return fmt.Errorf("寫入暫存設定檔失敗: %w", err)
	}
	if err := os.Rename(tmp, path); err != nil {
		return fmt.Errorf("原子替換設定檔失敗: %w", err)
	}
	return nil
}
