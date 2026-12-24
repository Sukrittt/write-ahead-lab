/* Chapter 12: Putting it together. Derived data, end-to-end correctness, and the people in the rows. */
(function () {
  'use strict';
  const D = Lab.draw;
  const fmt = n => Math.round(n).toLocaleString('en-US');

  /* ---------- station 1: one source, many views (3D) ---------- */
  function simDerived(stage, lab) {
    const narrow = (stage.clientWidth || 640) < 480;
    const s = lab.scene3d({ height: 400, camera: narrow ? [0.3, 15, 19.5] : [-0.1, 7.4, 11.2], target: [-0.3, 0.8, 0] });
    if (!s) return;
    const MAX = 12, Z0 = 2.3, Z1 = -2.4, SHOWS = ['club night', 'jazz trio', 'comedy hour', 'folk matinee', 'string quartet', 'Lanterns warm-up'];
    const entries = []; let epoch = 0, inflight = 0;
    const seller = s.sphere({ r: 0.36, pos: [-5.3, 0.4, Z0], color: 'hot' }); s.label('promoter', seller, { dy: 0.75, tone: 'plain' });
    const db = s.box({ size: [1.5, 1.1, 1.5], pos: [-3.5, 0.55, Z0], color: 'accent' });
    s.label(narrow ? 'system of record' : 'database · system of record', db, { dy: 1.05, tone: 'accent' });
    const logLabel = s.label('', [1.1, 1.0, Z0]);
    s.line(seller, db); s.line([-2.75, 0.05, Z0], [4.6, 0.05, Z0], { opacity: 0.5 });
    const views = [['search index', -3.2, 0.7, 0.3], ['page cache', 0.9, 0.4, 0.15], ['warehouse', 5.0, 1.2, 0.5]].map(a => {
      const v = { name: a[0], x: a[1], dur: a[2], gap: a[3], slabs: [], applied: 0, sent: 0, gen: 0, cool: 0, wiped: false, rebuilding: false, wipedAt: 0 };
      v.base = s.box({ size: [1.5, 0.4, 1.5], pos: [v.x, 0.2, Z1], color: 'accent2' }); v.base.userData.view = v;
      v.label = s.label('', [v.x, 1, Z1]); s.line([1.1, 0.05, Z0], v.base, { opacity: 0.35 });
      return v;
    });
    function paint() {
      logLabel.set('log · ' + entries.length + (entries.length === 1 ? ' entry' : ' entries'));
      views.forEach(v => {
        v.label.set(v.wiped ? v.name + ' · wiped' : v.name + ' · ' + v.applied + ' of ' + entries.length);
        v.label.tone(v.wiped ? 'bad' : v.applied < entries.length ? 'warn' : 'ok');
        v.label.setTarget([v.x, 0.95 + v.slabs.length * 0.2, Z1]);
        s.setColor(v.base, v.wiped ? 'bad' : v.rebuilding ? 'warn' : 'accent2');
      });
    }
    function apply(v) {
      v.applied++;
      const m = s.box({ size: [1.05, 0.15, 1.05], pos: [v.x, 0.52 + v.slabs.length * 0.2, Z1], color: 'accent2', opacity: 0.85 });
      m.userData.view = v; v.slabs.push(m); paint();
      if (views.every(x => x.applied >= 3)) lab.done('flow');
    }
    function clear(v) { v.gen++; v.slabs.forEach(m => s.remove(m)); v.slabs = []; v.applied = 0; v.sent = 0; v.rebuilding = false; }
    function wipe(v) {
      clear(v); v.wiped = true; v.wipedAt = entries.length; paint();
      log.add('The ' + v.name + ' is wiped. The database and the log are untouched, so nothing is lost. Readers of this view get nothing until it is rebuilt.', 'warn');
    }
    function rebuild(v) {
      if (!v.wiped) return;
      v.wiped = false; v.rebuilding = true; v.cool = 0; paint();
      log.add('The ' + v.name + ' starts again at offset 0 and replays all ' + entries.length + ' log entries.', 'accent');
    }
    function write() {
      if (entries.length + inflight >= MAX) { note.set('The demo log holds ' + MAX + ' entries. Press <b>Reset</b> to start again.'); return; }
      inflight++; const my = epoch;
      s.packet({ from: seller, to: db, dur: 0.4, onArrive() {
        if (my !== epoch) return;
        inflight--; const i = entries.length;
        entries.push(s.box({ size: [0.42, 0.4, 1.0], pos: [-1.9 + i * 0.55, 0.25, Z0], color: 'accent', opacity: 0.9 }));
        log.add('Offset ' + i + ': "' + SHOWS[i % SHOWS.length] + '" listed. The database stores it and appends the change to the log.', 'ink'); paint();
      } });
    }
    function reset() {
      epoch++; inflight = 0; entries.splice(0).forEach(m => s.remove(m));
      views.forEach(v => { clear(v); v.wiped = false; }); log.clear(); paint();
    }
    s.onFrame((t, dt) => {
      views.forEach(v => {
        if (v.wiped) return;
        v.cool -= dt;
        if (v.sent < entries.length && v.cool <= 0) {
          const gen = v.gen, from = entries[v.sent++]; v.cool = v.rebuilding ? 0.12 : v.gap;
          s.packet({ from, to: v.base, dur: v.rebuilding ? 0.45 : v.dur, color: 'accent', r: 0.1, arc: 0.9, onArrive() { if (v.gen === gen) apply(v); } });
        }
        if (v.rebuilding && entries.length > 0 && v.applied >= entries.length) {
          v.rebuilding = false; paint(); lab.done('rebuild');
          const missed = entries.length - v.wipedAt;
          log.add('The ' + v.name + ' matches the log again' + (missed > 0 ? ', including ' + missed + (missed === 1 ? ' entry' : ' entries') + ' written while it was empty.' : '.'), 'ok');
          if (missed >= 2) lab.done('missed');
        }
      });
    });
    s.onPick(() => views.reduce((a, v) => a.concat(v.base, v.slabs), [db]), mesh => {
      const v = mesh.userData.view;
      if (!v) { note.set('The database is the system of record. No other store holds enough to rebuild it, so it stays up in this station.'); return; }
      if (v.wiped) rebuild(v); else wipe(v);
    });
    const bar = lab.controls();
    bar.button('List a show', write, 'primary');
    bar.button('List five', () => { const my = epoch; for (let i = 0; i < 5; i++) lab.after(i * 0.22, () => { if (my === epoch) write(); }); });
    bar.button('Rebuild wiped views', () => { const w = views.filter(v => v.wiped); if (!w.length) note.set('Nothing is wiped. Click a view first.'); w.forEach(rebuild); });
    bar.button('Reset', reset);
    const log = lab.log({ max: 30 });
    const note = lab.note('Each block in the front row is one log entry. Each tower is a view, one slab per entry applied. Click a view to wipe it. Click it again to rebuild it.');
    paint();
  }

  /* ---------- station 2: two writers, two stores (2D) ---------- */
  function simOrder(stage, lab) {
    const PAIRS = [[65, 49], [70, 59], [55, 45], [80, 69]], WHO = { S: 'the promoter', J: 'the discount job' };
    const net = lab.packets(), S = { x: 0, y: 0 }, J = { x: 0, y: 0 };
    const db = { name: 'database', v: 60, hist: [], pos: 0, fly: false, x: 0, y: 0 }, ix = { name: 'search index', v: 60, hist: [], pos: 0, fly: false, x: 0, y: 0 };
    let mode = 'dual', gen = 0, round = 0, base = 0, msgs = [], entries = [], hits = [], G = {};
    function place(w, h) {
      const lg = mode === 'log';
      S.x = J.x = w * (lg ? 0.09 : 0.11); S.y = h * 0.27; J.y = h * 0.73;
      G = { bx: w * (lg ? 0.7 : 0.66), lx: w * 0.4, lw: Math.max(62, w * 0.2), ly: h / 2, small: w < 420 };
      G.bw = w - 12 - G.bx; db.x = ix.x = G.bx; db.y = S.y; ix.y = J.y;
      msgs.forEach(m => {
        const a = m.who === 'S' ? S : J, k = lg ? 0.5 : 0.38;
        m.tx = lg ? G.lx - G.lw / 2 : G.bx; m.ty = lg ? G.ly + (m.who === 'S' ? -18 : 18) : (m.to === 'db' ? db.y : ix.y);
        m.px = a.x + 20 + (m.tx - a.x - 20) * k; m.py = a.y + (m.ty - a.y) * k;
      });
    }
    const pending = () => msgs.some(m => m.state !== 'done') || db.fly || ix.fly || (mode === 'log' && (db.pos < entries.length || ix.pos < entries.length));
    function paint() {
      const idle = !msgs.length, busy = pending(), same = db.v === ix.v;
      tDb.set('$' + db.v); tIx.set('$' + ix.v);
      tState.set(idle ? 'idle' : busy ? 'in flight' : same ? 'agree' : 'disagree for good', idle ? '' : busy ? 'accent' : same ? 'ok' : 'bad');
    }
    function settle() {
      paint(); if (!msgs.length || pending()) return;
      if (db.v !== ix.v) { log.add('Every write was delivered and acknowledged. The database says $' + db.v + ', the index says $' + ix.v + '. No later event will fix this.', 'bad'); lab.done('diverge'); }
      else if (mode === 'dual') { log.add('Both stores applied the writes in the same order this time, so they agree. Nothing forced that order.', 'ok'); lab.done('lucky'); }
      else { log.add('Both stores applied the log from top to bottom. They agree on $' + db.v + ', whatever order you delivered things in.', 'ok'); lab.done('log'); }
    }
    function applyTo(st, v, who) { st.v = v; st.hist.push(v); log.add('The ' + st.name + ' applies the write from ' + WHO[who] + '. Its price is now $' + v + '.', 'ink'); settle(); }
    function deliver(m) {
      if (m.state !== 'wait') return;
      m.state = 'fly'; const my = gen;
      net.send({ from: { x: m.px, y: m.py }, to: { x: m.tx, y: m.ty }, dur: 0.4, color: m.who === 'S' ? 'hot' : 'accent2', onArrive() {
        if (my !== gen) return;
        m.state = 'done';
        if (m.to === 'log') { entries.push({ v: m.v, who: m.who }); log.add('The log gives the write from ' + WHO[m.who] + ' offset ' + (base + entries.length - 1) + '. That number is its place in the order, for every reader.', 'accent'); settle(); }
        else applyTo(m.to === 'db' ? db : ix, m.v, m.who);
      } });
      paint();
    }
    function consume(st) {
      if (mode !== 'log' || st.fly || st.pos >= entries.length) return false;
      st.fly = true; const e = entries[st.pos], my = gen;
      net.send({ from: { x: G.lx + G.lw / 2, y: G.ly }, to: st, dur: 0.4, color: e.who === 'S' ? 'hot' : 'accent2', onArrive() { if (my !== gen) return; st.fly = false; st.pos++; applyTo(st, e.v, e.who); } });
      paint(); return true;
    }
    function send() {
      if (msgs.length && pending()) { log.add('Deliver what is already in flight first.', ''); return; }
      const p = PAIRS[round++ % PAIRS.length]; db.hist = []; ix.hist = [];
      while (entries.length > 2) { entries.shift(); db.pos--; ix.pos--; base++; }
      msgs = mode === 'dual'
        ? [{ who: 'S', to: 'db', v: p[0] }, { who: 'S', to: 'ix', v: p[0] }, { who: 'J', to: 'db', v: p[1] }, { who: 'J', to: 'ix', v: p[1] }]
        : [{ who: 'S', to: 'log', v: p[0] }, { who: 'J', to: 'log', v: p[1] }];
      msgs.forEach(m => { m.state = 'wait'; }); place(G.w || 600, G.h || 300);
      log.add('The promoter sets a ticket price to $' + p[0] + '. At the same moment the discount job sets it to $' + p[1] + '.', 'ink'); paint();
    }
    function next() {
      const order = mode === 'dual' ? [0, 2, 3, 1] : [0, 1], m = order.map(i => msgs[i]).find(q => q && q.state === 'wait');
      if (m) deliver(m); else if (!consume(db)) consume(ix);
    }
    function setMode(v) {
      mode = v; gen++; net.clear(); msgs = []; entries = []; base = 0;
      [db, ix].forEach(st => { st.v = 60; st.hist = []; st.pos = 0; st.fly = false; });
      log.clear(); paint();
    }
    lab.canvas({
      height: 300,
      draw(ctx, w, h, t, dt) {
        place(w, h); G.w = w; G.h = h; net.update(dt); hits = [];
        const lg = mode === 'log', done = msgs.length > 0 && !pending(), differ = done && db.v !== ix.v;
        if (lg) {
          D.arrow(ctx, S.x + 20, S.y, G.lx - G.lw / 2 - 3, G.ly - 18); D.arrow(ctx, J.x + 20, J.y, G.lx - G.lw / 2 - 3, G.ly + 18);
          [db, ix].forEach(st => D.arrow(ctx, G.lx + G.lw / 2 + 3, G.ly, G.bx - 3, st.y));
          D.text(ctx, 'log', G.lx, G.ly - 68, { size: 11, color: 'muted' });
          for (let i = 0; i < 4; i++) {
            const e = entries[i], y = G.ly - 54 + i * 28;
            D.box(ctx, G.lx - G.lw / 2, y, G.lw, 24, { fill: e ? 'panel' : 'bg', stroke: e ? 'accent' : 'line', dash: e ? null : [3, 4], label: e ? '#' + (base + i) + ' $' + e.v : null, size: 11 });
          }
          [db, ix].forEach(st => {
            if (st.fly || st.pos >= entries.length) return;
            const x = (G.lx + G.lw / 2 + G.bx) / 2, y = (G.ly + st.y) / 2, e = entries[st.pos];
            D.pill(ctx, '$' + e.v, x, y, { bg: 'panel', stroke: e.who === 'S' ? 'hot' : 'accent2' }); hits.push({ x, y, fn: () => consume(st) });
          });
        } else [S, J].forEach(a => [db, ix].forEach(st => D.arrow(ctx, a.x + 20, a.y, G.bx - 3, st.y)));
        msgs.forEach(m => { if (m.state !== 'wait') return; D.pill(ctx, '$' + m.v, m.px, m.py, { bg: 'panel', stroke: m.who === 'S' ? 'hot' : 'accent2' }); hits.push({ x: m.px, y: m.py, fn: () => deliver(m) }); });
        net.draw(ctx);
        D.node(ctx, S.x, S.y, 17, { label: 'P', stroke: 'hot', sub: G.small ? 'promoter' : 'promoter app' });
        D.node(ctx, J.x, J.y, 17, { label: 'D', stroke: 'accent2', sub: G.small ? 'discount' : 'discount job' });
        [db, ix].forEach(st => {
          D.box(ctx, G.bx, st.y - 26, G.bw, 52, { label: '$' + st.v, sub: st.name, size: 15, stroke: differ ? 'bad' : done ? 'ok' : 'line', width: done ? 2 : 1.5 });
          if (st.hist.length) D.text(ctx, st.hist.join(' then '), G.bx + G.bw / 2, st.y + 40, { size: 10.5, color: 'muted' });
        });
      },
      onClick(x, y) { const q = hits.find(k => Math.abs(k.x - x) < 30 && Math.abs(k.y - y) < 16); if (q) q.fn(); }
    });
    const bar = lab.controls();
    bar.choice('', [{ value: 'dual', label: 'Dual writes' }, { value: 'log', label: 'One log' }], 'dual', setMode);
    bar.button('Both writers send', send, 'primary');
    bar.button('Deliver next', next);
    const tiles = lab.tiles(), tDb = tiles.tile('Database price'), tIx = tiles.tile('Index price'), tState = tiles.tile('Stores');
    const log = lab.log();
    lab.note('Each pill is a message on the network. Click a pill to let it arrive. <b>Deliver next</b> picks one for you, in an order a real network could produce.');
    place(600, 300); paint();
  }

  /* ---------- station 3: evolve by replay (2D) ---------- */
  function simRebuild(stage, lab) {
    const net = lab.packets(), R = { x: 0, y: 0 }, B1 = { x: 0, y: 0 }, B2 = { x: 0, y: 0 };
    let gen = 0, head = 2400, v1, v2, share, acc, emit, missed, failed, wrong, good2, sawWrong, said;
    function paint() { tMiss.set(String(missed), missed ? 'warn' : 'ok'); tFail.set(String(failed), failed ? 'bad' : 'ok'); tWrong.set(String(wrong), wrong ? 'bad' : 'ok'); }
    function reset() {
      gen++; net.clear(); head = 2400; v1 = { alive: true }; v2 = { state: 'none', pos: 0, buggy: false };
      share = 0; acc = 0; emit = 0; missed = failed = wrong = good2 = 0; sawWrong = false; said = {};
      slider.set(0); log.clear(); paint();
    }
    function once(key, text, tone) { if (said[key]) return; said[key] = 1; log.add(text, tone); }
    function count(out, to2) {
      if (out === 'miss') { missed++; lab.done('early'); once('miss', 'A search went to v2 while it had replayed ' + Math.floor(v2.pos / head * 100) + '% of the log. The fan saw only some of the shows, with no error message.', 'warn'); }
      else if (out === 'fail') { failed++; once('fail', 'A search was routed to an index that is not there. The fan got an error page.', 'bad'); }
      else if (out === 'wrong') { wrong++; if (v1.alive) sawWrong = true; once('wrong', 'v2 returned wrong results. With ' + share + '% of readers on it, that is the share of fans affected. v1 is still running, so you can slide them back.', 'bad'); }
      else if (to2 && !v1.alive && share === 100 && missed + failed + wrong === 0 && ++good2 >= 4) lab.done('clean');
      paint();
    }
    function search() {
      acc += share; const to2 = acc >= 100; if (to2) acc -= 100;
      const out = to2 ? (v2.state === 'none' ? 'fail' : v2.state === 'building' ? 'miss' : v2.buggy ? 'wrong' : 'ok') : (v1.alive ? 'ok' : 'fail'), my = gen;
      net.send({ from: R, to: to2 ? B2 : B1, dur: 0.5, r: 4, color: out === 'ok' ? 'accent2' : out === 'miss' ? 'warn' : 'bad', onArrive() { if (my === gen) count(out, to2); } });
    }
    lab.canvas({
      height: 300,
      draw(ctx, w, h, t, dt) {
        const th = lab.theme(), x0 = 14, x1 = w - 14, sy = 36, gap = 10, bw = (w - 28 - gap) / 2, by = 98, bh = 84;
        head += 12 * dt;
        if (v2.state === 'building') { v2.pos += Math.max(500, head / 5) * dt; if (v2.pos >= head) { v2.state = 'live'; log.add('v2 has replayed the whole history and now follows the head of the log, the same way v1 does.', 'ok'); } }
        if (v2.state === 'live') v2.pos = head;
        emit += dt; if (emit >= 0.25) { emit = 0; search(); }
        net.update(dt);
        R.x = w / 2; R.y = h - 52; B1.x = x0 + bw / 2; B2.x = x0 + bw + gap + bw / 2; B1.y = B2.y = by + bh;
        D.text(ctx, 'log of show changes', x0, 16, { align: 'left', size: 11, color: 'muted' });
        D.text(ctx, 'head ' + fmt(head), x1, 16, { align: 'right', size: 11 });
        D.rrect(ctx, x0, sy - 8, x1 - x0, 16, 4); ctx.fillStyle = th.panel2; ctx.fill();
        const px = x0 + (x1 - x0) * Math.min(v2.pos / head, 1);
        if (v2.state !== 'none') { ctx.save(); ctx.globalAlpha = 0.4; D.rrect(ctx, x0, sy - 8, Math.max(px - x0, 2), 16, 4); ctx.fillStyle = th.hot; ctx.fill(); ctx.restore(); D.arrow(ctx, px, sy - 12, px, sy + 12, { color: 'hot', width: 2, head: false }); }
        if (v1.alive) { D.arrow(ctx, x1, sy - 12, x1, sy + 12, { color: 'accent', width: 2, head: false }); D.text(ctx, 'v1 reads here', x1, sy + 22, { align: 'right', size: 10.5, color: 'accent' }); }
        if (v2.state !== 'none') { const near = px > x1 - 170; D.text(ctx, 'v2 at ' + fmt(v2.pos), near ? x1 : Math.max(px, x0), sy + (near ? 36 : 22), { align: near ? 'right' : 'left', size: 10.5, color: 'hot' }); }
        D.arrow(ctx, R.x - 14, R.y - 14, B1.x, B1.y + 3, { color: share < 100 ? 'muted' : 'line' }); D.arrow(ctx, R.x + 14, R.y - 14, B2.x, B2.y + 3, { color: share > 0 ? 'muted' : 'line' });
        D.text(ctx, (100 - share) + '%', (R.x + B1.x) / 2 - 24, (R.y + B1.y) / 2, { size: 12, weight: 600, color: share < 100 ? 'ink' : 'muted' });
        D.text(ctx, share + '%', (R.x + B2.x) / 2 + 24, (R.y + B2.y) / 2, { size: 12, weight: 600, color: share > 0 ? 'ink' : 'muted' });
        const card = (x, title, shape, status, tone, off) => {
          D.box(ctx, x, by, bw, bh, { stroke: off ? 'line' : tone, dash: off ? [4, 4] : null, fill: off ? 'bg' : 'panel' });
          D.text(ctx, title, x + bw / 2, by + 18, { size: 12.5, weight: 600, color: off ? 'muted' : 'ink' });
          D.text(ctx, shape, x + bw / 2, by + 37, { size: 10.5, color: 'muted' });
          D.text(ctx, status, x + bw / 2, by + 58, { size: 10.5, color: off ? 'muted' : tone });
        };
        card(x0, 'search v1', 'show titles only', v1.alive ? 'serving, up to date' : 'retired', 'accent', !v1.alive);
        card(x0 + bw + gap, 'search v2', 'titles + city', v2.state === 'none' ? 'not built' : v2.state === 'building' ? 'replaying ' + Math.floor(v2.pos / head * 100) + '%' : 'caught up', v2.state === 'building' ? 'warn' : 'hot', v2.state === 'none');
        if (v2.state === 'building') { const bx = x0 + bw + gap + 12; D.rrect(ctx, bx, by + bh - 14, bw - 24, 6, 3); ctx.fillStyle = th.panel2; ctx.fill(); D.rrect(ctx, bx, by + bh - 14, (bw - 24) * v2.pos / head, 6, 3); ctx.fillStyle = th.warn; ctx.fill(); }
        net.draw(ctx);
        D.node(ctx, R.x, R.y, 19, { label: '', sub: 'fans searching' });
      }
    });
    const bar = lab.controls();
    bar.button('Build v2 from the log', () => {
      if (v2.state === 'building') return;
      v2 = { state: 'building', pos: 0, buggy: bug.value };
      log.add('A new consumer starts at offset 0 with the v2 code. v1 keeps serving every search in the meantime.', 'accent');
    }, 'primary');
    bar.button('Retire v1', () => {
      if (!v1.alive) return; v1.alive = false;
      if (share < 100) log.add('v1 is deleted while ' + (100 - share) + '% of searches still go to it.', 'bad');
      else if (v2.state !== 'live') log.add('v1 is deleted before v2 has caught up. There is nothing complete left to serve from.', 'bad');
      else log.add('Nobody reads v1 any more, so deleting it changes nothing for fans. The migration is finished.', 'ok');
    }, 'danger');
    bar.button('Reset', () => reset());
    const bar2 = lab.controls();
    const slider = bar2.slider('Readers on v2', { min: 0, max: 100, step: 10, value: 0, fmt: v => v + '%' }, v => { share = v; good2 = 0; if (v === 0 && sawWrong && v1.alive) { log.add('All readers are back on v1. Fix the v2 code, build v2 again, and try once more. Nothing was migrated, so there is nothing to undo.', 'ok'); lab.done('rollback'); } });
    const bug = bar2.toggle('v2 code has a bug', false, v => log.add(v ? 'The next build of v2 will use buggy code.' : 'The v2 code is fixed. A view built with the old code stays wrong until you build it again.', ''));
    const tiles = lab.tiles(), tMiss = tiles.tile('Incomplete results'), tFail = tiles.tile('Failed searches'), tWrong = tiles.tile('Wrong results');
    const log = lab.log();
    reset();
  }

  /* ---------- station 4: the write-read dial (2D) ---------- */
  function dialModel(stop, R, W, F) {
    const wc = stop === 0 ? 1 : stop === 1 ? 6 : 6 + F, rc = stop === 0 ? 200000 : stop === 1 ? 2400 : 20, u = stop === 2 ? (W * F) / 2e6 : 0;
    return { wc, rc, u, cores: (W * wc + R * rc) / 5e5, lat: 2 + rc / 500, stale: stop < 2 ? 0 : u >= 1 ? Infinity : 0.5 / (1 - u) };
  }
  function simDial(stage, lab) {
    const RS = [1, 10, 100, 1000, 5000], WS = [1, 5, 20, 100, 200], FS = [20, 200, 2000, 20000], NAMES = ['compute on read', 'index on write', 'precompute on write'];
    const STAGES = [['store', 'append show', 'append show'], ['organize', 'update index', 'scan every row'], ['match', 'push to lists', 'match on read']];
    let stop = 1, R = 100, W = 20, F = 200, m = dialModel(1, 100, 20, 200);
    const cores = v => v >= 100 ? fmt(v) : v >= 10 ? v.toFixed(0) : v >= 1 ? v.toFixed(1) : v >= 0.005 ? v.toFixed(2) : '< 0.01';
    function paint() {
      m = dialModel(stop, R, W, F);
      const all = [0, 1, 2].map(k => dialModel(k, R, W, F).cores), best = all.indexOf(Math.min.apply(null, all));
      tCores.set(cores(m.cores), m.cores > 50 ? 'bad' : m.cores > 5 ? 'warn' : 'ok');
      tLat.set(m.lat >= 10 ? Math.round(m.lat) + ' ms' : m.lat.toFixed(1) + ' ms', m.lat > 100 ? 'bad' : 'ok');
      tStale.set(m.stale === 0 ? 'none' : m.stale === Infinity ? 'growing' : m.stale.toFixed(1) + ' s', m.stale === 0 ? 'ok' : m.stale === Infinity ? 'bad' : 'warn');
      const why = stop === 0 ? 'Every read scans 200,000 shows. Writes are as cheap as they can be and answers are always current.'
        : stop === 1 ? 'Each write also updates 5 index entries in the same transaction. A read does 8 index lookups, one per saved alert, and sees current data.'
        : m.u >= 1 ? 'The worker receives ' + fmt(W * F) + ' list updates a second and can do 2,000,000. Its queue grows without limit, so the lists fall further behind every second.'
        : 'A worker appends each new show to ' + fmt(F) + ' saved-alert lists after the write returns. A read fetches a ready list that runs about ' + m.stale.toFixed(1) + ' s behind.';
      note.set(why + (best === stop ? ' <b>This is the cheapest position for this load.</b>' : ''));
      if (best === stop && R >= 1000 && W <= 20) lab.done('readheavy');
      if (best === stop && R === 1 && W === 200 && F === 20000) lab.done('writeheavy');
    }
    lab.canvas({
      height: 264,
      draw(ctx, w, h, t) {
        const th = lab.theme(), mg = 10, g = 8, sw = (w - 2 * mg - 2 * g) / 3, dx = stop === 2 ? w - 5 : mg + (stop + 1) * (sw + g) - g / 2;
        D.text(ctx, 'done on write', mg, 14, { align: 'left', size: 11, color: 'accent' });
        D.text(ctx, stop === 2 ? 'read fetches a ready list' : 'done on read', w - mg, 14, { align: 'right', size: 11, color: 'hot' });
        STAGES.forEach((st, i) => D.box(ctx, mg + i * (sw + g), 28, sw, 52, { label: st[0], sub: i <= stop ? st[1] : st[2], stroke: i <= stop ? 'accent' : 'hot', width: 2 }));
        D.arrow(ctx, dx, 22, dx, 104, { color: 'ink', dash: [4, 4], head: false, width: 2 });
        const k = (t * 0.6) % 1, pp = 1 - Math.abs(((t * 0.9) % 1) * 2 - 1), rx = w - mg - (w - mg - dx - 6) * pp;
        ctx.beginPath(); ctx.arc(mg + (dx - mg - 6) * k, 95, 4.5, 0, 7); ctx.fillStyle = th.accent; ctx.fill();
        ctx.beginPath(); ctx.arc(Math.max(rx, dx + 6), 95, 4.5, 0, 7); ctx.fillStyle = th.hot; ctx.fill();
        const row = (y, label, v, max, text, color) => {
          const bx = mg, bwid = w - 2 * mg - 96, len = Math.max(3, bwid * Math.log10(v + 1) / Math.log10(max + 1));
          D.text(ctx, label, mg, y, { align: 'left', size: 11, color: 'muted' });
          D.rrect(ctx, bx, y + 10, bwid, 9, 4); ctx.fillStyle = th.panel2; ctx.fill();
          D.rrect(ctx, bx, y + 10, Math.min(len, bwid), 9, 4); ctx.fillStyle = th[color]; ctx.fill();
          D.text(ctx, text, w - mg, y + 14, { align: 'right', size: 11 });
        };
        row(126, 'work per write', m.wc, 20006, fmt(m.wc) + ' ops', 'accent');
        row(164, 'work per read', m.rc, 200000, fmt(m.rc) + ' ops', 'hot');
        row(202, 'all work per second', W * m.wc + R * m.rc, 1e9, cores(m.cores) + ' cores', 'accent2');
        D.text(ctx, 'bars use a log scale · one core does 500,000 ops/s', mg, h - 14, { align: 'left', size: 10.5, color: 'muted' });
      }
    });
    const bar = lab.controls();
    bar.slider('Dial', { min: 0, max: 2, step: 1, value: 1, fmt: v => NAMES[v] }, v => { stop = v; paint(); if (stop === 2 && m.u >= 1) lab.done('behind'); });   // ticks on the dial move itself, never as a side effect of the load sliders
    const bar2 = lab.controls();
    bar2.slider('Reads', { min: 0, max: 4, step: 1, value: 2, fmt: v => fmt(RS[v]) + '/s' }, v => { R = RS[v]; paint(); });
    bar2.slider('Writes', { min: 0, max: 4, step: 1, value: 2, fmt: v => WS[v] + '/s' }, v => { W = WS[v]; paint(); });
    bar2.slider('Matches per show', { min: 0, max: 3, step: 1, value: 1, fmt: v => fmt(FS[v]) }, v => { F = FS[v]; paint(); });
    const tiles = lab.tiles(), tCores = tiles.tile('Cores needed'), tLat = tiles.tile('Read latency'), tStale = tiles.tile('Staleness');
    const note = lab.note('');
    paint();
  }

  /* ---------- station 5: end to end (2D) ---------- */
  function simE2E(stage, lab) {
    const net = lab.packets(), A = { x: 0, y: 0 }, L = { x: 0, y: 0 }, G = [{ x: 0, y: 0, seen: '', name: 'API server 1' }, { x: 0, y: 0, seen: '', name: 'API server 2' }];
    let run = 0, busy = false, n = 16, charges = [], total = 0;
    function pay() {
      if (busy) return;
      busy = true; const my = ++run, cfg = { at: idAt.value, lose: lose.value, swap: swap.value }, id = 'r-' + (++n), tag = cfg.at === 'none' ? 'pay' : 'pay ' + id;
      let mine = 0, stopped = '';
      const live = fn => () => { if (my === run) fn(); };
      tCharged.set('…', 'accent'); tBy.set('…');
      log.add('The fan taps Pay for a $90 ticket.' + (cfg.at === 'none' ? '' : ' The app creates request ID ' + id + ' for this purchase.'), 'ink');
      function finish() {
        busy = false; const twice = mine > 1;
        tCharged.set('$' + mine * 90, twice ? 'bad' : 'ok'); tBy.set(twice ? 'nothing' : stopped || 'no retry', twice ? 'bad' : 'ok');
        if (twice) log.add(cfg.at === 'none' ? 'Two requests, two charges. Nothing in the path could tell that they were the same purchase.' : 'The retry reached a server whose memory had never held ' + id + '. It passed the request on and the ledger charged again.', 'bad');
        else if (stopped) log.add('The app gets its answer. One purchase, one charge of $90.', 'ok');
        else log.add('Nothing failed, so nothing was retried. Turn on the lost reply to test the design.', '');
        if (twice && cfg.at === 'none') lab.done('double');
        if (twice && cfg.at === 'api' && cfg.swap) lab.done('middle');
        if (!twice && cfg.at === 'ledger' && cfg.lose && cfg.swap) lab.done('fixed');
      }
      function reply(g, k) {
        if (k === 1 && cfg.lose) net.send({ from: g, to: A, dur: 0.5, color: 'ok', lost: 0.55, onLost: live(() => { log.add('The reply is lost on the way back. The app waits, times out, and sends the request again on a new connection.', 'warn'); lab.after(0.7, live(() => attempt(2))); }) });
        else net.send({ from: g, to: A, dur: 0.45, color: 'ok', onArrive: live(finish) });
      }
      function attempt(k) {
        const g = G[k === 2 && cfg.swap ? 1 : 0];
        net.send({ from: A, to: g, dur: 0.45, label: tag, onArrive: live(() => {
          if (cfg.at === 'api' && g.seen === id) { stopped = g.name; log.add(g.name + ' finds ' + id + ' in its memory. It answers "already done" and never calls the ledger.', 'ok'); reply(g, k); return; }
          if (cfg.at === 'api') g.seen = id;
          net.send({ from: g, to: L, dur: 0.45, label: tag, onArrive: live(() => {
            if (cfg.at === 'ledger' && charges.some(c => c.id === id)) { stopped = 'the ledger'; log.add('The ledger already holds a charge for ' + id + '. It returns the first result and charges nothing.', 'ok'); }
            else { charges.push({ id: cfg.at === 'none' ? '' : id }); if (charges.length > 5) charges.shift(); mine++; total += 90; log.add('The ledger charges the fan $90' + (cfg.at === 'ledger' ? ' and stores ' + id + ' in the same transaction.' : '.'), mine > 1 ? 'bad' : 'ink'); }
            net.send({ from: L, to: g, dur: 0.4, color: 'ok', onArrive: live(() => reply(g, k)) });
          }) });
        }) });
        if (k === 1) net.send({ from: A, to: g, dur: 0.62, color: 'muted', r: 3.5, onArrive: live(() => log.add('The network delivered one packet twice. The transport layer dropped the copy. That check works inside one connection.', '')) });
      }
      attempt(1);
    }
    lab.canvas({
      height: 300,
      draw(ctx, w, h, t, dt) {
        const lx = w * 0.68, lw = w - 12 - lx, top = h * 0.1, mode = idAt.value;
        A.x = w * 0.1; A.y = h * 0.5; G[0].x = G[1].x = w * 0.43; G[0].y = h * 0.24; G[1].y = h * 0.72; L.x = lx; L.y = h * 0.5;
        net.update(dt);
        G.forEach((g, i) => { const used = i === 0 || swap.value; D.arrow(ctx, A.x + 21, A.y, g.x - 22, g.y, { dash: used ? null : [3, 5] }); D.arrow(ctx, g.x + 22, g.y, lx - 3, L.y, { dash: used ? null : [3, 5] }); });
        D.box(ctx, lx, top, lw, h * 0.8, { stroke: mode === 'ledger' ? 'accent2' : 'line', width: mode === 'ledger' ? 2 : 1.5 });
        D.text(ctx, 'ledger', lx + lw / 2, top + 16, { size: 12, weight: 600 });
        D.text(ctx, mode === 'ledger' ? 'checks IDs' : 'no ID check', lx + lw / 2, top + 33, { size: 10.5, color: mode === 'ledger' ? 'accent2' : 'muted' });
        charges.forEach((c, i) => D.text(ctx, '$90 ' + (c.id || '(no ID)'), lx + lw / 2, top + 58 + i * 19, { size: 10.5, color: 'ink' }));
        D.text(ctx, 'total $' + fmt(total), lx + lw / 2, top + h * 0.8 - 14, { size: 11, weight: 600, color: 'muted' });
        net.draw(ctx);
        D.node(ctx, A.x, A.y, 19, { label: 'app', size: 11, sub: 'phone' });
        G.forEach((g, i) => {
          D.node(ctx, g.x, g.y, 20, { label: String(i + 1), sub: g.name, ring: mode === 'api' ? 'accent2' : null, fill: 'panel' });
          if (mode === 'api') D.text(ctx, g.seen ? 'knows ' + g.seen : 'memory empty', g.x, g.y + 47, { size: 10.5, color: g.seen ? 'accent2' : 'muted' });
        });
      }
    });
    const bar = lab.controls();
    const idAt = bar.choice('Request ID checked', [{ value: 'none', label: 'Nowhere' }, { value: 'api', label: 'API memory' }, { value: 'ledger', label: 'Ledger' }], 'none');
    bar.button('Pay $90', pay, 'primary');
    const bar2 = lab.controls();
    const lose = bar2.toggle('Reply is lost on the way back', true);
    const swap = bar2.toggle('Retry lands on the other API server', false);
    bar2.button('Reset', () => { run++; busy = false; net.clear(); charges = []; total = 0; G.forEach(g => { g.seen = ''; }); log.clear(); tCharged.set('–'); tBy.set('–'); });
    const tiles = lab.tiles(), tCharged = tiles.tile('Fan charged for one ticket'), tBy = tiles.tile('Duplicate stopped by');
    const log = lab.log();
  }

  /* ---------- station 6: late but right (2D) ---------- */
  function simIntegrity(stage, lab) {
    const net = lab.packets(), NAMES = ['Ines', 'Tomas', 'Wen'], GAIN = [40, 25, 60];
    const P = { Ana: { x: 0, y: 0 }, Bo: { x: 0, y: 0 } }, LG = { x: 0, y: 0 };
    let mode = 'sale', refunds = 0;
    const sale = { run: 0, n: 0, busy: false, entries: [], status: { Ana: '', Bo: '' }, owners: [], cur: -1 };
    const rot = { day: 1, truth: [420, 265, 610], delta: [0, 0, 0], k: 0, checked: null, paid: 0, caught: 0 };
    function place(w, h) { P.Ana.x = P.Bo.x = w * 0.11; P.Ana.y = h * 0.3; P.Bo.y = h * 0.72; LG.x = w * 0.45 - Math.max(112, w * 0.3) / 2; LG.y = h * 0.5; }
    function paint() {
      tOwn.set(String(sale.owners.length), sale.owners.length > 1 ? 'bad' : sale.owners.length ? 'ok' : ''); tRef.set(String(refunds), refunds ? 'ok' : '');
      tPaid.set('$' + fmt(rot.paid), rot.paid ? 'bad' : 'ok'); tCaught.set(String(rot.caught), rot.caught ? 'ok' : '');
    }
    function setMode(v) { if (mode === v) return; mode = v; pick.set(v); sale.run++; sale.busy = false; net.clear(); }
    function buy() {
      setMode('sale'); if (sale.busy) return;
      sale.busy = true; const my = ++sale.run, chk = check.value, first = sale.n++ % 2 ? 'Bo' : 'Ana', second = first === 'Ana' ? 'Bo' : 'Ana';
      sale.entries = []; sale.owners = []; sale.status = { Ana: '', Bo: '' }; sale.cur = -1; paint();
      const live = fn => () => { if (my === sale.run) fn(); };
      [first, second].forEach((who, i) => net.send({ from: P[who], to: LG, dur: 0.4 + i * 0.3, label: 'buy', onArrive: live(() => {
        sale.entries.push(who + ' buys 14C'); sale.status[who] = 'received';
        log.add(who + ' presses Buy. The order lands in the log at offset ' + i + ' and ' + who + ' sees "order received" straight away.', 'ink');
      }) }));
      lab.after(1.6, live(() => { sale.cur = 0; sale.owners.push(first); sale.status[first] = 'confirmed'; log.add('The consumer reads offset 0. Seat 14C is free, so it goes to ' + first + '.', 'ok'); paint(); }));
      lab.after(2.8, live(() => {
        sale.cur = 1; sale.busy = false;
        if (chk) {
          sale.entries.push('refund ' + second + ' $85'); sale.status[second] = 'refunded'; refunds++;
          log.add('The consumer reads offset 1. Seat 14C already belongs to ' + first + ', so it appends a refund for ' + second + ' and sends an apology. ' + second + ' was wrongly told "received" for about a second. The final state is correct.', 'ok');
          lab.done('compensate');
        } else {
          sale.owners.push(second); sale.status[second] = 'confirmed';
          log.add('The consumer reads offset 1 and confirms it without checking. One seat now has two owners and $170 has been taken for it. Nothing will notice.', 'bad');
          lab.done('oversell');
        }
        paint();
      }));
    }
    function corrupt() {
      setMode('rot'); const i = rot.k++ % 3; rot.delta[i] = 300; rot.checked = null;
      log.add('A bad deploy adds $300 to the row for ' + NAMES[i] + ' in the payout view. No error is raised and every checksum still passes.', 'warn');
    }
    function nextDay() {
      setMode('rot'); rot.day++; rot.truth = rot.truth.map((v, i) => v + GAIN[i]); rot.checked = null;
      if (audit.value) {
        const bad = rot.delta.map((d, i) => d ? i : -1).filter(i => i >= 0);
        rot.checked = rot.delta.map(d => (d ? 'fixed' : 'ok')); rot.delta = [0, 0, 0]; rot.caught += bad.length;
        if (bad.length) { log.add('Night ' + rot.day + ': the audit recomputes every balance from the sales log. ' + bad.map(i => NAMES[i]).join(' and ') + ' did not match. The view is rewritten from the log.', 'ok'); lab.done('audit'); }
        else log.add('Night ' + rot.day + ': the audit recomputes every balance from the sales log. All 3 rows match.', '');
      }
      if (rot.day % 3 === 0) {
        const extra = rot.delta.reduce((a, b) => a + b, 0);
        if (extra) { rot.paid += extra; log.add('Day ' + rot.day + ' is payout day. The bank transfer uses the view, so $' + extra + ' that nobody earned has left the company. The view was repairable. The transfer is not.', 'bad'); if (!audit.value) lab.done('silent'); }
        else log.add('Day ' + rot.day + ' is payout day. Every promoter is paid exactly what the sales log says.', 'ok');
        rot.truth = [0, 0, 0]; rot.delta = [0, 0, 0];
      }
      paint();
    }
    function drawSale(ctx, w, h) {
      const lw = Math.max(112, w * 0.3), lx = w * 0.45, cx = w * 0.85, bw = Math.min(118, w * 0.29), chk = check.value;
      D.arrow(ctx, P.Ana.x + 21, P.Ana.y, lx - lw / 2 - 3, h * 0.5 - 8); D.arrow(ctx, P.Bo.x + 21, P.Bo.y, lx - lw / 2 - 3, h * 0.5 + 8);
      D.arrow(ctx, lx + lw / 2 + 3, h * 0.5, cx - 18, h * 0.27 + 14); D.arrow(ctx, cx, h * 0.27 + 36, cx, h * 0.62 - 4);
      D.text(ctx, 'partition for seat 14C', lx, h * 0.5 - 60, { size: 10.5, color: 'muted' });
      for (let i = 0; i < 3; i++) {
        const e = sale.entries[i], y = h * 0.5 - 43 + i * 30;
        D.box(ctx, lx - lw / 2, y, lw, 26, { fill: e ? 'panel' : 'bg', stroke: i === sale.cur ? 'accent' : e ? 'muted' : 'line', dash: e ? null : [3, 4], width: i === sale.cur ? 2 : 1.5, label: e || null, size: 10.5 });
      }
      net.draw(ctx);
      ['Ana', 'Bo'].forEach(who => { const st = sale.status[who]; D.node(ctx, P[who].x, P[who].y, 20, { label: who, size: 11, sub: st || 'browsing', stroke: st === 'refunded' ? 'warn' : st === 'confirmed' ? 'ok' : 'ink' }); });
      D.node(ctx, cx, h * 0.27, 18, { label: 'C', fill: 'accent', ink: 'accent-ink', stroke: 'accent', sub: chk ? 'checks rule' : 'no check' });
      D.box(ctx, cx - bw / 2, h * 0.62, bw, 52, { label: 'seat 14C', sub: sale.owners.length ? 'sold: ' + sale.owners.join(' + ') : 'for sale', stroke: sale.owners.length > 1 ? 'bad' : sale.owners.length ? 'ok' : 'line', width: 2, subInk: sale.owners.length > 1 ? 'bad' : 'muted' });
    }
    function drawRot(ctx, w, h) {
      const left = 3 - (rot.day % 3), c2 = w * 0.58, c3 = w - 20;
      D.text(ctx, 'day ' + rot.day, 14, 20, { align: 'left', size: 13, weight: 600 });
      D.text(ctx, left === 3 ? 'payout was today' : 'payout in ' + left + (left === 1 ? ' day' : ' days'), w - 14, 20, { align: 'right', size: 11, color: left === 1 ? 'warn' : 'muted' });
      D.text(ctx, 'promoter', 20, 52, { align: 'left', size: 10.5, color: 'muted' }); D.text(ctx, 'payout view', c2, 52, { align: 'right', size: 10.5, color: 'muted' }); D.text(ctx, 'from the log', c3, 52, { align: 'right', size: 10.5, color: 'muted' });
      NAMES.forEach((nm, i) => {
        const y = 68 + i * 40, ck = rot.checked && rot.checked[i];
        D.box(ctx, 10, y, w - 20, 32, { stroke: ck === 'fixed' ? 'ok' : 'line' });
        D.text(ctx, nm, 20, y + 17, { align: 'left', size: 12, weight: 600 });
        D.text(ctx, '$' + fmt(rot.truth[i] + rot.delta[i]), c2, y + 17, { align: 'right', size: 13, weight: 600 });
        D.text(ctx, ck === 'fixed' ? 'repaired' : ck ? '$' + fmt(rot.truth[i]) + ' ✓' : 'not checked', c3, y + 17, { align: 'right', size: 11, color: ck ? 'ok' : 'muted' });
      });
      D.wrap(ctx, 'The payout view is derived from the sales log. A wrong number in it looks exactly like a right one until something recomputes it and compares.', 14, 200, w - 28, 16, { size: 11, color: 'muted' });
    }
    lab.canvas({ height: 290, draw(ctx, w, h, t, dt) { place(w, h); net.update(dt); if (mode === 'sale') drawSale(ctx, w, h); else drawRot(ctx, w, h); } });
    const head = lab.controls();
    const pick = head.choice('', [{ value: 'sale', label: 'Double sale' }, { value: 'rot', label: 'Silent corruption' }], 'sale', v => { mode = ''; setMode(v); });
    const bar = lab.controls();
    bar.button('Both press Buy', buy, 'primary');
    const check = bar.toggle('Check in the consumer', false);
    const bar2 = lab.controls();
    bar2.button('Corrupt a balance', corrupt, 'danger'); bar2.button('Next day', nextDay);
    const audit = bar2.toggle('Nightly audit', false);
    const tiles = lab.tiles(), tOwn = tiles.tile('Owners of seat 14C'), tRef = tiles.tile('Refunds sent'), tPaid = tiles.tile('Paid out in error'), tCaught = tiles.tile('Caught by audit');
    const log = lab.log();
    place(600, 290); paint();
  }

  /* ---------- station 7: the person behind the row (2D) ---------- */
  function simPeople(stage, lab) {
    const FIELDS = [{ id: 'email', name: 'email', need: true }, { id: 'area', name: 'gate', need: true }, { id: 'slot', name: 'time slot', need: true }, { id: 'phone', name: 'phone number' },
      { id: 'home', name: 'home address' }, { id: 'gps', name: 'GPS trail' }, { id: 'search', name: 'search history' }, { id: 'idphoto', name: 'ID photo' }];
    const MONTHS = { m1: 1, y1: 12, all: 60 };
    let shown = {};
    const state = () => {
      const got = FIELDS.filter(f => f.t.value), has = {}; got.forEach(f => { has[f.id] = 1; });
      return { got, has, extra: got.filter(f => !f.need), works: FIELDS.every(f => !f.need || f.t.value), months: MONTHS[keep.value], people: MONTHS[keep.value] * 20000 };
    };
    function paint() {
      const st = state();
      tWorks.set(st.works ? 'works' : 'broken', st.works ? 'ok' : 'bad'); tPeople.set(st.people >= 1e6 ? st.people / 1e6 + ' million' : fmt(st.people), st.months > 1 ? 'warn' : 'ok'); tExtra.set(String(st.extra.length), st.extra.length ? 'warn' : 'ok');
      if (!st.works) lab.done('broke');
    }
    function changed() {
      shown = {}; const st = state(), miss = FIELDS.filter(f => f.need && !f.t.value).map(f => f.name);
      note.set(st.works ? 'Timed entry needs an email, a gate and a time slot. You collect ' + st.got.length + ' fields and keep ' + (st.months === 60 ? 'every row since launch' : st.months === 12 ? 'a year of rows' : 'the last 30 days') + '.'
        : 'Without ' + miss.join(' and ') + ' a fan cannot be told where and when to enter. <b>The feature does not work.</b> Collecting less has a floor.');
      paint();
    }
    function begin(title, ids) { const st = state(); shown = {}; ids.forEach(id => { if (st.has[id]) shown[id] = 1; }); log.clear(); log.add(title, 'ink'); return st; }
    function breach() {
      const st = begin('Breach. A copy of the entry table is posted online.', FIELDS.map(f => f.id)), h = st.has;
      if (!st.got.length) { log.add('The table holds no fields. There is nothing to leak, and no feature either.', ''); return; }
      log.add('It holds ' + fmt(st.people) + ' people with ' + st.got.length + (st.got.length === 1 ? ' field' : ' fields') + ' each. The feature needed 3.', st.extra.length ? 'bad' : 'ink');
      if (h.home && h.slot) log.add('Home address plus time slot: the file lists when each person will be out, and where they live.', 'bad');
      else if (h.home) log.add('Home addresses: anyone who downloads the file can find each person at their door.', 'bad');
      if (h.gps) log.add('GPS trails: daily routines, including where each person sleeps and works.', 'bad');
      if (h.idphoto) log.add('ID photos: enough to open accounts in another person\u2019s name. A leaked password can be changed. A face and a birth date cannot.', 'bad');
      if (h.phone) log.add('Phone numbers: targets for scam calls and account takeover attempts.', 'bad');
      if (h.search) log.add('Search history: what each person wanted, and what they could afford.', 'bad');
      if (st.months > 1) log.add(fmt(st.people - 20000) + ' of these people went to their show more than a month ago. The feature had no further use for their rows.', 'warn');
      if (!st.extra.length && st.works) log.add('The file holds an email, a gate and a time for each fan. Those people still have to be told. This is as small as the feature allows.', 'ok');
      if (st.got.length === FIELDS.length && st.months === 60) lab.done('hoard');
      if (!st.extra.length && st.works && st.months === 1) lab.done('minimal');
    }
    function insider() {
      const st = begin('Misuse. A support agent opens the row of someone they know personally.', ['home', 'gps', 'phone', 'search', 'idphoto']), h = st.has;
      if (h.home) log.add('The row shows where that person lives now.', 'bad');
      if (h.gps) log.add('The row shows where that person has been on each day this month.', 'bad');
      if (h.phone) log.add('The row shows their current phone number.', 'bad');
      if (h.search) log.add('The row shows what they have been looking for.', 'bad');
      if (h.idphoto) log.add('The row shows their identity document.', 'bad');
      if (!Object.keys(shown).length) log.add('The row shows an email address, a gate and a time. There is little here to misuse.', 'ok');
      else log.add('An access log can record this lookup afterwards. It cannot undo it, and the person was never asked.', '');
    }
    function predict() {
      const st = begin('Prediction. The ads team trains a model on the table to guess what fans will buy.', ['search', 'gps']), h = st.has;
      if (h.search || h.gps) {
        log.add('From ' + (h.search ? 'search history' : 'location trails') + ' the model labels ' + fmt(st.people * 0.03) + ' people as "probably expecting a child".', 'bad');
        log.add('Some labels are right and some are wrong. None of these people told you this. The label is a new fact about them, created and stored by your system, and it will be replicated into every view that reads this table.', 'warn');
      } else log.add('With no search history and no location trail the model has an email, a gate and a time. It predicts nothing useful and creates nothing new to protect.', 'ok');
    }
    lab.canvas({
      height: 292,
      draw(ctx, w, h) {
        const th = lab.theme(), mg = 12, gap = 8, cw = (w - 2 * mg - gap) / 2, st = state();
        D.text(ctx, 'one row in the entry table', mg, 15, { align: 'left', size: 11, color: 'muted' });
        FIELDS.forEach((f, i) => {
          const col = i % 2, x = mg + col * (cw + gap), y = 28 + ((i - col) / 2) * 46, on = f.t.value, hit = on && shown[f.id];
          D.box(ctx, x, y, cw, 38, { fill: on ? 'panel' : 'bg', dash: on ? null : [4, 4], stroke: hit ? 'bad' : !on ? 'line' : f.need ? 'accent' : 'warn', width: hit ? 2.5 : 1.5, ink: on ? 'ink' : 'muted',
            label: f.name, sub: !on ? 'not collected' : hit ? (f.need ? 'exposed' : 'exposed, not needed') : f.need ? 'needed' : 'not needed', subInk: hit ? 'bad' : 'muted' });
        });
        D.text(ctx, 'stored: ' + st.months + (st.months === 1 ? ' month, ' : ' months, ') + fmt(st.people) + ' people', mg, 226, { align: 'left', size: 11, color: 'muted' });
        const cell = (w - 2 * mg) / 60;
        for (let i = 0; i < 60; i++) { ctx.fillStyle = i >= st.months ? th.panel2 : i === 0 ? th.accent : th.warn; ctx.fillRect(mg + i * cell, 238, Math.max(cell - 1, 1), 14); }
        D.text(ctx, 'this month', mg, 268, { align: 'left', size: 10.5, color: 'muted' }); D.text(ctx, '5 years ago', w - mg, 268, { align: 'right', size: 10.5, color: 'muted' });
      }
    });
    const bar = lab.controls();
    FIELDS.forEach(f => { f.t = bar.toggle(f.name, true, changed); });
    const bar2 = lab.controls();
    const keep = bar2.choice('Keep rows for', [{ value: 'm1', label: '30 days' }, { value: 'y1', label: '1 year' }, { value: 'all', label: 'Forever' }], 'all', changed);
    const bar3 = lab.controls();
    bar3.button('Breach', breach, 'danger'); bar3.button('Curious employee', insider); bar3.button('Ad model', predict);
    const tiles = lab.tiles(), tWorks = tiles.tile('Timed entry'), tPeople = tiles.tile('People in the table'), tExtra = tiles.tile('Fields beyond need');
    const note = lab.note('');
    const log = lab.log();
    changed();
  }

  /* ---------- challenge: design review ---------- */
  const COST = { fresh: { dual: 1, stream: 2, nightly: 1 }, dedup: { none: 0, gateway: 1, ledger: 1 }, unique: { appcheck: 0, partition: 1, lock: 2 }, audit: { none: 0, checksum: 1, recompute: 1 }, history: { day: 0, snap: 1, full: 1 }, pii: { raw: 0, ref: 1 } };
  const EVENT = { storm: 'retry storm', outage: 'consumer outage', race: 'race', deploy: 'bad deploy', schema: 'new view', breach: 'breach', erase: 'erasure' };
  const LEVELS = {
    checkout: {
      title: 'Ticket checkout', key: 'seat', free: 'this seat is free', dupe: 'seats were sold to two fans', sorry: 'and refunded',
      brief: 'Orders, payments and show search during the Lanterns tour on-sale. Money and seats must be right. Search may run seconds behind, and a fan who loses a race for a seat can be refunded. This week: a retry storm, a consumer outage, 300 seats that each get two Buy requests within 50 ms, a bad deploy, and a new search index with a city filter.',
      events: [['Mon', 'storm'], ['Tue', 'outage'], ['Wed', 'race'], ['Thu', 'deploy'], ['Fri', 'schema']],
      reqs: [['No fan is charged twice', m => m.double === 0, true], ['No seat is sold to two fans', m => m.dupes === 0, true], ['No record lost, no permanent disagreement between stores', m => m.lost === 0 && m.disagree === 0, true],
        ['Search is never more than 4 hours behind', m => m.staleH <= 4], ['Checkout is blocked for under 10 minutes', m => m.down < 10], ['Any view can be rebuilt in 4 hours or less', m => m.rebuildH <= 4]]
    },
    reports: {
      title: 'Promoter reports', key: 'report', free: '', dupe: '', sorry: '', deep: true, staleOk: true,
      deepMsg: 'The new report needs every sale since launch, and that history was not kept. It cannot be built.',
      brief: 'Sales reports that promoters read every morning, built and run by a team of three. A report may be a day old. It may not stay wrong. No payments and no uniqueness rule pass through this system. This week: a consumer outage, a bad deploy, a new report over every sale since launch, and a breach.',
      events: [['Tue', 'outage'], ['Thu', 'deploy'], ['Fri', 'schema'], ['Sat', 'breach']],
      reqs: [['No sale is lost and no report stays wrong for good', m => m.lost === 0 && m.disagree === 0, true], ['The all-time report can be built on Friday', m => !m.noHistory && isFinite(m.rebuildH), true],
        ['At most 3 moving parts beyond the database', m => m.cost <= 3], ['A corrupted report is corrected within 30 hours', m => m.corruptH <= 30], ['A breach exposes no names or contact details', m => m.exposed === 0]]
    },
    members: {
      title: 'Fan club and erasure', key: 'email address', free: 'this email is unused', dupe: 'email addresses ended up with two accounts', sorry: 'and no fee was taken', deep: true,
      deepMsg: 'A statement for a past month needs the events of that month, and that history was not kept. Support cannot produce it.',
      brief: 'Paid fan club memberships: sign-up, a yearly fee and monthly statements. One account per email address. A member can ask for a statement from any past month, and can ask to be deleted from every store. This week: a retry storm, 300 pairs of sign-ups racing for the same email address, a bad deploy, a new statements view, a breach, and 300 deletion requests.',
      events: [['Mon', 'storm'], ['Wed', 'race'], ['Thu', 'deploy'], ['Fri', 'schema'], ['Sat', 'breach'], ['Sun', 'erase']],
      reqs: [['No fan is charged twice', m => m.double === 0, true], ['One account per email address', m => m.dupes === 0, true], ['Deletion requests are honored in every store', m => m.erasure, true], ['No record lost, no permanent disagreement between stores', m => m.lost === 0 && m.disagree === 0, true],
        ['A statement for any past month can be produced', m => !m.noHistory], ['A breach exposes no names or contact details', m => m.exposed === 0], ['A corrupted view is repaired within 30 hours', m => m.corruptH <= 30]]
    }
  };
  /* Pure model: design + level -> metrics and incident notes. No randomness. */
  function simulate(cfg, lv) {
    const m = { double: 0, dupes: 0, disagree: 0, lost: 0, staleH: 0, corruptH: 0, rebuildH: 0, down: 0, exposed: 0, people: 0, erasure: true, noHistory: false, cost: 0 }, story = [];
    const say = (day, kind, text, tone) => story.push({ day, kind, text, tone });
    Object.keys(COST).forEach(k => { m.cost += COST[k][cfg[k]] || 0; });
    const stream = cfg.fresh === 'stream', nightly = cfg.fresh === 'nightly', dual = cfg.fresh === 'dual';
    const noSource = cfg.sor === 'multi' || (cfg.sor === 'log' && cfg.history === 'day');
    const replayH = noSource ? Infinity : cfg.history === 'full' ? 9 : cfg.history === 'snap' ? 1.5 : 4;
    const how = cfg.history === 'full' ? 'replaying every event since launch' : cfg.history === 'snap' ? 'loading the snapshot and replaying 7 days of log' : 'taking a fresh dump of the database, which slows it while the dump runs';
    const heals = !noSource && (nightly || cfg.audit === 'recompute');   // something recomputes each view from the source every night
    if (cfg.sor === 'multi') { m.disagree += 85; say('', '', 'No store is named as the system of record. 85 rows end the week with different values in different stores, and nothing says which copy is right.', 'bad'); }
    if (cfg.sor === 'log' && cfg.history === 'day') { m.lost += 31000; say('', '', 'The log is the system of record and it is deleted after 24 hours. 31,000 older records now exist only in derived views, which cannot be checked or rebuilt.', 'bad'); }
    if (cfg.sor === 'log' && dual) say('', '', 'You named the log as the system of record, but the app still writes each store directly. The stores never read the log, so it decides nothing.', 'warn');
    if (dual) {
      if (heals) { m.staleH = Math.max(m.staleH, 24); say('', '', 'App writes reach the stores in different orders. About 60 rows a day disagree until the nightly recompute repairs them.', 'warn'); }
      else { m.disagree += 60; say('', '', 'Concurrent app writes reached the database and the views in different orders. 60 rows disagree and no process will ever notice.', 'bad'); }
    } else if (nightly) { m.staleH = Math.max(m.staleH, 24); say('', '', 'Views are rebuilt once a night, so readers see data up to 24 hours old.', lv.staleOk ? 'ok' : 'warn'); }
    else if (cfg.sor !== 'multi') say('', '', 'Every view consumes one ordered log and runs a few seconds behind.', 'ok');
    lv.events.forEach(ev => {
      const day = ev[0], kind = ev[1], put = (text, tone) => say(day, kind, text, tone);
      if (kind === 'storm') {
        if (cfg.dedup === 'none') { m.double += 1200; put('1,200 requests timed out and were sent again. Each retry looked like a new payment, so 1,200 people were charged twice. The network deduplicated its own packets throughout.', 'bad'); }
        else if (cfg.dedup === 'gateway') { m.double += 310; put('API servers kept request IDs in memory. 310 retries reached a server that had restarted or had never seen the first attempt, and went through to the ledger as new charges.', 'bad'); }
        else put('The ledger stores each request ID in the same transaction as the charge. All 1,200 retries were recognized and answered with the original result.', 'ok');
      } else if (kind === 'outage') {
        if (cfg.unique === 'lock') { m.down += 180; put('Atomic commit needs every store to vote. One store was down, so nothing could commit for 3 hours.', 'bad'); }
        if (stream) { m.staleH = Math.max(m.staleH, 3); put('The view fell 3 hours behind. Then its consumer resumed from its saved log offset and caught up. Nothing was missed.', 'ok'); }
        else if (nightly) put('The view is rebuilt from scratch every night. An afternoon outage of its feed changed nothing.', 'ok');
        else if (heals) { m.staleH = Math.max(m.staleH, 24); put('The app\u2019s writes to that store failed for 3 hours while its database writes succeeded. 5,400 changes were missing until the nightly recompute put them back.', 'warn'); }
        else { m.disagree += 5400; put('The app\u2019s writes to that store failed for 3 hours while its database writes succeeded. The app logged the errors and moved on. 5,400 changes never arrived.', 'bad'); }
      } else if (kind === 'race') {
        if (cfg.unique === 'appcheck') { const n = cfg.sor === 'log' ? 96 : 41; m.dupes += n; put('Two app servers each read "' + lv.free + '", then each wrote. ' + n + ' ' + lv.dupe + '.' + (cfg.sor === 'log' ? ' The check read a view that runs behind the log, which widened the gap.' : ''), 'bad'); }
        else if (cfg.unique === 'partition') put('Every request for one ' + lv.key + ' went through the same log partition and was decided in log order. The 300 losers were told within a second ' + lv.sorry + '.', 'ok');
        else put('Atomic commit across every store allowed one winner per ' + lv.key + '. It is correct, and every request now waits for the slowest store.', 'warn');
      } else if (kind === 'deploy') {
        if (heals) {
          m.corruptH = 16 + replayH; m.rebuildH = Math.max(m.rebuildH, replayH);
          put((nightly ? 'The next nightly rebuild replaced the damaged view by ' : 'The nightly audit recomputed the view from the system of record, found 9,000 rows that did not match, and rebuilt it by ') + how + ' (' + replayH + ' h). Wrong data was live for ' + (16 + replayH) + ' hours in total.', 'ok');
        } else {
          m.disagree += 9000; m.corruptH = Infinity;
          put(cfg.audit === 'recompute' ? 'The audit found 9,000 mismatched rows. With no trustworthy source to rebuild from, nobody could say which values were right.'
            : nightly ? 'The nightly rebuild had no trustworthy source to read. 9,000 wrong rows stayed.'
            : cfg.audit === 'checksum' ? 'Every checksum passed, because the files hold exactly the bytes the buggy code wrote. 9,000 wrong rows stayed after the rollback. Checksums catch damaged storage, and nothing was damaged.'
            : 'Nothing compares the view with its source. 9,000 wrong rows stayed after the rollback, waiting for a customer to complain.', 'bad');
        }
      } else if (kind === 'schema') {
        if (lv.deep && cfg.history !== 'full') { m.noHistory = true; put(lv.deepMsg, 'bad'); }
        else if (dual) {
          m.rebuildH = Math.max(m.rebuildH, 6); if (!heals) m.disagree += 120;
          put('There is no replay path, so someone wrote a one-off backfill script (6 h). It raced with live app writes and left 120 rows stale ' + (heals ? 'until the nightly recompute.' : 'for good.'), heals ? 'warn' : 'bad');
        } else if (noSource) { m.rebuildH = Infinity; put('The new view has to be built from history, and there is no trustworthy history to read.', 'bad'); }
        else { m.rebuildH = Math.max(m.rebuildH, replayH); put(stream ? 'The new view was built beside the old one by ' + how + ' (' + replayH + ' h). Readers moved over in steps and the old view was retired. No downtime.' : 'The next nightly run produced the new view by ' + how + ' (' + replayH + ' h).', 'ok'); }
      } else if (kind === 'breach') {
        if (cfg.pii === 'raw') { m.exposed = 5; m.people = cfg.history === 'full' ? 1200000 : 310000; put('Every event carried the full profile. The attacker has names, emails, phone numbers, home addresses and birth dates of ' + fmt(m.people) + ' people' + (cfg.history === 'full' ? ', including everyone who left years ago.' : '.'), 'bad'); }
        else put('Events carried fan IDs only. The attacker has purchase patterns without names or contact details. Patterns can still point at a person, so this is a smaller breach and still a breach.', 'ok');
      } else if (kind === 'erase') {
        if (cfg.pii === 'ref') put('Deleting 300 rows from the profile table was enough. The events that remain carry IDs that no longer lead to a person.', 'ok');
        else if (cfg.history === 'full') { m.erasure = false; put('The profiles are written into four years of immutable events and into every view built from them. Removing them means rewriting history, and nobody did.', 'bad'); }
        else if (dual) { m.erasure = false; put('Each store holds its own copy of the profile, deleted by separate code. One store was missed, and nothing compares them.', 'bad'); }
        else put(stream ? 'A deletion marker went through the log and every view applied it. The old values disappear as the short history expires. This works only because you keep so little history.' : 'The next nightly rebuild left the 300 people out, and the short history expired on its own.', 'warn');
      }
    });
    return { m, story };
  }
  function stars(m, lv) { let hard = 0, soft = 0; lv.reqs.forEach(q => { if (!q[1](m)) q[2] ? hard++ : soft++; }); return hard ? 0 : soft === 0 ? 3 : soft === 1 ? 2 : 1; }
  function simBoss(stage, lab) {
    const IDLE = '<p class="note">Choose a design, then run the week.</p>', DAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'], RANK = { ok: 1, warn: 2, bad: 3 };
    let lvId = 'checkout', playing = false, played = {}, runId = 0;
    const head = lab.controls();
    const pick = head.choice('', Object.keys(LEVELS).map(k => ({ value: k, label: LEVELS[k].title })), lvId, v => { lvId = v; played = {}; runId++; playing = false; log.clear(); paintBrief(); out.body.innerHTML = IDLE; });
    const brief = lab.panel('The brief', '');
    function paintBrief() { const lv = LEVELS[lvId]; brief.body.innerHTML = '<p style="margin:0 0 8px">' + lv.brief + '</p><ul class="reqs">' + lv.reqs.map(q => '<li>' + q[0] + (q[2] ? ' <small>must have</small>' : '') + '</li>').join('') + '</ul>'; }
    const form = lab.el('div', { class: 'grid2' }); stage.append(form);
    const c = {};
    const field = (key, label, opts, value) => { const f = lab.el('div', { class: 'field' }, lab.el('span', { text: label })); form.append(f); c[key] = lab.controls(f).choice('', opts, value, parts); };
    const read = () => { const cfg = {}; Object.keys(c).forEach(k => { cfg[k] = c[k].value; }); return cfg; };
    function parts() { let n = 0; const cfg = read(); Object.keys(COST).forEach(k => { n += COST[k][cfg[k]] || 0; }); count.set('Moving parts in this design: <b>' + n + '</b>. A stream pipeline or atomic commit counts 2. Dual-write code, a nightly job, each safeguard, kept history and a separate profile table count 1 each.'); }
    field('sor', 'System of record', [{ value: 'db', label: 'Database' }, { value: 'log', label: 'Event log' }, { value: 'multi', label: 'None named' }], 'db');
    field('fresh', 'Views kept fresh by', [{ value: 'dual', label: 'App writes each' }, { value: 'stream', label: 'One ordered log' }, { value: 'nightly', label: 'Nightly rebuild' }], 'dual');
    field('dedup', 'Duplicate requests stopped', [{ value: 'none', label: 'Nowhere' }, { value: 'gateway', label: 'API memory' }, { value: 'ledger', label: 'With the charge' }], 'none');
    field('unique', 'Uniqueness rule', [{ value: 'appcheck', label: 'Read, then write' }, { value: 'partition', label: 'One log partition' }, { value: 'lock', label: 'Atomic commit' }], 'appcheck');
    field('audit', 'Audit', [{ value: 'none', label: 'None' }, { value: 'checksum', label: 'Checksums' }, { value: 'recompute', label: 'Recompute nightly' }], 'none');
    field('history', 'History kept', [{ value: 'day', label: '24 hours' }, { value: 'snap', label: 'Snapshot + 7 days' }, { value: 'full', label: 'Everything' }], 'day');
    field('pii', 'Personal data in events', [{ value: 'raw', label: 'Full profile' }, { value: 'ref', label: 'Fan ID only' }], 'raw');
    const count = lab.note('');
    lab.canvas({
      height: 92,
      draw(ctx, w) {
        const lv = LEVELS[lvId], x0 = 30, x1 = w - 30, y = 48, th = lab.theme();
        ctx.strokeStyle = th.line; ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(x0, y); ctx.lineTo(x1, y); ctx.stroke();
        DAYS.forEach((d, i) => {
          const x = x0 + (x1 - x0) * i / 6, ev = lv.events.find(e => e[0] === d), tone = played[d];
          D.text(ctx, d, x, y + 28, { size: 10.5, color: 'muted' });
          if (!ev) { ctx.beginPath(); ctx.arc(x, y, 3, 0, 7); ctx.fillStyle = th.line; ctx.fill(); return; }
          ctx.beginPath(); ctx.arc(x, y, 8, 0, 7); ctx.fillStyle = tone ? th[tone] : th.panel; ctx.fill(); ctx.strokeStyle = tone ? th[tone] : th.muted; ctx.stroke();
          D.text(ctx, ev[1], x, y - 22, { size: 10.5, color: tone || 'muted' });
        });
      }
    });
    const run = lab.controls();
    run.button('Run the week', () => {
      if (playing) return;
      playing = true; played = {}; log.clear(); const my = ++runId, lv = LEVELS[lvId], result = simulate(read(), lv);
      out.body.innerHTML = '<p class="note">Running…</p>';
      result.story.forEach((ev, i) => lab.after(0.3 + i * 0.7, () => {
        if (my !== runId) return;
        log.add((ev.day ? ev.day + ' · ' + EVENT[ev.kind] : 'design') + '  ' + ev.text, ev.tone);
        if (ev.day && (RANK[ev.tone] || 0) >= (RANK[played[ev.day]] || 0)) played[ev.day] = ev.tone;
      }));
      lab.after(0.6 + result.story.length * 0.7, () => {
        if (my !== runId) return;
        playing = false; const m = result.m, n = stars(m, lv), h = v => (isFinite(v) ? v + ' h' : 'never');
        const rows = lv.reqs.map(q => '<li class="' + (q[1](m) ? 'pass' : 'fail') + '">' + q[0] + (q[2] ? ' <small>must have</small>' : '') + '</li>').join('');
        out.body.innerHTML = '<ul class="reqs">' + rows + '</ul><p class="note" style="margin-top:10px">Double charges <b>' + fmt(m.double) + '</b> · uniqueness violations <b>' + m.dupes + '</b> · permanent disagreements <b>' + fmt(m.disagree) + '</b> · records lost <b>' + fmt(m.lost) + '</b> · longest lag <b>' + m.staleH + ' h</b> · wrong data live <b>' + h(m.corruptH) + '</b> · slowest rebuild <b>' + h(m.rebuildH) + '</b> · writes blocked <b>' + m.down + ' min</b> · identifying fields exposed <b>' + m.exposed + '</b> · moving parts <b>' + m.cost + '</b></p>'
          + '<p style="margin:10px 0 0"><b>' + (n === 3 ? 'The design passes review. Three stars.' : n ? 'The must-haves held. ' + n + (n > 1 ? ' stars.' : ' star.') + ' Read the incident notes and tighten the design.' : 'A must-have failed. Read the incident notes above, change the design, and run the week again.') + '</b></p>';
        lab.score(n, '', lvId);
      });
    }, 'primary');
    const log = lab.log({ max: 14 });
    const out = lab.panel('Review outcome', IDLE);
    paintBrief(); parts(); pick.set(lvId);
  }
  Lab._ch12simulate = simulate; Lab._ch12levels = LEVELS; Lab._ch12stars = stars;

  Lab.chapter({
    id: 'ch12',
    stations: [
      {
        id: 'derived', title: 'One source, many views',
        body: `<p>Stagelark now runs a database, a search index, a page cache and a warehouse for reports. One of them is the <span class="term">system of record</span>: every change is written there first. The rest hold <span class="term">derived data</span>, reshaped copies you could delete and compute again.</p>`,
        more: `<p>The link between them is a log. The database emits each change as an ordered entry. Each view reads the entries and applies them at its own pace, so a view can run late, or be wiped, and still be rebuilt by replaying from offset 0.</p>
<p>The cost: you store the data several times, each view runs a little behind, and the log has to be retained and looked after.</p>`,
        tasks: [
          { id: 'flow', text: 'List shows until all three views have applied three entries', cue: ['List a show', 'List five'],
            predict: { q: 'A promoter lists a new show and the database stores it. A search index, a page cache and a reporting warehouse all read the database\u2019s change log. When do they have the show?', options: ['At the same instant as the database', 'Each a little later, at its own pace', 'Only after the next nightly rebuild'], answer: 1, why: 'Each view reads the log on its own and applies entries when it gets to them. For a moment the views are behind the database, and behind each other.' },
            hint: 'Press <b>List a show</b> three times, or <b>List five</b> once, and wait for the slabs to land on all three towers.' },
          { id: 'rebuild', text: 'Wipe a view, then rebuild it from the log', cue: ['canvas', 'List five'],
            predict: { q: 'A search index is wiped. The change log it was built from still holds 6 entries. The index is rebuilt. How many entries does it read?', options: ['All 6, starting again from offset 0', 'None. It copies the page cache.', 'Only entries written after the wipe'], answer: 0, why: 'A wiped view has no state and no saved position. It starts at offset 0 and applies every entry in order, which is why the log must be kept.' },
            hint: 'Press <b>List five</b> so the log has entries. Click a tower in the back row to wipe it, then click the same tower again.' },
          { id: 'missed', text: 'Wipe a view, list two more shows, then rebuild it', cue: ['canvas', 'List a show', 'Rebuild wiped views'],
            predict: { q: 'A page cache is wiped. While it is empty, two new shows are written to the database. Then the cache is rebuilt from the log. Does it hold those two shows?', options: ['No. It was down when they were written.', 'Only if someone sends them again by hand', 'Yes. They are log entries like all the others.'], answer: 2, why: 'The view never had to be up when a change happened. The log holds every change, so a full replay includes the ones written during the gap.' },
            hint: 'Click a tower to wipe it. Press <b>List a show</b> twice. Then click the tower again, or press <b>Rebuild wiped views</b>.' }
        ],
        check: { q: 'A bug in the indexing code wrote wrong ticket prices into the search index for a day. The database is correct. What is the repair?', options: ['Copy the prices from the index back into the database so the two match', 'Fix the code, then rebuild the index by replaying the log', 'There is no repair. The index is wrong for good.'], answer: 1, why: 'The index is derived. Throw away the damaged copy and compute it again from the system of record. Copying from the index would spread the error into the one store that was right.' },
        takeaway: 'One store is the truth. Every other store is a view that you can delete and rebuild from the log.',
        sim: simDerived
      },
      {
        id: 'order', title: 'Two writers, two stores',
        body: `<p>The obvious way to keep the search index in step with the database is to have the app write to both. That is <span class="term">dual writes</span>. When two writers change the same ticket price at once, nothing fixes the order in which their writes land in each store.</p>`,
        more: `<p>A promoter sets a ticket to $65 while a discount job sets it to $49. Each sends one message per store, four in all, on separate connections. The database can apply 65 then 49 while the index applies 49 then 65. Both report success, they disagree, and no later event repairs it.</p>
<p>The fix is to decide the order once. Both writers append to one log, and each store applies it from top to bottom. A store may be behind for a moment. Every store still passes through the same sequence. When the database's own change log is the feed, this is <span class="term">change data capture</span>.</p>
<p>The cost: a writer no longer sees its change in every store the instant it writes.</p>`,
        tasks: [
          { id: 'diverge', text: 'With dual writes, deliver the four messages so the stores disagree', cue: ['Both writers send', 'Deliver next'],
            predict: { q: 'A promoter sets a ticket price to $65 while a discount job sets it to $49. Each writes straight to the database and to the search index. All four writes succeed. Can the two stores end up with different prices?', options: ['No. Every write arrived, so they must match.', 'Yes. Each store can apply the two writes in a different order.', 'Only if a store crashes halfway'], answer: 1, why: 'Four messages travel on separate connections. The database can see $65 then $49 while the index sees $49 then $65. Each keeps the last one it saw.' },
            hint: 'Leave the mode on <b>Dual writes</b>. Press <b>Both writers send</b>, then press <b>Deliver next</b> four times.' },
          { id: 'lucky', text: 'Send again and make both stores happen to agree', cue: ['Both writers send', 'canvas'],
            predict: { q: 'Dual writes, two writers at once, no log. In a test run both stores end with the same ticket price. What has the test shown?', options: ['Nothing. The messages happened to land in a matching order.', 'The stores coordinate the order between themselves', 'Dual writes are safe when both stores are up'], answer: 0, why: 'Nothing forced the order. The same code disagrees on the next run where the network delivers differently, which is how this bug passes tests.' },
            hint: 'Press <b>Both writers send</b>. Click both pills that leave <b>P</b> first, then both pills that leave <b>D</b>.' },
          { id: 'log', text: 'Switch to one log and deliver everything, in any order', cue: ['One log', 'Both writers send', 'Deliver next'],
            predict: { q: 'Two writers append price changes to one log. The database and the search index each read that log from top to bottom, and the index reads it later. Do they end with the same price?', options: ['No. The index is behind, so it keeps the older price.', 'Only if both read at the same moment', 'Yes. Same entries in the same order give the same result.'], answer: 2, why: 'The log fixed the order once. A slow reader is late for a moment, then passes through the same sequence and stops at the same value.' },
            hint: 'Pick <b>One log</b>. Press <b>Both writers send</b>, then press <b>Deliver next</b> until the Stores tile says "agree" (six presses).' }
        ],
        check: { q: 'You keep dual writes and add retries, so a failed write to the index is sent again until it succeeds. Do the two stores now always agree?', options: ['Yes. Every write reaches both stores in the end.', 'No. Retries fix lost writes and leave the order problem untouched.', 'Yes, as long as both stores use checksums.'], answer: 1, why: 'Disagreement came from two stores seeing the same writes in different orders. Retries do nothing about order. A retried old write can even land after a newer one and overwrite it.' },
        takeaway: 'If two stores must agree, something has to fix the order of changes once. A log does that.',
        sim: simOrder
      },
      {
        id: 'rebuild', title: 'Evolve by replay',
        body: `<p>Fans want to filter search by city, and the current index, v1, never stored the city. Because an index is derived data, you can build a second one, v2, beside it by replaying the log from offset 0. v1 keeps serving until v2 has proved itself.</p>`,
        more: `<p>The risky way is to change v1 in place: take it offline, rewrite it and hope. If the new code is wrong, there is no old index to return to.</p>
<p>Reading old history in bulk is <span class="term">batch processing</span>. Following new entries as they arrive is <span class="term">stream processing</span>. Here they are the same code reading the same log, first far behind and then at the head.</p>
<p>Once v2 has caught up, send it a small share of searches, compare, and raise the share. If it misbehaves, slide the readers back. When nobody uses v1, retire it.</p>
<p>The cost: the log must still hold the history, the replay takes time and machines, and for a while you pay for two indexes.</p>`,
        tasks: [
          { id: 'early', text: 'Move readers to v2 before it has caught up', cue: ['Build v2 from the log', 'Readers on v2'],
            predict: { q: 'A new search index is still replaying the log and is 40% of the way through. You route fans\u2019 searches to it anyway. What do those fans get?', options: ['An error page', 'Complete results, a little slower', 'Some of the shows, with no error message'], answer: 2, why: 'The index answers from what it has applied so far. Nothing fails, so nobody is warned that most of the shows are missing.' },
            hint: 'Press <b>Build v2 from the log</b>, then straight away drag <b>Readers on v2</b> to 50% or more while the v2 card still says "replaying".' },
          { id: 'rollback', text: 'Ship a buggy v2 to some readers, then roll back', cue: ['v2 code has a bug', 'Build v2 from the log', 'Readers on v2'],
            predict: { q: 'A new search index, v2, has a bug. 30% of searches go to it while the old index, v1, still runs. You move every reader back to v1. What has to be undone?', options: ['Nothing. v1 was never touched, so it is right at once.', 'v1 has to be rebuilt, because v2 changed the data', 'The bad entries have to be removed from the log'], answer: 0, why: 'v2 only read the log. It never wrote to the log or to v1, so moving the readers back is the whole rollback.' },
            hint: 'Press <b>Reset</b>. Tick <b>v2 code has a bug</b>, press <b>Build v2 from the log</b> and wait for "caught up". Drag <b>Readers on v2</b> to 30%, wait for a wrong result, then drag it back to 0%.' },
          { id: 'clean', text: 'Finish the migration: v2 at 100%, v1 retired, every counter zero', cue: ['Build v2 from the log', 'Readers on v2', 'Retire v1'],
            predict: { q: 'You replace a search index by building the new one beside the old one from the log, then moving readers over. What is the main price of doing it this way?', options: ['Search is offline while the new index replays', 'You run and pay for two indexes for a while', 'Writes to the database are blocked during the replay'], answer: 1, why: 'The old index serves every search while the new one replays, so nothing goes offline. You pay in machines and time until the old one is retired.' },
            hint: 'Press <b>Reset</b> and untick the bug. Press <b>Build v2 from the log</b> and wait for "caught up". Drag <b>Readers on v2</b> to 100%, then press <b>Retire v1</b>.' }
        ],
        takeaway: 'A view you can rebuild is a view you can replace. Build the new one beside the old one and move readers over in steps.',
        sim: simRebuild
      },
      {
        id: 'dial', title: 'The write-read dial',
        body: `<p>Fans save alerts such as "jazz, under $40, within 20 miles" and open a page of matching shows. Some work has to turn new shows into that page. You choose when it happens: when a fan reads, or when a show is written.</p>`,
        more: `<ul><li><b>Compute on read.</b> Store the show and nothing else. Every page view scans all 200,000 shows.</li>
<li><b>Index on write.</b> Each new show also updates an index. A page view does a few index lookups.</li>
<li><b>Precompute on write.</b> A worker matches each new show against the saved alerts and appends it to every matching list. A page view fetches a ready list.</li></ul>
<p>An index, a cache and a <span class="term">materialized view</span> (a stored query result that is kept up to date) are the same move: do work when data changes, so that a read finds the answer waiting.</p>
<p>The cost moves with the dial. Precomputing makes writes heavier, spends work on results that nobody may read, and runs behind when the worker cannot keep up.</p>`,
        tasks: [
          { id: 'readheavy', text: 'Find the cheapest dial position for a read-heavy load', cue: ['Reads', 'Dial'],
            predict: { q: 'Every second, 1,000 fans open their page of saved-alert matches and only 20 new shows are listed. Which design needs the fewest cores?', options: ['Scan every show on each page view', 'Keep an index and look it up on each page view', 'Match each new show up front and serve ready lists'], answer: 2, why: 'Reads outnumber writes 50 to 1. Doing the matching once per write makes each of the 1,000 reads a single cheap fetch.' },
            hint: 'Drag <b>Reads</b> to 1,000/s or more and keep <b>Writes</b> at 20/s or fewer. Then move <b>Dial</b> until the note says it is the cheapest position.' },
          { id: 'writeheavy', text: 'Make the load write-heavy with 20,000 matches, then find the cheapest position', cue: ['Reads', 'Writes', 'Matches per show', 'Dial'],
            predict: { q: 'Every second, 200 shows are listed and each one matches 20,000 saved alerts. Only 1 fan a second opens an alerts page. Which design is cheapest?', options: ['Scan every show on each page view', 'Keep an index and look it up on each page view', 'Match each new show up front and serve ready lists'], answer: 1, why: 'Precomputing would write 4,000,000 list entries a second that almost nobody reads. Scanning 200,000 shows per read costs more than a small index update per write.' },
            hint: 'Drag <b>Reads</b> to 1/s, <b>Writes</b> to 200/s and <b>Matches per show</b> to 20,000. Move <b>Dial</b> until the note says it is the cheapest position.' },
          { id: 'behind', text: 'With that load, switch to precompute on write and read Staleness', cue: 'Dial',
            predict: { q: 'A worker can apply 2,000,000 list updates a second. New shows produce 4,000,000 a second. What happens to the precomputed lists that fans read?', options: ['They fall further behind every second', 'They settle at about 2 seconds behind', 'Listing a show slows down until the worker keeps up'], answer: 0, why: 'The worker runs after the write returns, so nothing slows the writers. Its queue grows by 2,000,000 updates a second and never drains.' },
            hint: 'Keep <b>Writes</b> at 200/s and <b>Matches per show</b> at 20,000. Drag <b>Dial</b> to "precompute on write". If it is already there, move it away and back.' }
        ],
        takeaway: 'Indexes, caches and materialized views all move work from read time to write time. The ratio of reads to writes tells you how far to move it.',
        sim: simDial
      },
      {
        id: 'e2e', title: 'End to end',
        body: `<p>A fan taps Pay for a $90 ticket. The charge succeeds, the reply is lost, and the app retries. The <span class="term">end-to-end argument</span> says a guarantee about a whole operation, such as "charged once", has to be checked at the ends of that operation.</p>`,
        more: `<p>Every hop on the path already removes duplicates. The transport protocol numbers its packets and discards repeats. That protection ends with the connection. The retry is a new request on a new connection, so to every layer below the application it looks like a second payment.</p>
<p>The fix lives at the ends. The app creates one <span class="term">request ID</span> per purchase and sends the same ID with every retry. The ledger stores the ID in the same transaction as the charge and refuses to charge twice for one ID.</p>
<p>The cost: the ID has to travel through every service in between, and the ledger has to remember IDs for as long as a retry could still arrive.</p>`,
        tasks: [
          { id: 'double', text: 'Lose the reply with no ID check and count the charges', cue: 'Pay $90',
            predict: { q: 'A fan pays $90 for a ticket. The charge succeeds but the reply is lost, so the app sends the request again. Nothing checks request IDs. What is the fan charged?', options: ['$90. The network already drops duplicate packets.', '$180. The retry looks like a new payment.', '$0. A lost reply cancels the charge.'], answer: 1, why: 'Packet deduplication works inside one connection. The retry is a new request on a new connection, and nothing in the path can tell it is the same purchase.' },
            hint: 'Leave <b>Request ID checked</b> on <b>Nowhere</b> and <b>Reply is lost on the way back</b> ticked. Press <b>Pay $90</b>.' },
          { id: 'middle', text: 'Check IDs in API memory and send the retry to the other server', cue: ['API memory', 'Retry lands on the other API server', 'Pay $90'],
            predict: { q: 'Two API servers each remember request IDs in their own memory. A payment reaches server 1, the reply is lost, and the retry reaches server 2. How many charges?', options: ['One. Any server recognizes the ID.', 'None. Server 2 rejects an ID it does not know.', 'Two. Server 2 has never seen that ID.'], answer: 2, why: 'The check sits in the middle of the path, in memory that the retry does not pass through. Server 2 forwards the request and the ledger charges again.' },
            hint: 'Pick <b>API memory</b>. Tick <b>Retry lands on the other API server</b> and keep the lost reply ticked. Press <b>Pay $90</b>.' },
          { id: 'fixed', text: 'Check the ID at the ledger and survive the same retry', cue: ['Ledger', 'Retry lands on the other API server', 'Pay $90'],
            predict: { q: 'A payments ledger stores each request ID in the same transaction as the charge. A retry of an already charged payment arrives through a different API server. What does the ledger do?', options: ['Returns the first result and charges nothing', 'Charges again, because the request came from another server', 'Rejects the retry, so the app shows an error'], answer: 0, why: 'Every route ends at the ledger, and the ID is stored with the charge itself. The ledger finds it and answers with the original result.' },
            hint: 'Pick <b>Ledger</b>. Keep both switches ticked: <b>Reply is lost on the way back</b> and <b>Retry lands on the other API server</b>. Press <b>Pay $90</b>.' }
        ],
        check: { q: 'The app sends a request ID, but it generates a fresh ID for every retry. The reply to the first attempt is lost. What happens?', options: ['The ledger recognizes the purchase and charges once', 'The ledger sees two different IDs and charges twice', 'The transport layer notices the repeat and drops it'], answer: 1, why: 'The ID stands for one purchase. It has to be created once, when the fan taps Pay, and reused on every retry. A new ID per attempt tells the ledger these are separate purchases.' },
        takeaway: 'Suppressing duplicates only counts at the place where the effect happens. Give each intent one ID and check it in the same transaction as the change.',
        sim: simE2E
      },
      {
        id: 'integrity', title: 'Late but right',
        body: `<p>Two properties hide under the word "consistency". <span class="term">Timeliness</span> means you see the latest state. <span class="term">Integrity</span> means the state is correct: no seat with two owners. A late view heals when it catches up. A wrong one stays wrong until something finds it.</p>`,
        more: `<p>That suggests a trade. Accept an order at once, then enforce "one seat, one owner" a moment later in a consumer that reads every order for that seat from one log partition, in order. The second fan is briefly told "order received", then gets an apology and a refund. That correction is a <span class="term">compensating action</span>. It only works where the business can undo what it did.</p>
<p>Integrity also needs checking, because bugs and faulty hardware damage data without raising errors. A <span class="term">checksum</span> shows that bytes have not changed since they were written. It cannot show that the right bytes were written. An <span class="term">audit</span> that recomputes a view from the log and compares the two can.</p>`,
        tasks: [
          { id: 'oversell', text: 'Let two fans buy seat 14C with no check', cue: 'Both press Buy',
            predict: { q: 'Two fans press Buy for seat 14C within a second. Both orders are accepted into a log, and the consumer that reads the log confirms each one without checking. Who owns the seat?', options: ['The first fan only', 'Both fans, and both were charged', 'Neither. Conflicting orders cancel out.'], answer: 1, why: 'A log gives the orders a sequence. It enforces nothing by itself. With no check in the consumer, both are confirmed and nothing ever flags it.' },
            hint: 'Leave <b>Check in the consumer</b> off and press <b>Both press Buy</b>. Wait about three seconds.' },
          { id: 'compensate', text: 'Turn on the check in the consumer and repeat the race', cue: ['Check in the consumer', 'Both press Buy'],
            predict: { q: 'Two orders for seat 14C sit in one log partition. A consumer applies "one seat, one owner" in log order. The second fan was already told "order received". What happens to that fan?', options: ['They keep the seat as well', 'Their order vanishes without a word', 'They get an apology and a refund a moment later'], answer: 2, why: 'The consumer reaches the second order, finds the seat taken and appends a refund. The fan saw a wrong status for about a second. The final state is correct.' },
            hint: 'Tick <b>Check in the consumer</b>, then press <b>Both press Buy</b> and wait about three seconds.' },
          { id: 'silent', text: 'Corrupt a balance with no audit and reach payout day', cue: ['Corrupt a balance', 'Next day'],
            predict: { q: 'A bad deploy adds $300 to one promoter\u2019s balance in a payout view. Nothing compares the view with the sales log. Payout day arrives. What happens?', options: ['The bank transfer fails a validation check', 'The promoter is paid $300 too much', 'The view corrects itself from the log before paying'], answer: 1, why: 'A wrong number in a view looks exactly like a right one. The transfer reads the view, and once the money has left there is nothing to replay.' },
            hint: 'Leave <b>Nightly audit</b> off. Press <b>Corrupt a balance</b>, then <b>Next day</b> until the log announces payout day (twice from day 1).' },
          { id: 'audit', text: 'Turn on the nightly audit, corrupt a balance, advance one day', cue: ['Nightly audit', 'Corrupt a balance', 'Next day'],
            predict: { q: 'Every night an audit recomputes each promoter\u2019s balance from the sales log and compares it with the payout view. One row is $300 too high. What does the audit do?', options: ['Rewrites the view from the log', 'Changes the log to match the view', 'Nothing. The row\u2019s checksum still passes.'], answer: 0, why: 'The log is the source and the view is derived, so a mismatch is settled in favor of the log. The row is repaired before payout day.' },
            hint: 'Tick <b>Nightly audit</b>. Press <b>Corrupt a balance</b>, then <b>Next day</b> once.' }
        ],
        check: { q: 'Every file on disk passes its checksum. Can the promoter payout view still be wrong?', options: ['No. Passing checksums prove the data is correct.', 'Yes. A bug can write a wrong value, and the checksum then protects that wrong value.', 'Only if a disk has failed.'], answer: 1, why: 'A checksum compares bytes now with bytes at write time. If buggy code wrote the wrong number, the checksum of the wrong number is perfectly valid. Only recomputing from the source and comparing catches it.' },
        takeaway: 'Late is repairable. Wrong is permanent unless something checks. Recompute from the log and compare.',
        sim: simIntegrity
      },
      {
        id: 'people', title: 'The person behind the row',
        body: `<p>Many rows describe a person, and every idea in this chapter makes that data harder to pull back. Derived views multiply it. An append-only log keeps it. Data you never collected cannot leak, and neither can data you deleted on schedule.</p>`,
        more: `<p>Stagelark is adding timed entry for stadium shows. The feature needs a way to reach each fan, a gate and a time slot. The form could ask for much more, and storage is cheap, so "collect it in case it is useful" becomes the default without anyone deciding it.</p>
<p>Data you hold can leak, can be looked up by a curious employee, and can feed a model that guesses things people never told you.</p>
<p>Collecting less has a real cost: a later feature may want a field you no longer have, and you will have to ask people for it.</p>`,
        tasks: [
          { id: 'hoard', text: 'Keep every field forever, then suffer a breach', cue: 'Breach',
            predict: { q: 'A table gains 20,000 fans a month and has kept 8 fields on each of them for 5 years. The feature it serves needs 3 fields for one month. The table leaks. How many people are in the file?', options: ['20,000, this month\u2019s fans', '240,000, the last year of fans', '1,200,000, everyone since launch'], answer: 2, why: 'A breach exposes what you hold, and you held 60 months of rows. All but 20,000 of those people were of no further use to the feature.' },
            hint: 'Leave all eight fields ticked and <b>Keep rows for</b> on <b>Forever</b>. Press <b>Breach</b>.' },
          { id: 'broke', text: 'Stop collecting the gate and read the feature tile', cue: 'gate',
            predict: { q: 'A timed-entry feature emails each fan a gate and a time slot. To hold less personal data, you stop storing the gate. What happens to the feature?', options: ['It stops working. Collecting less has a floor.', 'It keeps working, with less to leak'], answer: 0, why: 'A fan cannot be told where to enter. Minimizing means keeping exactly what the feature needs, and that amount is above zero.' },
            hint: 'Untick <b>gate</b> in the row of field switches.' },
          { id: 'minimal', text: 'Keep only the three needed fields for 30 days, then breach again', cue: ['phone number', 'home address', 'GPS trail', 'search history', 'ID photo', '30 days', 'Breach'],
            predict: { q: 'A table holds only an email, a gate and a time slot per fan, and rows are deleted after 30 days. It leaks. Do you still have a breach to report?', options: ['No. Nothing sensitive was in the table.', 'Yes. 20,000 fans are in the file and must be told.'], answer: 1, why: 'Minimizing shrinks a breach. It does not remove it. The file is one month of contact details, which is as small as the feature allows.' },
            hint: 'Tick <b>email</b>, <b>gate</b> and <b>time slot</b> and untick the other five fields. Set <b>Keep rows for</b> to <b>30 days</b>. Press <b>Breach</b>.' }
        ],
        takeaway: 'Each field you store is a risk carried by someone else. Collect what the feature needs, and delete it when the need ends.',
        sim: simPeople
      },
      {
        id: 'boss', kind: 'challenge', title: 'Design review',
        body: `<p>Three Stagelark systems are up for review. For each one, choose an architecture from the options this chapter covered, run a scripted week against it, and read the incident notes. No single design earns three stars on all three.</p>`,
        more: `<p>Requirements marked <b>must have</b> cost you every star if they fail. Each of the others costs one star.</p>
<p>The choices: which store is the system of record, how derived views stay fresh, where duplicate requests are stopped, how a uniqueness rule is enforced, what gets audited, how much history is kept, and how much personal data rides along in every event.</p>
<p>Each incident note names the choice that caused it. The strongest option in one row is slow, heavy or unacceptable somewhere else, so change one setting at a time and run the week again.</p>`,
        levels: [{ id: 'checkout', title: 'Ticket checkout' }, { id: 'reports', title: 'Promoter reports' }, { id: 'members', title: 'Fan club and erasure' }],
        sim: simBoss
      }
    ]
  });
})();
