import * as THREE from 'three';
import go2Kin from './kinematics/go2.json' with { type: 'json' };
import b2Kin from './kinematics/b2.json' with { type: 'json' };
import { loadCadGlb, instantiateUrdfRobot } from './urdfLoader.js';

const LEG_PREFIXES = ['FL', 'FR', 'RL', 'RR'];

function applyQuadGait(rig, baseThigh, baseCalf, hipSplay, gaitPhase, amp) {
  if (!rig) return;
  LEG_PREFIXES.forEach((leg) => {
    const isFront = leg.startsWith('F');
    const isLeft = leg.endsWith('L');
    const diagOffset = isFront === isLeft ? 0 : Math.PI;
    const ph = gaitPhase + diagOffset;

    const swing = Math.sin(ph) * 0.26 * amp;
    const lift = Math.max(0, Math.cos(ph)) * 0.34 * amp;

    rig.setJoint(`${leg}_hip_joint`, (isLeft ? 1 : -1) * hipSplay);
    rig.setJoint(`${leg}_thigh_joint`, baseThigh - swing - lift * 0.32);
    rig.setJoint(`${leg}_calf_joint`, baseCalf + lift * 0.82);
  });
}

/**
 * Builds authentic Unitree Go2 and Unitree B2 quadrupeds from official Unitree Collada CAD meshes
 * and URDF 12-DOF leg hierarchies (github.com/unitreerobotics/unitree_ros, BSD-3-Clause).
 */
export function buildQuadrupedStage(mats) {
  const root = new THREE.Group();

  // Faceted basalt rock outcrop for Go2 (referencing go2-rock.webp)
  const terrainGroup = new THREE.Group();
  root.add(terrainGroup);

  const rockSeeds = [
    { x: 0, z: 0, rx: 0.78, ry: 0.11, rz: 0.92, rotY: 0.2 },
    { x: -0.34, z: 0.22, rx: 0.34, ry: 0.09, rz: 0.36, rotY: 0.9 },
    { x: 0.36, z: -0.2, rx: 0.38, ry: 0.1, rz: 0.34, rotY: -0.5 },
    { x: 0.18, z: 0.42, rx: 0.3, ry: 0.08, rz: 0.28, rotY: 1.4 },
    { x: -0.28, z: -0.36, rx: 0.32, ry: 0.085, rz: 0.3, rotY: 0.4 },
  ];
  rockSeeds.forEach((s) => {
    const rock = new THREE.Mesh(new THREE.DodecahedronGeometry(1, 1), mats.basaltRock);
    rock.scale.set(s.rx, s.ry, s.rz);
    rock.position.set(s.x, -s.ry * 0.52, s.z);
    rock.rotation.y = s.rotY;
    rock.userData.noWire = true;
    terrainGroup.add(rock);
  });

  const go2Group = new THREE.Group();
  const b2Group = new THREE.Group();
  root.add(go2Group, b2Group);

  let go2Rig = null;
  let b2Rig = null;
  let go2LidarRing = null;
  let b2LidarRing = null;

  let lastState = { gaitPhase: 0, time: 0, b2Mix: 0 };

  function applyStageState({ gaitPhase, time, b2Mix }) {
    const showGo2 = b2Mix < 0.98;
    const showB2 = b2Mix > 0.02;

    go2Group.visible = showGo2;
    b2Group.visible = showB2;

    if (showGo2 && go2Rig) {
      const s = 1.08 * (1 - b2Mix * 0.15);
      go2Group.scale.setScalar(s);
      go2Group.position.x = -b2Mix * 1.15;
      // Go2 stands at z_lo = -0.326m in base frame; add +0.052m rock surface elevation
      const rockLift = terrainGroup.visible ? 0.052 : 0.0;
      go2Rig.urdfFrame.position.y = 0.326 + rockLift / s + Math.sin(gaitPhase * 2) * 0.01 * (1 - b2Mix);
      go2Rig.rootLinkGroup.rotation.set(Math.sin(gaitPhase) * 0.02 * (1 - b2Mix), 0, 0, 'ZYX');
      if (go2LidarRing) go2LidarRing.rotation.z = time * 5.0;
      applyQuadGait(go2Rig, 0.78, -1.56, 0.03, gaitPhase, 1 - b2Mix);
    }

    if (showB2 && b2Rig) {
      const s = 0.86 + b2Mix * 0.14;
      b2Group.scale.setScalar(s);
      b2Group.position.x = (1 - b2Mix) * 1.15;
      // B2 stands at z_lo = -0.561m in base_link frame
      b2Rig.urdfFrame.position.y = 0.561 + Math.sin(gaitPhase * 2) * 0.01 * b2Mix;
      b2Rig.rootLinkGroup.rotation.set(Math.sin(gaitPhase * 0.85) * 0.016 * b2Mix, 0, 0, 'ZYX');
      if (b2LidarRing) b2LidarRing.rotation.z = time * 6.5;
      applyQuadGait(b2Rig, 0.72, -1.44, 0.025, gaitPhase * 0.85, b2Mix);
    }
  }

  const ready = Promise.all([loadCadGlb('go2.glb'), loadCadGlb('b2.glb')]).then(
    ([go2Geos, b2Geos]) => {
      go2Rig = instantiateUrdfRobot(go2Kin, go2Geos, mats, { splitWire: false });
      go2Group.add(go2Rig.root);

      // Spinning cyan scan band on Go2's under-chin 4D LiDAR L2 (radar_joint xyz=[0.28945, 0, -0.046825])
      if (go2Rig.linkGroups.base) {
        go2LidarRing = new THREE.Mesh(
          new THREE.TorusGeometry(0.029, 0.0022, 8, 24),
          mats.cyanGlow
        );
        go2LidarRing.position.set(0.2895, 0, -0.049);
        go2LidarRing.userData.noWire = true;
        go2Rig.linkGroups.base.add(go2LidarRing);
      }

      b2Rig = instantiateUrdfRobot(b2Kin, b2Geos, mats, { splitWire: false });
      b2Group.add(b2Rig.root);

      // Spinning cyan scan ring inside B2's top 32-line LiDAR tower (joint_lidar xyz=[0.34218, 0, 0.17851])
      if (b2Rig.linkGroups.base_link) {
        b2LidarRing = new THREE.Mesh(
          new THREE.TorusGeometry(0.048, 0.0028, 8, 28),
          mats.cyanGlow
        );
        b2LidarRing.position.set(0.3422, 0, 0.182);
        b2LidarRing.userData.noWire = true;
        b2Rig.linkGroups.base_link.add(b2LidarRing);
      }

      b2Rig.urdfFrame.position.y = 0.561;
      applyQuadGait(b2Rig, 0.72, -1.44, 0.025, 0, 0);
      applyStageState(lastState);
      return { go2Rig, b2Rig };
    }
  );

  function update(gaitPhase, time, b2Mix) {
    lastState = { gaitPhase, time, b2Mix };
    applyStageState(lastState);
  }

  return { root, terrainGroup, ready, update };
}
