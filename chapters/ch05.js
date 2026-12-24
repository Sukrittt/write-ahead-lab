/* Chapter 5: Replication. Reference chapter: other chapters follow this file's shape. */
(function () {
  'use strict';
  const D = Lab.draw;

  /* ---------- station 1: leader and followers (3D) ---------- */
  function simLeader(stage, lab) {
    const s = lab.scene3d({ height: 400, camera: [5.6, 5.4, 8.2], target: [0, 1.1, -1.2] });
    if (!s) return;
    const MAX = 14, nodes = [];
    function makeNode(name, x, z, leader) {
      const base = s.box({ size: [1.3, 0.5, 1.3], pos: [x, 0.25, z], color: leader ? 'accent' : 'accent2' });
      const n = { name, base, leader, x, z, slabs: [], applied: 0, dead: false };
      n.label = s.label(name, [x, 1, z]); base.userData.node = n; nodes.push(n); return n;
    }
    const leader = makeNode('leader', 0, 0, true);
    const fol = [makeNode('follower A', -3.9, -1.8), makeNode('follower B', 0, -4.4), makeNode('follower C', 3.9, -1.8)];
    const client = s.sphere({ r: 0.38, pos: [0, 0.4, 4.6], color: 'hot' });
    s.label('client', client, { dy: 0.75, tone: 'plain' });
    s.line(client, leader.base); fol.forEach(f => s.line(leader.base, f.base));
    function paint(n) {
      const behind = leader.applied - n.applied;
      n.label.set(n.dead ? n.name + ' · crashed' : n.name + ' · ' + n.applied + (n.applied === 1 ? ' entry' : ' entries'));
      n.label.tone(n.dead ? 'bad' : (!n.leader && behind > 0 ? 'warn' : ''));
      n.label.setTarget([n.x, 0.95 + Math.min(n.applied, MAX) * 0.2, n.z]);
    }
    function setLog(n, count) {
      n.applied = Math.max(n.applied, count);
      while (n.slabs.length < Math.min(n.applied, MAX)) n.slabs.push(s.box({ size: [0.95, 0.15, 0.95], pos: [n.x, 0.62 + n.slabs.length * 0.2, n.z], color: n.leader ? 'accent' : 'accent2', opacity: 0.85 }));
      nodes.forEach(paint);
      if (nodes.every(m => m.applied >= 3)) lab.done('write3');
    }
    let seq = 0;
    function write() {
      const v = ++seq;
      s.packet({ from: client, to: leader.base, dur: 0.45, onArrive() {
        setLog(leader, v);
        if (fol.some(f => f.dead)) lab.done('down');
        fol.forEach((f, i) => { if (!f.dead) s.packet({ from: leader.base, to: f.base, dur: 0.6 + i * 0.25, color: 'accent', onArrive() { if (!f.dead) setLog(f, v); } }); });
      } });
    }
    function toggle(n) {
      if (n.leader) { note.set('The leader stays up in this station. You get to kill it in station 3.'); return; }
      n.dead = !n.dead; s.setColor(n.base, n.dead ? 'bad' : 'accent2');
      if (!n.dead && n.applied < leader.applied) {
        note.set('<b>' + n.name + '</b> is back and asks the leader for everything after entry ' + n.applied + '.');
        s.packet({ from: leader.base, to: n.base, dur: 1, color: 'accent', r: 0.2, onArrive() { if (!n.dead) { setLog(n, leader.applied); lab.done('catchup'); } } });
      } else note.set(n.dead ? '<b>' + n.name + '</b> crashed. Writes keep flowing to the others.' : '<b>' + n.name + '</b> is back and already up to date.');
      nodes.forEach(paint);
    }
    s.onPick(() => fol.map(f => f.base).concat(leader.base), mesh => toggle(mesh.userData.node));
    const bar = lab.controls();
    bar.button('Write a value', write, 'primary');
    bar.button('Write five quickly', () => { for (let i = 0; i < 5; i++) lab.after(i * 0.18, write); });
    const note = lab.note('Each slab is one entry in a node\u2019s log. Click a follower to crash it, click again to restart it.');
    nodes.forEach(paint);
  }

  /* ---------- station 2: synchronous or asynchronous (2D) ---------- */
  function simSync(stage, lab) {
    const C = { x: 0, y: 0 }, L = { x: 0, y: 0, dead: false }, A = { x: 0, y: 0, has: false }, B = { x: 0, y: 0, has: false, down: false };
    const net = lab.packets(); let now = 0, wr = null, bDelay = 1.2;
    const ms = sec => Math.round(sec * 100) + ' ms';
    lab.canvas({
      height: 300,
      draw(ctx, w, h, t, dt) {
        now += dt; C.x = w * 0.1; C.y = h / 2; L.x = w * 0.42; L.y = h / 2; A.x = B.x = w * 0.82; A.y = h * 0.25; B.y = h * 0.75;
        net.update(dt);
        if (wr && !wr.acked && !wr.failed && now - wr.start > 5) { wr.failed = true; tWait.set('> 500 ms', 'bad'); tOut.set('timed out', 'bad'); log.add('The leader never got enough acknowledgements. The client gave up.', 'bad'); if (mode.value === 'sync' && B.down) lab.done('block'); }
        D.arrow(ctx, C.x + 24, C.y, L.x - 32, L.y); D.arrow(ctx, L.x + 30, L.y - 8, A.x - 28, A.y + 8); D.arrow(ctx, L.x + 30, L.y + 8, B.x - 28, B.y - 8, { dash: B.down ? [3, 5] : null });
        net.draw(ctx);
        D.node(ctx, C.x, C.y, 20, { label: 'app', sub: 'client', fill: 'panel' });
        D.node(ctx, L.x, L.y, 28, { label: wr && wr.leader ? '✓' : '', sub: 'leader', fill: 'accent', ink: 'accent-ink', stroke: 'accent', dead: L.dead });
        const syncA = mode.value !== 'async', syncB = mode.value === 'sync';
        D.node(ctx, A.x, A.y, 24, { label: A.has ? '✓' : '', sub: 'follower A' + (syncA ? ' (sync)' : ''), ring: syncA ? 'accent2' : null });
        D.node(ctx, B.x, B.y, 24, { label: B.has ? '✓' : '', sub: 'follower B' + (syncB ? ' (sync)' : ''), dead: B.down, ring: syncB && !B.down ? 'accent2' : null });
      }
    });
    function ack() {
      if (wr.acked || wr.failed) return;
      wr.acked = true; const copies = (A.has ? 1 : 0) + (B.has ? 1 : 0), my = wr;
      net.send({ from: L, to: C, dur: 0.35, color: 'ok', onArrive() {
        tWait.set(ms(now - my.start), now - my.start > 2 ? 'warn' : 'ok'); tCopies.set(copies + ' of 2', copies ? 'ok' : 'warn');
        log.add('Client got OK after ' + ms(now - my.start) + '. Followers holding the write at that moment: ' + copies + '.', 'ink');
        if (!crash.value) { tOut.set('acknowledged', 'ok'); return; }
        L.dead = true;
        if (copies) { tOut.set('survived', 'ok'); log.add('Leader crashed, but a follower already has the write. Nothing lost.', 'ok'); if (mode.value === 'semi') lab.done('semi'); }
        else { tOut.set('LOST', 'bad'); log.add('Leader crashed with the only copy. The client was told OK, and the write is gone.', 'bad'); if (mode.value === 'async') lab.done('lose'); }
        lab.after(1.6, () => { L.dead = false; });
      } });
    }
    function check() { if (!wr) return; if (mode.value === 'semi' && (wr.ackA || wr.ackB)) ack(); if (mode.value === 'sync' && wr.ackA && wr.ackB) ack(); }
    function write() {
      if (L.dead || (wr && !wr.acked && !wr.failed)) return;
      A.has = B.has = false; wr = { start: now }; const my = wr;
      tWait.set('…'); tCopies.set('…'); tOut.set('in flight', 'accent');
      net.send({ from: C, to: L, dur: 0.35, onArrive() {
        my.leader = true; if (mode.value === 'async') ack();
        net.send({ from: L, to: A, dur: 0.45, color: 'accent', onArrive() { A.has = true; net.send({ from: A, to: L, dur: 0.45, color: 'accent2', onArrive() { my.ackA = true; if (wr === my) check(); } }); } });
        net.send({ from: L, to: B, dur: bDelay, color: 'accent', lost: B.down ? 0.75 : null, onArrive() { B.has = true; net.send({ from: B, to: L, dur: bDelay, color: 'accent2', onArrive() { my.ackB = true; if (wr === my) check(); } }); } });
      } });
    }
    const bar = lab.controls();
    const mode = bar.choice('', [{ value: 'async', label: 'Asynchronous' }, { value: 'semi', label: 'Semi-synchronous' }, { value: 'sync', label: 'Fully synchronous' }], 'async');
    bar.button('Write', write, 'primary');
    const bar2 = lab.controls();
    bar2.slider('Follower B delay', { min: 0.3, max: 3, step: 0.1, value: 1.2, fmt: ms }, v => { bDelay = v; });
    bar2.toggle('Follower B is down', false, v => { B.down = v; });
    const crash = bar2.toggle('Crash the leader right after it says OK', false);
    const tiles = lab.tiles(), tWait = tiles.tile('Client waited'), tCopies = tiles.tile('Copies at OK'), tOut = tiles.tile('Outcome');
    const log = lab.log();
  }

  /* ---------- station 3: failover and split brain (2D) ---------- */
  function simFailover(stage, lab) {
    const RATE = 4; let nodes, lead, old, silence, cutT, split, lost, timeout = 3, fencing = false, f2lag = 12;
    function reset() {
      nodes = [{ name: 'node 1', pos: 40, lag: 0 }, { name: 'node 2', pos: 39, lag: 1 }, { name: 'node 3', pos: 40 - f2lag, lag: f2lag }];
      lead = nodes[0]; old = null; silence = 0; cutT = 0; split = false; lost = 0;
      if (tLost) { tLost.set('0'); tLead.set('1', 'ok'); }
    }
    let tLost, tLead; reset();
    function elect() {
      const was = lead, cand = nodes.filter(n => n !== was && !n.dead).sort((a, b) => b.pos - a.pos)[0];
      if (!cand) return;
      old = was; lead = cand; cand.lag = 0; silence = 0;
      lost = Math.max(0, Math.floor(old.pos - cand.pos)); tLost.set(String(lost), lost ? 'bad' : 'ok');
      log.add('No heartbeat for ' + timeout + ' s. ' + cand.name + ' has the longest log, so it becomes leader.', 'accent');
      if (lost) log.add(lost + (lost === 1 ? ' order was' : ' orders were') + ' confirmed by the old leader but never copied. They are gone.', 'bad');
      if (old.dead && lost) lab.done('lost');
    }
    lab.canvas({
      height: 310,
      draw(ctx, w, h, t, dt) {
        const P = [[w / 2, 92], [w * 0.2, 232], [w * 0.8, 232]];
        nodes.forEach((n, i) => { n.x = P[i][0]; n.y = P[i][1]; });
        const unreachable = lead.dead || lead.cut;
        if (!lead.dead) lead.pos += RATE * dt;                       // clients keep writing to whoever they think leads
        if (split && old && !old.dead) old.pos += RATE * dt;
        if (unreachable) {
          silence += dt;
          if (lead.cut) { cutT -= dt; if (cutT <= 0) { lead.cut = false; silence = 0; log.add('The hiccup ended before the timeout fired. No failover, nothing lost.', 'ok'); lab.done('patient'); } }
          if ((lead.dead || lead.cut) && silence >= timeout) elect();
        } else nodes.forEach(n => { if (n !== lead && !n.dead && !(n === old && (split || n.cut))) { const target = lead.pos - n.lag; if (n.pos < target) n.pos += Math.min(RATE * 3 * dt, target - n.pos); } });
        if (old && old.cut) {                                         // old leader was only cut off, and a new leader exists
          cutT -= dt;
          if (cutT <= 0) {
            old.cut = false;
            if (fencing) { log.add(old.name + ' comes back, sees a newer epoch number, and steps down to follower.', 'ok'); old.pos = lead.pos - 1; old.lag = 1; old = null; lab.done('fence'); }
            else { split = true; tLead.set('2', 'bad'); log.add(old.name + ' comes back still believing it is the leader. Two nodes now accept writes: split brain.', 'bad'); lab.done('split'); }
          }
        }
        // silence bar
        const bw = Math.min(w - 40, 360), bx = (w - bw) / 2;
        D.text(ctx, 'silence from leader', bx, 18, { align: 'left', size: 11, color: 'muted' });
        D.text(ctx, 'timeout ' + timeout + ' s', bx + bw, 18, { align: 'right', size: 11, color: 'muted' });
        D.rrect(ctx, bx, 28, bw, 8, 4); ctx.fillStyle = lab.theme().panel2; ctx.fill();
        if (unreachable) { D.rrect(ctx, bx, 28, bw * Math.min(silence / timeout, 1), 8, 4); ctx.fillStyle = lab.theme().warn; ctx.fill(); }
        nodes.forEach(n => { if (n !== lead && !n.dead) D.arrow(ctx, lead.x, lead.y, n.x, n.y, { dash: (lead.dead || lead.cut || n === old) ? [3, 5] : null, head: false }); });
        nodes.forEach(n => {
          const isLead = n === lead || (split && n === old), stale = n === old && !n.dead && !split;
          D.node(ctx, n.x, n.y, 32, { dead: n.dead, label: Math.floor(n.pos), size: 14, fill: isLead ? 'accent' : 'panel', ink: isLead ? 'accent-ink' : 'ink', stroke: isLead ? 'accent' : 'ink', ring: split && isLead ? 'bad' : (n.cut ? 'warn' : null),
            sub: n.name + ' · ' + (n.dead ? 'crashed' : isLead ? 'leader' : stale ? 'cut off, thinks it leads' : n.cut ? 'cut off' : 'follower') });
        });
        D.text(ctx, 'numbers = orders in each node\u2019s log', w / 2, h - 12, { size: 11, color: 'muted' });
      }
    });
    const bar = lab.controls();
    bar.button('Crash the leader', () => { if (!lead.dead && !lead.cut && !split) { lead.dead = true; silence = 0; log.add(lead.name + ' crashed.', 'warn'); } }, 'danger');
    bar.button('Network hiccup (4 s)', () => { if (!lead.dead && !lead.cut && !split) { lead.cut = true; cutT = 4; silence = 0; log.add(lead.name + ' is alive but unreachable for 4 seconds.', 'warn'); } });
    bar.button('Restart crashed node', () => { const n = nodes.find(n => n.dead); if (!n || n === lead) return; n.dead = false; n.lag = 1; log.add(n.name + ' restarts as a follower' + (n === old && lost ? ' and throws away the ' + lost + (lost === 1 ? ' order' : ' orders') + ' nobody else has.' : ' and catches up from the leader.'), 'ink'); n.pos = Math.min(n.pos, lead.pos - 1); if (n === old) old = null; });
    bar.button('Reset', () => { reset(); log.clear(); });
    const bar2 = lab.controls();
    bar2.slider('Failure timeout', { min: 1, max: 8, step: 1, value: 3, fmt: v => v + ' s' }, v => { timeout = v; });
    bar2.slider('Node 3 lag', { min: 0, max: 30, step: 1, value: 12, fmt: v => v + ' orders' }, v => { f2lag = v; nodes[2].lag = nodes[2] === lead ? 0 : v; });
    bar2.toggle('Fencing (epoch numbers)', false, v => { fencing = v; });
    const tiles = lab.tiles(); tLost = tiles.tile('Orders lost', '0'); tLead = tiles.tile('Nodes acting as leader', '1');
    tLead.set('1', 'ok');
    const log = lab.log();
  }

  /* ---------- station 4: replication lag (2D) ---------- */
  function simLag(stage, lab) {
    const U = { x: 0, y: 0 }, L = { x: 0, y: 0, n: 0, name: 'leader' }, R1 = { x: 0, y: 0, n: 0, name: 'replica 1' }, R2 = { x: 0, y: 0, n: 0, name: 'replica 2' };
    const net = lab.packets(); let now = 0, lag = 3, posted = 0, lastSeen = 0, lastPost = -99, rr = 0, clean = 0;
    lab.canvas({
      height: 300,
      draw(ctx, w, h, t, dt) {
        now += dt; U.x = w * 0.12; U.y = h * 0.5; L.x = w * 0.5; L.y = h * 0.2; R1.x = Math.min(w * 0.84, w - 88); R1.y = h * 0.42; R2.x = w * 0.6; R2.y = h * 0.8;
        net.update(dt);
        D.arrow(ctx, L.x, L.y, R1.x, R1.y, { head: false }); D.arrow(ctx, L.x, L.y, R2.x, R2.y, { head: false });
        net.draw(ctx);
        D.node(ctx, U.x, U.y, 22, { label: 'you', sub: 'bought ' + posted });
        D.node(ctx, L.x, L.y, 28, { label: L.n, size: 14, fill: 'accent', ink: 'accent-ink', stroke: 'accent', sub: 'leader' });
        D.node(ctx, R1.x, R1.y, 25, { label: R1.n, size: 14, sub: 'replica 1 · 0.3 s behind', stroke: R1.n < L.n ? 'warn' : 'ink' });
        D.node(ctx, R2.x, R2.y, 25, { label: R2.n, size: 14, sub: 'replica 2 · ' + lag.toFixed(1) + ' s behind', stroke: R2.n < L.n ? 'warn' : 'ink' });
      }
    });
    function post() {
      posted++; const v = posted; lastPost = now; clean = 0;
      net.send({ from: U, to: L, dur: 0.3, onArrive() {
        L.n = Math.max(L.n, v); log.add('You bought ticket #' + v + '. The leader has it.', 'ink');
        net.send({ from: L, to: R1, dur: 0.3, color: 'accent', onArrive() { R1.n = Math.max(R1.n, v); } });
        net.send({ from: L, to: R2, dur: Math.max(lag, 0.1), color: 'accent', onArrive() { R2.n = Math.max(R2.n, v); } });
      } });
    }
    function pick() {
      const m = route.value, recent = now - lastPost < lag + 1;
      if (m === 'any') return (rr++ % 2) ? R1 : R2;
      if (m === 'own') return recent ? L : ((rr++ % 2) ? R1 : R2);
      if (m === 'sticky') return R2;
      return R2.n >= lastSeen && R2.n >= posted ? R2 : (R1.n >= lastSeen && R1.n >= posted ? R1 : L);   // track position
    }
    function refresh() {
      const node = pick();
      net.send({ from: U, to: node, dur: 0.25, color: 'accent2', onArrive() {
        const seen = node.n;
        net.send({ from: node, to: U, dur: 0.25, color: 'accent2', onArrive() {
          let bad = false; const n = seen + (seen === 1 ? ' ticket' : ' tickets');
          tSeen.set(n, '');
          if (seen < posted) { bad = true; log.add('Read from ' + node.name + ': ' + n + '. Your own ticket #' + posted + ' is missing.', 'bad'); lab.done('vanish'); }
          if (seen < lastSeen) { bad = true; log.add('Read from ' + node.name + ': ' + n + ', after seeing ' + lastSeen + ' a moment ago. Time went backwards.', 'bad'); lab.done('backward'); }
          if (!bad) log.add('Read from ' + node.name + ': ' + n + '. Looks right.', 'ok');
          tBad.set(bad ? 'yes' : 'no', bad ? 'bad' : 'ok');
          clean = bad ? 0 : clean + 1;
          if (route.value === 'track' && lag >= 2 && posted > 0 && clean >= 3) lab.done('fix');
          lastSeen = Math.max(lastSeen, seen);
        } });
      } });
    }
    const bar = lab.controls();
    bar.button('Buy a ticket', post, 'primary'); bar.button('Refresh My Tickets', refresh);
    bar.slider('Replica 2 lag', { min: 0, max: 6, step: 0.5, value: 3, fmt: v => v + ' s' }, v => { lag = v; });
    const bar2 = lab.controls();
    const route = bar2.choice('Reads go to', [{ value: 'any', label: 'Any replica' }, { value: 'own', label: 'Leader after my writes' }, { value: 'sticky', label: 'One sticky replica' }, { value: 'track', label: 'Track my position' }], 'any', () => { clean = 0; });
    const tiles = lab.tiles(), tSeen = tiles.tile('My Tickets showed'), tBad = tiles.tile('Anomaly on last read');
    const log = lab.log();
  }

  /* ---------- station 5: multi-leader conflicts (2D) ---------- */
  function simMulti(stage, lab) {
    const POOL = ['Ana', 'Bo', 'Cleo', 'Dev', 'Eli', 'Fay', 'Gus', 'Hana', 'Ivo', 'Jun', 'Kit', 'Lou'];
    const W = { name: 'West', items: ['Max'], dirty: false, ts: 0, x: 0, y: 0 }, E = { name: 'East', items: ['Max'], dirty: false, ts: 0, x: 0, y: 0 };
    const net = lab.packets(); let now = 0, link = true, timer = 0, k = 0, lostTotal = 0, siblings = null;
    function resolve(text) { const u = siblings[0].concat(siblings[1].filter(i => siblings[0].indexOf(i) < 0)); W.items = u.slice(); E.items = u.slice(); siblings = null; log.add(text, 'ok'); }
    function addTo(side) {
      if (siblings) resolve('Staff merged the two kept versions by hand before the next edit.');   // kept versions block syncing, so never leave the reader stuck behind them
      side.items = side.items.concat(POOL[k++ % POOL.length]); side.dirty = true; side.ts = now; timer = 1; log.add(side.name + ' added "' + side.items[side.items.length - 1] + '".', 'ink');
    }
    function sync() {
      if (W.dirty && E.dirty) {
        lab.done('conflict');
        const union = W.items.concat(E.items.filter(i => W.items.indexOf(i) < 0));
        if (strat.value === 'lww') {
          const win = W.ts >= E.ts ? W : E, lose = win === W ? E : W, gone = lose.items.filter(i => win.items.indexOf(i) < 0);
          W.items = E.items = win.items.slice(); lostTotal += gone.length;
          log.add('Conflict. Last write wins: ' + win.name + ' wrote later, so ' + lose.name + '\u2019s version is discarded. Lost: ' + (gone.join(', ') || 'nothing') + '.', 'bad');
          if (gone.length) lab.done('lww');
        } else if (strat.value === 'both') {
          siblings = [W.items.slice(), E.items.slice()];
          log.add('Conflict. Both versions are kept side by side. The app has to show them and let someone decide.', 'warn');
        } else { W.items = union.slice(); E.items = union.slice(); log.add('Conflict. Merged by set union: every guest from both sides is kept.', 'ok'); lab.done('merge'); }
      } else if (W.dirty) { E.items = W.items.slice(); log.add('West \u2192 East: copied, no conflict.', 'ok'); }
      else if (E.dirty) { W.items = E.items.slice(); log.add('East \u2192 West: copied, no conflict.', 'ok'); }
      W.dirty = E.dirty = false; tLost.set(String(lostTotal), lostTotal ? 'bad' : 'ok');
    }
    lab.canvas({
      height: 300,
      draw(ctx, w, h, t, dt) {
        now += dt; const th = lab.theme(), pw = w * 0.4, ph = h - 40;
        W.x = w * 0.25; E.x = w * 0.75; W.y = E.y = 66;
        if (link && (W.dirty || E.dirty) && !siblings) { timer -= dt; if (timer <= 0 && !net.list.length) { net.send({ from: W, to: E, dur: 0.6, color: 'accent' }); net.send({ from: E, to: W, dur: 0.6, color: 'accent', onArrive: sync }); } }
        net.update(dt);
        [W, E].forEach(sd => {
          const x = sd.x - pw / 2;
          D.rrect(ctx, x, 20, pw, ph, 10); ctx.fillStyle = th.panel; ctx.fill(); ctx.strokeStyle = sd.dirty ? th.hot : th.line; ctx.lineWidth = 1.5; ctx.stroke();
          D.node(ctx, sd.x, sd.y, 22, { label: sd.name[0], fill: 'accent', ink: 'accent-ink', stroke: 'accent', sub: sd.name + ' leader' + (sd.dirty ? ' · unsynced' : '') });
          const lists = siblings ? siblings : [sd.items];
          let y = 122;
          lists.forEach((list, li) => {
            if (siblings) { D.text(ctx, 'version ' + (li + 1), sd.x, y, { size: 10.5, color: 'warn' }); y += 18; }
            list.forEach(it => { if (y < ph + 8) D.pill(ctx, it, sd.x, y, { bg: 'panel2' }); y += 24; });
          });
        });
        D.arrow(ctx, W.x + 30, W.y, E.x - 30, E.y, { head: false, dash: link ? null : [3, 6], color: link ? 'muted' : 'bad', width: 2 });
        D.text(ctx, link ? 'link up' : 'link cut', w / 2, W.y - 12, { size: 11, color: link ? 'muted' : 'bad' });
        net.draw(ctx);
      }
    });
    const bar = lab.controls();
    bar.button('West adds a guest', () => addTo(W)); bar.button('East adds a guest', () => addTo(E));
    bar.toggle('Link between regions', true, v => { link = v; timer = 0.6; log.add(v ? 'Link restored. Regions exchange their changes.' : 'Link cut. Each region keeps accepting writes on its own.', 'warn'); });
    const bar2 = lab.controls();
    const strat = bar2.choice('On conflict', [{ value: 'lww', label: 'Last write wins' }, { value: 'both', label: 'Keep both' }, { value: 'merge', label: 'Merge' }], 'both');   // not last write wins, or the first conflict would also tick 'lww'
    bar2.button('Resolve kept versions by hand', () => { if (siblings) resolve('A person merged the two versions. Nothing lost, but somebody had to do it.'); });
    const tiles = lab.tiles(), tLost = tiles.tile('Guests silently lost', '0');
    const log = lab.log();
  }

  /* ---------- station 6: leaderless quorums (3D) ---------- */
  function simQuorum(stage, lab) {
    const s = lab.scene3d({ height: 400, camera: [1.7, 9.4, 10.6], target: [0, 0.6, 0] });   // off-axis, so the client does not hide the replica behind it
    if (!s) return;
    const N = 5, nodes = []; let latest = 1, w = 2, r = 2, start = 0, flying = 0;
    const client = s.sphere({ r: 0.42, pos: [0, 2.6, 0], color: 'hot' }); s.label('client', client, { dy: 1.5, tone: 'plain' });
    for (let i = 0; i < N; i++) {
      const a = (i / N) * Math.PI * 2 - Math.PI / 2, x = Math.cos(a) * 3.6, z = Math.sin(a) * 3.6;
      const m = s.cyl({ r: 0.62, h: 0.9, pos: [x, 0.45, z], color: 'accent2' }), n = { m, i, v: 1, dead: false };
      n.label = s.label('', m, { dy: 0.95 }); m.userData.node = n; nodes.push(n); s.line(client, m, { opacity: 0.3 });
    }
    function paint() {
      nodes.forEach(n => { n.label.set(n.dead ? 'down' : 'v' + n.v); n.label.tone(n.dead ? 'bad' : n.v < latest ? 'warn' : 'ok'); s.setColor(n.m, n.dead ? 'bad' : n.v < latest ? 'warn' : 'accent2'); });
      const ok = w + r > N; tSum.set('w + r = ' + (w + r) + (ok ? ' > 5' : ' ≤ 5'), ok ? 'ok' : 'warn'); tMean.set(ok ? 'every read overlaps a write' : 'a read can miss the write', ok ? 'ok' : 'warn');
    }
    function write() {
      const up = nodes.filter(n => !n.dead);
      if (up.length < w) { log.add('Write failed: needs ' + w + ' acknowledgements, only ' + up.length + ' replicas are up.', 'bad'); return; }
      const v = ++latest, order = nodes.map((_, i) => nodes[(start + i) % N]).filter(n => !n.dead).slice(0, w); start = (start + 2) % N;
      flying += order.length;
      order.forEach((n, i) => s.packet({ from: client, to: n.m, dur: 0.5 + i * 0.1, onArrive() { flying--; n.v = Math.max(n.v, v); paint(); } }));
      log.add('Wrote v' + v + ' to ' + w + ' replica' + (w > 1 ? 's' : '') + ' (nodes ' + order.map(n => n.i + 1).join(', ') + '). The write counts as successful.', 'ink');
      lastWrite = v; paint();
    }
    let lastWrite = 0;
    function read() {
      if (flying > 0) { lab.after(0.2, read); return; }   // let the write land first, or a quick click reads a write nobody has confirmed yet
      const up = nodes.filter(n => !n.dead);
      if (up.length < r) { log.add('Read failed: needs ' + r + ' replies, only ' + up.length + ' replicas are up.', 'bad'); return; }
      const asked = up.slice().sort((a, b) => a.v - b.v).slice(0, r), best = Math.max.apply(null, asked.map(n => n.v)), stale = asked.filter(n => n.v < best);
      asked.forEach((n, i) => s.packet({ from: n.m, to: client, dur: 0.5 + i * 0.1, color: 'accent' }));
      lab.after(0.8, () => {
        const fresh = best === latest;
        tRead.set('v' + best + (fresh ? ' (fresh)' : ' (stale)'), fresh ? 'ok' : 'bad');
        log.add('Read asked nodes ' + asked.map(n => n.i + 1).join(', ') + ' and took the newest answer: v' + best + (fresh ? '.' : '. The real latest is v' + latest + ': stale read.'), fresh ? 'ok' : 'bad');
        if (!fresh) lab.done('stale');
        if (fresh && w + r > N && lastWrite === latest && latest > 1) lab.done('overlap');
        if (fresh && nodes.filter(n => n.dead).length >= 2 && lastWrite === latest && latest > 1) lab.done('tolerate');
        if (stale.length && repair.value) {
          stale.forEach(n => s.packet({ from: client, to: n.m, dur: 0.5, color: 'ok', onArrive() { n.v = best; paint(); } }));
          log.add('Read repair: the client noticed ' + stale.length + ' out-of-date ' + (stale.length > 1 ? 'replicas' : 'replica') + ' and sent v' + best + ' back to them.', 'ok'); lab.done('repair');
        }
      });
    }
    s.onPick(() => nodes.map(n => n.m), mesh => { const n = mesh.userData.node; n.dead = !n.dead; log.add('Node ' + (n.i + 1) + (n.dead ? ' is down.' : ' is back, still holding v' + n.v + '.'), 'warn'); paint(); });
    const bar = lab.controls();
    bar.slider('w', { min: 1, max: 5, step: 1, value: 2 }, v => { w = v; paint(); });
    bar.slider('r', { min: 1, max: 5, step: 1, value: 2 }, v => { r = v; paint(); });
    bar.button('Write', write, 'primary'); bar.button('Read (worst case)', read);
    const repair = bar.toggle('Read repair', false);
    const tiles = lab.tiles(), tSum = tiles.tile('Quorum'), tMean = tiles.tile('Meaning'), tRead = tiles.tile('Last read');
    const log = lab.log();
    lab.note('Five replicas, no leader. Click a replica to take it down. The read button asks the <b>least</b> up-to-date replicas it can, so you see the worst case.');
    paint();
  }

  /* ---------- challenge: one night on call ---------- */
  const SCENARIOS = {
    ledger: {
      title: 'Ticket orders', brief: 'Money and seats move here. One data center. Every confirmed order must survive, and two orders must never both take the same seat.',
      order: true, incidents: [['23:40', 'follower', 'A follower crashes for 10 minutes'], ['02:15', 'hiccup', 'The leader is unreachable for 5 seconds, then fine'], ['04:30', 'leader', 'The leader dies for good']],
      reqs: [['No confirmed order is lost', m => m.lost === 0, true], ['No conflicting orders or split brain', m => !m.split && m.conflicts === 0, true], ['Writes unavailable for under 60 s in total', m => m.down <= 60], ['Typical write latency 50 ms or less', m => m.lat <= 50]]
    },
    feed: {
      title: 'Artist feed', brief: 'Fans read artist posts all day. Huge read traffic, one data center. Losing a handful of likes in a crash is acceptable. Posting must stay fast, and artists must always see their own post after posting.',
      incidents: [['22:10', 'lag', 'Replicas fall 8 seconds behind for two minutes'], ['01:00', 'follower', 'A follower crashes for 10 minutes'], ['03:20', 'hiccup', 'The leader is unreachable for 5 seconds, then fine'], ['05:05', 'leader', 'The leader dies for good']],
      reqs: [['Writes unavailable for under 30 s in total', m => m.down <= 30, true], ['Nobody sees their own post vanish', m => m.vanish === 0, true], ['No split brain', m => !m.split, true], ['Typical write latency 20 ms or less', m => m.lat <= 20], ['The leader serves under 40% of reads', m => m.leaderReads < 40]]
    },
    notes: {
      title: 'Tour notes, two continents', brief: 'Crews on two continents edit shared notes for the Lanterns tour. The undersea link between regions fails for 20 minutes tonight. Both crews must keep working, and nobody\u2019s edit may silently disappear.',
      far: true, incidents: [['23:00', 'lag', 'Replicas fall 8 seconds behind for two minutes'], ['02:00', 'partition', 'The link between the two regions is cut for 20 minutes']],
      reqs: [['Both regions keep accepting writes (under 30 s unavailable)', m => m.down <= 30, true], ['No edit is silently lost', m => m.lost === 0, true], ['Typical write latency 20 ms or less in both regions', m => m.lat <= 20], ['Nobody sees their own note vanish', m => m.vanish === 0]]
    }
  };
  /* Pure model: configuration + scenario -> metrics and a postmortem. No randomness. */
  function simulate(cfg, sc) {
    const m = { lost: 0, down: 0, vanish: 0, split: false, conflicts: 0, lat: 0, leaderReads: 0 }, story = [];
    const quorum = cfg.mode === 'quorum', multi = cfg.mode === 'multi', single = !quorum && !multi;
    const wr = { w1r1: [1, 1], w3r3: [3, 3], w5r1: [5, 1] }[cfg.quorum], w = wr[0], r = wr[1];
    const say = (time, text, tone) => story.push({ time, text, tone });
    m.lat = multi ? 5 : quorum ? { 1: 5, 3: 18, 5: 45 }[w] : { async: 5, semi: 15, sync: 45 }[cfg.mode];
    if (sc.far && (single || (quorum && w > 1))) { m.lat += 140; say('', 'Writes from the far region cross the ocean before they are acknowledged: +140 ms.', 'warn'); }
    m.leaderReads = quorum ? 0 : cfg.reads === 'leader' ? 100 : cfg.reads === 'smart' ? 12 : 0;
    if (sc.order && !single) { m.conflicts += 14; say('', 'With more than one node accepting writes, nothing puts the orders in one sequence. Two orders took the same seat at once.', 'bad'); }
    sc.incidents.forEach(inc => {
      const time = inc[0], kind = inc[1];
      if (kind === 'follower') {
        if (cfg.mode === 'sync') { m.down += 600; say(time, 'Every write waits for every follower. One follower is dead, so all writes hang for 10 minutes.', 'bad'); }
        else if (quorum && w === 5) { m.down += 600; say(time, 'w = 5 needs all five replicas. One is down, so every write fails for 10 minutes.', 'bad'); }
        else if (cfg.mode === 'semi') say(time, 'The synchronous follower died. The leader promotes the other follower to synchronous and carries on.', 'ok');
        else say(time, 'One replica is down. Nothing waits on it, so nobody notices.', 'ok');
      } else if (kind === 'lag') {
        if (quorum) { if (w + r > 5) say(time, 'Replicas lag, but every read quorum overlaps the write quorum. Reads stay fresh.', 'ok'); else { m.vanish += 340; say(time, 'w + r is not more than n. Reads land on replicas that missed the write: 340 people cannot see what they just posted.', 'bad'); } }
        else if (cfg.mode === 'sync') say(time, 'All followers are synchronous, so they cannot lag behind an acknowledged write.', 'ok');
        else if (cfg.reads === 'any') { const v = cfg.mode === 'semi' ? 170 : 340; m.vanish += v; say(time, 'Reads go to any replica. ' + v + ' people post, refresh, and their post is not there.', 'bad'); }
        else if (cfg.reads === 'leader') say(time, 'All reads go to the leader, so lag is invisible. The leader is doing all the work, though.', 'warn');
        else say(time, 'People read their own recent writes from the leader and everything else from a replica at least as fresh as they last saw. Lag is invisible.', 'ok');
      } else if (kind === 'hiccup') {
        if (!single) say(time, 'No single leader to lose contact with. Requests go to other nodes.', 'ok');
        else if (cfg.timeout === 2) {
          m.down += 4;
          if (cfg.mode === 'async') { m.lost += 15; }
          if (!cfg.fencing) { m.split = true; m.conflicts += 60; say(time, 'A 2 s timeout declared a live leader dead. A follower took over, the old leader came back, and for a while both accepted writes. Split brain.', 'bad'); }
          else say(time, 'A 2 s timeout declared a live leader dead and triggered a needless failover. Fencing stopped the old leader from writing when it came back.' + (cfg.mode === 'async' ? ' 15 unreplicated writes were dropped.' : ''), 'warn');
        } else { m.down += 5; say(time, 'The timeout was longer than the hiccup. Writes stalled for 5 seconds and then resumed. No failover.', 'ok'); }
      } else if (kind === 'leader') {
        if (quorum) say(time, 'A replica died. There is no leader to replace, and ' + (w === 5 ? 'but w = 5 means writes fail until it returns.' : 'the remaining replicas still form a quorum.'), w === 5 ? 'bad' : 'ok');
        if (quorum && w === 5) m.down += 600;
        if (!quorum) {
          m.down += cfg.timeout + 2;
          if (cfg.mode === 'async' || multi) { m.lost += 40; say(time, 'Failover after ' + cfg.timeout + ' s. The new leader was behind: 40 acknowledged writes existed only on the dead leader.', 'bad'); }
          else say(time, 'Failover after ' + cfg.timeout + ' s. A follower already held every acknowledged write, so nothing was lost.', cfg.timeout >= 30 ? 'warn' : 'ok');
        }
      } else if (kind === 'partition') {
        if (multi) {
          m.conflicts += 30;
          if (cfg.conflict === 'lww') { m.lost += 30; say(time, 'Both regions kept writing. When the link healed, 30 notes had been edited on both sides. Last write wins kept one edit of each and dropped the other without telling anyone.', 'bad'); }
          else say(time, 'Both regions kept writing. When the link healed, 30 notes had been edited on both sides, and the merge kept both sets of edits.', 'ok');
        } else if (quorum && w === 1) { m.lost += 30; m.vanish += 200; say(time, 'With w = 1 each side kept accepting writes, but nothing decides between the two sides afterwards except timestamps. 30 edits were overwritten.', 'bad'); }
        else { m.down += 1200; say(time, quorum ? 'The smaller side of the split cannot reach a quorum. That region is read-only for 20 minutes.' : 'The far region cannot reach the leader. Nobody there can write for 20 minutes.', 'bad'); }
      }
    });
    return { m, story };
  }
  function simBoss(stage, lab) {
    let scId = 'ledger', playing = false, played = [], runId = 0;
    const head = lab.controls();
    const pickSc = head.choice('', Object.keys(SCENARIOS).map(k => ({ value: k, label: SCENARIOS[k].title })), scId, v => { scId = v; played = []; runId++; playing = false; log.clear(); paintBrief(); out.body.innerHTML = '<p class="note">Choose a design, then run the night.</p>'; });
    const brief = lab.panel('Tonight', '');
    function paintBrief() { const sc = SCENARIOS[scId]; brief.body.innerHTML = '<p style="margin:0 0 8px">' + sc.brief + '</p><ul class="reqs">' + sc.reqs.map(q => '<li>' + q[0] + (q[2] ? ' <small>must have</small>' : '') + '</li>').join('') + '</ul>'; }
    const form = lab.el('div', { class: 'grid2' }); stage.append(form);
    const field = (label, opts, value) => { const f = lab.el('div', { class: 'field' }, lab.el('span', { text: label })); form.append(f); return lab.controls(f).choice('', opts, value); };
    const cMode = field('Replication', [{ value: 'async', label: 'Leader, async' }, { value: 'semi', label: 'Leader, semi-sync' }, { value: 'sync', label: 'Leader, all sync' }, { value: 'quorum', label: 'Leaderless' }, { value: 'multi', label: 'Leader per region' }], 'async');
    const cReads = field('Reads go to', [{ value: 'any', label: 'Any replica' }, { value: 'leader', label: 'Leader only' }, { value: 'smart', label: 'Own writes from leader' }], 'any');
    const cTimeout = field('Failover timeout', [{ value: 2, label: '2 s' }, { value: 10, label: '10 s' }, { value: 30, label: '30 s' }], 10);
    const cFence = field('Fencing', [{ value: true, label: 'On' }, { value: false, label: 'Off' }], false);
    const cQuorum = field('Leaderless quorum (n = 5)', [{ value: 'w1r1', label: 'w1 r1' }, { value: 'w3r3', label: 'w3 r3' }, { value: 'w5r1', label: 'w5 r1' }], 'w1r1');
    const cConflict = field('Conflicts (leader per region)', [{ value: 'lww', label: 'Last write wins' }, { value: 'merge', label: 'Merge' }], 'lww');
    lab.canvas({
      height: 92,
      draw(ctx, w, h) {
        const sc = SCENARIOS[scId], x0 = 30, x1 = w - 30, y = 44, th = lab.theme();
        ctx.strokeStyle = th.line; ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(x0, y); ctx.lineTo(x1, y); ctx.stroke();
        D.text(ctx, '22:00', x0, y + 30, { size: 10.5, color: 'muted' }); D.text(ctx, '06:00', x1, y + 30, { size: 10.5, color: 'muted' });
        sc.incidents.forEach((inc, i) => {
          const hh = +inc[0].slice(0, 2) + inc[0].slice(3) / 60, f = ((hh < 12 ? hh + 24 : hh) - 22) / 8, x = x0 + (x1 - x0) * f, done = played[i];
          ctx.beginPath(); ctx.arc(x, y, 8, 0, 7); ctx.fillStyle = done ? (th[done] || th.muted) : th.panel; ctx.fill(); ctx.strokeStyle = done ? (th[done] || th.muted) : th.muted; ctx.stroke();
          D.text(ctx, inc[0], x, y - 20, { size: 10.5, color: done || 'muted' });
        });
      }
    });
    const run = lab.controls();
    run.button('Run the night', () => {
      if (playing) return; playing = true; played = []; log.clear(); const my = ++runId;
      const sc = SCENARIOS[scId], cfg = { mode: cMode.value, reads: cReads.value, timeout: cTimeout.value, fencing: cFence.value, quorum: cQuorum.value, conflict: cConflict.value };
      const result = simulate(cfg, sc); out.body.innerHTML = '<p class="note">Running…</p>';
      result.story.forEach((ev, i) => lab.after(0.3 + i * 0.75, () => { if (my !== runId) return; log.add((ev.time ? ev.time + '  ' : 'design  ') + ev.text, ev.tone === 'ok' ? 'ok' : ev.tone); const idx = sc.incidents.findIndex(n => n[0] === ev.time); if (idx >= 0) played[idx] = ev.tone; }));
      lab.after(0.6 + result.story.length * 0.75, () => {
        if (my !== runId) return; playing = false; const m = result.m; let hardFail = 0, softFail = 0;
        const rows = sc.reqs.map(q => { const ok = q[1](m); if (!ok) q[2] ? hardFail++ : softFail++; return '<li class="' + (ok ? 'pass' : 'fail') + '">' + q[0] + (q[2] ? ' <small>must have</small>' : '') + '</li>'; }).join('');
        const stars = hardFail ? 0 : softFail === 0 ? 3 : softFail === 1 ? 2 : 1;
        out.body.innerHTML = '<ul class="reqs">' + rows + '</ul><p class="note" style="margin-top:10px">Lost writes <b>' + m.lost + '</b> · write downtime <b>' + m.down + ' s</b> · vanished own writes <b>' + m.vanish + '</b> · conflicts <b>' + m.conflicts + '</b> · write latency <b>' + m.lat + ' ms</b></p>'
          + '<p style="margin:10px 0 0"><b>' + (stars === 3 ? 'Clean night. Three stars.' : stars ? 'You kept the must-haves. ' + stars + (stars > 1 ? ' stars.' : ' star.') + ' Read the postmortem and tighten the design.' : 'A must-have failed. Read the postmortem above, change the design, run it again.') + '</b></p>';
        lab.score(stars, '', scId);
      });
    }, 'primary');
    const log = lab.log({ max: 12 });
    const out = lab.panel('Morning report', '<p class="note">Choose a design, then run the night.</p>');
    paintBrief(); pickSc.set(scId);
  }
  Lab._ch05simulate = simulate; Lab._ch05scenarios = SCENARIOS;

  Lab.chapter({
    id: 'ch05',
    stations: [
      {
        id: 'leader', title: 'One writer, many readers',
        body: `<p>Replication keeps the same data on several machines, so one dead server no longer takes the orders with it. In <span class="term">leader-based replication</span> one node, the leader, accepts every write. It appends each change to its log and sends that log to the <span class="term">followers</span>, which replay it in the same order.</p>`,
        more: `<p>You replicate for three reasons: to survive a dead machine, to spread reads out, and to keep a copy close to the people using it.</p>
<p>The hard part is change. Data that never changed could be copied once. Because every follower replays one ordered log, a follower that was offline knows exactly where it stopped. When it returns it asks for everything after that point.</p>`,
        tasks: [
          { id: 'write3', text: 'Write until every node holds at least three entries', cue: 'Write a value',
            predict: { q: 'A fan buys a ticket and the app sends that one write to the leader. Which nodes end up holding it?', options: ['Only the leader', 'The leader first, then every follower', 'Whichever node is least busy'], answer: 1, why: 'The leader stores the write, then forwards the same log entry to each follower. Followers never take writes from clients.' },
            hint: 'Press <b>Write a value</b> three times and let the packets land.' },
          { id: 'down', text: 'Crash a follower, then write while it is down', cue: ['canvas', 'Write a value'],
            predict: { q: 'One of the three followers has crashed. A new order arrives at the leader. What happens to it?', options: ['It fails until the follower is back', 'It goes through. The crashed follower just misses it.', 'The leader stops too'], answer: 1, why: 'Here the leader does not wait for followers, so a dead one blocks nothing. It only falls behind.' },
            hint: 'Click any follower block in the 3D view so it turns red, then press <b>Write a value</b>.' },
          { id: 'catchup', text: 'Restart that follower and watch it catch up from the log', cue: 'canvas',
            predict: { q: 'A follower restarts several entries behind. Can the leader keep taking new orders while that follower catches up?', options: ['Yes. Catching up runs alongside normal traffic.', 'No. Writes pause until every follower is level.'], answer: 0, why: 'Catching up is the same log, shipped late. The leader keeps appending and the follower keeps chasing until it is level.' },
            hint: 'Crash a follower, press <b>Write a value</b> once or twice, then click the same follower again to restart it.' }
        ],
        check: { q: 'A follower was down for an hour. What does it need from the leader when it restarts?', options: ['A full copy of the whole database', 'Every log entry after the last one it applied', 'Nothing. It starts accepting writes itself.'], answer: 1, why: 'It remembers its log position, so it only needs the entries after that. A full copy is only needed for a brand-new follower.' },
        takeaway: 'One ordered log on the leader, replayed everywhere else. Order is what makes the copies agree.',
        sim: simLeader
      },
      {
        id: 'sync', title: 'Wait for the copy, or not?',
        body: `<p>The leader has stored an order. Does it tell the fan "OK" straight away, or wait until followers confirm they have it too? <span class="term">Asynchronous</span> answers at once. <span class="term">Synchronous</span> waits. The choice decides what an acknowledged order is worth when the leader dies.</p>`,
        more: `<div class="vs"><div><h4>Asynchronous</h4><ul><li class="good">Fast. The slowest follower never holds anyone up.</li><li class="bad">An acknowledged write can vanish if the leader dies before sending it on.</li></ul></div>
<div><h4>Fully synchronous</h4><ul><li class="good">Every follower has every acknowledged write.</li><li class="bad">One slow or dead follower blocks all writes.</li></ul></div>
<div><h4>Semi-synchronous</h4><ul><li class="good">At least two nodes hold each acknowledged write.</li><li class="bad">A bit slower than async. Still fine if one follower dies.</li></ul></div></div>
<p>The ring around a follower marks it as synchronous: the leader waits for it. The crash switch kills the leader at the worst possible moment, right after it answers the client.</p>`,
        tasks: [
          { id: 'lose', text: 'Lose an acknowledged write: asynchronous mode, crash switch on', cue: ['Crash the leader right after it says OK', 'Write'],
            predict: { q: 'Asynchronous mode. The leader says OK to a ticket order, then dies before any follower has it. What happened to the order?', options: ['It is safe. OK means it was saved.', 'It is gone, although the fan was told OK', 'The fan gets an error in place of OK'], answer: 1, why: 'Asynchronous OK means one machine has the write. If that machine dies before forwarding it, the write is lost and the client never finds out.' },
            hint: 'Leave the mode on <b>Asynchronous</b>, tick <b>Crash the leader right after it says OK</b>, then press <b>Write</b>.' },
          { id: 'block', text: 'Make a write hang: fully synchronous with follower B down', cue: ['Fully synchronous', 'Follower B is down', 'Write'],
            predict: { q: 'Fully synchronous mode, and follower B is down. A fan submits an order. What do they see?', options: ['OK, as fast as usual', 'OK, a little slower', 'Nothing. The order hangs until it times out.'], answer: 2, why: 'The leader waits for every follower. With one of them dead the confirmation never comes, so every write stalls.' },
            hint: 'Pick <b>Fully synchronous</b>, tick <b>Follower B is down</b>, press <b>Write</b> and wait about five seconds.' },
          { id: 'semi', text: 'Survive the same crash in semi-synchronous mode', cue: ['Semi-synchronous', 'Crash the leader right after it says OK', 'Write'],
            predict: { q: 'Semi-synchronous mode: the leader waits for one follower before it says OK, then crashes right after. Is the order lost?', options: ['Yes, the same as asynchronous', 'No. One follower already has it.'], answer: 1, why: 'OK was only sent after a follower confirmed, so the write exists on two machines. Losing the leader loses nothing.' },
            hint: 'Pick <b>Semi-synchronous</b>, tick the crash switch, make sure <b>Follower B is down</b> is off, then press <b>Write</b>.' }
        ],
        takeaway: '"OK" from a database means whatever its replication mode makes it mean. Asynchronous OK means one machine has it.',
        sim: simSync
      },
      {
        id: 'failover', title: 'When the leader dies',
        body: `<p>A dead follower costs you little. A dead leader stops every order until another node takes over. That handover is <span class="term">failover</span>. Nobody can see that a node is dead. The others only see silence, so they wait for a <span class="term">timeout</span> and then guess.</p>`,
        more: `<p>Failover has three steps: decide the leader is dead, promote the follower with the longest log, and point everyone at it.</p>
<p>The timeout cuts both ways. Too long, and Stagelark sells nothing while it waits. Too short, and a brief network stall gets a healthy leader replaced.</p>
<ul><li>With asynchronous replication, the new leader may lack the old leader's newest writes. Those are discarded.</li>
<li>A leader that was only cut off can come back still acting as leader. Two leaders taking writes is <span class="term">split brain</span>.</li>
<li><span class="term">Fencing</span> stops that. Each new leader gets a higher epoch number, and every node refuses requests carrying an older one. It does not bring back the discarded writes.</li></ul>`,
        tasks: [
          { id: 'lost', text: 'Crash the leader and lose a confirmed order in the failover', cue: 'Crash the leader',
            predict: { q: 'Replication is asynchronous. Node 2 is 1 order behind the leader and node 3 is 12 behind. The leader crashes. How many confirmed orders are lost?', options: ['None. Followers hold everything the leader confirmed.', '1. The most up-to-date follower takes over.', '12. Failover falls back to the slowest follower.'], answer: 1, why: 'The follower with the longest log is promoted. Anything the old leader confirmed beyond that log was never copied, so it is discarded.' },
            hint: 'Press <b>Crash the leader</b> and wait for the silence bar to reach the timeout.' },
          { id: 'patient', text: 'Ride out a 4 s network hiccup without a failover', cue: ['Failure timeout', 'Network hiccup (4 s)'],
            predict: { q: 'The failure timeout is 5 s. The leader is alive but unreachable for 4 s, then the network recovers. What happens?', options: ['No failover. The followers catch up once the link is back.', 'A follower takes over after 4 s', 'A follower takes over, then hands the lead back'], answer: 0, why: 'The silence ended before the timeout fired, so nobody was promoted. The price of a long timeout is paid when the leader really is dead.' },
            hint: 'Drag <b>Failure timeout</b> to 5 s or more, then press <b>Network hiccup (4 s)</b> and wait.' },
          { id: 'split', text: 'Cause split brain: two nodes acting as leader', cue: ['Reset', 'Failure timeout', 'Network hiccup (4 s)'],
            predict: { q: 'Timeout 3 s, no fencing. The leader is unreachable for 4 s but never crashed. What do you have when the network recovers?', options: ['One leader. The old one notices and steps down.', 'No leader until someone restarts a node', 'Two leaders, both accepting orders'], answer: 2, why: 'A follower was promoted at 3 s. Nothing told the old leader, so it comes back still taking writes. Two logs now grow apart.' },
            hint: 'Press <b>Reset</b>. Drag <b>Failure timeout</b> to 3 s, leave <b>Fencing</b> off, press <b>Network hiccup (4 s)</b> and wait.' },
          { id: 'fence', text: 'Repeat the hiccup with fencing on and end with one leader', cue: ['Reset', 'Fencing (epoch numbers)', 'Network hiccup (4 s)'],
            predict: { q: 'A leader is cut off for 4 s and a follower takes over at 3 s. Fencing is on. The old leader reconnects. What does it do?', options: ['Takes the lead back, because it was leader first', 'Steps down and follows the new leader', 'Keeps taking orders as a second leader'], answer: 1, why: 'Its epoch number is older than the new leader\u2019s, so every node refuses its requests. It steps down. The orders it took while cut off are still discarded.' },
            hint: 'Press <b>Reset</b>. Keep <b>Failure timeout</b> at 3 s, tick <b>Fencing (epoch numbers)</b>, press <b>Network hiccup (4 s)</b> and wait.' }
        ],
        check: { q: 'You shorten the failure timeout from 30 s to 1 s. What do you gain and what do you risk?', options: ['Faster recovery from real crashes, but more failovers that were never needed', 'Fewer lost writes, but slower reads', 'Nothing changes. The timeout only affects followers.'], answer: 0, why: 'A short timeout recovers quickly from real deaths and also fires on every brief stall. Each needless failover risks lost writes and split brain.' },
        takeaway: 'Failover is a guess based on silence. Choose the timeout knowing which mistake hurts more, and fence the old leader.',
        sim: simFailover
      },
      {
        id: 'lag', title: 'Reading from the past',
        body: `<p>Followers can serve reads too, which spreads the load. An asynchronous follower can be behind the leader: milliseconds on a quiet day, seconds during an on-sale. Read from it and you read the past. That gap is <span class="term">replication lag</span>.</p>`,
        more: `<p>Fans report two effects as bugs:</p>
<ul><li><span class="term">My write vanished.</span> A fan buys a ticket, the page reloads from a lagging replica, and My Tickets is empty.</li>
<li><span class="term">Time went backwards.</span> One refresh hits a fresh replica, the next hits a stale one, and a ticket they just saw is gone.</li></ul>
<p>The fixes are routing rules, and each has a cost.</p>
<ul><li>Read a fan's own recent writes from the leader. The leader takes more reads.</li>
<li>Keep each fan on one replica. Time stops running backwards, but that replica can still be stale.</li>
<li>Have the app remember the newest log position it has seen and skip any replica behind it. This fixes both, and the app has to send that position with every read.</li></ul>`,
        tasks: [
          { id: 'vanish', text: 'Buy a ticket, refresh at once, and find My Tickets empty', cue: ['Buy a ticket', 'Refresh My Tickets'],
            predict: { q: 'Replica 2 is 3 s behind the leader. A fan buys a ticket and one second later opens My Tickets, which reads from replica 2. What do they see?', options: ['The ticket. A confirmed write is on every replica.', 'No ticket. The replica has not received it yet.', 'An error, because the replica knows it is behind'], answer: 1, why: 'The leader confirmed the order before replica 2 had it. For the next 3 s that replica answers with the past and does not know it.' },
            hint: 'Press <b>Buy a ticket</b>, then <b>Refresh My Tickets</b> within a second or two. If the read lands on replica 1, refresh again.' },
          { id: 'backward', text: 'Keep refreshing on "Any replica" until the ticket count drops', cue: ['Replica 2 lag', 'Buy a ticket', 'Refresh My Tickets'],
            predict: { q: 'Reads alternate between an up-to-date replica and one that is 6 s behind. A fan who just bought a ticket keeps refreshing My Tickets. What do they see?', options: ['The ticket appears, disappears, then appears again', 'Nothing for 6 s, then the ticket for good', 'The ticket on every refresh'], answer: 0, why: 'Each refresh may land on a different replica. The fresh one shows the ticket and the stale one does not, so the fan watches time run backwards.' },
            hint: 'Drag <b>Replica 2 lag</b> to 6 s. Press <b>Buy a ticket</b>, then <b>Refresh My Tickets</b> three times, about a second apart.' },
          { id: 'fix', text: 'Get three clean refreshes after buying, with replica 2 lagging', cue: ['Track my position', 'Buy a ticket', 'Refresh My Tickets'],
            predict: { q: 'The app now skips any replica that is behind what this fan has already seen. One replica is 3 s behind. The fan buys a ticket and refreshes three times. What do they see?', options: ['The ticket, but every refresh waits 3 s', 'The ticket once, then it disappears again', 'The ticket every time, from a node that is caught up'], answer: 2, why: 'The app sends its last-seen log position with each read. A replica behind that position is skipped, so a fresher replica or the leader answers.' },
            hint: 'Pick <b>Track my position</b> and keep <b>Replica 2 lag</b> at 2 s or more. Press <b>Buy a ticket</b>, then <b>Refresh My Tickets</b> three times.' }
        ],
        takeaway: 'Eventual consistency is a statement about the end state. What fans see on the way there depends on where you send their reads.',
        sim: simLag
      },
      {
        id: 'multi', title: 'Two leaders, one conflict',
        body: `<p>With one leader, every write travels to wherever that leader lives. <span class="term">Multi-leader replication</span> puts a leader in each region. Writes stay local, and each region keeps working when the link between them drops. The price is the <span class="term">conflict</span>: two leaders accept different changes to the same record.</p>`,
        more: `<p>Both writes succeed locally. The conflict only shows up later, when the regions exchange changes, and by then both users have been told OK.</p>
<div class="vs"><div><h4>Last write wins</h4><ul><li class="good">Simple. Everyone ends up with the same value.</li><li class="bad">The other write is thrown away silently.</li></ul></div>
<div><h4>Keep both</h4><ul><li class="good">Nothing is lost.</li><li class="bad">The application, or a person, must resolve it.</li></ul></div>
<div><h4>Merge</h4><ul><li class="good">Automatic and lossless.</li><li class="bad">Only works when the data has a sensible merge, like a set.</li></ul></div></div>
<p>The example is the guest list for one show, edited by Stagelark staff in a West region and an East region.</p>`,
        tasks: [
          { id: 'conflict', text: 'Create a conflict: add a guest on both sides while the link is cut', cue: ['Link between regions', 'West adds a guest', 'East adds a guest'],
            predict: { q: 'Two regions each have a leader, and the link between them is cut. Staff on each side add a different guest to the same list. What happens to the two writes?', options: ['Both succeed. Each leader accepts its own.', 'The second one is rejected as a conflict', 'Both wait until the link is back'], answer: 0, why: 'Each leader takes writes on its own, so both sides are told OK. The clash is only found when the regions exchange changes.' },
            hint: 'Untick <b>Link between regions</b>. Press <b>West adds a guest</b> and <b>East adds a guest</b>, then tick the link again.' },
          { id: 'lww', text: 'Lose a guest to last write wins', cue: ['Last write wins', 'Link between regions', 'West adds a guest', 'East adds a guest'],
            predict: { q: 'Two leaders resolve conflicts by last write wins. While the link was cut, West added a guest and then East added another. The link returns. Who is on the list?', options: ['Both new guests', 'Only East\u2019s guest. West\u2019s is dropped without notice.', 'Neither, until a person picks a version'], answer: 1, why: 'Last write wins keeps the version with the later timestamp and discards the other. Nobody is told, so West\u2019s guest is turned away at the door.' },
            hint: 'Pick <b>Last write wins</b>. Untick <b>Link between regions</b>, add a guest on each side, then tick the link again.' },
          { id: 'merge', text: 'Repeat the conflict with Merge and lose nobody', cue: ['Merge', 'Link between regions', 'West adds a guest', 'East adds a guest'],
            predict: { q: 'Two leaders each added a different guest to one list while cut off from each other. Conflicts are merged as a set union. What ends up on the list?', options: ['Whichever guest was added last', 'Two versions for a person to choose between', 'Both guests, on both sides'], answer: 2, why: 'A union keeps everything either side has, so adds never clash. It only suits data with a sensible merge: a guest removed on one side would reappear.' },
            hint: 'Pick <b>Merge</b>. Untick <b>Link between regions</b>, add a guest on each side, then tick the link again.' }
        ],
        takeaway: 'More than one leader means conflicts are normal operation. Decide how they resolve before the first one happens.',
        sim: simMulti
      },
      {
        id: 'quorum', title: 'No leader at all',
        body: `<p><span class="term">Leaderless replication</span> has no leader to lose. The client sends each write to all <code>n</code> replicas and counts it done when <code>w</code> confirm. A read waits for <code>r</code> answers and keeps the newest. When <code>w + r &gt; n</code>, at least one answer is fresh.</p>`,
        more: `<p>Why the rule works: the <code>r</code> nodes you read from and the <code>w</code> nodes that took the latest write add up to more than <code>n</code>, so they share at least one node. <code>w</code> and <code>r</code> are the write and read <span class="term">quorums</span>.</p>
<ul><li>Lower <code>w</code> or <code>r</code>: that operation is faster and survives more dead nodes.</li><li>Higher: slower, and it fails sooner when nodes are down.</li></ul>
<p>Nodes that missed a write get fixed later. One way is <span class="term">read repair</span>: a reader that sees an old version on some replica writes the newer one back. A value nobody reads is never repaired this way.</p>`,
        tasks: [
          { id: 'stale', text: 'Get a stale read with w = 2 and r = 2', cue: ['Write', 'Read (worst case)'],
            predict: { q: 'Five replicas, no leader. A write is confirmed by 2 of them. A read then asks 2 replicas and keeps the newest answer. Can the read miss the write?', options: ['No. A confirmed write shows up in every read.', 'Yes. Both replicas asked may have missed it.'], answer: 1, why: '2 + 2 is not more than 5, so the read can land on two nodes the write never reached. Then no answer holds the new version.' },
            hint: 'Leave <b>w</b> and <b>r</b> at 2. Press <b>Write</b>, then <b>Read (worst case)</b>.' },
          { id: 'overlap', text: 'Raise w and r to 3, write, and get a fresh read', cue: ['w', 'r', 'Write', 'Read (worst case)'],
            predict: { q: 'Five replicas, w = 3 and r = 3. A write lands on three replicas. A read then asks the three most out-of-date replicas it can find. What comes back?', options: ['The new version. At least one of the three has it.', 'The old version, since two of three answers are old', 'An error, because the answers disagree'], answer: 0, why: 'Only two replicas missed the write, so any three must include one that has it. The read keeps the newest answer and ignores the rest.' },
            hint: 'Drag <b>w</b> to 3 and <b>r</b> to 3. Press <b>Write</b>, then <b>Read (worst case)</b>.' },
          { id: 'tolerate', text: 'Take two replicas down, then still write and read', cue: ['canvas', 'Write', 'Read (worst case)'],
            predict: { q: 'Five replicas, w = 3 and r = 3. Two replicas are down. A write arrives. Does it succeed?', options: ['No. A write needs all five replicas.', 'Yes. Any two confirmations are enough.', 'Yes, but only if all three live replicas confirm'], answer: 2, why: 'w = 3 needs three confirmations and exactly three replicas are left. It works with no slack: lose one more and writes fail.' },
            hint: 'Set <b>w</b> and <b>r</b> to 3. Click two replicas in the 3D view so they turn red. Press <b>Write</b>, then <b>Read (worst case)</b>.' },
          { id: 'repair', text: 'Turn on read repair and watch a read fix stale replicas', cue: ['Read repair', 'Write', 'Read (worst case)'],
            predict: { q: 'Leaderless replication with read repair on. A read gets the new version from one replica and an old version from two others. What happens to those two?', options: ['They stay stale until the next write reaches them', 'The reader writes the newer version back to them', 'They are dropped from the cluster as faulty'], answer: 1, why: 'The reader already holds the newest version, so it sends it to the stale replicas it heard from. Replicas that nobody reads stay stale.' },
            hint: 'Tick <b>Read repair</b>. With <b>w</b> and <b>r</b> at 3 and all five replicas up, press <b>Write</b>, then <b>Read (worst case)</b>.' }
        ],
        check: { q: 'n = 5. Which setting survives two dead replicas for both reads and writes and still never returns stale data?', options: ['w = 5, r = 1', 'w = 3, r = 3', 'w = 2, r = 2'], answer: 1, why: '3 + 3 > 5 guarantees overlap, and both need only three live replicas. w = 5 fails as soon as one node is down. 2 + 2 does not overlap.' },
        takeaway: 'w + r > n buys fresh reads. How you split w and r decides which operation pays for it.',
        sim: simQuorum
      },
      {
        id: 'boss', kind: 'challenge', title: 'One night on call',
        body: `<p>Three Stagelark systems, three definitions of "working". For each one, pick a replication design, run the night, and read what the incidents did to it. No single design passes all three.</p>`,
        more: `<p>Requirements marked <b>must have</b> cost you every star if they fail. Each of the others costs one star.</p>
<p>The postmortem log names the choice behind each outcome. Change one setting at a time and run the night again. A design that is perfect for ticket orders fails the tour notes.</p>`,
        levels: [{ id: 'ledger', title: 'Ticket orders' }, { id: 'feed', title: 'Artist feed' }, { id: 'notes', title: 'Tour notes, two continents' }],
        sim: simBoss
      }
    ]
  });
})();
