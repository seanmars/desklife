import { onMounted, onUnmounted, reactive } from 'vue'

export function useViewport() {
  const viewport = reactive({
    width: window.innerWidth,
    height: window.innerHeight,
    dpr: window.devicePixelRatio || 1,
  })

  function update() {
    viewport.width = window.innerWidth
    viewport.height = window.innerHeight
    viewport.dpr = window.devicePixelRatio || 1
  }

  onMounted(() => {
    update()
    window.addEventListener('resize', update)
  })
  onUnmounted(() => window.removeEventListener('resize', update))

  return viewport
}
