import type { IsletPlacement } from './isletLayout'
import { randomRange, type Rng } from './random'
import type { IslandSpec } from './terrain'

export const MAIN_ISLAND: IslandSpec = {
  x: 0,
  z: 0,
  radius: 70,
  hillHeight: 5,
  mountainHeight: 44,
  peakOffsetX: 10,
  peakOffsetZ: -14,
  shelfWidth: 0.3,
}

export const ISLET_MAX_SHELF = 0.9

export function createIsletSpec(placement: IsletPlacement, rng: Rng): IslandSpec {
  const { x, z } = placement
  const roll = rng()
  const isSandbar = roll < 0.2
  const hasPeak = !isSandbar && placement.radius > 8 && roll > 0.6
  const radius = isSandbar ? placement.radius * 0.45 : placement.radius
  return {
    x,
    z,
    radius,
    hillHeight: isSandbar ? 0 : randomRange(rng, 0.3, radius > 10 ? 4 : 2),
    mountainHeight: hasPeak ? randomRange(rng, 8, 18) : 0,
    peakOffsetX: randomRange(rng, -0.2, 0.2) * radius,
    peakOffsetZ: randomRange(rng, -0.2, 0.2) * radius,
    shelfWidth: isSandbar ? ISLET_MAX_SHELF : randomRange(rng, 0.45, ISLET_MAX_SHELF),
  }
}
