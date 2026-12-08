import type { IsletPlacement } from './isletLayout'
import { randomRange, type Rng } from './random'
import { type IslandSpec, islandShallowExtent } from './terrain'

export const MAIN_ISLAND: IslandSpec = {
  x: 0,
  z: 0,
  radius: 70,
  elongation: 1.2,
  rotation: 0.3,
  hillHeight: 4,
  peaks: [
    { offsetX: 6, offsetZ: -12, height: 58, spread: 0.36 },
    { offsetX: -32, offsetZ: -8, height: 36, spread: 0.24 },
    { offsetX: 38, offsetZ: 4, height: 26, spread: 0.2 },
  ],
  lobes: [
    { offsetX: -8, offsetZ: 64, radius: 30, strength: -0.5 },
    { offsetX: 80, offsetZ: 34, radius: 22, strength: 0.42 },
    { offsetX: -52, offsetZ: -48, radius: 17, strength: -0.28 },
  ],
  shelfWidth: 0.3,
  river: {
    points: [
      { x: 2, z: 4 },
      { x: -2, z: 12 },
      { x: 3, z: 22 },
      { x: -5, z: 32 },
      { x: -9, z: 41 },
      { x: -8, z: 52 },
    ],
    streamWidth: 2.2,
    riverWidth: 2.8,
    mouthWidth: 4.5,
    fallAt: 0.16,
    poolEndAt: 0.36,
  },
}

const SANDBAR_CHANCE = 0.2
const HILL_CHANCE = 0.3
const MIN_HILL_RADIUS = 7

export function createIsletSpec(placement: IsletPlacement, rng: Rng): IslandSpec {
  const roll = rng()
  const isSandbar = roll < SANDBAR_CHANCE
  const footprint = isSandbar ? placement.radius * 0.6 : placement.radius
  const spec: IslandSpec = {
    x: placement.x,
    z: placement.z,
    radius: 1,
    elongation: randomRange(rng, 1, 1.5),
    rotation: rng() * Math.PI,
    hillHeight: 0,
    peaks: [],
    lobes: [],
    shelfWidth: isSandbar ? 0.9 : randomRange(rng, 0.5, 0.9),
  }
  spec.radius = footprint / islandShallowExtent(spec)
  if (isSandbar) return spec

  spec.hillHeight = randomRange(rng, 0.8, 2.2)
  if (spec.radius > MIN_HILL_RADIUS && roll > 1 - HILL_CHANCE) {
    spec.peaks.push({
      offsetX: randomRange(rng, -0.2, 0.2) * spec.radius,
      offsetZ: randomRange(rng, -0.2, 0.2) * spec.radius,
      height: randomRange(rng, 6, 12),
      spread: 0.45,
    })
  }
  return spec
}
