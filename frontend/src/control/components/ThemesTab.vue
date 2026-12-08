<script setup lang="ts">
import { computed } from 'vue'
import { getThemeDefinition, THEME_REGISTRY } from '@/themes/registry'
import { useHostStore } from '../stores/host'
import SchemaForm from './SchemaForm.vue'
import BaseCard from './ui/BaseCard.vue'

const host = useHostStore()
const activeTheme = computed(() => getThemeDefinition(host.primary?.themeId ?? 'aurora'))
</script>

<template>
  <template v-if="host.primary">
    <BaseCard title="選擇動態背景主題">
      <div class="grid grid-cols-1 gap-3 sm:grid-cols-3">
        <button
          v-for="theme in THEME_REGISTRY"
          :key="theme.id"
          type="button"
          class="flex flex-col gap-2 rounded-xl border p-3 text-left transition-colors"
          :class="
            host.primary.themeId === theme.id
              ? 'border-sky-500 bg-sky-500/10'
              : 'border-slate-800 bg-slate-950/40 hover:border-slate-600'
          "
          @click="host.selectTheme(theme.id)"
        >
          <span class="h-16 rounded-lg" :style="{ background: theme.previewGradient }" />
          <strong class="text-sm text-slate-100">{{ theme.name }}</strong>
          <span class="text-xs text-slate-400">{{ theme.description }}</span>
        </button>
      </div>
    </BaseCard>

    <BaseCard :title="`${activeTheme.name} - 參數微調`">
      <SchemaForm
        :schema="activeTheme.optionsSchema"
        :values="host.primary.themeOptions"
        @update="host.updateThemeOption"
      />
    </BaseCard>
  </template>
</template>
