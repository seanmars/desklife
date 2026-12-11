<script setup lang="ts">
import { useNavItems } from '@/composables/useNavItems'

const navItems = useNavItems()
</script>

<template>
  <aside class="sidebar">
    <div class="sidebar__brand">Playground</div>
    <nav class="sidebar__nav">
      <RouterLink
        v-for="item in navItems"
        :key="String(item.name)"
        :to="{ name: item.name }"
        class="sidebar__item"
        active-class="sidebar__item--active"
      >
        {{ item.title }}
      </RouterLink>
    </nav>
  </aside>
</template>

<style scoped>
.sidebar {
  display: flex;
  flex-direction: column;
  width: 220px;
  flex-shrink: 0;
  background: #1e1f24;
  color: #c9cbd1;
  border-right: 1px solid #2c2e35;
}

.sidebar__brand {
  padding: 16px 20px;
  font-weight: 600;
  color: #ffffff;
}

.sidebar__nav {
  display: flex;
  flex-direction: column;
  gap: 2px;
  padding: 8px;
}

.sidebar__item {
  padding: 8px 12px;
  border-radius: 6px;
  color: inherit;
  text-decoration: none;
}

.sidebar__item:hover {
  background: #2a2c33;
}

.sidebar__item--active {
  background: #33363f;
  color: #ffffff;
}
</style>
