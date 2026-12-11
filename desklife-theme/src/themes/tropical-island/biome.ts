import { smoothstep } from './math'
import type { TerrainNoise } from './noise'

export const CLIFF_SLOPE = 0.6

const COASTAL_ROCK_TOP = 7

export interface BiomeWeights {
  drySand: number
  lowland: number
  highland: number
  steepGrass: number
  coastalRock: number
}

export function createBiomeWeights(): BiomeWeights {
  return { drySand: 0, lowland: 0, highland: 0, steepGrass: 0, coastalRock: 0 }
}

export function blendBiomes(
  height: number,
  slope: number,
  moisture: number,
  target: BiomeWeights,
): BiomeWeights {
  const steepness = height > 0.3 ? smoothstep(CLIFF_SLOPE - 0.12, CLIFF_SLOPE + 0.06, slope) : 0
  const coastal = 1 - smoothstep(COASTAL_ROCK_TOP - 3, COASTAL_ROCK_TOP, height)
  target.drySand = smoothstep(0, 0.6, height)
  target.lowland = smoothstep(1.7, 2.5, height + moisture * 0.4)
  target.highland = smoothstep(6, 16, height + moisture * 2)
  target.steepGrass = steepness * (1 - coastal)
  target.coastalRock = steepness * coastal
  return target
}

export function moistureAt(noise: TerrainNoise, x: number, z: number): number {
  return noise.fbm(x * 0.02 + 100, z * 0.02, 3)
}
