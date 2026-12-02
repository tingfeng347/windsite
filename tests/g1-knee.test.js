import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { buildActuatorMacro } from '../src/embodied/models/actuatorModel.js';

test('right knee stays mounted while each outer layer clears the next on the local shaft', () => {
  const material = new THREE.MeshStandardMaterial();
  const actuator = buildActuatorMacro(new Proxy({}, {get: () => material}));
  const knee = new THREE.Group();
  const cap = new THREE.Mesh();
  cap.name = 'right_knee_link__cap__obsidian';
  knee.add(cap);
  actuator.mount(knee);
  assert.equal(actuator.root.parent, knee);
  const layers = Object.values(actuator.anchors).map(anchor => anchor.parent);
  const axis = new THREE.Vector3(1, 0, 0).applyQuaternion(actuator.root.quaternion);
  assert.ok(axis.distanceTo(new THREE.Vector3(0, 1, 0)) < 1e-12);
  const poses = [];
  for (let step = 0; step <= 140; step++) {
    actuator.update(step / 140);
    const positions = layers.map(group => group.position.x);
    assert.equal(positions.at(-1), 0.15);
    assert.ok(layers.every(layer => layer.position.y === 0 && layer.position.z === 0));
    assert.ok(positions.slice(1).every((x,i) => x > positions[i]));
    if (step > 0) {
      const previous = poses.at(-1);
      const moving = positions.flatMap((x,i) => x === previous[i] ? [] : [i]);
      assert.deepEqual(moving, [Math.floor((step-1) / 20)]);
    }
    poses.push([...positions, cap.position.y]);
  }
  for (let step = 140; step >= 0; step--) {
    actuator.update(step / 140);
    assert.deepEqual([...layers.map(group => group.position.x), cap.position.y], poses[step]);
  }
});
