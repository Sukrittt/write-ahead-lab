/* Chapter 11: Stream processing.
   Stagelark, year 3: every ticket sale, door scan and seat hold is an event, and the answers are wanted within seconds. */
(function () {
  'use strict';
  const D = Lab.draw;
  const plural = (n, one, many) => n + ' ' + (n === 1 ? one : many || one + 's');

  /* ---------- station 1: a queue broker, overload and redelivery (2D) ---------- */
  function simQueue(stage, lab) {
    const CAP = 6, WORK = 1, LIMIT = 400, BUF = 40;
    let q, next, acc, dropped, blocked, late, maxDone, doneList, cons, pending, flash, said, ended, held;
    let now = 0, rate = 1.5, policy = 'buffer', paintT = 0;
    function reset() {
      q = []; next = 1; acc = 0; dropped = 0; blocked = 0; late = 0; maxDone = 0; doneList = []; pending = []; flash = null; said = {}; ended = false; held = false;
      cons = [{ name: 'A', msg: null, t: 0, dead: 0, x: 0, y: 0 }, { name: 'B', msg: null, t: 0, dead: 0, x: 0, y: 0 }];
    }
    reset();
    function crash(c) {
      if (c.dead > 0) return;
      c.dead = 4;
      if (c.msg) {
        const m = c.msg; c.msg = null; m.re = true; pending.push({ m, t: 0.7 });
        log.add('Consumer ' + c.name + ' crashed holding sale #' + m.id + '. It never acknowledged that sale, so the broker has not deleted it.', 'warn');
      } else log.add('Consumer ' + c.name + ' crashed with nothing in hand. No sale is affected.', 'warn');
    }
    function finish(c) {
      const m = c.msg, before = maxDone, bad = m.id < maxDone; c.msg = null;
      maxDone = Math.max(maxDone, m.id);
      doneList.push({ id: m.id, bad, re: m.re }); if (doneList.length > 30) doneList.shift();
      if (bad) late++;
      if (!m.re) return;
      if (bad) { log.add('Consumer ' + c.name + ' handled the redelivered sale #' + m.id + ' after #' + before + ' had already gone through. Nothing was lost, and the sequence is broken.', 'bad'); lab.done('reorder'); }
      else log.add('Consumer ' + c.name + ' handled the redelivered sale #' + m.id + '. No newer sale had gone through yet, so the sequence survived this time.', 'ok');
    }
    function tick(dt) {
      now += dt;
      for (let i = pending.length - 1; i >= 0; i--) {
        const p = pending[i]; p.t -= dt;
        if (p.t <= 0) { pending.splice(i, 1); q.unshift(p.m); log.add('Redelivery: sale #' + p.m.id + ' goes back to the front of the queue for whichever consumer is free next.', 'accent'); }
      }
      held = false;
      if (!ended) {
        acc += dt * rate;
        while (acc >= 1) {
          const full = q.length >= CAP;
          if (full && (policy === 'push' || (policy === 'buffer' && q.length >= BUF))) { acc = 1; held = true; break; }
          acc -= 1;
          if (full && policy === 'drop') {
            dropped++; flash = { id: next, t: 1.2 }; lab.done('drop');
            if (dropped === 1 || dropped % 12 === 0) log.add('The queue is full, so sale #' + next + ' was thrown away. The live seat map never hears about that seat. Dropped so far: ' + dropped + '.', 'bad');
          } else q.push({ id: next, born: now });
          if (++next > LIMIT) { ended = true; log.add('The recording ends at ' + LIMIT + ' sales. Press Reset to run it again.'); break; }
        }
      }
      if (held && policy === 'push') {
        blocked += dt;
        if (!said.push) { said.push = true; log.add('The queue is full and the broker refuses new sales. Checkout holds on to them and waits. Nothing is lost, and every fan waits longer to pay.', 'accent'); }
        if (blocked >= 2) lab.done('push');
      }
      if (held && policy === 'buffer' && !said.cap) { said.cap = true; log.add('The backlog reached ' + BUF + ' sales, the limit of this demo. A real broker would be running out of memory or disk about now.', 'bad'); }
      cons.forEach(c => {
        if (c.dead > 0) { c.dead -= dt; if (c.dead <= 0) { c.dead = 0; log.add('Consumer ' + c.name + ' restarted and asks the broker for work.', 'ok'); } return; }
        if (!c.msg && q.length) { c.msg = q.shift(); c.t = 0; }
        if (c.msg) { c.t += dt; if (c.t >= WORK) finish(c); }
      });
      if (flash) { flash.t -= dt; if (flash.t <= 0) flash = null; }
    }
    lab.canvas({
      height: 280,
      draw(ctx, w, h, t, dt) {
        tick(dt);
        const th = lab.theme(), px = Math.max(40, w * 0.09), py = 104, cx = w - Math.max(52, w * 0.13);
        cons[0].x = cons[1].x = cx; cons[0].y = 56; cons[1].y = 152;
        const q1 = cx - 42, sw = Math.min(40, (q1 - px - 36) / CAP), qa = q1 - sw * CAP, qm = (qa + q1) / 2;
        D.arrow(ctx, px + 24, py, qa - 6, py, { color: held ? 'bad' : 'line', dash: held ? [3, 5] : null });
        cons.forEach(c => D.arrow(ctx, q1 + 3, py + (c.y < py ? -8 : 8), c.x - 24, c.y + (c.y < py ? 14 : -14), { dash: c.dead > 0 ? [3, 5] : null }));
        for (let i = 0; i < CAP; i++) {
          const m = q[i], x = q1 - (i + 1) * sw;
          D.box(ctx, x + 1.5, py - 17, sw - 3, 34, { label: m ? String(m.id) : null, size: 11, r: 5, stroke: m ? (m.re ? 'hot' : 'ink') : 'line', dash: m ? null : [3, 4], fill: m ? 'panel' : 'bg' });
        }
        D.text(ctx, 'queue, room for ' + CAP, qm, py + 30, { size: 10.5, color: 'muted' });
        if (flash) D.text(ctx, 'dropped #' + flash.id, qm, py - 30, { size: 11, color: 'bad', weight: 600 });
        else if (held) D.text(ctx, policy === 'push' ? 'full: checkout must wait' : 'buffer limit reached', qm, py - 30, { size: 11, color: 'accent', weight: 600 });
        else if (q.length > CAP) D.text(ctx, '+' + (q.length - CAP) + ' more buffered', qm, py - 30, { size: 11, color: 'warn', weight: 600 });
        pending.forEach(p => D.pill(ctx, '#' + p.m.id, (q1 + cx) / 2 - 2, py, { bg: 'hot', fg: 'bg', size: 10.5 }));
        D.node(ctx, px, py, 20, { label: 'web', sub: 'checkout', stroke: held ? 'bad' : 'ink' });
        cons.forEach(c => {
          D.node(ctx, c.x, c.y, 22, { dead: c.dead > 0, label: c.msg ? String(c.msg.id) : '', sub: 'consumer ' + c.name, stroke: c.msg ? (c.msg.re ? 'hot' : 'accent') : 'ink' });
          if (c.msg) { ctx.beginPath(); ctx.arc(c.x, c.y, 27, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * Math.min(c.t / WORK, 1)); ctx.strokeStyle = th.accent2; ctx.lineWidth = 3; ctx.stroke(); }
        });
        D.text(ctx, 'handled in this sequence (newest on the right)', 12, h - 56, { align: 'left', size: 10.5, color: 'muted' });
        const n = Math.max(1, Math.floor((w - 24) / 34)), show = doneList.slice(-n);
        show.forEach((d, i) => D.pill(ctx, String(d.id), 12 + 15 + i * 34, h - 28, { bg: d.bad ? 'bad' : d.re ? 'hot' : 'panel2', fg: d.bad || d.re ? 'bg' : 'ink', size: 10.5 }));
        paintT -= dt;
        if (paintT <= 0) {
          paintT = 0.15;
          const age = q.length ? now - q[0].born : 0;
          tWait.set(String(q.length), q.length > CAP ? 'warn' : ''); tAge.set(age.toFixed(1) + ' s', age > 3 ? 'warn' : '');
          tDrop.set(String(dropped), dropped ? 'bad' : 'ok'); tBlock.set(blocked.toFixed(1) + ' s', blocked ? 'warn' : ''); tLate.set(String(late), late ? 'bad' : 'ok');
        }
      },
      onClick(x, y) { cons.forEach(c => { if (Math.hypot(c.x - x, c.y - y) < 30) crash(c); }); }
    });
    const bar = lab.controls();
    bar.slider('Sales per second', { min: 0.5, max: 4, step: 0.5, value: 1.5 }, v => { rate = v; });
    bar.choice('When full', [{ value: 'buffer', label: 'Buffer' }, { value: 'drop', label: 'Drop' }, { value: 'push', label: 'Push back' }], 'buffer', v => { policy = v; said = {}; });
    const bar2 = lab.controls();
    bar2.button('Crash consumer A', () => crash(cons[0]), 'danger');
    bar2.button('Reset', () => { reset(); log.clear(); });
    const tiles = lab.tiles(), tWait = tiles.tile('Waiting', '0'), tAge = tiles.tile('Oldest has waited', '0 s'), tDrop = tiles.tile('Dropped', '0'), tBlock = tiles.tile('Checkout held up', '0 s'), tLate = tiles.tile('Out of sequence', '0');
    const log = lab.log();
    lab.note('Each consumer needs 1 second per sale, so the pair can clear 2 a second. A crashed consumer restarts after 4 seconds. You can also click a consumer to crash it.');
  }

  /* ---------- station 2: a partitioned log with offsets and consumer groups (3D) ---------- */
  function simLog(stage, lab) {
    const narrow = (stage.clientWidth || 600) < 480, k = narrow ? 1.75 : 1;
    const s = lab.scene3d({ height: 400, camera: [0.9 * k, 8.3 * k, 7.4 * k], target: [0, 0, -0.5], grid: false });
    if (!s) return;
    const MAXN = 10, DX = 0.72, X0 = -(MAXN - 1) * DX / 2, LZ = [-2.6, 0, 2.6];
    const SHOWS = [{ name: 'A', color: 'accent', p: 0 }, { name: 'B', color: 'accent2', p: 1 }, { name: 'C', color: 'hot', p: 2 }, { name: 'D', color: 'warn', p: 0 }];
    const SEQ = [0, 1, 2, 3, 0, 2, 1, 0, 3, 1, 2, 0];
    const parts = LZ.map(z => {
      s.box({ size: [MAXN * DX + 0.3, 0.08, 1.25], pos: [0, 0.04, z], color: 'panel2' });
      return { z, msgs: [], left: s.label('', [X0 + 0.9, 0.2, z - 1.25], { tone: 'plain' }), right: s.label('', [X0 + MAXN * DX - 2.1, 0.2, z - 1.25]) };
    });
    function makeMarks(color, dz) {
      return parts.map(pt => { const m = s.sphere({ r: 0.15, pos: [X0 - DX / 2, 0.9, pt.z + dz], color }); s.cyl({ r: 0.03, h: 0.82, pos: [0, -0.43, 0], color, parent: m }); return { m, off: 0 }; });
    }
    function dropMarks(g) { g.forEach(mk => { mk.m.children.slice().forEach(c => s.remove(c)); s.remove(mk.m); }); }
    const bill = makeMarks('ink', -0.25);
    let dash = null, idle = null, total = 0, seqAt = 0, billed = 0, workers = 1, running = true, rr = [0, 0, 0], rewound = false, replayed = 0;
    function append(quiet) {
      for (let tries = 0; tries < SEQ.length; tries++) {
        const c = SHOWS[SEQ[seqAt++ % SEQ.length]], pt = parts[c.p];
        if (pt.msgs.length >= MAXN) continue;
        pt.msgs.push(s.box({ size: [0.56, 0.46, 0.9], pos: [X0 + pt.msgs.length * DX, 0.31, pt.z], color: c.color }));
        total++;
        if (!quiet) log.add('A sale for show ' + c.name + '. Its key hashes to partition ' + c.p + ', where the sale gets offset ' + (pt.msgs.length - 1) + '.', 'ink');
        return true;
      }
      if (!quiet) log.add('Every partition is full in this demo (10 sales each). Press Reset to clear the log.', 'warn');
      return false;
    }
    const lag = g => g.reduce((n, mk, p) => n + parts[p].msgs.length - mk.off, 0);
    function paint() {
      const n = Math.min(workers, 3), bl = lag(bill), dl = dash ? lag(dash) : 0;
      parts.forEach((pt, p) => {
        pt.left.set(narrow ? 'p' + p + ' · w' + (p % n + 1) : 'partition ' + p + ' · worker ' + (p % n + 1));
        pt.right.set((narrow ? 'mail ' : 'email ') + bill[p].off + (dash ? (narrow ? ' · map ' : ' · seat map ') + dash[p].off : '') + ' of ' + pt.msgs.length);
        pt.right.tone(bill[p].off < pt.msgs.length ? 'warn' : 'ok');
      });
      tTotal.set(String(total)); tBill.set(String(bl), bl ? 'warn' : 'ok'); tDash.set(dash ? String(dl) : 'not started', dash ? (dl ? 'warn' : 'ok') : '');
      tCharge.set(String(billed), billed > total ? 'bad' : '');
      if (total >= 12 && bl === 0) lab.done('catch');
      if (dash && total >= 6 && dl === 0) lab.done('second');
      if (rewound && replayed >= 5 && bl === 0) lab.done('rewind');
    }
    function readTick() {
      if (running) {
        const n = Math.min(workers, 3);
        for (let wk = 0; wk < n; wk++) {
          const mine = [0, 1, 2].filter(p => p % n === wk);
          for (let i = 0; i < mine.length; i++) {
            const p = mine[(rr[wk] + i) % mine.length], mk = bill[p];
            if (mk.off < parts[p].msgs.length) { mk.off++; billed++; if (rewound) replayed++; rr[wk] = (rr[wk] + i + 1) % mine.length; break; }
          }
        }
      }
      if (dash) dash.forEach((mk, p) => { if (mk.off < parts[p].msgs.length) mk.off++; });
      paint();
    }
    s.onFrame(() => { [bill, dash].forEach(g => { if (g) g.forEach(mk => { mk.m.position.x += (X0 + mk.off * DX - DX / 2 - mk.m.position.x) * 0.2; }); }); });
    function setWorkers(v) {
      workers = v; rr = [0, 0, 0];
      if (idle) { idle.remove(); idle = null; }
      if (v === 4) { idle = s.label(narrow ? 'w4 · idle' : 'worker 4 · no partition left to read', [0, 0.2, 4.3], { tone: 'warn' }); lab.done('idle'); }
      log.add(v === 4 ? 'Rebalance: workers 1 to 3 take one partition each. Worker 4 gets nothing. A group cannot use more workers than there are partitions.'
        : v === 1 ? 'Rebalance: one worker reads all three partitions in turn.' : 'Rebalance: the three partitions are shared among ' + v + ' workers. Each partition has exactly one reader.', v === 4 ? 'warn' : 'accent');
      paint();
    }
    function reset() {
      parts.forEach(pt => { pt.msgs.forEach(m => s.remove(m)); pt.msgs = []; });
      bill.forEach(mk => { mk.off = 0; });
      if (dash) { dropMarks(dash); dash = null; }
      total = 0; seqAt = 0; billed = 0; rewound = false; replayed = 0;
      for (let i = 0; i < 5; i++) append(true);
      paint();
    }
    const bar = lab.controls();
    bar.button('Sell a ticket', () => { append(false); paint(); }, 'primary');
    bar.button('Sell six tickets', () => { let n = 0; for (let i = 0; i < 6; i++) if (append(true)) n++; log.add(n ? plural(n, 'sale') + ' appended. The same show always lands in the same partition.' : 'Every partition is full in this demo. Press Reset to clear the log.', n ? 'ink' : 'warn'); paint(); });
    bar.button('Start seat map group', () => {
      if (dash) { log.add('The seat map group is already reading.'); return; }
      dash = makeMarks('ok', 0.25);
      log.add('A second group, seat map, starts at offset 0 in every partition with offsets of its own. The email group is not affected in any way.', 'ok'); paint();
    });
    bar.button('Rewind email to 0', () => {
      bill.forEach(mk => { mk.off = 0; }); rewound = true; replayed = 0;
      log.add('Email offsets set back to 0. Nothing was ever deleted, so the group reads every sale again. It also emails every fan again, unless the email service can cope with repeats.', 'warn'); paint();
    });
    const bar2 = lab.controls();
    bar2.slider('Email workers', { min: 1, max: 4, step: 1, value: 1 }, setWorkers);
    bar2.toggle('Email group running', true, v => { running = v; log.add(v ? 'The email group is back and continues from its saved offsets.' : 'The email group is stopped. The log keeps accepting sales and holds them until it returns.', v ? 'ok' : 'warn'); });
    bar2.button('Reset', () => { reset(); log.clear(); });
    const tiles = lab.tiles(), tTotal = tiles.tile('Sales in the log'), tBill = tiles.tile('Email lag'), tDash = tiles.tile('Seat map lag'), tCharge = tiles.tile('Emails sent');
    const log = lab.log();
    lab.note('Each box is one sale and its color is the show: two shows hash to partition 0, one each to 1 and 2. A ball on a post is a group\u2019s offset (dark for email, green for seat map). Everything to its left has been read.' + (narrow ? ' Labels: p = partition, w = email worker.' : ''));
    reset();
    lab.every(0.6, readTick);
  }

  /* ---------- station 3: dual writes, change data capture and compaction (2D) ---------- */
  function simCdc(stage, lab) {
    const POOL = ['Old Mill', 'Harbor', 'Tannery', 'Foundry', 'Granary', 'Armory', 'Atrium', 'Loft'], KEYS = ['14', '9'];
    const net = lab.packets(), A = { x: 0, y: 0 }, B = { x: 0, y: 0 }, DBp = { x: 0, y: 0 }, IXp = { x: 0, y: 0 }, DBc = { x: 0, y: 0 }, IXc = { x: 0, y: 0 };
    let db, idx, clog, nextOff, idxOff, shipping, busy, races, prop, compacted, rebuilding, raced, mode = 'dual', slow = true;
    function reset() {
      net.clear(); db = { 14: 'Cellar', 9: 'Depot' }; idx = { 14: 'Cellar', 9: 'Depot' };
      clog = [{ off: 0, key: '14', val: 'Cellar' }, { off: 1, key: '9', val: 'Depot' }]; nextOff = 2; idxOff = 2;
      shipping = false; busy = 0; races = 0; prop = null; compacted = false; rebuilding = false; raced = false;
    }
    reset();
    const disagree = () => KEYS.filter(key => db[key] !== idx[key]).length;
    const behind = () => clog.filter(e => e.off >= idxOff).length;
    function compact(auto) {
      const last = {}; clog.forEach(e => { last[e.key] = e.off; });
      const before = clog.length; clog = clog.filter(e => last[e.key] === e.off);
      const gone = before - clog.length;
      if (!gone) { if (!auto) log.add('Nothing to compact: every show appears only once in the log.'); return; }
      compacted = true;
      log.add((auto ? 'The log reached nine entries, so the broker compacted it in the background: ' : 'Compacted: ') + (gone === 1 ? '1 older entry was' : gone + ' older entries were') + ' removed. The newest value of every show is still there.', 'accent');
    }
    function dbWrite(key, val) { db[key] = val; clog.push({ off: nextOff++, key, val }); if (clog.length > 8) compact(true); }
    function settle() {
      if (busy > 0) return;
      const d = disagree();
      if (mode === 'dual') {
        if (!raced || !prop) return;
        raced = false;
        if (d) { log.add('Show ' + prop.key + ': the database ended on "' + db[prop.key] + '" and the index on "' + idx[prop.key] + '". Every write succeeded, no error was raised, and nothing will ever bring the two back together.', 'bad'); lab.done('diverge'); }
        else log.add('This time both systems happened to see the two writes in the same order. That was timing, and timing changes.', 'warn');
      } else if (!behind()) {
        if (raced) { raced = false; log.add('The index applied both changes in the order the database committed them. The two systems agree.', 'ok'); if (slow) lab.done('cdc'); }
        if (rebuilding) {
          rebuilding = false;
          log.add('Index rebuilt from ' + plural(clog.length, 'log entry', 'log entries') + '. Compaction keeps the newest value of every key, so a compacted log is still a complete copy.', 'ok');
          if (compacted && !d) lab.done('rebuild');
        }
      }
    }
    function race() {
      if (busy > 0) return;
      const key = KEYS[races % 2], a = POOL[(races * 2) % POOL.length], b = POOL[(races * 2 + 1) % POOL.length];
      races++; prop = { key, a, b }; raced = true;
      log.add('Both clients move show ' + key + ' at the same moment: A to "' + a + '", B to "' + b + '".', 'ink');
      if (mode === 'dual') {
        busy = 4;
        net.send({ from: A, to: DBp, dur: 0.5, color: 'accent', onArrive() { dbWrite(key, a); busy--; net.send({ from: A, to: IXp, dur: slow ? 1.7 : 0.45, color: 'accent', onArrive() { idx[key] = a; busy--; settle(); } }); } });
        net.send({ from: B, to: DBp, dur: 0.8, color: 'hot', onArrive() { dbWrite(key, b); busy--; net.send({ from: B, to: IXp, dur: 0.5, color: 'hot', onArrive() { idx[key] = b; busy--; settle(); } }); } });
      } else {
        busy = 2;
        net.send({ from: A, to: DBp, dur: 0.5, color: 'accent', onArrive() { dbWrite(key, a); busy--; settle(); } });
        net.send({ from: B, to: DBp, dur: 0.8, color: 'hot', onArrive() { dbWrite(key, b); busy--; settle(); } });
      }
    }
    lab.canvas({
      height: w => (w < 520 ? 348 : 308),
      draw(ctx, w, h, t, dt) {
        if (mode === 'cdc' && !shipping) {
          const e = clog.find(en => en.off >= idxOff);
          if (e) { shipping = true; net.send({ from: DBc, to: IXc, dur: 0.5, color: 'accent2', r: 6, onArrive() { idx[e.key] = e.val; idxOff = e.off + 1; shipping = false; settle(); } }); }
        }
        net.update(dt);
        const bw = Math.min(200, w * 0.46), bx = w - bw - 12, bh = 62, dual = mode === 'dual';
        A.x = B.x = Math.max(38, w * 0.11); A.y = 46; B.y = 162;
        DBp.x = IXp.x = bx - 2; DBp.y = 22 + bh / 2; IXp.y = 138 + bh / 2; DBc.x = IXc.x = bx + bw / 2; DBc.y = 22 + bh; IXc.y = 138;
        D.arrow(ctx, A.x + 22, A.y, bx - 6, DBp.y - 8); D.arrow(ctx, B.x + 22, B.y - 8, bx - 6, DBp.y + 10);
        if (dual) { D.arrow(ctx, A.x + 22, A.y + 8, bx - 6, IXp.y - 10); D.arrow(ctx, B.x + 22, B.y, bx - 6, IXp.y + 8); }
        else { D.arrow(ctx, DBc.x, DBc.y + 2, IXc.x, IXc.y - 4, { color: 'accent2', width: 2 }); D.text(ctx, 'in log order', DBc.x + 9, (DBc.y + IXc.y) / 2, { align: 'left', size: 10.5, color: 'accent2' }); }
        net.draw(ctx);
        const store = (y, title, data, tone) => {
          D.box(ctx, bx, y, bw, bh, { stroke: tone, width: tone === 'bad' ? 2.5 : 1.5 });
          D.text(ctx, title, bx + 10, y + 13, { align: 'left', size: 10.5, color: 'muted' });
          KEYS.forEach((key, i) => D.text(ctx, 'show ' + key + ': ' + (data[key] || '(empty)'), bx + 10, y + 31 + i * 17, { align: 'left', size: 12, weight: 600, color: data[key] === db[key] ? 'ink' : 'bad' }));
        };
        store(22, 'database', db, 'accent'); store(138, 'search index', idx, disagree() ? 'bad' : 'line');
        D.node(ctx, A.x, A.y, 19, { label: 'A', sub: 'client A', stroke: 'accent' }); D.node(ctx, B.x, B.y, 19, { label: 'B', sub: 'client B', stroke: 'hot' });
        if (prop) { D.pill(ctx, prop.a, Math.max(A.x, 40), A.y + 52, { bg: 'panel2', size: 10.5 }); D.pill(ctx, prop.b, Math.max(B.x, 40), B.y + 52, { bg: 'panel2', size: 10.5 }); }
        const y0 = 240, n = Math.max(1, Math.floor((w - 20) / 62));
        D.text(ctx, 'database change log · ' + (dual ? 'nobody reads it' : 'read by the index'), 12, y0, { align: 'left', size: 10.5, color: dual ? 'muted' : 'accent2' });
        const last = {}; clog.forEach(e => { last[e.key] = e.off; });
        clog.forEach((e, i) => {
          const old = last[e.key] !== e.off, read = !dual && e.off < idxOff;
          D.box(ctx, 12 + (i % n) * 62, y0 + 14 + Math.floor(i / n) * 40, 58, 34, { label: 'show ' + e.key, sub: e.val, size: 11, stroke: read ? 'accent2' : old ? 'muted' : 'ink', dash: old ? [3, 3] : null, ink: old ? 'muted' : 'ink', fill: old ? 'bg' : 'panel' });
        });
        const d = disagree(), bh2 = behind();
        tDis.set(busy > 0 ? '…' : d + ' of 2', busy > 0 ? '' : d ? 'bad' : 'ok'); tLog.set(String(clog.length));
        tBehind.set(dual ? 'not reading' : plural(bh2, 'entry', 'entries'), dual ? '' : bh2 ? 'warn' : 'ok');
      }
    });
    const bar = lab.controls();
    bar.choice('', [{ value: 'dual', label: 'App writes to both' }, { value: 'cdc', label: 'Database change log' }], 'dual', v => {
      mode = v; net.clear(); busy = 0; shipping = false; raced = false; rebuilding = false;
      if (v === 'cdc') { idxOff = clog.length ? clog[0].off : nextOff; log.add('Clients now write to the database only. The index reads the database\u2019s change log from its oldest entry and applies each change in log order. The slow link no longer matters.', 'accent'); }
      else log.add('Back to dual writes: each client writes to the database and then to the index. The change log is still written, and nobody reads it.', 'warn');
    });
    bar.button('Both clients move a show', race, 'primary');
    const bar2 = lab.controls();
    bar2.toggle('Client A has a slow link to the search index', true, v => { slow = v; });
    bar2.button('Compact the log', () => compact(false));
    bar2.button('Rebuild the index', () => {
      if (mode !== 'cdc') { log.add('With dual writes there is nothing to rebuild from. Switch to the change log first.', 'warn'); return; }
      net.clear(); busy = 0; shipping = false; raced = false; idx = {}; idxOff = clog.length ? clog[0].off : nextOff; rebuilding = true;
      log.add('The index was wiped. A fresh reader starts at the oldest entry still in the log.', 'ink');
    });
    bar2.button('Reset', () => { reset(); log.clear(); });
    const tiles = lab.tiles(), tDis = tiles.tile('Shows that disagree'), tLog = tiles.tile('Change log entries'), tBehind = tiles.tile('Index is behind by');
    const log = lab.log();
    lab.note('Dashed log entries have been replaced by a newer entry for the same show. Compaction is allowed to remove them.');
  }

  /* ---------- station 4: event time and processing time (2D) ---------- */
  function simTime(stage, lab) {
    const MINS = 12, RUN = 10, PER = 3, TRUE = PER * 2, net = lab.packets();
    const b7 = { x: 0, y: 0 }, b12 = { x: 0, y: 0 }, srv = { x: 0, y: 0 };
    let minute, arr, ev, evLate, held, total, offline = false, skew = false;
    function reset() { net.clear(); minute = 0; total = 0; held = []; arr = new Array(MINS + 1).fill(0); ev = new Array(MINS + 1).fill(0); evLate = new Array(MINS + 1).fill(0); }
    reset();
    function deliver(stamp, at) { arr[at]++; if (stamp <= MINS) { ev[stamp]++; if (stamp < at) evLate[stamp]++; } }
    function paint() {
      const rev = evLate.filter(v => v > 0).length;
      tTotal.set(String(total)); tHeld.set(String(held.length), held.length ? 'warn' : 'ok'); tRev.set(String(rev), rev ? 'warn' : '');
    }
    function step() {
      if (minute >= RUN) { log.add('The ten minutes are over. Press Reset to run them again.'); return; }
      const m = ++minute, stamp = skew ? m + 2 : m; total += TRUE;
      for (let i = 0; i < PER; i++) { deliver(m, m); net.send({ from: b7, to: srv, dur: 0.35 + i * 0.12, color: 'accent' }); }
      if (offline) {
        for (let i = 0; i < PER; i++) held.push(stamp);
        log.add('Minute ' + m + ': the gate B scanner is offline and keeps its 3 scans. The server receives 3 and has no way to tell that 3 more exist.', 'warn');
        if (held.length === 12 || m === RUN) { lab.done('short'); log.add(held.length + ' scans are still on the gate B scanner. The event-time chart is short for those minutes and nothing on it says "unfinished".', 'bad'); }
      } else {
        const n = held.length;
        held.forEach(st => deliver(st, m)); held = [];
        for (let i = 0; i < PER; i++) deliver(stamp, m);
        for (let i = 0; i < Math.min(n + PER, 9); i++) net.send({ from: b12, to: srv, dur: 0.35 + i * 0.08, color: n ? 'hot' : 'accent' });
        if (n) {
          log.add('Minute ' + m + ': gate B is back and sends ' + n + ' held scans along with 3 new ones. By arrival time this minute shows ' + arr[m] + ' entries. By event time the earlier minutes are filled in after the fact.', 'bad');
          if (n >= 6) lab.done('late');
        } else if (skew) { log.add('Minute ' + m + ': gate B stamps its scans "minute ' + stamp + '". The event-time chart files them 2 minutes in the future and leaves this minute short.', 'warn'); lab.done('skew'); }
        else log.add('Minute ' + m + ': six scans made, six arrived. Both charts agree.', 'ok');
      }
      paint();
    }
    lab.canvas({
      height: 316,
      draw(ctx, w, h, t, dt) {
        const th = lab.theme();
        b7.x = Math.max(60, w * 0.14); b12.x = w - Math.max(70, w * 0.14); srv.x = w / 2; b7.y = b12.y = srv.y = 30;
        net.update(dt);
        D.arrow(ctx, b7.x + 21, 30, srv.x - 25, 30);
        D.arrow(ctx, b12.x - 21, 30, srv.x + 25, 30, { dash: offline ? [3, 5] : null, color: offline ? 'bad' : 'line' });
        net.draw(ctx);
        D.node(ctx, b7.x, 30, 17, { label: 'A', sub: 'gate A' });
        D.node(ctx, srv.x, 30, 20, { label: String(minute), size: 14, fill: 'accent', ink: 'accent-ink', stroke: 'accent', sub: 'server clock' });
        D.node(ctx, b12.x, 30, 17, { label: 'B', sub: 'gate B', ring: offline ? 'warn' : null });
        D.text(ctx, 'online', b7.x, 76, { size: 10.5, color: 'ok' });
        D.text(ctx, offline ? 'offline, holding ' + held.length : skew ? 'online, clock +2 min' : 'online', b12.x, 76, { size: 10.5, color: offline || skew ? 'warn' : 'ok' });
        const bw = (w - 24) / MINS, H = 50, sc = v => Math.min(v, 15) / 15 * H;
        const chart = (y0, title, vals, lateVals) => {
          const base = y0 + 80;
          D.text(ctx, title, 12, y0, { align: 'left', size: 10.5, color: 'muted' });
          ctx.strokeStyle = th.line; ctx.lineWidth = 1; ctx.beginPath(); ctx.moveTo(12, base + 0.5); ctx.lineTo(w - 12, base + 0.5); ctx.stroke();
          ctx.save(); ctx.setLineDash([4, 4]); ctx.strokeStyle = th.muted; ctx.beginPath(); ctx.moveTo(12, base - sc(TRUE)); ctx.lineTo(w - 12, base - sc(TRUE)); ctx.stroke(); ctx.restore();
          for (let mm = 1; mm <= MINS; mm++) {
            const x = 12 + (mm - 1) * bw, v = vals[mm], lt = lateVals ? lateVals[mm] : 0;
            D.text(ctx, String(mm), x + bw / 2, base + 11, { size: 10.5, color: mm === minute ? 'ink' : 'muted', weight: mm === minute ? 700 : 500 });
            if (!v) continue;
            const hh = sc(v), hl = hh * lt / v, off = v !== TRUE;
            ctx.fillStyle = mm > minute ? th.warn : lateVals ? th.accent : (off ? th.bad : th.accent2); ctx.fillRect(x + 3, base - hh + hl, bw - 6, hh - hl);
            if (hl > 0) { ctx.fillStyle = th.hot; ctx.fillRect(x + 3, base - hh, bw - 6, hl); }
            D.text(ctx, String(v), x + bw / 2, base - hh - 8, { size: 10.5, weight: 600, color: off ? (lateVals ? 'warn' : 'bad') : 'muted' });
          }
        };
        chart(104, 'counted by arrival time (server clock)', arr, null);
        chart(210, 'counted by event time (stamp from the scanner)', ev, evLate);
      }
    });
    const bar = lab.controls();
    bar.button('Next minute', step, 'primary');
    bar.button('Reset', () => { reset(); log.clear(); paint(); });
    const bar2 = lab.controls();
    bar2.toggle('Gate B scanner is offline', false, v => { offline = v; log.add(v ? 'The gate B scanner loses its connection. It keeps recording scans and cannot send them.' : 'Gate B is back online. Its scanner will send everything it holds in the next minute.', 'ink'); });
    bar2.toggle('Gate B\u2019s clock runs 2 minutes fast', false, v => { skew = v; });
    const tiles = lab.tiles(), tTotal = tiles.tile('Scans really made', '0'), tHeld = tiles.tile('Held at gate B', '0'), tRev = tiles.tile('Minutes revised later', '0');
    const log = lab.log();
    lab.note('Dashed line: the 6 scans really made each minute. Orange: scans counted after their minute was already over.');
    paint();
  }

  /* ---------- station 5: windows, allowed lateness and stragglers (2D) ---------- */
  const SCANS = [[0.3], [0.6], [0.9], [1.2], [1.6, 3.8], [3.7], [4.0], [4.3], [4.5], [4.9, 7.2], [5.2, 6.3], [7.4], [7.7], [8.1, 15.0], [8.3], [10.2], [10.5], [10.9, 11.5], [11.3], [11.6]]
    .map(e => ({ te: e[0], ta: e[1] || e[0] + 0.05, slow: !!e[1] }));
  /* Pure: which windows exist at wall-clock time T, what each has counted and which scans missed their window. */
  function windowsAt(type, L, T) {
    const GAP = 1.5, wins = [], st = SCANS.map(() => 'wait');
    if (type === 'session') {
      SCANS.map((e, i) => i).sort((a, b) => SCANS[a].ta - SCANS[b].ta).forEach(i => {
        const e = SCANS[i]; if (e.ta > T) return;
        const touch = wins.filter(s => e.te >= s.s - GAP && e.te <= s.last + GAP), open = touch.filter(s => e.ta <= s.last + GAP + L);
        if (open.length) {
          const s = open[0];
          open.slice(1).forEach(o => { s.s = Math.min(s.s, o.s); s.last = Math.max(s.last, o.last); s.count += o.count; s.late += o.late; wins.splice(wins.indexOf(o), 1); });
          s.s = Math.min(s.s, e.te); s.last = Math.max(s.last, e.te); s.count++; st[i] = 'in';
        } else if (touch.length) { touch[0].late++; st[i] = 'late'; }
        else { wins.push({ s: e.te, last: e.te, count: 1, late: 0 }); st[i] = 'in'; }
      });
      wins.forEach(s => { s.e = s.last + GAP; s.closeAt = s.e + L; });
    } else {
      const size = type === 'tumbling' ? 3 : 4, hop = type === 'tumbling' ? 3 : 2;
      for (let s0 = 0; s0 < 12; s0 += hop) wins.push({ s: s0, e: s0 + size, count: 0, late: 0, closeAt: s0 + size + L });
      SCANS.forEach((e, i) => {
        if (e.ta > T) return;
        wins.forEach(wn => {
          if (e.te < wn.s || e.te >= wn.e) return;
          if (e.ta <= wn.closeAt) { wn.count++; if (st[i] !== 'late') st[i] = 'in'; } else { wn.late++; st[i] = 'late'; }
        });
      });
    }
    wins.sort((a, b) => a.s - b.s);
    wins.forEach((wn, i) => { wn.closed = T >= wn.closeAt; wn.seen = T >= wn.s; wn.row = type === 'hopping' ? i % 2 : 0; });
    return { wins, st };
  }
  function simWindows(stage, lab) {
    const END = 16, NOTES = {
      tumbling: '<b>Tumbling, 3 minutes.</b> Back to back. Every scan is in exactly one window.',
      hopping: '<b>Hopping, 4 minutes long, a new one every 2.</b> Every scan is in two windows, which smooths the curve and doubles the work.',
      session: '<b>Session, 1.5-minute gap.</b> A window stays open while scans keep coming and ends after 1.5 minutes of silence. Each one here is one rush at the doors.'
    };
    let type = 'tumbling', policy = 'drop', late = 1, T = END, playing = false, view;
    function paint() {
      view = windowsAt(type, late, T);
      const hit = view.wins.filter(wn => wn.closed && wn.late > 0);
      const wrong = policy === 'drop' ? hit.length : 0, fixes = policy === 'fix' ? hit.reduce((a, wn) => a + wn.late, 0) : 0;
      tWrong.set(String(wrong), wrong ? 'bad' : 'ok'); tFix.set(String(fixes), fixes ? 'warn' : ''); tWait.set(late + ' min', late >= 3 ? 'warn' : '');
      if (T >= 15.5) {
        if (type === 'tumbling' && policy === 'drop' && wrong >= 3) lab.done('wrong');
        if (type === 'tumbling' && policy === 'drop' && wrong === 1) lab.done('wait');
        if (policy === 'fix' && fixes >= 1) lab.done('correct');
      }
    }
    lab.canvas({
      height: 276,
      draw(ctx, w, h, t, dt) {
        const th = lab.theme(), X = v => 14 + (w - 28) * v / END;
        if (playing) { T = Math.min(END, T + dt * 1.6); clock.set(T); if (T >= END) { playing = false; if (type === 'session') lab.done('session'); } paint(); }
        // late scans: a dashed line from when the scan happened to when it arrived
        let lr = 0;
        SCANS.forEach((e, i) => {
          const arrived = e.ta <= T, tone = view.st[i] === 'late' ? (policy === 'drop' ? th.bad : th.warn) : th.accent, x = X(e.te);
          let y = 50 + (i % 2) * 10;
          if (e.slow) {
            y = 24 + (lr++ % 2) * 10;
            ctx.save(); ctx.strokeStyle = arrived ? tone : th.muted; ctx.lineWidth = 1.2; ctx.setLineDash([2, 3]); ctx.beginPath(); ctx.moveTo(x + 4, y); ctx.lineTo(X(e.ta), y); ctx.stroke(); ctx.restore();
            ctx.beginPath(); ctx.moveTo(X(e.ta), y - 4); ctx.lineTo(X(e.ta), y + 4); ctx.strokeStyle = arrived ? tone : th.muted; ctx.lineWidth = 1.5; ctx.stroke();
          }
          ctx.beginPath(); ctx.arc(x, y, 3.5, 0, 7);
          if (arrived) { ctx.fillStyle = tone; ctx.fill(); } else { ctx.strokeStyle = th.muted; ctx.lineWidth = 1.2; ctx.stroke(); }
        });
        ctx.strokeStyle = th.line; ctx.lineWidth = 1.5; ctx.beginPath(); ctx.moveTo(X(0), 70.5); ctx.lineTo(X(END), 70.5); ctx.stroke();
        for (let v = 0; v <= 15; v += 3) { ctx.beginPath(); ctx.moveTo(X(v), 67); ctx.lineTo(X(v), 74); ctx.stroke(); D.text(ctx, v + (v === 15 ? ' min' : ''), X(v), 83, { size: 10.5, color: 'muted' }); }
        const two = type === 'hopping', rh = two ? 50 : 66, ry = two ? 96 : 104;
        view.wins.forEach(wn => {
          if (!wn.seen && type !== 'session') return;
          const x = X(wn.s), bw = Math.max(20, X(wn.e) - x - 3), y = ry + wn.row * (rh + 6);
          let label = String(wn.count), sub = 'open', stroke = 'muted', dash = [4, 4];
          if (wn.closed) {
            dash = null;
            if (!wn.late) { sub = 'final'; stroke = 'ok'; }
            else if (policy === 'drop') { sub = wn.late + ' lost'; stroke = 'bad'; }
            else { label = wn.count + '\u2192' + (wn.count + wn.late); sub = 'fixed'; stroke = 'warn'; }
          }
          D.box(ctx, x, y, bw, rh, { label, sub, stroke, dash, size: 13, subInk: wn.closed ? stroke : 'muted', width: wn.closed ? 2 : 1.5 });
        });
        const xc = X(T), xw = X(Math.max(0, T - late));
        if (late > 0) {
          ctx.save(); ctx.setLineDash([5, 4]); ctx.strokeStyle = th.accent2; ctx.lineWidth = 1.5; ctx.beginPath(); ctx.moveTo(xw, 40); ctx.lineTo(xw, h - 38); ctx.stroke(); ctx.restore();
          D.text(ctx, 'complete up to here', xw > 132 ? xw - 5 : xw + 5, h - 44, { align: xw > 132 ? 'right' : 'left', size: 10.5, color: 'accent2' });
        }
        ctx.strokeStyle = th.ink; ctx.lineWidth = 1.5; ctx.beginPath(); ctx.moveTo(xc, 16); ctx.lineTo(xc, h - 26); ctx.stroke();
        D.text(ctx, 'clock ' + T.toFixed(1), xc > w - 80 ? xc - 5 : xc + 5, 9, { align: xc > w - 80 ? 'right' : 'left', size: 10.5, weight: 600 });
        // legend
        const ly = h - 11; let lx = 14;
        [['on its way', null], ['counted', th.accent], ['missed its window', policy === 'drop' ? th.bad : th.warn]].forEach(it => {
          ctx.beginPath(); ctx.arc(lx + 4, ly, 3.5, 0, 7);
          if (it[1]) { ctx.fillStyle = it[1]; ctx.fill(); } else { ctx.strokeStyle = th.muted; ctx.lineWidth = 1.2; ctx.stroke(); }
          D.text(ctx, it[0], lx + 12, ly, { align: 'left', size: 10.5, color: 'muted' });
          ctx.font = D.font(10.5); lx += 26 + ctx.measureText(it[0]).width;
        });
      }
    });
    const bar = lab.controls();
    bar.choice('', [{ value: 'tumbling', label: 'Tumbling' }, { value: 'hopping', label: 'Hopping' }, { value: 'session', label: 'Session' }], 'tumbling', v => { type = v; note.set(NOTES[v]); paint(); });
    bar.choice('Stragglers', [{ value: 'drop', label: 'Drop' }, { value: 'fix', label: 'Correct' }], 'drop', v => { policy = v; paint(); });
    const bar2 = lab.controls();
    bar2.slider('Allowed lateness', { min: 0, max: 5, step: 0.5, value: 1, fmt: v => v + ' min' }, v => { late = v; paint(); });
    const clock = bar2.slider('Clock', { min: 0, max: END, step: 0.25, value: END, fmt: v => (+v).toFixed(1) }, v => { T = v; playing = false; paint(); });
    bar2.button('Play from 0', () => { T = 0; playing = true; clock.set(0); paint(); }, 'primary');
    const tiles = lab.tiles(), tWrong = tiles.tile('Wrong for good'), tFix = tiles.tile('Corrections sent'), tWait = tiles.tile('Every result waits');
    const note = lab.note(NOTES.tumbling);
    lab.note('Dots sit at the time each scan happened. A dashed tail runs to the time it arrived. A window publishes once the clock is the allowed lateness past its end.');
    paint();
  }

  /* ---------- station 6: stream-table and stream-stream joins (2D) ---------- */
  function simJoin(stage, lab) {
    const net = lab.packets(), S1 = { x: 0, y: 0 }, S2 = { x: 0, y: 0 }, Q1 = { x: 0, y: 0 }, Q2 = { x: 0, y: 0 };
    const ACT = { trusted: 'approved', blocked: 'stopped' };
    let mode = 'table', lag = 2, win = 4, dbClass, copy, seq, applied, taps, wrong, outT, clock, riders, nextCard, matched, gaveUp, outP;
    function reset() { net.clear(); dbClass = copy = 'trusted'; seq = applied = 0; taps = 0; wrong = 0; outT = []; clock = 0; riders = []; nextCard = 1; matched = 0; gaveUp = 0; outP = []; }
    reset();
    const put = (list, text, tone) => { list.push({ text, tone }); if (list.length > 4) list.shift(); };
    function switchClass() {
      if (net.list.length > 16) return;
      dbClass = dbClass === 'trusted' ? 'blocked' : 'trusted';
      const v = dbClass, n = ++seq;
      log.add('The fans database now says fan 7 is ' + v + '. The change enters the changelog and reaches the processor in ' + lag.toFixed(1) + ' s.', 'ink');
      net.send({ from: S1, to: Q1, dur: lag, color: 'accent2', r: 6, onArrive() { if (n > applied) { applied = n; copy = v; log.add('The processor applied the change. Its copy now says ' + v + '.', 'accent'); } } });
    }
    function tap() {
      if (net.list.length > 16) return;
      const truth = dbClass, id = ++taps;
      net.send({ from: S2, to: Q2, dur: 0.4, color: 'hot', onArrive() {
        const used = copy, ok = used === truth;
        if (ok) { put(outT, 'sale ' + id + ': ' + ACT[used] + ', correct', 'ok'); log.add('Sale ' + id + ' was ' + ACT[used] + '. The copy was up to date.', 'ok'); if (seq > 0) lab.done('fresh'); }
        else { wrong++; put(outT, 'sale ' + id + ': ' + ACT[used] + ', but fan 7 is ' + truth, 'bad'); log.add('Sale ' + id + ' was ' + ACT[used] + '. Fan 7 was already ' + truth + ' when they bought, but that change was still in the changelog.', 'bad'); lab.done('stale'); }
      } });
    }
    function expire() {
      riders.forEach(r => {
        if (!r.held || clock - r.on <= win) return;
        r.held = false; gaveUp++; put(outP, 'hold ' + r.card + ': no payment in ' + win + ' min, seat released', 'bad'); lab.done('expire');
        log.add('Hold ' + r.card + ' was placed ' + (clock - r.on) + ' minutes ago. The join window is ' + win + ' minutes, so the processor stops waiting, frees the memory and releases the seat.', 'bad');
      });
    }
    function board() {
      if (riders.length >= 4) { log.add('Four holds is all this demo tracks. Let one pay first.'); return; }
      const r = { card: nextCard++, on: clock, held: true }; riders.push(r);
      net.send({ from: S1, to: Q1, dur: 0.4, color: 'accent' });
      log.add('Hold ' + r.card + ' is placed at minute ' + clock + '. There is no payment to pair it with yet, so the processor keeps it in memory.', 'ink');
    }
    function alight() {
      const r = riders.shift();
      if (!r) { log.add('No hold is waiting.'); return; }
      net.send({ from: S2, to: Q2, dur: 0.4, color: 'hot' });
      if (r.held) { matched++; put(outP, 'hold ' + r.card + ': paid after ' + (clock - r.on) + ' min, seat sold', 'ok'); lab.done('match'); log.add('The payment for hold ' + r.card + ' arrives. The processor finds the hold in memory, emits one sale and forgets both events.', 'ok'); }
      else { put(outP, 'hold ' + r.card + ': payment matches nothing', 'bad'); log.add('The payment for hold ' + r.card + ' arrives, but the processor gave up on that hold earlier. The seat has already been released.', 'bad'); }
    }
    lab.canvas({
      height: 304,
      draw(ctx, w, h, t, dt) {
        net.update(dt);
        const table = mode === 'table', bw = Math.min(190, w / 2 - 20), lx = 12 + bw / 2, rx = w - 12 - bw / 2, py = 124, ph = 76;
        S1.x = Q1.x = lx; S2.x = Q2.x = rx; S1.y = table ? 62 : 74; S2.y = 74; Q1.y = Q2.y = py - 3;
        D.arrow(ctx, lx, S1.y + 2, lx, py - 5, { color: table ? 'accent2' : 'line' }); D.arrow(ctx, rx, 76, rx, py - 5);
        net.draw(ctx);
        D.box(ctx, 12, py, w - 24, ph, { stroke: 'ink' });
        if (table) {
          D.box(ctx, 12, 14, bw, 46, { stroke: 'accent2' });
          D.text(ctx, 'fans database', 22, 27, { align: 'left', size: 10.5, color: 'muted' });
          D.text(ctx, 'fan 7: ' + dbClass, 22, 45, { align: 'left', size: 12, weight: 600 });
          D.node(ctx, rx, 32, 17, { label: 'sale', size: 11, sub: 'checkout', stroke: 'hot' });
          D.text(ctx, 'changelog, ' + lag.toFixed(1) + ' s', lx + 9, 94, { align: 'left', size: 10.5, color: 'accent2' });
          D.text(ctx, 'sales', rx - 9, 100, { align: 'right', size: 10.5, color: 'muted' });
          D.text(ctx, 'stream processor', w / 2, py + 15, { size: 10.5, color: 'muted' });
          D.text(ctx, 'local copy says fan 7: ' + copy, w / 2, py + 37, { size: 12, weight: 600, color: copy === dbClass ? 'ink' : 'warn' });
          D.text(ctx, copy === dbClass ? 'same as the database' : 'the database already says ' + dbClass, w / 2, py + 58, { size: 10.5, color: copy === dbClass ? 'ok' : 'warn' });
        } else {
          D.node(ctx, lx, 34, 17, { label: 'hold', size: 11, sub: 'holds stream', stroke: 'accent' }); D.node(ctx, rx, 34, 17, { label: 'pay', size: 11, sub: 'payments stream', stroke: 'hot' });
          D.text(ctx, 'minute ' + clock, w / 2, 28, { size: 12, weight: 600 }); D.text(ctx, 'window ' + win + ' min', w / 2, 45, { size: 10.5, color: 'muted' });
          const held = riders.filter(r => r.held), n = Math.max(1, Math.floor((w - 40) / 116)), rows = Math.ceil(held.length / n);
          D.text(ctx, 'holds kept, waiting for a payment', w / 2, py + 14, { size: 10.5, color: 'muted' });
          if (!held.length) D.text(ctx, 'nothing in memory', w / 2, py + 46, { size: 12, color: 'muted' });
          held.forEach((r, i) => {
            const row = Math.floor(i / n), inRow = row < rows - 1 ? n : held.length - row * n, x = w / 2 + ((i % n) - (inRow - 1) / 2) * 116;
            D.pill(ctx, 'hold ' + r.card + ' · ' + (clock - r.on) + ' min', x, py + 36 + row * 25, { bg: 'panel2', stroke: clock - r.on > win - 1 ? 'warn' : 'accent', size: 11 });
          });
        }
        const out = table ? outT : outP, oy = py + ph + 20;
        D.text(ctx, table ? 'judged sales, newest last' : 'join output, newest last', 12, oy, { align: 'left', size: 10.5, color: 'muted' });
        out.forEach((o, i) => D.text(ctx, o.text, 12, oy + 19 + i * 18, { align: 'left', size: 11, color: o.tone }));
        if (table) { t1.set(dbClass); t2.set(copy, copy === dbClass ? 'ok' : 'warn'); t3.set(String(wrong), wrong ? 'bad' : 'ok'); }
        else { const hn = riders.filter(r => r.held).length; t1.set(String(hn), hn ? 'accent' : ''); t2.set(String(matched), matched ? 'ok' : ''); t3.set(String(gaveUp), gaveUp ? 'bad' : 'ok'); }
      }
    });
    const LABELS = { table: ['Database says', 'Processor copy says', 'Sales judged wrong'], pair: ['Holds in memory', 'Holds paid', 'Gave up on'] };
    function setMode(v) {
      mode = v; net.clear(); copy = dbClass; applied = seq;
      barT.el.style.display = v === 'table' ? '' : 'none'; barP.el.style.display = v === 'pair' ? '' : 'none';
      [t1, t2, t3].forEach((tl, i) => { tl.el.firstChild.textContent = LABELS[v][i]; });
      note.set(v === 'table' ? 'A trusted fan\u2019s sale is approved and a blocked fan\u2019s is stopped. Flip the flag and buy before the change lands.' : 'Up to four holds. A hold waits in memory until its payment arrives or the join window runs out.');
    }
    const bar = lab.controls();
    bar.choice('', [{ value: 'table', label: 'Sales + fans table' }, { value: 'pair', label: 'Hold + payment' }], 'table', setMode);
    bar.button('Reset', () => { reset(); log.clear(); });
    const barT = lab.controls();
    barT.button('Flip fan 7\u2019s fraud flag', switchClass);
    barT.button('Fan 7 buys', tap, 'primary');
    barT.slider('Changelog lag', { min: 0.5, max: 4, step: 0.5, value: 2, fmt: v => (+v).toFixed(1) + ' s' }, v => { lag = v; });
    const barP = lab.controls();
    barP.button('A fan holds a seat', board, 'primary');
    barP.button('Oldest hold pays', alight);
    barP.button('Advance 1 min', () => { clock += 1; expire(); });
    barP.slider('Join window', { min: 2, max: 6, step: 1, value: 4, fmt: v => v + ' min' }, v => { win = v; expire(); });
    const tiles = lab.tiles(), t1 = tiles.tile(''), t2 = tiles.tile(''), t3 = tiles.tile('');
    const log = lab.log();
    const note = lab.note('');
    setMode('table');
  }

  /* ---------- station 7: checkpoints, replay and duplicates (2D) ---------- */
  function simOnce(stage, lab) {
    const N = 8, FARE = 40, ROWS = 14;
    let pos, saved, phase, ledger, gapCrash, crashT, mode = 'wfirst';
    function reset() { pos = 0; saved = 0; phase = 0; ledger = []; gapCrash = false; crashT = 0; }
    reset();
    const counts = () => { const c = new Array(N).fill(0); ledger.forEach(r => { c[r.tap]++; }); return c; };
    function paint() {
      const c = counts(); let dup = 0, lost = 0, touched = 0;
      c.forEach((n, t) => { dup += Math.max(0, n - 1); if (t < pos && !n) lost++; if (t < pos || n) touched++; });
      tSum.set('$' + ledger.length * FARE, ledger.length === touched ? 'ok' : 'bad'); tOught.set('$' + touched * FARE);
      tDup.set(String(dup), dup ? 'bad' : 'ok'); tLost.set(String(lost), lost ? 'bad' : 'ok');
      return { dup, lost };
    }
    function write(t) {
      const had = ledger.find(r => r.tap === t);
      if (mode === 'idem' && had) { had.again = true; log.add('The ledger already has a row keyed "sale ' + t + '". Writing it again leaves the same row. The job did the work twice and the ledger shows it once.', 'ok'); return; }
      ledger.push({ tap: t, dup: !!had });
      if (had) { log.add('Sale ' + t + ' has been paid out a second time. The job cannot know it already wrote this row.', 'bad'); lab.done('dup'); }
    }
    function step() {
      if (pos >= N) { log.add('All eight sales are done. Press Reset to run them again.'); return; }
      if (ledger.length >= ROWS) { log.add('The ledger view is full. Press Reset to start over.', 'warn'); return; }
      crashT = 0;
      if (mode === 'atomic') { write(pos); saved = pos + 1; log.add('Sale ' + pos + ': the payout and offset ' + saved + ' are committed in one transaction. There is no moment where only one of them exists.', 'ink'); pos++; }
      else if (mode === 'sfirst') {
        if (!phase) { saved = pos + 1; phase = 1; log.add('Offset ' + saved + ' saved. The payout for sale ' + pos + ' is not written yet.', 'warn'); }
        else { write(pos); phase = 0; log.add('Payout for sale ' + pos + ' written.', 'ink'); pos++; }
      } else if (!phase) { write(pos); phase = 1; log.add('Payout for sale ' + pos + ' written to the ledger. The saved offset still says ' + saved + '.', 'warn'); }
      else { saved = pos + 1; phase = 0; log.add('Offset ' + saved + ' saved. Sale ' + pos + ' is finished.', 'ink'); pos++; }
      const r = paint();
      if ((mode === 'idem' || mode === 'atomic') && gapCrash && pos >= gapCrash && !r.dup && !r.lost) lab.done('fix');   // the sale that was open at the crash is finished and paid once
      if (pos >= N) {
        log.add('Done: the ledger holds $' + ledger.length * FARE + ' for eight $40 sales.', ledger.length === N ? 'ok' : 'bad');
      }
    }
    function crash() {
      if (pos >= N) { log.add('The job has already finished. Press Reset to run it again.'); return; }
      crashT = 1.2;
      if (mode === 'atomic') { gapCrash = pos + 1; log.add('Crash. Output and offset were committed together, so no sale is half done. The job restarts at offset ' + saved + '.', 'ok'); }
      else if (!phase) log.add('Crash between sales. Nothing was half done. The job restarts at offset ' + saved + '.', 'ink');
      else if (mode === 'sfirst') { log.add('Crash. The saved offset says ' + saved + ', but the payout for sale ' + pos + ' was never written. The job restarts at sale ' + saved + ' and the promoter never gets that $40.', 'bad'); lab.done('lost'); }
      else { if (mode === 'idem') gapCrash = pos + 1; log.add('Crash. The ledger has the payout for sale ' + pos + ', but the saved offset still says ' + saved + '. The restarted job will read sale ' + pos + ' again.', mode === 'idem' ? 'warn' : 'bad'); }
      pos = saved; phase = 0; paint();
    }
    lab.canvas({
      height: 266,
      draw(ctx, w, h, t, dt) {
        const th = lab.theme(), bw = Math.min(56, (w - 24) / N - 4);
        if (crashT > 0) crashT -= dt;
        D.text(ctx, 'input log: eight sales, $40 each', 12, 13, { align: 'left', size: 10.5, color: 'muted' });
        for (let i = 0; i < N; i++) {
          const cur = i === pos && pos < N;
          D.box(ctx, 12 + i * (bw + 4), 24, bw, 34, { label: String(i), stroke: cur ? (phase ? 'warn' : 'accent') : i < saved ? 'ok' : 'line', fill: i < saved ? 'panel2' : 'panel', width: cur ? 2.5 : 1.5 });
        }
        const sx = 12 + saved * (bw + 4) - 2;
        ctx.strokeStyle = th.ok; ctx.lineWidth = 3; ctx.beginPath(); ctx.moveTo(sx, 19); ctx.lineTo(sx, 64); ctx.stroke();
        D.text(ctx, 'saved offset ' + saved, Lab.clamp(sx, 52, w - 52), 75, { size: 10.5, color: 'ok', weight: 600 });
        const down = crashT > 0;
        D.box(ctx, 12, 90, w - 24, 50, { stroke: down ? 'bad' : phase ? 'warn' : 'ink', width: 2 });
        D.text(ctx, down ? 'payout job crashed: memory wiped' : pos >= N ? 'payout job: finished' : 'payout job: working on sale ' + pos, w / 2, 107, { size: 12, weight: 600, color: down ? 'bad' : 'ink' });
        D.text(ctx, down ? 'it restarts from saved offset ' + saved : !phase ? 'nothing half done' : mode === 'sfirst' ? 'offset saved, payout not written yet' : 'payout written, offset not saved yet', w / 2, 125, { size: 10.5, color: down ? 'bad' : phase ? 'warn' : 'muted' });
        D.text(ctx, 'ledger: one box per $40 payout (number = sale)', 12, 158, { align: 'left', size: 10.5, color: 'muted' });
        const n = Math.max(1, Math.floor((w - 20) / 40));
        ledger.forEach((r, i) => D.box(ctx, 12 + (i % n) * 40, 170 + Math.floor(i / n) * 32, 36, 28, { label: String(r.tap), size: 11, r: 5, fill: r.dup ? 'bad' : 'panel', ink: r.dup ? 'bg' : 'ink', stroke: r.dup ? 'bad' : r.again ? 'accent2' : 'ink', dash: r.again ? [3, 3] : null }));
        const c = counts(), gone = c.map((v, tp) => (tp < pos && !v ? tp : -1)).filter(tp => tp >= 0);
        if (gone.length) D.text(ctx, 'never paid: sale ' + gone.join(', '), 12, h - 14, { align: 'left', size: 11, color: 'bad', weight: 600 });
      }
    });
    const bar = lab.controls();
    bar.choice('', [{ value: 'wfirst', label: 'Write, then save' }, { value: 'sfirst', label: 'Save, then write' }, { value: 'idem', label: 'Idempotent write' }, { value: 'atomic', label: 'Atomic commit' }], 'wfirst', v => { mode = v; reset(); log.clear(); paint(); });
    const bar2 = lab.controls();
    bar2.button('Step', step, 'primary');
    bar2.button('Crash the job', crash, 'danger');
    bar2.button('Reset', () => { reset(); log.clear(); paint(); });
    const tiles = lab.tiles(), tSum = tiles.tile('Ledger total'), tOught = tiles.tile('Should be'), tDup = tiles.tile('Paid twice'), tLost = tiles.tile('Never paid');
    const log = lab.log();
    lab.note('Each sale takes two steps: one writes the payout, the other saves the offset. Red box: a second payout for the same sale. Dashed box: a row that was written twice and still exists once.');
    paint();
  }

  /* ---------- challenge: one stream, three teams ---------- */
  const dur = sec => (sec < 60 ? sec + ' s' : sec < 3600 ? +(sec / 60).toFixed(1) + ' min' : +(sec / 3600).toFixed(1) + ' h');
  const errPct = m => (m.miscount + m.dupes) / m.n * 100;
  const LEVELS = {
    billing: {
      id: 'billing', title: 'Promoter payouts', n: 9000, replay: 80, per: 3, needKey: true,
      brief: 'Finance pays promoters once an hour from the stream of sales and refunds. A fan can spend a refund from one show on another, so each fan\u2019s events must be handled in order. A published total goes straight to the bank and cannot be taken back.',
      rec: 'One hour, 9,000 events. 6 arrive up to 40 s after their hour has closed. 120 from a box office with a dead uplink arrive 35 min after it closed. The job crashes once, 80 events past its last checkpoint.',
      wins: 'Tumbling: one window per hour. Hopping: one-hour windows that start every 30 min. Session: closes after 30 min of silence from a fan.',
      late: [{ n: 6, by: 40, who: 'ordinary network delay' }, { n: 120, by: 2100, who: 'a box office with a dead uplink' }],
      reqs: [['Every sale is paid out exactly once, in the hour it happened', m => m.miscount === 0 && m.dupes === 0, true], ['Each fan\u2019s events are handled in the order they happened', m => m.order, true], ['A published total never changes afterwards', m => m.corrections === 0, true],
        ['Totals are published within 2 hours of the hour ending', m => !m.never && m.delay <= 7200], ['Last month can be recomputed from the stream after a bug fix', m => m.replayable]]
    },
    trend: {
      id: 'trend', title: 'Selling-fast line', n: 9000, replay: 80, per: 40, hot: true,
      brief: 'The promoter dashboard draws a line of tickets sold per show. Every point should cover the last 5 minutes and a new point should appear every minute. Being a few percent off is fine. Being late is not: "almost sold out" emails fire from this line, and a stale line sends them after the seats are gone.',
      rec: 'An on-sale hour, 9,000 sales, 55% of them for the Lanterns tour. 90 arrive up to 40 s after their window has closed, 60 arrive 35 min after. The job crashes once, 80 events past its last checkpoint.',
      wins: 'Tumbling: 5-minute windows. Hopping: 5-minute windows that start every minute. Session: closes after 2 min with no sale for the show.',
      late: [{ n: 90, by: 40, who: 'ordinary network delay' }, { n: 60, by: 2100, who: 'a box office with a dead uplink' }],
      reqs: [['A point is on the dashboard within 10 s of its window ending', m => !m.never && m.delay <= 10, true], ['Counts are within 5% of the truth', m => errPct(m) <= 5, true],
        ['A new point appears every minute', m => !m.never && m.refresh <= 60], ['Counts are within 2% of the truth', m => errPct(m) <= 2]]
    },
    journeys: {
      id: 'journeys', title: 'Sessions in the fan app', n: 6000, replay: 80, per: 4, needKey: true,
      brief: 'The fan app groups each fan\u2019s views and searches into sessions for its "pick up where you left off" row. A session ends after 30 minutes without an event. Phones on planes and in basements stay offline for up to 5 hours before they upload. Fans with signal expect a session to show up within 2 minutes of ending.',
      rec: 'One evening, 6,000 events. 300 arrive up to 40 s after their window has closed. 400 come from phones that were offline and arrive up to 5 h late. The job crashes once, 80 events past its last checkpoint.',
      wins: 'Tumbling: one window per hour. Hopping: one-hour windows that start every 30 min. Session: closes after 30 min without an event from that fan.',
      late: [{ n: 300, by: 40, who: 'ordinary network delay' }, { n: 400, by: 18000, who: 'phones that were offline' }],
      reqs: [['Fans with signal see a session within 2 minutes of it ending', m => !m.never && m.delay <= 120, true], ['Once every phone has synced, every session is right', m => m.miscount === 0 && m.dupes === 0, true],
        ['Fewer than 500 sessions are redrawn after they first appear', m => m.corrections < 500]]
    }
  };
  /* Pure model: design + level -> metrics and incident notes. No randomness. */
  function simulate(cfg, lv) {
    const m = { n: lv.n, miscount: 0, dupes: 0, delay: 0, order: true, corrections: 0, replayable: cfg.broker === 'log', refresh: 60, never: false }, story = [];
    const say = (at, text, tone) => story.push({ at, text, tone: tone || '' });
    const isLog = cfg.broker === 'log', allow = { none: 0, m1: 60, h1: 3600, h6: 21600 }[cfg.late] || 0, lateAll = lv.late.reduce((a, c) => a + c.n, 0), soft = lv.id === 'trend';
    // who reads which taps, and in what order
    if (!isLog) {
      m.order = false;
      say('design', 'Queue: each event goes to whichever consumer is free, so one fan\u2019s events are spread over all of them in no fixed order. Acknowledged events are deleted, so nothing can be replayed later. The partition key is ignored.', lv.needKey ? 'bad' : 'warn');
    } else if (cfg.key === 'card') say('design', 'Log keyed by fan: all events of a fan sit in one partition, in order, and one worker reads them.', 'ok');
    else if (cfg.key === 'stop') {
      m.order = false;
      if (lv.hot) { m.delay += 45; say('design', 'Log keyed by show: the Lanterns tour takes 55% of all sales, so its partition gets more than one worker can clear and runs 45 s behind.', 'bad'); }
      else say('design', 'Log keyed by show: a fan deals with more than one show, so one fan\u2019s events sit in different partitions and are read by different workers.', 'bad');
    } else { m.order = false; say('design', 'Log with round-robin partitions: the load is even, and each fan\u2019s events are scattered over every partition.', lv.needKey ? 'bad' : 'ok'); }
    if (soft && isLog && cfg.key !== 'stop') say('design', 'Each partition holds a part of every show\u2019s count, so a small second step adds the parts together.');
    if (lv.id === 'journeys' && !m.order) { m.miscount += 1800; say('design', 'A session is built by looking at one fan\u2019s events side by side. With those events on different workers, about 1,800 events ended up in broken sessions.', 'bad'); }
    // window shape
    if (lv.id === 'billing') {
      if (cfg.win === 'hopping') { m.dupes += lv.n; say('design', 'Hopping windows overlap, so every sale sits in two of them. Adding the windows up pays every sale twice.', 'bad'); }
      if (cfg.win === 'session') { m.miscount += lv.n; say('design', 'Session windows follow each fan\u2019s bursts of activity. There is no hourly total to pay from.', 'bad'); }
    } else if (soft) {
      if (cfg.win === 'tumbling') { m.refresh = 300; say('design', 'Tumbling 5-minute windows give one point every 5 minutes. The line moves in steps.', 'warn'); }
      if (cfg.win === 'hopping') say('design', 'Hopping windows: each point covers 5 minutes and a new one arrives every minute.', 'ok');
      if (cfg.win === 'session') { m.never = true; say('design', 'For a busy show the sales never pause for 2 minutes, so the session never closes and no point is ever drawn.', 'bad'); }
    } else {
      if (cfg.win !== 'session') { m.miscount += 900; say('design', 'Fixed one-hour windows cut every session that crosses the top of an hour in two. About 900 events sit in half-sessions.', 'bad'); }
      if (cfg.win === 'hopping') { m.dupes += lv.n; say('design', 'Overlapping windows also list every event twice.', 'bad'); }
      if (cfg.win === 'session') say('design', 'Session windows: a session stays open while the fan stays active and closes after 30 minutes of silence.', 'ok');
    }
    if (isLog && cfg.out === 'atomic') { m.delay += 30; say('design', 'Output and offset commit together every 30 s, so every result waits for the next commit.', soft ? 'bad' : ''); }
    // late taps
    if (cfg.time === 'arrival') {
      m.miscount += lateAll;
      say('late', 'Counting by arrival time: the ' + lateAll + ' late events were counted in whatever window was open when they showed up' + (lv.id === 'journeys' ? ', so hours-old events were glued onto tonight\u2019s sessions.' : ', which was the wrong one.') + (allow ? ' Allowed lateness has no effect on arrival-time windows.' : ''), soft ? 'warn' : 'bad');
    } else {
      m.delay += allow;
      if (allow) say('design', 'Counting by event time: every window waits ' + dur(allow) + ' past its end before it publishes.', allow > 60 && lv.id !== 'billing' ? 'bad' : '');
      lv.late.forEach((c, i) => {
        const what = c.n + ' events from ' + c.who + ' arrived up to ' + dur(c.by) + ' after their window ended. ';
        if (c.by <= allow) say('late' + i, what + 'The window was still waiting, so they were counted.', 'ok');
        else if (cfg.strag === 'drop') { m.miscount += c.n; say('late' + i, what + 'The result had already been published and the stragglers were dropped. Those counts stay short.', soft ? 'warn' : 'bad'); }
        else {
          m.corrections += c.n;
          if (cfg.out === 'append') { m.dupes += c.n * lv.per; say('late' + i, what + 'Each correction was appended as a new row beside the old result, so anything that adds up the rows counts those windows twice.', 'bad'); }
          else say('late' + i, what + 'The published result was overwritten with a corrected one.', lv.id === 'billing' ? 'bad' : 'ok');
        }
      });
    }
    // the crash
    if (!isLog) { m.dupes += lv.replay; say('crash', 'The crashed consumer held ' + lv.replay + ' unacknowledged events. The broker gave them to another consumer, which counted events the first one had already counted. A queue has no offset to rewind to, so no output mode can undo that.', soft ? 'warn' : 'bad'); }
    else if (cfg.out === 'append') { m.dupes += lv.replay; say('crash', 'The job restarted from its last checkpoint and replayed ' + lv.replay + ' events. Their results were appended a second time.', soft ? 'warn' : 'bad'); }
    else if (cfg.out === 'upsert') say('crash', 'The job replayed ' + lv.replay + ' events and wrote their results again under the same keys. The rows were overwritten with identical values.', 'ok');
    else say('crash', 'The job replayed ' + lv.replay + ' events. Nothing from the failed run had been committed, so nothing was written twice.', 'ok');
    if (isLog && cfg.time === 'arrival') { m.miscount += lv.replay; say('crash', 'The ' + lv.replay + ' replayed events were counted by the clock at replay time, so they landed in a later window than on the first run.', 'warn'); }
    return { m, story };
  }
  function grade(m, lv) {
    let hard = 0, softFail = 0;
    const rows = lv.reqs.map(q => { const ok = !!q[1](m); if (!ok) { if (q[2]) hard++; else softFail++; } return { text: q[0], must: !!q[2], ok }; });
    return { rows, stars: hard ? 0 : softFail === 0 ? 3 : softFail === 1 ? 2 : 1 };
  }
  function simBoss(stage, lab) {
    const IDLE = '<p class="note">Choose a design, then play the recording.</p>';
    let lvId = 'billing', playing = false, played = {}, runId = 0;
    const head = lab.controls();
    head.choice('', Object.keys(LEVELS).map(id => ({ value: id, label: LEVELS[id].title })), lvId, v => { lvId = v; played = {}; runId++; playing = false; log.clear(); paintBrief(); out.body.innerHTML = IDLE; });
    const brief = lab.panel('The request', '');
    function paintBrief() {
      const lv = LEVELS[lvId];
      brief.body.innerHTML = '<p style="margin:0 0 8px">' + lv.brief + '</p><ul class="reqs">' + lv.reqs.map(q => '<li>' + q[0] + (q[2] ? ' <small>must have</small>' : '') + '</li>').join('') + '</ul>'
        + '<p class="note" style="margin-top:10px"><b>The recording.</b> ' + lv.rec + '</p><p class="note" style="margin-top:6px"><b>Windows on offer.</b> ' + lv.wins + '</p>';
    }
    const form = lab.el('div', { class: 'grid2' }); stage.append(form);
    const field = (label, opts, value) => { const f = lab.el('div', { class: 'field' }, lab.el('span', { text: label })); form.append(f); return lab.controls(f).choice('', opts, value); };
    const cBroker = field('Broker', [{ value: 'queue', label: 'Queue' }, { value: 'log', label: 'Partitioned log' }], 'queue');
    const cKey = field('Partition key (log only)', [{ value: 'card', label: 'Fan' }, { value: 'stop', label: 'Show' }, { value: 'rr', label: 'Round robin' }], 'card');
    const cTime = field('Count by', [{ value: 'arrival', label: 'Arrival time' }, { value: 'event', label: 'Event time' }], 'arrival');
    const cWin = field('Window', [{ value: 'tumbling', label: 'Tumbling' }, { value: 'hopping', label: 'Hopping' }, { value: 'session', label: 'Session' }], 'tumbling');
    const cLate = field('Allowed lateness', [{ value: 'none', label: 'None' }, { value: 'm1', label: '1 min' }, { value: 'h1', label: '1 h' }, { value: 'h6', label: '6 h' }], 'none');
    const cStrag = field('Stragglers', [{ value: 'drop', label: 'Drop' }, { value: 'fix', label: 'Correct the result' }], 'drop');
    const cOut = field('Output', [{ value: 'append', label: 'Append rows' }, { value: 'upsert', label: 'Upsert by key' }, { value: 'atomic', label: 'Atomic with offset' }], 'append');
    lab.canvas({
      height: 92,
      draw(ctx, w, h) {
        const lv = LEVELS[lvId], x0 = 30, x1 = w - 30, y = 52, th = lab.theme();
        ctx.strokeStyle = th.line; ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(x0, y); ctx.lineTo(x1, y); ctx.stroke();
        D.text(ctx, 'start', x0, y + 26, { size: 10.5, color: 'muted' }); D.text(ctx, 'end', x1, y + 26, { size: 10.5, color: 'muted' });
        [[0.24, 'late0', 'late ' + dur(lv.late[0].by)], [0.53, 'late1', 'late ' + dur(lv.late[1].by)], [0.8, 'crash', 'crash']].forEach(mk => {
          const x = x0 + (x1 - x0) * mk[0], tone = played[mk[1]];
          ctx.beginPath(); ctx.arc(x, y, 8, 0, 7); ctx.fillStyle = tone ? (th[tone] || th.muted) : th.panel; ctx.fill(); ctx.strokeStyle = tone ? (th[tone] || th.muted) : th.muted; ctx.lineWidth = 2; ctx.stroke();
          D.text(ctx, mk[2], x, y - 22, { size: 10.5, color: tone || 'muted' });
        });
      }
    });
    const run = lab.controls();
    run.button('Play the recording', () => {
      if (playing) return;
      playing = true; played = {}; log.clear(); const my = ++runId, lv = LEVELS[lvId];
      const cfg = { broker: cBroker.value, key: cKey.value, time: cTime.value, win: cWin.value, late: cLate.value, strag: cStrag.value, out: cOut.value };
      const result = simulate(cfg, lv); out.body.innerHTML = '<p class="note">Playing…</p>';
      result.story.forEach((ev, i) => lab.after(0.3 + i * 0.7, () => {
        if (my !== runId) return;
        log.add((ev.at === 'design' ? 'design  ' : ev.at === 'crash' ? 'crash   ' : 'late    ') + ev.text, ev.tone);
        const tone = ev.tone || 'muted';
        if (ev.at === 'late') played.late0 = played.late1 = tone; else if (ev.at !== 'design') played[ev.at] = tone;
      }));
      lab.after(0.6 + result.story.length * 0.7, () => {
        if (my !== runId) return;
        playing = false; const m = result.m, g = grade(m, lv);
        out.body.innerHTML = '<ul class="reqs">' + g.rows.map(r => '<li class="' + (r.ok ? 'pass' : 'fail') + '">' + r.text + (r.must ? ' <small>must have</small>' : '') + '</li>').join('') + '</ul>'
          + '<p class="note" style="margin-top:10px">Events miscounted <b>' + m.miscount + '</b> · counted twice <b>' + m.dupes + '</b> · wait for a result <b>' + (m.never ? 'never arrives' : dur(m.delay)) + '</b> · corrections <b>' + m.corrections + '</b> · per-fan order <b>' + (m.order ? 'kept' : 'not kept') + '</b></p>'
          + '<p style="margin:10px 0 0"><b>' + (g.stars === 3 ? 'Clean run. Three stars.' : g.stars ? 'The must-haves held. ' + plural(g.stars, 'star') + '. Read the notes above and tighten the design.' : 'A must-have failed. The notes above name the choice that caused it. Change the design and play it again.') + '</b></p>';
        lab.score(g.stars, '', lvId);
      });
    }, 'primary');
    const log = lab.log({ max: 14 });
    const out = lab.panel('Result', IDLE);
    paintBrief();
  }
  Lab._ch11simulate = simulate; Lab._ch11levels = LEVELS; Lab._ch11grade = grade; Lab._ch11windows = windowsAt;

  Lab.chapter({
    id: 'ch11',
    stations: [
      {
        id: 'queue', title: 'Queues and overload',
        body: `<p>An <span class="term">event</span> is a small record that something happened: seat 14C was sold at 10:00:03. Checkout is the <span class="term">producer</span>, the live seat map is a <span class="term">consumer</span>, and a <span class="term">message broker</span> sits between them. During an on-sale, sales arrive faster than consumers can clear them.</p>`,
        more: `<p>When producers outrun consumers, the broker has three choices, and each one fails somebody.</p>
<ul><li><b>Buffer</b>: keep the backlog. It grows until memory or disk runs out.</li>
<li><b>Drop</b>: throw away what does not fit. The producer stays fast and the data is gone.</li>
<li><b>Push back</b>: refuse new messages. Nothing is lost and the producer has to wait.</li></ul>
<p>A queue-style broker gives each message to one consumer and deletes it once that consumer sends an <span class="term">acknowledgement</span>. If a consumer dies holding a message, the broker hands it to another one. That is <span class="term">redelivery</span>. If the consumer had finished the work and only the acknowledgement was lost, the work is done twice.</p>`,
        tasks: [
          { id: 'drop', text: 'Overload the queue in Drop mode until a sale is thrown away', cue: ['Drop', 'Sales per second'],
            predict: { q: 'Sales arrive at 4 a second. Two consumers clear 2 a second between them. The broker drops whatever does not fit in its full queue. How much is lost?', options: ['About 2 sales a second, for as long as the rush lasts', 'Nothing. The broker slows checkout down to match', 'A few sales at first, then the queue adapts'], answer: 0, why: 'A full queue only frees a slot when a consumer takes a sale. Everything above the consumers\u2019 2 a second has nowhere to go.' },
            hint: 'Pick <b>Drop</b>, drag <b>Sales per second</b> to 4 and wait about three seconds for the queue to fill.' },
          { id: 'push', text: 'Same overload in Push back mode: hold checkout up for 2 seconds', cue: ['Push back', 'Sales per second'],
            predict: { q: 'Sales arrive at 4 a second and consumers clear 2. This time the broker pushes back: it refuses new sales while its queue is full. Who pays for the overload?', options: ['The seat map. It misses the refused sales.', 'Fans. Checkout has to wait, and no sale is lost.', 'Nobody. Refused sales are retried for free.'], answer: 1, why: 'A refused sale stays with the producer, which must wait and try again. The data survives and the delay moves upstream to the people paying.' },
            hint: 'Pick <b>Push back</b>, drag <b>Sales per second</b> to 4 and wait until the <b>Checkout held up</b> tile passes 2 s.' },
          { id: 'reorder', text: 'Crash a consumer and find its sale handled out of sequence', cue: ['Crash consumer A', 'Sales per second'],
            predict: { q: 'Consumer A crashes while holding sale #8, which it never acknowledged. A needs 4 seconds to restart. Who handles #8?', options: ['Nobody. It died with consumer A.', 'Consumer A, once it has restarted', 'Consumer B, as soon as it is free'], answer: 2, why: 'The broker only deletes a message once it is acknowledged. Sale #8 is still there, so it goes to whichever consumer asks next.' },
            hint: 'Drag <b>Sales per second</b> to 2 or more, then press <b>Crash consumer A</b>. Look for a red number in the row of handled sales. If there is none, crash it again once it has restarted.' }
        ],
        check: { q: 'Sales 1 to 6 are queued for two consumers. A crashes while holding sale 3, and B is busy with sale 4. In what sequence do the sales get handled?', options: ['1 2 3 4 5 6, because the broker pauses B until sale 3 is safe', '1 2 4 3 5 6, because sale 3 is redelivered after B finishes sale 4', '1 2 4 5 6, because sale 3 dies with the consumer'], answer: 1, why: 'The broker still holds the unacknowledged sale 3 and hands it out again, but B has already moved past it. The sale survives and its place in line does not.' },
        takeaway: 'A queue keeps messages safe by redelivering them. That same redelivery breaks their sequence and can run them twice.',
        sim: simQueue
      },
      {
        id: 'log', title: 'A log you can reread',
        body: `<p>A log-style broker keeps a message after it is read. It appends each sale to a <span class="term">partition</span>, where its position is its <span class="term">offset</span>. Each <span class="term">consumer group</span> only remembers the offset it has reached, so several groups can read the same sales, and any group can reread.</p>`,
        more: `<p>The producer picks the partition from a <span class="term">key</span>, here the show. All sales of one show land in one partition, in the order they happened. Between partitions there is no order at all.</p>
<p>Inside a group, each partition belongs to one worker, so the number of partitions caps how many workers can share the load.</p>
<p>The costs: one slow message holds up everything behind it in its partition. A hot key, such as a Lanterns tour date, overloads one partition. And disk is finite, so old messages are removed after a retention period.</p>`,
        tasks: [
          { id: 'catch', text: 'Get 12 or more sales into the log and let email catch up', cue: ['Sell six tickets', 'Sell a ticket'],
            predict: { q: 'A log-style broker holds 12 sales. The one worker that sends confirmation emails has read only 5 of them. What happens to the other 7?', options: ['They wait in the log until the worker reaches them', 'The broker drops them to protect itself', 'Checkout is blocked until the worker catches up'], answer: 0, why: 'Appending to the log and reading from it are separate. A slow reader only has a growing gap between its offset and the end of the log.' },
            hint: 'Press <b>Sell six tickets</b>, then <b>Sell a ticket</b>, and wait for the <b>Email lag</b> tile to fall to 0.' },
          { id: 'second', text: 'Start a second group and let it read everything from offset 0', cue: ['Start seat map group', 'Sell a ticket'],
            predict: { q: 'The email group has already read every sale in the log. A new consumer group, the seat map, connects for the first time. What can it read?', options: ['Only sales that arrive from now on', 'Nothing. The email group used those sales up.', 'Every sale, starting from offset 0'], answer: 2, why: 'Reading changes nothing in the log. Each group keeps its own offsets, so a new group can start at the beginning.' },
            hint: 'Press <b>Start seat map group</b>. If the log holds fewer than 6 sales, press <b>Sell a ticket</b> as well.' },
          { id: 'rewind', text: 'Rewind email to 0 and watch every confirmation go out again', cue: 'Rewind email to 0',
            predict: { q: 'The email group has sent a confirmation for every sale in the log. You set its offsets back to 0. What do fans receive?', options: ['Nothing. The log knows those were sent.', 'Every confirmation email a second time'], answer: 1, why: 'The log stores messages and nothing about what was done with them. The offset was the only record, and you just erased it.' },
            hint: 'Press <b>Rewind email to 0</b> and watch <b>Emails sent</b> climb past <b>Sales in the log</b>.' },
          { id: 'idle', text: 'Give the email group more workers than there are partitions', cue: 'Email workers',
            predict: { q: 'A topic has 3 partitions. You give one consumer group 4 workers to go faster. What does the fourth worker do?', options: ['Nothing. No partition is left for it.', 'It shares the busiest partition with another worker', 'It reads all three as a spare copy'], answer: 0, why: 'Order inside a partition only holds with one reader, so a group gives each partition to exactly one worker. Extra workers sit idle.' },
            hint: 'Drag <b>Email workers</b> to 4.' }
        ],
        takeaway: 'A log keeps the messages and lets every reader keep its own place. Order is promised inside a partition and nowhere else.',
        sim: simLog
      },
      {
        id: 'cdc', title: 'Two systems, one truth',
        body: `<p>Shows live in the database. A search index holds a copy so fans can find them. An app that writes to both is doing a <span class="term">dual write</span>, and two writers can leave them disagreeing for good. <span class="term">Change data capture</span> (CDC) makes the index follow the database\u2019s change log.</p>`,
        more: `<p>Careful code cannot save a dual write. Two clients can reach the two systems in different orders, each system keeps a different final value, and no error is raised.</p>
<p>CDC lets one system decide the order. The price is that the index is always slightly behind the database.</p>
<p><span class="term">Event sourcing</span> takes the idea further: the application stores the events themselves as its primary record and derives every table from them.</p>
<p>A changelog grows forever unless you trim it. <span class="term">Log compaction</span> keeps only the newest record for each key.</p>`,
        tasks: [
          { id: 'diverge', text: 'Make the database and the search index disagree using dual writes', cue: 'Both clients move a show',
            predict: { q: 'Two admins move show 14 to different venues at the same moment. Each one\u2019s app writes to the database, then to the search index. One link to the index is slow. Where does show 14 end up?', options: ['The same venue in both. The last write wins everywhere.', 'The index rejects one write as a conflict', 'Database and index hold different venues, and no error'], answer: 2, why: 'The two writes reached the database in one order and the index in the other. Each system kept its own last write, and both writes succeeded.' },
            hint: 'Leave <b>App writes to both</b> selected and the slow link ticked. Press <b>Both clients move a show</b> and wait for all four dots to land.' },
          { id: 'cdc', text: 'Run the same race through the database change log', cue: ['Database change log', 'Both clients move a show'],
            predict: { q: 'Clients now write only to the database, and the search index applies the database\u2019s change log. Two admins race again and one still has a slow link to the index. What does the index end up holding?', options: ['The same venue as the database', 'The other venue, as before', 'Nothing, until someone rebuilds it'], answer: 0, why: 'The database put the two writes in one order and logged them. The index replays that log, so it must arrive at the same final value.' },
            hint: 'Pick <b>Database change log</b>, keep the slow link ticked, then press <b>Both clients move a show</b>.' },
          { id: 'rebuild', text: 'Compact the log, then rebuild the index from what is left', cue: ['Compact the log', 'Rebuild the index', 'Database change log'],
            predict: { q: 'A change log holds four entries for two shows. Compaction deletes the two older ones. You wipe the search index and rebuild it from the two entries left. Is anything missing?', options: ['Yes. The deleted entries held data the index needs.', 'No. The newest entry per show is the whole current state.'], answer: 1, why: 'An older entry for a key was already overwritten by a newer one. Dropping it changes the history and leaves the current state complete.' },
            hint: 'In <b>Database change log</b> mode, press <b>Both clients move a show</b> once so a show has older entries. Then press <b>Compact the log</b> and <b>Rebuild the index</b>.' }
        ],
        takeaway: 'Let one log decide the order of changes, and derive every other copy from that log.',
        sim: simCdc
      },
      {
        id: 'time', title: 'Two kinds of time',
        body: `<p>Every event has two times. <span class="term">Event time</span> is when it happened, stamped by the device. <span class="term">Processing time</span> is when your system handled it. They drift apart whenever a door scanner loses its connection, and your charts have to count by one of them.</p>`,
        more: `<p>Counting by processing time is easy: every count is final the moment the minute ends. But it describes your pipeline. A scanner that reconnects looks like a rush that never happened.</p>
<p>Counting by event time describes the door. It costs you certainty. Events arrive out of order, and you cannot know whether a past minute is complete, because some device may still be holding events for it. The stamp also comes from the device\u2019s own clock, which may be wrong.</p>
<p>The same gap opens when a backlog builds up, or when you replay old data after fixing a bug.</p>
<p>Here two gates each scan 3 tickets a minute.</p>`,
        tasks: [
          { id: 'late', text: 'Take gate B offline for two minutes, then bring it back', cue: ['Gate B scanner is offline', 'Next minute'],
            predict: { q: 'Two gate scanners each record 3 entries a minute. One is offline for 2 minutes, then reconnects and sends everything. A chart counts by arrival time. What does it show for the reconnect minute?', options: ['6, the same as every other minute', '12, a rush that never happened at the door', '3, because the held scans are discarded'], answer: 1, why: 'The 6 held scans arrive together with 6 fresh ones. Arrival time files all 12 under the minute the server received them.' },
            hint: 'Tick <b>Gate B scanner is offline</b>, press <b>Next minute</b> twice, untick it, then press <b>Next minute</b> once more.' },
          { id: 'short', text: 'Leave gate B offline for four minutes and read the event-time chart', cue: ['Gate B scanner is offline', 'Next minute'],
            predict: { q: 'One of two gate scanners has been offline for 4 minutes and still is. A chart that counts by event time shows half the real entries for those minutes. How does it mark them?', options: ['As incomplete, because one scanner is silent', 'It leaves them blank until every scanner reports', 'It does not. They look like four quiet minutes.'], answer: 2, why: 'The server only knows the events it has received. A scanner that is holding events looks exactly like a scanner with nothing to send.' },
            hint: 'Tick <b>Gate B scanner is offline</b> and press <b>Next minute</b> until <b>Held at gate B</b> reaches 12.' },
          { id: 'skew', text: 'Give gate B a fast clock and see where its scans land', cue: ['Gate B\u2019s clock runs 2 minutes fast', 'Next minute', 'Reset'],
            predict: { q: 'A door scanner is online, but its clock runs 2 minutes fast. It scans a ticket during minute 1. Where does a chart that counts by event time put that scan?', options: ['In minute 3, two minutes in the future', 'In minute 1. The server corrects the stamp.', 'Nowhere. Stamps from the future are rejected.'], answer: 0, why: 'Event time is whatever the device wrote. The server has no way to tell a wrong clock from a right one.' },
            hint: 'Press <b>Reset</b>, leave gate B online, tick <b>Gate B\u2019s clock runs 2 minutes fast</b> and press <b>Next minute</b>.' }
        ],
        check: { q: 'Your pipeline is down for 20 minutes, then clears the whole backlog in 1 minute. A chart counts events per minute by processing time. What does it show?', options: ['A flat line, since every event is still counted exactly once', 'Twenty empty minutes, then one enormous spike', 'The true shape, shifted 20 minutes to the right'], answer: 1, why: 'Processing time is the clock of the machine doing the counting. Every backlogged event is handled in the same minute, so that minute gets all of them.' },
        takeaway: 'Processing time tells you about your pipeline. Event time tells you about the world, and it can never promise that it is complete.',
        sim: simTime
      },
      {
        id: 'windows', title: 'Windows and stragglers',
        body: `<p>A stream never ends, so you count it in <span class="term">windows</span> and publish one result per window. With event time you also choose how long each window waits for late events. That wait is the <span class="term">allowed lateness</span>. An event that arrives after it is a <span class="term">straggler</span>.</p>`,
        more: `<ul><li><span class="term">Tumbling</span>: fixed length, back to back. Each event is in exactly one.</li>
<li><span class="term">Hopping</span>: fixed length, and a new one starts before the last one ends, so they overlap.</li>
<li><span class="term">Sliding</span>: a fixed span with no fixed edges. It groups events that fall within, say, 5 minutes of each other.</li>
<li><span class="term">Session</span>: no fixed length. It stays open while events keep coming and closes after a quiet gap.</li></ul>
<p>You can drop a straggler, and the published number stays wrong. Or you can publish a <span class="term">correction</span>, and everything downstream must cope with a number that changes. A longer wait means fewer stragglers and slower results.</p>`,
        tasks: [
          { id: 'wrong', text: 'Tumbling, stragglers dropped: make three windows wrong for good', cue: 'Allowed lateness',
            predict: { q: 'Door scans are counted in 3-minute windows and late scans are dropped. You cut the allowed lateness from 1 minute to zero. What happens to the number of wrong windows?', options: ['It falls. Windows close before trouble arrives.', 'It rises. More late scans miss their window.', 'It stays the same. Lateness only changes speed.'], answer: 1, why: 'A scan that arrives 30 seconds late was saved by the 1-minute wait. With no wait, its window has already published without it.' },
            hint: 'Keep <b>Tumbling</b> and <b>Drop</b>, and leave <b>Clock</b> at the right-hand end. Drag <b>Allowed lateness</b> down to 0.5 min or less.' },
          { id: 'wait', text: 'Wait long enough that only one window stays wrong', cue: 'Allowed lateness',
            predict: { q: 'You raise the allowed lateness on 3-minute windows from 30 seconds to 2 minutes, and two more windows come out right. What does that cost?', options: ['Nothing. Only the late scans wait.', 'More memory, and results at the same speed', 'Every count publishes 2 minutes later, late scans or not'], answer: 2, why: 'A window cannot know whether a late scan is coming, so all of them wait the full 2 minutes before publishing.' },
            hint: 'With <b>Clock</b> at the right-hand end, drag <b>Allowed lateness</b> up to 1.5 min or more.' },
          { id: 'correct', text: 'Switch stragglers to Correct and watch published numbers change', cue: 'Correct',
            predict: { q: 'A window published a count of 5. A late scan for it arrives, and the processor is set to correct results. What do readers of that count see?', options: ['5, and later 6. A published number changes.', '6 only. The window was held back until it was right.', '5 for good. Published counts are final.'], answer: 0, why: 'The first result went out on time and a second one replaces it. Anything that already used the 5 has to cope with the change.' },
            hint: 'Under <b>Stragglers</b>, pick <b>Correct</b>. Keep <b>Clock</b> at the right-hand end.' },
          { id: 'session', text: 'Play session windows from the start and watch them grow', cue: ['Session', 'Play from 0'],
            predict: { q: 'Door scans come in four bursts over 12 minutes. Session windows close after 1.5 minutes of silence. How long is each window?', options: ['1.5 minutes each', 'As long as its burst, so they differ', '3 minutes each, like tumbling windows'], answer: 1, why: 'A session window has no fixed length. Every new scan pushes its end out, and it closes only after the quiet gap.' },
            hint: 'Pick <b>Session</b>, press <b>Play from 0</b> and let the clock run to the end. It takes about ten seconds.' }
        ],
        check: { q: 'A screen at the venue needs each 3-minute entry count within 30 seconds of the window ending. A few scans arrive up to 5 minutes late. Which setup fits?', options: ['Allowed lateness of 5 minutes, so nothing is ever missed', 'Allowed lateness of 30 seconds or less, with corrections for whatever arrives later', 'Count by arrival time and set allowed lateness to 5 minutes'], answer: 1, why: 'Waiting 5 minutes breaks the 30-second requirement on every window in order to cover a few scans. Publish early and correct the few windows that need it.' },
        takeaway: 'Every windowed result is a bet that no more events are coming. Decide how long to wait and what happens when the bet loses.',
        sim: simWindows
      },
      {
        id: 'join', title: 'Joining streams',
        body: `<p>A sale event carries a fan id and nothing else about the fan. To check it against the fraud list, the processor keeps its own copy of the fans table, fed by that table\u2019s changelog. That is a <span class="term">stream-table join</span>. A <span class="term">stream-stream join</span> pairs events from two streams.</p>`,
        more: `<p>Asking the fans database on every sale would be slow and would load the database. The local copy is fast and always a little behind. If the fraud team blocks a fan and the fan buys before that change arrives, the sale is judged on old data. A replay next week may read the two streams in a different order and judge it differently.</p>
<p>A stream-stream join here pairs a seat hold with its payment. The processor keeps unmatched holds in memory for a <span class="term">join window</span>. A wider window matches more pairs and holds more state. When the window runs out, the processor gives up and releases the seat.</p>`,
        tasks: [
          { id: 'stale', text: 'Block fan 7, then let them buy before the processor finds out', cue: ['Flip fan 7\u2019s fraud flag', 'Fan 7 buys'],
            predict: { q: 'The fraud team blocks a fan in the database. One second later the fan buys a ticket. The stream processor\u2019s copy of the fans table runs 2 seconds behind. What happens to the sale?', options: ['It is approved. The copy still says trusted.', 'It is stopped. The block is already in the database.', 'It waits until the copy has caught up'], answer: 0, why: 'The processor never asks the database. It judges each sale with whatever its own copy says at that moment, and the block is still in transit.' },
            hint: 'Press <b>Flip fan 7\u2019s fraud flag</b>, then press <b>Fan 7 buys</b> straight away, while the change is still travelling.' },
          { id: 'fresh', text: 'Wait for the change to land, then buy again', cue: ['Flip fan 7\u2019s fraud flag', 'Fan 7 buys'],
            predict: { q: 'A fan was blocked 3 seconds ago, and the stream processor\u2019s copy of the fans table runs 2 seconds behind. The fan buys now. Does the processor have to ask the database to get this right?', options: ['Yes. A local copy can never be trusted.', 'No. The block has reached its copy, so it stops the sale.'], answer: 1, why: 'The copy is wrong only for the length of the changelog lag. Once a change has arrived, the local answer matches the database.' },
            hint: 'Press <b>Flip fan 7\u2019s fraud flag</b>, wait until <b>Processor copy says</b> matches <b>Database says</b>, then press <b>Fan 7 buys</b>.' },
          { id: 'match', text: 'Pair a seat hold with its payment', cue: ['Hold + payment', 'A fan holds a seat', 'Oldest hold pays'],
            predict: { q: 'A seat hold arrives on one stream. A minute later its payment arrives on another. How does the stream processor know which hold the payment belongs to?', options: ['It looks the hold up in the orders database', 'It cannot. Each event is handled alone.', 'It kept the hold in memory, waiting for this payment'], answer: 2, why: 'To join two streams the processor has to remember unmatched events from one until their partner turns up on the other.' },
            hint: 'Pick <b>Hold + payment</b>. Press <b>A fan holds a seat</b>, then <b>Advance 1 min</b>, then <b>Oldest hold pays</b>.' },
          { id: 'expire', text: 'Let a hold wait past the join window', cue: ['Hold + payment', 'A fan holds a seat', 'Advance 1 min'],
            predict: { q: 'A stream processor joins seat holds with payments, using a 4-minute join window. A fan holds a seat and has not paid after 5 minutes. What has the processor done?', options: ['Given up on the hold and freed its memory', 'Nothing. It waits as long as the payment takes.', 'Asked the payment service whether to keep waiting'], answer: 0, why: 'State kept forever would grow without limit. The join window says how long an unmatched event may wait before it is dropped.' },
            hint: 'In <b>Hold + payment</b>, press <b>A fan holds a seat</b>, then <b>Advance 1 min</b> five times. A shorter <b>Join window</b> gets you there sooner.' }
        ],
        takeaway: 'A stream join depends on timing. Know how stale your lookup table can be and how long you hold on to unmatched events.',
        sim: simJoin
      },
      {
        id: 'once', title: 'Crash and replay',
        body: `<p>A stream job runs for months, so one day it will crash halfway through a sale. To recover, it saves a <span class="term">checkpoint</span>, its offset in the input, and restarts from there. The danger is the gap between writing a result and saving the offset.</p>`,
        more: `<p>Write first and save second, and a crash in the gap makes the replay write the result again. That is <span class="term">at-least-once</span>. Save first and write second, and the same crash loses the result. That is <span class="term">at-most-once</span>.</p>
<div class="vs"><div><h4>Idempotent write</h4><ul><li class="good">Writing twice leaves the same state as writing once.</li><li class="bad">Needs a stable key for every result and a store that can overwrite.</li></ul></div>
<div><h4>Atomic commit</h4><ul><li class="good">Result and offset are saved in one transaction: both or neither.</li><li class="bad">Both must live in one system, or you pay for a commit protocol across two.</li></ul></div></div>
<p>Either way, the sale is still processed twice. Only its effect happens once. That is all "exactly once" ever means.</p>`,
        tasks: [
          { id: 'dup', text: 'Write, then save: crash mid-sale and pay a promoter twice', cue: ['Step', 'Crash the job'],
            predict: { q: 'A payout job writes $40 to the ledger for a sale, then crashes before it saves its offset. It restarts from the last saved offset. What happens to that sale?', options: ['It is paid out a second time', 'It is skipped, because the ledger already has it', 'The job asks the ledger where it stopped'], answer: 0, why: 'The saved offset still points before that sale, so the job reads it again. Nothing tells the job that its earlier write went through.' },
            hint: 'In <b>Write, then save</b>, press <b>Step</b> once, then <b>Crash the job</b>, then <b>Step</b> again.' },
          { id: 'lost', text: 'Save, then write: crash mid-sale and lose a payout', cue: ['Save, then write', 'Step', 'Crash the job'],
            predict: { q: 'A payout job saves its offset first and writes the $40 payout second. It crashes between the two steps and restarts from the saved offset. What happens to that sale?', options: ['It is paid out late, after the restart', 'It is never paid out', 'It is paid out twice'], answer: 1, why: 'The saved offset already points past the sale, so the restarted job never reads it again. The write that was pending died with the job.' },
            hint: 'Pick <b>Save, then write</b>, press <b>Step</b> once, then <b>Crash the job</b>.' },
          { id: 'fix', text: 'Crash mid-sale with an idempotent write and still pay once', cue: ['Idempotent write', 'Step', 'Crash the job'],
            predict: { q: 'A payout job stores each payout under its sale number, so writing it again overwrites the same row. It writes sale 0, crashes before saving its offset, and replays. What is the result?', options: ['Sale 0 processed once, one payout', 'Sale 0 processed twice, two payouts', 'Sale 0 processed twice, one payout'], answer: 2, why: 'The replay still happens and the job does the work again. The second write lands on the same key, so the ledger ends up the same.' },
            hint: 'Pick <b>Idempotent write</b>. Press <b>Step</b>, then <b>Crash the job</b>, then <b>Step</b> twice to finish that sale. <b>Atomic commit</b> also works: crash, then <b>Step</b>.' }
        ],
        check: { q: 'A stream job may replay any message after a crash. Which of these writes is safe to run twice as it stands?', options: ['Add $40 to the promoter\u2019s balance', 'Set the payout for sale 3 to $40', 'Append a $40 row to the payout file'], answer: 1, why: 'Setting a keyed value twice leaves the same state as setting it once. Adding and appending change the result every time they run.' },
        takeaway: 'Replay is how stream jobs recover, so every output must be safe to produce twice.',
        sim: simOnce
      },
      {
        id: 'boss', kind: 'challenge', title: 'One stream, three teams',
        body: `<p>Three Stagelark teams read the same event stream, and each means something different by "correct". For each one, design the pipeline, then play a recording through it. Every recording contains late events and one crash.</p>`,
        more: `<p>No single design wins all three. A setting that makes payouts exact makes the sales line useless.</p>
<p>Requirements marked <b>must have</b> cost every star if they fail. The others cost one star each.</p>
<p>After each run, read the notes. Each line names the choice that caused the outcome. Change one setting at a time and play it again.</p>`,
        levels: [{ id: 'billing', title: 'Promoter payouts' }, { id: 'trend', title: 'Selling-fast line' }, { id: 'journeys', title: 'Sessions in the fan app' }],
        sim: simBoss
      }
    ]
  });
})();
