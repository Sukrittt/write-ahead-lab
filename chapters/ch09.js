/* Chapter 9: Agreeing on one truth. Linearizability, ordering, atomic commit and consensus. */
(function () {
  'use strict';
  const D = Lab.draw;
  const plural = (n, one, many) => n + ' ' + (n === 1 ? one : (many || one + 's'));
  const cap = (arr, x, max) => { arr.push(x); while (arr.length > max) arr.shift(); };

  /* ---------- shared: judging a history of reads and writes on one register ---------- */
  /* A finished read r breaks linearizability when an operation that ENDED before r BEGAN had already
     established a newer version: an acknowledged write ('ack') or another client's read ('seen').
     Exact for a register whose writes do not overlap each other and whose versions only go up.
     op: { c: row, k: 'w' | 'r', ver, s: start, e: end or null } */
  function violates(ops, r) {
    let ack = null, seen = null;
    ops.forEach(o => {
      if (o === r || o.e == null || o.ver == null || o.e >= r.s || o.ver <= r.ver) return;
      if (o.k === 'w') { if (!ack || o.ver > ack.ver) ack = o; } else if (!seen || o.ver > seen.ver) seen = o;
    });
    return ack ? { why: 'ack', other: ack } : seen ? { why: 'seen', other: seen } : null;
  }
  /* bars on a timeline: X maps time to pixels, rowY[op.c] is the row centre, fmt(op) is the label above the bar */
  function drawOps(ctx, ops, X, rowY, now, fmt) {
    const th = Lab.theme();
    ops.forEach(o => {
      const xa = X(o.s), xb = Math.max(X(o.e == null ? now : o.e), xa + 3), y = rowY[o.c];
      D.rrect(ctx, xa, y - 8, xb - xa, 16, 4);
      ctx.fillStyle = o.k === 'w' ? th.panel : o.via === 'F' ? th.accent2 : o.via === 'L' ? th.accent : th.panel2; ctx.fill();
      ctx.lineWidth = o.bad || o.pick ? 3 : 1.5; ctx.strokeStyle = o.bad ? th.bad : o.pick ? th.accent : o.k === 'w' ? th.hot : th.ink; ctx.stroke();
      if (o.at != null) { ctx.beginPath(); ctx.arc(X(o.at), y, 2.5, 0, 7); ctx.fillStyle = o.k === 'w' ? th.hot : th.bg; ctx.fill(); }
      D.text(ctx, fmt(o) + (o.bad ? ' \u2715' : ''), (xa + xb) / 2, y - 18, { size: 10.5, weight: o.bad ? 700 : 500, color: o.bad ? 'bad' : o.k === 'w' ? 'hot' : 'ink' });
    });
    ops.forEach(o => {
      if (!o.bad) return;
      const p = o.bad.other; ctx.save(); ctx.strokeStyle = th.bad; ctx.lineWidth = 1.5; ctx.setLineDash([4, 3]);
      ctx.beginPath(); ctx.moveTo(X(p.e), rowY[p.c] + (p.c < o.c ? 8 : -8)); ctx.lineTo(X(o.s), rowY[o.c] + (p.c < o.c ? -8 : 8)); ctx.stroke(); ctx.restore();
    });
  }

  /* ---------- station 1: the one-copy illusion (2D timeline) ---------- */
  function simLinear(stage, lab) {
    const WT = 0.4, WACK = 1.4, RT = 0.3, WHO = ['A', 'B', 'C'], bid = v => '$' + (40 + v * 5);
    let now, until, ops, lead, fol, ver, pend, mode = 'any', lag = 2, nViol;
    const at = (d, fn) => { pend.push({ t: now + d, fn }); pend.sort((a, b) => a.t - b.t); };
    const cur = strip => strip[strip.length - 1].ver;
    function reset() { now = 0; until = 0; ops = []; ver = 0; lead = [{ t: 0, ver: 0 }]; fol = [{ t: 0, ver: 0 }]; pend = []; nViol = 0; }
    reset();
    function write() {
      if (ops.some(o => o.k === 'w' && o.e == null)) { note.set('Client A is still waiting for its last write to be acknowledged.'); return; }
      const op = { c: 0, k: 'w', ver: ++ver, s: now, e: null }; cap(ops, op, 26);
      log.add('A sends: set the bid to ' + bid(op.ver) + '.', 'ink');
      at(WT, () => { op.at = now; cap(lead, { t: now, ver: op.ver }, 14); at(lag, () => { if (op.ver > cur(fol)) cap(fol, { t: now, ver: op.ver }, 14); }); });
      at(WT + WACK, () => { op.e = now; log.add('A\u2019s write of ' + bid(op.ver) + ' is acknowledged at ' + now.toFixed(1) + ' s.', 'ink'); });
    }
    function read(c, manual) {   // manual: the reader pressed a read button (the scripted race does not count for 'overlap')
      if (ops.some(o => o.c === c && o.e == null)) return;
      const via = mode === 'any' && c === 2 ? 'F' : 'L', op = { c, k: 'r', ver: null, s: now, e: null, via, manual }; cap(ops, op, 26);
      at(RT, () => { op.ver = cur(via === 'F' ? fol : lead); op.at = now; op.behind = cur(fol) < cur(lead); });
      at(RT * 2, () => { op.e = now; judge(op); });
    }
    function judge(op) {
      const who = WHO[op.c], src = op.via === 'F' ? 'the follower' : 'the leader', v = violates(ops, op);
      const over = ops.some(o => o.k === 'w' && o.s < op.e && (o.e == null || o.e > op.s));
      if (v) {
        op.bad = v; nViol++;
        log.add(v.why === 'ack'
          ? who + ' read ' + bid(op.ver) + ' from ' + src + '. But the write of ' + bid(v.other.ver) + ' was acknowledged at ' + v.other.e.toFixed(1) + ' s, and this read began later, at ' + op.s.toFixed(1) + ' s. A read that starts after an acknowledged write must see it. Not linearizable.'
          : who + ' read ' + bid(op.ver) + ' from ' + src + '. The write was still in flight, so ' + bid(op.ver) + ' alone could pass. But ' + WHO[v.other.c] + ' had already been told ' + bid(v.other.ver) + ' at ' + v.other.e.toFixed(1) + ' s, before this read began. The value went backwards. Not linearizable.', 'bad');
        lab.done('stale');
      } else {
        log.add(who + ' read ' + bid(op.ver) + ' from ' + src + '. ' + (over ? 'It overlapped a write, so the old or the new value would both be allowed.' : 'Consistent with everything that finished before it.'), 'ok');
        if (over && op.manual) lab.done('overlap');
        if (mode === 'lead' && op.behind) lab.done('fix');
      }
      tLast.set(who + ' got ' + bid(op.ver), v ? 'bad' : 'ok'); tViol.set(String(nViol), nViol ? 'bad' : 'ok');
    }
    function race() {
      if (pend.length) { note.set('Wait for the operations in flight to finish, then run the race.'); return; }
      write(); at(0.45, () => read(1)); at(1.15, () => read(2));
    }
    lab.canvas({
      height: 276,
      draw(ctx, w, h, t, dt) {
        if (pend.length || now < until) {
          now += dt; const tn = now;
          while (pend.length && pend[0].t <= tn) { const p = pend.shift(); now = p.t; p.fn(); until = p.t + 1; }
          now = tn;
        }
        const th = lab.theme(), x0 = 62, x1 = w - 14, span = w < 480 ? 6 : 10, t0 = Math.max(0, now - span * 0.82);
        const X = tt => x0 + (tt - t0) / span * (x1 - x0), rows = [60, 102, 144], sy = [190, 220];
        ['A writes', 'B reads', 'C reads'].forEach((s, i) => D.text(ctx, s, 6, rows[i], { align: 'left', size: 10.5, color: 'muted' }));
        ['leader', 'follower'].forEach((s, i) => D.text(ctx, s, 6, sy[i] + 1, { align: 'left', size: 10.5, color: i ? 'accent2' : 'accent' }));
        ctx.save(); ctx.beginPath(); ctx.rect(x0 - 14, 0, x1 - x0 + 27, 22); ctx.rect(x0 - 1, 22, x1 - x0 + 14, h - 22); ctx.clip();
        for (let k = Math.ceil(t0); k <= t0 + span; k++) {
          ctx.strokeStyle = th.line; ctx.lineWidth = 1; ctx.beginPath(); ctx.moveTo(X(k), 24); ctx.lineTo(X(k), 234); ctx.stroke();
          D.text(ctx, k + ' s', X(k), 13, { size: 10.5, color: 'muted' });
        }
        [lead, fol].forEach((strip, i) => strip.forEach((g, j) => {
          const a = Math.max(g.t, t0), b = strip[j + 1] ? strip[j + 1].t : Math.max(now, a); if (b < t0) return;
          const xa = X(a), xb = X(b); ctx.fillStyle = g.ver % 2 ? th.panel2 : th.panel; ctx.fillRect(xa, sy[i] - 10, xb - xa, 20);
          ctx.strokeStyle = th.line; ctx.lineWidth = 1; ctx.strokeRect(xa, sy[i] - 10, xb - xa, 20);
          if (xb - xa > 30) D.text(ctx, bid(g.ver), xa + 5, sy[i] + 1, { align: 'left', size: 10.5, weight: 600, color: i ? 'accent2' : 'accent' });
        }));
        drawOps(ctx, ops.filter(o => (o.e == null ? now : o.e) >= t0 - 0.5), X, rows, now, o => o.k === 'w' ? 'set ' + bid(o.ver) : o.ver == null ? '\u2026' : bid(o.ver));
        ctx.strokeStyle = th.muted; ctx.lineWidth = 1; ctx.setLineDash([2, 3]); ctx.beginPath(); ctx.moveTo(X(now), 24); ctx.lineTo(X(now), 234); ctx.stroke(); ctx.setLineDash([]);
        ctx.restore();
        ctx.fillStyle = th.accent; ctx.fillRect(x0, 252, 10, 10); D.text(ctx, 'read answered by leader', x0 + 15, 258, { align: 'left', size: 10.5, color: 'muted' });
        ctx.fillStyle = th.accent2; ctx.fillRect(x0 + 168, 252, 10, 10); D.text(ctx, 'by follower', x0 + 183, 258, { align: 'left', size: 10.5, color: 'muted' });
      }
    });
    const bar = lab.controls();
    bar.button('Run the race', race, 'primary'); bar.button('A writes a higher bid', write); bar.button('B reads', () => read(1, true)); bar.button('C reads', () => read(2, true));
    const bar2 = lab.controls();
    bar2.choice('Reads go to', [{ value: 'any', label: 'The nearest copy' }, { value: 'lead', label: 'The leader' }], 'any', v => {
      mode = v; log.add(v === 'any' ? 'Reads go to the nearest copy again: B asks the leader, C asks the follower.' : 'Every read now goes to the leader, wherever the client sits.', 'accent');
    });
    bar2.slider('Follower lag', { min: 0, max: 3, step: 0.25, value: 2, fmt: v => v.toFixed(2) + ' s' }, v => { lag = v; });
    bar2.button('Clear', () => { reset(); log.clear(); tLast.set('\u2013'); tViol.set('0', 'ok'); });
    const tiles = lab.tiles(), tLast = tiles.tile('Last read'), tViol = tiles.tile('Reads that broke the rule', '0');
    const log = lab.log();
    const note = lab.note('Three fans bid for one front-row seat. Each bar runs from request to response. The dot is the instant the copy answered. <b>B</b> sits next to the leader and <b>C</b> next to the follower.');
  }

  /* ---------- station 2: the partition choice (2D) ---------- */
  function simPartition(stage, lab) {
    const STOCK = 3, net = lab.packets();
    const N = { id: 'N', name: 'North', x: 0, y: 0 }, S = { id: 'S', name: 'South', x: 0, y: 0 };
    let run = 0, orders, link = true, mode = 'cp', refused, over, cnt, seenCp = false, seenAp = false, tRef, tOver, tLat;
    const left = s => Math.max(0, STOCK - s.known.filter(o => !o.cancel).length);
    const learn = (s, o) => { if (s.known.indexOf(o) < 0) s.known.push(o); };
    function paint() { if (!tRef) return; tRef.set(String(refused), refused ? 'warn' : ''); tOver.set(String(over), over ? 'bad' : 'ok'); }
    function reset() { run++; net.clear(); orders = []; N.known = []; S.known = []; N.msg = S.msg = null; refused = 0; over = 0; cnt = { N: 0, S: 0 }; paint(); }
    reset();
    function order(site) { const o = { id: site.id + (++cnt[site.id]), cancel: false }; orders.push(o); return o; }
    function settle() {   // the link is up: both copies exchange everything they know
      orders.forEach(o => { learn(N, o); learn(S, o); });
      const extra = orders.filter(o => !o.cancel).length - STOCK;
      if (extra > 0) { orders.filter(o => !o.cancel).slice(-extra).forEach(o => { o.cancel = true; }); over += extra; }
      paint(); return extra > 0 ? extra : 0;
    }
    function sell(site) {
      const my = run, other = site === N ? S : N;
      if (net.list.length > 6) return;
      if (mode === 'cp' && site === S) {
        const refuse = () => { refused++; S.msg = ['refused', 'bad']; log.add('South cannot reach the leader, so it cannot know the true seat count. It refuses the sale.', 'warn'); lab.done('refuse'); paint(); };
        if (!link) { refuse(); return; }
        net.send({ from: S, to: N, dur: 0.45, label: 'sell one?', onArrive() {
          if (my !== run) return;
          if (!link) { refuse(); return; }
          if (left(N) <= 0) { S.msg = ['sold out', 'muted']; log.add('The leader says the seats are gone. South tells its fan: sold out. That answer is correct.', 'ink'); return; }
          const o = order(S); learn(N, o);
          net.send({ from: N, to: S, dur: 0.45, color: 'ok', label: 'yes', onArrive() {
            if (my !== run) return;
            learn(S, o); S.msg = ['sold ' + o.id + ' \u00b7 84 ms', 'ok']; tLat.set('84 ms', 'warn');
            log.add('South asked the leader and sold ' + o.id + '. The fan waited 84 ms for the round trip.', 'ok');
            seenCp = true; if (seenAp) lab.done('latency');
          } });
        } });
        return;
      }
      if (left(site) <= 0) { site.msg = ['sold out', 'muted']; log.add(site.name + '\u2019s copy says 0 left. It tells its fan: sold out.', 'ink'); return; }
      const o = order(site); learn(site, o); site.msg = ['sold ' + o.id + ' \u00b7 2 ms', 'ok'];
      log.add(site.name + ' checks its own copy and sells ' + o.id + ' in 2 ms.' + (link ? '' : ' The other site does not hear about it.'), link ? 'ok' : 'warn');
      if (site === S) { tLat.set('2 ms', 'ok'); if (link) { seenAp = true; if (seenCp) lab.done('latency'); } }
      if (link) net.send({ from: site, to: other, dur: 0.5, color: 'accent', onArrive() {
        if (my !== run || !link) return;
        const extra = settle();
        if (extra) { log.add('Both sites sold at the same moment, each from a copy that was already out of date. ' + plural(extra, 'order') + ' must be cancelled.', 'bad'); lab.done('oversell'); }
      } });
      paint();
    }
    function setLink(v) {
      if (v === link) return;
      link = v; linkCtl.set(v);
      if (!v) { log.add('Link cut. ' + (mode === 'cp' ? 'South can no longer ask the leader.' : 'Each site keeps selling from its own copy.'), 'warn'); return; }
      const my = run, drift = N.known.length !== S.known.length;
      net.send({ from: N, to: S, dur: 0.5, color: 'accent' });
      net.send({ from: S, to: N, dur: 0.5, color: 'accent', onArrive() {
        if (my !== run || !link) return;
        const extra = settle();
        if (extra) {
          log.add('Link healed. Together the sites promised ' + orders.length + ' seats of the ' + STOCK + ' that were left. ' + plural(extra, 'order') + ' (' + orders.filter(o => o.cancel).slice(-extra).map(o => o.id).join(', ') + ') must be cancelled: an apology, a refund and somebody\u2019s afternoon.', 'bad');
          lab.done('oversell');
        } else if (refused) log.add('Link healed. South copies what it missed. Nothing to undo. The price was ' + plural(refused, 'fan') + ' turned away.', 'ok');
        else log.add(drift ? 'Link healed. The copies exchange orders and match again. Nothing to undo this time.' : 'Link healed. The copies already match.', 'ok');
      } });
    }
    const cv = lab.canvas({
      height: 300,
      draw(ctx, w, h, t, dt) {
        const th = lab.theme(), gap = w < 480 ? 30 : 84, pw = (w - 24 - gap) / 2;
        N.bx = 12; S.bx = w - 12 - pw; N.x = N.bx + pw / 2; S.x = S.bx + pw / 2; N.y = S.y = 72;
        net.update(dt);
        D.text(ctx, link ? 'link up \u00b7 82 ms there and back' : 'LINK CUT', w / 2, 16, { size: 11, weight: link ? 500 : 700, color: link ? 'muted' : 'bad' });
        [N, S].forEach(s => { D.rrect(ctx, s.bx, 34, pw, h - 44, 10); ctx.fillStyle = th.panel; ctx.fill(); ctx.strokeStyle = th.line; ctx.lineWidth = 1.5; ctx.stroke(); });
        D.arrow(ctx, N.x + 26, N.y, S.x - 26, S.y, { head: false, width: 2, dash: link ? null : [3, 6], color: link ? 'muted' : 'bad' });
        net.draw(ctx);
        const stale = !link && N.known.length !== S.known.length;
        [N, S].forEach(s => {
          const lead = s === N;
          D.node(ctx, s.x, s.y, 20, { label: s.id, fill: lead ? 'accent' : 'panel', ink: lead ? 'accent-ink' : 'ink', stroke: lead ? 'accent' : 'ink', sub: lead ? 'North \u00b7 leader' : 'South' });
          D.text(ctx, 'its copy says', s.x, 126, { size: 10.5, color: 'muted' });
          D.text(ctx, left(s) + ' left', s.x, 147, { size: 19, weight: 700, color: stale && !lead && mode === 'cp' ? 'warn' : 'ink' });
          if (stale) D.text(ctx, mode === 'cp' && lead ? 'the true count' : 'may be stale', s.x, 168, { size: 10.5, color: mode === 'cp' && lead ? 'ok' : 'warn' });
          let px = s.bx + 10, py = 196;
          s.known.forEach(o => {
            const pwid = o.cancel ? 48 : 34;
            if (px + pwid > s.bx + pw - 6) { px = s.bx + 10; py += 24; }
            D.pill(ctx, o.id + (o.cancel ? ' \u2715' : ''), px + pwid / 2, py, { bg: o.cancel ? 'bad' : 'panel2', fg: o.cancel ? 'bg' : 'ink', size: 10.5 }); px += pwid + 4;
          });
          if (s.msg) D.text(ctx, s.msg[0], s.x, h - 24, { size: 10.5, weight: 600, color: s.msg[1] });
        });
      },
      onClick(x, y) { if (y > 44 && y < 100 && Math.abs(x - cv.w / 2) < 50) setLink(!link); }
    });
    const bar = lab.controls();
    bar.button('Sell one at North', () => sell(N)); bar.button('Sell one at South', () => sell(S));
    const linkCtl = bar.toggle('Link up', true, setLink);
    const bar2 = lab.controls();
    bar2.choice('South', [{ value: 'cp', label: 'Asks the leader' }, { value: 'ap', label: 'Answers locally' }], 'cp', v => {
      mode = v; log.add(v === 'cp' ? 'Design: South forwards every sale to the leader at North.' : 'Design: South answers from its own copy and tells North afterwards.', 'accent');
    });
    bar2.button('Reset', () => { reset(); log.clear(); log.add('Back to ' + STOCK + ' seats. Order history cleared.', 'ink'); });
    const tiles = lab.tiles(); tRef = tiles.tile('Turned away by the cut', '0'); tOver = tiles.tile('Promises to undo', '0'); tLat = tiles.tile('South answered in');
    const log = lab.log();
    lab.note('One show, ' + STOCK + ' seats left, sold from two data centers. Each tag is an order a site knows about.');
    paint();
  }

  /* ---------- station 3: logical clocks and the claim race (2D) ---------- */
  function simLamport(stage, lab) {
    const NM = ['A', 'B', 'C'];
    let cnt, ev, col, claim, run = 0, cDown = false, mode = 'now';
    function reset() { run++; cnt = [0, 0, 0]; ev = []; col = 0; claim = null; }
    reset();
    function add(n, c, kind, from) { const e = { n, col: c, c: cnt[n], kind, from }; cap(ev, e, 90); return e; }
    function recv(n, from, c) { const was = cnt[n]; cnt[n] = Math.max(was, from.c) + 1; add(n, c, 'recv', from); return was; }
    function busy() {
      if (!claim || claim.phase === 'done') return false;
      note.set(claim.phase === 'stuck' ? 'The claim is stuck waiting for C. Untick "C is down", or press Reset.' : 'Let the claim play out first.'); return true;
    }
    function local(n) {
      if (busy()) return;
      if (n === 2 && cDown) { note.set('C is down. It does nothing.'); return; }
      cnt[n]++; add(n, col++, 'local'); log.add(NM[n] + ' does some work. Its counter goes to ' + cnt[n] + '.', 'ink');
    }
    function send(a, b) {
      if (busy()) return;
      if (cDown && (a === 2 || b === 2)) { note.set('C is down, so that message goes nowhere.'); return; }
      cnt[a]++; const sent = add(a, col, 'send'), was = recv(b, sent, col + 1); col += 2;
      log.add(NM[a] + ' sends a message stamped ' + sent.c + '. ' + NM[b] + ' was at ' + was + ', so it moves to max(' + was + ', ' + sent.c + ') + 1 = ' + cnt[b] + '.', cnt[b] - was > 1 ? 'accent' : 'ink');
      if (cnt[b] - was > 1) lab.done('jump');
    }
    function startClaim() {
      if (busy()) return;
      const my = ++run; cnt[0]++; cnt[1]++;
      const a = add(0, col, 'claim'), b = add(1, col, 'claim'); col++;
      claim = { a, b, win: a.c <= b.c ? 0 : 1, mode, stage: 0, phase: 'run', told: mode === 'now' ? ['yes', 'yes'] : ['wait', 'wait'] };
      log.add('A claims "moss" at ' + a.c + 'A. B claims "moss" at ' + b.c + 'B. Neither has heard of the other.', 'accent');
      log.add(mode === 'now' ? 'Each checks its own copy, finds the name free, and tells its fan: it is yours.' : 'Each holds its answer until it has heard something stamped later from every other node.', 'ink');
      lab.after(1, () => advance(my));
    }
    function advance(my) {
      if (my !== run || !claim || claim.phase !== 'run') return;
      const c = claim, lose = 1 - c.win, W = NM[c.win], L = NM[lose], first = c.win ? c.b : c.a, second = c.win ? c.a : c.b;
      if (c.stage === 0) {
        recv(0, c.b, col); recv(1, c.a, col); col++; c.stage = 1;
        if (c.mode === 'now') {
          c.told[lose] = 'revoked'; c.phase = 'done';
          log.add('The claims cross. Sorted, ' + first.c + W + ' comes before ' + second.c + L + ', so ' + W + ' wins. But ' + L + ' already told its fan yes, and now has to take the name back.', 'bad');
          lab.done('race'); return;
        }
        log.add('The claims cross. A and B now know about each other. Neither has heard from C yet.', 'ink');
      } else if (cDown) {
        c.phase = 'stuck';
        log.add('C is down and says nothing. ' + W + ' cannot rule out an earlier claim from C that is still on its way, so it keeps waiting. Nobody gets an answer.', 'bad');
        lab.done('stuck'); return;
      } else if (c.stage === 1) { recv(2, c.a, col); col++; c.stage = 2; }
      else if (c.stage === 2) { recv(2, c.b, col); col++; c.stage = 3; }
      else {
        cnt[2]++; const r = add(2, col, 'send'); recv(0, r, col + 1); recv(1, r, col + 1); col += 2;
        c.told[c.win] = 'yes'; c.told[lose] = 'no'; c.phase = 'done';
        log.add('C replies with stamp ' + r.c + '. ' + W + ' has now heard something later than its claim from every node, so no earlier claim can exist. ' + W + ' says yes and ' + L + ' says taken. Correct, at the cost of two more rounds of messages.', 'ok');
        lab.done('wait'); return;
      }
      lab.after(0.9, () => advance(my));
    }
    const TOLD = { yes: ['yes', 'ok'], wait: ['nothing yet', 'warn'], no: ['taken', 'muted'], revoked: ['yes, then NO', 'bad'] };
    lab.canvas({
      height: 292,
      draw(ctx, w, h) {
        const th = lab.theme(), x0 = 46, step = w < 480 ? 34 : 38, vis = Math.max(4, Math.floor((w - x0 - 10) / step)), first = Math.max(0, col - vis);
        const ly = [44, 98, 152], X = c => x0 + (c - first + 0.5) * step;
        NM.forEach((nm, i) => {
          const down = i === 2 && cDown;
          ctx.strokeStyle = down ? th.bad : th.line; ctx.lineWidth = 1.5; ctx.setLineDash(down ? [3, 5] : []); ctx.beginPath(); ctx.moveTo(x0, ly[i]); ctx.lineTo(w - 8, ly[i]); ctx.stroke(); ctx.setLineDash([]);
          D.text(ctx, nm, 8, ly[i] - 8, { align: 'left', size: 14, weight: 700, color: down ? 'bad' : 'ink' });
          D.text(ctx, down ? 'down' : 'at ' + cnt[i], 8, ly[i] + 9, { align: 'left', size: 10.5, color: down ? 'bad' : 'muted' });
        });
        const shown = ev.filter(e => e.col >= first);
        shown.forEach(e => {
          if (!e.from || e.from.col < first) return;
          const xa = X(e.from.col), ya = ly[e.from.n], xb = X(e.col), yb = ly[e.n], d = Math.hypot(xb - xa, yb - ya) || 1, ux = (xb - xa) / d, uy = (yb - ya) / d;
          D.arrow(ctx, xa + ux * 11, ya + uy * 11, xb - ux * 12, yb - uy * 12, { color: 'muted' });
        });
        shown.forEach(e => {
          const hot = e.kind === 'claim';
          ctx.beginPath(); ctx.arc(X(e.col), ly[e.n], 11, 0, 7); ctx.fillStyle = hot ? th.hot : th.panel; ctx.fill();
          ctx.lineWidth = 1.5; ctx.strokeStyle = hot ? th.hot : e.kind === 'local' ? th.muted : th.ink; ctx.stroke();
          D.text(ctx, e.c, X(e.col), ly[e.n] + 1, { size: 11, weight: 600, color: hot ? 'bg' : 'ink' });
        });
        D.text(ctx, 'total order: sort by counter, then by name', 8, 186, { align: 'left', size: 10.5, color: 'muted' });
        const fit = Math.max(3, Math.floor((w - 16) / 34)), sorted = shown.slice().sort((p, q) => p.c - q.c || p.n - q.n).slice(-fit);
        sorted.forEach((e, i) => D.pill(ctx, e.c + NM[e.n], 8 + 15 + i * 34, 208, { bg: e.kind === 'claim' ? 'hot' : 'panel2', fg: e.kind === 'claim' ? 'bg' : 'ink', size: 10.5 }));
        if (!claim) D.wrap(ctx, 'Each circle is an event, numbered with its node\u2019s counter. Press the claim button to race two claims for one username.', 8, 234, w - 16, 16, { size: 11, color: 'muted', mono: false });
        else [claim.a, claim.b].forEach((e, i) => {
          const tl = TOLD[claim.told[i]];
          D.text(ctx, NM[i] + ' claimed at ' + e.c + NM[i] + ' \u00b7 fan told: ' + tl[0], 8, 242 + i * 22, { align: 'left', size: 10.5, weight: 600, color: tl[1] });
        });
      },
      onClick(x, y) { const i = [44, 98, 152].findIndex(v => Math.abs(v - y) < 20); if (i >= 0 && x > 46) local(i); }
    });
    const bar = lab.controls();
    NM.forEach((nm, i) => bar.button(nm + ' works', () => local(i)));
    bar.button('A \u2192 B', () => send(0, 1)); bar.button('B \u2192 C', () => send(1, 2)); bar.button('C \u2192 A', () => send(2, 0));
    const bar2 = lab.controls();
    bar2.button('A and B both claim "moss"', startClaim, 'primary');
    bar2.choice('Answer the fan', [{ value: 'now', label: 'At once' }, { value: 'wait', label: 'After hearing from all' }], 'now', v => { mode = v; });
    const bar3 = lab.controls();
    bar3.toggle('C is down', false, v => {
      cDown = v; log.add(v ? 'C goes down. It sends and receives nothing.' : 'C is back.', 'warn');
      if (!v && claim && claim.phase === 'stuck') { claim.phase = 'run'; const my = run; lab.after(0.6, () => advance(my)); }
    });
    bar3.button('Reset', () => { reset(); log.clear(); note.set(HINT); });
    const log = lab.log();
    const HINT = 'A "works" button is a local event. An arrow button sends one message. You can also tap a node\u2019s line to add a local event.';
    const note = lab.note(HINT);
  }

  /* ---------- station 4: same log, same state (2D) ---------- */
  function simLog(stage, lab) {
    const START = 100, CMD = { dep: { label: '+50', say: 'top up 50', f: b => b + 50 }, int: { label: '+10%', say: 'add a 10% bonus', f: b => Math.round(b * 1.1) } };
    const net = lab.packets(), cl = [{ x: 0, y: 0 }, { x: 0, y: 0 }], sq = { x: 0, y: 0 }, top = [{ x: 0, y: 0 }, { x: 0, y: 0 }, { x: 0, y: 0 }];
    let run = 0, nodes, master, base, seq, mode = 'arrive', sawHold, said, total, replaying, shown = '';
    function reset() {
      run++; net.clear(); nodes = [0, 1, 2].map(i => ({ i, log: [], bal: START, next: 1, hold: [] }));
      master = []; base = { bal: START, slot: 0 }; seq = 0; sawHold = false; said = false; total = 0; replaying = false;
    }
    reset();
    function apply(n, m) { n.bal = CMD[m.cmd].f(n.bal); cap(n.log, { cmd: m.cmd, slot: m.slot, bal: n.bal }, 7); }
    function deliver(n, m) {
      if (m.slot == null) { apply(n, m); return; }
      if (m.slot < n.next || n.hold.some(x => x.slot === m.slot)) return;          // already have it
      if (m.slot > n.next) {
        cap(n.hold, m, 8); sawHold = true;
        log.add('Node ' + (n.i + 1) + ' receives #' + m.slot + ' but has not seen #' + n.next + ' yet. It holds #' + m.slot + ' back.', 'accent'); return;
      }
      apply(n, m); n.next++;
      for (let nx = n.hold.find(x => x.slot === n.next); nx; nx = n.hold.find(x => x.slot === n.next)) {
        n.hold.splice(n.hold.indexOf(nx), 1); apply(n, nx); n.next++;
        log.add('Node ' + (n.i + 1) + ' now has #' + (nx.slot - 1) + ', so it applies the held #' + nx.slot + ' right after it.', 'ok');
      }
    }
    function submit(cmd, who, pre, delays) {
      const my = run; total++;
      if (mode === 'arrive') {
        log.add('Client ' + (who + 1) + ' sends "' + CMD[cmd].say + '" straight to all three nodes.', 'ink');
        nodes.forEach((n, i) => net.send({ from: cl[who], to: top[i], dur: delays[i], label: CMD[cmd].label, onArrive() { if (my === run) deliver(n, { cmd, slot: null }); } }));
        return;
      }
      net.send({ from: cl[who], to: sq, dur: pre, label: CMD[cmd].label, onArrive() {
        if (my !== run) return;
        const m = { cmd, slot: ++seq }; master.push(m);
        if (master.length > 30) { const old = master.shift(); base = { bal: CMD[old.cmd].f(base.bal), slot: old.slot }; }
        log.add('The sequencer gives "' + CMD[cmd].say + '" slot #' + m.slot + ' and sends it to every node.', 'ink');
        nodes.forEach((n, i) => net.send({ from: sq, to: top[i], dur: delays[i], color: 'accent', label: '#' + m.slot, onArrive() { if (my === run) deliver(n, m); } }));
      } });
    }
    const room = () => { if (net.list.length > 18) { note.set('Let the messages in flight land first.'); return false; } return true; };
    function race() {
      if (!room()) return;
      if (mode === 'arrive') { submit('dep', 0, 0, [0.5, 0.55, 1.4]); submit('int', 1, 0, [1.05, 1.0, 0.5]); }
      else { submit('dep', 0, 0.3, [0.5, 0.55, 1.4]); submit('int', 1, 0.42, [0.5, 0.55, 0.3]); }
    }
    function wipe() {
      if (mode !== 'tob') { log.add('Without an agreed log there is nothing to replay. Node 3 would have to copy another node\u2019s balance, and the nodes may not agree on what that is.', 'warn'); return; }
      if (replaying) return;
      if (!master.length) { note.set('Nothing in the log yet. Send a few commands first.'); return; }
      const n = nodes[2], my = run, list = master.slice();
      n.log = []; n.hold = []; n.bal = base.bal; n.next = base.slot + 1; replaying = true;
      log.add('Node 3 loses its state. It starts again from balance ' + base.bal + ' and replays the log from slot #' + (base.slot + 1) + '.', 'warn');
      list.forEach((m, k) => lab.after(0.3 * (k + 1), () => {
        if (my !== run) return;
        deliver(n, m);
        if (k === list.length - 1) { replaying = false; if (n.bal === nodes[0].bal && list.length >= 2) { log.add('Node 3 replayed ' + list.length + ' slots and is back at ' + n.bal + ', the same as the others.', 'ok'); lab.done('replay'); } }
      }));
    }
    lab.canvas({
      height: 350,
      draw(ctx, w, h, t, dt) {
        const th = lab.theme(), cw = (w - 32 - 20) / 3, tob = mode === 'tob';
        const sw = Math.min(124, w * 0.34); cl[0].x = w < 480 ? w * 0.13 : w * 0.2; cl[1].x = w - cl[0].x; cl[0].y = cl[1].y = 22; sq.x = w / 2; sq.y = 40;
        nodes.forEach((n, i) => { n.bx = 16 + i * (cw + 10); top[i].x = n.bx + cw / 2; top[i].y = 76; });
        net.update(dt);
        const idle = !net.list.length && !replaying && nodes.every(n => !n.hold.length), same = nodes.every(n => n.bal === nodes[0].bal);
        if (idle && total) {
          if (!same && !said) { said = true; log.add('Nodes 1 and 2 applied +50 and then +10%. Node 3 applied +10% and then +50. Same commands, different order, different balance. Nothing will bring them back together.', 'bad'); if (mode === 'arrive') lab.done('diverge'); }
          if (same && tob && sawHold) lab.done('agree');
        }
        const st = same ? 'identical' : idle ? 'DIVERGED' : 'in flight', held = nodes[2].hold.map(m => '#' + m.slot).join(' ') || 'nothing';
        if (st + held !== shown) { shown = st + held; tState.set(st, same ? 'ok' : idle ? 'bad' : 'warn'); tHold.set(held, held === 'nothing' ? '' : 'accent'); }
        [0, 1].forEach(i => D.node(ctx, cl[i].x, cl[i].y, 8, { fill: 'hot', stroke: 'hot', sub: 'client ' + (i + 1) }));
        if (tob) D.box(ctx, sq.x - sw / 2, 6, sw, 36, { stroke: 'accent', label: 'sequencer', sub: 'next slot #' + (seq + 1), size: 11 });
        nodes.forEach((n, i) => {
          D.rrect(ctx, n.bx, 70, cw, h - 80, 8); ctx.fillStyle = th.panel; ctx.fill(); ctx.strokeStyle = th.line; ctx.lineWidth = 1.5; ctx.stroke();
          D.text(ctx, 'node ' + (i + 1), n.bx + cw / 2, 88, { size: 11, weight: 700 });
          n.log.forEach((e, k) => {
            const y = 110 + k * 21;
            if (e.slot != null) D.text(ctx, '#' + e.slot, n.bx + 6, y, { align: 'left', size: 10.5, color: 'muted' });
            D.text(ctx, CMD[e.cmd].label, n.bx + (e.slot == null ? 8 : cw < 100 ? 26 : 34), y, { align: 'left', size: cw < 100 ? 10.5 : 11, weight: 600, color: e.cmd === 'dep' ? 'accent' : 'accent2' });
            D.text(ctx, e.bal, n.bx + cw - 6, y, { align: 'right', size: 10.5, color: 'muted' });
          });
          if (n.hold.length) D.box(ctx, n.bx + 5, 254, cw - 10, 22, { fill: 'bg', stroke: 'accent', dash: [4, 3], label: 'holds ' + n.hold.slice(0, 2).map(m => '#' + m.slot).join(' '), size: 10.5 });
          const odd = !same && nodes.filter(m => m.bal === n.bal).length === 1;
          D.text(ctx, 'balance', n.bx + cw / 2, h - 50, { size: 10.5, color: 'muted' });
          D.text(ctx, n.bal, n.bx + cw / 2, h - 30, { size: 18, weight: 700, color: same ? 'ok' : odd && idle ? 'bad' : 'ink' });
        });
        net.draw(ctx);
      }
    });
    const bar = lab.controls();
    bar.choice('Delivery', [{ value: 'arrive', label: 'As it arrives' }, { value: 'tob', label: 'Total order' }], 'arrive', v => {
      mode = v; reset(); log.clear();
      log.add(v === 'tob' ? 'Total order: every command first gets a slot number from the sequencer. Nodes apply slots strictly in sequence.' : 'No ordering: each node applies a command the moment it arrives. All balances reset to ' + START + '.', 'accent');
    });
    bar.button('Race two commands', race, 'primary');
    const bar2 = lab.controls();
    bar2.button('Top up 50', () => { if (room()) submit('dep', 0, 0.3, [0.5, 0.55, 0.8]); });
    bar2.button('Add 10% bonus', () => { if (room()) submit('int', 1, 0.3, [0.55, 0.5, 0.8]); });
    bar2.button('Wipe node 3 and replay', wipe);
    bar2.button('Reset', () => { reset(); log.clear(); });
    const tiles = lab.tiles(), tState = tiles.tile('The three balances are', 'identical'), tHold = tiles.tile('Node 3 is holding back', 'nothing');
    const log = lab.log();
    const note = lab.note('Each node keeps one fan\u2019s credit balance, starting at ' + START + '. The race sends a top-up and a bonus at the same moment from two clients. Node 3 sits on a slow link, so they reach it in the opposite order.');
  }

  /* ---------- station 5: two-phase commit and the in-doubt window (2D) ---------- */
  function simTwopc(stage, lab) {
    const net = lab.packets(), CO = { x: 0, y: 0 };
    const P = [{ name: 'Orders', row: 'order 812' }, { name: 'Seats', row: 'seat 14C' }, { name: 'Billing', row: 'card hold' }];
    let run = 0, now = 0, txid = 0, tx, coUp, disk, voteNo = false, crash = false, queued, doubtT, tick, shown = '';
    function reset() { run++; net.clear(); tx = null; coUp = true; disk = ''; queued = 0; doubtT = 0; tick = 0; P.forEach(p => { p.st = 'idle'; p.since = 0; p.alone = false; }); }
    reset();
    function start() {
      if (!coUp) { note.set('The coordinator is down. Restart it first.'); return; }
      if (tx && !tx.done) { note.set('Transaction T' + tx.id + ' is still open. Let it finish first.'); return; }
      const my = ++run, cur = tx = { id: ++txid, votes: 0, yes: 0, decision: null, done: false, told: false, back: false };
      net.clear(); queued = 0; doubtT = 0; P.forEach(p => { p.st = 'idle'; p.alone = false; });
      log.add('T' + cur.id + ', phase 1: the coordinator asks all three to prepare.', 'accent');
      P.forEach((p, i) => net.send({ from: CO, to: p, dur: 0.6 + i * 0.12, label: 'prepare?', onArrive() {
        if (my !== run) return;
        const no = i === 1 && voteNo;
        if (no) { p.st = 'aborted'; log.add('Seat 14C is already held. Seats votes no and aborts at once. It promised nothing, so it is free to.', 'warn'); }
        else { p.st = 'prepared'; p.since = now; log.add(p.name + ' writes the change to disk, locks its row and votes yes. From here on it may not decide alone.', 'ink'); }
        net.send({ from: p, to: CO, dur: 0.6, color: no ? 'bad' : 'ok', label: no ? 'no' : 'yes', onArrive() {
          if (my !== run) return;
          cur.votes++; if (!no) cur.yes++;
          if (cur.votes === 3) decide(my);
        } });
      } }));
    }
    function decide(my) {
      tx.decision = tx.yes === 3 ? 'commit' : 'abort'; disk = 'T' + tx.id + ' ' + tx.decision;
      log.add(tx.decision === 'commit' ? 'Three yes votes. The coordinator writes "commit" to its disk. That write is the point of no return.' : 'One vote was no. The coordinator writes "abort" to its disk.', 'accent');
      if (crash) { coUp = false; log.add('The coordinator crashes before it tells anyone. The decision exists only on its disk, and no participant can read that.', 'bad'); return; }
      lab.after(0.5, () => { if (my === run) tell(my); });
    }
    function tell(my) {
      if (!tx || tx.done || tx.told || !coUp) return;
      tx.told = true; let left = 3; const d = tx.decision;
      log.add('T' + tx.id + ', phase 2: the coordinator sends "' + d + '" to everyone.', 'accent');
      P.forEach((p, i) => net.send({ from: CO, to: p, dur: 0.6 + i * 0.12, color: d === 'commit' ? 'ok' : 'bad', label: d, onArrive() {
        if (my !== run) return;
        if (p.st === 'prepared') p.st = d === 'commit' ? 'committed' : 'aborted';
        if (--left === 0) finish();
      } }));
    }
    function finish() {
      tx.done = true; queued = 0;
      const com = P.filter(p => p.st === 'committed').length, alone = P.find(p => p.alone);
      if (com === 3) { log.add('All three committed. The order, the seat and the charge changed together.', 'ok'); lab.done('commit'); }
      else if (com === 0 && alone) log.add(alone.name + ' guessed abort and the decision was abort. Right by luck. It had no way to know.', 'warn');
      else if (com === 0) { log.add('All three aborted' + (tx.yes < 3 ? ', including the two that had voted yes' : '') + '. Nothing changed anywhere.', 'ok'); if (tx.yes < 3) lab.done('abort'); }
      else log.add((alone ? alone.name : 'One participant') + ' aborted on its own, and the other two committed once the coordinator was back. Part of the checkout happened and part did not. This is the outcome two-phase commit exists to prevent.', 'bad');
      if (tx.back) lab.done('recover');
    }
    function restart() {
      if (coUp) { note.set('The coordinator is already running.'); return; }
      coUp = true;
      if (!tx || tx.done) { log.add('The coordinator is back. Nothing was left open.', 'ink'); return; }
      tx.back = true; const my = run;
      log.add('The coordinator restarts and reads its disk: "' + disk + '". It carries on from there.', 'ok');
      lab.after(0.5, () => { if (my === run) tell(my); });
    }
    function giveUp() {
      const p = P[1].st === 'prepared' ? P[1] : P.find(q => q.st === 'prepared');
      if (!p || coUp) { note.set('Nobody is stuck in doubt right now. Set the coordinator to crash after the votes and start a checkout.'); return; }
      p.st = 'aborted'; p.alone = true;
      log.add(p.name + ' stops waiting, breaks its promise and aborts on its own. It does not know what the coordinator decided. Restart the coordinator to find out.', 'warn');
    }
    const PILL = { idle: ['idle', 'panel2', 'muted'], prepared: ['IN DOUBT', 'warn', 'bg'], committed: ['committed', 'ok', 'bg'], aborted: ['aborted', 'bad', 'bg'] };
    lab.canvas({
      height: 320,
      draw(ctx, w, h, t, dt) {
        now += dt;
        const th = lab.theme(), pw = (w - 24 - 16) / 3, py = 176, ph = h - py - 10, bw = Math.min(190, w - 60);
        CO.x = w / 2; CO.y = 40; P.forEach((p, i) => { p.bx = 12 + i * (pw + 8); p.x = p.bx + pw / 2; p.y = py; });
        net.update(dt);
        const doubt = P.filter(p => p.st === 'prepared'), held = doubt.length ? Math.max.apply(null, doubt.map(p => now - p.since)) : 0;
        if (doubt.length) { tick += dt; if (tick > 0.8) { tick = 0; if (queued < 99) queued++; } if (!coUp) { doubtT += dt; if (doubtT > 5) lab.done('doubt'); } }
        const sig = doubt.length + '|' + Math.floor(held) + '|' + queued;
        if (sig !== shown) { shown = sig; tDoubt.set(doubt.length + ' of 3', doubt.length ? 'warn' : 'ok'); tHeld.set(Math.floor(held) + ' s', held > 5 ? 'bad' : held ? 'warn' : ''); tWait.set(String(queued), queued > 4 ? 'bad' : queued ? 'warn' : ''); }
        P.forEach(p => D.arrow(ctx, CO.x, 72, p.x, py, { head: false, dash: coUp ? null : [3, 5], color: coUp ? 'line' : 'bad' }));
        ctx.save(); D.rrect(ctx, CO.x - bw / 2, 8, bw, 64, 8); ctx.fillStyle = th.panel; ctx.fill(); ctx.lineWidth = 2; ctx.strokeStyle = coUp ? th.accent : th.bad; if (!coUp) ctx.setLineDash([5, 4]); ctx.stroke(); ctx.restore();
        D.text(ctx, 'coordinator', CO.x, 23, { size: 12, weight: 700 });
        D.text(ctx, coUp ? (tx && !tx.done ? 'running T' + tx.id : 'waiting for work') : 'CRASHED', CO.x, 40, { size: 10.5, weight: coUp ? 500 : 700, color: coUp ? 'muted' : 'bad' });
        D.text(ctx, 'disk: ' + (disk || 'empty'), CO.x, 57, { size: 10.5, weight: 600, color: disk ? 'accent' : 'muted' });
        P.forEach(p => {
          const pl = PILL[p.st], inD = p.st === 'prepared';
          D.rrect(ctx, p.bx, py, pw, ph, 8); ctx.fillStyle = th.panel; ctx.fill(); ctx.lineWidth = inD ? 2 : 1.5; ctx.strokeStyle = inD ? th.warn : th.line; ctx.stroke();
          D.text(ctx, p.name, p.x, py + 18, { size: 12, weight: 700 });
          D.text(ctx, p.row, p.x, py + 35, { size: 10.5, color: 'muted' });
          D.pill(ctx, pl[0], p.x, py + 60, { bg: pl[1], fg: pl[2], size: 10.5 });
          D.text(ctx, inD ? 'locked ' + Math.floor(now - p.since) + ' s' : p.alone ? 'acted alone' : 'unlocked', p.x, py + 86, { size: 10.5, weight: inD ? 600 : 500, color: inD ? 'warn' : p.alone ? 'bad' : 'muted' });
          if (inD && queued) D.text(ctx, queued + ' waiting', p.x, py + 104, { size: 10.5, color: 'bad' });
        });
        net.draw(ctx);
      }
    });
    const bar = lab.controls();
    bar.button('Start a checkout', start, 'primary');
    bar.choice('Seats votes', [{ value: 'yes', label: 'Yes' }, { value: 'no', label: 'No' }], 'yes', v => { voteNo = v === 'no'; });
    const bar2 = lab.controls();
    bar2.choice('Coordinator', [{ value: 'up', label: 'Stays up' }, { value: 'crash', label: 'Crashes after the votes' }], 'up', v => { crash = v === 'crash'; });
    bar2.button('Restart the coordinator', restart);
    const bar3 = lab.controls();
    bar3.button('A participant gives up', giveUp); bar3.button('Reset', () => { reset(); log.clear(); note.set(HINT); });
    const tiles = lab.tiles(), tDoubt = tiles.tile('In doubt', '0 of 3'), tHeld = tiles.tile('Locks held for', '0 s'), tWait = tiles.tile('Requests blocked', '0');
    const log = lab.log();
    const HINT = 'Each box below the coordinator is a separate database. <b>In doubt</b> means it voted yes and is waiting to hear the decision. You can see the coordinator\u2019s disk. The participants cannot.';
    const note = lab.note(HINT);
  }
  /* ---------- station 6: terms and majorities (3D) ---------- */
  function simElection(stage, lab) {
    const narrow = stage.clientWidth < 480;
    const s = lab.scene3d({ height: 400, camera: narrow ? [0, 14.4, 16] : [0, 8, 8.9], target: [0, 0.6, 0] });
    if (!s) return;
    const N = 5, MAJ = 3, R = 3.5, MAXLOG = 7, nodes = [], nm = n => 'N' + (n.i + 1);
    let gen = 0, seq, cut, wasCut, killed, topo = 0;
    const client = s.sphere({ r: 0.34, pos: [0, 0.34, 0], color: 'hot' }); s.label('client', client, { dy: 0.7, tone: 'plain' });
    for (let i = 0; i < N; i++) {
      const a = (i / N) * Math.PI * 2 - Math.PI / 2, x = Math.cos(a) * R, z = Math.sin(a) * R;
      const n = { i, a, x, z, base: s.cyl({ r: 0.66, h: 0.6, pos: [x, 0.3, z], color: 'accent2' }), slabs: [] };
      n.label = s.label('', [x, 1.3, z]); n.base.userData.node = n; nodes.push(n);
    }
    nodes.forEach((n, i) => { const m = nodes[(i + 1) % N]; n.link = s.line([n.x, 0.05, n.z], [m.x, 0.05, m.z]); });
    const wall = s.box({ size: [9, 2.2, 0.08], pos: [0, 1.1, 0], color: 'bad', opacity: 0.22 });
    const reach = (a, b) => a.up && b.up && a.side === b.side;
    const lastTerm = n => (n.log.length ? n.log[n.log.length - 1].term : 0);
    function reset() {
      gen++; seq = 2; cut = false; wasCut = false; killed = false; topo++; wall.visible = false;
      const first = [{ term: 1, n: 1, ok: true }, { term: 1, n: 2, ok: true }];
      nodes.forEach(n => { n.up = true; n.term = 1; n.voted = 1; n.role = n.i ? 'follower' : 'leader'; n.log = first.slice(); n.side = 0; n.silence = 0; n.beat = 0; n.votes = 0; n.said = -1; });
    }
    function paint() {
      const top = Math.max.apply(null, nodes.map(n => n.term)), lead = nodes.filter(n => n.up && n.role === 'leader');
      nodes.forEach((n, i) => {
        const stale = n.up && n.role === 'leader' && n.term < top;
        s.setColor(n.base, !n.up ? 'bad' : n.role === 'leader' ? (stale ? 'warn' : 'accent') : n.role === 'candidate' ? 'hot' : 'accent2');
        while (n.slabs.length > n.log.length) s.remove(n.slabs.pop());
        while (n.slabs.length < n.log.length) { const m = s.box({ size: [0.82, 0.16, 0.82], pos: [n.x, 0.72 + n.slabs.length * 0.21, n.z], color: 'ok' }); m.userData.node = n; n.slabs.push(m); }
        n.slabs.forEach((m, k) => s.setColor(m, n.log[k].ok ? 'ok' : 'warn'));
        n.label.set(nm(n) + ' ' + (n.up ? n.role : 'down') + (narrow ? ' t' : ' \u00b7 t') + n.term);
        n.label.tone(!n.up ? 'bad' : stale || n.role === 'candidate' ? 'warn' : n.role === 'leader' ? 'accent' : '');
        n.label.setTarget([n.x, 1.25 + n.log.length * 0.21, n.z]);
        n.link.material.opacity = n.side === nodes[(i + 1) % N].side ? 0.7 : 0.1;
      });
      tLead.set(lead.length ? lead.map(n => nm(n) + ' (t' + n.term + ')').join(', ') : 'nobody', lead.length === 1 ? 'ok' : lead.length ? 'warn' : 'bad');
      tTerm.set(String(top));
      tCom.set(String(nodes.reduce((mx, n) => Math.max(mx, n.log.filter(e => e.ok).length), 0)), 'ok');
      if (cut && lead.length === 2) {
        const old = lead[0].term < lead[1].term ? lead[0] : lead[1], nw = old === lead[0] ? lead[1] : lead[0];
        if (old.term < nw.term && old.log.some(e => !e.ok) && nw.log.some(e => e.ok && e.term === nw.term)) lab.done('minority');
      }
    }
    function stepDown(n, term, by) {
      log.add(nm(n) + ' was still acting as leader of term ' + n.term + '. It hears term ' + term + ' from ' + nm(by) + '. Its own term is out of date, so it steps down to follower.', 'ok');
      n.role = 'follower'; n.term = term; n.silence = 0;
      if (wasCut && !cut) lab.done('stepdown');
    }
    /* an entry is committed once a majority stores it; a leader only counts copies of entries from its own term */
    function markCommits(L) {
      for (let i = L.log.length - 1; i >= 0; i--) {
        const e = L.log[i]; if (e.ok || e.term !== L.term) return;
        const copies = nodes.filter(m => m.log[i] === e).length; if (copies < MAJ) continue;
        for (let k = 0; k <= i; k++) L.log[k].ok = true;
        log.add('Entry #' + e.n + ' is now stored on ' + copies + ' of 5 nodes. That is a majority, so it is committed and the client gets its OK.', 'ok'); return;
      }
    }
    function sync(L, m) {
      const drop = m.log.filter(e => L.log.indexOf(e) < 0).length;
      if (drop) log.add(nm(m) + ' replaces its log with the leader\u2019s and drops ' + plural(drop, 'entry', 'entries') + ' that never reached a majority. No client was ever told OK for ' + (drop === 1 ? 'it' : 'them') + '.', 'warn');
      m.log = L.log.slice(); markCommits(L);
    }
    function heartbeat(L) {
      const g = gen, T = L.term;
      nodes.forEach(m => {
        if (m === L || !reach(L, m)) return;
        s.packet({ from: L.base, to: m.base, dur: 0.4, color: 'accent', r: 0.08, arc: 0.5, onArrive() {
          if (g !== gen || !reach(L, m) || L.role !== 'leader' || L.term !== T) return;
          if (m.term > T) { stepDown(L, m.term, m); paint(); return; }
          if (m.role === 'leader') stepDown(m, T, L);
          m.term = T; m.role = 'follower'; m.silence = 0; sync(L, m); paint();
        } });
      });
    }
    function startElection(n) {
      const g = gen, T = ++n.term;
      n.role = 'candidate'; n.voted = T; n.votes = 1; n.silence = 0;
      log.add(nm(n) + ' has heard no leader for a while. It starts term ' + T + ', votes for itself and asks every node it can reach.', 'accent');
      nodes.forEach(m => {
        if (m === n || !reach(n, m)) return;
        s.packet({ from: n.base, to: m.base, dur: 0.3, color: 'hot', onArrive() {
          if (g !== gen || !reach(n, m) || n.role !== 'candidate' || n.term !== T) return;
          if (m.term < T) { if (m.role === 'leader') stepDown(m, T, n); m.term = T; m.role = 'follower'; }
          const current = lastTerm(n) > lastTerm(m) || (lastTerm(n) === lastTerm(m) && n.log.length >= m.log.length);
          paint();
          if (m.term !== T || m.voted >= T || !current) return;
          m.voted = T; m.silence = 0;
          s.packet({ from: m.base, to: n.base, dur: 0.3, color: 'ok', onArrive() {
            if (g !== gen || !n.up || n.role !== 'candidate' || n.term !== T) return;
            if (++n.votes < MAJ) return;
            n.role = 'leader'; n.beat = 1;
            log.add(nm(n) + ' holds ' + n.votes + ' of 5 votes. That is a majority, so it is the leader of term ' + T + '.', 'ok');
            if (killed && !cut) lab.done('elect');
            paint();
          } });
        } });
      });
      paint();
    }
    function write() {
      const lead = nodes.filter(n => n.up && n.role === 'leader'), ups = nodes.filter(n => n.up).length;
      if (ups < MAJ && !cut) lab.done('stall');
      if (!lead.length) { log.add('No node is leading right now, so the write has nowhere to go. ' + (ups < MAJ ? 'With ' + plural(ups, 'node') + ' up there is no majority to elect anyone.' : 'The client waits and retries.'), 'warn'); return; }
      lead.forEach(L => {
        if (L.log.length >= MAXLOG) { note.set('The logs are full for this demo. Press Reset to clear them.'); return; }
        const g = gen, T = L.term;
        s.packet({ from: client, to: L.base, dur: 0.4, onArrive() {
          if (g !== gen || !L.up || L.role !== 'leader' || L.term !== T || L.log.length >= MAXLOG) return;
          const e = { term: T, n: ++seq, ok: false }, can = nodes.filter(m => reach(L, m)).length;
          L.log.push(e);
          log.add(nm(L) + ', leader of term ' + T + ', appends entry #' + e.n + (can < MAJ ? '. It can reach ' + plural(can, 'node') + ' of 5 counting itself. That is no majority, so the entry cannot commit and the client gets no OK.' : ' and sends it to the nodes it can reach.'), can < MAJ ? 'bad' : 'ink');
          heartbeat(L); paint();
        } });
      });
    }
    function toggle(n) {
      topo++;
      if (n.up) {
        const led = n.role === 'leader'; if (led) killed = true;
        n.up = false; n.role = 'follower';
        log.add(nm(n) + ' crashes.' + (led ? ' It was the leader of term ' + n.term + '. The others only notice silence.' : ''), 'warn');
      } else { n.up = true; n.silence = 0; n.beat = 0; log.add(nm(n) + ' restarts as a follower. Its log and its term number, ' + n.term + ', were on disk.', 'ink'); }
      paint();
    }
    function setCut(v) {
      cut = v; topo++; cutCtl.set(v);
      if (v) {
        const L = nodes.filter(n => n.up && n.role === 'leader').sort((p, q) => q.term - p.term)[0] || nodes[0], B = nodes[(L.i + 1) % N], am = L.a + Math.PI / 5;
        wasCut = true; nodes.forEach(n => { n.side = n === L || n === B ? 1 : 0; });
        wall.position.set(Math.cos(am) * R * 0.25, 1.1, Math.sin(am) * R * 0.25); wall.rotation.y = Math.PI / 2 - am; wall.visible = true;
        log.add('The network splits. ' + nm(L) + ' and ' + nm(B) + ' can talk to each other and to nobody else. The other three still reach one another.', 'warn');
      } else { nodes.forEach(n => { n.side = 0; }); wall.visible = false; log.add('The partition heals. All five nodes can talk again.', 'ok'); }
      paint();
    }
    s.onFrame((t, dt) => {
      nodes.forEach(n => {
        if (!n.up) return;
        if (n.role === 'leader') { n.beat += dt; if (n.beat >= 1) { n.beat = 0; heartbeat(n); } return; }
        n.silence += dt;
        if (n.role === 'candidate') { if (n.silence > 2) { n.role = 'follower'; n.silence = 0; log.add(nm(n) + ' did not collect a majority of votes in term ' + n.term + '. It goes back to waiting.', 'warn'); paint(); } return; }
        if (n.silence < 2 + n.i * 0.7) return;   // staggered by more than a vote round trip (0.6 s), so votes never split
        const can = nodes.filter(m => reach(n, m)).length;
        if (can >= MAJ) { startElection(n); return; }
        n.silence = 0;
        if (n.said !== topo) { n.said = topo; log.add(nm(n) + ' hears no leader. It can reach ' + plural(can, 'node') + ' of 5 counting itself. That is no majority, so it does not start an election.', 'warn'); }
      });
    });
    s.onPick(() => nodes.reduce((all, n) => all.concat(n.base, n.slabs), []), mesh => { if (mesh.userData.node) toggle(mesh.userData.node); });
    const bar = lab.controls();
    bar.button('Client writes', write, 'primary');
    bar.button('Crash the leader', () => { const L = nodes.filter(n => n.up && n.role === 'leader').sort((p, q) => q.term - p.term)[0]; if (L) toggle(L); else note.set('There is no leader to crash right now.'); }, 'danger');
    const cutCtl = bar.toggle('Partition: leader + 1 cut off', false, setCut);
    bar.button('Reset', () => { reset(); cutCtl.set(false); log.clear(); note.set(HINT); paint(); });
    const tiles = lab.tiles(), tLead = tiles.tile('Acting as leader'), tTerm = tiles.tile('Newest term'), tCom = tiles.tile('Committed entries');
    const log = lab.log();
    const HINT = 'Each slab is a log entry. Green is committed. Amber is stored but not committed. "t2" means term 2. Click a node to crash it, click again to restart it.';
    const note = lab.note(HINT);
    reset(); paint();
  }
  /* ---------- station 7: one agreed log read four ways (2D) ---------- */
  function simEquiv(stage, lab) {
    const VIEW = {
      lock: { tag: 'lock', a: 'lock?', b: 'lock?', who: ['worker A', 'worker B'],
        read: (w, l, slot) => [w + ' holds the lock. Its fencing token is the slot number, ' + slot + '.', l + ' asked second and waits its turn.'] },
      name: { tag: 'name', a: 'claim moss', b: 'claim moss', who: ['fan at A', 'fan at B'],
        read: (w, l) => ['The fan at ' + w + ' owns "moss".', 'The fan at ' + l + ' is told the name is taken.'] },
      commit: { tag: 'commit', a: 'commit T7', b: 'abort T7', who: ['coordinator', 'impatient shard'],
        read: w => ['Transaction T7 ' + (w === 'A' ? 'commits' : 'aborts') + ' on every participant.', 'The "' + (w === 'A' ? 'abort' : 'commit') + '" that landed second is ignored.'] },
      order: { tag: 'order', a: 'message x', b: 'message y', who: ['sender A', 'sender B'],
        read: (w, l) => ['Every node delivers the message from ' + w + ' first.', 'Every node delivers the message from ' + l + ' second.'] }
    };
    const net = lab.packets(), A = { x: 0, y: 0, id: 'A' }, B = { x: 0, y: 0, id: 'B' }, next = { x: 0, y: 0 };
    let run = 0, view = 'lock', slots = [], base = 0, bQuick = false, racing = false, verdict = null; const seen = {};
    function race() {
      if (racing) { note.set('The proposals are still in flight.'); return; }
      if (slots.length >= 6) { base += slots.length; slots = []; }
      const my = ++run, v = view, first = slots.length; racing = true; verdict = null;
      log.add('A proposes "' + VIEW[v].a + '" and B proposes "' + VIEW[v].b + '" at the same moment.', 'ink');
      [A, B].forEach(c => net.send({ from: c, to: next, dur: c === A ? 0.75 : bQuick ? 0.45 : 1.05, color: c === A ? 'accent' : 'accent2', label: VIEW[v][c === A ? 'a' : 'b'], onArrive() {
        if (my !== run) return;
        slots.push({ who: c.id, view: v });
        if (slots.length - first < 2) { log.add('A majority of the group agrees: slot #' + (base + slots.length) + ' holds the proposal from ' + c.id + '. That can never change.', 'accent'); return; }
        const w = slots[first].who, l = slots[first + 1].who;
        racing = false; verdict = VIEW[v].read(w, l, base + first + 1);
        log.add(verdict[0] + ' ' + verdict[1], 'ok');
        lab.done('race'); if (w === 'B') lab.done('flip');
        seen[v] = 1; if (Object.keys(seen).length === 4) lab.done('four');
      } }));
    }
    lab.canvas({
      height: w => (w < 480 ? 290 : 262),
      draw(ctx, w, h, t, dt) {
        const th = lab.theme(), cw = (w - 24) / 6, sy = 122, V = VIEW[view];
        A.x = w * 0.17; B.x = w * 0.83; A.y = B.y = 36;
        next.x = 12 + (Math.min(slots.length, 5) + 0.5) * cw; next.y = sy + 20;
        net.update(dt);
        [A, B].forEach((c, i) => D.node(ctx, c.x, c.y, 17, { label: c.id, fill: i ? 'accent2' : 'accent', ink: 'accent-ink', stroke: i ? 'accent2' : 'accent', sub: V.who[i] }));
        D.text(ctx, 'the agreed log', 12, sy - 12, { align: 'left', size: 10.5, color: 'muted' });
        for (let i = 0; i < 6; i++) {
          const e = slots[i], x = 12 + i * cw, win = e && i % 2 === 0;
          D.rrect(ctx, x + 2, sy, cw - 4, 40, 6); ctx.fillStyle = e ? th.panel2 : th.panel; ctx.fill(); ctx.lineWidth = win ? 2 : 1.5; ctx.strokeStyle = win ? th.ok : th.line; ctx.stroke();
          D.text(ctx, '#' + (base + i + 1), x + 8, sy + 11, { align: 'left', size: 10.5, color: 'muted' });
          if (e) D.text(ctx, e.who, x + cw / 2, sy + 27, { size: 15, weight: 700, color: e.who === 'A' ? 'accent' : 'accent2' });
          if (e && i % 2 === 0) D.text(ctx, VIEW[e.view].tag, x + cw, sy + 54, { size: 10.5, color: 'muted' });
        }
        net.draw(ctx);
        if (verdict) { const y = D.wrap(ctx, verdict[0], 12, sy + 74, w - 24, 17, { size: 12, weight: 600, color: 'ok', mono: false }); D.wrap(ctx, verdict[1], 12, y + 4, w - 24, 17, { size: 12, color: 'muted', mono: false }); }
        else D.wrap(ctx, racing ? 'Two proposals, one free slot. Whichever arrives first takes it, and the other moves to the next slot.' : 'Press the race button. A and B propose at the same moment, and the log has room for one proposal per slot.', 12, sy + 74, w - 24, 17, { size: 12, color: 'muted', mono: false });
      }
    });
    const bar = lab.controls();
    bar.choice('Use the log as', [{ value: 'lock', label: 'Lock' }, { value: 'name', label: 'Username' }, { value: 'commit', label: 'Commit' }, { value: 'order', label: 'Order' }], 'lock', v => { view = v; if (!racing) verdict = null; });
    const bar2 = lab.controls();
    bar2.button('Race two proposals', race, 'primary');
    bar2.toggle('B is on the faster link', false, v => { bQuick = v; });
    const log = lab.log();
    const note = lab.note('This log is the kind you built in the last station: each slot is settled by a majority and never changes. Pick a use, race two proposals, then pick another use and race again.');
  }
  /* ---------- challenge: keep it honest ---------- */
  /* field: [key, label, [[value, label], ...]]  (the first option is the naive default)
     incident: [time, short tag]      requirement: [text, test(metrics), must-have?] */
  const SCENARIOS = {
    name: {
      title: 'One username, one fan',
      brief: 'Stagelark\u2019s username registry runs on five nodes: three at the Harbor site and two at the Ridge site, joined by one link. A username is a promise. Once a fan is told "it is yours", it stays theirs and nobody else\u2019s.',
      fields: [
        ['store', 'A claim is decided by', [['local', 'Each site alone'], ['async', 'One leader, async copies'], ['log', 'Leader + majority log']]],
        ['minority', 'During a cut, the smaller side', [['accept', 'Keeps granting'], ['stale', 'Answers lookups only'], ['refuse', 'Refuses everything']]],
        ['failover', 'A dead leader is replaced by', [['first', 'Whoever notices'], ['manual', 'A person on call'], ['vote', 'Majority vote, new term']]]
      ],
      incidents: [['09:00', 'same name twice'], ['09:10', 'link cut 10 min'], ['09:40', 'leader dies']],
      reqs: [
        ['No username ever has two owners', m => m.dup === 0, true],
        ['No claim that was answered "yes" is lost', m => m.lost === 0, true],
        ['Harbor is never unable to grant names for more than 60 s', m => m.down <= 60, true],
        ['Ridge can still look names up while it is cut off', m => m.cutReads]
      ],
      sum: m => 'Names with two owners <b>' + m.dup + '</b> \u00b7 lost claims <b>' + m.lost + '</b> \u00b7 longest outage at Harbor <b>' + m.down + ' s</b>',
      run(cfg, m, say) {
        const led = cfg.store !== 'local';
        if (cfg.store === 'log') say('', 'Every claim waits until three of the five nodes have stored it: about 9 ms at Harbor, 48 ms from Ridge, which has to cross the link.', 'ink');
        if (!led) { m.dup++; say('09:00', 'Two fans claimed "rook" in the same second, one at each site. Each site checked its own copy, found the name free and said yes. The copies only compared notes afterwards. Two owners.', 'bad'); }
        else say('09:00', 'Two fans claimed "rook" in the same second. Both claims went to the one leader, which put them in order. The first got the name and the second was told it is taken.', 'ok');
        if (led && cfg.failover === 'first') { m.dup++; say('09:10', 'Ridge heard nothing from the leader, so a Ridge node promoted itself and nobody could object. Both leaders granted "wren". Two owners.', 'bad'); }
        else if (cfg.minority === 'accept') { m.dup++; say('09:10', 'Ridge kept granting names during the cut and gave out "wren". So did Harbor. After the link healed, one of the two owners had to be told no after hearing yes.', 'bad'); }
        else if (cfg.minority === 'stale') say('09:10', 'Ridge turned away new claims, since two of five nodes cannot decide anything. It kept answering lookups from its own copy, marked "as of 09:10". Harbor carried on.', 'ok');
        else { m.cutReads = false; say('09:10', 'Ridge refused every request for 10 minutes, lookups included. Safe, and more outage than this job needed.', 'warn'); }
        if (!led) say('09:40', 'A node crashed. With every site deciding alone there is no leader to replace, and no single truth either.', 'warn');
        else if (cfg.failover === 'first') { m.dup++; say('09:40', 'The leader died. Two followers noticed the silence at the same moment and both promoted themselves. Each granted names the other never saw.', 'bad'); }
        else {
          const slow = cfg.failover === 'manual', lose = cfg.store === 'async'; m.down = slow ? 840 : 6; if (lose) m.lost++;
          say('09:40', 'The leader died right after telling a fan "ibis is yours". ' + (slow ? 'Only the engineer on call may promote a node, and that took 14 minutes. Nobody could claim a name until then.' : 'The other nodes voted and a new leader started a new term after 6 s.')
            + (lose ? ' The claim for "ibis" existed only on the dead leader. The new one has never heard of it and gives "ibis" to the next fan who asks.' : ' "ibis" was on three nodes before its owner heard yes, so the new leader has it.'), lose || slow ? 'bad' : 'ok');
        }
      }
    },
    lock: {
      title: 'One payout run at a time',
      brief: 'Every night a job pays promoters their share of ticket sales. It must run on exactly one worker at a time. A worker takes a lock from a five-node lock service, then writes to a storage service. A <b>lease</b> is a lock that ends by itself after 10 s unless renewed. A <b>fencing token</b> is a number that rises by one with every grant. Storage that checks it refuses a write carrying a number lower than one it has already seen.',
      fields: [
        ['store', 'Grants are recorded on', [['async', 'One leader, async copies'], ['log', 'Leader + majority log']]],
        ['lease', 'A lock ends when', [['none', 'The holder releases it'], ['lease', 'Its 10 s lease runs out']]],
        ['fence', 'Storage checks a fencing token', [['off', 'No'], ['on', 'Yes']]],
        ['minority', 'During a cut, the smaller side', [['accept', 'Keeps granting'], ['stale', 'Answers "who holds it?"'], ['refuse', 'Refuses everything']]]
      ],
      incidents: [['01:10', 'A freezes'], ['02:30', 'holder dies'], ['03:40', 'leader dies'], ['04:50', 'network cut']],
      reqs: [
        ['Two workers never both write as the holder', m => m.dup === 0, true],
        ['A dead holder\u2019s lock frees itself within 30 s', m => m.stuck === 0, true],
        ['Nobody is given an out-of-date answer about who holds the lock', m => m.stale === 0]
      ],
      sum: m => 'Times two holders wrote <b>' + m.dup + '</b> \u00b7 locks stuck for good <b>' + m.stuck + '</b> \u00b7 out-of-date answers <b>' + m.stale + '</b>',
      run(cfg, m, say) {
        const lease = cfg.lease === 'lease', fence = cfg.fence === 'on';
        if (lease) say('', 'A lease means every holder must renew every few seconds, and the service must be reachable for that.', 'ink');
        if (!lease) say('01:10', 'Worker A froze for 25 s while holding the lock. The lock never expires, so worker B simply waited. No harm yet.', 'ok');
        else if (fence) say('01:10', 'Worker A froze for 25 s. Its lease ran out after 10 s and worker B got the lock with token 8. A woke up, still sure it held the lock, and wrote with token 7. Storage had already seen 8 and refused.', 'ok');
        else { m.dup++; say('01:10', 'Worker A froze for 25 s. Its lease ran out and worker B got the lock. A woke up, still sure it held the lock, and wrote. So did B. Storage could not tell which of them was out of date. Some promoters were paid twice.', 'bad'); }
        if (!lease) { m.stuck++; say('02:30', 'The holder\u2019s machine died with the lock. Nothing ever frees a lock without a lease. The job did not run again until someone deleted the lock by hand.', 'bad'); }
        else say('02:30', 'The holder\u2019s machine died with the lock. Its lease ran out 10 s later and the next worker took over with a higher token.', 'ok');
        if (cfg.store === 'async') { m.dup++; say('03:40', 'The lock service\u2019s leader told worker D "the lock is yours, token 10" and died before copying that anywhere. The new leader saw a free lock and a counter at 9, and gave worker E token 10 as well. Two holders with one token' + (fence ? ', so the fencing check cannot tell them apart.' : '.'), 'bad'); }
        else say('03:40', 'The lock service\u2019s leader died right after granting worker D token 10. The grant was on three of five nodes before D heard yes, so the newly elected leader knew about it. Worker E waited.', 'ok');
        if (cfg.minority === 'accept') { m.dup++; say('04:50', 'Two lock nodes were cut off and kept granting. They gave worker F the lock with token 11 while the other three nodes gave worker G token 11. Two holders, one token.', 'bad'); }
        else if (cfg.minority === 'stale') { m.stale++; say('04:50', 'Worker F asked a cut-off node who holds the lock and was told "D", from a copy five minutes old. The holder by then was G. F reported to the wrong worker and its results were dropped.', 'warn'); }
        else say('04:50', 'The two cut-off lock nodes answered every request with "cannot reach a majority". Worker F stopped and waited. The three-node side kept granting.', 'ok');
      }
    },
    transfer: {
      title: 'Both sides or neither',
      brief: 'Fans hold ticket credit in accounts spread over two shards, each a small replicated database with its own leader. A transfer takes 80 credits out of one fan\u2019s account on shard A and puts them into a friend\u2019s account on shard B. Both changes happen, or neither.',
      fields: [
        ['proto', 'The two changes are tied by', [['none', 'Nothing: two writes'], ['single', '2PC, one coordinator'], ['repl', '2PC, replicated coordinator']]],
        ['doubt', 'A shard in doubt for 10 s', [['commit', 'Commits alone'], ['abort', 'Aborts alone'], ['wait', 'Keeps waiting'], ['ask', 'Asks the other shard']]],
        ['shard', 'A shard records its yes vote on', [['async', 'Its leader only'], ['log', 'A majority of its nodes']]]
      ],
      incidents: [['10:05', 'B says no'], ['10:20', 'coord. lost'], ['10:40', 'A cut off'], ['11:00', 'A fails over']],
      reqs: [
        ['Credits are never created or destroyed', m => m.broken === 0, true],
        ['No shard is left in doubt with no way out', m => m.stuck === 0, true],
        ['No account stays locked for more than 60 s', m => m.maxLock <= 60]
      ],
      sum: m => 'Transfers left half done <b>' + m.broken + '</b> \u00b7 shards stuck for good <b>' + m.stuck + '</b> \u00b7 longest lock <b>' + (m.stuck ? 'no end' : m.maxLock + ' s') + '</b>',
      run(cfg, m, say) {
        const d = cfg.doubt, safe = cfg.shard === 'log', lock = s => { m.maxLock = Math.max(m.maxLock, s); };
        if (cfg.proto === 'none') {
          m.broken += 2;
          say('10:05', 'Shard A took 80 credits out. Then shard B refused the deposit because the receiving account was closed. Nothing ties the two writes together, so 80 credits left and arrived nowhere.', 'bad');
          say('10:20', 'The application server died between the two writes. Same result: the credits left A and never reached B.', 'bad');
          say('10:40', 'Both writes went through this time. That was luck. Nothing enforced it.', 'warn');
          if (safe) say('11:00', 'Shard A\u2019s leader crashed. The debit was on a majority of its nodes and survived. The two writes are still not tied together.', 'warn');
          else { m.broken++; say('11:00', 'Shard A\u2019s leader acknowledged a debit and crashed before copying it. The new leader never saw the debit, and shard B kept the deposit. 80 credits came from nowhere.', 'bad'); }
          return;
        }
        if (cfg.proto === 'repl') say('', 'The coordinator writes each decision to a log on three machines before it tells anyone. That adds one majority round trip to every transfer.', 'ink');
        const a1 = 'Shard B voted no, so the decision was abort. A network cut kept that news from shard A, which had voted yes, for 90 s. ';
        if (d === 'wait') { lock(90); say('10:05', a1 + 'A waited with the account locked for all 90 s, then aborted. Correct and slow.', 'warn'); }
        else if (d === 'ask') { lock(10); say('10:05', a1 + 'After 10 s A asked B directly. B had voted no, so the outcome could only be abort. A aborted and unlocked.', 'ok'); }
        else if (d === 'abort') { lock(10); say('10:05', a1 + 'After 10 s A aborted on its own. The decision happened to be abort. A guess that came out right.', 'warn'); }
        else { lock(10); m.broken++; say('10:05', a1 + 'After 10 s A committed on its own. The decision was abort. 80 credits left A and B never took them.', 'bad'); }
        const a2 = 'The coordinator\u2019s machine was destroyed after both shards voted yes and before it told either of them. ';
        if (cfg.proto === 'repl') { lock(6); say('10:20', a2 + 'Its decision was already on three machines. One of them was elected, read "commit" from the log and told both shards within 6 s.', 'ok'); }
        else if (d === 'wait' || d === 'ask') { m.stuck++; say('10:20', a2 + 'The decision existed only on its disk. ' + (d === 'ask' ? 'A asked B, but B was in doubt too. ' : '') + 'Both shards are still waiting with both accounts locked, and no code path ends it.', 'bad'); }
        else { lock(10); say('10:20', a2 + 'The decision existed only on its disk. After 10 s each shard gave up and ' + (d === 'abort' ? 'aborted' : 'committed') + ' on its own. They happened to guess the same way.', 'warn'); }
        const a3 = 'The decision was commit and shard B applied it. A network cut kept the news from shard A for 90 s. ';
        if (d === 'wait') { lock(90); say('10:40', a3 + 'A waited with the account locked for all 90 s, then committed. Correct and slow.', 'warn'); }
        else if (d === 'ask') { lock(10); say('10:40', a3 + 'After 10 s A asked B. B had already committed, so A committed too.', 'ok'); }
        else if (d === 'commit') { lock(10); say('10:40', a3 + 'After 10 s A committed on its own. A guess that came out right.', 'warn'); }
        else { lock(10); m.broken++; say('10:40', a3 + 'After 10 s A aborted on its own. B had already committed. 80 credits arrived at B that never left A.', 'bad'); }
        if (safe) say('11:00', 'Shard A\u2019s leader voted yes and crashed. The vote and the lock were on a majority of the shard\u2019s nodes first, so the new leader still held both and committed when told.', 'ok');
        else { m.broken++; say('11:00', 'Shard A\u2019s leader voted yes and crashed. The vote and the lock were only on that machine. The new leader knew nothing of them and let another withdrawal empty the account. Then "commit" arrived for credits that were gone.', 'bad'); }
      }
    }
  };
  /* Pure model: configuration + scenario -> metrics, a postmortem and stars. No randomness. */
  function simulate(cfg, sc) {
    const m = { dup: 0, lost: 0, down: 0, stuck: 0, stale: 0, broken: 0, maxLock: 0, cutReads: true }, story = [];
    sc.run(cfg, m, (time, text, tone) => story.push({ time, text, tone }));
    const checks = sc.reqs.map(q => ({ text: q[0], must: !!q[2], ok: !!q[1](m) }));
    const hard = checks.filter(c => !c.ok && c.must).length, soft = checks.filter(c => !c.ok && !c.must).length;
    return { m, story, checks, stars: hard ? 0 : soft === 0 ? 3 : soft === 1 ? 2 : 1 };
  }
  function simBoss(stage, lab) {
    const IDLE = '<p class="note">Choose the mechanisms, then run the incidents.</p>';
    let scId = 'name', playing = false, played = [], runId = 0, ctl = {};
    const head = lab.controls();
    const pickSc = head.choice('', Object.keys(SCENARIOS).map(k => ({ value: k, label: SCENARIOS[k].title })), scId, v => { scId = v; played = []; runId++; playing = false; log.clear(); paintBrief(); buildForm(); out.body.innerHTML = IDLE; });
    const brief = lab.panel('The system', '');
    const must = q => (q.must || q[2] ? ' <small>must have</small>' : '');
    function paintBrief() { const sc = SCENARIOS[scId]; brief.body.innerHTML = '<p style="margin:0 0 8px">' + sc.brief + '</p><ul class="reqs">' + sc.reqs.map(q => '<li>' + q[0] + must(q) + '</li>').join('') + '</ul>'; }
    const form = lab.el('div', { style: { display: 'grid', gap: '10px' } }); stage.append(form);
    function buildForm() {
      form.innerHTML = ''; ctl = {};
      SCENARIOS[scId].fields.forEach(f => {
        const box = lab.el('div', { class: 'field' }, lab.el('span', { text: f[1] })); form.append(box);
        ctl[f[0]] = lab.controls(box).choice('', f[2].map(o => ({ value: o[0], label: o[1] })), f[2][0][0]);
      });
    }
    lab.canvas({
      height: 96,
      draw(ctx, w, h) {
        const inc = SCENARIOS[scId].incidents, th = lab.theme(), x0 = 12, x1 = w - 12, y = 46, slot = (x1 - x0) / inc.length;
        ctx.strokeStyle = th.line; ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(x0, y); ctx.lineTo(x1, y); ctx.stroke();
        inc.forEach((n, i) => {
          const x = x0 + (i + 0.5) * slot, tone = played[i], c = tone ? (th[tone] || th.muted) : th.muted;
          ctx.beginPath(); ctx.arc(x, y, 8, 0, 7); ctx.fillStyle = tone ? c : th.panel; ctx.fill(); ctx.lineWidth = 2; ctx.strokeStyle = c; ctx.stroke();
          D.text(ctx, n[0], x, y - 22, { size: 10.5, weight: 600, color: tone || 'muted' });
          D.text(ctx, n[1], x, y + (slot < 96 && i % 2 ? 38 : 24), { size: 10.5, color: 'muted' });
        });
      }
    });
    const run = lab.controls();
    run.button('Run the incidents', () => {
      if (playing) return;
      playing = true; played = []; log.clear(); const my = ++runId, sc = SCENARIOS[scId], cfg = {};
      sc.fields.forEach(f => { cfg[f[0]] = ctl[f[0]].value; });
      const res = simulate(cfg, sc); out.body.innerHTML = '<p class="note">Running\u2026</p>';
      res.story.forEach((ev, i) => lab.after(0.3 + i * 0.75, () => {
        if (my !== runId) return;
        log.add((ev.time ? ev.time + '  ' : 'design  ') + ev.text, ev.tone);
        const idx = sc.incidents.findIndex(n => n[0] === ev.time); if (idx >= 0) played[idx] = ev.tone;
      }));
      lab.after(0.6 + res.story.length * 0.75, () => {
        if (my !== runId) return;
        playing = false; const st = res.stars;
        out.body.innerHTML = '<ul class="reqs">' + res.checks.map(c => '<li class="' + (c.ok ? 'pass' : 'fail') + '">' + c.text + must(c) + '</li>').join('') + '</ul>'
          + '<p class="note" style="margin-top:10px">' + sc.sum(res.m) + '</p>'
          + '<p style="margin:10px 0 0"><b>' + (st === 3 ? 'Every promise kept. Three stars.' : st ? 'The must-haves held. ' + plural(st, 'star') + '. One choice still costs more than it needs to. The log says which.' : 'A must-have broke. Find the red line in the log, change that choice and run it again.') + '</b></p>';
        lab.score(st, '', scId);
      });
    }, 'primary');
    const log = lab.log({ max: 12 });
    const out = lab.panel('Outcome', IDLE);
    paintBrief(); buildForm(); pickSc.set(scId);
  }
  Lab._ch09simulate = simulate; Lab._ch09scenarios = SCENARIOS;

  Lab.chapter({
    id: 'ch09',
    stations: [
      {
        id: 'linear', title: 'As if there were one copy',
        body: `<p>Stagelark keeps several copies of every fact, and for a moment after each write they disagree. <span class="term">Linearizability</span> is the promise that nobody can tell: the store behaves as if there were one copy, and every operation took effect at one instant between its request and its response.</p>`,
        more: `<p>Two rules follow. You can check both on a timeline.</p>
<ul><li>Once a write has been acknowledged, every read that starts afterwards sees it.</li>
<li>Once any client has been shown the new value, no later read is shown the old one.</li></ul>
<p>A read that overlaps a write may return either value, because the write could have taken effect before or after it.</p>
<p>Here fan A raises the bid on a front-row seat. B reads from the leader. C reads from a follower that is healthy and about 2 s behind. Sending every read to the leader hides the lag. You lose the follower's help with read traffic, and clients far from the leader wait for the round trip.</p>`,
        tasks: [
          { id: 'stale', text: 'Get C shown the old bid after B has seen the new one', cue: 'Run the race',
            predict: { q: 'A fan raises the bid on a front-row seat. B reads from the leader and sees the new bid. Then C reads from a healthy follower that is 2 s behind. What is C shown?', options: ['The new bid. B has already seen it.', 'The old bid', 'An error, until the follower catches up'], answer: 1, why: 'The follower answers from its own copy and has no idea what B was shown. The bid went backwards, which one copy could never do.' },
            hint: 'Leave <b>Reads go to</b> on <b>The nearest copy</b> and press <b>Run the race</b>. A writes, B reads, and C reads once B has its answer.' },
          { id: 'overlap', text: 'Start a read by B while A\u2019s write is still unacknowledged', cue: ['A writes a higher bid', 'B reads'],
            predict: { q: 'A write to a linearizable store has been sent and is not acknowledged yet. A read starts in that gap. Which value may the read return?', options: ['Only the old value', 'Only the new value', 'Either one'], answer: 2, why: 'The write takes effect at some instant between request and response. The read may fall before or after that instant, so both answers are legal.' },
            hint: 'Press <b>A writes a higher bid</b>, then press <b>B reads</b> within about a second, before the write\u2019s bar ends.' },
          { id: 'fix', text: 'Send reads to the leader and run the race again', cue: ['The leader', 'Run the race'],
            predict: { q: 'Every read now goes to the leader. The follower is still 2 s behind. A raises the bid, B reads, then C reads. What does C see?', options: ['The new bid, straight from the leader', 'The old bid. The follower is still behind.', 'The new bid, once the follower catches up'], answer: 0, why: 'The lagging follower no longer answers anyone, so its lag cannot show. The cost: the leader takes every read, and distant clients wait for the round trip.' },
            hint: 'Set <b>Reads go to</b> to <b>The leader</b>, keep <b>Follower lag</b> at 1.25 s or more, then press <b>Run the race</b>.' }
        ],
        check: { q: 'A\u2019s write is acknowledged at 1.8 s. At 2.0 s C starts a read from a follower that is 2 s behind, and gets the old bid. Is the system linearizable?', options: ['Yes. The follower catches up a moment later, so nothing is lost.', 'No. The read began after the write was acknowledged, so it had to return the new bid.', 'It depends on whether B has read the new bid yet.'], answer: 1, why: 'An acknowledged write is visible to every read that starts after the acknowledgement. What B has seen does not matter here: the acknowledgement alone settles it.' },
        takeaway: 'Linearizable means the copies never show. A read that starts after an acknowledged write sees it, and what one client has seen no later client can miss.',
        sim: simLinear
      },
      {
        id: 'partition', title: 'When the link is cut',
        body: `<p>Acting as one copy requires the copies to talk. A <span class="term">network partition</span> cuts some nodes off from the others while both sides keep running. A cut-off data center with a fan at the checkout has two options: refuse, or answer from a copy that may be stale.</p>`,
        more: `<p>Stagelark sells the last 3 seats for a show from two data centers. North holds the leader.</p>
<div class="vs"><div><h4>Refuse</h4><ul><li class="good">Nobody is promised a seat that is already gone.</li><li class="bad">South turns fans away until the link is back.</li></ul></div>
<div><h4>Answer from its own copy</h4><ul><li class="good">South keeps selling.</li><li class="bad">Its count may be stale. Together the sites can sell more seats than exist, and somebody has to undo it.</li></ul></div></div>
<p>This is the choice the CAP theorem describes: while the network is partitioned, the cut-off side gives up either linearizability or availability.</p>
<p>The consistent design also costs something on healthy days. Every sale at South waits for a round trip to the leader.</p>`,
        tasks: [
          { id: 'refuse', text: 'Cut the link and try to sell a seat at South', cue: ['Link up', 'Sell one at South'],
            predict: { q: 'South sends every ticket sale to the leader at North for approval. The link between them is cut and a fan tries to buy at South. What happens?', options: ['South sells from its own seat count', 'South refuses the sale', 'The sale waits in a queue for the link'], answer: 1, why: 'South cannot learn the true seat count without the leader. Refusing is the only answer that cannot turn out wrong.' },
            hint: 'Leave <b>South</b> on <b>Asks the leader</b>, untick <b>Link up</b>, then press <b>Sell one at South</b>.' },
          { id: 'oversell', text: 'Promise more seats than exist while South answers locally', cue: ['Answers locally', 'Link up', 'Sell one at North', 'Sell one at South'],
            predict: { q: 'A show has 3 seats left. The link between two data centers is cut, and each sells 2 seats from its own copy. The link heals. What then?', options: ['The last 2 orders were never confirmed', 'All 4 orders stand', '1 confirmed order has to be cancelled'], answer: 2, why: 'Each site said yes from a count that was out of date. Four promises for three seats means one fan gets an apology and a refund.' },
            hint: 'Press <b>Reset</b>, set <b>South</b> to <b>Answers locally</b> and untick <b>Link up</b>. Sell two at each site, then tick <b>Link up</b> again.' },
          { id: 'latency', text: 'With the link up, time a sale at South under each design', cue: ['Link up', 'Sell one at South', 'Asks the leader', 'Answers locally'],
            predict: { q: 'The link is healthy and a round trip between data centers takes 82 ms. South asks the leader before every sale. How long does a fan at South wait?', options: ['About 84 ms on every sale', 'About 2 ms. A healthy link costs nothing.', '2 ms, unless two fans collide'], answer: 0, why: 'Staying consistent means asking before answering, cut or no cut. Answering locally takes 2 ms because it skips the question.' },
            hint: 'Press <b>Reset</b> and tick <b>Link up</b>. Press <b>Sell one at South</b> under <b>Asks the leader</b>, then again under <b>Answers locally</b>, and compare the <b>South answered in</b> tile.' }
        ],
        takeaway: 'A partition forces the cut-off side to choose: refuse and stay correct, or answer and risk being wrong. Staying correct also costs a round trip when nothing is broken.',
        sim: simPartition
      },
      {
        id: 'lamport', title: 'Counters instead of clocks',
        body: `<p>To act as one copy, nodes must agree on the order of events, and wall clocks are too far apart to settle it. A <span class="term">logical clock</span> is a counter used in their place. Sorting events by counter gives a <span class="term">total order</span> that every node computes the same way.</p>`,
        more: `<p>Each node adds 1 for every event. Every message carries the sender's counter, and the receiver moves to <code>max(own, received) + 1</code>. A cause therefore always gets a smaller number than its effect. Ties are broken by node name.</p>
<p>The catch is that the ranking is only complete afterwards. Two fans claim the username "moss" on different nodes. The stamps say who was first. But at the moment a node has to answer its fan, it cannot know whether a claim with a smaller stamp is still on its way from somewhere else.</p>`,
        tasks: [
          { id: 'jump', text: 'Make B\u2019s counter leap by sending it a message from a busier node', cue: ['A works', 'A \u2192 B'],
            predict: { q: 'Node A\u2019s logical clock is at 3 and node B\u2019s is at 0. A sends B a message, which counts as one more event on A. What is B\u2019s counter after receiving it?', options: ['4', '5', '1'], answer: 1, why: 'The message is stamped 4. B moves to max(0, 4) + 1 = 5, so a receive is always numbered after its send.' },
            hint: 'Press <b>A works</b> three times, then <b>A \u2192 B</b>.' },
          { id: 'race', text: 'Race two claims for "moss" with nodes answering at once', cue: 'A and B both claim "moss"',
            predict: { q: 'Two fans claim the username "moss" in the same instant on different nodes. Each node checks its own copy and answers at once. What do the fans hear?', options: ['One hears yes, the other hears taken', 'Both wait until the nodes compare stamps', 'Both hear yes. One is taken back later.'], answer: 2, why: 'Neither node has heard of the other claim, so the name looks free to both. The stamps only pick a winner after the claims cross.' },
            hint: 'Leave <b>Answer the fan</b> on <b>At once</b> and press <b>A and B both claim "moss"</b>.' },
          { id: 'wait', text: 'Race again, with each node waiting to hear from all the others', cue: ['After hearing from all', 'A and B both claim "moss"'],
            predict: { q: 'Two fans race for one username. Each node now holds its answer until it has heard a later stamp from every other node. What changes?', options: ['Nothing. Sorting the stamps was already enough.', 'Only the winner hears yes, after extra message rounds', 'Both fans are refused, to be safe'], answer: 1, why: 'Once every node has sent something stamped later, no earlier claim can still be in flight. The answer is right, and it waits on the slowest node.' },
            hint: 'Set <b>Answer the fan</b> to <b>After hearing from all</b>, press <b>A and B both claim "moss"</b> and let it play out.' },
          { id: 'stuck', text: 'Take C down and race the claims once more', cue: ['After hearing from all', 'C is down', 'A and B both claim "moss"'],
            predict: { q: 'Three nodes use logical clocks to decide who claimed a username first. Each waits to hear from every other node before answering. How many crashed nodes does it take to block every claim?', options: ['One', 'Two', 'All three'], answer: 0, why: 'A silent node might still hold an earlier claim, and nobody can rule that out. Every claim waits until that node comes back.' },
            hint: 'Keep <b>After hearing from all</b> selected, tick <b>C is down</b>, then press <b>A and B both claim "moss"</b>.' }
        ],
        check: { q: 'A\u2019s claim is stamped 5 and B\u2019s is stamped 7. A has heard from B and has heard nothing from C. Can A tell its fan "the name is yours"?', options: ['Yes. 5 is smaller than 7, so A was first.', 'No. C may have sent a claim stamped 3 that has not arrived yet.', 'Yes, as long as C\u2019s wall clock is in sync.'], answer: 1, why: 'The order is fixed by the stamps, but A only knows the stamps it has received. Until C sends something stamped later than 5, an earlier claim from C is still possible.' },
        takeaway: 'Counters give every node the same order of events, but only once all the events are known. Deciding while messages are still in flight takes something stronger.',
        sim: simLamport
      },
      {
        id: 'log', title: 'Same log, same state',
        body: `<p>The claim race needed one order that every node sees while the system is running. <span class="term">Total order broadcast</span> provides it: every message reaches every node, in the same order everywhere. Copies that start equal and apply the same log in slot order stay identical.</p>`,
        more: `<p>Give each message a slot number in one shared log, and let every node apply the slots strictly in sequence.</p>
<p>Order matters because most operations give a different result when swapped. Top up a fan's credit by 50 and then add a 10% bonus, and the balance ends somewhere else than with the bonus first.</p>
<p>In this station one machine, the sequencer, hands out the slot numbers. That makes it a single point of failure. Replacing it safely when it dies is the subject of the next stations.</p>`,
        tasks: [
          { id: 'diverge', text: 'Race two commands with no ordering and watch node 3', cue: 'Race two commands',
            predict: { q: 'Three copies of a fan\u2019s credit balance start at 100. "Top up 50" and "add a 10% bonus" go to all three at once, and one copy receives them in the opposite order. Where do they end?', options: ['All three on 165', 'Two on 165 and one on 160, for good', 'Different for a moment, then they even out'], answer: 1, why: '(100 + 50) \u00d7 1.1 is 165, but 100 \u00d7 1.1 + 50 is 160. Every copy thinks it is finished, so nothing ever closes the gap.' },
            hint: 'Leave <b>Delivery</b> on <b>As it arrives</b> and press <b>Race two commands</b>.' },
          { id: 'agree', text: 'Race the same two commands under total order', cue: ['Total order', 'Race two commands'],
            predict: { q: 'A sequencer numbers every command, and nodes apply them in slot order. One node receives slot #2 before slot #1. What does it do?', options: ['Applies #2 now and #1 when it comes', 'Drops #2 and asks for it again', 'Holds #2 back until #1 has been applied'], answer: 2, why: 'Applying out of order is what made the copies diverge. Holding a message back costs a short wait and keeps every node on the same sequence.' },
            hint: 'Set <b>Delivery</b> to <b>Total order</b>, then press <b>Race two commands</b>.' },
          { id: 'replay', text: 'Wipe node 3 and let it rebuild from the log', cue: ['Total order', 'Race two commands', 'Wipe node 3 and replay'],
            predict: { q: 'Three nodes apply one shared log in slot order. Node 3 loses all its state and replays the log from the first slot. Where does its balance end?', options: ['Exactly where the other two are', 'Close, but short by what it missed', 'Back at the starting balance'], answer: 0, why: 'Same start, same commands, same order: the result has to be the same. The log is the truth and each balance is only a summary of it.' },
            hint: 'In <b>Total order</b>, press <b>Race two commands</b> so the log has entries. Wait for them to land, then press <b>Wipe node 3 and replay</b>.' }
        ],
        takeaway: 'Identical copies come from one log applied in slot order. Whoever assigns the slots decides the truth, so that role has to survive a crash.',
        sim: simLog
      },
      {
        id: 'twopc', title: 'All or nothing',
        body: `<p>A Stagelark checkout creates an order, holds a seat and charges a card, each in a different database. <span class="term">Atomic commit</span> means all three apply or none does. <span class="term">Two-phase commit</span> (2PC) gets there by asking every participant to vote before anyone is told to commit.</p>`,
        more: `<p>A <span class="term">coordinator</span> asks every participant to <b>prepare</b>. One that votes yes writes the change to disk, keeps its locks and gives up the right to change its mind. If every vote is yes, the coordinator writes "commit" to its own disk. That write is the point of no return. Then it tells everyone.</p>
<p>The cost sits between the vote and the answer. A participant that voted yes is <span class="term">in doubt</span>. Committing is unsafe, because another participant may have voted no. Aborting is unsafe, because the coordinator may have decided to commit. Asking the others does not help when all of them are in doubt.</p>`,
        tasks: [
          { id: 'commit', text: 'Run a checkout with all three voting yes', cue: 'Start a checkout',
            predict: { q: 'A ticket checkout spans three databases under two-phase commit. Orders votes yes first. When does Orders commit?', options: ['The moment it votes yes', 'After the coordinator has three yes votes and says commit', 'After a fixed timeout'], answer: 1, why: 'A yes vote is a promise to commit if told to. The change only becomes real when the coordinator announces its decision.' },
            hint: 'Leave every setting as it is and press <b>Start a checkout</b>.' },
          { id: 'abort', text: 'Make Seats vote no and run another checkout', cue: ['No', 'Start a checkout'],
            predict: { q: 'Two-phase commit across three databases. Orders and Billing vote yes and write their changes to disk. Seats votes no. What happens to Orders and Billing?', options: ['They abort too. Nothing changes anywhere.', 'They commit. Each one keeps its own promise.', 'They stay locked until an engineer steps in'], answer: 0, why: 'One no vote makes the decision abort. The yes voters prepared but never committed, so they throw the change away when told.' },
            hint: 'Set <b>Seats votes</b> to <b>No</b>, then press <b>Start a checkout</b>.' },
          { id: 'doubt', text: 'Crash the coordinator after the votes and watch the locks', cue: ['Crashes after the votes', 'Start a checkout'],
            predict: { q: 'Three databases have voted yes and locked their rows. The coordinator crashes before announcing its decision. Other requests need those rows. What happens to them?', options: ['They read the old values and carry on', 'The locks time out after a few seconds', 'They queue behind the locks, and the queue grows'], answer: 2, why: 'A participant that voted yes may not release its locks until it hears the decision. Everything touching those rows waits for as long as the coordinator is down.' },
            hint: 'Set <b>Seats votes</b> back to <b>Yes</b> and <b>Coordinator</b> to <b>Crashes after the votes</b>. Press <b>Start a checkout</b> and watch the tiles for five seconds.' },
          { id: 'recover', text: 'Restart the coordinator and see what it does', cue: ['Crashes after the votes', 'Start a checkout', 'Restart the coordinator'],
            predict: { q: 'A two-phase commit coordinator wrote "commit" to its disk and crashed before telling anyone. It restarts. What does it do about that transaction?', options: ['Aborts it, to be safe after a crash', 'Reads the decision from disk and sends commit', 'Asks all three databases to vote again'], answer: 1, why: 'The disk write was the decision. Recovery only finishes delivering it, which is why the participants had to wait instead of guessing.' },
            hint: 'With the coordinator crashed in the middle of a checkout, press <b>Restart the coordinator</b>.' }
        ],
        check: { q: 'The coordinator crashed after Billing voted yes. Billing has now waited 30 s with a row locked. What may it do?', options: ['Abort. After 30 s the transaction has clearly failed.', 'Commit. It voted yes, so the outcome must be commit.', 'Keep waiting with the lock held. Only the coordinator knows the decision.'], answer: 2, why: 'Billing cannot see the other votes or the coordinator\u2019s disk. Either guess can contradict what the others end up doing. Press "A participant gives up" in the simulation to watch a guess go wrong.' },
        takeaway: 'Two-phase commit makes several databases move together. The price is a window in which one crashed coordinator leaves every participant locked and waiting.',
        sim: simTwopc
      },
      {
        id: 'election', title: 'Terms and majorities',
        body: `<p>Every design so far leaned on one special node: the leader, the sequencer, the coordinator. When it dies, the others must agree on a replacement. Getting nodes that can crash to agree on one value is <span class="term">consensus</span>. It rests on majorities and numbered terms.</p>`,
        more: `<p><span class="term">Majorities.</span> A node becomes leader only with votes from more than half of all nodes, 3 of 5 here. Any two majorities share a node, and a node votes once per term, so two leaders can never win the same term. A log entry is <span class="term">committed</span> once a majority has stored it, and nodes refuse to vote for a candidate whose log is behind their own.</p>
<p><span class="term">Terms.</span> Each election starts a new numbered term, also called an epoch. A node that sees a term higher than its own knows it is out of date.</p>
<p>The price: every write waits until a majority has stored it.</p>`,
        tasks: [
          { id: 'elect', text: 'Crash the leader and wait for a replacement', cue: 'Crash the leader',
            predict: { q: 'Five nodes run a consensus protocol. The leader of term 1 crashes and no human steps in. What happens?', options: ['Writes stop until someone promotes a node by hand', 'A follower starts term 2 and wins with three votes', 'The two followers with the longest logs both take over'], answer: 1, why: 'Followers notice the silence. One asks for votes in a new term, and three of five is a majority, so only one can win.' },
            hint: 'Press <b>Crash the leader</b> and wait about three seconds.' },
          { id: 'minority', text: 'Split the cluster, then commit a write on the three-node side', cue: ['Partition*', 'Client writes'],
            predict: { q: 'Five nodes split 2 and 3. The old leader is on the 2 side, and the 3 side elects a new leader. A client writes to the new leader. Does the write commit?', options: ['Yes. Three of five is a majority.', 'No. Two nodes never received it.', 'Only after the partition heals'], answer: 0, why: 'Committing needs a majority of all five, reachable or not. The three-node side has it. The old leader, with two, can store entries but never commit them.' },
            hint: 'Press <b>Reset</b> and tick <b>Partition: leader + 1 cut off</b>. Wait about four seconds, until the <b>Acting as leader</b> tile lists two nodes, then press <b>Client writes</b>.' },
          { id: 'stepdown', text: 'Heal the partition and watch the old leader', cue: 'Partition*',
            predict: { q: 'A partition heals. A leader still on term 1 and a leader elected in term 2 can hear each other again. What happens?', options: ['Both keep leading their own followers', 'A fresh election picks between them', 'The term 1 leader steps down and follows'], answer: 2, why: 'A higher term proves a newer election happened. The old leader becomes a follower and replaces its uncommitted entries with the new leader\u2019s log.' },
            hint: 'While the <b>Acting as leader</b> tile lists two nodes, untick <b>Partition: leader + 1 cut off</b>.' },
          { id: 'stall', text: 'Crash three nodes, then send a write', cue: ['canvas', 'Client writes'],
            predict: { q: 'Three of five consensus nodes have crashed. The two survivors are healthy and can talk to each other. A client sends a write. What happens?', options: ['It commits on the two survivors', 'The survivors elect a leader, which commits it', 'Nothing commits. Two of five is no majority.'], answer: 2, why: 'Two nodes cannot tell three crashes from a partition with three nodes running on the far side. Without a majority they decide nothing.' },
            hint: 'Press <b>Reset</b>, click three nodes in the 3D view so they turn red, then press <b>Client writes</b>.' }
        ],
        check: { q: 'Five nodes. A partition leaves the old leader with one follower while the other three elect a new leader. A client then writes to the old leader. What becomes of that write?', options: ['It commits. The old leader never stopped being a leader.', 'It sits on two nodes, is never committed, and is thrown away when the partition heals.', 'It is merged into the new leader\u2019s log when the partition heals.'], answer: 1, why: 'Two of five is not a majority, so the entry is never committed and the client never gets an OK. After the heal the old leader sees the higher term, becomes a follower and replaces its log with the new leader\u2019s.' },
        takeaway: 'A majority to decide and a term number to expose whoever is out of date. With those two, a group can replace its own leader and never have two.',
        sim: simElection
      },
      {
        id: 'equiv', title: 'One problem, four costumes',
        body: `<p>A lock, a unique username, an atomic commit and a total order are the same request. Several nodes propose, one proposal is chosen, and the choice never changes. That is consensus, so a log whose slots are decided by majority gives you all four.</p>`,
        more: `<ul><li>A <b>lock</b>: of all the workers asking, exactly one gets it.</li>
<li>A <b>unique username</b>: of all the claims, exactly one wins.</li>
<li>An <b>atomic commit</b>: every participant lands on the same outcome.</li>
<li>A <b>total order</b>: every node agrees which message comes next.</li></ul>
<p>"Whatever sits in the earlier slot wins" is a rule every node evaluates the same way. For a lock, the slot number doubles as a <span class="term">fencing token</span>: a number that rises with every grant, so storage can refuse a holder whose number is old.</p>
<p>In practice, take all four from one well-tested consensus service, and expect none of them to work on the cut-off side of a partition.</p>`,
        tasks: [
          { id: 'race', text: 'Race two proposals for one slot', cue: 'Race two proposals',
            predict: { q: 'Two workers ask for the same lock at the same moment. Both requests go into a log whose slots are settled by majority vote. Who holds the lock?', options: ['Whichever request landed in the earlier slot', 'Both, until one of them notices', 'Neither. They back off and retry.'], answer: 0, why: 'A slot holds one proposal and never changes. Every node reads the same log, so every node names the same holder.' },
            hint: 'Press <b>Race two proposals</b>.' },
          { id: 'flip', text: 'Give B the faster link and race again', cue: ['B is on the faster link', 'Race two proposals'],
            predict: { q: 'Proposals from A and B race for one slot in a majority-decided log, and B\u2019s arrives first. A\u2019s own node reads the log. Who does it say won?', options: ['A. Each node favors its own proposal.', 'B, the same answer every node gives', 'Nobody, until A and B compare timestamps'], answer: 1, why: 'Which proposal arrives first is luck. Once a majority has settled the slot, the outcome is the same for everyone, the loser included.' },
            hint: 'Tick <b>B is on the faster link</b>, then press <b>Race two proposals</b>.' },
          { id: 'four', text: 'Run the race under all four uses of the log', cue: ['Use the log as', 'Race two proposals'],
            predict: { q: 'One majority-decided log is used as a lock, a username registry, a commit decision and a message order. What differs between the four uses?', options: ['The voting protocol behind the log', 'How many nodes must agree', 'Only how the slots are read'], answer: 2, why: 'Each use is: several propose, one is chosen, all learn it. The log does identical work. "Earlier slot wins" is read as holder, owner, outcome or next message.' },
            hint: 'Under <b>Use the log as</b>, pick <b>Lock</b>, <b>Username</b>, <b>Commit</b> and <b>Order</b> in turn. Press <b>Race two proposals</b> after each and let the race finish.' }
        ],
        takeaway: 'Locks, unique names, atomic commits and total order are one problem. Solve consensus once and read the answer four ways.',
        sim: simEquiv
      },
      {
        id: 'boss', kind: 'challenge', title: 'Keep it honest',
        body: `<p>Three Stagelark systems, each with a promise it must never break: usernames, the nightly promoter payout and credit transfers. For each one, pick the mechanisms, then run the day's incidents against your design.</p>`,
        more: `<p>The choices are the tools from this chapter: who decides, what the cut-off side may do, how a dead leader is replaced, leases and fencing tokens, and where a coordinator keeps its decision. A choice that is right for one system is wrong for the next.</p>
<p>A failed <b>must have</b> costs every star. Each other requirement costs one star. The incident log tells you which choice caused which outcome.</p>`,
        levels: [{ id: 'name', title: 'One username, one fan' }, { id: 'lock', title: 'One payout run at a time' }, { id: 'transfer', title: 'Both sides or neither' }],
        sim: simBoss
      }
    ]
  });
})();
