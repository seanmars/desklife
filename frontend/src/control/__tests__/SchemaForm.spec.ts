import { mount } from '@vue/test-utils'
import { describe, expect, it } from 'vitest'
import type { OptionFieldSchema } from '@/shared/types/schema'
import SchemaForm from '../components/SchemaForm.vue'

const schema: OptionFieldSchema[] = [
  { key: 'enabled', label: '啟用', type: 'boolean' },
  { key: 'speed', label: '速度', type: 'range', min: 0, max: 2, step: 0.1, unit: 'x' },
  { key: 'title', label: '標題', type: 'text' },
]

describe('SchemaForm', () => {
  it('renders current values', () => {
    const wrapper = mount(SchemaForm, { props: { schema, values: { speed: 1.5, title: 'Hi' } } })
    expect(wrapper.text()).toContain('1.5x')
    expect((wrapper.find('#sf-title').element as HTMLInputElement).value).toBe('Hi')
  })

  it('emits typed updates', async () => {
    const wrapper = mount(SchemaForm, { props: { schema, values: {} } })

    await wrapper.find('input[type="checkbox"]').setValue(true)
    await wrapper.find('#sf-speed').setValue('0.7')
    await wrapper.find('#sf-title').setValue('Focus')

    expect(wrapper.emitted('update')).toEqual([
      ['enabled', true],
      ['speed', 0.7],
      ['title', 'Focus'],
    ])
  })
})
