import {
  type BufferGeometry,
  type Color,
  Group,
  InstancedMesh,
  type Material,
  type Matrix4,
  Mesh,
  type Vector3,
} from 'three'

import type { TerrainNoise } from './noise'
import type { Rng } from './random'
import { createRiverGeometry } from './riverMesh'
import type { RockModel } from './rockModel'
import { scatterRocks } from './rocks'
import { createHeightField, type IslandSpec, traceRivers } from './terrain'
import { createTerrainGeometry } from './terrainMesh'
import { scatterVegetation, type VegetationKind } from './vegetation'
import type { VegetationKit } from './vegetationModels'

export interface IslandAssets {
  terrainMaterial: Material
  riverMaterial: Material
  vegetation: VegetationKit
  rock: RockModel
}

export interface IslandGroup {
  group: Group
  dispose(): void
}

interface Instance {
  matrix: Matrix4
  color: Color
}

function createInstancedMesh(
  geometry: BufferGeometry,
  material: Material,
  instances: Instance[],
): InstancedMesh {
  const mesh = new InstancedMesh(geometry, material, instances.length)
  instances.forEach((instance, index) => {
    mesh.setMatrixAt(index, instance.matrix)
    mesh.setColorAt(index, instance.color)
  })
  mesh.castShadow = true
  mesh.receiveShadow = true
  mesh.computeBoundingSphere()
  return mesh
}

export function buildIslandGroup(
  islands: IslandSpec[],
  noise: TerrainNoise,
  rng: Rng,
  assets: IslandAssets,
  lightDirection: Vector3,
): IslandGroup {
  const group = new Group()
  const ownedGeometries: BufferGeometry[] = []
  const instancedMeshes: InstancedMesh[] = []
  const rivers = traceRivers(islands, noise)
  const heightAt = createHeightField(islands, noise, rivers)

  for (const island of islands) {
    const geometry = createTerrainGeometry(island, heightAt, noise, rivers)
    const mesh = new Mesh(geometry, assets.terrainMaterial)
    mesh.receiveShadow = true
    mesh.castShadow = true
    ownedGeometries.push(geometry)
    group.add(mesh)
  }

  for (const river of rivers) {
    const geometry = createRiverGeometry(river)
    const mesh = new Mesh(geometry, assets.riverMaterial)
    mesh.renderOrder = 1
    ownedGeometries.push(geometry)
    group.add(mesh)
  }

  const plants = scatterVegetation(islands, heightAt, noise, rng, lightDirection, rivers)
  for (const kind of Object.keys(plants) as VegetationKind[]) {
    if (plants[kind].length === 0) continue
    const model = assets.vegetation[kind]
    instancedMeshes.push(createInstancedMesh(model.geometry, model.material, plants[kind]))
  }

  const rocks = scatterRocks(islands, heightAt, rng, rivers)
  if (rocks.length > 0) {
    instancedMeshes.push(createInstancedMesh(assets.rock.geometry, assets.rock.material, rocks))
  }
  instancedMeshes.forEach((mesh) => group.add(mesh))

  return {
    group,
    dispose() {
      ownedGeometries.forEach((geometry) => geometry.dispose())
      instancedMeshes.forEach((mesh) => mesh.dispose())
      group.removeFromParent()
    },
  }
}
