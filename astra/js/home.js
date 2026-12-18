// Home: 3D lattice scene, archer parallax + arrow, and the "how the agent protects" walkthrough.
(() => {
  const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const hero = document.getElementById('hero');
  let mx = 0, my = 0; // pointer, -1..1 across the hero

  /* ---------- archer: parallax and a shot of light on hover ---------- */
  const archer = document.getElementById('archer');
  if (archer && hero) {
    const fire = () => { archer.classList.remove('fire'); void archer.offsetWidth; archer.classList.add('fire'); burst(); };
    let inside = false;
    hero.addEventListener('pointermove', (e) => {
      const r = hero.getBoundingClientRect(), a = archer.getBoundingClientRect();
      mx = (e.clientX - r.left) / r.width * 2 - 1; my = (e.clientY - r.top) / r.height * 2 - 1;
      // the light follows the cursor and grows as it enters the statue
      const ax = (e.clientX - a.left) / a.width, ay = (e.clientY - a.top) / a.height;
      const now = ax > 0.12 && ax < 1 && ay > 0.02 && ay < 0.95;
      archer.style.setProperty('--cx', `${ax * 100}%`); archer.style.setProperty('--cy', `${ay * 100}%`);
      archer.style.setProperty('--r', `${now ? Math.round(a.width * 0.42) : Math.round(a.width * 0.14)}px`);
      if (now !== inside) { inside = now; archer.classList.toggle('on', now); if (now && !still) fire(); }
      if (still) return;
      archer.style.setProperty('--ay', `${mx * 6}deg`); archer.style.setProperty('--ax', `${-my * 4}deg`);
      archer.style.setProperty('--tx', `${mx * -14}px`); archer.style.setProperty('--ty', `${my * -10}px`);
    });
    hero.addEventListener('pointerleave', () => { mx = my = 0; inside = false; archer.classList.remove('on'); ['--ay', '--ax', '--tx', '--ty'].forEach((k) => archer.style.removeProperty(k)); archer.style.setProperty('--r', '0px'); });
    hero.addEventListener('click', (e) => { if (!e.target.closest('a,button') && inside) fire(); });
  }

  /* ---------- 3D scene: rotating lattice cube + transactions deflected by the shield ---------- */
  const cv = document.getElementById('scene');
  const parts = [];
  let cx = 0, cy = 0, S = 1, W = 0, H = 0, flash = 0;
  function burst() { // arrow impact: sparks from the cube
    for (let i = 0; i < 26; i++) { const a = Math.random() * 6.28, v = 0.1 + Math.random() * 0.35; parts.push({ x: cx, y: cy, vx: Math.cos(a) * v, vy: Math.sin(a) * v, life: 1, state: 'spark' }); }
    flash = 1;
  }
  if (cv) {
    const ctx = cv.getContext('2d');
    let dpr = 1, visible = true;
    const resize = () => {
      dpr = Math.min(devicePixelRatio || 1, 2); W = cv.clientWidth; H = cv.clientHeight;
      cv.width = W * dpr; cv.height = H * dpr; ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      const wide = W > 980;
      cx = wide ? W * 0.58 : W * 0.82; cy = wide ? H * 0.2 : H * 0.12; S = Math.min(W, H) * (wide ? 0.065 : 0.06);
    };
    resize(); addEventListener('resize', resize);
    const pts = [], N = 6;
    for (let i = 0; i < N; i++) for (let j = 0; j < N; j++) for (let k = 0; k < N; k++) if (!i || !j || !k || i === N - 1 || j === N - 1 || k === N - 1) pts.push([i / (N - 1) * 2 - 1, j / (N - 1) * 2 - 1, k / (N - 1) * 2 - 1]);
    const corners = []; for (const x of [-1, 1]) for (const y of [-1, 1]) for (const z of [-1, 1]) corners.push([x, y, z]);
    const edges = [[0, 1], [1, 3], [3, 2], [2, 0], [4, 5], [5, 7], [7, 6], [6, 4], [0, 4], [1, 5], [2, 6], [3, 7]];
    // starfield with depth for parallax
    const stars = Array.from({ length: 110 }, () => ({ x: Math.random(), y: Math.random(), z: 0.2 + Math.random() * 0.8 }));
    const rot = ([x, y, z], a, b) => { const ca = Math.cos(a), sa = Math.sin(a), cb = Math.cos(b), sb = Math.sin(b); [x, z] = [x * ca - z * sa, x * sa + z * ca]; [y, z] = [y * cb - z * sb, y * sb + z * cb]; return [x, y, z]; };
    const proj = ([x, y, z]) => { const f = 6 / (6 + z); return [cx + x * S * f, cy + y * S * f, f]; };
    let a = 0.6, last = 0;
    const frame = (now) => {
      const dt = Math.min(50, now - (last || now)); last = now;
      if (!still) a += dt * 0.00022;
      const b = -0.5 + my * 0.25, aa = a + mx * 0.5;
      ctx.clearRect(0, 0, W, H);
      for (const s of stars) { ctx.fillStyle = `rgba(244,244,242,${0.08 + s.z * 0.22})`; const px = ((s.x * W - mx * 30 * s.z) % W + W) % W, py = ((s.y * H - my * 20 * s.z) % H + H) % H; ctx.fillRect(px, py, s.z * 1.6, s.z * 1.6); }
      const R = S * 2.1;
      ctx.beginPath(); ctx.arc(cx, cy, R, 0, 6.2832); ctx.strokeStyle = `rgba(244,244,242,${0.06 + flash * 0.4})`; ctx.lineWidth = 1 + flash * 2; ctx.stroke(); flash *= 0.93;
      if (!still && Math.random() < dt * 0.01 && parts.length < 80) { const an = Math.random() * 6.28, r = Math.max(W, H) * 0.7; parts.push({ x: cx + Math.cos(an) * r, y: cy + Math.sin(an) * r, bad: Math.random() < 0.25, state: 'in', life: 1 }); }
      for (let i = parts.length - 1; i >= 0; i--) {
        const p = parts[i], dx = cx - p.x, dy = cy - p.y, d = Math.hypot(dx, dy) || 1;
        if (p.state === 'in') { p.x += dx / d * 0.15 * dt; p.y += dy / d * 0.15 * dt; if (d < R) { if (p.bad) { p.state = 'out'; p.vx = -dx / d * 0.24; p.vy = -dy / d * 0.24; flash = Math.max(flash, 0.7); } else p.state = 'absorb'; } }
        else if (p.state === 'absorb') { p.x += dx * 0.08; p.y += dy * 0.08; p.life -= dt * 0.004; }
        else { p.x += p.vx * dt; p.y += p.vy * dt; p.life -= dt * (p.state === 'spark' ? 0.0016 : 0.0012); }
        if (p.life <= 0) { parts.splice(i, 1); continue; }
        const red = p.state === 'out';
        ctx.fillStyle = red ? `rgba(248,113,113,${p.life})` : `rgba(244,244,242,${0.6 * p.life})`;
        ctx.beginPath(); ctx.arc(p.x, p.y, red ? 2.4 : 1.5, 0, 6.2832); ctx.fill();
        if (p.state === 'in') { ctx.strokeStyle = 'rgba(244,244,242,.1)'; ctx.beginPath(); ctx.moveTo(p.x, p.y); ctx.lineTo(p.x - dx / d * 16, p.y - dy / d * 16); ctx.stroke(); }
      }
      for (const p of pts) { const [x, y, f] = proj(rot(p, aa, b)); const s = f * 1.4; ctx.fillStyle = `rgba(244,244,242,${0.2 + (f - 0.85) * 2})`; ctx.fillRect(x - s / 2, y - s / 2, s, s); }
      const C = corners.map((p) => proj(rot(p, aa, b)));
      ctx.strokeStyle = 'rgba(244,244,242,.6)'; ctx.lineWidth = 1.1; ctx.beginPath();
      for (const [i, j] of edges) { ctx.moveTo(C[i][0], C[i][1]); ctx.lineTo(C[j][0], C[j][1]); } ctx.stroke();
      if (!still && visible) requestAnimationFrame(frame);
    };
    new IntersectionObserver(([e]) => { const was = visible; visible = e.isIntersecting; if (visible && !was && !still) requestAnimationFrame(frame); }).observe(cv);
    requestAnimationFrame(frame);
  }

  /* ---------- walkthrough: how the agent protects the wallet ---------- */
  const box = document.getElementById('guardBox');
  if (box) {
    const $ = (id) => document.getElementById(id);
    const SC = [
      { tab: 'Drainer approval', src: 'unknown-mint.xyz', pkt: 'approve(∞)', ok: false,
        checks: [['Decode the call', 1], ['Simulate on Robinhood Chain', 1], ['Spender is a contract', 0], ['Allowance is limited', 0]],
        say: 'This asks you to let a plain wallet spend all of your tokens, forever. That is how drainers work. I blocked it. Nothing was signed.' },
      { tab: 'Poisoned address', src: 'your clipboard', pkt: 'send 0.4 ETH', ok: false,
        checks: [['Decode the call', 1], ['Simulate on Robinhood Chain', 1], ['Destination matches a contact', 0], ['No lookalike address', 0]],
        say: 'This address starts and ends like your contact\'s, but it is not the same one. Someone planted it in your history. Blocked.' },
      { tab: 'Normal payment', src: 'you', pkt: 'send 0.05 ETH', ok: true,
        checks: [['Decode the call', 1], ['Simulate on Robinhood Chain', 1], ['Destination is a known contact', 1], ['Balance is sufficient', 1]],
        say: 'A simple transfer to an address you have used before. The network accepts it. Safe to sign.' },
    ];
    const tabs = $('gTabs'); let cur = 0, timers = [], auto = true;
    SC.forEach((s, i) => { const b = document.createElement('button'); b.textContent = s.tab; b.addEventListener('click', () => { auto = false; play(i); }); tabs.appendChild(b); });
    const at = (ms, fn) => timers.push(setTimeout(fn, ms));
    const state = (s) => { box.className = `guard in ${s ? 's-' + s : ''}`; };
    function play(i) {
      timers.forEach(clearTimeout); timers = []; cur = i; const s = SC[i];
      [...tabs.children].forEach((b, k) => b.classList.toggle('on', k === i));
      $('gSrc').textContent = s.src; $('gPkt').textContent = s.pkt; $('gSay').textContent = ''; $('gV').textContent = 'Waiting';
      const ul = $('gChecks'); ul.innerHTML = ''; s.checks.forEach(([t]) => { const li = document.createElement('li'); li.textContent = t; ul.appendChild(li); });
      state('');
      if (still) { [...ul.children].forEach((li, k) => li.classList.add(s.checks[k][1] ? 'ok' : 'bad')); $('gSay').textContent = s.say; $('gV').textContent = s.ok ? 'Safe to sign' : 'Blocked'; state(s.ok ? 'pass' : 'block'); return; }
      at(350, () => state('in'));
      at(1500, () => { state('scan'); $('gV').textContent = 'Analysing'; });
      s.checks.forEach(([, ok], k) => at(1900 + k * 520, () => ul.children[k].classList.add(ok ? 'ok' : 'bad')));
      const done = 1900 + s.checks.length * 520 + 200;
      at(done, () => { state(s.ok ? 'pass' : 'block'); $('gV').textContent = s.ok ? 'Safe to sign' : 'Blocked'; let n = 0; const type = () => { $('gSay').textContent = s.say.slice(0, n += 2); if (n < s.say.length) timers.push(setTimeout(type, 16)); }; type(); });
      at(done + s.say.length * 9 + 4200, () => { if (auto) play((cur + 1) % SC.length); });
    }
    let started = false;
    new IntersectionObserver(([e]) => { if (e.isIntersecting && !started) { started = true; play(0); } }, { threshold: 0.35 }).observe(box);
    box.addEventListener('pointerenter', () => { auto = false; });
    box.addEventListener('pointerleave', () => { auto = true; timers.push(setTimeout(() => auto && play((cur + 1) % SC.length), 6000)); });
  }
})();
