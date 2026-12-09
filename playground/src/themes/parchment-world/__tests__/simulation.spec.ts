import { describe, expect, it } from 'vitest'

import { deserializeState, serializeState } from '../persistence'
import { createSimulation } from '../simulation'
import { EVENT_NAMES, triggerEvent } from '../events'
import { SPECIES_LIST } from '../species'
import { generateWorld } from '../worldgen'

const world = generateWorld('amber')

function run(minutes: number, seed = 'amber') {
  const sim = createSimulation(seed === 'amber' ? world : generateWorld(seed))
  sim.step(minutes)
  return sim
}

describe('simulation', () => {
  it('populates the world with caravans, parties and animals', () => {
    const sim = createSimulation(world)
    const kinds = new Set(sim.state.entities.map((e) => e.kind))
    expect(kinds.has('caravan')).toBe(true)
    expect(kinds.has('party')).toBe(true)
    expect(kinds.has('animal')).toBe(true)
  })

  it('is deterministic for the same seed and time step', () => {
    const a = run(1440)
    const b = run(1440)
    expect(serializeState(a.state, 0)).toBe(serializeState(b.state, 0))
  })

  it('keeps animal populations within the carrying capacity over ten days', () => {
    const sim = run(1440 * 10)
    for (const species of SPECIES_LIST) {
      const wild = sim.state.entities.filter(
        (e) => e.kind === 'animal' && e.species === species && e.ownerId === null,
      )
      const cap = world.capacity[species] ?? 0
      expect(wild.length).toBeLessThanOrEqual(cap + 2)
    }
    expect(sim.state.entities.length).toBeLessThan(400)
  })

  it('produces trade, battles and chronicle entries over time', () => {
    const sim = run(1440 * 6)
    expect(sim.state.stats.trades).toBeGreaterThan(0)
    expect(sim.state.log.length).toBeGreaterThan(5)
    for (const e of sim.state.entities) {
      expect(Number.isFinite(e.x) && Number.isFinite(e.y)).toBe(true)
      expect(e.x).toBeGreaterThan(-10)
      expect(e.x).toBeLessThan(world.width + 10)
    }
  })

  it('continues identically after a save and load round trip', () => {
    const original = run(720)
    const restored = createSimulation(world, deserializeState(serializeState(original.state)))
    original.step(720)
    restored.step(720)
    expect(serializeState(restored.state, 0)).toBe(serializeState(original.state, 0))
  })

  it.each(EVENT_NAMES)('runs the %s event without errors', (name) => {
    const sim = createSimulation(generateWorld('cinder'))
    triggerEvent(sim.context, name)
    sim.step(1440)
    expect(sim.state.entities.length).toBeGreaterThan(0)
  })

  it.each(['basalt', 'dune', 'ember', 'fjord'])('runs a long simulation for seed %s', (seed) => {
    const sim = run(1440 * 8, seed)
    expect(sim.state.time).toBeGreaterThan(1440 * 8)
  })
})

describe('persistence', () => {
  it('rejects files that are not saves', () => {
    expect(() => deserializeState('{"hello":1}')).toThrow('Not a Parchment World save file')
    expect(() =>
      deserializeState(JSON.stringify({ format: 'parchment-world', state: { version: 2 } })),
    ).toThrow('Unsupported save version: 2')
  })
})
