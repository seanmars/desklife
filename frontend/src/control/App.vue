<script setup lang="ts">
import { onMounted, onUnmounted, ref } from 'vue'
import AppHeader from './components/AppHeader.vue'
import SystemTab from './components/SystemTab.vue'
import TabNav from './components/TabNav.vue'
import ThemesTab from './components/ThemesTab.vue'
import WidgetsTab from './components/WidgetsTab.vue'
import { useHostStore } from './stores/host'

type TabId = 'themes' | 'widgets' | 'system'

const TABS: { id: TabId; label: string }[] = [
  { id: 'themes', label: '主題與背景' },
  { id: 'widgets', label: '小工具與排版' },
  { id: 'system', label: '系統與掛載' },
]

const host = useHostStore()
const activeTab = ref<TabId>('themes')

onMounted(() => void host.init())
onUnmounted(() => host.dispose())
</script>

<template>
  <main class="mx-auto flex min-h-full max-w-5xl flex-col gap-5 px-6 py-6">
    <AppHeader />
    <TabNav v-model="activeTab" :tabs="TABS" />

    <p
      v-if="host.errorText"
      class="rounded-lg border border-rose-500/40 bg-rose-500/10 px-4 py-3 text-sm text-rose-200"
    >
      {{ host.errorText }}
    </p>

    <ThemesTab v-if="activeTab === 'themes'" />
    <WidgetsTab v-else-if="activeTab === 'widgets'" />
    <SystemTab v-else />

    <footer class="mt-auto pt-2 text-xs text-slate-500">
      關閉此視窗會直接銷毀控制面板以節省背景記憶體;桌布會持續運作,可隨時從系統托盤重新開啟或退出.
    </footer>
  </main>
</template>
