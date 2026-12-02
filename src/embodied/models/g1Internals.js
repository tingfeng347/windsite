import * as THREE from 'three';
import { attachWireframeOverlay } from '../materials.js';

// Illustrative service & sensor assemblies fitted inside the official G1 CAD shells, in URDF metres.
export function addG1Internals(rig, mats) {
  const targets = {};
  const tray = new THREE.BoxGeometry(0.008, 0.105, 0.114);
  const chip = new THREE.BoxGeometry(0.006, 0.026, 0.024);
  const fin = new THREE.BoxGeometry(0.012, 0.005, 0.067);
  const cell = new THREE.CylinderGeometry(0.0125, 0.0125, 0.101, 14);
  cell.rotateX(Math.PI / 2);
  const datum = new THREE.Object3D();

  function batch(parent, geometry, material, positions) {
    const mesh = new THREE.InstancedMesh(geometry, material, positions.length);
    positions.forEach((point, index) => {
      datum.position.set(...point);
      datum.updateMatrix();
      mesh.setMatrixAt(index, datum.matrix);
    });
    mesh.instanceMatrix.needsUpdate = true;
    parent.add(mesh);
  }

  function makeModule(parent, name, base) {
    const group = new THREE.Group();
    group.name = name;
    group.position.set(...base);
    group.visible = false;
    parent.add(group);
    targets[name] = group;
    return group;
  }

  const torso = rig.linkGroups.torso_link;
  if (torso) {
    const board = makeModule(torso, 'control-board', [0.014, 0, 0.175]);
    board.add(new THREE.Mesh(tray, mats.pcb));
    const components = makeModule(board, 'board-components', [0, 0, 0]);
    batch(components, chip, mats.obsidianMatte, [[0.007, 0.023, 0.022], [0.007, -0.019, -0.025]]);

    const heatSink = makeModule(torso, 'heat-sink', [0.031, 0, 0.172]);
    batch(heatSink, fin, mats.steel, Array.from({ length: 9 }, (_, i) => [0, (i - 4) * 0.009, 0]));

    const battery = makeModule(torso, 'cell-cartridge', [-0.026, 0, 0.135]);
    for (const [index, y] of [-0.041, -0.0135, 0.0135, 0.041].entries()) {
      const holder = makeModule(battery, 'battery-cell-' + index, [0, y, 0]);
      holder.add(new THREE.Mesh(cell, mats.gunmetal));
    }

    const busbars = makeModule(torso, 'cartridge-contacts', [-0.026, 0, 0.186]);
    batch(busbars, new THREE.BoxGeometry(0.009, 0.046, 0.0025), mats.copper, [[0, -0.027, 0], [0, 0.027, 0]]);
  }

  const head = rig.linkGroups.head_link;
  if (head) {
    // Stereo depth camera bar (D435i mount) behind the front visor
    const d435 = makeModule(head, 'head-d435', [0.044, 0, 0.43]);
    const camBody = new THREE.Mesh(new THREE.BoxGeometry(0.018, 0.074, 0.021), mats.steel);
    d435.add(camBody);
    const lensGeo = new THREE.CylinderGeometry(0.0055, 0.0055, 0.008, 16);
    lensGeo.rotateZ(Math.PI / 2);
    const optics = makeModule(d435, 'camera-optics', [0, 0, 0]);
    batch(optics, lensGeo, mats.obsidianMatte, [[0.01, -0.022, 0], [0.01, 0.022, 0], [0.01, 0.0, 0]]);
    const led = new THREE.Mesh(new THREE.BoxGeometry(0.004, 0.014, 0.004), mats.cyanGlow);
    led.position.set(0.01, -0.008, 0.006);
    led.userData.noWire = true;
    d435.add(led);

    // 3D LiDAR core (Mid-360) centered inside the helmet dome
    const mid360 = makeModule(head, 'head-mid360', [0.002, 0, 0.435]);
    const lidarBase = new THREE.Mesh(new THREE.CylinderGeometry(0.027, 0.029, 0.022, 24), mats.gunmetal);
    lidarBase.rotation.x = Math.PI / 2;
    lidarBase.position.z = -0.008;
    const lidarDome = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.027, 0.02, 24), mats.visorGlass);
    lidarDome.rotation.x = Math.PI / 2;
    lidarDome.position.z = 0.012;
    const lidarRing = new THREE.Mesh(new THREE.TorusGeometry(0.026, 0.0018, 8, 32), mats.cyanGlow);
    lidarRing.position.z = 0.004;
    lidarRing.userData.noWire = true;
    const cap = makeModule(mid360, 'lidar-cap', [0, 0, 0]);
    cap.add(lidarDome, lidarRing);
    mid360.add(lidarBase);
  }

  for (const group of Object.values(targets)) {
    if (targets[group.parent.name]) continue;
    attachWireframeOverlay(group, mats.simWireMat, mats.simSplitWireMat ?? null);
  }

  return targets;
}
