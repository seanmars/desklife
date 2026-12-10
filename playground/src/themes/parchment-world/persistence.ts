import type { SimState } from './simTypes'

export const SAVE_KEY = 'desklife.parchment-world.save'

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
  for (const key of ['places', 'entities', 'battles', 'fires', 'scorched', 'log'] as const) {
    if (!Array.isArray(state[key])) throw new Error(`Save file field "${key}" must be an array`)
  }
  const growth = state.growth
  if (!isRecord(growth) || !Array.isArray(growth.places) || !Array.isArray(growth.roads)) {
    throw new Error('Save file is missing the growth state')
  }
  return state as unknown as SimState
}

export function saveToStorage(storage: Storage, state: SimState): void {
  storage.setItem(SAVE_KEY, serializeState(state))
}

export function loadFromStorage(storage: Storage): SimState | null {
  const json = storage.getItem(SAVE_KEY)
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
