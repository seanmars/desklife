<script setup lang="ts">
import { onMounted, onUnmounted, ref, shallowRef, watch } from 'vue'

import {
  createParchmentWorld,
  type HudSnapshot,
  type ParchmentWorldApp,
} from './createParchmentWorld'
import { formatStamp } from './clock'
import type { Inspection } from './inspect'
import { randomSeed } from './random'

const props = withDefaults(defineProps<{ paused?: boolean }>(), { paused: false })

const MIN_SPEED = 1
const MAX_SPEED = 64

const containerRef = ref<HTMLDivElement | null>(null)
const canvasRef = ref<HTMLCanvasElement | null>(null)
const fileRef = ref<HTMLInputElement | null>(null)
const hud = shallowRef<HudSnapshot | null>(null)
const panelOpen = ref(true)
const seedInput = ref('')
const speed = ref(1)
const userPaused = ref(false)
const status = ref('')
const confirmRestart = ref(false)
const tooltip = shallowRef<(Inspection & { x: number; y: number }) | null>(null)

let app: ParchmentWorldApp | null = null
let resizeObserver: ResizeObserver | null = null
let statusTimer: ReturnType<typeof setTimeout> | undefined
let restartTimer: ReturnType<typeof setTimeout> | undefined

function flash(message: string): void {
  status.value = message
  clearTimeout(statusTimer)
  statusTimer = setTimeout(() => (status.value = ''), 3000)
}

onMounted(() => {
  const container = containerRef.value
  const canvas = canvasRef.value
  if (!container || !canvas) return
  app = createParchmentWorld(canvas, {
    storage: window.localStorage,
    onHud: (snapshot) => (hud.value = snapshot),
  })
  // createParchmentWorld 會同步送出第一份 HUD.種子只在這裡填一次,之後使用者可以清空輸入框.
  seedInput.value = hud.value?.seed ?? ''
  app.resize(container.clientWidth, container.clientHeight)
  app.setPaused(props.paused)
  resizeObserver = new ResizeObserver(([entry]) => {
    if (entry) app?.resize(entry.contentRect.width, entry.contentRect.height)
  })
  resizeObserver.observe(container)
})

watch([() => props.paused, userPaused], ([themePaused, paused]) =>
  app?.setPaused(themePaused || paused),
)
watch(speed, (value) => app?.setSpeed(value))

onUnmounted(() => {
  resizeObserver?.disconnect()
  clearTimeout(statusTimer)
  clearTimeout(restartTimer)
  app?.dispose()
  app = null
})

function generate(): void {
  app?.generate(seedInput.value)
  seedInput.value = hud.value?.seed ?? seedInput.value
  flash('A new map is unrolled.')
}

function randomWorld(): void {
  seedInput.value = randomSeed()
  generate()
}

/** Restart 會丟掉目前的進度,所以要在 3 秒內按第二次才執行. */
function restart(): void {
  if (!confirmRestart.value) {
    confirmRestart.value = true
    clearTimeout(restartTimer)
    restartTimer = setTimeout(() => (confirmRestart.value = false), 3000)
    return
  }
  clearTimeout(restartTimer)
  confirmRestart.value = false
  app?.restart()
  flash('The chronicle begins anew.')
}

function setSpeed(value: number): void {
  speed.value = value
  userPaused.value = false
}

function save(): void {
  app?.save()
  flash('Chronicle saved.')
}

function load(): void {
  const ok = app?.load() ?? false
  if (ok) seedInput.value = hud.value?.seed ?? ''
  flash(ok ? 'Chronicle restored.' : 'No saved chronicle found.')
}

function exportFile(): void {
  if (!app || !hud.value) return
  const blob = new Blob([app.exportJson()], { type: 'application/json' })
  const link = document.createElement('a')
  link.href = URL.createObjectURL(blob)
  link.download = `parchment-world-${hud.value.seed}.json`
  link.click()
  URL.revokeObjectURL(link.href)
}

async function importFile(event: Event): Promise<void> {
  const input = event.target as HTMLInputElement
  const file = input.files?.[0]
  input.value = ''
  if (!file || !app) return
  try {
    app.importJson(await file.text())
    seedInput.value = hud.value?.seed ?? ''
    flash('Chronicle imported.')
  } catch (error) {
    flash(error instanceof Error ? error.message : 'Import failed.')
  }
}

function onPointerMove(event: PointerEvent): void {
  const info = app?.inspect(event.offsetX, event.offsetY) ?? null
  tooltip.value = info ? { ...info, x: event.offsetX, y: event.offsetY } : null
}

function onPointerLeave(): void {
  tooltip.value = null
  app?.inspect(-9999, -9999)
}
</script>

<template>
  <div ref="containerRef" class="parchment-world">
    <canvas
      ref="canvasRef"
      class="parchment-world__canvas"
      @pointermove="onPointerMove"
      @pointerleave="onPointerLeave"
    />

    <button
      class="pw-toggle"
      type="button"
      :aria-expanded="panelOpen"
      @click="panelOpen = !panelOpen"
    >
      {{ panelOpen ? 'Fold' : 'Chronicle' }}
    </button>

    <aside v-if="panelOpen && hud" class="pw-panel">
      <header class="pw-panel__head">
        <h2>{{ hud.worldName }}</h2>
        <p class="pw-meta">
          Day {{ hud.day }} · {{ hud.clock }} · <span class="pw-cap">{{ hud.season }}</span> ·
          <span class="pw-cap">{{ hud.weather }}</span>
        </p>
      </header>

      <form class="pw-row" @submit.prevent="generate">
        <input v-model="seedInput" class="pw-input" aria-label="Seed" spellcheck="false" />
        <button type="submit" class="pw-btn">Generate</button>
        <button type="button" class="pw-btn" @click="randomWorld">Random</button>
      </form>

      <div class="pw-row" role="group" aria-label="Speed">
        <button
          type="button"
          class="pw-btn"
          :class="{ 'pw-btn--on': userPaused }"
          @click="userPaused = !userPaused"
        >
          {{ userPaused ? 'Resume' : 'Pause' }}
        </button>
        <input
          class="pw-range"
          type="range"
          aria-label="Speed multiplier"
          :min="MIN_SPEED"
          :max="MAX_SPEED"
          step="0.5"
          :value="speed"
          @input="setSpeed(Number(($event.target as HTMLInputElement).value))"
        />
        <span class="pw-speed">{{ speed.toFixed(1) }}×</span>
      </div>

      <div class="pw-row">
        <button type="button" class="pw-btn" @click="save">Save</button>
        <button type="button" class="pw-btn" @click="load">Load</button>
        <button type="button" class="pw-btn" @click="exportFile">Export</button>
        <button type="button" class="pw-btn" @click="fileRef?.click()">Import</button>
        <button
          type="button"
          class="pw-btn"
          :class="{ 'pw-btn--on': confirmRestart }"
          @click="restart"
        >
          {{ confirmRestart ? 'Sure?' : 'Restart' }}
        </button>
        <input ref="fileRef" type="file" accept="application/json" hidden @change="importFile" />
      </div>
      <p v-if="status" class="pw-status">{{ status }}</p>

      <section class="pw-growth" aria-label="Treasury">
        <p class="pw-growth__head">
          <b>{{ hud.growth.title }}</b>
          <span>Treasury {{ hud.growth.coin }} coin</span>
        </p>
        <p v-if="hud.growth.holdings">{{ hud.growth.holdings }}</p>
        <p v-if="hud.growth.toNextLevel !== null" class="pw-growth__next">
          {{ hud.growth.toNextLevel }} coin of works until the next rank
        </p>
        <ul v-if="hud.growth.works.length" class="pw-growth__works">
          <li v-for="work in hud.growth.works" :key="work">{{ work }}</li>
        </ul>
      </section>

      <ul class="pw-counts">
        <li v-for="item in hud.counts" :key="item.label">
          <span class="pw-cap">{{ item.label }}</span> <b>{{ item.value }}</b>
        </li>
      </ul>

      <dl class="pw-summary">
        <dt>Fortunes</dt>
        <dd>{{ hud.summary.opportunities.join(' · ') }}</dd>
        <dt>Perils</dt>
        <dd>{{ hud.summary.challenges.join(' · ') }}</dd>
      </dl>

      <ol class="pw-log">
        <li
          v-for="entry in hud.log"
          :key="`${entry.time}-${entry.text}`"
          :class="`pw-log--${entry.kind}`"
        >
          <time>{{ formatStamp(entry.time) }}</time>
          {{ entry.text }}
        </li>
      </ol>
    </aside>

    <div
      v-if="tooltip"
      class="pw-tooltip"
      :style="{ left: `${tooltip.x + 16}px`, top: `${tooltip.y + 12}px` }"
    >
      <strong>{{ tooltip.title }}</strong>
      <span v-for="line in tooltip.lines" :key="line">{{ line }}</span>
    </div>
  </div>
</template>

<style scoped>
.parchment-world {
  position: absolute;
  inset: 0;
  overflow: hidden;
  background: #e8d6b0;
  font-family: 'Palatino Linotype', 'Book Antiqua', Palatino, Georgia, serif;
  color: #3b2a1a;
}

.parchment-world__canvas {
  display: block;
  width: 100%;
  height: 100%;
}

.pw-toggle {
  position: absolute;
  right: 14px;
  bottom: 14px;
  z-index: 2;
  padding: 4px 12px;
  border: 1px solid #7a5a3a;
  border-radius: 3px;
  background: rgb(240 226 196 / 0.92);
  color: #4a2e1a;
  font-family: inherit;
  font-size: 13px;
  font-style: italic;
  font-weight: 600;
  cursor: pointer;
}

.pw-panel {
  position: absolute;
  right: 14px;
  bottom: 48px;
  z-index: 1;
  display: flex;
  flex-direction: column;
  gap: 10px;
  width: 320px;
  max-height: calc(100% - 64px);
  padding: 14px 16px;
  overflow-y: auto;
  border: 3px double #7a5a3a;
  border-radius: 2px;
  background: rgb(243 232 208 / 0.94);
  box-shadow: 0 6px 24px rgb(60 35 15 / 0.35);
  font-size: 13px;
}

.pw-panel__head h2 {
  margin: 0;
  font-size: 20px;
  font-style: italic;
  color: #6a2a1a;
}

.pw-meta {
  margin: 2px 0 0;
  color: #5a4030;
}

.pw-cap {
  text-transform: capitalize;
}

.pw-row {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 6px;
}

.pw-input {
  flex: 1;
  min-width: 0;
  padding: 3px 6px;
  border: 1px solid #7a5a3a;
  border-radius: 2px;
  background: #f8efdc;
  color: inherit;
  font: inherit;
}

.pw-btn {
  padding: 3px 9px;
  border: 1px solid #7a5a3a;
  border-radius: 2px;
  background: #ead8b2;
  color: #3b2a1a;
  font: inherit;
  cursor: pointer;
}

.pw-range {
  flex: 1;
  min-width: 0;
  accent-color: #7a4a2a;
  cursor: pointer;
}

.pw-speed {
  min-width: 3.2em;
  text-align: right;
  font-variant-numeric: tabular-nums;
}

.pw-btn:hover {
  background: #dcc496;
}

.pw-btn--on {
  background: #7a4a2a;
  color: #f8efdc;
}

.pw-status {
  margin: 0;
  font-style: italic;
  color: #7a3a1a;
}

.pw-growth {
  display: flex;
  flex-direction: column;
  gap: 2px;
}

.pw-growth p {
  margin: 0;
}

.pw-growth__head {
  display: flex;
  justify-content: space-between;
  gap: 8px;
}

.pw-growth__head b {
  font-variant: small-caps;
  color: #6a4a12;
}

.pw-growth__next {
  font-size: 12px;
  color: #8a6a4a;
}

.pw-growth__works {
  margin: 2px 0 0;
  padding-left: 16px;
  font-style: italic;
}

.pw-counts {
  display: flex;
  flex-wrap: wrap;
  gap: 4px 12px;
  margin: 0;
  padding: 8px 0;
  border-block: 1px solid rgb(122 90 58 / 0.4);
  list-style: none;
}

.pw-summary {
  display: grid;
  grid-template-columns: auto 1fr;
  gap: 2px 10px;
  margin: 0;
}

.pw-summary dt {
  font-weight: 700;
  font-variant: small-caps;
}

.pw-summary dd {
  margin: 0;
}

.pw-log {
  display: flex;
  flex-direction: column;
  gap: 5px;
  max-height: 180px;
  margin: 0;
  padding: 0 4px 0 0;
  overflow-y: auto;
  list-style: none;
  line-height: 1.35;
}

.pw-log time {
  display: block;
  font-size: 11px;
  font-variant: small-caps;
  color: #8a6a4a;
}

.pw-log--battle {
  color: #7a2418;
}

.pw-log--event {
  color: #5a2a6a;
}

.pw-log--nature {
  color: #2f5a2a;
}

.pw-log--growth {
  color: #6a4a12;
}

.pw-log--weather {
  color: #2a4a6a;
}

.pw-tooltip {
  position: absolute;
  z-index: 3;
  display: flex;
  flex-direction: column;
  gap: 1px;
  max-width: 260px;
  padding: 6px 10px;
  border: 1px solid #7a5a3a;
  background: rgb(246 236 214 / 0.96);
  box-shadow: 0 3px 10px rgb(60 35 15 / 0.3);
  font-size: 12px;
  pointer-events: none;
}

.pw-tooltip strong {
  font-size: 13px;
  color: #6a2a1a;
}
</style>
