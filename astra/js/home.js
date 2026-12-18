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

  /* ---------- starlight traced along the statue's contours. The statue never moves; only light does. ---------- */
  const dust = document.getElementById('dust');
  if (dust && archer && !still) {
    archer.classList.add('boot');
    const ctx = dust.getContext('2d'), img = new Image();
    let W = 0, H = 0, dpr = 1, P = null, n = 0, t0 = 0, vis = true, gone = 0, on = 0;
    const ptr = { x: -9999, y: -9999, tx: -9999, ty: -9999, in: false }, rip = [];
    const PAD = 0.08, LV = 5, B = [], C = new Int32Array(LV);
    const size = () => { dpr = Math.min(devicePixelRatio || 1, 2); W = dust.clientWidth; H = dust.clientHeight; dust.width = W * dpr; dust.height = H * dpr; ctx.setTransform(dpr, 0, 0, dpr, 0, 0); };
    const build = () => {
      // sample points where the statue has detail (edges, folds), not uniformly: the light draws the sculpture
      const sw = 300, sh = Math.round(sw * img.height / img.width), oc = document.createElement('canvas'); oc.width = sw; oc.height = sh;
      const o = oc.getContext('2d', { willReadFrequently: true }); o.drawImage(img, 0, 0, sw, sh);
      const d = o.getImageData(0, 0, sw, sh).data, A = (x, y) => d[(y * sw + x) * 4 + 3], pts = [];
      for (let y = 1; y < sh - 1; y++) for (let x = 1; x < sw - 1; x++) {
        const gx = A(x + 1, y) - A(x - 1, y), gy = A(x, y + 1) - A(x, y - 1), g = Math.min(1, Math.sqrt(gx * gx + gy * gy) / 150), a = A(x, y) / 255;
        if (a > 0.1 && Math.random() < g * g * 0.5 + a * 0.012) pts.push((x + Math.random() - 0.5) / sw, (y + Math.random() - 0.5) / sh, 0.35 + g * 0.65);
      }
      n = pts.length / 3; P = new Float32Array(n * 4);
      for (let i = 0; i < n; i++) { P[i * 4] = pts[i * 3]; P[i * 4 + 1] = pts[i * 3 + 1]; P[i * 4 + 2] = pts[i * 3 + 2]; P[i * 4 + 3] = Math.random(); }
      for (let l = 0; l < LV; l++) B[l] = new Float32Array(n * 2);
      t0 = performance.now(); setTimeout(() => archer.classList.remove('boot'), 200); requestAnimationFrame(frame);
    };
    const frame = (now) => {
      if (!vis) return;
      const t = (now - t0) / 1000, iw = W / (1 + PAD * 2), ih = H / (1 + PAD * 2), ox = W * PAD / (1 + PAD * 2), oy = H * PAD / (1 + PAD * 2);
      ptr.x += (ptr.tx - ptr.x) * 0.14; ptr.y += (ptr.ty - ptr.y) * 0.14; on += ((ptr.in ? 1 : 0) - on) * 0.07;
      ctx.clearRect(0, 0, W, H); C.fill(0);
      const R = iw * 0.24, R2 = R * R, wavePos = (t * 0.22) % 2.6 - 0.5, fade = 1 - gone;
      for (let i = 0; i < n; i++) {
        const k = i * 4, ux = P[k], uy = P[k + 1], a = P[k + 2], sd = P[k + 3];
        const born = Math.min(1, Math.max(0, (t * 0.75 - uy * 0.8 - sd * 0.25) * 3)); if (born <= 0) continue; // drawn in from the top, like light settling
        let x = ox + ux * iw, y = oy + uy * ih;
        let br = a * (0.3 + 0.2 * Math.sin(t * (0.8 + sd * 1.8) + sd * 50));          // quiet shimmer
        const w = ux + uy * 0.55 - wavePos; br += Math.exp(-w * w / 0.004) * 0.75 * a;   // a glint travelling along the contours
        const dx = x - ptr.x, dy = y - ptr.y, d2 = dx * dx + dy * dy;
        if (d2 < R2 && on > 0.01) { const q = 1 - Math.sqrt(d2) / R, f = q * q * on; br += f * 1.1; x += dx * f * 0.05; y += dy * f * 0.05; } // the light gathers under the cursor
        for (let r = 0; r < rip.length; r++) { const rp = rip[r], dd = Math.sqrt((x - rp.x) * (x - rp.x) + (y - rp.y) * (y - rp.y)) - rp.r; if (dd > -70 && dd < 12) br += (1 - Math.abs(dd + 29) / 41) * rp.p; }
        br *= born * fade; if (br < 0.06) continue;
        const l = br > 1 ? 4 : br > 0.7 ? 3 : br > 0.45 ? 2 : br > 0.22 ? 1 : 0, bb = B[l]; bb[C[l]++] = x; bb[C[l]++] = y;
      }
      ctx.globalCompositeOperation = 'lighter';
      const AL = [0.2, 0.4, 0.65, 0.95, 1], SZ = [0.9, 1, 1.15, 1.35, 1.7];
      for (let l = 0; l < LV; l++) { const bb = B[l], c = C[l], s = SZ[l]; ctx.fillStyle = `rgba(250,249,244,${AL[l]})`; ctx.beginPath(); for (let i = 0; i < c; i += 2) ctx.rect(bb[i] - s / 2, bb[i + 1] - s / 2, s, s); ctx.fill(); }
      const top = B[4], ct = C[4]; ctx.fillStyle = 'rgba(255,255,255,.1)'; ctx.beginPath(); for (let i = 0; i < ct; i += 2) { ctx.moveTo(top[i] + 4, top[i + 1]); ctx.arc(top[i], top[i + 1], 4, 0, 6.283); } ctx.fill(); // soft bloom on the brightest
      ctx.globalCompositeOperation = 'source-over';
      for (let i = rip.length - 1; i >= 0; i--) { const rp = rip[i]; rp.r += 7.5; rp.p *= 0.972; if (rp.p < 0.08) rip.splice(i, 1); }
      requestAnimationFrame(frame);
    };
    const local = (e) => { const r = dust.getBoundingClientRect(); return { x: (e.clientX - r.left) / r.width * W, y: (e.clientY - r.top) / r.height * H }; };
    hero.addEventListener('pointermove', (e) => { const p = local(e); ptr.tx = p.x; ptr.ty = p.y; if (!ptr.in) { ptr.x = p.x; ptr.y = p.y; } ptr.in = true; });
    hero.addEventListener('pointerleave', () => { ptr.in = false; });
    hero.addEventListener('pointerdown', (e) => { if (e.target.closest('a,button')) return; const p = local(e); rip.push({ x: p.x, y: p.y, r: 0, p: 1.3 }); });
    addEventListener('scroll', () => { gone = Math.min(1, Math.max(0, scrollY / (hero.offsetHeight * 0.7))); archer.style.setProperty('--gone', gone.toFixed(3)); }, { passive: true });
    new IntersectionObserver(([e]) => { const was = vis; vis = e.isIntersecting; if (vis && !was && P) requestAnimationFrame(frame); }).observe(hero);
    addEventListener('resize', size);
    img.onload = () => { size(); build(); }; img.src = '/img/archer.webp?v=2';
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
      { tab: 'Token account takeover', src: 'unknown-mint.xyz', pkt: 'setAuthority()', ok: false,
        checks: [['Decode the instructions', 1], ['Simulate on Solana', 1], ['Token accounts stay yours', 0], ['No hidden SOL outflow', 1]],
        say: 'This would hand ownership of your token account to a stranger. Everything in it would be theirs. I blocked it. Nothing was signed.' },
      { tab: 'Poisoned address', src: 'your clipboard', pkt: 'send 4 SOL', ok: false,
        checks: [['Decode the instructions', 1], ['Simulate on Solana', 1], ['Destination matches a contact', 0], ['No lookalike address', 0]],
        say: 'This address starts and ends like your contact\'s, but it is not the same one. Someone planted it in your history. Blocked.' },
      { tab: 'Normal payment', src: 'you', pkt: 'send 0.5 SOL', ok: true,
        checks: [['Decode the instructions', 1], ['Simulate on Solana', 1], ['Destination is a known contact', 1], ['Balance is sufficient', 1]],
        say: 'A simple transfer to an address you have used before. Solana accepts it. Safe to sign.' },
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
