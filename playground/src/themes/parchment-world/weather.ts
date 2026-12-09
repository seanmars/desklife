import { seasonOf, type Season } from './clock'
import type { SimContext, WeatherKind } from './simTypes'

const WEIGHTS: Record<Season, Partial<Record<WeatherKind, number>>> = {
  spring: { clear: 4, cloudy: 3, rain: 3, storm: 0.6, fog: 1.2 },
  summer: { clear: 6, cloudy: 2, rain: 1.2, storm: 1, fog: 0.3 },
  autumn: { clear: 3, cloudy: 3, rain: 3, storm: 0.8, fog: 2 },
  winter: { clear: 3, cloudy: 3, snow: 4, storm: 0.3, fog: 1.5 },
}

const ANNOUNCE: Partial<Record<WeatherKind, string>> = {
  rain: 'Rain sweeps in from the sea.',
  storm: 'A thunderstorm rolls across the land.',
  snow: 'Snow begins to fall.',
  fog: 'A thick fog settles over the valleys.',
}

export function updateWeather(ctx: SimContext): void {
  const { state, rng } = ctx
  const weather = state.weather
  weather.windAngle += rng.range(-0.004, 0.004)
  if (state.time < weather.until) return
  const options = Object.entries(WEIGHTS[seasonOf(state.time)]).map(([kind, weight]) => ({
    weight: weight ?? 0,
    value: kind as WeatherKind,
  }))
  const next = rng.weighted(options) ?? 'clear'
  const changed = next !== weather.kind
  weather.kind = next
  weather.intensity = rng.range(0.4, 1)
  weather.until = state.time + rng.range(240, 840)
  const message = ANNOUNCE[next]
  if (changed && message) ctx.log('weather', message)
}

export function weatherSpeed(kind: WeatherKind): number {
  return { clear: 1, cloudy: 1, rain: 0.85, storm: 0.65, snow: 0.75, fog: 0.9 }[kind]
}

export function isWet(kind: WeatherKind): boolean {
  return kind === 'rain' || kind === 'storm' || kind === 'snow'
}
