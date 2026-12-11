import type { SimState } from './simTypes'

/** 手動存檔 (Save 與 Load 按鈕) 的位置. */
export const SAVE_KEY = 'desklife.parchment-world.save'
/** 自動存檔的位置.和手動存檔分開,自動存檔才不會蓋掉手動存檔. */
export const AUTOSAVE_KEY = 'desklife.parchment-world.autosave'

/** 世界寬高的上限.超過的存檔會讓 worldgen 配置過大的陣列. */
const MAX_WORLD_SIZE = 1024

export interface SaveFile {
  format: 'parchment-world'
  savedAt: number
  state: SimState
}

/**
 * 只保存種子與動態狀態.地形與裝飾能從種子重建,聚落與道路存在 state.growth.
 */
export function serializeState(state: SimState, savedAt = Date.now()): string {
  const file: SaveFile = { format: 'parchment-world', savedAt, state }
  return JSON.stringify(file)
}

export function deserializeState(json: string): SimState {
  const data: unknown = JSON.parse(json)
  if (!isRecord(data) || data.format !== 'parchment-world' || !isRecord(data.state)) {
    throw new Error('Not a Parchment World save file')
  }
  const state = data.state
  if (state.version !== 2) throw new Error(`Unsupported save version: ${String(state.version)}`)
  if (
    typeof state.seed !== 'string' ||
    typeof state.time !== 'number' ||
    typeof state.rngState !== 'number'
  ) {
    throw new Error('Save file is missing seed, time or rngState')
  }
  // 模擬每個 tick 都會讀這些欄位.缺少任何一個,載入後就會在執行中當掉.
  if (!isWorldSize(state.width) || !isWorldSize(state.height)) {
    throw new Error('Save file has an invalid world size')
  }
  if (typeof state.nextId !== 'number') throw new Error('Save file is missing nextId')
  const weather = state.weather
  if (
    !isRecord(weather) ||
    typeof weather.kind !== 'string' ||
    typeof weather.until !== 'number' ||
    typeof weather.windAngle !== 'number'
  ) {
    throw new Error('Save file is missing the weather state')
  }
  if (!isRecord(state.stats)) throw new Error('Save file is missing the stats')
  for (const key of ['places', 'entities', 'battles', 'fires', 'scorched', 'log'] as const) {
    if (!Array.isArray(state[key])) throw new Error(`Save file field "${key}" must be an array`)
  }
  const growth = state.growth
  if (!isRecord(growth) || !Array.isArray(growth.places) || !Array.isArray(growth.roads)) {
    throw new Error('Save file is missing the growth state')
  }
  return state as unknown as SimState
}

export function saveToStorage(storage: Storage, state: SimState, key = SAVE_KEY): void {
  storage.setItem(key, serializeState(state))
}

export function loadFromStorage(storage: Storage, key = SAVE_KEY): SimState | null {
  const json = storage.getItem(key)
  if (!json) return null
  try {
    return deserializeState(json)
  } catch {
    return null
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null
}

function isWorldSize(value: unknown): value is number {
  return Number.isInteger(value) && (value as number) >= 1 && (value as number) <= MAX_WORLD_SIZE
}
