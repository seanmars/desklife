import { weatherSpeed } from './weather'
import type { Entity, EntityKind, SimContext } from './simTypes'
import { biomeAt, cellIndex, isWater, type Biome, type Place, type Point } from './types'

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

/** 在水面上的單位:船,海蛇,漁船與搭船出海的殖民隊. */
export function isAfloat(e: Entity): boolean {
  return (
    e.kind === 'ship' ||
    e.kind === 'serpent' ||
    e.kind === 'fisher' ||
    (e.kind === 'crew' && e.phase === 'sail')
  )
}

/** 依地形,道路與天氣調整速度.飛行與航行單位不受地形影響. */
export function effectiveSpeed(ctx: SimContext, e: Entity, base: number): number {
  const weather = weatherSpeed(ctx.state.weather.kind)
  if (e.kind === 'dragon') return base
  if (isAfloat(e)) return base * (ctx.state.weather.kind === 'storm' ? 0.6 : 1)
  const cell = cellIndex(ctx.world, e.x, e.y)
  const terrain = ctx.world.road[cell] ? 1.3 : (TERRAIN_SPEED[biomeAt(ctx.world, e.x, e.y)] ?? 1)
  return base * terrain * weather
}

interface Motion {
  /** 從靜止加速到全速需要的遊戲分鐘. */
  accel: number
  /** 距離終點多少格內開始減速. */
  arrive: number
}

/** 各類單位的慣性:船起步慢,靠港前提早減速;動物反應快. */
const MOTION: Record<EntityKind, Motion> = {
  ship: { accel: 45, arrive: 2.5 },
  serpent: { accel: 12, arrive: 1 },
  dragon: { accel: 20, arrive: 1.5 },
  caravan: { accel: 15, arrive: 1.2 },
  party: { accel: 6, arrive: 0.5 },
  bandits: { accel: 5, arrive: 0.5 },
  animal: { accel: 3, arrive: 0.4 },
  crew: { accel: 10, arrive: 0.6 },
  guards: { accel: 6, arrive: 0.5 },
  fisher: { accel: 30, arrive: 1.5 },
}

const MIN_PACE = 0.15

function throttle(e: Entity, dt: number, remaining: number): number {
  const motion = MOTION[e.kind]
  e.pace = Math.min(1, Math.max(MIN_PACE, e.pace ?? 0) + dt / motion.accel)
  const ease = remaining < motion.arrive ? Math.max(0.25, remaining / motion.arrive) : 1
  return e.pace * ease
}

/** 停下來時慢慢失去速度,下次起步會重新加速. */
export function idle(e: Entity, dt: number): void {
  e.moving = false
  e.pace = Math.max(0, (e.pace ?? 0) - dt / MOTION[e.kind].accel)
}

function remainingLength(e: Entity): number {
  const last = e.path[e.path.length - 1]
  if (!last) return 0
  const straight = distance(e, last)
  if (straight > MOTION[e.kind].arrive) return straight
  let total = 0
  let from: Point = e
  for (const p of e.path) {
    total += distance(from, p)
    from = p
  }
  return total
}

function updateFacing(e: Entity, dx: number, moved: number): void {
  // 只有明顯的水平移動才翻面,避免沿著接近垂直的曲線左右閃爍.
  if (moved > 1e-6 && Math.abs(dx) > moved * 0.35) e.facing = dx > 0 ? 1 : -1
}

/** 沿著 path 前進,有加速與抵達減速.path 走完時回傳 true. */
export function moveAlong(e: Entity, speed: number, dt: number): boolean {
  if (e.path.length === 0) {
    idle(e, dt)
    return true
  }
  let budget = ((speed * dt) / 60) * throttle(e, dt, remainingLength(e))
  const startX = e.x
  const startY = e.y
  while (budget > 0 && e.path.length > 0) {
    const target = e.path[0]!
    const dx = target.x - e.x
    const dy = target.y - e.y
    const d = Math.hypot(dx, dy)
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
  updateFacing(e, e.x - startX, Math.hypot(e.x - startX, e.y - startY))
  e.moving = e.path.length > 0
  return e.path.length === 0
}

/** 直線移動到某點,用在跟隨,戰鬥站位與飛行.有加速與抵達減速. */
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
  if (d <= stopAt + 1e-6) {
    idle(e, dt)
    return true
  }
  const step = Math.min(((speed * dt) / 60) * throttle(e, dt, d - stopAt), d - stopAt)
  e.x += (dx / d) * step
  e.y += (dy / d) * step
  updateFacing(e, (dx / d) * step, step)
  e.moving = true
  return d - step <= stopAt + 1e-6
}

/** 領隊行進方向後方的位置.lateral 讓多個跟隨者左右錯開. */
export function followSlot(leader: Entity, gap: number, lateral: number): Point {
  let dirX: number = leader.facing
  let dirY = 0
  for (const p of leader.path) {
    const d = distance(leader, p)
    if (d > 0.3) {
      dirX = (p.x - leader.x) / d
      dirY = (p.y - leader.y) / d
      break
    }
  }
  return {
    x: leader.x - dirX * gap - dirY * lateral,
    y: leader.y - dirY * gap + dirX * lateral,
  }
}

/** 跟在領隊後方.距離越遠走越快,靠近時停下,不會瞬移. */
export function follow(
  e: Entity,
  leader: Entity,
  gap: number,
  lateral: number,
  speed: number,
  dt: number,
): void {
  const slot = followSlot(leader, gap, lateral)
  const d = distance(e, slot)
  if (d < 0.3 && !leader.moving) {
    idle(e, dt)
    if (Math.abs(leader.x - e.x) > 0.2) e.facing = leader.x > e.x ? 1 : -1
    return
  }
  const catchUp = Math.min(2.2, Math.max(0.6, d / 1.2))
  moveToward(e, slot, speed * catchUp, dt, 0.05)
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

/** 聚落旁的站位.偏移後落在水面時 (海邊的聚落),改站在聚落的位置. */
export function besidePlace(ctx: SimContext, place: Place, dx: number, dy: number): Point {
  const at = { x: place.x + dx, y: place.y + dy }
  return isWater(biomeAt(ctx.world, at.x, at.y)) ? { x: place.x, y: place.y } : at
}

export function landmassAt(ctx: SimContext, p: Point): number {
  return ctx.world.landmass[cellIndex(ctx.world, p.x, p.y)] ?? -1
}

export function sameLand(ctx: SimContext, a: Point, b: Point): boolean {
  const mass = landmassAt(ctx, a)
  return mass >= 0 && mass === landmassAt(ctx, b)
}
