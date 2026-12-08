import {
  BufferAttribute,
  type BufferGeometry,
  CatmullRomCurve3,
  Color,
  CylinderGeometry,
  DoubleSide,
  FrontSide,
  IcosahedronGeometry,
  MeshStandardMaterial,
  PlaneGeometry,
  TubeGeometry,
  Vector3,
} from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'

import type { VegetationKind } from './vegetation'
import { applySway, type SwayUniforms } from './sway'

export interface VegetationModel {
  geometry: BufferGeometry
  material: MeshStandardMaterial
}

export type VegetationKit = Record<VegetationKind, VegetationModel>

const PALM_FRONDS = 8
const PALM_CROWN = new Vector3(1.3, 3.9, 0)

function paint(geometry: BufferGeometry, hex: string): BufferGeometry {
  const prepared = geometry.index ? geometry.toNonIndexed() : geometry
  prepared.deleteAttribute('uv')
  const color = new Color(hex)
  const count = prepared.getAttribute('position').count
  const colors = new Float32Array(count * 3)
  for (let i = 0; i < count; i++) color.toArray(colors, i * 3)
  prepared.setAttribute('color', new BufferAttribute(colors, 3))
  return prepared
}

function merge(parts: BufferGeometry[]): BufferGeometry {
  const merged = mergeGeometries(parts)
  if (!merged) throw new Error('Failed to merge vegetation geometry')
  parts.forEach((part) => part.dispose())
  return merged
}

function createFrond(angle: number, hex: string): BufferGeometry {
  const length = 2.5
  const frond = new PlaneGeometry(length, 0.6, 6, 1)
  frond.rotateX(-Math.PI / 2)
  frond.translate(length / 2, 0, 0)
  const positions = frond.getAttribute('position')
  for (let i = 0; i < positions.count; i++) {
    const along = positions.getX(i) / length
    positions.setY(i, positions.getY(i) - along * along * 1.3)
    positions.setZ(i, positions.getZ(i) * (1 - along * 0.8))
  }
  frond.computeVertexNormals()
  frond.rotateZ(0.4)
  frond.rotateY(angle)
  frond.translate(PALM_CROWN.x, PALM_CROWN.y, PALM_CROWN.z)
  return paint(frond, hex)
}

function createPalmGeometry(): BufferGeometry {
  const trunkCurve = new CatmullRomCurve3([
    new Vector3(0, 0, 0),
    new Vector3(0.25, 1.4, 0),
    new Vector3(0.75, 2.8, 0),
    PALM_CROWN,
  ])
  const parts = [paint(new TubeGeometry(trunkCurve, 8, 0.14, 5), '#8a6a45')]
  for (let i = 0; i < PALM_FRONDS; i++) {
    const angle = (i / PALM_FRONDS) * Math.PI * 2 + (i % 2) * 0.2
    parts.push(createFrond(angle, i % 2 ? '#56a645' : '#3f8f3a'))
  }
  for (let i = 0; i < 3; i++) {
    const coconut = new IcosahedronGeometry(0.16, 0)
    const angle = (i / 3) * Math.PI * 2
    coconut.translate(
      PALM_CROWN.x + Math.cos(angle) * 0.2,
      PALM_CROWN.y - 0.2,
      PALM_CROWN.z + Math.sin(angle) * 0.2,
    )
    parts.push(paint(coconut, '#6b4a2b'))
  }
  return merge(parts)
}

function canopy(radius: number, x: number, y: number, z: number, hex: string): BufferGeometry {
  const blob = new IcosahedronGeometry(radius, 1)
  blob.scale(1, 0.8, 1)
  blob.translate(x, y, z)
  return paint(blob, hex)
}

function createRainforestTreeGeometry(): BufferGeometry {
  const trunk = new CylinderGeometry(0.18, 0.28, 3, 6)
  trunk.translate(0, 1.5, 0)
  return merge([
    paint(trunk, '#6b4f36'),
    canopy(1.7, 0, 3.6, 0, '#2e6b2b'),
    canopy(1.3, 0.9, 3.1, 0.4, '#3a7a30'),
    canopy(1.2, -0.8, 3.3, -0.5, '#2a5f27'),
    canopy(1, 0.2, 4.6, -0.2, '#357530'),
  ])
}

function createBushGeometry(): BufferGeometry {
  const main = new IcosahedronGeometry(0.8, 0)
  main.translate(0, 0.45, 0)
  const side = new IcosahedronGeometry(0.6, 0)
  side.translate(0.55, 0.35, 0.2)
  const bush = merge([paint(main, '#4f8f36'), paint(side, '#5b9c3c')])
  bush.scale(1, 0.75, 1)
  return bush
}

function createVegetationMaterial(doubleSided: boolean): MeshStandardMaterial {
  return new MeshStandardMaterial({
    vertexColors: true,
    flatShading: true,
    roughness: 0.8,
    side: doubleSided ? DoubleSide : FrontSide,
  })
}

export function createVegetationKit(sway: SwayUniforms): VegetationKit {
  const kit: VegetationKit = {
    palm: { geometry: createPalmGeometry(), material: createVegetationMaterial(true) },
    tree: { geometry: createRainforestTreeGeometry(), material: createVegetationMaterial(false) },
    bush: { geometry: createBushGeometry(), material: createVegetationMaterial(false) },
  }
  applySway(kit.palm.material, sway, 0.03)
  applySway(kit.tree.material, sway, 0.012)
  applySway(kit.bush.material, sway, 0.02)
  return kit
}

export function disposeVegetationKit(kit: VegetationKit): void {
  for (const model of Object.values(kit)) {
    model.geometry.dispose()
    model.material.dispose()
  }
}
