import {
  ACESFilmicToneMapping,
  DirectionalLight,
  Fog,
  HemisphereLight,
  MathUtils,
  PCFShadowMap,
  PerspectiveCamera,
  PMREMGenerator,
  Scene,
  Vector3,
  WebGLRenderer,
} from 'three'
import { Sky } from 'three/addons/objects/Sky.js'

import { CAMERA_FOV, createGroundVisibility, fitCameraDistance, placeCamera } from './camera'
import { buildIslandGroup, type IslandGroup } from './islandGroup'
import { createIsletSpec, ISLET_MAX_SHELF, MAIN_ISLAND } from './islands'
import { layoutIslets } from './isletLayout'
import { createTerrainNoise } from './noise'
import { bakeDepthMap, createOcean } from './ocean'
import { createRng, randomRange } from './random'
import { createSwayUniforms } from './sway'
import { createHeightField, type IslandSpec, islandExtent } from './terrain'
import { createTerrainMaterial } from './terrainMesh'
import { createVegetationKit, disposeVegetationKit } from './vegetationModels'

const WORLD_SEED = 20261208
const SUN_ELEVATION = 40
const SUN_AZIMUTH = 105
const HAZE_COLOR = '#e6eff3'
const MAX_FRAME_SECONDS = 0.1
const REBUILD_DELAY_MS = 250
const CAMERA_SWAY_YAW = MathUtils.degToRad(2.5)
const ISLET_EXTENT_FACTOR = islandExtent({ ...MAIN_ISLAND, radius: 1, shelfWidth: ISLET_MAX_SHELF })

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

function createSky(sun: Vector3): Sky {
  const sky = new Sky()
  sky.scale.setScalar(18000)
  const uniforms = sky.material.uniforms
  uniforms.turbidity!.value = 1.6
  uniforms.rayleigh!.value = 3
  uniforms.mieCoefficient!.value = 0.003
  uniforms.mieDirectionalG!.value = 0.82
  uniforms.cloudCoverage!.value = 0.38
  uniforms.cloudDensity!.value = 0.5
  uniforms.cloudElevation!.value = 0.55
  uniforms.sunPosition!.value.copy(sun)
  return sky
}

function createSunLight(sun: Vector3): DirectionalLight {
  const light = new DirectionalLight('#fff3dd', 3.2)
  light.position.copy(sun).multiplyScalar(400)
  light.castShadow = true
  light.shadow.mapSize.set(2048, 2048)
  const extent = islandExtent(MAIN_ISLAND)
  Object.assign(light.shadow.camera, {
    left: -extent,
    right: extent,
    top: extent,
    bottom: -extent,
    near: 10,
    far: 1000,
  })
  light.shadow.bias = -0.0004
  light.shadow.normalBias = 0.4
  return light
}

export function createIslandScene(container: HTMLElement): IslandScene {
  const renderer = new WebGLRenderer({ antialias: true, powerPreference: 'high-performance' })
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2))
  renderer.toneMapping = ACESFilmicToneMapping
  renderer.toneMappingExposure = 0.5
  renderer.shadowMap.enabled = true
  renderer.shadowMap.type = PCFShadowMap
  renderer.domElement.style.display = 'block'
  renderer.domElement.style.width = '100%'
  renderer.domElement.style.height = '100%'
  container.appendChild(renderer.domElement)

  const scene = new Scene()
  scene.fog = new Fog(HAZE_COLOR, 400, 3000)
  const camera = new PerspectiveCamera(CAMERA_FOV, 1, 1, 25000)
  const islandCenter = new Vector3(MAIN_ISLAND.x, 0, MAIN_ISLAND.z)
  let cameraDistance = fitCameraDistance(MAIN_ISLAND.radius, 1)

  const sun = sunDirection()
  const sky = createSky(sun)
  const pmrem = new PMREMGenerator(renderer)
  const envScene = new Scene()
  envScene.add(sky)
  const environment = pmrem.fromScene(envScene).texture
  scene.environment = environment
  scene.environmentIntensity = 0.6
  scene.add(sky)

  const sunLight = createSunLight(sun)
  scene.add(sunLight, sunLight.target)
  scene.add(new HemisphereLight('#cdeeff', '#4a6b3a', 0.35))

  const noise = createTerrainNoise(createRng(WORLD_SEED))
  const sway = createSwayUniforms()
  const kit = createVegetationKit(sway)
  const terrainMaterial = createTerrainMaterial()
  const mainGroup = buildIslandGroup(
    [MAIN_ISLAND],
    noise,
    createRng(WORLD_SEED + 1),
    terrainMaterial,
    kit,
  )
  scene.add(mainGroup.group)

  const ocean = createOcean(sun)
  scene.add(ocean.mesh)

  let isletGroup: IslandGroup | null = null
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
      isVisible: createGroundVisibility(camera, 0.8),
      radiusAt: () => randomRange(rng, 6, 13),
      exclusion: { x: MAIN_ISLAND.x, z: MAIN_ISLAND.z, radius: islandExtent(MAIN_ISLAND) },
      extentFactor: ISLET_EXTENT_FACTOR,
      areaPerIslet: 40000,
      maxIslets: 6,
    })
    return placements.map((placement) => createIsletSpec(placement, rng))
  }

  function rebuildIslets(): void {
    isletGroup?.dispose()
    const islets = layoutIsletSpecs()
    isletGroup = buildIslandGroup(islets, noise, createRng(WORLD_SEED + 3), terrainMaterial, kit)
    scene.add(isletGroup.group)
    const allIslands = [MAIN_ISLAND, ...islets]
    ocean.setDepthMap(bakeDepthMap(allIslands, createHeightField(allIslands, noise)))
    if (paused) render()
  }

  function updateCamera(): void {
    const yaw = Math.sin(elapsed * 0.05) * CAMERA_SWAY_YAW
    placeCamera(camera, islandCenter, cameraDistance, yaw)
  }

  function render(): void {
    ocean.setTime(elapsed)
    sway.uTime.value = elapsed
    sky.material.uniforms.time!.value = elapsed
    updateCamera()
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
    const fog = scene.fog as Fog
    fog.near = cameraDistance * 2
    fog.far = cameraDistance * 14
    window.clearTimeout(rebuildTimer)
    if (isletGroup) {
      rebuildTimer = window.setTimeout(rebuildIslets, REBUILD_DELAY_MS)
    } else {
      rebuildIslets()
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
    disposeVegetationKit(kit)
    terrainMaterial.dispose()
    sky.geometry.dispose()
    sky.material.dispose()
    environment.dispose()
    pmrem.dispose()
    renderer.dispose()
    renderer.domElement.remove()
  }

  setPaused(false)

  return { resize, setPaused, dispose }
}
