/** 可序列化的 mulberry32 亂數產生器.`state` 存進存檔,載入後可以接續同一串亂數. */
export class Rng {
  state: number

  constructor(state: number) {
    this.state = state >>> 0
  }

  next(): number {
    this.state = (this.state + 0x6d2b79f5) >>> 0
    let t = this.state
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }

  range(min: number, max: number): number {
    return min + this.next() * (max - min)
  }

  /** 包含 min 與 max 的整數. */
  int(min: number, max: number): number {
    return Math.floor(this.range(min, max + 1))
  }

  chance(probability: number): boolean {
    return this.next() < probability
  }

  pick<T>(items: readonly T[]): T {
    if (items.length === 0) throw new Error('Rng.pick: empty list')
    return items[Math.floor(this.next() * items.length)] as T
  }

  weighted<T>(items: readonly { weight: number; value: T }[]): T | null {
    const total = items.reduce((sum, item) => sum + Math.max(item.weight, 0), 0)
    if (total <= 0) return null
    let roll = this.next() * total
    for (const item of items) {
      roll -= Math.max(item.weight, 0)
      if (roll <= 0) return item.value
    }
    return items[items.length - 1]?.value ?? null
  }
}

/** FNV-1a: 把任意字串種子轉成 32-bit 數字. */
export function hashSeed(seed: string): number {
  let hash = 0x811c9dc5
  for (let i = 0; i < seed.length; i++) {
    hash ^= seed.charCodeAt(i)
    hash = Math.imul(hash, 0x01000193)
  }
  return hash >>> 0
}

export function randomSeed(): string {
  return Math.random().toString(36).slice(2, 8)
}
