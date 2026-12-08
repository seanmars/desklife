import { CatmullRomCurve3, Vector3 } from 'three'

import { lerp, smoothstep } from './math'

export interface RiverSpec {
  points: { x: number; z: number }[]
  streamWidth: number
  riverWidth: number
  mouthWidth: number
  fallAt: number
  poolEndAt: number
}

export interface RiverNode {
  x: number
  z: number
  surface: number
  halfWidth: number
  foam: number
  distanceAlong: number
}

export interface RiverCourse {
  nodes: RiverNode[]
  minX: number
  maxX: number
  minZ: number
  maxZ: number
}

export interface RiverSample {
  distance: number
  surface: number
  halfWidth: number
}

export const RIVER_BANK_WIDTH = 2.2

const NODE_COUNT = 140
const MIN_COURSE_NODES = 12
const MOUTH_HEIGHT = 0.12
const CHANNEL_DEPTH = 0.35
const FLOOR_DEPTH = 0.55
const MIN_FLOOR = 0.03
const MIN_SURFACE = 0.18
const MIN_GRADIENT = 0.01
const FALL_RUN = 5
const POOL_EXTRA_WIDTH = 4.5
const POOL_LENGTH = 6
const FOAM_DECAY_PER_UNIT = 0.75

export function createRiverSample(): RiverSample {
  return { distance: Infinity, surface: 0, halfWidth: 0 }
}

function descendingSurface(natural: number[], spacing: number): number[] {
  const surface: number[] = []
  let level = Infinity
  for (const ground of natural) {
    level = Math.max(MIN_SURFACE, Math.min(level - MIN_GRADIENT * spacing, ground - CHANNEL_DEPTH))
    surface.push(level)
  }
  return surface
}

function cutWaterfall(surface: number[], fallIndex: number, poolEndIndex: number, spacing: number) {
  const poolLevel = surface[poolEndIndex]!
  for (let i = fallIndex; i <= poolEndIndex; i++) surface[i] = poolLevel

  const runNodes = Math.max(1, Math.ceil(FALL_RUN / spacing))
  const topIndex = Math.max(0, fallIndex - runNodes)
  const topLevel = surface[topIndex]!
  for (let i = topIndex; i < fallIndex; i++) {
    const drop = smoothstep(0, 1, (i - topIndex) / (fallIndex - topIndex))
    surface[i] = Math.min(surface[i]!, lerp(topLevel, poolLevel, drop))
  }
}

function channelWidth(spec: RiverSpec, t: number, distancePastFall: number): number {
  const downstream = lerp(spec.riverWidth, spec.mouthWidth, smoothstep(0.8, 1, t))
  const base = lerp(spec.streamWidth, downstream, smoothstep(-1.5, 1.5, distancePastFall))
  const poolOffset = (distancePastFall - POOL_LENGTH * 0.5) / POOL_LENGTH
  return base + POOL_EXTRA_WIDTH * Math.exp(-poolOffset * poolOffset * 4)
}

export function traceRiver(
  spec: RiverSpec,
  originX: number,
  originZ: number,
  naturalHeightAt: (x: number, z: number) => number,
): RiverCourse {
  const curve = new CatmullRomCurve3(
    spec.points.map((point) => new Vector3(originX + point.x, 0, originZ + point.z)),
  )
  const path = curve.getSpacedPoints(NODE_COUNT - 1)
  const spacing = curve.getLength() / (NODE_COUNT - 1)

  const natural: number[] = []
  for (const point of path) {
    const ground = naturalHeightAt(point.x, point.z)
    natural.push(ground)
    if (natural.length > MIN_COURSE_NODES && ground < MOUTH_HEIGHT) break
  }

  const count = natural.length
  const fallIndex = Math.round(spec.fallAt * (count - 1))
  const poolEndIndex = Math.round(spec.poolEndAt * (count - 1))
  const surface = descendingSurface(natural, spacing)
  cutWaterfall(surface, fallIndex, poolEndIndex, spacing)

  const course: RiverCourse = {
    nodes: [],
    minX: Infinity,
    maxX: -Infinity,
    minZ: Infinity,
    maxZ: -Infinity,
  }
  let foam = 0
  for (let i = 0; i < count; i++) {
    const before = surface[Math.max(0, i - 1)]!
    const after = surface[Math.min(count - 1, i + 1)]!
    const steepness = (before - after) / (2 * spacing)
    foam = Math.max(smoothstep(0.35, 1.2, steepness), foam * FOAM_DECAY_PER_UNIT ** spacing)

    const point = path[i]!
    const halfWidth = channelWidth(spec, i / (count - 1), (i - fallIndex) * spacing) / 2
    course.nodes.push({
      x: point.x,
      z: point.z,
      surface: surface[i]!,
      halfWidth,
      foam,
      distanceAlong: i * spacing,
    })
    course.minX = Math.min(course.minX, point.x - halfWidth)
    course.maxX = Math.max(course.maxX, point.x + halfWidth)
    course.minZ = Math.min(course.minZ, point.z - halfWidth)
    course.maxZ = Math.max(course.maxZ, point.z + halfWidth)
  }
  return course
}

export function sampleRiver(
  course: RiverCourse,
  x: number,
  z: number,
  target: RiverSample,
  reach = RIVER_BANK_WIDTH,
): boolean {
  target.distance = Infinity
  if (
    x < course.minX - reach ||
    x > course.maxX + reach ||
    z < course.minZ - reach ||
    z > course.maxZ + reach
  ) {
    return false
  }

  const { nodes } = course
  for (let i = 0; i < nodes.length - 1; i++) {
    const from = nodes[i]!
    const to = nodes[i + 1]!
    const segmentX = to.x - from.x
    const segmentZ = to.z - from.z
    const lengthSquared = segmentX * segmentX + segmentZ * segmentZ
    const along = ((x - from.x) * segmentX + (z - from.z) * segmentZ) / lengthSquared
    const t = Math.min(1, Math.max(0, along))
    const distance = Math.hypot(x - from.x - segmentX * t, z - from.z - segmentZ * t)
    if (distance < target.distance) {
      target.distance = distance
      target.surface = lerp(from.surface, to.surface, t)
      target.halfWidth = lerp(from.halfWidth, to.halfWidth, t)
    }
  }
  return target.distance < target.halfWidth + reach
}

export function sampleRivers(
  courses: RiverCourse[],
  x: number,
  z: number,
  target: RiverSample,
  reach = RIVER_BANK_WIDTH,
): boolean {
  for (const course of courses) {
    if (sampleRiver(course, x, z, target, reach)) return true
  }
  return false
}

export function carveChannel(natural: number, river: RiverSample): number {
  const floor = Math.max(river.surface - FLOOR_DEPTH, MIN_FLOOR)
  const bank = smoothstep(river.halfWidth, river.halfWidth + RIVER_BANK_WIDTH, river.distance)
  return Math.min(natural, lerp(floor, natural, bank))
}
