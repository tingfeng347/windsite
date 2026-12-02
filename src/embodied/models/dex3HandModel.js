import * as THREE from 'three';
import dex3Kin from './kinematics/dex3.json' with { type: 'json' };
import { loadCadGlb, instantiateUrdfRobot } from './urdfLoader.js';

// Map right-hand link frame (+X wrist->fingertips, +Y inner tactile palm, +Z index side)
// to upright Three.js display (+Y up, +Z facing viewer, +X right). det = +1.
const DEX3_DISPLAY_MAT = new THREE.Matrix4().set(
  0, 0, 1, 0,
  1, 0, 0, 0,
  0, 1, 0, 0,
  0, 0, 0, 1
);

/**
 * Builds the authentic 7-DOF Unitree Dex3-1 force-controlled three-finger dexterous hand
 * from official Unitree CAD STL meshes + URDF joint tree (including 3D tactile sensor arrays).
 */
export function buildDex3Hand(mats) {
  const root = new THREE.Group();

  let rig = null;
  let lastGrip = 0.25;
  let lastSpread = 0;

  function applyFingerPose(gripAmount, spreadPhase = 0) {
    if (!rig) return;
    const g = Math.max(0, Math.min(1, gripAmount));
    const wave = Math.sin(spreadPhase) * 0.055 * (1 - g);

    // Subtle wrist presentation poise
    rig.setJoint('right_wrist_yaw_joint', Math.sin(spreadPhase * 0.5) * 0.08);

    // Index & Middle 2-DOF curl inward toward +Y_link (+Z_three viewer/palm)
    rig.setJoint('right_hand_index_0_joint', 0.12 + g * 0.88 + wave);
    rig.setJoint('right_hand_index_1_joint', 0.18 + g * 1.04);

    rig.setJoint('right_hand_middle_0_joint', 0.14 + g * 0.94 - wave);
    rig.setJoint('right_hand_middle_1_joint', 0.20 + g * 1.08);

    // Opposable 3-DOF Thumb: swings from lateral palm rest into precision opposition pinch
    rig.setJoint(
      'right_hand_thumb_0_joint',
      0.78 - g * 0.66 + Math.cos(spreadPhase * 0.6) * 0.06 * (1 - g)
    );
    rig.setJoint('right_hand_thumb_1_joint', -0.16 - g * 0.68);
    rig.setJoint('right_hand_thumb_2_joint', -0.22 - g * 0.94);
  }

  const ready = loadCadGlb('dex3.glb', Math.PI / 4.5).then((geoMap) => {
    rig = instantiateUrdfRobot(dex3Kin, geoMap, mats, {
      splitWire: false,
      applyUrdfToThree: false,
    });

    // Scale 1:1 CAD meters (~0.29m) by 1.55x to match macro close-up & lineup stage framing
    const s = 1.55;
    rig.urdfFrame.quaternion.setFromRotationMatrix(DEX3_DISPLAY_MAT);
    rig.urdfFrame.scale.setScalar(s);
    rig.urdfFrame.position.set(0, -0.122 * s, -0.01 * s);

    // Subtle cyan telemetry collar ring at wrist mount base
    const wristRing = new THREE.Mesh(
      new THREE.TorusGeometry(0.031, 0.0022, 10, 32),
      mats.cyanGlow
    );
    wristRing.rotation.y = Math.PI / 2;
    wristRing.position.set(0.008, 0, 0);
    wristRing.userData.noWire = true;
    if (rig.linkGroups.right_wrist_pitch_link) {
      rig.linkGroups.right_wrist_pitch_link.add(wristRing);
    }

    root.add(rig.root);
    applyFingerPose(lastGrip, lastSpread);
    return rig;
  });

  function update(gripAmount, spreadPhase = 0) {
    lastGrip = gripAmount;
    lastSpread = spreadPhase;
    applyFingerPose(gripAmount, spreadPhase);
  }

  return { root, ready, update };
}
