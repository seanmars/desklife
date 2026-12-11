import { describe, expect, it } from 'vitest'

import { growthSummary } from '../growth'
import { deserializeState, serializeState } from '../persistence'
import { createSimulation } from '../simulation'
import { biomeAt, isTown, isTradePlace, isWater } from '../types'
import { generateWorld } from '../worldgen'

const DAY = 1440
const world = generateWorld('amber')

/** 給國庫一大筆錢,讓工程在測試時間內完成. */
function richSimulation(days: number) {
  const sim = createSimulation(world)
  sim.state.growth.coin = 5000
  sim.step(DAY * days)
  return sim
}

describe('growth', () => {
  it('starts as a single village on the site of the planned capital', () => {
    const sim = createSimulation(world)
    const capital = world.places.find((p) => p.kind === 'castle')!
    const towns = sim.world.places.filter((p) => isTown(p.kind))
    expect(towns).toHaveLength(1)
    expect(towns[0]).toMatchObject({ name: capital.name, x: capital.x, y: capital.y })
    expect(sim.world.road.reduce((sum, v) => sum + v, 0)).toBe(0)
    expect(growthSummary(sim.context)).toMatchObject({ title: 'Hamlet', holdings: '1 village' })
  })

  it('collects coin for the treasury over time', () => {
    const sim = createSimulation(world)
    sim.step(DAY * 3)
    expect(sim.state.growth.earned).toBeGreaterThan(0)
  })

  it('grows farms, industry and new settlements from the first village', () => {
    const sim = richSimulation(30)
    const growth = sim.state.growth
    const kinds = new Set(sim.world.places.map((p) => p.kind))
    expect(kinds.has('farm')).toBe(true)
    expect(kinds.has('lumber')).toBe(true)
    expect(sim.world.places.filter((p) => isTown(p.kind)).length).toBeGreaterThan(1)
    expect(growth.level).toBeGreaterThan(0)
    expect(growth.revision).toBeGreaterThan(0)
    expect(sim.state.places.length).toBe(sim.world.places.length)
    sim.world.places.forEach((place, index) => {
      expect(place.id).toBe(index)
      expect(isWater(biomeAt(sim.world, place.x, place.y))).toBe(false)
    })

    expect(growth.roads.length).toBeGreaterThan(0)
    for (const road of growth.roads) {
      for (const p of road.points) {
        expect(isWater(biomeAt(sim.world, p.x, p.y))).toBe(false)
        expect(sim.world.road[Math.floor(p.y) * sim.world.width + Math.floor(p.x)]).toBe(1)
      }
    }
  })

  it('gives every new settlement a unique name', () => {
    const sim = richSimulation(30)
    const names = sim.world.places.filter((p) => isTradePlace(p.kind)).map((p) => p.name)
    expect(new Set(names).size).toBe(names.length)
  })

  it('does not modify the world it was created from', () => {
    const places = JSON.stringify(world.places)
    const roads = world.roads.length
    const roadCells = world.road.reduce((sum, v) => sum + v, 0)
    const decor = world.decor.length
    richSimulation(20)
    expect(JSON.stringify(world.places)).toBe(places)
    expect(world.roads.length).toBe(roads)
    expect(world.road.reduce((sum, v) => sum + v, 0)).toBe(roadCells)
    expect(world.decor.length).toBe(decor)
  })

  it('continues identically after a save and load round trip with works under way', () => {
    const original = richSimulation(15)
    expect(original.state.growth.revision).toBeGreaterThan(0)
    const restored = createSimulation(world, deserializeState(serializeState(original.state)))
    expect(restored.world.places).toEqual(original.world.places)
    expect(Array.from(restored.world.road)).toEqual(Array.from(original.world.road))
    original.step(DAY * 8)
    restored.step(DAY * 8)
    expect(serializeState(restored.state, 0)).toBe(serializeState(original.state, 0))
  })

  it('sends out work crews and trade once the realm has grown', () => {
    const sim = createSimulation(world)
    sim.state.growth.coin = 5000
    const seen = new Set<string>()
    for (let day = 0; day < 30; day++) {
      sim.step(DAY)
      for (const e of sim.state.entities) seen.add(e.kind)
    }
    expect(seen.has('crew')).toBe(true)
    expect(seen.has('caravan')).toBe(true)
  })
})
