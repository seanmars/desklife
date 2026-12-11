import { chanceOver, seasonOf, isNight } from './clock'
import { startBattle } from './combat'
import {
  distance,
  effectiveSpeed,
  findAll,
  findNearest,
  follow,
  idle,
  moveAlong,
  sameLand,
} from './movement'
import { SPECIES, SPECIES_LIST, type Species } from './species'
import type { Animal, Entity, SimContext } from './simTypes'
import { biomeAt, biomeAtCell, cellCenter, type Point } from './types'

const BREED_SEASON = { spring: 1.6, summer: 1, autumn: 0.5, winter: 0.15 }

export function createAnimal(ctx: SimContext, species: Species, at: Point): Animal {
  const info = SPECIES[species]
  return {
    id: ctx.nextId(),
    kind: 'animal',
    species,
    x: at.x,
    y: at.y,
    path: [],
    facing: ctx.rng.chance(0.5) ? 1 : -1,
    hp: info.hp,
    maxHp: info.hp,
    state: 'wander',
    timer: ctx.rng.range(0, 90),
    battleId: null,
    moving: false,
    ageDays: 0,
    hunger: ctx.rng.range(0, 0.4),
    ownerId: null,
    targetId: null,
    repathAt: 0,
  }
}

function habitatWeight(ctx: SimContext, species: Species, p: Point): number {
  return SPECIES[species].habitat[biomeAt(ctx.world, p.x, p.y)] ?? 0
}

/** 依棲地權重隨機挑一格.用在初始族群與外來遷入. */
export function randomHabitatPoint(ctx: SimContext, species: Species): Point | null {
  const n = ctx.world.width * ctx.world.height
  for (let tries = 0; tries < 300; tries++) {
    const cell = ctx.rng.int(0, n - 1)
    const weight = SPECIES[species].habitat[biomeAtCell(ctx.world, cell)] ?? 0
    if (weight > 0 && ctx.rng.chance(weight)) return cellCenter(ctx.world, cell)
  }
  return null
}

function nearbyHabitatPoint(ctx: SimContext, a: Animal, radius: number): Point | null {
  for (let tries = 0; tries < 10; tries++) {
    const p = { x: a.x + ctx.rng.range(-radius, radius), y: a.y + ctx.rng.range(-radius, radius) }
    if (p.x < 1 || p.y < 1 || p.x >= ctx.world.width - 1 || p.y >= ctx.world.height - 1) continue
    if (habitatWeight(ctx, a.species, p) > 0 && sameLand(ctx, a, p)) return p
  }
  return null
}

export function spawnHerd(
  ctx: SimContext,
  species: Species,
  center: Point,
  count: number,
): Animal[] {
  const herd: Animal[] = []
  for (let i = 0; i < count; i++) {
    const p = { x: center.x + ctx.rng.range(-1.2, 1.2), y: center.y + ctx.rng.range(-1.2, 1.2) }
    const animal = createAnimal(
      ctx,
      species,
      habitatWeight(ctx, species, p) > 0 && sameLand(ctx, center, p) ? p : center,
    )
    animal.ageDays = ctx.rng.range(0, SPECIES[species].lifespanDays * 0.7)
    ctx.add(animal)
    herd.push(animal)
  }
  return herd
}

function isThreat(a: Animal, e: Entity): boolean {
  if (e.id === a.id || e.battleId !== null) return false
  const info = SPECIES[a.species]
  if (e.kind === 'animal') {
    return (
      e.ownerId === null &&
      SPECIES[e.species].predator &&
      SPECIES[e.species].prey.includes(a.species)
    )
  }
  if (e.kind === 'party') {
    // 被隊伍鎖定要馴服的動物不會逃.
    if (e.goal?.targetId === a.id) return false
    return !info.predator || a.hunger < 2
  }
  return e.kind === 'bandits' || e.kind === 'dragon'
}

function nearFire(ctx: SimContext, a: Animal): Point | null {
  for (const fire of ctx.state.fires) {
    const p = cellCenter(ctx.world, fire.cell)
    if (distance(a, p) < 3.5) return p
  }
  return null
}

function startFlee(ctx: SimContext, a: Animal, from: Point): void {
  const angle = Math.atan2(a.y - from.y, a.x - from.x) + ctx.rng.range(-0.6, 0.6)
  const target = { x: a.x + Math.cos(angle) * 5, y: a.y + Math.sin(angle) * 5 }
  const path = sameLand(ctx, a, target) ? ctx.path('animal', a, target, { maxExpand: 300 }) : null
  if (!path) return
  a.path = path
  a.state = 'flee'
  a.timer = 30
}

export function updateAnimal(ctx: SimContext, a: Animal, dt: number): void {
  const info = SPECIES[a.species]
  a.ageDays += dt / 1440
  if (a.ownerId === null && a.ageDays > info.lifespanDays) {
    ctx.state.stats.deaths++
    ctx.remove(a.id)
    return
  }
  if (info.predator && a.ownerId === null) {
    a.hunger += dt / 1440
    if (a.hunger > 3.5) {
      if (ctx.rng.chance(0.5))
        ctx.log('nature', `A starving ${info.label} perished near ${ctx.nearName(a.x, a.y)}.`)
      ctx.state.stats.deaths++
      ctx.remove(a.id)
      return
    }
  }
  if (a.battleId !== null) return

  if (a.ownerId !== null) {
    followOwner(ctx, a, dt)
    return
  }
  if (a.state === 'held') {
    const holder = a.targetId === null ? undefined : ctx.get(a.targetId)
    if (!holder || holder.kind !== 'party' || holder.state !== 'taming') a.state = 'wander'
    idle(a, dt)
    return
  }

  if (a.state !== 'flee') {
    const fire = nearFire(ctx, a)
    const threat =
      fire ?? findNearest(ctx, a, info.predator ? 3 : 4, (e): e is Entity => isThreat(a, e))
    if (threat) {
      startFlee(ctx, a, threat)
      if (a.state === 'flee') return
    }
  }

  const speed = effectiveSpeed(ctx, a, info.speed)
  switch (a.state) {
    case 'flee':
      a.timer -= dt
      if (moveAlong(a, speed * 1.3, dt) || a.timer <= 0) {
        a.state = 'wander'
        a.path = []
        a.timer = 20
      }
      return
    case 'hunt':
      hunt(ctx, a, speed, dt)
      return
    case 'stalk':
      stalk(ctx, a, speed, dt)
      return
    default:
      wander(ctx, a, speed, dt)
  }
}

function followOwner(ctx: SimContext, a: Animal, dt: number): void {
  const owner = ctx.get(a.ownerId!)
  if (!owner) {
    a.ownerId = null
    a.state = 'wander'
    return
  }
  const lateral = (a.id % 2 === 0 ? 1 : -1) * (0.45 + (a.id % 3) * 0.15)
  follow(a, owner, 1.1, lateral, Math.max(SPECIES[a.species].speed, 4), dt)
}

function wander(ctx: SimContext, a: Animal, speed: number, dt: number): void {
  const info = SPECIES[a.species]
  if (info.predator && a.hunger > 0.6 && ctx.rng.chance(0.2)) {
    const prey = findNearest(
      ctx,
      a,
      12,
      (e): e is Animal =>
        e.kind === 'animal' &&
        e.ownerId === null &&
        e.battleId === null &&
        info.prey.includes(e.species),
    )
    if (prey && sameLand(ctx, a, prey)) {
      a.state = 'hunt'
      a.targetId = prey.id
      a.timer = 180
      a.path = []
      return
    }
  }
  // 夜裡飢餓的狼群會偷襲露營的隊伍與商隊.
  if (a.species === 'wolf' && a.hunger > 1 && isNight(ctx.state.time) && ctx.rng.chance(0.05)) {
    const pack = findAll(
      ctx,
      a,
      4,
      (e): e is Animal => e.kind === 'animal' && e.species === 'wolf' && e.ownerId === null,
    )
    const camper = findNearest(
      ctx,
      a,
      7,
      (e): e is Entity =>
        (e.kind === 'party' || e.kind === 'caravan') && e.state === 'camp' && e.battleId === null,
    )
    if (pack.length >= 2 && camper && sameLand(ctx, a, camper)) {
      a.state = 'stalk'
      a.targetId = camper.id
      a.timer = 120
      a.path = []
      return
    }
  }
  if (moveAlong(a, speed * 0.6, dt)) {
    a.timer -= dt
    if (a.timer <= 0) {
      const target = nearbyHabitatPoint(ctx, a, 8)
      a.path = target ? (ctx.path('animal', a, target, { maxExpand: 500 }) ?? []) : []
      a.timer = ctx.rng.range(30, 150)
    }
  }
}

function hunt(ctx: SimContext, a: Animal, speed: number, dt: number): void {
  const prey = a.targetId === null ? undefined : ctx.get(a.targetId)
  a.timer -= dt
  if (!prey || prey.kind !== 'animal' || prey.battleId !== null || a.timer <= 0) {
    a.state = 'wander'
    a.path = []
    return
  }
  if (distance(a, prey) < 0.8) {
    const odds = SPECIES[a.species].power / (SPECIES[a.species].power + SPECIES[prey.species].power)
    if (ctx.rng.chance(0.3 + odds * 0.6)) {
      a.hunger = 0
      ctx.state.stats.deaths++
      if (ctx.rng.chance(0.3)) {
        ctx.log(
          'nature',
          `A ${SPECIES[a.species].label} brought down a ${SPECIES[prey.species].label} near ${ctx.nearName(a.x, a.y)}.`,
        )
      }
      ctx.remove(prey.id)
    } else {
      startFlee(ctx, prey, a)
    }
    a.state = 'wander'
    a.path = []
    a.timer = 60
    return
  }
  if (ctx.state.time >= a.repathAt || a.path.length === 0) {
    a.path = ctx.path('animal', a, prey, { maxExpand: 600 }) ?? []
    a.repathAt = ctx.state.time + 20
    if (!a.path.length) {
      a.state = 'wander'
      return
    }
  }
  moveAlong(a, speed * 1.25, dt)
}

function stalk(ctx: SimContext, a: Animal, speed: number, dt: number): void {
  const target = a.targetId === null ? undefined : ctx.get(a.targetId)
  a.timer -= dt
  if (!target || target.battleId !== null || a.timer <= 0) {
    a.state = 'wander'
    return
  }
  if (distance(a, target) < 1) {
    const pack = findAll(
      ctx,
      a,
      4,
      (e): e is Animal =>
        e.kind === 'animal' && e.species === a.species && e.ownerId === null && e.battleId === null,
    )
    startBattle(
      ctx,
      pack,
      [target],
      `A wolf pack fell upon ${target.kind === 'party' ? target.name : 'a camping caravan'}`,
    )
    return
  }
  // 沿著陸路接近,不直線穿過水面.
  if (ctx.state.time >= a.repathAt || a.path.length === 0) {
    a.path = ctx.path('animal', a, target, { maxExpand: 600 }) ?? []
    a.repathAt = ctx.state.time + 20
    if (!a.path.length) {
      a.state = 'wander'
      return
    }
  }
  moveAlong(a, speed * 1.2, dt)
}

/** 每次週期流程一次,hours 是距離上一次流程的小時數:依 logistic 成長與季節產生新個體,滅絕時偶爾從外地遷入. */
export function ecologyPulse(ctx: SimContext, hours: number): void {
  const season = seasonOf(ctx.state.time)
  for (const species of SPECIES_LIST) {
    const info = SPECIES[species]
    const cap = ctx.world.capacity[species] ?? 0
    if (cap <= 0) continue
    const wild = ctx.state.entities.filter(
      (e): e is Animal => e.kind === 'animal' && e.species === species && e.ownerId === null,
    )
    if (wild.length === 0) {
      if (ctx.rng.chance(chanceOver(0.015, hours))) {
        const at = randomHabitatPoint(ctx, species)
        if (at) {
          spawnHerd(ctx, species, at, ctx.rng.int(info.herd[0], info.herd[1]))
          ctx.log(
            'nature',
            `${info.label === 'wild horse' ? 'Wild horses' : `A few ${info.label}s`} wandered in from the wilds.`,
          )
        }
      }
      continue
    }
    const parents = info.predator ? wild.filter((a) => a.hunger < 0.6) : wild
    const expected =
      parents.length *
      info.breedRate *
      Math.max(0, 1 - wild.length / cap) *
      BREED_SEASON[season] *
      hours
    const births = Math.floor(expected) + (ctx.rng.chance(expected % 1) ? 1 : 0)
    for (let i = 0; i < births; i++) {
      const parent = ctx.rng.pick(parents)
      const baby = createAnimal(ctx, species, {
        x: parent.x + ctx.rng.range(-0.5, 0.5),
        y: parent.y + ctx.rng.range(-0.5, 0.5),
      })
      if (!sameLand(ctx, parent, baby)) {
        baby.x = parent.x
        baby.y = parent.y
      }
      ctx.add(baby)
      ctx.state.stats.births++
    }
  }
}
