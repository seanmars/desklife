import type { Rng } from './random'
import type { Species } from './species'
import type { Good, Place, Point, World } from './types'

export type WeatherKind = 'clear' | 'cloudy' | 'rain' | 'storm' | 'snow' | 'fog'

export interface WeatherState {
  kind: WeatherKind
  intensity: number
  until: number
  windAngle: number
}

export interface EntityBase {
  id: number
  x: number
  y: number
  path: Point[]
  facing: 1 | -1
  hp: number
  maxHp: number
  state: string
  timer: number
  battleId: number | null
  moving: boolean
  /** 0 到 1 的速度係數,用來模擬加速與減速.舊存檔沒有這個欄位. */
  pace?: number
}

export interface Caravan extends EntityBase {
  kind: 'caravan'
  homeId: number
  placeId: number | null
  destId: number | null
  cargo: Good | null
  amount: number
  gold: number
  trips: number
  escortId: number | null
}

export type PartyGoalType =
  | 'rest'
  | 'hunt'
  | 'explore'
  | 'tame'
  | 'capture'
  | 'deliver'
  | 'escort'
  | 'wander'
  | 'clearCamp'
  | 'slay'

export interface PartyGoal {
  type: PartyGoalType
  targetId: number | null
  placeId: number | null
}

export interface Party extends EntityBase {
  kind: 'party'
  name: string
  members: number
  level: number
  xp: number
  gold: number
  goal: PartyGoal | null
  mountId: number | null
  repathAt: number
}

export interface Bandits extends EntityBase {
  kind: 'bandits'
  campId: number
  members: number
  loot: number
  targetId: number | null
  repathAt: number
}

export interface Animal extends EntityBase {
  kind: 'animal'
  species: Species
  ageDays: number
  hunger: number
  ownerId: number | null
  targetId: number | null
  repathAt: number
}

export interface Ship extends EntityBase {
  kind: 'ship'
  name: string
  portId: number | null
  destId: number | null
  cargo: Good | null
  gold: number
}

export interface Monster extends EntityBase {
  kind: 'dragon' | 'serpent'
  name: string
  homeX: number
  homeY: number
  targetPlaceId: number | null
  leaveAt: number
}

export type Entity = Caravan | Party | Bandits | Animal | Ship | Monster
export type EntityKind = Entity['kind']

export interface PlaceState {
  id: number
  wealth: number
  food: number
  population: number
  plagueUntil: number
  festivalUntil: number
  clearedUntil: number
  exploredUntil: number
  burnedUntil: number
  eruptUntil: number
  treasure: number
}

export interface Battle {
  id: number
  x: number
  y: number
  sideA: number[]
  sideB: number[]
  startedAt: number
}

export interface TimedCell {
  cell: number
  until: number
}

export type LogKind = 'trade' | 'battle' | 'nature' | 'event' | 'weather' | 'party'

export interface LogEntry {
  time: number
  kind: LogKind
  text: string
}

export interface SimStats {
  trades: number
  battles: number
  tamed: number
  captured: number
  births: number
  deaths: number
  events: number
}

export interface SimState {
  version: 1
  seed: string
  width: number
  height: number
  rngState: number
  time: number
  nextId: number
  weather: WeatherState
  places: PlaceState[]
  entities: Entity[]
  battles: Battle[]
  fires: TimedCell[]
  scorched: TimedCell[]
  wildfire: { burned: number; near: string } | null
  log: LogEntry[]
  stats: SimStats
}

export type EffectKind =
  | 'battle'
  | 'trade'
  | 'tame'
  | 'capture'
  | 'skull'
  | 'treasure'
  | 'fire'
  | 'levelup'
  | 'meteor'

export interface Effect {
  kind: EffectKind
  x: number
  y: number
}

export type MoveProfile = 'caravan' | 'foot' | 'animal' | 'ship'

export interface PathRequest {
  cacheKey?: string
  maxExpand?: number
}

/** 模擬的共用工具.各子系統只透過這個介面操作狀態. */
export interface SimContext {
  world: World
  state: SimState
  rng: Rng
  get(id: number): Entity | undefined
  add(entity: Entity): void
  nextId(): number
  remove(id: number): void
  log(kind: LogKind, text: string): void
  fx(kind: EffectKind, x: number, y: number): void
  place(id: number): Place
  placeState(id: number): PlaceState
  path(profile: MoveProfile, from: Point, to: Point, request?: PathRequest): Point[] | null
  /** 港口前方的水面停泊點. */
  berth(placeId: number): Point
  nearName(x: number, y: number): string
}
