import { weatherSpeed } from './weather'
import type { Entity, SimContext } from './simTypes'
import { biomeAt, cellIndex, type Biome, type Place, type Point } from './types'

const TERRAIN_SPEED: Partial<Record<Biome, number>> = {
  forest: 0.8,
  taiga: 0.8,
  swamp: 0.6,
  hills: 0.75,
  mountain: 0.5,
  snow: 0.55,
  desert: 0.85,
}

export function distance(a: Point, b: Point): number {
  return Math.hypot(a.x - b.x, a.y - b.y)
}

/** 依地形,道路與天氣調整速度.飛行與航行單位不受地形影響. */
export function effectiveSpeed(ctx: SimContext, e: Entity, base: number): number {
  const weather = weatherSpeed(ctx.state.weather.kind)
  if (e.kind === 'dragon') return base
  if (e.kind === 'ship' || e.kind === 'serpent')
    return base * (ctx.state.weather.kind === 'storm' ? 0.6 : 1)
  const cell = cellIndex(ctx.world, e.x, e.y)
  const terrain = ctx.world.road[cell] ? 1.3 : (TERRAIN_SPEED[biomeAt(ctx.world, e.x, e.y)] ?? 1)
  return base * terrain * weather
}

/** 沿著 path 前進.path 走完時回傳 true. */
export function moveAlong(e: Entity, speed: number, dt: number): boolean {
  let budget = (speed * dt) / 60
  e.moving = e.path.length > 0
  while (budget > 0 && e.path.length > 0) {
    const target = e.path[0]!
    const dx = target.x - e.x
    const dy = target.y - e.y
    const d = Math.hypot(dx, dy)
    if (Math.abs(dx) > 0.02) e.facing = dx > 0 ? 1 : -1
    if (d <= budget) {
      e.x = target.x
      e.y = target.y
      e.path.shift()
      budget -= d
    } else {
      e.x += (dx / d) * budget
      e.y += (dy / d) * budget
      budget = 0
    }
  }
  return e.path.length === 0
}

/** 直線移動到某點,用在跟隨與飛行. */
export function moveToward(
  e: Entity,
  target: Point,
  speed: number,
  dt: number,
  stopAt = 0,
): boolean {
  const dx = target.x - e.x
  const dy = target.y - e.y
  const d = Math.hypot(dx, dy)
  if (d <= stopAt) {
    e.moving = false
    return true
  }
  const step = Math.min((speed * dt) / 60, d - stopAt)
  e.x += (dx / d) * step
  e.y += (dy / d) * step
  if (Math.abs(dx) > 0.02) e.facing = dx > 0 ? 1 : -1
  e.moving = true
  return d - step <= stopAt + 1e-6
}

export function findNearest<T extends Entity>(
  ctx: SimContext,
  from: Point,
  radius: number,
  match: (e: Entity) => e is T,
): T | null {
  let best: T | null = null
  let bestDist = radius
  for (const e of ctx.state.entities) {
    if (!match(e)) continue
    const d = distance(from, e)
    if (d <= bestDist) {
      best = e
      bestDist = d
    }
  }
  return best
}

export function findAll<T extends Entity>(
  ctx: SimContext,
  from: Point,
  radius: number,
  match: (e: Entity) => e is T,
): T[] {
  return ctx.state.entities.filter((e): e is T => match(e) && distance(from, e) <= radius)
}

export function nearestPlace(
  ctx: SimContext,
  from: Point,
  match: (p: Place) => boolean,
): Place | null {
  let best: Place | null = null
  let bestDist = Infinity
  for (const p of ctx.world.places) {
    if (!match(p)) continue
    const d = distance(from, p)
    if (d < bestDist) {
      best = p
      bestDist = d
    }
  }
  return best
}

export function landmassAt(ctx: SimContext, p: Point): number {
  return ctx.world.landmass[cellIndex(ctx.world, p.x, p.y)] ?? -1
}

export function sameLand(ctx: SimContext, a: Point, b: Point): boolean {
  const mass = landmassAt(ctx, a)
  return mass >= 0 && mass === landmassAt(ctx, b)
}
