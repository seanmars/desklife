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

const palettes: Record<string, readonly [string, string, string, string]> = {
  aurora: ["#050e1d", "#0d2642", "#11485e", "#1d4ed8"],
  ocean: ["#030712", "#0b1e3d", "#0e3b5c", "#0891b2"],
  midnight: ["#07070c", "#151526", "#1e1b4b", "#4f46e5"],
  sunset: ["#130916", "#2c132d", "#4c1d3d", "#ea580c"],
};

let phase = 0;

const { renderOnce } = useCanvasAnimation(
  canvasRef,
  pausedRef,
  ({ ctx, width, height, dt }) => {
    const paletteKey = String(props.options.palette ?? "aurora");
    const accentColor = String(props.options.accentColor ?? "#38bdf8");
    const speed = Number(props.options.speed ?? 1.0);
    const glowIntensity = Number(props.options.glowIntensity ?? 0.28);

    phase += dt * speed * 0.45;
    const p = palettes[paletteKey] ?? palettes.aurora;

    const bg = ctx.createLinearGradient(0, 0, width, height);
    bg.addColorStop(0, p[0]);
    bg.addColorStop(0.52, p[1]);
    bg.addColorStop(1, p[2]);
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, width, height);

    const orbs = [
      {
        x: width * (0.28 + 0.16 * Math.sin(phase * 0.9)),
        y: height * (0.34 + 0.13 * Math.cos(phase * 0.7)),
        r: Math.min(width, height) * 0.52,
        color: accentColor,
        alpha: glowIntensity,
      },
      {
        x: width * (0.74 + 0.14 * Math.cos(phase * 0.75)),
        y: height * (0.64 + 0.14 * Math.sin(phase * 0.62)),
        r: Math.min(width, height) * 0.56,
        color: p[3],
        alpha: glowIntensity * 1.15,
      },
      {
        x: width * (0.5 + 0.18 * Math.sin(phase * 0.45 + 1.8)),
        y: height * (0.22 + 0.1 * Math.cos(phase * 0.55)),
        r: Math.min(width, height) * 0.42,
        color: accentColor,
        alpha: glowIntensity * 0.55,
      },
    ];

    ctx.save();
    ctx.globalCompositeOperation = "lighter";
    for (const orb of orbs) {
      const grad = ctx.createRadialGradient(
        orb.x,
        orb.y,
        0,
        orb.x,
        orb.y,
        orb.r,
      );
      grad.addColorStop(0, orb.color);
      grad.addColorStop(1, "rgba(0, 0, 0, 0)");
      ctx.globalAlpha = Math.max(0, Math.min(1, orb.alpha));
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, width, height);
    }
    ctx.restore();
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
