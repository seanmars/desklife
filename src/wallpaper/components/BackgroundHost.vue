<script setup lang="ts">
import { computed } from "vue";
import type { CssIconRect } from "../../shared/types/wallpaper";
import { getThemeDefinition } from "../../themes/registry";

const props = defineProps<{
  themeId: string;
  options: Record<string, unknown>;
  paused: boolean;
  icons: CssIconRect[];
}>();

const activeTheme = computed(() => getThemeDefinition(props.themeId));
</script>

<template>
  <component
    :is="activeTheme.component"
    :key="activeTheme.id"
    :options="options"
    :paused="paused"
    :icons="icons"
  />
</template>
