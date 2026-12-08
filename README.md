# DeskLife

Windows 動態桌布.以 WebView2 取代系統桌布底層,桌面圖示仍顯示在最上層.技術細節請見 [webview2-desktop-wallpaper-guide.md](webview2-desktop-wallpaper-guide.md).

## 技術組成

- 後端:Go + [Wails v3](https://v3.wails.io/) (Win32 桌面掛載,托盤,單實例,開機自動啟動)
- 前端:Vue 3 + TypeScript + Tailwind CSS v4 + Pinia,以 Vite 建置,套件管理使用 pnpm
- 品質工具:oxlint + ESLint,Prettier,vue-tsc,Vitest,`go vet`,`go test`

## 目錄結構

```
main.go, tray.go, controlwindow.go   應用程式進入點,托盤與控制面板視窗
internal/win32      user32 / kernel32 / dwmapi 呼叫
internal/desktop    桌面掛載,Z-Order 守衛,圖示讀取,前景偵測
internal/host       綁定給前端的 Service 與輪詢流程
internal/watchdog   自動重新掛載與熔斷邏輯
internal/config     設定檔結構,預設值,原子寫入
internal/logger     日誌檔
frontend/src/control    控制面板 (index.html)
frontend/src/wallpaper  桌布渲染頁 (wallpaper.html)
frontend/src/themes     背景主題
frontend/src/widgets    桌面小工具
```

## 開發指令

| 指令 | 說明 |
| --- | --- |
| `wails3 dev` | 開發模式 (前端熱更新) |
| `wails3 build` | 建置 `bin/desklife.exe` |
| `wails3 package` | 產生 NSIS 安裝檔 |
| `wails3 task check` | 產生 bindings,lint,type-check,單元測試 |
| `wails3 task lint` / `typecheck` / `test` | 個別執行檢查 |
| `pnpm install` | 在 root 安裝前端依賴 |
| `pnpm dev` / `build` | 等同 `wails3 dev` / `wails3 build` |
| `pnpm dev:frontend` / `build:frontend` / `lint` / `type-check` | 在 root 執行 `frontend/` 對應的 script |

請用 `wails3 dev` 或 `wails3 build` 建置.直接 `go build` 不會嵌入 manifest,Win11 24H2 的桌布掛載會失敗.

## 設定與日誌位置

- 設定檔:`%APPDATA%\app.seanmars.desklife\config.json`
- 日誌:`%LOCALAPPDATA%\app.seanmars.desklife\logs\desklife.log`
