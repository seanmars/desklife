import { isNight } from './clock'
import { describe, HP_PER_GUARD, startBattle } from './combat'
import {
  besidePlace,
  distance,
  effectiveSpeed,
  findAll,
  findNearest,
  idle,
  moveAlong,
  sameLand,
} from './movement'
import type { Animal, Bandits, Entity, Fisher, Guards, SimContext } from './simTypes'
import { cellIndex, isTradePlace, isWater, biomeAt, type Place } from './types'

const DAY = 1440

// ---------- 巡邏隊 ----------

export function createGuards(ctx: SimContext, home: Place): Guards {
  const members = 4
  return {
    id: ctx.nextId(),
    kind: 'guards',
    ...besidePlace(ctx, home, -0.6, 0.8),
    path: [],
    facing: 1,
    hp: members * HP_PER_GUARD,
    maxHp: members * HP_PER_GUARD,
    state: 'patrol',
    timer: ctx.rng.range(10, 60),
    battleId: null,
    moving: false,
    homeId: home.id,
    members,
    destId: null,
    targetId: null,
    repathAt: 0,
    until: ctx.state.time + DAY * ctx.rng.range(8, 12),
  }
}

/** 巡邏隊會追擊的目標:盜匪與狼.熊太危險,不主動招惹. */
function isFoe(e: Entity): e is Bandits | Animal {
  if (e.battleId !== null) return false
  if (e.kind === 'bandits') return true
  return e.kind === 'animal' && e.ownerId === null && e.species === 'wolf'
}

function stopChase(g: Guards): void {
  g.state = 'patrol'
  g.targetId = null
  g.path = []
}

function chase(ctx: SimContext, g: Guards, speed: number, dt: number): void {
  const foe = g.targetId === null ? undefined : ctx.get(g.targetId)
  if (!foe || !isFoe(foe) || distance(g, foe) > 12) return stopChase(g)
  if (distance(g, foe) < 1) {
    const pack = findAll(ctx, foe, 3, (e): e is Bandits | Animal => isFoe(e) && e.kind === foe.kind)
    const home = ctx.place(g.homeId)
    startBattle(
      ctx,
      [g],
      pack.length ? pack : [foe],
      `The patrol from ${home.name} charged ${describe(ctx, foe)}`,
    )
    return
  }
  if (g.path.length === 0 || ctx.state.time >= g.repathAt) {
    g.path = ctx.path('foot', g, foe, { maxExpand: 2500 }) ?? []
    g.repathAt = ctx.state.time + 15
    if (!g.path.length) return stopChase(g)
  }
  moveAlong(g, speed * 1.25, dt)
}

export function updateGuards(ctx: SimContext, g: Guards, dt: number): void {
  if (g.battleId !== null) return
  const speed = effectiveSpeed(ctx, g, 3)
  if (g.state === 'flee') {
    if (moveAlong(g, speed * 1.2, dt)) stopChase(g)
    return
  }
  if (g.state === 'chase') return chase(ctx, g, speed, dt)

  const home = ctx.place(g.homeId)
  if (ctx.state.time >= g.until) {
    ctx.log('growth', `The patrol from ${home.name} finished its tour of duty.`)
    ctx.remove(g.id)
    return
  }
  const foe = findNearest(ctx, g, 6, isFoe)
  if (foe && sameLand(ctx, g, foe)) {
    g.state = 'chase'
    g.targetId = foe.id
    g.path = []
    g.repathAt = 0
    return
  }
  if (g.path.length) {
    moveAlong(g, speed * 0.85, dt)
    return
  }
  // 在哨點休息,然後挑下一個巡邏目的地.
  idle(g, dt)
  g.hp = Math.min(g.maxHp, g.hp + (0.2 * g.maxHp * dt) / 60)
  g.timer -= dt
  if (g.timer > 0) return
  g.timer = ctx.rng.range(40, 120)
  const posts = ctx.world.places.filter(
    (p) =>
      (isTradePlace(p.kind) || p.kind === 'tower') &&
      p.id !== g.destId &&
      p.landmass === home.landmass &&
      distance(home, p) <= 40,
  )
  if (!posts.length) return
  const post = ctx.rng.pick(posts)
  g.path = ctx.path('foot', g, post, { maxExpand: 8000 }) ?? []
  if (g.path.length) g.destId = post.id
}

// ---------- 漁船 ----------

export function createFisher(ctx: SimContext, port: Place): Fisher {
  const berth = ctx.berth(port.id)
  return {
    id: ctx.nextId(),
    kind: 'fisher',
    x: berth.x,
    y: berth.y,
    path: [],
    facing: 1,
    hp: 10,
    maxHp: 10,
    state: 'docked',
    timer: ctx.rng.range(20, 200),
    battleId: null,
    moving: false,
    portId: port.id,
  }
}

/** 港口的停泊點在水面上時,才能派出漁船. */
export function canFish(ctx: SimContext, port: Place): boolean {
  const berth = ctx.berth(port.id)
  return isWater(biomeAt(ctx.world, berth.x, berth.y))
}

function castOff(ctx: SimContext, f: Fisher): boolean {
  const { world, rng } = ctx
  const berth = ctx.berth(f.portId)
  const body = world.waterBody[cellIndex(world, berth.x, berth.y)] ?? -1
  if (body < 0) return false
  for (let tries = 0; tries < 8; tries++) {
    const spot = { x: berth.x + rng.range(-9, 9), y: berth.y + rng.range(-7, 7) }
    if (spot.x < 1 || spot.y < 1 || spot.x >= world.width - 1 || spot.y >= world.height - 1)
      continue
    if (distance(spot, berth) < 3 || world.waterBody[cellIndex(world, spot.x, spot.y)] !== body)
      continue
    const path = ctx.path('ship', f, spot, { maxExpand: 3000 })
    if (!path) continue
    f.path = path
    f.state = 'out'
    return true
  }
  return false
}

export function updateFisher(ctx: SimContext, f: Fisher, dt: number): void {
  if (f.battleId !== null) return
  const storm = ctx.state.weather.kind === 'storm'
  const speed = effectiveSpeed(ctx, f, 3)
  switch (f.state) {
    case 'out':
      if (moveAlong(f, speed, dt)) {
        f.state = 'fishing'
        f.timer = ctx.rng.range(120, 260)
      }
      return
    case 'fishing':
      idle(f, dt)
      f.timer -= dt
      if (f.timer > 0 && !storm) return
      f.path = ctx.path('ship', f, ctx.berth(f.portId), { maxExpand: 3000 }) ?? []
      if (!f.path.length) {
        ctx.remove(f.id)
        return
      }
      f.state = 'home'
      return
    case 'home':
      if (moveAlong(f, speed, dt)) {
        const ps = ctx.placeState(f.portId)
        ps.food += 8
        ps.wealth += 2
        f.state = 'docked'
        f.timer = ctx.rng.range(90, 240)
      }
      return
    default:
      idle(f, dt)
      f.timer -= dt
      if (f.timer > 0 || storm || isNight(ctx.state.time)) return
      if (!castOff(ctx, f)) f.timer = 120
  }
}
