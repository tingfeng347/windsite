import { BASE_CAM_Z, BASE_TAN_HALF_FOV, IMG_ASPECT } from './shaders.js';

export const TRANSITION_META = {
  dolly: { zh: '滑动变焦', en: 'Dolly Zoom' },
  bullet: { zh: '子弹时间', en: 'Bullet Time' },
  montage: { zh: '蒙太奇快切', en: 'Match Montage' },
  ink: { zh: '水墨晕染', en: 'Ink Wash' },
  portal: { zh: '穿景深潜', en: 'Portal Dive' },
};

// --- Easing & curve helpers (deterministic pure functions) ---
export const clamp01 = (x) => Math.max(0, Math.min(1, x));
export const lerp = (a, b, t) => a + (b - a) * t;

export function smoothstep(edge0, edge1, x) {
  const t = clamp01((x - edge0) / (edge1 - edge0));
  return t * t * (3 - 2 * t);
}

export function smootherstep(edge0, edge1, x) {
  const t = clamp01((x - edge0) / (edge1 - edge0));
  return t * t * t * (t * (t * 6 - 15) + 10);
}

export function easeInOutCubic(t) {
  t = clamp01(t);
  return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
}

export function easeOutQuint(t) {
  t = clamp01(t);
  return 1 - Math.pow(1 - t, 5);
}

export function easeInQuint(t) {
  t = clamp01(t);
  return t * t * t * t * t;
}

// Asymmetric bell curve peaking at `peakPos` (Disney anticipation -> apex -> settle)
export function bellCurve(t, start, peak, end) {
  if (t <= start || t >= end) return 0;
  if (t < peak) {
    const u = (t - start) / (peak - start);
    return u * u * (3 - 2 * u);
  }
  const u = (end - t) / (end - peak);
  return u * u * (3 - 2 * u);
}

// Compute baseline full-bleed cover FOV (degrees) for any viewport aspect
export function getRestFov(vpAspect, margin = 0.87) {
  const maxTanByH = BASE_TAN_HALF_FOV * margin;
  const maxTanByW = ((BASE_TAN_HALF_FOV * IMG_ASPECT) / Math.max(vpAspect, 0.35)) * margin;
  const tanHalf = Math.min(maxTanByH, maxTanByW);
  return (2 * Math.atan(tanHalf) * 180) / Math.PI;
}

// Convert top-left [u, v] from scenes.js to Three.js UV [u, 1-v] and world XY at z=0
export function uvToWorld(uvTopLeft) {
  const u = uvTopLeft[0];
  const v = 1 - uvTopLeft[1];
  const halfH = BASE_CAM_Z * BASE_TAN_HALF_FOV;
  const halfW = halfH * IMG_ASPECT;
  return {
    uv: [u, v],
    x: (u * 2 - 1) * halfW,
    y: (v * 2 - 1) * halfH,
  };
}

function defaultCamState(restFov) {
  return {
    pos: [0, 0, BASE_CAM_Z],
    target: [0, 0, -0.15],
    fov: restFov,
    alpha: 1,
    radialBlur: 0,
    chroma: 0,
    inkProgress: 0,
    inkInvert: 0,
    portalProgress: 0,
    portalMode: 0,
    flash: 0,
    timeScale: 1,
    windStrength: 1,
    lightBoost: 1,
    focusUv: [0.5, 0.5],
  };
}

/**
 * Evaluate a resting scene with living breath, mouse parallax, and optional drag-orbit.
 */
export function evaluateIdleCamera(scene, time, pointer, dragOrbit, restFov) {
  const st = defaultCamState(restFov);
  const hero = uvToWorld(scene.hero);
  st.focusUv = hero.uv;
  void time;

  // Interactive parallax purely driven by user pointer (-1..1) + drag orbit (no idle sway)
  const dragMag = Math.min(1, Math.hypot(dragOrbit.yaw, dragOrbit.pitch) / 0.35);
  const yaw = pointer.x * 0.075 + dragOrbit.yaw;
  const pitch = pointer.y * 0.045 + dragOrbit.pitch;

  const orbitPivotZ = -0.25;
  const radius = BASE_CAM_Z - orbitPivotZ;

  const targetX = hero.x * 0.08;
  const targetY = hero.y * 0.08;

  st.pos = [
    targetX + Math.sin(yaw) * radius,
    targetY + Math.sin(pitch) * radius * 0.75,
    orbitPivotZ + Math.cos(yaw) * Math.cos(pitch * 0.7) * radius,
  ];
  st.target = [targetX, targetY, orbitPivotZ];

  // Tighten FOV proportionally during drag orbit so edges remain cleanly cropped
  st.fov = restFov * (1 - dragMag * 0.16);
  // Bullet-time slow-down when actively inspecting via drag
  st.timeScale = lerp(1.0, 0.05, smoothstep(0.05, 0.55, dragMag));
  st.windStrength = st.timeScale;
  st.lightBoost = 1 + dragMag * 0.35;

  return st;
}

/**
 * Evaluate synchronized dual-camera transition state at normalized progress p in [0, 1].
 * Boundary invariant:
 *   p = 0 => stageA matches idle(sceneA), stageB hidden
 *   p = 1 => stageB matches idle(sceneB), stageA hidden
 */
export function evaluateTransition(type, p, sceneA, sceneB, time, pointer, dragOrbit, restFov, dir = 1) {
  p = clamp01(p);

  const baseA = evaluateIdleCamera(sceneA, time, pointer, dragOrbit, restFov);
  const baseB = evaluateIdleCamera(sceneB, time, pointer, dragOrbit, restFov);

  const heroA = uvToWorld(sceneA.hero);
  const heroB = uvToWorld(sceneB.hero);

  // Fade down pointer influence cleanly in the middle of intense choreographed moves
  const moveEnv = bellCurve(p, 0.0, 0.5, 1.0);

  if (type === 'dolly') {
    // 1. DOLLY ZOOM (Vertigo):
    // Outgoing: brief telephoto anticipation -> dramatic push-in + FOV widening (background stretches!)
    // Incoming: arrives from deep telephoto compression -> pulls back to natural 3D relief
    const tOut = smoothstep(0.06, 0.72, p);
    const tIn = smoothstep(0.28, 0.96, p);

    // Outgoing anticipation (0..0.15 pulls back slightly & tightens FOV)
    const antic = bellCurve(p, 0.0, 0.11, 0.24);
    const fovA = restFov * (1 - antic * 0.14) + easeInQuint(tOut) * 24;
    // Keep hero roughly constant framed width during dolly zoom!
    const distA = BASE_CAM_Z * (Math.tan((restFov * Math.PI) / 360) / Math.tan((fovA * Math.PI) / 360));
    const camZA = Math.max(2.15, distA - tOut * 0.35);

    baseA.pos = [
      lerp(baseA.pos[0], heroA.x * 0.45, tOut),
      lerp(baseA.pos[1], heroA.y * 0.45, tOut),
      lerp(baseA.pos[2], camZA, smoothstep(0.0, 0.2, p)),
    ];
    baseA.target = [
      lerp(baseA.target[0], heroA.x * 0.45, tOut),
      lerp(baseA.target[1], heroA.y * 0.45, tOut),
      -0.25,
    ];
    baseA.fov = fovA;
    baseA.alpha = 1 - smootherstep(0.38, 0.72, p);
    baseA.radialBlur = bellCurve(p, 0.14, 0.48, 0.75) * 0.36;
    baseA.chroma = bellCurve(p, 0.16, 0.5, 0.75) * 0.45;
    baseA.focusUv = heroA.uv;

    // Incoming Scene B: starts tight telephoto (compressed flat), widens into 3D as it settles
    const settleInv = 1 - easeOutQuint(tIn);
    const fovB = restFov * (1 - settleInv * 0.46);
    const distB = BASE_CAM_Z * (Math.tan((restFov * Math.PI) / 360) / Math.tan((fovB * Math.PI) / 360));
    baseB.pos = [
      lerp(heroB.x * 0.3, baseB.pos[0], tIn),
      lerp(heroB.y * 0.3, baseB.pos[1], tIn),
      lerp(Math.min(7.2, distB), baseB.pos[2], easeOutQuint(tIn)),
    ];
    baseB.target = [
      lerp(heroB.x * 0.3, baseB.target[0], tIn),
      lerp(heroB.y * 0.3, baseB.target[1], tIn),
      -0.25,
    ];
    baseB.fov = fovB;
    baseB.alpha = smootherstep(0.28, 0.64, p);
    baseB.radialBlur = bellCurve(p, 0.28, 0.52, 0.86) * 0.32;
    baseB.chroma = bellCurve(p, 0.3, 0.52, 0.8) * 0.35;
    baseB.focusUv = heroB.uv;

    return { front: 'A', back: 'B', stateA: baseA, stateB: baseB };
  }

  if (type === 'bullet') {
    // 2. BULLET TIME ORBIT:
    // Particles freeze mid-air (timeScale -> 0.04), camera whips along a curved 3D orbital arc!
    const freeze = bellCurve(p, 0.02, 0.5, 0.98);
    const swingDir = dir >= 0 ? 1 : -1;

    // Anticipation counter-lean then fast orbital whip
    const tOrbitA = smoothstep(0.04, 0.62, p);
    const anticA = -bellCurve(p, 0.0, 0.08, 0.18) * 0.04 * swingDir;
    const yawA = swingDir * (easeInOutCubic(tOrbitA) * 0.15) + anticA;
    const pitchA = bellCurve(p, 0.04, 0.45, 0.7) * 0.06;
    const radA = BASE_CAM_Z + 0.12;

    baseA.pos = [
      lerp(baseA.pos[0], Math.sin(yawA) * radA + heroA.x * 0.14, smoothstep(0, 0.2, p)),
      lerp(baseA.pos[1], Math.sin(pitchA) * radA * 0.8 + heroA.y * 0.12, smoothstep(0, 0.2, p)),
      lerp(baseA.pos[2], -0.25 + Math.cos(yawA) * Math.cos(pitchA) * radA, smoothstep(0, 0.2, p)),
    ];
    baseA.target = [heroA.x * 0.14 * moveEnv, heroA.y * 0.12 * moveEnv, -0.25];
    // Zoom slightly to crop angled edges safely and accentuate silhouette parallax
    baseA.fov = restFov * lerp(1, 0.85, smoothstep(0.05, 0.5, p));
    baseA.alpha = 1 - smootherstep(0.42, 0.62, p);
    baseA.timeScale = lerp(1, 0.03, freeze);
    baseA.windStrength = baseA.timeScale;
    baseA.lightBoost = 1 + freeze * 0.45;
    baseA.flash = bellCurve(p, 0.42, 0.5, 0.6) * 0.85;
    baseA.chroma = bellCurve(p, 0.36, 0.5, 0.66) * 0.45;

    // Scene B counter-orbits in from opposite angle and settles
    const tOrbitB = smoothstep(0.38, 0.96, p);
    const yawB = -swingDir * ((1 - easeOutQuint(tOrbitB)) * 0.15);
    const pitchB = (1 - tOrbitB) * 0.06;
    const radB = BASE_CAM_Z + 0.12;

    baseB.pos = [
      lerp(Math.sin(yawB) * radB + heroB.x * 0.14, baseB.pos[0], easeOutQuint(tOrbitB)),
      lerp(Math.sin(pitchB) * radB * 0.8 + heroB.y * 0.12, baseB.pos[1], easeOutQuint(tOrbitB)),
      lerp(-0.25 + Math.cos(yawB) * Math.cos(pitchB) * radB, baseB.pos[2], easeOutQuint(tOrbitB)),
    ];
    baseB.target = [heroB.x * 0.14 * (1 - tOrbitB), heroB.y * 0.12 * (1 - tOrbitB), -0.25];
    baseB.fov = restFov * lerp(0.85, 1, easeOutQuint(tOrbitB));
    baseB.alpha = smootherstep(0.4, 0.6, p);
    baseB.timeScale = lerp(1, 0.03, freeze);
    baseB.windStrength = baseB.timeScale;
    baseB.lightBoost = 1 + freeze * 0.45;
    baseB.flash = bellCurve(p, 0.42, 0.5, 0.6) * 0.85;
    baseB.chroma = bellCurve(p, 0.36, 0.5, 0.66) * 0.45;

    return { front: 'A', back: 'B', stateA: baseA, stateB: baseB };
  }

  if (type === 'montage') {
    // 3. MATCH-CUT MONTAGE:
    // 5 rhythmic detail beats using each scene's curated `pois`
    const poisA = sceneA.pois || [sceneA.hero, sceneA.hero, sceneA.hero];
    const poisB = sceneB.pois || [sceneB.hero, sceneB.hero, sceneB.hero];

    const flash =
      bellCurve(p, 0.18, 0.22, 0.26) * 0.65 +
      bellCurve(p, 0.38, 0.42, 0.46) * 0.75 +
      bellCurve(p, 0.56, 0.6, 0.64) * 0.9 +
      bellCurve(p, 0.76, 0.8, 0.84) * 0.65;

    // Beat helper: snaps camera to a POI with local drift
    const applyBeat = (state, poiTopLeft, localT, zoomScale, driftDir) => {
      const pt = uvToWorld(poiTopLeft);
      // Clamp focus offset so zoomed viewport never leaks image edge
      const px = Math.max(-1.35, Math.min(1.35, pt.x * 0.72));
      const py = Math.max(-0.72, Math.min(0.72, pt.y * 0.72));
      const slide = (localT - 0.5) * 0.22 * driftDir;
      state.pos = [px + slide, py + (localT - 0.5) * 0.06, BASE_CAM_Z - 0.85];
      state.target = [px + slide * 0.5, py, -0.2];
      state.fov = restFov * zoomScale;
      state.focusUv = pt.uv;
      state.grain = 0.03;
    };

    if (p < 0.22) {
      // Intro whip-in to Scene A POI 0
      const u = smoothstep(0.0, 0.22, p);
      const tmp = defaultCamState(restFov);
      applyBeat(tmp, poisA[0], u, 0.62, 1);
      baseA.pos = [lerp(baseA.pos[0], tmp.pos[0], u), lerp(baseA.pos[1], tmp.pos[1], u), lerp(baseA.pos[2], tmp.pos[2], u)];
      baseA.target = [lerp(baseA.target[0], tmp.target[0], u), lerp(baseA.target[1], tmp.target[1], u), lerp(baseA.target[2], tmp.target[2], u)];
      baseA.fov = lerp(baseA.fov, tmp.fov, u);
      baseA.alpha = 1;
      baseB.alpha = 0;
    } else if (p < 0.42) {
      // Cut to Scene A POI 1
      const u = (p - 0.22) / 0.2;
      applyBeat(baseA, poisA[1 % poisA.length], u, 0.56, -1);
      baseA.alpha = 1;
      baseB.alpha = 0;
    } else if (p < 0.6) {
      // Rapid bridge beat: A POI 2 cross-dissolving into B POI 0 with matched motion vector!
      const u = (p - 0.42) / 0.18;
      applyBeat(baseA, poisA[2 % poisA.length], u, 0.52, 1);
      applyBeat(baseB, poisB[0], u, 0.52, 1);
      baseA.alpha = 1 - smoothstep(0.35, 0.75, u);
      baseB.alpha = smoothstep(0.25, 0.65, u);
    } else if (p < 0.8) {
      // Scene B POI 1
      const u = (p - 0.6) / 0.2;
      applyBeat(baseB, poisB[1 % poisB.length], u, 0.58, -1);
      baseA.alpha = 0;
      baseB.alpha = 1;
    } else {
      // Pull-out settle from Scene B POI 2 to full wide panorama
      const u = easeOutQuint((p - 0.8) / 0.2);
      const tmp = defaultCamState(restFov);
      applyBeat(tmp, poisB[2 % poisB.length], 0.5, 0.66, 1);
      baseB.pos = [lerp(tmp.pos[0], baseB.pos[0], u), lerp(tmp.pos[1], baseB.pos[1], u), lerp(tmp.pos[2], baseB.pos[2], u)];
      baseB.target = [lerp(tmp.target[0], baseB.target[0], u), lerp(tmp.target[1], baseB.target[1], u), lerp(tmp.target[2], baseB.target[2], u)];
      baseB.fov = lerp(tmp.fov, baseB.fov, u);
      baseA.alpha = 0;
      baseB.alpha = 1;
    }

    baseA.flash = flash;
    baseB.flash = flash;
    baseA.chroma = flash * 0.45;
    baseB.chroma = flash * 0.45;
    return { front: 'A', back: 'B', stateA: baseA, stateB: baseB };
  }

  if (type === 'ink') {
    // 4. INK-WASH XUAN-PAPER DISSOLVE:
    // Gentle painterly drift as wet ink bleeds along paper grain & tonal lines
    const t = easeInOutCubic(p);
    const drift = (t - 0.5) * 0.28 * (dir >= 0 ? 1 : -1);

    baseA.pos[0] += smoothstep(0, 0.5, p) * 0.16 * (dir >= 0 ? 1 : -1);
    baseA.pos[2] -= smoothstep(0, 0.7, p) * 0.35;
    baseA.fov = restFov * (1 - smoothstep(0, 0.7, p) * 0.08);
    baseA.inkProgress = smoothstep(0.12, 0.85, p);
    baseA.inkInvert = 0.0;
    baseA.alpha = 1.0;

    baseB.pos[0] -= (1 - smoothstep(0.3, 1.0, p)) * 0.16 * (dir >= 0 ? 1 : -1);
    baseB.pos[2] += (1 - easeOutQuint(smoothstep(0.18, 1.0, p))) * 0.4;
    baseB.fov = restFov * (1 - (1 - easeOutQuint(smoothstep(0.2, 1.0, p))) * 0.08);
    baseB.inkProgress = 1 - smoothstep(0.1, 0.82, p);
    baseB.inkInvert = 1.0;
    baseB.alpha = 1.0;

    // Slight atmospheric shift
    baseA.radialBlur = bellCurve(p, 0.2, 0.5, 0.8) * 0.12 + Math.abs(drift) * 0.02;

    // Render B beneath, A on top dissolving via ink mask
    return { front: 'A', back: 'B', stateA: baseA, stateB: baseB };
  }

  // 5. PORTAL DIVE ('portal'):
  // Camera accelerates forward through Scene A's hero window as near layers part outward,
  // diving seamlessly into Scene B's 3D space!
  const tDive = easeInOutCubic(p);
  const tA = smoothstep(0.0, 0.68, p);
  const tB = smoothstep(0.25, 1.0, p);

  baseA.pos = [
    lerp(baseA.pos[0], heroA.x * 0.4, tA),
    lerp(baseA.pos[1], heroA.y * 0.4, tA),
    lerp(baseA.pos[2], 2.25, easeInQuint(tA)),
  ];
  baseA.target = [lerp(baseA.target[0], heroA.x * 0.4, tA), lerp(baseA.target[1], heroA.y * 0.4, tA), -0.35];
  baseA.fov = restFov * (1 + easeInQuint(tA) * 0.26);
  baseA.portalProgress = smoothstep(0.16, 0.72, p);
  baseA.portalMode = 1.0;
  baseA.radialBlur = bellCurve(p, 0.12, 0.46, 0.72) * 0.32;
  baseA.chroma = bellCurve(p, 0.18, 0.48, 0.72) * 0.34;
  baseA.alpha = 1 - smootherstep(0.58, 0.78, p);
  baseA.focusUv = heroA.uv;

  // Incoming Scene B glides forward smoothly from deeper back
  const settleB = easeOutQuint(tB);
  baseB.pos = [
    lerp(heroB.x * 0.3, baseB.pos[0], settleB),
    lerp(heroB.y * 0.3, baseB.pos[1], settleB),
    lerp(BASE_CAM_Z + 1.4, baseB.pos[2], settleB),
  ];
  baseB.target = [lerp(heroB.x * 0.3, baseB.target[0], settleB), lerp(heroB.y * 0.3, baseB.target[1], settleB), -0.25];
  baseB.fov = restFov * lerp(0.76, 1.0, settleB);
  baseB.alpha = smootherstep(0.15, 0.52, p);
  baseB.radialBlur = bellCurve(p, 0.25, 0.52, 0.85) * 0.28;
  baseB.focusUv = heroB.uv;

  // Note: tDive ensures unused warning doesn't trigger if bundled tightly
  void tDive;
  return { front: 'A', back: 'B', stateA: baseA, stateB: baseB };
}
