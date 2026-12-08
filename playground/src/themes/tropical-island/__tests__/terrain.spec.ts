import { describe, expect, it } from 'vitest'

import { classifyBiome } from '../biome'
import { MAIN_ISLAND } from '../islands'
import { createTerrainNoise } from '../noise'
import { createRng } from '../random'
import { createHeightField, islandExtent, SEABED_DEPTH } from '../terrain'
import { chooseVegetation } from '../vegetation'

const noise = createTerrainNoise(createRng(1))
const heightAt = createHeightField([MAIN_ISLAND], noise)

function heightsAlongRay(angle: number): number[] {
  const steps = 400
  const extent = islandExtent(MAIN_ISLAND)
  return Array.from({ length: steps }, (_, i) => {
    const distance = (i / steps) * extent
    return heightAt(Math.cos(angle) * distance, Math.sin(angle) * distance)
  })
}

describe('main island terrain', () => {
  it('rises to a mountain near the peak', () => {
    const peak = heightAt(MAIN_ISLAND.peakOffsetX, MAIN_ISLAND.peakOffsetZ)
    expect(peak).toBeGreaterThan(25)
  })

  it('is open ocean beyond its extent', () => {
    expect(heightAt(islandExtent(MAIN_ISLAND) + 1, 0)).toBe(SEABED_DEPTH)
  })

  it.each([0, Math.PI / 2, Math.PI, Math.PI * 1.5])(
    'has a beach and a shallow reef along the ray at angle %d',
    (angle) => {
      const heights = heightsAlongRay(angle)
      expect(heights.some((h) => h > 0.3 && h < 1.8)).toBe(true)
      expect(heights.some((h) => h < -0.5 && h > -1.5)).toBe(true)
      expect(heights[heights.length - 1]).toBeLessThan(-10)
    },
  )

  it('is deterministic for the same seed', () => {
    const again = createHeightField([MAIN_ISLAND], createTerrainNoise(createRng(1)))
    expect(again(12.3, -45.6)).toBe(heightAt(12.3, -45.6))
  })
})

describe('classifyBiome', () => {
  it.each([
    [-3, 0, 0, 'seabed'],
    [0.3, 0, 0, 'wetSand'],
    [1.2, 0, 0, 'sand'],
    [3, 0.1, 0, 'grass'],
    [12, 0.1, 0, 'rainforest'],
    [12, 0.7, 0, 'rock'],
    [40, 0.2, 0, 'peak'],
  ] as const)('height %d slope %d is %s', (height, slope, moisture, biome) => {
    expect(classifyBiome(height, slope, moisture)).toBe(biome)
  })
})

describe('chooseVegetation', () => {
  it('grows nothing in water or on cliffs', () => {
    expect(chooseVegetation(0.2, 0, 0, 0)).toBeNull()
    expect(chooseVegetation(10, 0.8, 0, 0)).toBeNull()
  })

  it('grows palms on the beach and trees in the rainforest', () => {
    expect(chooseVegetation(1.5, 0.1, 0, 0.05)).toBe('palm')
    expect(chooseVegetation(12, 0.2, 0, 0.3)).toBe('tree')
  })
})
