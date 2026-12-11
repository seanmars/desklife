import { BufferAttribute, BufferGeometry, Color, DoubleSide, ShaderMaterial } from 'three'

import { smoothstep } from './math'
import type { RiverCourse } from './river'
import { NOISE_GLSL } from './shaderNoise'

const RIBBON_MARGIN = 0.5
const SOURCE_FADE_LENGTH = 1.5
const MOUTH_FADE_LENGTH = 3

const vertexShader = /* glsl */ `
  attribute float aFoam;
  attribute float aFade;

  varying vec2 vUv;
  varying float vFoam;
  varying float vFade;

  void main() {
    vUv = uv;
    vFoam = aFoam;
    vFade = aFade;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`

const fragmentShader = /* glsl */ `
  #include <common>

  uniform float uTime;
  uniform vec3 uShallowColor;
  uniform vec3 uDeepColor;
  uniform vec3 uFoamColor;

  varying vec2 vUv;
  varying float vFoam;
  varying float vFade;

  ${NOISE_GLSL}

  void main() {
    float across = abs(vUv.x - 0.5) * 2.0;
    float speed = mix(0.8, 4.0, vFoam);
    float ripples = fbm3(vec2(vUv.x * 2.5, vUv.y * 0.6 - uTime * speed * 0.5));
    vec3 water = mix(uDeepColor, uShallowColor, smoothstep(0.25, 1.0, across));
    water *= 1.0 + 0.14 * ripples;

    float streaks = smoothstep(0.1, 0.6, fbm3(vec2(vUv.x * 6.0, vUv.y * 0.9 - uTime * speed)));
    float bankFoam = smoothstep(0.75, 0.95, across) * streaks * 0.15;
    float foam = clamp(vFoam * (0.55 + 0.6 * streaks) + bankFoam, 0.0, 1.0);

    vec3 color = mix(water, uFoamColor, foam);
    float alpha = (1.0 - smoothstep(0.85, 1.0, across)) * vFade * mix(0.92, 1.0, foam);
    gl_FragColor = vec4(color, alpha);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }
`

export function createRiverMaterial(time: { value: number }): ShaderMaterial {
  return new ShaderMaterial({
    vertexShader,
    fragmentShader,
    transparent: true,
    depthWrite: false,
    side: DoubleSide,
    uniforms: {
      uTime: time,
      uShallowColor: { value: new Color('#35bdb6') },
      uDeepColor: { value: new Color('#0f7f9c') },
      uFoamColor: { value: new Color('#ffffff') },
    },
  })
}

export function createRiverGeometry(course: RiverCourse): BufferGeometry {
  const { nodes } = course
  const count = nodes.length
  const length = nodes[count - 1]!.distanceAlong
  const positions = new Float32Array(count * 2 * 3)
  const uvs = new Float32Array(count * 2 * 2)
  const foam = new Float32Array(count * 2)
  const fade = new Float32Array(count * 2)
  const indices: number[] = []

  for (let i = 0; i < count; i++) {
    const node = nodes[i]!
    const before = nodes[Math.max(0, i - 1)]!
    const after = nodes[Math.min(count - 1, i + 1)]!
    const flowX = after.x - before.x
    const flowZ = after.z - before.z
    const flowLength = Math.hypot(flowX, flowZ)
    const sideX = (-flowZ / flowLength) * (node.halfWidth + RIBBON_MARGIN)
    const sideZ = (flowX / flowLength) * (node.halfWidth + RIBBON_MARGIN)
    const visibility =
      smoothstep(0, SOURCE_FADE_LENGTH, node.distanceAlong) *
      smoothstep(0, MOUTH_FADE_LENGTH, length - node.distanceAlong)

    positions.set([node.x - sideX, node.surface, node.z - sideZ], i * 6)
    positions.set([node.x + sideX, node.surface, node.z + sideZ], i * 6 + 3)
    uvs.set([0, node.distanceAlong, 1, node.distanceAlong], i * 4)
    foam.set([node.foam, node.foam], i * 2)
    fade.set([visibility, visibility], i * 2)

    if (i < count - 1) {
      const left = i * 2
      indices.push(left, left + 2, left + 1, left + 1, left + 2, left + 3)
    }
  }

  const geometry = new BufferGeometry()
  geometry.setAttribute('position', new BufferAttribute(positions, 3))
  geometry.setAttribute('uv', new BufferAttribute(uvs, 2))
  geometry.setAttribute('aFoam', new BufferAttribute(foam, 1))
  geometry.setAttribute('aFade', new BufferAttribute(fade, 1))
  geometry.setIndex(indices)
  geometry.computeBoundingSphere()
  return geometry
}
