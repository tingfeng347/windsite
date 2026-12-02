import * as THREE from 'three';

export const IMG_ASPECT = 2752 / 1536;
export const BASE_CAM_Z = 4.0;
export const BASE_TAN_HALF_FOV = Math.tan(THREE.MathUtils.degToRad(42) * 0.5);

export const SCENE_VERTEX_SHADER = /* glsl */ `
  uniform sampler2D uDepth;
  uniform float uRelief;
  uniform float uTime;
  uniform float uTimeScale;
  uniform float uWindStrength;
  uniform float uNearZ;
  uniform float uFarZ;
  uniform float uIsBackdrop;
  uniform vec2 uWaterMin;
  uniform vec2 uWaterMax;
  uniform float uHasWater;

  varying vec2 vUv;
  varying float vDepth;
  varying vec3 vWorldPos;
  varying float vEdgeFade;

  float sampleBackdropDepth(vec2 uv) {
    float r1 = 0.010;
    float r2 = 0.022;
    float d = texture2D(uDepth, uv).r;
    d = min(d, texture2D(uDepth, clamp(uv + vec2( r1,  0.0), 0.001, 0.999)).r);
    d = min(d, texture2D(uDepth, clamp(uv + vec2(-r1,  0.0), 0.001, 0.999)).r);
    d = min(d, texture2D(uDepth, clamp(uv + vec2( 0.0,  r1), 0.001, 0.999)).r);
    d = min(d, texture2D(uDepth, clamp(uv + vec2( 0.0, -r1), 0.001, 0.999)).r);
    d = min(d, texture2D(uDepth, clamp(uv + vec2( r2,  r2), 0.001, 0.999)).r);
    d = min(d, texture2D(uDepth, clamp(uv + vec2(-r2,  r2), 0.001, 0.999)).r);
    d = min(d, texture2D(uDepth, clamp(uv + vec2( r2, -r2), 0.001, 0.999)).r);
    d = min(d, texture2D(uDepth, clamp(uv + vec2(-r2, -r2), 0.001, 0.999)).r);
    return d;
  }

  void main() {
    vUv = uv;
    float d = uIsBackdrop > 0.5 ? sampleBackdropDepth(uv) : texture2D(uDepth, uv).r;
    vDepth = d;

    // Perspective-exact unprojection from baseline camera (0, 0, BASE_CAM_Z, FOV 42deg)
    // Near (d=1) moves forward to +uNearZ; far (d=0) recedes to -uFarZ.
    float curvedD = pow(clamp(d, 0.0, 1.0), 0.9);
    float worldZ = mix(-uFarZ, uNearZ, curvedD) * uRelief - uIsBackdrop * 0.04;

    float rayScale = (${BASE_CAM_Z.toFixed(4)} - worldZ) / ${BASE_CAM_Z.toFixed(4)};
    float halfH = ${BASE_CAM_Z.toFixed(4)} * ${BASE_TAN_HALF_FOV.toFixed(6)};
    float halfW = halfH * ${IMG_ASPECT.toFixed(6)};

    float worldX = position.x * halfW * rayScale;
    float worldY = position.y * halfH * rayScale;

    float edgeMask = smoothstep(0.0, 0.08, uv.x) * smoothstep(1.0, 0.92, uv.x)
                   * smoothstep(0.0, 0.08, uv.y) * smoothstep(1.0, 0.92, uv.y);

    vWorldPos = vec3(worldX, worldY, worldZ);
    vEdgeFade = edgeMask;

    gl_Position = projectionMatrix * modelViewMatrix * vec4(vWorldPos, 1.0);
  }
`;

export const SCENE_FRAGMENT_SHADER = /* glsl */ `
  uniform sampler2D uColor;
  uniform sampler2D uDepth;
  uniform float uTime;
  uniform float uAlpha;
  uniform float uRelief;
  uniform vec3 uTint;

  // Lighting & relief
  uniform vec2 uPointer;
  uniform float uLightBoost;

  // Water region (Three.js UV space: bottom-left origin)
  uniform vec2 uWaterMin;
  uniform vec2 uWaterMax;
  uniform float uHasWater;

  // Cinematic transition uniforms
  uniform float uInkProgress;   // 0 = fully visible, 1 = fully dissolved
  uniform float uInkInvert;     // 0 = dissolve out, 1 = ink-reveal in
  uniform float uInkSeed;
  uniform float uRadialBlur;    // 0..1 radial speed blur around uFocusUv
  uniform vec2 uFocusUv;        // Three.js UV space
  uniform float uChroma;        // 0..1 chromatic aberration
  uniform float uPortalProgress;// 0..1 radial depth-portal open around uFocusUv
  uniform float uPortalMode;    // 0 = off, 1 = outgoing portal peel, 2 = incoming portal
  uniform float uFlash;         // 0..1 shutter/exposure flash
  uniform float uGrain;         // film grain strength
  uniform float uIsBackdrop;    // 0 = primary relief mesh, 1 = disocclusion background fill

  varying vec2 vUv;
  varying float vDepth;
  varying vec3 vWorldPos;
  varying float vEdgeFade;

  float hash21(vec2 p) {
    p = fract(p * vec2(123.34, 456.21));
    p += dot(p, p + 45.32);
    return fract(p.x * p.y);
  }

  float noise(vec2 p) {
    vec2 i = floor(p);
    vec2 f = fract(p);
    f = f * f * (3.0 - 2.0 * f);
    float a = hash21(i);
    float b = hash21(i + vec2(1.0, 0.0));
    float c = hash21(i + vec2(0.0, 1.0));
    float d = hash21(i + vec2(1.0, 1.0));
    return mix(mix(a, b, f.x), mix(c, d, f.x), f.y);
  }

  float fbm(vec2 p) {
    float v = 0.0;
    float a = 0.5;
    mat2 rot = mat2(0.8, 0.6, -0.6, 0.8);
    for (int i = 0; i < 4; i++) {
      v += a * noise(p);
      p = rot * p * 2.03 + vec2(17.1, 31.7);
      a *= 0.5;
    }
    return v;
  }

  vec3 sampleScene(vec2 uv) {
    if (uChroma > 0.001) {
      vec2 dir = uv - uFocusUv;
      float dist = length(dir);
      vec2 off = dir * uChroma * 0.012 * smoothstep(0.05, 0.85, dist);
      float r = texture2D(uColor, clamp(uv + off, 0.001, 0.999)).r;
      float g = texture2D(uColor, clamp(uv, 0.001, 0.999)).g;
      float b = texture2D(uColor, clamp(uv - off, 0.001, 0.999)).b;
      return vec3(r, g, b);
    }
    return texture2D(uColor, clamp(uv, 0.001, 0.999)).rgb;
  }

  // Sample nearest background (lower-depth) color around disocclusion silhouettes
  vec3 sampleBackdropColor(vec2 uv) {
    float minD = 1.0;
    vec3 acc = vec3(0.0);
    float wSum = 0.0;
    float d0 = texture2D(uDepth, clamp(uv, 0.001, 0.999)).r;
    minD = d0;

    // 8-direction two-ring search to locate true background pixels behind foreground edges
    vec2 dirs[8];
    dirs[0] = vec2( 1.0,  0.0);
    dirs[1] = vec2(-1.0,  0.0);
    dirs[2] = vec2( 0.0,  1.0);
    dirs[3] = vec2( 0.0, -1.0);
    dirs[4] = vec2( 0.707,  0.707);
    dirs[5] = vec2(-0.707,  0.707);
    dirs[6] = vec2( 0.707, -0.707);
    dirs[7] = vec2(-0.707, -0.707);

    float ds[16];
    vec3 cs[16];
    for (int i = 0; i < 8; i++) {
      vec2 uv1 = clamp(uv + dirs[i] * 0.009, 0.001, 0.999);
      vec2 uv2 = clamp(uv + dirs[i] * 0.022, 0.001, 0.999);
      ds[i] = texture2D(uDepth, uv1).r;
      cs[i] = texture2D(uColor, uv1).rgb;
      minD = min(minD, ds[i]);
      ds[i + 8] = texture2D(uDepth, uv2).r;
      cs[i + 8] = texture2D(uColor, uv2).rgb;
      minD = min(minD, ds[i + 8]);
    }

    for (int i = 0; i < 16; i++) {
      float w = exp(-max(0.0, ds[i] - minD) * 28.0);
      acc += cs[i] * w;
      wSum += w;
    }
    return acc / max(wSum, 1e-4);
  }

  void main() {
    // Reject rubber-sheet cliff triangles spanning sharp depth discontinuities on primary mesh
    if (uIsBackdrop < 0.5) {
      float dd = fwidth(vDepth);
      float duv = max(length(fwidth(vUv)), 1e-5);
      if (dd / duv > 18.0) discard;
    }

    vec2 uv = vUv;

    // Subtle water ripple distortion inside water mask
    float inWater = 0.0;
    if (uHasWater > 0.5) {
      float wx = smoothstep(uWaterMin.x - 0.03, uWaterMin.x + 0.04, uv.x)
               * smoothstep(uWaterMax.x + 0.03, uWaterMax.x - 0.04, uv.x);
      float wy = smoothstep(uWaterMin.y - 0.03, uWaterMin.y + 0.05, uv.y)
               * smoothstep(uWaterMax.y + 0.03, uWaterMax.y - 0.05, uv.y);
      inWater = wx * wy;
    }

    // Radial speed-blur during dolly zoom & portal dives
    vec3 col;
    if (uIsBackdrop > 0.5) {
      col = sampleBackdropColor(uv);
    } else if (uRadialBlur > 0.002) {
      vec2 toFocus = uFocusUv - uv;
      float dist = length(toFocus);
      float blurScale = uRadialBlur * 0.024 * smoothstep(0.06, 0.78, dist);
      vec3 acc = vec3(0.0);
      const int SAMPLES = 6;
      for (int i = 0; i < SAMPLES; i++) {
        float fi = float(i) / float(SAMPLES - 1);
        vec2 suv = uv + toFocus * (fi - 0.25) * blurScale;
        acc += sampleScene(suv);
      }
      col = acc / float(SAMPLES);
    } else {
      col = sampleScene(uv);
    }

    // Depth-normal relief lighting & silhouette stretch-softening
    vec2 texel = vec2(1.0 / 1376.0, 1.0 / 768.0);
    float dL = texture2D(uDepth, clamp(uv - vec2(texel.x * 2.5, 0.0), 0.001, 0.999)).r;
    float dR = texture2D(uDepth, clamp(uv + vec2(texel.x * 2.5, 0.0), 0.001, 0.999)).r;
    float dD = texture2D(uDepth, clamp(uv - vec2(0.0, texel.y * 2.5), 0.001, 0.999)).r;
    float dU = texture2D(uDepth, clamp(uv + vec2(0.0, texel.y * 2.5), 0.001, 0.999)).r;

    vec3 dNorm = normalize(vec3((dL - dR) * 5.2, (dD - dU) * 5.2, 1.0));
    float slope = length(vec2(dR - dL, dU - dD));

    // Interactive warm sun + cool rim light driven gently by mouse pointer
    vec3 sunDir = normalize(vec3(0.55 + uPointer.x * 0.65, 0.65 - uPointer.y * 0.45, 0.9));
    float diff = clamp(dot(dNorm, sunDir), 0.0, 1.0);
    float rim = pow(1.0 - max(dNorm.z, 0.0), 2.0) * smoothstep(0.25, 0.9, vDepth);

    // Subtle specular sparkle on water
    if (inWater > 0.01) {
      float rippleSpark = pow(max(0.0, sin(uv.x * 220.0 + uTime * 3.0) * cos(uv.y * 180.0 - uTime * 2.3)), 10.0);
      float luma = dot(col, vec3(0.299, 0.587, 0.114));
      col += vec3(0.98, 0.95, 0.86) * rippleSpark * smoothstep(0.35, 0.85, luma) * inWater * 0.14;
    }

    // Apply subtle 3D relief shading without washing out hand-drawn ink artwork
    vec3 reliefMod = mix(vec3(0.95, 0.95, 0.97), vec3(1.05, 1.03, 0.99), diff);
    col *= mix(vec3(1.0), reliefMod, 0.48 * uLightBoost);
    col += uTint * rim * 0.09 * uLightBoost;

    // Atmospheric depth mist between foreground and deep background, plus soft stretch-edge blend
    float farMist = smoothstep(0.55, 0.02, vDepth) * 0.11;
    float stretchSoft = smoothstep(0.14, 0.45, slope) * 0.16;
    col = mix(col, uTint * 0.94, clamp(farMist + stretchSoft, 0.0, 0.25));

    // Near-camera fade during Portal Dive so foreground objects part cleanly past the lens
    float camDistFade = 1.0;
    if (uPortalMode > 0.5 && uPortalProgress > 0.001) {
      // Radial opening centered on hero UV + depth awareness (near layers open first!)
      vec2 aspectUv = (uv - uFocusUv) * vec2(${IMG_ASPECT.toFixed(4)}, 1.0);
      float rad = length(aspectUv);
      float swirl = fbm(uv * 5.0 + vec2(uTime * 0.15)) * 0.14;
      float holeRadius = mix(-0.35, 1.95, uPortalProgress);
      if (uPortalMode < 1.5) {
        // Outgoing: near depths tear open slightly ahead of far depths
        float depthLead = vDepth * 0.28 * smoothstep(0.0, 0.18, uPortalProgress);
        float mask = smoothstep(holeRadius - 0.18, holeRadius + 0.08, rad + swirl - depthLead);
        camDistFade = mask;
        // Golden rim glow along the opening portal edge
        float edgeGlow = exp(-pow((rad + swirl - depthLead - holeRadius) * 14.0, 2.0)) * smoothstep(0.02, 0.2, uPortalProgress) * smoothstep(1.0, 0.7, uPortalProgress);
        col += uTint * edgeGlow * 0.42;
      } else {
        // Incoming: emerges smoothly from center outward
        camDistFade = smoothstep(holeRadius + 0.12, holeRadius - 0.18, rad - swirl * 0.5);
      }
    }

    // Ink-wash / Xuan-paper organic dissolve
    float inkAlpha = 1.0;
    if (uInkProgress > 0.001) {
      float paperNoise = fbm(uv * vec2(7.5, 4.5) + vec2(uInkSeed, uInkSeed * 1.7));
      float fineGrain = fbm(uv * 22.0 - vec2(uInkSeed * 0.5));
      float luma = dot(col, vec3(0.299, 0.587, 0.114));
      // Ink spreads from dark ink lines & paper valleys
      float inkField = paperNoise * 0.68 + fineGrain * 0.22 + (1.0 - luma) * 0.18;
      float threshold = mix(-0.22, 1.38, uInkProgress);

      if (uInkInvert < 0.5) {
        // Outgoing ink wash: edges brush softly with sumi ink before lifting to reveal incoming Xuan paper
        float edge = smoothstep(threshold - 0.14, threshold + 0.08, inkField);
        float wetRim = smoothstep(threshold - 0.18, threshold - 0.01, inkField) * (1.0 - edge);
        col = mix(col, vec3(0.16, 0.14, 0.12), wetRim * 0.55);
        inkAlpha = edge;
      } else {
        // Incoming ink reveal: warm Xuan paper + sumi ink strokes bloom into full colour
        float reveal = smoothstep(threshold + 0.14, threshold - 0.14, inkField);
        vec3 inkOnly = mix(vec3(0.93, 0.89, 0.82), vec3(0.18, 0.16, 0.14), smoothstep(0.76, 0.24, luma));
        col = mix(inkOnly, col, reveal);
        inkAlpha = 1.0;
      }
    }

    // Cinematic shutter flash / highlight bloom (used gently at bullet-time & montage apex)
    col += vec3(0.98, 0.96, 0.90) * uFlash * 0.28;

    // Subtle organic 35mm paper/film grain
    float g = (hash21(uv * 900.0 + fract(uTime * 13.7)) - 0.5) * uGrain;
    col += g;

    float finalAlpha = uAlpha * camDistFade * inkAlpha;
    if (finalAlpha < 0.004) discard;
    gl_FragColor = vec4(col, finalAlpha);
  }
`;

export function createSceneMaterial(isBackdrop = false) {
  return new THREE.ShaderMaterial({
    uniforms: {
      uColor: { value: null },
      uDepth: { value: null },
      uRelief: { value: 1.0 },
      uTime: { value: 0.0 },
      uTimeScale: { value: 1.0 },
      uWindStrength: { value: 1.0 },
      uNearZ: { value: 0.76 },
      uFarZ: { value: 1.55 },
      uIsBackdrop: { value: isBackdrop ? 1.0 : 0.0 },
      uWaterMin: { value: new THREE.Vector2(0, 0) },
      uWaterMax: { value: new THREE.Vector2(0, 0) },
      uHasWater: { value: 0.0 },
      uAlpha: { value: 1.0 },
      uTint: { value: new THREE.Vector3(0.97, 0.95, 0.92) },
      uPointer: { value: new THREE.Vector2(0, 0) },
      uLightBoost: { value: 1.0 },
      uInkProgress: { value: 0.0 },
      uInkInvert: { value: 0.0 },
      uInkSeed: { value: 1.0 },
      uRadialBlur: { value: 0.0 },
      uFocusUv: { value: new THREE.Vector2(0.5, 0.5) },
      uChroma: { value: 0.0 },
      uPortalProgress: { value: 0.0 },
      uPortalMode: { value: 0.0 },
      uFlash: { value: 0.0 },
      uGrain: { value: 0.016 },
    },
    vertexShader: SCENE_VERTEX_SHADER,
    fragmentShader: SCENE_FRAGMENT_SHADER,
    transparent: true,
    depthWrite: true,
    depthTest: true,
  });
}
