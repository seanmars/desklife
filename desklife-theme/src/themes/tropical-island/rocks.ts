import { Color, Euler, Matrix4, Quaternion, Vector3 } from 'three'

import { randomRange, type Rng } from './random'
import { createRiverSample, type RiverCourse, sampleRivers } from './river'
import { type HeightField, type IslandSpec, islandLandExtent } from './terrain'

export interface RockInstance {
  matrix: Matrix4
  color: Color
}

const SAMPLES_PER_UNIT_AREA = 0.5
const GRADIENT_STEP = 0.5
const DEEPEST_ROCK = -1.3
const BEACH_TOP = 1.6
const STEEP_SLOPE = 0.4
const HIGH_GROUND = 30
const RIVERBANK_REACH = 1.8
const MIN_BOULDER_SIZE = 1.4
const MAX_BOULDER_SIZE = 2.6

export function rockChance(height: number, slope: number, nearRiver: boolean): number {
  if (height < DEEPEST_ROCK) return 0
  if (nearRiver) return 0.03
  if (height < 0.2) return 0.001
  if (height < BEACH_TOP) return 0.0012
  if (slope > STEEP_SLOPE || height > HIGH_GROUND) return 0.004
  return 0.0012
}

function rockColor(rng: Rng, target: Color): Color {
  return target.setHSL(
    randomRange(rng, 0.06, 0.11),
    randomRange(rng, 0.25, 0.42),
    randomRange(rng, 0.11, 0.2),
  )
}

export function scatterRocks(
  islands: IslandSpec[],
  heightAt: HeightField,
  rng: Rng,
  rivers: RiverCourse[],
): RockInstance[] {
  const rocks: RockInstance[] = []
  const position = new Vector3()
  const rotation = new Quaternion()
  const scale = new Vector3()
  const euler = new Euler()
  const river = createRiverSample()

  for (const island of islands) {
    const radius = islandLandExtent(island)
    const samples = Math.round(Math.PI * radius * radius * SAMPLES_PER_UNIT_AREA)
    for (let i = 0; i < samples; i++) {
      const angle = rng() * Math.PI * 2
      const distance = Math.sqrt(rng()) * radius
      const x = island.x + Math.cos(angle) * distance
      const z = island.z + Math.sin(angle) * distance
      const height = heightAt(x, z)
      if (height < DEEPEST_ROCK) continue

      const gradientX = heightAt(x + GRADIENT_STEP, z) - heightAt(x - GRADIENT_STEP, z)
      const gradientZ = heightAt(x, z + GRADIENT_STEP) - heightAt(x, z - GRADIENT_STEP)
      const slope = 1 - (2 * GRADIENT_STEP) / Math.hypot(gradientX, 2 * GRADIENT_STEP, gradientZ)
      const nearRiver =
        sampleRivers(rivers, x, z, river) &&
        Math.abs(river.distance - river.halfWidth) < RIVERBANK_REACH
      if (rng() >= rockChance(height, slope, nearRiver)) continue

      const size = randomRange(rng, MIN_BOULDER_SIZE, MAX_BOULDER_SIZE)
      position.set(x, height - size * 0.2, z)
      rotation.setFromEuler(euler.set(rng() * 0.5, rng() * Math.PI * 2, rng() * 0.5))
      scale.set(size * randomRange(rng, 0.8, 1.3), size * randomRange(rng, 0.55, 0.9), size)
      rocks.push({
        matrix: new Matrix4().compose(position, rotation, scale),
        color: rockColor(rng, new Color()),
      })
    }
  }

  return rocks
}
