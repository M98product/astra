// Shared: header, mobile menu, scroll reveal, toast, page transitions, 3D tilt.
(() => {
  const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const fine = matchMedia('(hover: hover) and (pointer: fine)').matches;
  const bar = document.getElementById('bar');
  const onScroll = () => bar && bar.classList.toggle('scrolled', scrollY > 8);
  addEventListener('scroll', onScroll, { passive: true }); onScroll();

  const btn = document.getElementById('menuBtn'), nav = document.getElementById('nav');
  if (btn && nav) {
    btn.addEventListener('click', () => { const o = nav.classList.toggle('open'); btn.setAttribute('aria-expanded', o); });
    nav.addEventListener('click', (e) => { if (e.target.closest('a')) { nav.classList.remove('open'); btn.setAttribute('aria-expanded', false); } });
  }

  const els = document.querySelectorAll('[data-reveal]');
  if ('IntersectionObserver' in window) {
    const io = new IntersectionObserver((es) => es.forEach((e) => { if (e.isIntersecting) { e.target.classList.add('in'); io.unobserve(e.target); } }), { rootMargin: '0px 0px -8% 0px' });
    els.forEach((el) => io.observe(el));
  } else els.forEach((el) => el.classList.add('in'));

  let tt;
  window.toast = (msg) => {
    const t = document.getElementById('toast'); if (!t) return;
    t.textContent = msg; t.classList.add('on'); clearTimeout(tt); tt = setTimeout(() => t.classList.remove('on'), 2200);
  };

  /* ---------- background effects on every page: moving grid, drifting light, dust with depth, cursor glow ---------- */
  {
    const home = location.pathname === '/' || location.pathname === '/index.html'; // full effects on the home page only
    const fx = document.createElement('div'); fx.className = home ? 'fx' : 'fx lite'; fx.setAttribute('aria-hidden', 'true');
    fx.innerHTML = '<div class="fx-grid"></div><div class="fx-blob a"></div><div class="fx-blob b"></div><canvas></canvas><div class="fx-glow"></div><div class="fx-grain"></div><div class="fx-vig"></div>';
    document.body.prepend(fx);
    const cv = fx.querySelector('canvas'), ctx = cv.getContext('2d'), glow = fx.querySelector('.fx-glow');
    let W = 0, H = 0, gx = innerWidth / 2, gy = innerHeight / 2, tx = gx, ty = gy, last = 0, sy = scrollY;
    const fit = () => { const d = Math.min(devicePixelRatio || 1, 1.5); W = innerWidth; H = innerHeight; cv.width = W * d; cv.height = H * d; ctx.setTransform(d, 0, 0, d, 0, 0); };
    fit(); addEventListener('resize', fit);
    const N = home ? Math.round(Math.min(150, innerWidth / 11)) : 26;
    const D = Array.from({ length: N }, () => ({ x: Math.random(), y: Math.random(), z: 0.15 + Math.random() * 0.85, s: Math.random() * 6.28, v: 0.004 + Math.random() * 0.012 }));
    addEventListener('pointermove', (e) => { tx = e.clientX; ty = e.clientY; glow.style.opacity = '1'; }, { passive: true });
    document.addEventListener('pointerleave', () => { glow.style.opacity = '0'; });
    addEventListener('scroll', () => { sy = scrollY; }, { passive: true });
    const draw = (now) => {
      const dt = Math.min(50, now - (last || now)) / 1000; last = now;
      gx += (tx - gx) * 0.09; gy += (ty - gy) * 0.09;
      glow.style.transform = `translate(${gx}px,${gy}px)`;
      ctx.clearRect(0, 0, W, H);
      const mx = (gx / W - 0.5), my = (gy / H - 0.5);
      for (const p of D) {
        p.y -= p.v * dt * (0.4 + p.z); p.s += dt * (0.6 + p.z); if (p.y < -0.05) { p.y = 1.05; p.x = Math.random(); }
        const x = ((p.x + Math.sin(p.s * 0.3) * 0.01 - mx * 0.05 * p.z) % 1 + 1) % 1 * W;
        const y = (((p.y * H - sy * 0.25 * p.z - my * 40 * p.z) % (H * 1.1)) + H * 1.1) % (H * 1.1) - H * 0.05;
        // brighter near the cursor
        const dx = x - gx, dy = y - gy, near = Math.max(0, 1 - Math.sqrt(dx * dx + dy * dy) / 260);
        const a = (0.1 + p.z * 0.28) * (0.6 + 0.4 * Math.sin(p.s * 2)) + (home ? near * 0.55 : 0), r = 0.5 + p.z * 1.3 + (home ? near * 1.2 : 0);
        ctx.fillStyle = `rgba(244,244,242,${Math.min(1, a)})`; ctx.beginPath(); ctx.arc(x, y, r, 0, 6.283); ctx.fill();
        if (home && near > 0.35) { ctx.strokeStyle = `rgba(244,244,242,${(near - 0.35) * 0.35})`; ctx.lineWidth = 0.6; ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(gx, gy); ctx.stroke(); }
      }
      if (!still && !document.hidden) requestAnimationFrame(draw);
    };
    document.addEventListener('visibilitychange', () => { if (!document.hidden && !still) { last = 0; requestAnimationFrame(draw); } });
    requestAnimationFrame(draw);
  }

  /* ---------- CA chip in the header (value comes from js/config.js) ---------- */
  const slot = document.querySelector('.bar-r');
  if (slot) {
    const ca = String((window.ASTRA && window.ASTRA.ca) || '').trim();
    const b = document.createElement('button');
    b.type = 'button'; b.className = 'ca' + (ca ? '' : ' soon');
    const short = ca.length > 14 ? `${ca.slice(0, 6)}…${ca.slice(-4)}` : ca;
    b.innerHTML = '<b>CA</b><span></span><svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"><rect x="5.5" y="5.5" width="8" height="8" rx="1.8"/><path d="M10.5 5.5V4a1.5 1.5 0 0 0-1.5-1.5H4A1.5 1.5 0 0 0 2.5 4v5A1.5 1.5 0 0 0 4 10.5h1.5"/></svg>';
    b.querySelector('span').textContent = ca ? short : 'soon';
    b.title = ca ? `Copy contract address: ${ca}` : 'Contract address coming soon';
    if (ca) b.addEventListener('click', async () => {
      try { await navigator.clipboard.writeText(ca); } catch { const t = document.createElement('textarea'); t.value = ca; document.body.appendChild(t); t.select(); try { document.execCommand('copy'); } catch {} t.remove(); }
      b.classList.add('ok'); b.querySelector('span').textContent = 'Copied'; window.toast('Contract address copied');
      setTimeout(() => { b.classList.remove('ok'); b.querySelector('span').textContent = short; }, 1600);
    }); else b.disabled = true;
    slot.prepend(b);
  }

  /* ---------- page transitions: curtain out, then navigate; curtain lifts on arrival ---------- */
  if (!still) {
    try { if (sessionStorage.getItem('astra.nav')) { sessionStorage.removeItem('astra.nav'); document.body.classList.add('in'); setTimeout(() => document.body.classList.remove('in'), 700); } } catch {}
    document.addEventListener('click', (e) => {
      const a = e.target.closest('a[href]');
      if (!a || e.defaultPrevented || e.button || e.metaKey || e.ctrlKey || e.shiftKey || a.target === '_blank' || a.hasAttribute('download')) return;
      const u = new URL(a.href, location.href);
      if (u.origin !== location.origin) return;
      if (u.pathname === location.pathname && u.search === location.search) return; // same page / hash link
      e.preventDefault();
      try { sessionStorage.setItem('astra.nav', '1'); } catch {}
      document.body.classList.add('out');
      setTimeout(() => { location.href = u.href; }, 430);
    });
    addEventListener('pageshow', (e) => { if (e.persisted) document.body.classList.remove('out'); });
  }

  /* ---------- 3D tilt + spotlight on [data-tilt] ---------- */
  if (fine && !still) {
    document.querySelectorAll('[data-tilt]').forEach((el) => {
      el.addEventListener('pointermove', (e) => {
        const r = el.getBoundingClientRect(), x = (e.clientX - r.left) / r.width, y = (e.clientY - r.top) / r.height;
        el.classList.add('live');
        el.style.setProperty('--ry', `${(x - 0.5) * 12}deg`); el.style.setProperty('--rx', `${(0.5 - y) * 12}deg`);
        el.style.setProperty('--mx', `${x * 100}%`); el.style.setProperty('--my', `${y * 100}%`);
      });
      el.addEventListener('pointerleave', () => { el.classList.remove('live'); el.style.setProperty('--rx', '0deg'); el.style.setProperty('--ry', '0deg'); });
    });
  }
})();
