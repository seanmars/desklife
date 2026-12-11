import type { Rng } from './random'

const PREFIX = [
  'Val',
  'Mont',
  'Font',
  'Ros',
  'Bel',
  'Cas',
  'Alb',
  'Mar',
  'Ser',
  'Lun',
  'Vel',
  'Cor',
  'Fer',
  'Ard',
  'Sol',
  'Pra',
  'Ter',
  'Bor',
  'Riv',
  'Ost',
  'Cal',
  'Mir',
  'Tor',
  'Ven',
]
const SUFFIX = [
  'dora',
  'tana',
  'luce',
  'vento',
  'mira',
  'sco',
  'nova',
  'gard',
  'ford',
  'helm',
  'ria',
  'nto',
  'lia',
  'vale',
  'stra',
  'berg',
  'mere',
  'wick',
  'esse',
  'ona',
]
const ADJ_STEMS = [
  'Seren',
  'Obscur',
  'Ventos',
  'Aure',
  'Florid',
  'Antiqu',
  'Umbros',
  'Gelid',
  'Magn',
  'Alt',
  'Nebulos',
  'Placid',
  'Tacit',
  'Ferre',
  'Argente',
  'Saxos',
  'Fumos',
  'Lucid',
]

type Gender = 'm' | 'f' | 'n' | 'mp' | 'fp'
const ENDING: Record<Gender, string> = { m: 'us', f: 'a', n: 'um', mp: 'i', fp: 'ae' }

export type RegionKind =
  | 'forest'
  | 'taiga'
  | 'plains'
  | 'hills'
  | 'desert'
  | 'mountain'
  | 'swamp'
  | 'sea'
  | 'bay'
  | 'lake'

const REGION_NOUNS: Record<RegionKind, [string, Gender][]> = {
  forest: [
    ['Nemus', 'n'],
    ['Silva', 'f'],
  ],
  taiga: [
    ['Silva', 'f'],
    ['Nemus', 'n'],
  ],
  plains: [
    ['Campus', 'm'],
    ['Terra', 'f'],
  ],
  hills: [['Colles', 'mp']],
  desert: [
    ['Regio', 'f'],
    ['Arenae', 'fp'],
  ],
  mountain: [['Montes', 'mp']],
  swamp: [['Palus', 'f']],
  sea: [['Mare', 'n']],
  bay: [['Sinus', 'm']],
  lake: [['Lacus', 'm']],
}

function unique(rng: Rng, used: Set<string>, make: () => string): string {
  for (let i = 0; i < 40; i++) {
    const name = make()
    if (!used.has(name)) {
      used.add(name)
      return name
    }
  }
  const fallback = `${make()} ${used.size}`
  used.add(fallback)
  return fallback
}

export function placeName(rng: Rng, used: Set<string>): string {
  return unique(rng, used, () => rng.pick(PREFIX) + rng.pick(SUFFIX))
}

export function regionName(rng: Rng, used: Set<string>, kind: RegionKind): string {
  return unique(rng, used, () => {
    const [noun, gender] = rng.pick(REGION_NOUNS[kind])
    return `${noun} ${rng.pick(ADJ_STEMS)}${ENDING[gender]}`
  })
}

export function worldName(rng: Rng, capital: string): string {
  return `${rng.pick(['Regnum', 'Terra', 'Imperium', 'Principatus'])} ${capital}`
}

const PARTY_ADJ = [
  'Silver',
  'Iron',
  'Wandering',
  'Crimson',
  'Golden',
  'Grey',
  'Oaken',
  'Lucky',
  'Last',
  'Amber',
]
const PARTY_NOUN = [
  'Lanterns',
  'Blades',
  'Hawks',
  'Company',
  'Wardens',
  'Pilgrims',
  'Shields',
  'Foxes',
  'Ravens',
  'Oaths',
]

export function partyName(rng: Rng): string {
  return `The ${rng.pick(PARTY_ADJ)} ${rng.pick(PARTY_NOUN)}`
}

const SHIPS = [
  'Gull',
  'Maribel',
  'Brine Rose',
  'Wayfarer',
  'Swift',
  'Albatross',
  'Morning Star',
  'Kestrel',
  'Tidecaller',
]

export function shipName(rng: Rng): string {
  return `the ${rng.pick(SHIPS)}`
}

export function monsterName(rng: Rng): string {
  const first = rng.pick(['Aur', 'Sca', 'Mor', 'Ixa', 'Vel', 'Thra', 'Ka', 'Zor'])
  const last = rng.pick(['thax', 'grim', 'vorn', 'zael', 'drix', 'mora'])
  return `${first}${last} the ${rng.pick(['Ashen', 'Red', 'Old', 'Ember-Eyed', 'Gilded'])}`
}
