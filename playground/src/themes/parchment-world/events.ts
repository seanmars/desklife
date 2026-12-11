import { createBandits, createCaravan, createParty } from './agents'
import { chanceOver, isNight, seasonOf } from './clock'
import { startBattle } from './combat'
import { randomHabitatPoint, spawnHerd } from './ecology'
import { commitPlace, freeBlueprint, gainCoin } from './growth'
import { distance, effectiveSpeed, findNearest, idle, moveAlong, moveToward } from './movement'
import { monsterName } from './names'
import type { Entity, Monster, Ship, SimContext } from './simTypes'
import { SPECIES } from './species'
import {
  biomeAtCell,
  cellCenter,
  cellIndex,
  isTown,
  isTradePlace,
  isWater,
  type Place,
  type Point,
} from './types'
import { canFish, createFisher } from './units'
import { isWet } from './weather'

const DAY = 1440

function settlements(ctx: SimContext): Place[] {
  return ctx.world.places.filter((p) => isTradePlace(p.kind))
}

function count(ctx: SimContext, kind: Entity['kind']): number {
  return ctx.state.entities.filter((e) => e.kind === kind).length
}

// ---------- 經濟與人口 ----------

const PRODUCTION: Partial<Record<Place['kind'], number>> = {
  farm: 3,
  port: 2,
  village: 1.2,
  town: 0.6,
  castle: 0.5,
  mine: 0.3,
  pasture: 1.5,
  lumber: 0.4,
}

/** 人口上限.聚落長到上限後,要升級才會繼續成長. */
const POPULATION_CAP: Partial<Record<Place['kind'], number>> = {
  castle: 900,
  town: 420,
  port: 320,
  village: 160,
  mine: 120,
  farm: 90,
  lumber: 60,
  pasture: 50,
}

export function caravanCap(ctx: SimContext): number {
  const base = Math.min(12, Math.max(1, Math.round(settlements(ctx).length * 0.5)))
  return base + ctx.state.growth.level
}

function partyCap(ctx: SimContext): number {
  const base = Math.min(6, Math.max(1, Math.round(settlements(ctx).length / 4)))
  return base + Math.floor(ctx.state.growth.level / 2)
}

const SUPPLY: Partial<Record<Place['kind'], { food: number; wealth: number }>> = {
  farm: { food: 1.5, wealth: 0 },
  pasture: { food: 0.8, wealth: 0.05 },
  lumber: { food: 0, wealth: 0.15 },
  mine: { food: 0, wealth: 0.2 },
}

function nearestTown(ctx: SimContext, from: Place): Place | null {
  let best: Place | null = null
  let bestDist = 12
  for (const p of ctx.world.places) {
    if (!isTown(p.kind) || p.landmass !== from.landmass) continue
    const d = distance(p, from)
    if (d < bestDist) {
      best = p
      bestDist = d
    }
  }
  return best
}

export function economyPulse(ctx: SimContext, hours: number): void {
  const { state, rng } = ctx
  const season = seasonOf(state.time)
  const yieldFactor = { spring: 1, summer: 1.2, autumn: 1.4, winter: 0.4 }[season]
  // 至少要有兩個聚落才有生意可做.
  const trading = settlements(ctx).length >= 2
  for (const place of settlements(ctx)) {
    const ps = ctx.placeState(place.id)
    ps.food += (PRODUCTION[place.kind] ?? 0) * yieldFactor * hours
    ps.food -= ps.population * 0.004 * hours
    if (ps.food < 0) {
      ps.food = 0
      ps.population *= 0.995 ** hours
    } else if (ps.food > ps.population * 0.1 && ps.population < (POPULATION_CAP[place.kind] ?? 0)) {
      ps.population *= 1.002 ** hours
    }
    // 農田與牧場供應最近的聚落糧食;伐木場與礦場讓它更富有.
    const supply = SUPPLY[place.kind]
    if (supply) {
      const town = nearestTown(ctx, place)
      if (town) {
        const home = ctx.placeState(town.id)
        home.food += supply.food * yieldFactor * hours
        home.wealth += supply.wealth * hours
      }
    }
    if (ps.plagueUntil > state.time) ps.population *= 0.993 ** hours
    ps.wealth =
      ps.wealth * 0.998 ** hours +
      (ps.population * 0.0008 + (ps.festivalUntil > state.time ? 0.5 : 0)) * hours

    const plagued = ps.plagueUntil > state.time
    const festival = ps.festivalUntil > state.time ? 2 : 1
    if (
      !plagued &&
      trading &&
      ps.wealth > 45 &&
      count(ctx, 'caravan') < caravanCap(ctx) &&
      rng.chance(chanceOver(0.05 * festival, hours))
    ) {
      ps.wealth -= 12
      ctx.add(createCaravan(ctx, place))
    }
  }

  // 還沒有城鎮時,冒險者在村莊集結.
  const large = settlements(ctx).filter((p) => p.kind === 'castle' || p.kind === 'town')
  const halls = large.length ? large : settlements(ctx).filter((p) => isTown(p.kind))
  if (halls.length && count(ctx, 'party') < partyCap(ctx) && rng.chance(chanceOver(0.03, hours))) {
    const hall = rng.pick(halls)
    const party = createParty(ctx, hall)
    ctx.add(party)
    ctx.log('party', `A new company, ${party.name}, gathered in ${hall.name}.`)
  }

  for (const camp of ctx.world.places.filter((p) => p.kind === 'camp')) {
    const ps = ctx.placeState(camp.id)
    if (ps.clearedUntil > state.time) continue
    const gangs = ctx.state.entities.filter(
      (e) => e.kind === 'bandits' && e.campId === camp.id,
    ).length
    const wanted = ps.treasure >= 60 ? 2 : 1
    if (gangs < wanted && rng.chance(chanceOver(gangs === 0 ? 0.02 : 0.05, hours))) {
      ps.treasure = Math.max(0, ps.treasure - 30)
      ctx.add(createBandits(ctx, camp))
      if (gangs === 0) ctx.log('event', `Cutthroats gathered at the camp of ${camp.name}.`)
    }
  }

  const fishers = ctx.state.entities.filter((e) => e.kind === 'fisher')
  const idlePorts = ctx.world.places.filter(
    (p) => p.kind === 'port' && canFish(ctx, p) && !fishers.some((f) => f.portId === p.id),
  )
  if (
    idlePorts.length &&
    fishers.length < 2 + ctx.state.growth.level &&
    rng.chance(chanceOver(0.08, hours))
  ) {
    ctx.add(createFisher(ctx, rng.pick(idlePorts)))
  }
}

// ---------- 野火 ----------

const FLAMMABLE: Record<string, number> = {
  forest: 0.14,
  taiga: 0.14,
  plains: 0.04,
  swamp: 0.02,
  hills: 0.04,
}

export function ignite(ctx: SimContext, cell: number): boolean {
  const biome = biomeAtCell(ctx.world, cell)
  if (!(biome in FLAMMABLE)) return false
  if (
    ctx.state.fires.some((f) => f.cell === cell) ||
    ctx.state.scorched.some((s) => s.cell === cell)
  )
    return false
  ctx.state.fires.push({ cell, until: ctx.state.time + ctx.rng.range(180, 360) })
  return true
}

export function firesPulse(ctx: SimContext, hours: number): void {
  const { state, rng, world } = ctx
  state.scorched = state.scorched.filter((s) => s.until > state.time)
  if (!state.fires.length) return
  const wet = isWet(state.weather.kind)
  const next: typeof state.fires = []
  for (const fire of state.fires) {
    if ((wet && rng.chance(chanceOver(0.45, hours))) || fire.until <= state.time) {
      state.scorched.push({ cell: fire.cell, until: state.time + DAY * 8 })
      if (state.wildfire) state.wildfire.burned++
      continue
    }
    next.push(fire)
  }
  state.fires = next
  if (!wet && state.fires.length < 80) {
    for (const fire of state.fires.slice()) {
      const x = fire.cell % world.width
      const y = Math.floor(fire.cell / world.width)
      for (const [dx, dy] of [
        [1, 0],
        [-1, 0],
        [0, 1],
        [0, -1],
      ] as const) {
        const nx = x + dx
        const ny = y + dy
        if (nx < 0 || ny < 0 || nx >= world.width || ny >= world.height) continue
        const cell = ny * world.width + nx
        if (rng.chance(chanceOver(FLAMMABLE[biomeAtCell(world, cell)] ?? 0, hours)))
          ignite(ctx, cell)
      }
    }
  }
  for (const fire of state.fires) {
    if (!rng.chance(0.3)) continue
    const at = cellCenter(world, fire.cell)
    ctx.fx('fire', at.x, at.y)
  }
  if (!state.fires.length && state.wildfire) {
    const { burned, near } = state.wildfire
    ctx.log('nature', `The wildfire near ${near} burned out after scorching ${burned * 40} acres.`)
    state.wildfire = null
  }
}

// ---------- 怪物 ----------

function createMonster(ctx: SimContext, kind: 'dragon' | 'serpent', at: Point): Monster {
  const hp = kind === 'dragon' ? 140 : 80
  return {
    id: ctx.nextId(),
    kind,
    name: kind === 'dragon' ? monsterName(ctx.rng) : 'a sea serpent',
    x: at.x,
    y: at.y,
    path: [],
    facing: 1,
    hp,
    maxHp: hp,
    state: kind === 'dragon' ? 'rest' : 'swim',
    timer: ctx.rng.range(60, 240),
    battleId: null,
    moving: false,
    homeX: at.x,
    homeY: at.y,
    targetPlaceId: null,
    leaveAt: ctx.state.time + DAY * ctx.rng.range(2, 4),
  }
}

export function updateMonster(ctx: SimContext, m: Monster, dt: number): void {
  if (m.battleId !== null) return
  if (m.kind === 'serpent') return updateSerpent(ctx, m, dt)
  const home = { x: m.homeX, y: m.homeY }
  switch (m.state) {
    case 'fly': {
      const target = m.targetPlaceId === null ? null : ctx.place(m.targetPlaceId)
      if (!target) {
        m.state = 'return'
        return
      }
      if (moveToward(m, target, 8, dt, 0.5)) {
        m.state = 'burn'
        m.timer = 60
      }
      return
    }
    case 'burn': {
      const target = ctx.place(m.targetPlaceId!)
      m.timer -= dt
      // 繞著目標盤旋:追著一個沿橢圓移動的點飛,不會瞬移.
      const angle = ctx.state.time / 14
      moveToward(
        m,
        { x: target.x + Math.cos(angle) * 1.8, y: target.y - 0.6 + Math.sin(angle) * 0.8 },
        8,
        dt,
      )
      if (ctx.rng.chance(0.1))
        ctx.fx('fire', target.x + ctx.rng.range(-1, 1), target.y + ctx.rng.range(-1, 0.5))
      if (m.timer <= 0) {
        const ps = ctx.placeState(target.id)
        ps.wealth *= 0.6
        ps.population *= 0.85
        ps.burnedUntil = ctx.state.time + DAY
        const near = cellIndex(
          ctx.world,
          target.x + ctx.rng.range(-3, 3),
          target.y + ctx.rng.range(-3, 3),
        )
        if (ignite(ctx, near) && !ctx.state.wildfire)
          ctx.state.wildfire = { burned: 0, near: target.name }
        ctx.log('event', `${m.name} set ${target.name} ablaze and flew back to its lair.`)
        m.state = 'return'
      }
      return
    }
    case 'return':
      if (moveToward(m, home, 7, dt, 0.3)) {
        m.state = 'rest'
        m.timer = ctx.rng.range(240, 600)
      }
      return
    case 'leave': {
      const edge = { x: m.x < ctx.world.width / 2 ? -6 : ctx.world.width + 6, y: m.y - 10 }
      // 目標點跟著龍移動,所以要用「飛出地圖」判斷離開,否則龍永遠到不了.
      const gone = m.x < -5 || m.x > ctx.world.width + 5 || m.y < -5
      if (moveToward(m, edge, 9, dt) || gone) ctx.remove(m.id)
      return
    }
    default:
      idle(m, dt)
      m.timer -= dt
      if (m.timer > 0) return
      if (ctx.state.time >= m.leaveAt) {
        m.state = 'leave'
        ctx.log('event', `${m.name} spread its wings and vanished beyond the horizon.`)
        return
      }
      {
        const towns = settlements(ctx).filter((p) => distance(p, m) < 60)
        if (towns.length) {
          m.targetPlaceId = ctx.rng.pick(towns).id
          m.state = 'fly'
        } else {
          m.timer = 240
        }
      }
  }
}

/** 兩點之間的直線是否都在水面上.取樣間隔和路徑平滑的檢查一致. */
function openWater(ctx: SimContext, from: Point, to: Point): boolean {
  const steps = Math.max(1, Math.ceil(distance(from, to) / 0.05))
  for (let i = 0; i <= steps; i++) {
    const t = i / steps
    const cell = cellIndex(ctx.world, from.x + (to.x - from.x) * t, from.y + (to.y - from.y) * t)
    if (!isWater(biomeAtCell(ctx.world, cell))) return false
  }
  return true
}

function updateSerpent(ctx: SimContext, m: Monster, dt: number): void {
  if (ctx.state.time >= m.leaveAt) {
    ctx.log('event', 'The sea serpent sank back into the deep.')
    ctx.remove(m.id)
    return
  }
  // 只攻擊航行中的船.停泊的船沒有目的地,逃跑中的船剛脫離戰鬥.
  const ship = findNearest(
    ctx,
    m,
    3,
    (e): e is Ship => e.kind === 'ship' && e.battleId === null && e.state === 'sail',
  )
  if (ship && distance(m, ship) < 1) {
    startBattle(ctx, [m], [ship], `A sea serpent rose beneath ${ship.name}`)
    return
  }
  // 直線追船.中間隔著陸地時不追,海蛇才不會爬上岸.
  if (ship && openWater(ctx, m, ship)) {
    // 追擊會偏離原本的巡游路線.清掉它,之後從目前的位置重新規劃.
    m.path = []
    moveToward(m, ship, 5, dt)
    return
  }
  if (moveAlong(m, effectiveSpeed(ctx, m, 2.5), dt)) {
    m.timer -= dt
    if (m.timer <= 0) {
      const body = ctx.world.waterBody[cellIndex(ctx.world, m.x, m.y)]
      const target = { x: m.x + ctx.rng.range(-12, 12), y: m.y + ctx.rng.range(-8, 8) }
      if (ctx.world.waterBody[cellIndex(ctx.world, target.x, target.y)] === body) {
        m.path = ctx.path('ship', m, target, { maxExpand: 2000 }) ?? []
      }
      m.timer = ctx.rng.range(30, 120)
    }
  }
}

// ---------- 隨機事件 ----------

interface WorldEvent {
  /** 每小時發生的機率. */
  chance: (ctx: SimContext) => number
  run: (ctx: SimContext) => boolean
}

function pickSettlement(ctx: SimContext, match: (p: Place) => boolean = () => true): Place | null {
  const options = settlements(ctx).filter(match)
  return options.length ? ctx.rng.pick(options) : null
}

const EVENTS: Record<string, WorldEvent> = {
  festival: {
    chance: () => 0.012,
    run: (ctx) => {
      const place = pickSettlement(
        ctx,
        (p) => ctx.placeState(p.id).plagueUntil < ctx.state.time && p.kind !== 'mine',
      )
      if (!place) return false
      const ps = ctx.placeState(place.id)
      ps.festivalUntil = ctx.state.time + DAY
      ps.wealth += 15
      ctx.log('event', `${place.name} holds a harvest festival. Merchants flock to its gates.`)
      return true
    },
  },
  plague: {
    chance: (ctx) => (settlements(ctx).length >= 3 ? 0.004 : 0),
    run: (ctx) => {
      const place = pickSettlement(ctx, (p) => ctx.placeState(p.id).plagueUntil < ctx.state.time)
      if (!place) return false
      ctx.placeState(place.id).plagueUntil = ctx.state.time + DAY * 2
      ctx.log(
        'event',
        `A sickness spreads through ${place.name}. Caravans turn away from its roads.`,
      )
      return true
    },
  },
  wildfire: {
    chance: (ctx) => {
      if (ctx.state.wildfire || isWet(ctx.state.weather.kind)) return 0
      return { spring: 0.004, summer: 0.02, autumn: 0.008, winter: 0 }[seasonOf(ctx.state.time)]
    },
    run: (ctx) => {
      for (let tries = 0; tries < 50; tries++) {
        const cell = ctx.rng.int(0, ctx.world.width * ctx.world.height - 1)
        const biome = biomeAtCell(ctx.world, cell)
        if ((biome === 'forest' || biome === 'taiga') && ignite(ctx, cell)) {
          const at = cellCenter(ctx.world, cell)
          ctx.state.wildfire = { burned: 0, near: ctx.nearName(at.x, at.y) }
          ctx.log('nature', `Lightning sparked a wildfire near ${ctx.state.wildfire.near}.`)
          return true
        }
      }
      return false
    },
  },
  dragon: {
    chance: (ctx) => {
      const towns = settlements(ctx).filter((p) => isTown(p.kind)).length
      return count(ctx, 'dragon') || towns < 3 ? 0 : 0.003
    },
    run: (ctx) => {
      const lair =
        ctx.world.places.find((p) => p.kind === 'volcano') ??
        ctx.world.places.find((p) => p.kind === 'ruins') ??
        null
      if (!lair) return false
      const dragon = createMonster(ctx, 'dragon', { x: lair.x, y: lair.y - 1 })
      ctx.add(dragon)
      ctx.log('event', `${dragon.name} has been sighted above ${lair.name}!`)
      return true
    },
  },
  serpent: {
    chance: (ctx) => (count(ctx, 'serpent') || !count(ctx, 'ship') ? 0 : 0.004),
    run: (ctx) => {
      const ship = ctx.state.entities.find((e) => e.kind === 'ship' && e.state === 'sail')
      if (!ship) return false
      const at = { x: ship.x + ctx.rng.range(-6, 6), y: ship.y + ctx.rng.range(-4, 4) }
      if (!isWater(biomeAtCell(ctx.world, cellIndex(ctx.world, at.x, at.y)))) return false
      ctx.add(createMonster(ctx, 'serpent', at))
      ctx.log('event', `Sailors whisper of a sea serpent near ${ctx.nearName(at.x, at.y)}.`)
      return true
    },
  },
  banditUprising: {
    chance: () => 0.005,
    run: (ctx) => {
      const camps = ctx.world.places.filter((p) => p.kind === 'camp')
      if (!camps.length) return false
      const camp = ctx.rng.pick(camps)
      ctx.placeState(camp.id).clearedUntil = 0
      ctx.add(createBandits(ctx, camp))
      ctx.log('event', `Desperate men took up arms at ${camp.name}. The roads grow dangerous.`)
      return true
    },
  },
  migration: {
    chance: () => 0.006,
    run: (ctx) => {
      const species = ctx.rng.pick(['deer', 'horse', 'sheep'] as const)
      const wild = ctx.state.entities.filter(
        (e) => e.kind === 'animal' && e.species === species,
      ).length
      if (wild > (ctx.world.capacity[species] ?? 0) - 3) return false
      const at = randomHabitatPoint(ctx, species)
      if (!at) return false
      spawnHerd(ctx, species, at, ctx.rng.int(3, 5))
      ctx.log(
        'nature',
        `A herd of ${SPECIES[species].label === 'deer' ? 'deer' : `${SPECIES[species].label}s`} migrated into ${ctx.nearName(at.x, at.y)}.`,
      )
      return true
    },
  },
  goldRush: {
    chance: () => 0.004,
    run: (ctx) => {
      const mine = pickSettlement(ctx, (p) => p.kind === 'mine')
      if (!mine) return false
      ctx.placeState(mine.id).wealth += 60
      if (settlements(ctx).length >= 2) ctx.add(createCaravan(ctx, mine))
      ctx.log('event', `Miners struck a rich vein of silver at ${mine.name}!`)
      return true
    },
  },
  starfall: {
    chance: (ctx) => (isNight(ctx.state.time) ? 0.006 : 0),
    run: (ctx) => {
      const ruins = ctx.world.places.filter((p) => p.kind === 'ruins')
      if (!ruins.length) return false
      const site = ctx.rng.pick(ruins)
      const ps = ctx.placeState(site.id)
      ps.treasure += 80
      ps.exploredUntil = 0
      ctx.fx('meteor', site.x, site.y)
      ctx.log(
        'event',
        `A falling star blazed across the sky and landed near the ruins of ${site.name}.`,
      )
      return true
    },
  },
  eruption: {
    chance: () => 0.003,
    run: (ctx) => {
      const volcano = ctx.world.places.find((p) => p.kind === 'volcano')
      if (!volcano) return false
      const ps = ctx.placeState(volcano.id)
      ps.eruptUntil = ctx.state.time + 360
      for (let i = 0; i < 4; i++) {
        ignite(
          ctx,
          cellIndex(ctx.world, volcano.x + ctx.rng.range(-4, 4), volcano.y + ctx.rng.range(-3, 4)),
        )
      }
      if (ctx.state.fires.length && !ctx.state.wildfire)
        ctx.state.wildfire = { burned: 0, near: volcano.name }
      ctx.log('event', `${volcano.name} erupted, raining ash over the land.`)
      return true
    },
  },
  harvest: {
    chance: (ctx) => (seasonOf(ctx.state.time) === 'autumn' ? 0.02 : 0),
    run: (ctx) => {
      const farm = pickSettlement(ctx, (p) => p.kind === 'farm' || p.kind === 'village')
      if (!farm) return false
      const ps = ctx.placeState(farm.id)
      ps.food += 40
      ps.wealth += 10
      ctx.log('event', `A bountiful harvest fills the granaries of ${farm.name}.`)
      return true
    },
  },
  royalGrant: {
    chance: () => 0.003,
    run: (ctx) => {
      const amount = Math.round(ctx.rng.range(40, 90) * (1 + 0.1 * ctx.state.growth.level))
      gainCoin(ctx, amount)
      ctx.log('growth', `A royal grant of ${amount} coin arrived to fund new works.`)
      return true
    },
  },
  heist: {
    chance: (ctx) => (ctx.state.growth.coin > 60 && count(ctx, 'bandits') ? 0.006 : 0),
    run: (ctx) => {
      const gang = ctx.state.entities.find((e) => e.kind === 'bandits')
      const growth = ctx.state.growth
      if (!gang || gang.kind !== 'bandits' || growth.coin < 1) return false
      const stolen = Math.round(growth.coin * ctx.rng.range(0.15, 0.3))
      growth.coin -= stolen
      const camp = ctx.place(gang.campId)
      ctx.placeState(camp.id).treasure += stolen
      ctx.log(
        'event',
        `Thieves from ${camp.name} robbed the tax wagons and carried off ${stolen} coin.`,
      )
      return true
    },
  },
  drought: {
    chance: (ctx) =>
      seasonOf(ctx.state.time) === 'summer' && !isWet(ctx.state.weather.kind) ? 0.008 : 0,
    run: (ctx) => {
      const centre = pickSettlement(ctx, (p) => p.kind === 'farm' || p.kind === 'village')
      if (!centre) return false
      for (const place of settlements(ctx)) {
        if (distance(place, centre) < 25) ctx.placeState(place.id).food *= 0.5
      }
      ctx.log('nature', `A drought parched the fields around ${centre.name}.`)
      return true
    },
  },
  flood: {
    chance: (ctx) =>
      ctx.state.weather.kind === 'rain' || ctx.state.weather.kind === 'storm' ? 0.01 : 0,
    run: (ctx) => {
      const { world } = ctx
      const place = pickSettlement(ctx, (p) => {
        for (let dy = -2; dy <= 2; dy++) {
          for (let dx = -2; dx <= 2; dx++) {
            if (world.river[cellIndex(world, p.x + dx, p.y + dy)]) return true
          }
        }
        return false
      })
      if (!place) return false
      const ps = ctx.placeState(place.id)
      ps.wealth *= 0.8
      ps.food *= 0.7
      ctx.log('nature', `The river burst its banks and flooded the streets of ${place.name}.`)
      return true
    },
  },
  hardWinter: {
    chance: (ctx) => (seasonOf(ctx.state.time) === 'winter' ? 0.012 : 0),
    run: (ctx) => {
      const place = pickSettlement(
        ctx,
        (p) => p.kind === 'village' || p.kind === 'farm' || p.kind === 'pasture',
      )
      if (!place) return false
      const wolves = ctx.state.entities.filter(
        (e) => e.kind === 'animal' && e.species === 'wolf',
      ).length
      if (wolves > (ctx.world.capacity.wolf ?? 0) + 3) return false
      for (let tries = 0; tries < 12; tries++) {
        const at = {
          x: place.x + ctx.rng.range(-7, 7),
          y: place.y + ctx.rng.range(-7, 7),
        }
        const cell = cellIndex(ctx.world, at.x, at.y)
        if (ctx.world.landmass[cell] !== place.landmass || distance(at, place) < 4) continue
        for (const wolf of spawnHerd(ctx, 'wolf', at, ctx.rng.int(2, 3))) wolf.hunger = 1.5
        ctx.log('nature', `Hunger drove a wolf pack down from the wilds toward ${place.name}.`)
        return true
      }
      return false
    },
  },
  tournament: {
    chance: () => 0.005,
    run: (ctx) => {
      const castle = pickSettlement(
        ctx,
        (p) => p.kind === 'castle' && ctx.placeState(p.id).plagueUntil < ctx.state.time,
      )
      if (!castle) return false
      const ps = ctx.placeState(castle.id)
      ps.festivalUntil = ctx.state.time + DAY
      ps.wealth += 20
      for (const e of ctx.state.entities) {
        if (e.kind === 'party' && distance(e, castle) < 45) e.xp += 15
      }
      gainCoin(ctx, 15)
      ctx.log('event', `Knights and companies gather for a grand tournament at ${castle.name}.`)
      return true
    },
  },
  treasureShip: {
    chance: (ctx) => (count(ctx, 'ship') ? 0.003 : 0),
    run: (ctx) => {
      const port = pickSettlement(ctx, (p) => p.kind === 'port')
      if (!port) return false
      const amount = ctx.rng.int(40, 90)
      gainCoin(ctx, amount)
      ctx.placeState(port.id).wealth += 20
      ctx.fx('treasure', port.x, port.y)
      ctx.log('growth', `A treasure ship unloaded ${amount} coin for the crown at ${port.name}.`)
      return true
    },
  },
  banditCamp: {
    chance: (ctx) => {
      const camps = ctx.world.places.filter((p) => p.kind === 'camp').length
      return settlements(ctx).length >= 4 && camps < 3 ? 0.004 : 0
    },
    run: (ctx) => {
      const sites = freeBlueprint(ctx, ['camp'])
      if (!sites.length) return false
      const site = ctx.rng.pick(sites)
      const camp = commitPlace(ctx, { x: site.x, y: site.y }, 'camp', site.name)
      ctx.placeState(camp.id).treasure = 20
      ctx.add(createBandits(ctx, camp))
      ctx.log('event', `Outlaws drawn by the realm's wealth pitched a camp at ${camp.name}.`)
      return true
    },
  },
  migrants: {
    chance: () => 0.006,
    run: (ctx) => {
      const place = pickSettlement(ctx, (p) => isTown(p.kind))
      if (!place) return false
      const people = ctx.rng.int(8, 20)
      ctx.placeState(place.id).population += people
      ctx.log('event', `${people} wanderers from distant lands settled in ${place.name}.`)
      return true
    },
  },
  mineCollapse: {
    chance: () => 0.003,
    run: (ctx) => {
      const mine = pickSettlement(ctx, (p) => p.kind === 'mine')
      if (!mine) return false
      const ps = ctx.placeState(mine.id)
      ps.population *= 0.8
      ps.wealth *= 0.6
      ctx.fx('skull', mine.x, mine.y)
      ctx.log('event', `A tunnel collapsed in the mine of ${mine.name}. The shafts fell silent.`)
      return true
    },
  },
  blight: {
    chance: (ctx) => (seasonOf(ctx.state.time) === 'winter' ? 0 : 0.004),
    run: (ctx) => {
      const farm = pickSettlement(ctx, (p) => p.kind === 'farm')
      if (!farm) return false
      ctx.placeState(farm.id).food = 0
      for (const place of settlements(ctx)) {
        if (isTown(place.kind) && distance(place, farm) < 12) ctx.placeState(place.id).food *= 0.5
      }
      ctx.log('nature', `A blight withered the crops of ${farm.name}.`)
      return true
    },
  },
  timberRush: {
    chance: () => 0.005,
    run: (ctx) => {
      const camp = pickSettlement(ctx, (p) => p.kind === 'lumber')
      if (!camp) return false
      ctx.placeState(camp.id).wealth += 40
      gainCoin(ctx, 12)
      if (settlements(ctx).length >= 2) ctx.add(createCaravan(ctx, camp))
      ctx.log('event', `Loggers at ${camp.name} felled a stand of ancient oaks worth a fortune.`)
      return true
    },
  },
}

export function eventsPulse(ctx: SimContext, hours: number): void {
  for (const event of Object.values(EVENTS)) {
    if (ctx.rng.chance(chanceOver(event.chance(ctx), hours)) && event.run(ctx))
      ctx.state.stats.events++
  }
}

/** 測試與除錯用:直接觸發指定事件. */
export function triggerEvent(ctx: SimContext, name: keyof typeof EVENTS): boolean {
  return EVENTS[name]?.run(ctx) ?? false
}

export const EVENT_NAMES = Object.keys(EVENTS)
