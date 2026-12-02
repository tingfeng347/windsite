import * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';

/**
 * Generates subtle procedural brushed-metal, carbon-weave, PCB, and tactile textures
 * so every 3D CAD part reads cleanly under studio PBR reflections.
 */
function makeBrushedMetalTexture() {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#808080';
  ctx.fillRect(0, 0, size, size);
  for (let y = 0; y < size; y++) {
    const v = 114 + Math.floor(Math.sin(y * 1.7) * 10 + ((y * 37) % 19));
    ctx.fillStyle = `rgb(${v},${v},${v})`;
    ctx.fillRect(0, y, size, 1);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(2, 2);
  return tex;
}

function makeCarbonWeaveTexture() {
  const size = 128;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#181c24';
  ctx.fillRect(0, 0, size, size);
  const cell = 8;
  for (let y = 0; y < size; y += cell) {
    for (let x = 0; x < size; x += cell) {
      const diag = ((x + y) / cell) % 2 === 0;
      ctx.fillStyle = diag ? '#252b36' : '#12161d';
      ctx.fillRect(x, y, cell - 1, cell - 1);
    }
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(4, 4);
  return tex;
}

function makeCopperCoilTexture() {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  for (let y = 0; y < size; y++) {
    const phase = (y % 8) / 8;
    const shade = Math.sin(phase * Math.PI);
    const r = Math.floor(175 + shade * 68);
    const g = Math.floor(78 + shade * 55);
    const b = Math.floor(28 + shade * 24);
    ctx.fillStyle = `rgb(${r},${g},${b})`;
    ctx.fillRect(0, y, size, 1);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(1, 3);
  return tex;
}

function makePcbTexture() {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#124c30';
  ctx.fillRect(0, 0, size, size);

  ctx.strokeStyle = '#1f7a4d';
  ctx.lineWidth = 2;
  for (let i = 16; i < size; i += 24) {
    ctx.beginPath();
    ctx.moveTo(i, 0);
    ctx.lineTo(i, size);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(0, i);
    ctx.lineTo(size, i);
    ctx.stroke();
  }

  ctx.fillStyle = '#d4aa48';
  for (let a = 0; a < 18; a++) {
    const ang = (a / 18) * Math.PI * 2;
    const x = 128 + Math.cos(ang) * 92;
    const y = 128 + Math.sin(ang) * 92;
    ctx.beginPath();
    ctx.arc(x, y, 5, 0, Math.PI * 2);
    ctx.fill();
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function makeTactileBumpTexture() {
  const size = 128;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#303030';
  ctx.fillRect(0, 0, size, size);
  ctx.fillStyle = '#e5e5e5';
  for (let y = 4; y < size; y += 8) {
    for (let x = 4; x < size; x += 8) {
      ctx.beginPath();
      ctx.arc(x, y, 2.1, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(3, 3);
  return tex;
}

function makeUnitreeLogoTexture() {
  const width = 2048;
  const height = 512;
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  ctx.clearRect(0, 0, width, height);

  // Draw crisp vector UNITREE wordmark (7 geometric glyphs, forward italic slant)
  const scaleX = 2.42;
  const scaleY = 3.1;
  const rawW = 750;
  const rawH = 100;
  const skew = -0.18;
  const totalW = rawW * scaleX + Math.abs(skew) * rawH * scaleY;
  const startX = (width - totalW) * 0.5 + Math.abs(skew) * rawH * scaleY * 0.6;
  const startY = (height - rawH * scaleY) * 0.5;

  ctx.save();
  ctx.translate(startX, startY);
  ctx.transform(scaleX, 0, skew * scaleX, scaleY, 0, 0);
  ctx.fillStyle = '#111620';
  ctx.strokeStyle = '#111620';

  const t = 18;
  const gap = 26;
  let x = 0;

  // U
  ctx.save();
  ctx.translate(x, 0);
  ctx.lineWidth = t;
  ctx.lineCap = 'butt';
  ctx.lineJoin = 'round';
  ctx.beginPath();
  ctx.moveTo(9, 0);
  ctx.lineTo(9, 68);
  ctx.quadraticCurveTo(9, 91, 32, 91);
  ctx.lineTo(64, 91);
  ctx.quadraticCurveTo(87, 91, 87, 68);
  ctx.lineTo(87, 0);
  ctx.stroke();
  ctx.restore();
  x += 96 + gap;

  // N
  ctx.save();
  ctx.translate(x, 0);
  ctx.fillRect(0, 0, t, 100);
  ctx.fillRect(76, 0, t, 100);
  ctx.beginPath();
  ctx.moveTo(0, 0);
  ctx.lineTo(20, 0);
  ctx.lineTo(94, 100);
  ctx.lineTo(74, 100);
  ctx.closePath();
  ctx.fill();
  ctx.restore();
  x += 94 + gap;

  // I
  ctx.fillRect(x, 0, 20, 100);
  x += 20 + gap;

  // T
  ctx.save();
  ctx.translate(x, 0);
  ctx.fillRect(0, 0, 94, t);
  ctx.fillRect(38, 0, t, 100);
  ctx.restore();
  x += 94 + gap;

  // R
  ctx.save();
  ctx.translate(x, 0);
  ctx.fillRect(0, 0, t, 100);
  ctx.lineWidth = t;
  ctx.lineCap = 'butt';
  ctx.lineJoin = 'round';
  ctx.beginPath();
  ctx.moveTo(9, 9);
  ctx.lineTo(62, 9);
  ctx.arc(62, 31, 22, -Math.PI * 0.5, Math.PI * 0.5, false);
  ctx.lineTo(9, 53);
  ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(48, 53);
  ctx.lineTo(68, 53);
  ctx.lineTo(94, 100);
  ctx.lineTo(72, 100);
  ctx.closePath();
  ctx.fill();
  ctx.restore();
  x += 94 + gap;

  // E, E
  for (let i = 0; i < 2; i++) {
    ctx.save();
    ctx.translate(x, 0);
    ctx.fillRect(0, 0, t, 100);
    ctx.fillRect(0, 0, 88, t);
    ctx.fillRect(0, 41, 76, 17);
    ctx.fillRect(0, 82, 88, t);
    ctx.restore();
    x += 88 + gap;
  }

  ctx.restore();

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  tex.wrapS = THREE.ClampToEdgeWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.needsUpdate = true;
  return tex;
}

export function setupStudioEnvironment(renderer, scene) {
  const pmrem = new THREE.PMREMGenerator(renderer);
  const envTex = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
  scene.environment = envTex;
  scene.environmentIntensity = 0.85;
  pmrem.dispose();
}

export function createCadMaterials() {
  const brushedMap = makeBrushedMetalTexture();
  const carbonMap = makeCarbonWeaveTexture();
  const copperMap = makeCopperCoilTexture();
  const pcbMap = makePcbTexture();
  const tactileBump = makeTactileBumpTexture();
  const unitreeLogoMap = makeUnitreeLogoTexture();

  // Sim-to-Real real-time 3D clipping planes (solid on right of splitX, wireframe on left)
  const solidClipPlane = new THREE.Plane(new THREE.Vector3(1, 0, 0), 100);
  const simClipPlane = new THREE.Plane(new THREE.Vector3(-1, 0, 0), -100);

  const trackedSolidMats = [];
  const regSolid = (mat) => {
    mat.clippingPlanes = [solidClipPlane];
    mat.clipShadows = true;
    trackedSolidMats.push(mat);
    return mat;
  };

  // Unitree G1 / Go2 Pearl-Silver Anodized Shell
  const pearlAlloy = regSolid(
    new THREE.MeshPhysicalMaterial({
      color: 0xe6ecf2,
      metalness: 0.34,
      roughness: 0.25,
      roughnessMap: brushedMap,
      clearcoat: 0.32,
      clearcoatRoughness: 0.2,
    })
  );

  // Satin Titanium Silver (B2 industrial armor & G1 battery shell)
  const satinGrey = regSolid(
    new THREE.MeshStandardMaterial({
      color: 0x9aa4b2,
      metalness: 0.58,
      roughness: 0.31,
      roughnessMap: brushedMap,
    })
  );

  // Dark Anodized Gunmetal (G1 pelvis, actuator cup, B2 chassis)
  const gunmetal = regSolid(
    new THREE.MeshStandardMaterial({
      color: 0x202630,
      metalness: 0.78,
      roughness: 0.32,
      roughnessMap: brushedMap,
    })
  );

  // Matte Obsidian Polymer / Rubberized Shoes & Hand Shells
  const obsidianMatte = regSolid(
    new THREE.MeshStandardMaterial({
      color: 0x15181e,
      metalness: 0.18,
      roughness: 0.62,
    })
  );

  // Dark Carbon Fiber Weave
  const carbon = regSolid(
    new THREE.MeshStandardMaterial({
      map: carbonMap,
      bumpMap: carbonMap,
      bumpScale: 0.008,
      metalness: 0.35,
      roughness: 0.38,
    })
  );

  // Polished Chrome Steel (Bearing rollers, parallel ankle pushrods, flange bolts)
  const chrome = regSolid(
    new THREE.MeshStandardMaterial({
      color: 0xedf2f8,
      metalness: 0.96,
      roughness: 0.09,
    })
  );

  // Laminated Silicon Steel (Stator core, planetary gears, output flange)
  const steel = regSolid(
    new THREE.MeshStandardMaterial({
      color: 0x768293,
      metalness: 0.88,
      roughness: 0.24,
      roughnessMap: brushedMap,
    })
  );

  // Enameled Copper Windings & Knee VC Vapor Chamber
  const copper = regSolid(
    new THREE.MeshStandardMaterial({
      map: copperMap,
      bumpMap: copperMap,
      bumpScale: 0.012,
      color: 0xe68449,
      metalness: 0.9,
      roughness: 0.22,
    })
  );

  // Brass / NdFeB Rotor Carrier Accent
  const brass = regSolid(
    new THREE.MeshStandardMaterial({
      color: 0xc29b4e,
      metalness: 0.88,
      roughness: 0.26,
    })
  );

  // Green FR4 FOC PCB Board
  const pcb = regSolid(
    new THREE.MeshStandardMaterial({
      map: pcbMap,
      metalness: 0.25,
      roughness: 0.42,
    })
  );

  // Tactile Silicone Sensor Pad (Dex3-1)
  const tactilePad = regSolid(
    new THREE.MeshStandardMaterial({
      color: 0x1c212b,
      bumpMap: tactileBump,
      bumpScale: 0.018,
      metalness: 0.1,
      roughness: 0.56,
    })
  );

  // Glossy Dark Face Visor Glass
  const visorGlass = regSolid(
    new THREE.MeshPhysicalMaterial({
      color: 0x162235,
      emissive: 0x071324,
      emissiveIntensity: 0.45,
      metalness: 0.42,
      roughness: 0.12,
      clearcoat: 1.0,
      clearcoatRoughness: 0.06,
      side: THREE.DoubleSide,
    })
  );

  // Crisp Curved Chest/Rear UNITREE Wordmark Decal (respects Sim-to-Real clipping plane)
  const unitreeLogo = regSolid(
    new THREE.MeshPhysicalMaterial({
      color: 0xffffff,
      map: unitreeLogoMap,
      transparent: true,
      depthWrite: false,
      metalness: 0.24,
      roughness: 0.32,
      clearcoat: 0.38,
      clearcoatRoughness: 0.16,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -2,
    })
  );

  // Signature Unitree Cyan Emissive Visor Trim & LiDAR Beacon
  const cyanGlow = new THREE.MeshStandardMaterial({
    color: 0x38bdf8,
    emissive: 0x22b8ff,
    emissiveIntensity: 2.2,
    roughness: 0.2,
    metalness: 0.1,
  });

  // Stator Copper-Orange Telemetry Accent
  const orangeGlow = new THREE.MeshStandardMaterial({
    color: 0xff6b2b,
    emissive: 0xff6b2b,
    emissiveIntensity: 1.7,
    roughness: 0.25,
    metalness: 0.1,
  });

  // Basalt Rock Material for Go2 Terrain
  const basaltRock = new THREE.MeshStandardMaterial({
    color: 0x1c2128,
    metalness: 0.08,
    roughness: 0.88,
    flatShading: true,
  });

  // Simulation Wireframe Material (for X-Ray & left half of Sim-to-Real 3D split)
  const simWireMat = new THREE.MeshBasicMaterial({
    color: 0x38bdf8,
    wireframe: true,
    transparent: true,
    opacity: 0.0,
    depthWrite: false,
  });

  const simSplitWireMat = new THREE.MeshBasicMaterial({
    color: 0x38bdf8,
    wireframe: true,
    transparent: true,
    opacity: 0.52,
    depthWrite: false,
    clippingPlanes: [simClipPlane],
  });

  return {
    pearlAlloy,
    satinGrey,
    gunmetal,
    obsidianMatte,
    carbon,
    chrome,
    steel,
    copper,
    brass,
    pcb,
    tactilePad,
    visorGlass,
    unitreeLogo,
    cyanGlow,
    orangeGlow,
    basaltRock,
    simWireMat,
    simSplitWireMat,
    solidClipPlane,
    simClipPlane,
    trackedSolidMats,
  };
}

/**
 * Adds a matching wireframe overlay shell onto every Mesh inside `root`
 * so X-Ray mode and the 3D Sim-to-Real split curtain reveal real CAD topology.
 */
export function attachWireframeOverlay(root, simWireMat, simSplitWireMat) {
  const meshes = [];
  root.traverse((obj) => {
    if (obj.isMesh && !obj.userData.noWire) meshes.push(obj);
  });

  meshes.forEach((m) => {
    function addWire(material, scale) {
      const wire = m.isInstancedMesh
        ? new THREE.InstancedMesh(m.geometry, material, m.count)
        : new THREE.Mesh(m.geometry, material);
      if (m.isInstancedMesh) wire.instanceMatrix = m.instanceMatrix;
      wire.userData.noWire = true;
      wire.scale.setScalar(scale);
      m.add(wire);
    }
    addWire(simWireMat, 1.003);
    if (simSplitWireMat) addWire(simSplitWireMat, 1.004);
  });
}
