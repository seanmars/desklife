<script setup lang="ts">
import { ref, toRef, watch } from 'vue'
import { clamp, optionNumber, optionString } from '@/shared/options'
import type { ThemeProps } from '../types'
import { useCanvasAnimation } from '../useCanvasAnimation'

const props = defineProps<ThemeProps>()

const canvasRef = ref<HTMLCanvasElement | null>(null)
let phase = 0

const { renderOnce } = useCanvasAnimation(canvasRef, toRef(props, 'paused'), (frame) => {
  const { ctx, width, height, dpr, dt } = frame
  const accent = optionString(props.options, 'accentColor', '#2dd4bf')
  const baseColor = optionString(props.options, 'baseColor', '#061121')
  const speed = optionNumber(props.options, 'speed', 1)
  const waveCount = Math.round(clamp(optionNumber(props.options, 'waveCount', 5), 2, 8))
  const amplitude = optionNumber(props.options, 'amplitude', 46)

  phase += dt * speed * 0.7

  const bg = ctx.createLinearGradient(0, 0, 0, height)
  bg.addColorStop(0, '#020617')
  bg.addColorStop(1, baseColor)
  ctx.fillStyle = bg
  ctx.fillRect(0, 0, width, height)

  const stepX = Math.max(12, Math.floor(width / 96))

  for (let i = 0; i < waveCount; i++) {
    const ratio = i / Math.max(1, waveCount - 1)
    const baseY = height * (0.48 + ratio * 0.34)
    const freq = 0.0018 + ratio * 0.0014
    const amp = amplitude * dpr * (0.7 + ratio * 0.55)
    const offset = phase * (0.7 + ratio * 0.55) + i * 1.3

    ctx.beginPath()
    ctx.moveTo(0, height)
    for (let x = 0; x <= width + stepX; x += stepX) {
      const y =
        baseY +
        Math.sin(x * freq + offset) * amp +
        Math.cos(x * freq * 0.55 - offset * 0.7) * (amp * 0.42)
      ctx.lineTo(x, y)
    }
    ctx.lineTo(width, height)
    ctx.closePath()

    const grad = ctx.createLinearGradient(0, baseY - amp, 0, height)
    grad.addColorStop(0, accent)
    grad.addColorStop(1, 'rgba(2, 6, 23, 0.05)')
    ctx.globalAlpha = 0.08 + ratio * 0.08
    ctx.fillStyle = grad
    ctx.fill()

    ctx.globalAlpha = 0.24 + ratio * 0.16
    ctx.strokeStyle = accent
    ctx.lineWidth = Math.max(1, 1.2 * dpr)
    ctx.stroke()
  }
  ctx.globalAlpha = 1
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
