import {
  Color,
  DataTexture,
  LinearFilter,
  Mesh,
  PlaneGeometry,
  RedFormat,
  ShaderMaterial,
  UniformsLib,
  UniformsUtils,
  UnsignedByteType,
  Vector2,
  Vector3,
  Vector4,
} from 'three'

import { clamp } from './math'
import { type HeightField, type IslandSpec, islandExtent, SEABED_DEPTH } from './terrain'

const OCEAN_SIZE = 20000
const MAX_DEPTH_TEXELS = 1024
const DEPTH_MARGIN = 20

export interface DepthMap {
  texture: DataTexture
  bounds: Vector4
  texelWorldSize: number
}

export function bakeDepthMap(islands: IslandSpec[], heightAt: HeightField): DepthMap {
  let minX = Infinity
  let maxX = -Infinity
  let minZ = Infinity
  let maxZ = -Infinity
  for (const island of islands) {
    const extent = islandExtent(island) + DEPTH_MARGIN
    minX = Math.min(minX, island.x - extent)
    maxX = Math.max(maxX, island.x + extent)
    minZ = Math.min(minZ, island.z - extent)
    maxZ = Math.max(maxZ, island.z + extent)
  }

  const texelWorldSize = Math.max(maxX - minX, maxZ - minZ) / MAX_DEPTH_TEXELS
  const width = Math.ceil((maxX - minX) / texelWorldSize)
  const height = Math.ceil((maxZ - minZ) / texelWorldSize)
  const data = new Uint8Array(width * height)
  for (let j = 0; j < height; j++) {
    const z = minZ + (j + 0.5) * texelWorldSize
    for (let i = 0; i < width; i++) {
      const x = minX + (i + 0.5) * texelWorldSize
      const depth = clamp(heightAt(x, z) / SEABED_DEPTH, 0, 1)
      data[j * width + i] = Math.round(depth * 255)
    }
  }

  const texture = new DataTexture(data, width, height, RedFormat, UnsignedByteType)
  texture.magFilter = LinearFilter
  texture.minFilter = LinearFilter
  texture.needsUpdate = true

  return {
    texture,
    bounds: new Vector4(minX, minZ, width * texelWorldSize, height * texelWorldSize),
    texelWorldSize,
  }
}

const vertexShader = /* glsl */ `
  #include <common>
  #include <fog_pars_vertex>

  varying vec3 vWorldPosition;

  void main() {
    vec4 worldPosition = modelMatrix * vec4(position, 1.0);
    vWorldPosition = worldPosition.xyz;
    vec4 mvPosition = viewMatrix * worldPosition;
    gl_Position = projectionMatrix * mvPosition;
    #include <fog_vertex>
  }
`

const fragmentShader = /* glsl */ `
  #include <common>
  #include <fog_pars_fragment>

  uniform float uTime;
  uniform sampler2D uDepthMap;
  uniform vec4 uDepthBounds;
  uniform vec2 uDepthTexel;
  uniform float uTexelWorldSize;
  uniform vec3 uSunDirection;
  uniform vec3 uSunColor;
  uniform vec3 uShallowColor;
  uniform vec3 uMidColor;
  uniform vec3 uDeepColor;
  uniform vec3 uSkyColor;
  uniform vec3 uFoamColor;

  varying vec3 vWorldPosition;

  float sampleDepth(vec2 uv) {
    if (uv.x < 0.0 || uv.x > 1.0 || uv.y < 0.0 || uv.y > 1.0) return 1.0;
    return texture2D(uDepthMap, uv).r;
  }

  float hash(vec2 p) {
    return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453);
  }

  float valueNoise(vec2 p) {
    vec2 i = floor(p);
    vec2 f = fract(p);
    vec2 u = f * f * (3.0 - 2.0 * f);
    return mix(
      mix(hash(i), hash(i + vec2(1.0, 0.0)), u.x),
      mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), u.x),
      u.y
    );
  }

  vec2 noiseSlope(vec2 p, float scale, float footprint) {
    const mat2 rotation = mat2(0.8, -0.6, 0.6, 0.8);
    float step = 0.5 / scale;
    float resolved = 1.0 - smoothstep(step, step * 4.0, footprint);
    float center = valueNoise(rotation * p * scale);
    float dx = valueNoise(rotation * (p + vec2(step, 0.0)) * scale) - center;
    float dz = valueNoise(rotation * (p + vec2(0.0, step)) * scale) - center;
    return vec2(dx, dz) / step * resolved;
  }

  vec2 waveSlope(
    vec2 p,
    float footprint,
    vec2 direction,
    float frequency,
    float amplitude,
    float speed
  ) {
    vec2 dir = normalize(direction);
    float wavelength = 6.2831853 / frequency;
    float resolved = 1.0 - smoothstep(wavelength * 0.125, wavelength * 0.35, footprint);
    float phase = dot(dir, p) * frequency + uTime * speed;
    return dir * (amplitude * frequency * cos(phase) * resolved);
  }

  void main() {
    vec2 p = vWorldPosition.xz;
    vec2 uv = (p - uDepthBounds.xy) / uDepthBounds.zw;
    float depth = sampleDepth(uv);

    float footprint = max(length(dFdx(p)), length(dFdy(p)));
    float calm = mix(0.3, 1.0, smoothstep(0.0, 0.5, depth));
    vec2 slope = vec2(0.0);
    slope += waveSlope(p, footprint, vec2(1.0, 0.35), 0.03, 0.9, 0.7);
    slope += waveSlope(p, footprint, vec2(-0.4, 1.0), 0.06, 0.5, 1.0);
    slope += waveSlope(p, footprint, vec2(0.7, -0.8), 0.21, 0.18, 1.9);
    slope += waveSlope(p, footprint, vec2(-1.0, -0.2), 0.47, 0.07, 2.6);
    slope += waveSlope(p, footprint, vec2(0.2, 1.0), 0.93, 0.03, 3.4);
    slope += noiseSlope(p + vec2(uTime * 1.2, uTime * 0.5), 0.04, footprint) * 2.0;
    slope += noiseSlope(p - vec2(uTime * 0.8, -uTime * 1.5), 0.13, footprint) * 0.6;
    slope *= calm;
    vec3 normal = normalize(vec3(-slope.x, 1.0, -slope.y));

    vec3 viewDir = normalize(cameraPosition - vWorldPosition);
    float fresnel = 0.02 + 0.98 * pow(1.0 - max(dot(normal, viewDir), 0.0), 5.0);

    vec3 water = mix(uShallowColor, uMidColor, smoothstep(0.0, 0.22, depth));
    water = mix(water, uDeepColor, smoothstep(0.22, 0.9, depth));
    float diffuse = max(dot(normal, uSunDirection), 0.0) * 0.35 + 0.65;
    vec3 color = water * diffuse;
    color = mix(color, uSkyColor, fresnel * 0.6);

    vec3 halfDir = normalize(uSunDirection + viewDir);
    float facing = max(dot(normal, halfDir), 0.0);
    float sheen = pow(facing, 40.0) * 0.18;
    float sparkle = pow(facing, 600.0) * 1.1;
    color += uSunColor * (sheen + sparkle);

    float breakup = valueNoise(p * 0.18 + uTime * 0.08) * 0.6 + valueNoise(p * 0.7 - uTime * 0.15) * 0.4;
    float shore = 1.0 - smoothstep(0.0, 0.05, depth);
    float surge = sin(depth * 90.0 - uTime * 1.4) * 0.5 + 0.5;
    float foam = shore * smoothstep(0.45, 0.85, breakup * 0.7 + surge * 0.45);
    foam += (1.0 - smoothstep(0.0, 0.012, depth)) * smoothstep(0.2, 0.6, breakup);

    float gradX = sampleDepth(uv + vec2(uDepthTexel.x, 0.0)) - sampleDepth(uv - vec2(uDepthTexel.x, 0.0));
    float gradZ = sampleDepth(uv + vec2(0.0, uDepthTexel.y)) - sampleDepth(uv - vec2(0.0, uDepthTexel.y));
    float reefSlope = length(vec2(gradX, gradZ)) / (2.0 * uTexelWorldSize);
    float reefEdge = smoothstep(0.025, 0.05, reefSlope) * (1.0 - smoothstep(0.25, 0.5, depth));
    float swell = sin(dot(p, vec2(0.03, 0.01)) * 2.0 - uTime * 0.7) * 0.5 + 0.5;
    float reefBreakup = valueNoise(p * 0.25 - uTime * 0.12);
    foam += reefEdge * smoothstep(0.6, 0.8, reefBreakup * 0.75 + swell * 0.35) * 0.35;
    foam = clamp(foam, 0.0, 1.0);

    color = mix(color, uFoamColor, foam * 0.85);
    float alpha = mix(0.6, 1.0, smoothstep(0.0, 0.3, depth));
    alpha = max(alpha, foam * 0.9);

    gl_FragColor = vec4(color, alpha);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
    #include <fog_fragment>
  }
`

export interface Ocean {
  mesh: Mesh<PlaneGeometry, ShaderMaterial>
  setDepthMap(depthMap: DepthMap): void
  setTime(seconds: number): void
  dispose(): void
}

export function createOcean(sunDirection: Vector3): Ocean {
  const material = new ShaderMaterial({
    vertexShader,
    fragmentShader,
    transparent: true,
    depthWrite: false,
    fog: true,
    uniforms: {
      ...UniformsUtils.clone(UniformsLib.fog),
      uTime: { value: 0 },
      uDepthMap: { value: null },
      uDepthBounds: { value: new Vector4() },
      uDepthTexel: { value: new Vector2() },
      uTexelWorldSize: { value: 1 },
      uSunDirection: { value: sunDirection.clone().normalize() },
      uSunColor: { value: new Color('#fff1d6') },
      uShallowColor: { value: new Color('#3fd9c9') },
      uMidColor: { value: new Color('#16a3c4') },
      uDeepColor: { value: new Color('#0a4a86') },
      uSkyColor: { value: new Color('#a9d8f0') },
      uFoamColor: { value: new Color('#ffffff') },
    },
  })
  const geometry = new PlaneGeometry(OCEAN_SIZE, OCEAN_SIZE)
  geometry.rotateX(-Math.PI / 2)
  const mesh = new Mesh(geometry, material)
  mesh.renderOrder = 1

  let currentDepthMap: DepthMap | null = null

  return {
    mesh,
    setDepthMap(depthMap) {
      currentDepthMap?.texture.dispose()
      currentDepthMap = depthMap
      const { image } = depthMap.texture
      material.uniforms.uDepthMap!.value = depthMap.texture
      material.uniforms.uDepthBounds!.value.copy(depthMap.bounds)
      material.uniforms.uDepthTexel!.value.set(1 / image.width, 1 / image.height)
      material.uniforms.uTexelWorldSize!.value = depthMap.texelWorldSize
    },
    setTime(seconds) {
      material.uniforms.uTime!.value = seconds
    },
    dispose() {
      currentDepthMap?.texture.dispose()
      geometry.dispose()
      material.dispose()
    },
  }
}
