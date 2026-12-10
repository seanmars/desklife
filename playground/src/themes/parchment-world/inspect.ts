import { describeParty } from './agents'
import { describeCrew, PLACE_LABEL } from './growth'
import { capitalize } from './combat'
import { distance } from './movement'
import type { Simulation } from './simulation'
import type { Entity } from './simTypes'
import { SPECIES } from './species'
import { isTradePlace, type Place, type Point } from './types'

export interface Inspection {
  id: number | null
  title: string
  lines: string[]
}

const ANIMAL_STATE: Record<string, string> = {
  wander: 'grazing',
  flee: 'fleeing',
  hunt: 'hunting',
  stalk: 'stalking prey',
  held: 'being tamed',
  follow: 'following its owner',
  battle: 'fighting',
}

function describeEntity(sim: Simulation, e: Entity): Inspection {
  const ctx = sim.context
  switch (e.kind) {
    case 'party': {
      const pets = sim.state.entities.filter((a) => a.kind === 'animal' && a.ownerId === e.id)
      const lines = [
        `Level ${e.level} · ${e.members} members · ${Math.round(e.gold)} gold`,
        capitalize(describeParty(ctx, e)),
      ]
      if (pets.length)
        lines.push(
          `With ${pets.map((p) => (p.kind === 'animal' ? SPECIES[p.species].label : '')).join(', ')}`,
        )
      lines.push(`Health ${Math.round((e.hp / e.maxHp) * 100)}%`)
      return { id: e.id, title: e.name, lines }
    }
    case 'caravan': {
      const lines = [`From ${ctx.place(e.homeId).name}`]
      if (e.destId !== null) lines.push(`Bound for ${ctx.place(e.destId).name}`)
      else if (e.placeId !== null) lines.push(`Loading goods in ${ctx.place(e.placeId).name}`)
      lines.push(e.cargo ? `Carrying ${e.amount} ${e.cargo}` : 'Empty wagons')
      if (e.escortId !== null) {
        const escort = ctx.get(e.escortId)
        if (escort?.kind === 'party') lines.push(`Guarded by ${escort.name}`)
      }
      if (e.state === 'camp') lines.push('Camping for the night')
      return { id: e.id, title: 'Merchant caravan', lines }
    }
    case 'bandits':
      return {
        id: e.id,
        title: `Bandits of ${ctx.place(e.campId).name}`,
        lines: [
          `${e.members} cutthroats`,
          e.state === 'ambush'
            ? 'Stalking a target'
            : e.state === 'return'
              ? 'Hauling loot to camp'
              : 'Lurking near the roads',
          `Loot ${Math.round(e.loot)} gold`,
        ],
      }
    case 'animal': {
      const info = SPECIES[e.species]
      const owner = e.ownerId === null ? undefined : ctx.get(e.ownerId)
      const lines = [
        owner?.kind === 'party' ? `Tamed by ${owner.name}` : (ANIMAL_STATE[e.state] ?? e.state),
      ]
      if (info.predator && !owner) lines.push(e.hunger > 1 ? 'Hungry' : 'Well fed')
      lines.push(`Age ${e.ageDays.toFixed(1)} days`)
      return { id: e.id, title: capitalize(info.label), lines }
    }
    case 'ship':
      return {
        id: e.id,
        title: capitalize(e.name),
        lines: [
          e.destId !== null
            ? `Sailing to ${ctx.place(e.destId).name}`
            : `Docked at ${ctx.place(e.portId ?? 0).name}`,
          `${Math.round(e.gold)} gold in the hold`,
        ],
      }
    case 'dragon':
    case 'serpent':
      return {
        id: e.id,
        title: capitalize(e.name),
        lines: [
          `Health ${Math.round((e.hp / e.maxHp) * 100)}%`,
          e.state === 'fly'
            ? 'Flying toward a settlement'
            : e.state === 'burn'
              ? 'Raining fire'
              : 'Watching from above',
        ],
      }
    case 'crew':
      return {
        id: e.id,
        title: { found: 'Settlers', colony: 'Colonists', road: 'Road crew', upgrade: 'Masons' }[
          e.job
        ],
        lines: [describeCrew(ctx, e), e.state === 'camp' ? 'Camping for the night' : 'At work'],
      }
    case 'guards':
      return {
        id: e.id,
        title: `Patrol of ${ctx.place(e.homeId).name}`,
        lines: [
          `${e.members} soldiers · Health ${Math.round((e.hp / e.maxHp) * 100)}%`,
          e.state === 'chase'
            ? 'Chasing outlaws'
            : e.path.length && e.destId !== null
              ? `Marching to ${ctx.place(e.destId).name}`
              : 'Standing watch',
        ],
      }
    case 'fisher':
      return {
        id: e.id,
        title: 'Fishing boat',
        lines: [
          `From ${ctx.place(e.portId).name}`,
          e.state === 'fishing'
            ? 'Hauling nets'
            : e.state === 'out'
              ? 'Sailing to the fishing grounds'
              : e.state === 'home'
                ? 'Bringing the catch home'
                : 'Moored in the harbour',
        ],
      }
  }
}

function describePlace(sim: Simulation, place: Place): Inspection {
  const ps = sim.context.placeState(place.id)
  const time = sim.state.time
  const lines: string[] = []
  if (isTradePlace(place.kind)) {
    lines.push(`Population ${Math.round(ps.population)} · Wealth ${Math.round(ps.wealth)}`)
    if (place.produces) lines.push(`Produces ${place.produces}`)
  }
  if (place.kind === 'camp')
    lines.push(ps.clearedUntil > time ? 'Abandoned' : `Hoard ${Math.round(ps.treasure)} gold`)
  if (place.kind === 'ruins')
    lines.push(
      ps.treasure > 0
        ? 'Something glimmers inside'
        : ps.exploredUntil > time
          ? 'Recently searched'
          : 'Unexplored',
    )
  if (ps.festivalUntil > time) lines.push('Festival in progress')
  if (ps.plagueUntil > time) lines.push('Stricken by plague')
  if (ps.burnedUntil > time) lines.push('Still smouldering')
  return { id: null, title: place.name, lines: [PLACE_LABEL[place.kind], ...lines] }
}

export function inspectAt(sim: Simulation, p: Point): Inspection | null {
  let best: Entity | null = null
  let bestDist = 1.3
  for (const e of sim.state.entities) {
    const d = distance(p, { x: e.x, y: e.y - (e.kind === 'dragon' ? 2.5 : 0.5) })
    if (d < bestDist) {
      best = e
      bestDist = d
    }
  }
  if (best) return describeEntity(sim, best)
  let place: Place | null = null
  let placeDist = 2
  for (const candidate of sim.world.places) {
    const d = distance(p, candidate)
    if (d < placeDist) {
      place = candidate
      placeDist = d
    }
  }
  return place ? describePlace(sim, place) : null
}
