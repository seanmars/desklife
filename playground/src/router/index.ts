import { createRouter, createWebHistory, type RouteRecordRaw } from 'vue-router'

declare module 'vue-router' {
  interface RouteMeta {
    title?: string
    theme?: boolean
  }
}

export const routes: RouteRecordRaw[] = [
  { path: '/', redirect: '/overview' },
  {
    path: '/overview',
    name: 'overview',
    component: () => import('@/views/OverviewView.vue'),
    meta: { title: 'Overview' },
  },
  {
    path: '/tropical-island',
    name: 'tropical-island',
    component: () => import('@/themes/tropical-island/TropicalIslandTheme.vue'),
    meta: { title: 'Tropical Island', theme: true },
  },
  {
    path: '/parchment-world',
    name: 'parchment-world',
    component: () => import('@/themes/parchment-world/ParchmentWorldTheme.vue'),
    meta: { title: 'Parchment World', theme: true },
  },
]

const router = createRouter({
  history: createWebHistory(import.meta.env.BASE_URL),
  routes,
})

export default router
