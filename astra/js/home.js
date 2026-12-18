// Landing: 3D "sentinel cube" scene, illustrative event feed, quantum gauge.
(() => {
  const still = matchMedia('(prefers-reduced-motion: reduce)').matches;

  /* ---------- 3D scene: a lattice cube intercepting incoming transactions ---------- */
  const cv = document.getElementById('scene');
  if (cv) {
    const ctx = cv.getContext('2d');
    let W = 0, H = 0, dpr = 1, cx = 0, cy = 0, S = 1, visible = true;
    const resize = () => {
      dpr = Math.min(devicePixelRatio || 1, 2);
      W = cv.clientWidth; H = cv.clientHeight;
      cv.width = W * dpr; cv.height = H * dpr; ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      const wide = W > 900;
      cx = wide ? W * 0.72 : W * 0.5; cy = wide ? H * 0.5 : H * 0.34;
      S = Math.min(W, H) * (wide ? 0.21 : 0.17);
    };
    resize(); addEventListener('resize', resize);

    // Lattice points on the surface of a cube
    const pts = [], N = 7;
    for (let i = 0; i < N; i++) for (let j = 0; j < N; j++) for (let k = 0; k < N; k++) {
      if (i === 0 || j === 0 || k === 0 || i === N - 1 || j === N - 1 || k === N - 1) pts.push([i / (N - 1) * 2 - 1, j / (N - 1) * 2 - 1, k / (N - 1) * 2 - 1]);
    }
    const edges = [[0, 1], [1, 3], [3, 2], [2, 0], [4, 5], [5, 7], [7, 6], [6, 4], [0, 4], [1, 5], [2, 6], [3, 7]];
    const corners = [];
    for (const x of [-1, 1]) for (const y of [-1, 1]) for (const z of [-1, 1]) corners.push([x, y, z]);

    const rot = (p, a, b) => {
      let [x, y, z] = p;
      const ca = Math.cos(a), sa = Math.sin(a), cb = Math.cos(b), sb = Math.sin(b);
      [x, z] = [x * ca - z * sa, x * sa + z * ca];
      [y, z] = [y * cb - z * sb, y * sb + z * cb];
      return [x, y, z];
    };
    const proj = ([x, y, z]) => { const f = 7 / (7 + z); return [cx + x * S * f, cy + y * S * f, f]; };

    // Incoming transactions
    const parts = [];
    const spawn = () => {
      const ang = Math.random() * Math.PI * 2, r = Math.max(W, H) * 0.75;
      parts.push({ x: cx + Math.cos(ang) * r, y: cy + Math.sin(ang) * r, bad: Math.random() < 0.22, t: 0, state: 'in', vx: 0, vy: 0, life: 1 });
    };
    let a = 0.6, b = -0.45, last = 0, flash = 0;
    const frame = (now) => {
      const dt = Math.min(50, now - (last || now)); last = now;
      if (!still) { a += dt * 0.00018; b = -0.45 + Math.sin(now * 0.0002) * 0.12; }
      ctx.clearRect(0, 0, W, H);

      // shield halo
      const R = S * 1.95;
      ctx.beginPath(); ctx.arc(cx, cy, R, 0, Math.PI * 2);
      ctx.strokeStyle = `rgba(244,244,242,${0.05 + flash * 0.25})`; ctx.lineWidth = 1; ctx.stroke();
      ctx.beginPath(); ctx.arc(cx, cy, R * 1.35, 0, Math.PI * 2);
      ctx.strokeStyle = 'rgba(244,244,242,.03)'; ctx.stroke();
      flash *= 0.94;

      // particles
      if (!still && Math.random() < dt * 0.012 && parts.length < 70) spawn();
      for (let i = parts.length - 1; i >= 0; i--) {
        const p = parts[i];
        const dx = cx - p.x, dy = cy - p.y, d = Math.hypot(dx, dy);
        if (p.state === 'in') {
          const sp = 0.16 * dt;
          p.x += dx / d * sp; p.y += dy / d * sp;
          if (d < R) {
            if (p.bad) { p.state = 'out'; p.vx = -dx / d * 0.22; p.vy = -dy / d * 0.22; flash = 1; }
            else p.state = 'absorb';
          }
        } else if (p.state === 'out') { p.x += p.vx * dt; p.y += p.vy * dt; p.life -= dt * 0.0012; }
        else { p.x += dx * 0.08; p.y += dy * 0.08; p.life -= dt * 0.004; }
        if (p.life <= 0) { parts.splice(i, 1); continue; }
        const red = p.bad && p.state !== 'in';
        ctx.fillStyle = red ? `rgba(248,113,113,${p.life})` : p.bad ? 'rgba(244,244,242,.55)' : `rgba(244,244,242,${0.55 * p.life})`;
        ctx.beginPath(); ctx.arc(p.x, p.y, red ? 2.4 : 1.6, 0, Math.PI * 2); ctx.fill();
        if (p.state === 'in') { // short trail
          ctx.strokeStyle = 'rgba(244,244,242,.12)'; ctx.lineWidth = 1;
          ctx.beginPath(); ctx.moveTo(p.x, p.y); ctx.lineTo(p.x - dx / d * 18, p.y - dy / d * 18); ctx.stroke();
        }
      }

      // cube lattice
      const P = pts.map((p) => proj(rot(p, a, b)));
      for (const [x, y, f] of P) {
        const s = f * 1.5;
        ctx.fillStyle = `rgba(244,244,242,${0.25 + (f - 0.8) * 1.6})`;
        ctx.fillRect(x - s / 2, y - s / 2, s, s);
      }
      const C = corners.map((p) => proj(rot(p, a, b)));
      ctx.strokeStyle = 'rgba(244,244,242,.55)'; ctx.lineWidth = 1.2;
      ctx.beginPath();
      for (const [i, j] of edges) { ctx.moveTo(C[i][0], C[i][1]); ctx.lineTo(C[j][0], C[j][1]); }
      ctx.stroke();

      if (!still && visible) requestAnimationFrame(frame);
    };
    new IntersectionObserver(([e]) => { const was = visible; visible = e.isIntersecting; if (visible && !was && !still) requestAnimationFrame(frame); }).observe(cv);
    requestAnimationFrame(frame);
  }

  /* ---------- Illustrative event feed ---------- */
  const feed = document.getElementById('feed');
  if (feed) {
    const hex = () => '0x' + Array.from({ length: 4 }, () => Math.floor(Math.random() * 16).toString(16)).join('') + '…' + Array.from({ length: 4 }, () => Math.floor(Math.random() * 16).toString(16)).join('');
    const evs = [
      ['block', '✕', 'Autorisation illimitée vers un wallet', () => `approve · spender ${hex()}`, 'Bloquée'],
      ['pass', '✓', 'Envoi de 0,25 ETH', () => `vers ${hex()} · destination connue`, 'Sûre'],
      ['block', '✕', 'Adresse empoisonnée', () => `imite ${hex()} · 4 + 4 caractères`, 'Bloquée'],
      ['warn', '!', 'Contrat non vérifié', () => `appel ${hex()} · code non publié`, 'Prudence'],
      ['pass', '✓', 'Révocation d\'autorisation', () => `approve(0) · ${hex()}`, 'Sûre'],
      ['block', '✕', 'setApprovalForAll', () => `collection entière · opérateur ${hex()}`, 'Bloquée'],
      ['warn', '!', 'Signature Permit', () => `token · spender ${hex()}`, 'Prudence'],
      ['block', '✕', 'La simulation échoue', () => 'execution reverted · frais perdus évités', 'Bloquée'],
    ];
    let i = 0;
    const push = () => {
      const [cls, ic, title, sub, tag] = evs[i++ % evs.length];
      const el = document.createElement('div');
      el.className = `ev ${cls}`;
      el.innerHTML = `<span class="ic">${ic}</span><div><b></b><small></small></div><span class="tag"></span>`;
      el.querySelector('b').textContent = title; el.querySelector('small').textContent = sub(); el.querySelector('.tag').textContent = tag;
      feed.prepend(el);
      while (feed.children.length > 7) feed.lastChild.remove();
    };
    for (let k = 0; k < 5; k++) push();
    if (!still) setInterval(push, 2600);
  }

  /* ---------- Gauge ---------- */
  const arc = document.getElementById('gArc'), val = document.getElementById('gVal');
  if (arc && val) {
    const target = 90, C = 326.7;
    const run = () => {
      const t0 = performance.now();
      const step = (now) => {
        const k = Math.min(1, (now - t0) / 1400), e = 1 - Math.pow(1 - k, 3), v = Math.round(target * e);
        arc.style.strokeDashoffset = String(C * (1 - v / 100)); val.textContent = v;
        if (k < 1) requestAnimationFrame(step);
      };
      requestAnimationFrame(step);
    };
    new IntersectionObserver(([e], o) => { if (e.isIntersecting) { run(); o.disconnect(); } }, { threshold: 0.5 }).observe(arc.closest('.q-card'));
  }
})();
