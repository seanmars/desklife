import { describe, expect, it } from 'vitest'
import { dayProgress, yearProgress } from '../progress/progress'
import { createWidgetInstance, getWidgetDefinition } from '../registry'

describe('createWidgetInstance', () => {
  it('copies defaults so instances do not share state', () => {
    const a = createWidgetInstance('note', 1)
    const b = createWidgetInstance('note', 2)
    a.props.title = 'changed'
    a.layout.x = 0.1
    expect(b.props.title).toBe('FOCUS')
    expect(b.layout.x).toBe(getWidgetDefinition('note')?.defaultLayout.x)
    expect(a.id).not.toBe(b.id)
  })

  it('falls back to the clock widget for unknown types', () => {
    expect(createWidgetInstance('unknown').type).toBe('clock')
  })
})

describe('progress', () => {
  it('computes day progress', () => {
    expect(dayProgress(new Date(2026, 0, 1, 12, 0, 0))).toBe(50)
  })

  it('computes year progress at the start of the year', () => {
    expect(yearProgress(new Date(2026, 0, 1))).toBe(0)
  })
})
