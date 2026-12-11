/**
 * 圖片載入失敗時的替代圖,讓主題永遠可以顯示.
 * 所有素材都有真實圖片,所以這裡只畫最簡單的佔位圖:羊皮紙色底,或一個墨線圓.
 */
const INK = '#4a3322'
const PAPER = '#efe0bf'
const PARCHMENT = '#ead9b5'

export function drawFallback(name: string): HTMLCanvasElement {
  const size = name === 'parchment' ? 512 : 128
  const element = document.createElement('canvas')
  element.width = size
  element.height = size
  const ctx = element.getContext('2d')!
  if (name === 'parchment') {
    ctx.fillStyle = PARCHMENT
    ctx.fillRect(0, 0, size, size)
    return element
  }
  ctx.beginPath()
  ctx.ellipse(64, 64, 30, 30, 0, 0, Math.PI * 2)
  ctx.fillStyle = PAPER
  ctx.fill()
  ctx.strokeStyle = INK
  ctx.lineWidth = 3
  ctx.stroke()
  return element
}
