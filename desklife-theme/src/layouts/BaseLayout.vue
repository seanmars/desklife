<script setup lang="ts">
import AppSidebar from '@/components/AppSidebar.vue'
</script>

<template>
  <div class="base-layout">
    <AppSidebar />
    <main class="base-layout__main">
      <slot />
    </main>
  </div>
</template>

<style scoped>
.base-layout {
  display: flex;
  height: 100%;
}

.base-layout__main {
  position: relative;
  flex: 1;
  min-width: 0;
  overflow: auto;
}
</style>
