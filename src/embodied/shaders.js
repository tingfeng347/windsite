import * as THREE from 'three';

/**
 * Clean precision chamber floor grid (zero particles, crisp calibration lines only).
 */
export function createFloorMaterial() {
  return new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    uniforms: {
      uScroll: { value: 0 },
      uSimSplit: { value: 0 },
      uSplitX: { value: 0 },
    },
    vertexShader: /* glsl */ `
      varying vec3 vWorldPos;
      void main() {
        vec4 wp = modelMatrix * vec4(position, 1.0);
        vWorldPos = wp.xyz;
        gl_Position = projectionMatrix * viewMatrix * wp;
      }
    `,
    fragmentShader: /* glsl */ `
      varying vec3 vWorldPos;
      uniform float uScroll;
      uniform float uSimSplit;
      uniform float uSplitX;

      float gridLine(vec2 coord, float scale, float width) {
        vec2 p = coord * scale;
        vec2 grid = abs(fract(p - 0.5) - 0.5) / fwidth(p);
        float line = min(grid.x, grid.y);
        return 1.0 - min(line / width, 1.0);
      }

      void main() {
        vec2 xz = vWorldPos.xz;
        xz.y += uScroll * 2.2;

        float dist = length(vWorldPos.xz);
        float radialFade = 1.0 - smoothstep(1.8, 7.8, dist);

        float fineGrid = gridLine(xz, 4.0, 1.1) * 0.16;
        float majorGrid = gridLine(xz, 1.0, 1.35) * 0.36;

        vec3 baseCol = vec3(0.16, 0.24, 0.36);
        vec3 simCol = vec3(0.22, 0.74, 0.97);
        float isSim = uSimSplit * (1.0 - smoothstep(uSplitX - 0.08, uSplitX + 0.08, vWorldPos.x));

        vec3 col = mix(baseCol, simCol, isSim * 0.85) * (fineGrid + majorGrid);
        float seamBeam = exp(-abs(vWorldPos.x - uSplitX) * 24.0) * uSimSplit * 0.55;
        col += vec3(0.22, 0.8, 1.0) * seamBeam;

        float alpha = (fineGrid * 0.35 + majorGrid * 0.58 + seamBeam) * radialFade;
        gl_FragColor = vec4(col, clamp(alpha, 0.0, 0.82));
      }
    `,
  });
}
