import './hub.css';

// Allow direct query parameter routing: ?demo=embodied or ?demo=panorama
const params = new URLSearchParams(window.location.search);
const demo = params.get('demo');
if (demo === 'embodied') {
  window.location.replace('./embodied.html');
} else if (demo === 'panorama') {
  window.location.replace('./panorama.html');
}

// Keyboard shortcuts: 1 -> Embodied AI, 2 -> World Panorama
window.addEventListener('keydown', (e) => {
  if (e.key === '1') window.location.href = './embodied.html';
  else if (e.key === '2') window.location.href = './panorama.html';
});

// Lightweight interactive LiDAR ring & exploded schematic preview on left portal
const canvas = document.getElementById('hub-lidar-canvas');
if (canvas) {
  const ctx = canvas.getContext('2d');
  let w = 0;
  let h = 0;
  let mx = 0.5;
  let my = 0.45;
  const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  function resize() {
    const rect = canvas.parentElement.getBoundingClientRect();
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    w = rect.width;
    h = rect.height;
    canvas.width = Math.max(1, Math.floor(w * dpr));
    canvas.height = Math.max(1, Math.floor(h * dpr));
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }

  resize();
  window.addEventListener('resize', resize);
  canvas.parentElement.addEventListener('pointermove', (e) => {
    const r = canvas.parentElement.getBoundingClientRect();
    mx = (e.clientX - r.left) / Math.max(1, r.width);
    my = (e.clientY - r.top) / Math.max(1, r.height);
  });

  function draw(now) {
    const t = reduced ? 0 : now * 0.001;
    ctx.clearRect(0, 0, w, h);

    const cx = w * (0.52 + (mx - 0.5) * 0.06);
    const cy = h * (0.36 + (my - 0.45) * 0.06);

    // Clean optical calibration reticle (no particles)
    for (let r = 0; r < 3; r++) {
      const rad = 64 + r * 46 + Math.sin(t * 1.1 + r) * 3;
      ctx.beginPath();
      ctx.arc(cx, cy, rad, 0, Math.PI * 2);
      ctx.strokeStyle = r === 1 ? 'rgba(255, 107, 43, 0.32)' : 'rgba(56, 189, 248, 0.16)';
      ctx.lineWidth = r === 1 ? 1.4 : 1;
      ctx.setLineDash(r % 2 === 0 ? [4, 7] : []);
      ctx.stroke();
    }
    ctx.setLineDash([]);

    if (!reduced) requestAnimationFrame(draw);
  }

  requestAnimationFrame(draw);
}
