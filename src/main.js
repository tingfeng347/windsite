import './style.css';
import { SCENES } from './scenes.js';
import { TRANSITION_META } from './choreography.js';
import { WorldEngine } from './engine.js';

const BASE_URL = import.meta.env.BASE_URL || './';
const $ = (id) => document.getElementById(id);

const canvas = $('stage');
const loader = $('loader');
const counterEl = $('scene-counter');
const badgeEl = $('transition-badge');
const transLabelEl = $('transition-label');
const placeEl = $('scene-place');
const coordEl = $('scene-coord');
const titleEl = $('scene-title');
const lineEl = $('scene-line');
const progressFill = $('progress-fill');
const railEl = $('rail');
const hintEl = $('hint');
const atlasEl = $('atlas');
const atlasGrid = $('atlas-grid');
const btnTour = $('btn-tour');
const btnBullet = $('btn-bullet');
const btnAtlas = $('btn-atlas');
const btnAtlasClose = $('btn-atlas-close');
const btnLang = $('btn-lang');
const btnZen = $('btn-zen');
const btnUnzen = $('btn-unzen');
const selectEffect = $('select-effect');
const sliderRelief = $('slider-relief');

let lang = 'zh';
let activeIndex = 0;
let lastTransitionType = 'ink';
let isTransitioning = false;
let hintDismissed = false;

function dismissHint() {
  if (hintDismissed) return;
  hintDismissed = true;
  hintEl.classList.add('is-hidden');
}

// Build right timeline rail
const railButtons = SCENES.map((s, i) => {
  const btn = document.createElement('button');
  btn.className = 'rail-item';
  btn.type = 'button';
  btn.setAttribute('aria-label', `${s.zh} ${s.en}`);
  btn.innerHTML = `<span class="rail-label">${String(i + 1).padStart(2, '0')} · ${s.zh}</span><span class="rail-dot"></span>`;
  btn.addEventListener('click', () => {
    dismissHint();
    engine.jumpToScene(i);
  });
  railEl.appendChild(btn);
  return btn;
});

// Build Atlas cards (lightweight 96px thumbs -> swap to full 2560w webp lazily if opened)
const atlasCards = SCENES.map((s, i) => {
  const card = document.createElement('button');
  card.className = 'atlas-card';
  card.type = 'button';
  card.innerHTML = `
    <img src="${BASE_URL}scenes/${s.id}-thumb.webp" data-full="${BASE_URL}scenes/${s.id}.webp" alt="${s.en}" loading="lazy" />
    <div class="atlas-card-info">
      <div class="atlas-card-num">${String(i + 1).padStart(2, '0')} · ${s.coord}</div>
      <div class="atlas-card-title">${s.zh}</div>
      <div class="atlas-card-place">${s.place}</div>
    </div>
  `;
  card.addEventListener('click', () => {
    toggleAtlas(false);
    dismissHint();
    engine.jumpToScene(i);
  });
  atlasGrid.appendChild(card);
  return card;
});

function renderText() {
  const s = SCENES[activeIndex];
  counterEl.textContent = `${String(activeIndex + 1).padStart(2, '0')} / ${SCENES.length}`;
  placeEl.textContent = s.place;
  coordEl.textContent = s.coord;
  titleEl.textContent = lang === 'zh' ? s.zh : s.en;
  lineEl.textContent = lang === 'zh' ? s.line : s.lineEn;

  const tm = TRANSITION_META[lastTransitionType] || TRANSITION_META.dolly;
  transLabelEl.textContent = lang === 'zh' ? `${tm.zh} · ${tm.en.toUpperCase()}` : tm.en.toUpperCase();

  document.querySelectorAll('[data-zh][data-en]').forEach((el) => {
    el.textContent = lang === 'zh' ? el.dataset.zh : el.dataset.en;
  });

  railButtons.forEach((btn, i) => {
    btn.classList.toggle('is-active', i === activeIndex);
    const lbl = btn.querySelector('.rail-label');
    if (lbl) lbl.textContent = `${String(i + 1).padStart(2, '0')} · ${lang === 'zh' ? SCENES[i].zh : SCENES[i].en}`;
  });

  atlasCards.forEach((card, i) => {
    card.classList.toggle('is-current', i === activeIndex);
    const t = card.querySelector('.atlas-card-title');
    if (t) t.textContent = lang === 'zh' ? SCENES[i].zh : SCENES[i].en;
  });
}

function toggleAtlas(force) {
  const open = force !== undefined ? force : !atlasEl.classList.contains('is-open');
  atlasEl.classList.toggle('is-open', open);
  atlasEl.setAttribute('aria-hidden', String(!open));
  if (open) {
    // Upgrade thumbnails in atlas to crisp webp when opened
    atlasGrid.querySelectorAll('img[data-full]').forEach((img) => {
      if (img.dataset.loaded) return;
      img.dataset.loaded = '1';
      img.src = img.dataset.full;
    });
  }
}

const engine = new WorldEngine(canvas, {
  isModalOpen: () => atlasEl.classList.contains('is-open'),
  onReady: () => {
    loader.classList.add('is-done');
    renderText();
  },
  onAutoTourChange: (on) => {
    btnTour.classList.toggle('is-on', on);
  },
  onStateChange: ({ index, transitionType, transitioning }) => {
    activeIndex = index;
    lastTransitionType = transitionType;
    isTransitioning = transitioning;

    badgeEl.classList.toggle('is-active', transitioning);
    $('caption').classList.toggle('is-transitioning', transitioning);
    if (transitioning) dismissHint();
    renderText();
  },
  onProgress: (index, frac) => {
    // Show scene progression across the whole 17-scene cycle
    const overall = ((index + (frac > 0.5 ? frac - 1 : frac)) / SCENES.length) * 100;
    const pct = Math.max(4, ((overall % 100) + 100) % 100);
    progressFill.style.width = `${isTransitioning ? Math.max(8, frac * 100) : pct}%`;
  },
});

// Controls
btnTour.addEventListener('click', () => {
  btnTour.blur();
  dismissHint();
  engine.setAutoTour(!engine.autoTour);
});

let bulletLocked = false;
btnBullet.addEventListener('click', () => {
  btnBullet.blur();
  dismissHint();
  bulletLocked = !bulletLocked;
  btnBullet.classList.toggle('is-on', bulletLocked);
  engine.setBulletInspect(bulletLocked);
});

selectEffect.addEventListener('change', (e) => {
  selectEffect.blur();
  engine.setTransitionMode(e.target.value);
});

sliderRelief.addEventListener('input', (e) => {
  engine.setRelief(parseFloat(e.target.value));
});

btnAtlas.addEventListener('click', () => toggleAtlas());
btnAtlasClose.addEventListener('click', () => toggleAtlas(false));

btnLang.addEventListener('click', () => {
  lang = lang === 'zh' ? 'en' : 'zh';
  renderText();
});

function toggleZen(force) {
  const on = force !== undefined ? force : !document.body.classList.contains('is-zen');
  document.body.classList.toggle('is-zen', on);
}

btnZen.addEventListener('click', () => toggleZen());
btnUnzen.addEventListener('click', () => toggleZen(false));

canvas.addEventListener('pointerdown', dismissHint);

// Keyboard navigation
window.addEventListener('keydown', (e) => {
  if (e.key === 'Escape') {
    if (atlasEl.classList.contains('is-open')) toggleAtlas(false);
    else if (document.body.classList.contains('is-zen')) toggleZen(false);
    return;
  }
  if (atlasEl.classList.contains('is-open')) return;

  if (e.key === 'ArrowDown' || e.key === 'ArrowRight' || e.key === 'j' || e.key === 'PageDown') {
    e.preventDefault();
    dismissHint();
    engine.stepScene(1);
  } else if (e.key === 'ArrowUp' || e.key === 'ArrowLeft' || e.key === 'k' || e.key === 'PageUp') {
    e.preventDefault();
    dismissHint();
    engine.stepScene(-1);
  } else if (e.key === ' ') {
    e.preventDefault();
    if (!e.repeat) {
      dismissHint();
      btnBullet.classList.add('is-on');
      engine.setBulletInspect(true);
    }
  } else if (e.key.toLowerCase() === 'p') {
    engine.setAutoTour(!engine.autoTour);
  } else if (e.key.toLowerCase() === 'g') {
    toggleAtlas();
  } else if (e.key.toLowerCase() === 'h') {
    toggleZen();
  } else if (e.key.toLowerCase() === 'l') {
    lang = lang === 'zh' ? 'en' : 'zh';
    renderText();
  }
});

window.addEventListener('keyup', (e) => {
  if (e.key === ' ') {
    if (!bulletLocked) {
      btnBullet.classList.remove('is-on');
      engine.setBulletInspect(false);
    }
  }
});

renderText();
