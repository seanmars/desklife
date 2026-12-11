import { BufferAttribute, BufferGeometry, Color, MeshStandardMaterial, PlaneGeometry } from 'three'

import { type BiomeWeights, blendBiomes, createBiomeWeights, moistureAt } from './biome'
import { clamp, smoothstep } from './math'
import type { TerrainNoise } from './noise'
import { createRiverSample, type RiverCourse, sampleRivers } from './river'
import { NOISE_GLSL } from './shaderNoise'
import { type HeightField, type IslandSpec, islandShallowExtent } from './terrain'

const CELLS_PER_UNIT = 1.4
const MIN_SEGMENTS = 48
const MAX_SEGMENTS = 480
const SEABED_FADE_DEPTH = -6
const RIVERBED_FADE = 1.2

type ColorRange = [Color, Color]

const SEABED_COLORS: ColorRange = [new Color('#f0e4bd'), new Color('#a9bfa6')]
const WET_SAND_COLORS: ColorRange = [new Color('#ecdcae'), new Color('#f5e8c2')]
const DRY_SAND_COLORS: ColorRange = [new Color('#fff2cf'), new Color('#f4dca4')]
const LOWLAND_COLORS: ColorRange = [new Color('#86c44c'), new Color('#4f9a36')]
const HIGHLAND_COLORS: ColorRange = [new Color('#6aa544'), new Color('#3f7a30')]
const STEEP_GRASS_COLORS: ColorRange = [new Color('#4f8f38'), new Color('#33682a')]
const COASTAL_ROCK_COLORS: ColorRange = [new Color('#8c7f70'), new Color('#564d45')]
const RIVERBED_COLORS: ColorRange = [new Color('#9aa184'), new Color('#6c755c')]

const SHORE_DETAIL_GLSL = /* glsl */ `
  vec2 terrainXZ = vTerrainPosition.xz;
  float terrainY = vTerrainPosition.y;
  float aboveWater = step(0.0, terrainY);

  diffuseColor.rgb *= 1.0 + 0.1 * fbm3(terrainXZ * 0.55);

  const float maxReach = 0.42;
  float reach = 0.05 + (maxReach - 0.07) * swashLevel(terrainXZ, uTime);
  float terrainWetness = (1.0 - smoothstep(maxReach * 0.5, maxReach * 1.6, terrainY)) * aboveWater;
  diffuseColor.rgb *= mix(1.0, 0.7, terrainWetness);

  float film = (1.0 - smoothstep(reach - 0.03, reach, terrainY)) * aboveWater;
  diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.6, 0.86, 0.82), film * 0.3);

  float front = smoothstep(reach - 0.1, reach - 0.01, terrainY) * (1.0 - smoothstep(reach, reach + 0.02, terrainY));
  float frontFoam = front * mix(0.45, 1.0, foamLace(terrainXZ, uTime)) * aboveWater;
  diffuseColor.rgb = mix(diffuseColor.rgb, vec3(1.0), frontFoam);
`

const scratchColor = new Color()

function blendToward(target: Color, range: ColorRange, variation: number, weight: number): void {
  if (weight <= 0) return
  target.lerp(scratchColor.lerpColors(range[0], range[1], variation), weight)
}

function terrainColor(
  height: number,
  variation: number,
  weights: BiomeWeights,
  target: Color,
): Color {
  if (height < 0) {
    return target.lerpColors(
      SEABED_COLORS[0],
      SEABED_COLORS[1],
      smoothstep(0, SEABED_FADE_DEPTH, height),
    )
  }
  target.lerpColors(WET_SAND_COLORS[0], WET_SAND_COLORS[1], variation)
  blendToward(target, DRY_SAND_COLORS, variation, weights.drySand)
  blendToward(target, LOWLAND_COLORS, variation, weights.lowland)
  blendToward(target, HIGHLAND_COLORS, variation, weights.highland)
  blendToward(target, STEEP_GRASS_COLORS, variation, weights.steepGrass)
  blendToward(target, COASTAL_ROCK_COLORS, variation, weights.coastalRock)
  return target
}

export function createTerrainMaterial(time: { value: number }): MeshStandardMaterial {
  const material = new MeshStandardMaterial({ vertexColors: true, roughness: 0.92, metalness: 0 })
  material.onBeforeCompile = (shader) => {
    shader.uniforms.uTime = time
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vTerrainPosition;')
      .replace(
        '#include <begin_vertex>',
        '#include <begin_vertex>\nvTerrainPosition = (modelMatrix * vec4(position, 1.0)).xyz;',
      )
    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>\nuniform float uTime;\nvarying vec3 vTerrainPosition;\n${NOISE_GLSL}`,
      )
      .replace('#include <color_fragment>', `#include <color_fragment>\n${SHORE_DETAIL_GLSL}`)
      .replace(
        '#include <roughnessmap_fragment>',
        '#include <roughnessmap_fragment>\nroughnessFactor = mix(roughnessFactor, 0.3, terrainWetness);',
      )
  }
  return material
}

export function createTerrainGeometry(
  island: IslandSpec,
  heightAt: HeightField,
  noise: TerrainNoise,
  rivers: RiverCourse[],
): BufferGeometry {
  const size = islandShallowExtent(island) * 2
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
  const weights = createBiomeWeights()
  const river = createRiverSample()
  for (let i = 0; i < positions.count; i++) {
    const x = positions.getX(i)
    const z = positions.getZ(i)
    const height = positions.getY(i)
    blendBiomes(height, 1 - normals.getY(i), moistureAt(noise, x, z), weights)
    const variation = clamp(noise.fbm(x * 0.08, z * 0.08 + 50, 3) * 0.7 + 0.5, 0, 1)
    terrainColor(height, variation, weights, color)
    if (height > 0 && sampleRivers(rivers, x, z, river)) {
      const bed = 1 - smoothstep(river.halfWidth, river.halfWidth + RIVERBED_FADE, river.distance)
      blendToward(color, RIVERBED_COLORS, variation, bed)
    }
    color.toArray(colors, i * 3)
  }
  geometry.setAttribute('color', new BufferAttribute(colors, 3))
  geometry.computeBoundingSphere()
  return geometry
}
