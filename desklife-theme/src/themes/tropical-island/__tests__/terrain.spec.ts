import { describe, expect, it } from 'vitest'

import { blendBiomes, createBiomeWeights } from '../biome'
import { MAIN_ISLAND } from '../islands'
import { createTerrainNoise } from '../noise'
import { createRng } from '../random'
import {
  createHeightField,
  createShoreField,
  islandExtent,
  SEABED_DEPTH,
  type ShoreSample,
} from '../terrain'
import { bushChance, type Habitat, palmChance } from '../vegetation'

const noise = createTerrainNoise(createRng(1))
const heightAt = createHeightField([MAIN_ISLAND], noise)
const shoreAt = createShoreField([MAIN_ISLAND], noise)
const RAY_STEPS = 400

function pointsAlongRay(angle: number): { x: number; z: number }[] {
  const extent = islandExtent(MAIN_ISLAND)
  return Array.from({ length: RAY_STEPS }, (_, i) => {
    const distance = (i / RAY_STEPS) * extent
    return { x: Math.cos(angle) * distance, z: Math.sin(angle) * distance }
  })
}

function shoreSample(x: number, z: number): ShoreSample {
  return shoreAt(x, z, { distance: 0, reefDistance: 0 })
}

describe('main island terrain', () => {
  it('rises to a mountain near the peak', () => {
    const peak = MAIN_ISLAND.peaks[0]!
    expect(heightAt(peak.offsetX, peak.offsetZ)).toBeGreaterThan(25)
  })

  it('is open ocean beyond its extent', () => {
    expect(heightAt(islandExtent(MAIN_ISLAND) + 1, 0)).toBe(SEABED_DEPTH)
  })

  it.each([0, Math.PI / 2, Math.PI, Math.PI * 1.5])(
    'has a shore, a shallow lagoon, and a drop-off along the ray at angle %d',
    (angle) => {
      const heights = pointsAlongRay(angle).map((point) => heightAt(point.x, point.z))
      expect(heights.some((h) => h > 0.3 && h < 1.8)).toBe(true)
      expect(heights.some((h) => h < -0.5 && h > -1.8)).toBe(true)
      expect(heights[heights.length - 1]).toBeLessThan(-10)
    },
  )

  it('is deterministic for the same seed', () => {
    const again = createHeightField([MAIN_ISLAND], createTerrainNoise(createRng(1)))
    expect(again(12.3, -45.6)).toBe(heightAt(12.3, -45.6))
  })
})

describe('shore field', () => {
  it('is negative on land and has no reef in open ocean', () => {
    expect(shoreSample(0, 0).distance).toBeLessThan(0)
    const open = shoreSample(islandExtent(MAIN_ISLAND) + 1, 0)
    expect(open.distance).toBe(Infinity)
    expect(open.reefDistance).toBe(0)
  })

  it('crosses zero where the land meets the water', () => {
    const points = pointsAlongRay(0)
    const land = points.filter((point) => heightAt(point.x, point.z) > 0.05)
    const water = points.filter((point) => heightAt(point.x, point.z) < -0.05)
    expect(land.every((point) => shoreSample(point.x, point.z).distance < 0)).toBe(true)
    expect(water.every((point) => shoreSample(point.x, point.z).distance > 0)).toBe(true)
  })

  it('places the lagoon inside the reef distance', () => {
    const lagoon = pointsAlongRay(0).find((point) => {
      const height = heightAt(point.x, point.z)
      return height < -0.5 && height > -1.8
    })!
    const sample = shoreSample(lagoon.x, lagoon.z)
    expect(sample.distance).toBeGreaterThan(0)
    expect(sample.distance).toBeLessThan(sample.reefDistance)
  })
})

describe('blendBiomes', () => {
  const weights = createBiomeWeights()

  it('keeps the beach as sand', () => {
    blendBiomes(1.2, 0, 0, weights)
    expect(weights.drySand).toBe(1)
    expect(weights.lowland).toBe(0)
  })

  it('turns the lowland green and the slopes into highland grass', () => {
    expect(blendBiomes(4, 0.1, 0, weights).lowland).toBe(1)
    expect(weights.highland).toBe(0)
    expect(blendBiomes(20, 0.1, 0, weights).highland).toBe(1)
  })

  it('covers steep mountain slopes with grass, not rock', () => {
    blendBiomes(30, 0.8, 0, weights)
    expect(weights.steepGrass).toBe(1)
    expect(weights.coastalRock).toBe(0)
  })

  it('exposes rock only on low coastal cliffs', () => {
    blendBiomes(2, 0.8, 0, weights)
    expect(weights.coastalRock).toBe(1)
    expect(weights.steepGrass).toBe(0)
  })

  it('never marks the waterline as cliff', () => {
    blendBiomes(0.1, 0.9, 0, weights)
    expect(weights.coastalRock).toBe(0)
    expect(weights.steepGrass).toBe(0)
  })
})

describe('vegetation habitat', () => {
  const coastalGrove: Habitat = { height: 2, slope: 0.1, grove: 0.9, riverDistance: Infinity }

  it('grows nothing on the beach or in water', () => {
    const beach = { ...coastalGrove, height: 1 }
    expect(palmChance(beach)).toBe(0)
    expect(bushChance(beach)).toBe(0)
  })

  it('grows palms in coastal groves and almost none between groves', () => {
    const clearing = { ...coastalGrove, grove: 0.2 }
    expect(palmChance(coastalGrove)).toBeGreaterThan(0.1)
    expect(palmChance(clearing)).toBeLessThan(palmChance(coastalGrove) * 0.1)
  })

  it('thins palms inland and stops them on the mountain', () => {
    const inland = { ...coastalGrove, height: 8 }
    const mountain = { ...coastalGrove, height: 30 }
    expect(palmChance(inland)).toBeLessThan(palmChance(coastalGrove) * 0.3)
    expect(palmChance(mountain)).toBe(0)
  })

  it('grows more palms and shrubs along the river', () => {
    const inland = { ...coastalGrove, height: 6 }
    const riverside = { ...inland, riverDistance: 1.5 }
    expect(palmChance(riverside)).toBeGreaterThan(palmChance(inland))
    expect(bushChance(riverside)).toBeGreaterThan(bushChance(inland))
  })

  it('keeps palms off steep slopes', () => {
    expect(palmChance({ ...coastalGrove, slope: 0.5 })).toBe(0)
  })
})
