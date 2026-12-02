import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { attachWireframeOverlay } from '../materials.js';

/**
 * Builds an annular ring (hollow cylinder with inner bore & outer radius) around the X axis.
 */
function createHollowRingMesh(innerR, outerR, thickness, mat, segments = 44, boltCircle) {
  const shape = new THREE.Shape();
  shape.absarc(0, 0, outerR, 0, Math.PI * 2, false);
  if (innerR > 0.001) {
    const hole = new THREE.Path();
    hole.absarc(0, 0, innerR, 0, Math.PI * 2, true);
    shape.holes.push(hole);
  }
  if (boltCircle) {
    const [radius, bore, count] = boltCircle;
    for (let i = 0; i < count; i++) {
      const angle = (i / count) * 2 * Math.PI;
      const hole = new THREE.Path();
      for (let n = 0; n < 12; n++) {
        const a = -n * Math.PI / 6;
        const x = -Math.sin(angle) * radius + Math.cos(a) * bore;
        const y = Math.cos(angle) * radius + Math.sin(a) * bore;
        if (n === 0) hole.moveTo(x, y);
        else hole.lineTo(x, y);
      }
      hole.closePath();
      shape.holes.push(hole);
    }
  }
  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: thickness,
    bevelEnabled: true,
    bevelThickness: Math.min(0.003, thickness * 0.15),
    bevelSize: Math.min(0.003, (outerR - innerR) * 0.12),
    bevelSegments: 2,
    curveSegments: segments,
  });
  geo.translate(0, 0, -thickness * 0.5);
  geo.rotateY(Math.PI / 2);
  return new THREE.Mesh(geo, mat);
}

function createSpurGear(pitchRadius, teethCount, thickness, toothHeight, mat, holeRadius = 0.018) {
  const outline = new THREE.Shape();
  const pitch = 2 * Math.PI / teethCount;
  for (let tooth = 0; tooth < teethCount; tooth++) {
    // Shoulder and tip points give each extruded tooth a tapered flank.
    for (const [fraction, radius] of [[0, pitchRadius], [0.19, pitchRadius], [0.33, pitchRadius + toothHeight], [0.56, pitchRadius + toothHeight], [0.72, pitchRadius]]) {
      const angle = (tooth + fraction) * pitch;
      const x = radius * Math.cos(angle), y = radius * Math.sin(angle);
      if (tooth === 0 && fraction === 0) outline.moveTo(x, y);
      else outline.lineTo(x, y);
    }
  }
  outline.closePath();
  const bore = new THREE.Path();
  bore.absarc(0, 0, holeRadius, 0, Math.PI * 2, true);
  outline.holes.push(bore);
  const geometry = new THREE.ExtrudeGeometry(outline, {
    depth: thickness, bevelEnabled: true, bevelSegments: 1, bevelSize: 0.0008, bevelThickness: 0.0008,
  });
  geometry.translate(0, 0, -thickness / 2);
  geometry.rotateY(Math.PI / 2);
  return new THREE.Mesh(geometry, mat);
}

function createBoltRing(radius, count, length, headR, mat) {
  const group = new THREE.Group();
  const shaftGeo = new THREE.CylinderGeometry(headR * 0.52, headR * 0.52, length, 8);
  shaftGeo.rotateZ(Math.PI / 2);
  const headShape = new THREE.Shape();
  headShape.absarc(0, 0, headR, 0, Math.PI * 2, false);
  const socket = new THREE.Path();
  for (let i = 0; i < 6; i++) {
    const a = -i * Math.PI / 3;
    const y = Math.cos(a) * headR * 0.55, z = Math.sin(a) * headR * 0.55;
    if (i === 0) socket.moveTo(y, z);
    else socket.lineTo(y, z);
  }
  socket.closePath();
  headShape.holes.push(socket);
  const headGeo = new THREE.ExtrudeGeometry(headShape, { depth: headR, bevelEnabled: false, curveSegments: 8 });
  headGeo.translate(0, 0, -headR / 2);
  headGeo.rotateY(Math.PI / 2);

  const shafts = new THREE.InstancedMesh(shaftGeo, mat, count);
  const heads = new THREE.InstancedMesh(headGeo, mat, count);
  const dummy = new THREE.Object3D();

  for (let i = 0; i < count; i++) {
    const a = (i / count) * Math.PI * 2;
    const y = Math.cos(a) * radius;
    const z = Math.sin(a) * radius;
    dummy.position.set(0, y, z);
    dummy.rotation.set(0, 0, 0);
    dummy.updateMatrix();
    shafts.setMatrixAt(i, dummy.matrix);

    dummy.position.set(-length * 0.5 - headR * 0.5, y, z);
    dummy.updateMatrix();
    heads.setMatrixAt(i, dummy.matrix);
  }
  shafts.instanceMatrix.needsUpdate = true;
  heads.instanceMatrix.needsUpdate = true;
  group.add(shafts, heads);
  return group;
}

/**
 * Illustrative electric actuator cross-section mounted on the official G1 leg CAD.
 * Internal dimensions and assembly paths are authored for this visualisation.
 */
export function buildActuatorMacro(mats, options = {}) {
  const {
    side = 'right',
    scale = 0.20,
    strokeScale = 1.65,
  } = options;
  const isLeft = side === 'left';
  const sideSign = isLeft ? -1 : 1;
  const root = new THREE.Group();
  const layers = [];
  const anchors = {};
  const details = [];

  // Secondary service cuts within each main axial assembly.
  function slide(mesh, dx, dy = 0, dz = 0) {
    details.push({ mesh, base: mesh.position.clone(), offset: new THREE.Vector3(dx, dy, dz), stage: layers.length });
    return mesh;
  }

  const addLayer = (key, restX, explodeX, buildFn) => {
    const g = new THREE.Group();
    g.name = key;
    g.position.x = restX;
    buildFn(g);
    const anchor = new THREE.Object3D();
    anchor.position.set(0, 0.15, 0);
    g.add(anchor);
    anchors[key] = anchor;
    root.add(g);
    layers.push({ key, group: g, restX, travel: explodeX - restX, phase: 0 });
    return g;
  };

  // 1. Rear Socket-Head Cap Screw Array (12 bolts)
  addLayer('bolts', -0.105, -0.78, (g) => {
    g.add(createBoltRing(0.172, 12, 0.046, 0.0105, mats.obsidianMatte));
  });

  // 2. Stepped Anodized Rear Housing Cup + Dual Green FOC Driver PCBs
  addLayer('housing', -0.072, -0.58, (g) => {
    g.add(createHollowRingMesh(0.052, 0.192, 0.058, mats.gunmetal, 48));
    const rearCap = createHollowRingMesh(0.046, 0.176, 0.026, mats.obsidianMatte, 44);
    rearCap.position.x = -0.036;
    g.add(slide(rearCap, -0.032));

    const clampRing = createHollowRingMesh(0.162, 0.184, 0.014, mats.gunmetal, 44);
    clampRing.position.x = 0.068;
    g.add(slide(clampRing, 0.065));

    // Annular Green FOC Driver PCB populated with MOSFETs & power inductors
    const pcbRing = createHollowRingMesh(0.062, 0.16, 0.01, mats.pcb, 40);
    pcbRing.position.x = 0.034;
    const electronics = new THREE.Group();
    electronics.add(pcbRing);
    g.add(slide(electronics, 0.037));

    const chipGeo = new RoundedBoxGeometry(0.012, 0.022, 0.022, 2, 0.003);
    const chips = new THREE.InstancedMesh(chipGeo, mats.obsidianMatte, 16);
    const dummy = new THREE.Object3D();
    for (let i = 0; i < 16; i++) {
      const a = (i / 16) * Math.PI * 2;
      dummy.position.set(0.044, Math.cos(a) * 0.118, Math.sin(a) * 0.118);
      dummy.rotation.set(a, 0, 0);
      dummy.updateMatrix();
      chips.setMatrixAt(i, dummy.matrix);
    }
    chips.instanceMatrix.needsUpdate = true;
    electronics.add(chips);
    const seal = new THREE.Mesh(new THREE.TorusGeometry(0.168, 0.0038, 8, 64), mats.obsidianMatte);
    seal.rotation.y = Math.PI / 2;
    seal.position.x = -0.018;
    g.add(slide(seal, -0.016));
  });

  // 3. 24-Pole Slotted Silicon-Steel Stator + High-Fill Copper Windings
  addLayer('stator', -0.04, -0.37, (g) => {
    g.add(createHollowRingMesh(0.112, 0.162, 0.046, mats.steel, 44));

    const coilGeo = new RoundedBoxGeometry(0.052, 0.02, 0.026, 3, 0.005);
    const coils = new THREE.InstancedMesh(coilGeo, mats.copper, 24);
    const turnGeometry = new THREE.TorusGeometry(1, 0.095, 5, 18);
    turnGeometry.rotateX(Math.PI / 2);
    turnGeometry.scale(0.026, 0.013, 0.014);
    const turnsPerTooth = 4;
    const turns = new THREE.InstancedMesh(turnGeometry, mats.copper, 24 * turnsPerTooth);
    const coilPack = new THREE.Group();
    coilPack.add(coils, turns);
    const toothGeo = new THREE.BoxGeometry(0.048, 0.007, 0.03);
    const teeth = new THREE.InstancedMesh(toothGeo, mats.steel, 24);
    const dummy = new THREE.Object3D();

    for (let i = 0; i < 24; i++) {
      const a = (i / 24) * Math.PI * 2;
      const r = 0.132;
      dummy.position.set(0, Math.cos(a) * r, Math.sin(a) * r);
      dummy.rotation.set(a, 0, 0);
      dummy.updateMatrix();
      coils.setMatrixAt(i, dummy.matrix);
      teeth.setMatrixAt(i, dummy.matrix);
      for (let turn = 0; turn < turnsPerTooth; turn++) {
        const turnR = r + (turn - 1.5) * 0.005;
        dummy.position.set(0, Math.cos(a) * turnR, Math.sin(a) * turnR);
        dummy.updateMatrix();
        turns.setMatrixAt(i * turnsPerTooth + turn, dummy.matrix);
      }
    }
    coils.instanceMatrix.needsUpdate = true;
    teeth.instanceMatrix.needsUpdate = true;
    g.add(slide(coilPack, -0.046), teeth);
  });

  // 4. Hollow Segmented NdFeB Inner PMSM Rotor
  addLayer('rotor', -0.012, -0.18, (g) => {
    const rotorSpinGroup = new THREE.Group();
    rotorSpinGroup.add(createHollowRingMesh(0.068, 0.104, 0.044, mats.steel, 40));
    const web = createHollowRingMesh(0.044, 0.072, 0.018, mats.gunmetal, 32);
    rotorSpinGroup.add(slide(web, -0.042));

    const magGeo = new THREE.BoxGeometry(0.042, 0.012, 0.008);
    const mags = new THREE.InstancedMesh(magGeo, mats.chrome, 28);
    const dummy = new THREE.Object3D();
    for (let i = 0; i < 28; i++) {
      const a = (i / 28) * Math.PI * 2;
      dummy.position.set(0, Math.cos(a) * 0.106, Math.sin(a) * 0.106);
      dummy.rotation.set(a, 0, 0);
      dummy.updateMatrix();
      mags.setMatrixAt(i, dummy.matrix);
    }
    mags.instanceMatrix.needsUpdate = true;
    rotorSpinGroup.add(slide(mags, 0.034));
    g.add(rotorSpinGroup);
  });

  // 5. Two-Stage Planetary Gear Reducer (Ring Gear + Sun + 5 Planets)


  addLayer('gear', 0.018, 0.03, (g) => {
    g.add(createHollowRingMesh(0.136, 0.168, 0.042, mats.steel, 44));
    const encPcb = createHollowRingMesh(0.102, 0.148, 0.007, mats.pcb, 36);
    encPcb.position.x = -0.025;
    const encoder = new THREE.Group();
    encoder.add(encPcb);
    const traces = new THREE.InstancedMesh(new THREE.BoxGeometry(0.0015, 0.018, 0.0035), mats.brass, 64);
    const tracePose = new THREE.Object3D();
    for (let i = 0; i < traces.count; i++) {
      const angle = i * Math.PI * 2 / traces.count;
      tracePose.position.set(-0.030, Math.cos(angle) * 0.131, Math.sin(angle) * 0.131);
      tracePose.rotation.x = angle;
      tracePose.updateMatrix();
      traces.setMatrixAt(i, tracePose.matrix);
    }
    encoder.add(traces);
    g.add(slide(encoder, -0.041));
    const carrierPlate = createHollowRingMesh(0.029, 0.117, 0.011, mats.brass, 32, [0.088, 0.014, 5]);
    carrierPlate.position.x = 0.027;
    const carrierFace = new THREE.Group();
    carrierFace.add(carrierPlate);
    g.add(slide(carrierFace, 0.046));


    const carrierGroup = new THREE.Group();
    const sunGear = createSpurGear(0.038, 15, 0.034, 0.01, mats.chrome, 0.02);
    carrierGroup.add(slide(sunGear, -0.019));

    for (let i = 0; i < 5; i++) {
      const a = (i / 5) * Math.PI * 2;
      const pg = createSpurGear(0.038, 16, 0.03, 0.009, mats.steel, 0.014);
      pg.position.set(0.006, Math.cos(a) * 0.088, Math.sin(a) * 0.088);
      carrierGroup.add(pg);

    }
    g.add(carrierGroup);
  });

  // 6. Industrial Crossed-Roller Bearing (Slotted Outer Flange + 24 Chrome Rollers)
  addLayer('bearing', 0.048, 0.25, (g) => {
    g.add(createHollowRingMesh(0.156, 0.194, 0.032, mats.steel, 48));
    g.add(slide(createHollowRingMesh(0.112, 0.138, 0.028, mats.gunmetal, 40), 0.049));

    const bearingCage = new THREE.Group();
    const rollerGeo = new THREE.CylinderGeometry(0.011, 0.011, 0.02, 14);
    const rollers = new THREE.InstancedMesh(rollerGeo, mats.chrome, 24);
    const dummy = new THREE.Object3D();
    for (let i = 0; i < 24; i++) {
      const a = (i / 24) * Math.PI * 2;
      dummy.position.set(0, Math.cos(a) * 0.147, Math.sin(a) * 0.147);
      // Crossed rollers alternate +/- 45 degrees!
      dummy.rotation.set(a, 0, i % 2 === 0 ? Math.PI / 4 : -Math.PI / 4);
      dummy.updateMatrix();
      rollers.setMatrixAt(i, dummy.matrix);
    }
    rollers.instanceMatrix.needsUpdate = true;
    bearingCage.add(rollers);
    g.add(slide(bearingCage, 0.023));
  });

  // 7. Dual Absolute Encoder Ring + Anodized Output Flange + Locking Bolts
  addLayer('flange', 0.082, 0.47, (g) => {
    const innerSleeve = createHollowRingMesh(0.095, 0.132, 0.034, mats.steel, 36);
    innerSleeve.position.x = -0.042;
    g.add(slide(innerSleeve, -0.03));

    const waveRing = createHollowRingMesh(0.126, 0.146, 0.008, mats.brass, 36);
    waveRing.position.x = -0.016;
    g.add(slide(waveRing, -0.012));

    const outFlange = createHollowRingMesh(0.082, 0.184, 0.042, mats.gunmetal, 36, [0.162, 0.006, 12]);
    outFlange.position.x = 0.026;
    g.add(outFlange);

    const frontBolts = createBoltRing(0.162, 12, 0.032, 0.009, mats.chrome);
    frontBolts.position.x = 0.072;
    frontBolts.rotation.y = Math.PI;
    g.add(slide(frontBolts, 0.042));
  });

  // Fixed reference at the bore, expressed in the original right knee's URDF frame.
  addLayer('leg', 0.15, 0.72, () => {});
  anchors.leg.position.set(0, 0, 0);
  attachWireframeOverlay(root, mats.simWireMat, null);
  root.quaternion.setFromRotationMatrix(
    isLeft
      ? new THREE.Matrix4().makeBasis(new THREE.Vector3(0, -1, 0), new THREE.Vector3(0, 0, 1), new THREE.Vector3(-1, 0, 0))
      : new THREE.Matrix4().makeBasis(new THREE.Vector3(0, 1, 0), new THREE.Vector3(0, 0, 1), new THREE.Vector3(1, 0, 0))
  );
  root.scale.setScalar(scale);
  root.position.y = isLeft ? 0.013 : -0.013;
  root.visible = false;

  // The dashed centreline spans only the open extraction path.
  const guideGeometry = new THREE.BufferGeometry().setFromPoints([
    new THREE.Vector3(-1, 0, 0), new THREE.Vector3(0, 0, 0),
  ]);
  const guide = new THREE.Line(guideGeometry, new THREE.LineDashedMaterial({
    color: 0x78b3c6, transparent: true, opacity: 0.48, depthWrite: false,
    dashSize: 0.018, gapSize: 0.014,
  }));
  guide.computeLineDistances();
  guide.position.x = layers.at(-1).restX;
  root.add(guide);

  let cap;
  let restCapY;
  function mount(knee) {
    knee.add(root);
    cap = knee.getObjectByName(`${side}_knee_link__cap__obsidian`);
    restCapY = cap?.position.y ?? 0;
  }

  function update(amount) {
    // Each layer clears its outer neighbour before the next one starts.
    // Subtract the seat travel so the shaft datum never drifts.
    const datum = layers.at(-1);
    for (let i = 0; i < layers.length - 1; i++) {
      const layer = layers[i];
      layer.phase = THREE.MathUtils.smoothstep(amount * (layers.length - 1) - i, 0, 1);
      layer.group.position.x = layer.restX + strokeScale * (layer.travel - datum.travel) * layer.phase;
    }
    guide.visible = amount > 0.015;
    guide.scale.x = datum.restX - layers[0].group.position.x;
    guide.material.scale = guide.scale.x;
    for (const detail of details) {
      detail.mesh.position.copy(detail.base).addScaledVector(detail.offset,
        THREE.MathUtils.smoothstep(layers[detail.stage].phase, 0.6, 1));
    }
    // The CAD cover is seated between the fasteners and housing. Move it
    // with its housing along the same transverse axis, preserving the stack.
    if (cap) cap.position.y = restCapY + sideSign * root.scale.x * (layers[1].group.position.x - layers[1].restX);
  }

  return { root, anchors, mount, update };
}
