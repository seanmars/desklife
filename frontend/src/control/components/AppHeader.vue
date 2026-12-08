<script setup lang="ts">
import { computed } from 'vue'
import { attachPill, pauseLabel } from '../labels'
import { useHostStore } from '../stores/host'
import StatusPill from './ui/StatusPill.vue'

const host = useHostStore()
const pill = computed(() => (host.status ? attachPill(host.status) : null))
</script>

<template>
  <header class="flex flex-wrap items-start justify-between gap-4">
    <div>
      <h1 class="text-2xl font-semibold tracking-tight text-slate-50">DeskLife</h1>
      <p class="mt-1 flex items-center gap-2 text-sm text-slate-400">
        Windows WebView2 動態客製化桌布控制面板
        <span v-if="host.saveState === 'saving'" class="text-xs text-amber-300">儲存中…</span>
        <span v-else-if="host.saveState === 'saved'" class="text-xs text-emerald-300">
          已自動儲存
        </span>
      </p>
    </div>
    <div v-if="host.status && pill" class="flex flex-wrap gap-2">
      <StatusPill :tone="pill.tone">{{ pill.label }}</StatusPill>
      <StatusPill v-if="host.status.paused" tone="warn">{{ pauseLabel(host.status) }}</StatusPill>
    </div>
  </header>
</template>
