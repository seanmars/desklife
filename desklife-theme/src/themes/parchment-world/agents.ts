import { daylight, isNight } from './clock'
import { capitalize, describe, entityPower, hpPerMember, partyPower, startBattle } from './combat'
import {
  besidePlace,
  distance,
  effectiveSpeed,
  findAll,
  findNearest,
  follow,
  idle,
  moveAlong,
  moveToward,
  nearestPlace,
  sameLand,
} from './movement'
import { partyName, shipName } from './names'
import { SPECIES } from './species'
import type {
  Animal,
  Bandits,
  Caravan,
  Crew,
  Entity,
  Monster,
  Party,
  PartyGoal,
  Ship,
  SimContext,
} from './simTypes'
import { GOOD_VALUE, isTradePlace, type Good, type Place, type Point } from './types'

// ---------- 共用 ----------

function isSettlement(p: Place): boolean {
  return isTradePlace(p.kind)
}

function isLivestockBuyer(p: Place): boolean {
  return p.kind === 'pasture' || p.kind === 'farm' || p.kind === 'village'
}

function blankEntity(ctx: SimContext, at: Point, hp: number) {
  return {
    id: ctx.nextId(),
    x: at.x,
    y: at.y,
    path: [],
    facing: 1 as const,
    hp,
    maxHp: hp,
    timer: 0,
    battleId: null,
    moving: false,
  }
}

// ---------- 商隊 ----------

export function createCaravan(ctx: SimContext, home: Place): Caravan {
  return {
    ...blankEntity(ctx, besidePlace(ctx, home, 0.4, 0.6), 14),
    kind: 'caravan',
    state: 'loading',
    timer: ctx.rng.range(20, 120),
    homeId: home.id,
    placeId: home.id,
    destId: null,
    cargo: home.produces ?? 'tools',
    amount: ctx.rng.int(6, 14),
    gold: 0,
    trips: 0,
    escortId: null,
  }
}

function chooseDestination(ctx: SimContext, c: Caravan, from: Place): Place | null {
  const options = ctx.world.places
    .filter((p) => isSettlement(p) && p.id !== from.id && p.landmass === from.landmass)
    .filter((p) => ctx.placeState(p.id).plagueUntil < ctx.state.time && p.produces !== c.cargo)
    .map((p) => {
      const ps = ctx.placeState(p.id)
      const festival = ps.festivalUntil > ctx.state.time ? 3 : 1
      return { weight: (festival * (1 + ps.wealth / 100)) / (1 + distance(from, p) / 25), value: p }
    })
  return ctx.rng.weighted(options)
}

function departCaravan(ctx: SimContext, c: Caravan): void {
  const from = ctx.place(c.placeId ?? c.homeId)
  const dest = chooseDestination(ctx, c, from)
  if (!dest) {
    c.timer = 120
    return
  }
  const path = ctx.path('caravan', from, dest, { cacheKey: `road:${from.id}:${dest.id}` })
  if (!path) {
    c.timer = 120
    return
  }
  c.path = path.map((p) => ({ ...p }))
  c.destId = dest.id
  c.placeId = null
  c.state = 'travel'
  const guard = findNearest(
    ctx,
    from,
    2,
    (e): e is Party =>
      e.kind === 'party' && e.state === 'idle' && e.goal === null && e.hp > e.maxHp * 0.6,
  )
  if (guard && ctx.rng.chance(0.65)) {
    guard.goal = { type: 'escort', targetId: c.id, placeId: dest.id }
    guard.state = 'travel'
    guard.path = []
    c.escortId = guard.id
    ctx.log(
      'party',
      `${guard.name} signed on to guard a caravan from ${from.name} to ${dest.name}.`,
    )
  }
}

function arriveCaravan(ctx: SimContext, c: Caravan, dest: Place): void {
  const ps = ctx.placeState(dest.id)
  if (c.cargo && c.amount > 0) {
    const festival = ps.festivalUntil > ctx.state.time ? 1.5 : 1
    const price = Math.round(GOOD_VALUE[c.cargo] * c.amount * 3 * festival)
    ps.wealth += price * 0.4
    if (c.cargo === 'grain' || c.cargo === 'fish') ps.food += c.amount * 2
    c.gold += price * 0.6
    ctx.state.stats.trades++
    ctx.log('trade', `A caravan sold ${c.amount} ${c.cargo} in ${dest.name} for ${price} gold.`)
    ctx.fx('trade', dest.x, dest.y)
  }
  const escort = c.escortId === null ? undefined : ctx.get(c.escortId)
  // 護衛可能在途中被打散,並接了別的工作.只有仍在護送這支商隊的隊伍才領酬勞.
  if (
    escort &&
    escort.kind === 'party' &&
    escort.goal?.type === 'escort' &&
    escort.goal.targetId === c.id
  ) {
    escort.gold += 12
    escort.xp += 6
    escort.goal = null
    escort.state = 'idle'
    escort.timer = 60
  }
  c.escortId = null
  c.trips++
  if (c.trips >= 6) {
    ctx.remove(c.id)
    return
  }
  c.placeId = dest.id
  c.destId = null
  c.cargo = dest.produces ?? 'tools'
  c.amount = ctx.rng.int(6, 14)
  c.state = 'loading'
  c.timer = ctx.rng.range(60, 160)
}

export function updateCaravan(ctx: SimContext, c: Caravan, dt: number): void {
  if (c.battleId !== null) return
  switch (c.state) {
    case 'loading':
      idle(c, dt)
      c.timer -= dt
      if (c.timer <= 0 && daylight(ctx.state.time) > 0.6) departCaravan(ctx, c)
      return
    case 'camp':
      idle(c, dt)
      if (!isNight(ctx.state.time)) c.state = 'travel'
      return
    case 'flee':
      if (moveAlong(c, effectiveSpeed(ctx, c, 3.5), dt)) c.state = 'travel'
      return
    default: {
      const dest = c.destId === null ? null : ctx.place(c.destId)
      if (!dest) {
        // 裝貨時遇襲的商隊沒有目的地.留在原本的聚落繼續裝貨,不改成出發地.
        c.state = 'loading'
        c.placeId ??= c.homeId
        return
      }
      if (isNight(ctx.state.time) && c.path.length > 3) {
        c.state = 'camp'
        idle(c, dt)
        return
      }
      if (c.path.length === 0) {
        if (distance(c, dest) < 1.2) {
          arriveCaravan(ctx, c, dest)
        } else {
          c.path = ctx.path('caravan', c, dest) ?? []
          if (!c.path.length) ctx.remove(c.id)
        }
        return
      }
      moveAlong(c, effectiveSpeed(ctx, c, 2.6), dt)
    }
  }
}

// ---------- 冒險隊伍 ----------

export function createParty(ctx: SimContext, at: Place): Party {
  const members = ctx.rng.int(3, 4)
  const hp = members * hpPerMember(1)
  return {
    ...blankEntity(ctx, besidePlace(ctx, at, -0.5, 0.7), hp),
    kind: 'party',
    name: partyName(ctx.rng),
    state: 'idle',
    timer: ctx.rng.range(30, 180),
    members,
    level: 1,
    xp: 0,
    gold: ctx.rng.int(10, 40),
    goal: null,
    mountId: null,
    repathAt: 0,
  }
}

function inSettlement(ctx: SimContext, p: Point): Place | null {
  return nearestPlace(ctx, p, (place) => isSettlement(place) && distance(place, p) < 1.8)
}

function goalText(ctx: SimContext, goal: PartyGoal): string {
  const target = goal.targetId === null ? undefined : ctx.get(goal.targetId)
  const place = goal.placeId === null ? null : ctx.place(goal.placeId)
  switch (goal.type) {
    case 'hunt':
      return target?.kind === 'bandits'
        ? 'hunting bandits'
        : `hunting a ${target?.kind === 'animal' ? SPECIES[target.species].label : 'beast'}`
    case 'tame':
      return `taming a ${target?.kind === 'animal' ? SPECIES[target.species].label : 'beast'}`
    case 'capture':
      return `capturing a ${target?.kind === 'animal' ? SPECIES[target.species].label : 'beast'}`
    case 'deliver':
      return `delivering livestock to ${place?.name ?? 'a farm'}`
    case 'escort':
      return 'guarding a caravan'
    case 'explore':
      return `exploring the ruins of ${place?.name ?? 'old'}`
    case 'clearCamp':
      return `raiding the bandit camp at ${place?.name ?? '?'}`
    case 'slay':
      return target?.kind === 'dragon' ? `hunting ${target.name}` : 'hunting a monster'
    case 'rest':
      return `resting in ${place?.name ?? 'town'}`
    case 'wander':
      return `travelling to ${place?.name ?? 'somewhere'}`
  }
}

export function describeParty(ctx: SimContext, p: Party): string {
  if (p.battleId !== null) return 'in battle'
  if (p.state === 'camp') return 'camping for the night'
  if (p.state === 'taming') return 'taming an animal'
  if (p.state === 'exploring') return 'exploring ruins'
  if (p.goal) return goalText(ctx, p.goal)
  return 'resting'
}

function chooseGoal(ctx: SimContext, p: Party): void {
  const time = ctx.state.time
  if (p.hp < p.maxHp * 0.5) {
    const town = nearestPlace(ctx, p, (place) => isSettlement(place) && sameLand(ctx, p, place))
    if (town) {
      setGoal(p, { type: 'rest', targetId: null, placeId: town.id })
      return
    }
  }
  const options: { weight: number; value: PartyGoal }[] = []
  const reachable = (e: Point) => sameLand(ctx, p, e)

  const dragon = findNearest(
    ctx,
    p,
    60,
    (e): e is Monster => e.kind === 'dragon' && e.battleId === null,
  )
  if (dragon && p.level >= 2 && reachable(dragon))
    options.push({ weight: 3, value: { type: 'slay', targetId: dragon.id, placeId: null } })

  const bandits = findNearest(
    ctx,
    p,
    35,
    (e): e is Bandits => e.kind === 'bandits' && e.battleId === null,
  )
  if (bandits && reachable(bandits) && entityPower(ctx, bandits) < partyPower(ctx, p) * 1.3) {
    options.push({
      weight: 2 + p.level * 0.3,
      value: { type: 'hunt', targetId: bandits.id, placeId: null },
    })
  }

  const predator = findNearest(
    ctx,
    p,
    25,
    (e): e is Animal =>
      e.kind === 'animal' &&
      e.ownerId === null &&
      SPECIES[e.species].predator &&
      (e.species !== 'bear' || p.level >= 2),
  )
  if (predator && reachable(predator))
    options.push({ weight: 1.2, value: { type: 'hunt', targetId: predator.id, placeId: null } })

  const camp = nearestPlace(
    ctx,
    p,
    (place) =>
      place.kind === 'camp' &&
      ctx.placeState(place.id).clearedUntil < time &&
      reachable(place) &&
      distance(p, place) < 40,
  )
  if (camp && p.level >= 2)
    options.push({ weight: 1.2, value: { type: 'clearCamp', targetId: null, placeId: camp.id } })

  const ruins = nearestPlace(
    ctx,
    p,
    (place) =>
      place.kind === 'ruins' &&
      ctx.placeState(place.id).exploredUntil < time &&
      reachable(place) &&
      distance(p, place) < 50,
  )
  if (ruins) {
    const starfall = ctx.placeState(ruins.id).treasure > 0
    options.push({
      weight: starfall ? 4 : 1.8,
      value: { type: 'explore', targetId: null, placeId: ruins.id },
    })
  }

  const hasMount = p.mountId !== null && ctx.get(p.mountId) !== undefined
  if (!hasMount) {
    const horse = findNearest(
      ctx,
      p,
      25,
      (e): e is Animal => e.kind === 'animal' && e.species === 'horse' && e.ownerId === null,
    )
    if (horse && reachable(horse))
      options.push({ weight: 1.4, value: { type: 'tame', targetId: horse.id, placeId: null } })
  }
  const hasWolf = ctx.state.entities.some(
    (e) => e.kind === 'animal' && e.ownerId === p.id && e.species === 'wolf',
  )
  if (p.level >= 2 && !hasWolf) {
    const wolf = findNearest(
      ctx,
      p,
      20,
      (e): e is Animal => e.kind === 'animal' && e.species === 'wolf' && e.ownerId === null,
    )
    if (wolf && reachable(wolf))
      options.push({ weight: 0.6, value: { type: 'tame', targetId: wolf.id, placeId: null } })
  }
  const farm = nearestPlace(ctx, p, (place) => isLivestockBuyer(place) && reachable(place))
  if (farm) {
    // 送貨途中打了一仗或迷路時,goal 會被清掉.手上還有牲畜就優先把牠們送完.
    const carrying = ctx.state.entities.some(
      (e) => e.kind === 'animal' && e.ownerId === p.id && SPECIES[e.species].tame === 'capture',
    )
    if (carrying)
      options.push({ weight: 6, value: { type: 'deliver', targetId: null, placeId: farm.id } })
    const prey = findNearest(
      ctx,
      p,
      18,
      (e): e is Animal =>
        e.kind === 'animal' && e.ownerId === null && SPECIES[e.species].tame === 'capture',
    )
    if (prey && reachable(prey))
      options.push({ weight: 1, value: { type: 'capture', targetId: prey.id, placeId: null } })
  }

  const towns = ctx.world.places.filter(
    (place) => isSettlement(place) && reachable(place) && distance(place, p) > 3,
  )
  if (towns.length)
    options.push({
      weight: 0.8,
      value: { type: 'wander', targetId: null, placeId: ctx.rng.pick(towns).id },
    })

  const goal = ctx.rng.weighted(options)
  if (goal) setGoal(p, goal)
  else p.timer = 120
}

function setGoal(p: Party, goal: PartyGoal): void {
  p.goal = goal
  p.state = 'travel'
  p.path = []
  p.repathAt = 0
}

function goalTarget(ctx: SimContext, p: Party): Entity | Place | null {
  const goal = p.goal
  if (!goal) return null
  if (goal.targetId !== null) return ctx.get(goal.targetId) ?? null
  if (goal.placeId !== null) return ctx.place(goal.placeId)
  return null
}

function dropGoal(p: Party, wait = 30): void {
  p.goal = null
  p.state = 'idle'
  p.path = []
  p.timer = wait
}

function levelUp(ctx: SimContext, p: Party): void {
  while (p.xp >= p.level * 40) {
    p.xp -= p.level * 40
    p.level++
    p.maxHp = p.members * hpPerMember(p.level)
    p.hp = Math.min(p.maxHp, p.hp + hpPerMember(p.level))
    ctx.log('party', `${p.name} grew stronger and reached level ${p.level}.`)
    ctx.fx('levelup', p.x, p.y)
  }
}

function actOnGoal(ctx: SimContext, p: Party, target: Entity | Place): void {
  const goal = p.goal!
  const { rng } = ctx
  switch (goal.type) {
    case 'hunt':
    case 'slay': {
      if (!('kind' in target) || !('hp' in target)) return dropGoal(p)
      const foe = target as Entity
      const allies = findAll(
        ctx,
        p,
        4,
        (e): e is Party => e.kind === 'party' && e.battleId === null,
      )
      const foes = findAll(
        ctx,
        foe,
        3,
        (e): e is Entity =>
          e.kind === foe.kind &&
          e.battleId === null &&
          (e.kind !== 'animal' ||
            (foe.kind === 'animal' && e.species === foe.species && e.ownerId === null)),
      )
      startBattle(
        ctx,
        allies,
        foes.length ? foes : [foe],
        `${p.name} attacked ${describe(ctx, foe)}`,
      )
      return
    }
    case 'tame':
    case 'capture': {
      if (!('species' in target)) return dropGoal(p)
      if (goal.type === 'tame') {
        p.state = 'taming'
        p.timer = 45
        target.state = 'held'
        target.targetId = p.id
        target.path = []
        return
      }
      if (rng.chance(0.75)) {
        target.ownerId = p.id
        target.state = 'follow'
        ctx.state.stats.captured++
        ctx.fx('capture', target.x, target.y)
        const farm = nearestPlace(
          ctx,
          p,
          (place) => isLivestockBuyer(place) && sameLand(ctx, p, place),
        )
        ctx.log(
          'party',
          `${p.name} captured a ${SPECIES[target.species].label} near ${ctx.nearName(p.x, p.y)}.`,
        )
        if (farm) setGoal(p, { type: 'deliver', targetId: null, placeId: farm.id })
        else dropGoal(p)
      } else {
        target.state = 'wander'
        dropGoal(p)
      }
      return
    }
    case 'deliver': {
      const place = target as Place
      let delivered = 0
      for (const e of ctx.state.entities) {
        if (e.kind === 'animal' && e.ownerId === p.id && SPECIES[e.species].tame === 'capture') {
          ctx.remove(e.id)
          delivered++
        }
      }
      if (delivered) {
        const ps = ctx.placeState(place.id)
        ps.food += 15 * delivered
        ps.wealth += 5 * delivered
        p.gold += 12 * delivered
        p.xp += 8
        ctx.log('trade', `${p.name} sold ${delivered} head of livestock to ${place.name}.`)
        ctx.fx('trade', place.x, place.y)
      }
      dropGoal(p, 90)
      return
    }
    case 'explore':
      p.state = 'exploring'
      p.timer = 90
      p.moving = false
      return
    case 'clearCamp': {
      const camp = target as Place
      const defenders = findAll(
        ctx,
        camp,
        6,
        (e): e is Bandits => e.kind === 'bandits' && e.campId === camp.id && e.battleId === null,
      )
      if (defenders.length) {
        startBattle(ctx, [p], defenders, `${p.name} stormed a bandit camp`)
        return
      }
      const ps = ctx.placeState(camp.id)
      ps.clearedUntil = ctx.state.time + 1440 * 6
      p.gold += ps.treasure
      p.xp += 25
      ctx.log(
        'party',
        `${p.name} burned the empty bandit camp at ${camp.name} and seized ${Math.round(ps.treasure)} gold.`,
      )
      ps.treasure = 0
      ctx.fx('treasure', camp.x, camp.y)
      dropGoal(p)
      return
    }
    case 'rest':
    case 'wander':
      dropGoal(p, goal.type === 'rest' ? 300 : 120)
      return
    case 'escort':
      return
  }
}

function finishTaming(ctx: SimContext, p: Party): void {
  const target = p.goal?.targetId === null || !p.goal ? undefined : ctx.get(p.goal.targetId)
  if (target && target.kind === 'animal' && target.ownerId === null) {
    if (ctx.rng.chance(0.55 + p.level * 0.08)) {
      target.ownerId = p.id
      target.state = 'follow'
      if (target.species === 'horse') p.mountId = target.id
      ctx.state.stats.tamed++
      ctx.fx('tame', target.x, target.y)
      ctx.log(
        'party',
        `${p.name} tamed a ${SPECIES[target.species].label} near ${ctx.nearName(p.x, p.y)}.`,
      )
    } else {
      target.state = 'wander'
      ctx.log('party', `A ${SPECIES[target.species].label} slipped away from ${p.name}.`)
    }
  }
  dropGoal(p)
}

function finishExploring(ctx: SimContext, p: Party): void {
  const place = p.goal?.placeId === null || !p.goal ? null : ctx.place(p.goal.placeId)
  if (!place) return dropGoal(p)
  const ps = ctx.placeState(place.id)
  ps.exploredUntil = ctx.state.time + 1440 * 3
  const roll = ctx.rng.next()
  if (ps.treasure > 0 || roll < 0.55) {
    const gold = Math.round(ps.treasure + ctx.rng.range(20, 60))
    ps.treasure = 0
    p.gold += gold
    p.xp += 20
    ctx.fx('treasure', place.x, place.y)
    ctx.log('party', `${p.name} found ${gold} gold in the ruins of ${place.name}.`)
  } else if (roll < 0.82) {
    p.xp += 5
    ctx.log('party', `${p.name} searched the ruins of ${place.name} but found only dust.`)
  } else {
    p.hp -= p.maxHp * 0.3
    p.xp += 10
    ctx.log('party', `${p.name} sprang a trap deep in the ruins of ${place.name}.`)
    if (p.hp <= 0) {
      ctx.log('party', `${p.name} never returned from the ruins of ${place.name}.`)
      ctx.fx('skull', place.x, place.y)
      ctx.remove(p.id)
      return
    }
  }
  dropGoal(p, 60)
}

export function updateParty(ctx: SimContext, p: Party, dt: number): void {
  if (p.battleId !== null) return
  levelUp(ctx, p)
  const mounted = p.mountId !== null && ctx.get(p.mountId) !== undefined
  const speed = effectiveSpeed(ctx, p, mounted ? 4.2 : 3)
  switch (p.state) {
    case 'idle': {
      idle(p, dt)
      const town = inSettlement(ctx, p)
      p.hp = Math.min(p.maxHp, p.hp + ((town ? 0.25 : 0.05) * p.maxHp * dt) / 60)
      if (town && p.members < 5 && p.gold >= 30 && ctx.rng.chance(0.004 * dt)) {
        p.members++
        p.gold -= 30
        p.maxHp = p.members * hpPerMember(p.level)
        ctx.log('party', `${p.name} recruited a new member in ${town.name}.`)
      }
      p.timer -= dt
      if (p.timer <= 0 && p.goal === null) chooseGoal(ctx, p)
      return
    }
    case 'camp':
      idle(p, dt)
      p.hp = Math.min(p.maxHp, p.hp + (0.08 * p.maxHp * dt) / 60)
      if (!isNight(ctx.state.time)) p.state = 'travel'
      return
    case 'taming':
      idle(p, dt)
      p.timer -= dt
      if (p.timer <= 0) finishTaming(ctx, p)
      return
    case 'exploring':
      idle(p, dt)
      p.timer -= dt
      if (p.timer <= 0) finishExploring(ctx, p)
      return
    case 'flee':
      if (moveAlong(p, speed * 1.2, dt)) {
        const town = nearestPlace(ctx, p, (place) => isSettlement(place) && sameLand(ctx, p, place))
        if (town) setGoal(p, { type: 'rest', targetId: null, placeId: town.id })
        else dropGoal(p)
      }
      return
    default:
      travel(ctx, p, speed, dt)
  }
}

function travel(ctx: SimContext, p: Party, speed: number, dt: number): void {
  const goal = p.goal
  if (!goal) return dropGoal(p)
  const target = goalTarget(ctx, p)
  if (!target || ('ownerId' in target && target.ownerId !== null && goal.type !== 'deliver'))
    return dropGoal(p)
  if (goal.type === 'escort') return escort(ctx, p, target, speed, dt)

  const urgent = goal.type === 'slay' || goal.type === 'hunt'
  if (isNight(ctx.state.time) && !urgent && distance(p, target) > 3) {
    p.state = 'camp'
    idle(p, dt)
    return
  }
  const reach = 'hp' in target ? 1 : 1.3
  if (distance(p, target) <= reach) {
    p.path = []
    idle(p, dt)
    actOnGoal(ctx, p, target)
    return
  }
  const moving = 'hp' in target
  if (p.path.length === 0 || (moving && ctx.state.time >= p.repathAt)) {
    p.path = ctx.path('foot', p, target, { maxExpand: 6000 }) ?? []
    p.repathAt = ctx.state.time + 30
    if (!p.path.length) return dropGoal(p, 60)
  }
  moveAlong(p, speed * (moving ? 1.15 : 1), dt)
}

function escort(
  ctx: SimContext,
  p: Party,
  caravan: Entity | Place,
  speed: number,
  dt: number,
): void {
  if (!('kind' in caravan) || caravan.kind !== 'caravan' || !('hp' in caravan)) return dropGoal(p)
  if (caravan.battleId !== null) {
    if (distance(p, caravan) > 1) moveToward(p, caravan, speed * 1.3, dt, 0.8)
    return
  }
  if (distance(p, caravan) > 5) {
    if (p.path.length === 0 || ctx.state.time >= p.repathAt) {
      p.path = ctx.path('foot', p, caravan, { maxExpand: 3000 }) ?? []
      p.repathAt = ctx.state.time + 20
    }
    moveAlong(p, speed * 1.3, dt)
  } else {
    // 走在商隊後方偏一側,跟著商隊的行進方向.
    p.path = []
    follow(p, caravan, 1.5, 0.35, speed, dt)
  }
  p.state = caravan.state === 'camp' ? 'travel' : p.state
}

// ---------- 盜匪 ----------

export function createBandits(ctx: SimContext, camp: Place): Bandits {
  const members = ctx.rng.int(2, 4)
  return {
    ...blankEntity(ctx, besidePlace(ctx, camp, 0.6, 0.5), members * 8),
    kind: 'bandits',
    state: 'lurk',
    timer: ctx.rng.range(10, 60),
    campId: camp.id,
    members,
    loot: 0,
    targetId: null,
    repathAt: 0,
  }
}

function roadNear(ctx: SimContext, from: Point, radius: number): Point | null {
  for (let tries = 0; tries < 30; tries++) {
    const x = Math.floor(from.x + ctx.rng.range(-radius, radius))
    const y = Math.floor(from.y + ctx.rng.range(-radius, radius))
    if (x < 0 || y < 0 || x >= ctx.world.width || y >= ctx.world.height) continue
    const p = { x: x + 0.5, y: y + 0.5 }
    if (ctx.world.road[y * ctx.world.width + x] && sameLand(ctx, from, p)) return p
  }
  return null
}

export function updateBandits(ctx: SimContext, b: Bandits, dt: number): void {
  if (b.battleId !== null) return
  const camp = ctx.place(b.campId)
  const speed = effectiveSpeed(ctx, b, 2.8)
  switch (b.state) {
    case 'ambush': {
      const target = b.targetId === null ? undefined : ctx.get(b.targetId)
      if (!target || target.battleId !== null || distance(b, camp) > 30) {
        b.state = 'lurk'
        b.path = []
        return
      }
      if (distance(b, target) < 0.9) {
        const gang = findAll(
          ctx,
          b,
          3,
          (e): e is Bandits => e.kind === 'bandits' && e.battleId === null,
        )
        const escort =
          target.kind === 'caravan' && target.escortId !== null
            ? ctx.get(target.escortId)
            : undefined
        const victims = escort && distance(escort, target) < 5 ? [target, escort] : [target]
        const what = describe(ctx, target)
        startBattle(ctx, gang, victims, `Bandits ambushed ${what}`)
        return
      }
      if (b.path.length === 0 || ctx.state.time >= b.repathAt) {
        b.path = ctx.path('foot', b, target, { maxExpand: 2500 }) ?? []
        b.repathAt = ctx.state.time + 15
        if (!b.path.length) b.state = 'lurk'
      }
      moveAlong(b, speed * 1.2, dt)
      return
    }
    case 'return':
    case 'flee':
      if (b.path.length === 0) b.path = ctx.path('foot', b, camp, { maxExpand: 4000 }) ?? []
      if (moveAlong(b, speed, dt) && distance(b, camp) < 1.5) {
        const ps = ctx.placeState(camp.id)
        ps.treasure += b.loot
        b.loot = 0
        if (ps.clearedUntil > ctx.state.time) {
          ps.clearedUntil = 0
          ctx.log('event', `Bandits reoccupied the camp at ${camp.name}.`)
        }
        b.state = 'lurk'
        b.timer = ctx.rng.range(60, 180)
        b.hp = Math.min(b.maxHp, b.hp + b.maxHp * 0.3)
      } else if (b.path.length === 0) {
        b.state = 'lurk'
      }
      return
    default: {
      const range = isNight(ctx.state.time) ? 9 : 6
      const prey = !ctx.rng.chance(0.12)
        ? null
        : findNearest(
            ctx,
            b,
            range,
            (e): e is Caravan | Party | Crew =>
              e.battleId === null &&
              (e.kind === 'caravan' ||
                e.kind === 'crew' ||
                (e.kind === 'party' && partyPower(ctx, e) < entityPower(ctx, b) * 0.8)),
          )
      if (prey && sameLand(ctx, b, prey)) {
        b.state = 'ambush'
        b.targetId = prey.id
        b.path = []
        return
      }
      if (moveAlong(b, speed * 0.7, dt)) {
        b.timer -= dt
        if (b.timer <= 0) {
          const spot = (ctx.rng.chance(0.65) ? roadNear(ctx, camp, 14) : null) ?? {
            x: camp.x + ctx.rng.range(-4, 4),
            y: camp.y + ctx.rng.range(-4, 4),
          }
          b.path = sameLand(ctx, b, spot)
            ? (ctx.path('foot', b, spot, { maxExpand: 3000 }) ?? [])
            : []
          b.timer = ctx.rng.range(60, 200)
        }
      }
    }
  }
}

// ---------- 船隻 ----------

export function createShip(ctx: SimContext, port: Place): Ship {
  return {
    ...blankEntity(ctx, ctx.berth(port.id), 30),
    kind: 'ship',
    name: shipName(ctx.rng),
    state: 'docked',
    timer: ctx.rng.range(30, 200),
    portId: port.id,
    destId: null,
    cargo: 'fish',
    gold: 0,
  }
}

export function portsSharingWater(
  ctx: SimContext,
  port: Place,
  waterOf: (p: Place) => number,
): Place[] {
  const body = waterOf(port)
  return ctx.world.places.filter(
    (p) => p.kind === 'port' && p.id !== port.id && body >= 0 && waterOf(p) === body,
  )
}

export function updateShip(
  ctx: SimContext,
  s: Ship,
  dt: number,
  waterOf: (p: Place) => number,
): void {
  if (s.battleId !== null) return
  switch (s.state) {
    case 'docked': {
      idle(s, dt)
      s.timer -= dt
      if (s.timer > 0 || ctx.state.weather.kind === 'storm' || s.portId === null) return
      const from = ctx.place(s.portId)
      const options = portsSharingWater(ctx, from, waterOf)
      if (!options.length) return
      const dest = ctx.rng.pick(options)
      const path = ctx.path('ship', ctx.berth(from.id), ctx.berth(dest.id), {
        cacheKey: `sea:${from.id}:${dest.id}`,
      })
      if (!path) {
        s.timer = 240
        return
      }
      s.path = path.map((p) => ({ ...p }))
      s.destId = dest.id
      s.portId = null
      s.state = 'sail'
      return
    }
    default: {
      const dest = s.destId === null ? null : ctx.place(s.destId)
      if (!dest) {
        ctx.remove(s.id)
        return
      }
      const berth = ctx.berth(dest.id)
      if (s.path.length === 0 && distance(s, berth) > 0.5) {
        s.path = ctx.path('ship', s, berth) ?? []
        if (!s.path.length) ctx.remove(s.id)
        return
      }
      if (moveAlong(s, effectiveSpeed(ctx, s, 4.5), dt)) {
        // 逃跑路徑的終點不是泊位.回到 sail 狀態,下一個 tick 重新規劃到泊位的路徑.
        if (distance(s, berth) > 0.5) {
          s.path = []
          s.state = 'sail'
          return
        }
        const ps = ctx.placeState(dest.id)
        const value = Math.round(ctx.rng.range(20, 45))
        ps.wealth += value * 0.5
        ps.food += 10
        s.gold += value * 0.5
        ctx.state.stats.trades++
        ctx.log(
          'trade',
          `${capitalize(s.name)} docked at ${dest.name} with a hold full of ${s.cargo as Good}.`,
        )
        ctx.fx('trade', dest.x, dest.y)
        s.portId = dest.id
        s.destId = null
        s.state = 'docked'
        s.timer = ctx.rng.range(120, 300)
      }
    }
  }
}
