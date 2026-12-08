import { describe, expect, it } from 'vitest'
import { anchorTopLeft, computeAvoidanceOffset, toCssRects } from '../iconAvoidance'

const VIEWPORT = { w: 1920, h: 1080 }

describe('toCssRects', () => {
  it('converts physical pixels to CSS pixels', () => {
    const rects = toCssRects({ visible: true, rects: [[100, 200, 180, 300]] }, 2)
    expect(rects).toEqual([{ x: 50, y: 100, w: 40, h: 50 }])
  })

  it('returns nothing when icons are hidden', () => {
    expect(toCssRects({ visible: false, rects: [[0, 0, 10, 10]] }, 1)).toEqual([])
  })
})

describe('anchorTopLeft', () => {
  it.each([
    ['top-left', { x: 100, y: 100 }],
    ['center', { x: 50, y: 75 }],
    ['top-right', { x: 0, y: 100 }],
    ['bottom-left', { x: 100, y: 50 }],
    ['bottom-right', { x: 0, y: 50 }],
  ] as const)('resolves %s anchor', (anchor, expected) => {
    expect(anchorTopLeft(100, 100, 100, 50, anchor)).toEqual(expected)
  })
})

describe('computeAvoidanceOffset', () => {
  const widget = { x: 400, y: 300, w: 200, h: 100 }

  it('does not move a widget that overlaps nothing', () => {
    const icons = [{ x: 10, y: 10, w: 60, h: 60 }]
    expect(computeAvoidanceOffset(widget, icons, VIEWPORT.w, VIEWPORT.h)).toEqual({ dx: 0, dy: 0 })
  })

  it('moves an overlapping widget to a free spot', () => {
    const icons = [{ x: 450, y: 320, w: 60, h: 60 }]
    const { dx, dy } = computeAvoidanceOffset(widget, icons, VIEWPORT.w, VIEWPORT.h)
    expect(dx !== 0 || dy !== 0).toBe(true)

    const moved = { x: widget.x + dx, y: widget.y + dy, w: widget.w, h: widget.h }
    const icon = icons[0]!
    const pad = 14
    const overlaps =
      moved.x < icon.x + icon.w + pad &&
      moved.x + moved.w > icon.x - pad &&
      moved.y < icon.y + icon.h + pad &&
      moved.y + moved.h > icon.y - pad
    expect(overlaps).toBe(false)
  })

  it('keeps the widget inside the viewport margins', () => {
    const corner = { x: 16, y: 16, w: 200, h: 100 }
    const icons = [{ x: 0, y: 0, w: 120, h: 120 }]
    const { dx, dy } = computeAvoidanceOffset(corner, icons, VIEWPORT.w, VIEWPORT.h)
    expect(corner.x + dx).toBeGreaterThanOrEqual(16)
    expect(corner.y + dy).toBeGreaterThanOrEqual(16)
  })
})
