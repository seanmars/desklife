import type { Point } from './types'

export interface RouteGrid {
  width: number
  height: number
  cost: (cell: number) => number
}

const SAMPLE_STEP = 0.15
const VERIFY_STEP = 0.05
const MAX_SEGMENT = 40

function cellAt(grid: RouteGrid, x: number, y: number): number {
  const cx = Math.floor(x)
  const cy = Math.floor(y)
  if (cx < 0 || cy < 0 || cx >= grid.width || cy >= grid.height) return -1
  return cy * grid.width + cx
}

/** 直線上的每一格都可以通行,且不比原路徑上最差的地形更難走. */
function lineClear(grid: RouteGrid, a: Point, b: Point, maxCost: number): boolean {
  const length = Math.hypot(b.x - a.x, b.y - a.y)
  const steps = Math.max(1, Math.ceil(length / SAMPLE_STEP))
  for (let i = 1; i < steps; i++) {
    const t = i / steps
    const cell = cellAt(grid, a.x + (b.x - a.x) * t, a.y + (b.y - a.y) * t)
    if (cell < 0) return false
    const c = grid.cost(cell)
    if (!Number.isFinite(c) || c > maxCost + 1e-6) return false
  }
  return true
}

function passable(grid: RouteGrid, p: Point): boolean {
  const cell = cellAt(grid, p.x, p.y)
  return cell >= 0 && Number.isFinite(grid.cost(cell))
}

/** 細密檢查整條折線(包含起點)都在可通行的格子上. */
function routeClear(grid: RouteGrid, points: Point[]): boolean {
  for (let i = 1; i < points.length; i++) {
    const a = points[i - 1]!
    const b = points[i]!
    const steps = Math.max(1, Math.ceil(Math.hypot(b.x - a.x, b.y - a.y) / VERIFY_STEP))
    for (let k = i === 1 ? 0 : 1; k <= steps; k++) {
      const t = k / steps
      if (!passable(grid, { x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t })) return false
    }
  }
  return true
}

/** String-pulling:只要視線不穿過更難走的地形,就跳過中間的格子. */
export function pullString(grid: RouteGrid, points: Point[], costs: number[]): Point[] {
  if (points.length <= 2) return points
  const result = [points[0]!]
  let i = 0
  while (i < points.length - 1) {
    let best = i + 1
    let maxCost = Math.max(costs[i]!, costs[i + 1]!)
    for (let k = i + 2; k < points.length && k - i <= MAX_SEGMENT; k++) {
      maxCost = Math.max(maxCost, costs[k]!)
      if (!lineClear(grid, points[i]!, points[k]!, maxCost)) break
      best = k
    }
    result.push(points[best]!)
    i = best
  }
  return result
}

/** Chaikin 切角:把折線變成圓滑曲線,端點不變. */
export function chaikin(points: Point[], iterations: number): Point[] {
  let result = points
  for (let it = 0; it < iterations && result.length >= 3; it++) {
    const next: Point[] = [result[0]!]
    for (let i = 0; i < result.length - 1; i++) {
      const a = result[i]!
      const b = result[i + 1]!
      next.push({ x: a.x * 0.75 + b.x * 0.25, y: a.y * 0.75 + b.y * 0.25 })
      next.push({ x: a.x * 0.25 + b.x * 0.75, y: a.y * 0.25 + b.y * 0.75 })
    }
    next.push(result[result.length - 1]!)
    result = next
  }
  return result
}

/**
 * 把 A* 的格子路徑變成自然的路線.
 * 回傳的點不包含起點;切角後若有點落在不可通行的格子,改用未切角的路線.
 */
export function smoothRoute(grid: RouteGrid, from: Point, cells: number[], to: Point): Point[] {
  const centers = cells.map((cell) => ({
    x: (cell % grid.width) + 0.5,
    y: Math.floor(cell / grid.width) + 0.5,
  }))
  const costs = cells.map((cell) => grid.cost(cell))
  const inner = centers.slice(1, -1)
  const innerCosts = costs.slice(1, -1)
  const raw = [from, ...inner, to]
  const rawCosts = [costs[0] ?? 1, ...innerCosts, costs[costs.length - 1] ?? 1]
  const pulled = pullString(grid, raw, rawCosts)
  const curved = chaikin(pulled, 2)
  // 依序退回:圓滑曲線 → 拉直的折線 → 原始格子路線.
  const route = [curved, pulled].find((candidate) => routeClear(grid, candidate)) ?? raw
  return route.slice(1)
}
