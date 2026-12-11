<script setup lang="ts">
import { useThemeItems } from '@/composables/useNavItems'

const themes = useThemeItems()
</script>

<template>
  <section>
    <h1>Overview</h1>
    <ul v-if="themes.length" class="theme-grid">
      <li v-for="theme in themes" :key="String(theme.name)">
        <RouterLink :to="{ name: theme.name }" class="theme-card">
          {{ theme.title }}
        </RouterLink>
      </li>
    </ul>
    <p v-else class="empty">No themes yet.</p>
  </section>
</template>

<style scoped>
section {
  padding: 24px;
}

.theme-grid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(200px, 1fr));
  gap: 16px;
  padding: 0;
  margin: 0;
  list-style: none;
}

.theme-card {
  display: flex;
  align-items: flex-end;
  height: 120px;
  padding: 16px;
  border: 1px solid #2c2e35;
  border-radius: 8px;
  background: #1e1f24;
  color: #e4e5e9;
  text-decoration: none;
}

.theme-card:hover {
  border-color: #4a4d57;
  background: #2a2c33;
}

.empty {
  color: #8a8d96;
}
</style>
