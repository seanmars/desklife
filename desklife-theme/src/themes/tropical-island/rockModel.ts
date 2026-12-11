import { type BufferGeometry, MeshStandardMaterial } from 'three'

import { createLumpyShape } from './lumpyShape'

export interface RockModel {
  geometry: BufferGeometry
  material: MeshStandardMaterial
}

export function createRockModel(): RockModel {
  return {
    geometry: createLumpyShape([{ radius: 1, flatten: 0.8, x: 0, y: 0.3, z: 0 }], {
      seed: 83,
      jitter: 0.3,
      shadeLow: 0.6,
      shadeHigh: 1.1,
    }),
    material: new MeshStandardMaterial({ vertexColors: true, flatShading: true, roughness: 0.95 }),
  }
}

export function disposeRockModel(model: RockModel): void {
  model.geometry.dispose()
  model.material.dispose()
}
