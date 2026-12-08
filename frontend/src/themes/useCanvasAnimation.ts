import { onMounted, onUnmounted, watch, type Ref } from 'vue'

export interface CanvasFrame {
  ctx: CanvasRenderingContext2D
  width: number
  height: number
  dpr: number
  dt: number
}

const MAX_FRAME_SECONDS = 0.08
const FIRST_FRAME_SECONDS = 0.016

/**
 * Drives a canvas render loop that stops requestAnimationFrame entirely while
 * paused, so a covered wallpaper costs no GPU or CPU time. `renderOnce` still
 * repaints a still frame when options change during a pause.
 */
export function useCanvasAnimation(
  canvasRef: Ref<HTMLCanvasElement | null>,
  paused: Ref<boolean>,
  onFrame: (frame: CanvasFrame) => void,
) {
  let rafId = 0
  let lastTs = 0
  let dpr = window.devicePixelRatio || 1

  function syncSize() {
    const canvas = canvasRef.value
    if (!canvas) return
    dpr = window.devicePixelRatio || 1
    const width = Math.max(1, Math.floor(window.innerWidth * dpr))
    const height = Math.max(1, Math.floor(window.innerHeight * dpr))
    if (canvas.width !== width || canvas.height !== height) {
      canvas.width = width
      canvas.height = height
    }
  }

  function renderOnce(dt = 0) {
    const canvas = canvasRef.value
    const ctx = canvas?.getContext('2d')
    if (!canvas || !ctx) return
    onFrame({ ctx, width: canvas.width, height: canvas.height, dpr, dt })
  }

  function tick(ts: number) {
    if (paused.value) {
      rafId = 0
      return
    }
    const dt = lastTs ? Math.min(MAX_FRAME_SECONDS, (ts - lastTs) / 1000) : FIRST_FRAME_SECONDS
    lastTs = ts
    renderOnce(dt)
    rafId = requestAnimationFrame(tick)
  }

  function start() {
    if (rafId || paused.value) return
    lastTs = 0
    rafId = requestAnimationFrame(tick)
  }

  function stop() {
    if (!rafId) return
    cancelAnimationFrame(rafId)
    rafId = 0
  }

  function handleResize() {
    syncSize()
    renderOnce()
  }

  watch(paused, (isPaused) => (isPaused ? stop() : start()))

  onMounted(() => {
    syncSize()
    window.addEventListener('resize', handleResize)
    renderOnce()
    start()
  })

  onUnmounted(() => {
    stop()
    window.removeEventListener('resize', handleResize)
  })

  return { renderOnce }
}
