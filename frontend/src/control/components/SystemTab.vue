<script setup lang="ts">
import { computed } from 'vue'
import type { GeneralSettings } from '@/shared/types/wallpaper'
import { modeLabel, pauseLabel } from '../labels'
import { useHostStore } from '../stores/host'
import BaseButton from './ui/BaseButton.vue'
import BaseCard from './ui/BaseCard.vue'
import CheckboxField from './ui/CheckboxField.vue'

type GeneralToggle = Exclude<keyof GeneralSettings, 'launchAtStartup'>

const TOGGLES: { key: GeneralToggle; label: string }[] = [
  { key: 'openControlOnLaunch', label: '手動啟動 DeskLife 時開啟控制面板' },
  { key: 'pauseOnFullscreen', label: '前景全螢幕應用時自動暫停動畫' },
  { key: 'pauseOnMaximized', label: '前景視窗最大化時自動暫停動畫' },
  { key: 'showIconOverlay', label: '在桌布上顯示桌面圖示偵測框 (SysListView32 除錯用)' },
  { key: 'showDebugBadge', label: '顯示右下角 DPI 與狀態除錯標籤' },
]

const host = useHostStore()

const facts = computed(() => {
  const s = host.status
  if (!s) return []
  return [
    { label: '桌面結構', value: modeLabel(s.mode) },
    {
      label: '主螢幕實體尺寸',
      value: `${s.screenWidth} × ${s.screenHeight} (${s.screenX}, ${s.screenY})`,
    },
    {
      label: '桌面圖示偵測 (SysListView32)',
      value: s.iconsVisible ? `已偵測 ${s.iconCount} 個圖示` : '桌面圖示目前隱藏',
    },
    { label: '動畫狀態 / 自癒重建次數', value: `${pauseLabel(s)} · 重建 ${s.restartCount} 次` },
    { label: '桌布 / 父視窗 HWND', value: `${s.wallpaperHwnd} → ${s.parentHwnd}`, mono: true },
    { label: '設定檔位置', value: s.configPath || '未載入', mono: true },
    { label: '日誌檔位置', value: s.logPath || '未啟用', mono: true },
    { label: '開機自動啟動狀態', value: s.autostartEnabled ? '已啟用 (背景靜默啟動)' : '未啟用' },
  ]
})
</script>

<template>
  <template v-if="host.status && host.config">
    <BaseCard title="桌面掛載與系統感知狀態">
      <dl class="grid grid-cols-1 gap-x-6 gap-y-3 sm:grid-cols-2">
        <div v-for="fact in facts" :key="fact.label" class="min-w-0">
          <dt class="text-xs text-slate-500">{{ fact.label }}</dt>
          <dd
            class="mt-0.5 text-sm break-all text-slate-200"
            :class="{ 'font-mono text-xs': fact.mono }"
          >
            {{ fact.value }}
          </dd>
        </div>
      </dl>

      <div class="mt-5 flex flex-wrap gap-2">
        <BaseButton variant="primary" :disabled="host.busy" @click="host.reattach">
          重新掛載桌布
        </BaseButton>
        <BaseButton :disabled="host.busy" @click="host.toggleManualPause">
          {{ host.status.manualPaused ? '解除手動暫停' : '手動暫停動畫' }}
        </BaseButton>
        <BaseButton variant="danger" :disabled="host.busy" @click="host.detach">
          還原原生桌布
        </BaseButton>
        <BaseButton :disabled="host.busy" @click="host.openConfigDir">開啟設定資料夾</BaseButton>
        <BaseButton :disabled="host.busy" @click="host.openLogDir">開啟日誌資料夾</BaseButton>
        <BaseButton :disabled="host.busy" @click="host.resetConfig">重設為預設配置</BaseButton>
      </div>
    </BaseCard>

    <BaseCard title="系統行為與除錯選項">
      <div class="flex flex-col gap-3">
        <CheckboxField
          :model-value="host.status.autostartEnabled"
          :disabled="host.busy"
          label="開機自動啟動 DeskLife (開機登入時靜默套用桌布並常駐托盤)"
          @update:model-value="host.setAutostart"
        />
        <CheckboxField
          v-for="toggle in TOGGLES"
          :key="toggle.key"
          :model-value="host.config.general[toggle.key]"
          :label="toggle.label"
          @update:model-value="(value) => host.updateGeneral({ [toggle.key]: value })"
        />
      </div>
    </BaseCard>
  </template>
</template>
