<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref, watch } from "vue";

const props = defineProps<{
  widgetProps: Record<string, unknown>;
  paused: boolean;
}>();

const now = ref(new Date());
let timer = 0;

const label = computed(() => String(props.widgetProps.label ?? "時間進度"));
const showDay = computed(() =>
  Boolean(props.widgetProps.showDayProgress ?? true),
);
const showYear = computed(() =>
  Boolean(props.widgetProps.showYearProgress ?? true),
);
const accentColor = computed(() =>
  String(props.widgetProps.accentColor ?? "#38bdf8"),
);

const dayProgress = computed(() => {
  const d = now.value;
  const secs = d.getHours() * 3600 + d.getMinutes() * 60 + d.getSeconds();
  return Math.min(100, Math.max(0, (secs / 86400) * 100));
});

const yearProgress = computed(() => {
  const d = now.value;
  const start = new Date(d.getFullYear(), 0, 1).getTime();
  const end = new Date(d.getFullYear() + 1, 0, 1).getTime();
  return Math.min(100, Math.max(0, ((d.getTime() - start) / (end - start)) * 100));
});

watch(
  () => props.paused,
  (isPaused) => {
    if (!isPaused) now.value = new Date();
  },
);

onMounted(() => {
  timer = window.setInterval(() => {
    if (!props.paused) {
      now.value = new Date();
    }
  }, 15000);
});

onUnmounted(() => {
  clearInterval(timer);
});
</script>

<template>
  <section class="progress-widget">
    <h3 v-if="label" class="title">{{ label }}</h3>

    <div v-if="showDay" class="bar-row">
      <div class="bar-head">
        <span>今日進度</span>
        <span class="mono">{{ dayProgress.toFixed(1) }}%</span>
      </div>
      <div class="track">
        <div
          class="fill"
          :style="{ width: `${dayProgress}%`, background: accentColor }"
        />
      </div>
    </div>

    <div v-if="showYear" class="bar-row">
      <div class="bar-head">
        <span>{{ now.getFullYear() }} 年度進度</span>
        <span class="mono">{{ yearProgress.toFixed(1) }}%</span>
      </div>
      <div class="track">
        <div
          class="fill"
          :style="{ width: `${yearProgress}%`, background: accentColor }"
        />
      </div>
    </div>
  </section>
</template>

<style scoped>
.progress-widget {
  padding: 16px 20px;
  border-radius: 14px;
  background: rgba(15, 23, 42, 0.42);
  border: 1px solid rgba(148, 163, 184, 0.2);
  backdrop-filter: blur(14px);
  color: #f1f5f9;
  display: flex;
  flex-direction: column;
  gap: 12px;
}

.title {
  margin: 0;
  font-size: 11px;
  font-weight: 600;
  letter-spacing: 0.14em;
  text-transform: uppercase;
  color: rgba(148, 163, 184, 0.9);
}

.bar-row {
  display: flex;
  flex-direction: column;
  gap: 5px;
}

.bar-head {
  display: flex;
  justify-content: space-between;
  font-size: 12px;
  color: rgba(226, 232, 240, 0.88);
}

.mono {
  font-family: ui-monospace, Consolas, monospace;
}

.track {
  height: 6px;
  border-radius: 999px;
  background: rgba(148, 163, 184, 0.18);
  overflow: hidden;
}

.fill {
  height: 100%;
  border-radius: 999px;
  transition: width 0.4s ease;
}
</style>
