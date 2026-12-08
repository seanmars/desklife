package config

import (
	"os"
	"path/filepath"
	"testing"
)

func TestLoadMissingFileReturnsDefaults(t *testing.T) {
	cfg, err := Load(filepath.Join(t.TempDir(), "missing.json"))
	if err != nil {
		t.Fatalf("Load returned error: %v", err)
	}
	if cfg.PrimaryMonitor().ThemeID != "aurora" {
		t.Fatalf("ThemeID = %q, want aurora", cfg.PrimaryMonitor().ThemeID)
	}
}

func TestSaveAndLoadRoundTrip(t *testing.T) {
	path := filepath.Join(t.TempDir(), "nested", "config.json")
	cfg := Default()
	cfg.General.ShowDebugBadge = true
	primary := cfg.Monitors[PrimaryMonitorID]
	primary.ThemeID = "particles"
	cfg.Monitors[PrimaryMonitorID] = primary

	if err := Save(path, cfg); err != nil {
		t.Fatalf("Save returned error: %v", err)
	}
	loaded, err := Load(path)
	if err != nil {
		t.Fatalf("Load returned error: %v", err)
	}
	if !loaded.General.ShowDebugBadge {
		t.Fatal("ShowDebugBadge = false, want true")
	}
	if loaded.PrimaryMonitor().ThemeID != "particles" {
		t.Fatalf("ThemeID = %q, want particles", loaded.PrimaryMonitor().ThemeID)
	}
	if _, err := os.Stat(path + ".tmp"); !os.IsNotExist(err) {
		t.Fatal("temp file still exists after Save")
	}
}

func TestLoadCorruptFileFallsBackToDefaults(t *testing.T) {
	path := filepath.Join(t.TempDir(), "config.json")
	if err := os.WriteFile(path, []byte("{not json"), 0o644); err != nil {
		t.Fatal(err)
	}
	cfg, err := Load(path)
	if err == nil {
		t.Fatal("Load returned nil error for corrupt file")
	}
	if len(cfg.PrimaryMonitor().Widgets) != 3 {
		t.Fatalf("widgets = %d, want default 3", len(cfg.PrimaryMonitor().Widgets))
	}
}

func TestLoadPartialFileKeepsDefaultsAndNormalizes(t *testing.T) {
	path := filepath.Join(t.TempDir(), "config.json")
	raw := `{"general":{"showIconOverlay":true},"monitors":{"primary":{"themeId":"waves","widgets":null}}}`
	if err := os.WriteFile(path, []byte(raw), 0o644); err != nil {
		t.Fatal(err)
	}
	cfg, err := Load(path)
	if err != nil {
		t.Fatalf("Load returned error: %v", err)
	}
	if !cfg.General.ShowIconOverlay || !cfg.General.PauseOnFullscreen {
		t.Fatalf("general = %+v, want overlay on and default pause flags kept", cfg.General)
	}
	primary := cfg.PrimaryMonitor()
	if primary.ThemeID != "waves" {
		t.Fatalf("ThemeID = %q, want waves", primary.ThemeID)
	}
	if primary.Widgets == nil || primary.ThemeOptions == nil {
		t.Fatal("Normalize left nil widgets or theme options")
	}
	if cfg.SchemaVersion != SchemaVersion {
		t.Fatalf("SchemaVersion = %d, want %d", cfg.SchemaVersion, SchemaVersion)
	}
}

func TestNormalizeAddsMissingPrimaryMonitor(t *testing.T) {
	cfg := AppConfig{}
	cfg.Normalize()
	if _, ok := cfg.Monitors[PrimaryMonitorID]; !ok {
		t.Fatal("Normalize did not add primary monitor")
	}
}
