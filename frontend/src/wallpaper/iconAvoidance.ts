import type { CssRect, IconsPayload, WidgetAnchor } from '@/shared/types/wallpaper'

const ICON_PADDING = 14
const VIEWPORT_MARGIN = 16
const TASKBAR_SAFE_AREA = 48
const SEARCH_STEP = 24
const SEARCH_MAX_DISTANCE = 480
const DISTANCE_PENALTY = 2

const DIRECTIONS: readonly [number, number][] = [
  [1, 0],
  [0, 1],
  [-1, 0],
  [0, -1],
  [1, 1],
  [1, -1],
  [-1, 1],
  [-1, -1],
]

export interface Offset {
  dx: number
  dy: number
}

export function toCssRects(icons: IconsPayload, dpr: number): CssRect[] {
  if (!icons.visible) return []
  const scale = dpr || 1
  return icons.rects.map(([l, t, r, b]) => ({
    x: l / scale,
    y: t / scale,
    w: (r - l) / scale,
    h: (b - t) / scale,
  }))
}

export function anchorTopLeft(
  anchorX: number,
  anchorY: number,
  w: number,
  h: number,
  anchor: WidgetAnchor,
): { x: number; y: number } {
  switch (anchor) {
    case 'center':
      return { x: anchorX - w / 2, y: anchorY - h / 2 }
    case 'top-right':
      return { x: anchorX - w, y: anchorY }
    case 'bottom-left':
      return { x: anchorX, y: anchorY - h }
    case 'bottom-right':
      return { x: anchorX - w, y: anchorY - h }
    case 'top-left':
      return { x: anchorX, y: anchorY }
  }
}

function overlapArea(a: CssRect, b: CssRect, pad: number): number {
  const ox = Math.min(a.x + a.w, b.x + b.w + pad) - Math.max(a.x, b.x - pad)
  const oy = Math.min(a.y + a.h, b.y + b.h + pad) - Math.max(a.y, b.y - pad)
  return ox > 0 && oy > 0 ? ox * oy : 0
}

function totalOverlap(rect: CssRect, icons: CssRect[]): number {
  return icons.reduce((sum, icon) => sum + overlapArea(rect, icon, ICON_PADDING), 0)
}

/**
 * Finds the smallest shift that moves a widget off the real desktop icons.
 * Searches outward in eight directions; if every candidate still overlaps,
 * returns the one with the least overlap weighted by travel distance.
 */
export function computeAvoidanceOffset(
  base: CssRect,
  icons: CssRect[],
  viewportW: number,
  viewportH: number,
): Offset {
  if (icons.length === 0 || base.w <= 0 || base.h <= 0 || totalOverlap(base, icons) === 0) {
    return { dx: 0, dy: 0 }
  }

  const maxX = Math.max(VIEWPORT_MARGIN, viewportW - base.w - VIEWPORT_MARGIN)
  const maxY = Math.max(VIEWPORT_MARGIN, viewportH - base.h - VIEWPORT_MARGIN - TASKBAR_SAFE_AREA)
  const clampX = (x: number) => Math.min(maxX, Math.max(VIEWPORT_MARGIN, x))
  const clampY = (y: number) => Math.min(maxY, Math.max(VIEWPORT_MARGIN, y))

  let best: Offset = { dx: 0, dy: 0 }
  let bestPenalty = Number.POSITIVE_INFINITY

  for (let dist = SEARCH_STEP; dist <= SEARCH_MAX_DISTANCE; dist += SEARCH_STEP) {
    for (const [ux, uy] of DIRECTIONS) {
      const norm = ux !== 0 && uy !== 0 ? Math.SQRT1_2 : 1
      const x = clampX(base.x + ux * norm * dist)
      const y = clampY(base.y + uy * norm * dist)
      const offset = { dx: x - base.x, dy: y - base.y }
      const overlap = totalOverlap({ ...base, x, y }, icons)
      if (overlap === 0) return offset

      const penalty = overlap + Math.hypot(offset.dx, offset.dy) * DISTANCE_PENALTY
      if (penalty < bestPenalty) {
        bestPenalty = penalty
        best = offset
      }
    }
  }
  return best
}
