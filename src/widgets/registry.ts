import type { Component } from "vue";
import type { OptionFieldSchema } from "../shared/types/schema";
import type { WidgetInstance, WidgetLayout } from "../shared/types/wallpaper";
import ClockWidget from "./clock/ClockWidget.vue";
import NoteWidget from "./note/NoteWidget.vue";
import ProgressWidget from "./progress/ProgressWidget.vue";

export interface WidgetDefinition {
  type: string;
  name: string;
  description: string;
  component: Component;
  defaultLayout: WidgetLayout;
  defaultProps: Record<string, unknown>;
  optionsSchema: OptionFieldSchema[];
}

export const WIDGET_REGISTRY: WidgetDefinition[] = [
  {
    type: "clock",
    name: "極簡時鐘",
    description: "等寬字體時鐘與中文日期顯示",
    component: ClockWidget,
    defaultLayout: { x: 0.5, y: 0.44, width: 0.36, anchor: "center" },
    defaultProps: {
      hour24: true,
      showSeconds: true,
      showDate: true,
      scale: 1.0,
      accentColor: "#38bdf8",
      glassCard: false,
    },
    optionsSchema: [
      { key: "hour24", label: "24 小時制", type: "boolean" },
      { key: "showSeconds", label: "顯示秒數", type: "boolean" },
      { key: "showDate", label: "顯示日期與星期", type: "boolean" },
      { key: "glassCard", label: "顯示毛玻璃底框", type: "boolean" },
      {
        key: "scale",
        label: "字體縮放",
        type: "range",
        min: 0.6,
        max: 1.6,
        step: 0.05,
        unit: "x",
      },
      { key: "accentColor", label: "光暈顏色", type: "color" },
    ],
  },
  {
    type: "note",
    name: "桌面便籤",
    description: "專注標語、待辦清單或個人備忘卡片",
    component: NoteWidget,
    defaultLayout: { x: 0.84, y: 0.16, width: 0.22, anchor: "top-right" },
    defaultProps: {
      title: "FOCUS",
      content: "Stay calm, build with craft.",
      align: "left",
      opacity: 0.42,
    },
    optionsSchema: [
      { key: "title", label: "小標標題", type: "text", placeholder: "FOCUS" },
      {
        key: "content",
        label: "內文（支援換行）",
        type: "textarea",
        placeholder: "輸入桌面備忘或專注標語...",
      },
      {
        key: "align",
        label: "對齊方式",
        type: "select",
        options: [
          { label: "靠左", value: "left" },
          { label: "置中", value: "center" },
          { label: "靠右", value: "right" },
        ],
      },
      {
        key: "opacity",
        label: "卡片背景不透明度",
        type: "range",
        min: 0.0,
        max: 0.85,
        step: 0.05,
      },
    ],
  },
  {
    type: "progress",
    name: "時間進度條",
    description: "即時顯示今日與年度時間進度",
    component: ProgressWidget,
    defaultLayout: { x: 0.84, y: 0.38, width: 0.22, anchor: "top-right" },
    defaultProps: {
      label: "時間進度",
      showDayProgress: true,
      showYearProgress: true,
      accentColor: "#38bdf8",
    },
    optionsSchema: [
      { key: "label", label: "卡片標題", type: "text" },
      { key: "showDayProgress", label: "顯示今日進度", type: "boolean" },
      { key: "showYearProgress", label: "顯示年度進度", type: "boolean" },
      { key: "accentColor", label: "進度條顏色", type: "color" },
    ],
  },
];

export function getWidgetDefinition(type: string): WidgetDefinition | undefined {
  return WIDGET_REGISTRY.find((w) => w.type === type);
}

export function createWidgetInstance(type: string): WidgetInstance {
  const def = getWidgetDefinition(type) ?? WIDGET_REGISTRY[0];
  return {
    id: `${def.type}-${Date.now().toString(36)}`,
    type: def.type,
    enabled: true,
    layout: { ...def.defaultLayout },
    avoidIcons: true,
    props: { ...def.defaultProps },
  };
}
