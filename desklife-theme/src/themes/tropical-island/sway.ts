import type { Material } from 'three'

export interface SwayUniforms {
  uTime: { value: number }
}

export function createSwayUniforms(): SwayUniforms {
  return { uTime: { value: 0 } }
}

export function applySway(material: Material, uniforms: SwayUniforms, strength: number): void {
  material.onBeforeCompile = (shader) => {
    shader.uniforms.uTime = uniforms.uTime
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nuniform float uTime;')
      .replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
        #ifdef USE_INSTANCING
          float swayPhase = instanceMatrix[3].x * 0.15 + instanceMatrix[3].z * 0.11;
        #else
          float swayPhase = 0.0;
        #endif
        float swayAmount = max(transformed.y, 0.0) * ${strength.toFixed(4)};
        transformed.x += sin(uTime * 1.3 + swayPhase) * swayAmount;
        transformed.z += cos(uTime * 1.05 + swayPhase * 1.7) * swayAmount * 0.6;`,
      )
  }
  material.customProgramCacheKey = () => `sway-${strength}`
}
