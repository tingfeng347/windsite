import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { toCreasedNormals } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { attachWireframeOverlay } from '../materials.js';

const gltfLoader = new GLTFLoader();
const glbCache = new Map();

// Proper orthogonal rotation mapping URDF Z-up (+X forward, +Y left, +Z up)
// into Three.js Y-up (+Z forward toward camera, +X robot-left / viewer-right, +Y up).
const URDF_TO_THREE_MAT = new THREE.Matrix4().set(
  0, 1, 0, 0,
  0, 0, 1, 0,
  1, 0, 0, 0,
  0, 0, 0, 1
);

function addBoxProjectedUVs(geo, scale = 5.5) {
  const pos = geo.attributes.position;
  const norm = geo.attributes.normal;
  if (!pos || !norm) return;

  const count = pos.count;
  const uvs = new Float32Array(count * 2);
  for (let i = 0; i < count; i++) {
    const nx = Math.abs(norm.getX(i));
    const ny = Math.abs(norm.getY(i));
    const nz = Math.abs(norm.getZ(i));
    const px = pos.getX(i);
    const py = pos.getY(i);
    const pz = pos.getZ(i);

    let u;
    let v;
    if (nx >= ny && nx >= nz) {
      u = py * scale;
      v = pz * scale;
    } else if (ny >= nx && ny >= nz) {
      u = px * scale;
      v = pz * scale;
    } else {
      u = px * scale;
      v = py * scale;
    }
    uvs[i * 2] = u;
    uvs[i * 2 + 1] = v;
  }
  geo.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
}

export function resolveModelUrl(filename) {
  const base = import.meta.env?.BASE_URL || './';
  const prefix = base.endsWith('/') ? base : `${base}/`;
  return `${prefix}embodied/models/${filename}`;
}

/**
 * Loads a decimated Unitree CAD GLB once and returns a Map<nodeName, BufferGeometry>
 * with sharp CAD crease normals (43 deg) and metric box-projected UVs.
 */
export function loadCadGlb(filename, creaseAngle = Math.PI / 4.2) {
  if (glbCache.has(filename)) return glbCache.get(filename);

  const url = resolveModelUrl(filename);
  const promise = new Promise((resolve, reject) => {
    gltfLoader.load(
      url,
      (gltf) => {
        const geoMap = new Map();
        gltf.scene.traverse((obj) => {
          if (obj.isMesh && obj.geometry) {
            const name = obj.name || obj.geometry.name;
            const creased = toCreasedNormals(obj.geometry, creaseAngle);
            addBoxProjectedUVs(creased, 5.5);
            creased.computeBoundingSphere();
            geoMap.set(name, creased);
          }
        });
        resolve(geoMap);
      },
      undefined,
      reject
    );
  });

  glbCache.set(filename, promise);
  return promise;
}

export function roleToMaterial(role, mats) {
  switch (role) {
    case 'pearl':
      return mats.pearlAlloy;
    case 'satin':
      return mats.satinGrey;
    case 'gunmetal':
      return mats.gunmetal;
    case 'obsidian':
      return mats.obsidianMatte;
    case 'chrome':
      return mats.chrome;
    case 'steel':
      return mats.steel;
    case 'tactile':
      return mats.tactilePad;
    case 'visor':
      return mats.visorGlass;
    default:
      return mats.pearlAlloy;
  }
}

/**
 * Instantiates a full articulated Three.js URDF robot hierarchy from kinematic JSON + GLB geometry map.
 */
export function instantiateUrdfRobot(kin, geoMap, mats, options = {}) {
  const { splitWire = false, applyUrdfToThree = true } = options;

  const root = new THREE.Group();
  const urdfFrame = new THREE.Group();
  if (applyUrdfToThree) {
    urdfFrame.quaternion.setFromRotationMatrix(URDF_TO_THREE_MAT);
  }
  root.add(urdfFrame);

  const linkGroups = {};
  const submeshExplodes = [];

  const ensureLink = (name) => {
    if (!linkGroups[name]) {
      const g = new THREE.Group();
      g.name = name;
      linkGroups[name] = g;
    }
    return linkGroups[name];
  };

  Object.entries(kin.meshes).forEach(([linkName, entries]) => {
    const lg = ensureLink(linkName);
    entries.forEach((entry) => {
      const geo = geoMap.get(entry.node);
      if (!geo) return;
      const mat = roleToMaterial(entry.role, mats);
      const mesh = new THREE.Mesh(geo, mat);
      mesh.name = entry.node;
      lg.add(mesh);
      if (entry.explode) {
        submeshExplodes.push({
          mesh,
          dir: new THREE.Vector3(...entry.explode),
        });
      }
    });
  });

  const joints = {};
  kin.joints.forEach((j) => {
    const parentGroup = ensureLink(j.parent);
    const childGroup = ensureLink(j.child);

    const originGroup = new THREE.Group();
    originGroup.name = `${j.name}__origin`;
    originGroup.position.set(j.xyz[0], j.xyz[1], j.xyz[2]);
    // URDF rpy is extrinsic X-Y-Z == intrinsic Z-Y-X in Three.js
    originGroup.rotation.set(j.rpy[0], j.rpy[1], j.rpy[2], 'ZYX');

    parentGroup.add(originGroup);
    originGroup.add(childGroup);

    const axisVec = new THREE.Vector3(j.axis[0], j.axis[1], j.axis[2]);
    if (axisVec.lengthSq() > 1e-8) axisVec.normalize();
    else axisVec.set(1, 0, 0);

    joints[j.name] = {
      spec: j,
      originGroup,
      childGroup,
      axisVec,
      restPos: originGroup.position.clone(),
      lower: j.lower,
      upper: j.upper,
    };
  });

  const rootLinkGroup = ensureLink(kin.root);
  urdfFrame.add(rootLinkGroup);

  attachWireframeOverlay(root, mats.simWireMat, splitWire ? mats.simSplitWireMat : null);

  function setJoint(name, angle, clampLimits = true) {
    const j = joints[name];
    if (!j || j.spec.type === 'fixed') return;
    let a = angle;
    if (clampLimits) {
      if (j.lower !== null && j.lower !== undefined) a = Math.max(j.lower, a);
      if (j.upper !== null && j.upper !== undefined) a = Math.min(j.upper, a);
    }
    j.childGroup.quaternion.setFromAxisAngle(j.axisVec, a);
  }

  function setJoints(angleMap, clampLimits = true) {
    for (const [k, v] of Object.entries(angleMap)) {
      setJoint(k, v, clampLimits);
    }
  }

  return {
    root,
    urdfFrame,
    rootLinkGroup,
    linkGroups,
    joints,
    submeshExplodes,
    setJoint,
    setJoints,
  };
}
