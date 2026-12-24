/* Chapter 2: Shapes of data. One ticket seller, stored as tables, as documents and as a graph. */
(function () {
  'use strict';
  const D = Lab.draw;
  const num = n => Number(n).toLocaleString('en-US');
  /* translucent box behind whatever is selected */
  function glow(ctx, th, x, y, w, h, tone) {
    ctx.save(); D.rrect(ctx, x, y, w, h, 4); ctx.globalAlpha = 0.18; ctx.fillStyle = th[tone || 'accent']; ctx.fill();
    ctx.globalAlpha = 1; ctx.lineWidth = 1.5; ctx.strokeStyle = th[tone || 'accent']; ctx.stroke(); ctx.restore();
  }

  /* ---------- station 1: one fan, three shapes (2D) ---------- */
  function simShapes(stage, lab) {
    const TABLES = [
      { name: 'fans', cols: ['id', 'name', 'venue_id'], fr: [0.16, 0.5, 0.34], rows: [['17', 'Ines Vale', '3']], f: { '0:1': 'name', '0:2': 'hut' } },
      { name: 'venues', cols: ['id', 'name'], fr: [0.2, 0.8], rows: [['3', 'Cedar Hall']], f: { '0:0': 'hut', '0:1': 'hut' } },
      { name: 'orders', cols: ['fan_id', 'show', 'year'], fr: [0.34, 0.44, 0.22], rows: [['17', 'Harbor Nights', '2023'], ['17', 'Winter Ball', '2024']], f: { '0:0': 'trip', '0:1': 'trip', '0:2': 'trip' } },
      { name: 'follows', cols: ['fan_id', 'artist'], fr: [0.4, 0.6], rows: [['17', 'Lanterns'], ['17', 'Odd Kin']], f: { '1:0': 'gear', '1:1': 'gear' } }
    ];
    const DOC = [['{'], [' "id": 17,'], [' "name": "Ines Vale",', 'name'], [' "home_venue": "Cedar Hall",', 'hut'], [' "orders": ['], ['  {"show": "Harbor Nights", "year": 2023},', 'trip'], ['  {"show": "Winter Ball", "year": 2024}'], [' ],'], [' "follows": ["Lanterns", "Odd Kin"]', 'gear'], ['}']];
    const GV = [
      { id: 'm', label: 'Ines Vale', kind: 'fan', fx: 0.5, fy: 0.54, fact: 'name' }, { id: 'h', label: 'Cedar Hall', kind: 'venue', fx: 0.5, fy: 0.1, fact: 'hut' },
      { id: 't1', label: 'Harbor Nights', kind: 'show', fx: 0.19, fy: 0.34, fact: 'trip' }, { id: 't2', label: 'Winter Ball', kind: 'show', fx: 0.81, fy: 0.34 },
      { id: 'g1', label: 'Lanterns', kind: 'artist', fx: 0.22, fy: 0.86 }, { id: 'g2', label: 'Odd Kin', kind: 'artist', fx: 0.78, fy: 0.86, fact: 'gear' }
    ];
    const GE = [['h', 'HOME_VENUE', 'hut', 0.62], ['t1', 'BOUGHT 2023', 'trip', 0.42], ['t2', 'BOUGHT 2024', null, 0.42], ['g1', 'FOLLOWS', null, 0.5], ['g2', 'FOLLOWS', 'gear', 0.5]];
    const NOTE = {
      tables: { name: 'One cell in her <b>fans</b> row.', hut: 'Split in two. Her <b>fans</b> row holds <code>venue_id = 3</code>. The words "Cedar Hall" are stored once, in <b>venues</b>. Reading the fact means joining the two rows.', trip: 'One row in <b>orders</b>, tied back to Ines by <code>fan_id = 17</code>. Her own row does not mention it.', gear: 'One row in <b>follows</b>, found through <code>fan_id = 17</code>.' },
      doc: { name: 'One field at the top of her document.', hut: 'A field holding the venue\u2019s name as text. Every fan with that home venue carries the same words in their own document.', trip: 'One item in the <code>orders</code> list, nested inside her document. It has no ID of its own and cannot be fetched without her.', gear: 'One string in the <code>follows</code> list.' },
      graph: { name: 'A property stored on the vertex for Ines.', hut: 'An edge labeled HOME_VENUE from Ines to the venue\u2019s own vertex. Other fans point at that same vertex.', trip: 'An edge labeled BOUGHT. The year is a property of the edge. The show is a vertex that other fans point at too.', gear: 'An edge labeled FOLLOWS, from Ines to a vertex for the artist.' }
    };
    const LIVES = { tables: { name: '1 cell', hut: '2 tables', trip: '1 row', gear: '1 row' }, doc: { name: '1 field', hut: '1 field (a copy)', trip: '1 list item', gear: '1 list item' }, graph: { name: '1 property', hut: '1 edge', trip: '1 edge', gear: '1 edge' } };
    const WHOLE = { tables: '6 rows, 4 tables', doc: '1 document', graph: '6 vertices, 5 edges' };
    let view = 'doc', fact = 'name', hits = [];   // fact keys: hut = home venue, trip = an order, gear = a follow
    const seen = {};

    function drawTables(ctx, w, h, th) {
      const two = w >= 520, pad = 12, tw = two ? (w - pad * 3) / 2 : w - pad * 2, rh = 21, tops = two ? [14, 14, 112, 112] : [14, 92, 170, 269];
      let from = null, to = null;
      TABLES.forEach((T, i) => {
        const x = pad + (two ? (i % 2) * (tw + pad) : 0), y = tops[i] + 18;
        D.text(ctx, T.name, x + 2, tops[i] + 8, { align: 'left', size: 11.5, weight: 600, color: 'accent2' });
        D.box(ctx, x, y, tw, rh * (T.rows.length + 1), { fill: 'panel' });
        ctx.strokeStyle = th.line; ctx.lineWidth = 1; ctx.beginPath(); ctx.moveTo(x, y + rh); ctx.lineTo(x + tw, y + rh); ctx.stroke();
        let cx = x;
        T.cols.forEach((c, ci) => {
          const cw = tw * T.fr[ci];
          D.text(ctx, c, cx + 8, y + rh / 2, { align: 'left', size: 10.5, color: 'muted' });
          T.rows.forEach((row, ri) => {
            const cy = y + rh * (ri + 1), fc = T.f[ri + ':' + ci];
            if (fc) hits.push({ x: cx, y: cy, w: cw, h: rh, fact: fc });
            if (fc === fact) {
              glow(ctx, th, cx + 2, cy + 2, cw - 4, rh - 4);
              if (T.name === 'fans') from = [cx + cw - 3, cy + rh / 2]; else if (T.name === 'venues' && ci === 0) to = [cx + 3, cy + rh / 2];
            }
            D.text(ctx, row[ci], cx + 8, cy + rh / 2 + 0.5, { align: 'left', size: 10.5, weight: fc === fact ? 600 : 500 });
          });
          cx += cw;
        });
      });
      if (two && fact === 'hut' && from && to) D.arrow(ctx, from[0], from[1], to[0], to[1], { color: 'accent', width: 2 });
      D.text(ctx, 'Matching IDs tie the rows together.', w / 2, h - 14, { size: 11, color: 'muted', mono: false });
    }
    function drawDoc(ctx, w, h, th) {
      const size = Lab.clamp((w - 28) / (42 * 0.61), 10.5, 12.5), lh = size + 10;
      ctx.font = D.font(size);
      const bw = ctx.measureText(DOC[5][0]).width, x = Math.max(12, (w - bw) / 2), y0 = (h - lh * DOC.length) / 2;
      DOC.forEach((ln, i) => {
        const y = y0 + i * lh;
        if (ln[1]) hits.push({ x: x - 6, y, w: bw + 12, h: lh, fact: ln[1] });
        if (ln[1] === fact) glow(ctx, th, x - 6, y + 1, bw + 12, lh - 2);
        D.text(ctx, ln[0], x, y + lh / 2, { align: 'left', size, weight: ln[1] === fact ? 600 : 500 });
      });
    }
    function drawGraph(ctx, w, h) {
      const pos = {};
      ctx.font = D.font(10.5, { weight: 600 });
      GV.forEach(v => { pos[v.id] = { x: v.fx * w, y: v.fy * h, bw: ctx.measureText(v.label).width + 20, bh: 36 }; });
      /* the point on box b's border that faces box a */
      const border = (a, b) => { const dx = a.x - b.x, dy = a.y - b.y, t = Math.min(dx ? (b.bw / 2 + 3) / Math.abs(dx) : 9, dy ? (b.bh / 2 + 3) / Math.abs(dy) : 9, 1); return [b.x + dx * t, b.y + dy * t]; };
      const m = pos.m;
      GE.forEach(e => {
        const b = pos[e[0]], p1 = border(b, m), p2 = border(m, b), on = e[2] === fact;
        D.arrow(ctx, p1[0], p1[1], p2[0], p2[1], { color: on ? 'accent' : 'muted', width: on ? 2.5 : 1.5 });
        const lx = m.x + (b.x - m.x) * e[3], ly = m.y + (b.y - m.y) * e[3];
        const pw = D.pill(ctx, e[1], lx, ly, { size: 10.5, bg: on ? 'accent' : 'panel2', fg: on ? 'accent-ink' : 'ink' });
        if (e[2]) hits.push({ x: lx - pw / 2, y: ly - 10, w: pw, h: 20, fact: e[2] });
      });
      GV.forEach(v => {
        const p = pos[v.id], on = v.fact === fact;
        D.box(ctx, p.x - p.bw / 2, p.y - p.bh / 2, p.bw, p.bh, { fill: 'panel', stroke: on ? 'accent' : 'ink', width: on ? 3 : 1.5, label: v.label, sub: v.kind, size: 10.5 });
        if (v.fact) hits.push({ x: p.x - p.bw / 2, y: p.y - p.bh / 2, w: p.bw, h: p.bh, fact: v.fact });
      });
    }
    lab.canvas({
      height: w => (w < 520 ? 390 : 270),
      draw(ctx, w, h) { hits = []; (view === 'tables' ? drawTables : view === 'doc' ? drawDoc : drawGraph)(ctx, w, h, lab.theme()); },
      onClick(x, y) {
        const hit = hits.find(r => x >= r.x && x <= r.x + r.w && y >= r.y && y <= r.y + r.h);
        if (hit && hit.fact !== fact) { fact = hit.fact; cFact.set(fact); mark(); }
      }
    });
    function mark() {
      (seen[fact] = seen[fact] || {})[view] = 1;
      if (Object.keys(seen[fact]).length === 3) lab.done('three');
      if (fact === 'hut' && view === 'tables') lab.done('split');
      if (fact === 'trip' && view === 'graph') lab.done('edge');
      tLives.set(LIVES[view][fact], 'accent'); tWhole.set(WHOLE[view]); note.set(NOTE[view][fact]);
    }
    lab.controls().choice('Shape', [{ value: 'tables', label: 'Tables' }, { value: 'doc', label: 'Document' }, { value: 'graph', label: 'Graph' }], view, v => { view = v; mark(); });
    const cFact = lab.controls().choice('Fact', [{ value: 'name', label: 'Name' }, { value: 'hut', label: 'Home venue' }, { value: 'trip', label: 'An order' }, { value: 'gear', label: 'A follow' }], fact, v => { fact = v; mark(); });
    const tiles = lab.tiles(), tLives = tiles.tile('This fact lives in'), tWhole = tiles.tile('Her whole profile is');
    const note = lab.note('');
    mark();
  }

  /* ---------- station 2: locality (2D) ---------- */
  function simLocality(stage, lab) {
    const P = 72, COL = { D: 'accent', M: 'accent', H: 'accent2', T: 'hot', G: 'warn' }, TAG = { D: 'doc', M: 'fan', H: 'ven', T: 'ord', G: 'fol' };
    const rnd = Lab.rng(11), pool = [];
    for (let i = 18; i < 60; i++) pool.push(i);
    for (let i = pool.length - 1; i > 0; i--) { const j = rnd.int(0, i), t = pool[i]; pool[i] = pool[j]; pool[j] = t; }
    let mode = 'doc', need = 'all', trips = 6, run = null, lit = {};
    const wrote = {};
    const docPages = () => Math.ceil((trips + 4) / 8);
    function mine() {                      // page number -> which of Ines's records sits on it
      const m = {};
      if (mode === 'doc') for (let i = 0; i < docPages(); i++) m[26 + i] = 'D';
      else { m[4] = 'M'; m[14] = 'H'; for (let i = 0; i < trips; i++) m[pool[i]] = 'T'; m[63] = m[68] = 'G'; }
      return m;
    }
    const docList = () => Object.keys(mine()).map(Number);
    function start(list, kind) { lit = {}; run = { list, kind, i: 0, acc: 0, per: Math.min(0.22, 2.4 / list.length), mode, need, trips }; }
    function stop() { run = null; lit = {}; }
    function finish(d) {
      const n = d.list.length, pg = n === 1 ? ' page' : ' pages';
      if (d.kind === 'write') {
        tWrite.set(String(n), n > 1 ? 'warn' : 'ok'); wrote[d.mode] = 1;
        log.add(d.mode === 'doc' ? 'Order added. The document was written back as a whole: ' + n + pg + '.' : 'Order added. One new row in orders: 1 page written. Nothing else was touched.', d.mode === 'doc' && n > 1 ? 'warn' : 'ok');
        if (wrote.doc && wrote.tab) lab.done('grow');
        return;
      }
      const jumps = d.mode === 'doc' ? 1 : n;
      tJump.set(String(jumps), jumps > 3 ? 'warn' : 'ok'); tRead.set(String(n));
      if (d.mode === 'doc' && d.need === 'all') { log.add('Document: 1 lookup, then ' + n + pg + ' read in a row. The whole profile arrived together.', 'ok'); lab.done('doc'); }
      else if (d.mode === 'doc') { log.add('You asked for one field. The store loaded the whole document anyway: ' + n + pg + '.', n > 2 ? 'warn' : 'ink'); if (d.trips >= 16) lab.done('field'); }
      else if (d.need === 'all') { log.add('Tables: ' + n + ' lookups in ' + n + ' different places (1 fan row, 1 venue row, ' + d.trips + ' order rows, 2 follow rows).', 'warn'); if (d.trips >= 12) lab.done('scatter'); }
      else log.add('Tables: 1 lookup. Only her fans row was needed, so nothing else was read.', 'ok');
    }
    lab.canvas({
      height: w => (w < 480 ? 330 : 290),
      draw(ctx, w, h, t, dt) {
        if (run) {
          run.acc += dt;
          while (run && run.acc >= run.per) { run.acc -= run.per; lit[run.list[run.i++]] = run.kind; if (run.i >= run.list.length) { const d = run; run = null; finish(d); } }
        }
        const th = lab.theme(), cols = w < 480 ? 8 : 12, pad = 10, top = 34, cw = (w - pad * 2) / cols, ch = (h - top - 8) / (P / cols), m = mine();
        let lx = pad;
        (mode === 'doc' ? [['accent', 'Ines\u2019s document'], ['line', 'other data']] : [['accent', 'fans'], ['accent2', 'venues'], ['hot', 'orders'], ['warn', 'follows']]).forEach(L => {
          ctx.fillStyle = th[L[0]]; ctx.beginPath(); ctx.arc(lx + 5, 17, 5, 0, 7); ctx.fill();
          D.text(ctx, L[1], lx + 15, 17.5, { align: 'left', size: 11, color: 'muted' });
          lx += 15 + ctx.measureText(L[1]).width + 14;
        });
        const head = run ? run.list[run.i] : -1;
        for (let p = 0; p < P; p++) {
          const x = pad + (p % cols) * cw, y = top + Math.floor(p / cols) * ch, tag = m[p], l = lit[p];
          D.box(ctx, x + 2, y + 2, cw - 4, ch - 4, { r: 4, fill: l ? (l === 'write' ? 'hot' : 'ok') : tag ? 'panel' : 'panel2', stroke: tag ? COL[tag] : 'line', width: tag ? 2 : 1 });
          if (tag) D.text(ctx, TAG[tag], x + cw / 2, y + ch / 2 + 0.5, { size: 10.5, weight: 600, color: l ? 'bg' : COL[tag] });
          if (p === head) { D.rrect(ctx, x - 1, y - 1, cw + 2, ch + 2, 6); ctx.strokeStyle = th.ink; ctx.lineWidth = 2; ctx.stroke(); }
        }
      }
    });
    const bar = lab.controls();
    bar.choice('Stored as', [{ value: 'doc', label: 'Document' }, { value: 'tab', label: 'Tables' }], mode, v => { mode = v; stop(); });
    bar.choice('Screen needs', [{ value: 'all', label: 'Whole profile' }, { value: 'name', label: 'Name only' }], need, v => { need = v; stop(); });
    const bar2 = lab.controls();
    bar2.button('Fetch', () => start(mode === 'doc' ? docList() : need === 'name' ? [4] : [4, 14].concat(pool.slice(0, trips), [63, 68]), 'read'), 'primary');
    bar2.button('Place one more order', () => {
      if (run) return;
      if (trips >= 24) { log.add('This sim stops at 24 orders. Drag the slider down to place more.', ''); return; }
      trips++; sl.set(trips);
      start(mode === 'doc' ? docList() : [pool[trips - 1]], 'write');
    });
    const sl = bar2.slider('Orders on file', { min: 2, max: 24, step: 1, value: trips }, v => { trips = v; stop(); });
    const tiles = lab.tiles(), tJump = tiles.tile('Separate lookups'), tRead = tiles.tile('Pages read'), tWrite = tiles.tile('Pages written');
    const log = lab.log();
    lab.note('Each square is one disk page. Index lookups are left out on both sides. The tables are shown unclustered: a row sits wherever there was room when it was inserted. Some relational databases can keep one fan\u2019s rows together and win part of this back.');
  }

  /* ---------- station 3: many-to-many, one name in many places (2D) ---------- */
  function simMany(stage, lab) {
    const NAMES = ['Moth Parade', 'Moth Arcade', 'Moth Brigade'];
    const cards = ['Ines', 'Tomas', 'Bea', 'Kofi', 'Lena', 'Mira'].map(who => ({ who, copy: 0, t: -9 })), opened = {};
    let design = 'ref', cur = 0, job = null, now = 0, sel = -1, selT = -9, boxT = -9, writes = 0;
    const stale = () => (design === 'ref' ? 0 : cards.filter(c => c.copy !== cur).length);
    function paint() { const s = stale(); tStale.set(String(s), s ? 'bad' : 'ok'); tWrites.set(String(writes)); }
    function endJob(j) {
      if (j.stop < j.list.length) { log.add('The update job crashed after ' + j.stop + ' of ' + j.list.length + ' writes. ' + stale() + ' fan records still carry the old name, and nothing in the database knows they are wrong.', 'bad'); lab.done('stale'); }
      else if (j.fix) log.add('Fix-up job rewrote ' + j.list.length + ' stale ' + (j.list.length === 1 ? 'copy' : 'copies') + '. Every fan record agrees again.', 'ok');
      else { log.add('Rename finished: 6 writes, one for each fan record that carried a copy.', 'warn'); lab.done('many'); }
    }
    lab.canvas({
      height: w => (w < 480 ? 322 : 260),
      draw(ctx, w, h, t, dt) {
        now += dt;
        if (job) {
          job.acc += dt;
          if (job.acc >= 0.32) {
            job.acc = 0;
            if (job.k < job.stop) { const c = cards[job.list[job.k++]]; c.copy = cur; c.t = now; writes++; paint(); }
            if (job.k >= job.stop) { const j = job; job = null; endJob(j); }
          }
        }
        const ref = design === 'ref', cols = w < 480 ? 2 : 3, pad = 12, bw = Math.min(w - pad * 2, 320), bx = (w - bw) / 2, by = 10, bh = 46, hot = now - boxT < 0.6;
        const cwid = (w - pad * (cols + 1)) / cols, chh = 64, gy = by + bh + 22, open = sel >= 0 && now - selT < 1.4;
        D.box(ctx, bx, by, bw, bh, { fill: 'panel', stroke: hot ? 'hot' : ref ? 'accent' : 'line', width: hot ? 3 : 1.5, dash: ref ? null : [4, 4] });
        D.text(ctx, ref ? 'artists table, one row' : 'what the band is called today', w / 2, by + 14, { size: 10.5, color: 'muted' });
        D.text(ctx, (ref ? 'id 7  name ' : '') + '"' + NAMES[cur] + '"', w / 2, by + 31, { size: 12, weight: 600 });
        cards.forEach((c, i) => {
          const x = pad + (i % cols) * (cwid + pad), y = gy + Math.floor(i / cols) * (chh + 10), old = !ref && c.copy !== cur, flash = now - c.t < 0.5, on = open && i === sel;
          D.box(ctx, x, y, cwid, chh, { fill: 'panel', stroke: flash ? 'hot' : old ? 'bad' : on ? 'accent' : 'line', width: flash || on ? 3 : 1.5 });
          D.text(ctx, c.who + '\u2019s follows', x + 10, y + 15, { align: 'left', size: 11.5, weight: 600, mono: false });
          D.text(ctx, ref ? 'artist_id: 7' : '"' + NAMES[c.copy] + '"', x + 10, y + 34, { align: 'left', size: 10.5, color: old ? 'bad' : 'ink' });
          D.text(ctx, ref ? 'shown as ' + NAMES[cur] : old ? 'stale copy' : 'its own copy', x + 10, y + 51, { align: 'left', size: 10.5, color: old ? 'bad' : 'muted' });
          c.x = x + cwid / 2; c.y = y;
        });
        if (open && ref) D.arrow(ctx, cards[sel].x, cards[sel].y, w / 2 + (cards[sel].x - w / 2) * 0.3, by + bh + 3, { color: 'accent', width: 2 });
      }
    });
    const bar = lab.controls();
    bar.choice('', [{ value: 'ref', label: 'Reference by ID' }, { value: 'copy', label: 'Copy the name' }], design, v => { design = v; job = null; writes = 0; sel = -1; cards.forEach(c => { c.copy = cur; }); paint(); tLook.set('\u2013'); });
    bar.button('Rename the artist', () => {
      if (job) return;
      cur = (cur + 1) % NAMES.length;
      if (design === 'ref') { writes = 1; boxT = now; log.add('Renamed to "' + NAMES[cur] + '". One row changed in artists. All 6 fan records hold only the ID, so they all show the new name on their next read.', 'ok'); lab.done('one'); }
      else { writes = 0; job = { list: cards.map((c, i) => i), k: 0, stop: crash.value ? 4 : 6, acc: 0 }; log.add('The band is now "' + NAMES[cur] + '". An update job starts rewriting every fan record that carries the old text.', 'ink'); }
      paint();
    }, 'primary');
    bar.button('Open a profile', () => {
      sel = (sel + 1) % cards.length; selT = now; opened[design] = 1;
      const c = cards[sel], old = design === 'copy' && c.copy !== cur;
      if (design === 'ref') { tLook.set('2', 'warn'); log.add('Opened ' + c.who + '\u2019s follows: 2 lookups. One for her record, one join to artists to turn ID 7 into "' + NAMES[cur] + '".', 'ink'); }
      else { tLook.set('1', 'ok'); log.add('Opened ' + c.who + '\u2019s follows: 1 lookup. The name is inside.' + (old ? ' It says "' + NAMES[c.copy] + '", which is no longer the band\u2019s name.' : ''), old ? 'bad' : 'ink'); }
      if (opened.ref && opened.copy) lab.done('join');
    });
    const bar2 = lab.controls();
    const crash = bar2.toggle('Update job crashes partway', false);
    bar2.button('Rerun the fix-up job', () => {
      if (job) return;
      const list = cards.map((c, i) => i).filter(i => cards[i].copy !== cur);
      if (design === 'ref' || !list.length) { log.add(design === 'ref' ? 'Nothing to fix. No fan record holds a copy of the name.' : 'Nothing is stale right now.', ''); return; }
      writes = 0; job = { list, k: 0, stop: list.length, acc: 0, fix: true }; paint();
    });
    const tiles = lab.tiles(), tWrites = tiles.tile('Writes for last rename', '0'), tStale = tiles.tile('Stale copies', '0'), tLook = tiles.tile('Lookups per read');
    const log = lab.log();
    paint();
  }

  /* ---------- station 4: schema on write, schema on read (2D) ---------- */
  function simSchema(stage, lab) {
    const SEED = [['Harbor Nights', 45], ['Winter Ball', 30], ['Lanterns', 95], ['Odd Kin', 25], ['Moth Parade', 60], ['Night Ferry', 35]];
    const MORE = [['Pale Sun', 40], ['Tin Orchard', 55], ['Low Tide', 20], ['Juno Vex', 75]];
    let mode = 'write', recs = [], fmt = 'old', mig = null, rewritten = 0, nextId = 7, more = 0, now = 0;
    function paint() { tRew.set(String(rewritten), rewritten ? 'warn' : ''); const b = recs.filter(r => r.k === 'bad').length; tBad.set(String(b), b ? 'bad' : 'ok'); }
    function reset() {
      recs = SEED.map((s, i) => ({ id: i + 1, show: s[0], usd: s[1], k: 'old', got: null, t: -9 }));
      fmt = 'old'; mig = null; rewritten = 0; nextId = 7; more = 0; tRead.set('\u2013'); paint();
    }
    const stored = r => (r.k === 'bad' ? '(no price field)' : r.k === 'new' ? 'price_cents: ' + r.usd * 100 : 'price: "$' + r.usd + '"');
    const both = () => mode === 'read' && tol.value;
    const code = () => { const o = mode === 'write' ? 'row' : 'doc'; return both() ? o + '.price_cents ?? parseUsd(' + o + '.price)' : fmt === 'new' ? o + '.price_cents' : 'parseUsd(' + o + '.price)'; };
    function change() {
      if (mig) return;
      if (fmt === 'new') { log.add('Already on the new format. Press Reset to start over.', ''); return; }
      recs.forEach(r => { r.got = null; });
      if (mode === 'write') { mig = { i: 0, acc: 0 }; log.add('Migration started. The table is locked while every row is rewritten from text to a number.', 'warn'); }
      else { fmt = 'new'; log.add('The new app version is live and writes price_cents as a number from now on. 0 stored documents were touched.', 'ok'); }
    }
    function add(bad) {
      if (mig) { log.add('Blocked. The table is locked until the migration finishes.', 'warn'); return; }
      if (bad && mode === 'write') { log.add('Rejected at write time. The schema says every show must have a price, and this one has none. The bad record never got in.', 'ok'); lab.done('reject'); return; }
      if (recs.length >= 10) { log.add('This sim holds 10 records. Press Reset to add more.', ''); return; }
      const s = MORE[more++ % MORE.length], r = { id: nextId++, show: bad ? 'Ghost Row' : s[0], usd: s[1], k: bad ? 'bad' : fmt, got: null, t: now };
      recs.push(r);
      log.add(bad ? 'Accepted. Nothing checks a document on the way in, so a show with no price is now stored.' : mode === 'write' ? 'Inserted #' + r.id + '. It passed the schema check.' : 'Stored #' + r.id + ' exactly as the app sent it, in the ' + fmt + ' format.', bad ? 'warn' : 'ink');
      paint();
    }
    function readAll() {
      if (mig) { log.add('Wait for the migration to finish.', ''); return; }
      let ok = 0, miss = 0, bad = 0;
      recs.forEach(r => {
        if (r.k === 'bad') { r.got = { text: 'no value', ok: false }; bad++; }
        else if (r.k === fmt || both()) { r.got = { text: num(r.usd * 100) + ' cents', ok: true }; ok++; }
        else { r.got = { text: 'undefined', ok: false }; miss++; }
      });
      tRead.set(ok + ' of ' + recs.length + ' fine', miss + bad ? 'bad' : 'ok');
      log.add('Read ' + recs.length + ' records with ' + code() + ': ' + ok + ' fine, ' + (miss + bad) + ' broken.'
        + (miss ? ' The reader looked for a field that ' + miss + ' stored records do not have.' : '') + (bad ? ' The show with no price only surfaces now, at read time.' : ''), miss + bad ? 'bad' : 'ok');
      const oldLeft = recs.some(r => r.k === 'old');
      if (mode === 'read' && fmt === 'new' && oldLeft && miss) lab.done('break');
      if (mode === 'read' && fmt === 'new' && oldLeft && both() && !miss && rewritten === 0) lab.done('both');
    }
    lab.canvas({
      height: 340,
      draw(ctx, w, h, t, dt) {
        now += dt;
        if (mig) {
          mig.acc += dt;
          if (mig.acc >= 0.3) {
            mig.acc = 0; const r = recs[mig.i++];
            if (r) { r.k = 'new'; r.t = now; rewritten++; paint(); }
            if (mig.i >= recs.length) { mig = null; fmt = 'new'; log.add('Migration finished: ' + rewritten + ' rows rewritten. Every row has price_cents now, and the reader needs one code path.', 'ok'); lab.done('migrate'); }
          }
        }
        const th = lab.theme(), pad = 12, size = w < 420 ? 10.5 : 11.5, rh = 24, x2 = pad + Math.max(112, w * 0.34), hy = 70;
        D.text(ctx, mode === 'write' ? 'reader code (the table guarantees the shape)' : 'reader code (the only place the shape is known)', pad, 14, { align: 'left', size: 10.5, color: 'muted' });
        D.box(ctx, pad, 24, w - pad * 2, 26, { fill: 'panel' });
        D.text(ctx, code(), pad + 10, 37.5, { align: 'left', size, weight: 600, color: 'accent' });
        D.text(ctx, 'show', pad, hy, { align: 'left', size: 10.5, color: 'muted' }); D.text(ctx, 'stored as', x2, hy, { align: 'left', size: 10.5, color: 'muted' }); D.text(ctx, 'reader gets', w - pad, hy, { align: 'right', size: 10.5, color: 'muted' });
        recs.forEach((r, i) => {
          const y = hy + 12 + i * rh + rh / 2;
          if (now - r.t < 0.5) glow(ctx, th, pad - 6, y - rh / 2 + 1, w - pad * 2 + 12, rh - 2, 'hot');
          D.text(ctx, '#' + r.id + ' ' + r.show, pad, y, { align: 'left', size: 10.5 });
          D.text(ctx, stored(r), x2, y, { align: 'left', size: 10.5, weight: 600, color: r.k === 'new' ? 'accent2' : r.k === 'bad' ? 'bad' : 'ink' });
          D.text(ctx, r.got ? r.got.text : '\u00b7', w - pad, y, { align: 'right', size: 10.5, weight: 600, color: r.got ? (r.got.ok ? 'ok' : 'bad') : 'muted' });
        });
        if (mig) D.text(ctx, 'table locked: rewriting row ' + Math.min(mig.i + 1, recs.length) + ' of ' + recs.length, w / 2, h - 10, { size: 10.5, color: 'warn' });
      }
    });
    const bar = lab.controls();
    bar.choice('', [{ value: 'write', label: 'Schema on write' }, { value: 'read', label: 'Schema on read' }], mode, v => { mode = v; log.clear(); reset(); });
    bar.button('Change the format', change, 'primary');
    bar.button('Read all', readAll);
    const bar2 = lab.controls();
    bar2.button('Add a show', () => add(false));
    bar2.button('Add a bad record', () => add(true), 'danger');
    const tol = bar2.toggle('Reader handles both formats', false);
    bar2.button('Reset', () => { log.clear(); reset(); });
    const tiles = lab.tiles(), tRew = tiles.tile('Rows rewritten', '0'), tRead = tiles.tile('Last read'), tBad = tiles.tile('Bad records stored', '0');
    const log = lab.log();
    lab.note('Real databases vary. Adding a column is often instant. Changing how existing values are stored, as here, usually means rewriting them, and on a large table that takes a long time.');
    reset();
  }

  /* ---------- station 5: imperative loop, declarative query (2D) ---------- */
  function simDeclarative(stage, lab) {
    const SOLD = [1840, 2710, 1320, 2250, 3040, 1560, 2480, 1990, 2890, 1410, 2120, 1730, 2650, 1280, 2360, 1870, 2940, 1650, 2050, 2580, 1490, 2790, 1930, 2210];
    const N = SOLD.length, sorted = SOLD.map((v, i) => i).sort((a, b) => SOLD[a] - SOLD[b]), PLAN = { seq: 'full scan', par: 'parallel scan', idx: 'index range' };
    let limit = 2600, hasIdx = false, run = null, seen = {}, hit = {}, cur = [], active = '', usedIdx = false;
    function clear() { run = null; seen = {}; hit = {}; cur = []; active = ''; usedIdx = false; tRows.set('\u2013'); tTime.set('\u2013'); tPlan.set('\u2013'); }
    function begin(kind, ticks, per, auto) { seen = {}; hit = {}; cur = []; usedIdx = kind === 'idx'; active = kind === 'loop' ? 'loop' : 'query'; run = { kind, ticks, k: 0, acc: 0, per, auto }; }
    function tick() {
      cur = run.ticks[run.k++] || [];
      cur.forEach(i => { seen[i] = 1; if (SOLD[i] > limit) hit[i] = 1; });
      if (run.k >= run.ticks.length) { const r = run; run = null; finish(r); }
    }
    const loopTicks = () => SOLD.map((v, i) => [i]);
    function finish(r) {
      const rows = Object.keys(seen).length, m = Object.keys(hit).length;
      cur = [];
      if (r.kind === 'loop') {
        tRows.set(String(rows), 'warn'); tTime.set(String(N)); tPlan.set('your loop');
        log.add('Your loop examined all ' + rows + ' rows and kept ' + m + '.' + (hasIdx ? ' The index sat unused. The loop says to visit every row, so every row is visited.' : ''), hasIdx ? 'warn' : 'ink');
        lab.done('loop'); if (hasIdx) lab.done('stuck');
        return;
      }
      tRows.set(String(rows), rows < N ? 'ok' : 'warn'); tTime.set(String(r.est), r.est < N ? 'ok' : ''); tPlan.set(PLAN[r.kind], 'accent');
      log.add(r.kind === 'idx' ? 'Index range: jumped to the first show above ' + num(limit) + ' sold in the sorted index, then fetched only the ' + m + ' matching rows.'
        : r.kind === 'par' ? 'Parallel scan: 4 workers took a quarter of the table each. Still ' + N + ' rows of work, done in about a quarter of the time plus setup.'
        : 'Full scan: the engine did what your loop does. ' + N + ' rows examined, ' + m + ' returned.', r.kind === 'seq' ? 'ink' : 'ok');
      if (r.kind === 'idx') lab.done('index');
      if (r.idxWorse) lab.done('flip');
    }
    function query() {
      const m = SOLD.filter(v => v > limit).length, est = { seq: N, par: N / 4 + 3, idx: 2 + 2 * m };
      let plan = 'seq';
      if (par.value && est.par < est[plan]) plan = 'par';
      if (hasIdx && est.idx < est[plan]) plan = 'idx';
      const ticks = plan === 'idx' ? sorted.filter(i => SOLD[i] > limit).map(i => [i]) : plan === 'par' ? [0, 1, 2, 3, 4, 5].map(k => [k, k + 6, k + 12, k + 18]) : loopTicks();
      log.add('Planner estimates in ticks: full scan ' + est.seq + (par.value ? ', parallel scan ' + est.par : '') + (hasIdx ? ', index range ' + est.idx : '') + '. It picks the ' + PLAN[plan] + '.'
        + (hasIdx && plan !== 'idx' ? ' Each index hit costs a jump to a row somewhere else, and with ' + m + ' matches that adds up to more than the alternative.' : ''), 'accent');
      begin(plan, ticks.length ? ticks : [[]], plan === 'idx' ? 0.16 : 0.06, true);
      run.est = est[plan]; run.idxWorse = hasIdx && est.idx >= est.seq;
    }
    lab.canvas({
      height: w => (w < 480 ? 318 : 288),
      draw(ctx, w, h, t, dt) {
        if (run && run.auto) { run.acc += dt; while (run && run.auto && run.acc >= run.per) { run.acc -= run.per; tick(); } }
        const th = lab.theme(), pad = 12, cols = w < 480 ? 6 : 8, size = w < 420 ? 10.5 : 11.5, cw = (w - pad * 2) / cols, ch = 30, gy = 122;
        D.text(ctx, 'imperative: you write the steps', pad, 12, { align: 'left', size: 10.5, color: 'muted' });
        D.box(ctx, pad, 20, w - pad * 2, 42, { fill: 'panel', stroke: active === 'loop' ? 'accent' : 'line', width: active === 'loop' ? 2.5 : 1.5 });
        D.text(ctx, 'for (row of shows)', pad + 10, 33, { align: 'left', size });
        D.text(ctx, '  if (row.sold > ' + limit + ') keep(row)', pad + 10, 50, { align: 'left', size });
        D.text(ctx, 'declarative: you describe the result', pad, 76, { align: 'left', size: 10.5, color: 'muted' });
        D.box(ctx, pad, 84, w - pad * 2, 28, { fill: 'panel', stroke: active === 'query' ? 'accent' : 'line', width: active === 'query' ? 2.5 : 1.5 });
        D.text(ctx, 'SELECT * FROM shows WHERE sold > ' + limit, pad + 10, 98.5, { align: 'left', size });
        SOLD.forEach((v, i) => {
          const x = pad + (i % cols) * cw, y = gy + Math.floor(i / cols) * ch;
          D.box(ctx, x + 2, y + 2, cw - 4, ch - 4, { r: 4, fill: hit[i] ? 'ok' : 'panel', stroke: cur.indexOf(i) >= 0 ? 'hot' : seen[i] ? 'accent' : 'line', width: cur.indexOf(i) >= 0 ? 3 : seen[i] ? 2 : 1 });
          D.text(ctx, String(v), x + cw / 2, y + ch / 2 + 0.5, { size: 10.5, weight: 600, color: hit[i] ? 'bg' : seen[i] ? 'ink' : 'muted' });
        });
        const iy = gy + (N / cols) * ch + 8, bwid = (w - pad * 2) / N;
        D.text(ctx, hasIdx ? 'index on sold: the same 24 values, sorted' : 'no index on sold', pad, iy + 6, { align: 'left', size: 10.5, color: hasIdx ? 'accent2' : 'muted' });
        if (hasIdx) sorted.forEach((ri, k) => {
          const bh = 6 + 26 * (SOLD[ri] - 1200) / 1900, over = SOLD[ri] > limit;
          ctx.fillStyle = over ? (usedIdx ? th.ok : th.accent2) : th.line; ctx.fillRect(pad + k * bwid + 1.5, iy + 46 - bh, bwid - 3, bh);
        });
        else { ctx.save(); ctx.setLineDash([4, 4]); ctx.strokeStyle = th.line; ctx.lineWidth = 1.5; D.rrect(ctx, pad, iy + 16, w - pad * 2, 30, 5); ctx.stroke(); ctx.restore(); }
      }
    });
    const bar = lab.controls();
    bar.button('Step the loop', () => { if (!run || run.kind !== 'loop') begin('loop', loopTicks(), 0.06, false); else run.auto = false; tick(); });
    bar.button('Run the loop', () => { if (!run || run.kind !== 'loop') begin('loop', loopTicks(), 0.06, true); else run.auto = true; });
    bar.button('Run the query', query, 'primary');
    const bar2 = lab.controls();
    bar2.toggle('Index on sold', false, v => { hasIdx = v; clear(); log.add(v ? 'Index built: the 24 counts in sorted order, each pointing at its row. Nobody edited the loop or the query.' : 'Index dropped.', v ? 'ok' : ''); });
    const par = bar2.toggle('4 workers', false, clear);
    bar2.slider('Sold above', { min: 1400, max: 3000, step: 200, value: limit, fmt: v => num(v) }, v => { limit = v; clear(); });
    const tiles = lab.tiles(), tRows = tiles.tile('Rows examined'), tTime = tiles.tile('Time (ticks)'), tPlan = tiles.tile('Plan used');
    const log = lab.log();
    lab.note('Each cell is a show row holding its count of tickets sold. A tick is the time to read one row in order. Fetching a row through the index costs 2 ticks, because it means a jump.');
  }

  /* ---------- station 6: traversals of unknown depth (3D) ---------- */
  function simGraph(stage, lab) {
    const narrow = (stage.clientWidth || 640) < 480;
    const s = lab.scene3d({ height: 330, camera: narrow ? [0, 5, 14.5] : [0, 3.8, 8.4], target: [0, 1.9, 0] });
    if (!s) return;
    const POS = { Ines: [-3.9, 2, 0.4], Tomas: [-2.4, 3.3, 0.9], Bea: [-2.4, 0.9, -0.9], Kofi: [-0.9, 3.6, -0.6], Lena: [-0.9, 0.6, 0.6], Mira: [0.7, 2.6, 1], Jun: [0.7, 1.2, -1.2], Sol: [2.3, 3.4, 0.2], Asha: [2.3, 0.8, -0.6], Rui: [3.9, 2.1, 0.8], Odd: [-3.4, 0.4, 1.6], Pia: [-1.4, 0.5, 2.8] };
    const MENT = [['Ines', 'Tomas'], ['Ines', 'Bea'], ['Tomas', 'Kofi'], ['Bea', 'Lena'], ['Kofi', 'Mira'], ['Lena', 'Jun'], ['Mira', 'Sol'], ['Jun', 'Asha'], ['Sol', 'Rui'], ['Odd', 'Pia']];
    const HIKE = [['Ines', 'Odd'], ['Odd', 'Pia'], ['Pia', 'Tomas'], ['Bea', 'Kofi'], ['Kofi', 'Jun'], ['Lena', 'Mira'], ['Asha', 'Sol'], ['Rui', 'Ines'], ['Odd', 'Lena']];
    const KIND = { ment: { label: 'invited', color: 'hot', rel: 'INVITED' }, hike: { label: 'went with', color: 'accent', rel: 'WENT_WITH' } };
    const nodes = {}, edges = [];
    Object.keys(POS).forEach(name => { const m = s.sphere({ r: 0.3, pos: POS[name], color: 'accent2' }), n = { name, m }; n.label = s.label(name, m, { dy: 0.56 }); m.userData.node = n; nodes[name] = n; });
    [[MENT, 'ment'], [HIKE, 'hike']].forEach(g => g[0].forEach(p => {
      const a = POS[p[0]], b = POS[p[1]], e = { a: nodes[p[0]], b: nodes[p[1]], kind: g[1], ln: s.line(a, b, { color: KIND[g[1]].color }) };
      if (g[1] === 'ment') e.dot = s.sphere({ r: 0.1, pos: a.map((v, i) => v + (b[i] - v) * 0.78), color: 'hot' });   // marks the invited end
      edges.push(e);
    }));
    let kind = 'ment', k = 2, start = nodes.Ines, runId = 0, ran = {};
    function idle() {
      edges.forEach(e => { e.ln.material.opacity = e.kind === kind ? 0.95 : 0.16; s.setColor(e.ln, KIND[e.kind].color); if (e.dot) e.dot.visible = kind === 'ment'; });
      Object.keys(nodes).forEach(nm => { const n = nodes[nm], st = n === start; s.setColor(n.m, st ? 'hot' : 'accent2'); n.label.set(st ? nm + ' (start)' : nm); n.label.tone(st ? 'accent' : ''); });
    }
    function levels() {                    // breadth-first: one wave of newly reached fans per hop
      const got = {}, out = []; let front = [start]; got[start.name] = 1;
      for (let d = 1; d <= k && front.length; d++) {
        const next = [];
        front.forEach(n => edges.forEach(e => {
          if (e.kind !== kind) return;
          const to = e.a === n ? e.b : (kind === 'hike' && e.b === n ? e.a : null);
          if (to && !got[to.name]) { got[to.name] = 1; next.push({ from: n, to, e }); }
        }));
        if (next.length) out.push(next);
        front = next.map(x => x.to);
      }
      return out;
    }
    function text() {
      const K = KIND[kind], joins = k * (k - 1) / 2;
      let sql = 'SELECT e' + k + '.to_id FROM edges e1';
      for (let i = 2; i <= k; i++) sql += '\n  JOIN edges e' + i + ' ON e' + i + '.from_id = e' + (i - 1) + '.to_id';
      sql += '\nWHERE e1.from_id = :start   -- exactly ' + k + (k === 1 ? ' hop' : ' hops') + (k > 1 ? '\n-- then UNION it with the ' + (k - 1) + ' shorter ' + (k === 2 ? 'version' : 'versions') : '');
      const css = 'display:block;white-space:pre-wrap;padding:8px 10px;margin:4px 0 10px';
      panel.body.innerHTML = '<p class="note">Graph query, the same length at any depth:</p><code style="' + css + '">MATCH (a {name: \'' + start.name + '\'})-[:' + K.rel + '*1..' + k + ']-' + (kind === 'ment' ? '&gt;' : '') + '(m) RETURN m</code>'
        + '<p class="note">SQL with fixed joins, written for depth ' + k + ':</p><code style="' + css + ';margin-bottom:0">' + sql + '</code>';
      tQ.set(String(k), k > 2 ? 'warn' : ''); tJ.set(String(joins), joins > 2 ? 'warn' : '');
    }
    function go() {
      const my = ++runId, lv = levels(), kk = k, kd = kind; let reached = 0;
      idle(); tReach.set('0'); tHops.set('0');
      lv.forEach((wave, d) => lab.after(0.15 + d * 0.85, () => {
        if (my !== runId) return;
        wave.forEach(x => s.packet({ from: x.from.m, to: x.to.m, dur: 0.55, arc: 0.25, color: 'ok', onArrive() {
          if (my !== runId) return;
          s.setColor(x.to.m, 'ok'); s.setColor(x.e.ln, 'ok'); x.to.label.set(x.to.name + ' \u00b7 hop ' + (d + 1)); x.to.label.tone('ok');
        } }));
        reached += wave.length; tReach.set(String(reached), 'ok'); tHops.set(String(d + 1));
        log.add('Hop ' + (d + 1) + ' follows ' + wave.length + (wave.length === 1 ? ' edge' : ' edges') + ' and reaches ' + wave.map(x => x.to.name).join(', ') + '.', 'ink');
      }));
      lab.after(0.3 + lv.length * 0.85, () => {
        if (my !== runId) return;
        log.add((lv.length < kk ? 'Stopped after hop ' + lv.length + ': no "' + KIND[kd].label + '" edge leads anywhere new. ' : '') + 'Reached ' + reached + ' of the 11 other fans. Only edges next to someone already reached were touched.', 'ok');
        ran[kd] = 1;
        if (kk === 2) lab.done('two');
        if (kd === 'ment' && kk >= 4) lab.done('deep');
        if (ran.ment && ran.hike) lab.done('kind');
      });
    }
    s.onPick(() => Object.keys(nodes).map(nm => nodes[nm].m), mesh => {
      const n = mesh.userData.node; if (!n || n === start) return;
      start = n; runId++; ran = {}; idle(); text(); log.add('Start moved to ' + n.name + '.', '');
    });
    const bar = lab.controls();
    bar.choice('Follow', [{ value: 'ment', label: 'invited' }, { value: 'hike', label: 'went with' }], kind, v => { kind = v; runId++; idle(); text(); });
    bar.slider('Up to', { min: 1, max: 5, step: 1, value: k, fmt: v => v + (v === 1 ? ' hop' : ' hops') }, v => { k = v; text(); });
    bar.button('Run traversal', go, 'primary');
    const tiles = lab.tiles(), tReach = tiles.tile('Fans reached'), tHops = tiles.tile('Hops used'), tQ = tiles.tile('SQL queries to union'), tJ = tiles.tile('Self-joins in them');
    const log = lab.log({ max: 14 });
    const panel = lab.panel('The same question as text', '');
    lab.note('Orange edges: invited, with a dot at the invited fan\u2019s end. Blue edges: went to a show together, in both directions. Click a fan to start there.');
    idle(); text();
  }

  /* ---------- challenge: pick the model ---------- */
  const BRIEFS = {
    journal: {
      title: 'Show recaps', kids: 'A recap\u2019s blocks', names: 'Artist and venue names',
      brief: 'After each show the artist posts a recap: about 30 blocks, each a different mix of notes, photos and setlist entries, all by one artist. It is always opened whole, 20,000 times a day. Artists and venues are renamed about 25 times a year. A recap is a record of the night and should keep reading the way it was written.',
      reqs: [['Opening a recap takes 3 lookups or fewer', m => m.read <= 3, true], ['Old recaps keep the artist and venue names used on the night', m => m.bugs === 0, true], ['Blocks can be searched by what is inside them', m => !m.opaque]],
      meters: [['Lookups to open a recap', 'read', 33, 3], ['KB rewritten per new block', 'kb', 60], ['Recaps with rewritten history', 'bugs', 1000, 0]]
    },
    vouch: {
      title: 'Presale chain', kids: 'A fan\u2019s invites', names: 'Fan names shown in a chain',
      brief: 'A fan gets into the Lanterns presale if a verified fan invited them, or invited someone who invited them, through any number of steps. There are 4,000 fans and 9,000 invites, with chains up to 6 steps long. The check runs 600 times a day. About 50 fans change their display name each year.',
      reqs: [['The check is one query, however long the chain', m => m.trips === 1, true], ['A check costs 150 steps or fewer', m => m.steps <= 150], ['No chain shows a fan\u2019s old name', m => m.bugs === 0]],
      meters: [['Round trips per chain check', 'trips', 45, 1], ['Steps per chain check', 'steps', 300, 150], ['Writes per fan rename', 'renameW', 5], ['Invites showing an old name', 'bugs', 15, 0]]
    },
    gear: {
      title: 'Venue calendar', kids: 'An artist\u2019s bookings', names: 'Venue names',
      brief: 'Stagelark lists 300 venues. Its 800 artists book them by the night, about 2,400 bookings a month. Each month a promoter asks a new question, such as which cities\u2019 artists book the most outdoor venues. Venues are renamed about 120 times a year, and a popular venue appears in 500 bookings.',
      reqs: [['No venue is booked twice for the same night', m => m.doubles === 0, true], ['No booking shows an out-of-date venue name', m => m.stale === 0, true], ['The promoter\u2019s question is one query, with no joining in app code', m => m.oneQuery], ['The monthly report costs 5,000 steps or fewer', m => m.steps <= 5000]],
      meters: [['Steps for the monthly report', 'steps', 8000, 5000], ['Writes per venue rename', 'renameW', 500], ['Double bookings this month', 'doubles', 7, 0], ['Bookings showing an old name', 'stale', 180, 0]]
    }
  };
  /* Pure model: design choices + brief -> costs, bugs and the story of why. No randomness. */
  function simulate(cfg, id) {
    const rel = cfg.model === 'rel', doc = cfg.model === 'doc', graph = cfg.model === 'graph', embed = cfg.kids === 'embed', once = cfg.names === 'once';
    const m = {}, story = [], say = (text, tone) => story.push({ text, tone });
    if (id === 'journal') {
      m.read = 1 + (embed ? 0 : 30) + (once ? 2 : 0); m.kb = embed ? 60 : 2; m.bugs = once ? 1000 : 0; m.opaque = graph && embed;
      if (!embed) say('Each of the 30 blocks is its own record' + (graph ? ', a vertex hanging off the recap by an edge' : '') + '. Opening a recap fetches 31 records from 31 places, 20,000 times a day.', 'bad');
      else if (doc) say('The 30 blocks live inside the recap document. One lookup returns all of it, because it is stored together.', 'ok');
      else if (rel) say('You put the blocks in a JSON column of the recap row. That is the document model inside a relational database: one lookup, and the same trade-offs.', 'ok');
      else say('Vertex properties are flat values. Thirty nested blocks had to be packed into one long text property: one lookup, but the database cannot search inside it.', 'warn');
      if (embed) say('The price of embedding: adding one block writes the whole recap back, about 60 KB. Acceptable for a recap that is finished within a week.', 'ink');
      if (once) say('Names are stored once, so every recap follows every rename. After 25 renames, 1,000 old recaps show names that did not exist on the night. Two extra lookups per open, as well.', 'bad');
      else say('Each recap keeps its own copy of the artist and venue names. Renames never touch it. Here a copy is the correct data, because it is a snapshot of that night.', 'ok');
    } else if (id === 'vouch') {
      const one = !embed && !doc;
      m.trips = one ? 1 : 45; m.steps = one ? (graph ? 60 : 240) : 180; m.renameW = once ? 1 : 5; m.bugs = once ? 0 : 15;
      if (one && graph) say('Invites are edges. One traversal query walks outward from the fan until it meets a verified fan: about 60 edges, each a direct hop from one vertex to the next.', 'ok');
      else if (one) say('Invites are rows in an edge table. A recursive query walks them in one statement and the answer is correct. Each hop goes through an index, about 4 steps per edge: 240 steps.', 'warn');
      else if (graph) say('You chose a graph and then stored the invites as a list property. The engine traverses edges, and there are none. The application reads each list and asks again: about 45 round trips.', 'bad');
      else if (doc) say('The store returns documents by key and cannot follow a reference for you' + (embed ? '' : ', even with each invite in its own document') + '. The application walks the chain itself, one fetch per fan: about 45 round trips for one check.', 'bad');
      else say('The invite list is a JSON array inside each fan row. An ordinary join cannot follow it, so the application reads a row, unpacks the list and asks again: about 45 round trips.', 'bad');
      if (once) say(graph ? 'A fan\u2019s name is a property of their one vertex. A rename is 1 write.' : 'Names live once, on the fan record. A rename is 1 write, and showing a chain looks each name up by ID.', 'ok');
      else say('Each invite carries copies of both names. A rename means about 5 writes, and after one interrupted update 15 invites still show an old name.', 'bad');
    } else {
      m.doubles = embed ? 7 : 0; m.stale = once ? 0 : 180; m.renameW = once ? 1 : 500; m.oneQuery = !embed && !doc; m.steps = embed ? 5600 : rel ? 3500 : 7200;
      if (embed) say('Bookings live inside each artist\u2019s record. No constraint can span two artists\u2019 records, so nothing stops two acts booking the same hall for the same Saturday: 7 double bookings.', 'bad');
      else say('Each booking is its own ' + (rel ? 'row' : doc ? 'document' : 'vertex') + ' with a unique key on venue and night, so the database refuses the second booking.', 'ok');
      if (embed) say('For the report, the application reads all 800 artist records and unpacks the bookings inside them: about 5,600 steps.', 'warn');
      else if (rel) say('The promoter\u2019s new question is one query that joins bookings, artists and venues. The engine reads each table in bulk: about 3,500 steps.', 'ok');
      else if (graph) say('The report can be written as one pattern query. It is a total over every booking, though, and the engine reaches each one by following edges one at a time: about 7,200 steps.', 'warn');
      else say('The store cannot join bookings to artists and venues. The application fetches 2,400 bookings, then looks up the artist and the venue for each: about 7,200 steps, in code you now maintain.', 'bad');
      if (once) say('Venue names are stored once. A rename is 1 write and every booking shows it at once. Each booking display pays one extra lookup for the name.', 'ok');
      else say('Venue names are copied into every booking. Renaming a popular venue rewrites 500 bookings. With 120 renames a year, one update got interrupted: 180 bookings show the old name.', 'bad');
    }
    return { m, story };
  }
  function grade(m, reqs) {
    let hard = 0, soft = 0;
    const rows = reqs.map(q => { const ok = !!q[1](m); if (!ok) q[2] ? hard++ : soft++; return { text: q[0], must: !!q[2], ok }; });
    return { rows, stars: hard ? 0 : soft === 0 ? 3 : soft === 1 ? 2 : 1 };
  }
  function simBoss(stage, lab) {
    const IDLE = '<p class="note">Choose a design, then run the month.</p>';
    let id = 'journal', runId = 0, playing = false, shown = null, p = 0;
    const head = lab.controls();
    head.choice('', Object.keys(BRIEFS).map(k => ({ value: k, label: BRIEFS[k].title })), id, v => { id = v; runId++; playing = false; shown = null; log.clear(); paintBrief(); out.body.innerHTML = IDLE; });
    const brief = lab.panel('The brief', '');
    const form = lab.el('div', { class: 'grid2' }); stage.append(form);
    const field = (opts, value) => { const lbl = lab.el('span'), f = lab.el('div', { class: 'field' }, lbl); form.append(f); const c = lab.controls(f).choice('', opts, value); c.lbl = lbl; return c; };
    const cModel = field([{ value: 'rel', label: 'Relational' }, { value: 'doc', label: 'Document' }, { value: 'graph', label: 'Graph' }], 'doc');
    const cKids = field([{ value: 'embed', label: 'Embed in the parent' }, { value: 'ref', label: 'Separate records' }], 'embed');
    const cNames = field([{ value: 'once', label: 'Store once, refer by ID' }, { value: 'copy', label: 'Copy into each record' }], 'once');
    cModel.lbl.textContent = 'Data model';
    function paintBrief() {
      const B = BRIEFS[id];
      brief.body.innerHTML = '<p style="margin:0 0 8px">' + B.brief + '</p><ul class="reqs">' + B.reqs.map(q => '<li>' + q[0] + (q[2] ? ' <small>must have</small>' : '') + '</li>').join('') + '</ul>';
      cKids.lbl.textContent = B.kids; cNames.lbl.textContent = B.names;
    }
    const run = lab.controls();
    run.button('Run the month', () => {
      if (playing) return;
      playing = true; log.clear(); shown = null; p = 0;
      const my = ++runId, B = BRIEFS[id], res = simulate({ model: cModel.value, kids: cKids.value, names: cNames.value }, id);
      out.body.innerHTML = '<p class="note">Running the workload\u2026</p>';
      res.story.forEach((ev, i) => lab.after(0.3 + i * 0.7, () => { if (my === runId) log.add(ev.text, ev.tone); }));
      lab.after(0.5 + res.story.length * 0.7, () => {
        if (my !== runId) return;
        playing = false; shown = res.m; p = 0;
        const g = grade(res.m, B.reqs);
        out.body.innerHTML = '<ul class="reqs">' + g.rows.map(r => '<li class="' + (r.ok ? 'pass' : 'fail') + '">' + r.text + (r.must ? ' <small>must have</small>' : '') + '</li>').join('') + '</ul><p style="margin:10px 0 0"><b>'
          + (g.stars === 3 ? 'Clean month. Three stars.' : g.stars ? 'The must-haves held. ' + g.stars + (g.stars > 1 ? ' stars.' : ' star.') + ' The report above says which choice cost you the rest.' : 'A must-have failed. Read the report above, change one choice and run it again.') + '</b></p>';
        lab.score(g.stars, '', id);
      });
    }, 'primary');
    lab.canvas({
      height: 166, label: 'Cost meters for the last run',
      draw(ctx, w, h, t, dt) {
        const th = lab.theme(), pad = 12, bw = w - pad * 2;
        if (shown) p = Math.min(1, p + dt * 1.5);
        BRIEFS[id].meters.forEach((M, i) => {
          const y = 8 + i * 39, v = shown ? shown[M[1]] : null, e = Lab.ease(p), tone = v == null ? 'muted' : M[3] == null ? 'accent2' : v <= M[3] ? 'ok' : 'bad';
          D.text(ctx, M[0], pad, y + 8, { align: 'left', size: 11, color: 'muted' });
          D.text(ctx, v == null ? '\u2013' : num(Math.round(v * e)), w - pad, y + 8, { align: 'right', size: 12, weight: 600, color: tone });
          D.rrect(ctx, pad, y + 18, bw, 8, 4); ctx.fillStyle = th.panel2; ctx.fill();
          if (v) { D.rrect(ctx, pad, y + 18, Math.max(8, bw * Math.min(1, v / M[2]) * e), 8, 4); ctx.fillStyle = th[tone]; ctx.fill(); }
          if (M[3]) { const lx = pad + bw * M[3] / M[2]; ctx.strokeStyle = th.ink; ctx.lineWidth = 1.5; ctx.beginPath(); ctx.moveTo(lx, y + 16); ctx.lineTo(lx, y + 28); ctx.stroke(); }
        });
      }
    });
    const log = lab.log({ max: 12 });
    const out = lab.panel('Month-end report', IDLE);
    paintBrief();
  }
  Lab._ch02simulate = simulate; Lab._ch02briefs = BRIEFS; Lab._ch02grade = grade;

  Lab.chapter({
    id: 'ch02',
    stations: [
      {
        id: 'shapes', title: 'One fan, three shapes',
        body: `<p>A <span class="term">data model</span> is the shape you agree to store facts in. Stagelark's facts about one fan fit three: <span class="term">relational</span> rows in tables, one nested <span class="term">document</span>, or a <span class="term">graph</span> of <span class="term">vertices</span> joined by <span class="term">edges</span>. The shape decides which questions are cheap.</p>`,
        more: `<ul><li>Relational: flat rows in tables. Rows in different tables are tied together by matching IDs.</li>
<li>Document: one nested record per fan, with lists inside it, usually written as JSON.</li>
<li>Graph: every thing is a vertex and every relationship is an edge between two vertices.</li></ul>
<p>Your code holds Ines as one object with a list of orders inside it. Tables have no lists, so her orders become rows in another table, and a layer of code translates in both directions on every load and save. That gap is why documents feel natural to application code. Tables earn their keep when a fact is shared between records.</p>
<p>You can also click a fact in the picture to select it.</p>`,
        tasks: [
          { id: 'three', text: 'See one fact in all three shapes', cue: ['Tables', 'Graph'],
            predict: { q: 'Stagelark knows one fan\u2019s name, home venue, two orders and two followed artists. How many records is that as a document, and as tables?', options: ['1 document, or 6 rows across 4 tables', '1 document, or 1 row', '6 documents, or 6 rows in 1 table'], answer: 0, why: 'A document nests lists inside one record. Tables have no lists, so each order and each follow becomes its own row in another table.' },
            hint: 'Leave <b>Fact</b> on <b>Name</b>. Under <b>Shape</b>, press <b>Tables</b>, then <b>Graph</b>.' },
          { id: 'split', text: 'Find her home venue in the tables', cue: ['Home venue', 'Tables'],
            predict: { q: 'In the tables shape, a fan\u2019s home venue is Cedar Hall. Where are the words "Cedar Hall" stored?', options: ['In the fan\u2019s row', 'In the venues table. The fan\u2019s row holds an ID.', 'In both tables'], answer: 1, why: 'The fan\u2019s row holds venue_id = 3. The name sits once in venues, shared by every fan who points at it. Reading it takes a join.' },
            hint: 'Press <b>Home venue</b> under <b>Fact</b>, then <b>Tables</b> under <b>Shape</b>. The arrow joins the two halves.' },
          { id: 'edge', text: 'Find one of her orders in the graph', cue: ['An order', 'Graph'],
            predict: { q: 'In the graph shape, a fan bought a ticket to a show in 2023. Where does the year 2023 live?', options: ['On the fan\u2019s vertex', 'On the show\u2019s vertex', 'On the edge between them'], answer: 2, why: 'The year belongs to this one purchase. Edges can carry properties, so it sits on the BOUGHT edge. Another fan\u2019s edge to the same show has its own year.' },
            hint: 'Press <b>An order</b> under <b>Fact</b>, then <b>Graph</b> under <b>Shape</b>.' }
        ],
        check: { q: 'Cedar Hall is given a new name. In the document shape shown here, how many records hold the old name?', options: ['One, the record for the venue', 'One for every fan whose home venue it is', 'None. A document looks names up when it is read.'], answer: 1, why: 'This document stores the venue\u2019s name as text inside each fan. Every copy has to be found and rewritten. The tables and the graph hold the name once.' },
        takeaway: 'The facts are the same in all three shapes. What changes is which questions are cheap and how many places an update has to touch.',
        sim: simShapes
      },
      {
        id: 'locality', title: 'Everything in one read',
        body: `<p>A fan profile is a tree: one fan with lists of orders and follows, known as <span class="term">one-to-many</span> data. A document stores the tree as one run of bytes, while tables cut it into rows that land wherever there is room. Keeping related data together on disk is called <span class="term">locality</span>.</p>`,
        more: `<p>Locality has a price. The store normally loads the whole document even when you want one field, and a change to any part usually writes all of it back. Large documents that change often lose more than they gain.</p>
<p>The grid is a disk, and each square is one page. Fetch a profile and count the jumps.</p>`,
        tasks: [
          { id: 'doc', text: 'Fetch her whole profile from the document store', cue: 'Fetch',
            predict: { q: 'A fan\u2019s whole profile is one document: name, home venue, 6 orders, 2 follows. How many separate lookups does the profile screen need?', options: ['1. The document\u2019s pages sit side by side.', '4, one for each kind of fact', '10, one for each fact'], answer: 0, why: 'The document is one continuous run of bytes. One lookup finds its first page and the rest is read straight through.' },
            hint: 'Leave <b>Document</b> and <b>Whole profile</b> selected and press <b>Fetch</b>.' },
          { id: 'scatter', text: 'Fetch the whole profile from tables, with 12 or more orders', cue: ['Tables', 'Orders on file', 'Fetch'],
            predict: { q: 'The same fan stored as table rows, each sitting wherever there was room when it was inserted. How many lookups to load her whole profile?', options: ['1. The database gathers her rows first.', '4, one per table', 'One for every row she has'], answer: 2, why: 'Her fan row, her venue row, every order row and every follow row sit on different pages. With 12 orders that is 16 lookups. Clustering would win some back.' },
            hint: 'Press <b>Tables</b>, drag <b>Orders on file</b> to 12, keep <b>Whole profile</b> selected, then press <b>Fetch</b>.' },
          { id: 'field', text: 'From a document with 16 or more orders, fetch only the name', cue: ['Document', 'Orders on file', 'Name only', 'Fetch'],
            predict: { q: 'A fan\u2019s document has grown past 16 orders and fills several disk pages. A screen needs only her name. How many pages get read?', options: ['All of them', '1, the page holding her name', 'None. Names come from an index.'], answer: 0, why: 'A document store normally loads the whole document and then picks out the field. The bigger the document, the more you pay for a small read.' },
            hint: 'Press <b>Document</b>, drag <b>Orders on file</b> to 16, press <b>Name only</b>, then <b>Fetch</b>.' },
          { id: 'grow', text: 'Place one more order under each design and compare pages written', cue: ['Place one more order', 'Document', 'Tables'],
            predict: { q: 'A fan places one more order. One design keeps her profile as a multi-page document, the other as scattered rows. Which writes fewer pages?', options: ['The document. It is a single record.', 'The tables. One new row lands on one page.', 'Neither. One order is one page either way.'], answer: 1, why: 'A new row touches one page. A document is usually written back whole, so every page it spans is rewritten for one small change.' },
            hint: 'Press <b>Place one more order</b> and let it finish. Switch <b>Stored as</b> to the other option and press it again.' }
        ],
        takeaway: 'A document pays off when you read the whole thing at once. It costs you when you want a small piece of it or change it often.',
        sim: simLocality
      },
      {
        id: 'manytomany', title: 'One name, many copies',
        body: `<p>Many fans follow Moth Parade, and each fan follows many artists. That is a <span class="term">many-to-many</span> relationship, and no tree can hold it, because the artist does not belong inside any one fan. You either store the name once and point at it, or copy it.</p>`,
        more: `<div class="vs"><div><h4>Reference by ID</h4><ul><li class="good">The name is stored once. A rename is one write.</li><li class="bad">Every read needs a <span class="term">join</span>: a second lookup that turns the ID into a name.</li></ul></div>
<div><h4>Copy the name</h4><ul><li class="good">Reads need no join. The name is already there.</li><li class="bad">A rename must find and rewrite every copy. Miss one and it stays wrong until somebody notices.</li></ul></div></div>
<p>Storing each fact once and pointing at it is called <span class="term">normalization</span>. Keeping copies is <span class="term">denormalization</span>. Six fans follow the band here. A stadium act could have 40,000.</p>`,
        tasks: [
          { id: 'one', text: 'Rename the artist while fans store only its ID', cue: 'Rename the artist',
            predict: { q: 'Six fans follow one artist. Each fan record stores the artist\u2019s ID, and the name lives in one artists row. The artist renames. How many writes?', options: ['1', '6, one per fan', '7, the artist plus six fans'], answer: 0, why: 'Only the artists row holds the name. The six fan records hold ID 7, which did not change, so they show the new name on their next read.' },
            hint: 'Leave <b>Reference by ID</b> selected and press <b>Rename the artist</b>.' },
          { id: 'many', text: 'Rename it again with a copy in every fan record', cue: ['Copy the name', 'Rename the artist'],
            predict: { q: 'Six fan records each hold their own copy of an artist\u2019s name. The artist renames and an update job starts. Halfway through, what do the six records say?', options: ['All the old name, until the job finishes', 'Some the old name, some the new', 'All the new name'], answer: 1, why: 'Each copy is its own write, so the records change one at a time. Six writes where the ID design needed one.' },
            hint: 'Press <b>Copy the name</b>, then <b>Rename the artist</b>. Watch <b>Stale copies</b> count down.' },
          { id: 'stale', text: 'Crash the update job partway through a rename', cue: ['Copy the name', 'Update job crashes partway', 'Rename the artist'],
            predict: { q: 'An update job rewrites 6 copies of an artist\u2019s name, one write each, and crashes after 4. What does the database do about the other 2?', options: ['Rolls the 4 finished writes back', 'Marks the 2 as stale', 'Nothing. It cannot tell they are copies.'], answer: 2, why: 'To the database each copy is just text in a record. Nothing links them, so the two stale ones stay wrong until your own fix-up job finds them.' },
            hint: 'Stay on <b>Copy the name</b>. Tick <b>Update job crashes partway</b> and press <b>Rename the artist</b>. <b>Rerun the fix-up job</b> cleans up afterward.' },
          { id: 'join', text: 'Open a profile under each design and compare the lookups', cue: ['Open a profile', 'Reference by ID', 'Copy the name'],
            predict: { q: 'One fan record stores an artist\u2019s ID. Another stores a copy of the artist\u2019s name. Which takes more lookups to display?', options: ['The ID. It needs a second lookup for the name.', 'The copy. The record is larger.', 'Neither. Both are one lookup.'], answer: 0, why: 'An ID has to be turned into a name by a join, on every read. The copy is already there. That is what the single-write rename costs.' },
            hint: 'Press <b>Open a profile</b>, switch to the other design, and press it again.' }
        ],
        takeaway: 'Store a shared, changing fact once and you pay a join on every read. Copy it and you pay on every change, with wrong data whenever an update goes missing.',
        sim: simMany
      },
      {
        id: 'schema', title: 'Who checks the shape?',
        body: `<p>A <span class="term">schema</span> is the list of fields a record must have, and their types. With <span class="term">schema-on-write</span> the database checks it and refuses records that break it. With <span class="term">schema-on-read</span> the database stores anything, and the structure lives in the code that reads it.</p>`,
        more: `<p>Relational tables usually check on write. Document stores usually leave it to the reader.</p>
<p>The difference shows when a format changes. Stagelark stored ticket prices as text, <code>"$45"</code>, and now wants a number of cents. With schema-on-write you run a <span class="term">migration</span> that rewrites the existing rows. Afterward every row is uniform. With schema-on-read you start writing the new format today and touch nothing old. From then on, your reading code has to handle both formats for as long as old records exist.</p>`,
        tasks: [
          { id: 'migrate', text: 'Change the price format on the schema-on-write table', cue: 'Change the format',
            predict: { q: 'A schema-on-write table holds 6 shows with price stored as text. You change the column to a number of cents. What happens to the 6 existing rows?', options: ['Nothing. Only new rows use the new format.', 'All 6 are rewritten while the table is locked', 'Each converts later, when it is next read'], answer: 1, why: 'The table promises one shape for every row, so old rows must be converted. Here that locks out writes until the last row is done.' },
            hint: 'Leave <b>Schema on write</b> selected and press <b>Change the format</b>. Wait for the lock to clear.' },
          { id: 'reject', text: 'Send a show with no price to the schema-on-write table', cue: 'Add a bad record',
            predict: { q: 'A schema-on-write table says every show needs a price. The app sends a show with none. What does the database do?', options: ['Refuses the write', 'Stores it with an empty price', 'Stores it and logs a warning'], answer: 0, why: 'The check runs on the way in. The bad record never lands, and the bug shows up in the code that wrote it.' },
            hint: 'Stay on <b>Schema on write</b>, wait for any migration to finish, and press <b>Add a bad record</b>.' },
          { id: 'break', text: 'Under schema on read, change the format and read with new code', cue: ['Schema on read', 'Change the format', 'Read all'],
            predict: { q: 'A schema-on-read store holds 6 shows priced as text. New app code reads only the new price_cents field. How many of the 6 come back right?', options: ['All 6. The store converts old documents.', 'All 6. Readers fall back to the old field.', 'None. The field it asks for is not there.'], answer: 2, why: 'The store changed nothing. Old documents still hold the text field, and code that knows only the new field gets undefined from each one.' },
            hint: 'Press <b>Schema on read</b>, then <b>Change the format</b>, then <b>Read all</b>. Leave <b>Reader handles both formats</b> off.' },
          { id: 'both', text: 'Make every document readable without rewriting any', cue: ['Reader handles both formats', 'Read all'],
            predict: { q: 'Old documents hold price as text, new ones as a number. You teach the reader to handle both. How many stored documents get rewritten?', options: ['None', 'Only the old ones', 'All of them'], answer: 0, why: 'The reader tries the new field and falls back to parsing the old one. Storage is untouched. The fallback stays in the code as long as old documents do.' },
            hint: 'Under <b>Schema on read</b>, press <b>Change the format</b> if you have not yet. Tick <b>Reader handles both formats</b>, then press <b>Read all</b>.' }
        ],
        check: { q: 'A schema-on-read store accepted a show with no price field in March. When does anyone find out?', options: ['In March, when the write was refused', 'Whenever some code first reads that record and tries to use the number', 'Never. The store fills in missing fields in the background.'], answer: 1, why: 'Nothing checked the record on the way in. The error surfaces at read time, possibly months later and far from the code that wrote it.' },
        takeaway: 'Schema-on-write pays when the format changes and keeps the data uniform. Schema-on-read changes instantly and moves the work into every reader.',
        sim: simSchema
      },
      {
        id: 'declarative', title: 'Describe the result',
        body: `<p><span class="term">Imperative</span> code spells out the steps: start at the first row, test it, move to the next. A <span class="term">declarative</span> query, such as SQL, describes the result and leaves the steps to the database. That freedom lets the database find a faster way without anyone editing the query.</p>`,
        more: `<p>The database knows things your loop does not: which indexes exist, how many rows are likely to match, how many CPU cores are idle. Its <span class="term">query planner</span> estimates the cost of each possible plan and picks the cheapest. Add an <span class="term">index</span>, a sorted lookup structure on one column, and the same query text can run a different, faster plan.</p>
<p>The costs: you give up control, and a planner working from bad estimates can pick a slow plan. An index also takes space and slows down every insert.</p>
<p>Here a promoter wants every show that sold more than some number of tickets.</p>`,
        tasks: [
          { id: 'loop', text: 'Run the hand-written loop to the end', cue: 'Run the loop',
            predict: { q: 'A hand-written loop looks for shows that sold over 2,600 tickets. The table has 24 shows and 6 match. How many rows does the loop examine?', options: ['Only the 6 that match', 'All 24', 'About 12. It can stop halfway.'], answer: 1, why: 'Nothing tells the loop where the matches are. It has to test every row to find the six.' },
            hint: 'Press <b>Run the loop</b> and wait for it to reach the last row.' },
          { id: 'index', text: 'Add an index and run the same query', cue: ['Index on sold', 'Run the query'],
            predict: { q: 'You add an index on tickets sold and rerun the same SQL, text unchanged. 6 of 24 shows match. How many rows does the database examine?', options: ['6', '24. The query text did not change.'], answer: 0, why: 'The query never said how to find the rows. The planner sees the new index, jumps to the first match and fetches only those six.' },
            hint: 'Leave <b>4 workers</b> off. Tick <b>Index on sold</b>, then press <b>Run the query</b>.' },
          { id: 'stuck', text: 'With the index in place, run the loop again', cue: ['Index on sold', 'Run the loop'],
            predict: { q: 'An index on tickets sold now exists. You rerun the hand-written loop, unchanged. How many of the 24 rows does it examine?', options: ['6. The database routes the loop through the index.', '6, once the loop is recompiled', 'All 24, same as before'], answer: 2, why: 'The loop spells out its steps: visit every row. Nobody edited it, so the index sits unused.' },
            hint: 'Keep <b>Index on sold</b> ticked and press <b>Run the loop</b>.' },
          { id: 'flip', text: 'Widen the query until the planner drops the index', cue: ['Index on sold', 'Sold above', 'Run the query'],
            predict: { q: 'An index exists, but the query now matches 13 of 24 rows. A row fetched through the index costs 2 ticks. A row read in order costs 1. Which plan wins?', options: ['The index range. An index always beats a scan.', 'A full scan of all 24 rows'], answer: 1, why: 'Thirteen jumps at 2 ticks each, plus 2 to start, is 28. Reading all 24 rows in order is 24. The planner picks the cheaper plan.' },
            hint: 'Keep <b>Index on sold</b> ticked and <b>4 workers</b> off. Drag <b>Sold above</b> down to 2,000, then press <b>Run the query</b>.' }
        ],
        takeaway: 'A declarative query leaves the plan open, so the database can find a better one later without anyone editing the query.',
        sim: simDeclarative
      },
      {
        id: 'graph', title: 'Follow the edges',
        body: `<p>When the connections are the data, use a <span class="term">graph</span>: vertices (here, fans) and labeled edges (here, "invited" and "went with"). The typical question is a <span class="term">traversal</span>: start at one fan and keep following edges of one kind, to a depth you do not know in advance.</p>`,
        more: `<p>In SQL, each extra hop is another join of the edge table with itself. Two hops is one self-join, five hops is four, and the query text changes with the depth. Recursive SQL can express "any depth", but it is long and easy to get wrong. A graph query language states the pattern once, with the depth as a number.</p>
<p>Graphs cost you elsewhere. Totals over every record and table-style reports are usually clumsier there.</p>`,
        tasks: [
          { id: 'two', text: 'Run a 2-hop traversal from Ines', cue: 'Run traversal',
            predict: { q: 'A graph holds 12 fans and 19 edges. A traversal starts at one fan and follows "invited" edges for 2 hops. Which edges does the engine look at?', options: ['All 19, keeping the ones that match', 'Only edges attached to fans it has reached'], answer: 1, why: 'A graph engine finds a vertex\u2019s edges directly. The walk spreads outward from the start and never scans the rest of the graph.' },
            hint: 'Leave <b>Up to</b> at 2 hops and press <b>Run traversal</b>.' },
          { id: 'deep', text: 'Follow invites 4 hops deep and watch the SQL grow', cue: ['Up to', 'Run traversal'],
            predict: { q: 'You raise a traversal along "invited" edges from 2 hops to 4 or more. The graph query changes one number. What does SQL with fixed joins need?', options: ['Also one number changed', 'One query with a few more self-joins', 'One query per depth, all unioned together'], answer: 2, why: 'Each fixed-join query finds one exact depth. Four hops means 4 queries with 0, 1, 2 and 3 self-joins, unioned. Five hops adds a fifth.' },
            hint: 'Keep <b>Follow</b> on <b>invited</b>. Drag <b>Up to</b> to 4 hops and press <b>Run traversal</b>. The panel below shows both queries.' },
          { id: 'kind', text: 'Run once with each kind of edge from the same start', cue: ['Run traversal', 'invited', 'went with'],
            predict: { q: 'Same starting fan, same 2 hops. You switch from "invited" edges to "went with" edges. Who does the traversal reach?', options: ['A different set of fans', 'The same fans. Two hops is two hops.', 'Nobody. A graph holds one kind of edge.'], answer: 0, why: 'Edges carry labels, and a traversal follows one label at a time. One graph holds several relationships over the same fans.' },
            hint: 'Press <b>Run traversal</b> and let it finish. Switch <b>Follow</b> to the other kind and run again. Clicking a fan moves the start and resets this.' }
        ],
        check: { q: 'A SQL query with two self-joins of the edge table finds fans exactly 3 hops away. The requirement changes to "any number of hops". What has to change?', options: ['Nothing, as long as the edge table has an index', 'Add one more join and it covers every depth', 'The query itself. A fixed number of joins cannot express an unknown depth, so it needs a recursive query or a graph query.'], answer: 2, why: 'Each join adds exactly one hop. Unknown depth needs a query that repeats itself: recursive SQL, or a graph pattern with a variable-length edge.' },
        takeaway: 'If your questions are about paths of unknown length, store the relationships as edges and let the engine walk them.',
        sim: simGraph
      },
      {
        id: 'boss', kind: 'challenge', title: 'Pick the model',
        body: `<p>Three parts of Stagelark, three workloads. For each one, choose a data model, how to store the one-to-many part, and where shared names live, then run a month of traffic against it. No single design wins all three.</p>`,
        more: `<p>The report shows what reads cost, what updates cost and which consistency bugs appeared, along with the choice that caused each one. A <b>must have</b> that fails costs every star. Each other miss costs one star.</p>
<p>Costs use simple units: a <b>lookup</b> or <b>step</b> is one record fetched from wherever it lives, and a <b>round trip</b> is one request from the application to the database.</p>`,
        levels: [{ id: 'journal', title: 'Show recaps' }, { id: 'vouch', title: 'Presale chain' }, { id: 'gear', title: 'Venue calendar' }],
        sim: simBoss
      }
    ]
  });
})();
