export const NOISE_GLSL = /* glsl */ `
  const mat2 NOISE_ROTATION = mat2(0.8, -0.6, 0.6, 0.8);

  vec2 hash22(vec2 p) {
    p = vec2(dot(p, vec2(127.1, 311.7)), dot(p, vec2(269.5, 183.3)));
    return -1.0 + 2.0 * fract(sin(p) * 43758.5453123);
  }

  float gradientNoise(vec2 p) {
    vec2 i = floor(p);
    vec2 f = fract(p);
    vec2 u = f * f * (3.0 - 2.0 * f);
    float a = dot(hash22(i), f);
    float b = dot(hash22(i + vec2(1.0, 0.0)), f - vec2(1.0, 0.0));
    float c = dot(hash22(i + vec2(0.0, 1.0)), f - vec2(0.0, 1.0));
    float d = dot(hash22(i + vec2(1.0, 1.0)), f - vec2(1.0, 1.0));
    return mix(mix(a, b, u.x), mix(c, d, u.x), u.y) * 1.42;
  }

  float fbm3(vec2 p) {
    float sum = gradientNoise(p) * 0.55;
    p = NOISE_ROTATION * p * 2.03;
    sum += gradientNoise(p) * 0.3;
    p = NOISE_ROTATION * p * 2.01;
    return sum + gradientNoise(p) * 0.15;
  }

  float foamLace(vec2 p, float time) {
    float cells = gradientNoise(p * 0.9 + vec2(time * 0.05, -time * 0.04));
    cells += 0.5 * gradientNoise(NOISE_ROTATION * p * 2.1 - time * 0.07);
    return smoothstep(0.2, 0.8, 1.0 - abs(cells) * 1.5);
  }

  float swashLevel(vec2 p, float time) {
    float cycle = fract(time * 0.11 + gradientNoise(p * 0.03) * 0.8);
    return cycle < 0.3 ? smoothstep(0.0, 0.3, cycle) : 1.0 - smoothstep(0.3, 1.0, cycle);
  }
`
