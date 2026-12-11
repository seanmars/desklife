import { describe, expect, it } from 'vitest'

import { DAYS_PER_SEASON, dayOf, formatClock, MINUTES_PER_DAY } from '../clock'
import { deserializeState, serializeState } from '../persistence'
import { createSimulation } from '../simulation'
import { EVENT_NAMES, triggerEvent } from '../events'
import { SPECIES_LIST } from '../species'
import { isTradePlace } from '../types'
import { generateWorld } from '../worldgen'

const world = generateWorld('amber')

function run(minutes: number, seed = 'amber') {
  const sim = createSimulation(seed === 'amber' ? world : generateWorld(seed))
  sim.step(minutes)
  return sim
}

/** 給國庫一大筆錢,讓世界在測試時間內長出聚落與商隊. */
function runSettled(minutes: number) {
  const sim = createSimulation(world)
  sim.state.growth.coin = 5000
  sim.step(minutes)
  return sim
}

describe('simulation', () => {
  it('starts with one village, one party and wild animals', () => {
    const sim = createSimulation(world)
    const kinds = new Set(sim.state.entities.map((e) => e.kind))
    expect([...kinds].sort()).toEqual(['animal', 'party'])
    expect(sim.world.places.filter((p) => isTradePlace(p.kind)).map((p) => p.kind)).toEqual([
      'village',
    ])
    expect(sim.world.roads).toEqual([])
  })

  it.each(['amber', 'basalt', 'cinder', 'dune'])(
    'starts the calendar on day 1 at 07:00 for seed %s',
    (seed) => {
      const { state } = createSimulation(generateWorld(seed))
      expect(dayOf(state.time - state.epoch)).toBe(1)
      expect(formatClock(state.time)).toBe('07:00')
      // epoch 是整數個季節,所以扣掉它不會改變時刻與季節的對應.
      expect(state.epoch % (DAYS_PER_SEASON * MINUTES_PER_DAY)).toBe(0)
    },
  )

  it('is deterministic for the same seed and time step', () => {
    const a = run(1440)
    const b = run(1440)
    expect(serializeState(a.state, 0)).toBe(serializeState(b.state, 0))
  })

  it('schedules the periodic pulse 15 to 45 minutes apart', () => {
    const sim = createSimulation(world)
    const gaps: number[] = []
    let last = sim.state.nextPulse
    expect(last - sim.state.time).toBeGreaterThanOrEqual(15)
    expect(last - sim.state.time).toBeLessThanOrEqual(45)
    for (let i = 0; i < 1440; i++) {
      sim.step(1)
      if (sim.state.nextPulse === last) continue
      gaps.push(sim.state.nextPulse - sim.state.time)
      last = sim.state.nextPulse
    }
    expect(gaps.length).toBeGreaterThan(1440 / 45 - 1)
    for (const gap of gaps) {
      expect(gap).toBeGreaterThanOrEqual(15)
      expect(gap).toBeLessThanOrEqual(45)
    }
    expect(new Set(gaps).size).toBeGreaterThan(1)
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
    const sim = runSettled(1440 * 25)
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
      deserializeState(JSON.stringify({ format: 'parchment-world', state: { version: 1 } })),
    ).toThrow('Unsupported save version: 1')
  })

  it('rejects saves that would break the running simulation', () => {
    const broken = (change: (state: Record<string, unknown>) => void) => {
      const file = JSON.parse(serializeState(createSimulation(world).state))
      change(file.state)
      return JSON.stringify(file)
    }
    expect(() => deserializeState(broken((state) => delete state.weather))).toThrow(
      'Save file is missing the weather state',
    )
    expect(() => deserializeState(broken((state) => delete state.stats))).toThrow(
      'Save file is missing the stats',
    )
    expect(() => deserializeState(broken((state) => (state.width = 1e6)))).toThrow(
      'Save file has an invalid world size',
    )
  })
})
