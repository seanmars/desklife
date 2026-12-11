import {
  ACESFilmicToneMapping,
  DirectionalLight,
  HemisphereLight,
  MathUtils,
  PCFShadowMap,
  PerspectiveCamera,
  PMREMGenerator,
  Scene,
  Vector2,
  Vector3,
  type WebGLRenderTarget,
  WebGLRenderer,
} from 'three'
import { Sky } from 'three/addons/objects/Sky.js'

import { CAMERA_FOV, createGroundVisibility, fitCameraDistance, placeCamera } from './camera'
import { createCloudShadows } from './cloudShadows'
import { buildIslandGroup, type IslandAssets, type IslandGroup } from './islandGroup'
import { createIsletSpec, MAIN_ISLAND } from './islands'
import { layoutIslets } from './isletLayout'
import { createTerrainNoise } from './noise'
import { bakeCoastMap, createOcean } from './ocean'
import { createRng, randomRange } from './random'
import { createRiverMaterial } from './riverMesh'
import { createRockModel, disposeRockModel } from './rockModel'
import { createSwayUniforms } from './sway'
import {
  createHeightField,
  createShoreField,
  type IslandSpec,
  islandClearance,
  islandShallowExtent,
} from './terrain'
import { createTerrainMaterial } from './terrainMesh'
import { createVegetationKit, disposeVegetationKit } from './vegetationModels'

const WORLD_SEED = 20261208
const SUN_ELEVATION = 40
const SUN_AZIMUTH = 250
const WIND_DIRECTION = new Vector2(0.8, 0.6)
const MAX_FRAME_SECONDS = 0.1
const REBUILD_DELAY_MS = 250
const ASPECT_EPSILON = 0.001
const CAMERA_SWAY_YAW = MathUtils.degToRad(2.5)
const SHADOW_MAP_SIZE = 4096

export interface IslandScene {
  resize(width: number, height: number): void
  setPaused(paused: boolean): void
  dispose(): void
}

function sunDirection(): Vector3 {
  return new Vector3().setFromSphericalCoords(
    1,
    MathUtils.degToRad(90 - SUN_ELEVATION),
    MathUtils.degToRad(SUN_AZIMUTH),
  )
}

function createRenderer(container: HTMLElement): WebGLRenderer {
  const renderer = new WebGLRenderer({ antialias: true, powerPreference: 'high-performance' })
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2))
  renderer.toneMapping = ACESFilmicToneMapping
  renderer.toneMappingExposure = 0.5
  renderer.shadowMap.enabled = true
  renderer.shadowMap.type = PCFShadowMap
  renderer.shadowMap.autoUpdate = false
  renderer.domElement.style.display = 'block'
  renderer.domElement.style.width = '100%'
  renderer.domElement.style.height = '100%'
  container.appendChild(renderer.domElement)
  return renderer
}

function createSkyEnvironment(renderer: WebGLRenderer, sun: Vector3): WebGLRenderTarget {
  const sky = new Sky()
  sky.scale.setScalar(10000)
  sky.material.uniforms.turbidity!.value = 1.6
  sky.material.uniforms.rayleigh!.value = 2.4
  sky.material.uniforms.sunPosition!.value.copy(sun)
  const skyScene = new Scene()
  skyScene.add(sky)
  const pmrem = new PMREMGenerator(renderer)
  const environment = pmrem.fromScene(skyScene)
  pmrem.dispose()
  sky.geometry.dispose()
  sky.material.dispose()
  return environment
}

function createSunLight(): DirectionalLight {
  const light = new DirectionalLight('#fff0d8', 4.6)
  light.castShadow = true
  light.shadow.mapSize.set(SHADOW_MAP_SIZE, SHADOW_MAP_SIZE)
  light.shadow.bias = -0.0004
  light.shadow.normalBias = 0.5
  light.shadow.radius = 2
  return light
}

function fitShadowToIslands(light: DirectionalLight, sun: Vector3, islands: IslandSpec[]): void {
  const reach = Math.max(
    ...islands.map((island) => Math.hypot(island.x, island.z) + islandShallowExtent(island)),
  )
  light.position.copy(sun).multiplyScalar(reach * 2)
  Object.assign(light.shadow.camera, {
    left: -reach,
    right: reach,
    top: reach,
    bottom: -reach,
    near: 1,
    far: reach * 4,
  })
  light.shadow.camera.updateProjectionMatrix()
}

export function createIslandScene(container: HTMLElement): IslandScene {
  const renderer = createRenderer(container)
  const scene = new Scene()
  const camera = new PerspectiveCamera(CAMERA_FOV, 1, 1, 5000)
  const islandCenter = new Vector3(MAIN_ISLAND.x, 0, MAIN_ISLAND.z)
  let cameraDistance = fitCameraDistance(MAIN_ISLAND.radius, 1)

  const sun = sunDirection()
  const environment = createSkyEnvironment(renderer, sun)
  scene.environment = environment.texture
  scene.environmentIntensity = 0.26

  const sunLight = createSunLight()
  scene.add(sunLight, sunLight.target)
  scene.add(new HemisphereLight('#cdeeff', '#4a6b3a', 0.45))

  const noise = createTerrainNoise(createRng(WORLD_SEED))
  const sway = createSwayUniforms()
  const assets: IslandAssets = {
    terrainMaterial: createTerrainMaterial(sway.uTime),
    riverMaterial: createRiverMaterial(sway.uTime),
    vegetation: createVegetationKit(sway),
    rock: createRockModel(),
  }
  const mainGroup = buildIslandGroup([MAIN_ISLAND], noise, createRng(WORLD_SEED + 1), assets, sun)
  scene.add(mainGroup.group)

  const ocean = createOcean(sun, WIND_DIRECTION)
  const cloudShadows = createCloudShadows(WIND_DIRECTION)
  scene.add(ocean.mesh, cloudShadows.mesh)

  let isletGroup: IslandGroup | null = null
  let layoutAspect = 0
  let rebuildTimer = 0
  let elapsed = 0
  let lastFrameTime = 0
  let paused = false

  function layoutIsletSpecs(): IslandSpec[] {
    placeCamera(camera, islandCenter, cameraDistance)
    const halfSize = cameraDistance * 1.5
    const rng = createRng(WORLD_SEED + 2)
    const placements = layoutIslets({
      rng,
      bounds: {
        minX: islandCenter.x - halfSize,
        maxX: islandCenter.x + halfSize,
        minZ: islandCenter.z - halfSize,
        maxZ: islandCenter.z + halfSize,
      },
      isVisible: createGroundVisibility(camera, 0.82),
      isFree: (x, z, radius) => islandClearance(MAIN_ISLAND, x, z) > radius,
      footprintRadius: () => randomRange(rng, 16, 30),
      areaPerIslet: 40000,
      maxIslets: 6,
    })
    return placements.map((placement) => createIsletSpec(placement, rng))
  }

  function rebuildIslets(): void {
    isletGroup?.dispose()
    layoutAspect = camera.aspect
    const islets = layoutIsletSpecs()
    isletGroup = buildIslandGroup(islets, noise, createRng(WORLD_SEED + 3), assets, sun)
    scene.add(isletGroup.group)
    const islands = [MAIN_ISLAND, ...islets]
    ocean.setCoastMap(
      bakeCoastMap(islands, createHeightField(islands, noise), createShoreField(islands, noise)),
    )
    fitShadowToIslands(sunLight, sun, islands)
    renderer.shadowMap.needsUpdate = true
    if (paused) render()
  }

  function render(): void {
    ocean.setTime(elapsed)
    cloudShadows.setTime(elapsed)
    sway.uTime.value = elapsed
    placeCamera(camera, islandCenter, cameraDistance, Math.sin(elapsed * 0.05) * CAMERA_SWAY_YAW)
    renderer.render(scene, camera)
  }

  function frame(time: number): void {
    const dt = lastFrameTime ? Math.min(MAX_FRAME_SECONDS, (time - lastFrameTime) / 1000) : 0
    lastFrameTime = time
    elapsed += dt
    render()
  }

  function resize(width: number, height: number): void {
    if (width <= 0 || height <= 0) return
    renderer.setSize(width, height, false)
    camera.aspect = width / height
    camera.updateProjectionMatrix()
    cameraDistance = fitCameraDistance(MAIN_ISLAND.radius, camera.aspect)
    window.clearTimeout(rebuildTimer)
    if (!isletGroup) {
      rebuildIslets()
    } else if (Math.abs(camera.aspect - layoutAspect) > ASPECT_EPSILON) {
      // 小島的配置只跟畫面比例有關.比例沒變時 (例如 ResizeObserver 的第一次通知) 不重建.
      rebuildTimer = window.setTimeout(rebuildIslets, REBUILD_DELAY_MS)
    }
    if (paused) render()
  }

  function setPaused(value: boolean): void {
    paused = value
    lastFrameTime = 0
    renderer.setAnimationLoop(paused ? null : frame)
  }

  function dispose(): void {
    window.clearTimeout(rebuildTimer)
    renderer.setAnimationLoop(null)
    isletGroup?.dispose()
    mainGroup.dispose()
    ocean.dispose()
    cloudShadows.dispose()
    disposeVegetationKit(assets.vegetation)
    disposeRockModel(assets.rock)
    assets.terrainMaterial.dispose()
    assets.riverMaterial.dispose()
    environment.dispose()
    renderer.dispose()
    renderer.domElement.remove()
  }

  setPaused(false)

  return { resize, setPaused, dispose }
}
