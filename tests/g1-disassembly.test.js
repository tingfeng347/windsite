import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import g1Kin from '../src/embodied/models/kinematics/g1.json' with { type: 'json' };
import { instantiateUrdfRobot } from '../src/embodied/models/urdfLoader.js';
import { addG1Internals } from '../src/embodied/models/g1Internals.js';
import { G1_DISASSEMBLY_SPEC, createG1Disassembly } from '../src/embodied/models/g1Disassembly.js';
import { buildActuatorMacro } from '../src/embodied/models/actuatorModel.js';

function makeSyntheticRig() {
  const mat = new THREE.MeshStandardMaterial();
  const mats = new Proxy({}, {
    get: (_t, prop) => (prop === 'solidClipPlane' || prop === 'simClipPlane' ? new THREE.Plane() : mat),
  });
  const geoMap = new Map();
  const dummyGeo = new THREE.BoxGeometry(0.02, 0.02, 0.02);
  for (const entries of Object.values(g1Kin.meshes)) {
    for (const entry of entries) geoMap.set(entry.node, dummyGeo);
  }
  const rig = instantiateUrdfRobot(g1Kin, geoMap, mats, { splitWire: false });
  const internals = addG1Internals(rig, mats);
  const disassembly = createG1Disassembly(rig, internals);
  return { rig, internals, disassembly, mats };
}

test('full-body disassembly covers all 6 zones, preserves core anchors, and reverses identically', () => {
  const { rig, internals, disassembly } = makeSyntheticRig();
  const zones = new Set(disassembly.bindings.map((b) => b.spec.zone));
  assert.deepEqual([...zones].sort(), ['arms', 'head', 'legs', 'shells', 'torso', 'waist']);
  assert.equal(disassembly.bindings.length, G1_DISASSEMBLY_SPEC.length);

  const anchors = [
    rig.linkGroups.pelvis.getObjectByName('pelvis__body__obsidian'),
    rig.linkGroups.torso_link.getObjectByName('torso_link__core__obsidian'),
    rig.linkGroups.left_knee_link.getObjectByName('left_knee_link__outer__pearl'),
    rig.linkGroups.right_knee_link.getObjectByName('right_knee_link__outer__pearl'),
  ];
  for (const anchor of anchors) assert.ok(anchor, 'core anchor mesh exists');

  const snapshots = [];
  const steps = 120;
  for (let s = 0; s <= steps; s++) {
    const dial = s / steps;
    disassembly.update(dial);

    // Core anchors never translate
    for (const anchor of anchors) {
      assert.deepEqual(anchor.position.toArray(), [0, 0, 0]);
    }

    // Torso stack stays strictly ordered front-to-back along X
    const frontX = rig.linkGroups.torso_link.getObjectByName('torso_link__front__pearl').position.x + 0.0425;
    const heatX = internals['heat-sink'].position.x;
    const pcbX = internals['control-board'].position.x;
    const busX = internals['cartridge-contacts'].position.x;
    const cellX = internals['cell-cartridge'].position.x;
    const rearX = rig.linkGroups.torso_link.getObjectByName('torso_link__rear__satin').position.x - 0.0333;
    assert.ok(frontX > heatX && heatX > pcbX && pcbX > 0, `front torso order broken at dial=${dial}`);
    assert.ok(0 > busX && cellX <= busX && cellX > rearX, `rear torso order broken at dial=${dial}`);

    // Head visor stays in front of D435i, which stays in front of Mid-360
    const visorX = rig.linkGroups.head_link.getObjectByName('head_link__visor__visor').position.x + 0.057;
    const d435X = internals['head-d435'].position.x;
    const midX = internals['head-mid360'].position.x;
    assert.ok(visorX > d435X && d435X > midX, `head sensor order broken at dial=${dial}`);

    // Internals hidden at rest, visible once dial > 0
    for (const grp of Object.values(internals)) {
      assert.equal(grp.visible, dial > 0.001);
    }

    snapshots.push(disassembly.bindings.map((b) => b.object.position.toArray()));
  }

  // Exact reverse trajectory back to 0
  for (let s = steps; s >= 0; s--) {
    disassembly.update(s / steps);
    const current = disassembly.bindings.map((b) => b.object.position.toArray());
    assert.deepEqual(current, snapshots[s]);
  }
  for (const b of disassembly.bindings) {
    assert.ok(b.object.position.distanceTo(b.restPos) < 1e-12);
  }
});

test('arm and leg chains follow distal-to-proximal ordering and left/right symmetry', () => {
  const byName = new Map(G1_DISASSEMBLY_SPEC.map((e) => [e.node ?? e.joint, e]));

  for (const side of ['left', 'right']) {
    const armOrder = [
      `${side}_hand_index_1_link__pad__tactile`,
      `${side}_hand_index_1_joint`,
      `${side}_hand_index_0_joint`,
      `${side}_hand_palm_joint`,
      `${side}_wrist_yaw_joint`,
      `${side}_wrist_pitch_joint`,
      `${side}_wrist_roll_joint`,
      `${side}_elbow_joint`,
      `${side}_shoulder_yaw_joint`,
      `${side}_shoulder_roll_joint`,
      `${side}_shoulder_pitch_joint`,
    ];
    for (let i = 1; i < armOrder.length; i++) {
      assert.ok(
        byName.get(armOrder[i]).start >= byName.get(armOrder[i - 1]).start,
        `arm order failed: ${armOrder[i - 1]} -> ${armOrder[i]}`
      );
    }

    const legOrder = [
      `${side}_ankle_roll_joint`,
      `${side}_ankle_pitch_joint`,
      `${side}_knee_link__rods__chrome`,
      `${side}_knee_joint`,
      `${side}_hip_yaw_joint`,
      `${side}_hip_roll_joint`,
      `${side}_hip_pitch_joint`,
    ];
    for (let i = 1; i < legOrder.length; i++) {
      assert.ok(
        byName.get(legOrder[i]).start >= byName.get(legOrder[i - 1]).start,
        `leg order failed: ${legOrder[i - 1]} -> ${legOrder[i]}`
      );
    }
  }

  for (const entry of G1_DISASSEMBLY_SPEC) {
    const id = entry.node ?? entry.joint;
    if (!id.startsWith('left_')) continue;
    const mirror = byName.get(id.replace(/^left_/g, 'right_').replace(/_left_/g, '_right_'));
    assert.ok(mirror, `missing right mirror for ${id}`);
    assert.equal(mirror.start, entry.start);
    assert.equal(mirror.end, entry.end);
    assert.equal(mirror.delta[0], entry.delta[0]);
    assert.ok(Math.abs(mirror.delta[1] + entry.delta[1]) < 1e-12);
    assert.equal(mirror.delta[2], entry.delta[2]);
  }
});

test('left and right knee actuators mirror cleanly outward along +/-Y', () => {
  const mat = new THREE.MeshStandardMaterial();
  const mats = new Proxy({}, { get: () => mat });
  const left = buildActuatorMacro(mats, { side: 'left', scale: 0.175, strokeScale: 0.92 });
  const right = buildActuatorMacro(mats, { side: 'right', scale: 0.175, strokeScale: 0.92 });

  const leftKnee = new THREE.Group();
  const leftCap = new THREE.Mesh();
  leftCap.name = 'left_knee_link__cap__obsidian';
  leftCap.position.y = 0.0345;
  leftKnee.add(leftCap);

  const rightKnee = new THREE.Group();
  const rightCap = new THREE.Mesh();
  rightCap.name = 'right_knee_link__cap__obsidian';
  rightCap.position.y = -0.0345;
  rightKnee.add(rightCap);

  left.mount(leftKnee);
  right.mount(rightKnee);

  left.update(1);
  right.update(1);
  assert.ok(leftCap.position.y > 0.0345, 'left knee cap moves outward +Y');
  assert.ok(rightCap.position.y < -0.0345, 'right knee cap moves outward -Y');
  assert.ok(Math.abs(leftCap.position.y + rightCap.position.y) < 1e-6, 'caps move symmetrically');
});
