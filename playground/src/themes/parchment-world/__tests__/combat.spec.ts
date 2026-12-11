import { describe, expect, it } from 'vitest'

import { createBandits } from '../agents'
import { startBattle, updateBattles } from '../combat'
import { createSimulation } from '../simulation'
import { createGuards } from '../units'
import { generateWorld } from '../worldgen'

describe('combat', () => {
  it('lets a unit that flees leave the battle for good', () => {
    const sim = createSimulation(generateWorld('amber'))
    const ctx = sim.context
    const home = ctx.world.places[0]!
    const weak = createBandits(ctx, home)
    const strong = createBandits(ctx, home)
    const guards = createGuards(ctx, home)
    for (const e of [weak, strong, guards]) ctx.add(e)
    // weak 的生命值低於 30%,會逃跑.strong 留下來,所以戰鬥繼續.
    weak.hp = weak.maxHp * 0.25
    strong.hp = strong.maxHp = 1000
    const battle = startBattle(ctx, [guards], [weak, strong], 'A test skirmish broke out')!

    for (let i = 0; i < 200 && weak.battleId !== null; i++) updateBattles(ctx, 0.1)
    expect(weak.state).toBe('flee')
    const fled = { hp: weak.hp, x: weak.x, y: weak.y }

    for (let i = 0; i < 50; i++) updateBattles(ctx, 0.1)
    expect(ctx.state.battles).toContain(battle)
    expect([...battle.sideA, ...battle.sideB]).not.toContain(weak.id)
    expect(weak.battleId).toBeNull()
    expect(weak.state).toBe('flee')
    expect({ hp: weak.hp, x: weak.x, y: weak.y }).toEqual(fled)
  })
})
