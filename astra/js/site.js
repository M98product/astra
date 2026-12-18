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

  /* ---------- background: a galaxy of stars (full on the home page, quieter elsewhere) ---------- */
  {
    const home = location.pathname === '/' || location.pathname === '/index.html';
    const fx = document.createElement('div'); fx.className = home ? 'fx' : 'fx lite'; fx.setAttribute('aria-hidden', 'true');
    fx.innerHTML = '<div class="fx-band"></div><canvas></canvas><div class="fx-grain"></div><div class="fx-vig"></div>';
    document.body.prepend(fx);
    const cv = fx.querySelector('canvas'), ctx = cv.getContext('2d');
    let W = 0, H = 0, last = 0, sy = scrollY, mx = 0, my = 0, tx = 0, ty = 0, S = [], shoot = null, next = 4;
    const gauss = () => (Math.random() + Math.random() + Math.random() + Math.random() - 2) / 2;
    const fit = () => {
      const d = Math.min(devicePixelRatio || 1, 1.5); W = innerWidth; H = innerHeight; cv.width = W * d; cv.height = H * d; ctx.setTransform(d, 0, 0, d, 0, 0);
      const n = Math.round(W * H / (home ? 2600 : 9000));
      S = Array.from({ length: n }, (_, i) => {
        // most stars gather along a diagonal band, like the Milky Way; the rest are scattered
        let x = Math.random(), y = Math.random();
        if (i % 5 < 3) { const u = Math.random(); x = u + gauss() * 0.05; y = 0.95 - u * 0.9 + gauss() * 0.16; }
        const m = Math.pow(Math.random(), 5); // a few bright stars, many faint ones
        return { x, y, z: 0.2 + Math.random() * 0.8, r: 0.35 + m * 1.9, a: 0.25 + m * 0.75, p: Math.random() * 6.28, f: 0.4 + Math.random() * 2.2, warm: Math.random() };
      });
    };
    fit(); addEventListener('resize', fit);
    addEventListener('pointermove', (e) => { tx = e.clientX / innerWidth - 0.5; ty = e.clientY / innerHeight - 0.5; }, { passive: true });
    addEventListener('scroll', () => { sy = scrollY; }, { passive: true });
    const draw = (now) => {
      const t = now / 1000, dt = Math.min(0.05, t - (last || t)); last = t;
      mx += (tx - mx) * 0.05; my += (ty - my) * 0.05;
      ctx.clearRect(0, 0, W, H);
      const drift = t * 0.0018; // the whole sky turns very slowly
      for (const s of S) {
        const x = (((s.x + drift * s.z - mx * 0.03 * s.z) % 1) + 1) % 1 * W;
        const y = (((s.y * H - sy * 0.12 * s.z - my * 26 * s.z) % H) + H) % H;
        const tw = s.a * (0.62 + 0.38 * Math.sin(t * s.f + s.p));
        ctx.fillStyle = s.warm > 0.85 ? `rgba(255,236,214,${tw})` : s.warm < 0.15 ? `rgba(214,228,255,${tw})` : `rgba(244,244,242,${tw})`;
        if (s.r < 0.9) ctx.fillRect(x, y, s.r * 1.6, s.r * 1.6);
        else { ctx.beginPath(); ctx.arc(x, y, s.r, 0, 6.283); ctx.fill(); if (s.r > 1.5) { ctx.fillStyle = `rgba(244,244,242,${tw * 0.12})`; ctx.beginPath(); ctx.arc(x, y, s.r * 3.4, 0, 6.283); ctx.fill(); } }
      }
      if (home) { // an occasional shooting star
        next -= dt;
        if (!shoot && next <= 0) { shoot = { x: Math.random() * W * 0.8, y: Math.random() * H * 0.4, k: 0 }; next = 5 + Math.random() * 7; }
        if (shoot) {
          shoot.k += dt * 1.5; const k = shoot.k, hx = shoot.x + k * 520, hy = shoot.y + k * 230, a = Math.sin(Math.min(1, k) * 3.14);
          const g = ctx.createLinearGradient(hx - 170, hy - 75, hx, hy); g.addColorStop(0, 'rgba(244,244,242,0)'); g.addColorStop(1, `rgba(255,255,255,${a})`);
          ctx.strokeStyle = g; ctx.lineWidth = 1.6; ctx.beginPath(); ctx.moveTo(hx - 170, hy - 75); ctx.lineTo(hx, hy); ctx.stroke();
          if (k >= 1) shoot = null;
        }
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
