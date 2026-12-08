import { onMounted, onUnmounted, ref, watch, type Ref } from 'vue'

/** A clock ref that stops ticking while the wallpaper is paused. */
export function useNow(intervalMs: number, paused: Ref<boolean>) {
  const now = ref(new Date())
  let timer = 0

  watch(paused, (isPaused) => {
    if (!isPaused) now.value = new Date()
  })

  onMounted(() => {
    timer = window.setInterval(() => {
      if (!paused.value) now.value = new Date()
    }, intervalMs)
  })

  onUnmounted(() => window.clearInterval(timer))

  return now
}
