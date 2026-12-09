import {
  createBandits,
  createCaravan,
  createParty,
  createShip,
  portsSharingWater,
  updateBandits,
  updateCaravan,
  updateParty,
  updateShip,
} from './agents'
import { DAYS_PER_SEASON, MINUTES_PER_DAY } from './clock'
import { updateBattles } from './combat'
import { ecologyHourly, randomHabitatPoint, spawnHerd, updateAnimal } from './ecology'
import { caravanCap, economyHourly, eventsHourly, firesHourly, updateMonster } from './events'
import { findPath } from './pathfinding'
import { smoothRoute } from './routeSmoothing'
import { hashSeed, Rng } from './random'
import { SPECIES, SPECIES_LIST } from './species'
import type {
  Effect,
  Entity,
  LogEntry,
  MoveProfile,
  PlaceState,
  SimContext,
  SimState,
} from './simTypes'
import {
  biomeAtCell,
  cellCenter,
  cellIndex,
  isTradePlace,
  isWater,
  type Biome,
  type Place,
  type Point,
  type World,
} from './types'
import { updateWeather } from './weather'

/** 每個 sub-step 最多模擬幾分鐘,避免高倍速時單位一次跳太遠. */
const MAX_SUBSTEP = 5
const LOG_LIMIT = 80

const MOVE_COST: Record<Exclude<MoveProfile, 'ship'>, Partial<Record<Biome, number>>> = {
  caravan: {
    plains: 1.2,
    forest: 2.2,
    taiga: 2.4,
    hills: 2.6,
    swamp: 4,
    desert: 2.2,
    mountain: 30,
    snow: 20,
  },
  foot: {
    plains: 1,
    forest: 1.4,
    taiga: 1.5,
    hills: 1.7,
    swamp: 2.5,
    desert: 1.6,
    mountain: 4,
    snow: 4,
  },
  animal: {
    plains: 1,
    forest: 1,
    taiga: 1,
    hills: 1.3,
    swamp: 1.5,
    desert: 2,
    mountain: 4,
    snow: 3,
  },
}
const ROAD_COST: Record<Exclude<MoveProfile, 'ship'>, number> = {
  caravan: 0.35,
  foot: 0.6,
  animal: 2,
}

const POPULATION: Partial<Record<Place['kind'], number>> = {
  castle: 600,
  town: 400,
  port: 300,
  village: 150,
  mine: 100,
  farm: 80,
}

export interface Simulation {
  readonly world: World
  readonly state: SimState
  step(minutes: number): void
  drainEffects(): Effect[]
  get(id: number): Entity | undefined
  context: SimContext
}

function blankState(world: World): SimState {
  const rng = new Rng(hashSeed(`${world.seed}:sim`))
  const season = rng.int(0, 3)
  const time = season * DAYS_PER_SEASON * MINUTES_PER_DAY + 7 * 60
  const places: PlaceState[] = world.places.map((p) => ({
    id: p.id,
    wealth: isTradePlace(p.kind) ? rng.range(50, 100) : 0,
    food: 30,
    population: POPULATION[p.kind] ?? 0,
    plagueUntil: 0,
    festivalUntil: 0,
    clearedUntil: 0,
    exploredUntil: 0,
    burnedUntil: 0,
    eruptUntil: 0,
    treasure: p.kind === 'camp' ? 20 : 0,
  }))
  return {
    version: 1,
    seed: world.seed,
    width: world.width,
    height: world.height,
    rngState: rng.state,
    time,
    nextId: 1,
    weather: {
      kind: 'clear',
      intensity: 0.5,
      until: time + 300,
      windAngle: rng.range(0, Math.PI * 2),
    },
    places,
    entities: [],
    battles: [],
    fires: [],
    scorched: [],
    wildfire: null,
    log: [],
    stats: { trades: 0, battles: 0, tamed: 0, captured: 0, births: 0, deaths: 0, events: 0 },
  }
}

function populate(ctx: SimContext, waterOf: (p: Place) => number): void {
  const { world, rng } = ctx
  const settlements = world.places.filter((p) => isTradePlace(p.kind))
  const caravans = Math.min(caravanCap(ctx), Math.round(settlements.length * 0.4))
  for (let i = 0; i < caravans && settlements.length; i++)
    ctx.add(createCaravan(ctx, rng.pick(settlements)))

  const halls = settlements.filter((p) => p.kind === 'castle' || p.kind === 'town')
  const parties = rng.int(2, 3)
  for (let i = 0; i < parties && halls.length; i++) ctx.add(createParty(ctx, rng.pick(halls)))

  for (const camp of world.places.filter((p) => p.kind === 'camp'))
    ctx.add(createBandits(ctx, camp))

  const ports = world.places.filter(
    (p) => p.kind === 'port' && portsSharingWater(ctx, p, waterOf).length > 0,
  )
  for (let i = 0; i < Math.min(ports.length, 2); i++) ctx.add(createShip(ctx, ports[i]!))

  for (const species of SPECIES_LIST) {
    const target = Math.round((world.capacity[species] ?? 0) * 0.65)
    let spawned = 0
    for (let tries = 0; spawned < target && tries < 40; tries++) {
      const at = randomHabitatPoint(ctx, species)
      if (!at) break
      const [min, max] = SPECIES[species].herd
      spawned += spawnHerd(ctx, species, at, Math.min(rng.int(min, max), target - spawned)).length
    }
  }
  ctx.log('event', `The chronicle of ${world.name} begins.`)
}

export function createSimulation(world: World, saved?: SimState): Simulation {
  const state = saved ?? blankState(world)
  const rng = new Rng(state.rngState)
  const byId = new Map<number, Entity>(state.entities.map((e) => [e.id, e]))
  const placeStates = new Map<number, PlaceState>(state.places.map((p) => [p.id, p]))
  const pathCache = new Map<string, Point[] | null>()
  const berths = new Map<number, Point>()
  let effects: Effect[] = []

  const nearestCell = (
    from: number,
    accept: (cell: number) => boolean,
    radius: number,
  ): number | null => {
    if (accept(from)) return from
    const fx = from % world.width
    const fy = Math.floor(from / world.width)
    let best: number | null = null
    let bestDist = Infinity
    for (let dy = -radius; dy <= radius; dy++) {
      for (let dx = -radius; dx <= radius; dx++) {
        const x = fx + dx
        const y = fy + dy
        if (x < 0 || y < 0 || x >= world.width || y >= world.height) continue
        const cell = y * world.width + x
        const d = dx * dx + dy * dy
        if (d < bestDist && accept(cell)) {
          best = cell
          bestDist = d
        }
      }
    }
    return best
  }

  const isWaterCell = (cell: number) => isWater(biomeAtCell(world, cell))
  const portWater = new Map<number, number>()
  const waterOf = (p: Place): number => {
    if (!portWater.has(p.id)) {
      const cell = nearestCell(cellIndex(world, p.x, p.y), isWaterCell, 3)
      portWater.set(p.id, cell === null ? -1 : (world.waterBody[cell] ?? -1))
    }
    return portWater.get(p.id)!
  }

  const cost = (profile: MoveProfile, cell: number): number => {
    const biome = biomeAtCell(world, cell)
    if (profile === 'ship') return isWater(biome) ? (biome === 'deepSea' ? 1 : 1.2) : Infinity
    const base = MOVE_COST[profile][biome]
    if (base === undefined) return Infinity
    if (world.road[cell]) return ROAD_COST[profile]
    return base + (world.river[cell] ? 1.5 : 0)
  }

  const ctx: SimContext = {
    world,
    state,
    rng,
    get: (id) => byId.get(id),
    add(entity) {
      state.entities.push(entity)
      byId.set(entity.id, entity)
    },
    nextId: () => state.nextId++,
    remove(id) {
      if (!byId.delete(id)) return
      state.entities = state.entities.filter((e) => e.id !== id)
      for (const e of state.entities) {
        if (e.kind === 'animal' && e.ownerId === id) {
          e.ownerId = null
          e.state = 'wander'
        }
      }
    },
    log(kind, text) {
      const entry: LogEntry = { time: state.time, kind, text }
      state.log.push(entry)
      if (state.log.length > LOG_LIMIT) state.log.splice(0, state.log.length - LOG_LIMIT)
    },
    fx(kind, x, y) {
      effects.push({ kind, x, y })
    },
    place(id) {
      const place = world.places[id]
      if (!place) throw new Error(`Unknown place ${id}`)
      return place
    },
    placeState(id) {
      const ps = placeStates.get(id)
      if (!ps) throw new Error(`Unknown place state ${id}`)
      return ps
    },
    path(profile, from, to, request) {
      const key = request?.cacheKey
      if (key && pathCache.has(key)) return pathCache.get(key)?.map((p) => ({ ...p })) ?? null
      const passable = (cell: number) => Number.isFinite(cost(profile, cell))
      const start = nearestCell(cellIndex(world, from.x, from.y), passable, 3)
      const goal = nearestCell(cellIndex(world, to.x, to.y), passable, 3)
      let points: Point[] | null = null
      if (start !== null && goal !== null) {
        const cells = findPath(start, goal, {
          width: world.width,
          height: world.height,
          cost: (cell) => cost(profile, cell),
          minCost: profile === 'ship' ? 1 : profile === 'animal' ? 1 : ROAD_COST[profile],
          maxExpand: request?.maxExpand,
        })
        if (cells) {
          // 起點或終點不可通行時(例如逃跑目標落在陸地上),改用最近的可通行格.
          const startCell = cellIndex(world, from.x, from.y)
          const endCell = cellIndex(world, to.x, to.y)
          points = smoothRoute(
            { width: world.width, height: world.height, cost: (cell) => cost(profile, cell) },
            startCell === start ? from : cellCenter(world, start),
            cells,
            endCell === goal ? to : cellCenter(world, goal),
          )
        }
      }
      if (key) {
        if (pathCache.size > 400) pathCache.clear()
        pathCache.set(key, points)
      }
      return points?.map((p) => ({ ...p })) ?? null
    },
    berth(placeId) {
      const cached = berths.get(placeId)
      if (cached) return cached
      const place = world.places[placeId]!
      const cell = nearestCell(cellIndex(world, place.x, place.y), isWaterCell, 4)
      let point: Point = { x: place.x, y: place.y }
      if (cell !== null) {
        const center = cellCenter(world, cell)
        const toward = {
          x: center.x + (place.x - center.x) * 0.3,
          y: center.y + (place.y - center.y) * 0.3,
        }
        point = isWaterCell(cellIndex(world, toward.x, toward.y)) ? toward : center
      }
      berths.set(placeId, point)
      return point
    },
    nearName(x, y) {
      let best: string | null = null
      let bestDist = 14
      for (const p of world.places) {
        const d = Math.hypot(p.x - x, p.y - y)
        if (d < bestDist) {
          best = p.name
          bestDist = d
        }
      }
      if (best) return best
      bestDist = 30
      for (const label of world.labels) {
        const d = Math.hypot(label.x - x, label.y - y)
        if (d < bestDist) {
          best = titleCase(label.text)
          bestDist = d
        }
      }
      return best ?? 'the wilds'
    },
  }

  if (!saved) populate(ctx, waterOf)
  state.rngState = rng.state

  function updateEntity(e: Entity, dt: number): void {
    switch (e.kind) {
      case 'caravan':
        return updateCaravan(ctx, e, dt)
      case 'party':
        return updateParty(ctx, e, dt)
      case 'bandits':
        return updateBandits(ctx, e, dt)
      case 'animal':
        return updateAnimal(ctx, e, dt)
      case 'ship':
        return updateShip(ctx, e, dt, waterOf)
      case 'dragon':
      case 'serpent':
        return updateMonster(ctx, e, dt)
    }
  }

  function hourly(): void {
    ecologyHourly(ctx)
    economyHourly(ctx, waterOf)
    eventsHourly(ctx)
    firesHourly(ctx)
  }

  function tick(dt: number): void {
    const hourBefore = Math.floor(state.time / 60)
    state.time += dt
    updateWeather(ctx)
    if (Math.floor(state.time / 60) !== hourBefore) hourly()
    for (const e of state.entities.slice()) {
      if (byId.has(e.id)) updateEntity(e, dt)
    }
    updateBattles(ctx, dt)
  }

  return {
    world,
    state,
    context: ctx,
    get: (id) => byId.get(id),
    step(minutes) {
      let remaining = minutes
      while (remaining > 1e-9) {
        const dt = Math.min(MAX_SUBSTEP, remaining)
        tick(dt)
        remaining -= dt
      }
      state.rngState = rng.state
    },
    drainEffects() {
      const drained = effects
      effects = []
      return drained
    },
  }
}

function titleCase(text: string): string {
  return text
    .toLowerCase()
    .split(' ')
    .map((word) => word.charAt(0).toUpperCase() + word.slice(1))
    .join(' ')
}
