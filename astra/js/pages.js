// Sub-pages: 3D header shapes, the "how it works" stack, the gauge, docs table of contents.
(() => {
  const still = matchMedia('(prefers-reduced-motion: reduce)').matches;

  /* ---------- 3D wireframe in page headers (follows the pointer) ---------- */
  document.querySelectorAll('canvas.phero-3d').forEach((cv) => {
    const ctx = cv.getContext('2d'); let W, H, mx = 0, my = 0, t = 0, last = 0;
    const fit = () => { const d = Math.min(devicePixelRatio || 1, 2); W = cv.clientWidth; H = cv.clientHeight; cv.width = W * d; cv.height = H * d; ctx.setTransform(d, 0, 0, d, 0, 0); };
    fit(); addEventListener('resize', fit);
    addEventListener('pointermove', (e) => { mx = e.clientX / innerWidth * 2 - 1; my = e.clientY / innerHeight * 2 - 1; });
    const pts = [], lines = [];
    if (cv.dataset.shape === 'shield') { // lat/long sphere
      const M = 14, N = 22;
      for (let i = 1; i < M; i++) for (let j = 0; j < N; j++) { const th = i / M * Math.PI, ph = j / N * 6.2832; pts.push([Math.sin(th) * Math.cos(ph), Math.cos(th), Math.sin(th) * Math.sin(ph)]); }
      for (let i = 0; i < M - 1; i++) for (let j = 0; j < N; j++) { lines.push([i * N + j, i * N + (j + 1) % N]); if (i < M - 2) lines.push([i * N + j, (i + 1) * N + j]); }
    } else { // stacked slabs
      for (let l = 0; l < 4; l++) { const y = -0.75 + l * 0.5, b = pts.length; for (const [x, z] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) pts.push([x * 0.9, y, z * 0.9]); for (let k = 0; k < 4; k++) lines.push([b + k, b + (k + 1) % 4]); if (l) for (let k = 0; k < 4; k++) lines.push([b + k, b + k - 4]); }
    }
    const frame = (now) => {
      const dt = Math.min(50, now - (last || now)); last = now; if (!still) t += dt * 0.00025;
      const a = t + mx * 0.6, b = -0.45 + my * 0.3, S = Math.min(W, H) * 0.34;
      ctx.clearRect(0, 0, W, H);
      const P = pts.map(([x, y, z]) => { const ca = Math.cos(a), sa = Math.sin(a), cb = Math.cos(b), sb = Math.sin(b); [x, z] = [x * ca - z * sa, x * sa + z * ca]; [y, z] = [y * cb - z * sb, y * sb + z * cb]; const f = 4 / (4 + z); return [W / 2 + x * S * f, H / 2 + y * S * f, f]; });
      for (const [i, j] of lines) { ctx.strokeStyle = `rgba(244,244,242,${Math.max(0.05, (P[i][2] + P[j][2]) / 2 - 0.72)})`; ctx.lineWidth = 1; ctx.beginPath(); ctx.moveTo(P[i][0], P[i][1]); ctx.lineTo(P[j][0], P[j][1]); ctx.stroke(); }
      for (const [x, y, f] of P) { ctx.fillStyle = `rgba(244,244,242,${f - 0.55})`; ctx.fillRect(x - 1.2, y - 1.2, 2.4, 2.4); }
      if (!still) requestAnimationFrame(frame);
    };
    requestAnimationFrame(frame);
  });

  /* ---------- how it works: steps drive the exploded stack ---------- */
  const steps = document.getElementById('howSteps'), stack = document.getElementById('stack');
  if (steps && stack) {
    const set = (i) => { [...steps.children].forEach((li, k) => li.classList.toggle('on', k === i)); [...stack.children].forEach((l, k) => l.classList.toggle('on', k === i)); };
    [...steps.children].forEach((li, i) => { li.addEventListener('pointerenter', () => set(i)); li.tabIndex = 0; li.addEventListener('focus', () => set(i)); });
    const io = new IntersectionObserver((es) => es.forEach((e) => { if (e.isIntersecting) set(+e.target.dataset.i); }), { rootMargin: '-45% 0px -45% 0px' });
    [...steps.children].forEach((li) => io.observe(li));
  }

  /* ---------- gauge ---------- */
  const arc = document.getElementById('gArc'), val = document.getElementById('gVal');
  if (arc && val) {
    const C = 326.7, run = () => { const t0 = performance.now(); const step = (now) => { const k = Math.min(1, (now - t0) / 1400), v = Math.round(90 * (1 - Math.pow(1 - k, 3))); arc.style.strokeDashoffset = String(C * (1 - v / 100)); val.textContent = v; if (k < 1) requestAnimationFrame(step); }; requestAnimationFrame(step); };
    new IntersectionObserver(([e], o) => { if (e.isIntersecting) { run(); o.disconnect(); } }, { threshold: 0.5 }).observe(arc.closest('.q-card'));
  }

  /* ---------- docs: highlight the current section ---------- */
  const toc = document.getElementById('toc');
  if (toc) {
    const links = [...toc.querySelectorAll('a')];
    const io = new IntersectionObserver((es) => es.forEach((e) => { if (e.isIntersecting) links.forEach((a) => a.classList.toggle('on', a.getAttribute('href') === '#' + e.target.id)); }), { rootMargin: '-20% 0px -70% 0px' });
    document.querySelectorAll('.doc section').forEach((s) => io.observe(s));
  }
})();
