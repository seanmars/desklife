import { Color, Euler, Matrix4, Quaternion, Vector3 } from 'three'

import { CLIFF_SLOPE } from './biome'
import { clamp, lerp, smoothstep } from './math'
import type { TerrainNoise } from './noise'
import { randomRange, type Rng } from './random'
import { createRiverSample, type RiverCourse, sampleRivers } from './river'
import { type HeightField, type IslandSpec, islandLandExtent } from './terrain'

export type VegetationKind = 'palm' | 'bush'

export interface VegetationInstance {
  matrix: Matrix4
  color: Color
}

export type VegetationInstances = Record<VegetationKind, VegetationInstance[]>

export interface Habitat {
  height: number
  slope: number
  grove: number
  riverDistance: number
}

const SAMPLES_PER_UNIT_AREA = 0.5
const GRADIENT_STEP = 0.5
const BEACH_BACK_HEIGHT = 1.5
const PALM_SLOPE_LIMIT = 0.35
const PALM_LINE = 16
const RIPARIAN_REACH = 7
const RIVERBANK_CLEARANCE = 1.2
const MAX_PALM_CHANCE = 0.14
const SOLITARY_PALM_SHARE = 0.06
const INLAND_SUITABILITY = 0.18

function groveStrength(habitat: Habitat): number {
  return smoothstep(0.5, 0.72, habitat.grove)
}

function riparian(habitat: Habitat): number {
  return 1 - smoothstep(1, RIPARIAN_REACH, habitat.riverDistance)
}

export function palmChance(habitat: Habitat): number {
  if (habitat.height < BEACH_BACK_HEIGHT || habitat.slope > PALM_SLOPE_LIMIT) return 0
  const coastal = 1 - smoothstep(2.4, 5, habitat.height)
  const lowAltitude = 1 - smoothstep(6, PALM_LINE, habitat.height)
  const suitability = Math.max(coastal, riparian(habitat) * 0.85, INLAND_SUITABILITY) * lowAltitude
  const clumping = lerp(SOLITARY_PALM_SHARE, 1, groveStrength(habitat))
  return MAX_PALM_CHANCE * suitability * clumping
}

export function bushChance(habitat: Habitat): number {
  if (habitat.height < BEACH_BACK_HEIGHT || habitat.slope > CLIFF_SLOPE) return 0
  const groveFringe = smoothstep(0.42, 0.7, habitat.grove)
  const lowAltitude = 1 - 0.75 * smoothstep(8, 35, habitat.height)
  return (0.01 + 0.07 * groveFringe + 0.09 * riparian(habitat)) * lowAltitude
}

export function groveAt(noise: TerrainNoise, x: number, z: number): number {
  return clamp(noise.fbm(x * 0.05 + 200, z * 0.05, 2) * 0.5 + 0.5, 0, 1)
}

function chooseKind(habitat: Habitat, roll: number): VegetationKind | null {
  const palm = palmChance(habitat)
  if (roll < palm) return 'palm'
  return roll < palm + bushChance(habitat) ? 'bush' : null
}

function scaleFor(kind: VegetationKind, rng: Rng): number {
  return kind === 'palm' ? randomRange(rng, 0.7, 1.25) : randomRange(rng, 0.6, 1.4)
}

function yawFor(kind: VegetationKind, island: IslandSpec, x: number, z: number, rng: Rng): number {
  if (kind !== 'palm') return rng() * Math.PI * 2
  const outward = Math.atan2(-(z - island.z), x - island.x)
  return outward + randomRange(rng, -1, 1)
}

function foliageColor(kind: VegetationKind, rng: Rng, target: Color): Color {
  if (kind === 'palm') return target.setScalar(randomRange(rng, 0.85, 1.15))
  return target.setHSL(
    randomRange(rng, 0.24, 0.34),
    randomRange(rng, 0.5, 0.75),
    randomRange(rng, 0.15, 0.24),
  )
}

function terrainShade(normal: Vector3, lightDirection: Vector3, height: number): number {
  const facing = Math.max(0, normal.dot(lightDirection)) / lightDirection.y
  const slopeShade = lerp(0.55, 1, clamp(facing, 0, 1)) + 0.2 * Math.max(0, facing - 1)
  return slopeShade * lerp(1, 0.86, smoothstep(15, 45, height))
}

export function scatterVegetation(
  islands: IslandSpec[],
  heightAt: HeightField,
  noise: TerrainNoise,
  rng: Rng,
  lightDirection: Vector3,
  rivers: RiverCourse[],
): VegetationInstances {
  const instances: VegetationInstances = { palm: [], bush: [] }
  const position = new Vector3()
  const rotation = new Quaternion()
  const scale = new Vector3()
  const euler = new Euler()
  const normal = new Vector3()
  const river = createRiverSample()
  const habitat: Habitat = { height: 0, slope: 0, grove: 0, riverDistance: Infinity }

  for (const island of islands) {
    const radius = islandLandExtent(island)
    const samples = Math.round(Math.PI * radius * radius * SAMPLES_PER_UNIT_AREA)
    for (let i = 0; i < samples; i++) {
      const angle = rng() * Math.PI * 2
      const distance = Math.sqrt(rng()) * radius
      const x = island.x + Math.cos(angle) * distance
      const z = island.z + Math.sin(angle) * distance
      const height = heightAt(x, z)
      if (height < BEACH_BACK_HEIGHT) continue

      const nearRiver = sampleRivers(rivers, x, z, river, RIPARIAN_REACH)
      habitat.riverDistance = nearRiver ? Math.max(0, river.distance - river.halfWidth) : Infinity
      if (habitat.riverDistance < RIVERBANK_CLEARANCE) continue

      const gradientX = heightAt(x + GRADIENT_STEP, z) - heightAt(x - GRADIENT_STEP, z)
      const gradientZ = heightAt(x, z + GRADIENT_STEP) - heightAt(x, z - GRADIENT_STEP)
      normal.set(-gradientX, 2 * GRADIENT_STEP, -gradientZ).normalize()
      habitat.height = height
      habitat.slope = 1 - normal.y
      habitat.grove = groveAt(noise, x, z)
      const kind = chooseKind(habitat, rng())
      if (!kind) continue

      position.set(x, height - 0.1, z)
      rotation.setFromEuler(euler.set(0, yawFor(kind, island, x, z, rng), 0))
      scale.setScalar(scaleFor(kind, rng))
      const color = foliageColor(kind, rng, new Color())
      color.multiplyScalar(terrainShade(normal, lightDirection, height))
      instances[kind].push({ matrix: new Matrix4().compose(position, rotation, scale), color })
    }
  }

  return instances
}
