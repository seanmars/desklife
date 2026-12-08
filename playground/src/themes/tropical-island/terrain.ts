import { lerp, smoothstep } from './math'
import type { TerrainNoise } from './noise'

export const SEABED_DEPTH = -16

const BEACH_TOP = 1.6
const SHORE_HEIGHT = 0.25
const REEF_HEIGHT = -0.9
const DROP_OFF_WIDTH = 0.45
const COAST_FREQUENCY = 0.011
const COAST_WARP = 0.3

export interface IslandSpec {
  x: number
  z: number
  radius: number
  hillHeight: number
  mountainHeight: number
  peakOffsetX: number
  peakOffsetZ: number
  shelfWidth: number
}

export type HeightField = (x: number, z: number) => number

export function islandExtent(island: IslandSpec): number {
  return island.radius * (1.05 + island.shelfWidth + DROP_OFF_WIDTH + COAST_WARP)
}

function coastProfile(edge: number, shelfWidth: number): number {
  let height = BEACH_TOP
  height = lerp(height, SHORE_HEIGHT, smoothstep(0.88, 1, edge))
  height = lerp(height, REEF_HEIGHT, smoothstep(1, 1.1, edge))
  const dropStart = 1.05 + shelfWidth
  return lerp(height, SEABED_DEPTH, smoothstep(dropStart, dropStart + DROP_OFF_WIDTH, edge))
}

export function islandEdgeDistance(
  island: IslandSpec,
  noise: TerrainNoise,
  x: number,
  z: number,
): number {
  const distance = Math.hypot(x - island.x, z - island.z) / island.radius
  const warp = noise.fbm(x * COAST_FREQUENCY, z * COAST_FREQUENCY, 3) * COAST_WARP
  return distance + warp
}

export function islandHeight(
  island: IslandSpec,
  noise: TerrainNoise,
  x: number,
  z: number,
): number {
  if (Math.hypot(x - island.x, z - island.z) > islandExtent(island)) return SEABED_DEPTH

  const edge = islandEdgeDistance(island, noise, x, z)
  const coast = coastProfile(edge, island.shelfWidth)
  const inland = smoothstep(0.92, 0.55, edge)
  if (inland <= 0) return coast

  const hills = (noise.fbm(x * 0.035, z * 0.035, 4) * 0.5 + 0.5) * island.hillHeight
  const peakX = island.x + island.peakOffsetX
  const peakZ = island.z + island.peakOffsetZ
  const peakDistance = Math.hypot(x - peakX, z - peakZ) / (island.radius * 0.42)
  const ruggedness = 0.7 + 0.45 * noise.ridged(x * 0.045, z * 0.045, 4)
  const mountain = island.mountainHeight * Math.exp(-peakDistance * peakDistance * 1.6) * ruggedness

  return coast + inland * (hills + mountain)
}

export function createHeightField(islands: IslandSpec[], noise: TerrainNoise): HeightField {
  return (x, z) => {
    let height = SEABED_DEPTH
    for (const island of islands) {
      height = Math.max(height, islandHeight(island, noise, x, z))
    }
    return height
  }
}

export function slopeAt(heightAt: HeightField, x: number, z: number, step = 0.5): number {
  const dx = heightAt(x + step, z) - heightAt(x - step, z)
  const dz = heightAt(x, z + step) - heightAt(x, z - step)
  const normalY = 1 / Math.hypot(dx / (2 * step), 1, dz / (2 * step))
  return 1 - normalY
}
