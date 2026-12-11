import { describe, it, expect } from 'vitest'
import { flushPromises, mount } from '@vue/test-utils'
import { h } from 'vue'
import { createMemoryHistory, createRouter, type Router, type RouteRecordRaw } from 'vue-router'

import App from '../App.vue'
import { routes } from '../router'

const routesWithoutThemes = routes.filter((route) => !route.meta?.theme)

const routesWithSampleTheme: RouteRecordRaw[] = [
  ...routesWithoutThemes,
  {
    path: '/sample',
    name: 'sample',
    component: { render: () => h('h1', 'Sample Theme') },
    meta: { title: 'Sample', theme: true },
  },
]

async function mountApp(appRoutes: RouteRecordRaw[] = routesWithSampleTheme) {
  const router = createRouter({ history: createMemoryHistory(), routes: appRoutes })
  router.push('/')
  await router.isReady()
  const wrapper = mount(App, { global: { plugins: [router] } })
  await flushPromises()
  return { wrapper, router }
}

function nextNavigation(router: Router) {
  return new Promise<void>((resolve) => {
    const stop = router.afterEach(() => {
      stop()
      resolve()
    })
  })
}

describe('App', () => {
  it('renders a sidebar item for each titled route', async () => {
    const { wrapper } = await mountApp()
    const items = wrapper.findAll('.sidebar__item').map((item) => item.text())
    expect(items).toEqual(['Overview', 'Sample'])
  })

  it('shows the overview by default', async () => {
    const { wrapper } = await mountApp()
    expect(wrapper.find('main h1').text()).toBe('Overview')
  })

  it('switches to a theme when a sidebar item is clicked', async () => {
    const { wrapper, router } = await mountApp()
    const navigated = nextNavigation(router)
    await wrapper.findAll('.sidebar__item')[1]!.trigger('click')
    await navigated
    await flushPromises()
    expect(wrapper.find('main').text()).toContain('Sample Theme')
    expect(wrapper.find('.sidebar__item--active').text()).toBe('Sample')
  })
})

describe('routes', () => {
  it('registers the tropical island as a theme', () => {
    const route = routes.find((r) => r.name === 'tropical-island')
    expect(route?.meta).toEqual({ title: 'Tropical Island', theme: true })
  })

  it('registers the parchment world as a theme', () => {
    const route = routes.find((r) => r.name === 'parchment-world')
    expect(route?.path).toBe('/parchment-world')
    expect(route?.meta).toEqual({ title: 'Parchment World', theme: true })
  })
})

describe('Overview', () => {
  it('lists only theme routes', async () => {
    const { wrapper } = await mountApp()
    const cards = wrapper.findAll('.theme-card').map((card) => card.text())
    expect(cards).toEqual(['Sample'])
  })

  it('switches to a theme when a theme card is clicked', async () => {
    const { wrapper, router } = await mountApp()
    const navigated = nextNavigation(router)
    await wrapper.find('.theme-card').trigger('click')
    await navigated
    await flushPromises()
    expect(wrapper.find('main').text()).toContain('Sample Theme')
    expect(router.currentRoute.value.name).toBe('sample')
  })

  it('shows an empty message when there are no themes', async () => {
    const { wrapper } = await mountApp(routesWithoutThemes)
    expect(wrapper.find('.theme-card').exists()).toBe(false)
    expect(wrapper.find('.empty').exists()).toBe(true)
  })
})
