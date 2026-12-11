import { MathUtils, type PerspectiveCamera, Vector3 } from 'three'

export const CAMERA_FOV = 40

const CAMERA_ELEVATION = MathUtils.degToRad(72)
const FRAME_RADIUS_FACTOR = 2.2

export function fitCameraDistance(islandRadius: number, aspect: number): number {
  const halfVertical = MathUtils.degToRad(CAMERA_FOV / 2)
  const halfHorizontal = Math.atan(Math.tan(halfVertical) * aspect)
  const halfFit = Math.min(halfVertical, halfHorizontal)
  return (islandRadius * FRAME_RADIUS_FACTOR) / Math.tan(halfFit)
}

export function placeCamera(
  camera: PerspectiveCamera,
  center: Vector3,
  distance: number,
  yaw = 0,
): void {
  const horizontal = Math.cos(CAMERA_ELEVATION) * distance
  camera.position.set(
    center.x + Math.sin(yaw) * horizontal,
    center.y + Math.sin(CAMERA_ELEVATION) * distance,
    center.z + Math.cos(yaw) * horizontal,
  )
  camera.lookAt(center)
  camera.updateMatrixWorld()
}

export function createGroundVisibility(
  camera: PerspectiveCamera,
  edgeMargin: number,
): (x: number, z: number) => boolean {
  const point = new Vector3()
  return (x, z) => {
    point.set(x, 0, z).project(camera)
    return point.z < 1 && Math.abs(point.x) < edgeMargin && Math.abs(point.y) < edgeMargin
  }
}
