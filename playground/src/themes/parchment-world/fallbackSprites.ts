/**
 * 程序化的墨線 sprite.agy 還沒產生某張素材時,用這裡的圖代替,讓主題永遠可以顯示.
 * 每張圖畫在 128x128 的畫布上,風格與素材一致:深棕墨線 + 羊皮紙色填色.
 */
const INK = '#4a3322'
const PAPER = '#efe0bf'
const SIZE = 128

type Draw = (ctx: CanvasRenderingContext2D) => void

function canvas(width = SIZE, height = SIZE): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const element = document.createElement('canvas')
  element.width = width
  element.height = height
  const ctx = element.getContext('2d')!
  ctx.strokeStyle = INK
  ctx.fillStyle = PAPER
  ctx.lineWidth = 3
  ctx.lineJoin = 'round'
  ctx.lineCap = 'round'
  return [element, ctx]
}

function shape(ctx: CanvasRenderingContext2D, points: [number, number][], fill = PAPER): void {
  ctx.beginPath()
  points.forEach(([x, y], i) => (i === 0 ? ctx.moveTo(x, y) : ctx.lineTo(x, y)))
  ctx.closePath()
  ctx.fillStyle = fill
  ctx.fill()
  ctx.stroke()
}

function ellipse(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  rx: number,
  ry: number,
  fill = PAPER,
): void {
  ctx.beginPath()
  ctx.ellipse(x, y, rx, ry, 0, 0, Math.PI * 2)
  ctx.fillStyle = fill
  ctx.fill()
  ctx.stroke()
}

function line(ctx: CanvasRenderingContext2D, ...points: [number, number][]): void {
  ctx.beginPath()
  points.forEach(([x, y], i) => (i === 0 ? ctx.moveTo(x, y) : ctx.lineTo(x, y)))
  ctx.stroke()
}

function house(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number): void {
  shape(ctx, [
    [x, y],
    [x + w, y],
    [x + w, y - h],
    [x, y - h],
  ])
  shape(
    ctx,
    [
      [x - 3, y - h],
      [x + w / 2, y - h - w * 0.7],
      [x + w + 3, y - h],
    ],
    '#d9c29a',
  )
  ctx.fillStyle = INK
  ctx.fillRect(x + w / 2 - 2, y - h * 0.55, 4, h * 0.55)
}

function quadruped(
  ctx: CanvasRenderingContext2D,
  body: [number, number],
  head: [number, number],
  legs: number,
  fill: string,
): void {
  const [bw, bh] = body
  for (const lx of [-bw * 0.6, -bw * 0.3, bw * 0.3, bw * 0.6])
    line(ctx, [64 + lx, 72], [64 + lx * 1.05, 72 + legs])
  ellipse(ctx, 64, 66, bw, bh, fill)
  ellipse(ctx, 64 + bw + head[0] * 0.4, 58 - head[1] * 0.3, head[0], head[1], fill)
}

const DRAW: Record<string, Draw> = {
  village(ctx) {
    house(ctx, 18, 100, 26, 22)
    house(ctx, 52, 92, 24, 20)
    house(ctx, 84, 104, 26, 22)
    house(ctx, 40, 118, 22, 18)
  },
  port(ctx) {
    house(ctx, 20, 70, 24, 20)
    house(ctx, 54, 64, 26, 22)
    ctx.lineWidth = 4
    line(ctx, [30, 86], [112, 86])
    for (let x = 40; x <= 108; x += 14) line(ctx, [x, 86], [x, 96])
    ctx.lineWidth = 3
    shape(
      ctx,
      [
        [74, 110],
        [116, 110],
        [108, 120],
        [80, 120],
      ],
      '#c9ab7c',
    )
    line(ctx, [95, 110], [95, 88])
    shape(ctx, [
      [96, 90],
      [110, 106],
      [96, 106],
    ])
  },
  ruins(ctx) {
    for (const [x, h] of [
      [24, 48],
      [48, 70],
      [76, 36],
      [100, 58],
    ] as const) {
      shape(ctx, [
        [x, 108],
        [x + 14, 108],
        [x + 14, 108 - h],
        [x + 9, 104 - h],
        [x, 110 - h],
      ])
    }
    ctx.beginPath()
    ctx.arc(62, 54, 14, Math.PI, Math.PI * 1.7)
    ctx.stroke()
    line(ctx, [14, 112], [116, 112])
  },
  mine(ctx) {
    shape(
      ctx,
      [
        [8, 110],
        [40, 46],
        [70, 30],
        [104, 58],
        [122, 110],
      ],
      '#e2cfa6',
    )
    ctx.beginPath()
    ctx.moveTo(48, 110)
    ctx.lineTo(48, 84)
    ctx.arc(64, 84, 16, Math.PI, 0)
    ctx.lineTo(80, 110)
    ctx.closePath()
    ctx.fillStyle = '#3a281a'
    ctx.fill()
    ctx.stroke()
    ctx.lineWidth = 4
    line(ctx, [46, 110], [46, 80], [82, 80], [82, 110])
  },
  farm(ctx) {
    house(ctx, 16, 108, 34, 24)
    shape(ctx, [
      [80, 112],
      [96, 112],
      [92, 64],
      [84, 64],
    ])
    for (let i = 0; i < 4; i++) {
      const a = (i * Math.PI) / 2 + 0.4
      line(ctx, [88, 62], [88 + Math.cos(a) * 30, 62 + Math.sin(a) * 30])
    }
    ctx.lineWidth = 2
    for (let y = 116; y <= 124; y += 4) line(ctx, [10, y], [118, y])
  },
  camp(ctx) {
    for (const [x, s] of [
      [18, 34],
      [52, 40],
      [88, 30],
    ] as const) {
      shape(
        ctx,
        [
          [x, 104],
          [x + s / 2, 104 - s],
          [x + s, 104],
        ],
        '#d4b98c',
      )
      line(ctx, [x + s / 2, 104 - s], [x + s / 2, 104])
    }
    shape(
      ctx,
      [
        [58, 120],
        [64, 106],
        [70, 120],
      ],
      '#e07a2a',
    )
  },
  bandits(ctx) {
    for (const x of [40, 82]) {
      shape(
        ctx,
        [
          [x - 16, 116],
          [x, 54],
          [x + 16, 116],
        ],
        '#8a7155',
      )
      ellipse(ctx, x, 50, 10, 11, '#6b553e')
    }
    line(ctx, [96, 70], [112, 54])
  },
  ship(ctx) {
    shape(
      ctx,
      [
        [14, 92],
        [114, 92],
        [100, 112],
        [26, 112],
      ],
      '#a98757',
    )
    line(ctx, [64, 92], [64, 18])
    shape(ctx, [
      [66, 22],
      [104, 58],
      [66, 84],
    ])
    shape(ctx, [
      [62, 30],
      [30, 80],
      [62, 84],
    ])
    ctx.lineWidth = 2
    for (let x = 10; x < 120; x += 20) {
      ctx.beginPath()
      ctx.arc(x + 10, 120, 10, Math.PI, 0)
      ctx.stroke()
    }
  },
  sea_serpent(ctx) {
    ctx.lineWidth = 9
    for (const [x, r] of [
      [30, 16],
      [62, 20],
      [94, 14],
    ] as const) {
      ctx.beginPath()
      ctx.arc(x, 96, r, Math.PI, 0)
      ctx.strokeStyle = INK
      ctx.stroke()
    }
    ctx.lineWidth = 3
    ellipse(ctx, 112, 72, 10, 8, '#7d8a6a')
    ctx.lineWidth = 2
    for (let x = 6; x < 124; x += 18) line(ctx, [x, 104], [x + 10, 100], [x + 18, 104])
  },
  wolf(ctx) {
    quadruped(ctx, [30, 13], [12, 9], 30, '#9a8f84')
    line(ctx, [34, 62], [14, 50])
  },
  bear(ctx) {
    quadruped(ctx, [36, 22], [15, 13], 22, '#7a5a3c')
  },
  horse(ctx) {
    quadruped(ctx, [32, 14], [10, 16], 34, '#b08a5e')
    line(ctx, [96, 40], [84, 56])
    line(ctx, [32, 62], [22, 82])
  },
  sheep(ctx) {
    quadruped(ctx, [30, 20], [10, 9], 18, '#f6eedc')
  },
  birds(ctx) {
    ctx.lineWidth = 3
    for (const [x, y] of [
      [30, 50],
      [56, 38],
      [82, 52],
      [44, 72],
      [72, 70],
    ] as const) {
      line(ctx, [x - 10, y - 4], [x, y + 2], [x + 10, y - 4])
    }
  },
  compass(ctx) {
    ctx.lineWidth = 2
    ctx.beginPath()
    ctx.arc(64, 64, 44, 0, Math.PI * 2)
    ctx.stroke()
    ctx.beginPath()
    ctx.arc(64, 64, 38, 0, Math.PI * 2)
    ctx.stroke()
    for (let i = 0; i < 8; i++) {
      const a = (i * Math.PI) / 4 - Math.PI / 2
      const long = i % 2 === 0 ? 58 : 34
      const side = a + Math.PI / 2
      shape(
        ctx,
        [
          [64 + Math.cos(a) * long, 64 + Math.sin(a) * long],
          [64 + Math.cos(side) * 7, 64 + Math.sin(side) * 7],
          [64, 64],
        ],
        i % 2 === 0 ? '#5a3c26' : '#d9c29a',
      )
      shape(
        ctx,
        [
          [64 + Math.cos(a) * long, 64 + Math.sin(a) * long],
          [64 - Math.cos(side) * 7, 64 - Math.sin(side) * 7],
          [64, 64],
        ],
        PAPER,
      )
    }
    ctx.fillStyle = INK
    ctx.font = 'bold 14px Georgia, serif'
    ctx.textAlign = 'center'
    ctx.fillText('N', 64, 12)
  },
  banner(ctx) {
    const w = ctx.canvas.width
    shape(
      ctx,
      [
        [4, 26],
        [44, 26],
        [44, 76],
        [4, 76],
        [20, 51],
      ],
      '#d9c29a',
    )
    shape(
      ctx,
      [
        [w - 4, 26],
        [w - 44, 26],
        [w - 44, 76],
        [w - 4, 76],
        [w - 20, 51],
      ],
      '#d9c29a',
    )
    shape(ctx, [
      [30, 14],
      [w - 30, 14],
      [w - 30, 66],
      [30, 66],
    ])
  },
  cloud(ctx) {
    // 先描邊再填色,只留下聯集的外輪廓.
    const puffs = [
      [34, 76, 20],
      [58, 60, 26],
      [86, 66, 22],
      [104, 80, 15],
      [62, 84, 22],
    ] as const
    const path = new Path2D()
    for (const [x, y, r] of puffs) {
      path.moveTo(x + r, y)
      path.arc(x, y, r, 0, Math.PI * 2)
    }
    ctx.lineWidth = 5
    ctx.strokeStyle = 'rgba(90,62,40,0.75)'
    ctx.stroke(path)
    ctx.fillStyle = '#f7efdd'
    ctx.fill(path)
    ctx.lineWidth = 2
    ctx.strokeStyle = 'rgba(90,62,40,0.35)'
    for (const [x, y, r] of puffs.slice(0, 3)) {
      ctx.beginPath()
      ctx.arc(x, y + 4, r * 0.7, Math.PI * 0.15, Math.PI * 0.6)
      ctx.stroke()
    }
  },
  icon_battle(ctx) {
    ctx.lineWidth = 8
    line(ctx, [26, 26], [102, 102])
    line(ctx, [102, 26], [26, 102])
    ctx.lineWidth = 6
    line(ctx, [30, 86], [42, 98])
    line(ctx, [98, 86], [86, 98])
  },
  icon_trade(ctx) {
    ellipse(ctx, 64, 76, 34, 30, '#b8925c')
    line(ctx, [44, 48], [64, 58], [84, 48])
    ctx.fillStyle = '#e2b84a'
    for (const x of [30, 98]) {
      ctx.beginPath()
      ctx.arc(x, 108, 10, 0, Math.PI * 2)
      ctx.fill()
      ctx.stroke()
    }
  },
  icon_tame(ctx) {
    ctx.lineWidth = 6
    for (const r of [16, 26, 36]) {
      ctx.beginPath()
      ctx.ellipse(64, 60, r, r * 0.7, 0, 0, Math.PI * 2)
      ctx.stroke()
    }
    line(ctx, [96, 70], [116, 116])
  },
  icon_skull(ctx) {
    ellipse(ctx, 64, 54, 34, 32, '#f3ead6')
    shape(
      ctx,
      [
        [46, 82],
        [82, 82],
        [78, 104],
        [50, 104],
      ],
      '#f3ead6',
    )
    ctx.fillStyle = INK
    for (const x of [50, 78]) {
      ctx.beginPath()
      ctx.arc(x, 56, 8, 0, Math.PI * 2)
      ctx.fill()
    }
  },
  icon_fire(ctx) {
    for (const [x, h, color] of [
      [44, 70, '#d9541e'],
      [80, 60, '#d9541e'],
      [62, 92, '#f0a030'],
    ] as const) {
      ctx.beginPath()
      ctx.moveTo(x - 18, 116)
      ctx.quadraticCurveTo(x - 20, 116 - h * 0.6, x, 116 - h)
      ctx.quadraticCurveTo(x + 20, 116 - h * 0.6, x + 18, 116)
      ctx.closePath()
      ctx.fillStyle = color
      ctx.fill()
      ctx.stroke()
    }
  },
  icon_treasure(ctx) {
    shape(
      ctx,
      [
        [20, 112],
        [108, 112],
        [108, 66],
        [20, 66],
      ],
      '#a07848',
    )
    shape(
      ctx,
      [
        [20, 66],
        [30, 30],
        [118, 30],
        [108, 66],
      ],
      '#8a6238',
    )
    ctx.fillStyle = '#e8c050'
    ctx.beginPath()
    ctx.ellipse(64, 66, 40, 10, 0, 0, Math.PI * 2)
    ctx.fill()
    ctx.stroke()
  },
}

function drawParchment(): HTMLCanvasElement {
  const [element, ctx] = canvas(512, 512)
  ctx.fillStyle = '#ead9b5'
  ctx.fillRect(0, 0, 512, 512)
  let seed = 7
  const random = () => {
    seed = (seed * 16807) % 2147483647
    return seed / 2147483647
  }
  for (let i = 0; i < 260; i++) {
    const x = random() * 512
    const y = random() * 512
    const r = 10 + random() * 70
    const gradient = ctx.createRadialGradient(x, y, 0, x, y, r)
    const dark = random() < 0.6
    gradient.addColorStop(0, dark ? 'rgba(150,110,60,0.07)' : 'rgba(255,248,225,0.12)')
    gradient.addColorStop(1, 'rgba(0,0,0,0)')
    ctx.fillStyle = gradient
    ctx.fillRect(x - r, y - r, r * 2, r * 2)
  }
  return element
}

export function drawFallback(name: string): HTMLCanvasElement {
  if (name === 'parchment') return drawParchment()
  const [element, ctx] = name === 'banner' ? canvas(512, 90) : canvas()
  const draw = DRAW[name]
  if (draw) draw(ctx)
  else ellipse(ctx, 64, 64, 30, 30)
  return element
}
