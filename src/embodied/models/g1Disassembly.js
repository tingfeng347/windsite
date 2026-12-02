import * as THREE from 'three';

/**
 * Full-body ordered disassembly specification for Unitree G1 (in URDF link/joint space).
 *
 * Mechanical rules:
 * 1. Core chassis links (`pelvis`, `torso_link__core__obsidian`, `*_knee_link__outer__pearl`) stay anchored.
 * 2. Outer covers, visors, and collar shells clear along surface normals first (Stage 1).
 * 3. Internal head sensors and torso compute/cooling/battery modules extract sequentially (Stage 2).
 * 4. Bilateral arms & Dex3-1 hands separate strictly distal-to-proximal along joint axes (Stage 3).
 * 5. Waist column & pelvis contour separate cleanly upward/forward from fixed pelvis (Stage 4).
 * 6. Bilateral lower limbs & shin internals separate strictly distal-to-proximal (Stage 5).
 * 7. Knee 7-layer actuators withdraw in Stage 6 via `actuatorModel`.
 */

function buildDisassemblyEntries() {
  const entries = [];

  // Stage 1 (0.00 -> 0.18): Outer covers, visor & collar shell open outward first
  entries.push(
    { target: 'mesh', link: 'head_link', node: 'head_link__visor__visor', zone: 'shells', delta: [0.21, 0, 0.015], start: 0.00, end: 0.12 },
    { target: 'mesh', link: 'torso_link', node: 'torso_link__front__pearl', zone: 'shells', delta: [0.32, 0, 0.005], start: 0.025, end: 0.11 },
    { target: 'mesh', link: 'torso_link', node: 'torso_link__rear__satin', zone: 'shells', delta: [-0.28, 0, 0.005], start: 0.075, end: 0.15 },
    { target: 'mesh', link: 'torso_link', node: 'torso_link__shell__pearl', zone: 'shells', delta: [0, 0, 0.075], start: 0.05, end: 0.18 },
    { target: 'mesh', link: 'left_knee_link', node: 'left_knee_link__front__pearl', zone: 'shells', delta: [0.125, 0.02, 0], start: 0.04, end: 0.16 },
    { target: 'mesh', link: 'right_knee_link', node: 'right_knee_link__front__pearl', zone: 'shells', delta: [0.125, -0.02, 0], start: 0.04, end: 0.16 }
  );

  // Stage 2 (0.16 -> 0.36): Head helmet & sensor modules + Torso internals (outer-to-inner)
  entries.push(
    { target: 'mesh', link: 'head_link', node: 'head_link__helmet__obsidian', zone: 'head', delta: [0, 0, 0.185], start: 0.16, end: 0.29 },
    { target: 'joint', joint: 'head_joint', zone: 'head', delta: [0, 0, 0.068], start: 0.18, end: 0.32 },
    { target: 'internal', node: 'head-d435', zone: 'head', delta: [0.072, 0, 0], start: 0.21, end: 0.32 },
    { target: 'internal', node: 'head-mid360', zone: 'head', delta: [0, 0, 0.025], start: 0.25, end: 0.36 },
    { target: 'internal', node: 'heat-sink', zone: 'torso', delta: [0.145, 0, 0], start: 0.16, end: 0.27 },
    { target: 'internal', node: 'control-board', zone: 'torso', delta: [0.085, 0, 0], start: 0.25, end: 0.35 },
    { target: 'internal', node: 'cell-cartridge', zone: 'torso', delta: [-0.140, 0, 0], start: 0.16, end: 0.28 },
    { target: 'internal', node: 'cartridge-contacts', zone: 'torso', delta: [-0.075, 0, 0], start: 0.25, end: 0.35 }
  );

  entries.push(
    { target: 'internal', node: 'camera-optics', zone: 'head', delta: [0.044, 0, 0], start: 0.29, end: 0.33 },
    { target: 'internal', node: 'lidar-cap', zone: 'head', delta: [0, 0, 0.055], start: 0.31, end: 0.36 },
    { target: 'internal', node: 'board-components', zone: 'torso', delta: [0.025, 0, 0], start: 0.30, end: 0.35 }
  );
  for (let index = 0; index < 4; index++) {
    entries.push({
      target: 'internal', node: 'battery-cell-' + index, zone: 'torso',
      delta: [0, (index - 1.5) * 0.022, 0],
      start: 0.245 + index * 0.018, end: 0.285 + index * 0.018,
    });
  }

  // Stage 3 (0.34 -> 0.58): Bilateral Arms & Dex3-1 Hands (distal-to-proximal)
  for (const side of ['left', 'right']) {
    const sgn = side === 'left' ? 1 : -1;
    entries.push(
      { target: 'mesh', link: `${side}_hand_index_1_link`, node: `${side}_hand_index_1_link__pad__tactile`, zone: 'arms', delta: [0, -sgn * 0.016, 0], start: 0.34, end: 0.41 },
      { target: 'mesh', link: `${side}_hand_middle_1_link`, node: `${side}_hand_middle_1_link__pad__tactile`, zone: 'arms', delta: [0, -sgn * 0.016, 0], start: 0.34, end: 0.41 },
      { target: 'mesh', link: `${side}_hand_thumb_2_link`, node: `${side}_hand_thumb_2_link__pad__tactile`, zone: 'arms', delta: [0.016, 0, 0], start: 0.34, end: 0.41 },
      { target: 'joint', joint: `${side}_hand_index_1_joint`, zone: 'arms', delta: [0.026, 0, 0], start: 0.36, end: 0.43 },
      { target: 'joint', joint: `${side}_hand_middle_1_joint`, zone: 'arms', delta: [0.026, 0, 0], start: 0.36, end: 0.43 },
      { target: 'joint', joint: `${side}_hand_thumb_2_joint`, zone: 'arms', delta: [0, -sgn * 0.024, 0], start: 0.36, end: 0.43 },
      { target: 'joint', joint: `${side}_hand_index_0_joint`, zone: 'arms', delta: [0.028, 0, 0.008], start: 0.39, end: 0.46 },
      { target: 'joint', joint: `${side}_hand_middle_0_joint`, zone: 'arms', delta: [0.028, 0, -0.008], start: 0.39, end: 0.46 },
      { target: 'joint', joint: `${side}_hand_thumb_1_joint`, zone: 'arms', delta: [0, -sgn * 0.022, 0], start: 0.39, end: 0.46 },
      { target: 'joint', joint: `${side}_hand_thumb_0_joint`, zone: 'arms', delta: [0.018, -sgn * 0.012, 0], start: 0.41, end: 0.47 },
      { target: 'joint', joint: `${side}_hand_palm_joint`, zone: 'arms', delta: [0.032, 0, 0], start: 0.42, end: 0.48 },
      { target: 'joint', joint: `${side}_wrist_yaw_joint`, zone: 'arms', delta: [0.034, 0, 0], start: 0.44, end: 0.50 },
      { target: 'joint', joint: `${side}_wrist_pitch_joint`, zone: 'arms', delta: [0.034, 0, 0], start: 0.46, end: 0.52 },
      { target: 'joint', joint: `${side}_wrist_roll_joint`, zone: 'arms', delta: [0.040, 0, 0], start: 0.48, end: 0.54 },
      { target: 'joint', joint: `${side}_elbow_joint`, zone: 'arms', delta: [0, 0, -0.046], start: 0.49, end: 0.54 },
      { target: 'joint', joint: `${side}_shoulder_yaw_joint`, zone: 'arms', delta: [0, 0, -0.044], start: 0.51, end: 0.56 },
      { target: 'joint', joint: `${side}_shoulder_roll_joint`, zone: 'arms', delta: [0, sgn * 0.036, -0.012], start: 0.52, end: 0.57 },
      { target: 'joint', joint: `${side}_shoulder_pitch_joint`, zone: 'arms', delta: [0, sgn * 0.068, 0], start: 0.53, end: 0.58 }
    );
  }

  // Stage 4 (0.56 -> 0.68): Pelvis contour & Waist column (distal-to-proximal above fixed pelvis)
  entries.push(
    { target: 'mesh', link: 'pelvis_contour_link', node: 'pelvis_contour_link__body__gunmetal', zone: 'waist', delta: [0.072, 0, -0.018], start: 0.56, end: 0.64 },
    { target: 'joint', joint: 'waist_pitch_joint', zone: 'waist', delta: [0, 0, 0.055], start: 0.57, end: 0.64 },
    { target: 'joint', joint: 'waist_roll_joint', zone: 'waist', delta: [0, 0, 0.042], start: 0.60, end: 0.66 },
    { target: 'joint', joint: 'waist_yaw_joint', zone: 'waist', delta: [0, 0, 0.048], start: 0.62, end: 0.68 }
  );

  // Stage 5 (0.66 -> 0.82): Bilateral Lower Limbs & Shin Internals (distal-to-proximal)
  for (const side of ['left', 'right']) {
    const sgn = side === 'left' ? 1 : -1;
    entries.push(
      { target: 'joint', joint: `${side}_ankle_roll_joint`, zone: 'legs', delta: [0, 0, -0.044], start: 0.66, end: 0.72 },
      { target: 'joint', joint: `${side}_ankle_pitch_joint`, zone: 'legs', delta: [0, 0, -0.048], start: 0.69, end: 0.75 },
      { target: 'mesh', link: `${side}_knee_link`, node: `${side}_knee_link__rods__chrome`, zone: 'legs', delta: [0.062, 0, 0], start: 0.70, end: 0.77 },
      { target: 'mesh', link: `${side}_knee_link`, node: `${side}_knee_link__inner__gunmetal`, zone: 'legs', delta: [-0.066, 0, 0], start: 0.71, end: 0.78 },
      { target: 'joint', joint: `${side}_knee_joint`, zone: 'legs', delta: [0, 0, -0.062], start: 0.73, end: 0.79 },
      { target: 'joint', joint: `${side}_hip_yaw_joint`, zone: 'legs', delta: [0, 0, -0.056], start: 0.75, end: 0.80 },
      { target: 'joint', joint: `${side}_hip_roll_joint`, zone: 'legs', delta: [0, sgn * 0.042, -0.012], start: 0.76, end: 0.81 },
      { target: 'joint', joint: `${side}_hip_pitch_joint`, zone: 'legs', delta: [0, sgn * 0.052, 0], start: 0.77, end: 0.82 }
    );
  }

  return entries;
}

export const G1_DISASSEMBLY_SPEC = buildDisassemblyEntries();

/**
 * Binds `G1_DISASSEMBLY_SPEC` to an instantiated URDF rig and optional internal subassemblies.
 */
export function createG1Disassembly(rig, internalsMap = {}) {
  const bindings = [];

  for (const spec of G1_DISASSEMBLY_SPEC) {
    let object = null;
    if (spec.target === 'joint') {
      object = rig.joints[spec.joint]?.originGroup ?? null;
    } else if (spec.target === 'mesh') {
      object = rig.linkGroups[spec.link]?.getObjectByName(spec.node) ?? null;
    } else if (spec.target === 'internal') {
      object = internalsMap[spec.node] ?? null;
    }
    if (!object) continue;

    bindings.push({
      spec,
      object,
      restPos: object.position.clone(),
      delta: new THREE.Vector3(...spec.delta),
      isInternal: spec.target === 'internal',
    });
  }

  function update(dial) {
    const amount = THREE.MathUtils.clamp(dial, 0, 1);
    for (let i = 0; i < bindings.length; i++) {
      const b = bindings[i];
      if (b.isInternal) {
        b.object.visible = amount > 0.001;
      }
      const phase = THREE.MathUtils.smootherstep(amount, b.spec.start, b.spec.end);
      b.object.position.copy(b.restPos).addScaledVector(b.delta, phase);
    }
  }

  return { bindings, update };
}
