import { createShip } from './agents'
import { chanceOver, isNight } from './clock'
import { capitalize, describe } from './combat'
import { besidePlace, distance, effectiveSpeed, idle, moveAlong } from './movement'
import { placeName } from './names'
import { findPath } from './pathfinding'
import type { Crew, CrewJob, GrowthState, PlaceState, SimContext, SimState } from './simTypes'
import {
  biomeAt,
  biomeAtCell,
  cellCenter,
  cellIndex,
  isTown,
  isTradePlace,
  isWater,
  type Biome,
  type Good,
  type Place,
  type PlaceKind,
  type Point,
  type Road,
  type SpriteName,
  type World,
} from './types'
import { createGuards } from './units'

// ---------- 世界等級與造價 ----------

/** 世界等級.spent 是升到這一級需要的累計支出. */
export const LEVELS = [
  { title: 'Hamlet', spent: 0 },
  { title: 'Settlement', spent: 150 },
  { title: 'March', spent: 450 },
  { title: 'Province', spent: 1000 },
  { title: 'Realm', spent: 1900 },
  { title: 'Kingdom', spent: 3200 },
  { title: 'Empire', spent: 5000 },
] as const

const FOUND_COST: Partial<Record<PlaceKind, number>> = {
  farm: 35,
  pasture: 35,
  lumber: 40,
  mine: 70,
  tower: 80,
  village: 90,
  port: 110,
}
const COLONY_COST = 220
const UPGRADE_COST: Partial<Record<PlaceKind, number>> = { town: 160, castle: 380 }
const SHIP_COST = 70
const GARRISON_COST = 50
const FAIR_COST = 60
const BUILD_MINUTES: Record<CrewJob, number> = { road: 0, found: 300, upgrade: 480, colony: 480 }

const START_POPULATION: Partial<Record<PlaceKind, number>> = {
  village: 30,
  port: 30,
  mine: 15,
  farm: 12,
  lumber: 10,
  pasture: 8,
}

/** 聚落升級需要的人口. */
const UPGRADE_POPULATION: Partial<Record<PlaceKind, number>> = { town: 120, castle: 320 }

/** 拓荒者最遠會走到離聚落多遠的藍圖地點. */
const FRONTIER_REACH = 80
/** 連外道路超過這個長度時,每多一格要多付錢. */
const FREE_ROAD = 12

/** 伐木場最多砍掉幾棵樹. */
const MAX_FELLED = 40
const TREES: readonly SpriteName[] = ['forest_1', 'forest_2', 'tree_1', 'pine_1']

function levelFor(spent: number): number {
  let level = 0
  LEVELS.forEach((entry, index) => {
    if (spent >= entry.spent) level = index
  })
  return level
}

/** 同時進行的工程數量上限. */
function maxCrews(level: number): number {
  return 1 + Math.floor(level / 2)
}

function maxGuards(level: number): number {
  return Math.min(4, 1 + Math.floor(level / 2))
}

function capital(ctx: SimContext): Place | null {
  return ctx.world.places.find((p) => isTown(p.kind)) ?? null
}

export function gainCoin(ctx: SimContext, amount: number): void {
  const growth = ctx.state.growth
  growth.coin += amount
  growth.earned += amount
  const seat = capital(ctx)
  if (seat) ctx.fx('coin', seat.x, seat.y)
}

function spendCoin(ctx: SimContext, amount: number): void {
  const growth = ctx.state.growth
  growth.coin -= amount
  growth.spent += amount
  const level = levelFor(growth.spent)
  if (level > growth.level) {
    growth.level = level
    ctx.log('growth', `${ctx.world.name} has grown into a ${LEVELS[level]!.title}.`)
  }
}

// ---------- 開局與 World ----------

export function blankPlaceState(place: Place, wealth: number): PlaceState {
  return {
    id: place.id,
    wealth,
    food: 30,
    population: START_POPULATION[place.kind] ?? 0,
    plagueUntil: 0,
    festivalUntil: 0,
    clearedUntil: 0,
    exploredUntil: 0,
    burnedUntil: 0,
    eruptUntil: 0,
    treasure: 0,
  }
}

function produceFor(world: World, kind: PlaceKind, cell: number): Good | null {
  switch (kind) {
    case 'farm':
      return 'grain'
    case 'pasture':
      return 'wool'
    case 'lumber':
      return 'wood'
    case 'mine':
      return 'ore'
    case 'port':
      return 'fish'
    case 'town':
    case 'castle':
      return 'tools'
    case 'village': {
      const biome = biomeAtCell(world, cell)
      if (biome === 'forest' || biome === 'taiga' || biome === 'swamp') return 'wood'
      return biome === 'desert' ? 'spice' : 'wool'
    }
    default:
      return null
  }
}

/**
 * 開局的世界:只有一個小村莊,加上本來就在那裡的遺跡與火山.
 * 村莊位於藍圖上首都的位置,並沿用它的名字.
 */
export function startGrowth(
  source: World,
  nextIncomeAt: number,
): { growth: GrowthState; places: PlaceState[] } {
  const seat = source.places.find((p) => p.kind === 'castle') ?? source.places[0]
  const first: Place[] = seat
    ? [
        {
          ...seat,
          kind: 'village',
          produces: produceFor(source, 'village', cellIndex(source, seat.x, seat.y)),
        },
      ]
    : []
  const ancient = source.places.filter((p) => p.kind === 'ruins' || p.kind === 'volcano')
  const places = [...first, ...ancient].map((p, id) => ({ ...p, id }))
  return {
    growth: {
      coin: 0,
      earned: 0,
      spent: 0,
      level: 0,
      nextIncomeAt,
      places,
      roads: [],
      revision: 0,
    },
    places: places.map((p) => blankPlaceState(p, isTradePlace(p.kind) ? 40 : 0)),
  }
}

function markRoad(world: World, road: Road): void {
  for (const p of road.points) world.road[cellIndex(world, p.x, p.y)] = 1
}

/** 移除壓在道路上或太靠近聚落的裝飾. */
function trimDecor(world: World): void {
  world.decor = world.decor.filter(
    (d) =>
      !world.road[cellIndex(world, d.x, d.y - 0.3)] &&
      !world.places.some((p) => Math.abs(p.x - d.x) < 3.4 && d.y > p.y - 2.4 && d.y < p.y + 3.2),
  )
}

/** 砍掉離伐木場最近的 count 棵樹,回傳實際砍掉的數量.裝飾只影響畫面,不影響模擬. */
function fellTrees(world: World, place: Place, count: number): number {
  const near = world.decor
    .map((d, index) => ({ index, d: distance(d, place), tree: TREES.includes(d.sprite) }))
    .filter((item) => item.tree && item.d < 7)
    .sort((a, b) => a.d - b.d || a.index - b.index)
    .slice(0, count)
  if (!near.length) return 0
  const gone = new Set(near.map((item) => item.index))
  world.decor = world.decor.filter((_, index) => !gone.has(index))
  return near.length
}

/**
 * 模擬使用的 World:地形來自種子,聚落與道路來自存檔.
 * places 與 roads 直接引用 state.growth 的陣列,所以建設會自動存進存檔.
 */
export function buildWorld(source: World, state: SimState): World {
  const world: World = {
    ...source,
    road: new Uint8Array(source.width * source.height),
    roads: state.growth.roads,
    places: state.growth.places,
  }
  for (const road of world.roads) markRoad(world, road)
  trimDecor(world)
  for (const ps of state.places) {
    const place = world.places[ps.id]
    if (place && ps.felled) fellTrees(world, place, ps.felled)
  }
  return world
}

function commitRoad(ctx: SimContext, from: number, to: number, points: Point[]): void {
  const road: Road = { from, to, points: points.map((p) => ({ ...p })) }
  ctx.world.roads.push(road)
  markRoad(ctx.world, road)
  trimDecor(ctx.world)
  ctx.invalidatePaths()
  ctx.state.growth.revision++
}

export function commitPlace(
  ctx: SimContext,
  site: Point,
  kind: PlaceKind,
  name: string | null,
): Place {
  const { world } = ctx
  const cell = cellIndex(world, site.x, site.y)
  const taken = new Set(world.places.map((p) => p.name))
  const place: Place = {
    id: world.places.length,
    name: name && !taken.has(name) ? name : placeName(ctx.rng, taken),
    kind,
    x: site.x,
    y: site.y,
    produces: produceFor(world, kind, cell),
    landmass: world.landmass[cell] ?? -1,
  }
  ctx.addPlace(place, blankPlaceState(place, isTradePlace(kind) ? 20 : 0))
  trimDecor(world)
  ctx.invalidatePaths()
  ctx.state.growth.revision++
  return place
}

function commitUpgrade(ctx: SimContext, place: Place, kind: PlaceKind): void {
  place.kind = kind
  place.produces = 'tools'
  const ps = ctx.placeState(place.id)
  ps.population += 40
  ps.wealth += 25
  ctx.invalidatePaths()
  ctx.state.growth.revision++
}

// ---------- 找地點 ----------

const BUILD_COST: Partial<Record<Biome, number>> = {
  plains: 1,
  forest: 2,
  taiga: 2.2,
  hills: 2.6,
  swamp: 4,
  desert: 2.2,
  mountain: 14,
  snow: 10,
}

interface Route {
  points: Point[]
  /** 還沒有道路的格數.造價只算這些格子. */
  fresh: number
}

/** 規劃一條道路.已有的道路成本很低,所以新路會盡量接上舊路. */
function planRoute(world: World, from: Point, to: Point): Route | null {
  const cells = findPath(cellIndex(world, from.x, from.y), cellIndex(world, to.x, to.y), {
    width: world.width,
    height: world.height,
    minCost: 0.4,
    maxExpand: 12000,
    cost: (cell) => {
      const base = BUILD_COST[biomeAtCell(world, cell)]
      if (base === undefined) return Infinity
      if (world.road[cell]) return 0.4
      return base + (world.river[cell] ? 3 : 0)
    },
  })
  if (!cells) return null
  return {
    points: cells.map((cell) => cellCenter(world, cell)),
    fresh: cells.filter((cell) => !world.road[cell]).length,
  }
}

function crews(ctx: SimContext): Crew[] {
  return ctx.state.entities.filter((e): e is Crew => e.kind === 'crew')
}

function towns(ctx: SimContext): Place[] {
  return ctx.world.places.filter((p) => isTown(p.kind))
}

function countKind(ctx: SimContext, kind: PlaceKind): number {
  return ctx.world.places.filter((p) => p.kind === kind).length
}

/** 已經有聚落或已經有工程隊要去的位置. */
export function occupied(ctx: SimContext): Point[] {
  return [...ctx.world.places, ...crews(ctx).flatMap((c) => (c.site ? [c.site] : []))]
}

function nearestTown(ctx: SimContext, site: Point, landmass: number, reach: number): Place | null {
  let best: Place | null = null
  let bestDist = reach
  for (const town of towns(ctx)) {
    if (town.landmass !== landmass) continue
    const d = distance(town, site)
    if (d <= bestDist) {
      best = town
      bestDist = d
    }
  }
  return best
}

/** 聚落附近 (11 格內) 某種產業地點的數量,包含正在興建的. */
function nearbyCount(ctx: SimContext, town: Place, kind: PlaceKind): number {
  const built = ctx.world.places.filter((p) => p.kind === kind && distance(p, town) < 11).length
  const planned = crews(ctx).filter(
    (c) => c.placeKind === kind && c.site && distance(c.site, town) < 11,
  ).length
  return built + planned
}

/** 還缺某種產業地點的聚落,最缺的排在前面. */
function needyTowns(ctx: SimContext, kind: PlaceKind, limit: (town: Place) => number): Place[] {
  return towns(ctx)
    .map((town) => ({ town, room: limit(town) - nearbyCount(ctx, town, kind) }))
    .filter((item) => item.room > 0)
    .sort((a, b) => b.room - a.room)
    .map((item) => item.town)
}

/** 在聚落周圍找一塊符合地形的空地. */
function siteNear(
  ctx: SimContext,
  town: Place,
  biomes: readonly Biome[],
  minRadius: number,
  maxRadius: number,
  spacing: number,
): Point | null {
  const { world, rng } = ctx
  const taken = occupied(ctx)
  for (let tries = 0; tries < 40; tries++) {
    const angle = rng.range(0, Math.PI * 2)
    const radius = rng.range(minRadius, maxRadius)
    const x = town.x + Math.cos(angle) * radius
    const y = town.y + Math.sin(angle) * radius * 0.8
    if (x < 4 || y < 5 || x >= world.width - 4 || y >= world.height - 4) continue
    const cell = cellIndex(world, x, y)
    if (!biomes.includes(biomeAtCell(world, cell))) continue
    if (world.landmass[cell] !== town.landmass || world.river[cell] || world.road[cell]) continue
    const site = cellCenter(world, cell)
    if (taken.some((p) => distance(p, site) < spacing)) continue
    return site
  }
  return null
}

/** 藍圖上還沒有被使用的地點. */
export function freeBlueprint(ctx: SimContext, kinds: readonly PlaceKind[]): Place[] {
  const taken = occupied(ctx)
  return ctx.blueprint.filter(
    (b) => kinds.includes(b.kind) && !taken.some((p) => distance(p, b) < 6),
  )
}

/** 離現有聚落最近的藍圖地點.世界因此從起點向外擴張. */
function frontierSite(
  ctx: SimContext,
  kinds: readonly PlaceKind[],
  reach: number,
): { site: Place; home: Place } | null {
  let best: { site: Place; home: Place } | null = null
  let bestDist = Infinity
  for (const site of freeBlueprint(ctx, kinds)) {
    const home = nearestTown(ctx, site, site.landmass, reach)
    if (!home) continue
    const d = distance(home, site)
    if (d < bestDist) {
      best = { site, home }
      bestDist = d
    }
  }
  return best
}

function waterNear(world: World, p: Point, radius: number): number | null {
  let best: number | null = null
  let bestDist = Infinity
  for (let dy = -radius; dy <= radius; dy++) {
    for (let dx = -radius; dx <= radius; dx++) {
      const x = Math.floor(p.x) + dx
      const y = Math.floor(p.y) + dy
      if (x < 0 || y < 0 || x >= world.width || y >= world.height) continue
      const cell = y * world.width + x
      const d = dx * dx + dy * dy
      if (d < bestDist && isWater(biomeAtCell(world, cell))) {
        best = cell
        bestDist = d
      }
    }
  }
  return best
}

/** 港口面對的水域 id.沒有水域時為 -1. */
function harbour(ctx: SimContext, port: Place): number {
  const berth = ctx.berth(port.id)
  return ctx.world.waterBody[cellIndex(ctx.world, berth.x, berth.y)] ?? -1
}

// ---------- 工程 ----------

interface Project {
  cost: number
  start: () => void
}

type CrewPlan = Pick<Crew, 'phase' | 'targetId' | 'site' | 'placeKind' | 'route' | 'name'>

function createCrew(ctx: SimContext, home: Place, job: CrewJob, plan: CrewPlan): Crew {
  return {
    id: ctx.nextId(),
    kind: 'crew',
    ...besidePlace(ctx, home, 0.5, 0.7),
    path: [],
    facing: 1,
    hp: 16,
    maxHp: 16,
    state: 'work',
    timer: 0,
    battleId: null,
    moving: false,
    job,
    homeId: home.id,
    done: 0,
    ...plan,
  }
}

const FOUND_TEXT: Partial<Record<PlaceKind, string>> = {
  farm: 'break new farmland',
  pasture: 'fence a pasture',
  lumber: 'set up a lumber camp',
  mine: 'open a mine',
  tower: 'raise a watchtower',
  village: 'found a new village',
  port: 'build a harbour',
}

/** 派拓荒者到 site 建立新地點,沿途鋪一條連回 home 的路. */
function foundProject(
  ctx: SimContext,
  home: Place,
  site: Point,
  kind: PlaceKind,
  name: string | null,
): Project | null {
  const route = planRoute(ctx.world, home, site)
  if (!route) return null
  return {
    cost: (FOUND_COST[kind] ?? 90) + Math.round(Math.max(0, route.fresh - FREE_ROAD) * 1.5),
    start: () => {
      ctx.add(
        createCrew(ctx, home, 'found', {
          phase: 'road',
          targetId: null,
          site: { x: site.x, y: site.y },
          placeKind: kind,
          route: route.points,
          name,
        }),
      )
      ctx.log('growth', `Settlers left ${home.name} to ${FOUND_TEXT[kind] ?? 'settle new land'}.`)
    },
  }
}

interface WorkSite {
  biomes: readonly Biome[]
  /** 地形不合時的備用地形. */
  fallback?: readonly Biome[]
  radius: [number, number]
  limit: (town: Place) => number
}

const WORK_SITES: Partial<Record<PlaceKind, WorkSite>> = {
  farm: {
    biomes: ['plains'],
    fallback: ['hills', 'forest', 'desert', 'taiga'],
    radius: [4.5, 8],
    limit: (town) => (town.kind === 'village' || town.kind === 'port' ? 1 : 2),
  },
  pasture: { biomes: ['plains', 'hills'], radius: [4.5, 9], limit: () => 1 },
  lumber: { biomes: ['forest', 'taiga'], radius: [4.5, 10], limit: () => 1 },
}

function workSiteProject(ctx: SimContext, kind: PlaceKind): Project | null {
  const spec = WORK_SITES[kind]
  if (!spec) return null
  const [min, max] = spec.radius
  for (const town of needyTowns(ctx, kind, spec.limit).slice(0, 3)) {
    const site =
      siteNear(ctx, town, spec.biomes, min, max, 4.5) ??
      (spec.fallback ? siteNear(ctx, town, spec.fallback, min, max, 4.5) : null)
    if (site) return foundProject(ctx, town, site, kind, null)
  }
  return null
}

function mineProject(ctx: SimContext): Project | null {
  const planned = frontierSite(ctx, ['mine'], FRONTIER_REACH)
  if (planned) return foundProject(ctx, planned.home, planned.site, 'mine', planned.site.name)
  for (const town of towns(ctx)) {
    const site = siteNear(ctx, town, ['hills', 'mountain'], 5, 13, 5)
    if (site) return foundProject(ctx, town, site, 'mine', null)
  }
  return null
}

function villageProject(ctx: SimContext): Project | null {
  const planned = frontierSite(ctx, ['castle', 'town', 'village', 'farm'], FRONTIER_REACH)
  if (!planned) return null
  return foundProject(ctx, planned.home, planned.site, 'village', planned.site.name)
}

function portProject(ctx: SimContext): Project | null {
  const planned = frontierSite(ctx, ['port'], FRONTIER_REACH)
  if (!planned) return null
  return foundProject(ctx, planned.home, planned.site, 'port', planned.site.name)
}

function towerProject(ctx: SimContext): Project | null {
  const planned = frontierSite(ctx, ['tower'], 40)
  if (planned) return foundProject(ctx, planned.home, planned.site, 'tower', planned.site.name)
  const town = ctx.rng.pick(towns(ctx))
  const site = siteNear(ctx, town, ['hills', 'plains'], 9, 16, 7)
  return site ? foundProject(ctx, town, site, 'tower', null) : null
}

/** 從港口派船到另一塊陸地建立殖民港. */
function colonyProject(ctx: SimContext): Project | null {
  const { world } = ctx
  const ports = world.places.filter((p) => p.kind === 'port' && harbour(ctx, p) >= 0)
  if (!ports.length) return null
  const settled = new Set(towns(ctx).map((t) => t.landmass))
  let best: { site: Place; home: Place; landing: number } | null = null
  let bestDist = Infinity
  for (const site of freeBlueprint(ctx, ['port', 'castle', 'town', 'village'])) {
    if (settled.has(site.landmass)) continue
    const landing = waterNear(world, site, 3)
    if (landing === null) continue
    for (const home of ports) {
      if (world.waterBody[landing] !== harbour(ctx, home)) continue
      const d = distance(home, site)
      if (d < bestDist) {
        best = { site, home, landing }
        bestDist = d
      }
    }
  }
  if (!best) return null
  const { site, home, landing } = best
  const berth = ctx.berth(home.id)
  const path = ctx.path('ship', berth, cellCenter(world, landing))
  if (!path) return null
  return {
    cost: COLONY_COST,
    start: () => {
      const crew = createCrew(ctx, home, 'colony', {
        phase: 'sail',
        targetId: null,
        site: { x: site.x, y: site.y },
        placeKind: 'port',
        route: [],
        name: site.name,
      })
      crew.x = berth.x
      crew.y = berth.y
      crew.path = path
      ctx.add(crew)
      ctx.log('growth', `Colonists sailed from ${home.name} to settle a distant shore.`)
    },
  }
}

function roadProject(ctx: SimContext): Project | null {
  const { world, rng } = ctx
  const nodes = world.places.filter((p) => isTown(p.kind) || p.kind === 'tower')
  const key = (a: number, b: number) => (a < b ? `${a}:${b}` : `${b}:${a}`)
  const linked = new Set(world.roads.map((r) => key(r.from, r.to)))
  for (const c of crews(ctx)) if (c.targetId !== null) linked.add(key(c.homeId, c.targetId))
  const pairs: { a: Place; b: Place; d: number }[] = []
  nodes.forEach((a, i) => {
    for (const b of nodes.slice(i + 1)) {
      if (a.landmass !== b.landmass || linked.has(key(a.id, b.id))) continue
      if (!isTown(a.kind) && !isTown(b.kind)) continue
      const d = distance(a, b)
      if (d <= 45) pairs.push({ a, b, d })
    }
  })
  pairs.sort((p, q) => p.d - q.d)
  const near = pairs.slice(0, 16)
  for (let tries = 0; tries < 4 && near.length; tries++) {
    const [pair] = near.splice(rng.int(0, near.length - 1), 1)
    // 工程隊從聚落出發.瞭望塔只會是終點.
    const [from, to] = isTown(pair!.a.kind) ? [pair!.a, pair!.b] : [pair!.b, pair!.a]
    const route = planRoute(world, from, to)
    // 大部分路段已經有路時,這條路沒有價值.
    if (!route || route.fresh < 5 || route.fresh < route.points.length * 0.35) continue
    return {
      cost: 8 + route.fresh * 2,
      start: () => {
        ctx.add(
          createCrew(ctx, from, 'road', {
            phase: 'road',
            targetId: to.id,
            site: null,
            placeKind: null,
            route: route.points,
            name: null,
          }),
        )
        ctx.log('growth', `A work crew left ${from.name} to lay a road to ${to.name}.`)
      },
    }
  }
  return null
}

function upgradeProject(ctx: SimContext): Project | null {
  const { state } = ctx
  const busy = new Set(crews(ctx).map((c) => (c.job === 'upgrade' ? c.targetId : null)))
  const ready = (from: PlaceKind, to: PlaceKind): Place | null => {
    let best: Place | null = null
    for (const p of towns(ctx)) {
      if (p.kind !== from || busy.has(p.id)) continue
      const population = ctx.placeState(p.id).population
      if (population < UPGRADE_POPULATION[to]!) continue
      if (!best || population > ctx.placeState(best.id).population) best = p
    }
    return best
  }
  let target: Place | null = null
  let kind: PlaceKind = 'castle'
  if (state.growth.level >= 3 && countKind(ctx, 'mine') && countKind(ctx, 'castle') < 3)
    target = ready('town', 'castle')
  if (!target && countKind(ctx, 'lumber')) {
    target = ready('village', 'town')
    kind = 'town'
  }
  if (!target) return null
  const place = target
  let home = place
  let homeDist = Infinity
  for (const p of towns(ctx)) {
    if (p === place || p.landmass !== place.landmass) continue
    const d = distance(p, place)
    if (d < homeDist) {
      home = p
      homeDist = d
    }
  }
  const from = home
  return {
    cost: UPGRADE_COST[kind]!,
    start: () => {
      ctx.add(
        createCrew(ctx, from, 'upgrade', {
          phase: 'travel',
          targetId: place.id,
          site: null,
          placeKind: kind,
          route: [],
          name: null,
        }),
      )
      const what = kind === 'castle' ? 'raise a castle' : 'build town walls'
      ctx.log('growth', `Masons set to work in ${place.name} to ${what}.`)
    },
  }
}

/** 在有其他港口可以通航的港口造一艘商船. */
function shipProject(ctx: SimContext): Project | null {
  const ports = ctx.world.places.filter((p) => p.kind === 'port' && harbour(ctx, p) >= 0)
  const yards = ports.filter((p) =>
    ports.some((q) => q !== p && harbour(ctx, q) === harbour(ctx, p)),
  )
  const ships = ctx.state.entities.filter((e) => e.kind === 'ship').length
  if (!yards.length || ships >= yards.length) return null
  const yard = ctx.rng.pick(yards)
  return {
    cost: SHIP_COST,
    start: () => {
      const ship = createShip(ctx, yard)
      ctx.add(ship)
      ctx.log('growth', `The shipwrights of ${yard.name} launched ${ship.name}.`)
    },
  }
}

function garrisonProject(ctx: SimContext): Project | null {
  const { world, state, rng } = ctx
  const patrols = state.entities.filter((e) => e.kind === 'guards').length
  if (patrols >= maxGuards(state.growth.level)) return null
  const posts = world.places.filter(
    (p) => p.kind === 'castle' || p.kind === 'town' || p.kind === 'tower',
  )
  if (!posts.length) return null
  const post = rng.pick(posts)
  return {
    cost: GARRISON_COST,
    start: () => {
      ctx.add(createGuards(ctx, post))
      ctx.log('growth', `A patrol was mustered at ${post.name} to keep the roads safe.`)
    },
  }
}

/** 王室贊助市集.其他工程都做完之後,國庫仍然有地方花錢. */
function fairProject(ctx: SimContext): Project | null {
  const { state, rng } = ctx
  const hosts = towns(ctx).filter((p) => {
    const ps = ctx.placeState(p.id)
    return ps.plagueUntil < state.time && ps.festivalUntil < state.time
  })
  if (!hosts.length) return null
  const host = rng.pick(hosts)
  return {
    cost: FAIR_COST,
    start: () => {
      const ps = ctx.placeState(host.id)
      ps.festivalUntil = state.time + 1440
      ps.wealth += 15
      ctx.log('growth', `The crown paid for a great fair at ${host.name}.`)
    },
  }
}

type ProjectKind =
  | 'farm'
  | 'pasture'
  | 'lumber'
  | 'mine'
  | 'village'
  | 'port'
  | 'colony'
  | 'tower'
  | 'road'
  | 'upgrade'
  | 'ship'
  | 'garrison'
  | 'fair'

/**
 * 各種工程目前的需求程度.成長的順序由這裡決定:
 * 先有農田才擴村,有伐木場才能建港與造船,有礦場才能蓋塔與城堡.
 */
function projectWeights(ctx: SimContext): { weight: number; value: ProjectKind }[] {
  const level = ctx.state.growth.level
  const townCount = towns(ctx).length
  const farms = countKind(ctx, 'farm')
  const lumber = countKind(ctx, 'lumber')
  const mines = countKind(ctx, 'mine')
  const ports = countKind(ctx, 'port')
  const bandits = ctx.state.entities.some((e) => e.kind === 'bandits')
  const weights: Record<ProjectKind, number> = {
    farm: farms < townCount ? 4 : 1,
    lumber: lumber === 0 ? 3 : lumber < townCount ? 1 : 0,
    pasture: farms > 0 && countKind(ctx, 'pasture') < townCount ? 1.2 : 0,
    mine: lumber > 0 && mines < 1 + level ? 1.5 : 0,
    village: farms >= townCount ? 2.2 : 0,
    port: lumber > 0 && ports < 1 + level ? 2 : 0,
    colony: ports > 0 && level >= 2 ? 1 : 0,
    tower: mines > 0 && countKind(ctx, 'tower') < 1 + Math.floor(level / 2) ? 0.8 : 0,
    road: townCount >= 3 ? 1.5 : 0,
    upgrade: lumber > 0 ? 1.5 : 0,
    ship: ports >= 2 && lumber > 0 ? 1.5 : 0,
    garrison: bandits ? 2 : level >= 2 ? 0.5 : 0,
    fair: townCount >= 3 ? 0.5 : 0,
  }
  return Object.entries(weights).map(([value, weight]) => ({
    weight,
    value: value as ProjectKind,
  }))
}

function planProject(ctx: SimContext, kind: ProjectKind): Project | null {
  switch (kind) {
    case 'farm':
    case 'pasture':
    case 'lumber':
      return workSiteProject(ctx, kind)
    case 'mine':
      return mineProject(ctx)
    case 'village':
      return villageProject(ctx)
    case 'port':
      return portProject(ctx)
    case 'colony':
      return colonyProject(ctx)
    case 'tower':
      return towerProject(ctx)
    case 'road':
      return roadProject(ctx)
    case 'upgrade':
      return upgradeProject(ctx)
    case 'ship':
      return shipProject(ctx)
    case 'garrison':
      return garrisonProject(ctx)
    case 'fair':
      return fairProject(ctx)
  }
}

/** 伐木場慢慢砍掉周圍的樹,木材讓伐木場變富有. */
function lumberWork(ctx: SimContext, hours: number): void {
  for (const place of ctx.world.places) {
    if (place.kind !== 'lumber' || !ctx.rng.chance(chanceOver(0.04, hours))) continue
    const ps = ctx.placeState(place.id)
    const felled = ps.felled ?? 0
    if (felled >= MAX_FELLED) continue
    ps.felled = felled + 1
    ps.wealth += 2
    // 附近沒有樹可以砍時,地圖沒有改變,不需要重畫靜態圖層.
    if (fellTrees(ctx.world, place, 1) > 0) ctx.state.growth.revision++
  }
}

export function growthPulse(ctx: SimContext, hours: number): void {
  const { state, rng } = ctx
  const growth = state.growth
  if (state.time >= growth.nextIncomeAt) {
    // 人口越多,稅收越多.
    const people = state.places.reduce((sum, ps) => sum + ps.population, 0)
    const amount = Math.round(rng.range(4, 9) * (1 + Math.sqrt(people) / 25))
    gainCoin(ctx, amount)
    growth.nextIncomeAt = state.time + rng.range(300, 720)
    const seat = capital(ctx)
    if (seat && rng.chance(0.3))
      ctx.log('growth', `Tithes worth ${amount} coin reached the treasury at ${seat.name}.`)
  }
  lumberWork(ctx, hours)
  if (crews(ctx).length >= maxCrews(growth.level) || !rng.chance(chanceOver(0.25, hours))) return
  // 依需求抽一種工程.錢不夠時不動工,讓國庫繼續累積.
  const kind = rng.weighted(projectWeights(ctx))
  const project = kind ? planProject(ctx, kind) : null
  if (!project || project.cost > growth.coin) return
  spendCoin(ctx, project.cost)
  project.start()
}

// ---------- 工程隊 ----------

function abandon(ctx: SimContext, c: Crew): void {
  ctx.log('growth', `${capitalize(describe(ctx, c))} lost their way and turned back.`)
  ctx.remove(c.id)
}

function startBuilding(c: Crew): void {
  c.phase = 'build'
  c.path = []
  c.timer = BUILD_MINUTES[c.job]
}

function layRoad(ctx: SimContext, c: Crew, dt: number): void {
  if (c.done >= c.route.length) {
    if (c.job === 'road') complete(ctx, c)
    else startBuilding(c)
    return
  }
  const next = c.route[c.done]!
  if (!c.path.length) {
    // 離工地太遠時 (例如逃跑之後) 先走回去,再沿著路線前進.
    if (distance(c, next) > 1.2) {
      c.path = ctx.path('foot', c, next, { maxExpand: 6000 }) ?? []
      if (!c.path.length) return abandon(ctx, c)
    } else {
      c.path = c.route.slice(c.done).map((p) => ({ ...p }))
    }
  }
  moveAlong(c, effectiveSpeed(ctx, c, 1.6), dt)
  while (c.done < c.route.length && distance(c, c.route[c.done]!) < 0.5) c.done++
}

function travel(ctx: SimContext, c: Crew, dt: number): void {
  // 升級的目標是聚落;殖民隊上岸後的目標是新聚落的位置.
  const target = c.targetId === null ? c.site : ctx.place(c.targetId)
  if (!target) return abandon(ctx, c)
  // 殖民隊靠岸時還在水面上.先走上岸,再開始施工.
  const ashore = !isWater(biomeAt(ctx.world, c.x, c.y))
  if (ashore && distance(c, target) <= 1.3) return startBuilding(c)
  if (!c.path.length) {
    c.path = ctx.path('foot', c, target, { maxExpand: 6000 }) ?? []
    if (!c.path.length) return abandon(ctx, c)
  }
  moveAlong(c, effectiveSpeed(ctx, c, 2.6), dt)
}

function sail(ctx: SimContext, c: Crew, dt: number): void {
  if (!c.site || !c.path.length) return abandon(ctx, c)
  if (!moveAlong(c, effectiveSpeed(ctx, c, 4), dt)) return
  // 靠岸後下船,步行到工地.
  c.phase = 'travel'
  c.path = []
}

function complete(ctx: SimContext, c: Crew): void {
  const home = ctx.place(c.homeId)
  if (c.job === 'road' && c.targetId !== null) {
    const dest = ctx.place(c.targetId)
    commitRoad(ctx, home.id, dest.id, c.route)
    ctx.log('growth', `A new road now joins ${home.name} and ${dest.name}.`)
    ctx.fx('build', dest.x, dest.y)
  } else if ((c.job === 'found' || c.job === 'colony') && c.site && c.placeKind) {
    const place = commitPlace(ctx, c.site, c.placeKind, c.name)
    if (c.job === 'found') commitRoad(ctx, home.id, place.id, c.route)
    const what = PLACE_LABEL[place.kind].toLowerCase()
    ctx.log(
      'growth',
      c.job === 'colony'
        ? `Colonists from ${home.name} founded the harbour of ${place.name} on a new shore.`
        : `Settlers from ${home.name} founded the ${what} of ${place.name}.`,
    )
    ctx.fx('build', place.x, place.y)
  } else if (c.job === 'upgrade' && c.targetId !== null && c.placeKind) {
    const place = ctx.place(c.targetId)
    commitUpgrade(ctx, place, c.placeKind)
    ctx.log('growth', `${place.name} has grown into a ${c.placeKind}.`)
    ctx.fx('build', place.x, place.y)
  }
  ctx.remove(c.id)
}

export function updateCrew(ctx: SimContext, c: Crew, dt: number): void {
  if (c.battleId !== null) return
  if (c.phase === 'sail') {
    c.state = 'work'
    return sail(ctx, c, dt)
  }
  if (c.state === 'flee') {
    if (moveAlong(c, effectiveSpeed(ctx, c, 3.2), dt)) c.state = 'work'
    return
  }
  // 剛靠岸的殖民隊還在水面上,要先上岸才能紮營.
  if (isNight(ctx.state.time) && !isWater(biomeAt(ctx.world, c.x, c.y))) {
    c.state = 'camp'
    idle(c, dt)
    return
  }
  c.state = 'work'
  switch (c.phase) {
    case 'travel':
      return travel(ctx, c, dt)
    case 'road':
      return layRoad(ctx, c, dt)
    case 'build':
      idle(c, dt)
      c.timer -= dt
      if (c.timer <= 0) complete(ctx, c)
  }
}

// ---------- 描述 ----------

export const PLACE_LABEL: Record<PlaceKind, string> = {
  castle: 'Castle',
  town: 'Town',
  village: 'Village',
  port: 'Harbour',
  farm: 'Farm',
  pasture: 'Pasture',
  lumber: 'Lumber camp',
  mine: 'Mine',
  tower: 'Watchtower',
  ruins: 'Ruins',
  camp: 'Bandit camp',
  volcano: 'Volcano',
}

export function describeCrew(ctx: SimContext, c: Crew): string {
  const home = ctx.place(c.homeId)
  const target = c.targetId === null ? null : ctx.place(c.targetId)
  const percent = c.route.length ? Math.round((c.done / c.route.length) * 100) : 0
  const what = c.placeKind ? PLACE_LABEL[c.placeKind].toLowerCase() : 'settlement'
  switch (c.job) {
    case 'road':
      return `Laying a road from ${home.name} to ${target?.name ?? '?'} (${percent}%)`
    case 'found':
      return c.phase === 'build'
        ? `Building a ${what} near ${home.name}`
        : `Blazing a trail from ${home.name} to a new ${what} (${percent}%)`
    case 'colony':
      return c.phase === 'build'
        ? 'Building a harbour on a new shore'
        : `Sailing from ${home.name} to settle a new shore`
    case 'upgrade': {
      const walls = c.placeKind === 'castle' ? 'a castle' : 'town walls'
      return c.phase === 'build'
        ? `Raising ${walls} at ${target?.name ?? '?'}`
        : `Travelling to ${target?.name ?? '?'} to raise ${walls}`
    }
  }
}

export interface GrowthSummary {
  coin: number
  level: number
  title: string
  /** 升到下一級還需要多少支出.已經是最高級時為 null. */
  toNextLevel: number | null
  /** 各類聚落的數量,例如 "2 villages · 3 farms". */
  holdings: string
  works: string[]
}

const HOLDINGS: [PlaceKind, string, string][] = [
  ['castle', 'castle', 'castles'],
  ['town', 'town', 'towns'],
  ['village', 'village', 'villages'],
  ['port', 'harbour', 'harbours'],
  ['farm', 'farm', 'farms'],
  ['pasture', 'pasture', 'pastures'],
  ['lumber', 'lumber camp', 'lumber camps'],
  ['mine', 'mine', 'mines'],
  ['tower', 'watchtower', 'watchtowers'],
]

export function growthSummary(ctx: SimContext): GrowthSummary {
  const growth = ctx.state.growth
  const next = LEVELS[growth.level + 1]
  const holdings = HOLDINGS.flatMap(([kind, one, many]) => {
    const count = countKind(ctx, kind)
    return count ? [`${count} ${count === 1 ? one : many}`] : []
  })
  return {
    coin: Math.floor(growth.coin),
    level: growth.level,
    title: LEVELS[growth.level]?.title ?? LEVELS[0].title,
    toNextLevel: next ? Math.max(0, Math.ceil(next.spent - growth.spent)) : null,
    holdings: holdings.join(' · '),
    works: crews(ctx).map((c) => describeCrew(ctx, c)),
  }
}
