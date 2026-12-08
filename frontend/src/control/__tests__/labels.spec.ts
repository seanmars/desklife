import { describe, expect, it } from 'vitest'
import { Mode, PauseReason, type HostStatus } from '@/shared/types/wallpaper'
import { attachPill, modeLabel, pauseLabel } from '../labels'

function status(overrides: Partial<HostStatus> = {}): HostStatus {
  return {
    attached: true,
    mode: Mode.ModeRaised24H2,
    screenX: 0,
    screenY: 0,
    screenWidth: 1920,
    screenHeight: 1080,
    paused: false,
    manualPaused: false,
    autoPaused: false,
    pauseReason: PauseReason.PauseNone,
    iconCount: 0,
    iconsVisible: true,
    restartCount: 0,
    circuitBroken: false,
    wallpaperHwnd: '0x1',
    parentHwnd: '0x2',
    configPath: '',
    logPath: '',
    autostartEnabled: false,
    error: '',
    ...overrides,
  }
}

describe('labels', () => {
  it('describes desktop modes', () => {
    expect(modeLabel(Mode.ModeClassic)).toContain('WorkerW')
    expect(modeLabel(Mode.ModeDetached)).toContain('Detached')
  })

  it('describes pause reasons', () => {
    expect(pauseLabel(status())).toBe('執行中')
    expect(
      pauseLabel(status({ paused: true, pauseReason: PauseReason.PauseFullscreen })),
    ).toContain('全螢幕')
  })

  it('prioritises the circuit breaker in the attach pill', () => {
    expect(attachPill(status({ circuitBroken: true })).tone).toBe('error')
    expect(attachPill(status()).tone).toBe('ok')
    expect(attachPill(status({ attached: false })).tone).toBe('warn')
  })
})
