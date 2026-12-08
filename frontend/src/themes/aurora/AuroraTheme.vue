<script setup lang="ts">
import { ref, toRef, watch } from 'vue'
import { clamp, optionNumber, optionString } from '@/shared/options'
import type { ThemeProps } from '../types'
import { useCanvasAnimation } from '../useCanvasAnimation'

const props = defineProps<ThemeProps>()

const PALETTES = {
  aurora: ['#050e1d', '#0d2642', '#11485e', '#1d4ed8'],
  ocean: ['#030712', '#0b1e3d', '#0e3b5c', '#0891b2'],
  midnight: ['#07070c', '#151526', '#1e1b4b', '#4f46e5'],
  sunset: ['#130916', '#2c132d', '#4c1d3d', '#ea580c'],
} as const

type PaletteKey = keyof typeof PALETTES

function palette(key: string) {
  return key in PALETTES ? PALETTES[key as PaletteKey] : PALETTES.aurora
}

const canvasRef = ref<HTMLCanvasElement | null>(null)
let phase = 0

const { renderOnce } = useCanvasAnimation(canvasRef, toRef(props, 'paused'), (frame) => {
  const { ctx, width, height, dt } = frame
  const accent = optionString(props.options, 'accentColor', '#38bdf8')
  const speed = optionNumber(props.options, 'speed', 1)
  const glow = optionNumber(props.options, 'glowIntensity', 0.28)
  const [c0, c1, c2, c3] = palette(optionString(props.options, 'palette', 'aurora'))

  phase += dt * speed * 0.45

  const bg = ctx.createLinearGradient(0, 0, width, height)
  bg.addColorStop(0, c0)
  bg.addColorStop(0.52, c1)
  bg.addColorStop(1, c2)
  ctx.fillStyle = bg
  ctx.fillRect(0, 0, width, height)

  const size = Math.min(width, height)
  const orbs = [
    {
      x: width * (0.28 + 0.16 * Math.sin(phase * 0.9)),
      y: height * (0.34 + 0.13 * Math.cos(phase * 0.7)),
      r: size * 0.52,
      color: accent,
      alpha: glow,
    },
    {
      x: width * (0.74 + 0.14 * Math.cos(phase * 0.75)),
      y: height * (0.64 + 0.14 * Math.sin(phase * 0.62)),
      r: size * 0.56,
      color: c3,
      alpha: glow * 1.15,
    },
    {
      x: width * (0.5 + 0.18 * Math.sin(phase * 0.45 + 1.8)),
      y: height * (0.22 + 0.1 * Math.cos(phase * 0.55)),
      r: size * 0.42,
      color: accent,
      alpha: glow * 0.55,
    },
  ]

  ctx.save()
  ctx.globalCompositeOperation = 'lighter'
  for (const orb of orbs) {
    const grad = ctx.createRadialGradient(orb.x, orb.y, 0, orb.x, orb.y, orb.r)
    grad.addColorStop(0, orb.color)
    grad.addColorStop(1, 'rgba(0, 0, 0, 0)')
    ctx.globalAlpha = clamp(orb.alpha, 0, 1)
    ctx.fillStyle = grad
    ctx.fillRect(0, 0, width, height)
  }
  ctx.restore()
})

watch(
  () => props.options,
  () => props.paused && renderOnce(),
  { deep: true },
)
</script>

<template>
  <canvas ref="canvasRef" class="absolute inset-0 block size-full" />
</template>
