import * as THREE from 'three';
import './embodied.css';
import { SCROLL_ACTS, EXPLODE_CALLOUTS, UNITREE_SPECS } from './data.js';
import { setupStudioEnvironment, createCadMaterials } from './materials.js';
import { createFloorMaterial } from './shaders.js';
import { buildUnitreeG1 } from './models/g1Model.js';
import { buildActuatorMacro } from './models/actuatorModel.js';
import { buildDex3Hand } from './models/dex3HandModel.js';
import { buildQuadrupedStage } from './models/quadrupedModels.js';
import { evaluateScrollState, clamp01, smoothstep, lerp } from './timeline.js';

const $ = (id) => document.getElementById(id);

const canvas = $('em-stage');
const actPill = $('act-pill');
const storyStage = $('story-stage');
const storyPanel = $('story-panel');
const actHeadline = $('act-headline');
const actSubhead = $('act-subhead');
const actMetrics = $('act-metrics');
const dossierActions = $('dossier-actions');
const vernierRail = $('vernier-rail');
const vernierReadout = $('vernier-readout');
const scrollCue = $('scroll-cue');
const calloutsSvg = $('callouts-svg');
const calloutsLayer = $('callouts-layer');

const btnCruise = $('btn-cruise');
const btnXray = $('btn-xray');
const btnExplodeLock = $('btn-explode-lock');
const explodeDrawer = $('explode-drawer');
const sliderExplode = $('slider-explode');
const explodeVal = $('explode-val');
const btnSpecs = $('btn-specs');
const btnOpenSpecs = $('btn-open-specs');
const dossierModal = $('dossier-modal');
const btnDossierClose = $('btn-dossier-close');
const specTbody = $('spec-tbody');
const btnReplay = $('btn-replay');

// --- Populate Verified Spec Dossier Table ---
specTbody.innerHTML = UNITREE_SPECS.map(
  (row) => `
  <tr>
    <td><strong>${row.model}</strong></td>
    <td>${row.category}</td>
    <td class="mono">${row.heightWeight}</td>
    <td class="mono">${row.dof}</td>
    <td class="mono">${row.torque}</td>
    <td>${row.sensors}</td>
    <td><a href="https://${row.source}" target="_blank" rel="noopener noreferrer">${row.source} ↗</a></td>
  </tr>
`
).join('');

// --- Build Vernier Caliper Scroll Ticks ---
const vernierButtons = SCROLL_ACTS.map((act, idx) => {
  const btn = document.createElement('button');
  btn.type = 'button';
  btn.className = 'vernier-step';
  btn.setAttribute('aria-label', act.code + ' · ' + act.name);
  btn.innerHTML = `<span class="vernier-lbl">${act.code} · ${act.name}</span><span class="vernier-tick"></span>`;
  const midP =
    idx === 0
      ? 0
      : idx === SCROLL_ACTS.length - 1
        ? 1
        : (act.range[0] + act.range[1]) * 0.5;
  btn.addEventListener('click', () => {
    goToProgress(midP, reducedMotion ? 'auto' : 'smooth');
  });
  vernierRail.appendChild(btn);
  return btn;
});

// Reserve four times the normal scroll distance for the mechanical teardown.
const teardownAct = SCROLL_ACTS.find(act => act.id === 'explode');
const [teardownStart, teardownEnd] = teardownAct.range;
const teardownStretch = 4;
const extraTravel = (teardownEnd - teardownStart) * (teardownStretch - 1);
const totalTravel = 1 + extraTravel;
$('scroll-track').style.height = (100 + 720 * totalTravel) + 'vh';

function goToProgress(progress, behavior = 'auto') {
  stopCruise();
  window.scrollTo({ top: (progress + (teardownStretch - 1) * Math.max(0, Math.min(progress, teardownEnd) - teardownStart)) / totalTravel * (document.documentElement.scrollHeight - innerHeight), behavior });
}

// --- Build 3D Callout Pins for 8 CAD Actuator Layers ---
const calloutRefs = EXPLODE_CALLOUTS.map((c) => {
  const ns = 'http://www.w3.org/2000/svg';
  const line = document.createElementNS(ns, 'polyline');
  line.setAttribute('fill', 'none');
  line.setAttribute('stroke', c.side === 'left' ? '#ff6b2b' : '#38bdf8');
  line.setAttribute('stroke-width', '1.25');
  line.setAttribute('stroke-opacity', '0.84');
  calloutsSvg.appendChild(line);

  const dot = document.createElementNS(ns, 'circle');
  dot.setAttribute('r', '3.5');
  dot.setAttribute('fill', c.side === 'left' ? '#ff6b2b' : '#38bdf8');
  calloutsSvg.appendChild(dot);

  const pin = document.createElement('div');
  pin.className = `callout-pin ${c.side === 'left' ? 'is-left' : ''}`;
  pin.innerHTML = `<div class="callout-title">${c.title}</div><div class="callout-spec">${c.spec}</div>`;
  calloutsLayer.appendChild(pin);

  return { spec: c, line, dot, pin };
});

// --- Three.js Renderer, Studio Environment & Scene (Zero Particles) ---
const renderer = new THREE.WebGLRenderer({
  canvas,
  antialias: true,
  powerPreference: 'high-performance',
});
renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.08;
renderer.localClippingEnabled = true;

const scene = new THREE.Scene();
scene.background = new THREE.Color(0x06080b);
scene.fog = new THREE.FogExp2(0x06080b, 0.09);

setupStudioEnvironment(renderer, scene);

const camera = new THREE.PerspectiveCamera(34, window.innerWidth / window.innerHeight, 0.05, 40);

// Precision Studio Lighting Rig
scene.add(new THREE.HemisphereLight(0xdbeafe, 0x0b1018, 0.45));

const keyLight = new THREE.DirectionalLight(0xf8fafc, 1.9);
keyLight.position.set(2.8, 4.6, 3.4);
scene.add(keyLight);

const rimCyan = new THREE.DirectionalLight(0x38bdf8, 1.45);
rimCyan.position.set(-3.2, 2.2, -2.5);
scene.add(rimCyan);

const rimCopper = new THREE.DirectionalLight(0xff6b2b, 0.95);
rimCopper.position.set(2.4, 1.1, -2.8);
scene.add(rimCopper);

// Clean Precision Floor Grid
const floorMat = createFloorMaterial();
const floorMesh = new THREE.Mesh(new THREE.PlaneGeometry(20, 20), floorMat);
floorMesh.rotation.x = -Math.PI / 2;
floorMesh.position.y = 0;
scene.add(floorMesh);

// Ground Contact Halo Ring (replaces fake shadow blob cleanly)
const haloGeo = new THREE.RingGeometry(0.24, 0.42, 48);
haloGeo.rotateX(-Math.PI / 2);
const haloMat = new THREE.MeshBasicMaterial({
  color: 0x38bdf8,
  transparent: true,
  opacity: 0.14,
  side: THREE.DoubleSide,
  depthWrite: false,
});
const contactRing = new THREE.Mesh(haloGeo, haloMat);
contactRing.position.y = 0.002;
scene.add(contactRing);

// Sim-to-Real Vertical Laser Slice Plane (Act 05)
const sliceBeamMat = new THREE.MeshBasicMaterial({
  color: 0x38bdf8,
  transparent: true,
  opacity: 0.0,
  side: THREE.DoubleSide,
  depthWrite: false,
  blending: THREE.AdditiveBlending,
});
const sliceBeam = new THREE.Mesh(new THREE.PlaneGeometry(1.1, 1.65), sliceBeamMat);
sliceBeam.rotation.y = Math.PI / 2;
sliceBeam.position.set(0, 0.78, 0);
scene.add(sliceBeam);

// --- Construct All Real 3D CAD Unitree Models ---
const mats = createCadMaterials();

const g1 = buildUnitreeG1(mats);
scene.add(g1.root);

const rightActuator = buildActuatorMacro(mats, { side: 'right', scale: 0.175, strokeScale: 0.92 });
const leftActuator = buildActuatorMacro(mats, { side: 'left', scale: 0.175, strokeScale: 0.92 });
const kneeReady = g1.ready.then((rig) => {
  rightActuator.mount(rig.linkGroups.right_knee_link);
  leftActuator.mount(rig.linkGroups.left_knee_link);
});

const dex3 = buildDex3Hand(mats);
dex3.root.position.set(-0.2, 0.64, 0.05);
dex3.root.scale.setScalar(1.35);
scene.add(dex3.root);

const quadruped = buildQuadrupedStage(mats);
const unitreeGroup = new THREE.Group();
unitreeGroup.add(g1.root, dex3.root, quadruped.root, contactRing, sliceBeam);
scene.add(unitreeGroup);

let modelsReady = false;
actPill.textContent = '载入宇树官方 CAD 网格...';
Promise.all([kneeReady, dex3.ready, quadruped.ready])
  .then(() => {
    modelsReady = true;
    currentActIdx = -1;
  })
  .catch((err) => {
    console.error('Failed to load Unitree CAD GLB assets:', err);
    modelsReady = true;
    currentActIdx = -1;
  });

// --- Interactive Controls & Pointer / Drag Orbit ---
let targetP = 0;
let smoothP = 0;
let prevSmoothP = 0;

let autoCruise = false;
let xrayOn = false;
let explodeLock = false;
let manualExplode = 0;
let displayedDial = 0;
sliderExplode.disabled = true;

const pointer = { x: 0, y: 0, targetX: 0, targetY: 0 };
const dragOrbit = {
  dragging: false,
  startX: 0,
  startY: 0,
  yaw: 0,
  pitch: 0,
  targetYaw: 0,
  targetPitch: 0,
};

function getScrollP() {
  const maxScroll = Math.max(1, document.documentElement.scrollHeight - window.innerHeight);
  const travel = clamp01(window.scrollY / maxScroll) * totalTravel;
  if (travel <= teardownStart) return travel;
  if (travel >= teardownEnd + extraTravel) return travel - extraTravel;
  return teardownStart + (travel - teardownStart) / teardownStretch;
}

function stopCruise() {
  autoCruise = false;
  btnCruise.classList.remove('is-active');
  btnCruise.textContent = '▶ 巡航';
}

function toggleCruise() {
  autoCruise = !autoCruise;
  btnCruise.classList.toggle('is-active', autoCruise);
  btnCruise.textContent = autoCruise ? '❚❚ 巡航中' : '▶ 巡航';
  if (autoCruise && getScrollP() >= 0.995) {
    window.scrollTo({ top: 0, behavior: 'auto' });
  }
}

function toggleXray() {
  xrayOn = !xrayOn;
  btnXray.classList.toggle('is-active', xrayOn);
}

function toggleExplodeLock() {
  explodeLock = !explodeLock;
  btnExplodeLock.classList.toggle('is-active', explodeLock);
  btnExplodeLock.setAttribute('aria-pressed', String(explodeLock));
  explodeDrawer.classList.toggle('is-open', explodeLock);
  explodeDrawer.setAttribute('aria-hidden', String(!explodeLock));
  sliderExplode.disabled = !explodeLock;
  if (explodeLock) {
    stopCruise();
    const inspectionIndex = SCROLL_ACTS.findIndex((act) => act.id === 'explode');
    const inInspection = currentActIdx === inspectionIndex;
    manualExplode = inInspection ? displayedDial : 0.5;
    sliderExplode.value = manualExplode.toFixed(2);
    explodeVal.textContent = `${Math.round(manualExplode * 100)}%`;
    if (!inInspection) vernierButtons[inspectionIndex].click();
  }
}

function openDossier() {
  dossierModal.classList.add('is-open');
  dossierModal.setAttribute('aria-hidden', 'false');
}

function closeDossier() {
  dossierModal.classList.remove('is-open');
  dossierModal.setAttribute('aria-hidden', 'true');
}

btnCruise.addEventListener('click', toggleCruise);
btnXray.addEventListener('click', toggleXray);
btnExplodeLock.addEventListener('click', toggleExplodeLock);
sliderExplode.addEventListener('input', (e) => {
  manualExplode = Number(e.target.value);
  explodeVal.textContent = `${Math.round(manualExplode * 100)}%`;
});

btnSpecs.addEventListener('click', openDossier);
btnOpenSpecs.addEventListener('click', openDossier);
btnDossierClose.addEventListener('click', closeDossier);
dossierModal.addEventListener('click', (e) => {
  if (e.target === dossierModal) closeDossier();
});

btnReplay.addEventListener('click', () => {
  stopCruise();
  window.scrollTo({ top: 0, behavior: 'smooth' });
});

window.addEventListener('wheel', () => { if (autoCruise) stopCruise(); }, { passive: true });
window.addEventListener('touchstart', () => { if (autoCruise) stopCruise(); }, { passive: true });

window.addEventListener('pointermove', (e) => {
  const nx = (e.clientX / window.innerWidth) * 2 - 1;
  const ny = (e.clientY / window.innerHeight) * 2 - 1;
  pointer.targetX = nx;
  pointer.targetY = -ny;

  if (dragOrbit.dragging) {
    const dx = e.clientX - dragOrbit.startX;
    const dy = e.clientY - dragOrbit.startY;
    dragOrbit.targetYaw = Math.max(-1.6, Math.min(1.6, dx * 0.0055));
    dragOrbit.targetPitch = Math.max(-0.42, Math.min(0.45, dy * 0.0035));
  }
});

canvas.addEventListener('pointerdown', (e) => {
  dragOrbit.dragging = true;
  dragOrbit.startX = e.clientX;
  dragOrbit.startY = e.clientY;
});

window.addEventListener('pointerup', () => {
  dragOrbit.dragging = false;
});

window.addEventListener('keydown', (e) => {
  if (e.key === 'Escape') closeDossier();
  if (e.target.tagName === 'INPUT') return;
  if (e.key === 'p' || e.key === 'P') toggleCruise();
  if (e.key === 'x' || e.key === 'X') toggleXray();
  if (e.key === 'e' || e.key === 'E') toggleExplodeLock();
  if (e.key === 'd' || e.key === 'D') {
    if (dossierModal.classList.contains('is-open')) closeDossier();
    else openDossier();
  }
});

window.addEventListener('resize', () => {
  camera.aspect = window.innerWidth / window.innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(window.innerWidth, window.innerHeight);
});

// --- Story Overlay Sync ---
let currentActIdx = -1;
let inspectionPart = null;

function updateStoryOverlay(p, scrollVel, partTitle) {
  vernierReadout.textContent = `p = ${p.toFixed(3)}`;
  scrollCue.classList.toggle('is-hidden', p > 0.03);

  let activeIdx = SCROLL_ACTS.length - 1;
  for (let i = 0; i < SCROLL_ACTS.length; i++) {
    const [a, b] = SCROLL_ACTS[i].range;
    if (p >= a && p <= b) {
      activeIdx = i;
      break;
    }
  }

  const act = SCROLL_ACTS[activeIdx];
  if (activeIdx !== currentActIdx) {
    currentActIdx = activeIdx;
    if (modelsReady) {
      actPill.textContent = `${act.code} / ${String(SCROLL_ACTS.length).padStart(2, '0')} · ${act.name}`;
    }
    storyStage.className = `story-stage align-${act.align}`;
    actHeadline.textContent = act.headline;
    actSubhead.textContent = act.subhead;
    actMetrics.innerHTML = act.metrics
      .map(
        (m) => `
      <div class="metric-item">
        <span class="metric-val">${m.value}</span>
        <span class="metric-lbl">${m.label}</span>
      </div>`
      )
      .join('');
    inspectionPart = act.id === 'explode' || act.stages ? actMetrics.lastElementChild : null;
    if (inspectionPart) inspectionPart.querySelector('.metric-lbl').textContent = '当前拆解部位';
    dossierActions.hidden = activeIdx !== SCROLL_ACTS.length - 1;
    vernierButtons.forEach((btn, idx) => btn.classList.toggle('is-active', idx === activeIdx));
  }
  if (act.stages) partTitle = act.stages.findLast(([start]) => displayedDial >= start)[1];
  if (inspectionPart && inspectionPart.firstElementChild.textContent !== partTitle) {
    inspectionPart.firstElementChild.textContent = partTitle;
  }

  const [a, b] = act.range;
  const localT = clamp01((p - a) / Math.max(0.001, b - a));
  const parallaxY = (0.5 - localT) * 16 - Math.max(-14, Math.min(14, scrollVel * 18));
  const edgeFade =
    activeIdx === 0
      ? 1 - smoothstep(0.86, 1.0, localT) * 0.18
      : activeIdx === SCROLL_ACTS.length - 1
        ? smoothstep(0.0, 0.14, localT) * 0.15 + 0.85
        : smoothstep(0.0, 0.1, localT) * (1 - smoothstep(0.88, 1.0, localT)) * 0.15 + 0.85;

  storyPanel.style.transform = `translate3d(0, ${parallaxY.toFixed(1)}px, 0)`;
  storyPanel.style.opacity = edgeFade.toFixed(3);
}

// --- 3D-to-2D Projected Exploded Actuator Callouts ---
const projVec = new THREE.Vector3();

// Switch the leader once the incoming layer starts to clear its neighbour.

let selectedCallout = null;

function updateCallouts(state) {
  const dial = state.dial ?? 0;
  let current = null;
  if (state.inspection > 0.72 && dial > 0.01 && g1.root.visible) {
    current = calloutRefs.find(({ spec }) => dial >= spec.range[0] && dial < spec.range[1]) ?? calloutRefs.at(-1);
  }
  if (current !== selectedCallout) {
    for (const entry of calloutRefs) {
      entry.line.style.display = entry === current ? '' : 'none';
      entry.dot.style.display = entry === current ? '' : 'none';
      entry.pin.hidden = entry !== current;
    }
    selectedCallout = current;
  }
  const anchor = current
    ? (current.spec.source === 'g1' ? g1.anchors[current.spec.key] : leftActuator.anchors[current.spec.key])
    : null;
  const visible = current !== null && !!anchor && window.innerWidth > 860;
  const alpha = visible ? String(state.inspection) : '0';
  calloutsSvg.style.opacity = alpha;
  calloutsLayer.style.opacity = alpha;
  if (!visible) return current?.spec.title ?? '整机待拆 · 全身组装态';

  anchor.getWorldPosition(projVec);
  projVec.project(camera);
  const width = window.innerWidth;
  const height = window.innerHeight;
  const x = (projVec.x + 1) * width / 2;
  const y = (1 - projVec.y) * height / 2;
  const toLeft = x > width * 0.78;
  const labelWidth = current.pin.offsetWidth;
  const labelHeight = current.pin.offsetHeight;
  const padX = current.spec.key === 'waist' ? 110 : 30;
  const left = Math.max(12, Math.min(width - labelWidth - 12,
    toLeft ? x - labelWidth - 28 : x + padX));
  const top = Math.max(84, Math.min(height - labelHeight - 28, y - labelHeight * 0.5));
  const tipX = toLeft ? left + labelWidth : left;
  const tipY = top + labelHeight * 0.5;
  current.line.setAttribute('points', `${x},${y} ${tipX + (toLeft ? 15 : -15)},${tipY} ${tipX},${tipY}`);
  current.dot.setAttribute('cx', x);
  current.dot.setAttribute('cy', y);
  current.pin.style.transform = `translate3d(${left}px, ${top}px, 0)`;
  return current.spec.title;
}

// --- Main Render Loop ---
const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
let lastTime = performance.now();

function animate(now) {
  requestAnimationFrame(animate);
  const dt = Math.min(0.05, (now - lastTime) / 1000);
  lastTime = now;
  const elapsed = now * 0.001;

  if (autoCruise) {
    const maxScroll = Math.max(1, document.documentElement.scrollHeight - window.innerHeight);
    if (window.scrollY >= maxScroll - 2) {
      stopCruise();
    } else {
      window.scrollBy(0, 210 * dt);
    }
  }

  targetP = getScrollP();
  const damp = reducedMotion ? 1 : 1 - Math.exp(-9.5 * dt);
  smoothP += (targetP - smoothP) * damp;
  const scrollVel = (smoothP - prevSmoothP) / Math.max(0.001, dt);
  prevSmoothP = smoothP;

  pointer.x += (pointer.targetX - pointer.x) * (1 - Math.exp(-8 * dt));
  pointer.y += (pointer.targetY - pointer.y) * (1 - Math.exp(-8 * dt));

  if (!dragOrbit.dragging && Math.abs(scrollVel) > 0.015) {
    dragOrbit.targetYaw *= Math.exp(-3.5 * dt);
    dragOrbit.targetPitch *= Math.exp(-3.5 * dt);
  }
  dragOrbit.yaw += (dragOrbit.targetYaw - dragOrbit.yaw) * (1 - Math.exp(-10 * dt));
  dragOrbit.pitch += (dragOrbit.targetPitch - dragOrbit.pitch) * (1 - Math.exp(-10 * dt));

  const state = evaluateScrollState(smoothP, elapsed, pointer, dragOrbit, scrollVel, {
    explodeLock,
    manualExplode,
    aspect: camera.aspect,
  });
  displayedDial = state.dial;
  // Camera
  camera.position.set(...state.camPos);
  camera.lookAt(...state.camTarget);
  camera.updateMatrixWorld();
  // Leave the left editorial column clear as the parts spread.
  const framingOffset = window.innerWidth >= 900 ? 0.12 * state.inspection : 0;
  if (framingOffset) {
    camera.setViewOffset(innerWidth, innerHeight, -innerWidth * framingOffset, 0, innerWidth, innerHeight);
  } else if (camera.view?.enabled) {
    camera.clearViewOffset();
  }
  camera.fov = state.camFov;
  camera.updateProjectionMatrix();

  // Floor Grid & Sim-to-Real 3D Spatial Clipping Curtain
  floorMat.uniforms.uScroll.value = smoothP;
  floorMat.uniforms.uSimSplit.value = state.simSplit;
  floorMat.uniforms.uSplitX.value = state.splitX;

  if (state.simSplit > 0.01) {
    mats.solidClipPlane.constant = -state.splitX;
    mats.simClipPlane.constant = state.splitX;
    mats.simSplitWireMat.opacity = state.simSplit * 0.62;
    sliceBeam.visible = true;
    sliceBeam.position.x = state.splitX;
    sliceBeamMat.opacity = state.simSplit * 0.24;
  } else {
    mats.solidClipPlane.constant = 100;
    mats.simClipPlane.constant = -100;
    mats.simSplitWireMat.opacity = 0;
    sliceBeam.visible = false;
  }

  mats.simSplitWireMat.visible = state.simSplit > 0.01;
  mats.simWireMat.visible = xrayOn;
  mats.simWireMat.opacity = xrayOn ? 0.56 : 0.0;

  // Unitree G1 Humanoid Rig
  g1.root.visible = unitreeGroup.visible && state.humanoidVis > 0.04;
  if (g1.root.visible) {
    g1.root.position.set(state.humanoidX, 0, state.humanoidZ);
    g1.root.rotation.y = state.humanoidYaw;
    g1.root.scale.setScalar(0.7 + state.humanoidVis * 0.3);
    g1.setPose({
      crouch: state.crouch,
      walkPhase: state.humanoidWalkPhase,
      walkAmp: state.humanoidWalkAmp,
      armReach: state.fullExplode * 0.42 * (1 - state.lineupMix),
      torsoYaw: Math.sin(smoothP * Math.PI * 3) * 0.07,
      headPitch: pointer.y * -0.12,
    });
    g1.applyExplode(state.fullExplode * (1 - state.lineupMix));
  }

  contactRing.position.x = state.humanoidX;
  contactRing.position.z = state.humanoidZ;
  contactRing.visible = g1.root.visible;

  g1.isolateKnee(0);
  const showActuator = state.macroVis > 0.01 && g1.root.visible && state.lineupMix < 0.2;
  const actAmount = showActuator ? state.explode : 0;
  rightActuator.root.visible = showActuator && !!rightActuator.root.parent;
  leftActuator.root.visible = showActuator && !!leftActuator.root.parent;
  rightActuator.update(actAmount);
  leftActuator.update(actAmount);

  // Unitree Dex3-1 7-DOF Dexterous Hand
  const showDex = Math.max(state.dexVis, state.lineupMix * 0.95);
  dex3.root.visible = showDex > 0.02;
  if (dex3.root.visible) {
    const inLineup = state.lineupMix > 0.1;
    dex3.root.position.set(
      lerp(-0.18, -0.88, state.lineupMix),
      lerp(0.62, 0.54, state.lineupMix) + Math.sin(elapsed * 1.4) * 0.015,
      lerp(0.08, 0.12, state.lineupMix)
    );
    dex3.root.scale.setScalar((inLineup ? 1.0 : 1.45) * (0.4 + showDex * 0.6));
    dex3.root.rotation.y = 0.38 + Math.sin(elapsed * 0.6) * 0.18 + pointer.x * 0.22;
    dex3.root.rotation.x = -0.1 + pointer.y * 0.1;
    dex3.update(state.dexGrip, state.dexSpread);
  }

  // Unitree Go2 -> B2 Quadrupeds
  quadruped.root.visible = state.quadVis > 0.02;
  if (quadruped.root.visible) {
    quadruped.root.position.set(
      lerp(0.0, 0.58, state.lineupMix),
      (1 - state.quadVis) * -0.18,
      lerp(0.0, 0.02, state.lineupMix)
    );
    // Shrink slightly in the final lineup so the B2 keeps clear of the right edge.
    quadruped.root.scale.setScalar((0.45 + state.quadVis * 0.55) * (1 - 0.1 * state.lineupMix));
    quadruped.root.rotation.y = lerp(-0.34, -0.45, state.lineupMix) + pointer.x * 0.08;
    quadruped.terrainGroup.visible = state.lineupMix < 0.5 && state.quadB2Mix < 0.75;
    quadruped.update(state.quadGaitPhase, elapsed, state.quadB2Mix);
  }

  const currentPartTitle = updateCallouts(state);
  updateStoryOverlay(smoothP, scrollVel, currentPartTitle);

  renderer.render(scene, camera);
}

requestAnimationFrame(animate);

const initialAct = SCROLL_ACTS.find(act => '#' + act.id === location.hash);
if (initialAct) goToProgress(lerp(...initialAct.range, .1));
