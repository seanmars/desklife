import { Color, Mesh, PlaneGeometry, ShaderMaterial, Vector2 } from 'three'

import { NOISE_GLSL } from './shaderNoise'

const SHADOW_PLANE_SIZE = 6000
const SHADOW_PLANE_HEIGHT = 75

const vertexShader = /* glsl */ `
  varying vec2 vGroundPosition;

  void main() {
    vec4 worldPosition = modelMatrix * vec4(position, 1.0);
    vGroundPosition = worldPosition.xz;
    gl_Position = projectionMatrix * viewMatrix * worldPosition;
  }
`

const fragmentShader = /* glsl */ `
  uniform float uTime;
  uniform vec2 uWindDirection;
  uniform vec3 uColor;
  uniform float uOpacity;

  varying vec2 vGroundPosition;

  ${NOISE_GLSL}

  void main() {
    vec2 p = vGroundPosition * 0.0032 - uWindDirection * uTime * 0.012;
    float cover = smoothstep(0.08, 0.5, fbm3(p));
    gl_FragColor = vec4(uColor, cover * uOpacity);
  }
`

export interface CloudShadows {
  mesh: Mesh<PlaneGeometry, ShaderMaterial>
  setTime(seconds: number): void
  dispose(): void
}

export function createCloudShadows(windDirection: Vector2): CloudShadows {
  const material = new ShaderMaterial({
    vertexShader,
    fragmentShader,
    transparent: true,
    depthWrite: false,
    uniforms: {
      uTime: { value: 0 },
      uWindDirection: { value: windDirection.clone().normalize() },
      uColor: { value: new Color('#06142b') },
      uOpacity: { value: 0.26 },
    },
  })
  const geometry = new PlaneGeometry(SHADOW_PLANE_SIZE, SHADOW_PLANE_SIZE)
  geometry.rotateX(-Math.PI / 2)
  const mesh = new Mesh(geometry, material)
  mesh.position.y = SHADOW_PLANE_HEIGHT
  mesh.renderOrder = 2

  return {
    mesh,
    setTime(seconds) {
      material.uniforms.uTime!.value = seconds
    },
    dispose() {
      geometry.dispose()
      material.dispose()
    },
  }
}
