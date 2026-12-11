import { SPECIES } from './species'
import type { Animal, Battle, Entity, Party, SimContext } from './simTypes'
import { distance, moveToward } from './movement'
import { GOOD_VALUE, type Point } from './types'

/** 巡邏隊每名成員的生命值. */
export const HP_PER_GUARD = 10

export function hpPerMember(level: number): number {
  return 10 * (1 + 0.25 * (level - 1))
}

export function partyPower(ctx: SimContext, party: Party): number {
  let power = party.members * (1.2 + 0.4 * party.level)
  for (const e of ctx.state.entities) {
    if (e.kind === 'animal' && e.ownerId === party.id && SPECIES[e.species].tame === 'companion')
      power += 3
  }
  return power
}

export function entityPower(ctx: SimContext, e: Entity): number {
  switch (e.kind) {
    case 'party':
      return partyPower(ctx, e)
    case 'bandits':
      return e.members * 1.4
    case 'caravan':
      return 1.5
    case 'ship':
      return 4
    case 'animal':
      return SPECIES[e.species].power
    case 'dragon':
      return 26
    case 'serpent':
      return 14
    case 'crew':
      return 2
    case 'guards':
      return e.members * 1.6
    case 'fisher':
      return 1
  }
}

function isWildPredator(e: Entity): e is Animal {
  return e.kind === 'animal' && e.ownerId === null && SPECIES[e.species].predator
}

/** 兩個實體是否互相敵對.用來決定誰會加入戰鬥. */
export function hostile(a: Entity, b: Entity): boolean {
  return oneWay(a, b) || oneWay(b, a)
}

function oneWay(a: Entity, b: Entity): boolean {
  switch (a.kind) {
    case 'party':
      return (
        b.kind === 'bandits' || b.kind === 'dragon' || b.kind === 'serpent' || isWildPredator(b)
      )
    case 'bandits':
      return b.kind === 'caravan' || b.kind === 'party' || b.kind === 'crew' || b.kind === 'guards'
    case 'guards':
      return b.kind === 'bandits' || isWildPredator(b)
    case 'serpent':
      return b.kind === 'ship'
    case 'animal':
      return isWildPredator(a) && (b.kind === 'party' || b.kind === 'caravan')
    default:
      return false
  }
}

export function describe(ctx: SimContext, e: Entity): string {
  switch (e.kind) {
    case 'party':
      return e.name
    case 'bandits':
      return `the bandits of ${ctx.place(e.campId).name}`
    case 'caravan':
      return `the caravan from ${ctx.place(e.homeId).name}`
    case 'ship':
      return e.name
    case 'animal':
      return `a ${SPECIES[e.species].label}`
    case 'dragon':
    case 'serpent':
      return e.name
    case 'crew': {
      const what = { found: 'settlers', colony: 'colonists', road: 'road crew', upgrade: 'masons' }[
        e.job
      ]
      return `the ${what} from ${ctx.place(e.homeId).name}`
    }
    case 'guards':
      return `the patrol from ${ctx.place(e.homeId).name}`
    case 'fisher':
      return 'a fishing boat'
  }
}

function canJoin(ctx: SimContext, e: Entity): boolean {
  // 正在逃跑的單位不會被拉回戰鬥.
  if (e.battleId !== null || e.state === 'flee') return false
  if (e.kind === 'party')
    return e.hp > e.maxHp * 0.4 && e.state !== 'taming' && e.state !== 'exploring'
  if (e.kind === 'bandits') return true
  if (e.kind === 'guards') return e.hp > e.maxHp * 0.4
  if (e.kind === 'animal') return e.ownerId === null && e.species === 'wolf' && e.hunger > 0.5
  return false
}

export function startBattle(
  ctx: SimContext,
  sideA: Entity[],
  sideB: Entity[],
  text: string,
): Battle | null {
  const a = sideA.filter((e) => e.battleId === null)
  const b = sideB.filter((e) => e.battleId === null)
  if (!a.length || !b.length) return null
  const all = [...a, ...b]
  const battle: Battle = {
    id: ctx.nextId(),
    x: all.reduce((sum, e) => sum + e.x, 0) / all.length,
    y: all.reduce((sum, e) => sum + e.y, 0) / all.length,
    sideA: a.map((e) => e.id),
    sideB: b.map((e) => e.id),
    startedAt: ctx.state.time,
  }
  for (const e of all) enterBattle(e, battle)
  // 隊伍的同伴動物一起參戰.
  for (const side of [battle.sideA, battle.sideB]) {
    for (const id of side.slice()) {
      for (const pet of ctx.state.entities) {
        if (
          pet.kind === 'animal' &&
          pet.ownerId === id &&
          pet.battleId === null &&
          SPECIES[pet.species].tame === 'companion'
        ) {
          enterBattle(pet, battle)
          side.push(pet.id)
        }
      }
    }
  }
  ctx.state.battles.push(battle)
  ctx.state.stats.battles++
  ctx.log('battle', `${text} near ${ctx.nearName(battle.x, battle.y)}.`)
  ctx.fx('battle', battle.x, battle.y)
  return battle
}

function enterBattle(e: Entity, battle: Battle): void {
  e.battleId = battle.id
  e.path = []
  e.moving = false
  e.state = 'battle'
}

function living(ctx: SimContext, ids: number[]): Entity[] {
  return ids.map((id) => ctx.get(id)).filter((e): e is Entity => !!e && e.hp > 0)
}

function applyDamage(ctx: SimContext, targets: Entity[], amount: number): void {
  const target = ctx.rng.pick(targets)
  target.hp -= amount
}

function canFlee(e: Entity): boolean {
  return (
    e.kind === 'bandits' ||
    e.kind === 'caravan' ||
    e.kind === 'animal' ||
    e.kind === 'party' ||
    e.kind === 'ship' ||
    e.kind === 'crew' ||
    e.kind === 'guards'
  )
}

export function updateBattles(ctx: SimContext, dt: number): void {
  for (const battle of ctx.state.battles) {
    let sideA = living(ctx, battle.sideA)
    let sideB = living(ctx, battle.sideB)

    for (const e of ctx.state.entities) {
      if (!canJoin(ctx, e) || distance(e, battle) > 4) continue
      const hostileA = sideA.some((m) => hostile(e, m))
      const hostileB = sideB.some((m) => hostile(e, m))
      if (hostileA && !hostileB) {
        enterBattle(e, battle)
        battle.sideB.push(e.id)
        sideB.push(e)
        if (e.kind === 'party') ctx.log('battle', `${e.name} rushed to join the fight.`)
      } else if (hostileB && !hostileA) {
        enterBattle(e, battle)
        battle.sideA.push(e.id)
        sideA.push(e)
        if (e.kind === 'party') ctx.log('battle', `${e.name} rushed to join the fight.`)
      }
    }

    if (sideA.length && sideB.length) {
      const powerA = sideA.reduce((sum, e) => sum + entityPower(ctx, e), 0)
      const powerB = sideB.reduce((sum, e) => sum + entityPower(ctx, e), 0)
      applyDamage(ctx, sideB, ((powerA * dt) / 60) * 2 * ctx.rng.range(0.7, 1.3))
      applyDamage(ctx, sideA, ((powerB * dt) / 60) * 2 * ctx.rng.range(0.7, 1.3))
      const slots = new Map<number, { point: Point; facing: 1 | -1 }>()
      sideA.forEach((e, i) =>
        slots.set(e.id, { point: battleSlot(battle, i, sideA.length, -1), facing: 1 }),
      )
      sideB.forEach((e, i) =>
        slots.set(e.id, { point: battleSlot(battle, i, sideB.length, 1), facing: -1 }),
      )
      for (const e of [...sideA, ...sideB]) {
        if (e.hp <= 0) {
          const enemies = sideA.includes(e) ? sideB : sideA
          kill(ctx, e, enemies)
        } else if (canFlee(e) && e.hp < e.maxHp * 0.3 && ctx.rng.chance(0.35)) {
          flee(ctx, e, battle, sideA.includes(e) ? sideB : sideA)
        } else {
          // 兩方分站左右,走到自己的位置後面對敵人.
          const slot = slots.get(e.id)!
          // 船與海蛇留在水面原地交戰,不移到可能是陸地的站位.
          if (e.kind !== 'ship' && e.kind !== 'serpent') moveToward(e, slot.point, 3, dt, 0.05)
          e.facing = slot.facing
        }
      }
      sideA = living(ctx, battle.sideA).filter((e) => e.battleId === battle.id)
      sideB = living(ctx, battle.sideB).filter((e) => e.battleId === battle.id)
    }

    const timedOut = ctx.state.time - battle.startedAt > 240
    if (!sideA.length || !sideB.length || timedOut) {
      endBattle(ctx, battle, sideA, sideB, timedOut)
    }
  }
}

/** 戰場站位:A 方在左,B 方在右,同一方上下錯開. */
function battleSlot(battle: Battle, index: number, count: number, side: -1 | 1): Point {
  const row = index - (count - 1) / 2
  return { x: battle.x + side * (0.8 + (index % 2) * 0.35), y: battle.y + row * 0.55 }
}

function flee(ctx: SimContext, e: Entity, battle: Battle, enemies: Entity[]): void {
  e.battleId = null
  e.state = 'flee'
  // 逃走的單位退出戰鬥:不再受傷,不再計入戰力,也不會被拉回站位.
  battle.sideA = battle.sideA.filter((id) => id !== e.id)
  battle.sideB = battle.sideB.filter((id) => id !== e.id)
  // 動物的 flee 狀態在 timer 歸零時結束,和 ecology 的 startFlee 一致.
  if (e.kind === 'animal') e.timer = 30
  const angle = Math.atan2(e.y - battle.y, e.x - battle.x) + ctx.rng.range(-0.5, 0.5)
  const target = { x: e.x + Math.cos(angle) * 5, y: e.y + Math.sin(angle) * 5 }
  e.path = ctx.path(e.kind === 'ship' ? 'ship' : 'foot', e, target, { maxExpand: 400 }) ?? []
  if (e.kind === 'caravan' && e.cargo) {
    // 商隊丟下貨物逃跑,貨物歸盜匪.
    const bandits = enemies.find((m) => m.kind === 'bandits')
    if (bandits && bandits.kind === 'bandits') bandits.loot += lootValue(e)
    e.cargo = null
    e.amount = 0
    e.gold = 0
  }
  if (e.kind === 'party') ctx.log('battle', `${e.name} retreated from the fight.`)
}

function lootValue(e: Entity): number {
  if (e.kind === 'caravan') return e.gold + (e.cargo ? GOOD_VALUE[e.cargo] * e.amount : 0)
  if (e.kind === 'ship') return e.gold
  if (e.kind === 'bandits') return e.loot + 10
  return 0
}

function kill(ctx: SimContext, victim: Entity, enemies: Entity[]): void {
  const killer = enemies[0]
  const name = describe(ctx, victim)
  const by = killer ? describe(ctx, killer) : 'unknown foes'
  const reward = lootValue(victim)
  const parties = enemies.filter((e): e is Party => e.kind === 'party')
  for (const party of parties) {
    party.xp += Math.round(entityPower(ctx, victim) * 4)
    party.gold += Math.round(reward / Math.max(parties.length, 1))
  }
  const bandits = enemies.find((e) => e.kind === 'bandits')
  if (bandits && bandits.kind === 'bandits') bandits.loot += reward

  switch (victim.kind) {
    case 'caravan':
      ctx.log('battle', `${capitalize(name)} was plundered by ${by}.`)
      break
    case 'party':
      ctx.log('party', `${name} fell in battle against ${by}.`)
      for (const e of ctx.state.entities)
        if (e.kind === 'animal' && e.ownerId === victim.id) e.ownerId = null
      break
    case 'bandits':
      ctx.log('battle', `${capitalize(by)} wiped out ${name}.`)
      break
    case 'ship':
      ctx.log('battle', `${capitalize(name)} was dragged beneath the waves by ${by}.`)
      break
    case 'crew':
      ctx.log('battle', `${capitalize(name)} were cut down by ${by}. Their work is lost.`)
      break
    case 'guards':
      ctx.log('battle', `${capitalize(name)} fell to ${by}.`)
      break
    case 'fisher':
      break
    case 'dragon':
    case 'serpent':
      ctx.log('event', `${capitalize(by)} slew ${name}! Songs will be sung of this day.`)
      for (const party of parties) party.gold += 150
      break
    case 'animal':
      if (victim.species === 'bear' || ctx.rng.chance(0.4))
        ctx.log('nature', `${capitalize(by)} brought down ${name}.`)
      break
  }
  ctx.state.stats.deaths++
  ctx.fx('skull', victim.x, victim.y)
  ctx.remove(victim.id)
}

function endBattle(
  ctx: SimContext,
  battle: Battle,
  sideA: Entity[],
  sideB: Entity[],
  timedOut: boolean,
): void {
  ctx.state.battles = ctx.state.battles.filter((b) => b !== battle)
  if (timedOut && sideA.length && sideB.length) {
    ctx.log('battle', `The skirmish near ${ctx.nearName(battle.x, battle.y)} ended in a stalemate.`)
  }
  for (const e of [...sideA, ...sideB]) {
    if (e.battleId !== battle.id) continue
    e.battleId = null
    e.path = []
    e.timer = 20
    switch (e.kind) {
      case 'party': {
        const per = hpPerMember(e.level)
        const survivors = Math.max(1, Math.min(e.members, Math.ceil(e.hp / per)))
        if (survivors < e.members)
          ctx.log('party', `${e.name} buried ${e.members - survivors} fallen companion(s).`)
        e.members = survivors
        e.maxHp = survivors * per
        e.hp = Math.min(e.hp, e.maxHp)
        e.state = 'idle'
        e.goal = null
        break
      }
      case 'bandits':
        e.members = Math.max(1, Math.min(e.members, Math.ceil(e.hp / 8)))
        e.maxHp = e.members * 8
        e.state = 'return'
        break
      case 'caravan':
        e.state = 'travel'
        break
      case 'ship':
        e.state = 'sail'
        break
      case 'animal':
        e.state = 'wander'
        break
      case 'dragon':
        e.state = 'return'
        break
      case 'serpent':
        e.state = 'swim'
        break
      case 'crew':
        e.state = 'work'
        break
      case 'guards':
        e.members = Math.max(1, Math.min(e.members, Math.ceil(e.hp / HP_PER_GUARD)))
        e.maxHp = e.members * HP_PER_GUARD
        e.state = 'patrol'
        e.targetId = null
        break
      case 'fisher':
        e.state = 'docked'
        break
    }
  }
}

export function capitalize(text: string): string {
  return text.charAt(0).toUpperCase() + text.slice(1)
}
