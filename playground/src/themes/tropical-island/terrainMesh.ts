import { BufferAttribute, BufferGeometry, Color, MeshStandardMaterial, PlaneGeometry } from 'three'

import { type Biome, classifyBiome } from './biome'
import { clamp, smoothstep } from './math'
import type { TerrainNoise } from './noise'
import { type HeightField, type IslandSpec, islandExtent, SEABED_DEPTH } from './terrain'
import { moistureAt } from './vegetation'

const CELLS_PER_UNIT = 1.1
const MIN_SEGMENTS = 48
const MAX_SEGMENTS = 320

const BIOME_COLORS: Record<Biome, [Color, Color]> = {
  seabed: [new Color('#e6d6a2'), new Color('#3f7f86')],
  wetSand: [new Color('#c9b385'), new Color('#d8c395')],
  sand: [new Color('#f1e2b6'), new Color('#e4cf98')],
  grass: [new Color('#93c453'), new Color('#5f9a3a')],
  rainforest: [new Color('#2f6e2c'), new Color('#1c4a22')],
  rock: [new Color('#857767'), new Color('#5c5249')],
  peak: [new Color('#5a524a'), new Color('#46403a')],
}

const CORAL_COLOR = new Color('#6f8f63')

function biomeColor(biome: Biome, height: number, variation: number, target: Color): Color {
  const [from, to] = BIOME_COLORS[biome]
  if (biome !== 'seabed') return target.lerpColors(from, to, variation)
  target.lerpColors(from, to, smoothstep(0, SEABED_DEPTH * 0.6, height))
  const coral = smoothstep(0.55, 0.8, variation) * smoothstep(-0.3, -1, height) * 0.7
  return target.lerp(CORAL_COLOR, coral)
}

export function createTerrainMaterial(): MeshStandardMaterial {
  return new MeshStandardMaterial({ vertexColors: true, roughness: 0.92, metalness: 0 })
}

export function createTerrainGeometry(
  island: IslandSpec,
  heightAt: HeightField,
  noise: TerrainNoise,
): BufferGeometry {
  const size = islandExtent(island) * 2
  const segments = Math.round(clamp(size * CELLS_PER_UNIT, MIN_SEGMENTS, MAX_SEGMENTS))
  const geometry = new PlaneGeometry(size, size, segments, segments)
  geometry.rotateX(-Math.PI / 2)
  geometry.translate(island.x, 0, island.z)
  geometry.deleteAttribute('uv')

  const positions = geometry.getAttribute('position')
  for (let i = 0; i < positions.count; i++) {
    positions.setY(i, heightAt(positions.getX(i), positions.getZ(i)))
  }
  geometry.computeVertexNormals()

  const normals = geometry.getAttribute('normal')
  const colors = new Float32Array(positions.count * 3)
  const color = new Color()
  for (let i = 0; i < positions.count; i++) {
    const x = positions.getX(i)
    const z = positions.getZ(i)
    const height = positions.getY(i)
    const moisture = moistureAt(noise, x, z)
    const biome = classifyBiome(height, 1 - normals.getY(i), moisture)
    const variation = clamp(noise.fbm(x * 0.08, z * 0.08 + 50, 2) * 0.5 + 0.5, 0, 1)
    biomeColor(biome, height, variation, color).toArray(colors, i * 3)
  }
  geometry.setAttribute('color', new BufferAttribute(colors, 3))
  geometry.computeBoundingSphere()
  return geometry
}
