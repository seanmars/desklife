import { PerspectiveCamera, Vector3 } from 'three'
import { describe, expect, it } from 'vitest'

import { CAMERA_FOV, fitCameraDistance, placeCamera } from '../camera'
import { MAIN_ISLAND } from '../islands'
import { type IsletLayoutOptions, layoutIslets } from '../isletLayout'
import { createRng } from '../random'

function layoutFor(width: number): ReturnType<typeof layoutIslets> {
  const options: IsletLayoutOptions = {
    rng: createRng(7),
    bounds: { minX: -1000, maxX: 1000, minZ: -1000, maxZ: 0 },
    isVisible: (x, z) => Math.abs(x) < width / 2 && z > -400,
    radiusAt: () => 8,
    exclusion: { x: 0, z: -200, radius: 100 },
    extentFactor: 2.5,
    areaPerIslet: 9000,
    maxIslets: 40,
  }
  return layoutIslets(options)
}

describe('layoutIslets', () => {
  it('places more islets on a wider screen', () => {
    expect(layoutFor(1200).length).toBeGreaterThan(layoutFor(500).length)
  })

  it('keeps islets visible, away from the main island, and apart', () => {
    const islets = layoutFor(1200)
    expect(islets.length).toBeGreaterThan(0)
    for (const islet of islets) {
      expect(Math.abs(islet.x)).toBeLessThan(600)
      expect(islet.z).toBeGreaterThan(-400)
      expect(Math.hypot(islet.x, islet.z + 200)).toBeGreaterThanOrEqual(100 + islet.radius * 2.5)
    }
    islets.forEach((a, i) =>
      islets.slice(i + 1).forEach((b) => {
        expect(Math.hypot(a.x - b.x, a.z - b.z)).toBeGreaterThanOrEqual((a.radius + b.radius) * 2.5)
      }),
    )
  })
})

describe('camera framing', () => {
  it.each([16 / 9, 21 / 9, 9 / 16])('keeps the main island on screen at aspect %d', (aspect) => {
    const camera = new PerspectiveCamera(CAMERA_FOV, aspect, 1, 25000)
    placeCamera(camera, new Vector3(), fitCameraDistance(MAIN_ISLAND.radius, aspect))
    for (let i = 0; i < 16; i++) {
      const angle = (i / 16) * Math.PI * 2
      const rim = new Vector3(
        Math.cos(angle) * MAIN_ISLAND.radius,
        0,
        Math.sin(angle) * MAIN_ISLAND.radius,
      ).project(camera)
      expect(Math.abs(rim.x)).toBeLessThan(1)
      expect(Math.abs(rim.y)).toBeLessThan(1)
    }
  })
})
