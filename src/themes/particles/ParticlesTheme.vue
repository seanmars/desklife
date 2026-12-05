<script setup lang="ts">
import { ref, toRef, watch } from "vue";
import type { CssIconRect } from "../../shared/types/wallpaper";
import { useCanvasAnimation } from "../../wallpaper/composables/useAnimationLoop";

interface Particle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  r: number;
  alpha: number;
}

const props = defineProps<{
  options: Record<string, unknown>;
  paused: boolean;
  icons: CssIconRect[];
}>();

const canvasRef = ref<HTMLCanvasElement | null>(null);
const pausedRef = toRef(props, "paused");

const bgColors: Record<string, readonly [string, string]> = {
  deepSpace: ["#030712", "#0f172a"],
  navy: ["#041226", "#0c2d48"],
  obsidian: ["#09090b", "#18181b"],
};

let particles: Particle[] = [];

function ensureParticles(targetCount: number, width: number, height: number) {
  while (particles.length < targetCount) {
    const angle = Math.random() * Math.PI * 2;
    const mag = 16 + Math.random() * 34;
    particles.push({
      x: Math.random() * width,
      y: Math.random() * height,
      vx: Math.cos(angle) * mag,
      vy: Math.sin(angle) * mag,
      r: 1.4 + Math.random() * 2.2,
      alpha: 0.35 + Math.random() * 0.55,
    });
  }
  if (particles.length > targetCount) {
    particles.length = targetCount;
  }
}

const { renderOnce } = useCanvasAnimation(
  canvasRef,
  pausedRef,
  ({ ctx, width, height, dpr, dt }) => {
    const count = Math.max(15, Math.min(180, Number(props.options.count ?? 75)));
    const speed = Number(props.options.speed ?? 1.0);
    const accentColor = String(props.options.accentColor ?? "#38bdf8");
    const tone = String(props.options.tone ?? "deepSpace");
    const linkLines = Boolean(props.options.linkLines ?? true);
    const reactToIcons = Boolean(props.options.reactToIcons ?? true);

    ensureParticles(count, width, height);

    const [c0, c1] = bgColors[tone] ?? bgColors.deepSpace;
    const bg = ctx.createLinearGradient(0, 0, width, height);
    bg.addColorStop(0, c0);
    bg.addColorStop(1, c1);
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, width, height);

    // Update positions
    for (const p of particles) {
      p.x += p.vx * dt * speed * dpr;
      p.y += p.vy * dt * speed * dpr;

      // Wrap smoothly across edges
      if (p.x < -10) p.x = width + 10;
      if (p.x > width + 10) p.x = -10;
      if (p.y < -10) p.y = height + 10;
      if (p.y > height + 10) p.y = -10;

      // Gentle repulsion around real Windows desktop icons
      if (reactToIcons && dt > 0 && props.icons.length > 0) {
        for (const icon of props.icons) {
          const icx = (icon.x + icon.w / 2) * dpr;
          const icy = (icon.y + icon.h / 2) * dpr;
          const dx = p.x - icx;
          const dy = p.y - icy;
          const minDist = Math.max(icon.w, icon.h) * 0.65 * dpr;
          const distSq = dx * dx + dy * dy;
          if (distSq > 1 && distSq < minDist * minDist) {
            const dist = Math.sqrt(distSq);
            const push = ((minDist - dist) / minDist) * 140 * dt * dpr;
            p.x += (dx / dist) * push;
            p.y += (dy / dist) * push;
          }
        }
      }
    }

    // Draw constellation links
    if (linkLines) {
      const maxDist = 145 * dpr;
      const maxDistSq = maxDist * maxDist;
      ctx.strokeStyle = accentColor;
      ctx.lineWidth = Math.max(1, 0.85 * dpr);
      for (let i = 0; i < particles.length; i++) {
        const a = particles[i];
        for (let j = i + 1; j < particles.length; j++) {
          const b = particles[j];
          const dx = a.x - b.x;
          const dy = a.y - b.y;
          const d2 = dx * dx + dy * dy;
          if (d2 < maxDistSq) {
            const ratio = 1 - Math.sqrt(d2) / maxDist;
            ctx.globalAlpha = ratio * 0.24;
            ctx.beginPath();
            ctx.moveTo(a.x, a.y);
            ctx.lineTo(b.x, b.y);
            ctx.stroke();
          }
        }
      }
    }

    // Draw dots
    ctx.fillStyle = accentColor;
    for (const p of particles) {
      ctx.globalAlpha = p.alpha;
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.r * dpr, 0, Math.PI * 2);
      ctx.fill();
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
