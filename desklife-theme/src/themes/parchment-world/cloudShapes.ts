import { Rng } from './random'

export type CloudTone = 'fair' | 'rain' | 'storm'

type Rgb = [number, number, number]

interface Palette {
  light: Rgb
  dark: Rgb
  shade: number
  hatch: number
}

const PALETTE: Record<CloudTone, Palette> = {
  fair: { light: [250, 243, 226], dark: [232, 219, 192], shade: 0.26, hatch: 0.4 },
  rain: { light: [231, 224, 208], dark: [203, 192, 170], shade: 0.36, hatch: 0.65 },
  storm: { light: [203, 195, 181], dark: [160, 149, 132], shade: 0.48, hatch: 0.9 },
}

const INK: Rgb = [84, 58, 36]

interface Puff {
  x: number
  y: number
  r: number
  back: boolean
  path: Path2D
}

function rgba([r, g, b]: Rgb, alpha = 1): string {
  return `rgba(${r},${g},${b},${alpha})`
}

/** 手繪感的圓團:半徑加上低頻擾動,不是完美的圓. */
function blobPath(rng: Rng, x: number, y: number, r: number): Path2D {
  const path = new Path2D()
  const p1 = rng.range(0, Math.PI * 2)
  const p2 = rng.range(0, Math.PI * 2)
  const steps = 48
  for (let i = 0; i <= steps; i++) {
    const a = (i / steps) * Math.PI * 2
    const rad = r * (1 + 0.04 * Math.sin(a * 2 + p1) + 0.025 * Math.sin(a * 3 + p2))
    const px = x + Math.cos(a) * rad
    const py = y + Math.sin(a) * rad
    if (i === 0) path.moveTo(px, py)
    else path.lineTo(px, py)
  }
  path.closePath()
  return path
}

/** 兩端尖細的橫向筆觸,用在平底線和雲底的飄絲. */
function drawStreak(
  ctx: CanvasRenderingContext2D,
  x0: number,
  x1: number,
  y: number,
  thickness: number,
  bend: number,
): void {
  const mid = (x0 + x1) / 2
  ctx.beginPath()
  ctx.moveTo(x0, y)
  ctx.quadraticCurveTo(mid, y + bend - thickness, x1, y)
  ctx.quadraticCurveTo(mid, y + bend + thickness, x0, y)
  ctx.fill()
}

function makePuffs(rng: Rng, left: number, baseline: number, w: number, h: number): Puff[] {
  const puffs: Puff[] = []
  const peak = rng.range(0.36, 0.64)
  // 雲頂的輪廓線:中間高,兩側低,最高點可以偏左或偏右.
  const envelope = (t: number): number => {
    const s = t < peak ? (0.5 * t) / peak : 0.5 + (0.5 * (t - peak)) / (1 - peak)
    return h * Math.pow(Math.sin(Math.PI * s), 0.75)
  }
  const add = (t: number, r: number, y: number, back: boolean): void => {
    const radius = Math.min(r, t * w, (1 - t) * w)
    const x = left + t * w
    puffs.push({ x, y, r: radius, back, path: blobPath(rng, x, y, radius) })
  }

  // 後排:沿著雲頂輪廓的大雲團.
  const backCount = rng.int(3, 4)
  for (let i = 0; i < backCount; i++) {
    const t = Math.min(0.85, Math.max(0.15, (i + 0.5) / backCount + rng.range(-0.05, 0.05)))
    const top = envelope(t) * rng.range(0.86, 1)
    const r = Math.min(w * rng.range(0.14, 0.2), top * 0.62)
    add(t, r, baseline - top + r, true)
  }
  // 前排:貼著底線的小雲團,兩端較小.
  const frontCount = rng.int(5, 7)
  for (let i = 0; i < frontCount; i++) {
    const t = (i + 0.5) / frontCount + rng.range(-0.03, 0.03)
    const edge = i === 0 || i === frontCount - 1 ? 0.78 : 1
    const r = Math.min((w / frontCount) * rng.range(0.58, 0.78) * edge, h * 0.5)
    add(t, r, baseline - r * rng.range(0.3, 0.6), false)
  }
  // 由後(高)往前(低)繪製.
  return puffs.sort((a, b) => a.y - b.y)
}

function drawPuff(
  ctx: CanvasRenderingContext2D,
  rng: Rng,
  puff: Puff,
  palette: Palette,
  u: number,
): void {
  const { x, y, r, path } = puff
  // 描邊兩次,第二次往右下偏移,右下方的線條較粗.
  ctx.strokeStyle = rgba(INK)
  ctx.lineWidth = 2.2 * u
  ctx.stroke(path)
  ctx.save()
  ctx.translate(0.5 * u, 0.5 * u)
  ctx.stroke(path)
  ctx.restore()

  const fill = ctx.createLinearGradient(x - r, y - r, x + r * 0.6, y + r)
  fill.addColorStop(0, rgba(palette.light))
  fill.addColorStop(1, rgba(palette.dark))
  ctx.fillStyle = fill
  ctx.fill(path)

  ctx.save()
  ctx.clip(path)
  // 右下方的淡彩陰影.
  const cx = x - r * 0.28
  const cy = y - r * 0.32
  const wash = ctx.createRadialGradient(cx, cy, r * 0.55, cx, cy, r * 1.35)
  wash.addColorStop(0, rgba(INK, 0))
  wash.addColorStop(1, rgba(INK, palette.shade))
  ctx.fillStyle = wash
  ctx.fill(path)

  ctx.lineCap = 'round'
  if (puff.back && r > 12 * u && rng.chance(0.55)) {
    // 捲曲線:銅版畫雲朵常見的渦卷筆觸.
    const start = Math.PI * rng.range(0.95, 1.2)
    ctx.strokeStyle = rgba(INK, 0.7)
    ctx.lineWidth = 1.1 * u
    ctx.beginPath()
    const steps = 40
    for (let i = 0; i <= steps; i++) {
      const f = i / steps
      const a = start + f * Math.PI * 2.5
      const rad = r * (0.7 - 0.56 * f)
      const px = x + Math.cos(a) * rad
      const py = y + r * 0.06 + Math.sin(a) * rad
      if (i === 0) ctx.moveTo(px, py)
      else ctx.lineTo(px, py)
    }
    ctx.stroke()
  } else if (rng.chance(palette.hatch)) {
    // 沿著雲團弧度的排線.
    ctx.strokeStyle = rgba(INK, 0.38)
    ctx.lineWidth = 0.8 * u
    const start = Math.PI * rng.range(0.08, 0.16)
    for (let i = 0; i < 3; i++) {
      ctx.beginPath()
      ctx.arc(x, y, r * (0.84 - i * 0.14), start, start + Math.PI * (0.42 - i * 0.11))
      ctx.stroke()
    }
  }
  ctx.restore()
}

/**
 * 隨機產生一朵古地圖銅版畫風格的雲.
 * 雲團由後往前逐一描邊和填色,留下層層堆疊的內部輪廓;底部是平的,帶幾筆飄絲和地面陰影.
 */
export function drawCloudShape(seed: number, tone: CloudTone): HTMLCanvasElement {
  const rng = new Rng(seed)
  const palette = PALETTE[tone]
  const bodyW = Math.round(rng.range(280, 440))
  const bodyH = bodyW * rng.range(0.32, 0.44)
  const u = bodyW / 100
  const pad = 10 * u
  const shadowDrop = 15 * u
  const shadowBlur = 7 * u
  const width = Math.ceil(bodyW + pad * 2)
  const height = Math.ceil(pad + bodyH + 8 * u + shadowDrop + shadowBlur * 2)
  const baseline = pad + bodyH

  const layer = document.createElement('canvas')
  layer.width = width
  layer.height = height
  const ctx = layer.getContext('2d')!
  ctx.lineJoin = 'round'

  const puffs = makePuffs(rng, pad, baseline, bodyW, bodyH)
  const union = new Path2D()
  for (const puff of puffs) union.addPath(puff.path)

  ctx.save()
  ctx.beginPath()
  ctx.rect(0, 0, width, baseline)
  ctx.clip()
  // 先填滿雲的中心,雲團之間不會露出地圖.
  ctx.fillStyle = rgba(palette.dark)
  ctx.beginPath()
  ctx.ellipse(pad + bodyW / 2, baseline - bodyH * 0.3, bodyW * 0.3, bodyH * 0.28, 0, 0, Math.PI * 2)
  ctx.fill()
  for (const puff of puffs) drawPuff(ctx, rng, puff, palette, u)
  ctx.clip(union)
  // 用底色蓋掉下半部的內部輪廓:雲頂保留一球一球的線條,雲底融成一片.
  const melt = ctx.createLinearGradient(0, baseline - bodyH * 0.55, 0, baseline - bodyH * 0.18)
  melt.addColorStop(0, rgba(palette.dark, 0))
  melt.addColorStop(1, rgba(palette.dark, 0.94))
  ctx.fillStyle = melt
  ctx.fillRect(0, 0, width, baseline)
  // 雲底的整體陰影.
  const under = ctx.createLinearGradient(0, baseline - bodyH * 0.34, 0, baseline)
  under.addColorStop(0, rgba(INK, 0))
  under.addColorStop(1, rgba(INK, palette.shade))
  ctx.fillStyle = under
  ctx.fillRect(0, 0, width, baseline)
  // 雲底的橫向排線.
  ctx.fillStyle = rgba(INK, 0.4)
  const lines = rng.int(3, 5)
  for (let i = 0; i < lines; i++) {
    const length = bodyW * rng.range(0.16, 0.4)
    const x0 = pad + rng.range(0.05, 0.95) * (bodyW - length)
    const y = baseline - (2.4 + i * 2.3) * u
    drawStreak(ctx, x0, x0 + length, y, 0.55 * u, rng.range(-0.4, 0.4) * u)
  }
  ctx.restore()

  // 平底線:從雲團與底線的交點往外延伸一點.
  let minX = width
  let maxX = 0
  for (const p of puffs) {
    const dy = baseline - p.y
    if (dy >= p.r) continue
    const half = Math.sqrt(p.r * p.r - dy * dy)
    minX = Math.min(minX, p.x - half)
    maxX = Math.max(maxX, p.x + half)
  }
  ctx.fillStyle = rgba(INK)
  drawStreak(ctx, minX - 4 * u, maxX + 4 * u, baseline, 1.5 * u, 0)
  // 雲底的飄絲.
  ctx.fillStyle = rgba(INK, 0.6)
  const streaks = rng.int(2, 3)
  for (let i = 0; i < streaks; i++) {
    const length = bodyW * rng.range(0.18, 0.42)
    const x0 = rng.range(minX - 3 * u, maxX + 3 * u - length)
    drawStreak(
      ctx,
      x0,
      x0 + length,
      baseline + (2.6 + i * 2.2) * u,
      0.7 * u,
      rng.range(-0.5, 0.5) * u,
    )
  }

  // 加上落在地圖上的柔和陰影,雲看起來浮在紙面上方.
  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = height
  const out = canvas.getContext('2d')!
  out.shadowColor = 'rgba(58,38,22,0.24)'
  out.shadowBlur = shadowBlur
  out.shadowOffsetX = shadowDrop * 0.35
  out.shadowOffsetY = shadowDrop
  out.drawImage(layer, 0, 0)
  return canvas
}
