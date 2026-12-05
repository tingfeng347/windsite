import * as THREE from 'three';
import { addG1Internals } from './g1Internals.js';
import { createG1Disassembly } from './g1Disassembly.js';
import g1Kin from './kinematics/g1.json' with { type: 'json' };
import { loadCadGlb, instantiateUrdfRobot } from './urdfLoader.js';

function buildVisorGlow(kin, mats) {
  const group = new THREE.Group();

  if (Array.isArray(kin.visorLoop) && kin.visorLoop.length > 4) {
    // Deduplicate identical consecutive CAD boundary points so CatmullRomCurve3 never spikes
    const rawPts = kin.visorLoop.map(([x, y, z]) => new THREE.Vector3(x, y, z));
    const pts = [];
    for (const p of rawPts) {
      if (!pts.length || p.distanceToSquared(pts[pts.length - 1]) > 1e-6) {
        pts.push(p);
      }
    }
    if (pts.length > 1 && pts[0].distanceToSquared(pts[pts.length - 1]) < 1e-6) {
      pts.pop();
    }
    const curve = new THREE.CatmullRomCurve3(pts, true, 'chordal', 0.25);
    const tubeGeo = new THREE.TubeGeometry(curve, 84, 0.0016, 8, true);
    const tube = new THREE.Mesh(tubeGeo, mats.cyanGlow);
    tube.userData.noWire = true;
    group.add(tube);
  }

  if (Array.isArray(kin.visorBar) && kin.visorBar.length === 2) {
    const [a, b] = kin.visorBar;
    const len = Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]);
    const barGeo = new THREE.CapsuleGeometry(0.0018, Math.max(0.01, len - 0.004), 6, 12);
    // Capsule default axis is +Y, which aligns directly with URDF left-right (+Y)
    const bar = new THREE.Mesh(barGeo, mats.cyanGlow);
    bar.position.set((a[0] + b[0]) * 0.5 + 0.001, (a[1] + b[1]) * 0.5, (a[2] + b[2]) * 0.5);
    bar.userData.noWire = true;
    group.add(bar);
  }

  return group;
}

function buildSurfaceLogoMesh(surfaceGeo, mat, { yHalf, zMin, zMax, sign, offset, cols = 32, rows = 10 }) {
  const posAttr = surfaceGeo.attributes.position;
  const idxAttr = surfaceGeo.index;
  const tris = [];
  const count = idxAttr ? idxAttr.count : posAttr.count;
  const pad = 0.03;

  for (let i = 0; i < count; i += 3) {
    const ia = idxAttr ? idxAttr.getX(i) : i;
    const ib = idxAttr ? idxAttr.getX(i + 1) : i + 1;
    const ic = idxAttr ? idxAttr.getX(i + 2) : i + 2;
    const ax = posAttr.getX(ia), ay = posAttr.getY(ia), az = posAttr.getZ(ia);
    const bx = posAttr.getX(ib), by = posAttr.getY(ib), bz = posAttr.getZ(ib);
    const cx = posAttr.getX(ic), cy = posAttr.getY(ic), cz = posAttr.getZ(ic);

    const maxZ = Math.max(az, bz, cz);
    const minZ = Math.min(az, bz, cz);
    const maxY = Math.max(ay, by, cy);
    const minY = Math.min(ay, by, cy);
    const extX = sign > 0 ? Math.max(ax, bx, cx) : Math.min(ax, bx, cx);
    if (maxZ < zMin - pad || minZ > zMax + pad || maxY < -yHalf - pad || minY > yHalf + pad) continue;
    if (sign > 0 ? extX < 0.02 : extX > -0.02) continue;

    tris.push([ax, ay, az, bx, by, bz, cx, cy, cz]);
  }

  const sampleX = (y, z) => {
    let bestX = sign > 0 ? -Infinity : Infinity;
    for (let k = 0; k < tris.length; k++) {
      const t = tris[k];
      const v0y = t[7] - t[1], v0z = t[8] - t[2];
      const v1y = t[4] - t[1], v1z = t[5] - t[2];
      const v2y = y - t[1], v2z = z - t[2];
      const dot00 = v0y * v0y + v0z * v0z;
      const dot01 = v0y * v1y + v0z * v1z;
      const dot02 = v0y * v2y + v0z * v2z;
      const dot11 = v1y * v1y + v1z * v1z;
      const dot12 = v1y * v2y + v1z * v2z;
      const denom = dot00 * dot11 - dot01 * dot01;
      if (Math.abs(denom) < 1e-12) continue;
      const u = (dot11 * dot02 - dot01 * dot12) / denom;
      const v = (dot00 * dot12 - dot01 * dot02) / denom;
      if (u >= -1e-3 && v >= -1e-3 && u + v <= 1 + 1e-3) {
        const x = t[0] + u * (t[6] - t[0]) + v * (t[3] - t[0]);
        if (sign > 0 ? x > bestX : x < bestX) bestX = x;
      }
    }
    if (Number.isFinite(bestX)) return bestX;
    // Fallback to nearest vertex X in local chest region
    let nearX = sign > 0 ? 0.072 : -0.064;
    let bestD2 = Infinity;
    for (let k = 0; k < tris.length; k++) {
      const t = tris[k];
      for (let v = 0; v < 9; v += 3) {
        const dy = t[v + 1] - y;
        const dz = t[v + 2] - z;
        const d2 = dy * dy + dz * dz;
        if (d2 < bestD2) {
          bestD2 = d2;
          nearX = t[v];
        }
      }
    }
    return nearX;
  };

  const positions = [];
  const uvs = [];
  const indices = [];

  for (let j = 0; j <= rows; j++) {
    const v = j / rows;
    const z = zMin + v * (zMax - zMin);
    for (let i = 0; i <= cols; i++) {
      const u = i / cols;
      const y = sign > 0 ? -yHalf + u * (2 * yHalf) : yHalf - u * (2 * yHalf);
      const x = sampleX(y, z) + sign * offset;
      positions.push(x, y, z);
      uvs.push(u, v);
    }
  }

  const stride = cols + 1;
  for (let j = 0; j < rows; j++) {
    for (let i = 0; i < cols; i++) {
      const a = j * stride + i;
      const b = a + 1;
      const c = a + stride + 1;
      const d = a + stride;
      indices.push(a, b, c, a, c, d);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();

  const mesh = new THREE.Mesh(geo, mat);
  mesh.userData.noWire = true;
  mesh.renderOrder = 2;
  return mesh;
}

const tmpVec = new THREE.Vector3();
const NECK_PIVOT = new THREE.Vector3(0.002, 0.0, 0.342);
const Y_AXIS = new THREE.Vector3(0, 1, 0);
const headQuat = new THREE.Quaternion();

/**
 * Applies a G1 humanoid pose (crouch, gait, arm reach, torso yaw, head pitch)
 * to an instantiated URDF rig without self-collision across its kinematic range.
 */
export function applyG1PoseToRig(rig, pose = {}) {
  if (!rig) return;
  const {
    crouch = 0,
    walkPhase = 0,
    walkAmp = 0,
    armReach = 0,
    torsoYaw = 0,
    headPitch = 0,
  } = pose;

  const standMix = 1 - crouch;
  const pelvisPitch = 0.28 * crouch + walkAmp * standMix * 0.035;
  rig.rootLinkGroup.rotation.set(0, pelvisPitch, 0, 'ZYX');

  // Waist & subtle head pitch counter-balance (head stays level in folded squat)
  const gaitTorsoTwist = Math.sin(walkPhase) * 0.085 * walkAmp * standMix;
  rig.setJoint('waist_yaw_joint', torsoYaw - gaitTorsoTwist);
  rig.setJoint('waist_roll_joint', Math.cos(walkPhase) * 0.03 * walkAmp * standMix);
  const waistPitch = 0.34 * crouch + walkAmp * standMix * 0.04;
  rig.setJoint('waist_pitch_joint', waistPitch);

  if (rig.joints.head_joint) {
    // Pivot around the neck collar (0.002, 0, 0.342) rather than head_joint's waist origin
    // so the neck base stays firmly seated inside the torso shell in all squat/stand poses.
    const netHeadPitch = -(pelvisPitch + waistPitch) * 0.44 * crouch + headPitch * 0.5;
    const cg = rig.joints.head_joint.childGroup;
    headQuat.setFromAxisAngle(Y_AXIS, netHeadPitch);
    cg.quaternion.copy(headQuat);
    cg.position.copy(NECK_PIVOT).sub(tmpVec.copy(NECK_PIVOT).applyQuaternion(headQuat));
  }

  // Legs: 694mm deep squat (crouch=1) <-> 1323mm upright stand & bipedal gait (crouch=0)
  const hipBase = -2.38 * crouch;
  const kneeBase = 2.76 * crouch;
  const hipAbduct = 0.14 * crouch;

  ['left', 'right'].forEach((sideKey) => {
    const sgn = sideKey === 'left' ? 1 : -1;
    const ph = sideKey === 'left' ? walkPhase : walkPhase + Math.PI;
    const stride = Math.sin(ph) * 0.42 * walkAmp * standMix;
    const swingLift = Math.max(0, Math.cos(ph)) * 0.52 * walkAmp * standMix;

    const hp = hipBase - stride - swingLift * 0.36;
    const kn = kneeBase + swingLift + Math.max(0, stride * 0.18);
    // Keep soles level with floor during squat & stance
    const flatAnkle = -(pelvisPitch + hp + kn);
    const ap = flatAnkle * crouch + (-0.52 * swingLift + stride * 0.32 - pelvisPitch) * standMix;

    rig.setJoint(`${sideKey}_hip_pitch_joint`, hp);
    rig.setJoint(`${sideKey}_hip_roll_joint`, sgn * hipAbduct);
    rig.setJoint(`${sideKey}_hip_yaw_joint`, 0);
    rig.setJoint(`${sideKey}_knee_joint`, kn);
    rig.setJoint(`${sideKey}_ankle_pitch_joint`, ap);
    rig.setJoint(`${sideKey}_ankle_roll_joint`, -sgn * hipAbduct);
  });

  // Arms & 7-DOF Dex3-1 hands:
  // Note: in G1 URDF, elbow_joint = 0 points forearm +X (90 deg forward); ~1.36 hangs naturally at sides.
  ['left', 'right'].forEach((sideKey) => {
    const sgn = sideKey === 'left' ? 1 : -1;
    const ph = sideKey === 'left' ? walkPhase + Math.PI : walkPhase;
    const armSwing = Math.sin(ph) * 0.48 * walkAmp * standMix;

    const shPitch = -0.16 * crouch + 0.08 * standMix + armSwing - armReach * 0.22;
    const shRoll = sgn * (0.54 * crouch + 0.25 * standMix + armReach * 0.42);
    const shYaw = sgn * (0.08 * crouch - 0.04 * standMix);
    const elbow = 0.14 * crouch + (1.36 - Math.max(0, -armSwing) * 0.35 - armReach * 0.45) * standMix;
    const wrRoll = -sgn * 0.06 * crouch;
    const wrPitch = 0.08 * standMix;
    const wrYaw = -sgn * 0.06 * crouch;

    rig.setJoint(`${sideKey}_shoulder_pitch_joint`, shPitch);
    rig.setJoint(`${sideKey}_shoulder_roll_joint`, shRoll);
    rig.setJoint(`${sideKey}_shoulder_yaw_joint`, shYaw);
    rig.setJoint(`${sideKey}_elbow_joint`, elbow);
    rig.setJoint(`${sideKey}_wrist_roll_joint`, wrRoll);
    rig.setJoint(`${sideKey}_wrist_pitch_joint`, wrPitch);
    rig.setJoint(`${sideKey}_wrist_yaw_joint`, wrYaw);

    // Natural finger curl on G1's dual Dex3-1 hands (left curls negative Z, right curls positive Z)
    const curl = 0.32 + 0.42 * crouch;
    const cSgn = sideKey === 'left' ? -1 : 1;
    rig.setJoint(`${sideKey}_hand_index_0_joint`, cSgn * curl * 0.72);
    rig.setJoint(`${sideKey}_hand_index_1_joint`, cSgn * curl * 0.85);
    rig.setJoint(`${sideKey}_hand_middle_0_joint`, cSgn * curl * 0.78);
    rig.setJoint(`${sideKey}_hand_middle_1_joint`, cSgn * curl * 0.9);
    rig.setJoint(`${sideKey}_hand_thumb_0_joint`, cSgn * (0.45 - 0.15 * crouch));
    rig.setJoint(`${sideKey}_hand_thumb_1_joint`, -cSgn * (0.64 + 0.16 * crouch));
    rig.setJoint(`${sideKey}_hand_thumb_2_joint`, -cSgn * curl * 0.55);
  });
}

/**
 * Builds the authentic Unitree G1 humanoid from official URDF + CAD STL meshes
 * (github.com/unitreerobotics/unitree_ros, BSD-3-Clause).
 * Real standing height: 1.323 m; folded squat height: 0.694 m.
 */
export function buildUnitreeG1(mats) {
  const root = new THREE.Group();

  let rig = null;
  let soleProbes = [];
  let disassembly = null;
  const anchors = {};
  const contextMeshes = [];
  const ghostMaterials = new Map();
  let previousFocus = -1;

  function isolateKnee(focus) {
    if (focus === previousFocus) return;
    previousFocus = focus;
    const opacity = 1 - THREE.MathUtils.smoothstep(focus, 0.15, 0.85);
    for (const [material, ghost] of ghostMaterials) ghost.opacity = material.opacity * opacity;
    for (const {mesh, material} of contextMeshes) {
      mesh.visible = opacity > 0;
      mesh.material = opacity > 0 && opacity < 1 ? ghostMaterials.get(material) : material;
    }
  }
  let lastPose = { crouch: 1, walkPhase: 0, walkAmp: 0, armReach: 0, torsoYaw: 0, headPitch: 0 };
  let lastExplode = 0;

  const invRootMat = new THREE.Matrix4();

  function groundToSoles() {
    if (!rig) return;
    const { crouch = 0, walkPhase = 0, walkAmp = 0 } = lastPose;
    const standMix = 1 - crouch;

    rig.urdfFrame.position.set(0, 0, 0);
    root.updateWorldMatrix(true, true);
    invRootMat.copy(root.matrixWorld).invert();

    let minY = Infinity;
    let sumZ = 0;
    for (let i = 0; i < soleProbes.length; i++) {
      soleProbes[i].getWorldPosition(tmpVec).applyMatrix4(invRootMat);
      if (tmpVec.y < minY) minY = tmpVec.y;
      sumZ += tmpVec.z;
    }
    const avgFootZ = soleProbes.length ? sumZ / soleProbes.length : 0;
    const bounceY = Math.abs(Math.sin(walkPhase)) * 0.012 * walkAmp * standMix;
    rig.urdfFrame.position.y = (Number.isFinite(minY) ? -minY : 0.792) + bounceY;
    rig.urdfFrame.position.z = -avgFootZ * crouch;
  }

  function applyExplodeInternal(amount) {
    disassembly?.update(amount);
    groundToSoles();
  }

  function applyPoseInternal(pose) {
    if (!rig) return;
    applyG1PoseToRig(rig, pose);

    // Exact 4-point shoe sole ground lock & foot-plant Z centering
    groundToSoles();
  }

  const ready = loadCadGlb('g1.glb').then((geoMap) => {
    rig = instantiateUrdfRobot(g1Kin, geoMap, mats, { splitWire: true });
    root.add(rig.root);

    // Attach Unitree G1's signature glowing cyan U-visor rim & eye bar to head_link
    if (rig.linkGroups.head_link) {
      const visor = rig.linkGroups.head_link.getObjectByName('head_link__visor__visor');
      visor?.add(buildVisorGlow(g1Kin, mats));
    }

    // Replace decimated logo_link geometry with crisp surface-conforming UNITREE wordmarks
    if (rig.linkGroups.torso_link && mats.unitreeLogo) {
      const frontPlate = rig.linkGroups.torso_link.getObjectByName('torso_link__front__pearl');
      const frontGeo = geoMap.get('torso_link__front__pearl');
      if (frontPlate && frontGeo) {
        frontPlate.add(
          buildSurfaceLogoMesh(frontGeo, mats.unitreeLogo, {
            yHalf: 0.072,
            zMin: 0.209,
            zMax: 0.245,
            sign: 1,
            offset: 0.0022,
          })
        );
      }

      const rearPlate = rig.linkGroups.torso_link.getObjectByName('torso_link__rear__satin');
      const rearGeo = geoMap.get('torso_link__rear__satin');
      if (rearPlate && rearGeo) {
        rearPlate.add(
          buildSurfaceLogoMesh(rearGeo, mats.unitreeLogo, {
            yHalf: 0.074,
            zMin: 0.209,
            zMax: 0.245,
            sign: -1,
            offset: 0.0022,
          })
        );
      }
    }

    // Fade the other links during the close-up. Hiding a link group would
    // also hide its descendants, including the inspected knee.
    for (const [name, link] of Object.entries(rig.linkGroups)) {
      if (name === 'right_knee_link') continue;
      for (const mesh of link.children.filter(child => child.isMesh)) {
        const material = mesh.material;
        if (!ghostMaterials.has(material)) {
          const ghost = material.clone();
          ghost.transparent = true;
          ghost.depthWrite = false;
          ghostMaterials.set(material, ghost);
        }
        contextMeshes.push({mesh, material});
      }
    }
    const internals = addG1Internals(rig, mats);
    disassembly = createG1Disassembly(rig, internals);

    const addAnchor = (key, parent, pos) => {
      if (!parent) return;
      const anchor = new THREE.Object3D();
      anchor.position.set(...pos);
      parent.add(anchor);
      anchors[key] = anchor;
    };
    addAnchor('shells', rig.linkGroups.torso_link?.getObjectByName('torso_link__front__pearl'), [0.075, 0, 0.19]);
    addAnchor('internals', internals['head-d435'] ?? internals['heat-sink'], [0.01, 0, 0]);
    addAnchor('arms', rig.linkGroups.left_hand_palm_link, [0.045, 0, 0]);
    addAnchor('waist', rig.linkGroups.waist_yaw_link, [0.03, 0, 0.025]);
    addAnchor('legs', rig.linkGroups.left_knee_link?.getObjectByName('left_knee_link__rods__chrome'), [0.035, 0, -0.22]);

    // Attach 4 sole contact probes on left & right shoes (sole bottom z = -0.0354 in ankle_roll frame)
    soleProbes = [];
    ['left_ankle_roll_link', 'right_ankle_roll_link'].forEach((lk) => {
      const lg = rig.linkGroups[lk];
      if (!lg) return;
      [
        [-0.052, 0, -0.0354],
        [0.125, 0, -0.0354],
      ].forEach(([px, py, pz]) => {
        const probe = new THREE.Object3D();
        probe.position.set(px, py, pz);
        lg.add(probe);
        soleProbes.push(probe);
      });
    });

    applyPoseInternal(lastPose);
    applyExplodeInternal(lastExplode);
    return rig;
  });

  function setPose(pose = {}) {
    lastPose = { ...lastPose, ...pose };
    applyPoseInternal(lastPose);
  }

  function applyExplode(amount) {
    lastExplode = amount;
    applyExplodeInternal(amount);
  }

  return {
    root,
    ready,
    anchors,
    setPose,
    applyExplode,
    isolateKnee,
  };
}
