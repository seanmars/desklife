import {
  Color,
  DataTexture,
  LinearFilter,
  Mesh,
  PlaneGeometry,
  RGBAFormat,
  ShaderMaterial,
  UnsignedByteType,
  Vector2,
  Vector3,
  Vector4,
} from 'three'

import { clamp } from './math'
import { NOISE_GLSL } from './shaderNoise'
import {
  type HeightField,
  type IslandSpec,
  islandExtent,
  SEABED_DEPTH,
  type ShoreField,
  type ShoreSample,
} from './terrain'

const OCEAN_SIZE = 6000
const MAX_COAST_TEXELS = 1024
const COAST_MARGIN = 20
const SHORE_RANGE = 40

export interface CoastMap {
  texture: DataTexture
  bounds: Vector4
}

export function bakeCoastMap(
  islands: IslandSpec[],
  heightAt: HeightField,
  shoreAt: ShoreField,
): CoastMap {
  let minX = Infinity
  let maxX = -Infinity
  let minZ = Infinity
  let maxZ = -Infinity
  for (const island of islands) {
    const extent = islandExtent(island) + COAST_MARGIN
    minX = Math.min(minX, island.x - extent)
    maxX = Math.max(maxX, island.x + extent)
    minZ = Math.min(minZ, island.z - extent)
    maxZ = Math.max(maxZ, island.z + extent)
  }

  const texelSize = Math.max(maxX - minX, maxZ - minZ) / MAX_COAST_TEXELS
  const width = Math.ceil((maxX - minX) / texelSize)
  const height = Math.ceil((maxZ - minZ) / texelSize)
  const data = new Uint8Array(width * height * 4)
  const shore: ShoreSample = { distance: 0, reefDistance: 0 }
  for (let j = 0; j < height; j++) {
    const z = minZ + (j + 0.5) * texelSize
    for (let i = 0; i < width; i++) {
      const x = minX + (i + 0.5) * texelSize
      const offset = (j * width + i) * 4
      shoreAt(x, z, shore)
      data[offset] = Math.round(clamp(heightAt(x, z) / SEABED_DEPTH, 0, 1) * 255)
      data[offset + 1] = Math.round(clamp(shore.distance / SHORE_RANGE, 0, 1) * 255)
      data[offset + 2] = Math.round(clamp(shore.reefDistance / SHORE_RANGE, 0, 1) * 255)
      data[offset + 3] = 255
    }
  }

  const texture = new DataTexture(data, width, height, RGBAFormat, UnsignedByteType)
  texture.magFilter = LinearFilter
  texture.minFilter = LinearFilter
  texture.needsUpdate = true

  return { texture, bounds: new Vector4(minX, minZ, width * texelSize, height * texelSize) }
}

const vertexShader = /* glsl */ `
  varying vec3 vWorldPosition;

  void main() {
    vec4 worldPosition = modelMatrix * vec4(position, 1.0);
    vWorldPosition = worldPosition.xyz;
    gl_Position = projectionMatrix * viewMatrix * worldPosition;
  }
`

const fragmentShader = /* glsl */ `
  #include <common>

  uniform float uTime;
  uniform sampler2D uCoastMap;
  uniform vec4 uCoastBounds;
  uniform float uShoreRange;
  uniform vec3 uSunDirection;
  uniform vec3 uSunColor;
  uniform vec2 uWindDirection;
  uniform vec3 uShoalColor;
  uniform vec3 uLagoonColor;
  uniform vec3 uReefColor;
  uniform vec3 uOpenColor;
  uniform vec3 uDeepColor;
  uniform vec3 uCoralColor;
  uniform vec3 uCrestColor;
  uniform vec3 uSkyColor;
  uniform vec3 uFoamColor;

  varying vec3 vWorldPosition;

  ${NOISE_GLSL}

  const float GRAVITY = 3.2;
  const float SWELL_HEIGHT = 1.1;
  const float WHITECAP_WAVELENGTH = 9.0;

  vec4 sampleCoast(vec2 uv) {
    if (uv.x < 0.0 || uv.x > 1.0 || uv.y < 0.0 || uv.y > 1.0) return vec4(1.0, 1.0, 0.0, 1.0);
    return texture2D(uCoastMap, uv);
  }

  vec3 wave(vec2 p, float footprint, float angle, float wavelength, float steepness) {
    float c = cos(angle);
    float s = sin(angle);
    vec2 dir = vec2(uWindDirection.x * c - uWindDirection.y * s, uWindDirection.x * s + uWindDirection.y * c);
    float k = 6.2831853 / wavelength;
    float resolved = 1.0 - smoothstep(wavelength * 0.15, wavelength * 0.4, footprint);
    float phase = dot(dir, p) * k - uTime * sqrt(GRAVITY * k);
    return vec3(dir * (steepness * cos(phase)), steepness / k * sin(phase)) * resolved;
  }

  float caustics(vec2 p) {
    vec2 q = p * 0.5;
    float a = gradientNoise(q + vec2(uTime * 0.11, uTime * 0.07));
    float b = gradientNoise(NOISE_ROTATION * q * 1.7 - vec2(uTime * 0.09, -uTime * 0.1));
    return pow(clamp(1.0 - abs(a + b) * 1.7, 0.0, 1.0), 5.0);
  }

  void main() {
    vec2 p = vWorldPosition.xz;
    vec4 coast = sampleCoast((p - uCoastBounds.xy) / uCoastBounds.zw);
    float depth = coast.r;
    float shoreDistance = coast.g * uShoreRange;
    float shelf = shoreDistance / max(coast.b * uShoreRange, 0.01);
    float lagoon = 1.0 - smoothstep(0.14, 0.32, depth);
    float open = smoothstep(0.9, 1.6, shelf);
    float footprint = max(length(dFdx(p)), length(dFdy(p)));

    vec2 warped = p + 5.0 * vec2(
      gradientNoise(p * 0.011 + uTime * 0.013),
      gradientNoise(p * 0.011 + 31.7 - uTime * 0.011)
    );
    vec3 swell = wave(warped, footprint, 0.0, 34.0, 0.1)
      + wave(warped, footprint, 0.35, 21.0, 0.09)
      + wave(warped, footprint, -0.42, 13.0, 0.08);
    vec3 chop = wave(p, footprint, 0.8, 7.7, 0.075)
      + wave(p, footprint, -0.95, 4.6, 0.065)
      + wave(p, footprint, 0.2, 2.9, 0.055)
      + wave(p, footprint, -0.3, 1.8, 0.045);
    vec3 waves = swell * mix(0.15, 1.0, open) + chop * mix(0.4, 1.0, open);
    float crest = waves.z / SWELL_HEIGHT;
    vec3 normal = normalize(vec3(-waves.x, 1.0, -waves.y));

    vec3 water = mix(uShoalColor, uLagoonColor, smoothstep(0.0, 0.08, depth));
    water = mix(water, uReefColor, smoothstep(0.08, 0.26, depth));
    water = mix(water, uOpenColor, smoothstep(0.2, 0.6, depth));
    water = mix(water, uDeepColor, smoothstep(0.5, 1.0, depth));
    float drift = fbm3(p * 0.006 + uTime * 0.004);
    water *= 1.0 + (0.14 * drift + 0.07 * crest) * smoothstep(0.25, 0.8, depth);

    vec2 reefPoint = p + 4.0 * vec2(gradientNoise(p * 0.05), gradientNoise(p * 0.05 + 9.1));
    float patches = fbm3(reefPoint * 0.11);
    float coralThreshold = mix(0.45, -0.1, smoothstep(0.1, 0.95, shelf));
    float coral = smoothstep(coralThreshold, coralThreshold + 0.1, patches);
    coral *= lagoon * smoothstep(0.1, 0.28, shelf) * (1.0 - smoothstep(1.05, 1.3, shelf));
    water = mix(water, uCoralColor * (0.8 + 0.3 * gradientNoise(p * 0.45)), coral * 0.6);
    float reefPresence = smoothstep(-0.4, 0.1, fbm3(p * 0.018 + 3.7));
    float reefInner = mix(0.9, 0.58, smoothstep(-0.4, 0.5, gradientNoise(p * 0.035 + 11.0)));
    float reefFlat = smoothstep(reefInner, reefInner + 0.12, shelf) * (1.0 - smoothstep(1.0, 1.1, shelf));
    reefFlat *= lagoon * reefPresence * smoothstep(-0.55, 0.0, patches + 0.35);
    float mottle = fbm3(reefPoint * 0.33);
    vec3 reefFlatColor = mix(uCrestColor, uCoralColor, smoothstep(-0.3, 0.3, mottle));
    water = mix(water, reefFlatColor, reefFlat * 0.6);
    float speckle = smoothstep(0.2, 0.5, gradientNoise(p * 0.8 + 5.3)) * reefFlat;
    water = mix(water, uCoralColor * 0.6, speckle * 0.45);
    float reefCover = max(coral * 0.6, reefFlat * 0.6);
    water += uSunColor * caustics(p) * lagoon * (1.0 - reefCover) * 0.08;

    vec3 viewDir = normalize(cameraPosition - vWorldPosition);
    float sunLight = max(dot(normal, uSunDirection), 0.0) / uSunDirection.y;
    vec3 color = water * mix(1.0, sunLight, 0.6);
    float fresnel = 0.02 + 0.98 * pow(1.0 - max(dot(normal, viewDir), 0.0), 5.0);
    color = mix(color, uSkyColor, fresnel * 0.7);

    vec2 glitter = vec2(
      gradientNoise(p * 1.1 + uTime * vec2(0.6, 0.35)),
      gradientNoise(p * 1.1 + 23.1 - uTime * vec2(0.4, 0.55))
    );
    float glitterResolved = 1.0 - smoothstep(0.3, 0.9, footprint);
    vec3 glitterNormal = normalize(normal + vec3(glitter.x, 0.0, glitter.y) * 0.08 * glitterResolved);
    vec3 halfDir = normalize(uSunDirection + viewDir);
    float sparkle = pow(max(dot(glitterNormal, halfDir), 0.0), 520.0);
    color += uSunColor * sparkle * 0.12 * open;

    float lace = foamLace(p * 0.4, uTime);
    float fineLace = foamLace(p, uTime);
    float swash = swashLevel(p, uTime);
    float shoreFoam = (1.0 - smoothstep(0.0, mix(0.4, 1.5, swash), shoreDistance)) * mix(0.45, 1.0, fineLace);

    float lapCycle = fract(shoreDistance * 0.28 + uTime * 0.17 + gradientNoise(p * 0.04) * 0.6);
    float lapFront = smoothstep(0.0, 0.05, lapCycle) * (1.0 - smoothstep(0.05, 0.22, lapCycle));
    float lapBreakup = smoothstep(-0.15, 0.3, gradientNoise(p * 0.12 + uTime * 0.03));
    float lapTrail = (1.0 - smoothstep(0.1, 0.6, lapCycle)) * fineLace * 0.3;
    float lapZone = smoothstep(0.0, 0.6, shoreDistance) * (1.0 - smoothstep(2.0, 6.5, shoreDistance));
    float lapFoam = (lapFront * mix(0.35, 1.0, fineLace) + lapTrail) * lapBreakup * lapZone;

    float incoming = swell.z / SWELL_HEIGHT;
    float reefEdge = shoreDistance - coast.b * uShoreRange;
    float hasReef = step(0.004, coast.b) * reefPresence;
    float breakZone = smoothstep(-1.6, -0.2, reefEdge) * (1.0 - smoothstep(0.4, 2.4, reefEdge)) * hasReef;
    float breaker = breakZone * smoothstep(0.15, 0.45, incoming) * mix(0.55, 1.0, lace);

    float capWave = 6.2831853 / WHITECAP_WAVELENGTH;
    float capPhase = dot(uWindDirection, warped) * capWave - uTime * sqrt(GRAVITY * capWave);
    float capLine = smoothstep(0.9, 1.0, sin(capPhase + gradientNoise(p * 0.25) * 1.2));
    float capGroups = smoothstep(0.42, 0.62, gradientNoise(p * 0.12 - uWindDirection * uTime * 0.3));
    float whitecap = capLine * capGroups * smoothstep(0.2, 0.7, fineLace) * open * 0.85;

    float foam = clamp(shoreFoam + lapFoam + breaker + whitecap, 0.0, 1.0);
    color = mix(color, uFoamColor * mix(0.9, 1.05, sunLight), foam);

    float alpha = mix(0.3, 1.0, smoothstep(0.0, 0.2, depth));
    gl_FragColor = vec4(color, max(max(alpha, reefCover), foam));
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }
`

export interface Ocean {
  mesh: Mesh<PlaneGeometry, ShaderMaterial>
  setCoastMap(coastMap: CoastMap): void
  setTime(seconds: number): void
  dispose(): void
}

export function createOcean(sunDirection: Vector3, windDirection: Vector2): Ocean {
  const material = new ShaderMaterial({
    vertexShader,
    fragmentShader,
    transparent: true,
    depthWrite: false,
    uniforms: {
      uTime: { value: 0 },
      uCoastMap: { value: null },
      uCoastBounds: { value: new Vector4() },
      uShoreRange: { value: SHORE_RANGE },
      uSunDirection: { value: sunDirection.clone().normalize() },
      uSunColor: { value: new Color('#fff1d6') },
      uWindDirection: { value: windDirection.clone().normalize() },
      uShoalColor: { value: new Color('#8fe6d6') },
      uLagoonColor: { value: new Color('#27c8bd') },
      uReefColor: { value: new Color('#17a3c4') },
      uOpenColor: { value: new Color('#0f6fb4') },
      uDeepColor: { value: new Color('#0b4a94') },
      uCoralColor: { value: new Color('#2c8a80') },
      uCrestColor: { value: new Color('#86d6bb') },
      uSkyColor: { value: new Color('#bfe2f5') },
      uFoamColor: { value: new Color('#ffffff') },
    },
  })
  const geometry = new PlaneGeometry(OCEAN_SIZE, OCEAN_SIZE)
  geometry.rotateX(-Math.PI / 2)
  const mesh = new Mesh(geometry, material)
  mesh.renderOrder = 1

  let currentCoastMap: CoastMap | null = null

  return {
    mesh,
    setCoastMap(coastMap) {
      currentCoastMap?.texture.dispose()
      currentCoastMap = coastMap
      material.uniforms.uCoastMap!.value = coastMap.texture
      material.uniforms.uCoastBounds!.value.copy(coastMap.bounds)
    },
    setTime(seconds) {
      material.uniforms.uTime!.value = seconds
    },
    dispose() {
      currentCoastMap?.texture.dispose()
      geometry.dispose()
      material.dispose()
    },
  }
}
