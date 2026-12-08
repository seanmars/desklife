<script setup lang="ts">
import { optionBoolean, optionNumber, optionString } from '@/shared/options'
import type { OptionFieldSchema } from '@/shared/types/schema'
import type { OptionValues } from '@/shared/types/wallpaper'

const props = defineProps<{
  schema: OptionFieldSchema[]
  values: OptionValues
}>()

const emit = defineEmits<{
  update: [key: string, value: unknown]
}>()

const inputClass =
  'w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-slate-100 outline-none focus:border-sky-500'

const fieldId = (field: OptionFieldSchema) => `sf-${field.key}`
const text = (field: OptionFieldSchema) => optionString(props.values, field.key, '')
const num = (field: OptionFieldSchema) => optionNumber(props.values, field.key, field.min ?? 0)

function emitFrom(field: OptionFieldSchema, event: Event) {
  const target = event.target as HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement
  if (field.type === 'boolean') {
    emit('update', field.key, (target as HTMLInputElement).checked)
  } else if (field.type === 'range') {
    emit('update', field.key, Number(target.value))
  } else {
    emit('update', field.key, target.value)
  }
}
</script>

<template>
  <div class="flex flex-col gap-4">
    <div v-for="field in schema" :key="field.key" class="flex flex-col gap-1.5">
      <label
        v-if="field.type === 'boolean'"
        class="flex cursor-pointer items-center gap-2.5 text-sm text-slate-300"
      >
        <input
          type="checkbox"
          class="size-4 accent-sky-500"
          :checked="optionBoolean(values, field.key, false)"
          @change="emitFrom(field, $event)"
        />
        <span>{{ field.label }}</span>
      </label>

      <template v-else>
        <div class="flex items-center justify-between gap-3">
          <label :for="fieldId(field)" class="text-xs text-slate-400">{{ field.label }}</label>
          <span v-if="field.type === 'range'" class="font-mono text-xs text-slate-300">
            {{ num(field) }}{{ field.unit ?? '' }}
          </span>
          <div v-else-if="field.type === 'color'" class="flex items-center gap-2">
            <span class="font-mono text-xs text-slate-300">{{ text(field) }}</span>
            <input
              :id="fieldId(field)"
              type="color"
              class="h-7 w-10 cursor-pointer rounded border border-slate-700 bg-transparent"
              :value="text(field) || '#38bdf8'"
              @input="emitFrom(field, $event)"
            />
          </div>
        </div>

        <input
          v-if="field.type === 'range'"
          :id="fieldId(field)"
          type="range"
          class="accent-sky-500"
          :min="field.min ?? 0"
          :max="field.max ?? 100"
          :step="field.step ?? 1"
          :value="num(field)"
          @input="emitFrom(field, $event)"
        />
        <select
          v-else-if="field.type === 'select'"
          :id="fieldId(field)"
          :class="inputClass"
          :value="text(field)"
          @change="emitFrom(field, $event)"
        >
          <option v-for="opt in field.options ?? []" :key="opt.value" :value="opt.value">
            {{ opt.label }}
          </option>
        </select>
        <textarea
          v-else-if="field.type === 'textarea'"
          :id="fieldId(field)"
          :class="[inputClass, 'resize-y leading-relaxed']"
          rows="3"
          :placeholder="field.placeholder"
          :value="text(field)"
          @input="emitFrom(field, $event)"
        />
        <input
          v-else-if="field.type === 'text'"
          :id="fieldId(field)"
          type="text"
          :class="inputClass"
          :placeholder="field.placeholder"
          :value="text(field)"
          @input="emitFrom(field, $event)"
        />
      </template>
    </div>
  </div>
</template>
