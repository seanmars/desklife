import { clamp, distance, quantile, smoothstep } from './math'
import { placeName, regionName, worldName, type RegionKind } from './names'
import { createNoise } from './noise'
import { findPath } from './pathfinding'
import { hashSeed, Rng } from './random'
import { SPECIES, SPECIES_LIST } from './species'
import {
  BIOMES,
  biomeIndex,
  isTradePlace,
  isWater,
  type Biome,
  type Decor,
  type Good,
  type Label,
  type Place,
  type PlaceKind,
  type River,
  type Road,
  type SpriteName,
  type World,
  type WorldSummary,
} from './types'

export const WORLD_WIDTH = 192
export const WORLD_HEIGHT = 108

const N4 = [
  [1, 0],
  [-1, 0],
  [0, 1],
  [0, -1],
] as const
const N8 = [...N4, [1, 1], [1, -1], [-1, 1], [-1, -1]] as const

interface Grid {
  width: number
  height: number
}

function forNeighbors(
  grid: Grid,
  cell: number,
  dirs: readonly (readonly [number, number])[],
  visit: (next: number) => void,
): void {
  const x = cell % grid.width
  const y = Math.floor(cell / grid.width)
  for (const [dx, dy] of dirs) {
    const nx = x + dx
    const ny = y + dy
    if (nx >= 0 && ny >= 0 && nx < grid.width && ny < grid.height) visit(ny * grid.width + nx)
  }
}

/** 多來源 BFS:回傳每格到最近 source 的步數. */
function bfsDistance(grid: Grid, isSource: (cell: number) => boolean): Int32Array {
  const n = grid.width * grid.height
  const dist = new Int32Array(n).fill(-1)
  const queue: number[] = []
  for (let i = 0; i < n; i++) {
    if (isSource(i)) {
      dist[i] = 0
      queue.push(i)
    }
  }
  for (let head = 0; head < queue.length; head++) {
    const cell = queue[head]!
    forNeighbors(grid, cell, N4, (next) => {
      if (dist[next] === -1) {
        dist[next] = dist[cell]! + 1
        queue.push(next)
      }
    })
  }
  return dist
}

/** 用 4 連通找出相同 key 的區塊.key 為 null 的格子標成 -1. */
function components(
  grid: Grid,
  key: (cell: number) => number | null,
): { id: Int32Array; sizes: number[] } {
  const n = grid.width * grid.height
  const id = new Int32Array(n).fill(-1)
  const sizes: number[] = []
  for (let start = 0; start < n; start++) {
    const k = key(start)
    if (k === null || id[start] !== -1) continue
    const comp = sizes.length
    let size = 0
    const stack = [start]
    id[start] = comp
    while (stack.length) {
      const cell = stack.pop()!
      size++
      forNeighbors(grid, cell, N4, (next) => {
        if (id[next] === -1 && key(next) === k) {
          id[next] = comp
          stack.push(next)
        }
      })
    }
    sizes.push(size)
  }
  return { id, sizes }
}

interface Terrain {
  elevation: Float32Array
  relief: Float32Array
  moisture: Float32Array
  temperature: Float32Array
  biome: Uint8Array
  seaLevel: number
}

function generateTerrain(rng: Rng, grid: Grid): Terrain {
  const { width, height } = grid
  const n = width * height
  const aspect = width / height
  const shapeNoise = createNoise(rng)
  const ridgeNoise = createNoise(rng)
  const moistNoise = createNoise(rng)
  const tempNoise = createNoise(rng)

  // 1 到 4 塊大陸核心,讓不同種子產生單一大陸,群島或多塊陸地.
  const blobs = Array.from({ length: rng.int(1, 4) }, () => ({
    x: rng.range(0.22, 0.78),
    y: rng.range(0.28, 0.75),
    r: rng.range(0.24, 0.46),
  }))
  const offsetX = rng.range(0, 100)
  const offsetY = rng.range(0, 100)

  const elevation = new Float32Array(n)
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const nx = x / width
      const ny = y / height
      const noise = (shapeNoise.fbm(nx * aspect * 2.3 + offsetX, ny * 2.3 + offsetY, 6) + 1) / 2
      let blob = 0
      for (const b of blobs) {
        blob = Math.max(blob, 1 - Math.hypot((nx - b.x) * aspect, ny - b.y) / b.r)
      }
      const edge = Math.min(nx, 1 - nx, ny, 1 - ny)
      const edgeFactor = smoothstep(0, 0.1, edge)
      elevation[y * width + x] = (noise * 0.62 + Math.max(blob, 0) * 0.5) * (0.2 + 0.8 * edgeFactor)
    }
  }

  const landShare = rng.range(0.38, 0.54)
  const seaLevel = quantile(elevation, 1 - landShare)
  let maxElevation = seaLevel + 1e-6
  for (const e of elevation) maxElevation = Math.max(maxElevation, e)

  const relief = new Float32Array(n)
  const landRelief: number[] = []
  for (let i = 0; i < n; i++) {
    const e = elevation[i]!
    if (e < seaLevel) {
      relief[i] = e - seaLevel
      continue
    }
    const x = i % width
    const y = Math.floor(i / width)
    const landH = (e - seaLevel) / (maxElevation - seaLevel)
    const ridge = 1 - Math.abs(ridgeNoise.fbm((x / width) * aspect * 3.4, (y / height) * 3.4, 4))
    relief[i] = landH * 0.55 + ridge ** 3 * 0.65 * smoothstep(0.02, 0.28, landH)
    landRelief.push(relief[i]!)
  }
  const mountainLevel = quantile(landRelief, 1 - rng.range(0.07, 0.13))
  const hillLevel = quantile(landRelief, 0.74)

  const isLand = (i: number) => elevation[i]! >= seaLevel
  const distWater = bfsDistance(grid, (i) => !isLand(i))
  const distLand = bfsDistance(grid, isLand)

  const moisture = new Float32Array(n)
  const temperature = new Float32Array(n)
  const biome = new Uint8Array(n)
  const warmSouth = rng.chance(0.8)
  for (let i = 0; i < n; i++) {
    const x = i % width
    const y = Math.floor(i / width)
    const px = (x / width) * aspect
    const py = y / height
    const latitude = warmSouth ? py : 1 - py
    const r = Math.max(relief[i]!, 0)
    const t = 0.1 + latitude * 0.8 + tempNoise.fbm(px * 1.6, py * 1.6, 3) * 0.2 - r * 0.3
    const nearWater = 1 - Math.min((distWater[i] ?? 0) / 10, 1)
    const m = 0.5 + moistNoise.fbm(px * 2.3, py * 2.3, 4) * 1.0 + nearWater * 0.2 - 0.1
    moisture[i] = m
    temperature[i] = t
    biome[i] = biomeIndex(classify(isLand(i), distLand[i] ?? 0, r, t, m, mountainLevel, hillLevel))
  }
  return { elevation, relief, moisture, temperature, biome, seaLevel }
}

function classify(
  land: boolean,
  distLand: number,
  relief: number,
  t: number,
  m: number,
  mountainLevel: number,
  hillLevel: number,
): Biome {
  if (!land) return distLand >= 4 ? 'deepSea' : 'sea'
  if (relief >= mountainLevel) return t < 0.24 ? 'snow' : 'mountain'
  if (t < 0.09) return 'snow'
  if (relief >= hillLevel) return 'hills'
  if (t > 0.66 && m < 0.44) return 'desert'
  if (m > 0.68 && relief < 0.2) return 'swamp'
  if (m > 0.47) return t < 0.34 ? 'taiga' : 'forest'
  if (t < 0.3 && m > 0.42) return 'taiga'
  return 'plains'
}

interface Context {
  rng: Rng
  grid: Grid
  terrain: Terrain
  landmass: Int32Array
  landmassSize: number[]
  waterBody: Int32Array
  waterBodySize: number[]
  river: Uint8Array
  road: Uint8Array
  names: Set<string>
  /** 只用在藍圖位置的裝飾,不影響主要的亂數序列. */
  spareRng: Rng
}

function biomeOf(ctx: Context, cell: number): Biome {
  return BIOMES[ctx.terrain.biome[cell]!]!
}

/**
 * Priority-flood:從海岸開始,依高度由低到高往內陸擴散.
 * 每格記錄下游格子,沿著下游走一定會到海,窪地也會被「填平」穿過.
 */
function computeDownstream(ctx: Context): Int32Array {
  const { grid, terrain } = ctx
  const n = grid.width * grid.height
  const downstream = new Int32Array(n).fill(-1)
  const visited = new Uint8Array(n)
  const queue: { cell: number; level: number }[] = []
  const push = (cell: number, level: number) => {
    queue.push({ cell, level })
    let i = queue.length - 1
    while (i > 0) {
      const parent = (i - 1) >> 1
      if (queue[parent]!.level <= level) break
      queue[i] = queue[parent]!
      i = parent
    }
    queue[i] = { cell, level }
  }
  const pop = () => {
    const top = queue[0]!
    const last = queue.pop()!
    if (queue.length) {
      let i = 0
      while (true) {
        const l = i * 2 + 1
        if (l >= queue.length) break
        const r = l + 1
        const c = r < queue.length && queue[r]!.level < queue[l]!.level ? r : l
        if (queue[c]!.level >= last.level) break
        queue[i] = queue[c]!
        i = c
      }
      queue[i] = last
    }
    return top
  }
  for (let i = 0; i < n; i++) {
    if (isWater(biomeOf(ctx, i))) {
      visited[i] = 1
      forNeighbors(grid, i, N4, (next) => {
        if (!visited[next] && !isWater(biomeOf(ctx, next))) {
          visited[next] = 1
          downstream[next] = i
          push(next, terrain.relief[next]!)
        }
      })
    }
  }
  while (queue.length) {
    const { cell, level } = pop()
    forNeighbors(grid, cell, N8, (next) => {
      if (visited[next]) return
      visited[next] = 1
      downstream[next] = cell
      push(next, Math.max(terrain.relief[next]!, level + 1e-5))
    })
  }
  return downstream
}

function generateRivers(ctx: Context): River[] {
  const { rng, grid, terrain, river } = ctx
  const n = grid.width * grid.height
  const downstream = computeDownstream(ctx)
  const sources: number[] = []
  for (let i = 0; i < n; i++) {
    const b = biomeOf(ctx, i)
    if (terrain.relief[i]! > 0.4 && terrain.moisture[i]! > 0.4 && b !== 'desert') sources.push(i)
  }
  const landCells = ctx.landmassSize.reduce((sum, s) => sum + s, 0)
  const wanted = clamp(Math.round(landCells / 800), 4, 16)
  const rivers: River[] = []
  for (
    let attempt = 0;
    attempt < wanted * 8 && rivers.length < wanted && sources.length;
    attempt++
  ) {
    const source = rng.pick(sources)
    if (river[source] || nearRiver(ctx, source, 5)) continue
    const path = [source]
    let cell = source
    while (downstream[cell]! >= 0 && path.length < 300) {
      cell = downstream[cell]!
      path.push(cell)
      if (isWater(biomeOf(ctx, cell)) || river[cell]) break
    }
    if (path.length < 8) continue
    for (const c of path) if (!isWater(biomeOf(ctx, c))) river[c] = 1
    const jitter = (index: number) =>
      index > 0 && index < path.length - 1 ? rng.range(-0.28, 0.28) : 0
    rivers.push({
      points: path.map((c, index) => ({
        x: (c % grid.width) + 0.5 + jitter(index),
        y: Math.floor(c / grid.width) + 0.5 + jitter(index),
      })),
    })
  }
  return rivers
}

const SETTLE_SCORE: Partial<Record<Biome, number>> = {
  plains: 1,
  forest: 0.6,
  hills: 0.6,
  taiga: 0.4,
  desert: 0.25,
  swamp: 0.15,
}

function isCoastal(ctx: Context, cell: number, minWaterBody = 120): boolean {
  let coastal = false
  forNeighbors(ctx.grid, cell, N4, (next) => {
    const body = ctx.waterBody[next]!
    if (body >= 0 && (ctx.waterBodySize[body] ?? 0) >= minWaterBody) coastal = true
  })
  return coastal
}

function nearBiome(ctx: Context, cell: number, biomes: Biome[], radius: number): boolean {
  const cx = cell % ctx.grid.width
  const cy = Math.floor(cell / ctx.grid.width)
  for (let dy = -radius; dy <= radius; dy++) {
    for (let dx = -radius; dx <= radius; dx++) {
      const x = cx + dx
      const y = cy + dy
      if (x < 0 || y < 0 || x >= ctx.grid.width || y >= ctx.grid.height) continue
      if (biomes.includes(biomeOf(ctx, y * ctx.grid.width + x))) return true
    }
  }
  return false
}

function dominantBiome(ctx: Context, cell: number, radius: number): Biome {
  const counts = new Map<Biome, number>()
  const cx = cell % ctx.grid.width
  const cy = Math.floor(cell / ctx.grid.width)
  for (let dy = -radius; dy <= radius; dy++) {
    for (let dx = -radius; dx <= radius; dx++) {
      const x = cx + dx
      const y = cy + dy
      if (x < 0 || y < 0 || x >= ctx.grid.width || y >= ctx.grid.height) continue
      const b = biomeOf(ctx, y * ctx.grid.width + x)
      if (!isWater(b)) counts.set(b, (counts.get(b) ?? 0) + 1)
    }
  }
  let best: Biome = 'plains'
  let bestCount = -1
  for (const [b, count] of counts) {
    if (count > bestCount) {
      best = b
      bestCount = count
    }
  }
  return best
}

function produceFor(ctx: Context, kind: PlaceKind, cell: number): Good | null {
  switch (kind) {
    case 'farm':
      return 'grain'
    case 'mine':
      return 'ore'
    case 'port':
      return 'fish'
    case 'town':
    case 'castle':
      return 'tools'
    case 'village': {
      const b = dominantBiome(ctx, cell, 3)
      if (b === 'forest' || b === 'taiga' || b === 'swamp') return 'wood'
      if (b === 'desert') return 'spice'
      return 'wool'
    }
    default:
      return null
  }
}

function generatePlaces(ctx: Context): Place[] {
  const { rng, grid } = ctx
  const n = grid.width * grid.height
  const landCells = ctx.landmassSize.reduce((sum, s) => sum + s, 0)
  const wanted = clamp(Math.round(landCells / 520), 6, 20)
  const candidates: { cell: number; score: number }[] = []
  for (let i = 0; i < n; i++) {
    const x = i % grid.width
    const y = Math.floor(i / grid.width)
    if (x < 5 || y < 6 || x >= grid.width - 5 || y >= grid.height - 5) continue
    const base = SETTLE_SCORE[biomeOf(ctx, i)]
    if (base === undefined) continue
    const mass = ctx.landmass[i]!
    if ((ctx.landmassSize[mass] ?? 0) < 30) continue
    let score = base + rng.next() * 0.35
    if (nearRiver(ctx, i)) score += 0.5
    if (isCoastal(ctx, i)) score += 0.35
    candidates.push({ cell: i, score })
  }
  candidates.sort((a, b) => b.score - a.score)

  const chosen: number[] = []
  for (const minDist of [13, 10, 8]) {
    for (const { cell } of candidates) {
      if (chosen.length >= wanted) break
      if (chosen.includes(cell)) continue
      if (chosen.every((other) => cellDistance(grid, cell, other) >= minDist)) chosen.push(cell)
    }
    if (chosen.length >= wanted) break
  }

  const places: Place[] = []
  const counts: Partial<Record<PlaceKind, number>> = {}
  const add = (kind: PlaceKind, cell: number) => {
    const x = cell % grid.width
    const y = Math.floor(cell / grid.width)
    places.push({
      id: places.length,
      name: placeName(rng, ctx.names),
      kind,
      x: x + 0.5,
      y: y + 0.5,
      produces: produceFor(ctx, kind, cell),
      landmass: ctx.landmass[cell]!,
    })
    counts[kind] = (counts[kind] ?? 0) + 1
  }

  const maxPorts = Math.max(2, Math.round(chosen.length / 4))
  chosen.forEach((cell, index) => {
    const count = (kind: PlaceKind) => counts[kind] ?? 0
    if (index === 0 || (index === 1 && chosen.length > 13)) add('castle', cell)
    else if (isCoastal(ctx, cell, 150) && count('port') < maxPorts) add('port', cell)
    else if (nearBiome(ctx, cell, ['mountain', 'snow'], 3) && count('mine') < 3) add('mine', cell)
    else if (biomeOf(ctx, cell) === 'plains' && count('farm') < 4 && rng.chance(0.6))
      add('farm', cell)
    else if (count('town') < chosen.length * 0.25) add('town', cell)
    else add('village', cell)
  })

  const pickSite = (filter: (cell: number) => boolean, minDist: number): number | null => {
    for (let tries = 0; tries < 600; tries++) {
      const cell = rng.int(0, n - 1)
      const x = cell % grid.width
      const y = Math.floor(cell / grid.width)
      if (x < 4 || y < 6 || x >= grid.width - 4 || y >= grid.height - 4) continue
      if (isWater(biomeOf(ctx, cell)) || !filter(cell)) continue
      const far = places.every((p) => distance(p.x, p.y, x + 0.5, y + 0.5) >= minDist)
      if (far) return cell
    }
    return null
  }

  const ruinCount = rng.int(2, 5)
  for (let i = 0; i < ruinCount; i++) {
    const cell = pickSite((c) => biomeOf(ctx, c) !== 'snow', 8)
    if (cell !== null) add('ruins', cell)
  }
  const towerCount = rng.int(1, 4)
  for (let i = 0; i < towerCount; i++) {
    const cell = pickSite((c) => biomeOf(ctx, c) === 'hills' || biomeOf(ctx, c) === 'plains', 7)
    if (cell !== null) add('tower', cell)
  }
  const capital = places[0]
  const campCount = rng.int(1, 4)
  for (let i = 0; i < campCount; i++) {
    const cell = pickSite((c) => {
      const b = biomeOf(ctx, c)
      const far =
        !capital ||
        cellDistance(grid, c, Math.floor(capital.y) * grid.width + Math.floor(capital.x)) > 10
      return far && (b === 'forest' || b === 'hills' || b === 'taiga')
    }, 7)
    if (cell !== null) add('camp', cell)
  }

  let highest = -1
  let highestRelief = -Infinity
  let mountainCells = 0
  for (let i = 0; i < n; i++) {
    if (biomeOf(ctx, i) !== 'mountain') continue
    mountainCells++
    if (ctx.terrain.relief[i]! > highestRelief) {
      highestRelief = ctx.terrain.relief[i]!
      highest = i
    }
  }
  if (highest >= 0 && mountainCells > 120 && rng.chance(0.6)) add('volcano', highest)
  return places
}

function nearRiver(ctx: Context, cell: number, radius = 1): boolean {
  const cx = cell % ctx.grid.width
  const cy = Math.floor(cell / ctx.grid.width)
  for (let dy = -radius; dy <= radius; dy++) {
    for (let dx = -radius; dx <= radius; dx++) {
      const x = cx + dx
      const y = cy + dy
      if (x < 0 || y < 0 || x >= ctx.grid.width || y >= ctx.grid.height) continue
      if (ctx.river[y * ctx.grid.width + x]) return true
    }
  }
  return false
}

function cellDistance(grid: Grid, a: number, b: number): number {
  return Math.hypot(
    (a % grid.width) - (b % grid.width),
    Math.floor(a / grid.width) - Math.floor(b / grid.width),
  )
}

const ROAD_COST: Partial<Record<Biome, number>> = {
  plains: 1,
  forest: 2,
  taiga: 2.2,
  hills: 2.6,
  swamp: 4,
  desert: 2.2,
  mountain: 14,
  snow: 10,
}

function generateRoads(ctx: Context, places: Place[]): Road[] {
  const { grid, rng } = ctx
  const trade = places.filter((p) => isTradePlace(p.kind))
  const edges: [Place, Place][] = []
  const byMass = new Map<number, Place[]>()
  for (const p of trade) byMass.set(p.landmass, [...(byMass.get(p.landmass) ?? []), p])
  for (const group of byMass.values()) {
    if (group.length < 2) continue
    // Prim's MST:先保證所有聚落連通.
    const inTree = new Set([group[0]!])
    while (inTree.size < group.length) {
      let best: [Place, Place] | null = null
      let bestDist = Infinity
      for (const a of inTree) {
        for (const b of group) {
          if (inTree.has(b)) continue
          const d = distance(a.x, a.y, b.x, b.y)
          if (d < bestDist) {
            bestDist = d
            best = [a, b]
          }
        }
      }
      if (!best) break
      edges.push(best)
      inTree.add(best[1])
    }
    // 額外加幾條捷徑,形成環狀路網.
    for (const a of group) {
      const sorted = group
        .filter((b) => b !== a)
        .sort((p, q) => distance(a.x, a.y, p.x, p.y) - distance(a.x, a.y, q.x, q.y))
      const second = sorted[1]
      if (!second || distance(a.x, a.y, second.x, second.y) > 40 || !rng.chance(0.45)) continue
      const exists = edges.some(([p, q]) => (p === a && q === second) || (p === second && q === a))
      if (!exists) edges.push([a, second])
    }
  }

  const roads: Road[] = []
  for (const [a, b] of edges) {
    const start = Math.floor(a.y) * grid.width + Math.floor(a.x)
    const goal = Math.floor(b.y) * grid.width + Math.floor(b.x)
    const path = findPath(start, goal, {
      width: grid.width,
      height: grid.height,
      minCost: 0.4,
      cost: (cell) => {
        const base = ROAD_COST[biomeOf(ctx, cell)]
        if (base === undefined) return Infinity
        if (ctx.road[cell]) return 0.4
        return base + (ctx.river[cell] ? 3 : 0)
      },
    })
    if (!path) continue
    for (const cell of path) ctx.road[cell] = 1
    roads.push({
      from: a.id,
      to: b.id,
      points: path.map((cell) => ({
        x: (cell % grid.width) + 0.5,
        y: Math.floor(cell / grid.width) + 0.5,
      })),
    })
  }
  return roads
}

const REGION_CLASS: Partial<Record<Biome, RegionKind>> = {
  forest: 'forest',
  taiga: 'taiga',
  plains: 'plains',
  hills: 'plains',
  desert: 'desert',
  swamp: 'swamp',
  mountain: 'mountain',
  snow: 'mountain',
}
const REGION_KEYS: RegionKind[] = ['forest', 'taiga', 'plains', 'desert', 'swamp', 'mountain']

function generateLabels(ctx: Context, distLand: Int32Array): Label[] {
  const { grid, rng } = ctx
  const labels: Label[] = []
  const regionKey = (cell: number) => {
    const kind = REGION_CLASS[biomeOf(ctx, cell)]
    return kind ? REGION_KEYS.indexOf(kind) : null
  }
  const regions = components(grid, regionKey)
  const order = regions.sizes.map((size, id) => ({ size, id })).sort((a, b) => b.size - a.size)
  for (const { size, id } of order.slice(0, 9)) {
    if (size < 90) break
    const cells: number[] = []
    for (let i = 0; i < regions.id.length; i++) if (regions.id[i] === id) cells.push(i)
    const kindIndex = regionKey(cells[0]!)
    if (kindIndex === null) continue
    const anchor = innerCell(grid, cells, (c) => regions.id[c] === id)
    labels.push({
      text: regionName(rng, ctx.names, REGION_KEYS[kindIndex]!).toUpperCase(),
      x: (anchor % grid.width) + 0.5,
      y: Math.floor(anchor / grid.width) + 0.5,
      size: clamp(Math.sqrt(size) * 0.06, 0.8, 1.5),
      kind: 'region',
    })
  }

  const seas = ctx.waterBodySize.map((size, id) => ({ size, id })).sort((a, b) => b.size - a.size)
  let seaLabels = 0
  for (const { size, id } of seas) {
    if (size < 25 || seaLabels >= 4) break
    let best = -1
    let bestDist = -1
    for (let i = 0; i < ctx.waterBody.length; i++) {
      if (ctx.waterBody[i] !== id) continue
      const x = i % grid.width
      const y = Math.floor(i / grid.width)
      if (x < 8 || y < 10 || x >= grid.width - 8 || y >= grid.height - 6) continue
      const d = distLand[i]!
      if (d > bestDist) {
        bestDist = d
        best = i
      }
    }
    if (best < 0) continue
    const kind: RegionKind = size >= 1500 ? 'sea' : size >= 250 ? 'bay' : 'lake'
    labels.push({
      text: regionName(rng, ctx.names, kind),
      x: (best % grid.width) + 0.5,
      y: Math.floor(best / grid.width) + 0.5,
      size: kind === 'sea' ? 1.6 : kind === 'bay' ? 1.2 : 0.8,
      kind: 'sea',
    })
    seaLabels++
  }
  return labels
}

/** 找出區塊中心附近且周圍都在區塊內的格子,讓標籤不會壓到邊界. */
function innerCell(grid: Grid, cells: number[], inside: (cell: number) => boolean): number {
  let sx = 0
  let sy = 0
  for (const c of cells) {
    sx += c % grid.width
    sy += Math.floor(c / grid.width)
  }
  const cx = sx / cells.length
  const cy = sy / cells.length
  let best = cells[0]!
  let bestScore = Infinity
  for (const c of cells) {
    const x = c % grid.width
    const y = Math.floor(c / grid.width)
    let interior = true
    for (let d = -3; d <= 3 && interior; d++) {
      for (const [ox, oy] of [
        [d, 0],
        [0, d],
      ] as const) {
        const nx = x + ox
        const ny = y + oy
        if (
          nx < 0 ||
          ny < 0 ||
          nx >= grid.width ||
          ny >= grid.height ||
          !inside(ny * grid.width + nx)
        ) {
          interior = false
          break
        }
      }
    }
    const score = Math.hypot(x - cx, y - cy) + (interior ? 0 : 1000)
    if (score < bestScore) {
      bestScore = score
      best = c
    }
  }
  return best
}

interface DecorRule {
  chance: number
  sprites: { sprite: SpriteName; size: [number, number]; weight: number }[]
}

const DECOR_RULES: Partial<Record<Biome, DecorRule>> = {
  mountain: {
    chance: 0.32,
    sprites: [
      { sprite: 'mountain_1', size: [3.6, 4.8], weight: 2 },
      { sprite: 'mountain_2', size: [4.4, 5.6], weight: 1.5 },
    ],
  },
  snow: {
    chance: 0.3,
    sprites: [
      { sprite: 'mountain_3', size: [3.8, 4.8], weight: 2 },
      { sprite: 'pine_1', size: [1, 1.3], weight: 0.4 },
    ],
  },
  hills: {
    chance: 0.2,
    sprites: [
      { sprite: 'hill_1', size: [2.2, 2.8], weight: 1 },
      { sprite: 'hill_2', size: [2.6, 3.2], weight: 1 },
      { sprite: 'tree_1', size: [1, 1.3], weight: 0.3 },
    ],
  },
  forest: {
    chance: 0.55,
    sprites: [
      { sprite: 'forest_1', size: [2, 2.6], weight: 2 },
      { sprite: 'tree_1', size: [1.1, 1.4], weight: 1 },
    ],
  },
  taiga: {
    chance: 0.55,
    sprites: [
      { sprite: 'forest_2', size: [2, 2.6], weight: 2 },
      { sprite: 'pine_1', size: [1, 1.3], weight: 1 },
    ],
  },
  swamp: { chance: 0.22, sprites: [{ sprite: 'swamp', size: [1.6, 2.2], weight: 1 }] },
  desert: { chance: 0.1, sprites: [{ sprite: 'dunes', size: [2.4, 3.2], weight: 1 }] },
  plains: { chance: 0.025, sprites: [{ sprite: 'tree_1', size: [1, 1.3], weight: 1 }] },
}

function generateDecor(ctx: Context, places: Place[]): Decor[] {
  const { grid, rng } = ctx
  const decor: Decor[] = []
  for (let i = 0; i < grid.width * grid.height; i++) {
    const b = biomeOf(ctx, i)
    const rule = DECOR_RULES[b]
    if (!rule || !rng.chance(rule.chance)) continue
    const x = (i % grid.width) + rng.range(0.1, 0.9)
    const y = Math.floor(i / grid.width) + rng.range(0.3, 1)
    if (ctx.river[i]) continue
    // 藍圖上的道路與聚落一開始還不存在,所以這些位置也要有裝飾.
    // 它們用另一個亂數產生器,主要的亂數序列保持不變.模擬會在建設時移除它們.
    const reserved =
      ctx.road[i] === 1 ||
      places.some((p) => Math.abs(p.x - x) < 3.4 && y > p.y - 2.4 && y < p.y + 3.2)
    const pick = reserved ? ctx.spareRng : rng
    const choice = pick.weighted(rule.sprites.map((s) => ({ weight: s.weight, value: s })))
    if (!choice) continue
    decor.push({
      sprite: choice.sprite,
      x,
      y,
      size: pick.range(choice.size[0], choice.size[1]),
      flip: pick.chance(0.4),
    })
  }
  return decor
}

function computeCapacity(ctx: Context): Record<string, number> {
  const capacity: Record<string, number> = {}
  for (const species of SPECIES_LIST) {
    const info = SPECIES[species]
    let habitat = 0
    for (let i = 0; i < ctx.terrain.biome.length; i++) habitat += info.habitat[biomeOf(ctx, i)] ?? 0
    capacity[species] = clamp(Math.round(habitat / info.cellsPerAnimal), 0, info.maxCapacity)
  }
  return capacity
}

function summarize(ctx: Context, places: Place[], capacity: Record<string, number>): WorldSummary {
  const n = ctx.terrain.biome.length
  const counts: Partial<Record<Biome, number>> = {}
  let land = 0
  for (let i = 0; i < n; i++) {
    const b = biomeOf(ctx, i)
    if (isWater(b)) continue
    land++
    counts[b] = (counts[b] ?? 0) + 1
  }
  const biomeShare: Partial<Record<Biome, number>> = {}
  for (const [b, count] of Object.entries(counts))
    biomeShare[b as Biome] = count / Math.max(land, 1)
  const resources: Partial<Record<Good, number>> = {}
  for (const p of places) if (p.produces) resources[p.produces] = (resources[p.produces] ?? 0) + 1
  const count = (kind: PlaceKind) => places.filter((p) => p.kind === kind).length
  const opportunities: string[] = []
  const challenges: string[] = []
  if (count('mine') >= 2) opportunities.push('Rich ore veins')
  if (count('ruins') >= 3) opportunities.push(`${count('ruins')} ancient ruins to explore`)
  if ((biomeShare.plains ?? 0) > 0.3) opportunities.push('Fertile plains')
  if (count('port') >= 2) opportunities.push('Busy sea lanes')
  if ((capacity.horse ?? 0) >= 6) opportunities.push('Wild horses to tame')
  if (count('camp') >= 3) challenges.push(`${count('camp')} bandit camps`)
  if (count('volcano')) challenges.push('A smouldering volcano')
  if ((capacity.wolf ?? 0) + (capacity.bear ?? 0) >= 9) challenges.push('Many predators')
  if ((biomeShare.desert ?? 0) > 0.15) challenges.push('Harsh deserts')
  if ((biomeShare.mountain ?? 0) + (biomeShare.snow ?? 0) > 0.2) challenges.push('Impassable peaks')
  if (opportunities.length === 0) opportunities.push('Quiet trade routes')
  if (challenges.length === 0) challenges.push('Few dangers')
  return { landShare: land / n, biomeShare, resources, opportunities, challenges }
}

export function generateWorld(seed: string, width = WORLD_WIDTH, height = WORLD_HEIGHT): World {
  const rng = new Rng(hashSeed(seed))
  const grid = { width, height }
  const terrain = generateTerrain(rng, grid)
  const water = (i: number) => isWater(BIOMES[terrain.biome[i]!]!)
  const lands = components(grid, (i) => (water(i) ? null : 1))
  const waters = components(grid, (i) => (water(i) ? 1 : null))
  const ctx: Context = {
    rng,
    grid,
    terrain,
    landmass: lands.id,
    landmassSize: lands.sizes,
    waterBody: waters.id,
    waterBodySize: waters.sizes,
    river: new Uint8Array(width * height),
    road: new Uint8Array(width * height),
    names: new Set(),
    spareRng: new Rng(hashSeed(`${seed}:decor`)),
  }
  const rivers = generateRivers(ctx)
  const places = generatePlaces(ctx)
  const roads = generateRoads(ctx, places)
  const distLand = bfsDistance(grid, (i) => !water(i))
  const labels = generateLabels(ctx, distLand)
  const decor = generateDecor(ctx, places)
  const capacity = computeCapacity(ctx)
  const capital = places.find((p) => p.kind === 'castle')
  return {
    seed,
    name: worldName(rng, capital?.name ?? placeName(rng, ctx.names)),
    width,
    height,
    seaLevel: terrain.seaLevel,
    elevation: terrain.elevation,
    relief: terrain.relief,
    biome: terrain.biome,
    landmass: ctx.landmass,
    waterBody: ctx.waterBody,
    waterBodySize: ctx.waterBodySize,
    river: ctx.river,
    road: ctx.road,
    rivers,
    roads,
    places,
    labels,
    decor,
    capacity,
    summary: summarize(ctx, places, capacity),
  }
}
