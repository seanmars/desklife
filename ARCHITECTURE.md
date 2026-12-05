# DeskLife 系統架構設計文件

> **目標**：建立一款輕量化的 Windows 動態客製化桌布軟體。啟動時以 **WebView2（Vite + Vue 3 + TypeScript + pnpm）** 替換系統桌布底層，並透過 **Tauri v2（Rust + Win32 API）** 提供控制介面、系統托盤、桌面圖示感知與全螢幕自動暫停能力。
>
> **技術基準**：完整對齊 `webview2-desktop-wallpaper-guide.md` 的 Windows 10 / Windows 11（含 24H2+ 抬高的桌面）嵌入規範。

---

## 1. 產品範圍與設計原則

| 面向 | 第一版（v1）範圍 | 擴充預留 |
| --- | --- | --- |
| **桌布客製化形式** | 內建可客製化 Vue 動態背景主題 + 桌面小工具（時鐘、狀態卡片、文字等）排版與調參 | 未來可擴充自訂圖片/影片背景或外部主題包 |
| **互動能力** | 動態視覺呈現 + 感知真實桌面圖示座標（`SysListView32`）以支援避讓或碰撞互動 | 未來可按需加上全域低階滑鼠 Hook |
| **螢幕支援** | 專注單一**主螢幕**穩定運作 | 設定檔與後端 Host Manager 皆以 `MonitorId` 抽象，便於擴充多螢幕 |
| **常駐效能原則** | 關閉控制面板即**銷毀控制視窗**（僅留托盤 + 桌布視窗）；前景全螢幕/最大化時自動暫停動畫 | 支援手動暫停與省電模式 |

---

## 2. 整體系統分層架構

整體分為「**前端雙入口（Vue 3 + TS）**」、「**Tauri 協調與 IPC 層**」與「**Rust Windows 底層引擎**」三層：

```mermaid
flowchart TD
    subgraph Frontend["前端層 (Vite MPA + Vue 3 + TypeScript)"]
        CP["控制面板 (index.html)\n主題切換 / 參數調整 / 小工具排版\n關閉即銷毀視窗省記憶體"]
        WP["桌布渲染器 (wallpaper.html)\n背景引擎 + 小工具畫布\n接收圖示座標與暫停狀態"]
    end

    subgraph TauriCore["Tauri v2 應用核心 (Rust)"]
        IPC["IPC Commands & Events\n設定同步 / 即時預覽 / 狀態推送"]
        CFG["Config Manager\nJSON 設定檔存取與版本遷移"]
        TRAY["System Tray & Lifecycle\n單實例鎖 / 開機自啟 / 優雅退出"]
        HOST["WallpaperHostManager\n依 MonitorId 管理桌布宿主生命週期"]
    end

    subgraph Win32Engine["Windows 底層引擎 (Rust windows crate)"]
        ATTACH["Desktop Attacher\n偵測經典/24H2+結構\n0x052C + SetParent + WS_EX_LAYERED"]
        GUARD["Z-Order Guard\nSetWinEventHook + 輪詢守衛"]
        ICONS["IconReader\n跨進程讀取 SysListView32 圖示"]
        FG["Foreground Monitor\n全螢幕/最大化 + DWMWA_CLOAKED 偵測"]
        WATCH["Watchdog\nExplorer 重啟 / WebView2 崩潰自癒與熔斷"]
    end

    subgraph OS["Windows 桌面環境"]
        EXPLORER["Explorer (Progman / SHELLDLL_DefView / WorkerW)"]
    end

    CP <--> IPC
    WP <--> IPC
    IPC <--> CFG
    IPC <--> HOST
    TRAY --> HOST
    TRAY --> CP

    HOST --> ATTACH
    HOST --> GUARD
    HOST --> ICONS
    HOST --> FG
    HOST --> WATCH

    ATTACH --> EXPLORER
    GUARD --> EXPLORER
    ICONS --> EXPLORER
    FG --> EXPLORER
```

### 關鍵架構決策：多入口（MPA）而非單頁路由（SPA）

Vite 打包為兩個獨立 HTML 入口：
- `index.html`（控制面板）：載入設定表單、元件庫、色盤、排版預覽器；平常不常駐。
- `wallpaper.html`（桌布視窗）：只打包桌布渲染引擎、背景主題與小工具，零控制面板 UI 依賴，將常駐記憶體與啟動時間壓到最低。

---

## 3. 關鍵風險防線：桌布宿主雙方案抽象

在 `webview2-desktop-wallpaper-guide.md` 中強調「應先 `AttachToDesktop()` 再初始化 WebView2」。由於 Tauri 建立 `WebviewWindow` 會同時初始化視窗與 WebView2，且 `tao/wry` 在視窗改為 `WS_CHILD + WS_EX_LAYERED` 後（特別是 Win11 24H2+）可能產生事件迴圈或 resize 同步摩擦，後端設計一層 `WallpaperSurface` Trait 隔離實作細節：

- **方案 A（Phase 0 首選）**：使用 Tauri 原生第二視窗（`WebviewWindowBuilder`），以 `decorations(false)`、`skip_taskbar(true)`、`visible(false)`、**關閉 `transparent`** 建立後，取出原生 `HWND` 執行 `AttachToDesktop()`，再透過 Tauri Events 直接通訊。
- **方案 B（架構預留備案）**：若 PoC 在 Win11 24H2+ 遇到 `tao/wry` 無法克服的渲染或重建異常，僅替換 `WallpaperSurface` 的實作，改由 Rust 直接用 `windows` + `webview2-com` 建立原生 Win32 桌布視窗，完整 1:1 還原指南生命週期；上層的設定檔、控制面板、圖示讀取與前景偵測**完全不需改動**。

---

## 4. 專案目錄結構

```text
desklife/
├── index.html                        # 控制面板入口 (Control Panel)
├── wallpaper.html                    # 桌布渲染入口 (Wallpaper Canvas)
├── vite.config.ts                    # Vite MPA 多入口設定
├── tsconfig.json
├── package.json
├── src/
│   ├── shared/                       # 控制面板與桌布共用層
│   │   ├── types/                    # Config / Wallpaper / Monitor 型別 (對應 Rust Serde)
│   │   └── ipc/                      # 型別安全的 Tauri invoke / event 封裝
│   ├── themes/                       # 內建動態背景主題 (Schema 驅動)
│   ├── widgets/                      # 內建桌面小工具系統 (Schema 驅動)
│   ├── control/                      # 控制面板專屬程式
│   └── wallpaper/                    # 桌布渲染器專屬程式 (極簡無多餘依賴)
└── src-tauri/
    ├── Cargo.toml
    ├── tauri.conf.json
    ├── build.rs                      # 嵌入客製化 app.manifest
    ├── app.manifest                  # 宣告 PerMonitorV2 與 Win7-11 supportedOS GUID
    └── src/
        ├── main.rs
        ├── lib.rs
        ├── commands/                 # Tauri IPC Commands
        ├── tray.rs                   # 系統托盤與控制視窗生命週期
        ├── host/                     # WallpaperHostManager + WallpaperSurface 抽象
        └── desktop/                  # Win32 底層引擎 (attach / zorder / icon / foreground / watchdog)
```

---

## 5. IPC 介面與資料模型

### IPC Commands & Events

| 類型 | 名稱 | 方向 | 用途與載荷說明 |
| --- | --- | --- | --- |
| Command | `get_host_status` | 控制面板 → Rust | 取得目前桌面結構模式（Classic / Raised 24H2+）、螢幕實體尺寸與掛載狀態 |
| Command | `set_manual_pause` | 控制面板/托盤 → Rust | 手動暫停或恢復桌布動畫 |
| Command | `reattach_wallpaper` | 控制面板/托盤 → Rust | 強制重新掛載桌布（除錯與緊急復原用） |
| Command | `apply_preview_settings` | 控制面板 → Rust | 即時將背景／文字參數推送至桌布視窗 |
| Command | `wallpaper_ready` | 桌布 → Rust | 桌布 Vue 掛載完成後的握手訊號，觸發 Rust 推送初始狀態 |
| Event | `wallpaper:settings` | Rust → 桌布 | 推送目前主題與顯示參數 |
| Event | `wallpaper:pause` | Rust → 桌布 | `{ paused: boolean, reason: string }` |
| Event | `wallpaper:icons` | Rust → 桌布 | `{ visible: boolean, rects: [l, t, r, b][] }`（實體像素） |

---

## 6. 對應指南避坑清單的 Rust 實作對照

| 指南章節與坑點 | DeskLife 架構對應解方 |
| --- | --- |
| `app.manifest` | `src-tauri/build.rs` 明確嵌入包含 `PerMonitorV2` 與 Win7–11 `supportedOS` GUID 的 `app.manifest` |
| 兩種桌面結構 | `desktop/attach.rs` 偵測 `Progman` 下是否直接存在 `SHELLDLL_DefView`，自動切換 24H2+ 分層子視窗或經典 `WorkerW` |
| 防桌布覆蓋 | `desktop/zorder_guard.rs` 註冊 `SetWinEventHook` + 400ms 輪詢 `EnsureZOrder` |
| 崩潰自癒與熔斷 | `desktop/watchdog.rs` 監聽視窗銷毀與 Explorer 重啟，延遲 1 秒重建；60 秒內超過 5 次即熔斷 |
| 前景全螢幕誤判 | `desktop/foreground.rs` 檢查 `IsWindowVisible`、`DWMWA_CLOAKED`（屬性 14）、排除外殼視窗類別 |
| 優雅退出無殘影 | 攔截退出事件，依序 `UnhookWinEvent` → 釋放資源 → `SetParent(0)` → 隱藏 → `RedrawWindow` |

---

## 7. 分階段實作路線圖

- **Phase 0（PoC 驗證）**：建立 Tauri v2 + Vite MPA + Vue 3 + TS 專案、嵌入 `app.manifest`、實作桌面底層掛載與 Z-Order 守衛、托盤、控制面板即時互動與優雅退出還原。
- **Phase 1（系統感知與自癒）**：實作 `IconReader` 圖示座標推送、`ForegroundMonitor` 自動暫停、`Watchdog` 自動重掛與熔斷。
- **Phase 2（主題引擎與控制面板）**：實作設定持久化、Schema 驅動主題與小工具系統、即時預覽控制面板與關閉即銷毀。
- **Phase 3（收尾與打包）**：開機自啟、日誌、DPI/休眠復原驗證與安裝包建置。
