import { loadSprites, type Sprites } from './assets'
import { formatClock, dayOf, seasonOf } from './clock'
import { growthSummary, type GrowthSummary } from './growth'
import { inspectAt, type Inspection } from './inspect'
import {
  AUTOSAVE_KEY,
  deserializeState,
  loadFromStorage,
  saveToStorage,
  serializeState,
} from './persistence'
import { randomSeed } from './random'
import { renderStaticMap, renderTerrainLayer } from './renderStatic'
import { createDynamicLayer, type DynamicLayer } from './renderDynamic'
import { createSimulation, type Simulation } from './simulation'
import type { LogEntry } from './simTypes'
import { SPECIES, SPECIES_LIST } from './species'
import type { WorldSummary } from './types'
import { createViewport, toWorld, type Viewport } from './view'
import { generateWorld } from './worldgen'

/** 速度 1 時,現實 1 秒 = 遊戲 6 分鐘,一天約 4 分鐘. */
const GAME_MINUTES_PER_SECOND = 6
const AUTOSAVE_MS = 30_000

export interface HudCount {
  label: string
  value: number
}

export interface HudSnapshot {
  worldName: string
  seed: string
  day: number
  clock: string
  season: string
  weather: string
  counts: HudCount[]
  log: LogEntry[]
  summary: WorldSummary
  growth: GrowthSummary
  generatedSprites: number
}

export interface ParchmentWorldOptions {
  onHud: (hud: HudSnapshot) => void
  storage?: Storage
}

export interface ParchmentWorldApp {
  generate(seed: string): void
  /** 用同一個種子從頭開始. */
  restart(): void
  setSpeed(speed: number): void
  setPaused(paused: boolean): void
  resize(cssWidth: number, cssHeight: number): void
  save(): void
  load(): boolean
  exportJson(): string
  importJson(json: string): void
  inspect(cssX: number, cssY: number): Inspection | null
  dispose(): void
}

export function createParchmentWorld(
  canvas: HTMLCanvasElement,
  options: ParchmentWorldOptions,
): ParchmentWorldApp {
  const ctx = canvas.getContext('2d')!
  const storage = options.storage
  let sim: Simulation = restoreOrCreate()
  let sprites: Sprites | null = null
  let dynamic: DynamicLayer | null = null
  let staticLayer: HTMLCanvasElement | null = null
  let staticKey = ''
  let terrainLayer: HTMLCanvasElement | null = null
  let terrainKey = ''
  let lastStaticAt = 0
  let view: Viewport | null = null
  let cssSize = { width: 0, height: 0 }
  let speed = 1
  let paused = false
  let raf = 0
  let lastFrame = performance.now()
  let lastHud = 0
  let hoverId: number | null = null
  let rebuildTimer: ReturnType<typeof setTimeout> | undefined
  let disposed = false

  function restoreOrCreate(): Simulation {
    // 接續上次的進度.沒有自動存檔時 (例如舊版留下的資料) 改讀手動存檔.
    const saved = storage
      ? (loadFromStorage(storage, AUTOSAVE_KEY) ?? loadFromStorage(storage))
      : null
    if (saved) {
      const world = generateWorld(saved.seed, saved.width, saved.height)
      return createSimulation(world, saved)
    }
    return createSimulation(generateWorld(randomSeed()))
  }

  function rebuildStatic(): void {
    if (!sprites || !view) return
    const size = `${view.width}x${view.height}`
    const key = `${sim.world.seed}:${size}:${sim.state.growth.revision}`
    if (key === staticKey) return
    // 地形底圖只跟世界與畫面大小有關.建設只重畫道路,裝飾,聚落與標籤.
    const terrainFor = `${sim.world.seed}:${sim.world.width}x${sim.world.height}:${size}`
    if (!terrainLayer || terrainFor !== terrainKey) {
      terrainLayer = renderTerrainLayer(sim.world, view, sprites)
      terrainKey = terrainFor
    }
    staticLayer = renderStaticMap(sim.world, view, sprites, terrainLayer)
    staticKey = key
    lastStaticAt = performance.now()
  }

  function scheduleRebuild(delay: number): void {
    clearTimeout(rebuildTimer)
    rebuildTimer = setTimeout(rebuildStatic, delay)
  }

  function pushHud(): void {
    const counts = new Map<string, number>()
    for (const e of sim.state.entities) {
      const label = e.kind === 'animal' ? SPECIES[e.species].label : e.kind
      counts.set(label, (counts.get(label) ?? 0) + 1)
    }
    const order = [
      'party',
      'caravan',
      'bandits',
      'guards',
      'crew',
      'ship',
      'fisher',
      ...SPECIES_LIST.map((s) => SPECIES[s].label),
      'dragon',
      'serpent',
    ]
    options.onHud({
      worldName: sim.world.name,
      seed: sim.world.seed,
      day: dayOf(sim.state.time - sim.state.epoch),
      clock: formatClock(sim.state.time),
      season: seasonOf(sim.state.time),
      weather: sim.state.weather.kind,
      counts: order
        .filter((label) => counts.has(label))
        .map((label) => ({ label, value: counts.get(label)! })),
      // 紀錄的時間改成從第 1 天起算,和面板上的日期一致.
      log: sim.state.log
        .slice(-12)
        .reverse()
        .map((entry) => ({ ...entry, time: entry.time - sim.state.epoch })),
      summary: sim.world.summary,
      growth: growthSummary(sim.context),
      generatedSprites: sprites?.loaded ?? 0,
    })
  }

  function frame(now: number): void {
    if (disposed) return
    const dt = Math.min((now - lastFrame) / 1000, 0.1)
    lastFrame = now
    if (!paused) sim.step(dt * speed * GAME_MINUTES_PER_SECOND)
    const seconds = now / 1000
    // 建設會改變地圖.重畫靜態圖層的成本高,所以最多每 1.5 秒重畫一次.
    if (staticLayer && now - lastStaticAt > 1500) rebuildStatic()
    if (view && staticLayer && dynamic) {
      dynamic.addEffects(sim.drainEffects(), seconds)
      ctx.setTransform(1, 0, 0, 1, 0, 0)
      ctx.drawImage(staticLayer, 0, 0, view.width, view.height)
      dynamic.draw(ctx, sim, view, seconds, paused ? 0 : dt, hoverId, speed)
    } else if (view) {
      ctx.setTransform(1, 0, 0, 1, 0, 0)
      ctx.fillStyle = '#e8d6b0'
      ctx.fillRect(0, 0, view.width, view.height)
    }
    if (now - lastHud > 250) {
      lastHud = now
      pushHud()
    }
    raf = requestAnimationFrame(frame)
  }

  function setSimulation(next: Simulation): void {
    sim = next
    staticKey = ''
    rebuildStatic()
    pushHud()
  }

  function autosave(): void {
    if (storage) saveToStorage(storage, sim.state, AUTOSAVE_KEY)
  }

  const autosaveTimer = setInterval(autosave, AUTOSAVE_MS)

  loadSprites().then((loaded) => {
    if (disposed) return
    sprites = loaded
    dynamic = createDynamicLayer(loaded)
    rebuildStatic()
  })
  raf = requestAnimationFrame(frame)
  pushHud()

  return {
    generate(seed) {
      setSimulation(createSimulation(generateWorld(seed.trim() || randomSeed())))
    },
    restart() {
      setSimulation(createSimulation(generateWorld(sim.world.seed)))
      autosave()
    },
    setSpeed(value) {
      speed = value
    },
    setPaused(value) {
      paused = value
      lastFrame = performance.now()
    },
    resize(width, height) {
      if (width < 1 || height < 1) return
      cssSize = { width, height }
      const dpr = Math.min(window.devicePixelRatio || 1, 1.5)
      view = createViewport(cssSize.width, cssSize.height, dpr, sim.world)
      canvas.width = view.width
      canvas.height = view.height
      scheduleRebuild(staticLayer ? 150 : 0)
    },
    save() {
      if (storage) saveToStorage(storage, sim.state)
    },
    load() {
      const saved = storage ? loadFromStorage(storage) : null
      if (!saved) return false
      setSimulation(createSimulation(generateWorld(saved.seed, saved.width, saved.height), saved))
      return true
    },
    exportJson() {
      return serializeState(sim.state)
    },
    importJson(json) {
      const state = deserializeState(json)
      setSimulation(createSimulation(generateWorld(state.seed, state.width, state.height), state))
    },
    inspect(cssX, cssY) {
      if (!view) return null
      const info = inspectAt(sim, toWorld(view, { x: cssX * view.dpr, y: cssY * view.dpr }))
      hoverId = info?.id ?? null
      return info
    },
    dispose() {
      disposed = true
      cancelAnimationFrame(raf)
      clearTimeout(rebuildTimer)
      clearInterval(autosaveTimer)
      autosave()
    },
  }
}
