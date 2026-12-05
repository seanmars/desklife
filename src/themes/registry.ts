import type { Component } from "vue";
import type { OptionFieldSchema } from "../shared/types/schema";
import AuroraTheme from "./aurora/AuroraTheme.vue";
import ParticlesTheme from "./particles/ParticlesTheme.vue";
import WavesTheme from "./waves/WavesTheme.vue";

export interface ThemeDefinition {
  id: string;
  name: string;
  description: string;
  previewGradient: string;
  component: Component;
  defaultOptions: Record<string, unknown>;
  optionsSchema: OptionFieldSchema[];
}

export const THEME_REGISTRY: ThemeDefinition[] = [
  {
    id: "aurora",
    name: "極光流光 Aurora",
    description: "柔和流動的環境光暈與深色漸層",
    previewGradient: "linear-gradient(135deg, #050e1d, #0d2642 50%, #38bdf8)",
    component: AuroraTheme,
    defaultOptions: {
      palette: "aurora",
      accentColor: "#38bdf8",
      speed: 1.0,
      glowIntensity: 0.28,
    },
    optionsSchema: [
      {
        key: "palette",
        label: "底色色調",
        type: "select",
        options: [
          { label: "極光藍", value: "aurora" },
          { label: "深海青", value: "ocean" },
          { label: "午夜靛", value: "midnight" },
          { label: "暮色橘紫", value: "sunset" },
        ],
      },
      { key: "accentColor", label: "主光暈顏色", type: "color" },
      {
        key: "speed",
        label: "流動速度",
        type: "range",
        min: 0.2,
        max: 2.5,
        step: 0.1,
        unit: "x",
      },
      {
        key: "glowIntensity",
        label: "光暈強度",
        type: "range",
        min: 0.08,
        max: 0.6,
        step: 0.02,
      },
    ],
  },
  {
    id: "particles",
    name: "星塵粒子 Particles",
    description: "低耗能幾何連線粒子，支援避開桌面圖示流動",
    previewGradient: "linear-gradient(135deg, #030712, #0f172a 60%, #818cf8)",
    component: ParticlesTheme,
    defaultOptions: {
      tone: "deepSpace",
      accentColor: "#38bdf8",
      count: 75,
      speed: 1.0,
      linkLines: true,
      reactToIcons: true,
    },
    optionsSchema: [
      {
        key: "tone",
        label: "背景深淺",
        type: "select",
        options: [
          { label: "深空黑", value: "deepSpace" },
          { label: "深海藍", value: "navy" },
          { label: "曜石炭", value: "obsidian" },
        ],
      },
      { key: "accentColor", label: "粒子顏色", type: "color" },
      {
        key: "count",
        label: "粒子數量",
        type: "range",
        min: 20,
        max: 160,
        step: 5,
      },
      {
        key: "speed",
        label: "移動速度",
        type: "range",
        min: 0.2,
        max: 2.5,
        step: 0.1,
        unit: "x",
      },
      { key: "linkLines", label: "顯示近鄰連線", type: "boolean" },
      {
        key: "reactToIcons",
        label: "粒子繞過桌面圖示流動 (SysListView32)",
        type: "boolean",
      },
    ],
  },
  {
    id: "waves",
    name: "極簡波紋 Waves",
    description: "多層絲綢狀正弦波浪地平線",
    previewGradient: "linear-gradient(135deg, #020617, #0c4a6e 60%, #2dd4bf)",
    component: WavesTheme,
    defaultOptions: {
      baseColor: "#061121",
      accentColor: "#2dd4bf",
      waveCount: 5,
      amplitude: 46,
      speed: 1.0,
    },
    optionsSchema: [
      { key: "baseColor", label: "底層漸層色", type: "color" },
      { key: "accentColor", label: "波紋主色", type: "color" },
      {
        key: "waveCount",
        label: "波浪層數",
        type: "range",
        min: 2,
        max: 8,
        step: 1,
      },
      {
        key: "amplitude",
        label: "波幅高度",
        type: "range",
        min: 15,
        max: 110,
        step: 5,
        unit: "px",
      },
      {
        key: "speed",
        label: "波動速度",
        type: "range",
        min: 0.2,
        max: 2.5,
        step: 0.1,
        unit: "x",
      },
    ],
  },
];

export function getThemeDefinition(themeId: string): ThemeDefinition {
  return (
    THEME_REGISTRY.find((t) => t.id === themeId) ?? THEME_REGISTRY[0]
  );
}
