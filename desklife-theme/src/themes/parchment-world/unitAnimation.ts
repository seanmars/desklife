import type { SpriteImage, Sprites } from './assets'
import { clamp, lerp, smoothstep } from './math'
import { isAfloat } from './movement'
import type { Entity, EntityKind, WeatherKind } from './simTypes'
import { SPECIES } from './species'
import type { Point, SpriteName } from './types'

/**
 * 單位的「畫面狀態」:平滑後的位置,行進方向,步伐相位與尾跡.
 * 只影響畫面,不寫回模擬,所以存檔與決定性都不受影響.
 */
interface Visual {
  x: number
  y: number
  heading: number
  turn: number
  speed: number
  gait: number
  facing: 1 | -1
  flipTimer: number
  trail: Point[]
  seen: number
}

export interface UnitLook {
  sprite: SpriteName
  size: number
}

export function unitLook(e: Entity): UnitLook {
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
    case 'crew':
      if (e.phase === 'sail') return { sprite: 'ship', size: 3.4 }
      return e.job === 'found' || e.job === 'colony'
        ? { sprite: 'settlers', size: 3.2 }
        : { sprite: 'builders', size: 3 }
    case 'guards':
      return { sprite: 'guards', size: 3 }
    case 'fisher':
      return { sprite: 'fishing_boat', size: 2.6 }
  }
}

/** 每移動一格,步伐相位前進多少弧度.決定腳步頻率. */
const STRIDE: Record<EntityKind, number> = {
  party: 20,
  bandits: 22,
  caravan: 16,
  animal: 18,
  ship: 0,
  dragon: 0,
  serpent: 0,
  crew: 16,
  guards: 20,
  fisher: 0,
}

/** 每秒最多轉向多少弧度.船轉得慢,動物轉得快. */
const TURN_RATE: Record<EntityKind, number> = {
  ship: 1.2,
  serpent: 2,
  dragon: 1.8,
  caravan: 3,
  party: 6,
  bandits: 6,
  animal: 8,
  crew: 3,
  guards: 6,
  fisher: 1.6,
}

/** 高倍速時限制每 frame 的步伐前進量,避免腳步快到變成抖動. */
const MAX_GAIT_STEP = 0.3
const SMOOTHING = 0.06
const MOVING = 0.02
const TRAIL_SPACING = 0.12
const TRAIL_LENGTH = 16

function wrapAngle(angle: number): number {
  return Math.atan2(Math.sin(angle), Math.cos(angle))
}

function isRunning(e: Entity): boolean {
  return e.kind === 'animal' && (e.state === 'flee' || e.state === 'hunt' || e.state === 'stalk')
}

export interface UnitAnimator {
  /** 依畫面位置排序,回傳要繪製的單位與其畫面狀態. */
  update(entities: Entity[], now: number, dt: number): { entity: Entity; x: number; y: number }[]
  draw(
    ctx: CanvasRenderingContext2D,
    e: Entity,
    now: number,
    weather: WeatherKind,
    hovered: boolean,
  ): void
  position(id: number): Point | null
}

export function createUnitAnimator(sprites: Sprites): UnitAnimator {
  const visuals = new Map<number, Visual>()

  function track(e: Entity, now: number, dt: number): Visual {
    let v = visuals.get(e.id)
    if (!v || Math.hypot(v.x - e.x, v.y - e.y) > 8) {
      v = {
        x: e.x,
        y: e.y,
        heading: e.facing > 0 ? 0 : Math.PI,
        turn: 0,
        speed: 0,
        gait: (e.id * 1.7) % (Math.PI * 2),
        facing: e.facing,
        flipTimer: 0,
        trail: [],
        seen: now,
      }
      visuals.set(e.id, v)
      return v
    }
    const k = dt > 0 ? 1 - Math.exp(-dt / SMOOTHING) : 0
    const nx = v.x + (e.x - v.x) * k
    const ny = v.y + (e.y - v.y) * k
    const mx = nx - v.x
    const my = ny - v.y
    const moved = Math.hypot(mx, my)
    v.x = nx
    v.y = ny
    v.seen = now
    if (dt > 0) v.speed = lerp(v.speed, moved / dt, 1 - Math.exp(-dt / 0.25))

    // 行進方向有轉向速度上限,轉彎會畫出弧線而不是瞬間轉向.
    let turned = 0
    if (moved > 1e-4) {
      const diff = wrapAngle(Math.atan2(my, mx) - v.heading)
      const limit = TURN_RATE[e.kind] * dt
      turned = clamp(diff, -limit, limit)
      v.heading = wrapAngle(v.heading + turned)
    }
    if (dt > 0) v.turn = lerp(v.turn, turned / dt, 1 - Math.exp(-dt / 0.3))
    v.gait += Math.min(moved * STRIDE[e.kind], MAX_GAIT_STEP)

    // 翻面要持續 0.2 秒才生效,避免路線微小擺動造成左右閃爍.
    const stationary = v.speed < MOVING || e.battleId !== null
    const desired: 1 | -1 = stationary ? e.facing : Math.cos(v.heading) >= 0 ? 1 : -1
    const decisive = stationary || Math.abs(Math.cos(v.heading)) > 0.3
    if (desired !== v.facing && decisive) {
      v.flipTimer += dt
      if (v.flipTimer > 0.2) {
        v.facing = desired
        v.flipTimer = 0
      }
    } else {
      v.flipTimer = 0
    }

    if (isAfloat(e)) {
      const last = v.trail[0]
      if (!last || Math.hypot(last.x - v.x, last.y - v.y) > TRAIL_SPACING) {
        v.trail.unshift({ x: v.x, y: v.y })
        v.trail.length = Math.min(v.trail.length, TRAIL_LENGTH)
      }
      if (v.speed < MOVING && v.trail.length > 1 && Math.random() < dt * 4) v.trail.pop()
    }
    return v
  }

  function drawAtOrigin(ctx: CanvasRenderingContext2D, image: SpriteImage, size: number): void {
    const ratio = size / Math.max(image.width, image.height)
    const w = image.width * ratio
    const h = image.height * ratio
    ctx.drawImage(image, -w / 2, -h, w, h)
  }

  function drawShadow(
    ctx: CanvasRenderingContext2D,
    x: number,
    y: number,
    rx: number,
    ry: number,
    alpha: number,
  ): void {
    ctx.fillStyle = `rgba(50,30,15,${alpha.toFixed(3)})`
    ctx.beginPath()
    ctx.ellipse(x, y, rx, ry, 0, 0, Math.PI * 2)
    ctx.fill()
  }

  function drawWake(ctx: CanvasRenderingContext2D, v: Visual, size: number, ripple: boolean): void {
    if (v.trail.length < 2) return
    ctx.save()
    ctx.lineCap = 'round'
    for (const side of [-1, 1]) {
      ctx.beginPath()
      v.trail.forEach((p, i) => {
        const next = v.trail[Math.min(i + 1, v.trail.length - 1)]!
        const prev = v.trail[Math.max(i - 1, 0)]!
        const dx = prev.x - next.x
        const dy = prev.y - next.y
        const len = Math.hypot(dx, dy) || 1
        // 尾跡越往後越張開,形成 V 字形.
        const spread = (ripple ? 0.12 : size * 0.05) + i * (ripple ? 0.02 : 0.045)
        const x = p.x + (-dy / len) * spread * side
        const y = p.y + 0.35 + (dx / len) * spread * side * 0.5
        if (i === 0) ctx.moveTo(x, y)
        else ctx.lineTo(x, y)
      })
      ctx.strokeStyle = 'rgba(245,238,220,0.55)'
      ctx.lineWidth = 0.09
      ctx.stroke()
      ctx.strokeStyle = 'rgba(60,80,78,0.35)'
      ctx.lineWidth = 0.035
      ctx.stroke()
    }
    ctx.restore()
  }

  function drawRipples(
    ctx: CanvasRenderingContext2D,
    x: number,
    y: number,
    now: number,
    seed: number,
  ): void {
    ctx.save()
    ctx.lineWidth = 0.05
    for (let k = 0; k < 3; k++) {
      const t = (now * 0.45 + k / 3 + seed * 0.13) % 1
      ctx.strokeStyle = `rgba(60,80,78,${(0.45 * (1 - t)).toFixed(3)})`
      ctx.beginPath()
      ctx.ellipse(x, y, 0.6 + t * 1.8, (0.6 + t * 1.8) * 0.32, 0, 0, Math.PI * 2)
      ctx.stroke()
    }
    ctx.restore()
  }

  function draw(
    ctx: CanvasRenderingContext2D,
    e: Entity,
    now: number,
    weather: WeatherKind,
    hovered: boolean,
  ): void {
    const v = visuals.get(e.id)
    if (!v) return
    const look = unitLook(e)
    const image = sprites.get(look.sprite)
    const groundY = v.y + 0.4
    const pace = clamp(v.speed / 0.25, 0, 1)
    const phase = e.id * 0.73
    const rough = weather === 'storm' ? 2.4 : weather === 'rain' ? 1.4 : 1

    let lift = 0
    let rotate = 0
    let scaleX = 1
    let scaleY = 1
    let offsetX = 0

    // 搭船出海的殖民隊用船的動畫.
    const motion = e.kind === 'crew' && e.phase === 'sail' ? 'ship' : e.kind
    switch (motion) {
      case 'ship':
      case 'fisher': {
        // 船浮在水上:緩慢起伏與左右搖晃,沒有彈跳.航行時船頭微微抬起.
        drawWake(ctx, v, look.size, false)
        lift = Math.sin(now * 1.1 + phase) * 0.05 * rough
        rotate = Math.sin(now * 0.8 + phase) * 0.035 * rough - pace * 0.03 * v.facing
        break
      }
      case 'serpent': {
        drawWake(ctx, v, look.size, true)
        drawRipples(ctx, v.x, groundY, now, e.id)
        lift = Math.sin(now * 1.3 + phase) * 0.18 - 0.1
        rotate = Math.sin(now * 0.9 + phase) * 0.05
        break
      }
      case 'dragon': {
        // 拍翅:身體在下拍時上升;轉彎時傾斜.
        const flap = Math.sin(now * 5.2 + phase)
        lift = 2.4 + Math.sin(now * 0.7 + phase) * 0.35 + flap * 0.08
        scaleY = 1 + flap * 0.07
        scaleX = 1 - flap * 0.02
        rotate = clamp(v.turn * 0.2, -0.22, 0.22) * v.facing + pace * 0.04 * v.facing
        break
      }
      case 'crew':
      case 'caravan': {
        // 車輪在路面上輕微顛簸,不離地.
        lift = Math.abs(Math.sin(v.gait * 1.4)) * 0.025 * pace
        rotate = Math.sin(v.gait * 0.7) * 0.012 * pace
        break
      }
      case 'party':
      case 'guards':
      case 'bandits': {
        lift = Math.abs(Math.sin(v.gait)) * 0.06 * pace
        rotate = Math.sin(v.gait) * 0.02 * pace
        scaleY = 1 + Math.sin(now * 2 + phase) * 0.01 * (1 - pace)
        break
      }
      case 'animal': {
        if (e.kind !== 'animal') break
        if (isRunning(e) && pace > 0.2) {
          // 奔跑:身體前後俯仰,離地距離較大.
          lift = Math.abs(Math.sin(v.gait)) * 0.14 * pace
          rotate = Math.sin(v.gait) * 0.07 * v.facing
        } else if (pace > 0.05) {
          lift = Math.abs(Math.sin(v.gait)) * 0.025 * pace
          rotate = Math.sin(v.gait) * (e.species === 'sheep' ? 0.05 : 0.02) * pace
        } else if (e.ownerId === null && e.state === 'wander') {
          // 吃草:不時低頭,頭朝向面對的方向.
          const graze = smoothstep(0.2, 0.9, Math.sin(now * 0.45 + phase * 3))
          rotate = graze * 0.06 * v.facing
          scaleY = 1 - graze * 0.02
        }
        break
      }
    }

    if (e.battleId !== null) {
      // 戰鬥:週期性向敵人突刺,再退回原位.
      const t = (now * 1.6 + phase) % 1
      const thrust = t < 0.18 ? t / 0.18 : t < 0.45 ? 1 - (t - 0.18) / 0.27 : 0
      offsetX = v.facing * thrust * 0.35
      rotate += v.facing * thrust * 0.06
    }

    const flying = e.kind === 'dragon'
    const swimming = isAfloat(e)
    if (!swimming) {
      const shrink = 1 / (1 + lift * 0.5)
      drawShadow(
        ctx,
        v.x + offsetX,
        groundY,
        look.size * (flying ? 0.32 : 0.3) * shrink,
        look.size * 0.08 * shrink,
        flying ? 0.16 : 0.22,
      )
    }

    ctx.save()
    ctx.translate(v.x + offsetX, groundY - lift)
    ctx.rotate(rotate)
    ctx.scale(scaleX * v.facing, scaleY)
    if ((e.kind === 'ship' || e.kind === 'fisher') && e.state === 'docked') ctx.globalAlpha = 0.92
    if (e.kind === 'serpent') {
      // 只畫出水面以上的部分.
      ctx.beginPath()
      ctx.rect(-look.size, -look.size * 2, look.size * 2, look.size * 2 + lift + 0.05)
      ctx.clip()
    }
    drawAtOrigin(ctx, image, look.size)
    ctx.restore()

    if (hovered) {
      ctx.save()
      ctx.strokeStyle = 'rgba(120,30,20,0.85)'
      ctx.lineWidth = 0.08
      ctx.setLineDash([0.3, 0.2])
      ctx.beginPath()
      ctx.ellipse(v.x, groundY, look.size * 0.6, look.size * 0.22, 0, 0, Math.PI * 2)
      ctx.stroke()
      ctx.restore()
    }
  }

  return {
    update(entities, now, dt) {
      const items = entities.map((entity) => {
        const v = track(entity, now, dt)
        return { entity, x: v.x, y: v.y }
      })
      for (const [id, v] of visuals) if (now - v.seen > 2) visuals.delete(id)
      return items.sort((a, b) => a.y - b.y)
    },
    draw,
    position(id) {
      const v = visuals.get(id)
      return v ? { x: v.x, y: v.y } : null
    },
  }
}
