import { Group, InstancedMesh, type Material, Mesh } from 'three'

import type { TerrainNoise } from './noise'
import type { Rng } from './random'
import { createHeightField, type IslandSpec } from './terrain'
import { createTerrainGeometry } from './terrainMesh'
import { scatterVegetation, type VegetationKind } from './vegetation'
import type { VegetationKit } from './vegetationModels'

export interface IslandGroup {
  group: Group
  dispose(): void
}

export function buildIslandGroup(
  islands: IslandSpec[],
  noise: TerrainNoise,
  rng: Rng,
  terrainMaterial: Material,
  kit: VegetationKit,
): IslandGroup {
  const group = new Group()
  const terrainMeshes: Mesh[] = []
  const instancedMeshes: InstancedMesh[] = []

  for (const island of islands) {
    const mesh = new Mesh(
      createTerrainGeometry(island, createHeightField([island], noise), noise),
      terrainMaterial,
    )
    mesh.receiveShadow = true
    mesh.castShadow = true
    terrainMeshes.push(mesh)
    group.add(mesh)
  }

  const instances = scatterVegetation(islands, createHeightField(islands, noise), noise, rng)
  for (const kind of Object.keys(instances) as VegetationKind[]) {
    const list = instances[kind]
    if (list.length === 0) continue
    const mesh = new InstancedMesh(kit[kind].geometry, kit[kind].material, list.length)
    list.forEach((instance, index) => {
      mesh.setMatrixAt(index, instance.matrix)
      mesh.setColorAt(index, instance.color)
    })
    mesh.castShadow = true
    mesh.receiveShadow = true
    mesh.computeBoundingSphere()
    instancedMeshes.push(mesh)
    group.add(mesh)
  }

  return {
    group,
    dispose() {
      terrainMeshes.forEach((mesh) => mesh.geometry.dispose())
      instancedMeshes.forEach((mesh) => mesh.dispose())
      group.removeFromParent()
    },
  }
}
