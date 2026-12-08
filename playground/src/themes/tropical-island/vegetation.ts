import { Color, Euler, Matrix4, Quaternion, Vector3 } from 'three'

import type { TerrainNoise } from './noise'
import { randomRange, type Rng } from './random'
import { type HeightField, type IslandSpec, slopeAt } from './terrain'

export type VegetationKind = 'palm' | 'bush' | 'tree'

export interface VegetationInstance {
  matrix: Matrix4
  color: Color
}

export type VegetationInstances = Record<VegetationKind, VegetationInstance[]>

const SAMPLES_PER_UNIT_AREA = 0.9

export function chooseVegetation(
  height: number,
  slope: number,
  moisture: number,
  roll: number,
): VegetationKind | null {
  if (height < 0.75 || slope > 0.55) return null
  if (height < 2.8) return slope < 0.35 && roll < 0.16 ? 'palm' : null
  if (height < 5.5 + moisture) {
    if (roll < 0.22) return 'bush'
    return roll < 0.3 ? 'tree' : null
  }
  if (height < 26 + moisture * 3 && slope < 0.5) {
    if (roll < 0.62) return 'tree'
    return roll < 0.72 ? 'bush' : null
  }
  return null
}

export function moistureAt(noise: TerrainNoise, x: number, z: number): number {
  return noise.fbm(x * 0.02 + 100, z * 0.02, 3)
}

function scaleFor(kind: VegetationKind, rng: Rng): number {
  if (kind === 'palm') return randomRange(rng, 0.8, 1.25)
  if (kind === 'bush') return randomRange(rng, 0.7, 1.3)
  return rng() < 0.06 ? randomRange(rng, 1.6, 2) : randomRange(rng, 0.8, 1.35)
}

function yawFor(kind: VegetationKind, island: IslandSpec, x: number, z: number, rng: Rng): number {
  if (kind !== 'palm') return rng() * Math.PI * 2
  const outward = Math.atan2(-(z - island.z), x - island.x)
  return outward + randomRange(rng, -0.6, 0.6)
}

function tintFor(rng: Rng): Color {
  const brightness = randomRange(rng, 0.75, 1.18)
  const warmth = randomRange(rng, -0.08, 0.14)
  return new Color(brightness * (1 + warmth), brightness, brightness * randomRange(rng, 0.8, 1))
}

export function scatterVegetation(
  islands: IslandSpec[],
  heightAt: HeightField,
  noise: TerrainNoise,
  rng: Rng,
): VegetationInstances {
  const instances: VegetationInstances = { palm: [], bush: [], tree: [] }
  const position = new Vector3()
  const rotation = new Quaternion()
  const scale = new Vector3()
  const euler = new Euler()

  for (const island of islands) {
    const radius = island.radius * 1.05
    const samples = Math.round(Math.PI * radius * radius * SAMPLES_PER_UNIT_AREA)
    for (let i = 0; i < samples; i++) {
      const angle = rng() * Math.PI * 2
      const distance = Math.sqrt(rng()) * radius
      const x = island.x + Math.cos(angle) * distance
      const z = island.z + Math.sin(angle) * distance
      const height = heightAt(x, z)
      const kind = chooseVegetation(height, slopeAt(heightAt, x, z), moistureAt(noise, x, z), rng())
      if (!kind) continue

      position.set(x, height - 0.1, z)
      rotation.setFromEuler(euler.set(0, yawFor(kind, island, x, z, rng), 0))
      scale.setScalar(scaleFor(kind, rng))
      instances[kind].push({
        matrix: new Matrix4().compose(position, rotation, scale),
        color: tintFor(rng),
      })
    }
  }

  return instances
}
