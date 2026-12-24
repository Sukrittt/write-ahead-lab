/* Chapter 8: When the network lies. Silence, timeouts, clocks, pauses, fencing and majorities. */
(function () {
  'use strict';
  const D = Lab.draw;
  /* a tile setter that only touches the DOM when the text or tone changes (safe to call every frame) */
  const live = tile => { let last = ''; return (v, tone) => { const k = v + '|' + (tone || ''); if (k !== last) { last = k; tile.set(v, tone || ''); } }; };

  /* ---------- station 1: four failures, one symptom (2D) ---------- */
  function simSilence(stage, lab) {
    const TIMEOUT = 2, C = { x: 0, y: 0 }, S = { x: 0, y: 0 }, net = lab.packets();
    const FATE = { none: 'Nothing went wrong.', reqlost: 'The request was lost before it reached the server. Nothing was charged.', crash: 'The server was down. Nothing was charged.', slow: 'The server was busy and took over 3 s. It did charge the order.', replylost: 'The server charged the order. Its reply was lost on the way back.' };
    let now = 0, seq = 0, cur = null, jobs = [], marks = [], applied = {}, keys = {}, sameSet = {}, timeouts = 0, busy = 0;
    const charged = () => (cur ? applied[cur.id] || 0 : 0);
    function paint() {
      if (!cur) { tKnow.set('nothing sent'); tSrv.set(reveal.value ? '0 times' : 'hidden'); return; }
      tKnow.set(cur.state === 'waiting' ? 'waiting' : cur.state === 'ok' ? 'order went through' : 'nothing', cur.state === 'ok' ? 'ok' : cur.state === 'timeout' ? 'warn' : 'accent');
      const n = charged(); tSrv.set(reveal.value ? n + (n === 1 ? ' time' : ' times') : 'hidden', !reveal.value ? '' : n > 1 ? 'bad' : n === 1 ? 'ok' : '');
      tOut.set(String(timeouts), timeouts ? 'warn' : '');
    }
    function work(a) {                                   // the server handles one request
      if (a.key && keys[a.id]) { a.did = 'dup'; if (a.retry) lab.done('key'); if (reveal.value) log.add('The server has already handled key #' + a.id + '. It does not charge again and sends back the stored answer.', 'ok'); }
      else {
        applied[a.id] = (applied[a.id] || 0) + 1; if (a.key) keys[a.id] = true; a.did = 'charged';
        if (applied[a.id] >= 2) { lab.done('double'); if (reveal.value) log.add('The server charges order #' + a.id + ' a second time. It has no way to know this is a repeat.', 'bad'); }
      }
      paint();
      const lose = a.fault === 'replylost';
      net.send({ from: S, to: C, dur: 0.45, color: 'ok', label: 'OK', lost: lose ? 0.5 : null,
        onLost() { mark(0.5, 'reply lost'); },
        onArrive() {
          if (cur === a && a.state === 'waiting') { a.state = 'ok'; log.add('Order #' + a.id + ': reply "OK" after ' + (now - a.start).toFixed(1) + ' s.', 'ok'); paint(); }
          else log.add('A late "OK" for order #' + a.id + ' arrives. The client stopped waiting long ago and ignores it.', 'warn');
        } });
    }
    function mark(f, text) { marks.push({ f, text, until: now + 2.2 }); if (marks.length > 4) marks.shift(); }
    function send(retry) {
      if (cur && cur.state === 'waiting') return;
      if (retry && (!cur || cur.state === 'ok')) { log.add(cur ? 'Order #' + cur.id + ' was confirmed. There is nothing to retry.' : 'Send an order first.', ''); return; }
      const fault = mode.value, a = { id: retry ? cur.id : ++seq, start: now, state: 'waiting', fault, key: useKey.value, retry };
      cur = a; delete applied[a.id - 20]; delete keys[a.id - 20];
      log.add((retry ? 'The client sends order #' + a.id + ' again' : 'The client sends order #' + a.id + ': charge $64 for two seats') + (a.key ? ', with idempotency key #' + a.id + '.' : '.'), 'ink');
      paint();
      net.send({ from: C, to: S, dur: 0.45, label: 'charge', lost: fault === 'reqlost' ? 0.55 : null,
        onLost() { mark(0.55, 'request lost'); },
        onArrive() { if (fault === 'crash') { mark(0.93, 'nobody home'); return; } busy++; jobs.push({ a, at: now + (fault === 'slow' ? 3.2 : 0.15) }); } });
    }
    lab.canvas({
      height: 290,
      draw(ctx, w, h, t, dt) {
        now += dt; const th = lab.theme();
        C.x = Math.max(46, w * 0.12); C.y = h * 0.46; S.x = w - Math.max(58, w * 0.14); S.y = C.y;
        for (let i = jobs.length - 1; i >= 0; i--) if (now >= jobs[i].at) { const j = jobs.splice(i, 1)[0]; busy--; work(j.a); }
        if (cur && cur.state === 'waiting' && now - cur.start >= TIMEOUT) {
          cur.state = 'timeout'; timeouts++;
          log.add('Order #' + cur.id + ': no reply after 2.0 s. The client gives up. It cannot tell why.', 'warn');
          if (reveal.value) log.add('What really happened: ' + FATE[cur.fault], 'ink');
          else if (cur.fault !== 'none') { sameSet[cur.fault] = 1; if (Object.keys(sameSet).length >= 3) lab.done('same'); }
          paint();
        }
        net.update(dt);
        D.arrow(ctx, C.x + 26, C.y, S.x - 32, S.y, { head: false, width: 2 });
        net.draw(ctx);
        marks.forEach(k => { if (now < k.until) { const x = C.x + (S.x - C.x) * Lab.ease(k.f); D.text(ctx, '\u2715', x, C.y, { size: 16, color: 'bad', weight: 700 }); D.text(ctx, k.text, Lab.clamp(x, C.x + 80, S.x - 46), C.y + 24, { size: 11, color: 'bad' }); } });
        const down = mode.value === 'crash';
        D.node(ctx, S.x, S.y, 28, { dead: down, label: busy > 0 ? '\u2026' : 'srv', sub: down ? 'server down' : busy > 0 ? 'server, busy' : 'server', fill: 'panel' });
        if (cur) D.text(ctx, 'order #' + cur.id + ' charged ' + charged() + '\u00d7', w - 14, S.y + 64, { size: 11.5, align: 'right', weight: 600, color: charged() > 1 ? 'bad' : 'ink' });
        if (!reveal.value) {                              // everything past the client's own port is hidden
          const fx = C.x + 44, fw = w - fx - 8;
          ctx.save(); D.rrect(ctx, fx, 8, fw, h - 16, 8); ctx.fillStyle = th.panel2; ctx.fill(); ctx.clip();
          ctx.strokeStyle = th.line; ctx.lineWidth = 1; ctx.beginPath();
          for (let x = fx - h; x < fx + fw; x += 14) { ctx.moveTo(x, h); ctx.lineTo(x + h, 0); }
          ctx.stroke(); ctx.restore();
          const bw = Math.min(fw - 24, 300), bx = fx + (fw - bw) / 2;
          D.box(ctx, bx, h / 2 - 48, bw, 96, { fill: 'panel', stroke: 'line' });
          D.wrap(ctx, 'Hidden from the client: the network and the server. All it has is a stopwatch and whatever arrives.', bx + 12, h / 2 - 36, bw - 24, 17, { size: 12, color: 'muted', mono: false });
        }
        D.node(ctx, C.x, C.y, 22, { label: 'app', sub: 'client' });
        const el = cur ? now - cur.start : 0, st = !cur ? 'idle' : cur.state === 'waiting' ? el.toFixed(1) + ' s' : cur.state === 'ok' ? 'got OK' : 'timed out';
        D.rrect(ctx, C.x - 30, C.y + 50, 60, 6, 3); ctx.fillStyle = th.line; ctx.fill();
        if (cur && cur.state !== 'ok') { D.rrect(ctx, C.x - 30, C.y + 50, 60 * Math.min(el / TIMEOUT, 1), 6, 3); ctx.fillStyle = cur.state === 'timeout' ? th.warn : th.accent; ctx.fill(); }
        D.text(ctx, st, C.x, C.y + 70, { size: 11, color: !cur ? 'muted' : cur.state === 'ok' ? 'ok' : cur.state === 'timeout' ? 'warn' : 'ink' });
        D.text(ctx, 'timeout 2 s', C.x, C.y + 86, { size: 10.5, color: 'muted' });
      }
    });
    const bar = lab.controls();
    const mode = bar.choice('', [{ value: 'none', label: 'No fault' }, { value: 'reqlost', label: 'Request lost' }, { value: 'crash', label: 'Server down' }, { value: 'slow', label: 'Server slow' }, { value: 'replylost', label: 'Reply lost' }], 'reqlost');
    const bar2 = lab.controls();
    bar2.button('Send a new order', () => send(false), 'primary');
    bar2.button('Retry the same order', () => send(true));
    const useKey = bar2.toggle('Idempotency key', false);
    const reveal = bar2.toggle('Show the far side', false, v => { if (v && cur && cur.state === 'timeout') log.add('Behind the curtain, last attempt: ' + FATE[cur.fault], 'ink'); paint(); });
    const tiles = lab.tiles(), tKnow = tiles.tile('Client knows', 'nothing sent'), tSrv = tiles.tile('Server charged this order', 'hidden'), tOut = tiles.tile('Timeouts so far', '0');
    const log = lab.log();
  }

  /* ---------- station 2: failure detection by timeout (2D) ---------- */
  function simTimeout(stage, lab) {
    const rnd = Lab.rng(8), TOTAL = 300, CAP = 200, BEAT = 0.5, KEEP = 18, LO = 0.05, HI = 8;
    let now = 0, timeout = 3, nodes = [], falseAlarms = 0, failed = 0, detect = null, since = 0, armed = false;
    const inRot = () => nodes.filter(n => !n.out).length;
    const scale = d => Lab.clamp(Math.log(d / LO) / Math.log(HI / LO), 0.05, 1);
    /* reply time grows as a node gets closer to full: 100 ms at half load, 200 ms at three quarters, seconds when overloaded */
    function replyTime(share) { const u = share / CAP, base = u < 1 ? 0.05 / (1 - u) : 3; return base * (0.8 + 0.4 * rnd()) * (rnd() < 0.1 ? 4 + 8 * rnd() : 1); }
    function reset() {
      nodes = ['A', 'B', 'C'].map((name, i) => ({ name, crashed: false, out: false, back: 0, crashT: 0, pend: [], bars: [], next: now + i * 0.17 }));
      falseAlarms = 0; failed = 0; detect = null; since = now;
    }
    reset();
    function declare(n) {
      const per = TOTAL / Math.max(1, inRot());
      n.out = true; n.pend = [];
      if (n.crashed) {
        detect = now - n.crashT; n.found = detect;
        log.add('Node ' + n.name + ' is declared dead ' + detect.toFixed(1) + ' s after it crashed. About ' + Math.round(detect * per) + ' requests were sent to a dead machine.', detect > 4 ? 'bad' : 'ok');
        if (timeout >= 6) lab.done('slow');
        if (detect <= 4 && falseAlarms === 0 && now - since >= 12) lab.done('tuned');
      } else {
        falseAlarms++; n.back = now + 5; lab.done('false');
        const k = inRot();
        log.add('Node ' + n.name + ' answered too slowly and is declared dead. It is healthy. ' + (k ? 'Its requests move to the ' + k + ' left, at ' + Math.round(TOTAL / k) + ' each per second.' : 'Nobody is left in rotation. Every request fails.'), k ? 'warn' : 'bad');
        if (k === 0 && armed && !nodes.some(m => m.crashed)) lab.done('cascade');   // armed by Reset, so it cannot tick behind the 'false' experiment
      }
    }
    lab.canvas({
      height: 330,
      draw(ctx, w, h, t, dt) {
        now += dt; const th = lab.theme(), k = inRot(), share = k ? TOTAL / k : 0;
        if (k === 0) failed += TOTAL * dt;
        nodes.forEach(n => {
          if (n.out) { if (!n.crashed && now >= n.back) { n.out = false; n.next = now; log.add('Node ' + n.name + ' answers a probe and goes back into rotation.', ''); } return; }
          failed += (n.crashed ? share : Math.max(0, share - CAP)) * dt;
          if (now >= n.next) { n.next = now + BEAT; n.pend.push({ sent: now, delay: n.crashed ? Infinity : replyTime(share) }); if (n.pend.length > 40) n.pend.shift(); }
          for (let i = 0; i < n.pend.length; i++) {
            const p = n.pend[i]; if (now < p.sent + Math.min(p.delay, timeout)) continue;
            n.pend.splice(i--, 1); const late = p.delay > timeout;
            n.bars.push({ d: late ? timeout : p.delay, late }); if (n.bars.length > KEEP) n.bars.shift();
            if (late) { declare(n); break; }
          }
        });
        setFalse(falseAlarms + ' in ' + Math.floor(now - since) + ' s', falseAlarms ? 'bad' : 'ok'); setFailed(String(Math.round(failed)), failed >= 1 ? 'bad' : 'ok');
        setDetect(detect == null ? 'no crash yet' : detect.toFixed(1) + ' s', detect == null ? '' : detect > 4 ? 'bad' : 'ok'); setRot(inRot() + ' of 3', inRot() === 3 ? 'ok' : inRot() ? 'warn' : 'bad');
        const rowH = (h - 12) / 3, x0 = 12, sw = w - 24;
        nodes.forEach((n, i) => {
          const y0 = 6 + i * rowH, sy = y0 + 24, sh = rowH - 34, load = Math.round(share / CAP * 100);
          let head = 'node ' + n.name + ' \u00b7 ', tone = 'ink';
          if (n.out && n.crashed) { head += n.found == null ? 'crashed while out of rotation' : 'crashed, found after ' + n.found.toFixed(1) + ' s'; tone = 'bad'; }
          else if (n.out) { head += 'declared dead (healthy) \u00b7 back ' + Math.max(0, n.back - now).toFixed(0) + ' s'; tone = 'warn'; }
          else if (n.crashed) { head += 'crashed, still sent ' + Math.round(share) + ' req/s'; tone = 'bad'; }
          else { head += 'load ' + load + '% \u00b7 in rotation'; tone = load > 100 ? 'bad' : load > 60 ? 'warn' : 'ink'; }
          D.text(ctx, head, x0, y0 + 11, { align: 'left', size: 11, color: tone, weight: 600 });
          D.rrect(ctx, x0, sy, sw, sh, 6); ctx.fillStyle = th.panel; ctx.fill(); ctx.strokeStyle = th.line; ctx.lineWidth = 1; ctx.stroke();
          const bw = (sw - 8) / KEEP;
          ctx.globalAlpha = n.out ? 0.35 : 1;
          n.bars.forEach((b, j) => {
            const bh = Math.max(3, scale(b.d) * (sh - 8)), bx = x0 + 4 + j * bw;
            D.rrect(ctx, bx + 1.5, sy + sh - 3 - bh, bw - 3, bh, 2); ctx.fillStyle = b.late ? th.bad : th.accent2; ctx.fill();
          });
          ctx.globalAlpha = 1;
          const ly = sy + sh - 3 - scale(timeout) * (sh - 8);
          ctx.save(); ctx.setLineDash([5, 4]); ctx.strokeStyle = th.hot; ctx.lineWidth = 1.5; ctx.beginPath(); ctx.moveTo(x0 + 2, ly); ctx.lineTo(x0 + sw - 2, ly); ctx.stroke(); ctx.restore();
          if (i === 0) D.text(ctx, 'timeout ' + timeout.toFixed(1) + ' s', x0 + sw - 6, ly + (ly - sy < 16 ? 10 : -8), { align: 'right', size: 10.5, color: 'hot', weight: 600 });
        });
      }
    });
    const bar = lab.controls();
    bar.slider('Timeout', { min: 0.2, max: 8, step: 0.1, value: 3, fmt: v => v.toFixed(1) + ' s' }, v => { timeout = v; });
    bar.button('Crash node B', () => { const n = nodes[1]; if (n.crashed) return; n.crashed = true; n.crashT = now; n.pend.forEach(p => { if (p.sent + p.delay > now) p.delay = Infinity; }); if (n.out) n.found = null; log.add('Node B loses power. Nobody has been told. The timeout is ' + timeout.toFixed(1) + ' s.', 'warn'); }, 'danger');
    bar.button('Restart node B', () => { const n = nodes[1]; if (!n.crashed) return; n.crashed = false; n.out = true; n.back = now + 1; n.pend = []; log.add('Node B is restarted and will rejoin after one good probe.', ''); });
    bar.button('Reset', () => { reset(); log.clear(); armed = true; });
    const tiles = lab.tiles(), setFalse = live(tiles.tile('False alarms', '0 in 0 s')), setDetect = live(tiles.tile('Crash noticed after')), setFailed = live(tiles.tile('Requests failed', '0')), setRot = live(tiles.tile('In rotation', '3 of 3'));
    const log = lab.log();
  }

  /* ---------- station 3: drifting clocks (3D) ---------- */
  function simClocks(stage, lab) {
    const narrow = (stage.clientWidth || 640) < 480;
    const s = lab.scene3d({ height: 400, camera: narrow ? [0, 4.6, 14.2] : [0, 4.3, 11.6], target: [0, narrow ? 2 : 1.8, 0.5] });
    if (!s) return;
    /* drift in parts per million: 40 ppm is 144 ms per hour. One unit of height on the wall is 250 ms. */
    const RATE = [40, -25, 110], NAMES = ['A', 'B', 'C'], XS = narrow ? [-2.3, 0, 2.3] : [-3.4, 0, 3.4], WW = narrow ? 7.4 : 10.6, MW = narrow ? 1.2 : 1.5, Y0 = 2.7, SC = 1 / 250, LIM = 1.75, WZ = -1.7;
    let T = 0, mono = 0, off = [0, 0, 0], shown = [0, 0, 0], reg = null, dropped = 0, ver = 0, job = null;
    const sign = v => (v < 0 ? '\u2212' : '+');
    const ms = v => { const a = Math.abs(v); return sign(v) + (a >= 10000 ? (a / 1000).toFixed(1) + ' s' : Math.round(a) + ' ms'); };
    const p2 = n => String(n).padStart(2, '0');
    const stamp = t => { const x = ((Math.round(t) + 14 * 3600000) % 86400000 + 86400000) % 86400000; return p2(Math.floor(x / 3600000)) + ':' + p2(Math.floor(x / 60000) % 60) + ':' + p2(Math.floor(x / 1000) % 60) + '.' + String(x % 1000).padStart(3, '0'); };
    const tick = d => { T += d; mono += d * (1 + RATE[2] / 1e6); };          // real time passes; C's monotonic clock counts it at C's own rate
    s.box({ size: [WW, 4.1, 0.1], pos: [0, Y0, WZ], color: 'panel2', opacity: 0.6 });
    s.box({ size: [WW, 0.05, 0.14], pos: [0, Y0, WZ + 0.08], color: 'ink' });
    [-400, -200, 200, 400].forEach(v => {
      s.box({ size: [WW, 0.02, 0.12], pos: [0, Y0 + v * SC, WZ + 0.08], color: 'muted', opacity: 0.5 });
      if (!narrow) s.label(ms(v), [-5.95, Y0 + v * SC, WZ + 0.1], { tone: 'plain' });
    });
    if (!narrow) s.label('true time', [-6.1, Y0, WZ + 0.1], { tone: 'plain' });
    const regMesh = s.cyl({ r: 0.8, h: 0.5, pos: [0, 0.25, 3.8], color: 'accent' });
    const regL = s.label('x is empty', regMesh, { dy: 0.62, tone: 'accent' });
    const mach = [], mk = [], rod = [], tag = [];
    XS.forEach((x, i) => {
      mach[i] = s.box({ size: [MW, 0.9, 1.3], pos: [x, 0.45, 0.6], color: 'accent2' }); mach[i].userData.i = i;
      s.label(narrow ? NAMES[i] : 'machine ' + NAMES[i], mach[i], { dy: 0.78 });
      s.line(mach[i], regMesh, { opacity: 0.35 });
      mk[i] = s.box({ size: [MW + 0.4, 0.18, 0.24], pos: [x, Y0, WZ + 0.2], color: 'hot' });
      rod[i] = s.box({ size: [0.09, 1, 0.09], pos: [x, Y0, WZ + 0.2], color: 'hot', opacity: 0.55 });
      tag[i] = s.label('', mk[i], { dy: 0.36 });
    });
    function paint() {
      off.forEach((v, i) => { tag[i].set(NAMES[i] + ' ' + ms(v)); tag[i].tone(Math.abs(v) > 50 ? 'warn' : 'ok'); });
      regL.set(reg ? 'x = ' + reg.v + (narrow ? '' : ' \u00b7 ' + stamp(reg.ts)) + ' by ' + NAMES[reg.by] : 'x is empty');
      tReg.set(reg ? reg.v + ' from ' + NAMES[reg.by] : 'empty'); tDrop.set(String(dropped), dropped ? 'bad' : 'ok');
    }
    s.onFrame((t, dt) => {
      for (let i = 0; i < 3; i++) {
        shown[i] += (off[i] - shown[i]) * Math.min(1, dt * 4);
        const y = Lab.clamp(shown[i] * SC, -LIM, LIM);
        mk[i].position.y = Y0 + y; rod[i].scale.y = Math.max(Math.abs(y), 0.001); rod[i].position.y = Y0 + y / 2;
      }
    });
    function write(i) {
      tick(100); const ts = T + off[i], v = ++ver, at = T;
      log.add('Machine ' + NAMES[i] + ' writes x = ' + v + ' and stamps it ' + stamp(ts) + ' from its own clock. True time is ' + stamp(at) + '.', 'ink');
      s.packet({ from: mach[i], to: regMesh, dur: 0.5, arc: 0.6, onArrive() {
        if (!reg || ts > reg.ts) { reg = { v, ts, by: i, at }; log.add('The store keeps x = ' + v + '. Its timestamp is the highest so far.', 'ok'); }
        else {
          dropped++;
          const later = at > reg.at;
          log.add('The store drops x = ' + v + ': its timestamp is ' + Math.round(reg.ts - ts) + ' ms older than the one on x = ' + reg.v + '.' + (later ? ' In real time it was written ' + Math.round(at - reg.at) + ' ms later. ' + NAMES[i] + ' was told OK.' : ''), 'bad');
          if (later) lab.done('lww');
        }
        paint();
      } });
    }
    function sync(list) {
      tick(100);
      list.forEach(i => {
        const target = [1, -2, 2][i], d = target - off[i];
        if (Math.abs(d) < 5) { log.add(NAMES[i] + ' asks the time server. It is within a few milliseconds already.', ''); return; }
        off[i] = target; shown[i] = target;
        log.add(NAMES[i] + ' asks the time server and steps its clock by ' + ms(d) + '.' + (d < 0 ? ' On ' + NAMES[i] + ', the same ' + Math.round(-d) + ' ms of clock time now happen twice.' : ' ' + NAMES[i] + ' skips ' + Math.round(d) + ' ms that never happen on its clock.'), d < 0 ? 'warn' : 'ink');
        if (i === 2 && d <= -100) lab.done('jump');
      });
      paint();
    }
    s.onPick(() => mach, mesh => write(mesh.userData.i));
    const bar = lab.controls();
    NAMES.forEach((n, i) => bar.button(n + ' writes', () => write(i)));
    bar.button('Let 1 hour pass', () => {
      tick(3600000); RATE.forEach((r, i) => { off[i] += r * 3.6; });
      log.add('One hour with no sync. A gains 144 ms, B loses 90 ms, C gains 396 ms.', 'accent');
      if (Math.max.apply(null, off) - Math.min.apply(null, off) > 300) lab.done('drift');
      paint();
    }, 'primary');
    const bar2 = lab.controls();
    bar2.button('Sync C with the time server', () => sync([2]));
    bar2.button('Sync all', () => sync([0, 1, 2]));
    const jobBtn = bar2.button('Start a job on C', () => {
      tick(100);
      if (!job) { job = { tod: T + off[2], mono }; jobBtn.textContent = 'Stop the job'; tTod.set('running', 'accent'); tMono.set('running', 'accent'); log.add('C starts a job and notes both of its clocks.', 'ink'); return; }
      const dTod = T + off[2] - job.tod, dMono = mono - job.mono; job = null; jobBtn.textContent = 'Start a job on C';
      tTod.set(ms(dTod).replace('+', ''), dTod < 0 ? 'bad' : Math.abs(dTod - dMono) > 50 ? 'warn' : 'ok'); tMono.set(ms(dMono).replace('+', ''), 'ok');
      log.add('The job ends. Time of day says it took ' + ms(dTod).replace('+', '') + '. The monotonic clock says ' + ms(dMono).replace('+', '') + '.' + (dTod < 0 ? ' A negative duration: the sync moved the time-of-day clock while the job ran.' : ''), dTod < 0 ? 'bad' : 'ink');
      if (dTod < 0 && dMono > 0) lab.done('mono');
    });
    const tiles = lab.tiles(), tReg = tiles.tile('x holds', 'empty'), tDrop = tiles.tile('Writes dropped', '0'), tTod = tiles.tile('Job by time of day'), tMono = tiles.tile('Job by monotonic');
    const log = lab.log();
    lab.note('The bold line on the wall is true time, and the faint lines are 200 ms apart. A marker above the bold line is a clock that runs ahead. Every button press also moves true time forward by 100 ms.');
    paint();
  }

  /* ---------- stations 4 and 5: a lease, a pause, and fencing tokens (2D, one scene for both) ---------- */
  function simLease(stage, lab, fenced) {
    const LEASE = 4, STEP = 1.2, net = lab.packets(), L = { x: 0, y: 0 }, F = { x: 0, y: 0 }, P = [{ x: 0, y: 0 }, { x: 0, y: 0 }];
    let now = 0, epoch = 0, lease, file, ghosts, nextChunk, nextToken, destroyed, refused, maxTok, wk, flash, pauseLen = 2;
    const checking = () => fenced && fence.value;
    function reset() {
      epoch++; net.clear(); file = []; ghosts = []; nextChunk = 1; nextToken = 34; destroyed = 0; refused = 0; maxTok = 33; flash = null;
      lease = { holder: 0, token: 33, expires: now + LEASE };
      wk = [{ state: 'run', mem: [], token: 33, next: now + 0.5, wrote: 0, quota: 4, every: STEP }, { state: 'wait', mem: [], token: 0, next: 0, wrote: 0, quota: 3, every: 0.6 }];
    }
    function land(i, content, token, ep) {                // a write arrives at storage
      if (ep !== epoch) return;
      if (checking() && token < maxTok) {
        refused++; flash = { until: now + 3, text: 'refused: token ' + token + ' < ' + maxTok };
        log.add('Storage refuses the write from worker ' + (i + 1) + '. It carries token ' + token + ', and storage has already seen ' + maxTok + '.', 'ok');
        if (fenced) lab.done('reject');
        return;
      }
      maxTok = Math.max(maxTok, token);
      const ids = {}; content.forEach(c => { ids[c.id] = 1; });
      const gone = file.filter(c => !ids[c.id]);
      if (gone.length) {
        destroyed += gone.length; ghosts = ghosts.concat(gone).slice(-4);
        log.add('Worker ' + (i + 1) + ' replaces the file with its own copy. ' + gone.length + (gone.length > 1 ? ' chunks' : ' chunk') + ' written by worker ' + (2 - i) + ' ' + (gone.length > 1 ? 'are' : 'is') + ' gone, and neither worker is told.', 'bad');
        if (!fenced && i === 0) lab.done('corrupt');
      }
      file = content.slice(-8);
    }
    function write(i) {
      const w = wk[i], ep = epoch; w.mem = w.mem.concat({ id: nextChunk++, by: i }).slice(-8); w.wrote++;
      const content = w.mem.slice(), token = w.token;
      net.send({ from: P[i], to: F, dur: 0.4, color: i ? 'accent2' : 'accent', label: fenced ? 'token ' + token : 'write', onArrive() { land(i, content, token, ep); } });
    }
    const holds = i => lease.holder === i && now < lease.expires;
    function step(i) {                                   // one turn of a running worker: check the lease, then maybe write
      const w = wk[i];
      if (!holds(i)) { w.state = 'stopped'; log.add('Worker ' + (i + 1) + ' goes to renew its lease and learns it lost it. It stops.' + (i === 0 && destroyed && !checking() ? ' The damage is already done.' : ''), 'warn'); return; }
      lease.expires = now + LEASE; w.next = now + (w.wrote < w.quota ? w.every : STEP);
      if (w.wrote < w.quota) write(i);
    }
    function tickAll() {
      if (lease.holder != null && now >= lease.expires) { log.add('The lock service has not heard from worker ' + (lease.holder + 1) + ' for ' + LEASE + ' s. Its lease expires.', 'warn'); lease.holder = null; }
      if (lease.holder == null && wk[1].state === 'wait') {
        const w = wk[1], ep = epoch; lease = { holder: 1, token: nextToken++, expires: now + LEASE }; w.token = lease.token; w.state = 'reading';
        log.add('Worker 2 is granted the lease' + (fenced ? ' with token ' + w.token : '') + ' and reads the file.', 'accent');
        net.send({ from: P[1], to: F, dur: 0.3, color: 'accent2', label: fenced ? 'token ' + w.token : 'read', onArrive() { if (ep !== epoch) return; maxTok = Math.max(maxTok, w.token); w.mem = file.slice(); w.state = 'run'; w.next = now + 0.3; } });
      }
      const a = wk[0];
      if (a.state === 'paused' && now >= a.wake) {
        const lost = !holds(0); a.state = 'run'; a.next = now + (lost ? STEP : 0.2);
        if (a.then === 'check') {
          if (lost) { a.state = 'stopped'; log.add('Worker 1 wakes up, checks its lease, and finds it expired. It stops without writing. This time the pause landed in a harmless place.', 'ok'); if (!fenced) lab.done('lucky'); }
          else { lease.expires = now + LEASE; write(0); log.add('Worker 1 wakes up, checks its lease, and still holds it. It writes and carries on.', 'ok'); if (!fenced) lab.done('short'); else if (fence.value) lab.done('pass'); }
        } else {
          log.add('Worker 1 wakes up. As far as it knows no time has passed, so it sends the write it was about to make.' + (lost ? ' Its lease expired ' + (now - a.checked - LEASE).toFixed(1) + ' s ago.' : ' The lease still has time left, so this is fine.'), lost ? 'bad' : 'ok');
          write(0);
          if (!lost) { if (!fenced) lab.done('short'); else if (fence.value) lab.done('pass'); }
        }
      }
      wk.forEach((w, i) => { if (w.state === 'run' && now >= w.next) step(i); });
    }
    function pause() {
      const a = wk[0];
      if (a.state !== 'run') { log.add(a.state === 'paused' ? 'Worker 1 is already frozen.' : 'Worker 1 has stopped. Press Reset to start over.', ''); return; }
      if (where.value === 'gap') {
        if (!holds(0)) { step(0); return; }
        lease.expires = now + LEASE; a.checked = now; a.then = 'write';
        log.add('Worker 1 checks its lease: valid for ' + LEASE + ' s. Before it can send the write, the process freezes for ' + pauseLen + ' s.', 'ink');
      } else { a.then = 'check'; a.checked = now; log.add('Worker 1 freezes for ' + pauseLen + ' s, just before its next lease check.', 'ink'); }
      a.state = 'paused'; a.wake = now + pauseLen;
    }
    reset();
    lab.canvas({
      height: 360,
      draw(ctx, w, h, t, dt) {
        now += dt; const th = lab.theme();
        L.x = w / 2; L.y = 44; P[0].x = Math.max(48, w * 0.15); P[1].x = w - P[0].x; P[0].y = P[1].y = 150; F.x = w / 2; F.y = h - 110;
        tickAll(); net.update(dt);
        const bw = Math.min(250, w - 110), holder = lease.holder, left = Math.max(0, lease.expires - now);
        P.forEach((p, i) => { D.arrow(ctx, p.x, p.y, L.x + (i ? 1 : -1) * (bw / 2 - 10), L.y + 28, { head: false, dash: [3, 5] }); D.arrow(ctx, p.x + (i ? -27 : 27), p.y, F.x + (i ? 1 : -1) * 30, F.y, { color: 'muted' }); });
        D.box(ctx, L.x - bw / 2, L.y - 30, bw, 60, { label: 'lock service', sub: holder == null ? 'lease: nobody' : 'lease: worker ' + (holder + 1) + ' \u00b7 ' + left.toFixed(1) + ' s left', subInk: holder == null ? 'warn' : 'muted' });
        D.rrect(ctx, L.x - bw / 2 + 12, L.y + 20, bw - 24, 4, 2); ctx.fillStyle = th.line; ctx.fill();
        if (holder != null) { D.rrect(ctx, L.x - bw / 2 + 12, L.y + 20, (bw - 24) * Math.min(1, left / LEASE), 4, 2); ctx.fillStyle = holder ? th.accent2 : th.accent; ctx.fill(); }
        net.draw(ctx);
        wk.forEach((k, i) => {
          const p = P[i], frozen = k.state === 'paused', zombie = i === 0 && lease.holder !== 0 && k.state !== 'stopped';
          D.node(ctx, p.x, p.y, 26, { label: 'W' + (i + 1), size: 13, fill: k.state === 'stopped' || k.state === 'wait' ? 'panel2' : i ? 'accent2' : 'accent', ink: k.state === 'stopped' || k.state === 'wait' ? 'muted' : i ? 'bg' : 'accent-ink', stroke: frozen ? 'warn' : i ? 'accent2' : 'accent', ring: frozen ? 'warn' : zombie ? 'bad' : null });
          const st = frozen ? 'frozen ' + Math.max(0, k.wake - now).toFixed(1) + ' s' : k.state === 'wait' ? 'waiting' : k.state === 'stopped' ? 'stopped' : k.state === 'reading' ? 'reading' : 'running';
          let ty = p.y + 42;                             // every line stays centered under the node, clear of the arrows
          D.text(ctx, st, p.x, ty, { size: 11, weight: 600, color: frozen ? 'warn' : k.state === 'stopped' || k.state === 'wait' ? 'muted' : 'ink' });
          if (fenced && k.token) D.text(ctx, 'token ' + k.token, p.x, ty += 14, { size: 10.5, color: 'muted' });
          if (zombie) { D.text(ctx, 'thinks it has', p.x, ty += 14, { size: 10.5, color: 'bad' }); D.text(ctx, 'the lease', p.x, ty += 13, { size: 10.5, color: 'bad' }); }
        });
        const fx = 14, fw = w - 28, fy = F.y, fh = h - fy - 12;
        D.box(ctx, fx, fy, fw, fh, { stroke: flash && now < flash.until ? 'ok' : 'line' });
        D.text(ctx, (fenced && w < 420 ? 'door list' : 'door list in storage') + (fenced ? (fence.value ? ' \u00b7 highest token seen: ' + maxTok : ' \u00b7 tokens ignored') : ''), fx + 10, fy + 15, { align: 'left', size: 11, color: 'muted' });
        const cw = Math.min(46, (fw - 20) / 12), cy = fy + 28;
        file.forEach((c, j) => D.box(ctx, fx + 10 + j * cw, cy, cw - 4, 28, { r: 4, fill: c.by ? 'accent2' : 'accent', stroke: false, label: String(c.id), size: 11, ink: c.by ? 'bg' : 'accent-ink' }));
        ghosts.forEach((c, j) => {
          const x = fx + 10 + (file.length + j) * cw + 6;
          D.box(ctx, x, cy, cw - 4, 28, { r: 4, fill: 'panel', stroke: 'bad', dash: [3, 3], label: String(c.id), size: 11, ink: 'bad' });
          ctx.strokeStyle = th.bad; ctx.lineWidth = 1.5; ctx.beginPath(); ctx.moveTo(x + 3, cy + 25); ctx.lineTo(x + cw - 7, cy + 3); ctx.stroke();
        });
        const foot = flash && now < flash.until ? flash.text : ghosts.length ? 'crossed out: chunks that were written, acknowledged, and then wiped' : 'each block is one chunk, colored by the worker that wrote it';
        D.wrap(ctx, foot, fx + 10, cy + 34, fw - 20, 13, { size: 10.5, color: flash && now < flash.until ? 'ok' : ghosts.length ? 'bad' : 'muted' });
        setHold(lease.holder == null ? 'nobody' : 'worker ' + (lease.holder + 1), lease.holder == null ? 'warn' : ''); setGone(String(destroyed), destroyed ? 'bad' : 'ok'); if (setRef) setRef(String(refused), refused ? 'ok' : '');
      }
    });
    const bar = lab.controls();
    bar.button('Pause worker 1', pause, 'danger');
    bar.slider('for', { min: 1, max: 8, step: 0.5, value: 2, fmt: v => v + ' s' }, v => { pauseLen = v; });
    bar.button('Reset', () => { reset(); log.clear(); });
    const bar2 = lab.controls();
    const where = bar2.choice('The pause lands', [{ value: 'before', label: 'Before the lease check' }, { value: 'gap', label: 'Between check and write' }], fenced ? 'gap' : 'before');
    const fence = fenced ? lab.controls().toggle('Storage checks fencing tokens', false, v => log.add(v ? 'Storage now refuses any write with a token lower than the highest it has seen.' : 'Storage accepts every write again, whatever token it carries.', 'accent')) : { value: false };
    const tiles = lab.tiles(), setHold = live(tiles.tile('Lease holder')), setGone = live(tiles.tile('Chunks destroyed', '0')), setRef = fenced ? live(tiles.tile('Stale writes refused', '0')) : null;
    const log = lab.log();
  }

  /* ---------- station 6: the majority decides (2D) ---------- */
  function simMajority(stage, lab) {
    const N = 5, SIDE = ['left', 'right'];
    const nodes = []; for (let i = 0; i < N; i++) nodes.push({ i, side: 0, val: 'v0', x: null, y: 0 });
    let seq = [0, 0], base = 0, wrote = [false, false], refusedHere = false, acceptedHere = false, conflicts = 0;
    const members = s => nodes.filter(n => n.side === s), size = s => members(s).length;
    const split = () => size(1) > 0 && size(0) > 0;       // when the cluster is whole, every node is on side 0
    const may = s => size(s) > 0 && (!quorum.value || size(s) > N / 2);
    const died = k => k + (k > 1 ? ' nodes' : ' node') + ' just died';
    function heal() {
      if (!split()) return;
      const big = size(0) >= size(1) ? 0 : 1, both = wrote[0] && wrote[1], src = both ? big : wrote[0] ? 0 : wrote[1] ? 1 : big, v = members(src)[0].val;
      if (both) { conflicts++; log.add('The cut heals and the nodes compare notes. Two histories exist. The larger side\u2019s is kept, so writes that the ' + SIDE[1 - big] + ' side confirmed to its clients are thrown away.', 'bad'); }
      else if (wrote[0] || wrote[1]) { log.add('The cut heals. Only the ' + SIDE[src] + ' side accepted writes, so the other side copies what it missed. Nothing conflicts.', 'ok'); if (quorum.value) lab.done('heal'); }
      else log.add('The cut heals. Nobody wrote in the meantime.', '');
      nodes.forEach(n => { n.val = v; n.side = 0; });
      wrote = [false, false]; tConf.set(String(conflicts), conflicts ? 'bad' : 'ok');
    }
    function move(n) {
      if (split() && size(n.side) === 1) { heal(); return; }                 // the last node of a side rejoins: no cut left
      const fresh = !split(); n.side = 1 - n.side;
      if (fresh) {
        wrote = [false, false]; seq = [0, 0]; refusedHere = acceptedHere = false; lab.done('cut');
        [0, 1].forEach(s => { const k = size(s); log.add('The ' + SIDE[s] + ' side (' + k + ' of 5) hears nothing from the other ' + (N - k) + '. From there it looks as if ' + died(N - k) + '.', 'warn'); });
      } else {
        const peer = members(n.side).find(m => m !== n); if (peer) n.val = peer.val;
        log.add('Node ' + (n.i + 1) + ' is now on the ' + SIDE[n.side] + ' side and copies its data. Left has ' + size(0) + ' nodes, right has ' + size(1) + '.', '');
      }
    }
    function write(s) {
      if (!split()) s = 0;
      const k = size(s), name = split() ? 'The ' + SIDE[s] + ' side' : 'The cluster';
      if (!may(s)) { refusedHere = true; log.add(name + ' can reach ' + k + ' of 5 nodes. That is no majority, so it refuses the write and its clients get an error.', 'warn'); if (acceptedHere) lab.done('quorum'); return; }
      if (!split()) { const label = 'v' + (++base); nodes.forEach(n => { n.val = label; }); log.add('All five nodes store x = ' + label + '.', 'ok'); return; }
      const label = (s ? 'R' : 'L') + (++seq[s]); members(s).forEach(n => { n.val = label; }); wrote[s] = true;
      if (quorum.value) { acceptedHere = true; log.add(name + ' reaches ' + k + ' of 5, a majority. It accepts x = ' + label + '.', 'ok'); if (refusedHere) lab.done('quorum'); }
      else {
        log.add(name + ' accepts x = ' + label + '. It assumes the nodes it cannot hear are dead.', 'ink');
        if (wrote[0] && wrote[1]) { log.add('Both sides have now accepted writes the other side knows nothing about. Split brain.', 'bad'); lab.done('split'); }
      }
    }
    lab.canvas({
      height: 330,
      draw(ctx, w, h, t, dt) {
        const th = lab.theme(), sp = split(), cy = 200, r = sp ? Math.min(w * 0.13, 70) : Math.min(w * 0.3, 92);
        let acting = 0;
        [0, 1].forEach(s => {
          const m = members(s); if (!m.length) return;
          const cx = sp ? w * (s ? 0.73 : 0.27) : w / 2, ok = may(s); if (ok) acting++;
          m.forEach((n, j) => {
            const a = -Math.PI / 2 + (j / m.length) * Math.PI * 2, rr = m.length === 1 ? 0 : r, tx = cx + Math.cos(a) * rr, ty = cy + Math.sin(a) * (m.length === 1 ? 0 : sp ? 70 : rr * 0.8);
            if (n.x == null) { n.x = tx; n.y = ty; }
            n.x += (tx - n.x) * Math.min(1, dt * 9); n.y += (ty - n.y) * Math.min(1, dt * 9);
          });
          D.text(ctx, sp ? SIDE[s] + ' side: ' + m.length + ' of 5' : 'one cluster: 5 of 5', cx, 18, { size: 12, weight: 600 });
          D.text(ctx, ok ? 'accepts writes' : 'refuses writes', cx, 36, { size: 11, color: !ok ? 'warn' : sp && !quorum.value ? 'bad' : 'ok' });
          if (sp) D.text(ctx, w < 420 ? 'thinks ' + (N - m.length) + ' died' : 'thinks ' + died(N - m.length), cx, 52, { size: 10.5, color: 'muted' });
          for (let a = 0; a < m.length; a++) for (let b = a + 1; b < m.length; b++) D.arrow(ctx, m[a].x, m[a].y, m[b].x, m[b].y, { head: false, width: 1 });
        });
        if (sp) {
          ctx.save(); ctx.setLineDash([6, 6]); ctx.strokeStyle = th.bad; ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(w / 2, 70); ctx.lineTo(w / 2, h - 12); ctx.stroke(); ctx.restore();
          D.pill(ctx, 'cut', w / 2, 82, { bg: 'panel', fg: 'bad', stroke: 'bad', size: 10.5 });
        }
        nodes.forEach(n => {
          if (n.x == null) return;
          const ok = may(n.side);
          D.node(ctx, n.x, n.y, 21, { label: n.val, size: 12, fill: ok ? 'accent' : 'panel2', ink: ok ? 'accent-ink' : 'muted', stroke: ok ? 'accent' : 'warn', sub: 'hears ' + (size(n.side) - 1) + '/4' });
        });
        setAct(sp ? acting + ' of 2' : 'whole cluster', sp && acting === 2 ? 'bad' : 'ok');
      },
      onClick(x, y) { const n = nodes.find(n => n.x != null && Math.hypot(n.x - x, n.y - y) < 27); if (n) move(n); }
    });
    const bar = lab.controls();
    bar.button('Write on the left', () => write(0), 'primary');
    bar.button('Write on the right', () => write(1), 'primary');
    bar.button('Cut off node 5', () => { if (!split()) move(nodes[4]); });
    bar.button('Heal the cut', heal);
    const bar2 = lab.controls();
    const quorum = bar2.toggle('Quorum rule: act only with 3 of 5', false, v => log.add(v ? 'Rule on. A side acts only while it can reach more than half of all five nodes.' : 'Rule off. Every node trusts its own view of who is alive.', 'accent'));
    const tiles = lab.tiles(), setAct = live(tiles.tile('Sides accepting writes')), tConf = tiles.tile('Histories thrown away', '0');
    const log = lab.log();
    lab.note('Click a node to move it across the cut. The label inside a node is the value of x it holds.');
  }

  /* ---------- challenge: trust nothing ---------- */
  const SCENARIOS = {
    tickets: {
      title: 'Lanterns on-sale', gap: 100, detectLimit: 10,
      brief: 'Three nodes sell seats for the Lanterns tour, which will sell out. Every checkout charges a card. One node at a time owns the seat map through a lease, and two fans often want the same seat within 100 ms.',
      incidents: [
        ['19:00', 'spike', 'The on-sale rush fills the queues. Replies take 3 s.', { dur: 3, n: 40 }],
        ['19:20', 'replylost', 'Twelve "charged" confirmations are lost on the way back.', { n: 12 }],
        ['19:45', 'pause', 'The seat-map owner freezes for 8 s while its runtime cleans up memory.', { dur: 8 }],
        ['20:10', 'jump', 'A sync steps one node\u2019s clock back by 400 ms.', { ms: 400, n: 5 }],
        ['20:40', 'crash', 'A node loses power.', {}]
      ],
      reqs: [['Every order is charged exactly once', m => m.double === 0 && m.limbo === 0, true], ['No seat is sold twice (one seat-map owner at a time)', m => m.split === 0 && m.corrupt === 0, true], ['No confirmed sale is silently overwritten', m => m.lost === 0, true], ['A dead node is acted on within 10 s', m => m.detect <= 10], ['No healthy node is declared dead', m => m.falseAlarms === 0]]
    },
    export: {
      title: 'Promoter report', gap: 500, detectLimit: 3, idempotent: true,
      brief: 'One worker holds a lease and writes tonight\u2019s sales report for promoters to shared storage, one numbered chunk every 500 ms. Two standbys wait to take over. Three lock-service nodes hand out the lease. Writing chunk 7 twice still leaves one chunk 7.',
      incidents: [
        ['01:10', 'spike', 'Storage is busy. Replies take 0.6 s.', { dur: 0.6, n: 3 }],
        ['01:40', 'jump', 'A sync steps the worker\u2019s clock back by 2 s.', { ms: 2000, n: 3 }],
        ['02:20', 'pause', 'The worker\u2019s virtual machine is frozen for 15 s while it moves to another host.', { dur: 15 }],
        ['03:00', 'cut', 'One lock-service node and one standby are cut off from the rest for 90 s.', { dur: 90 }],
        ['04:10', 'crash', 'The worker dies for real.', {}]
      ],
      reqs: [['The report is never corrupted (one writer at a time)', m => m.split === 0 && m.corrupt === 0, true], ['No chunk is replaced by an older version', m => m.lost === 0, true], ['A dead worker is acted on within 3 s', m => m.detect <= 3], ['Under 30 s of stalled work in total', m => m.stall <= 30]]
    },
    fleet: {
      title: 'Door scanners', gap: 10000, detectLimit: 60, idempotent: true, leaderless: true, stateless: true,
      brief: 'Forty door scanners each report their scan count every 10 s to small gateways at two venues. A dashboard shows the latest reading per scanner. Any gateway may accept a reading, and a newer reading simply replaces the older one.',
      incidents: [
        ['06:05', 'spike', 'A congested uplink delays replies by 8 s.', { dur: 8, n: 30 }],
        ['07:30', 'reqlost', 'Twenty-five readings are lost on the way in.', { n: 25 }],
        ['08:15', 'jump', 'A sync steps one gateway\u2019s clock back by 400 ms.', { ms: 400, n: 4 }],
        ['09:00', 'cut', 'The link between the two venues is down for 5 minutes.', { dur: 300 }],
        ['10:40', 'crash', 'A gateway dies.', {}]
      ],
      reqs: [['Both venues keep accepting readings during the cut', m => m.refused === 0, true], ['After the cut the two venues agree again without manual repair', m => m.diverged === 0, true], ['No reading is dropped for good', m => m.dropped === 0], ['Gateways keep no memory of past requests', m => !m.table], ['No healthy gateway is taken out of rotation', m => m.falseAlarms === 0]]
    }
  };
  /* Pure model: defences + scenario -> metrics and a postmortem. No randomness.
     cfg = { timeout: 1 | 5 | 30, retry: 'none' | 'retry' | 'key', order: 'wall' | 'counter', fence: bool, quorum: bool } */
  function simulate(cfg, sc) {
    const m = { double: 0, limbo: 0, dropped: 0, lost: 0, corrupt: 0, split: 0, falseAlarms: 0, detect: 0, stall: 0, refused: 0, diverged: 0, table: cfg.retry === 'key' ? 1 : 0 };
    const story = [], T = cfg.timeout, span = v => (v >= 1000 ? v / 1000 + ' s' : v + ' ms');
    sc.incidents.forEach((inc, i) => {
      const kind = inc[1], p = inc[3] || {}, say = (text, tone) => story.push({ i, time: inc[0], text, tone });
      /* n requests were carried out, but their senders stopped waiting after T seconds */
      const gaveUp = n => {
        if (cfg.retry === 'key') say('After ' + T + ' s the senders tried again with the same key. The server recognized each key and returned the stored answer without doing the work twice.', 'ok');
        else if (sc.idempotent) say(cfg.retry === 'none' ? 'After ' + T + ' s the senders gave up. The work had in fact been done, and for this kind of request that causes no harm.' : 'After ' + T + ' s the senders tried again. Applying this kind of request twice leaves the same result, so the repeats were harmless.', 'ok');
        else if (cfg.retry === 'none') { m.limbo += n; say('After ' + T + ' s, ' + n + ' senders gave up and reported "failed". The work had been done. ' + n + ' fans were charged and told they were not.', 'bad'); }
        else { m.double += n; say('After ' + T + ' s, ' + n + ' senders tried again. The first copies had already been carried out, and nothing marked the second copies as repeats. ' + n + ' double charges.', 'bad'); }
      };
      /* someone is believed dead. Without a majority vote nothing stops two nodes from acting on that belief at once */
      const unvoted = text => { if (cfg.quorum || sc.leaderless) return false; m.split++; say(text, 'bad'); return true; };
      if (kind === 'spike') {
        if (T >= p.dur) say('Your ' + T + ' s timeout is longer than the delay. Everyone waited, every reply arrived, nothing was sent twice.', 'ok');
        else {
          m.falseAlarms++; gaveUp(p.n);
          if (sc.leaderless) say('The slow gateway was declared dead after ' + T + ' s and taken out of rotation. It was healthy.', 'warn');
          else if (!unvoted('The others declared the slow node dead after ' + T + ' s and one of them took over its role. The slow node was alive and still acting. With no vote to settle it, two nodes now do one job.')) { m.stall += 4; say('The others declared the slow node dead after ' + T + ' s. A majority elected a replacement, and the slow node stepped down when it heard the result. A failover nobody needed: 4 s of stalled work.', 'warn'); }
        }
      } else if (kind === 'replylost') gaveUp(p.n);
      else if (kind === 'reqlost') {
        if (cfg.retry === 'none') { m.dropped += p.n; say('After ' + T + ' s the senders gave up. Nobody sent the requests again, so ' + p.n + ' of them are gone.', 'bad'); }
        else say('After ' + T + ' s the senders tried again and got through. The first copies never reached a server, so nothing was applied twice.', 'ok');
      } else if (kind === 'pause') {
        if (T >= p.dur) { m.stall += p.dur; say('The freeze was shorter than your ' + T + ' s timeout, so nobody took over. Work stood still for ' + p.dur + ' s and then carried on. A longer freeze would not have ended this well.', 'warn'); }
        else {
          m.stall += T + 2;
          unvoted('After ' + T + ' s of silence, every node that noticed acted on its own. With no vote, two of them took over the same role.');
          if (cfg.fence) say('A replacement took over after ' + T + ' s with a higher token. The frozen process woke up and sent the write it had pending. Storage refused it: old token.', 'ok');
          else { m.corrupt++; say('A replacement took over after ' + T + ' s. The frozen process woke up, still sure the lease was its own, and sent the write it had pending. Storage accepted it on top of the replacement\u2019s work.', 'bad'); }
        }
      } else if (kind === 'jump') {
        if (cfg.order === 'counter') say('Writes are ordered by a counter, and no clock can move a counter. Nothing changed.', 'ok');
        else if (p.ms > sc.gap) { m.lost += p.n; say('Writes to the same record arrive ' + span(sc.gap) + ' apart and the clock was off by ' + span(p.ms) + '. ' + p.n + ' newer writes carried older timestamps and were dropped. Their senders had been told OK.', 'bad'); }
        else say('Writes to the same record are ' + span(sc.gap) + ' apart, far more than the ' + span(p.ms) + ' clock error. The timestamps still put them in the right order.', 'ok');
      } else if (kind === 'crash') {
        m.detect = Math.max(m.detect, T); m.stall += T + 2;
        const tone = T > sc.detectLimit ? 'warn' : 'ok';
        if (sc.leaderless) say('The silence was real this time. The other gateways kept sending it work for ' + T + ' s before they took it out of rotation.', tone);
        else { unvoted('The silence was real, and every node that noticed acted on its own. With no vote, two of them took over the same role.'); say('It took ' + T + ' s of silence before anyone acted. A replacement was working ' + (T + 2) + ' s after the crash.', tone); }
      } else if (kind === 'cut') {
        if (cfg.quorum) { m.refused += p.dur; say(sc.leaderless ? 'The smaller venue could not reach a majority and refused every reading for ' + p.dur + ' s.' : 'The cut-off minority could not reach a majority, so it granted nothing and changed nothing for ' + p.dur + ' s. One side acted and the other waited.', sc.leaderless ? 'bad' : 'ok'); }
        else if (!sc.leaderless) { m.split++; say('Both sides of the cut carried on by themselves. For ' + p.dur + ' s there were two of something that must be one.', 'bad'); }
        else if (cfg.order === 'wall') say('Both venues kept accepting readings. When the link returned, the reading with the newest timestamp won for each scanner on both sides.', 'ok');
        else { m.diverged++; say('Both venues kept accepting readings, and each handed out its own counter values. When the link returned, the same numbers existed on both sides with different readings. Someone has to sort that out by hand.', 'bad'); }
      }
    });
    if (m.table && sc.stateless) story.push({ i: -1, time: '', text: 'Idempotency keys make every gateway keep a table of recent request IDs. These requests were already safe to repeat, so the table buys nothing.', tone: 'warn' });
    return { m, story };
  }
  function grade(m, sc) {
    let hard = 0, soft = 0;
    const rows = sc.reqs.map(q => { const ok = !!q[1](m); if (!ok) q[2] ? hard++ : soft++; return { text: q[0], must: !!q[2], ok }; });
    return { rows, stars: hard ? 0 : Math.max(1, 3 - soft) };
  }
  function simBoss(stage, lab) {
    const TAG = { spike: 'delay', replylost: 'lost reply', reqlost: 'lost request', pause: 'freeze', jump: 'clock step', crash: 'crash', cut: 'cut' }, RANK = { ok: 1, warn: 2, bad: 3 };
    let scId = 'tickets', playing = false, played = [], at = -1, runId = 0;
    const idle = '<p class="note">Choose your defences, then replay the night.</p>';
    const head = lab.controls();
    const pickSc = head.choice('', Object.keys(SCENARIOS).map(k => ({ value: k, label: SCENARIOS[k].title })), scId, v => { scId = v; played = []; at = -1; runId++; playing = false; log.clear(); paintBrief(); out.body.innerHTML = idle; });
    const brief = lab.panel('The system', '');
    function paintBrief() { const sc = SCENARIOS[scId]; brief.body.innerHTML = '<p style="margin:0 0 8px">' + sc.brief + '</p><ul class="reqs">' + sc.reqs.map(q => '<li>' + q[0] + (q[2] ? ' <small>must have</small>' : '') + '</li>').join('') + '</ul>'; }
    const form = lab.el('div', { class: 'grid2' }); stage.append(form);
    const field = (label, opts, value) => { const f = lab.el('div', { class: 'field' }, lab.el('span', { text: label })); form.append(f); return lab.controls(f).choice('', opts, value); };
    const cTimeout = field('Declare silence a failure after', [{ value: 1, label: '1 s' }, { value: 5, label: '5 s' }, { value: 30, label: '30 s' }], 1);
    const cRetry = field('When a request times out', [{ value: 'none', label: 'Give up' }, { value: 'retry', label: 'Retry' }, { value: 'key', label: 'Retry with key' }], 'none');
    const cOrder = field('Newest write is decided by', [{ value: 'wall', label: 'Wall-clock time' }, { value: 'counter', label: 'Logical counter' }], 'wall');
    const cFence = field('Lease holder is checked by', [{ value: false, label: 'Itself' }, { value: true, label: 'Storage, by token' }], false);
    const cQuorum = field('Who may act', [{ value: false, label: 'Any node that is up' }, { value: true, label: 'Majority only' }], false);
    lab.canvas({
      height: 112,
      draw(ctx, w, h) {
        const sc = SCENARIOS[scId], n = sc.incidents.length, x0 = 14, x1 = w - 14, y = 46, th = lab.theme(), slot = (x1 - x0) / n;
        ctx.strokeStyle = th.line; ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(x0, y); ctx.lineTo(x1, y); ctx.stroke();
        sc.incidents.forEach((inc, i) => {
          const x = x0 + slot * (i + 0.5), tone = played[i], col = tone ? th[tone] : th.muted;
          if (i === at) { ctx.beginPath(); ctx.arc(x, y, 14, 0, 7); ctx.strokeStyle = th.accent; ctx.lineWidth = 2; ctx.stroke(); }
          ctx.beginPath(); ctx.arc(x, y, 8, 0, 7); ctx.fillStyle = tone ? col : th.panel; ctx.fill(); ctx.strokeStyle = col; ctx.lineWidth = 2; ctx.stroke();
          D.text(ctx, inc[0], x, y - 26, { size: 10.5, color: tone || 'muted' });
          D.text(ctx, TAG[inc[1]], x, y + 28 + (i % 2) * 16, { size: 10.5, color: tone || 'ink', weight: 600 });
        });
      }
    });
    const run = lab.controls();
    run.button('Replay the night', () => {
      if (playing) return; playing = true; played = []; at = -1; log.clear(); const my = ++runId;
      const sc = SCENARIOS[scId], cfg = { timeout: cTimeout.value, retry: cRetry.value, order: cOrder.value, fence: cFence.value, quorum: cQuorum.value };
      const result = simulate(cfg, sc), lines = [];
      sc.incidents.forEach((inc, i) => { lines.push({ i, text: inc[0] + '  ' + inc[2], tone: 'ink', head: true }); result.story.forEach(ev => { if (ev.i === i) lines.push({ i, text: ev.text, tone: ev.tone }); }); });
      result.story.forEach(ev => { if (ev.i < 0) lines.push({ i: -1, text: 'design ' + ev.text, tone: ev.tone }); });
      out.body.innerHTML = '<p class="note">Replaying\u2026</p>';
      lines.forEach((ln, k) => lab.after(0.3 + k * 0.55, () => {
        if (my !== runId) return;
        log.add(ln.text, ln.tone);
        if (ln.i >= 0) { at = ln.i; if (!ln.head && (RANK[ln.tone] || 0) > (RANK[played[ln.i]] || 0)) played[ln.i] = ln.tone; }
      }));
      lab.after(0.6 + lines.length * 0.55, () => {
        if (my !== runId) return; playing = false; at = -1;
        const m = result.m, g = grade(m, sc), stars = g.stars;
        const facts = [['double charges', m.double], ['told "failed" but done', m.limbo], ['requests dropped', m.dropped], ['writes overwritten', m.lost], ['stale-holder writes accepted', m.corrupt], ['two nodes in one role', m.split], ['false alarms', m.falseAlarms], ['slowest reaction', m.detect + ' s'], ['stalled', m.stall + ' s'], ['minority refused for', m.refused + ' s']];
        out.body.innerHTML = '<ul class="reqs">' + g.rows.map(r => '<li class="' + (r.ok ? 'pass' : 'fail') + '">' + r.text + (r.must ? ' <small>must have</small>' : '') + '</li>').join('') + '</ul>'
          + '<p class="note" style="margin-top:10px">' + facts.map(f => f[0] + ' <b>' + f[1] + '</b>').join(' \u00b7 ') + '</p>'
          + '<p style="margin:10px 0 0"><b>' + (stars === 3 ? 'Every requirement held. Three stars.' : stars ? 'The must-haves held. ' + stars + (stars > 1 ? ' stars.' : ' star.') + ' The postmortem above names the choice behind each miss.' : 'A must-have failed. Find the red lines in the postmortem above, change that defence, and replay.') + '</b></p>';
        lab.score(stars, '', scId);
      });
    }, 'primary');
    const log = lab.log({ max: 16 });
    const out = lab.panel('Morning report', idle);
    paintBrief(); pickSc.set(scId);
  }
  Lab._ch08simulate = simulate; Lab._ch08scenarios = SCENARIOS; Lab._ch08grade = grade;

  Lab.chapter({
    id: 'ch08',
    stations: [
      {
        id: 'silence', title: 'Four failures, one symptom',
        body: `<p>Across a network a request has a third outcome besides success and error: silence. All the Stagelark app can do is wait for a <span class="term">timeout</span>, then give up. That tells it nothing about whether the card was charged, so a blind retry can charge it twice.</p>`,
        more: `<p>Four things produce the same silence:</p>
<ul><li>The request was lost on the way.</li><li>The server is down.</li><li>The server is alive and slow.</li><li>The server did the work and the reply was lost.</li></ul>
<p>In the last two the work was done. An operation is <span class="term">idempotent</span> if applying it twice leaves the same result as applying it once. A charge is not.</p>
<p>An <span class="term">idempotency key</span> fixes that. The app attaches one unique ID to the order and reuses it on every retry. The server remembers the IDs it has handled and answers a repeat from memory. The price is that it must store those IDs for as long as a retry might still arrive.</p>`,
        tasks: [
          { id: 'same', text: 'Time out under three different faults with the far side hidden', cue: ['Request lost', 'Server down', 'Reply lost', 'Send a new order'],
            predict: { q: 'The app sends an order and hears nothing for 2 s. Either the request was lost, the server lost power, or only the reply was lost. Which of these can the app rule out?', options: ['A lost request. That would fail faster.', 'A lost reply. The server would send it again.', 'None. All three look exactly the same.'], answer: 2, why: 'The app has a stopwatch and whatever arrives. In all three cases nothing arrives, so the timeout fires the same way.' },
            hint: 'Keep <b>Show the far side</b> off. Press <b>Send a new order</b> and wait 2 s for the timeout. Pick <b>Server down</b> and send again, then <b>Reply lost</b> and send again.' },
          { id: 'double', text: 'Charge one order twice by retrying after a lost reply', cue: ['Show the far side', 'Reply lost', 'Send a new order', 'No fault', 'Retry the same order'],
            predict: { q: 'A fan\u2019s card is charged, but the server\u2019s reply is lost. The app times out and sends the same order again, and this time the reply arrives. What does the app know?', options: ['It got one OK. The double charge is invisible to it.', 'It got an error saying the order already exists', 'It got two OKs, so it can refund one'], answer: 0, why: 'The server cannot tell a retry from a new order, so it charges again. The app sees a single OK.' },
            hint: 'Tick <b>Show the far side</b>. Pick <b>Reply lost</b>, press <b>Send a new order</b> and wait for the timeout. Pick <b>No fault</b>, then press <b>Retry the same order</b>.' },
          { id: 'key', text: 'Repeat the lost-reply retry with an idempotency key on', cue: ['Idempotency key', 'Reply lost', 'Send a new order', 'No fault', 'Retry the same order'],
            predict: { q: 'Every order now carries an idempotency key. The card is charged, the reply is lost, and the app retries with the same key. How many charges in total?', options: ['Two. The key is only a label.', 'One. The server recognizes the key and replays its stored answer.', 'None. The server cancels both attempts.'], answer: 1, why: 'The server stored the key with the first charge. The repeat matches it, so the server skips the work and returns the saved reply.' },
            hint: 'Tick <b>Idempotency key</b> first. Pick <b>Reply lost</b>, press <b>Send a new order</b>, wait for the timeout, pick <b>No fault</b> and press <b>Retry the same order</b>.' }
        ],
        check: { q: 'During the on-sale a healthy server takes 5 s to answer. The app times out after 2 s and retries up to three times, with no idempotency key. How often can one order be charged?', options: ['Once. The retries replace the first attempt.', 'Up to four times. Every attempt arrives and is carried out.', 'Never. A timed-out request is cancelled.'], answer: 1, why: 'A timeout only stops the app from waiting. The server never hears about it. All four requests arrive, and a slow server works through every one of them.' },
        takeaway: 'A timeout means "no reply yet". It never means "it did not happen". Make a retry safe before you make it automatic.',
        sim: simSilence
      },
      {
        id: 'timeout', title: 'How long is too long?',
        body: `<p>A crashed node sends nothing, so the others have to notice its absence. They send a <span class="term">heartbeat</span>, "are you there?", at a steady rate and declare the node dead if no answer arrives within the timeout. Pick that timeout badly and you cause the outage yourself.</p>`,
        more: `<p>Reply times on a shared network have no fixed upper limit. Packets wait in switch queues, and a busy node answers late. Most replies here take about 100 ms. One in ten takes several times longer.</p>
<ul><li>Too short: a healthy node that was only slow gets removed. Its load moves to the others, they slow down, and they cross the timeout too. One false alarm becomes a <span class="term">cascade</span>.</li>
<li>Too long: a node that really died keeps receiving requests until the timer runs out. Every one of them fails.</li></ul>
<p>Three seat-map nodes share 300 requests per second. Each bar is one heartbeat reply, taller for slower. The dashed line is your timeout.</p>`,
        tasks: [
          { id: 'false', text: 'Lower the timeout until a healthy node is declared dead', cue: 'Timeout',
            predict: { q: 'Healthy nodes answer a heartbeat in about 100 ms, but one reply in ten takes up to 1.4 s. You set the timeout to 0.5 s. What happens?', options: ['Crashes are caught sooner, at no cost', 'A healthy node gets declared dead', 'Slow replies are retried until they pass'], answer: 1, why: 'The timeout cannot tell slow from dead. The first reply that takes longer than 0.5 s gets its sender removed.' },
            hint: 'Drag <b>Timeout</b> down to about 0.5 s and wait a few seconds.' },
          { id: 'cascade', text: 'Reset, keep the timeout low, and lose all three nodes at once', cue: ['Reset', 'Timeout'],
            predict: { q: 'Three nodes share 300 requests per second. One healthy node is wrongly removed and its load moves to the other two. What happens next?', options: ['They slow down, miss the timeout, and are removed too', 'They absorb it. That is what spare capacity is for.', 'The removed node returns at once, so nothing changes'], answer: 0, why: 'More load means slower replies, and slower replies cross a short timeout. The last node gets all 300 requests and cannot keep up.' },
            hint: 'Leave <b>Timeout</b> at 0.5 s or less, press <b>Reset</b>, and wait about ten seconds. Nothing is crashed, yet nobody is left in rotation.' },
          { id: 'slow', text: 'With a 6 s timeout, crash node B and count failed requests', cue: ['Timeout', 'Crash node B'],
            predict: { q: 'The timeout is 6 s. A node that receives 100 requests per second loses power. Roughly how many requests fail before anyone notices?', options: ['None. A dead node is spotted at once.', 'About 100, one second of traffic', 'Over 500, all sent to a dead machine'], answer: 2, why: 'Until the timeout runs out the node counts as alive, so it keeps getting its share: 100 per second for nearly 6 s.' },
            hint: 'Press <b>Reset</b>, drag <b>Timeout</b> to 6 s or more, press <b>Crash node B</b>, and watch <b>Requests failed</b> for six seconds.' },
          { id: 'tuned', text: 'Reset. Stay alarm-free for 12 s, then catch a crash within 4 s', cue: ['Reset', 'Timeout', 'Crash node B'],
            predict: { q: 'Healthy replies take up to 1.4 s, or 2.9 s once a node is gone and the rest carry more. You want no false alarms and a crash caught within 4 s. Which timeout?', options: ['0.5 s', '3 s', '6 s'], answer: 1, why: '3 s clears the slowest healthy reply, even with one node gone, and still beats the 4 s limit. It only works for these delays.' },
            hint: 'Press <b>Reset</b> if needed and set <b>Timeout</b> to 3 s. Wait until the <b>False alarms</b> tile reads "0 in 12 s", then press <b>Crash node B</b>.' }
        ],
        takeaway: 'There is no correct timeout. There is the one whose mistakes you can afford, measured against the delays your network really has.',
        sim: simTimeout
      },
      {
        id: 'clocks', title: 'Three clocks, no truth',
        body: `<p>Every machine keeps time with its own quartz crystal, and no two tick at the same rate. Syncing with a time server helps, but only to within the network delay. Order writes by these clocks, as <span class="term">last write wins</span> does, and a newer write can lose to an older one.</p>`,
        more: `<p>A machine offers two kinds of clock.</p>
<ul><li>The <span class="term">time-of-day clock</span> answers "what time is it?" You can compare it across machines, and a sync can make it jump, even backwards.</li>
<li>The <span class="term">monotonic clock</span> only counts forward from an arbitrary start. It means nothing on another machine, and it is the right tool for measuring how long something took.</li></ul>
<p>When the clock that made a stamp is wrong, "highest timestamp" and "happened last" stop being the same thing. The store drops the newer write without an error.</p>
<p>The wall shows each clock against true time. Click a machine, or use the buttons, to make it write.</p>`,
        tasks: [
          { id: 'drift', text: 'Let an hour pass and watch the three clocks separate', cue: 'Let 1 hour pass',
            predict: { q: 'Three servers start with correct clocks and run for one hour without syncing. How far apart can their clocks end up?', options: ['A few microseconds', 'Hundreds of milliseconds', 'Not at all. Quartz clocks keep identical time.'], answer: 1, why: 'Quartz crystals differ by tens of parts per million. Here C gains 396 ms in an hour while B loses 90 ms.' },
            hint: 'Press <b>Let 1 hour pass</b> once and read the offsets on the wall.' },
          { id: 'lww', text: 'Have C write, then B, and see which write survives', cue: ['Let 1 hour pass', 'C writes', 'B writes'],
            predict: { q: 'Server C\u2019s clock runs about 400 ms fast. C saves a hold on seat 14C, then server B saves a newer one 100 ms later. The store keeps the highest timestamp. Which hold survives?', options: ['B\u2019s. It happened last.', 'Neither. The store reports a conflict.', 'C\u2019s. B\u2019s newer hold is dropped, and B still hears OK.'], answer: 2, why: 'C stamped its write about 400 ms into the future, so B\u2019s later write carries the older timestamp and loses. Nobody gets an error.' },
            hint: 'If the clocks are still together, press <b>Let 1 hour pass</b>. Then press <b>C writes</b>, wait for the packet to land, and press <b>B writes</b>.' },
          { id: 'jump', text: 'Sync C with the time server and watch its clock jump', cue: ['Sync C with the time server', 'Let 1 hour pass'],
            predict: { q: 'Server C\u2019s clock is 396 ms ahead. A sync corrects it in one step. What do programs on C see?', options: ['Time stands still for 396 ms', 'The same 396 ms of clock time happen twice', 'Nothing odd. A clock only moves forward.'], answer: 1, why: 'The clock is set back at once, so a timestamp taken just before the sync is later than one taken just after it.' },
            hint: 'C has to be far ahead first, so press <b>Let 1 hour pass</b> if you have not yet. Then press <b>Sync C with the time server</b>.' },
          { id: 'mono', text: 'Time a job on C across a sync, with both clocks', cue: ['Let 1 hour pass', 'Start a job on C', 'Sync C with the time server', 'Stop the job'],
            predict: { q: 'A job runs for 200 ms on a server whose clock is about 400 ms fast. Halfway through, a sync steps the clock back. What duration does the time-of-day clock report?', options: ['A negative duration', 'About 200 ms', 'About 600 ms'], answer: 0, why: 'Time of day went backwards mid-job, so end minus start is below zero. The monotonic clock only counts forward and still says 200 ms.' },
            hint: 'Press <b>Let 1 hour pass</b>, <b>Start a job on C</b>, <b>Sync C with the time server</b>, then <b>Stop the job</b>. Compare the two job tiles.' }
        ],
        check: { q: 'Server A stamps one seat hold 14:00:00.100. Server B stamps another 14:00:00.250. Each clock is accurate to within 200 ms. Which hold came first?', options: ['A\u2019s. Its timestamp is lower.', 'You cannot tell. The gap is smaller than the clock error.', 'B\u2019s. A fast clock always stamps early.'], answer: 1, why: 'Each stamp could be off by 200 ms in either direction, so the true order could go either way. Treat a timestamp as a range.' },
        takeaway: 'A timestamp is one machine\u2019s opinion. Measure durations with the monotonic clock, and do not let wall-clock time decide which write came last.',
        sim: simClocks
      },
      {
        id: 'pause', title: 'Asleep at the lease',
        body: `<p>A <span class="term">lease</span> is a lock that expires. Worker 1 holds a 4-second lease on tonight\u2019s door list and renews it while it writes. If it dies, worker 2 takes over. The danger is a worker that freezes, then wakes up sure the lease is still its own.</p>`,
        more: `<p>The door list is the file every door scanner downloads before a show. Nobody has to detect a dead worker, because its lease simply runs out.</p>
<p>A process can freeze for many seconds. The runtime stops every thread to clean up memory, or the virtual machine is suspended and moved to another host. The process does not notice.</p>
<ul><li>Freeze before the lease check: the worker wakes, sees the lease has expired, and stops.</li>
<li>Freeze between the check and the write: the worker wakes and writes.</li></ul>
<p>Here every write replaces the file with the writer\u2019s own copy plus one new chunk. A stale write wipes out whatever worker 2 added in the meantime.</p>`,
        tasks: [
          { id: 'short', text: 'Freeze worker 1 for 2 s, less than its lease', cue: ['for', 'Pause worker 1'],
            predict: { q: 'A worker holds a 4-second lease on a file and renews it as it works. Its process freezes for 2 s, then resumes. What happens?', options: ['It has lost the lease and must stop', 'Nothing bad. The lease outlived the pause.', 'A second worker took over in the meantime'], answer: 1, why: 'The lease still had time left when the worker woke up, so nobody else was granted it. A short pause costs only the delay.' },
            hint: 'Leave <b>for</b> at 2 s and press <b>Pause worker 1</b>.' },
          { id: 'lucky', text: 'Freeze it for 6 s, just before a lease check', cue: ['for', 'Before the lease check', 'Pause worker 1'],
            predict: { q: 'A worker freezes for 6 s, longer than its 4 s lease. The freeze lands just before its next lease check. What does it do on waking?', options: ['Checks, sees the lease has expired, and stops', 'Writes anyway and wipes the other worker\u2019s chunks', 'Carries on. Its lease was renewed while it slept.'], answer: 0, why: 'The check runs after the pause, so it sees the truth: the lease is gone. The worker stops before it writes anything.' },
            hint: 'Drag <b>for</b> to 6 s, keep <b>Before the lease check</b> selected, press <b>Pause worker 1</b>, and wait for it to wake. If worker 1 has stopped, press <b>Reset</b> first.' },
          { id: 'corrupt', text: 'Reset. Freeze it for 6 s between check and write', cue: ['Reset', 'for', 'Between check and write', 'Pause worker 1'],
            predict: { q: 'A worker checks its 4 s lease: valid. Then it freezes for 6 s, before sending its write. A second worker takes over the file meanwhile. What happens when the first one wakes?', options: ['It checks the lease again and stops', 'The lock service blocks its write', 'It writes, wiping out what the second worker added'], answer: 2, why: 'To the worker no time has passed since the check, so it sends the write. Nothing between it and storage knows the lease expired.' },
            hint: 'Press <b>Reset</b>, set <b>for</b> to 6 s, pick <b>Between check and write</b>, then press <b>Pause worker 1</b>. Watch the <b>Chunks destroyed</b> tile.' }
        ],
        takeaway: 'A process cannot know how long ago "just now" was. Any check it makes may be out of date by the time it acts on the answer.',
        sim: (stage, lab) => simLease(stage, lab, false)
      },
      {
        id: 'fence', title: 'Fencing tokens',
        body: `<p>You cannot stop a process from pausing or make it notice. So put the check where the damage happens. Every lease grant comes with a <span class="term">fencing token</span>, a number that only goes up, and storage refuses any write carrying a token lower than the highest it has seen.</p>`,
        more: `<p>Replay the pause. Worker 1 holds token 33 and freezes. Worker 2 is granted token 34 and uses it. Worker 1 wakes and sends its write with token 33. Storage has seen 34, so it refuses.</p>
<p>The cost is that storage has to take part. It must accept a token with every request and compare it. A lease on a resource that cannot do this is advisory only.</p>
<p>Fencing also assumes a worker reports its real token. It stops a confused worker. It does nothing about one that invents a higher number.</p>`,
        tasks: [
          { id: 'pass', text: 'With token checks on, freeze worker 1 for 2 s', cue: ['Storage checks fencing tokens', 'Pause worker 1'],
            predict: { q: 'Storage refuses any write whose token is lower than the highest it has seen. Worker 1 holds token 33, freezes for 2 s inside its 4 s lease, then writes. What does storage do?', options: ['Refuses. Any pause makes a token stale.', 'Accepts. No newer token has been handed out.'], answer: 1, why: 'A token goes stale only when a newer one reaches storage. The lease never expired, so 33 is still the highest.' },
            hint: 'Tick <b>Storage checks fencing tokens</b>, leave <b>for</b> at 2 s, and press <b>Pause worker 1</b>.' },
          { id: 'reject', text: 'Freeze worker 1 for 6 s and get its stale write refused', cue: ['Storage checks fencing tokens', 'for', 'Pause worker 1'],
            predict: { q: 'Worker 1 holds token 33 and freezes for 6 s. Worker 2 is granted the lease with token 34 and writes. Worker 1 wakes and sends its write. What does storage do?', options: ['Refuses it, because 33 is lower than 34', 'Accepts it. Worker 1 passed its own lease check.', 'Accepts it and merges both workers\u2019 chunks'], answer: 0, why: 'Storage compares numbers and trusts nobody\u2019s belief about the lease. It has seen 34, so a write carrying 33 is turned away.' },
            hint: 'Keep <b>Storage checks fencing tokens</b> ticked and <b>Between check and write</b> selected. Drag <b>for</b> to 6 s and press <b>Pause worker 1</b>. If worker 1 has stopped, press <b>Reset</b> first.' }
        ],
        check: { q: 'The lock service restarts and, through a bug, starts handing out tokens from 1 again. Storage has already seen token 34. What happens to the next lease holder?', options: ['Nothing. Tokens only need to be different from each other.', 'All its writes are refused, because every new token is lower than 34', 'Storage notices the restart and resets its own record'], answer: 1, why: 'Fencing works only because tokens never go down. The lock service has to keep its counter on disk as carefully as it keeps the lease itself.' },
        takeaway: 'Do not ask the lease holder whether the lease is still valid. Have the resource check a number that only ever goes up.',
        sim: (stage, lab) => simLease(stage, lab, true)
      },
      {
        id: 'majority', title: 'The majority decides',
        body: `<p>Cut one node off from four others and each side sees the other go silent. If both act on that view you get <span class="term">split brain</span>: two histories. A <span class="term">quorum</span> rule lets a side act only with more than half of all nodes, so at most one side can.</p>`,
        more: `<p>With 5 nodes a quorum is 3. Two groups cannot both hold 3 of 5. The cost is that the smaller side must refuse writes while its machines are perfectly healthy. When the link between Stagelark\u2019s data centers drops, one of them stops selling.</p>
<p class="aside">This assumes nodes are honest: slow, dead or out of date, but never lying. A node that sends false messages is a <span class="term">Byzantine fault</span>. Surviving f liars takes 3f + 1 nodes and extra message rounds, against 2f + 1 for crashes. Most datacenter systems skip it. One operator runs the same software on every node, so a bug or a break-in hits them all together, and no vote fixes that.</p>`,
        tasks: [
          { id: 'cut', text: 'Cut one node off from the other four', cue: ['canvas', 'Cut off node 5'],
            predict: { q: 'Five nodes. The link to one of them breaks, and the node itself is fine. What does that lone node conclude?', options: ['It cannot tell a cut link from four dead nodes', 'That its own link is broken', 'Nothing. Heartbeats still get through.'], answer: 0, why: 'All it has is silence from four peers. A broken link and four crashes produce exactly the same silence.' },
            hint: 'Click any node in the picture, or press <b>Cut off node 5</b>. Then read the two new log lines.' },
          { id: 'split', text: 'With the quorum rule off, write on both sides of the cut', cue: ['Cut off node 5', 'Write on the left', 'Write on the right'],
            predict: { q: 'No quorum rule. A network cut leaves one node alone, away from the other four. A client asks the lone node to write. What does it do?', options: ['Refuses. It knows it is outnumbered.', 'Accepts. It assumes the nodes it cannot hear are dead.', 'Holds the write until the link returns'], answer: 1, why: 'Without a rule, each node trusts its own view of who is alive. Both sides accept writes the other never sees.' },
            hint: 'Leave the <b>Quorum rule</b> unticked. With a node cut off, press <b>Write on the left</b>, then <b>Write on the right</b>.' },
          { id: 'quorum', text: 'Start a fresh cut with the quorum rule on, then write on both sides', cue: ['Heal the cut', 'Quorum rule: act only with 3 of 5', 'Cut off node 5', 'Write on the left', 'Write on the right'],
            predict: { q: 'Quorum rule on: a side acts only while it can reach 3 of the 5 nodes. The cluster splits 4 and 1. Which side accepts writes?', options: ['Both sides', 'Neither, until the cut heals', 'Only the side with four nodes'], answer: 2, why: 'Four is a majority of five and one is not. The lone node refuses, so only one history can grow.' },
            hint: 'Press <b>Heal the cut</b>, tick <b>Quorum rule: act only with 3 of 5</b>, press <b>Cut off node 5</b>, then <b>Write on the left</b> and <b>Write on the right</b>.' },
          { id: 'heal', text: 'Heal a cut where only the majority side wrote', cue: 'Heal the cut',
            predict: { q: 'Quorum rule on. During a 4-and-1 split only the side with four nodes accepted writes. The link returns. What does the lone node have to do?', options: ['Copy what it missed. Nothing conflicts.', 'Have its own writes merged by hand', 'Throw away the majority\u2019s writes and start over'], answer: 0, why: 'The lone node refused every write, so it has no history of its own. It only needs to catch up.' },
            hint: 'Press <b>Heal the cut</b>. If the log reports two histories, that split began with the rule off. Keep the rule ticked, press <b>Cut off node 5</b>, <b>Write on the left</b>, then <b>Heal the cut</b> again.' }
        ],
        takeaway: 'One node\u2019s view of who is alive is a guess. A majority can decide, and the price is that the minority stands still.',
        sim: simMajority
      },
      {
        id: 'boss', kind: 'challenge', title: 'Trust nothing',
        body: `<p>Three Stagelark systems, each with a bad night ahead. For each one, pick five defences, replay the night, and read what every incident did to your design. Three stars means every requirement held.</p>`,
        more: `<p>Two of the choices are new. A <span class="term">logical counter</span> orders writes by a number that one node hands out, one higher each time, so no clock is involved. It only works while that node can be reached. "Majority only" means a node acts only while it can reach more than half of the cluster.</p>
<p>Requirements marked <b>must have</b> cost every star if they fail. Each other miss costs one star.</p>
<p>No single design wins all three nights. Every defence has a price, and one of these systems is better off without two of them.</p>`,
        levels: [{ id: 'tickets', title: 'Lanterns on-sale' }, { id: 'export', title: 'Promoter report' }, { id: 'fleet', title: 'Door scanners' }],
        sim: simBoss
      }
    ]
  });
})();
