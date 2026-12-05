<script setup lang="ts">
import { computed } from "vue";

const props = defineProps<{
  widgetProps: Record<string, unknown>;
  paused: boolean;
}>();

const title = computed(() => String(props.widgetProps.title ?? "FOCUS"));
const content = computed(() =>
  String(props.widgetProps.content ?? "Stay calm, build with craft."),
);
const align = computed(() => {
  const val = String(props.widgetProps.align ?? "left");
  if (val === "center" || val === "right") return val;
  return "left";
});
const opacity = computed(() =>
  Math.max(0, Math.min(0.85, Number(props.widgetProps.opacity ?? 0.42))),
);
</script>

<template>
  <article
    class="note-widget"
    :style="{
      textAlign: align,
      background: `rgba(15, 23, 42, ${opacity})`,
    }"
  >
    <h3 v-if="title" class="note-title">{{ title }}</h3>
    <p class="note-body">{{ content }}</p>
  </article>
</template>

<style scoped>
.note-widget {
  padding: 16px 20px;
  border-radius: 14px;
  border: 1px solid rgba(148, 163, 184, 0.2);
  backdrop-filter: blur(14px);
  color: #f1f5f9;
}

.note-title {
  margin: 0 0 8px;
  font-size: 11px;
  font-weight: 600;
  letter-spacing: 0.16em;
  text-transform: uppercase;
  color: rgba(148, 163, 184, 0.9);
}

.note-body {
  margin: 0;
  font-size: 15px;
  line-height: 1.6;
  white-space: pre-wrap;
  word-break: break-word;
  color: rgba(241, 245, 249, 0.92);
}
</style>
