import { onMounted, onUnmounted, watch, type Ref } from "vue";

export interface CanvasFrameContext {
  ctx: CanvasRenderingContext2D;
  width: number;
  height: number;
  dpr: number;
  dt: number;
  elapsed: number;
}

/**
 * 統一動畫迴圈管理：
 * - 自動處理 DPR 尺寸同步
 * - 收到 paused=true 立即取消 requestAnimationFrame 零耗能
 * - 暫停期間若選項變更，呼叫 renderOnce() 仍可更新靜態預覽畫面
 */
export function useCanvasAnimation(
  canvasRef: Ref<HTMLCanvasElement | null>,
  paused: Ref<boolean>,
  onFrame: (frame: CanvasFrameContext) => void,
) {
  let rafId = 0;
  let lastTs = 0;
  let elapsed = 0;
  let currentDpr = window.devicePixelRatio || 1;

  function syncSize() {
    const canvas = canvasRef.value;
    if (!canvas) return;
    currentDpr = window.devicePixelRatio || 1;
    const w = Math.max(1, Math.floor(window.innerWidth * currentDpr));
    const h = Math.max(1, Math.floor(window.innerHeight * currentDpr));
    if (canvas.width !== w || canvas.height !== h) {
      canvas.width = w;
      canvas.height = h;
    }
  }

  function renderOnce(dt = 0) {
    const canvas = canvasRef.value;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    onFrame({
      ctx,
      width: canvas.width,
      height: canvas.height,
      dpr: currentDpr,
      dt,
      elapsed,
    });
  }

  function tick(ts: number) {
    if (paused.value) {
      rafId = 0;
      return;
    }
    const dt = lastTs ? Math.min(0.08, (ts - lastTs) / 1000) : 0.016;
    lastTs = ts;
    elapsed += dt;
    renderOnce(dt);
    rafId = requestAnimationFrame(tick);
  }

  function start() {
    if (rafId || paused.value) return;
    lastTs = 0;
    rafId = requestAnimationFrame(tick);
  }

  function stop() {
    if (rafId) {
      cancelAnimationFrame(rafId);
      rafId = 0;
    }
  }

  function handleResize() {
    syncSize();
    renderOnce(0);
  }

  watch(paused, (isPaused) => {
    if (isPaused) {
      stop();
    } else {
      start();
    }
  });

  onMounted(() => {
    syncSize();
    window.addEventListener("resize", handleResize);
    renderOnce(0);
    if (!paused.value) {
      start();
    }
  });

  onUnmounted(() => {
    stop();
    window.removeEventListener("resize", handleResize);
  });

  return { renderOnce };
}
