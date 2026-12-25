(() => {
  const STORAGE_KEY = 'quickmark_festive_enabled_v1';

  const canvas = document.getElementById('snowCanvas');
  const btnToggle = document.getElementById('btnFestiveToggle');
  const backdropEl = document.getElementById('festiveBackdrop');
  const greetingEl = document.getElementById('festiveGreeting');

  if (!canvas) return;

  const ctx = canvas.getContext('2d', { alpha: true });
  const reducedMotion = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  let enabled = true;
  try {
    const saved = localStorage.getItem(STORAGE_KEY);
    if (saved === '0') enabled = false;
  } catch {
    // ignore storage restrictions
  }

  // Pre-rendered offscreen sprites for silky-smooth, zero-jank 60/120fps snow
  function createBokehSprite(size, inner, mid, outer) {
    const c = document.createElement('canvas');
    c.width = size;
    c.height = size;
    const g = c.getContext('2d');
    const r = size / 2;
    const grad = g.createRadialGradient(r, r, 0, r, r, r);
    grad.addColorStop(0, inner);
    grad.addColorStop(0.45, mid);
    grad.addColorStop(1, outer);
    g.fillStyle = grad;
    g.fillRect(0, 0, size, size);
    return c;
  }

  function createCrystalSprite(size) {
    const c = document.createElement('canvas');
    c.width = size;
    c.height = size;
    const g = c.getContext('2d');
    const r = size / 2;
    const arm = r * 0.68;

    g.translate(r, r);
    // Soft ambient halo so light crystal stands out gently on ivory paper
    const halo = g.createRadialGradient(0, 0, 0, 0, 0, r);
    halo.addColorStop(0, 'rgba(148, 178, 212, 0.28)');
    halo.addColorStop(0.55, 'rgba(255, 255, 255, 0.16)');
    halo.addColorStop(1, 'rgba(255, 255, 255, 0)');
    g.fillStyle = halo;
    g.fillRect(-r, -r, size, size);

    g.strokeStyle = 'rgba(125, 152, 184, 0.78)';
    g.lineWidth = Math.max(1.2, size * 0.036);
    g.lineCap = 'round';
    for (let i = 0; i < 6; i++) {
      g.beginPath();
      g.moveTo(0, 0);
      g.lineTo(0, -arm);
      // Tiny feather ticks
      g.moveTo(0, -arm * 0.6);
      g.lineTo(-arm * 0.22, -arm * 0.78);
      g.moveTo(0, -arm * 0.6);
      g.lineTo(arm * 0.22, -arm * 0.78);
      g.stroke();
      g.rotate(Math.PI / 3);
    }
    return c;
  }

  const sprites = {
    far: createBokehSprite(24, 'rgba(116, 148, 184, 0.62)', 'rgba(176, 202, 228, 0.28)', 'rgba(255, 255, 255, 0)'),
    mid: createBokehSprite(32, 'rgba(255, 255, 255, 0.98)', 'rgba(130, 168, 210, 0.46)', 'rgba(200, 220, 240, 0)'),
    gold: createBokehSprite(28, 'rgba(245, 188, 66, 0.88)', 'rgba(234, 179, 8, 0.30)', 'rgba(254, 240, 138, 0)'),
    crystal: createCrystalSprite(44),
  };

  let flakes = [];
  let rafId = null;
  let lastTime = 0;
  let width = 0;
  let height = 0;

  function randomFlake(randomY = true) {
    const roll = Math.random();
    let kind;
    let drawSize;
    let speedY;
    let driftAmp;
    let alpha;

    if (roll < 0.46) {
      // Far gentle mist flake
      kind = 'far';
      drawSize = 6 + Math.random() * 5;
      speedY = 7 + Math.random() * 7;
      driftAmp = 6 + Math.random() * 10;
      alpha = 0.45 + Math.random() * 0.26;
    } else if (roll < 0.78) {
      // Mid soft luminous snow bokeh
      kind = 'mid';
      drawSize = 9 + Math.random() * 6.5;
      speedY = 12 + Math.random() * 9;
      driftAmp = 10 + Math.random() * 15;
      alpha = 0.62 + Math.random() * 0.28;
    } else if (roll < 0.89) {
      // Rare warm golden starlight speck echoing the tree star & lanterns
      kind = 'gold';
      drawSize = 9 + Math.random() * 5.5;
      speedY = 9 + Math.random() * 8;
      driftAmp = 8 + Math.random() * 12;
      alpha = 0.5 + Math.random() * 0.32;
    } else {
      // Delicate tumbling crystal flake
      kind = 'crystal';
      drawSize = 12 + Math.random() * 6;
      speedY = 14 + Math.random() * 10;
      driftAmp = 12 + Math.random() * 16;
      alpha = 0.54 + Math.random() * 0.26;
    }

    return {
      x: Math.random() * Math.max(1, width),
      y: randomY ? Math.random() * Math.max(1, height) : -drawSize - Math.random() * 28,
      size: drawSize,
      speedY,
      driftAmp,
      driftFreq: 0.26 + Math.random() * 0.36,
      phase: Math.random() * Math.PI * 2,
      rotation: Math.random() * Math.PI * 2,
      rotSpeed: (Math.random() - 0.5) * 0.28,
      twinkleFreq: 0.7 + Math.random() * 1.1,
      alpha,
      kind,
    };
  }

  function resizeCanvas() {
    const rect = canvas.getBoundingClientRect();
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    width = Math.max(1, rect.width);
    height = Math.max(1, rect.height);
    canvas.width = Math.round(width * dpr);
    canvas.height = Math.round(height * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    // Subtle, serene amount of snow ("little snow")
    const targetCount = Math.min(54, Math.max(28, Math.round((width * height) / 15500)));
    while (flakes.length < targetCount) flakes.push(randomFlake(true));
    if (flakes.length > targetCount) flakes.length = targetCount;
  }

  function step(now) {
    if (!enabled) return;
    if (!lastTime) lastTime = now;
    const dt = Math.min(0.05, (now - lastTime) / 1000);
    lastTime = now;

    ctx.clearRect(0, 0, width, height);
    const t = now / 1000;
    // Gentle rolling winter breeze
    const globalWind = Math.sin(t * 0.14) * 5.5 + Math.cos(t * 0.06) * 2.5;

    for (let i = 0; i < flakes.length; i++) {
      const f = flakes[i];
      if (!reducedMotion) {
        f.y += f.speedY * dt;
        const sway = Math.sin(t * f.driftFreq + f.phase) * f.driftAmp;
        f.x += (globalWind + sway) * dt;
        f.rotation += f.rotSpeed * dt;
      }

      if (f.y > height + f.size + 10) {
        flakes[i] = randomFlake(false);
        continue;
      }
      if (f.x < -f.size - 16) f.x = width + f.size;
      if (f.x > width + f.size + 16) f.x = -f.size;

      // Smooth fade-in at top edge and gentle dissolve at bottom
      let edgeFade = 1;
      if (f.y < 48) edgeFade = Math.max(0, (f.y + f.size) / (48 + f.size));
      else if (f.y > height - 64) edgeFade = Math.max(0, (height - f.y) / 64);

      const twinkle = f.kind === 'gold'
        ? 0.65 + 0.35 * Math.sin(t * f.twinkleFreq + f.phase)
        : 0.9 + 0.1 * Math.sin(t * f.twinkleFreq + f.phase);

      ctx.globalAlpha = f.alpha * edgeFade * twinkle;
      const sprite = sprites[f.kind];
      const half = f.size / 2;

      if (f.kind === 'crystal') {
        ctx.save();
        ctx.translate(f.x, f.y);
        ctx.rotate(f.rotation);
        ctx.drawImage(sprite, -half, -half, f.size, f.size);
        ctx.restore();
      } else {
        ctx.drawImage(sprite, f.x - half, f.y - half, f.size, f.size);
      }
    }

    ctx.globalAlpha = 1;

    if (!reducedMotion) {
      rafId = requestAnimationFrame(step);
    }
  }

  function applyState() {
    document.body.classList.toggle('theme-festive', enabled);
    if (backdropEl) backdropEl.classList.toggle('hidden', !enabled);
    if (greetingEl) greetingEl.classList.toggle('hidden', !enabled);
    canvas.classList.toggle('hidden', !enabled);
    if (btnToggle) {
      btnToggle.classList.toggle('active', enabled);
      btnToggle.setAttribute('aria-pressed', String(enabled));
      btnToggle.title = enabled ? 'Turn off winter background & snow' : 'Turn on winter background & snow';
    }

    if (rafId) {
      cancelAnimationFrame(rafId);
      rafId = null;
    }

    if (enabled) {
      resizeCanvas();
      lastTime = 0;
      rafId = requestAnimationFrame(step);
    } else {
      ctx.clearRect(0, 0, width, height);
    }
  }

  if (btnToggle) {
    btnToggle.addEventListener('click', () => {
      enabled = !enabled;
      try {
        localStorage.setItem(STORAGE_KEY, enabled ? '1' : '0');
      } catch {
        // ignore
      }
      applyState();
    });
  }

  window.addEventListener('resize', () => {
    if (enabled) resizeCanvas();
  });

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', applyState);
  } else {
    applyState();
  }
})();
