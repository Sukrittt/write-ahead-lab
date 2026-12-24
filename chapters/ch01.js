/* Chapter 1: What good looks like. Faults, load, latency percentiles, queues, scaling and maintainability. */
(function () {
  'use strict';
  const D = Lab.draw;
  const num = n => Math.round(n).toLocaleString('en-US');
  const short = n => { const f = (v, u) => (v >= 10 ? Math.round(v) : Math.round(v * 10) / 10) + u; return n >= 1e6 ? f(n / 1e6, 'M') : n >= 1e3 ? f(n / 1e3, 'k') : String(Math.round(n)); };
  const ms = v => (v >= 1000 ? (v / 1000).toFixed(1) + ' s' : Math.round(v) + ' ms');
  const pct = (v, d) => (v * 100).toFixed(d || 0) + '%';

  /* ---------- station 1: fault or failure (3D) ---------- */
  function simFaults(stage, lab) {
    const narrow = (stage.clientWidth || 600) < 480;
    const s = lab.scene3d({ height: 380, camera: narrow ? [-0.2, 10, 18] : [-0.2, 5.1, 9], target: [-0.2, 0.9, 0] });
    if (!s) return;
    const TIERS = [{ name: 'balancer', x: -1.7, color: 'accent' }, { name: 'app', x: 1, color: 'accent2' }, { name: 'database', x: 3.7, color: 'accent' }];
    const client = s.sphere({ r: 0.42, pos: [-4.4, 0.45, 0], color: 'hot' });
    s.label('fans', client, { dy: 0.8, tone: 'plain' });
    const parts = [];
    TIERS.forEach((tier, ti) => [0, 1].forEach(k => {
      const mesh = ti === 2 ? s.cyl({ r: 0.62, h: 1, pos: [tier.x, 0.5, 0], color: tier.color })
        : s.box({ size: ti === 0 ? [1, 0.6, 1] : [1.15, 1.1, 1.15], pos: [tier.x, ti === 0 ? 0.3 : 0.55, 0], color: tier.color });
      const p = { tier: ti, k, mesh, on: true, down: false, bug: false, name: tier.name + ' ' + (k + 1), label: null };
      mesh.userData.part = p; parts.push(p);
    }));
    let redundant = true, staged = false, deployed = 'none', gen = 0, rr = 0, wasUp = true, wires = [];
    const outcomes = [];
    const live = ti => parts.filter(p => p.tier === ti && p.on && !p.down);
    function layout() {
      parts.forEach(p => {
        p.on = redundant || p.k === 0; p.mesh.visible = p.on;
        p.mesh.position.z = redundant ? (p.k ? 1.5 : -1.5) : 0;
        if (!p.on) { p.down = false; p.bug = false; if (p.label) { p.label.remove(); p.label = null; } }
        else if (!p.label) p.label = s.label(p.name, p.mesh, { dy: 1.05 });
        if (p.on && p.tier === 1 && deployed === 'all') { p.down = true; p.bug = true; }
      });
      wires.forEach(wr => s.remove(wr)); wires = [];
      const cols = [[client]].concat([0, 1, 2].map(ti => parts.filter(p => p.tier === ti && p.on).map(p => p.mesh)));
      for (let i = 0; i < 3; i++) cols[i].forEach(a => cols[i + 1].forEach(b => wires.push(s.line(a, b, { opacity: 0.35 }))));
    }
    function paint() {
      let faults = 0;
      parts.forEach(p => {
        if (!p.on || !p.label) return;
        if (p.down) faults++;
        s.setColor(p.mesh, p.down ? 'bad' : TIERS[p.tier].color);
        p.label.set(p.name + (p.down ? (p.bug ? ' · crashed on build 2' : ' · down') : ''));
        p.label.tone(p.down ? 'bad' : '');
      });
      const dead = [0, 1, 2].filter(ti => !live(ti).length), up = !dead.length;
      tFaults.set(String(faults), faults ? 'warn' : 'ok');
      tSvc.set(up ? 'serving' : 'FAILING', up ? 'ok' : 'bad');
      if (up !== wasUp) {
        wasUp = up;
        log.add(up ? 'Every tier has a live copy again. Requests succeed.' : 'No live ' + TIERS[dead[0]].name + ' is left. The fault has become a failure: users get errors.', up ? 'ok' : 'bad');
      }
    }
    function record(ok) {
      outcomes.push(ok); if (outcomes.length > 20) outcomes.shift();
      const good = outcomes.filter(Boolean).length;
      tReq.set(good + ' of ' + outcomes.length + ' ok', good === outcomes.length ? 'ok' : good ? 'warn' : 'bad');
      const downs = parts.filter(p => p.on && p.down);
      if (!ok && !redundant && downs.length) lab.done('spof');
      if (ok && redundant && [0, 1, 2].every(ti => downs.some(p => p.tier === ti))) lab.done('tolerate');
      if (!ok && redundant && deployed === 'all' && !live(1).length) lab.done('bug');
      if (ok && redundant && deployed === 'one' && downs.some(p => p.bug)) lab.done('canary');
    }
    function request() {
      let at = client, hop = 0;
      (function step() {
        if (hop === 3) { s.packet({ from: at, to: client, dur: 0.5, color: 'ok', arc: 1.9, onArrive: () => record(true) }); return; }
        const up = live(hop), p = up.length ? up[rr++ % up.length] : parts.find(q => q.tier === hop && q.on);
        s.packet({ from: at, to: p.mesh, dur: 0.32, arc: 0.4, onArrive() {
          if (p.down || !p.on) { s.packet({ from: p.on ? p.mesh : at, to: client, dur: 0.45, color: 'bad', arc: 0.25, r: 0.1 }); record(false); return; }
          at = p.mesh; hop++; step();
        } });
      })();
    }
    function deploy() {
      if (deployed !== 'none') { log.add('Build 2 is already out. Roll back first.', 'ink'); return; }
      const my = ++gen; deployed = staged ? 'one' : 'all';
      log.add(staged ? 'Build 2 goes to app 1 only. The rollout waits for its health check before touching anything else.' : 'Build 2 goes to every app server at once.', 'accent');
      lab.after(0.9, () => {
        if (my !== gen) return;
        parts.forEach(p => { if (p.tier === 1 && p.on && (deployed === 'all' || p.k === 0)) { p.down = true; p.bug = true; } });
        log.add(deployed === 'all'
          ? 'Build 2 crashes on an order with no seat number. Every app server runs build 2, so every one crashes. The copies shared the same mistake.'
          : 'app 1 crashed on build 2 and failed its health check, so the rollout stopped.' + (redundant ? ' app 2 still runs build 1 and serves everyone.' : ' With no second copy, that one server was the whole service.'), 'bad');
        paint();
      });
    }
    function rollback() {
      gen++; if (deployed === 'none') { log.add('Nothing to roll back. Build 1 is running.', 'ink'); return; }
      deployed = 'none'; parts.forEach(p => { if (p.bug) { p.bug = false; p.down = false; } });
      log.add('Rolled back to build 1. The crashed servers start cleanly.', 'ok'); paint();
    }
    s.onPick(() => parts.filter(p => p.on).map(p => p.mesh), mesh => {
      const p = mesh.userData.part; if (!p || !p.on) return;
      if (p.down && p.bug) { log.add(p.name + ' restarts, runs the same build, meets the same input and crashes again. Only a rollback helps.', 'warn'); return; }
      p.down = !p.down;
      log.add(p.down ? p.name + ' broke. That is a fault.' + (live(p.tier).length ? ' Its twin takes all the traffic for that tier.' : '') : p.name + ' is repaired.', p.down ? 'warn' : 'ink');
      paint();
    });
    const bar = lab.controls();
    bar.toggle('Redundancy (two of each part)', true, v => { redundant = v; layout(); log.add(v ? 'Two of each part. Any one of them can die.' : 'One of each part. Cheaper, and each one is a single point of failure.', 'ink'); paint(); });
    bar.button('Repair all', () => { parts.forEach(p => { if (!p.bug) p.down = false; }); paint(); });
    const bar2 = lab.controls();
    bar2.button('Deploy build 2 (it has a bug)', deploy, 'danger');
    bar2.toggle('Staged rollout', false, v => { staged = v; });
    bar2.button('Roll back', rollback);
    const tiles = lab.tiles(), tFaults = tiles.tile('Faults right now', '0'), tReq = tiles.tile('Last 20 requests'), tSvc = tiles.tile('Service');
    const log = lab.log();
    lab.note('A request travels fans \u2192 balancer \u2192 app \u2192 database. Click a part to break it, click again to repair it.');
    layout(); paint();
    lab.every(0.55, request);
  }

  /* ---------- station 2: describe the load (2D) ---------- */
  function simLoad(stage, lab) {
    const CAP = 400000, USERS = 25e6, ORDER = ['write', 'read', 'hybrid'], NAMES = { write: 'Compute on write', read: 'Compute on read', hybrid: 'Hybrid' };
    let P = 100, R = 20000, F = 150, G = 5e6, strat = 'write', burst = null;
    const work = k => (k === 'write' ? [P * F, R] : k === 'read' ? [P, R * F] : [P * F, R * (1 + G / USERS)]);
    function update() {
      tRatio.set(R >= P ? num(R / P) + ' : 1' : '1 : ' + num(P / R));
      tFan.set(num(F) + ' inserts');
      const a = work('write'), b = work('read'), best = a[0] + a[1] <= b[0] + b[1] ? 'write' : 'read';
      tBest.set(best === 'write' ? 'on write' : 'on read', 'accent');
      if (P > R) lab.done('ratio');
    }
    function post() {
      if (G <= 0) { log.add('Lanterns have no followers. Raise their slider first.', 'ink'); return; }
      if (strat === 'write') {
        const a = work('write'), spare = CAP - a[0] - a[1], secs = spare > 0 ? G / spare : Infinity;
        burst = { total: G, secs, t: 0, speed: Math.max(1, secs / 6) };
        log.add('One update becomes ' + num(G) + ' feed inserts. ' + (spare > 0 ? 'The fleet has ' + num(spare) + ' ops/s to spare, so the last follower gets it after ' + secs.toFixed(1) + ' s. Every ordinary update waits in the same line.' : 'The fleet has nothing to spare, so the backlog never clears.'), 'bad');
        tGiant.set(spare > 0 ? secs.toFixed(1) + ' s' : 'never', 'bad');
        if (G >= 1e7) lab.done('backlog');
      } else {
        burst = { quiet: true };
        log.add(strat === 'read' ? 'Stored once. Each follower pays for it on their next feed load, together with the other ' + num(F) + ' lookups that load already costs.' : 'Stored once, outside the fan-out. Fans who follow Lanterns do one extra lookup and merge it into their stored feed.', 'ok');
        tGiant.set('next load', 'ok');
        if (strat === 'hybrid' && G >= 1e7) lab.done('hybrid');
      }
    }
    function choose(k) { if (k === strat) return; strat = k; burst = null; tGiant.set('–'); pick.set(k); }
    const cv = lab.canvas({
      height: 300,
      draw(ctx, w, h, t, dt) {
        const th = lab.theme(), x0 = 18, x1 = w - 18, i0 = ORDER.indexOf(strat);
        const X = v => x0 + (x1 - x0) * Lab.clamp((Math.log10(Math.max(v, 1)) - 3) / 5.3, 0, 1);
        D.rrect(ctx, 6, 28 + i0 * 66, w - 12, 60, 8); ctx.fillStyle = th.panel; ctx.fill(); ctx.strokeStyle = th.accent; ctx.lineWidth = 1.5; ctx.stroke();
        for (let e = 3; e <= 8; e++) {
          const x = X(Math.pow(10, e)); ctx.strokeStyle = th.line; ctx.lineWidth = 1; ctx.beginPath();
          for (let i = 0; i < 3; i++) { ctx.moveTo(x, 46 + i * 66); ctx.lineTo(x, 70 + i * 66); }
          ctx.stroke();
          D.text(ctx, short(Math.pow(10, e)), x, 12, { size: 10.5, color: 'muted' });
        }
        const xc = X(CAP);
        ctx.save(); ctx.setLineDash([4, 4]); ctx.strokeStyle = th.warn; ctx.lineWidth = 1.5; ctx.beginPath(); ctx.moveTo(xc, 22); ctx.lineTo(xc, 228); ctx.stroke(); ctx.restore();
        D.text(ctx, 'fleet capacity 400k ops/s', xc, 238, { size: 10.5, color: 'warn' });
        ORDER.forEach((k, i) => {
          const y = 30 + i * 66, wk = work(k), tot = wk[0] + wk[1], sel = k === strat, xe = X(tot);
          D.text(ctx, NAMES[k], x0, y + 11, { align: 'left', size: 12, weight: 600, color: sel ? 'ink' : 'muted' });
          D.text(ctx, short(tot) + ' ops/s', x1, y + 11, { align: 'right', size: 12, weight: 600, color: tot > CAP ? 'bad' : sel ? 'ink' : 'muted' });
          D.rrect(ctx, x0, y + 22, Math.max(xe - x0, 3), 14, 3); ctx.fillStyle = sel ? th.accent : th.muted; ctx.fill();
          if (tot > CAP) { ctx.fillStyle = th.bad; ctx.fillRect(xc, y + 22, xe - xc, 14); }
          D.text(ctx, 'writes ' + short(wk[0]) + ' + reads ' + short(wk[1]), x0, y + 47, { align: 'left', size: 10.5, color: 'muted' });
        });
        let msg = 'Lanterns (' + short(G) + ' followers): no update yet', frac = 0, tone = 'muted';
        if (burst && burst.quiet) { msg = 'Lanterns update stored once: no backlog'; frac = 1; tone = 'ok'; }
        else if (burst && !isFinite(burst.secs)) { msg = 'backlog ' + short(burst.total) + ' inserts and growing'; frac = 1; tone = 'bad'; }
        else if (burst) {
          burst.t = Math.min(burst.secs, burst.t + dt * burst.speed); const left = burst.total * (1 - burst.t / burst.secs);
          if (left > 0) { msg = 'backlog ' + short(left) + ' inserts · ' + burst.t.toFixed(1) + ' s so far'; frac = left / burst.total; tone = 'bad'; }
          else { msg = 'last follower got the update after ' + burst.secs.toFixed(1) + ' s'; tone = 'warn'; }
        }
        D.text(ctx, msg, x0, 262, { align: 'left', size: 11, color: tone });
        D.rrect(ctx, x0, 274, x1 - x0, 10, 5); ctx.fillStyle = th.panel2; ctx.fill();
        if (frac > 0) { D.rrect(ctx, x0, 274, Math.max(8, (x1 - x0) * frac), 10, 5); ctx.fillStyle = th[tone] || th.muted; ctx.fill(); }
      },
      onClick(x, y) { const i = Math.floor((y - 28) / 66); if (i >= 0 && i < 3 && y < 226) choose(ORDER[i]); }
    });
    const bar = lab.controls();
    bar.slider('Updates / s', { min: 10, max: 2000, step: 10, value: P, fmt: num }, v => { P = v; update(); });
    bar.slider('Feed loads / s', { min: 100, max: 100000, step: 100, value: R, fmt: num }, v => { R = v; update(); });
    const bar2 = lab.controls();
    bar2.slider('Followers per artist', { min: 10, max: 1000, step: 10, value: F, fmt: num }, v => { F = v; update(); });
    bar2.slider('Lanterns followers', { min: 0, max: 20e6, step: 1e6, value: G, fmt: v => short(v) }, v => { G = v; update(); });
    const bar3 = lab.controls();
    const pick = bar3.choice('Running', ORDER.map(k => ({ value: k, label: NAMES[k] })), strat, v => { strat = v; burst = null; tGiant.set('–'); });
    bar3.button('Lanterns post', post, 'primary');
    const tiles = lab.tiles(), tRatio = tiles.tile('Loads per update'), tFan = tiles.tile('Fan-out per update'), tBest = tiles.tile('Cheaper when steady'), tGiant = tiles.tile('Lanterns update delivered in');
    const log = lab.log();
    lab.note('One unit of work is one row inserted or one lookup. The scale is logarithmic: each gridline is ten times the one before. Click a row to run that strategy.');
    update();
  }

  /* ---------- station 3: latency is a distribution (2D) ---------- */
  function simPercentiles(stage, lab) {
    const rnd = Lab.rng(11), MAX = 1500, LO = 20, HI = 3200, BINS = 44, SPAN = Math.log(HI / LO);
    let buf = [], at = 0, rate = 0, limit = 300, acc = 0, clicked = false, st = null, summed = false;
    const recent = [];
    const gauss = () => Math.sqrt(-2 * Math.log(1 - rnd())) * Math.cos(6.2832 * rnd());
    const sample = () => 80 * Math.exp(0.45 * gauss()) + (rnd() < rate ? 600 + rnd() * 800 : 0);
    function stats() {
      const n = buf.length; if (!n) return null;
      const s = buf.slice().sort((a, b) => a - b), q = p => s[Math.min(n - 1, Math.floor(p * n))];
      let sum = 0, over = 0; s.forEach(v => { sum += v; if (v > limit) over++; });
      return { n, mean: sum / n, p50: q(0.5), p95: q(0.95), p99: q(0.99), max: s[n - 1], over: over / n };
    }
    function clear() { buf = []; at = 0; recent.length = 0; st = null; summed = false; }
    const cv = lab.canvas({
      height: 320,
      draw(ctx, w, h, t, dt) {
        acc += dt * 150; let k = 0;
        while (acc >= 1 && k++ < 20) { acc -= 1; const v = sample(); if (buf.length < MAX) buf.push(v); else { buf[at] = v; at = (at + 1) % MAX; } recent.push(v); }
        if (acc > 20) acc = 0;
        while (recent.length > 36) recent.shift();
        st = stats();
        const th = lab.theme(), x0 = 14, x1 = w - 14, top = 80, base = h - 64, bw = (x1 - x0) / BINS;
        const X = v => x0 + (x1 - x0) * Lab.clamp(Math.log(v / LO) / SPAN, 0, 1);
        const bins = new Array(BINS).fill(0);
        buf.forEach(v => { bins[Lab.clamp(Math.floor(Math.log(v / LO) / SPAN * BINS), 0, BINS - 1)]++; });
        let peak = 1; bins.forEach(c => { if (c > peak) peak = c; });
        bins.forEach((c, i) => {
          if (!c) return; const bh = Math.max(2, (base - top) * c / peak), mid = LO * Math.exp(SPAN * (i + 0.5) / BINS);
          ctx.fillStyle = mid > limit ? th.hot : th.accent2; ctx.fillRect(x0 + i * bw + 0.5, base - bh, Math.max(1, bw - 1), bh);
        });
        ctx.strokeStyle = th.line; ctx.lineWidth = 1.5; ctx.beginPath(); ctx.moveTo(x0, base + 0.5); ctx.lineTo(x1, base + 0.5); ctx.stroke();
        [25, 50, 100, 200, 400, 800, 1600].forEach(v => D.text(ctx, v === 25 ? '25 ms' : v === 1600 ? '1.6 s' : String(v), X(v), base + 13, { size: 10.5, color: 'muted' }));
        const xl = X(limit);
        ctx.save(); ctx.setLineDash([5, 4]); ctx.strokeStyle = th.hot; ctx.lineWidth = 1.5; ctx.beginPath(); ctx.moveTo(xl, top - 2); ctx.lineTo(xl, base); ctx.stroke(); ctx.restore();
        D.pill(ctx, 'your limit ' + ms(limit), Lab.clamp(xl, 64, w - 64), top + 8, { size: 10.5, fg: 'hot', stroke: 'hot', bg: 'bg' });
        if (st) [['p50', st.p50, 'accent'], ['mean', st.mean, 'muted'], ['p95', st.p95, 'warn'], ['p99', st.p99, 'bad']].forEach((f, i) => {
          const x = X(f[1]), y = 12 + i * 16, right = x > w - 110;
          ctx.strokeStyle = th[f[2]]; ctx.lineWidth = 1.5; ctx.beginPath(); ctx.moveTo(x, y - 5); ctx.lineTo(x, base); ctx.stroke();
          D.text(ctx, f[0] + ' ' + ms(f[1]), x + (right ? -5 : 5), y, { align: right ? 'right' : 'left', size: 11, weight: 600, color: f[2] });
        });
        D.text(ctx, 'the latest requests, one dot each', x0, h - 33, { align: 'left', size: 10.5, color: 'muted' });
        recent.forEach((v, i) => { ctx.globalAlpha = 0.25 + 0.75 * (i + 1) / recent.length; ctx.beginPath(); ctx.arc(X(v), h - 14, v > limit ? 5 : 3.5, 0, 7); ctx.fillStyle = v > limit ? th.hot : th.accent2; ctx.fill(); });
        ctx.globalAlpha = 1;
      },
      onClick(x) { const w = cv.w; limit = Lab.clamp(Math.round(LO * Math.exp(SPAN * (x - 14) / Math.max(1, w - 28))), 25, 3000); clicked = true; }
    });
    const bar = lab.controls();
    bar.choice('Long pauses hit', [{ value: 0, label: 'None' }, { value: 0.005, label: '0.5%' }, { value: 0.02, label: '2%' }, { value: 0.06, label: '6%' }], 0, v => {
      rate = v; clear();
      log.add(v ? 'Now ' + (v * 100) + '% of requests stall for an extra 0.6 to 1.4 s, as if the server stopped to tidy its memory. Samples cleared.' : 'Pauses off. Samples cleared.', v ? 'warn' : 'ink');
    });
    bar.button('Clear samples', clear);
    const tiles = lab.tiles(), tP50 = tiles.tile('Median (p50)'), tMean = tiles.tile('Mean'), tP95 = tiles.tile('p95'), tP99 = tiles.tile('p99'), tOver = tiles.tile('Over your limit');
    const log = lab.log();
    lab.note('The window holds the latest 1,500 requests. About 150 arrive each second. Click anywhere on the chart to move your limit.');
    lab.every(0.25, () => {
      if (!st) return;
      tP50.set(ms(st.p50), 'accent'); tMean.set(ms(st.mean)); tP95.set(ms(st.p95), 'warn'); tP99.set(ms(st.p99), 'bad'); tOver.set(pct(st.over, 1), st.over > 0.01 ? 'bad' : 'ok');
      if (clicked && st.n >= 600 && st.over >= 0.03 && st.over <= 0.07) lab.done('limit');
      if (rate === 0.02 && st.n >= 600 && st.p99 > 600 && st.mean < 150) lab.done('tail');
      if (rate === 0.005 && st.n >= 1000 && st.p99 < 400 && st.max > 600) lab.done('hidden');
      if (!summed && st.n >= 1000) {
        summed = true;
        log.add('After 1,000 requests: mean ' + ms(st.mean) + ', median ' + ms(st.p50) + ', p95 ' + ms(st.p95) + ', p99 ' + ms(st.p99) + ', slowest ' + ms(st.max) + '.', 'ink');
      }
    });
  }

  /* ---------- station 4: tail amplification (2D) ---------- */
  function simTail(stage, lab) {
    const SLOW = 300, show = Lab.rng(3);
    let N = 10, p = 0.01, hedge = false, meas = { share: 0, extra: 0 }, page = null, hist = [];
    function call(r) {   // one backend call -> [latency in ms, was a second copy sent]
      const one = () => 40 * Math.exp(0.4 * Math.sqrt(-2 * Math.log(1 - r())) * Math.cos(6.2832 * r())) + (r() < p ? 400 + r() * 800 : 0);
      let v = one(), extra = false;
      if (hedge && v > 80) { extra = true; v = Math.min(v, 80 + one()); }
      return [v, extra];
    }
    const perCall = () => (hedge ? p * p : p);
    function measure() {
      const r = Lab.rng(7), runs = 1500; let slow = 0, extra = 0;
      for (let i = 0; i < runs; i++) { let worst = 0; for (let j = 0; j < N; j++) { const c = call(r); if (c[0] > worst) worst = c[0]; if (c[1]) extra++; } if (worst > SLOW) slow++; }
      meas = { share: slow / runs, extra: extra / (runs * N) };
      const formula = 1 - Math.pow(1 - perCall(), N);
      tForm.set(pct(formula, 1), formula > 0.2 ? 'bad' : formula > 0.05 ? 'warn' : 'ok');
      tMeas.set(pct(meas.share, 1), meas.share > 0.2 ? 'bad' : meas.share > 0.05 ? 'warn' : 'ok');
      tExtra.set(hedge ? '+' + pct(meas.extra, 1) : 'none', hedge ? 'warn' : '');
      note.set('Each call is fast <b>' + pct(1 - perCall(), hedge ? 2 : 1) + '</b> of the time' + (hedge ? ' once hedged' : '') + '. A page needs all <b>' + N + '</b> to be fast, so <b>' + pct(1 - formula, 1) + '</b> of pages are fast and <b>' + pct(formula, 1) + '</b> are slow.');
      if (!hedge && p === 0.01 && meas.share > 0.5) lab.done('half');
      if (!hedge && p === 0.001 && N === 100) lab.done('rare');
      if (hedge && p === 0.01 && N >= 50 && meas.share < 0.05) lab.done('hedge');
      page = null; hist = [];
    }
    function newPage() {
      const calls = []; let worst = 0;
      for (let i = 0; i < N; i++) { const v = call(show)[0]; calls.push(v); if (v > worst) worst = v; }
      page = { calls, worst, t: 0, counted: false };
    }
    lab.canvas({
      height: w => (w < 520 ? 372 : 322),
      draw(ctx, w, h, t, dt) {
        const th = lab.theme(), wide = w >= 520;
        if (!page) newPage();
        page.t += dt; const now = page.t * 400, end = Math.min(page.worst, 1400), ready = now >= end;
        if (ready && !page.counted) { page.counted = true; hist.push(page.worst > SLOW); if (hist.length > 40) hist.shift(); }
        // the page being loaded right now: one cell per backend call
        const gx = 16, gy = 44, gw = wide ? w * 0.46 : w - 32, gh = wide ? 228 : 108;
        const cols = Math.max(1, Math.ceil(Math.sqrt(N * gw / gh))), rows = Math.ceil(N / cols), cs = Math.max(4, Math.min(40, gw / cols - 3, gh / rows - 3));
        let pending = 0; page.calls.forEach(v => { if (v > now) pending++; });
        D.text(ctx, 'one page = ' + N + ' backend call' + (N > 1 ? 's' : '') + ' in parallel', gx, 14, { align: 'left', size: 11.5, weight: 600 });
        D.text(ctx, ready ? 'page ready after ' + ms(page.worst) + (page.worst > SLOW ? ': slow' : '') : 'waiting for ' + pending + ' · ' + ms(now), gx, 31, { align: 'left', size: 11, color: ready ? (page.worst > SLOW ? 'bad' : 'ok') : 'muted' });
        page.calls.forEach((v, i) => {
          const x = gx + (i % cols) * (cs + 3), y = gy + Math.floor(i / cols) * (cs + 3), done = v <= now;
          D.rrect(ctx, x, y, cs, cs, Math.min(5, cs / 4)); ctx.fillStyle = done ? (v > SLOW ? th.bad : th.accent2) : th.panel2; ctx.fill();
          if (!done) { ctx.strokeStyle = now > SLOW ? th.bad : th.line; ctx.lineWidth = now > SLOW ? 2 : 1; ctx.stroke(); }
        });
        // the curve
        const cx0 = wide ? w * 0.6 : 46, cx1 = w - 18, cy0 = wide ? 40 : 196, cy1 = wide ? 236 : 300;
        const CX = n => cx0 + (cx1 - cx0) * (n - 1) / 99, CY = s => cy1 - (cy1 - cy0) * s;
        D.text(ctx, 'share of slow pages', cx0, cy0 - 16, { align: 'left', size: 11, color: 'muted' });
        [0, 0.5, 1].forEach(v => { ctx.strokeStyle = th.line; ctx.lineWidth = 1; ctx.beginPath(); ctx.moveTo(cx0, CY(v)); ctx.lineTo(cx1, CY(v)); ctx.stroke(); D.text(ctx, pct(v), cx0 - 6, CY(v), { align: 'right', size: 10.5, color: 'muted' }); });
        [1, 50, 100].forEach(n => D.text(ctx, String(n), CX(n), cy1 + 13, { size: 10.5, color: 'muted', align: n === 100 ? 'right' : n === 1 ? 'left' : 'center' }));
        D.text(ctx, 'backends per page', (cx0 + cx1) / 2, cy1 + 28, { size: 10.5, color: 'muted' });
        const curve = (pc, color, width) => { ctx.beginPath(); for (let n = 1; n <= 100; n++) { const y = CY(1 - Math.pow(1 - pc, n)); n === 1 ? ctx.moveTo(CX(n), y) : ctx.lineTo(CX(n), y); } ctx.strokeStyle = color; ctx.lineWidth = width; ctx.stroke(); };
        if (hedge) curve(p, th.muted, 1.5);
        curve(perCall(), hedge ? th.ok : th.accent, 2.5);
        const share = 1 - Math.pow(1 - perCall(), N), mx = CX(N), my = CY(share);
        ctx.save(); ctx.setLineDash([3, 4]); ctx.strokeStyle = th.muted; ctx.lineWidth = 1; ctx.beginPath(); ctx.moveTo(mx, cy1); ctx.lineTo(mx, my); ctx.stroke(); ctx.restore();
        ctx.beginPath(); ctx.arc(mx, my, 6, 0, 7); ctx.fillStyle = th.hot; ctx.fill();
        D.pill(ctx, pct(share, share < 0.1 ? 1 : 0), Lab.clamp(mx, cx0 + 22, cx1 - 22), my > cy0 + 30 ? my - 18 : my + 20, { size: 11, bg: 'panel', stroke: 'hot' });
        // history strip
        const step = Math.min(12, (w - 32) / 40), sq = Math.max(4, step - 3);
        D.text(ctx, 'last ' + hist.length + ' pages shown', gx, h - 33, { align: 'left', size: 10.5, color: 'muted' });
        hist.forEach((bad, i) => { ctx.fillStyle = bad ? th.bad : th.accent2; ctx.fillRect(gx + i * step, h - 22, sq, sq); });
        if (now >= end + 280) page = null;
      }
    });
    const bar = lab.controls();
    bar.slider('Backends per page', { min: 1, max: 100, step: 1, value: N }, v => { N = v; measure(); });
    const bar2 = lab.controls();
    bar2.choice('A call is slow', [{ value: 0.01, label: '1 time in 100' }, { value: 0.001, label: '1 time in 1,000' }], p, v => { p = v; measure(); });
    bar2.toggle('Hedge after 80 ms', false, v => { hedge = v; measure(); });
    const tiles = lab.tiles(), tForm = tiles.tile('Slow pages, by formula'), tMeas = tiles.tile('Slow pages, 1,500 simulated'), tExtra = tiles.tile('Extra backend calls');
    const note = lab.note('');
    measure();
  }

  /* ---------- station 5: queues and utilization (2D) ---------- */
  function simQueue(stage, lab) {
    const rnd = Lab.rng(5), S = 0.2, QMAX = 60, YMAX = 2.4;
    let lam = 2.5, c = 1, now = 0, next = 0.3, queue = [], workers = [{ job: null }], done = [], full = false, served = 0, taint = false, over = false;
    const expo = mean => -mean * Math.log(1 - rnd());
    const slowBusy = () => workers.some(wk => wk.job && wk.job.slow);
    function theory(rho, n) {   // steady-state mean response time in seconds, n workers, random arrivals and service times
      if (rho >= 1) return Infinity;
      const a = rho * n; let sum = 0, term = 1;
      for (let k = 0; k < n; k++) { sum += term; term *= a / (k + 1); }
      const wait = term / (1 - rho) / (sum + term / (1 - rho));
      return S + wait * S / (n * (1 - rho));
    }
    function arrive(slow) {
      if (queue.length >= QMAX) { if (!full) { full = true; log.add('The line is full at ' + QMAX + '. New requests are turned away, which is what a bounded queue does under overload.', 'bad'); } return; }
      const need = slow ? 4 : Math.max(0.01, expo(S));
      queue.push({ t0: now, need, left: need, slow: !!slow });
    }
    function finish(job, when) {
      done.push((when - job.t0) * 1000); if (done.length > 40) done.shift();
      if (job.slow) log.add('The slow request finished. ' + queue.length + ' requests are waiting behind it' + (c === 1 ? ', and the oldest has waited ' + (queue.length ? (now - queue[0].t0).toFixed(1) : '0') + ' s for 200 ms of work.' : '.'), 'ink');
      else if (slowBusy()) { served++; if (c >= 2 && served >= 5) lab.done('bypass'); }
    }
    function step(dt) {
      now += dt; next -= dt; let g = 0;
      while (next <= 0 && g++ < 12) { next += expo(1 / lam); arrive(false); }
      if (next < 0) next = 0;
      workers.forEach((wk, wi) => {
        let budget = dt, n = 0;
        while (budget > 1e-9 && n++ < 30) {
          if (!wk.job) {
            wk.job = queue.shift() || null; if (!wk.job) break;
            if (wk.job.slow && wk.job.left === wk.job.need) { served = 0; log.add('The slow request reached worker ' + (wi + 1) + '. ' + (c === 1 ? 'It is the only worker, so nothing else is served for 4 s.' : 'The other ' + (c === 2 ? 'worker keeps' : 'workers keep') + ' the line moving.'), 'warn'); }
          }
          const use = Math.min(budget, wk.job.left); wk.job.left -= use; budget -= use;
          if (wk.job.left <= 1e-9) { const j = wk.job; wk.job = null; finish(j, now - budget); }
        }
      });
      if (!queue.length) taint = false;
      if (full && queue.length < QMAX - 10) full = false;
    }
    function setWorkers(n) {
      c = n;
      while (workers.length < n) workers.push({ job: null });
      while (workers.length > n) { const wk = workers.pop(); if (wk.job) queue.unshift(wk.job); }
    }
    lab.canvas({
      height: 340,
      draw(ctx, w, h, t, dt) {
        step(dt);
        const th = lab.theme(), bw = w < 480 ? 78 : 100, bh = 26, gap = 8, wx = w - 16 - bw, mid = 78, tall = c * (bh + gap) - gap;
        workers.forEach((wk, i) => {
          const y = mid - tall / 2 + i * (bh + gap), j = wk.job;
          D.box(ctx, wx, y, bw, bh, { fill: 'panel', stroke: j ? (j.slow ? 'bad' : 'accent2') : 'line' });
          if (j) { ctx.save(); D.rrect(ctx, wx, y, bw, bh, 6); ctx.clip(); ctx.globalAlpha = 0.32; ctx.fillStyle = j.slow ? th.bad : th.accent2; ctx.fillRect(wx, y, bw * (1 - j.left / j.need), bh); ctx.restore(); }
          D.text(ctx, j ? (j.slow ? 'slow ' + j.left.toFixed(1) + ' s' : 'serving') : 'idle', wx + bw / 2, y + bh / 2 + 1, { size: 11, color: j ? 'ink' : 'muted' });
        });
        const room = Math.max(1, Math.floor((wx - 20 - 46) / 13));
        queue.slice(0, room).forEach((j, i) => {
          const wait = now - j.t0; ctx.beginPath(); ctx.arc(wx - 20 - i * 13, mid, j.slow ? 7 : 5, 0, 7);
          ctx.fillStyle = j.slow ? th.hot : wait > 3 ? th.bad : wait > 1.2 ? th.warn : th.accent; ctx.fill();
        });
        if (queue.length > room) D.text(ctx, '+' + (queue.length - room), 26, mid, { size: 11, weight: 600, color: 'bad' });
        D.text(ctx, 'waiting in line: ' + queue.length + (queue.length ? ' · oldest ' + (now - queue[0].t0).toFixed(1) + ' s' : ''), 16, 16, { align: 'left', size: 11, color: 'muted' });
        // steady-state curve
        const cx0 = 44, cx1 = w - 18, cy0 = 168, cy1 = h - 30;
        const CX = r => cx0 + (cx1 - cx0) * r, CY = s => cy1 - (cy1 - cy0) * Math.min(s, YMAX) / YMAX;
        D.text(ctx, 'mean latency you settle at, ' + c + (c > 1 ? ' workers' : ' worker'), cx0, cy0 - 14, { align: 'left', size: 11, color: 'muted' });
        [0, 1, 2].forEach(v => { ctx.strokeStyle = th.line; ctx.lineWidth = 1; ctx.beginPath(); ctx.moveTo(cx0, CY(v)); ctx.lineTo(cx1, CY(v)); ctx.stroke(); D.text(ctx, v ? v + ' s' : '0', cx0 - 6, CY(v), { align: 'right', size: 10.5, color: 'muted' }); });
        [0, 0.5, 0.8, 1].forEach(r => D.text(ctx, pct(r), CX(r), cy1 + 13, { size: 10.5, color: 'muted', align: r === 1 ? 'right' : r === 0 ? 'left' : 'center' }));
        D.text(ctx, 'utilization', CX(0.25), cy1 + 13, { size: 10.5, color: 'muted' });
        ctx.beginPath(); let started = false;
        for (let r = 0; r <= 0.996; r += 0.004) { const s = theory(r, c); if (s > YMAX) break; started ? ctx.lineTo(CX(r), CY(s)) : ctx.moveTo(CX(r), CY(s)); started = true; }
        ctx.strokeStyle = th.accent; ctx.lineWidth = 2.5; ctx.stroke();
        const rho = lam / (c / S), xr = CX(Math.min(rho, 1)), s = theory(rho, c), tone = rho >= 1 ? 'bad' : rho >= 0.85 ? 'warn' : 'ok';
        ctx.save(); ctx.setLineDash([4, 4]); ctx.strokeStyle = th[tone]; ctx.lineWidth = 1.5; ctx.beginPath(); ctx.moveTo(xr, cy0); ctx.lineTo(xr, cy1); ctx.stroke(); ctx.restore();
        const dy = s <= YMAX ? CY(s) : cy0;
        ctx.beginPath(); ctx.arc(xr, dy, 6, 0, 7); ctx.fillStyle = th[tone]; ctx.fill();
        if (s > YMAX) D.text(ctx, rho >= 1 ? 'no steady state' : ms(s * 1000) + ', off the chart', xr - 11, cy1 - 14, { align: 'right', size: 11.5, weight: 600, color: tone });
        else D.text(ctx, ms(s * 1000), xr + (xr < cx0 + 60 ? 8 : -8), Math.max(dy - 15, cy0 + 8), { align: xr < cx0 + 60 ? 'left' : 'right', size: 11.5, weight: 600, color: tone });
      }
    });
    const bar = lab.controls();
    bar.slider('Arrivals', { min: 0.5, max: 16, step: 0.25, value: lam, fmt: v => v.toFixed(2) + ' / s' }, v => {
      lam = v; next = Math.min(next, 1 / lam);
      const o = lam >= c / S; if (o !== over) { over = o; if (o) log.add('Arrivals now match or exceed what the workers can serve. No line length is stable: it grows until something gives.', 'bad'); }
    });
    bar.choice('Workers', [{ value: 1, label: '1' }, { value: 2, label: '2' }, { value: 3, label: '3' }], 1, v => { setWorkers(v); over = lam >= c / S; });
    const bar2 = lab.controls();
    bar2.button('Send one slow request (4 s)', () => { taint = true; arrive(true); }, 'danger');
    bar2.button('Empty the line', () => { queue = []; full = false; });
    const tiles = lab.tiles(), tUtil = tiles.tile('Utilization'), tWait = tiles.tile('Waiting'), tMed = tiles.tile('Median, last 40'), tP95 = tiles.tile('p95, last 40');
    const log = lab.log();
    lab.note('Each worker serves 5 requests per second on average. Dots turn amber, then red, the longer they wait.');
    lab.every(0.25, () => {
      const rho = lam / (c / S);
      tUtil.set(pct(rho), rho >= 1 ? 'bad' : rho >= 0.85 ? 'warn' : 'ok'); tWait.set(String(queue.length), queue.length > 10 ? 'bad' : queue.length > 3 ? 'warn' : 'ok');
      if (done.length >= 5) { const s = done.slice().sort((a, b) => a - b); tMed.set(ms(s[Math.floor(s.length / 2)])); tP95.set(ms(s[Math.min(s.length - 1, Math.floor(s.length * 0.95))]), s[s.length - 1] > 1500 ? 'bad' : ''); }
      if (c === 1 && rho >= 0.9 && rho < 1 && !taint && queue.length >= 6) lab.done('knee');
      if (c === 1 && workers[0].job && workers[0].job.slow && queue.length >= 6) lab.done('hol');
    });
  }

  /* ---------- station 6: up or out (2D) ---------- */
  function simScale(stage, lab) {
    const TIERS = [[1000, 100], [2000, 220], [4000, 500], [8000, 1200], [16000, 3000], [32000, 8000]], ROUTER = 150, SC = 44000;
    let load = 6000, mode = 'up', stateful = false, spare = false, machines = [], tier = 0, hitCeiling = false;
    const upTier = l => { let i = 0; while (i < 5 && TIERS[i][0] < l) i++; return i; };
    const parts = () => Math.ceil(load / 1000);
    const bill = m => (m === 'up' ? TIERS[upTier(load)][1] * (spare ? 2 : 1) : parts() * 100 * (stateful && spare ? 2 : 1) + (spare && !stateful ? 100 : 0) + ROUTER);
    const partUp = i => machines.some(m => m.part === i && !m.dead);
    function capacity() {
      if (mode === 'up') return machines.some(m => !m.dead) ? TIERS[tier][0] : 0;
      if (!stateful) return machines.filter(m => !m.dead).length * 1000;
      let n = 0; for (let i = 0; i < parts(); i++) if (partUp(i)) n++; return n * 1000;
    }
    function failing() {
      if (mode === 'out' && stateful) { let down = 0; for (let i = 0; i < parts(); i++) if (!partUp(i)) down++; return down / parts(); }
      return Math.max(0, 1 - capacity() / load);
    }
    function paint() {
      const f = failing(), dead = machines.filter(m => m.dead).length;
      tCost.set('$' + num(bill(mode))); tCount.set(String(machines.length));
      tFail.set(pct(f, f > 0 && f < 0.1 ? 1 : 0), f > 0 ? 'bad' : 'ok');
      if (mode === 'up' && load > 32000) lab.done('ceiling');
      if (mode === 'up' && !spare && dead) lab.done('blastup');
      if (mode === 'out' && !stateful && spare && dead && f === 0) lab.done('spare');
      if (mode === 'out' && stateful && !spare && dead && f > 0) lab.done('state');
    }
    function build() {
      machines = [];
      if (mode === 'up') { tier = upTier(load); for (let i = 0; i < (spare ? 2 : 1); i++) machines.push({ part: 0, dead: false }); }
      else {
        for (let i = 0; i < parts(); i++) { machines.push({ part: i, dead: false }); if (stateful && spare) machines.push({ part: i, dead: false }); }
        if (spare && !stateful) machines.push({ part: parts(), dead: false });
      }
      const top = mode === 'up' && load > 32000;
      if (top && !hitCeiling) log.add('The price list stops at 32,000 rps. No amount of money buys a bigger machine, so ' + num(load - 32000) + ' rps is turned away.', 'bad');
      hitCeiling = top;
      paint();
    }
    function kill(m) {
      m.dead = !m.dead;
      if (!m.dead) { log.add('Machine restored.', 'ink'); paint(); return; }
      const f = failing(), alive = machines.filter(x => !x.dead).length;
      if (mode === 'up') log.add(alive ? 'One of the two big machines died. The other carries on, so nothing fails. That is what the second $' + num(TIERS[tier][1]) + ' a month was for.' + (stateful ? ' It only works because the standby kept a live copy of the data.' : '') : spare ? 'Both machines are dead. Everything is down.' : 'The only machine died. Every request fails until it is back.', alive ? 'ok' : 'bad');
      else if (!stateful) log.add('One of ' + machines.length + ' machines died. The balancer sends its traffic to the rest: ' + num(capacity()) + ' rps of capacity for ' + num(load) + ' rps of load. ' + (f > 0 ? 'About ' + pct(f, f < 0.1 ? 1 : 0) + ' of requests fail.' : 'Nothing fails.'), f > 0 ? 'warn' : 'ok');
      else log.add(partUp(m.part) ? 'A machine holding partition ' + (m.part + 1) + ' died. Its replica has the same data and takes over.' : 'Partition ' + (m.part + 1) + ' lived only on that machine. The 1 in ' + parts() + ' fans whose orders are there get errors. The other machines are healthy and cannot help, because they do not hold that data.', partUp(m.part) ? 'ok' : 'bad');
      paint();
    }
    lab.canvas({
      height: w => (w < 480 ? 384 : 344),
      draw(ctx, w, h) {
        const th = lab.theme(), x0 = 16, x1 = w - 16, cap = capacity(), top = 50, bot = h - 84;
        const X = v => x0 + (x1 - x0) * Math.min(v, SC) / SC;
        D.text(ctx, 'load ' + num(load) + ' rps', x0, 14, { align: 'left', size: 11.5, weight: 600 });
        D.text(ctx, 'capacity ' + num(cap) + ' rps', x1, 14, { align: 'right', size: 11.5, weight: 600, color: cap >= load ? 'ok' : 'bad' });
        D.rrect(ctx, x0, 25, x1 - x0, 10, 5); ctx.fillStyle = th.panel2; ctx.fill();
        if (cap > 0) { D.rrect(ctx, x0, 25, Math.max(6, X(cap) - x0), 10, 5); ctx.fillStyle = th.accent2; ctx.fill(); }
        if (load > cap) { ctx.fillStyle = th.bad; ctx.fillRect(X(cap), 25, X(load) - X(cap), 10); }
        ctx.fillStyle = th.ink; ctx.fillRect(X(load) - 1.5, 21, 3, 18);
        if (mode === 'up') {
          const side = 60 + 18 * tier, n = machines.length, tot = n * side + (n - 1) * 20, cy = (top + bot) / 2 - 8;
          machines.forEach((m, i) => {
            m.w = m.h = side; m.x = w / 2 - tot / 2 + i * (side + 20); m.y = cy - side / 2;
            D.box(ctx, m.x, m.y, side, side, { fill: m.dead ? 'panel2' : stateful ? 'accent' : 'accent2', stroke: m.dead ? 'bad' : false, dash: [4, 4], label: m.dead ? 'dead' : short(TIERS[tier][0]) + ' rps', sub: m.dead ? null : '$' + num(TIERS[tier][1]), ink: m.dead ? 'bad' : 'accent-ink', subInk: 'accent-ink', size: 11 });
          });
          D.text(ctx, load > 32000 ? 'biggest machine on the price list. ' + num(load - 32000) + ' rps turned away' : stateful ? 'all the data sits on this machine' : tier === 5 ? 'biggest machine on the price list' : 'size ' + (tier + 1) + ' of 6 on the price list', w / 2, cy + side / 2 + 16, { size: 11, color: load > 32000 ? 'bad' : 'muted' });
        } else {
          const cols = w < 480 ? 8 : 12, g = 6, cw = Math.min(44, (x1 - x0 - (cols - 1) * g) / cols), ch = 28, cells = parts() + (spare && !stateful ? 1 : 0);
          const gridW = Math.min(cells, cols) * (cw + g) - g, gx = w / 2 - gridW / 2, gy = top + 24, split = stateful && spare, seen = {};
          D.pill(ctx, stateful ? 'router: finds the machine with your data' : 'load balancer: any machine will do', w / 2, top + 6, { size: 10.5 });
          machines.forEach(m => {
            const i = m.part, second = seen[i]; seen[i] = true;
            const cx = gx + (i % cols) * (cw + g), cy = gy + Math.floor(i / cols) * 35, mw = split ? (cw - 3) / 2 : cw;
            m.x = cx + (second ? mw + 3 : 0); m.y = cy; m.w = mw; m.h = ch;
            D.box(ctx, m.x, m.y, mw, ch, { fill: m.dead ? 'panel2' : stateful ? 'accent' : 'accent2', stroke: m.dead ? 'bad' : false, dash: [3, 3], r: 4, label: stateful && !split && cw >= 28 ? 'p' + (i + 1) : null, ink: m.dead ? 'bad' : 'accent-ink', size: 10.5 });
          });
        }
        const ty = h - 68, mx = Math.max(bill('up'), bill('out'));
        D.text(ctx, 'monthly bill at this load', x0, ty, { align: 'left', size: 10.5, color: 'muted' });
        [['up', 'one big'], ['out', 'many small']].forEach((r, i) => {
          const y = ty + 14 + i * 24, b = bill(r[0]), sel = r[0] === mode, bx = x0 + 88, bmax = x1 - 72 - bx, small = r[0] === 'up' && load > 32000;
          D.text(ctx, r[1], x0, y + 8, { align: 'left', size: 11.5, weight: sel ? 600 : 500, color: sel ? 'ink' : 'muted' });
          D.rrect(ctx, bx, y + 2, Math.max(4, bmax * b / mx), 12, 3); ctx.fillStyle = small ? th.bad : sel ? th.accent : th.muted; ctx.fill();
          D.text(ctx, '$' + num(b), x1, y + 8, { align: 'right', size: 11.5, weight: 600, color: small ? 'bad' : sel ? 'ink' : 'muted' });
        });
      },
      onClick(x, y) { const m = machines.find(q => q.w && x >= q.x - 2 && x <= q.x + q.w + 2 && y >= q.y - 2 && y <= q.y + q.h + 2); if (m) kill(m); }
    });
    const bar = lab.controls();
    bar.slider('Load', { min: 1000, max: SC, step: 1000, value: load, fmt: v => num(v) + ' rps' }, v => { load = v; build(); });
    bar.choice('', [{ value: 'up', label: 'One big machine' }, { value: 'out', label: 'Many small machines' }], mode, v => { mode = v; build(); });
    const bar2 = lab.controls();
    bar2.toggle('Stateful (machines hold data)', false, v => { stateful = v; build(); });
    bar2.toggle('Redundancy', false, v => { spare = v; build(); });
    bar2.button('Repair all', () => { machines.forEach(m => { m.dead = false; }); paint(); });
    const tiles = lab.tiles(), tCost = tiles.tile('Monthly cost'), tCount = tiles.tile('Machines'), tFail = tiles.tile('Requests failing');
    const log = lab.log();
    lab.note('Click a machine to kill it, click again to restore it. Scaling out adds $150 a month for the balancer or router in front.');
    build();
  }

  /* ---------- station 7: maintainability (2D) ---------- */
  function simMaintain(stage, lab) {
    const MODS = [['web', 0.5, 0.09], ['checkout', 0.3, 0.36], ['shows', 0.72, 0.36], ['orders', 0.13, 0.63], ['email', 0.38, 0.63], ['pricing', 0.62, 0.63], ['seats', 0.87, 0.63], ['storage', 0.5, 0.9]].map(m => ({ id: m[0], fx: m[1], fy: m[2], x: 0, y: 0 }));
    const by = {}; MODS.forEach(m => { by[m.id] = m; });
    const CLEAN = [['web', 'checkout'], ['web', 'shows'], ['checkout', 'pricing'], ['checkout', 'orders'], ['checkout', 'email'], ['shows', 'pricing'], ['shows', 'seats'], ['orders', 'storage'], ['seats', 'storage']];
    const SHORTCUTS = [['email', 'orders'], ['storage', 'email'], ['email', 'web'], ['seats', 'pricing'], ['pricing', 'orders', -1], ['orders', 'seats', 1]];
    const CAUSES = { pricing: 'a discount rule that divides by zero', orders: 'a lock that was never released', seats: 'a cache serving stale seat counts', storage: 'a full disk', email: 'an expired mail password' };
    const rnd = Lab.rng(4);
    let design = 'tangled', metrics = false, incident = null, change = null, clock = 0, hw = 40, hh = 17;
    const edges = () => (design === 'tangled' ? CLEAN.concat(SHORTCUTS) : CLEAN);
    function dependents(id) {   // every module that can reach `id` by following arrows, with its distance
      const depth = {}, q = [id]; depth[id] = 0;
      while (q.length) { const cur = q.shift(); edges().forEach(e => { if (e[1] === cur && depth[e[0]] == null) { depth[e[0]] = depth[cur] + 1; q.push(e[0]); } }); }
      return depth;
    }
    function planChange(m) {
      const depth = dependents(m.id), others = Object.keys(depth).filter(k => k !== m.id);
      change = { id: m.id, depth, at: clock };
      tTouch.set(others.length + ' other' + (others.length === 1 ? '' : 's'), others.length >= 5 ? 'bad' : others.length >= 3 ? 'warn' : 'ok');
      log.add('You change ' + m.id + '. ' + (others.length ? 'Modules that depend on it, directly or through others: ' + others.join(', ') + '. Each needs a re-test before you ship.' : 'Nothing depends on it. Ship it.'), others.length >= 5 ? 'warn' : 'ink');
      if (m.id === 'pricing' && design === 'tangled' && others.length >= 6) lab.done('ripple');
      if (m.id === 'pricing' && design === 'layered' && others.length <= 3) lab.done('contain');
    }
    function paintIncident() {
      const n = incident ? Object.keys(incident.sym).length : 0;
      tErr.set(n + ' of 8', n ? 'warn' : 'ok'); tMin.set(incident ? incident.minutes + ' min' : '–', incident && incident.minutes > 20 ? 'bad' : '');
    }
    function breakSomething() {
      const fault = rnd.pick(['pricing', 'orders', 'seats', 'storage', 'email']);
      incident = { fault, sym: dependents(fault), seen: {}, minutes: 0, usedMetrics: metrics }; change = null; tTouch.set('–');
      const n = Object.keys(incident.sym).length;
      log.add('Pager: orders are failing. ' + n + ' of 8 modules are logging errors. ' + (metrics ? 'The dashboard shows which one started failing first.' : 'Without per-module metrics they all look alike.') + ' Click a module to inspect it (10 minutes each).', 'bad');
      paintIncident();
    }
    function inspect(m) {
      if (incident.seen[m.id]) return;
      incident.minutes += 10; incident.seen[m.id] = true;
      if (m.id === incident.fault) {
        log.add('Found it after ' + incident.minutes + ' minutes: ' + m.id + ' had ' + CAUSES[m.id] + '. Fixed.', 'ok');
        if (!incident.usedMetrics) lab.done('blind');
        if (metrics && incident.minutes === 10) lab.done('seen');
        tMin.set(incident.minutes + ' min', incident.minutes > 20 ? 'bad' : 'ok'); tErr.set('0 of 8', 'ok'); incident = null; return;
      }
      log.add(incident.sym[m.id] ? m.id + ' fails only because something it depends on fails. 10 minutes gone.' : m.id + ' is healthy. 10 minutes gone.', 'warn');
      paintIncident();
    }
    const edgePt = (a, b) => { const dx = b.x - a.x, dy = b.y - a.y, k = Math.min((hw + 3) / (Math.abs(dx) || 1e-6), (hh + 3) / (Math.abs(dy) || 1e-6), 0.5); return [a.x + dx * k, a.y + dy * k]; };
    lab.canvas({
      height: 330,
      draw(ctx, w, h, t, dt) {
        clock += dt;
        const th = lab.theme(), bw = Math.min(88, w * 0.2); hw = bw / 2;
        MODS.forEach(m => { m.x = m.fx * w; m.y = 16 + m.fy * (h - 46); });
        edges().forEach((e, i) => {
          const a = by[e[0]], b = by[e[1]], extra = i >= CLEAN.length;
          if (e[2]) {
            const sy = a.y + e[2] * (hh + 2), ey = b.y + e[2] * (hh + 2), mx = (a.x + b.x) / 2, my = sy + e[2] * 60;
            ctx.save(); ctx.setLineDash([5, 4]); ctx.strokeStyle = th.hot; ctx.lineWidth = 1.5; ctx.beginPath(); ctx.moveTo(a.x, sy); ctx.quadraticCurveTo(mx, my, b.x, ey); ctx.stroke(); ctx.restore();
            D.arrow(ctx, b.x + (mx - b.x) * 0.08, ey + (my - ey) * 0.08, b.x, ey, { color: 'hot' });
          } else { const p = edgePt(a, b), q = edgePt(b, a); D.arrow(ctx, p[0], p[1], q[0], q[1], { color: extra ? 'hot' : 'muted', dash: extra ? [5, 4] : null }); }
        });
        MODS.forEach(m => {
          let fill = 'panel', stroke = 'muted', ink = 'ink', sub = null, subInk = 'muted', width = 1.5;
          if (incident) {
            if (incident.sym[m.id]) { stroke = 'warn'; sub = 'errors'; subInk = 'warn'; width = 2.5; }
            if (metrics && m.id === incident.fault) { stroke = 'bad'; sub = 'the cause'; subInk = 'bad'; width = 3.5; }
            if (incident.seen[m.id]) { sub = 'checked'; subInk = 'muted'; }
          } else if (change) {
            const lv = change.depth[m.id];
            if (m.id === change.id) { fill = 'accent'; stroke = 'accent'; ink = subInk = 'accent-ink'; sub = 'changed'; }
            else if (lv != null && clock - change.at > lv * 0.3) { stroke = 'hot'; sub = 're-test'; subInk = 'hot'; width = 2.5; }
          }
          D.box(ctx, m.x - hw, m.y - hh, bw, hh * 2, { fill, stroke, width, label: m.id, sub, ink, subInk, size: 11.5 });
        });
        D.text(ctx, 'A \u2192 B means A depends on B' + (design === 'tangled' ? ' · dashed: a shortcut' : ''), w / 2, h - 10, { size: 10.5, color: 'muted' });
      },
      onClick(x, y) { const m = MODS.find(q => Math.abs(x - q.x) <= hw + 2 && Math.abs(y - q.y) <= hh + 2); if (!m) return; if (incident) inspect(m); else planChange(m); }
    });
    const bar = lab.controls();
    bar.choice('Design', [{ value: 'tangled', label: 'Tangled' }, { value: 'layered', label: 'Layered' }], design, v => {
      design = v; change = null; tTouch.set('–'); tDeps.set(String(edges().length), v === 'tangled' ? 'warn' : 'ok');
      if (incident) { incident.sym = dependents(incident.fault); paintIncident(); }
    });
    bar.toggle('Per-module metrics', false, v => { metrics = v; if (incident && v) incident.usedMetrics = true; });
    const bar2 = lab.controls();
    bar2.button('Break something', breakSomething, 'danger');
    bar2.button('Clear', () => { incident = null; change = null; tTouch.set('–'); paintIncident(); });
    const tiles = lab.tiles(), tDeps = tiles.tile('Dependencies', '15'), tTouch = tiles.tile('A change touches'), tErr = tiles.tile('Logging errors', '0 of 8'), tMin = tiles.tile('Time on incident');
    tDeps.set('15', 'warn');
    const log = lab.log();
    lab.note('With no incident running, click a module to plan a change to it. During an incident, a click inspects the module.');
  }

  /* ---------- challenge: launch week ---------- */
  const SIZES = { S: { name: 'Small', cap: 4000, price: 250 }, M: { name: 'Medium', cap: 10000, price: 700 }, L: { name: 'Large', cap: 24000, price: 1900 } };
  const IDLE = { write: 20, read: 60, hybrid: 25 };   // p99 of one read on an idle machine, ms
  const STRAT = { write: 'Compute on write', read: 'Compute on read', hybrid: 'Hybrid' };
  const LEVELS = {
    feed: {
      title: 'The fan feed', P: 40, R: 16000, F: 250, scan: 250, limit: 100, budget: 2800, wu: 'updates', ru: 'feed loads',
      brief: 'Fan feeds: updates from the artists each fan follows. Fans scroll far more often than artists post. The data is partitioned by fan, so work spreads evenly over however many machines you rent.',
      facts: '<b>40</b> artist updates/s, each going to <b>250</b> followers. <b>16,000</b> feed loads/s, and each fan follows 250 artists. On write: 250 inserts per update, 1 lookup per load. On read: 1 insert per update, 250 lookups per load. Hybrid: as on write, with a merge step in every load.'
    },
    ingest: {
      title: 'Door scanners', P: 3000, R: 20, F: 5, scan: 400, limit: 400, budget: 2400, replicas: true, wu: 'ticket checks', ru: 'dashboard loads',
      brief: 'Door scanners record every ticket they check and a few venue dashboards show the totals. This store is not partitioned: every machine is a full replica and applies every write itself. Extra machines share only the reads.',
      facts: '<b>3,000</b> ticket checks/s. <b>20</b> dashboard loads/s. On write: each check updates its row and 4 running totals (5 ops), and a dashboard load is 1 lookup. On read: each check is 1 op, and a dashboard load reads 400 rows. Hybrid: as on write, with a merge step in every read.'
    },
    giant: {
      title: 'The Lanterns tour', P: 80, R: 5200, F: 100, scan: 100, limit: 100, budget: 1800, wu: 'ordinary updates', ru: 'feed loads', giant: { G: 2400000, every: 30, share: 0.4, within: 5 },
      brief: 'Fan feeds in the week the Lanterns tour goes on sale. Lanterns have 2.4 million followers and post an update every 30 seconds. The data is partitioned by fan.',
      facts: '<b>80</b> ordinary updates/s, each going to <b>100</b> followers. <b>5,200</b> feed loads/s, 40% of them from Lanterns followers. On write: every update is inserted once per follower, Lanterns\u2019 too. On read: 100 lookups per load. Hybrid: ordinary updates on write, Lanterns fetched at read time (1 extra lookup for their followers).'
    }
  };
  /* Pure model: plan + level -> metrics, requirement results, stars and an explanation. No randomness. */
  function plan(cfg, lv) {
    const size = SIZES[cfg.size], n = cfg.count, st = cfg.strategy, g = lv.giant, story = [];
    const perW = st === 'read' ? 1 : lv.F, perR = st === 'read' ? lv.scan : st === 'hybrid' && g ? 1 + g.share : 1;
    const wWork = lv.P * perW, rWork = lv.R * perR, flood = g && st === 'write' ? g.G / g.every : 0;
    const rho = (k, mult) => (k < 1 ? Infinity : lv.replicas ? (wWork + rWork / k) * mult / size.cap : (wWork + rWork + flood) * mult / (k * size.cap));
    const p99 = r => (r < 1 ? IDLE[st] / (1 - r) : Infinity);
    const cases = [rho(n, 1), rho(n - 1, 1), rho(n, 1.3)].map(r => ({ rho: r, p99: p99(r) }));
    const cost = n * size.price, spare = n * size.cap - wWork - rWork;
    const deliver = g && st === 'write' ? (spare > 0 ? g.G / spare : Infinity) : 0;
    const say = (tag, text, tone, day) => story.push({ tag, text, tone, day });
    say('plan', STRAT[st] + ': ' + num(lv.P) + ' ' + lv.wu + '/s \u00d7 ' + perW + ' = ' + num(wWork) + ' ops/s of write work. ' + num(lv.R) + ' ' + lv.ru + '/s \u00d7 ' + perR + ' = ' + num(rWork) + ' ops/s of read work.', 'ink');
    if (flood) say('plan', 'Lanterns post every ' + g.every + ' s and each update is ' + num(g.G) + ' inserts. That averages ' + num(flood) + ' ops/s on top of everything else.' + (isFinite(deliver) ? ' Even with the line empty, one update would take ' + Math.ceil(deliver) + ' s to reach everyone.' : ''), 'bad');
    else if (g) say('plan', st === 'hybrid' ? 'Lanterns\u2019 updates are stored once. Their followers do one extra lookup per load. No flood of inserts.' : 'Every update is stored once, Lanterns\u2019 too. The cost moves to every single feed load.', 'ok');
    if (lv.replicas) say('plan', 'Every replica applies every write, so each machine carries all ' + num(wWork) + ' ops/s of write work by itself. Only the read work is shared.' + (wWork >= size.cap ? ' A ' + size.name + ' machine can do ' + num(size.cap) + '. More machines cannot fix that. A bigger machine or less work per write can.' : ' That alone fills ' + Math.round(100 * wWork / size.cap) + '% of a ' + size.name + ' machine, however many you rent.'), wWork >= size.cap ? 'bad' : 'ink');
    const line = (c, lead) => lead + (c.rho >= 1 ? (isFinite(c.rho) ? ' Utilization would be ' + Math.round(c.rho * 100) + '%.' : ' No machine is left.') + ' Work arrives faster than it gets done and the queue grows until requests time out.'
      : ' Utilization ' + Math.round(c.rho * 100) + '%. p99 = ' + IDLE[st] + ' ms \u00f7 (1 \u2212 ' + c.rho.toFixed(2) + ') = ' + Math.ceil(c.p99) + ' ms.');
    const tone = c => (c.p99 <= lv.limit ? 'ok' : c.rho < 1 ? 'warn' : 'bad');
    say('Mon', line(cases[0], 'A normal day on ' + n + ' ' + size.name + ' machine' + (n > 1 ? 's.' : '.')), tone(cases[0]), 0);
    say('Wed', line(cases[1], n > 1 ? 'One of ' + n + ' machines dies.' + (lv.replicas ? ' The survivors share its reads.' : ' That removes ' + Math.round(100 / n) + '% of capacity.') : 'The only machine dies.'), tone(cases[1]), 1);
    say('Fri', line(cases[2], 'The on-sale: 30% more traffic.'), tone(cases[2]), 2);
    say('bill', n + ' \u00d7 $' + num(size.price) + ' = $' + num(cost) + ' against a budget of $' + num(lv.budget) + '.', cost <= lv.budget ? 'ok' : 'bad');
    const reqs = [
      ['Monthly bill at or under $' + num(lv.budget), cost <= lv.budget, true],
      ['Monday: p99 at or under ' + lv.limit + ' ms', cases[0].p99 <= lv.limit, true],
      ['Wednesday: one machine dies and the rest still keep up', cases[1].rho < 1, true]
    ];
    if (g) reqs.push(['A Lanterns update reaches every follower within ' + g.within + ' s', deliver <= g.within, true]);
    reqs.push(['Wednesday: p99 stays at or under ' + lv.limit + ' ms with one machine dead', cases[1].p99 <= lv.limit, false]);
    reqs.push(['Friday: p99 stays at or under ' + lv.limit + ' ms with 30% more traffic', cases[2].p99 <= lv.limit, false]);
    const hard = reqs.filter(q => q[2] && !q[1]).length, soft = reqs.filter(q => !q[2] && !q[1]).length;
    return { m: { cost, wWork, rWork, flood, deliver, cap: n * size.cap, cases }, story, reqs, stars: hard ? 0 : soft === 0 ? 3 : soft === 1 ? 2 : 1 };
  }
  function simBoss(stage, lab) {
    const WAIT = '<p class="note">Make a plan, then run the week.</p>', DAYS = ['Mon · normal day', 'Wed · one machine dead', 'Fri · on-sale, +30%'];
    let lvId = 'feed', playing = false, runId = 0, shown = null, reveal = 0;
    const head = lab.controls();
    const pick = head.choice('', Object.keys(LEVELS).map(k => ({ value: k, label: LEVELS[k].title })), lvId, v => { lvId = v; runId++; playing = false; shown = null; reveal = 0; log.clear(); paintBrief(); out.body.innerHTML = WAIT; });
    const brief = lab.panel('The service', '');
    function paintBrief() {
      const lv = LEVELS[lvId], reqs = plan({ size: 'S', count: 2, strategy: 'write' }, lv).reqs;
      brief.body.innerHTML = '<p style="margin:0 0 8px">' + lv.brief + '</p><p class="note" style="margin:0 0 8px">' + lv.facts + '</p>'
        + '<p class="note" style="margin:0 0 10px">Machines per month: Small <b>4,000</b> ops/s $250 · Medium <b>10,000</b> ops/s $700 · Large <b>24,000</b> ops/s $1,900. One op is one insert or lookup. p99 of a read on an idle machine: <b>20 ms</b> on write, <b>25 ms</b> hybrid, <b>60 ms</b> on read.</p>'
        + '<ul class="reqs">' + reqs.map(q => '<li>' + q[0] + (q[2] ? ' <small>must have</small>' : '') + '</li>').join('') + '</ul>';
    }
    const form = lab.el('div', { class: 'grid2' }); stage.append(form);
    const field = label => { const f = lab.el('div', { class: 'field' }, lab.el('span', { text: label })); form.append(f); return lab.controls(f); };
    const cStrat = field('Where the work happens').choice('', Object.keys(STRAT).map(k => ({ value: k, label: STRAT[k] })), 'write');
    const cSize = field('Machine size').choice('', Object.keys(SIZES).map(k => ({ value: k, label: SIZES[k].name })), 'M');
    const cCount = field('Machines').slider('', { min: 1, max: 12, step: 1, value: 3 });
    lab.canvas({
      height: 152,
      draw(ctx, w) {
        const th = lab.theme(), x0 = 16, x1 = w - 16, X = r => x0 + (x1 - x0) * Math.min(r, 1.2) / 1.2;
        for (let i = 0; i < 3; i++) {
          const y = 8 + i * 42, c = shown && reveal > i ? shown.res.m.cases[i] : null, tone = c ? (c.p99 <= shown.limit ? 'ok' : c.rho < 1 ? 'warn' : 'bad') : 'muted';
          D.text(ctx, DAYS[i], x0, y + 8, { align: 'left', size: 11, weight: 600, color: c ? 'ink' : 'muted' });
          D.text(ctx, c ? (c.rho >= 1 ? 'overloaded' : Math.round(c.rho * 100) + '% busy · p99 ' + Math.ceil(c.p99) + ' ms') : 'not run yet', x1, y + 8, { align: 'right', size: 11, color: tone });
          D.rrect(ctx, x0, y + 18, x1 - x0, 12, 4); ctx.fillStyle = th.panel2; ctx.fill();
          if (c) { D.rrect(ctx, x0, y + 18, Math.max(6, X(c.rho) - x0), 12, 4); ctx.fillStyle = th[tone]; ctx.fill(); }
          ctx.fillStyle = th.ink; ctx.fillRect(X(1) - 1, y + 15, 2, 18);
        }
        D.text(ctx, '0%', x0, 142, { align: 'left', size: 10.5, color: 'muted' }); D.text(ctx, '100% busy', X(1), 142, { size: 10.5, color: 'muted' });
      }
    });
    const run = lab.controls();
    run.button('Run launch week', () => {
      if (playing) return; playing = true; const my = ++runId, lv = LEVELS[lvId], id = lvId;
      const res = plan({ size: cSize.value, count: cCount.value, strategy: cStrat.value }, lv);
      shown = { res, limit: lv.limit }; reveal = 0; log.clear(); out.body.innerHTML = '<p class="note">Running…</p>';
      res.story.forEach((ev, i) => lab.after(0.3 + i * 0.7, () => { if (my !== runId) return; log.add(ev.tag + '  ' + ev.text, ev.tone); if (ev.day != null) reveal = ev.day + 1; }));
      lab.after(0.6 + res.story.length * 0.7, () => {
        if (my !== runId) return; playing = false;
        const stars = res.stars, m = res.m;
        out.body.innerHTML = '<ul class="reqs">' + res.reqs.map(q => '<li class="' + (q[1] ? 'pass' : 'fail') + '">' + q[0] + (q[2] ? ' <small>must have</small>' : '') + '</li>').join('') + '</ul>'
          + '<p class="note" style="margin-top:10px">Work <b>' + num(m.wWork + m.rWork + m.flood) + ' ops/s</b> · fleet capacity <b>' + num(m.cap) + ' ops/s</b> · bill <b>$' + num(m.cost) + '</b></p>'
          + '<p style="margin:10px 0 0"><b>' + (stars === 3 ? 'The plan held all week. Three stars.' : stars ? 'The must-haves held. ' + stars + (stars > 1 ? ' stars.' : ' star.') + ' The log above shows where the headroom ran out.' : 'A must-have failed. The log above shows which choice caused it. Change the plan and run it again.') + '</b></p>';
        lab.score(stars, '', id);
      });
    }, 'primary');
    const log = lab.log({ max: 12 });
    const out = lab.panel('Friday review', WAIT);
    paintBrief(); pick.set(lvId);
  }
  Lab._ch01plan = plan; Lab._ch01levels = LEVELS;

  Lab.chapter({
    id: 'ch01',
    stations: [
      {
        id: 'faults', title: 'Fault or failure',
        body: `<p>Parts break: a disk dies, a process runs out of memory, someone pushes a bad setting. Each is a <span class="term">fault</span>. A <span class="term">failure</span> is the whole site no longer serving fans. <span class="term">Redundancy</span>, two of each part, keeps most faults from becoming failures.</p>`,
        more: `<p>Redundancy works well against hardware faults, because two machines rarely die in the same minute by chance. The price is a second machine that mostly sits idle.</p>
<p>It does little against two other kinds of fault:</p>
<ul><li><b>Software bugs.</b> Both copies run the same code. An input that crashes one crashes the other.</li>
<li><b>Human error.</b> A bad release or setting reaches every copy at once, unless you send it to one copy first and watch. That is a <span class="term">staged rollout</span>.</li></ul>
<p>The service on the right handles a request about twice a second.</p>`,
        tasks: [
          { id: 'spof', text: 'Run one of each part, break one, and watch requests fail', cue: ['Redundancy (two of each part)', 'canvas'],
            predict: { q: 'Launch week: Stagelark runs on one balancer, one app server and one database. The app server dies. What do fans see?', options: ['Slow pages, served straight from the database', 'Every request fails', 'Only checkout fails. Browsing still works.'], answer: 1, why: 'Every request needs all three tiers. With one of each, any single dead part is a failure of the whole site.' },
            hint: 'Untick <b>Redundancy (two of each part)</b>, then click any box or cylinder in the 3D view so it turns red.' },
          { id: 'tolerate', text: 'With two of each part, break one copy in every tier', cue: 'canvas',
            predict: { q: 'Stagelark now runs two of every part. One balancer, one app server and one database die at the same time. What do fans see?', options: ['Everything fails. Three faults are too many.', 'About half of requests fail', 'Nothing. Every request still succeeds.'], answer: 2, why: 'Each tier still has one live copy, and traffic goes only to live copies. Three faults, no failure.' },
            hint: 'Tick <b>Redundancy (two of each part)</b> and press <b>Repair all</b>. Then click one balancer, one app server and one database so each turns red.' },
          { id: 'bug', text: 'Ship build 2 to every app server at once', cue: 'Deploy build 2 (it has a bug)',
            predict: { q: 'Two healthy app servers. You deploy a build with a crash bug to both at once. What happens?', options: ['Both crash and every request fails', 'One crashes and its twin keeps serving', 'Both slow down but keep serving'], answer: 0, why: 'Redundancy covers faults that strike copies independently. Both copies run the same code, so the same bug takes both.' },
            hint: 'Keep <b>Redundancy</b> ticked and <b>Staged rollout</b> unticked, then press <b>Deploy build 2 (it has a bug)</b>.' },
          { id: 'canary', text: 'Roll back, then ship build 2 as a staged rollout', cue: ['Roll back', 'Staged rollout', 'Deploy build 2 (it has a bug)'],
            predict: { q: 'Staged rollout: a build with a crash bug goes to one of two app servers first, and the rollout waits for its health check. What do fans see?', options: ['Half of all requests fail', 'Almost nothing. The other server takes the traffic.', 'Everything fails once the rollout finishes'], answer: 1, why: 'The first server crashes, fails its health check, and the rollout stops. The second still runs the old build and serves everyone.' },
            hint: 'Press <b>Roll back</b> and <b>Repair all</b>, tick <b>Staged rollout</b>, then press <b>Deploy build 2 (it has a bug)</b>.' }
        ],
        takeaway: 'Redundancy turns independent faults into non-events. It does nothing for a fault that every copy shares.',
        sim: simFaults
      },
      {
        id: 'load', title: 'Describe the load',
        body: `<p>"Can it handle the load?" has no answer until you say what the load is. You describe it with a few numbers called <span class="term">load parameters</span>. For Stagelark's fan feed they are artist updates per second, feed loads per second, and <span class="term">fan-out</span>: how many followers each update reaches.</p>`,
        more: `<p>Fans follow artists. When an artist posts an update, such as a new show, it has to appear in each follower's feed. The three numbers decide where that work should happen.</p>
<div class="vs"><div><h4>Compute on write</h4><ul><li class="good">Each update is copied into every follower's stored feed. A feed load is one lookup.</li><li class="bad">One update costs one insert per follower.</li></ul></div>
<div><h4>Compute on read</h4><ul><li class="good">An update is stored once.</li><li class="bad">Every feed load gathers updates from every artist the fan follows.</li></ul></div>
<div><h4>Hybrid</h4><ul><li class="good">Copy ordinary updates on write. Fetch the few giant acts at read time.</li><li class="bad">Two code paths to build and keep correct.</li></ul></div></div>
<p>Averages hide the worst case. One act with ten million followers turns a single update into ten million inserts.</p>`,
        tasks: [
          { id: 'ratio', text: 'Make compute on read the cheaper strategy', cue: ['Updates / s', 'Feed loads / s'],
            predict: { q: 'A fan feed: each artist update goes to 150 followers, and each fan follows 150 artists. When is building feeds at read time the cheaper choice?', options: ['Always. Each update is stored only once.', 'When updates outnumber feed loads', 'When feed loads outnumber updates'], answer: 1, why: 'Each strategy multiplies one side by 150. Put the multiplier on the rarer side. Feeds are usually read far more than written, so compute on write tends to win.' },
            hint: 'Drag <b>Feed loads / s</b> down to about 500, then drag <b>Updates / s</b> above it. The <b>Cheaper when steady</b> tile flips to "on read".' },
          { id: 'backlog', text: 'Compute on write: give Lanterns 10M followers and make them post', cue: ['Lanterns followers', 'Lanterns post'],
            predict: { q: 'Compute on write. The fleet has about 300,000 ops a second to spare. Lanterns, with 10 million followers, post one update. How long until the last follower gets it?', options: ['Under a second. It is a single write.', 'It never arrives. The fleet is swamped.', 'About half a minute'], answer: 2, why: 'One update becomes 10 million inserts. At about 300,000 a second that takes half a minute, and every ordinary update waits in the same line.' },
            hint: 'Pick <b>Compute on write</b> next to <b>Running</b>, drag <b>Lanterns followers</b> to 10M or more, then press <b>Lanterns post</b>.' },
          { id: 'hybrid', text: 'Switch to hybrid and make Lanterns post again', cue: ['Hybrid', 'Lanterns post'],
            predict: { q: 'Hybrid: ordinary updates are copied on write, but updates from Lanterns are fetched at read time. Lanterns post to 10 million followers. How big is the backlog?', options: ['None. The update is stored once.', 'The same 10 million inserts', 'Half as big'], answer: 0, why: 'Nothing is fanned out. Each follower does one extra lookup on their next feed load. The price is two code paths to keep correct.' },
            hint: 'Pick <b>Hybrid</b> next to <b>Running</b>, keep <b>Lanterns followers</b> at 10M or more, then press <b>Lanterns post</b>.' }
        ],
        takeaway: 'Name the two or three numbers that drive the work, then check the design against the biggest one of each. The average will not warn you.',
        sim: simLoad
      },
      {
        id: 'percentiles', title: 'Latency is a distribution',
        body: `<p>Send the same request a thousand times and you get a thousand response times: a <span class="term">distribution</span>. Sort them. The middle one is the <span class="term">median</span>, or p50. <span class="term">p99</span> is the time only 1 request in 100 exceeds. These <span class="term">percentiles</span> show what fans feel. One average cannot.</p>`,
        more: `<p>A cache miss, a retried packet, a pause while the runtime tidies its memory: each adds delay to some requests and none to others.</p>
<p><span class="term">p95</span> is the value 95% of the way along the sorted list. The high percentiles are called the <span class="term">tail</span>, and the tail is where slow experiences show up.</p>
<p>The <span class="term">mean</span> is a poor guide. It says nothing about how many people had a bad time, and a few terrible requests barely shift it.</p>
<p>Chasing the tail costs something too: p99.9 needs thousands of samples before it is stable, and each extra nine is harder to improve.</p>
<p>The chart's scale is stretched: each labeled step to the right doubles the time.</p>`,
        check: { q: 'A bug makes 1 seat lookup in 200 take ten seconds. Your dashboard shows the mean and p99. What do you see?', options: ['Both jump', 'The mean rises a little and p99 does not move', 'p99 jumps and the mean does not move'], answer: 1, why: 'p99 ignores the slowest 1%, and the bug touches 0.5%. The mean rises by 10 s \u00f7 200 = 50 ms, which is easy to miss. You would need p99.9 or the maximum to catch it.' },
        tasks: [
          { id: 'limit', text: 'Move your limit until about 5% of requests are over it', cue: 'canvas',
            predict: { q: 'You move a limit line across a latency chart until exactly 5% of requests are slower than it. Which percentile is your line sitting on?', options: ['p5', 'p50', 'p95'], answer: 2, why: 'p95 is the time 95% of requests beat. The 5% over your line are exactly the requests slower than that.' },
            hint: 'Wait a few seconds for the chart to fill. Click the chart on the <b>p95</b> line, near 170 ms, and watch the <b>Over your limit</b> tile. Click again until it reads about 5%.' },
          { id: 'tail', text: 'Stall 2% of requests and compare p99 with the mean', cue: '2%',
            predict: { q: 'Most requests take about 80 ms. Then 2% of them start stalling for an extra second. Which number gives it away?', options: ['The median. It doubles.', 'p99. It jumps to about a second.', 'The mean. It jumps past 500 ms.'], answer: 1, why: 'More than 1% of requests stall, so p99 lands among them. The mean rises by only 2% of a second, about 20 ms.' },
            hint: 'Pick <b>2%</b> next to <b>Long pauses hit</b>, then wait about five seconds for 600 samples.' },
          { id: 'hidden', text: 'Stall 0.5% of requests and look for them in p99', cue: '0.5%',
            predict: { q: 'Stagelark serves 150 requests a second. Half a percent of them stall for over a second, and p99 still looks healthy. How many fans hit a stall each minute?', options: ['About 45', 'About 1', 'Almost none. A healthy p99 rules it out.'], answer: 0, why: '150 \u00d7 60 \u00d7 0.005 = 45 a minute. p99 ignores the slowest 1% of requests, so it never sees them.' },
            hint: 'Pick <b>0.5%</b> next to <b>Long pauses hit</b> and wait about eight seconds for 1,000 samples. The big dots under the chart are the stalled requests.' }
        ],
        takeaway: 'Report percentiles. Pick the one that matches how many unhappy fans you are willing to miss.',
        sim: simPercentiles
      },
      {
        id: 'tail', title: 'The tail gets amplified',
        body: `<p>A Stagelark show page asks for the seat map, prices, reviews and dozens of other things in parallel, and it is ready when the <em>slowest</em> answer arrives. So a delay that is rare per call becomes common per page. This is <span class="term">tail latency amplification</span>.</p>`,
        more: `<p>If each call is slow 1% of the time, the page is fast only when every call is fast. With <code>n</code> calls that chance is <code>0.99<sup>n</sup></code>, and it shrinks quickly.</p>
<p>There are two ways out. Call fewer things per page. Or <span class="term">hedge</span>: when a call has not answered by the time 95% of calls usually have, send a second copy to another replica and take whichever answer comes first.</p>
<p>Hedging costs about 5% more backend traffic. It only helps when slowness is bad luck on one replica. If the backend is slow because it is overloaded, extra requests make things worse.</p>`,
        check: { q: 'A page calls 30 services in parallel. Each one is fast 99% of the time. About what share of page loads hit at least one slow call?', options: ['About 1%', 'About 3%', 'About 26%'], answer: 2, why: 'All 30 must be fast: 0.99 multiplied by itself 30 times is 0.74. The other 26% of page loads wait for a slow call.' },
        tasks: [
          { id: 'half', text: 'Add backends until more than half of all pages are slow', cue: 'Backends per page',
            predict: { q: 'Each backend call is slow 1 time in 100. How many parallel calls must a page make before more than half of its loads are slow?', options: ['About 70', 'About 50', 'More than 100'], answer: 0, why: 'A page is fast only if every call is, and 0.99 multiplied by itself 69 times falls below one half. Adding 1% per call overshoots, because slow calls can coincide.' },
            hint: 'Keep hedging off and <b>1 time in 100</b> selected. Drag <b>Backends per page</b> to the right until the <b>Slow pages, 1,500 simulated</b> tile passes 50%.' },
          { id: 'rare', text: 'Make backends ten times better, then call 100 per page', cue: ['1 time in 1,000', 'Backends per page'],
            predict: { q: 'You make every backend ten times better: slow 1 time in 1,000, down from 1 in 100. A page calls 100 of them. Is the slow-page problem solved?', options: ['Yes. Slow pages become too rare to notice.', 'No. About 1 page in 10 is still slow.', 'No. Nothing improves at all.'], answer: 1, why: '0.999 multiplied by itself 100 times is 0.905, so 9.5% of pages still wait on a slow call. Better backends help, and 100 chances per page still add up.' },
            hint: 'With hedging off, pick <b>1 time in 1,000</b>, then drag <b>Backends per page</b> all the way to 100.' },
          { id: 'hedge', text: 'With 50 or more backends, get slow pages under 5%', cue: ['Hedge after 80 ms', 'Backends per page'],
            predict: { q: 'About 95% of backend calls answer within 80 ms. Hedging sends a second copy of any call that has not. How much extra backend traffic does that cost?', options: ['Double. Every call is sent twice.', 'Almost none, well under 1%', 'About 5% more calls'], answer: 2, why: 'Only the slowest 5% of calls get a second copy. A page is now slow only when both copies are, which is rare.' },
            hint: 'Pick <b>1 time in 100</b>, set <b>Backends per page</b> to 50 or more, then tick <b>Hedge after 80 ms</b>.' }
        ],
        takeaway: 'What fans feel is the slowest of everything a page waits for. Per-service p99 understates it badly.',
        sim: simTail
      },
      {
        id: 'queue', title: 'Queues and the last 10%',
        body: `<p>A server works on only so many requests at once. The rest wait in a <span class="term">queue</span>, and to a fan, waiting counts as response time. <span class="term">Utilization</span> is the share of time the server is busy. As it nears 100%, waits grow without limit.</p>`,
        more: `<p>Utilization is arrivals per second divided by what the server can serve per second. Requests arrive in clumps, so even at 50% some of them wait. As utilization climbs, the clumps overlap and the line stops clearing between them.</p>
<p>For one worker with random arrivals, mean response time is about the service time divided by <code>(1 − utilization)</code>. At 50% that is twice the service time. At 90% it is ten times. At 100% no line length is stable.</p>
<p><span class="term">Head-of-line blocking</span> is the second effect. One slow request holds its worker, and everything behind it waits, however cheap.</p>
<p>More workers ease both, and idle workers cost money. Capacity planning is deciding how much idleness to pay for.</p>`,
        check: { q: 'One worker runs at 50% utilization with a mean response time of 400 ms. Traffic grows until it runs at 90%. What happens to the mean response time?', options: ['About 720 ms. It grows in step with traffic.', 'About 2 seconds. Five times longer.', 'It stays at 400 ms until utilization reaches 100%.'], answer: 1, why: 'The service time is 200 ms. At 50% the response time is 200 \u00f7 0.5 = 400 ms. At 90% it is 200 \u00f7 0.1 = 2,000 ms.' },
        tasks: [
          { id: 'knee', text: 'With one worker, run at 90 to 95% until a line builds', cue: 'Arrivals',
            predict: { q: 'One worker serves 5 requests a second on average. Requests arrive at random, 4.75 a second on average. What does the line do?', options: ['Stays near empty. The worker is faster than arrivals.', 'Builds up and rarely clears', 'Grows forever'], answer: 1, why: 'Arrivals come in clumps. At 95% busy the worker has almost no slack to clear one clump before the next lands.' },
            hint: 'Keep <b>Workers</b> on 1. Drag <b>Arrivals</b> to 4.50 or 4.75 / s (the arrow keys move it one step) and wait for 6 requests in the line. It can take 20 seconds.' },
          { id: 'hol', text: 'Send one slow request and watch cheap ones pile up behind it', cue: ['Send one slow request (4 s)', 'Empty the line', 'Arrivals'],
            predict: { q: 'One worker serves requests in arrival order. A request needing 4 seconds arrives, and 200 ms requests keep coming behind it. How long do the cheap ones wait?', options: ['Up to 4 seconds, stuck behind the slow one', 'About 200 ms, as usual', 'No time. Cheap requests jump ahead.'], answer: 0, why: 'The worker does one request at a time, in order. Everything behind the slow one waits for it, however cheap.' },
            hint: 'With one worker, drag <b>Arrivals</b> back to about 3.00 / s, press <b>Empty the line</b>, then press <b>Send one slow request (4 s)</b>.' },
          { id: 'bypass', text: 'Add a second worker and send another slow request', cue: ['2', 'Send one slow request (4 s)'],
            predict: { q: 'Two workers share one line. A request needing 4 seconds takes one of them. What happens to the 200 ms requests behind it?', options: ['They wait 4 seconds, as before', 'They wait about 2 seconds: half as long', 'The free worker serves them with little delay'], answer: 2, why: 'The slow request ties up one worker and the other keeps the line moving. The cost is a second worker that sits idle most of the time.' },
            hint: 'Pick <b>2</b> next to <b>Workers</b>, then press <b>Send one slow request (4 s)</b> and watch the other worker.' }
        ],
        takeaway: 'Latency is flat until utilization is high, then it turns into a wall. Plan to stay left of the wall on a bad day.',
        sim: simQueue
      },
      {
        id: 'scale', title: 'Up or out',
        body: `<p>When the on-sale outgrows one machine you have two moves. <span class="term">Scaling up</span> swaps it for a bigger machine. <span class="term">Scaling out</span> spreads the load over more machines. Which one works depends on price, on the biggest machine for sale, and on whether the machines hold data.</p>`,
        more: `<div class="vs"><div><h4>Scale up</h4><ul><li class="good">The software does not change.</li><li class="bad">Price grows faster than capacity, the biggest machine is a hard ceiling, and one machine is one thing to lose.</li></ul></div>
<div><h4>Scale out</h4><ul><li class="good">Cheap machines, no ceiling, and a dead machine takes out a small slice.</li><li class="bad">You now run a distributed system: routing, more parts, more ways to fail.</li></ul></div></div>
<p>A <span class="term">stateless</span> service keeps nothing between requests, so any machine can answer any request and a load balancer is enough. A <span class="term">stateful</span> one, such as a database, keeps data on its machines. The data must be split up, each request must find the machine holding its piece, and a dead machine takes its piece with it unless a copy lives elsewhere.</p>
<p>The prices are invented and shaped like real ones.</p>`,
        check: { q: 'A stateless service runs on 10 small machines sized exactly for its load, with no spare. One machine dies. What do fans see?', options: ['Nothing. The other nine absorb it.', 'About 1 request in 10 fails or queues until the machine is replaced', 'The whole service goes down'], answer: 1, why: 'Nine machines can do 90% of the work. Scaling out shrinks the blast radius to a tenth. Bringing it to zero takes a spare machine.' },
        tasks: [
          { id: 'ceiling', text: 'With one big machine, push the load past 32,000 rps', cue: 'Load',
            predict: { q: 'The biggest machine on the price list handles 32,000 requests a second. The on-sale brings 40,000. What can more money buy?', options: ['A bigger machine, at a steep price', 'Nothing bigger. The extra 8,000 are turned away.'], answer: 1, why: 'Scaling up stops at the largest machine anyone sells. Past it, the only move left is more machines.' },
            hint: 'Keep <b>One big machine</b> selected and drag <b>Load</b> all the way to the right.' },
          { id: 'blastup', text: 'Kill the one big machine with redundancy off', cue: 'canvas',
            predict: { q: 'All of Stagelark runs on one big machine with no standby. It dies during the on-sale. What do fans see?', options: ['Every request fails until it is back', 'Slower pages while it restarts', 'Nothing. A big machine has spare parts inside.'], answer: 0, why: 'One machine is one thing to lose. Surviving its death means paying for a second machine of the same size.' },
            hint: 'With <b>One big machine</b> selected and <b>Redundancy</b> unticked, click the machine in the picture.' },
          { id: 'spare', text: 'Many small stateless machines with a spare: kill one', cue: ['Many small machines', 'Redundancy', 'canvas'],
            predict: { q: 'Six small stateless machines at $100 a month each carry the full load. What does it cost to lose one of them with no failed requests?', options: ['Nothing. The load balancer handles it for free.', '$600 more: a twin for every machine', '$100 more: one spare machine'], answer: 2, why: 'Any stateless machine can take any request, so one spare covers whichever machine dies. Without the spare, a sixth of requests would fail.' },
            hint: 'Pick <b>Many small machines</b>, untick <b>Stateful (machines hold data)</b>, tick <b>Redundancy</b>, then click any machine in the picture.' },
          { id: 'state', text: 'Many small stateful machines, no replicas: kill one', cue: ['Many small machines', 'Stateful (machines hold data)', 'canvas'],
            predict: { q: 'Orders are split across six database machines, one partition each, no replicas. One machine dies. The other five are healthy. What happens?', options: ['The other five take over its work. Nothing fails.', 'Fans whose orders lived on it get errors', 'All six partitions go offline'], answer: 1, why: 'The healthy machines do not hold that data, so they cannot answer for it. Surviving this needs a replica of every partition, which doubles the machine bill.' },
            hint: 'Pick <b>Many small machines</b>, tick <b>Stateful (machines hold data)</b>, untick <b>Redundancy</b>, then click any machine in the picture.' }
        ],
        takeaway: 'Scale up until price or the ceiling stops you. Scale out stateless parts freely, and treat scaling out state as a project of its own.',
        sim: simScale
      },
      {
        id: 'maintain', title: 'Easy to live with',
        body: `<p>Most of what software costs is spent after launch: running it, fixing it, changing it. Three properties decide how that goes: <span class="term">operability</span>, <span class="term">simplicity</span> and <span class="term">evolvability</span>. The picture is Stagelark's order system, built from eight modules.</p>`,
        more: `<ul><li><b>Operability</b>: the people running it can see what it is doing and keep it healthy. Metrics for each component are the plainest example.</li>
<li><b>Simplicity</b>: a new engineer can understand it. The enemy is complexity the problem never asked for, such as modules reaching into each other's internals.</li>
<li><b>Evolvability</b>: you can change one thing without touching everything else.</li></ul>
<p>An arrow from A to B means A depends on B, so a change or a fault in B can reach A. Both designs do the same job. The tangled one grew shortcuts over the years.</p>
<p>None of this is free. Clean boundaries and good metrics take time you could spend on features, and a boundary drawn in the wrong place is expensive to move.</p>`,
        tasks: [
          { id: 'ripple', text: 'In the tangled design, plan a change to <b>pricing</b>', cue: 'canvas',
            predict: { q: 'An order system has eight modules, tangled by years of shortcuts. You change the pricing module. How many of the other seven need a re-test?', options: ['Three: only the modules that call pricing directly', 'About half of them', 'All seven'], answer: 2, why: 'Dependencies chain. A shortcut lets a module that never calls pricing break anyway, through one that does.' },
            hint: 'Leave <b>Design</b> on <b>Tangled</b> and click the <b>pricing</b> box in the picture. If an incident is running, press <b>Clear</b> first.' },
          { id: 'contain', text: 'Switch to the layered design and change <b>pricing</b> again', cue: ['Layered', 'canvas'],
            predict: { q: 'The same eight modules, now in clean layers with no shortcuts. You change pricing again. How many of the other seven need a re-test?', options: ['None', 'Three: its two callers, and web above them', 'Still all seven'], answer: 1, why: 'Without shortcuts, only checkout and shows call pricing, and only web sits above them. Clean layers keep a change from spreading sideways.' },
            hint: 'Pick <b>Layered</b>, then click the <b>pricing</b> box again.' },
          { id: 'blind', text: 'With metrics off, break something and hunt for the cause', cue: ['Break something', 'canvas'],
            predict: { q: 'Stagelark orders are failing and all eight modules log errors. There are no per-module metrics, and inspecting a module takes 10 minutes. How long can the hunt take?', options: ['Up to 80 minutes, one module at a time', '10 minutes. The module with the most errors is the cause.'], answer: 0, why: 'A broken module makes everything that depends on it fail too. With errors everywhere, nothing tells the cause from its victims.' },
            hint: 'Untick <b>Per-module metrics</b>, press <b>Break something</b>, then click module boxes one at a time until the log says "Found it".' },
          { id: 'seen', text: 'With metrics on, find the next cause in one inspection', cue: ['Per-module metrics', 'Break something', 'canvas'],
            predict: { q: 'The same outage, but each module now has its own metrics showing which one started failing first. How many inspections does it take to find the cause?', options: ['Several. Metrics only add more graphs to read.', 'One. You go straight to the module that failed first.'], answer: 1, why: 'The cause fails first and its dependents follow. Seeing that order turns a search into a lookup. The price is building and running the metrics.' },
            hint: 'Tick <b>Per-module metrics</b>, press <b>Break something</b>, then click the box with the thick red border marked "the cause".' }
        ],
        takeaway: 'Every extra dependency widens what a change touches and what an outage hides behind. Visibility and clear boundaries are how you buy that back.',
        sim: simMaintain
      },
      {
        id: 'boss', kind: 'challenge', title: 'Launch week',
        body: `<p>Stagelark launches three services this week. For each, you get the expected load, a monthly budget and a p99 promise. Choose where the work happens, which machines to rent and how many. Then the week tests your plan: a normal Monday, a dead machine on Wednesday, and 30% more traffic for Friday's on-sale.</p>`,
        more: `<p>The promise is a <span class="term">service-level objective</span> (SLO): the p99 response time you commit to. Redundancy is the machines you rent beyond what a normal day needs.</p>
<p>Do the arithmetic before you run it. Work per second comes from the load numbers and your strategy. Utilization is work divided by capacity. p99 is the idle figure multiplied by <code>1 ÷ (1 − utilization)</code>.</p>
<p>A failed <b>must have</b> costs every star. Each other miss costs one. The three services need three different plans.</p>`,
        levels: [{ id: 'feed', title: 'The fan feed' }, { id: 'ingest', title: 'Door scanners' }, { id: 'giant', title: 'The Lanterns tour' }],
        sim: simBoss
      }
    ]
  });
})();
