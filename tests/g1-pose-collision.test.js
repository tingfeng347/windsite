import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import g1Kin from '../src/embodied/models/kinematics/g1.json' with { type: 'json' };
import dex3Kin from '../src/embodied/models/kinematics/dex3.json' with { type: 'json' };
import { instantiateUrdfRobot } from '../src/embodied/models/urdfLoader.js';
import { applyG1PoseToRig } from '../src/embodied/models/g1Model.js';
import { applyDex3PoseToRig } from '../src/embodied/models/dex3HandModel.js';

const _edge = new THREE.Vector3();
const _ray = new THREE.Ray();
const _hit = new THREE.Vector3();

/** Load a GLB CAD asset from disk and return a Map<nodeName, BufferGeometry>. */
async function loadGlbGeoMap(filename) {
  const fileUrl = new URL(`../public/embodied/models/${filename}`, import.meta.url);
  const buf = fs.readFileSync(fileUrl);
  const ab = buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength);
  const gltf = await new Promise((resolve, reject) => {
    new GLTFLoader().parse(ab, '', resolve, reject);
  });
  const geoMap = new Map();
  gltf.scene.traverse((obj) => {
    if (obj.isMesh && obj.geometry) {
      geoMap.set(obj.name || obj.geometry.name, obj.geometry);
    }
  });
  return geoMap;
}

/** Build a dummy material proxy sufficient for instantiateUrdfRobot in Node tests. */
function makeDummyMaterials() {
  const mat = new THREE.MeshStandardMaterial();
  return new Proxy({}, {
    get: (_t, prop) => (prop.includes('Clip') ? new THREE.Plane() : mat),
  });
}

function segmentIntersectsTriangle(a, b, t0, t1, t2) {
  const dir = _edge.subVectors(b, a);
  const len = dir.length();
  if (len < 1e-9) return false;
  dir.divideScalar(len);
  _ray.set(a, dir);
  const hit = _ray.intersectTriangle(t0, t1, t2, false, _hit);
  if (!hit) return false;
  const dist = hit.distanceTo(a);
  return dist > 1e-5 && dist < len - 1e-5;
}

function trianglesIntersect(a0, a1, a2, b0, b1, b2) {
  return (
    segmentIntersectsTriangle(a0, a1, b0, b1, b2) ||
    segmentIntersectsTriangle(a1, a2, b0, b1, b2) ||
    segmentIntersectsTriangle(a2, a0, b0, b1, b2) ||
    segmentIntersectsTriangle(b0, b1, a0, a1, a2) ||
    segmentIntersectsTriangle(b1, b2, a0, a1, a2) ||
    segmentIntersectsTriangle(b2, b0, a0, a1, a2)
  );
}

/** Build a fast checker that finds all colliding non-adjacent link pairs (> 2 hops). */
function createCollisionChecker(rig, kin, minGraphDist = 3) {
  const adj = new Map();
  for (const j of kin.joints) {
    if (!adj.has(j.parent)) adj.set(j.parent, new Set());
    if (!adj.has(j.child)) adj.set(j.child, new Set());
    adj.get(j.parent).add(j.child);
    adj.get(j.child).add(j.parent);
  }

  const isNear = (a, b) => {
    if (a === b) return true;
    const seen = new Set([a]);
    const queue = [[a, 0]];
    while (queue.length) {
      const [u, d] = queue.shift();
      if (d + 1 >= minGraphDist) continue;
      for (const v of adj.get(u) || []) {
        if (v === b) return true;
        if (!seen.has(v)) {
          seen.add(v);
          queue.push([v, d + 1]);
        }
      }
    }
    return false;
  };

  const linkNames = Object.keys(rig.linkGroups).filter((n) =>
    rig.linkGroups[n].children.some((c) => c.isMesh)
  );
  const candidatePairs = [];
  for (let i = 0; i < linkNames.length; i++) {
    for (let j = i + 1; j < linkNames.length; j++) {
      if (!isNear(linkNames[i], linkNames[j])) {
        candidatePairs.push([linkNames[i], linkNames[j]]);
      }
    }
  }

  return () => {
    rig.root.updateWorldMatrix(true, true);
    const linkData = new Map();
    for (const ln of linkNames) {
      const tris = [];
      const box = new THREE.Box3();
      for (const mesh of rig.linkGroups[ln].children) {
        if (!mesh.isMesh || !mesh.geometry) continue;
        const pos = mesh.geometry.attributes.position;
        const idx = mesh.geometry.index;
        const count = idx ? idx.count : pos.count;
        for (let i = 0; i < count; i += 3) {
          const ia = idx ? idx.getX(i) : i;
          const ib = idx ? idx.getX(i + 1) : i + 1;
          const ic = idx ? idx.getX(i + 2) : i + 2;
          const a = new THREE.Vector3().fromBufferAttribute(pos, ia).applyMatrix4(mesh.matrixWorld);
          const b = new THREE.Vector3().fromBufferAttribute(pos, ib).applyMatrix4(mesh.matrixWorld);
          const c = new THREE.Vector3().fromBufferAttribute(pos, ic).applyMatrix4(mesh.matrixWorld);
          box.expandByPoint(a).expandByPoint(b).expandByPoint(c);
          tris.push({ a, b, c, tb: new THREE.Box3().expandByPoint(a).expandByPoint(b).expandByPoint(c) });
        }
      }
      linkData.set(ln, { tris, box });
    }

    const hits = [];
    for (const [a, b] of candidatePairs) {
      const da = linkData.get(a);
      const db = linkData.get(b);
      if (!da.box.intersectsBox(db.box)) continue;
      let collided = false;
      for (const ta of da.tris) {
        if (!ta.tb.intersectsBox(db.box)) continue;
        for (const tb of db.tris) {
          if (!ta.tb.intersectsBox(tb.tb)) continue;
          if (trianglesIntersect(ta.a, ta.b, ta.c, tb.a, tb.b, tb.c)) {
            collided = true;
            break;
          }
        }
        if (collided) break;
      }
      if (collided) hits.push(`${a} <-> ${b}`);
    }
    return hits;
  };
}

test('G1 humanoid has zero non-adjacent mesh collisions across crouch, gait, and arm-reach poses', async () => {
  const geoMap = await loadGlbGeoMap('g1.glb');
  const rig = instantiateUrdfRobot(g1Kin, geoMap, makeDummyMaterials(), { splitWire: false });
  const checkCollisions = createCollisionChecker(rig, g1Kin);

  const crouchValues = [0, 0.1, 0.2, 0.3, 0.4, 0.5, 0.6, 0.7, 0.75, 0.8, 0.85, 0.9, 0.95, 1];
  for (const crouch of crouchValues) {
    for (const torsoYaw of [-0.07, 0, 0.07]) {
      applyG1PoseToRig(rig, { crouch, torsoYaw });
      const hits = checkCollisions();
      assert.deepEqual(hits, [], `G1 collision at crouch=${crouch}, torsoYaw=${torsoYaw}`);
    }
  }

  for (let k = 0; k < 16; k++) {
    const walkPhase = (k / 16) * Math.PI * 2;
    for (const torsoYaw of [-0.07, 0.07]) {
      applyG1PoseToRig(rig, { crouch: 0, walkAmp: 0.92, walkPhase, torsoYaw });
      const hits = checkCollisions();
      assert.deepEqual(hits, [], `G1 collision during walk phase=${walkPhase.toFixed(2)}, torsoYaw=${torsoYaw}`);
    }
  }

  for (const armReach of [0, 0.21, 0.42]) {
    applyG1PoseToRig(rig, { crouch: 0, armReach, torsoYaw: 0.07 });
    const hits = checkCollisions();
    assert.deepEqual(hits, [], `G1 collision at armReach=${armReach}`);
  }

  // Verify folded squat height and hand-above-sole clearance at crouch = 1
  applyG1PoseToRig(rig, { crouch: 1 });
  rig.root.updateWorldMatrix(true, true);
  const fullBox = new THREE.Box3().setFromObject(rig.root);
  const foldedHeight = fullBox.max.y - fullBox.min.y;
  assert.ok(foldedHeight >= 0.68 && foldedHeight <= 0.73, `Expected folded height in [0.68, 0.73]m, got ${foldedHeight.toFixed(3)}m`);

  const leftSoleY = new THREE.Box3().setFromObject(rig.linkGroups.left_ankle_roll_link).min.y;
  const rightSoleY = new THREE.Box3().setFromObject(rig.linkGroups.right_ankle_roll_link).min.y;
  const leftHandMinY = new THREE.Box3().setFromObject(rig.linkGroups.left_hand_palm_link).min.y;
  const rightHandMinY = new THREE.Box3().setFromObject(rig.linkGroups.right_hand_palm_link).min.y;
  assert.ok(leftHandMinY > leftSoleY + 0.05, 'Left hand must clear the floor/sole plane in squat');
  assert.ok(rightHandMinY > rightSoleY + 0.05, 'Right hand must clear the floor/sole plane in squat');
});

test('Dex3-1 hand has zero non-adjacent mesh collisions across full grip and spread range', async () => {
  const geoMap = await loadGlbGeoMap('dex3.glb');
  const rig = instantiateUrdfRobot(dex3Kin, geoMap, makeDummyMaterials(), {
    splitWire: false,
    applyUrdfToThree: false,
  });
  const checkCollisions = createCollisionChecker(rig, dex3Kin);

  for (let s = 0; s <= 10; s++) {
    const grip = s / 10;
    for (let k = 0; k < 4; k++) {
      const spreadPhase = (k / 4) * Math.PI * 2;
      applyDex3PoseToRig(rig, grip, spreadPhase);
      const hits = checkCollisions();
      assert.deepEqual(hits, [], `Dex3 collision at grip=${grip.toFixed(1)}, spreadPhase=${spreadPhase.toFixed(2)}`);
    }
  }
});
