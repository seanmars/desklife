<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref } from "vue";
import type { UnlistenFn } from "@tauri-apps/api/event";
import type {
  AppConfig,
  HostStatus,
  IconsPayload,
  MonitorWallpaperConfig,
  WidgetAnchor,
  WidgetInstance,
} from "../shared/types/wallpaper";
import {
  detachWallpaper,
  getConfig,
  getHostStatus,
  getIcons,
  onHostStatus,
  onWallpaperIcons,
  openConfigDir,
  openLogDir,
  previewConfig,
  reattachWallpaper,
  resetConfig,
  saveConfig,
  setAutostart,
  setManualPause,
} from "../shared/ipc/wallpaper";
import { getThemeDefinition, THEME_REGISTRY } from "../themes/registry";
import {
  createWidgetInstance,
  getWidgetDefinition,
  WIDGET_REGISTRY,
} from "../widgets/registry";
import SchemaForm from "./components/SchemaForm.vue";
import LayoutEditor from "./components/LayoutEditor.vue";

type TabId = "themes" | "widgets" | "system";

const activeTab = ref<TabId>("themes");
const status = ref<HostStatus | null>(null);
const config = ref<AppConfig | null>(null);
const icons = ref<IconsPayload>({ visible: false, rects: [] });
const selectedWidgetId = ref<string | null>(null);
const busy = ref(false);
const saveState = ref<"idle" | "saving" | "saved">("idle");
const message = ref("");

let saveTimer = 0;
let unlistenStatus: UnlistenFn | null = null;
let unlistenIcons: UnlistenFn | null = null;

const primaryWallpaper = computed<MonitorWallpaperConfig | null>(
  () => config.value?.monitors.primary ?? null,
);

const activeThemeDef = computed(() =>
  getThemeDefinition(primaryWallpaper.value?.themeId ?? "aurora"),
);

const selectedWidget = computed<WidgetInstance | null>(() => {
  const list = primaryWallpaper.value?.widgets ?? [];
  return list.find((w) => w.id === selectedWidgetId.value) ?? list[0] ?? null;
});

const selectedWidgetDef = computed(() =>
  selectedWidget.value ? getWidgetDefinition(selectedWidget.value.type) : undefined,
);

const anchorOptions: { label: string; value: WidgetAnchor }[] = [
  { label: "置中 (center)", value: "center" },
  { label: "左上 (top-left)", value: "top-left" },
  { label: "右上 (top-right)", value: "top-right" },
  { label: "左下 (bottom-left)", value: "bottom-left" },
  { label: "右下 (bottom-right)", value: "bottom-right" },
];

function cloneConfig(c: AppConfig): AppConfig {
  return JSON.parse(JSON.stringify(c)) as AppConfig;
}

async function pushPreviewAndDebouncedSave(immediateSave = false) {
  if (!config.value) return;
  const payload = cloneConfig(config.value);

  try {
    await previewConfig(payload);
  } catch (err) {
    message.value = String(err);
    return;
  }

  clearTimeout(saveTimer);
  if (immediateSave) {
    await persistNow();
  } else {
    saveState.value = "saving";
    saveTimer = window.setTimeout(() => {
      void persistNow();
    }, 450);
  }
}

async function persistNow() {
  if (!config.value) return;
  saveState.value = "saving";
  try {
    await saveConfig(cloneConfig(config.value));
    saveState.value = "saved";
  } catch (err) {
    message.value = String(err);
    saveState.value = "idle";
  }
}

function selectTheme(themeId: string) {
  const wp = primaryWallpaper.value;
  if (!wp) return;
  const def = getThemeDefinition(themeId);
  wp.themeId = def.id;
  wp.themeOptions = { ...def.defaultOptions };
  void pushPreviewAndDebouncedSave(true);
}

function updateThemeOption(key: string, value: unknown) {
  const wp = primaryWallpaper.value;
  if (!wp) return;
  wp.themeOptions[key] = value;
  void pushPreviewAndDebouncedSave(false);
}

function addWidget(type: string) {
  const wp = primaryWallpaper.value;
  if (!wp) return;
  const inst = createWidgetInstance(type);
  wp.widgets.push(inst);
  selectedWidgetId.value = inst.id;
  void pushPreviewAndDebouncedSave(true);
}

function removeWidget(id: string) {
  const wp = primaryWallpaper.value;
  if (!wp) return;
  wp.widgets = wp.widgets.filter((w) => w.id !== id);
  if (selectedWidgetId.value === id) {
    selectedWidgetId.value = wp.widgets[0]?.id ?? null;
  }
  void pushPreviewAndDebouncedSave(true);
}

function moveWidget(id: string, x: number, y: number) {
  const wp = primaryWallpaper.value;
  if (!wp) return;
  const target = wp.widgets.find((w) => w.id === id);
  if (!target) return;
  target.layout.x = x;
  target.layout.y = y;
  void pushPreviewAndDebouncedSave(false);
}

function updateSelectedWidgetProp(key: string, value: unknown) {
  if (!selectedWidget.value) return;
  selectedWidget.value.props[key] = value;
  void pushPreviewAndDebouncedSave(false);
}

async function handleReattach() {
  busy.value = true;
  message.value = "";
  try {
    status.value = await reattachWallpaper();
  } catch (err) {
    message.value = String(err);
  } finally {
    busy.value = false;
  }
}

async function handleDetach() {
  busy.value = true;
  message.value = "";
  try {
    status.value = await detachWallpaper();
  } catch (err) {
    message.value = String(err);
  } finally {
    busy.value = false;
  }
}

async function handleTogglePause() {
  if (!status.value) return;
  busy.value = true;
  try {
    status.value = await setManualPause(!status.value.manualPaused);
  } catch (err) {
    message.value = String(err);
  } finally {
    busy.value = false;
  }
}

async function handleResetConfig() {
  busy.value = true;
  message.value = "";
  try {
    config.value = await resetConfig();
    selectedWidgetId.value =
      config.value.monitors.primary?.widgets[0]?.id ?? null;
    saveState.value = "saved";
  } catch (err) {
    message.value = String(err);
  } finally {
    busy.value = false;
  }
}

async function handleToggleAutostart(event: Event) {
  const checked = (event.target as HTMLInputElement).checked;
  busy.value = true;
  message.value = "";
  try {
    status.value = await setAutostart(checked);
    if (config.value) {
      config.value.general.launchAtStartup = status.value.autostartEnabled;
    }
  } catch (err) {
    message.value = String(err);
    if (config.value && status.value) {
      config.value.general.launchAtStartup = status.value.autostartEnabled;
    }
  } finally {
    busy.value = false;
  }
}

async function handleOpenConfigDir() {
  try {
    await openConfigDir();
  } catch (err) {
    message.value = String(err);
  }
}

async function handleOpenLogDir() {
  try {
    await openLogDir();
  } catch (err) {
    message.value = String(err);
  }
}

function modeLabel(mode: HostStatus["mode"]) {
  if (mode === "raised_24h2") return "Win11 24H2+ 抬高桌面 (Progman)";
  if (mode === "classic") return "經典結構 (WorkerW)";
  return "未掛載 (Detached)";
}

function pauseLabel(s: HostStatus) {
  if (!s.paused) return "執行中";
  if (s.pauseReason === "manual") return "已手動暫停";
  if (s.pauseReason === "fullscreen") return "自動暫停（前景全螢幕）";
  if (s.pauseReason === "maximized") return "自動暫停（前景最大化）";
  return `已暫停 (${s.pauseReason})`;
}

onMounted(async () => {
  try {
    const [st, cfg, ic] = await Promise.all([
      getHostStatus(),
      getConfig(),
      getIcons(),
    ]);
    status.value = st;
    config.value = cfg;
    icons.value = ic;
    selectedWidgetId.value = cfg.monitors.primary?.widgets[0]?.id ?? null;
  } catch (err) {
    message.value = String(err);
  }

  unlistenStatus = await onHostStatus((next) => {
    status.value = next;
  });
  unlistenIcons = await onWallpaperIcons((next) => {
    icons.value = next;
  });
});

onUnmounted(() => {
  clearTimeout(saveTimer);
  unlistenStatus?.();
  unlistenIcons?.();
});
</script>

<template>
  <main class="shell">
    <header class="header">
      <div>
        <h1>DeskLife</h1>
        <p class="subtitle">
          Windows WebView2 動態客製化桌布控制面板
          <span v-if="saveState === 'saving'" class="save-badge">儲存中…</span>
          <span v-else-if="saveState === 'saved'" class="save-badge ok"
            >已自動儲存</span
          >
        </p>
      </div>
      <div v-if="status" class="pill-group">
        <span
          class="pill"
          :class="
            status.circuitBroken
              ? 'pill-err'
              : status.attached
                ? 'pill-ok'
                : 'pill-warn'
          "
        >
          {{
            status.circuitBroken
              ? "熔斷保護中"
              : status.attached
                ? "已掛載桌布"
                : "未掛載"
          }}
        </span>
        <span v-if="status.paused" class="pill pill-warn">
          {{ pauseLabel(status) }}
        </span>
      </div>
    </header>

    <nav class="tabs">
      <button
        class="tab"
        :class="{ active: activeTab === 'themes' }"
        @click="activeTab = 'themes'"
      >
        主題與背景
      </button>
      <button
        class="tab"
        :class="{ active: activeTab === 'widgets' }"
        @click="activeTab = 'widgets'"
      >
        小工具與排版
      </button>
      <button
        class="tab"
        :class="{ active: activeTab === 'system' }"
        @click="activeTab = 'system'"
      >
        系統與掛載
      </button>
    </nav>

    <p v-if="status?.error || message" class="error-box">
      {{ status?.error || message }}
    </p>

    <!-- Tab 1: 主題與背景 -->
    <template v-if="activeTab === 'themes' && primaryWallpaper">
      <section class="card">
        <h2>選擇動態背景主題</h2>
        <div class="theme-grid">
          <button
            v-for="theme in THEME_REGISTRY"
            :key="theme.id"
            class="theme-card"
            :class="{ active: primaryWallpaper.themeId === theme.id }"
            @click="selectTheme(theme.id)"
          >
            <span
              class="swatch"
              :style="{ background: theme.previewGradient }"
            />
            <strong>{{ theme.name }}</strong>
            <span class="theme-desc">{{ theme.description }}</span>
          </button>
        </div>
      </section>

      <section class="card">
        <h2>{{ activeThemeDef.name }} — 參數微調</h2>
        <SchemaForm
          :schema="activeThemeDef.optionsSchema"
          :model-value="primaryWallpaper.themeOptions"
          @update="updateThemeOption"
        />
      </section>
    </template>

    <!-- Tab 2: 小工具與排版 -->
    <template v-if="activeTab === 'widgets' && primaryWallpaper">
      <section class="card">
        <div class="card-head">
          <h2>桌面排版預覽器</h2>
          <div class="add-group">
            <button
              v-for="def in WIDGET_REGISTRY"
              :key="def.type"
              class="btn small"
              @click="addWidget(def.type)"
            >
              + {{ def.name }}
            </button>
          </div>
        </div>

        <LayoutEditor
          :widgets="primaryWallpaper.widgets"
          :selected-id="selectedWidget?.id ?? null"
          :icons="icons"
          :screen-width="status?.screenWidth ?? 1920"
          :screen-height="status?.screenHeight ?? 1080"
          :preview-gradient="activeThemeDef.previewGradient"
          @select="(id) => (selectedWidgetId = id)"
          @move="moveWidget"
          @commit="persistNow"
        />
      </section>

      <div class="split">
        <section class="card">
          <h2>已建立小工具</h2>
          <div class="widget-list">
            <div
              v-for="w in primaryWallpaper.widgets"
              :key="w.id"
              class="widget-item"
              :class="{ active: selectedWidget?.id === w.id }"
              @click="selectedWidgetId = w.id"
            >
              <label class="check-inline" @click.stop>
                <input
                  v-model="w.enabled"
                  type="checkbox"
                  @change="pushPreviewAndDebouncedSave(true)"
                />
                <span>{{ getWidgetDefinition(w.type)?.name ?? w.type }}</span>
              </label>
              <button
                class="icon-btn"
                title="刪除小工具"
                @click.stop="removeWidget(w.id)"
              >
                ✕
              </button>
            </div>
          </div>
        </section>

        <section v-if="selectedWidget && selectedWidgetDef" class="card">
          <h2>{{ selectedWidgetDef.name }} — 屬性設定</h2>

          <div class="layout-controls">
            <div class="field">
              <label>對齊錨點</label>
              <select
                v-model="selectedWidget.layout.anchor"
                class="select-input"
                @change="pushPreviewAndDebouncedSave(true)"
              >
                <option
                  v-for="opt in anchorOptions"
                  :key="opt.value"
                  :value="opt.value"
                >
                  {{ opt.label }}
                </option>
              </select>
            </div>

            <div class="field">
              <label>
                寬度比例 ({{ Math.round(selectedWidget.layout.width * 100) }}%)
              </label>
              <input
                v-model.number="selectedWidget.layout.width"
                type="range"
                min="0.14"
                max="0.6"
                step="0.02"
                @input="pushPreviewAndDebouncedSave(false)"
              />
            </div>

            <label class="check">
              <input
                v-model="selectedWidget.avoidIcons"
                type="checkbox"
                @change="pushPreviewAndDebouncedSave(true)"
              />
              <span>自動避開桌面圖示（與圖示重疊時平滑閃避）</span>
            </label>
          </div>

          <hr class="divider" />

          <SchemaForm
            :schema="selectedWidgetDef.optionsSchema"
            :model-value="selectedWidget.props"
            @update="updateSelectedWidgetProp"
          />
        </section>
      </div>
    </template>

    <!-- Tab 3: 系統與掛載 -->
    <template v-if="activeTab === 'system' && status && config">
      <section class="card">
        <h2>桌面掛載與系統感知狀態</h2>
        <dl class="meta-grid">
          <div>
            <dt>桌面結構</dt>
            <dd>{{ modeLabel(status.mode) }}</dd>
          </div>
          <div>
            <dt>主螢幕實體尺寸</dt>
            <dd>
              {{ status.screenWidth }} × {{ status.screenHeight }} ({{
                status.screenX
              }}, {{ status.screenY }})
            </dd>
          </div>
          <div>
            <dt>桌面圖示偵測 (SysListView32)</dt>
            <dd>
              {{
                status.iconsVisible
                  ? `已偵測 ${status.iconCount} 個圖示`
                  : "桌面圖示目前隱藏"
              }}
            </dd>
          </div>
          <div>
            <dt>動畫狀態 / 自癒重建次數</dt>
            <dd>{{ pauseLabel(status) }} · 重建 {{ status.restartCount }} 次</dd>
          </div>
          <div>
            <dt>桌布 / 父視窗 HWND</dt>
            <dd class="mono">
              {{ status.wallpaperHwnd }} → {{ status.parentHwnd }}
            </dd>
          </div>
          <div>
            <dt>設定檔位置</dt>
            <dd class="mono small-text">{{ status.configPath || "未載入" }}</dd>
          </div>
          <div>
            <dt>日誌檔位置</dt>
            <dd class="mono small-text">{{ status.logPath || "未啟用" }}</dd>
          </div>
          <div>
            <dt>開機自動啟動狀態</dt>
            <dd>{{ status.autostartEnabled ? "已啟用 (背景靜默啟動)" : "未啟用" }}</dd>
          </div>
        </dl>

        <div class="actions">
          <button class="btn primary" :disabled="busy" @click="handleReattach">
            重新掛載桌布
          </button>
          <button class="btn" :disabled="busy" @click="handleTogglePause">
            {{ status.manualPaused ? "解除手動暫停" : "手動暫停動畫" }}
          </button>
          <button class="btn danger" :disabled="busy" @click="handleDetach">
            還原原生桌布
          </button>
          <button class="btn" :disabled="busy" @click="handleOpenConfigDir">
            開啟設定資料夾
          </button>
          <button class="btn" :disabled="busy" @click="handleOpenLogDir">
            開啟日誌資料夾
          </button>
          <button class="btn" :disabled="busy" @click="handleResetConfig">
            重設為預設配置
          </button>
        </div>
      </section>

      <section class="card">
        <h2>系統行為與除錯選項</h2>
        <div class="toggles">
          <label class="check">
            <input
              :checked="status.autostartEnabled"
              :disabled="busy"
              type="checkbox"
              @change="handleToggleAutostart"
            />
            <span>開機自動啟動 DeskLife（開機登入時靜默套用桌布並常駐托盤）</span>
          </label>
          <label class="check">
            <input
              v-model="config.general.openControlOnLaunch"
              type="checkbox"
              @change="pushPreviewAndDebouncedSave(true)"
            />
            <span>手動啟動 DeskLife 時開啟控制面板</span>
          </label>
          <label class="check">
            <input
              v-model="config.general.pauseOnFullscreen"
              type="checkbox"
              @change="pushPreviewAndDebouncedSave(true)"
            />
            <span>前景全螢幕應用時自動暫停動畫</span>
          </label>
          <label class="check">
            <input
              v-model="config.general.pauseOnMaximized"
              type="checkbox"
              @change="pushPreviewAndDebouncedSave(true)"
            />
            <span>前景視窗最大化時自動暫停動畫</span>
          </label>
          <label class="check">
            <input
              v-model="config.general.showIconOverlay"
              type="checkbox"
              @change="pushPreviewAndDebouncedSave(true)"
            />
            <span>在桌布上顯示桌面圖示偵測框（SysListView32 除錯用）</span>
          </label>
          <label class="check">
            <input
              v-model="config.general.showDebugBadge"
              type="checkbox"
              @change="pushPreviewAndDebouncedSave(true)"
            />
            <span>顯示右下角 DPI 與狀態除錯標籤</span>
          </label>
        </div>
      </section>
    </template>

    <footer class="footer">
      關閉此視窗會直接銷毀控制面板以節省背景記憶體；桌布將持續運作，可隨時從右下角系統托盤重新開啟或優雅退出。
    </footer>
  </main>
</template>

<style>
:root {
  color-scheme: dark;
  font-family: "Segoe UI Variable", "Segoe UI", system-ui, sans-serif;
  background: #0b1120;
  color: #e2e8f0;
}

* {
  box-sizing: border-box;
}

body {
  margin: 0;
  background: #0b1120;
}

.shell {
  max-width: 820px;
  margin: 0 auto;
  padding: 20px 24px 28px;
  display: flex;
  flex-direction: column;
  gap: 14px;
}

.header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
}

.header h1 {
  margin: 0;
  font-size: 22px;
  letter-spacing: 0.02em;
}

.subtitle {
  margin: 4px 0 0;
  font-size: 13px;
  color: #94a3b8;
  display: flex;
  align-items: center;
  gap: 8px;
}

.save-badge {
  font-size: 11px;
  padding: 2px 7px;
  border-radius: 999px;
  background: rgba(148, 163, 184, 0.16);
  color: #cbd5e1;
}

.save-badge.ok {
  background: rgba(16, 185, 129, 0.16);
  color: #34d399;
}

.tabs {
  display: flex;
  gap: 6px;
  border-bottom: 1px solid #1f2937;
  padding-bottom: 8px;
}

.tab {
  padding: 8px 14px;
  border-radius: 8px;
  border: 1px solid transparent;
  background: transparent;
  color: #94a3b8;
  font-size: 13px;
  font-weight: 600;
  cursor: pointer;
}

.tab:hover {
  color: #e2e8f0;
  background: rgba(30, 41, 59, 0.6);
}

.tab.active {
  background: #1e293b;
  border-color: #334155;
  color: #f8fafc;
}

.pill-group {
  display: flex;
  flex-wrap: wrap;
  justify-content: flex-end;
  gap: 6px;
}

.pill {
  padding: 4px 10px;
  border-radius: 999px;
  font-size: 12px;
  font-weight: 600;
}

.pill-ok {
  background: rgba(16, 185, 129, 0.16);
  color: #34d399;
  border: 1px solid rgba(52, 211, 153, 0.35);
}

.pill-warn {
  background: rgba(245, 158, 11, 0.16);
  color: #fbbf24;
  border: 1px solid rgba(251, 191, 36, 0.35);
}

.pill-err {
  background: rgba(239, 68, 68, 0.18);
  color: #f87171;
  border: 1px solid rgba(248, 113, 113, 0.4);
}

.card {
  background: #111827;
  border: 1px solid #1f2937;
  border-radius: 12px;
  padding: 16px 18px;
  display: flex;
  flex-direction: column;
  gap: 14px;
}

.card h2 {
  margin: 0;
  font-size: 14px;
  font-weight: 600;
  color: #cbd5e1;
}

.card-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  flex-wrap: wrap;
  gap: 10px;
}

.add-group {
  display: flex;
  gap: 6px;
}

.theme-grid {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 10px;
}

.theme-card {
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  gap: 8px;
  padding: 10px;
  border-radius: 10px;
  border: 1.5px solid #1f2937;
  background: #0f172a;
  color: #e2e8f0;
  text-align: left;
  cursor: pointer;
}

.theme-card:hover {
  border-color: #334155;
}

.theme-card.active {
  border-color: #38bdf8;
  background: rgba(14, 165, 233, 0.1);
}

.swatch {
  width: 100%;
  height: 54px;
  border-radius: 6px;
  border: 1px solid rgba(148, 163, 184, 0.2);
}

.theme-desc {
  font-size: 11px;
  color: #94a3b8;
  line-height: 1.4;
}

.split {
  display: grid;
  grid-template-columns: 230px minmax(0, 1fr);
  gap: 14px;
  align-items: start;
}

.widget-list {
  display: flex;
  flex-direction: column;
  gap: 6px;
}

.widget-item {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 8px 10px;
  border-radius: 8px;
  border: 1px solid #1f2937;
  background: #0f172a;
  cursor: pointer;
}

.widget-item.active {
  border-color: #38bdf8;
  background: rgba(14, 165, 233, 0.12);
}

.check-inline {
  display: flex;
  align-items: center;
  gap: 8px;
  font-size: 13px;
  cursor: pointer;
}

.icon-btn {
  background: transparent;
  border: none;
  color: #64748b;
  cursor: pointer;
  padding: 2px 6px;
  border-radius: 4px;
}

.icon-btn:hover {
  color: #f87171;
  background: rgba(239, 68, 68, 0.14);
}

.layout-controls {
  display: flex;
  flex-direction: column;
  gap: 10px;
}

.field {
  display: flex;
  flex-direction: column;
  gap: 5px;
}

.field label {
  font-size: 12px;
  color: #94a3b8;
}

.select-input {
  padding: 8px 10px;
  border-radius: 8px;
  border: 1px solid #334155;
  background: #0f172a;
  color: #f8fafc;
  font-size: 13px;
}

.divider {
  border: none;
  border-top: 1px solid #1f2937;
  margin: 2px 0;
}

.meta-grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 10px 16px;
  margin: 0;
}

.meta-grid dt {
  font-size: 11px;
  color: #64748b;
  margin-bottom: 2px;
}

.meta-grid dd {
  margin: 0;
  font-size: 13px;
  color: #f1f5f9;
  word-break: break-all;
}

.mono {
  font-family: ui-monospace, Consolas, monospace;
}

.small-text {
  font-size: 11px !important;
  color: #94a3b8 !important;
}

.error-box {
  margin: 0;
  padding: 10px 12px;
  border-radius: 8px;
  background: rgba(239, 68, 68, 0.14);
  border: 1px solid rgba(239, 68, 68, 0.35);
  color: #fca5a5;
  font-size: 12px;
}

.actions {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
}

.btn {
  padding: 8px 14px;
  border-radius: 8px;
  border: 1px solid #334155;
  background: #1e293b;
  color: #e2e8f0;
  font-size: 13px;
  cursor: pointer;
}

.btn.small {
  padding: 5px 10px;
  font-size: 12px;
}

.btn:hover:not(:disabled) {
  background: #334155;
}

.btn:disabled {
  opacity: 0.5;
  cursor: not-allowed;
}

.btn.primary {
  background: #0284c7;
  border-color: #0ea5e9;
  color: #fff;
}

.btn.primary:hover:not(:disabled) {
  background: #0369a1;
}

.btn.danger {
  background: rgba(185, 28, 28, 0.25);
  border-color: rgba(239, 68, 68, 0.4);
  color: #fecaca;
}

.toggles {
  display: flex;
  flex-direction: column;
  gap: 8px;
}

.check {
  display: flex;
  align-items: center;
  gap: 8px;
  font-size: 13px;
  color: #cbd5e1;
  cursor: pointer;
}

.footer {
  font-size: 12px;
  color: #64748b;
  line-height: 1.5;
}
</style>
