# desklife-theme

這個 project 用來測試和開發 DeskLife 的動態桌布主題.主題在這裡完成後,再移植到 `frontend/src/themes/`.

技術組成:Vue 3 + TypeScript + vue-router + Pinia,以 Vite 建置.

## 主題規則

- 每一個主題都是 left sidebar 的一個 item.
- Overview 頁面列出所有主題.
- 點擊 left sidebar 的 item 或 Overview 的主題,都會切換到該主題頁面.
- 主題清單只有一個來源:`src/router/index.ts` 的 `routes`.left sidebar 和 Overview 都透過 `src/composables/useNavItems.ts` 從 `routes` 讀取,不另外維護清單.
- left sidebar 顯示所有有 `meta.title` 的 route.Overview 只顯示 `meta.theme` 為 `true` 的 route.

## 新增主題

1. 建立 `src/themes/<name>/<Name>Theme.vue`.目錄結構與 `frontend/src/themes/` 一致,方便移植.
2. 在 `src/router/index.ts` 的 `routes` 加一筆 route:
   - `path`:`/<name>`
   - `name`:`<name>`
   - `component`:使用 lazy loading,`() => import('@/themes/<name>/<Name>Theme.vue')`
   - `meta.title`:顯示在 left sidebar 和 Overview 的名稱
   - `meta.theme`:設為 `true`,Overview 才會列出這個主題
3. 確認 left sidebar 和 Overview 都出現新主題,點擊後可以切換.

## 目錄結構

```
src/layouts/BaseLayout.vue     left sidebar + main content
src/components/AppSidebar.vue  從 routes 產生 sidebar item
src/views/OverviewView.vue     所有主題的總覽
src/composables/useNavItems.ts 從 routes 產生 sidebar item 與主題清單
src/themes/                    主題元件
src/router/index.ts            routes 與 RouteMeta 型別
src/__tests__/                 Vitest 測試
```

## 指令

在 `desklife-theme/` 執行,或在 root 使用 `pnpm dev:pg` / `build:pg` / `lint:pg` / `type-check:pg`.

| 指令 | 說明 |
| --- | --- |
| `pnpm dev` | 開發模式 |
| `pnpm test:unit --run` | 執行測試 |
| `pnpm type-check` | vue-tsc 型別檢查 |
| `pnpm lint` | oxlint + ESLint |
| `pnpm format` | oxfmt 格式化 `src/` |
| `pnpm build` | 型別檢查並建置 |

## 完成條件

- `test:unit`,`type-check`,`lint`,`build` 全部通過.
- 執行 `pnpm format`.格式:不加分號,使用單引號.
- 測試的 route component 使用 render function (`h(...)`),不使用 `template` 字串.預設的 Vue build 沒有 template compiler.
