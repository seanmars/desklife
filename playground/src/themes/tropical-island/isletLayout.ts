import { clamp } from './math'
import type { Rng } from './random'

export interface Bounds {
  minX: number
  maxX: number
  minZ: number
  maxZ: number
}

export interface Circle {
  x: number
  z: number
  radius: number
}

export interface IsletPlacement {
  x: number
  z: number
  radius: number
}

export interface IsletLayoutOptions {
  rng: Rng
  bounds: Bounds
  isVisible: (x: number, z: number) => boolean
  radiusAt: (x: number, z: number) => number
  exclusion: Circle
  extentFactor: number
  areaPerIslet: number
  maxIslets: number
}

const AREA_GRID = 48
const ATTEMPTS_PER_ISLET = 80

export function estimateVisibleArea(
  bounds: Bounds,
  isVisible: (x: number, z: number) => boolean,
): number {
  const width = bounds.maxX - bounds.minX
  const depth = bounds.maxZ - bounds.minZ
  let visible = 0
  for (let j = 0; j < AREA_GRID; j++) {
    for (let i = 0; i < AREA_GRID; i++) {
      const x = bounds.minX + ((i + 0.5) / AREA_GRID) * width
      const z = bounds.minZ + ((j + 0.5) / AREA_GRID) * depth
      if (isVisible(x, z)) visible++
    }
  }
  return (visible / (AREA_GRID * AREA_GRID)) * width * depth
}

export function layoutIslets(options: IsletLayoutOptions): IsletPlacement[] {
  const { rng, bounds, isVisible, exclusion, extentFactor } = options
  const area = estimateVisibleArea(bounds, isVisible)
  const target = clamp(Math.round(area / options.areaPerIslet), 0, options.maxIslets)
  const placed: IsletPlacement[] = []

  for (
    let attempt = 0;
    attempt < target * ATTEMPTS_PER_ISLET && placed.length < target;
    attempt++
  ) {
    const x = bounds.minX + rng() * (bounds.maxX - bounds.minX)
    const z = bounds.minZ + rng() * (bounds.maxZ - bounds.minZ)
    if (!isVisible(x, z)) continue

    const radius = options.radiusAt(x, z)
    const extent = radius * extentFactor
    if (Math.hypot(x - exclusion.x, z - exclusion.z) < exclusion.radius + extent) continue

    const overlaps = placed.some(
      (other) => Math.hypot(x - other.x, z - other.z) < (other.radius + radius) * extentFactor,
    )
    if (!overlaps) placed.push({ x, z, radius })
  }

  return placed
}
