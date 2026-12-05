<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref, watch } from "vue";

const props = defineProps<{
  widgetProps: Record<string, unknown>;
  paused: boolean;
}>();

const now = ref(new Date());
let timer = 0;

const hour24 = computed(() => Boolean(props.widgetProps.hour24 ?? true));
const showSeconds = computed(() =>
  Boolean(props.widgetProps.showSeconds ?? true),
);
const showDate = computed(() => Boolean(props.widgetProps.showDate ?? true));
const scale = computed(() => Number(props.widgetProps.scale ?? 1.0));
const accentColor = computed(() =>
  String(props.widgetProps.accentColor ?? "#38bdf8"),
);
const glassCard = computed(() => Boolean(props.widgetProps.glassCard ?? false));

const timeText = computed(() =>
  now.value.toLocaleTimeString("zh-TW", {
    hour: "2-digit",
    minute: "2-digit",
    second: showSeconds.value ? "2-digit" : undefined,
    hour12: !hour24.value,
  }),
);

const dateText = computed(() =>
  now.value.toLocaleDateString("zh-TW", {
    year: "numeric",
    month: "long",
    day: "numeric",
    weekday: "long",
  }),
);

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
  }, 1000);
});

onUnmounted(() => {
  clearInterval(timer);
});
</script>

<template>
  <div class="clock-widget" :class="{ glass: glassCard }">
    <div
      class="time"
      :style="{
        fontSize: `${Math.round(78 * scale)}px`,
        textShadow: `0 0 36px ${accentColor}55`,
      }"
    >
      {{ timeText }}
    </div>
    <div
      v-if="showDate"
      class="date"
      :style="{ fontSize: `${Math.round(18 * scale)}px` }"
    >
      {{ dateText }}
    </div>
  </div>
</template>

<style scoped>
.clock-widget {
  text-align: center;
  color: rgba(248, 250, 252, 0.95);
  padding: 16px 24px;
  border-radius: 18px;
}

.clock-widget.glass {
  background: rgba(15, 23, 42, 0.36);
  border: 1px solid rgba(148, 163, 184, 0.22);
  backdrop-filter: blur(14px);
}

.time {
  font-weight: 200;
  letter-spacing: 0.04em;
  line-height: 1.05;
  font-variant-numeric: tabular-nums;
  white-space: nowrap;
}

.date {
  margin-top: 8px;
  color: rgba(226, 232, 240, 0.78);
  letter-spacing: 0.06em;
  white-space: nowrap;
}
</style>
