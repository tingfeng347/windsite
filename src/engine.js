import * as THREE from 'three';
import { SCENES, TRANSITION_ORDER } from './scenes.js';
import { createSceneMaterial, IMG_ASPECT } from './shaders.js';
import { ParticleField } from './particles.js';
import { evaluateIdleCamera, evaluateTransition, getRestFov, lerp } from './choreography.js';

const BASE_URL = import.meta.env.BASE_URL || './';
const sceneUrl = (file) => `${BASE_URL}scenes/${file}`;

function wrapIndex(i, n) {
  return ((i % n) + n) % n;
}

class SceneStage {
  constructor(segmentsX = 288, segmentsY = 162) {
    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(36, 16 / 9, 0.05, 50);
    this.material = createSceneMaterial(false);
    this.bgMaterial = createSceneMaterial(true);
    this.geometry = new THREE.PlaneGeometry(2, 2, segmentsX, segmentsY);
    this.bgGeometry = new THREE.PlaneGeometry(2, 2, Math.round(segmentsX * 0.5), Math.round(segmentsY * 0.5));

    this.mesh = new THREE.Mesh(this.geometry, this.material);
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 0;

    this.bgMesh = new THREE.Mesh(this.bgGeometry, this.bgMaterial);
    this.bgMesh.frustumCulled = false;
    this.bgMesh.renderOrder = 1;

    this.scene.add(this.mesh, this.bgMesh);

    this.particles = new ParticleField();
    this.particles.points.renderOrder = 2;
    this.scene.add(this.particles.points);

    this.boundSceneId = null;
    this.particleTime = 0;
  }

  bindScene(sceneData, textures) {
    const mats = [this.material, this.bgMaterial];
    if (this.boundSceneId !== sceneData.id) {
      this.boundSceneId = sceneData.id;
      this.particles.configure(sceneData);

      let s = 1;
      for (let i = 0; i < sceneData.id.length; i++) s += sceneData.id.charCodeAt(i) * (i + 1);
      const inkSeed = (s % 97) * 0.37;

      mats.forEach((mat) => {
        mat.uniforms.uTint.value.set(...(sceneData.tint || [0.97, 0.95, 0.92]));
        if (sceneData.water) {
          const [u0, v0, u1, v1] = sceneData.water;
          mat.uniforms.uWaterMin.value.set(u0, 1 - v1);
          mat.uniforms.uWaterMax.value.set(u1, 1 - v0);
          mat.uniforms.uHasWater.value = 1.0;
        } else {
          mat.uniforms.uHasWater.value = 0.0;
        }
        mat.uniforms.uInkSeed.value = inkSeed;
      });
    }

    if (textures) {
      mats.forEach((mat) => {
        if (mat.uniforms.uColor.value !== textures.color) {
          mat.uniforms.uColor.value = textures.color;
        }
        if (mat.uniforms.uDepth.value !== textures.depth) {
          mat.uniforms.uDepth.value = textures.depth;
        }
      });
    }
  }

  applyState(state, globalTime, dt, relief, vpAspect, pointer) {
    this.camera.aspect = vpAspect;
    this.camera.fov = state.fov;
    this.camera.position.set(state.pos[0], state.pos[1], state.pos[2]);
    this.camera.lookAt(state.target[0], state.target[1], state.target[2]);
    this.camera.updateProjectionMatrix();

    const syncUniforms = (u) => {
      u.uRelief.value = relief;
      u.uTime.value = globalTime;
      u.uTimeScale.value = state.timeScale;
      u.uWindStrength.value = state.windStrength;
      u.uAlpha.value = state.alpha;
      u.uPointer.value.set(pointer.x, pointer.y);
      u.uLightBoost.value = state.lightBoost;
      u.uInkProgress.value = state.inkProgress;
      u.uInkInvert.value = state.inkInvert;
      u.uRadialBlur.value = state.radialBlur;
      u.uFocusUv.value.set(state.focusUv[0], state.focusUv[1]);
      u.uChroma.value = state.chroma;
      u.uPortalProgress.value = state.portalProgress;
      u.uPortalMode.value = state.portalMode;
      u.uFlash.value = state.flash;
      u.uGrain.value = state.grain ?? 0.015;
    };
    syncUniforms(this.material.uniforms);
    syncUniforms(this.bgMaterial.uniforms);

    this.particleTime += dt * state.timeScale;
    this.particles.material.uniforms.uParticleTime.value = this.particleTime;
    this.particles.material.uniforms.uAlpha.value = state.alpha;
  }

  dispose() {
    this.geometry.dispose();
    this.bgGeometry.dispose();
    this.material.dispose();
    this.bgMaterial.dispose();
    this.particles.dispose();
  }
}

export class WorldEngine {
  constructor(canvas, callbacks = {}) {
    this.canvas = canvas;
    this.callbacks = callbacks;

    this.renderer = new THREE.WebGLRenderer({
      canvas,
      antialias: true,
      alpha: false,
      powerPreference: 'high-performance',
    });
    this.renderer.autoClear = false;
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.NoToneMapping;

    // Responsive mesh resolution: still super crisp on mobile, ultra-smooth on desktop
    const isMobile = window.innerWidth < 768;
    const sx = isMobile ? 210 : 300;
    const sy = isMobile ? 118 : 170;
    this.stageA = new SceneStage(sx, sy);
    this.stageB = new SceneStage(sx, sy);

    this.loader = new THREE.TextureLoader();
    this.cache = new Map(); // sceneId -> { color, depth, lastUsed }
    this.loading = new Map(); // sceneId -> Promise

    // Timeline state: integer = resting on scene, fractional = transition
    this.currentPos = 0;
    this.targetPos = 0;
    this.anchorScene = 0;
    this.lastWheelTime = 0;
    this.wheelGestureAccum = 0;
    this.snapPending = false;
    this.lastDirection = 1;

    // Interactive states
    this.pointer = { x: 0, y: 0, tx: 0, ty: 0 };
    this.dragOrbit = { yaw: 0, pitch: 0, tyaw: 0, tpitch: 0, active: false, lastX: 0, lastY: 0 };
    this.bulletHold = false;
    this.relief = 1.0;
    this.transitionOverride = 'auto';
    this.autoTour = false;
    this.autoTimer = 0; // tracks hold + transition in autoTour
    this.autoPhase = 'hold'; // 'hold' | 'move'

    this.globalTime = 0;
    this.lastFrameTime = performance.now();
    this.disposed = false;
    this.readyEmitted = false;
    this.lastReportedKey = '';

    this._onResize = this.resize.bind(this);
    this._bindEvents();
    this.resize();
    this._bootstrap();
    this._loop();
  }

  _bootstrap() {
    // Load scene 0 + 1 immediately; signal ready once scene 0 arrives
    this.loadScene(0).then(() => {
      if (!this.readyEmitted) {
        this.readyEmitted = true;
        this.callbacks.onReady?.();
      }
      this._prefetchAround(0);
    });
    this.loadScene(1);
  }

  async loadScene(index) {
    const idx = wrapIndex(index, SCENES.length);
    const data = SCENES[idx];
    if (this.cache.has(data.id)) {
      const entry = this.cache.get(data.id);
      entry.lastUsed = performance.now();
      return entry;
    }
    if (this.loading.has(data.id)) {
      return this.loading.get(data.id);
    }

    const p = (async () => {
      const [color, depth] = await Promise.all([
        this._loadTex(sceneUrl(`${data.id}.webp`), true),
        this._loadTex(sceneUrl(`${data.id}-depth.png`), false),
      ]);
      const entry = { color, depth, lastUsed: performance.now() };
      this.cache.set(data.id, entry);
      this._evictCache(idx);
      return entry;
    })().finally(() => {
      this.loading.delete(data.id);
    });

    this.loading.set(data.id, p);
    return p;
  }

  _loadTex(url, isColor) {
    return new Promise((resolve, reject) => {
      this.loader.load(
        url,
        (tex) => {
          tex.wrapS = THREE.ClampToEdgeWrapping;
          tex.wrapT = THREE.ClampToEdgeWrapping;
          tex.minFilter = THREE.LinearMipmapLinearFilter;
          tex.magFilter = THREE.LinearFilter;
          tex.colorSpace = isColor ? THREE.SRGBColorSpace : THREE.NoColorSpace;
          tex.anisotropy = Math.min(8, this.renderer.capabilities.getMaxAnisotropy());
          tex.needsUpdate = true;
          resolve(tex);
        },
        undefined,
        reject
      );
    });
  }

  _evictCache(centerIdx) {
    if (this.cache.size <= 10) return;
    const keepIds = new Set();
    for (let o = -2; o <= 3; o++) {
      keepIds.add(SCENES[wrapIndex(centerIdx + o, SCENES.length)].id);
    }
    const candidates = [];
    for (const [id, entry] of this.cache.entries()) {
      if (!keepIds.has(id)) candidates.push([id, entry.lastUsed]);
    }
    candidates.sort((a, b) => a[1] - b[1]);
    while (this.cache.size > 10 && candidates.length) {
      const [evictId] = candidates.shift();
      const entry = this.cache.get(evictId);
      entry?.color.dispose();
      entry?.depth.dispose();
      this.cache.delete(evictId);
    }
  }

  _prefetchAround(index) {
    this.loadScene(index);
    this.loadScene(index + 1);
    this.loadScene(index - 1);
    this.loadScene(index + 2);
  }

  _bindEvents() {
    window.addEventListener('resize', this._onResize);

    window.addEventListener('pointermove', (e) => {
      const nx = (e.clientX / window.innerWidth) * 2 - 1;
      const ny = -((e.clientY / window.innerHeight) * 2 - 1);
      this.pointer.tx = nx;
      this.pointer.ty = ny;

      if (this.dragOrbit.active) {
        const dx = (e.clientX - this.dragOrbit.lastX) / window.innerWidth;
        const dy = (e.clientY - this.dragOrbit.lastY) / window.innerHeight;
        this.dragOrbit.lastX = e.clientX;
        this.dragOrbit.lastY = e.clientY;
        this.dragOrbit.tyaw = Math.max(-0.15, Math.min(0.15, this.dragOrbit.tyaw - dx * 0.65));
        this.dragOrbit.tpitch = Math.max(-0.09, Math.min(0.09, this.dragOrbit.tpitch + dy * 0.45));
      }
    });

    this.canvas.addEventListener('pointerdown', (e) => {
      if (e.button !== 0) return;
      this.dragOrbit.active = true;
      this.dragOrbit.lastX = e.clientX;
      this.dragOrbit.lastY = e.clientY;
      this.canvas.setPointerCapture?.(e.pointerId);
    });

    const endDrag = () => {
      this.dragOrbit.active = false;
      if (!this.bulletHold) {
        this.dragOrbit.tyaw = 0;
        this.dragOrbit.tpitch = 0;
      }
    };
    window.addEventListener('pointerup', endDrag);
    window.addEventListener('pointercancel', endDrag);

    // Wheel scrolling drives the seamless 3D transition timeline everywhere outside modals
    window.addEventListener(
      'wheel',
      (e) => {
        if (this.callbacks.isModalOpen?.()) return;
        e.preventDefault();
        this.setAutoTour(false);

        let dy = e.deltaY;
        if (e.deltaMode === 1) dy *= 32;
        else if (e.deltaMode === 2) dy *= window.innerHeight;

        const now = performance.now();
        if (now - this.lastWheelTime > 220) {
          this.anchorScene = Math.round(this.targetPos);
          this.wheelGestureAccum = 0;
        }
        this.lastWheelTime = now;

        const step = dy * 0.0014;
        this.targetPos += step;
        this.wheelGestureAccum += step;
        if (Math.abs(step) > 0.001) {
          this.lastDirection = step > 0 ? 1 : -1;
        }
        this.snapPending = true;
      },
      { passive: false }
    );

    // Touch swipe for mobile
    let touchStartY = 0;
    let touchLastY = 0;
    let isTouchSwipe = false;
    this.canvas.addEventListener(
      'touchstart',
      (e) => {
        if (e.touches.length === 1) {
          this.setAutoTour(false);
          touchStartY = e.touches[0].clientY;
          touchLastY = touchStartY;
          isTouchSwipe = true;
          this.anchorScene = Math.round(this.targetPos);
          this.wheelGestureAccum = 0;
        }
      },
      { passive: true }
    );
    this.canvas.addEventListener(
      'touchmove',
      (e) => {
        if (!isTouchSwipe || e.touches.length !== 1) return;
        const y = e.touches[0].clientY;
        const dy = touchLastY - y;
        touchLastY = y;
        const step = dy / (window.innerHeight * 0.55);
        this.targetPos += step;
        this.wheelGestureAccum += step;
        this.lastWheelTime = performance.now();
        this.lastDirection = step >= 0 ? 1 : -1;
        this.snapPending = true;
      },
      { passive: true }
    );
    this.canvas.addEventListener('touchend', () => {
      isTouchSwipe = false;
    });
  }

  resize() {
    const w = window.innerWidth;
    const h = window.innerHeight;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    this.vpAspect = w / Math.max(h, 1);
    this.restFov = getRestFov(this.vpAspect, 0.87);

    this.renderer.setPixelRatio(dpr);
    this.renderer.setSize(w, h, false);
    this.stageA.particles.material.uniforms.uPixelRatio.value = dpr;
    this.stageB.particles.material.uniforms.uPixelRatio.value = dpr;
  }

  stepScene(delta) {
    this.setAutoTour(false);
    this.snapPending = false;
    this.lastDirection = delta >= 0 ? 1 : -1;
    const base = Math.round(this.targetPos);
    this.targetPos = base + delta;
  }

  jumpToScene(index) {
    this.setAutoTour(false);
    this.snapPending = false;
    const n = SCENES.length;
    const curWrapped = wrapIndex(Math.round(this.currentPos), n);
    let diff = index - curWrapped;
    if (diff > n / 2) diff -= n;
    if (diff < -n / 2) diff += n;
    if (diff === 0) return;

    this.lastDirection = diff > 0 ? 1 : -1;
    // If jumping far across the atlas (>1 away), snap cleanly through 1 transition length
    if (Math.abs(diff) > 1) {
      const startSlot = Math.round(this.currentPos);
      // Preload target, then glide from current -> current + sign(diff) using target texture in stageB
      this.loadScene(index).then(() => {
        this._jumpOverride = {
          fromPos: startSlot,
          toPos: startSlot + (diff > 0 ? 1 : -1),
          targetIdx: index,
        };
        this.targetPos = startSlot + (diff > 0 ? 1 : -1);
      });
      return;
    }
    this.targetPos = Math.round(this.currentPos) + diff;
  }

  setAutoTour(on) {
    this.autoTour = Boolean(on);
    this.autoTimer = 0;
    this.autoPhase = 'hold';
    this.callbacks.onAutoTourChange?.(this.autoTour);
  }

  setRelief(val) {
    this.relief = val;
  }

  setTransitionMode(mode) {
    this.transitionOverride = mode;
  }

  setBulletInspect(active) {
    this.bulletHold = active;
    if (active) {
      this.dragOrbit.tyaw = 0.13;
      this.dragOrbit.tpitch = 0.045;
    } else if (!this.dragOrbit.active) {
      this.dragOrbit.tyaw = 0;
      this.dragOrbit.tpitch = 0;
    }
  }

  _getTransitionType(idxA) {
    if (this.transitionOverride !== 'auto') return this.transitionOverride;
    return TRANSITION_ORDER[wrapIndex(idxA, TRANSITION_ORDER.length)] || 'dolly';
  }

  _loop() {
    if (this.disposed) return;
    requestAnimationFrame(() => this._loop());

    const now = performance.now();
    const dt = Math.min(0.05, (now - this.lastFrameTime) / 1000);
    this.lastFrameTime = now;
    this.globalTime += dt;

    // 1. Smart Magnetic Snap after wheel/swipe pause
    if (this.snapPending && now - this.lastWheelTime > 140) {
      this.snapPending = false;
      const g = this.wheelGestureAccum;
      let snapped = Math.round(this.targetPos);
      if (Math.abs(g) >= 0.055 && Math.abs(g) < 0.55) {
        snapped = this.anchorScene + (g > 0 ? 1 : -1);
      }
      this.targetPos = snapped;
    }

    // 2. Auto-Cinema Tour timeline
    if (this.autoTour) {
      this.autoTimer += dt;
      if (this.autoPhase === 'hold') {
        if (this.autoTimer >= 3.2) {
          this.autoPhase = 'move';
          this.autoTimer = 0;
          this.lastDirection = 1;
          this.targetPos = Math.round(this.currentPos) + 1;
        }
      } else {
        if (Math.abs(this.targetPos - this.currentPos) < 0.004) {
          this.currentPos = this.targetPos;
          this.autoPhase = 'hold';
          this.autoTimer = 0;
        }
      }
    }

    // 3. Smooth critically-damped timeline follow
    const diff = this.targetPos - this.currentPos;
    const speed = this.autoTour ? 2.4 : 4.6;
    this.currentPos += diff * (1 - Math.exp(-speed * dt));
    if (Math.abs(diff) < 0.0005 && !this.snapPending) {
      this.currentPos = this.targetPos;
    }

    // 4. Smooth pointer & bullet-time drag orbit
    const pRate = 1 - Math.exp(-7.5 * dt);
    this.pointer.x = lerp(this.pointer.x, this.pointer.tx, pRate);
    this.pointer.y = lerp(this.pointer.y, this.pointer.ty, pRate);
    this.dragOrbit.yaw = lerp(this.dragOrbit.yaw, this.dragOrbit.tyaw, pRate);
    this.dragOrbit.pitch = lerp(this.dragOrbit.pitch, this.dragOrbit.tpitch, pRate);

    // 5. Resolve active scene pair [idxA -> idxB] and progress p in [0, 1)
    const baseFloor = Math.floor(this.currentPos);
    const frac = this.currentPos - baseFloor;
    const n = SCENES.length;

    let idxA = wrapIndex(baseFloor, n);
    let idxB = wrapIndex(baseFloor + 1, n);

    // Support direct Atlas jump across non-adjacent scenes
    if (this._jumpOverride) {
      const jo = this._jumpOverride;
      if (Math.abs(this.currentPos - jo.toPos) < 0.005) {
        // Re-anchor unwrapped position silently onto targetIdx
        this.currentPos = jo.targetIdx;
        this.targetPos = jo.targetIdx;
        this._jumpOverride = null;
        idxA = jo.targetIdx;
        idxB = wrapIndex(jo.targetIdx + 1, n);
      } else if (jo.toPos > jo.fromPos) {
        idxB = jo.targetIdx;
      } else {
        idxA = jo.targetIdx;
      }
    }

    const sceneA = SCENES[idxA];
    const sceneB = SCENES[idxB];
    const texA = this.cache.get(sceneA.id);
    const texB = this.cache.get(sceneB.id);

    // Ensure neighbors stay prefetched
    const nearestIdx = frac > 0.5 ? idxB : idxA;
    if (this._lastPrefetch !== nearestIdx) {
      this._lastPrefetch = nearestIdx;
      this._prefetchAround(nearestIdx);
    }

    const transType = this._getTransitionType(idxA);

    // Notify UI when active scene or transition state changes
    const reportKey = `${nearestIdx}|${transType}|${frac > 0.015 && frac < 0.985 ? 1 : 0}`;
    if (reportKey !== this.lastReportedKey) {
      this.lastReportedKey = reportKey;
      this.callbacks.onStateChange?.({
        index: nearestIdx,
        scene: SCENES[nearestIdx],
        transitionType: transType,
        transitioning: frac > 0.015 && frac < 0.985,
        progress: frac,
      });
    }
    this.callbacks.onProgress?.(nearestIdx, frac, transType);

    if (!texA) return;

    this.stageA.bindScene(sceneA, texA);
    if (texB) this.stageB.bindScene(sceneB, texB);

    this.renderer.setClearColor(0x0b0b0d, 1);
    this.renderer.clear();

    if (frac <= 0.001 || !texB) {
      const st = evaluateIdleCamera(sceneA, this.globalTime, this.pointer, this.dragOrbit, this.restFov);
      this.stageA.applyState(st, this.globalTime, dt, this.relief, this.vpAspect, this.pointer);
      this.renderer.render(this.stageA.scene, this.stageA.camera);
    } else if (frac >= 0.999) {
      const st = evaluateIdleCamera(sceneB, this.globalTime, this.pointer, this.dragOrbit, this.restFov);
      this.stageB.applyState(st, this.globalTime, dt, this.relief, this.vpAspect, this.pointer);
      this.renderer.render(this.stageB.scene, this.stageB.camera);
    } else {
      const res = evaluateTransition(
        transType,
        frac,
        sceneA,
        sceneB,
        this.globalTime,
        this.pointer,
        this.dragOrbit,
        this.restFov,
        this.lastDirection
      );
      this.stageA.applyState(res.stateA, this.globalTime, dt, this.relief, this.vpAspect, this.pointer);
      this.stageB.applyState(res.stateB, this.globalTime, dt, this.relief, this.vpAspect, this.pointer);

      // Render back stage first, clear depth buffer, then front stage on top
      if (res.back === 'B') {
        if (res.stateB.alpha > 0.005) this.renderer.render(this.stageB.scene, this.stageB.camera);
        this.renderer.clearDepth();
        if (res.stateA.alpha > 0.005) this.renderer.render(this.stageA.scene, this.stageA.camera);
      } else {
        if (res.stateA.alpha > 0.005) this.renderer.render(this.stageA.scene, this.stageA.camera);
        this.renderer.clearDepth();
        if (res.stateB.alpha > 0.005) this.renderer.render(this.stageB.scene, this.stageB.camera);
      }
    }
  }

  dispose() {
    this.disposed = true;
    window.removeEventListener('resize', this._onResize);
    this.stageA.dispose();
    this.stageB.dispose();
    for (const entry of this.cache.values()) {
      entry.color.dispose();
      entry.depth.dispose();
    }
    this.cache.clear();
    this.renderer.dispose();
  }
}
