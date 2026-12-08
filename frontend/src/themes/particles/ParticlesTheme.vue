<script setup lang="ts">
import { ref, toRef, watch } from 'vue'
import { clamp, optionBoolean, optionNumber, optionString } from '@/shared/options'
import type { ThemeProps } from '../types'
import { useCanvasAnimation, type CanvasFrame } from '../useCanvasAnimation'

interface Particle {
  x: number
  y: number
  vx: number
  vy: number
  r: number
  alpha: number
}

const props = defineProps<ThemeProps>()

const TONES = {
  deepSpace: ['#030712', '#0f172a'],
  navy: ['#041226', '#0c2d48'],
  obsidian: ['#09090b', '#18181b'],
} as const

type ToneKey = keyof typeof TONES

function tone(key: string) {
  return key in TONES ? TONES[key as ToneKey] : TONES.deepSpace
}

const LINK_DISTANCE = 145
const EDGE_WRAP = 10
const ICON_PUSH = 140

const canvasRef = ref<HTMLCanvasElement | null>(null)
const particles: Particle[] = []

function syncParticleCount(count: number, width: number, height: number) {
  while (particles.length < count) {
    const angle = Math.random() * Math.PI * 2
    const magnitude = 16 + Math.random() * 34
    particles.push({
      x: Math.random() * width,
      y: Math.random() * height,
      vx: Math.cos(angle) * magnitude,
      vy: Math.sin(angle) * magnitude,
      r: 1.4 + Math.random() * 2.2,
      alpha: 0.35 + Math.random() * 0.55,
    })
  }
  particles.length = count
}

function wrap(p: Particle, width: number, height: number) {
  if (p.x < -EDGE_WRAP) p.x = width + EDGE_WRAP
  if (p.x > width + EDGE_WRAP) p.x = -EDGE_WRAP
  if (p.y < -EDGE_WRAP) p.y = height + EDGE_WRAP
  if (p.y > height + EDGE_WRAP) p.y = -EDGE_WRAP
}

function repelFromIcons(p: Particle, dpr: number, dt: number) {
  for (const icon of props.icons) {
    const dx = p.x - (icon.x + icon.w / 2) * dpr
    const dy = p.y - (icon.y + icon.h / 2) * dpr
    const minDist = Math.max(icon.w, icon.h) * 0.65 * dpr
    const distSq = dx * dx + dy * dy
    if (distSq > 1 && distSq < minDist * minDist) {
      const dist = Math.sqrt(distSq)
      const push = ((minDist - dist) / minDist) * ICON_PUSH * dt * dpr
      p.x += (dx / dist) * push
      p.y += (dy / dist) * push
    }
  }
}

function drawLinks(ctx: CanvasRenderingContext2D, dpr: number, color: string) {
  const maxDist = LINK_DISTANCE * dpr
  const maxDistSq = maxDist * maxDist
  ctx.strokeStyle = color
  ctx.lineWidth = Math.max(1, 0.85 * dpr)
  particles.forEach((a, i) => {
    for (let j = i + 1; j < particles.length; j++) {
      const b = particles[j]
      if (!b) continue
      const d2 = (a.x - b.x) ** 2 + (a.y - b.y) ** 2
      if (d2 >= maxDistSq) continue
      ctx.globalAlpha = (1 - Math.sqrt(d2) / maxDist) * 0.24
      ctx.beginPath()
      ctx.moveTo(a.x, a.y)
      ctx.lineTo(b.x, b.y)
      ctx.stroke()
    }
  })
}

function drawFrame({ ctx, width, height, dpr, dt }: CanvasFrame) {
  const count = clamp(optionNumber(props.options, 'count', 75), 15, 180)
  const speed = optionNumber(props.options, 'speed', 1)
  const accent = optionString(props.options, 'accentColor', '#38bdf8')
  const [c0, c1] = tone(optionString(props.options, 'tone', 'deepSpace'))
  const reactToIcons = optionBoolean(props.options, 'reactToIcons', true)

  syncParticleCount(Math.round(count), width, height)

  const bg = ctx.createLinearGradient(0, 0, width, height)
  bg.addColorStop(0, c0)
  bg.addColorStop(1, c1)
  ctx.fillStyle = bg
  ctx.fillRect(0, 0, width, height)

  for (const p of particles) {
    p.x += p.vx * dt * speed * dpr
    p.y += p.vy * dt * speed * dpr
    wrap(p, width, height)
    if (reactToIcons && dt > 0) repelFromIcons(p, dpr, dt)
  }

  if (optionBoolean(props.options, 'linkLines', true)) drawLinks(ctx, dpr, accent)

  ctx.fillStyle = accent
  for (const p of particles) {
    ctx.globalAlpha = p.alpha
    ctx.beginPath()
    ctx.arc(p.x, p.y, p.r * dpr, 0, Math.PI * 2)
    ctx.fill()
  }
  ctx.globalAlpha = 1
}

const { renderOnce } = useCanvasAnimation(canvasRef, toRef(props, 'paused'), drawFrame)

watch(
  () => props.options,
  () => props.paused && renderOnce(),
  { deep: true },
)
</script>

<template>
  <canvas ref="canvasRef" class="absolute inset-0 block size-full" />
</template>
