import type { Rng } from './random'
import type { Species } from './species'
import type { Good, Place, PlaceKind, Point, Road, World } from './types'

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

export type CrewJob = 'road' | 'found' | 'upgrade' | 'colony'

/** 工程隊:由國庫出資,負責鋪路,建立新聚落與升級聚落. */
export interface Crew extends EntityBase {
  kind: 'crew'
  job: CrewJob
  /** travel: 前往工地;sail: 搭船前往海外;road: 沿 route 鋪路;build: 在工地施工. */
  phase: 'travel' | 'sail' | 'road' | 'build'
  homeId: number
  /** road: 終點聚落;upgrade: 要升級的聚落. */
  targetId: number | null
  /** found 與 colony: 新聚落的位置. */
  site: Point | null
  /** 新聚落沿用藍圖上的名字.沒有藍圖時為 null. */
  name: string | null
  /** found 與 upgrade 完工後的聚落類型. */
  placeKind: PlaceKind | null
  /** 要鋪設的道路,每一點是一格的中心. */
  route: Point[]
  /** route 中已經鋪好的點數. */
  done: number
}

/** 巡邏隊:在聚落與瞭望塔之間巡邏,驅逐盜匪與猛獸. */
export interface Guards extends EntityBase {
  kind: 'guards'
  homeId: number
  members: number
  destId: number | null
  targetId: number | null
  repathAt: number
  /** 役期結束的時間. */
  until: number
}

/** 漁船:在港口附近的水域捕魚,把漁獲帶回港口. */
export interface Fisher extends EntityBase {
  kind: 'fisher'
  portId: number
}

export type Entity = Caravan | Party | Bandits | Animal | Ship | Monster | Crew | Guards | Fisher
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
  /** 伐木場已經砍掉的樹木數量. */
  felled?: number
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

export type LogKind = 'trade' | 'battle' | 'nature' | 'event' | 'weather' | 'party' | 'growth'

/**
 * 世界成長的狀態.地形由種子重建,但聚落與道路是模擬建出來的,所以都存在這裡.
 * 模擬使用的 World 直接引用 places 與 roads 這兩個陣列.
 */
export interface GrowthState {
  coin: number
  /** 累計收入與累計支出.支出決定世界等級. */
  earned: number
  spent: number
  level: number
  nextIncomeAt: number
  places: Place[]
  roads: Road[]
  /** 每次地圖改變就加一,畫面用它判斷是否要重畫靜態圖層. */
  revision: number
}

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
  version: 2
  seed: string
  width: number
  height: number
  rngState: number
  time: number
  /**
   * 第 1 天 00:00 對應的 time.開局的季節是隨機的,而季節由 time 決定,
   * 所以 time 不是從 0 開始.顯示日期時要先減掉 epoch.
   */
  epoch: number
  /** 下一次執行週期流程 (生態,經濟,成長,事件,火災) 的 time. */
  nextPulse: number
  /** 上一次執行週期流程的 time.流程的效果依兩次之間的時間縮放. */
  lastPulse: number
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
  growth: GrowthState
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
  | 'coin'
  | 'build'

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
  /** worldgen 規劃的聚落地點.模擬把它當成適合建設的候選地點. */
  blueprint: readonly Place[]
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
  /** 把新聚落加進世界.place.id 必須等於目前的聚落數量. */
  addPlace(place: Place, placeState: PlaceState): void
  /** 道路或聚落改變後呼叫,清掉快取的路徑. */
  invalidatePaths(): void
  path(profile: MoveProfile, from: Point, to: Point, request?: PathRequest): Point[] | null
  /** 港口前方的水面停泊點. */
  berth(placeId: number): Point
  nearName(x: number, y: number): string
}
