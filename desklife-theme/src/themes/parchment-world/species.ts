import type { Biome, SpriteName } from './types'

export const SPECIES_LIST = [
  'deer',
  'horse',
  'sheep',
  'boar',
  'goat',
  'camel',
  'wolf',
  'bear',
] as const
export type Species = (typeof SPECIES_LIST)[number]

/** mount: 馴服後當坐騎;companion: 馴服後一起戰鬥;capture: 捕捉後送到農場. */
export type TameKind = 'mount' | 'companion' | 'capture' | null

export interface SpeciesInfo {
  label: string
  predator: boolean
  /** 每小時移動格數. */
  speed: number
  power: number
  hp: number
  lifespanDays: number
  /** 每小時每隻的繁殖率,實際值再乘上 logistic 與季節係數. */
  breedRate: number
  herd: [number, number]
  tame: TameKind
  prey: Species[]
  habitat: Partial<Record<Biome, number>>
  /** 每幾格加權棲地可以養活一隻. */
  cellsPerAnimal: number
  maxCapacity: number
  sprite: SpriteName
  size: number
}

export const SPECIES: Record<Species, SpeciesInfo> = {
  deer: {
    label: 'deer',
    predator: false,
    speed: 2.6,
    power: 1.5,
    hp: 8,
    lifespanDays: 30,
    breedRate: 0.02,
    herd: [2, 4],
    tame: 'capture',
    prey: [],
    habitat: { forest: 1, plains: 0.4, taiga: 0.5, hills: 0.3 },
    cellsPerAnimal: 110,
    maxCapacity: 22,
    sprite: 'deer',
    size: 1.3,
  },
  horse: {
    label: 'wild horse',
    predator: false,
    speed: 3.4,
    power: 2.5,
    hp: 10,
    lifespanDays: 40,
    breedRate: 0.015,
    herd: [2, 5],
    tame: 'mount',
    prey: [],
    habitat: { plains: 1, hills: 0.4, desert: 0.2 },
    cellsPerAnimal: 130,
    maxCapacity: 16,
    sprite: 'horse',
    size: 1.4,
  },
  sheep: {
    label: 'wild sheep',
    predator: false,
    speed: 1.6,
    power: 1,
    hp: 6,
    lifespanDays: 25,
    breedRate: 0.02,
    herd: [3, 5],
    tame: 'capture',
    prey: [],
    habitat: { hills: 1, plains: 0.5, mountain: 0.2 },
    cellsPerAnimal: 120,
    maxCapacity: 18,
    sprite: 'sheep',
    size: 1.05,
  },
  boar: {
    label: 'boar',
    predator: false,
    speed: 2.2,
    power: 4,
    hp: 12,
    lifespanDays: 25,
    breedRate: 0.018,
    herd: [1, 3],
    tame: 'capture',
    prey: [],
    habitat: { forest: 0.8, swamp: 1, taiga: 0.3 },
    cellsPerAnimal: 140,
    maxCapacity: 14,
    sprite: 'boar',
    size: 1.15,
  },
  goat: {
    label: 'mountain goat',
    predator: false,
    speed: 2.4,
    power: 2,
    hp: 7,
    lifespanDays: 28,
    breedRate: 0.016,
    herd: [2, 4],
    tame: 'capture',
    prey: [],
    habitat: { mountain: 1, snow: 0.5, hills: 0.3 },
    cellsPerAnimal: 150,
    maxCapacity: 12,
    sprite: 'goat',
    size: 1.1,
  },
  camel: {
    label: 'camel',
    predator: false,
    speed: 2.2,
    power: 3,
    hp: 12,
    lifespanDays: 45,
    breedRate: 0.012,
    herd: [2, 4],
    tame: 'capture',
    prey: [],
    habitat: { desert: 1 },
    cellsPerAnimal: 140,
    maxCapacity: 10,
    sprite: 'camel',
    size: 1.5,
  },
  wolf: {
    label: 'wolf',
    predator: true,
    speed: 3.2,
    power: 5,
    hp: 12,
    lifespanDays: 30,
    breedRate: 0.01,
    herd: [2, 3],
    tame: 'companion',
    prey: ['deer', 'sheep', 'boar', 'horse', 'goat'],
    habitat: { taiga: 1, forest: 0.6, hills: 0.4, snow: 0.2 },
    cellsPerAnimal: 280,
    maxCapacity: 9,
    sprite: 'wolf',
    size: 1.2,
  },
  bear: {
    label: 'bear',
    predator: true,
    speed: 2.3,
    power: 10,
    hp: 30,
    lifespanDays: 50,
    breedRate: 0.005,
    herd: [1, 1],
    tame: null,
    prey: ['deer', 'boar', 'sheep'],
    habitat: { taiga: 0.8, forest: 0.5, mountain: 0.3 },
    cellsPerAnimal: 420,
    maxCapacity: 5,
    sprite: 'bear',
    size: 1.5,
  },
}
