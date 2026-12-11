import { lerp, smoothstep } from './math'
import type { TerrainNoise } from './noise'
import {
  carveChannel,
  createRiverSample,
  type RiverCourse,
  type RiverSpec,
  sampleRivers,
  traceRiver,
} from './river'

export const SEABED_DEPTH = -16

const BEACH_TOP = 1.7
const HEADLAND_TOP = 4.5
const LAGOON_SHORE_HEIGHT = -0.9
const LAGOON_FLOOR_HEIGHT = -1.7
const REEF_CREST_HEIGHT = -0.6
const REEF_START = 0.05
const DROP_OFF_WIDTH = 0.45
const COAST_WARP_CYCLES = 0.8
const COAST_WARP = 0.22
const COAST_DETAIL = 0.05
const MAX_COAST_WARP = COAST_WARP + COAST_DETAIL

export interface PeakSpec {
  offsetX: number
  offsetZ: number
  height: number
  spread: number
}

export interface LobeSpec {
  offsetX: number
  offsetZ: number
  radius: number
  strength: number
}

export interface IslandSpec {
  x: number
  z: number
  radius: number
  elongation: number
  rotation: number
  hillHeight: number
  peaks: PeakSpec[]
  lobes: LobeSpec[]
  shelfWidth: number
  river?: RiverSpec
}

export interface ShoreSample {
  distance: number
  reefDistance: number
}

export type HeightField = (x: number, z: number) => number
export type ShoreField = (x: number, z: number, target: ShoreSample) => ShoreSample

function reefWidth(island: IslandSpec): number {
  return REEF_START + island.shelfWidth
}

function maxLandGrowth(island: IslandSpec): number {
  const capes = island.lobes.reduce((sum, lobe) => sum + Math.max(0, lobe.strength), 0)
  return MAX_COAST_WARP + capes
}

export function islandLandExtent(island: IslandSpec): number {
  return island.radius * island.elongation * (1 + maxLandGrowth(island))
}

export function islandShallowExtent(island: IslandSpec): number {
  return (
    island.radius *
    island.elongation *
    (1 + reefWidth(island) + DROP_OFF_WIDTH * 0.6 + maxLandGrowth(island))
  )
}

export function islandExtent(island: IslandSpec): number {
  return (
    island.radius *
    island.elongation *
    (1 + reefWidth(island) + DROP_OFF_WIDTH + maxLandGrowth(island))
  )
}

function normalizedDistance(island: IslandSpec, x: number, z: number): number {
  const dx = x - island.x
  const dz = z - island.z
  const cos = Math.cos(island.rotation)
  const sin = Math.sin(island.rotation)
  const along = dx * cos + dz * sin
  const across = dz * cos - dx * sin
  return Math.hypot(along / island.elongation, across) / island.radius
}

function lobeShift(island: IslandSpec, x: number, z: number): number {
  let shift = 0
  for (const lobe of island.lobes) {
    const distance =
      Math.hypot(x - island.x - lobe.offsetX, z - island.z - lobe.offsetZ) / lobe.radius
    shift += lobe.strength * Math.exp(-distance * distance)
  }
  return shift
}

export function islandClearance(island: IslandSpec, x: number, z: number): number {
  const shallowEdge = 1 + reefWidth(island) + DROP_OFF_WIDTH * 0.6 + MAX_COAST_WARP
  const outline = normalizedDistance(island, x, z) - lobeShift(island, x, z)
  return (outline - shallowEdge) * island.radius
}

function coastLowWarp(island: IslandSpec, noise: TerrainNoise, x: number, z: number): number {
  const frequency = COAST_WARP_CYCLES / island.radius
  return noise.fbm(x * frequency, z * frequency, 2) * COAST_WARP
}

function coastDetailWarp(island: IslandSpec, noise: TerrainNoise, x: number, z: number): number {
  const frequency = (COAST_WARP_CYCLES * 4) / island.radius
  return noise.fbm(x * frequency + 31, z * frequency + 17, 3) * COAST_DETAIL
}

export function islandEdgeDistance(
  island: IslandSpec,
  noise: TerrainNoise,
  x: number,
  z: number,
): number {
  return (
    normalizedDistance(island, x, z) -
    lobeShift(island, x, z) +
    coastLowWarp(island, noise, x, z) +
    coastDetailWarp(island, noise, x, z)
  )
}

function coastProfile(edge: number, island: IslandSpec, headland: number, bay: number): number {
  if (edge <= 1) {
    const top = lerp(BEACH_TOP, HEADLAND_TOP, headland)
    const start = lerp(lerp(0.82, 0.72, bay), 0.955, headland)
    return lerp(top, 0, smoothstep(start, 1, edge))
  }

  const width = reefWidth(island)
  const shelf = (edge - 1) / width
  let height = lerp(0, LAGOON_SHORE_HEIGHT, smoothstep(0, 0.12, shelf))
  height = lerp(height, LAGOON_FLOOR_HEIGHT, smoothstep(0.12, 0.5, shelf))
  height = lerp(height, REEF_CREST_HEIGHT, smoothstep(0.6, 0.92, shelf))
  return lerp(height, SEABED_DEPTH, smoothstep(1, 1 + DROP_OFF_WIDTH / width, shelf))
}

function mountainHeight(island: IslandSpec, noise: TerrainNoise, x: number, z: number): number {
  let mass = 0
  for (const peak of island.peaks) {
    const distance =
      Math.hypot(x - island.x - peak.offsetX, z - island.z - peak.offsetZ) /
      (island.radius * peak.spread)
    mass += peak.height * Math.exp(-distance * distance * 1.6)
  }
  if (mass < 0.05) return 0
  return mass * (0.9 + 0.14 * noise.fbm(x * 0.018 + 7, z * 0.018, 2))
}

export function islandHeight(
  island: IslandSpec,
  noise: TerrainNoise,
  x: number,
  z: number,
): number {
  if (Math.hypot(x - island.x, z - island.z) > islandExtent(island)) return SEABED_DEPTH

  const lowWarp = coastLowWarp(island, noise, x, z)
  const lobe = lobeShift(island, x, z)
  const edge =
    normalizedDistance(island, x, z) - lobe + lowWarp + coastDetailWarp(island, noise, x, z)
  const headland = smoothstep(0.06, 0.18, -lowWarp) * (1 - smoothstep(0.02, 0.12, Math.abs(lobe)))
  const bay = Math.max(smoothstep(0.02, 0.18, lowWarp), smoothstep(0.03, 0.2, -lobe))
  const coast = coastProfile(edge, island, headland, bay)
  const inland = smoothstep(0.9, 0.5, edge)
  if (inland <= 0) return coast

  const hills = (noise.fbm(x * 0.035, z * 0.035, 4) * 0.5 + 0.5) * island.hillHeight
  return coast + inland * (hills + mountainHeight(island, noise, x, z))
}

export function traceRivers(islands: IslandSpec[], noise: TerrainNoise): RiverCourse[] {
  const courses: RiverCourse[] = []
  for (const island of islands) {
    if (!island.river) continue
    courses.push(
      traceRiver(island.river, island.x, island.z, (x, z) => islandHeight(island, noise, x, z)),
    )
  }
  return courses
}

export function createHeightField(
  islands: IslandSpec[],
  noise: TerrainNoise,
  rivers: RiverCourse[] = traceRivers(islands, noise),
): HeightField {
  const river = createRiverSample()
  return (x, z) => {
    let height = SEABED_DEPTH
    for (const island of islands) {
      height = Math.max(height, islandHeight(island, noise, x, z))
    }
    return sampleRivers(rivers, x, z, river) ? carveChannel(height, river) : height
  }
}

export function createShoreField(islands: IslandSpec[], noise: TerrainNoise): ShoreField {
  return (x, z, target) => {
    let nearestShelf = Infinity
    target.distance = Infinity
    target.reefDistance = 0
    for (const island of islands) {
      if (Math.hypot(x - island.x, z - island.z) > islandExtent(island)) continue
      const reefDistance = reefWidth(island) * island.radius
      const distance = (islandEdgeDistance(island, noise, x, z) - 1) * island.radius
      const shelf = distance / reefDistance
      if (shelf < nearestShelf) {
        nearestShelf = shelf
        target.distance = distance
        target.reefDistance = reefDistance
      }
    }
    return target
  }
}
