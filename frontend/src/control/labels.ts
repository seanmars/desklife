import { Mode, PauseReason, type HostStatus } from '@/shared/types/wallpaper'

export function modeLabel(mode: Mode): string {
  switch (mode) {
    case Mode.ModeRaised24H2:
      return 'Win11 24H2+ 抬高桌面 (Progman)'
    case Mode.ModeClassic:
      return '經典結構 (WorkerW)'
    default:
      return '未掛載 (Detached)'
  }
}

export function pauseLabel(status: HostStatus): string {
  if (!status.paused) return '執行中'
  switch (status.pauseReason) {
    case PauseReason.PauseManual:
      return '已手動暫停'
    case PauseReason.PauseFullscreen:
      return '自動暫停 (前景全螢幕)'
    case PauseReason.PauseMaximized:
      return '自動暫停 (前景最大化)'
    default:
      return `已暫停 (${status.pauseReason})`
  }
}

export type PillTone = 'ok' | 'warn' | 'error'

export function attachPill(status: HostStatus): { label: string; tone: PillTone } {
  if (status.circuitBroken) return { label: '熔斷保護中', tone: 'error' }
  if (status.attached) return { label: '已掛載桌布', tone: 'ok' }
  return { label: '未掛載', tone: 'warn' }
}
