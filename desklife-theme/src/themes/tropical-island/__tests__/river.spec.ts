import { describe, expect, it } from 'vitest'

import { MAIN_ISLAND } from '../islands'
import { createTerrainNoise } from '../noise'
import { createRng } from '../random'
import { carveChannel, createRiverSample, sampleRiver } from '../river'
import { rockChance } from '../rocks'
import { createHeightField, islandHeight, traceRivers } from '../terrain'

const noise = createTerrainNoise(createRng(1))
const rivers = traceRivers([MAIN_ISLAND], noise)
const river = rivers[0]!
const heightAt = createHeightField([MAIN_ISLAND], noise, rivers)

describe('river course', () => {
  it('traces one river for the main island', () => {
    expect(rivers).toHaveLength(1)
    expect(river.nodes.length).toBeGreaterThan(20)
  })

  it('never flows uphill', () => {
    const rises = river.nodes.filter(
      (node, index) => index > 0 && node.surface > river.nodes[index - 1]!.surface,
    )
    expect(rises).toHaveLength(0)
  })

  it('starts on the mountain and ends at the shore', () => {
    expect(river.nodes[0]!.surface).toBeGreaterThan(8)
    expect(river.nodes[river.nodes.length - 1]!.surface).toBeLessThan(0.5)
  })

  it('has a foaming waterfall', () => {
    expect(Math.max(...river.nodes.map((node) => node.foam))).toBeGreaterThan(0.9)
  })

  it('keeps the water surface above the carved river floor', () => {
    const buried = river.nodes.filter((node) => heightAt(node.x, node.z) >= node.surface)
    expect(buried).toHaveLength(0)
  })

  it('only lowers the terrain', () => {
    const raised = river.nodes.filter(
      (node) => heightAt(node.x, node.z) > islandHeight(MAIN_ISLAND, noise, node.x, node.z),
    )
    expect(raised).toHaveLength(0)
  })
})

describe('sampleRiver', () => {
  it('finds the channel at a river node and nothing far away', () => {
    const middle = river.nodes[Math.floor(river.nodes.length / 2)]!
    const sample = createRiverSample()
    expect(sampleRiver(river, middle.x, middle.z, sample)).toBe(true)
    expect(sample.distance).toBeCloseTo(0, 5)
    expect(sampleRiver(river, middle.x + 500, middle.z, sample)).toBe(false)
  })
})

describe('carveChannel', () => {
  it('cuts to the floor at the centre and leaves the ground past the bank', () => {
    const sample = createRiverSample()
    Object.assign(sample, { distance: 0, surface: 5, halfWidth: 1.5 })
    expect(carveChannel(8, sample)).toBeLessThan(5)
    sample.distance = 10
    expect(carveChannel(8, sample)).toBe(8)
  })
})

describe('rockChance', () => {
  it('puts no rocks in deep water', () => {
    expect(rockChance(-5, 0, false)).toBe(0)
  })

  it('favours river banks and steep slopes over open ground', () => {
    const open = rockChance(10, 0.1, false)
    expect(rockChance(10, 0.1, true)).toBeGreaterThan(open)
    expect(rockChance(10, 0.6, false)).toBeGreaterThan(open)
  })
})
