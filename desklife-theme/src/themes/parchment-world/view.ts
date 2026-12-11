import type { Point, World } from './types'

/** 世界座標(格)與裝置像素之間的轉換.地圖以 cover 方式填滿畫面. */
export interface Viewport {
  dpr: number
  width: number
  height: number
  scale: number
  offsetX: number
  offsetY: number
}

export function createViewport(
  cssWidth: number,
  cssHeight: number,
  dpr: number,
  world: World,
): Viewport {
  const width = Math.max(1, Math.round(cssWidth * dpr))
  const height = Math.max(1, Math.round(cssHeight * dpr))
  const scale = Math.max(width / world.width, height / world.height)
  return {
    dpr,
    width,
    height,
    scale,
    offsetX: (width - world.width * scale) / 2,
    offsetY: (height - world.height * scale) / 2,
  }
}

export function toScreen(view: Viewport, p: Point): Point {
  return { x: view.offsetX + p.x * view.scale, y: view.offsetY + p.y * view.scale }
}

export function toWorld(view: Viewport, p: Point): Point {
  return { x: (p.x - view.offsetX) / view.scale, y: (p.y - view.offsetY) / view.scale }
}

export function applyWorldTransform(ctx: CanvasRenderingContext2D, view: Viewport): void {
  ctx.setTransform(view.scale, 0, 0, view.scale, view.offsetX, view.offsetY)
}
