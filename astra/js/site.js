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
