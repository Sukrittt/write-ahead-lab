/* Chapter 6: Partitioning. Same shape as chapters/ch05.js. */
(function () {
  'use strict';
  const D = Lab.draw;
  const TWO32 = 4294967296, TAU = Math.PI * 2;

  /* Deterministic 32-bit string hash (FNV-1a plus a mixing step). Every station that says "hash" uses this one. */
  function hash(str) {
    let h = 2166136261 >>> 0;
    for (let i = 0; i < str.length; i++) { h ^= str.charCodeAt(i); h = Math.imul(h, 16777619); }
    h ^= h >>> 16; h = Math.imul(h, 0x85ebca6b); h ^= h >>> 13; h = Math.imul(h, 0xc2b2ae35); h ^= h >>> 16;
    return h >>> 0;
  }
  const pad2 = v => (v < 10 ? '0' : '') + v;
  const hex2 = v => (v < 16 ? '0' : '') + v.toString(16);
  const pct = f => Math.round(f * 100) + '%';
  const clock = sec => pad2(Math.floor(sec / 3600) % 24) + ':' + pad2(Math.floor(sec % 3600 / 60)) + ':' + pad2(Math.floor(sec % 60));
  const plural = (n, word) => n + ' ' + word + (n === 1 ? '' : 's');

  /* Key source shared by the range and hash stations: made-up fan usernames (unevenly spread over the alphabet) and a clock that only moves forward. */
  const FIRST = 'aaaaaaabbbbbccccccddddddeeeeffggghhhijjjjjjjjkkkkklllllmmmmmmmmmnnnoppprrrrrssssssssstttttvvwwyz', VOW = 'aeiou', CON = 'bdklmnrstv';
  function makeKeys(seed) {
    const rnd = Lab.rng(seed); let sec = 46800;
    return {
      rnd,
      now: () => sec,
      name() {
        const c0 = rnd.pick(FIRST); let s = c0, v = VOW.indexOf(c0) < 0; const len = rnd.int(5, 7);
        while (s.length < len) { s += rnd.pick(v ? VOW : CON); v = !v; }
        const c = i => s.charCodeAt(i) - 97;
        return { label: s, p: (c(0) * 676 + c(1) * 26 + c(2)) / 17576 };
      },
      time() { sec += 12 + rnd.int(0, 10); return { label: clock(sec), p: sec / 86400 }; }
    };
  }

  /* Row of partition boxes used by the range and hash stations. */
  function partRects(w, h, n, top) {
    const gap = w < 420 ? 5 : 8, bw = (w - 20 - gap * (n - 1)) / n, out = [];
    for (let i = 0; i < n; i++) out.push({ x: 10 + i * (bw + gap), y: top, w: bw, h: h - top - 10 });
    return out;
  }
  function drawFrame(ctx, r, o) {
    D.box(ctx, r.x, r.y, r.w, r.h, { fill: 'panel', stroke: o.hl ? 'accent' : 'line', width: o.hl ? 2.5 : 1.5 });
    D.text(ctx, o.name, r.x + 6, r.y + 13, { align: 'left', size: 12, weight: 700 });
    D.text(ctx, String(o.count), r.x + r.w - 6, r.y + 13, { align: 'right', size: 12, weight: 600, color: 'muted' });
    if (o.l1) D.text(ctx, o.l1, r.x + 6, r.y + 29, { align: 'left', size: 10.5, color: 'muted' });
    if (o.l2) D.text(ctx, o.l2, r.x + 6, r.y + 42, { align: 'left', size: 10.5, color: 'muted' });
    if (o.badge) D.text(ctx, o.badge, r.x + r.w / 2, r.y + r.h - 11, { size: 10.5, weight: 600, color: o.badgeColor });
  }
  function drawDots(ctx, r, keys, now, inScan) {
    const th = Lab.theme(), cols = Math.max(1, Math.floor((r.w - 10) / 7)), rows = Math.max(1, Math.floor((r.h - 74) / 7)), n = Math.min(keys.length, cols * rows);
    for (let i = 0; i < n; i++) {
      const k = keys[i]; if (k.born > now) continue;
      ctx.fillStyle = inScan && inScan(k) ? th.accent : now - k.born < 1.4 ? th.hot : th.muted;
      ctx.fillRect(r.x + 6 + (i % cols) * 7, r.y + 52 + Math.floor(i / cols) * 7, 5, 5);
    }
  }
  function drawTop(ctx, w, key, why) {
    D.pill(ctx, key, w / 2, 22, { bg: 'panel2', size: 11.5 });
    if (why) D.text(ctx, why, w / 2, 50, { size: 10.5, color: 'muted' });
  }

  /* ---------- station 1: why partition, and how it stacks with replication (2D) ---------- */
  function simWhy(stage, lab) {
    const PARTS = 6, GB = 100, CAP = 5;
    let N = 1, R = 1, dead = {}, rects = [], cur, tFull, tStored, tAvail, log;
    function layout() {
      const copies = Math.min(R, N), nodes = [], leaders = [];
      for (let i = 0; i < N; i++) nodes.push([]);
      for (let p = 0; p < PARTS; p++) {
        let lead = -1;
        for (let j = 0; j < copies; j++) { const nd = (p + j) % N; if (lead < 0 && !dead[nd]) lead = nd; }
        for (let j = 0; j < copies; j++) { const nd = (p + j) % N; nodes[nd].push({ p, lead: nd === lead }); }
        leaders.push(lead);
      }
      nodes.forEach(list => list.sort((a, b) => a.p - b.p));
      return { nodes, leaders, copies };
    }
    function refresh() {
      cur = layout();
      const most = Math.max.apply(null, cur.nodes.map(l => l.length)), dark = cur.leaders.filter(l => l < 0).length, down = Object.keys(dead).length;
      cur.fits = most <= CAP; cur.dark = dark;
      if (!tFull) return;
      tFull.set(most * GB + ' / ' + CAP * GB + ' GB', cur.fits ? 'ok' : 'bad');
      tStored.set(PARTS * cur.copies * GB + ' GB', '');
      tAvail.set(PARTS - dark + ' of ' + PARTS, dark ? 'bad' : 'ok');
      if (cur.copies === 1 && N >= 2 && cur.fits && !down) lab.done('fit');
      if (cur.copies === 1 && down && dark) lab.done('lose');
      if (cur.copies >= 2 && cur.fits && down === 1 && !dark) lab.done('survive');
    }
    const names = list => list.map(p => 'P' + (p + 1)).join(', ');
    lab.canvas({
      height: 290,
      draw(ctx, w, h) {
        const gap = w < 420 ? 6 : 10, bw = Math.min(118, (w - 24 - gap * (N - 1)) / N), x0 = (w - (bw * N + gap * (N - 1))) / 2, top = 34, bot = h - 30, base = bot - 8, pitch = 26;
        const gone = []; cur.leaders.forEach((l, p) => { if (l < 0) gone.push(p); });
        D.text(ctx, gone.length ? 'no live copy of ' + names(gone) : 'every partition has a live copy', w / 2, 16, { size: 11.5, weight: 600, color: gone.length ? 'bad' : 'ok' });
        rects = [];
        cur.nodes.forEach((chips, i) => {
          const x = x0 + i * (bw + gap), off = !!dead[i], full = chips.length > CAP;
          D.box(ctx, x, top, bw, bot - top, { fill: 'panel', stroke: off || full ? 'bad' : 'line', dash: off ? [4, 4] : null, width: off || full ? 2 : 1.5 });
          D.text(ctx, (bw < 64 ? 'n' : 'node ') + (i + 1), x + bw / 2, top + 13, { size: 11, color: off ? 'bad' : 'muted' });
          D.arrow(ctx, x + 3, base - CAP * pitch + 2, x + bw - 3, base - CAP * pitch + 2, { head: false, dash: [4, 3], color: 'muted', width: 1 });
          chips.forEach((c, k) => {
            const over = k >= CAP;
            D.box(ctx, x + 6, base - (k + 1) * pitch + 4, bw - 12, pitch - 4, {
              r: 5, size: 11, label: 'P' + (c.p + 1),
              fill: off ? 'panel2' : c.lead ? (over ? 'bad' : 'accent') : 'panel', stroke: off ? 'line' : over ? 'bad' : c.lead ? 'accent' : 'accent2',
              ink: off ? 'muted' : c.lead ? 'accent-ink' : 'ink'
            });
          });
          D.text(ctx, off ? 'down' : chips.length * GB + ' GB', x + bw / 2, bot + 15, { size: 10.5, color: off || full ? 'bad' : 'muted' });
          rects.push([x, top, bw, bot - top]);
        });
      },
      onClick(x, y) {
        const i = rects.findIndex(r => x >= r[0] && x <= r[0] + r[2] && y >= r[1] && y <= r[1] + r[3]);
        if (i < 0 || i >= N) return;
        const before = cur.leaders.slice();
        if (dead[i]) { delete dead[i]; refresh(); log.add('Node ' + (i + 1) + ' is back and catches up on its partitions.', 'ok'); return; }
        dead[i] = true; refresh();
        const lost = [], moved = [];
        before.forEach((l, p) => { if (l === i) (cur.leaders[p] < 0 ? lost : moved).push(p); });
        log.add('Node ' + (i + 1) + ' crashed.', 'warn');
        if (moved.length) log.add('It led ' + names(moved) + '. A follower copy on another node took over as leader for each.', 'ok');
        if (lost.length) log.add(names(lost) + ' had no other copy. Every key in ' + (lost.length > 1 ? 'those partitions' : 'that partition') + ' is unreachable.', 'bad');
      }
    });
    const describe = () => plural(N, 'node') + ', ' + plural(cur.copies, 'copy').replace('copys', 'copies') + ' of each partition: the fullest node holds ' + Math.max.apply(null, cur.nodes.map(l => l.length)) * GB + ' GB' + (cur.fits ? '.' : ', more than its 500 GB disk.');
    const bar = lab.controls();
    bar.slider('Nodes', { min: 1, max: 6, step: 1, value: 1 }, v => { N = v; dead = {}; refresh(); log.add(describe(), cur.fits ? 'ink' : 'bad'); });
    bar.choice('Copies of each partition', [{ value: 1, label: '1' }, { value: 2, label: '2' }, { value: 3, label: '3' }], 1, v => {
      R = v; refresh(); log.add(describe(), cur.fits ? 'ink' : 'bad');
      if (R > N) log.add('Two copies on the same node protect nothing, so with ' + plural(N, 'node') + ' you get ' + plural(N, 'copy').replace('copys', 'copies') + '.', 'warn');
    });
    bar.button('Restart crashed nodes', () => { dead = {}; refresh(); });
    const tiles = lab.tiles(); tFull = tiles.tile('Fullest node'); tStored = tiles.tile('Stored in total'); tAvail = tiles.tile('Partitions reachable');
    log = lab.log();
    lab.note('Filled chip: leader copy. Outlined chip: follower copy. The dashed line is one node\u2019s disk, 500 GB. Click a node to crash it.');
    refresh();
  }

  /* ---------- station 2: key-range partitions (2D) ---------- */
  function simRange(stage, lab) {
    const CAPK = 300, MAXP = 5, net = lab.packets();
    let mode = 'name', src, parts, queue, batch, last, scan, splits, total, scanN = 0, acc = 0, now = 0, W = 600, rects = [], tHot, tScan, tKeys, log;
    const bound = p => {
      if (mode === 'time') return p >= 1 ? '24:00' : clock(Math.round(p * 86400)).slice(0, 5);
      if (p >= 1) return 'zz';
      const x = Math.round(p * 17576), L = n => String.fromCharCode(97 + n), b = Math.floor(x % 676 / 26), c = x % 26;
      return L(Math.floor(x / 676)) + (b || c ? L(b) : '') + (c ? L(c) : '');
    };
    const pname = q => 'P' + (parts.indexOf(q) + 1);
    const span = q => bound(q.lo) + '\u2013' + bound(q.hi);
    const home = p => parts.find(q => p >= q.lo && p < q.hi) || parts[parts.length - 1];
    function reset() {
      src = makeKeys(7); queue = []; batch = null; last = null; scan = null; splits = 0; total = 0; net.clear();
      const b = mode === 'name' ? [0, 6 / 26, 13 / 26, 19 / 26, 1] : [0, 0.25, 0.5, 0.75, 1];
      parts = [0, 1, 2, 3].map(i => ({ lo: b[i], hi: b[i + 1], keys: [] }));
      if (tHot) { tHot.set('\u2013'); tScan.set('\u2013'); tKeys.set('0'); }
    }
    function apply(k) {
      const q = home(k.p); let i = 0;
      while (i < q.keys.length && q.keys[i].p <= k.p) i++;
      k.born = now + 0.3; q.keys.splice(i, 0, k); total++; last = k;
      batch.n++; batch.per.set(q, (batch.per.get(q) || 0) + 1);
      const r = rects[parts.indexOf(q)];
      if (r) net.send({ from: { x: W / 2, y: 34 }, to: { x: r.x + r.w / 2, y: r.y }, dur: 0.3, r: 3.5 });
    }
    function finishBatch() {
      let top = parts[0], max = 0;
      parts.forEach(q => { const c = batch.per.get(q) || 0; if (c > max) { max = c; top = q; } });
      const share = max / batch.n;
      tHot.set(pname(top) + ' took ' + pct(share), share >= 0.7 ? 'bad' : share >= 0.45 ? 'warn' : 'ok'); tKeys.set(String(total));
      if (mode === 'time') {
        log.add('All ' + batch.n + ' writes went to ' + pname(top) + ' (' + span(top) + '). An order time only grows, so the partition that holds "now" takes every write and the other ' + (parts.length - 1) + ' idle.' + (splits ? ' The split did not change that: the newer half is the hot one again.' : ''), 'bad');
        if (share === 1) { lab.done('hot'); if (splits) lab.done('split'); }
      } else {
        log.add(batch.n + ' writes: ' + parts.map(q => pname(q) + ' took ' + (batch.per.get(q) || 0)).join(', ') + '. Names are not spread evenly over the alphabet, so equal slices of it get unequal load.', 'ink');
        if (total >= 40) lab.done('names');
      }
    }
    function write() {
      if (queue.length) return;
      if (total >= CAPK) { log.add('The store holds ' + CAPK + ' keys, which is plenty for this station. Press Reset to start over.', 'warn'); return; }
      scan = null; batch = { n: 0, per: new Map() };
      for (let i = 0; i < 20; i++) queue.push(mode === 'name' ? src.name() : src.time());
    }
    function runScan() {
      if (queue.length) return;
      if (!total) { log.add('Nothing to scan yet. Write some keys first.', 'warn'); return; }
      let a, b, what;
      if (mode === 'name') { const ch = 'mscj'[scanN++ % 4], c = ch.charCodeAt(0) - 97; a = c / 26; b = (c + 1) / 26; what = 'names starting with "' + ch + '"'; }
      else { b = (src.now() + 1) / 86400; a = (src.now() - 300) / 86400; what = 'the last 5 minutes'; }
      const per = new Map(); let rows = 0;
      parts.forEach(q => { if (q.lo < b && q.hi > a) { const n = q.keys.filter(k => k.p >= a && k.p < b).length; per.set(q, n); rows += n; } });
      scan = { a, b, per, what }; batch = null;
      const hit = parts.filter(q => per.has(q));
      tScan.set(hit.length + ' of ' + parts.length + ' partitions', 'ok');
      log.add('Scan for ' + what + ': sorted keys sit next to each other, so the scan reads ' + (hit.length === 1 ? 'one partition, ' + pname(hit[0]) : hit.length + ' neighboring partitions, ' + hit.map(pname).join(' and ')) + ', and finds ' + plural(rows, 'row') + '.', 'ok');
      if (rows > 0 && hit.length <= 2) lab.done('scan');
    }
    function split() {
      if (queue.length) return;
      if (parts.length >= MAXP) { log.add('Five partitions are enough to see the pattern. Press Reset to start over.', 'warn'); return; }
      const big = parts.reduce((a, q) => (q.keys.length > a.keys.length ? q : a), parts[0]), ks = big.keys;
      let m = Math.floor(ks.length / 2);
      while (m < ks.length && ks[m].p <= ks[0].p) m++;
      if (ks.length < 4 || m >= ks.length || ks[m].p <= big.lo) { log.add('Nothing worth splitting yet. Write some keys first.', 'warn'); return; }
      const mid = ks[m].p, left = { lo: big.lo, hi: mid, keys: ks.slice(0, m) }, right = { lo: mid, hi: big.hi, keys: ks.slice(m) };
      parts.splice(parts.indexOf(big), 1, left, right); splits++; scan = null; batch = null;
      log.add('The fullest partition held ' + ks.length + ' keys. It was cut at its middle key into ' + pname(left) + ' (' + span(left) + ', ' + left.keys.length + ' keys) and ' + pname(right) + ' (' + span(right) + ', ' + right.keys.length + ' keys). The boundaries now follow the data.', 'accent');
    }
    reset();
    lab.canvas({
      height: 320,
      draw(ctx, w, h, t, dt) {
        now = t; W = w; rects = partRects(w, h, parts.length, 86);
        if (queue.length) { acc += dt; while (queue.length && acc >= 0.045) { acc -= 0.045; apply(queue.shift()); } if (!queue.length) finishBatch(); } else acc = 0;
        net.update(dt);
        const shown = last ? (mode === 'name' ? '"' + last.label + '"' : last.label) : '';
        if (scan) drawTop(ctx, w, 'scan: ' + scan.what, 'reads ' + scan.per.size + ' of ' + parts.length + ' partitions');
        else if (last) { const q = home(last.p); drawTop(ctx, w, 'key ' + shown, shown + ' is in ' + span(q) + ' \u2192 ' + pname(q)); }
        else drawTop(ctx, w, 'no writes yet', mode === 'name' ? 'keys are fan usernames, sorted a to z' : 'keys are order times, sorted by time of day');
        parts.forEach((q, i) => {
          const r = rects[i], hit = scan && scan.per.has(q), c = batch ? batch.per.get(q) || 0 : 0;
          drawFrame(ctx, r, { name: 'P' + (i + 1), count: q.keys.length, l1: bound(q.lo), l2: '\u2013' + bound(q.hi), hl: hit, badge: hit ? scan.per.get(q) + ' read' : batch ? '+' + c : '', badgeColor: hit ? 'accent' : c ? 'hot' : 'muted' });
          drawDots(ctx, r, q.keys, now, hit ? k => k.p >= scan.a && k.p < scan.b : null);
        });
        net.draw(ctx);
      }
    });
    const bar = lab.controls();
    bar.choice('Key', [{ value: 'name', label: 'Username' }, { value: 'time', label: 'Order time' }], 'name', v => { mode = v; reset(); log.add(v === 'time' ? 'Keys are now order times. Each partition owns six hours of the day, and the clock reads 13:00.' : 'Keys are now fan usernames. Each partition owns a slice of the alphabet.', 'accent'); });
    bar.button('Write 20 keys', write, 'primary');
    bar.button('Range scan', runScan);
    const bar2 = lab.controls();
    bar2.button('Split the fullest partition', split);
    bar2.button('Reset', () => { reset(); log.clear(); });
    const tiles = lab.tiles(); tHot = tiles.tile('Last 20 writes'); tScan = tiles.tile('Last scan read'); tKeys = tiles.tile('Keys stored', '0');
    log = lab.log();
  }

  /* ---------- station 3: hash partitions and compound keys (2D) ---------- */
  function simHash(stage, lab) {
    const CAPK = 300, SHOWS = 12, net = lab.packets();
    let mode = 'time', src, parts, queue, batch, last, scan, total, scanN = 0, acc = 0, now = 0, W = 600, rects = [], tFull, tScan, tKeys, log;
    function reset() {
      src = makeKeys(7); queue = []; batch = null; last = null; scan = null; total = 0; net.clear();
      parts = [0, 1, 2, 3].map(() => ({ keys: [], groups: {} }));
      if (tFull) { tFull.set('\u2013'); tScan.set('\u2013'); tKeys.set('0'); }
    }
    function make() {
      if (mode === 'name') { const k = src.name(); k.h = hash(k.label); k.shown = '"' + k.label + '"'; k.hashed = k.shown; return k; }
      const k = src.time();
      if (mode === 'time') { k.h = hash(k.label); k.shown = k.hashed = k.label; return k; }
      k.show = 's' + pad2(src.rnd.int(1, SHOWS)); k.h = hash(k.show); k.shown = '(' + k.show + ', ' + k.label + ')'; k.hashed = '"' + k.show + '"';
      return k;
    }
    function apply(k) {
      const i = k.h >>> 30, q = parts[i]; let j = 0;
      while (j < q.keys.length && q.keys[j].p <= k.p) j++;
      k.born = now + 0.3; q.keys.splice(j, 0, k); total++; last = k;
      if (k.show) q.groups[k.show] = (q.groups[k.show] || 0) + 1;
      batch.n++; batch.per[i]++;
      const r = rects[i];
      if (r) net.send({ from: { x: W / 2, y: 34 }, to: { x: r.x + r.w / 2, y: r.y }, dur: 0.3, r: 3.5 });
    }
    function finishBatch() {
      const most = Math.max.apply(null, parts.map(q => q.keys.length)), share = most / total;
      tFull.set(pct(share) + ' of keys', share <= 0.4 ? 'ok' : 'warn'); tKeys.set(String(total));
      log.add(batch.n + ' writes: ' + batch.per.map((c, i) => 'P' + (i + 1) + ' took ' + c).join(', ') + '. ' + (mode === 'pair' ? 'Only the show id is hashed, so each show always lands on the same partition and its orders stay together.' : 'Keys that sit next to each other get unrelated hashes, so the writes spread out.'), 'ink');
      if (mode === 'time' && total >= 40 && share <= 0.4) lab.done('even');
    }
    function write() {
      if (queue.length) return;
      if (total >= CAPK) { log.add('The store holds ' + CAPK + ' keys, which is plenty for this station. Press Reset to start over.', 'warn'); return; }
      scan = null; batch = { n: 0, per: [0, 0, 0, 0] };
      for (let i = 0; i < 20; i++) queue.push(make());
    }
    function runScan() {
      if (queue.length) return;
      if (!total) { log.add('Nothing to scan yet. Write some keys first.', 'warn'); return; }
      batch = null;
      if (mode === 'pair') {
        const show = last && last.show ? last.show : 's01', a = (src.now() - 600) / 86400, i = hash(show) >>> 30;
        const rows = parts[i].keys.filter(k => k.show === show && k.p >= a).length;
        scan = { show, per: [null, null, null, null], what: show + ', last 10 minutes' }; scan.per[i] = rows;
        tScan.set('1 of 4 partitions', 'ok');
        log.add('Scan for ' + scan.what + ': hash("' + show + '") names one partition, P' + (i + 1) + '. Its rows are already in time order there, so the scan reads ' + plural(rows, 'neighboring row') + '.', 'ok');
        if (rows > 0) lab.done('pair');
        return;
      }
      let a, b, what;
      if (mode === 'name') { const ch = 'mscj'[scanN++ % 4], c = ch.charCodeAt(0) - 97; a = c / 26; b = (c + 1) / 26; what = 'names starting with "' + ch + '"'; }
      else { b = (src.now() + 1) / 86400; a = (src.now() - 300) / 86400; what = 'the last 5 minutes'; }
      const per = parts.map(q => q.keys.filter(k => k.p >= a && k.p < b).length), rows = per.reduce((s, n) => s + n, 0);
      scan = { a, b, per, what };
      tScan.set('4 of 4 partitions', 'bad');
      log.add('Scan for ' + what + ': the matching keys could have hashed anywhere, so all 4 partitions are asked and ' + plural(rows, 'row') + ' from ' + per.filter(n => n > 0).length + ' of them are merged back into order.', 'bad');
      lab.done('scatter');
    }
    reset();
    lab.canvas({
      height: 320,
      draw(ctx, w, h, t, dt) {
        now = t; W = w; rects = partRects(w, h, 4, 86);
        if (queue.length) { acc += dt; while (queue.length && acc >= 0.045) { acc -= 0.045; apply(queue.shift()); } if (!queue.length) finishBatch(); } else acc = 0;
        net.update(dt);
        if (scan) drawTop(ctx, w, 'scan: ' + scan.what, 'asks ' + scan.per.filter(n => n != null).length + ' of 4 partitions');
        else if (last) drawTop(ctx, w, 'key ' + last.shown, 'hash(' + last.hashed + ') = ' + hex2(last.h >>> 24) + ' \u2192 P' + ((last.h >>> 30) + 1) + (last.show ? ', sorted by time inside' : ''));
        else drawTop(ctx, w, 'no writes yet', mode === 'pair' ? 'hash the show id, sort by time' : 'the hash of the key picks the partition');
        parts.forEach((q, i) => {
          const r = rects[i], hit = scan && scan.per[i] != null, c = batch ? batch.per[i] : 0;
          drawFrame(ctx, r, { name: 'P' + (i + 1), count: q.keys.length, l1: 'hash', l2: hex2(i * 64) + '\u2013' + hex2(i * 64 + 63), hl: hit, badge: hit ? scan.per[i] + ' read' : batch ? '+' + c : '', badgeColor: hit ? 'accent' : c ? 'hot' : 'muted' });
          if (mode !== 'pair') { drawDots(ctx, r, q.keys, now, hit && scan.a != null ? k => k.p >= scan.a && k.p < scan.b : null); return; }
          Object.keys(q.groups).sort().slice(0, 8).forEach((sid, k) => {
            const y = r.y + 60 + k * 16, on = scan && scan.show === sid;
            if (on) { ctx.save(); ctx.globalAlpha = 0.18; D.rrect(ctx, r.x + 3, y - 8, r.w - 6, 16, 4); ctx.fillStyle = lab.theme().accent; ctx.fill(); ctx.restore(); }
            D.text(ctx, sid, r.x + 7, y, { align: 'left', size: 10.5, weight: 600, color: on ? 'accent' : 'ink' });
            D.text(ctx, String(q.groups[sid]), r.x + r.w - 7, y, { align: 'right', size: 10.5, color: on ? 'accent' : 'muted' });
          });
        });
        net.draw(ctx);
      }
    });
    const bar = lab.controls();
    bar.choice('Key', [{ value: 'name', label: 'Username' }, { value: 'time', label: 'Order time' }, { value: 'pair', label: '(show, time)' }], 'time', v => {
      mode = v; reset();
      log.add(v === 'pair' ? 'Compound key: twelve shows, s01 to s12. The show id is hashed to pick the partition, and orders are sorted by time inside it.' : 'The whole key is hashed. Its top two hex digits pick the partition.', 'accent');
    });
    bar.button('Write 20 keys', write, 'primary');
    bar.button('Range scan', runScan);
    bar.button('Reset', () => { reset(); log.clear(); });
    const tiles = lab.tiles(); tFull = tiles.tile('Fullest partition holds'); tScan = tiles.tile('Last scan asked'); tKeys = tiles.tile('Keys stored', '0');
    log = lab.log();
  }

  /* ---------- station 4: a hot key (2D) ---------- */
  function simHot(stage, lab) {
    const CAP = 40, KEY = 'show-733', net = lab.packets(), C = { x: 0, y: 0 }, tops = [0, 1, 2, 3].map(() => ({ x: 0, y: 0 }));
    let share = 0.6, split = 1, loads = [0, 1, 2, 3].map(() => ({ hot: 0, other: 0 })), queue = [], acc = 0, sent = 0, reading = false, readLit = false, tBusy, tOver, tRead, log;
    const rnd = Lab.rng(11);
    const subPart = j => (split === 1 ? hash(KEY) : hash(KEY + '#' + pad2(j))) >>> 30;
    const subCounts = () => { const c = [0, 0, 0, 0]; for (let j = 0; j < split; j++) c[subPart(j)]++; return c; };
    function send() {
      if (queue.length) return;
      const hotN = Math.round(share * 100), arr = [];
      for (let i = 0; i < 100; i++) arr.push(i < hotN);
      for (let i = 99; i > 0; i--) { const j = rnd.int(0, i), tmp = arr[i]; arr[i] = arr[j]; arr[j] = tmp; }
      loads.forEach(l => { l.hot = l.other = 0; }); readLit = false;
      queue = arr.map(isHot => ({ isHot, p: isHot ? subPart(rnd.int(0, split - 1)) : rnd.int(0, 3) }));
    }
    function finish() {
      const tot = loads.map(l => l.hot + l.other), max = Math.max.apply(null, tot), over = tot.reduce((s, v) => s + Math.max(0, v - CAP), 0), top = tot.indexOf(max);
      tBusy.set('P' + (top + 1) + ': ' + max + ' of 100', max > CAP ? 'bad' : 'ok'); tOver.set(String(over), over ? 'bad' : 'ok');
      if (over) log.add('P' + (top + 1) + ' was sent ' + max + ' of the 100 writes and can absorb ' + CAP + '. ' + (split === 1 ? 'Every write for ' + KEY + ' hashes to the same place, so a better hash would change nothing.' : plural(split, 'sub-key') + ' did not spread the load thinly enough.'), 'bad');
      else log.add('Busiest partition: ' + max + ' of 100 writes, under the limit of ' + CAP + '.' + (split > 1 ? ' The hot key\u2019s writes are divided among ' + split + ' sub-keys that hash to different partitions.' : ''), 'ok');
      if (share >= 0.5 && split === 1 && over) lab.done('overload');
      if (share >= 0.5 && split > 1 && !over) lab.done('spread');
    }
    function read() {
      if (reading || queue.length) return;
      const c = subCounts(), asked = c.filter(n => n > 0).length; let left = asked;
      reading = true; readLit = true;
      c.forEach((n, i) => {
        if (!n) return;
        net.send({ from: C, to: tops[i], dur: 0.35, color: 'accent', label: '\u00d7' + n, onArrive() {
          net.send({ from: tops[i], to: C, dur: 0.35, color: 'accent2', onArrive() {
            if (--left) return;
            reading = false; tRead.set(String(split), split > 1 ? 'warn' : 'ok');
            log.add(split === 1 ? 'Read the sold count of ' + KEY + ': one lookup on one partition.' : 'Read the sold count of ' + KEY + ': it is stored as ' + split + ' partial counts on ' + plural(asked, 'partition') + '. ' + split + ' lookups, then add them up.', split === 1 ? 'ok' : 'warn');
            if (split === 16) lab.done('read16');
          } });
        } });
      });
    }
    lab.canvas({
      height: 300,
      draw(ctx, w, h, t, dt) {
        const th = lab.theme(), colW = (w - 24) / 4, bw = Math.min(72, colW - 14), base = h - 56, sc = 1.5, capY = base - CAP * sc, c = subCounts();
        C.x = w / 2; C.y = 20;
        if (queue.length) {
          acc += dt;
          while (queue.length && acc >= 0.008) { acc -= 0.008; const q = queue.shift(); loads[q.p][q.isHot ? 'hot' : 'other']++; if (++sent % 4 === 0) net.send({ from: C, to: tops[q.p], dur: 0.3, r: 3.5, color: q.isHot ? 'hot' : 'accent2' }); }
          if (!queue.length) finish();
        } else acc = 0;
        net.update(dt);
        D.pill(ctx, pct(share) + ' of writes are for ' + KEY, w / 2, 20, { bg: 'panel2', size: 11 });
        const lx = w / 2 - 78;
        ctx.fillStyle = th.hot; ctx.fillRect(lx, 39, 9, 9); D.text(ctx, KEY, lx + 14, 44, { align: 'left', size: 10.5, color: 'muted' });
        ctx.fillStyle = th.accent2; ctx.fillRect(lx + 84, 39, 9, 9); D.text(ctx, 'other keys', lx + 98, 44, { align: 'left', size: 10.5, color: 'muted' });
        loads.forEach((l, i) => {
          const cx = 12 + colW * (i + 0.5), x = cx - bw / 2, tot = l.hot + l.other, yo = base - l.other * sc, yh = yo - l.hot * sc;
          tops[i].x = cx; tops[i].y = Math.min(yh, capY) - 4;
          ctx.fillStyle = th.accent2; ctx.fillRect(x, yo, bw, l.other * sc);
          ctx.fillStyle = th.hot; ctx.fillRect(x, yh, bw, l.hot * sc);
          if (tot > CAP) { ctx.strokeStyle = th.bad; ctx.lineWidth = 2.5; ctx.strokeRect(x - 2, yh - 2, bw + 4, capY - yh + 2); }
          if (tot) D.text(ctx, String(tot), cx, yh - 11, { size: 12, weight: 700, color: tot > CAP ? 'bad' : 'ink' });
          D.text(ctx, 'P' + (i + 1), cx, base + 15, { size: 12, weight: 700 });
          D.text(ctx, split === 1 ? (c[i] ? KEY : '') : plural(c[i], 'sub-key'), cx, base + 32, { size: 10.5, color: readLit && c[i] ? 'accent' : 'muted' });
        });
        D.arrow(ctx, 10, base, w - 10, base, { head: false, color: 'line' });
        D.arrow(ctx, 10, capY, w - 10, capY, { head: false, dash: [5, 4], color: 'muted' });
        net.draw(ctx);
      }
    });
    const bar = lab.controls();
    bar.slider('Traffic on the hot key', { min: 10, max: 90, step: 10, value: 60, fmt: v => v + '%' }, v => { share = v / 100; });
    bar.choice('Hot key stored as', [{ value: 1, label: '1 key' }, { value: 4, label: '4 sub-keys' }, { value: 16, label: '16 sub-keys' }], 1, v => {
      split = v; tRead.set(String(v), v > 1 ? 'warn' : 'ok'); readLit = false;
      log.add(v === 1 ? 'All writes for ' + KEY + ' go to the one key again.' : 'Each write for ' + KEY + ' now picks a random suffix from #00 to #' + pad2(v - 1) + '. Those ' + v + ' sub-keys hash to P1\u2013P4 as ' + subCounts().join(', ') + '.', 'accent');
    });
    const bar2 = lab.controls();
    bar2.button('Send 100 writes', send, 'primary');
    bar2.button('Read the sold count', read);
    const tiles = lab.tiles(); tBusy = tiles.tile('Busiest partition'); tOver = tiles.tile('Writes over the limit'); tRead = tiles.tile('Lookups to read the hot key', '1');
    log = lab.log();
    lab.note('The dashed line is what one partition can absorb: ' + CAP + ' of every 100 writes. The label under each bar shows where the hot key lives.');
  }

  /* ---------- station 5: rebalancing on a hash ring (3D) ---------- */
  function simRebalance(stage, lab) {
    const s = lab.scene3d({ height: 400, camera: [0, 8.4, 8.8], target: [0, 0.3, 0], grid: false });
    if (!s) return;
    const T = s.THREE, K = 120, R = 3.3, P = 24, MAXN = 6, MAXV = 16, COL = ['accent', 'accent2', 'hot', 'ok', 'warn', 'muted'], NAME = 'ABCDEF';
    if (s.el.clientWidth && s.el.clientWidth < 460) s.camera.position.multiplyScalar(1.4);
    const band = new T.Mesh(new T.TorusGeometry(R, 0.035, 8, 120), new T.MeshStandardMaterial({ color: s.color('line') }));
    band.rotation.x = Math.PI / 2; s.scene.add(band);
    const keys = [], slabs = [], posts = [], peds = [];
    for (let i = 0; i < K; i++) {
      const h = hash('key-' + i), f = h / TWO32, a = f * TAU, m = s.box({ size: [0.11, 1, 0.11], pos: [Math.cos(a) * R, 0.15, Math.sin(a) * R], color: 'muted' });
      m.rotation.y = -a; m.scale.y = 0.3; keys.push({ h, f, m, owner: -1, tall: false });
    }
    const Rt = R - 0.42, tl = 2 * Rt * Math.tan(Math.PI / P) * 0.9;
    for (let j = 0; j < P; j++) {
      const a = (j + 0.5) / P * TAU, m = s.box({ size: [0.3, 0.06, tl], pos: [Math.cos(a) * Rt, 0.03, Math.sin(a) * Rt], color: 'line' });
      m.rotation.y = -a; m.visible = false; slabs.push(m);
    }
    for (let i = 0; i < MAXN * MAXV; i++) { const m = s.cyl({ r: 0.07, h: 0.8, pos: [0, 0.4, 0], color: 'muted' }); m.visible = false; posts.push(m); }
    for (let i = 0; i < MAXN; i++) { const a = i / MAXN * TAU - Math.PI / 2, m = s.box({ size: [0.62, 0.5, 0.62], pos: [Math.cos(a) * 1.35, 0.25, Math.sin(a) * 1.35], color: COL[i] }); m.visible = false; peds.push(m); }
    s.label('hash 0', [R + 0.6, 0.1, 0], { tone: 'plain' });
    let scheme = 'mod', N = 3, V = 8, assign = [], tokens = [], labels = [], tMoved, tLeast, tBal, log;
    function buildTokens() {
      tokens = [];
      for (let n = 0; n < N; n++) for (let j = 0; j < V; j++) tokens.push({ f: hash('vnode ' + NAME[n] + '/' + j) / TWO32, n });
      tokens.sort((a, b) => a.f - b.f);
    }
    function ownerOf(k) {
      if (scheme === 'mod') return k.h % N;
      if (scheme === 'fixed') return assign[Math.min(P - 1, Math.floor(k.f * P))];
      for (let i = 0; i < tokens.length; i++) if (tokens[i].f >= k.f) return tokens[i].n;
      return tokens[0].n;
    }
    function paint(mark) {
      let moved = 0; const cnt = []; for (let i = 0; i < N; i++) cnt.push(0);
      keys.forEach(k => { const o = ownerOf(k), mv = mark && k.owner !== o; if (mv) moved++; k.tall = mv; k.owner = o; cnt[o]++; s.setColor(k.m, COL[o]); });
      slabs.forEach((m, j) => { m.visible = scheme === 'fixed'; if (m.visible) s.setColor(m, COL[assign[j]]); });
      posts.forEach((m, i) => {
        const tk = scheme === 'ring' ? tokens[i] : null; m.visible = !!tk;
        if (tk) { const a = tk.f * TAU; m.position.set(Math.cos(a) * (R - 0.3), 0.4, Math.sin(a) * (R - 0.3)); s.setColor(m, COL[tk.n]); }
      });
      peds.forEach((m, i) => { m.visible = i < N; });
      labels.forEach(l => l.remove()); labels = [];
      for (let i = 0; i < N; i++) labels.push(s.label(NAME[i] + ' \u00b7 ' + cnt[i], peds[i], { dy: 0.62 }));
      const lo = Math.min.apply(null, cnt), hi = Math.max.apply(null, cnt), uneven = (hi - lo) / K >= 0.25;
      if (tBal) tBal.set(lo + ' to ' + hi + ' (fair ' + Math.round(K / N) + ')', uneven ? 'warn' : 'ok');
      if (scheme === 'ring' && V === 1 && uneven) lab.done('v1');
      return moved;
    }
    function start(v, quiet) {
      scheme = v; N = 3; assign = []; for (let j = 0; j < P; j++) assign.push(j % 3);
      buildTokens(); paint(false);
      if (tMoved) { tMoved.set('\u2013'); tLeast.set('\u2013'); }
      if (!quiet && log) log.add(v === 'mod' ? 'hash mod N with three nodes: a key lives on node number hash mod 3. The colors around the ring look shuffled because neighboring hashes have different remainders.' : v === 'fixed' ? 'Fixed partitions: the ring is cut into ' + P + ' equal arcs, shown as tiles. Each tile belongs to one node, and a key lives wherever its tile lives.' : 'Ring with virtual nodes: each node has ' + plural(V, 'post') + ' on the ring. A key belongs to the first post at or after its hash.', 'accent');
    }
    function report(moved, least, text) {
      const f = moved / K;
      tMoved.set(moved + ' of ' + K + ' (' + pct(f) + ')', moved <= least * 1.7 ? 'ok' : 'bad'); tLeast.set('about ' + Math.round(least) + ' (' + pct(least / K) + ')', '');
      log.add(text + ' ' + moved + ' of ' + K + ' keys changed node. The least that had to move was about ' + Math.round(least) + '.', moved <= least * 1.7 ? 'ok' : 'bad');
      return f;
    }
    const share = () => { const c = []; for (let i = 0; i < N; i++) c.push(0); assign.forEach(a => c[a]++); return c; };
    function add() {
      if (N >= MAXN) { log.add('Six nodes are as many as this ring shows. Remove one, or press Reset.', 'warn'); return; }
      const nu = N; N++;
      if (scheme === 'fixed') { for (let got = 0, want = Math.floor(P / N); got < want; got++) { const c = share(); let d = 0; for (let i = 1; i < nu; i++) if (c[i] > c[d]) d = i; assign[assign.lastIndexOf(d)] = nu; } }
      buildTokens();
      const f = report(paint(true), K / N, scheme === 'mod' ? 'Node ' + NAME[nu] + ' joined, so hash mod ' + nu + ' became hash mod ' + N + '. A key stays put only if both remainders agree.' : scheme === 'fixed' ? 'Node ' + NAME[nu] + ' joined and took ' + Math.floor(P / N) + ' whole tiles from the fullest nodes. No boundary changed, and only keys inside those tiles moved.' : 'Node ' + NAME[nu] + ' joined and planted ' + plural(V, 'post') + '. Each post took the keys just before it from one neighbor.');
      if (scheme === 'mod' && f > 0.5) lab.done('mod');
      if (scheme === 'fixed' && f <= 0.4) lab.done('fixed');
      if (scheme === 'ring' && f <= 0.45) lab.done('ring');
    }
    function remove() {
      if (N <= 2) { log.add('Two nodes are the fewest this ring shows.', 'warn'); return; }
      const gone = N - 1; N--;
      if (scheme === 'fixed') assign.forEach((a, j) => { if (a !== gone) return; assign[j] = -1; const c = share(); let d = 0; for (let i = 1; i < N; i++) if (c[i] < c[d]) d = i; assign[j] = d; });
      buildTokens();
      report(paint(true), K / (N + 1), scheme === 'mod' ? 'Node ' + NAME[gone] + ' left, so hash mod ' + (N + 1) + ' became hash mod ' + N + '.' : scheme === 'fixed' ? 'Node ' + NAME[gone] + ' left. Its tiles were handed to the emptiest nodes.' : 'Node ' + NAME[gone] + ' left and its posts were pulled. Each of its slices fell to the next post along the ring.');
    }
    s.onFrame((t, dt) => { keys.forEach(k => { const m = k.m, sy = m.scale.y + ((k.tall ? 1.5 : 0.3) - m.scale.y) * Math.min(1, dt * 6); m.scale.y = sy; m.position.y = sy / 2; }); });
    const bar = lab.controls();
    bar.choice('', [{ value: 'mod', label: 'hash mod N' }, { value: 'fixed', label: 'Fixed partitions' }, { value: 'ring', label: 'Ring + vnodes' }], 'mod', v => start(v));
    const bar2 = lab.controls();
    bar2.button('Add a node', add, 'primary');
    bar2.button('Remove a node', remove);
    bar2.button('Reset', () => start(scheme));
    bar2.slider('Virtual nodes per node', { min: 1, max: MAXV, step: 1, value: 8 }, v => {
      V = v; if (scheme !== 'ring') return;
      buildTokens(); paint(false); tMoved.set('\u2013'); tLeast.set('\u2013');
    });
    const tiles = lab.tiles(); tMoved = tiles.tile('Keys moved by last change'); tLeast = tiles.tile('Least possible'); tBal = tiles.tile('Keys per node');
    log = lab.log();
    lab.note('Each pillar is one of ' + K + ' keys, placed by its hash and colored by the node that holds it. After a change, the keys that had to move stand tall. Switching scheme starts again from three nodes. The slider only affects the ring scheme.');
    start('mod');
  }

  /* ---------- station 6: secondary indexes, local and global (2D) ---------- */
  function simSecondary(stage, lab) {
    const TYPES = ['rock', 'folk', 'jazz', 'blues'], Q = 'folk', CAPR = 20, net = lab.packets();
    const C = { x: 0, y: 0 }, PT = [0, 1, 2, 3].map(() => ({ x: 0, y: 0 })), PB = [0, 1, 2, 3].map(() => ({ x: 0, y: 0 })), IX = [{ x: 0, y: 0 }, { x: 0, y: 0 }];
    const termPart = t => (t < 'g' ? 0 : 1);
    let mode = 'local', rows = [], index = {}, nextId = 31, gen = 0, busy = false, lit = null, tAsk, tTook, tFound, tWrite, log;
    const rnd = Lab.rng(5);
    const lat = () => (rnd() < 0.17 ? rnd.int(70, 110) : rnd.int(6, 14));
    function mk(type) { const id = nextId++; return { id, type, p: hash('show/' + id) >>> 30, landed: false, indexed: false }; }
    function reindex() { index = {}; TYPES.forEach(t => { index[t] = []; }); rows.forEach(r => { r.landed = r.indexed = true; index[r.type].push(r.id); }); }
    function calm() { gen++; busy = false; lit = null; net.clear(); if (tAsk) { tAsk.set('\u2013'); tTook.set('\u2013'); tFound.set('\u2013'); tWrite.set('\u2013'); } }
    function reset() { calm(); rows = []; nextId = 31; for (let i = 0; i < 12; i++) rows.push(mk(TYPES[i % 4])); reindex(); }
    const truth = () => rows.filter(r => r.landed && r.type === Q).map(r => r.id);
    function find() {
      if (busy) return;
      busy = true; lit = null; const g = gen;
      if (mode === 'local') {
        let left = 4, worst = 0, worstP = 0;
        PT.forEach((p, i) => {
          const ms = lat();
          net.send({ from: C, to: p, dur: 0.3, color: 'accent', onArrive() {
            if (g !== gen) return;
            net.send({ from: p, to: C, dur: 0.22 + ms / 150, color: 'accent2', onArrive() {
              if (g !== gen) return;
              if (ms > worst) { worst = ms; worstP = i; }
              if (--left) return;
              const ids = truth(); busy = false; lit = { ids, parts: [0, 1, 2, 3], idx: -1 };
              tAsk.set('4', 'warn'); tTook.set(worst + ' ms', worst > 50 ? 'bad' : 'ok'); tFound.set(ids.length + ' of ' + ids.length, 'ok');
              log.add('Asked all 4 partitions, because ' + Q + ' shows can be on any of them. Each one used its own index. The answer was complete when the slowest reply came in: P' + (worstP + 1) + ', ' + worst + ' ms.', worst > 50 ? 'warn' : 'ink');
              lab.done('scatter');
            } });
          } });
        });
        return;
      }
      const ip = termPart(Q), ms = lat();
      net.send({ from: C, to: IX[ip], dur: 0.3, color: 'accent', onArrive() {
        if (g !== gen) return;
        const snap = index[Q].slice();
        net.send({ from: IX[ip], to: C, dur: 0.22 + ms / 150, color: 'accent2', onArrive() {
          if (g !== gen) return;
          const all = truth(), missing = all.filter(id => snap.indexOf(id) < 0); busy = false; lit = { ids: snap, parts: [], idx: ip };
          tAsk.set('1', 'ok'); tTook.set(ms + ' ms', ms > 50 ? 'bad' : 'ok'); tFound.set(snap.length + ' of ' + all.length, missing.length ? 'bad' : 'ok');
          log.add('Asked one index partition, I' + (ip + 1) + ', which holds the term "' + Q + '". It answered in ' + ms + ' ms with ' + plural(snap.length, 'show') + '.', 'ink');
          if (missing.length) { log.add('The store holds ' + all.length + '. Show ' + missing.join(', ') + ' is saved on its data partition, but the index update is still on its way.', 'bad'); lab.done('stale'); }
          lab.done('one');
        } });
      } });
    }
    function add() {
      if (rows.length >= CAPR) { log.add('The calendar is full for this station. Press Reset to clear it.', 'warn'); return; }
      const g = gen, r = mk(Q), wasLocal = mode === 'local'; rows.push(r);
      net.send({ from: C, to: PT[r.p], dur: 0.35, color: 'hot', onArrive() {
        if (g !== gen) return;
        r.landed = true;
        if (wasLocal) {
          r.indexed = true; index[Q].push(r.id); tWrite.set('1 partition', 'ok');
          log.add('Show ' + r.id + ' (' + Q + ') stored on P' + (r.p + 1) + '. Its index entry lives in the same partition and is written in the same step.', 'ok');
          lab.done('localw'); return;
        }
        tWrite.set('2 partitions', 'warn');
        log.add('Show ' + r.id + ' (' + Q + ') stored on P' + (r.p + 1) + '. The index entry for "' + Q + '" belongs on I' + (termPart(Q) + 1) + ', another node, so it is sent separately.', 'warn');
        net.send({ from: PB[r.p], to: IX[termPart(Q)], dur: 3.5, color: 'warn', label: 'index update', onArrive() {
          if (g !== gen) return;
          r.indexed = true; index[Q].push(r.id);
          log.add('I' + (termPart(Q) + 1) + ' now lists ' + r.id + ' under "' + Q + '", 3.5 s after the row itself was stored.', 'ok');
        } });
      } });
    }
    reset();
    lab.canvas({
      height: 352,
      draw(ctx, w, h, t, dt) {
        const gap = w < 420 ? 5 : 8, bw = (w - 20 - gap * 3) / 4, top = 62, bh = 136, top2 = 222, h2 = h - top2 - 10;
        C.x = w / 2; C.y = 26; net.update(dt);
        for (let i = 0; i < 4; i++) {
          const x = 10 + i * (bw + gap), on = lit && lit.parts.indexOf(i) >= 0, list = rows.filter(r => r.landed && r.p === i);
          PT[i].x = PB[i].x = x + bw / 2; PT[i].y = top; PB[i].y = top + bh;
          D.box(ctx, x, top, bw, bh, { fill: 'panel', stroke: on ? 'accent' : 'line', width: on ? 2.5 : 1.5 });
          D.text(ctx, 'P' + (i + 1), x + 6, top + 13, { align: 'left', size: 12, weight: 700 });
          const many = list.length > 6;
          list.slice(0, many ? 5 : 6).forEach((r, k) => {
            const hit = lit && lit.ids.indexOf(r.id) >= 0;
            D.text(ctx, r.id + ' ' + r.type, x + 6, top + 33 + k * 15, { align: 'left', size: 10.5, weight: r.type === Q ? 600 : 500, color: hit ? 'accent' : !r.indexed ? 'warn' : r.type === Q ? 'ink' : 'muted' });
          });
          if (many) D.text(ctx, '+' + (list.length - 5) + ' more', x + 6, top + 33 + 5 * 15, { align: 'left', size: 10.5, color: 'muted' });
          if (mode === 'local') D.text(ctx, Q + ' \u00d7' + list.filter(r => r.type === Q).length, x + bw / 2, top + bh - 11, { size: 10.5, weight: 600, color: 'accent2' });
        }
        if (mode === 'local') {
          D.box(ctx, 10, top2, w - 20, h2, { fill: 'bg', stroke: 'line', dash: [4, 4] });
          const y = D.wrap(ctx, 'No shared index. Each partition indexes only the rows it holds (the count at the bottom of each box), so a query by genre has to visit all four and merge the answers.', 22, top2 + 12, w - 44, 16, { size: 11.5, mono: false, color: 'muted' });
          if (lit) D.wrap(ctx, 'merged result: ' + (lit.ids.join(' ') || 'nothing'), 22, y + 6, w - 44, 15, { size: 10.5, color: 'accent', weight: 600 });
        } else {
          const bwI = (w - 20 - gap) / 2;
          for (let j = 0; j < 2; j++) {
            const x = 10 + j * (bwI + gap), on = lit && lit.idx === j;
            IX[j].x = x + bwI / 2; IX[j].y = top2;
            D.box(ctx, x, top2, bwI, h2, { fill: 'panel', stroke: on ? 'accent' : 'accent2', width: on ? 2.5 : 1.5 });
            D.text(ctx, 'I' + (j + 1) + ' \u00b7 terms ' + (j ? 'g\u2013z' : 'a\u2013f'), x + 6, top2 + 13, { align: 'left', size: 11, weight: 700 });
            let y = top2 + 26;
            TYPES.filter(tp => termPart(tp) === j).sort().forEach(tp => {
              D.text(ctx, tp, x + 6, y + 6, { align: 'left', size: 10.5, weight: 600, color: tp === Q ? 'accent2' : 'ink' });
              y = D.wrap(ctx, index[tp].join(' ') || 'none', x + 6, y + 14, bwI - 12, 13, { size: 10.5, color: on && tp === Q ? 'accent' : 'muted' }) + 5;
            });
          }
        }
        net.draw(ctx);
        D.node(ctx, C.x, C.y, 15, { label: 'app', size: 10.5, fill: 'panel' });
      }
    });
    const bar = lab.controls();
    bar.choice('Index', [{ value: 'local', label: 'Local, one per partition' }, { value: 'global', label: 'Global, split by term' }], 'local', v => {
      mode = v; calm(); reindex();
      log.add(v === 'local' ? 'Local indexes: every data partition keeps an index of its own rows only.' : 'Global index: two index partitions, I1 and I2, cover the rows of all four data partitions.', 'accent');
    });
    const bar2 = lab.controls();
    bar2.button('Find ' + Q + ' shows', find, 'primary');
    bar2.button('Add a ' + Q + ' show', add);
    bar2.button('Reset', () => { reset(); log.clear(); });
    const tiles = lab.tiles(); tAsk = tiles.tile('Partitions asked'); tTook = tiles.tile('Query took'); tFound = tiles.tile('Shows found'); tWrite = tiles.tile('Last write touched');
    log = lab.log();
  }

  /* ---------- station 7: request routing and a stale map (2D) ---------- */
  function simRouting(stage, lab) {
    const NN = 3, PP = 6, NAME = 'ABC', net = lab.packets(), C = { x: 0, y: 0 }, RT = { x: 0, y: 0 }, nodes = [0, 1, 2].map(() => ({ x: 0, y: 0 }));
    let truth = [0, 1, 2, 0, 1, 2], ver = 1, cmap = truth.slice(), cver = 1, style = 'client', push = false, nextPart = null, reqN = 0, rr = 0, moveN = 0, busy = false, gen = 0, mis = 0, armed = false, lit = -1, tHops, tMap, tMis, log;
    const count = () => { const c = [0, 0, 0]; truth.forEach(n => c[n]++); return c; };
    function paintTiles() { if (!tMap) return; const fresh = style === 'any' || cver === ver; tMap.set(fresh ? 'v' + ver + ', current' : 'v' + cver + ', cluster is at v' + ver, fresh ? 'ok' : 'warn'); tMis.set(String(mis), mis ? 'warn' : 'ok'); }
    function move() {
      if (busy) return;
      const c = count(), hi = Math.max.apply(null, c), lo = Math.min.apply(null, c);
      const from = hi === lo ? moveN % NN : c.indexOf(hi), to = hi === lo ? (from + 1) % NN : c.indexOf(lo), p = truth.indexOf(from);
      if (p < 0) return;
      truth[p] = to; ver++; moveN++; nextPart = p; lit = -1;
      net.send({ from: nodes[from], to: nodes[to], dur: 0.6, color: 'accent2', label: 'P' + (p + 1) });
      log.add('Rebalance: P' + (p + 1) + ' moved from node ' + NAME[from] + ' to node ' + NAME[to] + '. The cluster map is now v' + ver + '.', 'accent');
      if (style === 'any') log.add('Every node took part in the move, so every node already knows.', 'ok');
      else if (push) { cmap = truth.slice(); cver = ver; armed = true; log.add('The coordination service pushed map v' + ver + ' to the ' + (style === 'tier' ? 'router' : 'client') + ' at once.', 'ok'); }
      else log.add('Nobody told the ' + (style === 'tier' ? 'router' : 'client') + '. Its copy still says v' + cver + '.', 'warn');
      paintTiles();
    }
    function send() {
      if (busy) return;
      busy = true; const g = gen, p = nextPart != null ? nextPart : (reqN * 5 + 1) % PP, own = truth[p], what = 'order ' + (5507 + reqN * 13), holder = style === 'tier' ? 'router' : 'client';
      nextPart = null; reqN++; lit = -1;
      const hop = (a, b, label, color, then) => net.send({ from: a, to: b, dur: 0.38, label, color, onArrive() { if (g === gen) then(); } });
      function back(path, hops, wrong, text) {
        let i = 0;
        (function step() {
          if (i >= path.length - 1) {
            busy = false; lit = p; tHops.set(String(hops), wrong ? 'bad' : hops > 1 ? 'warn' : 'ok'); if (wrong) mis++;
            log.add(what + ' is in P' + (p + 1) + '. ' + text + ' ' + plural(hops, 'hop') + ' to reach the data.', wrong ? 'bad' : 'ink');
            paintTiles();
            if (style === 'client' && hops === 1) lab.done('direct');
            if (wrong) lab.done('stale');
            if (style === 'tier' && !wrong) lab.done('tier');
            if (armed && !wrong && style !== 'any') { armed = false; lab.done('push'); }
            return;
          }
          const a = path[i], b = path[++i]; hop(a, b, 'row', 'ok', step);
        })();
      }
      if (style === 'any') {
        const n0 = rr++ % NN;
        hop(C, nodes[n0], 'get', 'hot', () => {
          if (n0 === own) back([nodes[n0], C], 1, false, 'The client picked node ' + NAME[n0] + ', which happens to hold it.');
          else hop(nodes[n0], nodes[own], 'forward', 'hot', () => back([nodes[own], nodes[n0], C], 2, false, 'The client picked node ' + NAME[n0] + '. It does not hold P' + (p + 1) + ', knows node ' + NAME[own] + ' does, and forwards.'));
        });
        return;
      }
      const first = style === 'tier' ? RT : C, base = style === 'tier' ? 1 : 0, home = style === 'tier' ? [RT, C] : [C];
      const route = () => {
        const tgt = cmap[p];
        hop(first, nodes[tgt], 'get', 'hot', () => {
          if (tgt === own) { back([nodes[tgt]].concat(home), base + 1, false, style === 'tier' ? 'The client knows nothing about partitions. The router looked up P' + (p + 1) + ' and forwarded to node ' + NAME[tgt] + '.' : 'The client\u2019s map says node ' + NAME[tgt] + ', and that is right.'); return; }
          const old = cver;
          hop(nodes[tgt], first, 'moved', 'bad', () => {
            cmap = truth.slice(); cver = ver; paintTiles();
            hop(first, nodes[own], 'get', 'hot', () => back([nodes[own]].concat(home), base + 2, true, 'The ' + holder + '\u2019s map (v' + old + ') still pointed at node ' + NAME[tgt] + '. Node ' + NAME[tgt] + ' no longer holds P' + (p + 1) + ', refused, and said where it went. The ' + holder + ' fetched map v' + ver + ' and retried on node ' + NAME[own] + '.'));
          });
        });
      };
      if (style === 'tier') hop(C, RT, 'get', 'hot', route); else route();
    }
    lab.canvas({
      height: 306,
      draw(ctx, w, h, t, dt) {
        const midY = 118, nx = w * 0.6, nw = w - 12 - nx, nh = 62;
        C.x = Math.max(40, w * 0.1); C.y = midY; RT.x = w * 0.36; RT.y = midY;
        nodes.forEach((n, i) => { n.x = nx; n.y = 14 + i * (nh + 12) + nh / 2; });
        net.update(dt);
        if (style === 'tier') D.arrow(ctx, C.x + 20, C.y, RT.x - 22, RT.y, { head: false });
        nodes.forEach(n => D.arrow(ctx, style === 'tier' ? RT.x + 22 : C.x + 20, midY, n.x, n.y, { head: false }));
        nodes.forEach((n, i) => {
          const y0 = n.y - nh / 2;
          D.box(ctx, nx, y0, nw, nh, { fill: 'panel', stroke: 'line' });
          D.text(ctx, 'node ' + NAME[i], nx + 8, y0 + 15, { align: 'left', size: 11.5, weight: 700 });
          let k = 0;
          truth.forEach((own, p) => { if (own !== i) return; D.pill(ctx, 'P' + (p + 1), nx + 22 + k * 32, y0 + 41, { size: 10.5, bg: lit === p ? 'accent' : 'panel2', fg: lit === p ? 'accent-ink' : 'ink' }); k++; });
        });
        net.draw(ctx);
        D.node(ctx, C.x, C.y, 18, { label: 'app', size: 11, sub: style === 'client' ? 'map v' + cver : 'no map', fill: 'panel' });
        if (style === 'tier') D.node(ctx, RT.x, RT.y, 20, { label: 'R', fill: 'accent2', stroke: 'accent2', ink: 'bg', sub: 'router, map v' + cver });
        const lw = 92, cw = (w - 24 - lw) / PP, rowsOf = [['cluster v' + ver, truth], [style === 'client' ? 'client v' + cver : style === 'tier' ? 'router v' + cver : 'nodes v' + ver, style === 'any' ? truth : cmap]];
        D.text(ctx, 'partition', 12, 246, { align: 'left', size: 10.5, color: 'muted' });
        for (let p = 0; p < PP; p++) D.text(ctx, 'P' + (p + 1), 12 + lw + cw * (p + 0.5), 246, { size: 10.5, color: 'muted' });
        rowsOf.forEach((row, ri) => {
          const y = 258 + ri * 22;
          D.text(ctx, row[0], 12, y + 9, { align: 'left', size: 10.5, weight: 600, color: ri && row[1] !== truth && cver !== ver ? 'warn' : 'ink' });
          row[1].forEach((n, p) => { const stale = n !== truth[p]; D.box(ctx, 12 + lw + cw * p + 2, y, cw - 4, 18, { r: 4, size: 10.5, label: NAME[n], fill: stale ? 'warn' : 'panel', stroke: stale ? 'warn' : 'line', ink: stale ? 'bg' : 'ink' }); });
        });
      }
    });
    const bar = lab.controls();
    bar.choice('', [{ value: 'client', label: 'Client has the map' }, { value: 'tier', label: 'Routing tier' }, { value: 'any', label: 'Ask any node' }], 'client', v => {
      style = v; gen++; busy = false; net.clear(); cmap = truth.slice(); cver = ver; armed = false; lit = -1; paintTiles();
      log.add(v === 'client' ? 'The client fetches the partition map and sends each request straight to the node that holds the key.' : v === 'tier' ? 'A router sits between clients and nodes. Only the router holds the map.' : 'The client holds no map. It asks nodes in turn, and a node that does not hold the key forwards the request. In this model the nodes always agree on the map. In a real cluster that agreement takes a moment to spread.', 'accent');
    });
    const bar2 = lab.controls();
    bar2.button('Send a request', send, 'primary');
    bar2.button('Move a partition', move);
    bar2.toggle('Push map changes to whoever routes', false, v => { push = v; });
    const tiles = lab.tiles(); tHops = tiles.tile('Hops, last request'); tMap = tiles.tile('Routing copy of the map'); tMis = tiles.tile('Wrong first hops', '0');
    log = lab.log();
    paintTiles();
  }

  /* ---------- challenge: shard the store ---------- */
  const LEVELS = {
    sensors: {
      title: 'Scanner telemetry', n: 8, grow: [8, 9], owner: 'scanner', hot: 0, skew: false, lag: 4, query: 'The fault screen', fresh: 'soft',
      brief: 'About 2,400 door scanners each write one status reading a second, all at the same rate. A scanner id reads venue-gate-device, so one venue is a run of neighboring ids. Engineers chart one scanner over the last hour. A fault screen lists readings whose status is "fault". Eight nodes today, and a ninth joins this week.',
      reqs: [
        ['No partition takes more than 2\u00d7 its fair share of writes', m => m.peak <= 2, true],
        ['One scanner\u2019s last hour comes from 1 partition, without reading other scanners\u2019 rows', m => m.scanParts === 1 && !m.scanWaste, true],
        ['All scanners of one venue (neighboring ids) are read from at most 2 partitions', m => m.runParts <= 2],
        ['The fault screen shows a faulty reading within 1 s', m => m.idxLag <= 1],
        ['Adding the ninth node moves under 20% of the data', m => m.moved <= 20]
      ]
    },
    social: {
      title: 'One very loud artist', n: 12, grow: [12, 13], owner: 'artist', hot: 0.36, skew: false, lag: 2, query: 'A hashtag search', fast: true,
      brief: 'Stagelark stores posts, likes and comments under the artist page they belong to. Artist ids are random strings. On the day the tour is announced, the Lanterns page draws 36% of all writes. Fans open artist pages (one artist\u2019s latest activity, newest first) and search by hashtag, which is a third of all reads. A new post may take a few seconds to show up in search. Twelve nodes, and a thirteenth joins.',
      reqs: [
        ['No partition takes more than 2\u00d7 its fair share of writes', m => m.peak <= 2, true],
        ['An ordinary artist\u2019s page comes from 1 partition, without reading other artists\u2019 rows', m => m.scanParts === 1 && !m.scanWaste, true],
        ['Hashtag search p99 is 30 ms or less', m => m.idxP99 <= 30, true],
        ['Adding the thirteenth node moves under 20% of the data', m => m.moved <= 20]
      ]
    },
    launch: {
      title: 'Tour season', n: 6, grow: [6, 12], owner: 'show', hot: 0, skew: true, lag: 3, query: 'A lookup by email', fresh: 'must',
      brief: 'Orders are stored under the show they were placed for. Show ids are handed out in the order shows are announced, and this week the newest tenth of shows takes 60% of all orders. A promoter lists one show\u2019s orders for a day. Fans and support look an order up by fan email, often seconds after checkout. The cluster grows from 6 to 12 nodes, one node at a time.',
      reqs: [
        ['No partition takes more than 2\u00d7 its fair share of writes', m => m.peak <= 2, true],
        ['One show\u2019s orders for a day come from 1 partition, without reading other shows\u2019 rows', m => m.scanParts === 1 && !m.scanWaste, true],
        ['A lookup by email finds an order placed 1 s ago', m => m.idxLag <= 1, true],
        ['Growing from 6 to 12 nodes moves less than 1\u00d7 the dataset in total', m => m.moved <= 100]
      ]
    }
  };
  /* Pure model: design + workload -> metrics, write load per partition and a report. No randomness.
     Latency rule: a partition answers in 5 ms, and 1 request in 200 stalls for 60 ms. */
  function shard(cfg, lv) {
    const n = lv.n, O = 2400, who = lv.owner, loads = [], story = [], m = {};
    for (let i = 0; i < n; i++) loads.push(0);
    const say = (text, tone) => story.push({ text, tone: tone || '' });
    const byTime = cfg.key === 'range-time' || cfg.key === 'hash-time', hashed = cfg.key === 'hash-time' || cfg.key === 'hash-owner';
    const slot = h => Math.min(n - 1, Math.floor(h / TWO32 * n));
    if (cfg.salt === 'all' || (byTime && hashed)) { for (let i = 0; i < n; i++) loads[i] = 1 / n; }
    else if (byTime) loads[n - 1] = 1;
    else {
      const cut = Math.floor(O * 0.9);
      for (let i = 0; i < O; i++) loads[hashed ? slot(hash('owner-' + i)) : Math.floor(i * n / O)] += (lv.skew ? (i >= cut ? 0.6 / (O - cut) : 0.4 / cut) : 1 / O) * (1 - lv.hot);
      if (lv.hot && cfg.salt === 'hot') for (let j = 0; j < 16; j++) loads[hashed ? slot(hash(pad2(j) + '#loud')) : Math.floor(j * n / 16)] += lv.hot / 16;
      else if (lv.hot) loads[hashed ? slot(hash('loud')) : Math.floor(n * 0.4)] += lv.hot;
    }
    m.peak = Math.round(Math.max.apply(null, loads) * n * 10) / 10;
    const px = m.peak + '\u00d7';
    if (cfg.salt === 'all') say('Every key got one of 16 random prefixes, so writes spread evenly whatever the key is.', 'ok');
    else if (byTime && hashed) say('Hashing the timestamp spreads writes evenly.', 'ok');
    else if (byTime) say('The key is a timestamp, cut into sorted ranges. Every new write carries the newest time, so the last partition takes all of them: ' + px + ' its fair share. The other ' + (n - 1) + ' nodes idle.', 'bad');
    else if (lv.hot && cfg.salt !== 'hot') say(hashed ? 'A hash cannot split one key. Every write for the Lanterns page lands on the same partition, which takes ' + px + ' its fair share.' : 'The Lanterns page sits in one id range. That partition takes ' + px + ' its fair share.', 'bad');
    else if (lv.hot) say('The Lanterns page\u2019s key got one of 16 random prefixes, so its writes are spread across partitions. Peak load is ' + px + ' the fair share. Reading its page now takes 16 lookups, which is the price.', 'ok');
    else if (lv.skew && !hashed) say('Show ids come in the order shows are announced, and the newest shows are the busiest. They all sit at the top of the id range, so the last partition takes ' + px + ' its fair share. Splitting that range only helps until the next new shows arrive at the top.', 'bad');
    else if (lv.skew) say('Hashing the show id mixes old and new shows across all partitions, so the busy newcomers are spread out. Peak load is ' + px + ' the fair share.', 'ok');
    else say(hashed ? 'Hashing the ' + who + ' id spreads the ' + who + 's evenly. Peak load is ' + px + ' the fair share.' : 'The ' + who + ' ids are cut into ' + n + ' equal ranges and every ' + who + ' writes at the same rate. Peak load is ' + px + ' the fair share.', 'ok');
    if (cfg.salt === 'hot' && (!lv.hot || byTime)) say(lv.hot ? 'Prefixing the Lanterns page changed nothing, because the partition is chosen by time.' : 'Nothing was split. This workload has no single hot key.', '');

    m.scanWaste = false;
    if (cfg.salt === 'all') { m.scanParts = Math.min(16, n); say('The same prefixes cut every ' + who + ' into 16 pieces. Reading one ' + who + ' now means 16 lookups on up to ' + m.scanParts + ' partitions, merged by time.', 'bad'); }
    else if (byTime && hashed) { m.scanParts = n; say('One ' + who + '\u2019s rows are scattered by the hash of their timestamps. Reading them asks all ' + n + ' partitions.', 'bad'); }
    else if (byTime) { m.scanParts = 1; m.scanWaste = true; say('Reading one ' + who + '\u2019s rows hits one time range, but that range holds every ' + who + '\u2019s rows for the period. It reads them all and throws nearly all away.', 'bad'); }
    else { m.scanParts = 1; say('All rows of one ' + who + ' share a partition and are sorted by time, so the main read is one partition and one sequential scan.', 'ok'); }
    m.runParts = cfg.salt === 'all' ? n : byTime ? (hashed ? n : 1) : hashed ? n : 2;
    if (who === 'scanner' && !byTime && cfg.salt !== 'all') say(hashed ? 'Neighboring scanner ids hash to unrelated partitions, so reading one venue asks all ' + n + '.' : 'Neighboring scanner ids sit in the same range, so one venue is read from 1 or 2 partitions.', hashed ? 'warn' : 'ok');

    const nEnd = lv.grow[1];
    m.idxParts = cfg.index === 'local' ? nEnd : 1; m.idxLag = cfg.index === 'local' ? 0 : lv.lag;
    m.idxStall = Math.round((1 - Math.pow(0.995, m.idxParts)) * 1000) / 10; m.idxP99 = m.idxStall > 1 ? 65 : 5;
    if (cfg.index === 'local') say('Local indexes: each write updates the index inside its own partition, so the index is never behind. ' + lv.query + ' asks all ' + nEnd + ' partitions, and ' + m.idxStall + '% of those queries wait on a stalled one, so p99 is 65 ms.', lv.fast ? 'bad' : 'ok');
    else say('Global index: ' + lv.query.toLowerCase() + ' asks 1 partition, p99 5 ms. Every write also updates an index partition on another node, asynchronously, and the index runs about ' + lv.lag + ' s behind.', lv.fresh === 'must' ? 'bad' : lv.fresh ? 'warn' : 'ok');

    let scheme = cfg.move, moved = 0, least = 0;
    if (!hashed && scheme !== 'fixed') { say((scheme === 'mod' ? 'hash mod N places' : 'A hash ring places') + ' keys by hash. These partitions are key ranges, so the model moved whole ranges between nodes instead.', ''); scheme = 'fixed'; }
    for (let N = lv.grow[0]; N < lv.grow[1]; N++) { least += 1 / (N + 1); moved += scheme === 'mod' ? N / (N + 1) : 1 / (N + 1); }
    m.moved = Math.round(moved * 100); m.least = Math.round(least * 100);
    const steps = lv.grow[1] - lv.grow[0];
    if (scheme === 'mod') say('hash mod N: ' + (steps > 1 ? 'each of the ' + steps + ' added nodes' : 'the added node') + ' changed almost every remainder. Data equal to ' + m.moved + '% of the dataset was copied between nodes. The least possible was ' + m.least + '%.', 'bad');
    else say((steps > 1 ? 'Each new node' : 'The new node') + ' took only its fair share of ' + (scheme === 'ring' ? 'ring slices' : 'whole partitions') + '. ' + m.moved + '% of the dataset moved, which is the least possible.', 'ok');
    return { m, loads, story };
  }
  function stars(lv, m) {
    let hard = 0, soft = 0;
    lv.reqs.forEach(q => { if (!q[1](m)) q[2] ? hard++ : soft++; });
    return hard ? 0 : Math.max(1, 3 - soft);
  }
  function simBoss(stage, lab) {
    const IDLE = '<p class="note">Choose a design, then run the week.</p>';
    let lvId = 'sensors', playing = false, runId = 0, res = null, now = 0;
    const head = lab.controls();
    head.choice('', Object.keys(LEVELS).map(k => ({ value: k, label: LEVELS[k].title })), lvId, v => { lvId = v; runId++; playing = false; res = null; log.clear(); paintBrief(); out.body.innerHTML = IDLE; });
    const brief = lab.panel('The workload', '');
    function paintBrief() { const lv = LEVELS[lvId]; brief.body.innerHTML = '<p style="margin:0 0 8px">' + lv.brief + '</p><ul class="reqs">' + lv.reqs.map(q => '<li>' + q[0] + (q[2] ? ' <small>must have</small>' : '') + '</li>').join('') + '</ul>'; }
    const form = lab.el('div', { class: 'grid2' }); stage.append(form);
    const field = (label, opts, value) => { const f = lab.el('div', { class: 'field' }, lab.el('span', { text: label })); form.append(f); return lab.controls(f).choice('', opts, value); };
    const cKey = field('Partition by', [{ value: 'range-time', label: 'Time, sorted ranges' }, { value: 'hash-time', label: 'Time, hashed' }, { value: 'range-owner', label: 'Owner, sorted ranges' }, { value: 'hash-owner', label: 'Owner, hashed' }], 'range-time');
    const cSalt = field('Random prefix (16 values) on', [{ value: 'none', label: 'No keys' }, { value: 'hot', label: 'Hot keys only' }, { value: 'all', label: 'Every key' }], 'none');
    const cIndex = field('Secondary index', [{ value: 'local', label: 'Local' }, { value: 'global', label: 'Global' }], 'local');
    const cMove = field('When nodes are added', [{ value: 'mod', label: 'hash mod N' }, { value: 'fixed', label: 'Fixed partitions' }, { value: 'ring', label: 'Hash ring' }], 'mod');
    lab.canvas({
      height: 150, label: 'Write load per partition',
      draw(ctx, w, h, t) {
        now = t;
        const th = lab.theme(), n = LEVELS[lvId].n, x0 = 14, x1 = w - 14, base = h - 22, top = 34, bw = (x1 - x0) / n;
        const peak = res ? res.m.peak : 0, maxMul = Math.max(2.6, peak * 1.06), yOf = mul => base - (base - top) * Math.min(mul, maxMul) / maxMul, k = res ? Lab.ease(Math.min(1, (now - res.t0) / 0.7)) : 0;
        D.arrow(ctx, x0, 14, x0 + 18, 14, { head: false, dash: [4, 3], color: 'muted' }); D.text(ctx, 'fair share', x0 + 24, 14, { align: 'left', size: 10.5, color: 'muted' });
        D.arrow(ctx, x0 + 100, 14, x0 + 118, 14, { head: false, dash: [4, 3], color: 'bad' }); D.text(ctx, 'limit 2\u00d7', x0 + 124, 14, { align: 'left', size: 10.5, color: 'muted' });
        if (res) D.text(ctx, 'peak ' + peak + '\u00d7', x1, 14, { align: 'right', size: 11, weight: 600, color: peak > 2 ? 'bad' : 'ok' });
        for (let i = 0; i < n; i++) {
          const mul = res ? res.loads[i] * n * k : 0, x = x0 + i * bw + 3, y = yOf(mul);
          if (mul > 0.005) { D.rrect(ctx, x, y, bw - 6, base - y, 3); ctx.fillStyle = mul > 2 ? th.bad : th.accent2; ctx.fill(); }
          D.text(ctx, (bw < 30 ? '' : 'P') + (i + 1), x + (bw - 6) / 2, base + 12, { size: 10.5, color: 'muted' });
        }
        D.arrow(ctx, x0, base, x1, base, { head: false, color: 'line' });
        D.arrow(ctx, x0, yOf(1), x1, yOf(1), { head: false, dash: [4, 3], color: 'muted', width: 1 });
        D.arrow(ctx, x0, yOf(2), x1, yOf(2), { head: false, dash: [4, 3], color: 'bad', width: 1 });
        if (!res) D.text(ctx, 'write load per partition appears here', w / 2, (yOf(1) + yOf(2)) / 2, { size: 10.5, color: 'muted' });
      }
    });
    const run = lab.controls();
    run.button('Run the week', () => {
      if (playing) return;
      playing = true; log.clear(); const my = ++runId, id = lvId, lv = LEVELS[id];
      const r = shard({ key: cKey.value, salt: cSalt.value, index: cIndex.value, move: cMove.value }, lv);
      res = { m: r.m, loads: r.loads, t0: now }; out.body.innerHTML = '<p class="note">Running\u2026</p>';
      r.story.forEach((ev, i) => lab.after(0.3 + i * 0.6, () => { if (my === runId) log.add(ev.text, ev.tone); }));
      lab.after(0.5 + r.story.length * 0.6, () => {
        if (my !== runId) return;
        playing = false; const m = r.m, got = stars(lv, m);
        const rowsHtml = lv.reqs.map(q => '<li class="' + (q[1](m) ? 'pass' : 'fail') + '">' + q[0] + (q[2] ? ' <small>must have</small>' : '') + '</li>').join('');
        out.body.innerHTML = '<ul class="reqs">' + rowsHtml + '</ul><p class="note" style="margin-top:10px">Peak write load <b>' + m.peak + '\u00d7</b> fair share \u00b7 main read <b>' + plural(m.scanParts, 'partition') + '</b> \u00b7 index query <b>' + plural(m.idxParts, 'partition') + '</b>, p99 <b>' + m.idxP99 + ' ms</b>, <b>' + m.idxLag + ' s</b> behind \u00b7 data moved <b>' + m.moved + '%</b> of the dataset</p>'
          + '<p style="margin:10px 0 0"><b>' + (got === 3 ? 'Every requirement met. Three stars.' : got ? 'The must-haves hold. ' + got + (got > 1 ? ' stars.' : ' star.') + ' The report above names the choice behind each miss.' : 'A must-have failed. The report above names the choice that caused it. Change that one and run again.') + '</b></p>';
        lab.score(got, '', id);
      });
    }, 'primary');
    const log = lab.log({ max: 12 });
    const out = lab.panel('Capacity report', IDLE);
    paintBrief();
  }
  Lab._ch06shard = shard; Lab._ch06levels = LEVELS; Lab._ch06stars = stars;

  Lab.chapter({
    id: 'ch06',
    stations: [
      {
        id: 'why', title: 'Too big for one machine',
        body: `<p>Replication copies the same orders to every node, so each node still stores all of them and applies every write. <span class="term">Partitioning</span>, also called <span class="term">sharding</span>, cuts the data into pieces that live on different nodes. Ten nodes then hold about ten times the data.</p>`,
        more: `<p>Every record lives in exactly one partition. The two ideas stack: each partition is replicated on its own, with a leader and followers as in the last chapter. A node usually leads some partitions and follows others.</p>
<p>The price: a query that needs rows from several partitions visits several nodes, something has to know which partition holds which key, and data has to move when nodes come and go.</p>
<p>Below, 600 GB of Stagelark orders is split into six partitions of 100 GB. One node's disk holds 500 GB.</p>`,
        tasks: [
          { id: 'fit', text: 'Make the orders fit with one copy of each partition', cue: 'Nodes',
            predict: { q: 'Stagelark has 600 GB of orders in six equal partitions. One disk holds 500 GB. With one copy of each partition, how many nodes make it fit?', options: ['Six, one per partition', 'Two', 'Three'], answer: 1, why: 'Six partitions of 100 GB split three and three. Each node stores 300 GB, well under its 500 GB disk.' },
            hint: 'Leave <b>Copies of each partition</b> on 1 and drag <b>Nodes</b> to 2 or more.' },
          { id: 'lose', text: 'Crash a node while each partition has one copy', cue: ['Nodes', 'canvas'],
            predict: { q: 'Six partitions of orders sit on three nodes, one copy of each. One node crashes. What can fans still reach?', options: ['Everything. The other two nodes cover for it.', 'Nothing. The whole store is down.', 'Four partitions. The two on the crashed node are dark.'], answer: 2, why: 'With one copy, a partition lives on exactly one node. When that node dies its keys are unreachable. The other partitions carry on.' },
            hint: 'Keep copies on <b>1</b>, drag <b>Nodes</b> to 3, then click any node in the picture.' },
          { id: 'survive', text: 'Keep all six partitions reachable through a crash', cue: ['Copies of each partition', 'Nodes', 'canvas'],
            predict: { q: 'Six partitions, two copies of each on different nodes, three nodes in all. One node crashes. How many partitions stay reachable?', options: ['All six', 'Four', 'Three'], answer: 0, why: 'Each partition has a second copy on another node, and a follower there takes over as leader. The cost: 1,200 GB of disk for 600 GB of orders.' },
            hint: 'Press <b>Restart crashed nodes</b>, set <b>Copies of each partition</b> to 2, drag <b>Nodes</b> to 3, then click one node.' }
        ],
        takeaway: 'Partitioning spreads the load. Replication survives the failure. A real cluster does both, one partition at a time.',
        sim: simWhy
      },
      {
        id: 'range', title: 'Slicing by key range',
        body: `<p><span class="term">Key-range partitioning</span> sorts records by key and cuts the sorted order into slices, like the volumes of an encyclopedia. Neighboring keys stay together, so a <span class="term">range scan</span> (every key from here to there) is cheap. The weakness is any key that only grows.</p>`,
        more: `<p>Boundaries need not be evenly spaced. A partition that grows too large can be split in two at its middle key, so the slices follow the data.</p>
<p>An order time is the usual key that only grows. Every new order carries the newest time of all.</p>
<p>Each dot is one stored key. The number after the plus sign says how many of the last 20 writes a partition took.</p>`,
        tasks: [
          { id: 'names', text: 'Write 40 username keys and compare the four slices', cue: 'Write 20 keys',
            predict: { q: 'Fan usernames are stored in four alphabet slices of about equal width: a to f, g to m, n to s, t to z. Forty fans sign up. How do the writes spread?', options: ['Unevenly. Popular first letters fill some slices faster.', 'Evenly, about ten per slice', 'All into the first slice'], answer: 0, why: 'Equal slices of the alphabet are not equal slices of the data. Far more names start with j, m or s than with x or z.' },
            hint: 'Leave the key on <b>Username</b> and press <b>Write 20 keys</b> twice. Let the first batch land before the second.' },
          { id: 'hot', text: 'Write 20 keys that are order times', cue: ['Order time', 'Write 20 keys'],
            predict: { q: 'Orders are keyed by the time they were placed. Four partitions own six hours of the day each. It is 13:00 and twenty orders arrive. Where do they land?', options: ['Spread across all four partitions', 'Split between the two afternoon partitions', 'All in the one partition that holds 13:00'], answer: 2, why: 'An order time only grows. Every new order carries the newest time, so the partition that holds "now" takes every write.' },
            hint: 'Pick <b>Order time</b>, then press <b>Write 20 keys</b>.' },
          { id: 'scan', text: 'Run a range scan and count the partitions it reads', cue: 'Range scan',
            predict: { q: 'Keys are stored sorted, in four key ranges. You ask for a short run of neighboring keys, such as the last five minutes of orders. How many partitions are read?', options: ['All four, then the answers are merged', 'One, or two neighbors if the run crosses a boundary'], answer: 1, why: 'Sorted keys that are close in value are close on disk. The scan goes to the range that covers them and reads straight through.' },
            hint: 'Press <b>Write 20 keys</b> if the store is empty, then press <b>Range scan</b>.' },
          { id: 'split', text: 'Split the hot partition, then write 20 more order times', cue: ['Split the fullest partition', 'Write 20 keys'],
            predict: { q: 'One partition takes every order because it holds "now". You split it in two at its middle key, then twenty more orders arrive. Where do they go?', options: ['All to the newer half', 'About half to each new partition', 'Spread across every partition again'], answer: 0, why: 'A split divides the keys already stored. New order times are all later than the cut, so the newer half is the hot one again.' },
            hint: 'On <b>Order time</b>, press <b>Write 20 keys</b>, then <b>Split the fullest partition</b>, then <b>Write 20 keys</b> again.' }
        ],
        takeaway: 'Key ranges keep neighbors together. That makes range scans cheap, and it makes ever-growing keys pile onto one partition.',
        sim: simRange
      },
      {
        id: 'hash', title: 'Scattering by hash',
        body: `<p>To stop the pile-up, ignore the key's own order. A <span class="term">hash function</span> turns any key into a number that looks random but is always the same for the same key, and that number picks the partition. Load evens out. What you give up is order.</p>`,
        more: `<p>A <span class="term">compound key</span> wins some order back. Hash only the first part to choose the partition, then keep rows sorted by the second part inside it. With the key (show, order time), all orders for one show live in one partition, in time order.</p>
<p>Each partition owns a quarter of the hash values. The two hex digits shown for each write are the top of its hash.</p>`,
        tasks: [
          { id: 'even', text: 'Write 40 order-time keys and compare the four partitions', cue: 'Write 20 keys',
            predict: { q: 'Order times are hashed, and the hash picks one of four partitions. Forty orders arrive one after another. How do they spread?', options: ['Over all four, give or take a few', 'All on one partition, as with sorted ranges', 'In order: the first ten on P1, the next ten on P2'], answer: 0, why: 'A hash turns neighboring keys into unrelated numbers. Two orders a second apart land on different partitions, so no partition holds "now".' },
            hint: 'Leave the key on <b>Order time</b> and press <b>Write 20 keys</b> twice. Let the first batch land before the second.' },
          { id: 'scatter', text: 'Run a range scan on hashed keys', cue: ['Write 20 keys', 'Range scan'],
            predict: { q: 'Order times are hashed across four partitions. A promoter asks for the last five minutes of orders. What does the database have to do?', options: ['Read the one partition that holds recent times', 'Refuse. Hashed keys cannot be scanned.', 'Ask all four partitions and merge the answers'], answer: 2, why: 'The hash threw the order away. Any partition may hold a matching key, so each one is asked and the rows are sorted again afterwards.' },
            hint: 'With <b>Username</b> or <b>Order time</b> selected, press <b>Write 20 keys</b>, then <b>Range scan</b>.' },
          { id: 'pair', text: 'Scan one show\u2019s recent orders with a (show, time) key', cue: ['(show, time)', 'Write 20 keys', 'Range scan'],
            predict: { q: 'Orders get the key (show, order time). Only the show id is hashed, and rows are sorted by time inside the partition. You scan one show\u2019s last ten minutes. How many of four partitions are read?', options: ['All four, as with any hashed key', 'One', 'Two: one for the show, one for the time'], answer: 1, why: 'The hash of the show id names one partition. That show\u2019s orders sit there in time order, so the scan is one short sequential read.' },
            hint: 'Pick <b>(show, time)</b>, press <b>Write 20 keys</b>, then <b>Range scan</b>.' }
        ],
        check: { q: 'Orders are keyed by (show, order time) and only the show id is hashed. Which question still has to ask every partition?', options: ['Orders for show s07 in the last hour', 'Every order placed in the last hour, for any show', 'The newest order for show s07'], answer: 1, why: 'Only the show id chooses the partition. A question that names no show gives the hash nothing to work with, so every partition is asked.' },
        takeaway: 'Hashing buys even load and sells key order. A compound key keeps order where you need it most: inside one owner.',
        sim: simHash
      },
      {
        id: 'hot', title: 'One key everybody wants',
        body: `<p>Uneven load is called <span class="term">skew</span>, and a partition that takes far more than its share is a <span class="term">hot spot</span>. Hashing spreads different keys apart. It does nothing for a single key that everybody wants, such as the show id of a stadium on-sale.</p>`,
        more: `<p>Here orders are keyed by show id. The Lanterns stadium date, <code>show-733</code>, goes on sale and takes most of the writes.</p>
<p>The database cannot fix this alone. The application splits the key by adding a random two-digit suffix, so <code>show-733</code> becomes sixteen keys from <code>show-733#00</code> to <code>show-733#15</code>.</p>
<p>Every reader and writer has to know which keys were split, so the application keeps that list too.</p>`,
        tasks: [
          { id: 'overload', text: 'Send 100 writes with the hot show stored as one key', cue: 'Send 100 writes',
            predict: { q: 'Orders are hashed by show id across four partitions, and each partition can absorb 40 of every 100 writes. The Lanterns show takes 60 of them. What happens?', options: ['One partition gets about 70 writes and overflows', 'The hash spreads them, about 25 per partition', 'Two partitions share the Lanterns orders'], answer: 0, why: 'Same key, same hash, same partition. All 60 Lanterns orders land together, on top of that partition\u2019s share of the other 40.' },
            hint: 'Leave <b>Traffic on the hot key</b> at 50% or more and <b>Hot key stored as</b> on <b>1 key</b>. Press <b>Send 100 writes</b>.' },
          { id: 'spread', text: 'Split the hot show into 16 sub-keys and send 100 writes', cue: ['16 sub-keys', 'Send 100 writes'],
            predict: { q: 'The Lanterns show id now gets a random suffix from 00 to 15 on every write, making 16 sub-keys. The same 100 writes arrive, 60 for Lanterns. How loaded is the busiest partition?', options: ['Still about 70. It is the same show.', 'Under 40. The sub-keys hash to different partitions.', 'Lower than before, but still over 40'], answer: 1, why: 'Each suffix makes a different key with a different hash. Sixteen sub-keys land on all four partitions, so the Lanterns orders spread out.' },
            hint: 'Pick <b>16 sub-keys</b>, then press <b>Send 100 writes</b>.' },
          { id: 'read16', text: 'Read the sold count of a show split 16 ways', cue: ['16 sub-keys', 'Read the sold count'],
            predict: { q: 'The Lanterns show is stored as 16 sub-keys on four partitions. A promoter asks how many tickets it has sold. How many lookups does that take?', options: ['1, the same as before', '4, one per partition', '16, one per sub-key'], answer: 2, why: 'The count is now sixteen partial counts. The reader fetches every sub-key and adds them up. The cost moved from writes to reads.' },
            hint: 'Pick <b>16 sub-keys</b>, then press <b>Read the sold count</b>.' }
        ],
        check: { q: 'Stagelark has 9,000 shows on sale. Twelve are stadium dates that swamp their partitions. Which show ids should get the random suffix?', options: ['All 9,000, to be safe', 'Only the twelve hot ones', 'None. Add more partitions instead.'], answer: 1, why: 'A split key costs 16 lookups on every read. Pay that only where one key overloads a partition. More partitions cannot help, because one key still has one home.' },
        takeaway: 'A hash spreads different keys. It cannot spread one key. Splitting a hot key moves the cost from writes to reads.',
        sim: simHot
      },
      {
        id: 'rebalance', title: 'Adding a node without moving everything',
        body: `<p>Clusters change. Nodes are added for capacity and removed when they fail. <span class="term">Rebalancing</span> moves data so each node carries a fair share again. Moving data is slow, so move as little as possible: a new fourth node needs a quarter of the data and nothing more.</p>`,
        more: `<div class="vs"><div><h4>hash mod N</h4><ul><li class="good">One line of code.</li><li class="bad">Change N and almost every remainder changes.</li></ul></div>
<div><h4>Fixed partitions</h4><ul><li class="good">Create many more partitions than nodes, once. A new node takes whole partitions. A key never changes partition.</li><li class="bad">The count is chosen up front. Too few caps growth, too many adds overhead.</li></ul></div>
<div><h4>Ring, virtual nodes</h4><ul><li class="good">Each node owns several posts on a ring of hash values, and a key belongs to the next post along.</li><li class="bad">With few posts per node the shares are uneven.</li></ul></div></div>
<p>A fourth way, <span class="term">dynamic splitting</span>, is what you did by hand in station 2: split a partition when it grows too big, so the count follows the data.</p>`,
        tasks: [
          { id: 'mod', text: 'Add a fourth node under hash mod N', cue: 'Add a node',
            predict: { q: 'Three nodes place each key on node number hash mod 3. A fourth node joins, so the rule becomes hash mod 4. About what share of the keys has to move?', options: ['A quarter, the new node\u2019s fair share', 'About half', 'About three quarters'], answer: 2, why: 'A key stays only if its hash gives the same remainder for 3 and for 4. That holds for 3 hashes in every 12, so the rest move.' },
            hint: 'Leave the scheme on <b>hash mod N</b> and press <b>Add a node</b>. The keys that moved stand tall.' },
          { id: 'fixed', text: 'Add a node with fixed partitions', cue: ['Fixed partitions', 'Add a node'],
            predict: { q: 'The hash range is cut into 24 fixed partitions shared by three nodes. A fourth node joins and takes six whole partitions. Which keys move?', options: ['Only the keys inside those six partitions', 'About three quarters, as with hash mod N', 'None. Only new keys go to the new node.'], answer: 0, why: 'A key never changes partition. Only the table from partition to node changes, so the six partitions that changed hands are the only data copied.' },
            hint: 'Pick <b>Fixed partitions</b>, then press <b>Add a node</b>.' },
          { id: 'ring', text: 'Add a node on the ring with virtual nodes', cue: ['Ring + vnodes', 'Add a node'],
            predict: { q: 'Three nodes each own 8 posts on a ring of hash values. A key belongs to the next post along. A fourth node plants its own 8 posts. Where do its keys come from?', options: ['All from one unlucky neighbor', 'Small slices from several nodes', 'Every node reshuffles all of its keys'], answer: 1, why: 'Each new post takes only the keys just before it, from whichever node owned that slice. Eight scattered posts take a little from everyone.' },
            hint: 'Pick <b>Ring + vnodes</b>, then press <b>Add a node</b>.' },
          { id: 'v1', text: 'Give each ring node a single post', cue: ['Ring + vnodes', 'Virtual nodes per node'],
            predict: { q: 'Three nodes share a hash ring, with one post each. Each post lands wherever its hash falls. How are the keys shared out?', options: ['Unevenly. Three random posts cut unequal arcs.', 'Evenly, because hashes are uniform', 'One node gets every key'], answer: 0, why: 'Three random points cut a ring into three unequal arcs. Many posts per node average the luck out, which is why virtual nodes exist.' },
            hint: 'Pick <b>Ring + vnodes</b>, drag <b>Virtual nodes per node</b> down to 1, and read the <b>Keys per node</b> tile.' }
        ],
        check: { q: 'A store was created with 24 fixed partitions, one copy of each. It now runs on 24 nodes, and you add six more. What do the new nodes get?', options: ['A fifth of the keys. Partitions split to fill them.', 'Nothing. There is no whole partition left to give them.', 'Everything is reshuffled, as with hash mod N'], answer: 1, why: 'A fixed partition moves whole and is never cut. With one partition per node already, the count chosen on day one has become the ceiling.' },
        takeaway: 'Never tie a key\u2019s home directly to the node count. Put a layer in between, partitions or ring posts, and move only that.',
        sim: simRebalance
      },
      {
        id: 'secondary', title: 'Finding rows by something other than the key',
        body: `<p>Partitioning by show id answers "fetch show 41" in one hop. It cannot answer "all folk shows", because genre is not the key. That takes a <span class="term">secondary index</span>: a lookup from an attribute value to the rows that have it. With partitions there are two places to keep it.</p>`,
        more: `<div class="vs"><div><h4>Local index</h4><ul><li class="good">Each partition indexes only its own rows. A write touches one partition and the index is never behind.</li><li class="bad">A query must ask every partition and wait for the slowest. This is <span class="term">scatter and gather</span>.</li></ul></div>
<div><h4>Global index</h4><ul><li class="good">One index covers all rows and is itself partitioned by term. A query for one value asks one partition.</li><li class="bad">A write touches the row's partition and an index partition elsewhere. That second update is usually asynchronous, so the index lags.</li></ul></div></div>
<p>Below, shows sit in four partitions by show id. In global mode, genres from a to f are indexed on I1 and the rest on I2. The index returns ids. Fetching the full rows is a further lookup by key.</p>`,
        tasks: [
          { id: 'scatter', text: 'Find folk shows using local indexes', cue: 'Find folk shows',
            predict: { q: 'Shows are stored in four partitions by show id. Each partition keeps a genre index of its own shows only. You ask for every folk show. How many partitions are asked?', options: ['One. The index knows where folk shows are.', 'All four. A folk show can be on any of them.', 'Two'], answer: 1, why: 'No partition knows what the others hold. The query goes to all of them and is only complete when the slowest one has answered.' },
            hint: 'Leave <b>Index</b> on <b>Local, one per partition</b> and press <b>Find folk shows</b>.' },
          { id: 'localw', text: 'Add a folk show with local indexes', cue: 'Add a folk show',
            predict: { q: 'Four partitions, each with a local genre index of its own rows. A promoter adds one folk show. How many partitions does that write touch?', options: ['One. The row and its index entry sit together.', 'Two: the row first, then a separate index', 'All four, so every index stays current'], answer: 0, why: 'The index entry lives in the same partition as the row and is written in the same step. Writes stay cheap and the index is never behind.' },
            hint: 'Still on <b>Local, one per partition</b>, press <b>Add a folk show</b> and read the <b>Last write touched</b> tile.' },
          { id: 'one', text: 'Run the same search on the global index', cue: ['Global, split by term', 'Find folk shows'],
            predict: { q: 'One global genre index now covers all four data partitions, and is itself split by term. You look up the ids of every folk show. How many partitions are asked?', options: ['Four, as before', 'Five: the index and all four data partitions', 'One index partition'], answer: 2, why: 'Every entry for "folk" sits in one index partition, whichever data partition holds the row. One request, and no waiting on the slowest of four.' },
            hint: 'Pick <b>Global, split by term</b>, then press <b>Find folk shows</b>.' },
          { id: 'stale', text: 'Catch the global index missing a show you just added', cue: ['Global, split by term', 'Add a folk show', 'Find folk shows'],
            predict: { q: 'A global index is updated asynchronously. A promoter adds a folk show and searches for folk shows one second later. What comes back?', options: ['Every folk show, the new one included', 'Every folk show except the new one', 'An error until the index catches up'], answer: 1, why: 'The row is saved on its data partition at once. Its index entry travels to another node and lands seconds later, so the search reads an old index.' },
            hint: 'On <b>Global, split by term</b>, press <b>Add a folk show</b>, then <b>Find folk shows</b> within three seconds. Too slow? Do both again.' }
        ],
        check: { q: 'A shows table has 50 partitions with local indexes. Each partition answers in 10 ms 99% of the time and in 200 ms otherwise. About how often does a search by genre take 200 ms?', options: ['About 1% of the time', 'About 40% of the time', 'Almost never. The fast partitions make up for the slow one.'], answer: 1, why: 'The query waits for all 50. The chance that every one is fast is 0.99 to the power 50, about 60%. The other 40% of queries wait on at least one slow partition.' },
        takeaway: 'Local indexes keep writes cheap and make reads fan out. A global index keeps reads cheap and makes writes fan out, usually with a delay.',
        sim: simSecondary
      },
      {
        id: 'routing', title: 'Who knows where the key lives?',
        body: `<p>A client wants one order. Some partition holds it, and that partition sits on some node today. The table from partition to node is the <span class="term">partition map</span>, and it changes at every rebalance. Somebody has to hold a copy, and any copy can be out of date.</p>`,
        more: `<ul><li><b>The client.</b> It keeps the map and goes straight to the right node. Every client needs the logic and a fresh map.</li>
<li><b>A routing tier.</b> Clients send everything to a router that holds the map and forwards. Clients stay simple.</li>
<li><b>Any node.</b> The client asks whichever node it likes. A node that does not hold the key forwards to the one that does.</li></ul>
<p>The safety rule sits on the node: it must refuse a request for a partition it no longer owns and say where the partition went. The sender then refreshes its map and retries.</p>
<p>Better still is being told. The cluster keeps the authoritative map in a coordination service, and whoever routes subscribes to changes.</p>`,
        tasks: [
          { id: 'direct', text: 'Reach the data in one hop with the client map', cue: 'Send a request',
            predict: { q: 'The app holds an up-to-date copy of the partition map and wants one order. How does the request travel?', options: ['Straight to the node that holds it: one hop', 'To any node, which forwards it: two hops', 'Through the coordination service first: three hops'], answer: 0, why: 'The map says which node holds the partition, so the app goes there directly. The price is routing logic and a map inside every client.' },
            hint: 'Leave it on <b>Client has the map</b> and press <b>Send a request</b>.' },
          { id: 'stale', text: 'Move a partition, then send a request with the old map', cue: ['Move a partition', 'Send a request'],
            predict: { q: 'A partition has just moved from one node to another. The app\u2019s map still names the old node, and it asks for an order in that partition. What happens?', options: ['The old node serves it from a leftover copy', 'The old node refuses and names the new one. The app retries.', 'The request is lost and the fan sees an error'], answer: 1, why: 'A node must refuse partitions it no longer owns. The refusal says where the data went, so an old map costs one extra hop and never a wrong answer.' },
            hint: 'Press <b>Move a partition</b>, then <b>Send a request</b>. Leave the push switch off.' },
          { id: 'tier', text: 'Send a request through the routing tier', cue: ['Routing tier', 'Send a request'],
            predict: { q: 'A router sits between the app and the nodes and holds the partition map. The app knows nothing about partitions. How many hops until a request reaches the data?', options: ['One', 'Three', 'Two: app to router, then router to node'], answer: 2, why: 'Every request pays the extra hop through the router. In return the app needs no map and no routing logic.' },
            hint: 'Pick <b>Routing tier</b>, then press <b>Send a request</b>.' },
          { id: 'push', text: 'Move a partition with push on, then send a request', cue: ['Push map changes to whoever routes', 'Move a partition', 'Send a request'],
            predict: { q: 'Whoever routes requests now subscribes to map changes from the coordination service. A partition moves, and the very next request is for an order in it. What happens?', options: ['It goes straight to the new node', 'A wrong first hop, then a retry', 'It waits until every node confirms the move'], answer: 0, why: 'The new map arrived before the request did. Nodes still refuse what they do not own, as the safety net for a push that comes late.' },
            hint: 'Tick <b>Push map changes to whoever routes</b>, press <b>Move a partition</b>, then <b>Send a request</b>. Works with the client map or the routing tier.' }
        ],
        takeaway: 'Routing is a cached lookup. Plan for the cache being wrong: nodes refuse what they do not own, and senders refresh and retry.',
        sim: simRouting
      },
      {
        id: 'boss', kind: 'challenge', title: 'Shard the store',
        body: `<p>Three Stagelark workloads, one cluster design each. Choose what decides a row's partition, which keys get a random prefix, where the secondary index lives, and how data follows the nodes when the cluster grows. Then run the week. No single design wins all three.</p>`,
        more: `<p><b>Owner</b> means the scanner, artist or show a row belongs to. With an owner key, all rows of one owner share a partition and are sorted by time inside it.</p>
<p>In this model a partition answers in 5 ms, and 1 request in 200 stalls for 60 ms.</p>
<p>A failed <b>must have</b> costs every star. Each other miss costs one. The report names the choice behind each number, so change one thing and run it again.</p>`,
        levels: [{ id: 'sensors', title: 'Scanner telemetry' }, { id: 'social', title: 'One very loud artist' }, { id: 'launch', title: 'Tour season' }],
        sim: simBoss
      }
    ]
  });
})();
