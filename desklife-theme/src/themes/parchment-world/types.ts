export const BIOMES = [
  'deepSea',
  'sea',
  'plains',
  'forest',
  'taiga',
  'swamp',
  'desert',
  'hills',
  'mountain',
  'snow',
] as const
export type Biome = (typeof BIOMES)[number]

export function biomeIndex(biome: Biome): number {
  return BIOMES.indexOf(biome)
}

export function isWater(biome: Biome): boolean {
  return biome === 'deepSea' || biome === 'sea'
}

export const SPRITE_NAMES = [
  'mountain_1',
  'mountain_2',
  'mountain_3',
  'volcano',
  'hill_1',
  'hill_2',
  'forest_1',
  'forest_2',
  'tree_1',
  'pine_1',
  'swamp',
  'dunes',
  'village',
  'town',
  'castle',
  'port',
  'tower',
  'ruins',
  'mine',
  'farm',
  'camp',
  'lumber_camp',
  'pasture',
  'caravan',
  'party',
  'bandits',
  'ship',
  'builders',
  'settlers',
  'guards',
  'fishing_boat',
  'dragon',
  'sea_serpent',
  'deer',
  'wolf',
  'bear',
  'horse',
  'sheep',
  'boar',
  'goat',
  'camel',
  'birds',
  'icon_battle',
  'icon_trade',
  'icon_tame',
  'icon_skull',
  'icon_fire',
  'icon_treasure',
  'icon_build',
] as const
export type SpriteName = (typeof SPRITE_NAMES)[number]

export interface Point {
  x: number
  y: number
}

export const PLACE_KINDS = [
  'castle',
  'town',
  'village',
  'port',
  'farm',
  'mine',
  'lumber',
  'pasture',
  'ruins',
  'tower',
  'camp',
  'volcano',
] as const
export type PlaceKind = (typeof PLACE_KINDS)[number]

export const TRADE_KINDS: readonly PlaceKind[] = [
  'castle',
  'town',
  'village',
  'port',
  'farm',
  'mine',
  'lumber',
  'pasture',
]

export function isTradePlace(kind: PlaceKind): boolean {
  return TRADE_KINDS.includes(kind)
}

/** 有居民的聚落.農田,牧場,伐木場與礦場是附屬於聚落的產業地點. */
export function isTown(kind: PlaceKind): boolean {
  return kind === 'castle' || kind === 'town' || kind === 'village' || kind === 'port'
}

export const GOODS = ['grain', 'wood', 'fish', 'wool', 'ore', 'spice', 'tools'] as const
export type Good = (typeof GOODS)[number]

export const GOOD_VALUE: Record<Good, number> = {
  grain: 1,
  wood: 1.2,
  fish: 1.1,
  wool: 1.4,
  ore: 2,
  spice: 2.6,
  tools: 2.2,
}

export interface Place {
  id: number
  name: string
  kind: PlaceKind
  x: number
  y: number
  produces: Good | null
  landmass: number
}

export interface Road {
  from: number
  to: number
  points: Point[]
}

export interface River {
  points: Point[]
}

export interface Label {
  text: string
  x: number
  y: number
  /** 字高,單位是格. */
  size: number
  kind: 'region' | 'sea'
}

export interface Decor {
  sprite: SpriteName
  x: number
  y: number
  /** sprite 寬度,單位是格. */
  size: number
  flip: boolean
}

export interface WorldSummary {
  landShare: number
  biomeShare: Partial<Record<Biome, number>>
  resources: Partial<Record<Good, number>>
  opportunities: string[]
  challenges: string[]
}

export interface World {
  seed: string
  name: string
  width: number
  height: number
  seaLevel: number
  elevation: Float32Array
  relief: Float32Array
  biome: Uint8Array
  /** 陸地連通區塊 id,水域為 -1. */
  landmass: Int32Array
  /** 水域連通區塊 id,陸地為 -1. */
  waterBody: Int32Array
  waterBodySize: number[]
  river: Uint8Array
  road: Uint8Array
  rivers: River[]
  roads: Road[]
  places: Place[]
  labels: Label[]
  decor: Decor[]
  capacity: Record<string, number>
  summary: WorldSummary
}

export function cellIndex(world: World, x: number, y: number): number {
  const cx = Math.min(world.width - 1, Math.max(0, Math.floor(x)))
  const cy = Math.min(world.height - 1, Math.max(0, Math.floor(y)))
  return cy * world.width + cx
}

export function biomeAtCell(world: World, cell: number): Biome {
  return BIOMES[world.biome[cell] ?? 0] ?? 'deepSea'
}

export function biomeAt(world: World, x: number, y: number): Biome {
  return biomeAtCell(world, cellIndex(world, x, y))
}

export function cellCenter(world: World, cell: number): Point {
  return { x: (cell % world.width) + 0.5, y: Math.floor(cell / world.width) + 0.5 }
}
