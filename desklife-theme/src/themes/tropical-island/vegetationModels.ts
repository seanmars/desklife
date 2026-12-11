import {
  type BufferGeometry,
  CatmullRomCurve3,
  Color,
  type ColorRepresentation,
  DoubleSide,
  FrontSide,
  MeshStandardMaterial,
  PlaneGeometry,
  TubeGeometry,
  Vector3,
} from 'three'

import { createLumpyShape, mergeParts, setColors } from './lumpyShape'
import { applySway, type SwayUniforms } from './sway'
import type { VegetationKind } from './vegetation'

export interface VegetationModel {
  geometry: BufferGeometry
  material: MeshStandardMaterial
}

export type VegetationKit = Record<VegetationKind, VegetationModel>

const PALM_CROWN = new Vector3(0.9, 3.3, 0)
const FROND_BASE_COLOR = new Color('#1f6a2a')
const FROND_TIP_COLOR = new Color('#69b83c')

function paint(geometry: BufferGeometry, hex: ColorRepresentation): BufferGeometry {
  const prepared = geometry.index ? geometry.toNonIndexed() : geometry
  prepared.deleteAttribute('uv')
  const solid = new Color(hex)
  setColors(prepared, (_, target) => target.copy(solid))
  return prepared
}

function createBushGeometry(): BufferGeometry {
  return createLumpyShape(
    [
      { radius: 0.7, flatten: 0.7, x: 0, y: 0.4, z: 0 },
      { radius: 0.5, flatten: 0.7, x: 0.5, y: 0.3, z: 0.2 },
    ],
    { seed: 47, jitter: 0.22, shadeLow: 0.38, shadeHigh: 1 },
  )
}

function createFrond(angle: number, lift: number, length: number, droop: number): BufferGeometry {
  const frond = new PlaneGeometry(length, 0.5, 4, 2)
  frond.rotateX(-Math.PI / 2)
  frond.translate(length / 2, 0, 0)
  const positions = frond.getAttribute('position')
  for (let i = 0; i < positions.count; i++) {
    const along = positions.getX(i) / length
    const across = positions.getZ(i)
    const taper = Math.sin(Math.min(1, along * 1.15 + 0.12) * Math.PI) * 0.9 + 0.1
    positions.setY(i, -along * along * droop - Math.abs(across) * 0.35)
    positions.setZ(i, across * taper)
  }
  frond.computeVertexNormals()
  frond.rotateZ(lift)
  frond.rotateY(angle)
  frond.translate(PALM_CROWN.x, PALM_CROWN.y, PALM_CROWN.z)
  const prepared = frond.toNonIndexed()
  prepared.deleteAttribute('uv')
  const tipDistance = length * Math.cos(lift)
  const leaf = prepared.getAttribute('position')
  setColors(prepared, (index, target) => {
    const reach = Math.hypot(leaf.getX(index) - PALM_CROWN.x, leaf.getZ(index) - PALM_CROWN.z)
    target.lerpColors(FROND_BASE_COLOR, FROND_TIP_COLOR, Math.min(1, reach / tipDistance))
  })
  return prepared
}

function createPalmGeometry(): BufferGeometry {
  const trunkCurve = new CatmullRomCurve3([
    new Vector3(0, 0, 0),
    new Vector3(0.15, 1.1, 0),
    new Vector3(0.5, 2.3, 0),
    PALM_CROWN,
  ])
  const parts = [paint(new TubeGeometry(trunkCurve, 6, 0.1, 5), '#a08060')]
  const upperFronds = 6
  const lowerFronds = 7
  for (let i = 0; i < upperFronds; i++) {
    parts.push(createFrond((i / upperFronds) * Math.PI * 2, 0.5, 1.8, 0.9))
  }
  for (let i = 0; i < lowerFronds; i++) {
    parts.push(createFrond((i / lowerFronds) * Math.PI * 2 + 0.4, 0.08, 2.2, 1.3))
  }
  return mergeParts(parts)
}

function createVegetationMaterial(doubleSided: boolean): MeshStandardMaterial {
  return new MeshStandardMaterial({
    vertexColors: true,
    roughness: 0.85,
    side: doubleSided ? DoubleSide : FrontSide,
  })
}

export function createVegetationKit(sway: SwayUniforms): VegetationKit {
  const kit: VegetationKit = {
    palm: { geometry: createPalmGeometry(), material: createVegetationMaterial(true) },
    bush: { geometry: createBushGeometry(), material: createVegetationMaterial(false) },
  }
  applySway(kit.palm.material, sway, 0.03)
  applySway(kit.bush.material, sway, 0.02)
  return kit
}

export function disposeVegetationKit(kit: VegetationKit): void {
  for (const model of Object.values(kit)) {
    model.geometry.dispose()
    model.material.dispose()
  }
}
