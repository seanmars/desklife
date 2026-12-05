<script setup lang="ts">
import { ref, toRef, watch } from "vue";
import type { CssIconRect } from "../../shared/types/wallpaper";
import { useCanvasAnimation } from "../../wallpaper/composables/useAnimationLoop";

const props = defineProps<{
  options: Record<string, unknown>;
  paused: boolean;
  icons: CssIconRect[];
}>();

const canvasRef = ref<HTMLCanvasElement | null>(null);
const pausedRef = toRef(props, "paused");

let phase = 0;

const { renderOnce } = useCanvasAnimation(
  canvasRef,
  pausedRef,
  ({ ctx, width, height, dpr, dt }) => {
    const accentColor = String(props.options.accentColor ?? "#38bdf8");
    const speed = Number(props.options.speed ?? 1.0);
    const waveCount = Math.max(2, Math.min(8, Number(props.options.waveCount ?? 5)));
    const amplitude = Number(props.options.amplitude ?? 46);
    const baseColor = String(props.options.baseColor ?? "#061121");

    phase += dt * speed * 0.7;

    const bg = ctx.createLinearGradient(0, 0, 0, height);
    bg.addColorStop(0, "#020617");
    bg.addColorStop(1, baseColor);
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, width, height);

    const stepX = Math.max(12, Math.floor(width / 96));

    for (let i = 0; i < waveCount; i++) {
      const ratio = i / Math.max(1, waveCount - 1);
      const baseY = height * (0.48 + ratio * 0.34);
      const freq = 0.0018 + ratio * 0.0014;
      const amp = amplitude * dpr * (0.7 + ratio * 0.55);
      const offset = phase * (0.7 + ratio * 0.55) + i * 1.3;

      ctx.beginPath();
      ctx.moveTo(0, height);
      for (let x = 0; x <= width + stepX; x += stepX) {
        const y =
          baseY +
          Math.sin(x * freq + offset) * amp +
          Math.cos(x * freq * 0.55 - offset * 0.7) * (amp * 0.42);
        ctx.lineTo(x, y);
      }
      ctx.lineTo(width, height);
      ctx.closePath();

      const grad = ctx.createLinearGradient(0, baseY - amp, 0, height);
      grad.addColorStop(0, accentColor);
      grad.addColorStop(1, "rgba(2, 6, 23, 0.05)");
      ctx.globalAlpha = 0.08 + ratio * 0.08;
      ctx.fillStyle = grad;
      ctx.fill();

      ctx.globalAlpha = 0.24 + ratio * 0.16;
      ctx.strokeStyle = accentColor;
      ctx.lineWidth = Math.max(1, 1.2 * dpr);
      ctx.stroke();
    }
    ctx.globalAlpha = 1;
  },
);

watch(
  () => props.options,
  () => {
    if (props.paused) renderOnce(0);
  },
  { deep: true },
);
</script>

<template>
  <canvas ref="canvasRef" class="theme-canvas" />
</template>

<style scoped>
.theme-canvas {
  position: absolute;
  inset: 0;
  width: 100%;
  height: 100%;
  display: block;
}
</style>
