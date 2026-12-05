<script setup lang="ts">
import type { OptionFieldSchema } from "../../shared/types/schema";

const props = defineProps<{
  schema: OptionFieldSchema[];
  modelValue: Record<string, unknown>;
}>();

const emit = defineEmits<{
  (e: "update", key: string, value: unknown): void;
}>();

function getString(key: string): string {
  const v = props.modelValue[key];
  return v == null ? "" : String(v);
}

function getNumber(key: string, fallback = 0): number {
  const v = Number(props.modelValue[key]);
  return Number.isFinite(v) ? v : fallback;
}

function getBool(key: string): boolean {
  return Boolean(props.modelValue[key]);
}
</script>

<template>
  <div class="schema-form">
    <div v-for="field in schema" :key="field.key" class="sf-field">
      <template v-if="field.type === 'boolean'">
        <label class="sf-check">
          <input
            type="checkbox"
            :checked="getBool(field.key)"
            @change="
              emit(
                'update',
                field.key,
                ($event.target as HTMLInputElement).checked,
              )
            "
          />
          <span>{{ field.label }}</span>
        </label>
      </template>

      <template v-else-if="field.type === 'color'">
        <div class="sf-color-row">
          <label :for="`sf-${field.key}`">{{ field.label }}</label>
          <div class="sf-color-box">
            <input
              :id="`sf-${field.key}`"
              type="color"
              :value="getString(field.key) || '#38bdf8'"
              @input="
                emit(
                  'update',
                  field.key,
                  ($event.target as HTMLInputElement).value,
                )
              "
            />
            <span class="mono">{{ getString(field.key) }}</span>
          </div>
        </div>
      </template>

      <template v-else-if="field.type === 'range'">
        <div class="sf-range-head">
          <label :for="`sf-${field.key}`">{{ field.label }}</label>
          <span class="mono">
            {{ getNumber(field.key, field.min ?? 0) }}{{ field.unit ?? "" }}
          </span>
        </div>
        <input
          :id="`sf-${field.key}`"
          type="range"
          :min="field.min ?? 0"
          :max="field.max ?? 100"
          :step="field.step ?? 1"
          :value="getNumber(field.key, field.min ?? 0)"
          @input="
            emit(
              'update',
              field.key,
              Number(($event.target as HTMLInputElement).value),
            )
          "
        />
      </template>

      <template v-else-if="field.type === 'select'">
        <label :for="`sf-${field.key}`">{{ field.label }}</label>
        <select
          :id="`sf-${field.key}`"
          class="sf-input"
          :value="getString(field.key)"
          @change="
            emit(
              'update',
              field.key,
              ($event.target as HTMLSelectElement).value,
            )
          "
        >
          <option
            v-for="opt in field.options ?? []"
            :key="opt.value"
            :value="opt.value"
          >
            {{ opt.label }}
          </option>
        </select>
      </template>

      <template v-else-if="field.type === 'textarea'">
        <label :for="`sf-${field.key}`">{{ field.label }}</label>
        <textarea
          :id="`sf-${field.key}`"
          class="sf-input sf-textarea"
          rows="3"
          :placeholder="field.placeholder"
          :value="getString(field.key)"
          @input="
            emit(
              'update',
              field.key,
              ($event.target as HTMLTextAreaElement).value,
            )
          "
        />
      </template>

      <template v-else>
        <label :for="`sf-${field.key}`">{{ field.label }}</label>
        <input
          :id="`sf-${field.key}`"
          type="text"
          class="sf-input"
          :placeholder="field.placeholder"
          :value="getString(field.key)"
          @input="
            emit(
              'update',
              field.key,
              ($event.target as HTMLInputElement).value,
            )
          "
        />
      </template>
    </div>
  </div>
</template>

<style scoped>
.schema-form {
  display: flex;
  flex-direction: column;
  gap: 12px;
}

.sf-field {
  display: flex;
  flex-direction: column;
  gap: 6px;
}

.sf-field label {
  font-size: 12px;
  color: #94a3b8;
}

.sf-check {
  display: flex;
  align-items: center;
  gap: 8px;
  font-size: 13px;
  color: #cbd5e1 !important;
  cursor: pointer;
}

.sf-color-row,
.sf-range-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
}

.sf-color-box {
  display: flex;
  align-items: center;
  gap: 8px;
}

.sf-input {
  padding: 8px 10px;
  border-radius: 8px;
  border: 1px solid #334155;
  background: #0f172a;
  color: #f8fafc;
  font-size: 13px;
  font-family: inherit;
}

.sf-textarea {
  resize: vertical;
  line-height: 1.5;
}

.mono {
  font-family: ui-monospace, Consolas, monospace;
  font-size: 12px;
  color: #cbd5e1;
}
</style>
