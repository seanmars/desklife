export const MINUTES_PER_DAY = 1440
export const DAYS_PER_SEASON = 6
export const SEASONS = ['spring', 'summer', 'autumn', 'winter'] as const
export type Season = (typeof SEASONS)[number]

export function dayOf(time: number): number {
  return Math.floor(time / MINUTES_PER_DAY) + 1
}

export function hourOf(time: number): number {
  return (time % MINUTES_PER_DAY) / 60
}

export function seasonOf(time: number): Season {
  return SEASONS[Math.floor(time / MINUTES_PER_DAY / DAYS_PER_SEASON) % SEASONS.length]!
}

/** 夏天白天較長,冬天較短. */
function dayBounds(time: number): [number, number] {
  const shift = { spring: 0, summer: 1, autumn: 0, winter: -1 }[seasonOf(time)]
  return [6 - shift, 19 + shift]
}

/** 0 = 深夜,1 = 正午.日出與日落各有 2 小時過渡. */
export function daylight(time: number): number {
  const hour = hourOf(time)
  const [rise, set] = dayBounds(time)
  if (hour < rise - 1 || hour > set + 1) return 0
  if (hour < rise + 1) return (hour - (rise - 1)) / 2
  if (hour > set - 1) return 1 - (hour - (set - 1)) / 2
  return 1
}

export function isNight(time: number): boolean {
  return daylight(time) < 0.25
}

export function formatClock(time: number): string {
  const minutes = Math.floor(time % MINUTES_PER_DAY)
  const hh = String(Math.floor(minutes / 60)).padStart(2, '0')
  const mm = String(minutes % 60).padStart(2, '0')
  return `${hh}:${mm}`
}

export function formatStamp(time: number): string {
  return `Day ${dayOf(time)}, ${formatClock(time)}`
}

/** 把每小時的機率換算成 hours 小時內至少發生一次的機率. */
export function chanceOver(perHour: number, hours: number): number {
  return 1 - (1 - Math.min(1, Math.max(0, perHour))) ** hours
}
