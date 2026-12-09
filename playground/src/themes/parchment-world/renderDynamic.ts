import type { Sprites } from './assets'
import { daylight, seasonOf } from './clock'
import { lerp, smoothstep } from './math'
import { drawSprite, PLACE_SPRITE } from './renderStatic'
import type { Simulation } from './simulation'
import type { Effect, EffectKind, Entity } from './simTypes'
import { SPECIES } from './species'
import { cellCenter, isTradePlace, type SpriteName } from './types'
import { applyWorldTransform, type Viewport } from './view'

const FX_LIFE = 2.6
const FX_SPRITE: Partial<Record<EffectKind, SpriteName>> = {
  battle: 'icon_battle',
  trade: 'icon_trade',
  tame: 'icon_tame',
  capture: 'icon_tame',
  skull: 'icon_skull',
  treasure: 'icon_treasure',
  fire: 'icon_fire',
}

interface ActiveEffect extends Effect {
  born: number
}

interface Cloud {
  x: number
  y: number
  size: number
  alpha: number
  fade: number
  flip: boolean
}

interface Drop {
  x: number
  y: number
  speed: number
  size: number
}

interface Flash {
  until: number
  strength: number
}

export interface EntityLook {
  sprite: SpriteName
  size: number
}

export function entityLook(e: Entity): EntityLook {
  switch (e.kind) {
    case 'caravan':
      return { sprite: 'caravan', size: 3.2 }
    case 'party':
      return { sprite: 'party', size: 3 }
    case 'bandits':
      return { sprite: 'bandits', size: 2.8 }
    case 'ship':
      return { sprite: 'ship', size: 3.8 }
    case 'dragon':
      return { sprite: 'dragon', size: 7 }
    case 'serpent':
      return { sprite: 'sea_serpent', size: 4.6 }
    case 'animal':
      return { sprite: SPECIES[e.species].sprite, size: SPECIES[e.species].size * 1.5 }
  }
}

const CLOUDS_BY_WEATHER = { clear: 2, cloudy: 9, rain: 11, storm: 13, snow: 9, fog: 5 }

export interface DynamicLayer {
  addEffects(effects: Effect[], now: number): void
  draw(
    ctx: CanvasRenderingContext2D,
    sim: Simulation,
    view: Viewport,
    now: number,
    dt: number,
    hoverId: number | null,
  ): void
}

export function createDynamicLayer(sprites: Sprites): DynamicLayer {
  let effects: ActiveEffect[] = []
  let clouds: Cloud[] = []
  const drops: Drop[] = []
  let flash: Flash = { until: 0, strength: 0 }
  let nextLightning = 0
  const birds = [
    { x: 20, y: 30, vx: 0.9, vy: 0.15 },
    { x: 140, y: 70, vx: -0.7, vy: -0.1 },
  ]

  function updateClouds(sim: Simulation, dt: number): void {
    const { world, state } = sim
    const wind = state.weather.windAngle
    const vx = Math.cos(wind) * 0.35
    const vy = Math.sin(wind) * 0.15
    const target = CLOUDS_BY_WEATHER[state.weather.kind]
    while (clouds.length < target) {
      clouds.push({
        x: Math.random() * world.width,
        y: Math.random() * world.height,
        size: 7 + Math.random() * 8,
        alpha: 0,
        fade: 1,
        flip: Math.random() < 0.5,
      })
    }
    let visible = 0
    for (const cloud of clouds) {
      if (cloud.fade > 0 && visible >= target) cloud.fade = -1
      if (cloud.fade > 0) visible++
      cloud.alpha = Math.min(0.9, Math.max(0, cloud.alpha + cloud.fade * dt * 0.25))
      cloud.x += vx * dt
      cloud.y += vy * dt
      const margin = cloud.size
      if (cloud.x > world.width + margin) cloud.x = -margin
      if (cloud.x < -margin) cloud.x = world.width + margin
      if (cloud.y > world.height + margin) cloud.y = -margin
      if (cloud.y < -margin) cloud.y = world.height + margin
    }
    clouds = clouds.filter((c) => c.fade > 0 || c.alpha > 0)
  }

  function drawEntities(
    ctx: CanvasRenderingContext2D,
    sim: Simulation,
    now: number,
    hoverId: number | null,
  ): void {
    const night = 1 - daylight(sim.state.time)
    const sorted = [...sim.state.entities].sort((a, b) => a.y - b.y)
    for (const e of sorted) {
      const look = entityLook(e)
      const flying = e.kind === 'dragon'
      const fighting = e.battleId !== null
      const bob = e.moving ? Math.abs(Math.sin(now * 9 + e.id)) * 0.12 : 0
      const shake = fighting ? Math.sin(now * 30 + e.id) * 0.08 : 0
      const lift = flying ? 2.2 + Math.sin(now * 2 + e.id) * 0.3 : 0
      const x = e.x + shake
      const y = e.y + 0.4

      ctx.fillStyle = flying ? 'rgba(50,30,15,0.18)' : 'rgba(50,30,15,0.22)'
      ctx.beginPath()
      ctx.ellipse(x, y, look.size * (flying ? 0.35 : 0.3), look.size * 0.08, 0, 0, Math.PI * 2)
      ctx.fill()

      if (e.state === 'camp') drawCampfire(ctx, x + 0.8 * e.facing, y, now, night)
      if (e.kind === 'ship' && e.state === 'docked') ctx.globalAlpha = 0.85
      drawSprite(ctx, sprites.get(look.sprite), x, y - bob - lift, look.size, e.facing < 0)
      ctx.globalAlpha = 1

      if (e.kind === 'party') {
        const icon =
          e.state === 'taming' ? 'icon_tame' : e.state === 'exploring' ? 'icon_treasure' : null
        if (icon)
          drawSprite(
            ctx,
            sprites.get(icon),
            x,
            y - look.size - 0.2 - Math.abs(Math.sin(now * 3)) * 0.3,
            0.9,
          )
      }
      if (e.id === hoverId) {
        ctx.save()
        ctx.strokeStyle = 'rgba(120,30,20,0.85)'
        ctx.lineWidth = 0.08
        ctx.setLineDash([0.3, 0.2])
        ctx.beginPath()
        ctx.ellipse(x, y, look.size * 0.6, look.size * 0.22, 0, 0, Math.PI * 2)
        ctx.stroke()
        ctx.restore()
      }
    }
  }

  function drawCampfire(
    ctx: CanvasRenderingContext2D,
    x: number,
    y: number,
    now: number,
    night: number,
  ): void {
    const flicker = 0.8 + Math.sin(now * 13 + x) * 0.2
    ctx.fillStyle = `rgba(230,120,40,${0.5 + night * 0.4})`
    ctx.beginPath()
    ctx.ellipse(x, y - 0.15 * flicker, 0.14, 0.24 * flicker, 0, 0, Math.PI * 2)
    ctx.fill()
  }

  function drawWorldState(ctx: CanvasRenderingContext2D, sim: Simulation, now: number): void {
    const { world, state } = sim
    for (const s of state.scorched) {
      const p = cellCenter(world, s.cell)
      const gradient = ctx.createRadialGradient(p.x, p.y, 0, p.x, p.y, 0.95)
      gradient.addColorStop(0, 'rgba(45,30,20,0.42)')
      gradient.addColorStop(1, 'rgba(45,30,20,0)')
      ctx.fillStyle = gradient
      ctx.fillRect(p.x - 1, p.y - 1, 2, 2)
    }
    const fire = sprites.get('icon_fire')
    for (const f of state.fires) {
      const p = cellCenter(world, f.cell)
      const flicker = 0.85 + Math.sin(now * 11 + f.cell) * 0.15
      drawSprite(ctx, fire, p.x, p.y + 0.4, 1.1 * flicker)
    }
    for (const place of world.places) {
      const ps = state.places[place.id]
      if (!ps) continue
      const top = place.y + 1 - PLACE_SPRITE[place.kind].size * 0.8
      if (ps.burnedUntil > state.time || ps.eruptUntil > state.time)
        drawSmoke(ctx, place.x, top, now, ps.eruptUntil > state.time ? 1.8 : 1)
      if (ps.festivalUntil > state.time) drawPennants(ctx, place.x, top, now)
      if (ps.plagueUntil > state.time) {
        ctx.globalAlpha = 0.55 + Math.sin(now * 2) * 0.2
        drawSprite(ctx, sprites.get('icon_skull'), place.x + 1.6, top + 0.6, 0.9)
        ctx.globalAlpha = 1
      }
    }
  }

  function drawSmoke(
    ctx: CanvasRenderingContext2D,
    x: number,
    y: number,
    now: number,
    scale: number,
  ): void {
    for (let i = 0; i < 6; i++) {
      const t = (now * 0.25 + i / 6) % 1
      ctx.fillStyle = `rgba(70,60,55,${(0.35 * (1 - t)).toFixed(3)})`
      ctx.beginPath()
      ctx.arc(
        x + Math.sin(t * 6 + i) * 0.5 * scale,
        y - t * 3 * scale,
        (0.3 + t * 0.8) * scale,
        0,
        Math.PI * 2,
      )
      ctx.fill()
    }
  }

  function drawPennants(ctx: CanvasRenderingContext2D, x: number, y: number, now: number): void {
    const colors = ['#b33a2a', '#d9a23a', '#3a6a8a']
    for (let i = 0; i < 5; i++) {
      const a = now * 1.5 + (i / 5) * Math.PI * 2
      ctx.fillStyle = colors[i % colors.length]!
      ctx.beginPath()
      const px = x + Math.cos(a) * 1.8
      const py = y + Math.sin(a) * 0.5
      ctx.moveTo(px, py)
      ctx.lineTo(px + 0.35, py + 0.12)
      ctx.lineTo(px, py + 0.25)
      ctx.fill()
    }
  }

  function drawBattles(ctx: CanvasRenderingContext2D, sim: Simulation, now: number): void {
    const swords = sprites.get('icon_battle')
    for (const battle of sim.state.battles) {
      for (let i = 0; i < 5; i++) {
        const t = (now * 0.9 + i / 5) % 1
        ctx.fillStyle = `rgba(120,95,65,${(0.3 * (1 - t)).toFixed(3)})`
        ctx.beginPath()
        ctx.arc(
          battle.x + Math.cos(i * 2.4) * (0.4 + t),
          battle.y + 0.3 - t * 0.4,
          0.2 + t * 0.4,
          0,
          Math.PI * 2,
        )
        ctx.fill()
      }
      const pulse = 1.1 + Math.sin(now * 6) * 0.15
      drawSprite(ctx, swords, battle.x, battle.y - 1.4, pulse)
    }
  }

  function drawEffects(ctx: CanvasRenderingContext2D, now: number): void {
    effects = effects.filter((fx) => now - fx.born < FX_LIFE)
    for (const fx of effects) {
      const t = (now - fx.born) / FX_LIFE
      if (fx.kind === 'meteor') {
        const head = Math.min(t * 2.5, 1)
        const sx = fx.x + 14 * (1 - head)
        const sy = fx.y - 18 * (1 - head)
        ctx.strokeStyle = `rgba(255,230,160,${(1 - t).toFixed(3)})`
        ctx.lineWidth = 0.25
        ctx.beginPath()
        ctx.moveTo(sx, sy)
        ctx.lineTo(sx + 4, sy - 5)
        ctx.stroke()
        continue
      }
      if (fx.kind === 'levelup') {
        ctx.globalAlpha = 1 - t
        ctx.fillStyle = 'rgb(120,40,20)'
        ctx.font = 'italic 700 1px Georgia, serif'
        ctx.textAlign = 'center'
        ctx.fillText('Level up!', fx.x, fx.y - 2 - t * 1.5)
        ctx.globalAlpha = 1
        continue
      }
      const sprite = FX_SPRITE[fx.kind]
      if (!sprite) continue
      ctx.globalAlpha = Math.min(1, (1 - t) * 1.6)
      drawSprite(ctx, sprites.get(sprite), fx.x, fx.y - 1.2 - t * 1.6, fx.kind === 'fire' ? 1 : 1.2)
      ctx.globalAlpha = 1
    }
  }

  function drawBirds(ctx: CanvasRenderingContext2D, sim: Simulation, dt: number): void {
    const image = sprites.get('birds')
    for (const bird of birds) {
      bird.x += bird.vx * dt
      bird.y += bird.vy * dt + Math.sin(bird.x * 0.3) * 0.01
      if (bird.x > sim.world.width + 5) bird.x = -5
      if (bird.x < -5) bird.x = sim.world.width + 5
      if (bird.y < 5 || bird.y > sim.world.height - 5) bird.vy = -bird.vy
      drawSprite(ctx, image, bird.x, bird.y, 1.6, bird.vx < 0)
    }
  }

  function drawClouds(ctx: CanvasRenderingContext2D): void {
    const image = sprites.get('cloud')
    for (const cloud of clouds) {
      ctx.globalAlpha = cloud.alpha * 0.35
      ctx.fillStyle = 'rgb(60,40,25)'
      ctx.beginPath()
      ctx.ellipse(
        cloud.x + 1.5,
        cloud.y + 2.5,
        cloud.size * 0.4,
        cloud.size * 0.18,
        0,
        0,
        Math.PI * 2,
      )
      ctx.fill()
      ctx.globalAlpha = cloud.alpha
      drawSprite(ctx, image, cloud.x, cloud.y, cloud.size, cloud.flip)
    }
    ctx.globalAlpha = 1
  }

  function drawLighting(
    ctx: CanvasRenderingContext2D,
    sim: Simulation,
    view: Viewport,
    now: number,
  ): void {
    const { state, world } = sim
    const light = daylight(state.time)
    const warm = light > 0 && light < 1 ? 1 - Math.abs(light - 0.5) * 2 : 0
    const dim = { clear: 1, cloudy: 0.95, rain: 0.86, storm: 0.74, snow: 0.92, fog: 0.94 }[
      state.weather.kind
    ]
    const r = lerp(96, 255, light) * dim
    const g = lerp(104, 255, light) * dim
    const b = lerp(150, 255, light) * dim
    const tint = [lerp(r, 255, warm * 0.25), lerp(g, 175, warm * 0.3), lerp(b, 120, warm * 0.35)]
    ctx.setTransform(1, 0, 0, 1, 0, 0)
    ctx.globalCompositeOperation = 'multiply'
    ctx.fillStyle = `rgb(${tint.map((v) => Math.round(v)).join(',')})`
    ctx.fillRect(0, 0, view.width, view.height)
    const season = seasonOf(state.time)
    if (season === 'autumn') {
      ctx.fillStyle = 'rgb(255,238,212)'
      ctx.fillRect(0, 0, view.width, view.height)
    }
    ctx.globalCompositeOperation = 'source-over'
    if (season === 'winter') {
      ctx.fillStyle = 'rgba(214,224,240,0.14)'
      ctx.fillRect(0, 0, view.width, view.height)
    }

    const night = smoothstep(0.75, 0.1, light)
    if (night > 0.02) {
      applyWorldTransform(ctx, view)
      ctx.globalCompositeOperation = 'lighter'
      const glow = (x: number, y: number, radius: number, color: string, strength: number) => {
        const gradient = ctx.createRadialGradient(x, y, 0, x, y, radius)
        gradient.addColorStop(0, `rgba(${color},${(strength * night).toFixed(3)})`)
        gradient.addColorStop(1, `rgba(${color},0)`)
        ctx.fillStyle = gradient
        ctx.fillRect(x - radius, y - radius, radius * 2, radius * 2)
      }
      for (const place of world.places) {
        if (!isTradePlace(place.kind) && place.kind !== 'camp' && place.kind !== 'tower') continue
        const radius = place.kind === 'castle' ? 3.4 : place.kind === 'town' ? 3 : 2.2
        const flicker = 0.9 + Math.sin(now * 3 + place.id) * 0.06
        glow(place.x, place.y, radius, '255,170,80', 0.42 * flicker)
      }
      for (const f of state.fires) {
        const p = cellCenter(world, f.cell)
        glow(p.x, p.y, 2, '255,110,40', 0.6)
      }
      for (const e of state.entities) {
        if (e.state === 'camp') glow(e.x, e.y, 1.3, '255,150,60', 0.55)
      }
      ctx.globalCompositeOperation = 'source-over'
      ctx.setTransform(1, 0, 0, 1, 0, 0)
    }
  }

  function drawWeather(
    ctx: CanvasRenderingContext2D,
    sim: Simulation,
    view: Viewport,
    now: number,
    dt: number,
  ): void {
    const weather = sim.state.weather
    const kind = weather.kind
    const wanted = kind === 'rain' ? 260 : kind === 'storm' ? 420 : kind === 'snow' ? 220 : 0
    const count = Math.round(
      wanted * weather.intensity * Math.min(1, (view.width * view.height) / (1920 * 1080)),
    )
    while (drops.length < count) {
      drops.push({
        x: Math.random() * view.width,
        y: Math.random() * view.height,
        speed: 0.6 + Math.random() * 0.6,
        size: 0.6 + Math.random() * 0.8,
      })
    }
    drops.length = Math.min(drops.length, count)
    const wind = Math.cos(weather.windAngle)
    const unit = view.dpr
    ctx.setTransform(1, 0, 0, 1, 0, 0)
    if (kind === 'snow') {
      ctx.fillStyle = 'rgba(255,255,255,0.9)'
      ctx.strokeStyle = 'rgba(90,80,70,0.35)'
      ctx.lineWidth = 0.6 * unit
      for (const d of drops) {
        d.y += d.speed * 60 * unit * dt
        d.x += (wind * 25 + Math.sin(now + d.speed * 10) * 12) * unit * dt
        wrap(d, view)
        ctx.beginPath()
        ctx.arc(d.x, d.y, d.size * 2 * unit, 0, Math.PI * 2)
        ctx.fill()
        ctx.stroke()
      }
    } else if (drops.length) {
      ctx.strokeStyle = kind === 'storm' ? 'rgba(55,60,72,0.45)' : 'rgba(70,78,88,0.35)'
      ctx.lineWidth = 1 * unit
      ctx.beginPath()
      for (const d of drops) {
        d.y += d.speed * 900 * unit * dt
        d.x += wind * 180 * unit * dt
        wrap(d, view)
        ctx.moveTo(d.x, d.y)
        ctx.lineTo(d.x - wind * 6 * unit, d.y - 16 * d.size * unit)
      }
      ctx.stroke()
    }
    if (kind === 'fog') {
      for (let i = 0; i < 7; i++) {
        const x =
          ((now * 12 * unit + i * view.width * 0.37) % (view.width * 1.4)) - view.width * 0.2
        const y = view.height * ((i * 0.29) % 1)
        const r = view.width * 0.25
        const gradient = ctx.createRadialGradient(x, y, 0, x, y, r)
        gradient.addColorStop(0, `rgba(238,230,212,${(0.38 * weather.intensity).toFixed(3)})`)
        gradient.addColorStop(1, 'rgba(238,230,212,0)')
        ctx.fillStyle = gradient
        ctx.fillRect(x - r, y - r, r * 2, r * 2)
      }
    }
    if (kind === 'storm' && now > nextLightning) {
      flash = { until: now + 0.35, strength: 0.35 + Math.random() * 0.3 }
      nextLightning = now + 3 + Math.random() * 6
    }
    if (now < flash.until) {
      ctx.fillStyle = `rgba(255,252,235,${((flash.until - now) / 0.35) * flash.strength})`
      ctx.fillRect(0, 0, view.width, view.height)
    }
  }

  return {
    addEffects(newEffects, now) {
      for (const fx of newEffects) effects.push({ ...fx, born: now })
      if (effects.length > 80) effects = effects.slice(-80)
    },
    draw(ctx, sim, view, now, dt, hoverId) {
      updateClouds(sim, dt)
      applyWorldTransform(ctx, view)
      drawWorldState(ctx, sim, now)
      drawEntities(ctx, sim, now, hoverId)
      drawBattles(ctx, sim, now)
      drawEffects(ctx, now)
      drawBirds(ctx, sim, dt)
      drawClouds(ctx)
      drawLighting(ctx, sim, view, now)
      drawWeather(ctx, sim, view, now, dt)
      ctx.setTransform(1, 0, 0, 1, 0, 0)
    },
  }
}

function wrap(d: Drop, view: Viewport): void {
  if (d.y > view.height) {
    d.y -= view.height
    d.x = Math.random() * view.width
  }
  if (d.x > view.width) d.x -= view.width
  if (d.x < 0) d.x += view.width
}
