import * as THREE from 'three';
import { BASE_CAM_Z, BASE_TAN_HALF_FOV, IMG_ASPECT } from './shaders.js';

// Deterministic PRNG so particles reproduce identically across reloads
function mulberry32(seed) {
  let a = seed >>> 0;
  return function () {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const PARTICLE_VERT = /* glsl */ `
  attribute float aSize;
  attribute float aPhase;
  attribute float aSpeed;
  attribute vec3 aColor;
  attribute float aKind; // 0:snow, 1:petal/leaf, 2:mist, 3:sand, 4:spray, 5:dust/seed

  uniform float uParticleTime;
  uniform float uAlpha;
  uniform float uPixelRatio;

  varying vec3 vColor;
  varying float vAlpha;
  varying float vKind;
  varying float vPhase;

  void main() {
    vColor = aColor;
    vKind = aKind;
    vPhase = aPhase;

    vec3 pos = position;
    float t = uParticleTime * aSpeed + aPhase * 20.0;

    if (aKind < 0.5) {
      // Snow: gentle falling + horizontal sway
      pos.y = mod(pos.y - t * 0.28 + 2.4, 4.8) - 2.4;
      pos.x += sin(t * 1.1 + aPhase * 6.28) * 0.22;
      pos.z += cos(t * 0.9 + aPhase * 4.0) * 0.12;
    } else if (aKind < 1.5) {
      // Petal / leaf: tumbling diagonal drift
      pos.y = mod(pos.y - t * 0.34 + 2.4, 4.8) - 2.4;
      pos.x = mod(pos.x + t * 0.24 + 4.2, 8.4) - 4.2 + sin(t * 1.8) * 0.25;
      pos.z += sin(t * 1.3 + aPhase * 5.0) * 0.18;
    } else if (aKind < 2.5) {
      // Mist: slow valley drift
      pos.x = mod(pos.x + t * 0.09 + 5.0, 10.0) - 5.0;
      pos.y += sin(t * 0.4 + aPhase * 6.28) * 0.08;
    } else if (aKind < 3.5) {
      // Sand: wind-swept diagonal across dunes
      pos.x = mod(pos.x + t * 0.85 + 4.5, 9.0) - 4.5;
      pos.y = mod(pos.y + t * 0.14 + 2.4, 4.8) - 2.4 + sin(t * 2.2) * 0.07;
    } else if (aKind < 4.5) {
      // Ocean spray: energetic arc droplets
      float cyc = fract(t * 0.42 + aPhase);
      pos.x += (cyc - 0.5) * 0.95;
      pos.y += (cyc * (1.0 - cyc)) * 1.4 - 0.15;
      pos.z += sin(cyc * 3.14159) * 0.35;
    } else {
      // Golden dust / seeds: floating lazily in sunbeams
      pos.x += sin(t * 0.6 + aPhase * 6.28) * 0.25;
      pos.y += cos(t * 0.5 + aPhase * 6.28) * 0.22;
      pos.z += sin(t * 0.35 + aPhase * 3.14) * 0.15;
    }

    vec4 mvPos = modelViewMatrix * vec4(pos, 1.0);
    float dist = max(-mvPos.z, 0.5);
    gl_PointSize = clamp(aSize * uPixelRatio * (4.2 / dist), 1.5, 160.0);

    // Fade gently near camera or far away
    float nearFade = smoothstep(0.35, 1.1, dist);
    float baseOp = aKind > 1.5 && aKind < 2.5 ? 0.11 : (aKind > 3.5 && aKind < 4.5 ? 0.72 : 0.62);
    vAlpha = uAlpha * nearFade * baseOp;

    gl_Position = projectionMatrix * mvPos;
  }
`;

const PARTICLE_FRAG = /* glsl */ `
  varying vec3 vColor;
  varying float vAlpha;
  varying float vKind;
  varying float vPhase;

  void main() {
    vec2 p = gl_PointCoord - 0.5;
    float r = length(p);
    if (r > 0.5) discard;

    float alpha = 1.0;
    if (vKind > 1.5 && vKind < 2.5) {
      // Mist: ultra-soft cloud puff
      alpha = exp(-r * r * 11.0);
    } else if (vKind > 0.5 && vKind < 1.5) {
      // Petal/leaf: elongated oval tilted by phase
      float ca = cos(vPhase * 6.28);
      float sa = sin(vPhase * 6.28);
      vec2 rp = vec2(p.x * ca - p.y * sa, p.x * sa + p.y * ca);
      float ell = length(vec2(rp.x * 0.9, rp.y * 1.75));
      alpha = smoothstep(0.5, 0.12, ell);
    } else {
      alpha = smoothstep(0.5, 0.08, r);
    }

    gl_FragColor = vec4(vColor, alpha * vAlpha);
  }
`;

const KIND_INDEX = {
  snow: 0,
  petal: 1,
  leaf: 1,
  mist: 2,
  sand: 3,
  spray: 4,
  dust: 5,
  seed: 5,
};

const DEFAULT_COLOR = {
  snow: [0.97, 0.98, 1.0],
  petal: [0.86, 0.35, 0.36],
  leaf: [0.82, 0.58, 0.22],
  mist: [0.96, 0.96, 0.94],
  sand: [0.9, 0.75, 0.52],
  spray: [0.96, 0.98, 1.0],
  dust: [0.98, 0.9, 0.68],
  seed: [0.95, 0.94, 0.85],
};

export class ParticleField {
  constructor() {
    this.material = new THREE.ShaderMaterial({
      uniforms: {
        uParticleTime: { value: 0 },
        uAlpha: { value: 1 },
        uPixelRatio: { value: Math.min(window.devicePixelRatio || 1, 2) },
      },
      vertexShader: PARTICLE_VERT,
      fragmentShader: PARTICLE_FRAG,
      transparent: true,
      depthWrite: false,
      blending: THREE.NormalBlending,
    });

    this.points = new THREE.Points(new THREE.BufferGeometry(), this.material);
    this.points.frustumCulled = false;
  }

  configure(sceneData) {
    const specs = sceneData.particles || [];
    let total = 0;
    for (const s of specs) total += s.count;

    const positions = new Float32Array(total * 3);
    const sizes = new Float32Array(total);
    const phases = new Float32Array(total);
    const speeds = new Float32Array(total);
    const colors = new Float32Array(total * 3);
    const kinds = new Float32Array(total);

    let seed = 1337;
    for (let i = 0; i < sceneData.id.length; i++) {
      seed = (seed * 31 + sceneData.id.charCodeAt(i)) | 0;
    }
    const rng = mulberry32(seed);

    const halfH = BASE_CAM_Z * BASE_TAN_HALF_FOV * 1.25;
    const halfW = halfH * IMG_ASPECT * 1.15;

    let offset = 0;
    for (const spec of specs) {
      const kindIdx = KIND_INDEX[spec.type] ?? 5;
      const baseCol = spec.color || DEFAULT_COLOR[spec.type] || [1, 1, 1];
      for (let i = 0; i < spec.count; i++) {
        const idx = offset + i;
        // Distribute across the 3D volume between background (-1.8) and foreground (+1.65)
        const z = -1.8 + rng() * 3.45;
        const spread = (BASE_CAM_Z - z) / BASE_CAM_Z;
        positions[idx * 3] = (rng() * 2 - 1) * halfW * spread;
        positions[idx * 3 + 1] = (rng() * 2 - 1) * halfH * spread;
        positions[idx * 3 + 2] = z;

        if (kindIdx === 2) {
          // Mist clouds
          sizes[idx] = 65 + rng() * 90;
          speeds[idx] = 0.35 + rng() * 0.4;
          positions[idx * 3 + 1] = (rng() * 1.1 - 0.55) * halfH * spread;
        } else if (kindIdx === 1) {
          sizes[idx] = 7 + rng() * 8;
          speeds[idx] = 0.65 + rng() * 0.6;
        } else if (kindIdx === 4) {
          // Spray around wave crest
          sizes[idx] = 3.5 + rng() * 5.5;
          speeds[idx] = 0.8 + rng() * 0.8;
          positions[idx * 3] = (rng() * 1.4 - 0.8) * halfW * 0.65;
          positions[idx * 3 + 1] = (rng() * 0.9 - 0.3) * halfH * 0.65;
        } else {
          sizes[idx] = 2.8 + rng() * 5.2;
          speeds[idx] = 0.55 + rng() * 0.75;
        }

        phases[idx] = rng();
        kinds[idx] = kindIdx;

        const shade = 0.86 + rng() * 0.22;
        colors[idx * 3] = Math.min(1, baseCol[0] * shade);
        colors[idx * 3 + 1] = Math.min(1, baseCol[1] * shade);
        colors[idx * 3 + 2] = Math.min(1, baseCol[2] * shade);
      }
      offset += spec.count;
    }

    const geom = new THREE.BufferGeometry();
    geom.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    geom.setAttribute('aSize', new THREE.BufferAttribute(sizes, 1));
    geom.setAttribute('aPhase', new THREE.BufferAttribute(phases, 1));
    geom.setAttribute('aSpeed', new THREE.BufferAttribute(speeds, 1));
    geom.setAttribute('aColor', new THREE.BufferAttribute(colors, 3));
    geom.setAttribute('aKind', new THREE.BufferAttribute(kinds, 1));

    this.points.geometry.dispose();
    this.points.geometry = geom;
  }

  dispose() {
    this.points.geometry.dispose();
    this.material.dispose();
  }
}
