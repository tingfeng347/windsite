export const clamp01 = (x) => Math.max(0, Math.min(1, x));
export const lerp = (a, b, t) => a + (b - a) * t;

export function smoothstep(edge0, edge1, x) {
  const t = clamp01((x - edge0) / Math.max(0.0001, edge1 - edge0));
  return t * t * (3 - 2 * t);
}

export function smootherstep(edge0, edge1, x) {
  const t = clamp01((x - edge0) / Math.max(0.0001, edge1 - edge0));
  return t * t * t * (t * (t * 6 - 15) + 10);
}

// Deterministic camera knots across the 6 3D CAD acts
const CAM_KNOTS = [
  { p: 0.0, pos: [0.42, 0.62, 1.78], target: [-0.08, 0.44, 0.0], fov: 33 },
  { p: 0.14, pos: [0.54, 0.92, 2.38], target: [-0.04, 0.7, 0.0], fov: 35 },
  { p: 0.242, pos: [0.64, 0.96, 2.58], target: [0.02, 0.68, 0], fov: 35 },
  { p: 0.376, pos: [0.64, 0.96, 2.58], target: [0.02, 0.68, 0], fov: 35 },
  { p: 0.46, pos: [-0.36, 0.72, 1.48], target: [-0.08, 0.64, 0.0], fov: 33 },
  { p: 0.64, pos: [0.92, 0.70, 2.32], target: [0.02, 0.36, 0.0], fov: 35 },
  { p: 0.82, pos: [0.52, 0.88, 2.22], target: [0.0, 0.72, 0.0], fov: 34 },
  { p: 0.95, pos: [0.06, 1.02, 3.32], target: [0.0, 0.56, 0.0], fov: 38 },
  { p: 1.0, pos: [0.0, 1.04, 3.42], target: [0.0, 0.56, 0.0], fov: 38 },
];

export function evaluateScrollState(p, time, pointer, dragOrbit, scrollVel, overrides = {}) {
  // A common dial drives both scrolling and manual full-body disassembly:
  // outer shields -> head/torso internals -> arms/hands -> waist -> legs -> knee actuators.
  const disassembleIn = clamp01((p - 0.165) / (0.308 - 0.165));
  const reassembleOut = 1 - clamp01((p - 0.330) / (0.372 - 0.330));
  const autoDial = Math.min(disassembleIn, reassembleOut);
  const dial = overrides.explodeLock ? clamp01(overrides.manualExplode) : autoDial;
  const inspection = smoothstep(0.16, 0.178, p) * (1 - smoothstep(0.376, 0.4, p));
  const centerMix = smoothstep(0.155, 0.19, p) * (1 - smoothstep(0.372, 0.398, p));
  const fullExplode = dial * inspection;
  const actuatorExplode = clamp01((dial - 0.78) / 0.22);
  const actuatorVis = inspection * smoothstep(0.75, 0.79, dial);
  let k0 = CAM_KNOTS[0];
  let k1 = CAM_KNOTS[CAM_KNOTS.length - 1];
  for (let i = 0; i < CAM_KNOTS.length - 1; i++) {
    if (p >= CAM_KNOTS[i].p && p <= CAM_KNOTS[i + 1].p) {
      k0 = CAM_KNOTS[i];
      k1 = CAM_KNOTS[i + 1];
      break;
    }
  }

  const u = smootherstep(k0.p, k1.p, p);
  const expandPull = smoothstep(0.02, 0.92, fullExplode);
  const basePos = [
    lerp(k0.pos[0], k1.pos[0], u) + 0.74 * expandPull,
    lerp(k0.pos[1], k1.pos[1], u) + 0.40 * expandPull,
    lerp(k0.pos[2], k1.pos[2], u) + 1.30 * expandPull,
  ];
  const rawTargetX = lerp(k0.target[0], k1.target[0], u);
  const target = [
    lerp(rawTargetX, -0.02 * expandPull, centerMix),
    lerp(k0.target[1], k1.target[1], u) + 0.30 * expandPull,
    lerp(k0.target[2], k1.target[2], u),
  ];
  const baseFov = lerp(k0.fov, k1.fov, u);

  // Orbit around target via pointer parallax + mouse drag + subtle velocity FOV kick
  const dx = basePos[0] - target[0];
  const dy = basePos[1] - target[1];
  const dz = basePos[2] - target[2];
  const baseRadius = Math.hypot(dx, dy, dz);
  const r = baseRadius;
  const baseYaw = Math.atan2(dx, dz);
  const basePitch = Math.asin(Math.max(-0.9, Math.min(0.9, dy / Math.max(0.001, baseRadius))));

  const yaw = baseYaw + 0.68 * smootherstep(0, 0.18, fullExplode) + pointer.x * 0.14 + dragOrbit.yaw;
  const pitch = Math.max(-0.45, Math.min(0.65, basePitch + pointer.y * 0.08 + dragOrbit.pitch));
  const velKick = Math.max(-0.08, Math.min(0.08, scrollVel * 1.1));

  const camPos = [
    target[0] + Math.sin(yaw) * Math.cos(pitch) * r,
    target[1] + Math.sin(pitch) * r,
    target[2] + Math.cos(yaw) * Math.cos(pitch) * r,
  ];
  const camFov = baseFov + Math.abs(velKick) * 16;

  // Act 01: G1 unfolds from 690mm folded squat (crouch=1) to 1320mm standing (crouch=0)
  const crouch = 1 - smoothstep(0.015, 0.145, p);


  // Act 03: Unitree Dex3-1 7-DOF Dexterous Hand
  const dexVis = smoothstep(0.37, 0.42, p) * (1 - smoothstep(0.535, 0.575, p));
  const dexGrip = 0.2 + smoothstep(0.41, 0.52, p) * 0.68;
  const dexSpread = time * 1.4 + p * 8;

  // Act 04: Go2 -> B2 Quadruped Evolution
  const quadVis = smoothstep(0.54, 0.585, p) * (1 - smoothstep(0.715, 0.755, p));
  const quadB2Mix = smoothstep(0.615, 0.695, p);
  const quadGaitPhase = p * Math.PI * 22 + time * 1.6;

  // Act 05: Live 3D Clipping-Plane Sim-to-Real Curtain
  const simSplit = smoothstep(0.735, 0.775, p) * (1 - smoothstep(0.865, 0.905, p));
  const splitProgress = smoothstep(0.745, 0.885, p);
  const splitX = -0.34 + splitProgress * 0.68 + Math.sin(time * 0.65) * 0.02;

  // Act 06: Family Lineup Finale
  const lineupMix = smoothstep(0.875, 0.94, p);

  // Humanoid visibility & stage positioning
  const g1HideForMid = smoothstep(0.382, 0.412, p) * (1 - smoothstep(0.725, 0.765, p));
  const humanoidVis = Math.max(lineupMix, 1 - g1HideForMid);

  const baseHumanoidX = lerp(
    0.18,
    0.0,
    smoothstep(0.72, 0.8, p)
  ) * (1 - lineupMix * 0.2);
  const humanoidX = lerp(baseHumanoidX, 0.0, centerMix);
  const humanoidZ = lerp(0.0, -0.18, lineupMix);
  const humanoidYaw =
    lerp(-0.28, 0.32, smoothstep(0.12, 0.3, p)) * (1 - smoothstep(0.72, 0.8, p)) +
    Math.sin(p * Math.PI * 2.5) * 0.14;

  const walkStart = smoothstep(0.73, 0.78, p) * (1 - lineupMix);
  const humanoidWalkPhase = p * Math.PI * 26 + time * 1.1;
  const humanoidWalkAmp = walkStart * 0.92;

  return {
    camPos,
    camTarget: target,
    camFov,
    crouch,
    humanoidX,
    humanoidZ,
    humanoidYaw,
    humanoidVis,
    humanoidWalkPhase,
    humanoidWalkAmp,
    dial,
    inspection,
    fullExplode,
    shellExplode: fullExplode,
    explode: actuatorExplode,
    macroVis: actuatorVis,
    dexVis,
    dexGrip,
    dexSpread,
    quadVis: Math.max(quadVis, lineupMix * 0.92),
    quadGaitPhase,
    quadB2Mix,
    simSplit,
    splitX,
    lineupMix,
  };
}
