import { SimplexNoise } from 'three/addons/math/SimplexNoise.js'

import type { Rng } from './random'

export interface TerrainNoise {
  fbm(x: number, z: number, octaves: number): number
  ridged(x: number, z: number, octaves: number): number
}

export function createTerrainNoise(rng: Rng): TerrainNoise {
  const simplex = new SimplexNoise({ random: rng })

  function fbm(x: number, z: number, octaves: number): number {
    let sum = 0
    let amplitude = 1
    let frequency = 1
    let total = 0
    for (let i = 0; i < octaves; i++) {
      sum += simplex.noise(x * frequency, z * frequency) * amplitude
      total += amplitude
      amplitude *= 0.5
      frequency *= 2
    }
    return sum / total
  }

  function ridged(x: number, z: number, octaves: number): number {
    let sum = 0
    let amplitude = 1
    let frequency = 1
    let total = 0
    for (let i = 0; i < octaves; i++) {
      const ridge = 1 - Math.abs(simplex.noise(x * frequency, z * frequency))
      sum += ridge * ridge * amplitude
      total += amplitude
      amplitude *= 0.5
      frequency *= 2
    }
    return sum / total
  }

  return { fbm, ridged }
}
