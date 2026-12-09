import { SimplexNoise } from 'three/addons/math/SimplexNoise.js'

import type { Rng } from './random'

export interface Noise2D {
  fbm(x: number, y: number, octaves: number): number
}

export function createNoise(rng: Rng): Noise2D {
  const simplex = new SimplexNoise({ random: () => rng.next() })

  function fbm(x: number, y: number, octaves: number): number {
    let sum = 0
    let amplitude = 1
    let frequency = 1
    let total = 0
    for (let i = 0; i < octaves; i++) {
      sum += simplex.noise(x * frequency, y * frequency) * amplitude
      total += amplitude
      amplitude *= 0.5
      frequency *= 2
    }
    return sum / total
  }

  return { fbm }
}
