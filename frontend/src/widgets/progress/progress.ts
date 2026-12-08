const SECONDS_PER_DAY = 86_400

export function dayProgress(date: Date): number {
  const seconds = date.getHours() * 3600 + date.getMinutes() * 60 + date.getSeconds()
  return Math.min(100, Math.max(0, (seconds / SECONDS_PER_DAY) * 100))
}

export function yearProgress(date: Date): number {
  const start = new Date(date.getFullYear(), 0, 1).getTime()
  const end = new Date(date.getFullYear() + 1, 0, 1).getTime()
  return Math.min(100, Math.max(0, ((date.getTime() - start) / (end - start)) * 100))
}
