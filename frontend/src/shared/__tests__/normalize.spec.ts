import { describe, expect, it } from 'vitest'
import type * as config from '@bindings/desklife/internal/config'
import { toAnchor, toAppConfig, toIcons } from '../ipc/normalize'
import { optionBoolean, optionNumber, optionString } from '../options'

const general: config.GeneralSettings = {
  launchAtStartup: false,
  openControlOnLaunch: true,
  pauseOnFullscreen: true,
  pauseOnMaximized: true,
  showDebugBadge: false,
  showIconOverlay: false,
}

describe('toAppConfig', () => {
  it('replaces null maps and slices with empty values', () => {
    const cfg = toAppConfig({
      schemaVersion: 1,
      general,
      monitors: {
        primary: { enabled: true, themeId: 'aurora', themeOptions: null, widgets: null },
      },
    })
    expect(cfg.monitors.primary).toEqual({
      enabled: true,
      themeId: 'aurora',
      themeOptions: {},
      widgets: [],
    })
  })

  it('handles a null monitors map', () => {
    expect(toAppConfig({ schemaVersion: 1, general, monitors: null }).monitors).toEqual({})
  })

  it('falls back to center for unknown anchors', () => {
    expect(toAnchor('nowhere')).toBe('center')
    expect(toAnchor('top-right')).toBe('top-right')
  })
})

describe('toIcons', () => {
  it('turns null rects into an empty list', () => {
    expect(toIcons({ visible: true, rects: null })).toEqual({ visible: true, rects: [] })
  })
})

describe('option readers', () => {
  const values = { n: '1.5', bad: 'abc', s: 7, b: true, nil: null }

  it('reads numbers with fallback', () => {
    expect(optionNumber(values, 'n', 0)).toBe(1.5)
    expect(optionNumber(values, 'bad', 3)).toBe(3)
  })

  it('reads strings and booleans with fallback', () => {
    expect(optionString(values, 's', '')).toBe('7')
    expect(optionString(values, 'nil', 'x')).toBe('x')
    expect(optionBoolean(values, 'b', false)).toBe(true)
    expect(optionBoolean(values, 's', false)).toBe(false)
  })
})
