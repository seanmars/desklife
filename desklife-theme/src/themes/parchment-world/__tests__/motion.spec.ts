import { describe, expect, it } from 'vitest'

import { isAfloat, moveAlong } from '../movement'
import { chaikin, smoothRoute } from '../routeSmoothing'
import { createSimulation } from '../simulation'
import type { Entity } from '../simTypes'
import { biomeAt, isWater } from '../types'
import { generateWorld } from '../worldgen'

function unit(): Entity {
  return {
    id: 1,
    kind: 'party',
    name: 'Test',
    x: 0,
    y: 0,
    path: [{ x: 10, y: 0 }],
    facing: 1,
    hp: 10,
    maxHp: 10,
    state: 'travel',
    timer: 0,
    battleId: null,
    moving: false,
    members: 3,
    level: 1,
    xp: 0,
    gold: 0,
    goal: null,
    mountId: null,
    repathAt: 0,
  }
}

describe('route smoothing', () => {
  const grid = {
    width: 20,
    height: 20,
    cost: (cell: number) => (cell % 20 === 10 && cell < 300 ? Infinity : 1),
  }

  it('pulls a zigzag grid path into fewer, passable points', () => {
    const cells = [0, 21, 2, 23, 4, 25, 6, 27, 8].map((c) => c + 100)
    const route = smoothRoute(grid, { x: 0.5, y: 5.5 }, cells, { x: 8.5, y: 5.5 })
    const raw = cells.length
    const corners = route.filter(
      (p, i) => i > 0 && i < route.length - 1 && Math.abs(p.y - 5.5) > 0.6,
    )
    expect(corners.length).toBe(0)
    expect(route.length).toBeLessThanOrEqual(raw)
    expect(route[route.length - 1]).toEqual({ x: 8.5, y: 5.5 })
  })

  it('never routes through blocked cells', () => {
    const around = [
      5, 6, 7, 8, 9, 29, 49, 69, 89, 109, 129, 149, 169, 189, 209, 229, 249, 269, 289, 309, 330,
      331, 312, 293, 274, 255, 236, 217, 198, 179,
    ]
    const route = smoothRoute(grid, { x: 5.5, y: 0.5 }, around, { x: 19.5, y: 8.5 })
    for (const p of route)
      expect(grid.cost(Math.floor(p.y) * 20 + Math.floor(p.x))).not.toBe(Infinity)
  })

  it('keeps the end points when cutting corners', () => {
    const curve = chaikin(
      [
        { x: 0, y: 0 },
        { x: 4, y: 0 },
        { x: 4, y: 4 },
      ],
      2,
    )
    expect(curve[0]).toEqual({ x: 0, y: 0 })
    expect(curve[curve.length - 1]).toEqual({ x: 4, y: 4 })
    expect(curve.length).toBeGreaterThan(3)
  })
})

describe('movement', () => {
  it('accelerates from rest and slows down before arriving', () => {
    const e = unit()
    const steps: number[] = []
    for (let i = 0; i < 400 && e.path.length; i++) {
      const before = e.x
      moveAlong(e, 3, 2)
      steps.push(e.x - before)
    }
    expect(steps[0]!).toBeLessThan(steps[10]!)
    expect(steps[steps.length - 1]!).toBeLessThan(steps[10]!)
    expect(e.x).toBeCloseTo(10)
  })

  it('moves every unit continuously, without teleporting', () => {
    const sim = createSimulation(generateWorld('amber'))
    let previous = new Map(sim.state.entities.map((e) => [e.id, { x: e.x, y: e.y }]))
    let worst = 0
    for (let i = 0; i < 12 * 24 * 3; i++) {
      sim.step(5)
      for (const e of sim.state.entities) {
        const before = previous.get(e.id)
        if (before) worst = Math.max(worst, Math.hypot(e.x - before.x, e.y - before.y))
      }
      previous = new Map(sim.state.entities.map((e) => [e.id, { x: e.x, y: e.y }]))
    }
    // 最快的龍每小時 9 格,5 分鐘最多 0.75 格.
    expect(worst).toBeLessThan(0.8)
  })

  it.each(['amber', 'cinder', 'dune'])(
    'keeps boats on the water for seed %s',
    (seed) => {
      const world = generateWorld(seed)
      const sim = createSimulation(world)
      // 開局沒有港口.給國庫一筆錢,讓港口,漁船與商船在測試時間內出現.
      sim.state.growth.coin = 20000
      let checked = 0
      for (let i = 0; i < 4 * 24 * 60; i++) {
        sim.step(15)
        for (const e of sim.state.entities) {
          if (!isAfloat(e)) continue
          checked++
          // 路徑平滑以 0.05 格為間隔檢查,所以允許船擦過陸地格子的角落 0.1 格.
          const afloat = [
            [0, 0],
            [0.1, 0],
            [-0.1, 0],
            [0, 0.1],
            [0, -0.1],
          ].some(([dx, dy]) => isWater(biomeAt(world, e.x + dx!, e.y + dy!)))
          expect(afloat).toBe(true)
        }
      }
      expect(checked).toBeGreaterThan(0)
    },
    60_000,
  )
})
