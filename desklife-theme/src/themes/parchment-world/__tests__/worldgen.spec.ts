import { describe, expect, it } from 'vitest'

import { biomeAt, isTradePlace, isWater } from '../types'
import { generateWorld } from '../worldgen'

describe('generateWorld', () => {
  it('produces the same world for the same seed', () => {
    const a = generateWorld('amber')
    const b = generateWorld('amber')
    expect(a.name).toBe(b.name)
    expect(Array.from(a.biome)).toEqual(Array.from(b.biome))
    expect(a.places).toEqual(b.places)
    expect(a.roads.length).toBe(b.roads.length)
  })

  it('produces different worlds for different seeds', () => {
    const a = generateWorld('amber')
    const b = generateWorld('basalt')
    expect(Array.from(a.biome)).not.toEqual(Array.from(b.biome))
  })

  it.each(['amber', 'basalt', 'cinder', 'dune', 'ember', 'fjord'])(
    'builds a playable world for seed %s',
    (seed) => {
      const world = generateWorld(seed)
      expect(world.summary.landShare).toBeGreaterThan(0.3)
      expect(world.summary.landShare).toBeLessThan(0.65)

      const trade = world.places.filter((p) => isTradePlace(p.kind))
      expect(trade.length).toBeGreaterThanOrEqual(6)
      expect(trade.filter((p) => p.kind === 'castle').length).toBeGreaterThanOrEqual(1)
      for (const place of world.places) {
        expect(isWater(biomeAt(world, place.x, place.y))).toBe(false)
      }

      for (const road of world.roads) {
        for (const point of road.points)
          expect(isWater(biomeAt(world, point.x, point.y))).toBe(false)
      }
      for (const river of world.rivers) {
        const mouth = river.points[river.points.length - 1]!
        const flowsOut =
          isWater(biomeAt(world, mouth.x, mouth.y)) ||
          world.river[Math.floor(mouth.y) * world.width + Math.floor(mouth.x)] === 1
        expect(flowsOut).toBe(true)
      }

      const herbivores = ['deer', 'horse', 'sheep', 'boar'].reduce(
        (sum, s) => sum + (world.capacity[s] ?? 0),
        0,
      )
      expect(herbivores).toBeGreaterThan(0)
      expect(world.labels.length).toBeGreaterThan(0)
      expect(world.decor.length).toBeGreaterThan(100)
    },
  )
})
