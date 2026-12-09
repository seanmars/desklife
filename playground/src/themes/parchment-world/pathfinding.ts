const DIRS = [
  [1, 0, 1],
  [-1, 0, 1],
  [0, 1, 1],
  [0, -1, 1],
  [1, 1, Math.SQRT2],
  [1, -1, Math.SQRT2],
  [-1, 1, Math.SQRT2],
  [-1, -1, Math.SQRT2],
] as const

/** 最小堆積,存 (cell, priority). */
class MinHeap {
  private cells: number[] = []
  private priorities: number[] = []

  get size(): number {
    return this.cells.length
  }

  push(cell: number, priority: number): void {
    const cells = this.cells
    const priorities = this.priorities
    let i = cells.length
    cells.push(cell)
    priorities.push(priority)
    while (i > 0) {
      const parent = (i - 1) >> 1
      if (priorities[parent]! <= priority) break
      cells[i] = cells[parent]!
      priorities[i] = priorities[parent]!
      i = parent
    }
    cells[i] = cell
    priorities[i] = priority
  }

  pop(): number {
    const cells = this.cells
    const priorities = this.priorities
    const top = cells[0]!
    const lastCell = cells.pop()!
    const lastPriority = priorities.pop()!
    const size = cells.length
    if (size > 0) {
      let i = 0
      while (true) {
        const left = i * 2 + 1
        if (left >= size) break
        const right = left + 1
        const child = right < size && priorities[right]! < priorities[left]! ? right : left
        if (priorities[child]! >= lastPriority) break
        cells[i] = cells[child]!
        priorities[i] = priorities[child]!
        i = child
      }
      cells[i] = lastCell
      priorities[i] = lastPriority
    }
    return top
  }
}

export interface PathOptions {
  width: number
  height: number
  /** 進入某格的成本.回傳 Infinity 表示不能通過. */
  cost: (cell: number) => number
  /** heuristic 的每格最低成本. */
  minCost: number
  maxExpand?: number
}

/** 8 方向 A*.找不到路徑時回傳 null. */
export function findPath(start: number, goal: number, options: PathOptions): number[] | null {
  const { width, height, cost, minCost } = options
  const maxExpand = options.maxExpand ?? Infinity
  if (start === goal) return [start]
  const n = width * height
  const gScore = new Float64Array(n).fill(Infinity)
  const cameFrom = new Int32Array(n).fill(-1)
  const closed = new Uint8Array(n)
  const goalX = goal % width
  const goalY = Math.floor(goal / width)
  const heuristic = (cell: number) =>
    Math.hypot((cell % width) - goalX, Math.floor(cell / width) - goalY) * minCost
  const open = new MinHeap()
  gScore[start] = 0
  open.push(start, heuristic(start))
  let expanded = 0
  while (open.size > 0) {
    const current = open.pop()
    if (current === goal) {
      const path = [current]
      let cell = current
      while (cameFrom[cell]! !== -1) {
        cell = cameFrom[cell]!
        path.push(cell)
      }
      return path.reverse()
    }
    if (closed[current]) continue
    closed[current] = 1
    if (++expanded > maxExpand) return null
    const cx = current % width
    const cy = Math.floor(current / width)
    for (const [dx, dy, step] of DIRS) {
      const nx = cx + dx
      const ny = cy + dy
      if (nx < 0 || ny < 0 || nx >= width || ny >= height) continue
      const next = ny * width + nx
      if (closed[next]) continue
      // 斜向移動不能從兩個不可通行格子之間的角落擠過去.
      if (dx !== 0 && dy !== 0) {
        if (!Number.isFinite(cost(cy * width + nx)) || !Number.isFinite(cost(ny * width + cx)))
          continue
      }
      const enter = cost(next)
      if (!Number.isFinite(enter)) continue
      const tentative = gScore[current]! + enter * step
      if (tentative < gScore[next]!) {
        gScore[next] = tentative
        cameFrom[next] = current
        open.push(next, tentative + heuristic(next))
      }
    }
  }
  return null
}
