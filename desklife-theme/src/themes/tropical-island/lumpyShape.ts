import { BufferAttribute, type BufferGeometry, Color, IcosahedronGeometry, Vector3 } from 'three'
import { mergeGeometries, mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js'

import { lerp } from './math'
import { createRng, randomRange } from './random'

export interface Lobe {
  radius: number
  flatten: number
  x: number
  y: number
  z: number
}

export interface LumpyShapeOptions {
  seed: number
  jitter: number
  shadeLow: number
  shadeHigh: number
}

export function setColors(
  geometry: BufferGeometry,
  colorAt: (index: number, target: Color) => void,
): void {
  const count = geometry.getAttribute('position').count
  const colors = new Float32Array(count * 3)
  const color = new Color()
  for (let i = 0; i < count; i++) {
    colorAt(i, color)
    color.toArray(colors, i * 3)
  }
  geometry.setAttribute('color', new BufferAttribute(colors, 3))
}

export function mergeParts(parts: BufferGeometry[]): BufferGeometry {
  const merged = mergeGeometries(parts)
  if (!merged) throw new Error('Failed to merge geometry parts')
  return merged
}

function createLobe(lobe: Lobe, seed: number, jitter: number): BufferGeometry {
  const sphere = new IcosahedronGeometry(lobe.radius, 1)
  sphere.deleteAttribute('normal')
  sphere.deleteAttribute('uv')
  const lumpy = mergeVertices(sphere)
  const positions = lumpy.getAttribute('position')
  const rng = createRng(seed)
  const vertex = new Vector3()
  for (let i = 0; i < positions.count; i++) {
    vertex
      .fromBufferAttribute(positions, i)
      .multiplyScalar(randomRange(rng, 1 - jitter, 1 + jitter))
    positions.setXYZ(i, vertex.x, vertex.y * lobe.flatten, vertex.z)
  }
  lumpy.computeVertexNormals()
  lumpy.translate(lobe.x, lobe.y, lobe.z)
  return lumpy.toNonIndexed()
}

export function createLumpyShape(lobes: Lobe[], options: LumpyShapeOptions): BufferGeometry {
  const shape = mergeParts(
    lobes.map((lobe, index) => createLobe(lobe, options.seed + index, options.jitter)),
  )
  shape.computeBoundingBox()
  const { min, max } = shape.boundingBox!
  const positions = shape.getAttribute('position')
  setColors(shape, (index, target) => {
    const heightRatio = (positions.getY(index) - min.y) / (max.y - min.y)
    target.setScalar(lerp(options.shadeLow, options.shadeHigh, heightRatio))
  })
  return shape
}
