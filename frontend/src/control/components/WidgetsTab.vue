<script setup lang="ts">
import { computed, ref } from 'vue'
import type { WidgetAnchor } from '@/shared/types/wallpaper'
import { getThemeDefinition } from '@/themes/registry'
import { getWidgetDefinition, WIDGET_REGISTRY } from '@/widgets/registry'
import { useHostStore } from '../stores/host'
import LayoutEditor from './LayoutEditor.vue'
import SchemaForm from './SchemaForm.vue'
import BaseButton from './ui/BaseButton.vue'
import BaseCard from './ui/BaseCard.vue'
import CheckboxField from './ui/CheckboxField.vue'

const ANCHOR_OPTIONS: { label: string; value: WidgetAnchor }[] = [
  { label: '置中 (center)', value: 'center' },
  { label: '左上 (top-left)', value: 'top-left' },
  { label: '右上 (top-right)', value: 'top-right' },
  { label: '左下 (bottom-left)', value: 'bottom-left' },
  { label: '右下 (bottom-right)', value: 'bottom-right' },
]

const host = useHostStore()
const selectedId = ref<string | null>(null)

const widgets = computed(() => host.primary?.widgets ?? [])
const selected = computed(
  () => widgets.value.find((w) => w.id === selectedId.value) ?? widgets.value[0] ?? null,
)
const selectedDef = computed(() =>
  selected.value ? getWidgetDefinition(selected.value.type) : undefined,
)
const previewGradient = computed(
  () => getThemeDefinition(host.primary?.themeId ?? 'aurora').previewGradient,
)

function addWidget(type: string) {
  selectedId.value = host.addWidget(type)
}

function removeWidget(id: string) {
  host.removeWidget(id)
  if (selectedId.value === id) selectedId.value = null
}

function onAnchorChange(event: Event) {
  if (!selected.value) return
  const anchor = (event.target as HTMLSelectElement).value as WidgetAnchor
  host.updateWidgetLayout(selected.value.id, { anchor }, true)
}

function onWidthInput(event: Event) {
  if (!selected.value) return
  host.updateWidgetLayout(selected.value.id, {
    width: Number((event.target as HTMLInputElement).value),
  })
}

function onAvoidIconsChange(avoidIcons: boolean) {
  if (selected.value) host.updateWidget(selected.value.id, { avoidIcons })
}

function onPropUpdate(key: string, value: unknown) {
  if (selected.value) host.updateWidgetProp(selected.value.id, key, value)
}
</script>

<template>
  <template v-if="host.primary">
    <BaseCard title="桌面排版預覽器">
      <template #actions>
        <div class="flex flex-wrap gap-2">
          <BaseButton
            v-for="def in WIDGET_REGISTRY"
            :key="def.type"
            size="sm"
            @click="addWidget(def.type)"
          >
            + {{ def.name }}
          </BaseButton>
        </div>
      </template>
      <LayoutEditor
        :widgets="widgets"
        :selected-id="selected?.id ?? null"
        :icons="host.icons"
        :screen-width="host.status?.screenWidth ?? 1920"
        :screen-height="host.status?.screenHeight ?? 1080"
        :preview-gradient="previewGradient"
        @select="(id) => (selectedId = id)"
        @move="(id, x, y) => host.updateWidgetLayout(id, { x, y })"
        @commit="host.persistNow"
      />
    </BaseCard>

    <div class="grid grid-cols-1 gap-5 md:grid-cols-[minmax(0,2fr)_minmax(0,3fr)]">
      <BaseCard title="已建立小工具">
        <ul class="flex flex-col gap-1.5">
          <li
            v-for="w in widgets"
            :key="w.id"
            class="flex cursor-pointer items-center justify-between rounded-lg border px-3 py-2"
            :class="
              selected?.id === w.id
                ? 'border-sky-500/60 bg-sky-500/10'
                : 'border-slate-800 hover:border-slate-600'
            "
            @click="selectedId = w.id"
          >
            <span @click.stop>
              <CheckboxField
                :model-value="w.enabled"
                :label="getWidgetDefinition(w.type)?.name ?? w.type"
                @update:model-value="(enabled) => host.updateWidget(w.id, { enabled })"
              />
            </span>
            <button
              type="button"
              class="rounded px-1.5 text-slate-500 hover:bg-rose-500/15 hover:text-rose-300"
              title="刪除小工具"
              @click.stop="removeWidget(w.id)"
            >
              ✕
            </button>
          </li>
        </ul>
      </BaseCard>

      <BaseCard v-if="selected && selectedDef" :title="`${selectedDef.name} - 屬性設定`">
        <div class="flex flex-col gap-4">
          <div class="flex flex-col gap-1.5">
            <label for="widget-anchor" class="text-xs text-slate-400">對齊錨點</label>
            <select
              id="widget-anchor"
              class="rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-slate-100"
              :value="selected.layout.anchor"
              @change="onAnchorChange"
            >
              <option v-for="opt in ANCHOR_OPTIONS" :key="opt.value" :value="opt.value">
                {{ opt.label }}
              </option>
            </select>
          </div>

          <div class="flex flex-col gap-1.5">
            <label for="widget-width" class="text-xs text-slate-400">
              寬度比例 ({{ Math.round(selected.layout.width * 100) }}%)
            </label>
            <input
              id="widget-width"
              type="range"
              class="accent-sky-500"
              min="0.14"
              max="0.6"
              step="0.02"
              :value="selected.layout.width"
              @input="onWidthInput"
            />
          </div>

          <CheckboxField
            :model-value="selected.avoidIcons"
            label="自動避開桌面圖示 (與圖示重疊時平滑閃避)"
            @update:model-value="onAvoidIconsChange"
          />

          <hr class="border-slate-800" />

          <SchemaForm
            :schema="selectedDef.optionsSchema"
            :values="selected.props"
            @update="onPropUpdate"
          />
        </div>
      </BaseCard>
    </div>
  </template>
</template>
