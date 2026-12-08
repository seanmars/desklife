import type { OptionValues } from '@/shared/types/wallpaper'

export function optionNumber(options: OptionValues, key: string, fallback: number): number {
  const value = Number(options[key])
  return Number.isFinite(value) ? value : fallback
}

export function optionString(options: OptionValues, key: string, fallback: string): string {
  const value = options[key]
  return value == null ? fallback : String(value)
}

export function optionBoolean(options: OptionValues, key: string, fallback: boolean): boolean {
  const value = options[key]
  return typeof value === 'boolean' ? value : fallback
}

export function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value))
}
