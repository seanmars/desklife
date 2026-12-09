import type { SpriteImage, Sprites } from './assets'
import { clamp, smoothstep } from './math'
import { Rng, hashSeed } from './random'
import {
  BIOMES,
  isWater,
  type Biome,
  type Place,
  type PlaceKind,
  type Point,
  type SpriteName,
  type World,
} from './types'
import { applyWorldTransform, toScreen, toWorld, type Viewport } from './view'

const INK: [number, number, number] = [72, 48, 30]
const FONT = '"Palatino Linotype", "Book Antiqua", Palatino, Georgia, serif'

export const PLACE_SPRITE: Record<PlaceKind, { sprite: SpriteName; size: number }> = {
  castle: { sprite: 'castle', size: 6.4 },
  town: { sprite: 'town', size: 6 },
  village: { sprite: 'village', size: 4.6 },
  port: { sprite: 'port', size: 5 },
  farm: { sprite: 'farm', size: 4.4 },
  mine: { sprite: 'mine', size: 4 },
  ruins: { sprite: 'ruins', size: 3.8 },
  tower: { sprite: 'tower', size: 3.8 },
  camp: { sprite: 'camp', size: 3.6 },
  volcano: { sprite: 'volcano', size: 6.4 },
}

/** 生物群系的淡彩.存成 premultiplied RGBA,方便雙線性內插. */
const WASH: Partial<Record<Biome, [number, number, number, number]>> = {
  forest: [105, 120, 70, 0.17],
  taiga: [85, 100, 82, 0.2],
  swamp: [95, 108, 75, 0.24],
  desert: [228, 192, 122, 0.24],
  hills: [140, 105, 70, 0.08],
  mountain: [120, 90, 60, 0.12],
  snow: [252, 250, 244, 0.5],
}

/** 以 sprite 的長邊為 size,底部中心對齊 (x, y). */
export function drawSprite(
  ctx: CanvasRenderingContext2D,
  image: SpriteImage,
  x: number,
  y: number,
  size: number,
  flip = false,
): void {
  const ratio = size / Math.max(image.width, image.height)
  const w = image.width * ratio
  const h = image.height * ratio
  if (flip) {
    ctx.save()
    ctx.translate(x, y)
    ctx.scale(-1, 1)
    ctx.drawImage(image, -w / 2, -h, w, h)
    ctx.restore()
  } else {
    ctx.drawImage(image, x - w / 2, y - h, w, h)
  }
}

/**
 * 以格為單位的 signed distance field:陸地為正,海為負.
 * 海岸附近用高度 / 梯度估計次格精度距離,再用 chamfer 傳播到遠處.
 */
export function computeCoastField(world: World): Float32Array {
  const { width, height, elevation, seaLevel } = world
  const n = width * height
  const f = (x: number, y: number) =>
    elevation[clamp(y, 0, height - 1) * width + clamp(x, 0, width - 1)]! - seaLevel
  const sdf = new Float32Array(n)
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const i = y * width + x
      const v = f(x, y)
      const land = !isWater(BIOMES[world.biome[i]!]!)
      const sign = land ? 1 : -1
      const boundary = [f(x + 1, y), f(x - 1, y), f(x, y + 1), f(x, y - 1)].some(
        (nv) => nv >= 0 !== land,
      )
      if (boundary) {
        const gx = (f(x + 1, y) - f(x - 1, y)) / 2
        const gy = (f(x, y + 1) - f(x, y - 1)) / 2
        const grad = Math.max(Math.hypot(gx, gy), 1e-4)
        sdf[i] = sign * clamp(Math.abs(v) / grad, 0.05, 1)
      } else {
        sdf[i] = sign * 1e6
      }
    }
  }
  const passes: [number, number, number][][] = [
    [
      [-1, 0, 1],
      [0, -1, 1],
      [-1, -1, Math.SQRT2],
      [1, -1, Math.SQRT2],
    ],
    [
      [1, 0, 1],
      [0, 1, 1],
      [1, 1, Math.SQRT2],
      [-1, 1, Math.SQRT2],
    ],
  ]
  for (let round = 0; round < 2; round++) {
    for (let p = 0; p < 2; p++) {
      const forward = p === 0
      for (let yy = 0; yy < height; yy++) {
        const y = forward ? yy : height - 1 - yy
        for (let xx = 0; xx < width; xx++) {
          const x = forward ? xx : width - 1 - xx
          const i = y * width + x
          const current = sdf[i]!
          const sign = current >= 0 ? 1 : -1
          let best = Math.abs(current)
          for (const [dx, dy, step] of passes[p]!) {
            const nx = x + dx
            const ny = y + dy
            if (nx < 0 || ny < 0 || nx >= width || ny >= height) continue
            const other = sdf[ny * width + nx]!
            if ((other >= 0 ? 1 : -1) !== sign) continue
            best = Math.min(best, Math.abs(other) + step)
          }
          sdf[i] = sign * best
        }
      }
    }
  }
  return sdf
}

function drawParchment(
  ctx: CanvasRenderingContext2D,
  view: Viewport,
  sprites: Sprites,
  world: World,
): void {
  const texture = sprites.get('parchment')
  const ratio = Math.max(view.width / texture.width, view.height / texture.height)
  ctx.drawImage(texture, 0, 0, texture.width * ratio, texture.height * ratio)
  // 大片的污漬與褪色,讓每張地圖看起來都有年代感.
  const rng = new Rng(hashSeed(`${world.seed}:paper`))
  for (let i = 0; i < 14; i++) {
    const x = rng.range(0, view.width)
    const y = rng.range(0, view.height)
    const r = rng.range(0.08, 0.3) * view.width
    const gradient = ctx.createRadialGradient(x, y, 0, x, y, r)
    gradient.addColorStop(0, `rgba(140,95,45,${rng.range(0.03, 0.08).toFixed(3)})`)
    gradient.addColorStop(1, 'rgba(140,95,45,0)')
    ctx.fillStyle = gradient
    ctx.fillRect(x - r, y - r, r * 2, r * 2)
  }
}

/** 逐像素繪製:生物群系淡彩,海水,海岸墨線與等距水波紋. */
function drawTerrainPixels(ctx: CanvasRenderingContext2D, world: World, view: Viewport): void {
  const { width: pw, height: ph, scale, offsetX, offsetY } = view
  const W = world.width
  const H = world.height
  const n = W * H
  const sdf = computeCoastField(world)
  const wr = new Float32Array(n)
  const wg = new Float32Array(n)
  const wb = new Float32Array(n)
  const wa = new Float32Array(n)
  for (let i = 0; i < n; i++) {
    const wash = WASH[BIOMES[world.biome[i]!]!]
    if (!wash) continue
    wr[i] = wash[0] * wash[3]
    wg[i] = wash[1] * wash[3]
    wb[i] = wash[2] * wash[3]
    wa[i] = wash[3]
  }

  const layer = document.createElement('canvas')
  layer.width = pw
  layer.height = ph
  const layerCtx = layer.getContext('2d')!
  const image = layerCtx.createImageData(pw, ph)
  const data = image.data
  const coastHalf = Math.max(0.8, scale * 0.07)
  const ringHalf = Math.max(0.45, scale * 0.03)
  const rings = [0.45, 0.95, 1.6, 2.4, 3.3]
  const ringAlpha = [0.55, 0.42, 0.3, 0.2, 0.12]

  for (let py = 0; py < ph; py++) {
    const gy = clamp((py + 0.5 - offsetY) / scale - 0.5, 0, H - 1.0001)
    const y0 = gy | 0
    const fy = gy - y0
    const row0 = y0 * W
    const row1 = Math.min(y0 + 1, H - 1) * W
    for (let px = 0; px < pw; px++) {
      const gx = clamp((px + 0.5 - offsetX) / scale - 0.5, 0, W - 1.0001)
      const x0 = gx | 0
      const fx = gx - x0
      const x1 = Math.min(x0 + 1, W - 1)
      const i00 = row0 + x0
      const i10 = row0 + x1
      const i01 = row1 + x0
      const i11 = row1 + x1
      const w00 = (1 - fx) * (1 - fy)
      const w10 = fx * (1 - fy)
      const w01 = (1 - fx) * fy
      const w11 = fx * fy
      const s = sdf[i00]! * w00 + sdf[i10]! * w10 + sdf[i01]! * w01 + sdf[i11]! * w11
      const sPx = s * scale
      const water = clamp(0.5 - sPx, 0, 1)

      // premultiplied 累加.
      let a = (wa[i00]! * w00 + wa[i10]! * w10 + wa[i01]! * w01 + wa[i11]! * w11) * (1 - water)
      let r = (wr[i00]! * w00 + wr[i10]! * w10 + wr[i01]! * w01 + wr[i11]! * w11) * (1 - water)
      let g = (wg[i00]! * w00 + wg[i10]! * w10 + wg[i01]! * w01 + wg[i11]! * w11) * (1 - water)
      let b = (wb[i00]! * w00 + wb[i10]! * w10 + wb[i01]! * w01 + wb[i11]! * w11) * (1 - water)

      if (water > 0) {
        const t = smoothstep(0, 7, -s)
        const sa = (0.34 + 0.24 * t) * water
        r = (92 - 40 * t) * sa + r * (1 - sa)
        g = (124 - 38 * t) * sa + g * (1 - sa)
        b = (114 - 30 * t) * sa + b * (1 - sa)
        a = sa + a * (1 - sa)
        if (s > -3.8) {
          for (let k = 0; k < rings.length; k++) {
            const d = Math.abs((-s - rings[k]!) * scale)
            if (d < ringHalf + 1) {
              const ia = ringAlpha[k]! * clamp(ringHalf + 0.5 - d, 0, 1)
              r = INK[0] * ia + r * (1 - ia)
              g = INK[1] * ia + g * (1 - ia)
              b = INK[2] * ia + b * (1 - ia)
              a = ia + a * (1 - ia)
            }
          }
        }
      }
      if (s > 0 && s < 0.9) {
        const ia = 0.2 * (1 - s / 0.9)
        r = 115 * ia + r * (1 - ia)
        g = 80 * ia + g * (1 - ia)
        b = 45 * ia + b * (1 - ia)
        a = ia + a * (1 - ia)
      }
      const dl = Math.abs(sPx)
      if (dl < coastHalf + 1) {
        const ia = 0.9 * clamp(coastHalf + 0.5 - dl, 0, 1)
        r = INK[0] * ia + r * (1 - ia)
        g = INK[1] * ia + g * (1 - ia)
        b = INK[2] * ia + b * (1 - ia)
        a = ia + a * (1 - ia)
      }
      if (a > 0.002) {
        const o = (py * pw + px) * 4
        data[o] = r / a
        data[o + 1] = g / a
        data[o + 2] = b / a
        data[o + 3] = a * 255
      }
    }
  }
  layerCtx.putImageData(image, 0, 0)
  ctx.drawImage(layer, 0, 0)
}

/** Chaikin 平滑,讓格子路徑變成手繪曲線. */
export function smoothPath(points: Point[], iterations = 2): Point[] {
  let result = points
  for (let it = 0; it < iterations; it++) {
    if (result.length < 3) return result
    const next: Point[] = [result[0]!]
    for (let i = 0; i < result.length - 1; i++) {
      const a = result[i]!
      const b = result[i + 1]!
      next.push({ x: a.x * 0.75 + b.x * 0.25, y: a.y * 0.75 + b.y * 0.25 })
      next.push({ x: a.x * 0.25 + b.x * 0.75, y: a.y * 0.25 + b.y * 0.75 })
    }
    next.push(result[result.length - 1]!)
    result = next
  }
  return result
}

function drawRivers(ctx: CanvasRenderingContext2D, world: World, scale: number): void {
  ctx.lineCap = 'round'
  ctx.lineJoin = 'round'
  for (const pass of [0, 1]) {
    for (const river of world.rivers) {
      const points = smoothPath(river.points)
      for (let i = 0; i < points.length - 1; i++) {
        const t = i / Math.max(points.length - 2, 1)
        const width = 0.1 + t * 0.32
        const a = points[i]!
        const b = points[i + 1]!
        ctx.beginPath()
        ctx.moveTo(a.x, a.y)
        ctx.lineTo(b.x, b.y)
        if (pass === 0) {
          ctx.strokeStyle = 'rgba(72,50,32,0.85)'
          ctx.lineWidth = width + Math.max(1.6 / scale, 0.1)
        } else {
          ctx.strokeStyle = 'rgb(132,152,136)'
          ctx.lineWidth = width
        }
        ctx.stroke()
      }
    }
  }
}

function drawRoads(ctx: CanvasRenderingContext2D, world: World, scale: number): void {
  ctx.save()
  ctx.strokeStyle = 'rgba(88,58,32,0.62)'
  ctx.lineWidth = Math.max(1.3 / scale, 0.08)
  ctx.setLineDash([0.42, 0.3])
  ctx.lineCap = 'round'
  for (const road of world.roads) {
    const points = smoothPath(road.points, 3)
    ctx.beginPath()
    points.forEach((p, i) => (i === 0 ? ctx.moveTo(p.x, p.y) : ctx.lineTo(p.x, p.y)))
    ctx.stroke()
  }
  ctx.restore()
}

function drawRhumbLines(
  ctx: CanvasRenderingContext2D,
  center: Point,
  world: World,
  scale: number,
): void {
  ctx.save()
  ctx.strokeStyle = 'rgba(90,60,35,0.12)'
  ctx.lineWidth = 1 / scale
  ctx.setLineDash([0.6, 0.5])
  const reach = Math.hypot(world.width, world.height) * 1.2
  for (let i = 0; i < 16; i++) {
    const angle = (i / 16) * Math.PI * 2
    ctx.beginPath()
    ctx.moveTo(center.x, center.y)
    ctx.lineTo(center.x + Math.cos(angle) * reach, center.y + Math.sin(angle) * reach)
    ctx.stroke()
  }
  ctx.restore()
}

function drawWorldSprites(ctx: CanvasRenderingContext2D, world: World, sprites: Sprites): void {
  const items: { y: number; draw: () => void }[] = []
  for (const d of world.decor) {
    items.push({
      y: d.y,
      draw: () => drawSprite(ctx, sprites.get(d.sprite), d.x, d.y, d.size, d.flip),
    })
  }
  for (const p of world.places) {
    const { sprite, size } = PLACE_SPRITE[p.kind]
    items.push({ y: p.y + 1, draw: () => drawSprite(ctx, sprites.get(sprite), p.x, p.y + 1, size) })
  }
  items.sort((a, b) => a.y - b.y)
  for (const item of items) item.draw()
}

interface Rect {
  x: number
  y: number
  w: number
  h: number
}

function overlaps(rect: Rect, others: Rect[]): boolean {
  return others.some(
    (o) =>
      rect.x < o.x + o.w && rect.x + rect.w > o.x && rect.y < o.y + o.h && rect.y + rect.h > o.y,
  )
}

function drawText(
  ctx: CanvasRenderingContext2D,
  text: string,
  x: number,
  y: number,
  spacing: number,
): number {
  if (spacing <= 0) {
    ctx.strokeText(text, x, y)
    ctx.fillText(text, x, y)
    return ctx.measureText(text).width
  }
  const widths = [...text].map((ch) => ctx.measureText(ch).width)
  const total = widths.reduce((sum, w) => sum + w, 0) + spacing * (text.length - 1)
  let cursor = x - total / 2
  const align = ctx.textAlign
  ctx.textAlign = 'left'
  ;[...text].forEach((ch, i) => {
    ctx.strokeText(ch, cursor, y)
    ctx.fillText(ch, cursor, y)
    cursor += widths[i]! + spacing
  })
  ctx.textAlign = align
  return total
}

function placeFont(place: Place, px: number): string {
  if (place.kind === 'castle') return `small-caps 700 ${Math.round(px * 1.25)}px ${FONT}`
  if (place.kind === 'town' || place.kind === 'port')
    return `italic 600 ${Math.round(px * 1.08)}px ${FONT}`
  return `italic ${Math.round(px * 0.95)}px ${FONT}`
}

function drawLabels(ctx: CanvasRenderingContext2D, world: World, view: Viewport): void {
  const taken: Rect[] = []
  const base = clamp(view.scale * 0.95, 11 * view.dpr, 19 * view.dpr)
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  ctx.lineJoin = 'round'
  for (const place of world.places) {
    if (place.kind === 'volcano') continue
    const at = toScreen(view, { x: place.x, y: place.y + 1.9 })
    ctx.font = placeFont(place, base)
    const w = ctx.measureText(place.name).width
    const rect = { x: at.x - w / 2, y: at.y - base * 0.6, w, h: base * 1.2 }
    if (overlaps(rect, taken)) continue
    taken.push(rect)
    ctx.lineWidth = 3 * view.dpr
    ctx.strokeStyle = 'rgba(240,227,196,0.85)'
    ctx.fillStyle = place.kind === 'camp' ? 'rgb(120,40,30)' : 'rgb(58,38,24)'
    drawText(ctx, place.name, at.x, at.y, 0)
  }
  for (const label of world.labels) {
    const at = toScreen(view, label)
    const px = clamp(label.size * view.scale, 13 * view.dpr, 34 * view.dpr)
    const sea = label.kind === 'sea'
    ctx.font = sea ? `italic ${Math.round(px)}px ${FONT}` : `600 ${Math.round(px * 0.8)}px ${FONT}`
    const spacing = sea ? px * 0.12 : px * 0.32
    const w = ctx.measureText(label.text).width + spacing * label.text.length
    const rect = { x: at.x - w / 2, y: at.y - px * 0.6, w, h: px * 1.2 }
    if (overlaps(rect, taken)) continue
    taken.push(rect)
    ctx.lineWidth = 4 * view.dpr
    ctx.strokeStyle = sea ? 'rgba(150,170,160,0.25)' : 'rgba(240,227,196,0.55)'
    ctx.fillStyle = sea ? 'rgba(38,58,56,0.62)' : 'rgba(78,52,30,0.72)'
    drawText(ctx, label.text, at.x, at.y, spacing)
  }
}

/** 挑出可見範圍中水最多的角落放羅盤. */
export function compassAnchor(world: World, view: Viewport): Point {
  const size = Math.min(view.height * 0.2, 210 * view.dpr)
  const margin = size * 0.75
  const corners = [
    { x: view.width - margin, y: view.height - margin },
    { x: margin, y: view.height - margin },
    { x: view.width - margin, y: margin + size * 0.3 },
    { x: margin, y: margin + size * 0.3 },
  ]
  let best = corners[0]!
  let bestWater = -1
  for (const corner of corners) {
    let water = 0
    for (let dy = -2; dy <= 2; dy++) {
      for (let dx = -2; dx <= 2; dx++) {
        const p = toWorld(view, { x: corner.x + (dx * size) / 4, y: corner.y + (dy * size) / 4 })
        const cx = clamp(Math.floor(p.x), 0, world.width - 1)
        const cy = clamp(Math.floor(p.y), 0, world.height - 1)
        if (isWater(BIOMES[world.biome[cy * world.width + cx]!]!)) water++
      }
    }
    if (water > bestWater) {
      bestWater = water
      best = corner
    }
  }
  return best
}

function drawCartouche(
  ctx: CanvasRenderingContext2D,
  world: World,
  view: Viewport,
  sprites: Sprites,
  compass: Point,
): void {
  const size = Math.min(view.height * 0.2, 210 * view.dpr)
  const rose = sprites.get('compass')
  const ratio = size / Math.max(rose.width, rose.height)
  ctx.globalAlpha = 0.9
  ctx.drawImage(
    rose,
    compass.x - (rose.width * ratio) / 2,
    compass.y - (rose.height * ratio) / 2,
    rose.width * ratio,
    rose.height * ratio,
  )
  ctx.globalAlpha = 1

  const banner = sprites.get('banner')
  const bw = Math.min(view.width * 0.36, 640 * view.dpr)
  const bh = (banner.height / banner.width) * bw
  const bx = (view.width - bw) / 2
  const by = 10 * view.dpr
  ctx.drawImage(banner, bx, by, bw, bh)
  const fontPx = Math.min(bh * 0.3, 40 * view.dpr)
  ctx.font = `italic 600 ${Math.round(fontPx)}px ${FONT}`
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  ctx.fillStyle = 'rgb(96,40,26)'
  ctx.strokeStyle = 'rgba(240,227,196,0.6)'
  ctx.lineWidth = 2 * view.dpr
  drawText(ctx, world.name, view.width / 2, by + bh * 0.47, 0)
}

function drawVignette(ctx: CanvasRenderingContext2D, view: Viewport): void {
  const { width: w, height: h } = view
  const radial = ctx.createRadialGradient(
    w / 2,
    h / 2,
    Math.min(w, h) * 0.35,
    w / 2,
    h / 2,
    Math.hypot(w, h) * 0.62,
  )
  radial.addColorStop(0, 'rgba(70,40,15,0)')
  radial.addColorStop(1, 'rgba(70,40,15,0.42)')
  ctx.fillStyle = radial
  ctx.fillRect(0, 0, w, h)
  const edge = Math.min(w, h) * 0.035
  const sides: [number, number, number, number, number, number, number, number][] = [
    [0, 0, 0, edge, 0, 0, w, edge],
    [0, h, 0, h - edge, 0, h - edge, w, edge],
    [0, 0, edge, 0, 0, 0, edge, h],
    [w, 0, w - edge, 0, w - edge, 0, edge, h],
  ]
  for (const [x0, y0, x1, y1, rx, ry, rw, rh] of sides) {
    const gradient = ctx.createLinearGradient(x0, y0, x1, y1)
    gradient.addColorStop(0, 'rgba(60,32,12,0.45)')
    gradient.addColorStop(1, 'rgba(60,32,12,0)')
    ctx.fillStyle = gradient
    ctx.fillRect(rx, ry, rw, rh)
  }
}

export function renderStaticMap(world: World, view: Viewport, sprites: Sprites): HTMLCanvasElement {
  const canvas = document.createElement('canvas')
  canvas.width = view.width
  canvas.height = view.height
  const ctx = canvas.getContext('2d')!
  ctx.imageSmoothingQuality = 'high'
  drawParchment(ctx, view, sprites, world)
  drawTerrainPixels(ctx, world, view)
  const compass = compassAnchor(world, view)
  applyWorldTransform(ctx, view)
  drawRhumbLines(ctx, toWorld(view, compass), world, view.scale)
  drawRivers(ctx, world, view.scale)
  drawRoads(ctx, world, view.scale)
  drawWorldSprites(ctx, world, sprites)
  ctx.setTransform(1, 0, 0, 1, 0, 0)
  drawLabels(ctx, world, view)
  drawCartouche(ctx, world, view, sprites, compass)
  drawVignette(ctx, view)
  return canvas
}
