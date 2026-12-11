import { computed } from 'vue'
import { useRouter, type RouteRecordRaw } from 'vue-router'

export interface NavItem {
  name: NonNullable<RouteRecordRaw['name']>
  title: string
}

function useRouteItems(predicate: (route: RouteRecordRaw) => boolean) {
  const router = useRouter()
  return computed<NavItem[]>(() =>
    router.options.routes
      .filter((route) => route.name && route.meta?.title && predicate(route))
      .map((route) => ({ name: route.name!, title: route.meta!.title! })),
  )
}

export function useNavItems() {
  return useRouteItems(() => true)
}

export function useThemeItems() {
  return useRouteItems((route) => route.meta?.theme === true)
}
