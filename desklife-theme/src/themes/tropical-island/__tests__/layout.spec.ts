import { PerspectiveCamera, Vector3 } from 'three'
import { describe, expect, it } from 'vitest'

import { CAMERA_FOV, fitCameraDistance, placeCamera } from '../camera'
import { createIsletSpec, MAIN_ISLAND } from '../islands'
import { type IsletLayoutOptions, layoutIslets } from '../isletLayout'
import { createRng } from '../random'
import { islandClearance, islandShallowExtent } from '../terrain'

const FOOTPRINT = 20
const BLOCKED = { x: 0, z: -200, radius: 100 }

function layoutFor(width: number): ReturnType<typeof layoutIslets> {
  const options: IsletLayoutOptions = {
    rng: createRng(7),
    bounds: { minX: -1000, maxX: 1000, minZ: -1000, maxZ: 0 },
    isVisible: (x, z) => Math.abs(x) < width / 2 && z > -400,
    isFree: (x, z, radius) => Math.hypot(x - BLOCKED.x, z - BLOCKED.z) >= BLOCKED.radius + radius,
    footprintRadius: () => FOOTPRINT,
    areaPerIslet: 9000,
    maxIslets: 40,
  }
  return layoutIslets(options)
}

describe('layoutIslets', () => {
  it('places more islets on a wider screen', () => {
    expect(layoutFor(1200).length).toBeGreaterThan(layoutFor(500).length)
  })

  it('keeps islets visible, away from the blocked area, and apart', () => {
    const islets = layoutFor(1200)
    expect(islets.length).toBeGreaterThan(0)
    for (const islet of islets) {
      expect(Math.abs(islet.x)).toBeLessThan(600)
      expect(islet.z).toBeGreaterThan(-400)
      expect(Math.hypot(islet.x - BLOCKED.x, islet.z - BLOCKED.z)).toBeGreaterThanOrEqual(
        BLOCKED.radius + FOOTPRINT,
      )
    }
    islets.forEach((a, i) =>
      islets.slice(i + 1).forEach((b) => {
        expect(Math.hypot(a.x - b.x, a.z - b.z)).toBeGreaterThanOrEqual(a.radius + b.radius)
      }),
    )
  })
})

describe('createIsletSpec', () => {
  it('keeps the islet shallows inside its footprint', () => {
    const rng = createRng(3)
    for (let i = 0; i < 20; i++) {
      const spec = createIsletSpec({ x: 0, z: 0, radius: FOOTPRINT }, rng)
      expect(islandShallowExtent(spec)).toBeLessThanOrEqual(FOOTPRINT + 1e-9)
    }
  })
})

describe('islandClearance', () => {
  it('is negative on the main island and positive far away', () => {
    expect(islandClearance(MAIN_ISLAND, 0, 0)).toBeLessThan(0)
    expect(islandClearance(MAIN_ISLAND, 1000, 0)).toBeGreaterThan(0)
  })
})

describe('camera framing', () => {
  it.each([16 / 9, 21 / 9, 9 / 16])('keeps the main island on screen at aspect %d', (aspect) => {
    const camera = new PerspectiveCamera(CAMERA_FOV, aspect, 1, 25000)
    placeCamera(camera, new Vector3(), fitCameraDistance(MAIN_ISLAND.radius, aspect))
    const reach = MAIN_ISLAND.radius * MAIN_ISLAND.elongation
    for (let i = 0; i < 16; i++) {
      const angle = (i / 16) * Math.PI * 2
      const rim = new Vector3(Math.cos(angle) * reach, 0, Math.sin(angle) * reach).project(camera)
      expect(Math.abs(rim.x)).toBeLessThan(1)
      expect(Math.abs(rim.y)).toBeLessThan(1)
    }
  })
})
