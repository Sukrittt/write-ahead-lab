/* Chapter 10: Batch processing. Dataset throughout: Stagelark's show-page views and ticket orders. */
(function () {
  'use strict';
  const D = Lab.draw;
  /* string hash with a final mix, so `hash mod small number` spreads keys evenly */
  function hashStr(s) { let h = 2166136261; for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); } h ^= h >>> 16; h = Math.imul(h, 0x85ebca6b); h ^= h >>> 13; h = Math.imul(h, 0xc2b2ae35); h ^= h >>> 16; return h >>> 0; }
  const fmtGB = g => (g < 1 ? Math.round(g * 1000) + ' MB' : (Math.round(g * 10) / 10) + ' GB');
  const fmtMin = m => (Math.round(m * 10) / 10) + ' min';

  /* ---------- station 1: small tools joined by pipes (2D) ---------- */
  const VIEWS_LOG = [
    '08:01 200 /show/lanterns f3', '08:01 200 /static/app.css f3', '08:02 200 /show/moth-choir f7', '08:02 200 /static/app.css f7',
    '08:03 200 /show/lanterns f1', '08:04 500 /show/glass-owls f7', '08:04 200 /static/app.css f1', '08:05 200 /show/dune-radio f2',
    '08:06 200 /show/lanterns f9', '08:06 500 /show/glass-owls f4', '08:07 200 /show/moth-choir f2', '08:08 200 /static/app.css f9',
    '08:09 500 /show/glass-owls f4', '08:09 200 /show/dune-radio f5', '08:10 200 /show/moth-choir f5', '08:11 200 /show/lanterns f6',
    '08:12 500 /show/glass-owls f8', '08:12 200 /show/pine-static f8'
  ];
  const lead = s => parseInt(s, 10) || 0;
  const isOk = s => (' ' + s + ' ').indexOf(' 200 ') >= 0, isShow = s => s.indexOf('/show/') >= 0;
  const TOOLS = {
    ok: { label: 'grep " 200 "', keep: isOk, run: L => L.filter(isOk) },
    show: { label: 'grep /show/', keep: isShow, run: L => L.filter(isShow) },
    cut: { label: 'cut path', run: L => L.map(s => { const p = s.trim().split(/\s+/); return p.length >= 4 ? p[2] : s; }) },
    sort: { label: 'sort', run: L => L.slice().sort() },
    uniq: { label: 'uniq -c', run: L => { const out = []; let prev = null, n = 0; L.forEach(s => { if (s === prev) n++; else { if (prev !== null) out.push(n + ' ' + prev); prev = s; n = 1; } }); if (prev !== null) out.push(n + ' ' + prev); return out; } },
    sortn: { label: 'sort -rn', run: L => L.map((s, i) => [s, i]).sort((a, b) => (lead(b[0]) - lead(a[0])) || (a[1] - b[1])).map(p => p[0]) },
    head: { label: 'head -3', keep: (s, i) => i < 3, run: L => L.slice(0, 3) }
  };
  function simPipes(stage, lab) {
    const EXPECT = '4 /show/lanterns\n3 /show/moth-choir\n2 /show/dune-radio', MAXP = 8;
    let pipe = [], outs = [], sel = -1, fade = 1;
    const keyOf = s => s.replace(/^\d+ /, '');
    const dupKey = L => { const seen = {}; let d = null; L.forEach(s => { const k = keyOf(s); if (seen[k]) d = k; seen[k] = 1; }); return d; };
    function recompute() { outs = []; let cur = VIEWS_LOG; pipe.forEach(id => { cur = TOOLS[id].run(cur); outs.push(cur); }); }
    lab.canvas({
      height: 348,
      draw(ctx, w, h, t, dt) {
        fade = Math.min(1, fade + dt * 5);
        if (sel >= pipe.length) sel = pipe.length - 1;
        const th = lab.theme(), tool = sel >= 0 ? TOOLS[pipe[sel]] : null, outL = sel < 0 ? VIEWS_LOG : outs[sel], inL = sel <= 0 ? VIEWS_LOG : outs[sel - 1];
        const two = w >= 560 && !!tool, xo = two ? Math.round(w * 0.5) + 12 : 14, lh = 16, y0 = 60;
        D.text(ctx, tool ? 'stage ' + (sel + 1) + ' of ' + pipe.length + ':  ' + tool.label : 'views.log, the input file', 14, 18, { align: 'left', size: 12, weight: 600 });
        const cnt = n => n + (n === 1 ? ' line' : ' lines');
        if (two) {
          D.text(ctx, 'in \u00b7 ' + cnt(inL.length), 14, 40, { align: 'left', size: 11, color: 'muted' });
          ctx.strokeStyle = th.line; ctx.lineWidth = 1; ctx.beginPath(); ctx.moveTo(w * 0.5, 32); ctx.lineTo(w * 0.5, h - 10); ctx.stroke();
          inL.forEach((s, i) => {
            const kept = !tool.keep || tool.keep(s, i), y = y0 + i * lh;
            ctx.globalAlpha = kept ? 0.9 : 0.45; D.text(ctx, s, 14, y, { align: 'left', size: 11, color: 'muted' });
            if (!kept) { ctx.strokeStyle = th.muted; ctx.beginPath(); ctx.moveTo(14, y); ctx.lineTo(14 + ctx.measureText(s).width, y); ctx.stroke(); }
            ctx.globalAlpha = 1;
          });
        }
        D.text(ctx, (tool ? 'out' : 'read-only') + ' \u00b7 ' + cnt(outL.length), xo, 40, { align: 'left', size: 11, color: 'muted' });
        const dups = {}; if (tool === TOOLS.uniq) { const seen = {}; outL.forEach(s => { const k = keyOf(s); if (seen[k]) dups[k] = 1; seen[k] = 1; }); }
        ctx.globalAlpha = fade;
        if (!outL.length) D.text(ctx, '(no lines came out)', xo, y0, { align: 'left', size: 11, color: 'warn' });
        outL.forEach((s, i) => D.text(ctx, s, xo, y0 + i * lh, { align: 'left', size: 11, color: dups[keyOf(s)] ? 'bad' : 'ink' }));
        ctx.globalAlpha = 1;
      }
    });
    const pal = lab.controls();
    Object.keys(TOOLS).forEach(id => pal.button(TOOLS[id].label, () => add(id)));
    const chips = lab.controls();
    const edit = lab.controls();
    edit.button('Remove last stage', () => { if (!pipe.length) return; pipe.pop(); recompute(); sel = pipe.length - 1; fade = 0; paint(); });
    edit.button('Clear the pipeline', () => { pipe = []; recompute(); sel = -1; fade = 0; paint(); log.add('Pipeline cleared. views.log is exactly as it was.', 'ink'); });
    const tiles = lab.tiles(), tIn = tiles.tile('Input file', '18 lines, untouched'), tSt = tiles.tile('Stages', '0'), tOut = tiles.tile('Lines out', '18');
    const log = lab.log();
    function paint() {
      chips.el.innerHTML = '';
      const mk = (label, i) => { const b = chips.button(label, () => { sel = i; fade = 0; if (pipe.length >= 2 && i < pipe.length - 1) lab.done('inspect'); paint(); }); if (sel === i) b.classList.add('on'); if (i < Math.max(pipe.length - 1, 0)) b.dataset.cue = 'earlier stage'; };
      mk('views.log \u00b7 ' + VIEWS_LOG.length, -1);
      pipe.forEach((id, i) => mk('| ' + TOOLS[id].label + ' \u00b7 ' + outs[i].length, i));
      tIn.set('18 lines, untouched', 'ok'); tSt.set(String(pipe.length)); tOut.set(String(pipe.length ? outs[pipe.length - 1].length : VIEWS_LOG.length));
    }
    function add(id) {
      if (pipe.length >= MAXP) { log.add('Eight stages is the limit here. Remove one first.', 'warn'); return; }
      const before = pipe.length ? outs[pipe.length - 1] : VIEWS_LOG;
      pipe.push(id); recompute(); sel = pipe.length - 1; fade = 0;
      const out = outs[sel], tool = TOOLS[id]; let msg = tool.label + ': ' + before.length + ' lines in, ' + out.length + ' out.', tone = 'ink';
      if (id === 'uniq') {
        const d = dupKey(out);
        if (d) { msg += ' uniq -c only merges lines that sit next to each other. The input was not sorted, so ' + d + ' appears more than once.'; tone = 'bad'; lab.done('broken'); }
        else msg += ' Equal lines were neighbors, so each one collapsed into a single line with its count in front.';
      } else if ((id === 'ok' || id === 'show') && before.length && !out.length) { msg += ' Nothing matched. An earlier stage already removed the text this one looks for.'; tone = 'warn'; }
      else if (id === 'cut') msg += ' Every line is now just its path field.';
      else if (id === 'sort') msg += ' Equal lines are now next to each other.';
      else if (id === 'sortn') msg += ' Ordered by the number at the start of each line, largest first.';
      if (out.join('\n') === EXPECT) { msg += ' That is the report: the three most served show pages.'; tone = 'ok'; lab.done('top3'); }
      else if (id === 'head') {
        const txt = out.join(' ');
        if (txt.indexOf('glass-owls') >= 0) msg += ' glass-owls is in the top 3, and it only ever returned errors. Filter on status first.';
        else if (txt.indexOf('app.css') >= 0) msg += ' A stylesheet is in the top 3. Keep only /show/ lines.';
        else msg += ' These are the first 3 lines. They are the top 3 only if the lines before were counted and sorted by count.';
        tone = 'warn';
      }
      log.add(msg, tone); paint();
    }
    recompute(); paint();
  }

  /* ---------- station 2: map, shuffle, reduce (3D) ---------- */
  function simMR(stage, lab) {
    const s = lab.scene3d({ height: 400, camera: [-0.5, 11.8, 8.2], target: [-0.5, 0, 0.2] });
    if (!s) return;
    const KEYS = ['dune', 'lanterns', 'moth', 'owls', 'pine'], COL = { moth: 'accent', lanterns: 'hot', owls: 'accent2', dune: 'warn', pine: 'ok' };
    const SPLITS = [['lanterns', 'moth', 'lanterns', 'dune'], ['owls', 'lanterns', 'moth', 'pine'], ['dune', 'moth', 'lanterns', 'owls']];
    const MZ = [-3, 0, 3], RZ = { 1: [0], 2: [-2.1, 2.1], 3: [-3, 0, 3] }, TOTAL = { moth: 3, lanterns: 4, owls: 2, dune: 2, pine: 1 };
    const moving = [], bars = [], wires = [], rbase = [], rlabels = [], tweens = [], doneR = {};
    let R = 2, phase = 0, busy = false, auto = false, gen = 0, local = true, moved = 0, shuffled = 0;
    const part = key => hashStr(key) % R, keysOf = p => KEYS.filter(k => part(k) === p);
    const rowZ = key => { const p = part(key), ks = keysOf(p); return RZ[R][p] + (ks.indexOf(key) - (ks.length - 1) / 2) * 0.62; };
    MZ.forEach((z, m) => {
      s.box({ size: [2.1, 0.12, 1.7], pos: [-4.5, 0.06, z], color: 'muted', opacity: 0.45 });
      s.box({ size: [2.1, 0.12, 1.7], pos: [-2.3, 0.06, z], color: 'accent', opacity: 0.28 });
      SPLITS[m].forEach((key, i) => s.box({ size: [0.36, 0.36, 0.36], pos: [-5.2 + i * 0.46, 0.3, z], color: COL[key] }));
      s.label('machine ' + (m + 1), [-3.4, 0.2, z - 1.2], { tone: 'plain' });
    });
    /* keep the whole floor in view on narrow screens by backing the camera away */
    const T = s.THREE, tgt = new T.Vector3(-0.5, 0, 0.2), off = new T.Vector3(), baseLen = Math.hypot(11.8, 8);
    function fly(mesh, to, dur, arc, delay, onDone) { tweens.push({ mesh, to: s.vec(to), from: null, t: -delay / dur, dur, arc, onDone }); }
    s.onFrame((t, dt) => {
      const aspect = (s.el.clientWidth || 600) / (s.el.clientHeight || 400);
      off.copy(s.camera.position).sub(tgt).setLength(baseLen * Math.max(1, 1.52 / aspect)); s.camera.position.copy(tgt).add(off);
      for (let i = tweens.length - 1; i >= 0; i--) {
        const tw = tweens[i]; tw.t += dt / tw.dur; if (tw.t < 0) continue;
        if (!tw.from) tw.from = tw.mesh.position.clone();
        const k = Lab.ease(Math.min(tw.t, 1)); tw.mesh.position.lerpVectors(tw.from, tw.to, k); tw.mesh.position.y += Math.sin(k * Math.PI) * tw.arc;
        if (tw.t >= 1) { tweens.splice(i, 1); if (tw.onDone) tw.onDone(); }
      }
    });
    function buildReducers() {
      wires.concat(rbase).forEach(o => s.remove(o)); wires.length = 0; rbase.length = 0;
      rlabels.forEach(L => L.remove()); rlabels.length = 0;
      for (let p = 0; p < R; p++) {
        const z = RZ[R][p], n = Math.max(keysOf(p).length, 1);
        rbase.push(s.box({ size: [2.3, 0.12, n * 0.62 + 0.5], pos: [1.5, 0.06, z], color: 'accent2', opacity: 0.3 }));
        MZ.forEach(mz => wires.push(s.line([-1.25, 0.14, mz], [0.35, 0.14, z], { opacity: 0.35 })));
        const L = s.label('reducer ' + p, [3.75, 0.3, z]); L.el.style.whiteSpace = 'pre'; L.el.style.textAlign = 'left'; rlabels.push(L);
      }
    }
    function paintLabels() {
      rlabels.forEach((L, p) => {
        const ks = keysOf(p); let txt = 'reducer ' + p;
        if (phase >= 2) txt += ks.length ? '\n' + ks.map(k => k + (phase === 3 ? ' ' + TOTAL[k] : ' [' + new Array(TOTAL[k]).fill(1).join(',') + ']')).join('\n') : '\n(no keys)';
        L.set(txt); L.tone(phase === 3 ? 'ok' : '');
      });
    }
    function paint() {
      stepBtn.textContent = ['Run the mappers', 'Shuffle', 'Reduce', 'Start over'][phase];
      tStage.set(['input only', 'mapped', 'shuffled and sorted', 'reduced'][phase], phase === 3 ? 'ok' : '');
      tShuf.set(shuffled + ' of 12'); tMoved.set(String(moved), moved ? 'warn' : 'ok'); paintLabels();
    }
    function advance(to) { phase = to; busy = false; paint(); if (auto && phase < 3) step(); else auto = false; }
    function runMap() {
      busy = true; let left = 12;
      SPLITS.forEach((recs, m) => {
        const mm = local ? m : (m + 1) % 3;
        recs.forEach((key, i) => {
          const c = s.box({ size: [0.36, 0.36, 0.36], pos: [-5.2 + i * 0.46, 0.3, MZ[m]], color: COL[key] }); c.userData.key = key; moving.push(c);
          fly(c, [-3.0 + i * 0.46, 0.3, MZ[mm]], 0.55, local ? 0.7 : 1.6, m * 0.22 + i * 0.12, () => {
            if (!local) { moved++; tMoved.set(String(moved), 'warn'); }
            if (--left) return;
            log.add('Each mapper read its block one record at a time and emitted a pair (show, 1) for every order. The blocks themselves are unchanged.', 'ink');
            if (!local) { log.add('No mapper ran next to its block, so all 12 input records crossed the network before any work started. At real sizes that is the whole dataset.', 'bad'); lab.done('remote'); }
            else log.add('Every mapper ran on the machine that stores its block. No input crossed the network.', 'ok');
            advance(1);
          });
        });
      });
    }
    function runShuffle() {
      busy = true; let left = moving.length; const idx = {};
      moving.forEach((c, i) => {
        const key = c.userData.key, j = idx[key] = (idx[key] || 0) + 1;
        fly(c, [0.8 + (j - 1) * 0.45, 0.3, rowZ(key)], 0.7, 1.5, i * 0.09, () => {
          shuffled++; tShuf.set(shuffled + ' of 12');
          if (--left) return;
          log.add('Shuffle: each pair went to reducer hash(key) mod ' + R + '. Pairs with the same key always pick the same reducer, and each reducer gets its keys in sorted order.', 'accent');
          advance(2);
        });
      });
    }
    function runReduce() {
      busy = true; const my = gen;
      for (let p = 0; p < R; p++) lab.after(p * 0.4, () => {
        if (my !== gen) return;
        keysOf(p).forEach(key => {
          for (let i = moving.length - 1; i >= 0; i--) if (moving[i].userData.key === key) { s.remove(moving[i]); moving.splice(i, 1); }
          const n = TOTAL[key]; bars.push(s.box({ size: [n * 0.45 - 0.09, 0.36, 0.36], pos: [0.8 + (n - 1) * 0.225, 0.3, rowZ(key)], color: COL[key] }));
        });
        const ks = keysOf(p);
        log.add('Reducer ' + p + (ks.length ? ' was called once per key and added up the 1s: ' + ks.map(k => k + ' ' + TOTAL[k]).join(', ') + '.' : ' received no keys. Its output file is empty.'), 'ok');
      });
      lab.after(R * 0.4 + 0.1, () => {
        if (my !== gen) return;
        doneR[R] = 1; lab.done('run'); if (Object.keys(doneR).length >= 2) lab.done('rekey');
        advance(3);
      });
    }
    function step() { if (busy) return; if (phase === 0) runMap(); else if (phase === 1) runShuffle(); else if (phase === 2) runReduce(); else reset(); }
    function reset() {
      gen++; tweens.length = 0; moving.concat(bars).forEach(o => s.remove(o)); moving.length = 0; bars.length = 0;
      phase = 0; busy = false; auto = false; moved = 0; shuffled = 0; buildReducers(); paint();
    }
    const bar = lab.controls();
    const stepBtn = bar.button('Run the mappers', step, 'primary');
    bar.button('Run all three steps', () => { if (busy) return; if (phase === 3) reset(); auto = true; step(); });
    bar.button('Reset', reset);
    const bar2 = lab.controls();
    bar2.choice('Reducers', [{ value: 1, label: '1' }, { value: 2, label: '2' }, { value: 3, label: '3' }], 2, v => { R = v; reset(); });
    bar2.toggle('Start each mapper on the machine that stores its block', true, v => { local = v; reset(); });
    const tiles = lab.tiles(), tStage = tiles.tile('Stage'), tShuf = tiles.tile('Pairs through the shuffle'), tMoved = tiles.tile('Input records sent over the network');
    const log = lab.log();
    const sw = (tok, name) => '<span style="color:var(--' + tok + ')">\u25a0</span> ' + name;
    lab.note('Each machine stores one block of the orders file (grey pad) and runs a mapper (blue pad). One cube is one ticket order: ' + KEYS.map(k => sw(COL[k], k)).join(' &nbsp;') + '.');
    buildReducers(); paint();
  }

  /* ---------- station 3: sort-merge join (2D) ---------- */
  function simSortJoin(stage, lab) {
    const ORDERS = [['f3', 'lanterns'], ['f1', 'moth'], ['f7', 'dune'], ['f3', 'owls'], ['f5', 'lanterns'], ['f1', 'lanterns'], ['f8', 'pine'], ['f3', 'moth'], ['f7', 'lanterns'], ['f5', 'dune']];
    const FANS = [['f1', 'Oslo'], ['f3', 'Lima'], ['f5', 'Kobe'], ['f7', 'Lima']];
    const recs = ORDERS.map((v, i) => ({ kind: 'v', user: v[0], val: v[1], ord: i, a: i })).concat(FANS.map((u, i) => ({ kind: 'p', user: u[0], val: u[1], ord: 100 + i, a: i })));
    recs.forEach(r => { r.lane = hashStr(r.user) % 2; });
    let secondary = true, phase, k, lanes, ptr, cur, lastRow, out, maxHeld, dropped, auto;
    function reset() {
      phase = 0; k = 0; ptr = [0, 0]; cur = [{ user: null, profile: null, buf: [] }, { user: null, profile: null, buf: [] }]; lastRow = [null, null]; out = []; maxHeld = 0; dropped = 0; auto = false;
      lanes = [0, 1].map(L => recs.filter(r => r.lane === L).sort((a, b) => (a.user < b.user ? -1 : a.user > b.user ? 1 : 0) || (secondary ? (a.kind === b.kind ? 0 : a.kind === 'p' ? -1 : 1) : 0) || (a.ord - b.ord)));
      lanes.forEach(list => list.forEach((r, i) => { r.slot = i; r.done = false; r.drop = false; }));
      if (tShuf) { tShuf.set('0'); tHeld.set('0'); tOut.set('0'); stepBtn.textContent = 'Shuffle and sort'; }
    }
    function emit(view, country) { if (out.length < 12) out.push(view.val + ' \u00b7 ' + country); tOut.set(String(out.length), 'ok'); }
    function flush(L) {
      const c = cur[L];
      if (c.buf.length) { dropped += c.buf.length; c.buf.forEach(r => { r.drop = true; }); log.add('Reducer ' + L + ': the group for ' + c.user + ' ended and no profile ever came. Its ' + c.buf.length + ' buffered order' + (c.buf.length > 1 ? 's are' : ' is') + ' dropped (inner join).', 'warn'); c.buf = []; }
    }
    function process(L) {
      const rows = lanes[L]; if (ptr[L] >= rows.length) return;
      const r = rows[ptr[L]++]; let c = cur[L];
      if (r.user !== c.user) { flush(L); c = cur[L] = { user: r.user, profile: null, buf: [] }; }
      if (r.kind === 'p') {
        c.profile = r.val;
        if (c.buf.length) { log.add('Reducer ' + L + ': the profile for ' + r.user + ' arrived last. ' + c.buf.length + ' orders were held in memory waiting for it.', 'bad'); c.buf.forEach(v => emit(v, r.val)); c.buf = []; }
      } else if (c.profile) emit(r, c.profile);
      else if (secondary) { r.drop = true; dropped++; log.add('Reducer ' + L + ': an order by ' + r.user + ' arrived with no profile before it. With profiles sorted first, that means there is none. The order is dropped (inner join).', 'warn'); }
      else c.buf.push(r);
      r.done = true; lastRow[L] = r;
      maxHeld = Math.max(maxHeld, (c.profile ? 1 : 0) + c.buf.length); tHeld.set(String(maxHeld), maxHeld > 1 ? 'bad' : 'ok');
      if (ptr[L] >= rows.length) flush(L);
    }
    function step() {
      if (phase === 0) { phase = 1; stepBtn.textContent = 'Reduce the next record'; return; }
      if (phase === 2) { reset(); log.add('Reset. The two input files are unchanged, so the job can run again.', 'ink'); return; }
      if (k < 1) return;
      process(0); process(1);
      if (ptr[0] >= lanes[0].length && ptr[1] >= lanes[1].length) {
        phase = 2; auto = false; stepBtn.textContent = 'Start over';
        log.add('Done. ' + out.length + ' joined rows, ' + dropped + ' order without a profile dropped. The most records any reducer held at once: ' + maxHeld + '.', maxHeld > 1 ? 'warn' : 'ok');
        if (secondary) lab.done('join'); else if (maxHeld >= 3) lab.done('buffer');
      }
    }
    lab.canvas({
      height: 336,
      draw(ctx, w, h, t, dt) {
        if (phase >= 1 && k < 1) {
          k = Math.min(1, k + dt / 0.8);
          if (k >= 1) { tShuf.set(String(recs.length)); lab.done('shuffle'); log.add('Shuffle: all 14 records were sent to reducer hash(fan id) mod 2 and sorted by fan id' + (secondary ? ', profile first within each fan.' : '. Within one fan they are in arrival order, and here the profile comes last.'), 'accent'); }
        }
        const colX = [w * 0.18, w * 0.5, w * 0.82], bw = Math.min(124, w * 0.3), rh = 22, y0 = 62, e = Lab.ease(k), ready = phase >= 1 && k >= 1;
        const heads = !ready ? [['orders', '10 of 40 million'], ['fan profiles', '4 of 6 million'], ['joined output', '']] : [['reducer 0', 'sorted by fan'], ['reducer 1', 'sorted by fan'], ['joined output', 'show \u00b7 city']];
        heads.forEach((hd, i) => { D.text(ctx, hd[0], colX[i], 16, { size: 11, weight: 600 }); D.text(ctx, hd[1], colX[i], 32, { size: 10.5, color: 'muted' }); });
        recs.forEach(r => {
          const x = Lab.lerp(colX[r.kind === 'v' ? 0 : 1], colX[r.lane], e), y = Lab.lerp(y0 + r.a * rh, y0 + r.slot * rh, e), buffered = cur[r.lane].buf.indexOf(r) >= 0, p = r.kind === 'p';
          ctx.globalAlpha = r.done && !buffered ? 0.42 : 1;
          D.box(ctx, x - bw / 2, y - 9, bw, 18, { r: 5, fill: p ? 'accent' : buffered ? 'panel2' : 'panel', stroke: r.drop ? 'bad' : buffered ? 'warn' : r === lastRow[r.lane] ? 'hot' : p ? 'accent' : 'line', width: buffered || r === lastRow[r.lane] ? 2 : 1.5, label: r.user + (p ? ' \u2192 ' : ' ') + r.val, size: 10.5, ink: p ? 'accent-ink' : 'ink' });
          ctx.globalAlpha = 1;
        });
        out.forEach((s2, i) => D.box(ctx, colX[2] - bw / 2, y0 + i * rh - 9, bw, 18, { r: 5, stroke: 'ok', label: s2, size: 10.5 }));
        if (ready) [0, 1].forEach(L => {
          const c = cur[L];
          D.text(ctx, c.profile ? 'holds ' + c.user + ' \u2192 ' + c.profile : 'holds no profile', colX[L], h - 34, { size: 10.5, color: 'muted' });
          if (c.buf.length) D.text(ctx, c.buf.length + (c.buf.length > 1 ? ' orders waiting' : ' order waiting'), colX[L], h - 18, { size: 10.5, color: 'bad' });
        });
      }
    });
    const bar = lab.controls();
    const stepBtn = bar.button('Shuffle and sort', step, 'primary');
    bar.button('Run to the end', () => { if (phase === 2) reset(); auto = true; if (phase === 0) step(); });
    bar.button('Reset', () => reset());
    bar.toggle('Sort each fan\u2019s profile ahead of their orders', true, v => { secondary = v; reset(); });
    const tiles = lab.tiles(), tShuf = tiles.tile('Records through the shuffle', '0'), tHeld = tiles.tile('Most records held by a reducer', '0'), tOut = tiles.tile('Joined rows', '0');
    const log = lab.log();
    lab.every(0.42, () => { if (auto && phase < 2) step(); });
    reset();
  }

  /* ---------- station 4: broadcast and partitioned hash joins (2D) ---------- */
  function joinPlan(strat, gb, copart) {
    if (strat === 'sort') return { net: 300 + gb, mem: 0.1, out: 'ok' };
    if (strat === 'broadcast') return { net: 3 * gb, mem: gb, out: gb > 2 ? 'oom' : 'ok' };
    return { net: gb, mem: gb / 3, out: gb / 3 > 2 ? 'oom' : copart ? 'ok' : 'wrong' };
  }
  function simHashJoin(stage, lab) {
    const SIZES = [0.01, 0.1, 0.5, 1, 4, 16], net = lab.packets();
    let run = null, last = null, acc = 0, seenSort = false;
    const cfgNow = () => ({ strat: strat.value, gb: SIZES[Lab.clamp(size.value, 0, 5)], copart: copart.value });
    function cancel() { run = null; last = null; net.clear(); tNet.set('\u2013'); tMem.set('\u2013'); tOut.set('\u2013'); }
    function start() {
      if (run) return; const c = cfgNow(); net.clear(); last = null; acc = 0;
      run = { p: 0, n: 0, c, plan: joinPlan(c.strat, c.gb, c.copart) }; tNet.set('\u2026'); tMem.set('\u2026'); tOut.set('running', 'accent');
    }
    function finish() {
      const r = run, c = r.c, pl = r.plan, sz = fmtGB(c.gb); run = null; last = r;
      tNet.set(pl.out === 'oom' && c.strat !== 'sort' ? fmtGB(pl.net) : fmtGB(pl.net), pl.net > 50 ? 'warn' : 'ok');
      tMem.set(c.strat === 'sort' ? 'small' : fmtGB(pl.mem) + ' of 2 GB', pl.mem > 2 ? 'bad' : 'ok');
      tOut.set(pl.out === 'ok' ? 'correct' : pl.out === 'oom' ? 'out of memory' : 'wrong output', pl.out === 'ok' ? 'ok' : 'bad');
      if (c.strat === 'sort') { seenSort = true; log.add('Sort-merge: all 300 GB of views and the ' + sz + ' table went through the shuffle. It works at any table size, and it moves and sorts the most data.', 'ink'); }
      else if (c.strat === 'broadcast') {
        if (pl.out === 'oom') { log.add('Broadcast: a ' + sz + ' hash table does not fit in a mapper with 2 GB. Every mapper failed before it read a single view.', 'bad'); lab.done('oom'); }
        else { log.add('Broadcast: each of the 3 mappers loaded its own copy of the ' + sz + ' table, ' + fmtGB(pl.net) + ' over the network in total. The 300 GB of views never left their machines.', 'ok'); if (seenSort) lab.done('broadcast'); }
      } else if (pl.out === 'oom') log.add('Partitioned: even one third of the table, ' + fmtGB(pl.mem) + ', is more than a mapper\u2019s 2 GB.', 'bad');
      else if (pl.out === 'wrong') { log.add('Partitioned: each mapper loaded one third of the table, but the views were not split by the same rule. About two thirds of the views looked for a show that sat in another slice. The job finished without an error and its output is wrong.', 'bad'); lab.done('mismatch'); }
      else { log.add('Partitioned: partition i of the views can only match partition i of the table, so each mapper held just ' + fmtGB(pl.mem) + '. No shuffle.', 'ok'); if (c.gb >= 4) lab.done('copart'); }
    }
    lab.canvas({
      height: 306,
      draw(ctx, w, h, t, dt) {
        const th = lab.theme(), cx = [w / 6, w / 2, w * 5 / 6], mw = Math.min(w / 3 - 12, 176), c = cfgNow(), v = run || last, tw = Math.min(190, w * 0.52);
        const yM = 62, hM = 128, yBand = 204, yOut = 246, sortMode = c.strat === 'sort';
        if (run) {
          run.p += dt / 2.8; acc += dt;
          const st = run.c.strat, i = run.n % 3;
          if (acc > 0.11 && net.list.length < 36) {
            acc = 0; run.n++;
            if (st === 'sort') {
              const to = { x: cx[(i + run.n) % 3], y: yOut + 6 }, mid = { x: cx[i], y: yBand + 13 };
              net.send({ from: { x: cx[i], y: yM + hM - 14 }, to: mid, dur: 0.35, color: 'accent2', onArrive() { net.send({ from: mid, to, dur: 0.45, color: 'accent2' }); } });
              if (run.n % 4 === 0) net.send({ from: { x: w / 3, y: 48 }, to: { x: w / 3, y: yBand + 13 }, dur: 0.6, color: 'accent' });
            } else if (run.p < 0.38) net.send({ from: { x: st === 'part' ? w / 2 + (i - 1) * tw / 3 : w / 2, y: 44 }, to: { x: cx[i], y: yM + 31 }, dur: 0.4, color: 'accent' });
            else if (run.plan.out !== 'oom') net.send({ from: { x: cx[i], y: yM + hM - 14 }, to: { x: cx[i], y: yOut + 6 }, dur: 0.45, color: run.plan.out === 'wrong' && run.n % 3 ? 'bad' : 'accent2' });
          }
          if (run.p >= (run.plan.out === 'oom' ? 0.55 : 1)) finish();
        }
        net.update(dt);
        D.box(ctx, w / 2 - tw / 2, 8, tw, 36, { fill: 'accent', stroke: 'accent', label: 'shows table', sub: fmtGB(c.gb) + (c.strat === 'part' ? ', in 3 slices' : ''), ink: 'accent-ink', subInk: 'accent-ink' });
        if (c.strat === 'part') { ctx.strokeStyle = th['accent-ink']; ctx.lineWidth = 1; [-1, 1].forEach(q => { ctx.beginPath(); ctx.moveTo(w / 2 + q * tw / 6, 10); ctx.lineTo(w / 2 + q * tw / 6, 42); ctx.stroke(); }); }
        const vv = run || last;
        cx.forEach((x0, i) => {
          const x = x0 - mw / 2, load = vv ? (run ? Math.min(run.p / 0.38, 1) : 1) : 0, inMem = vv && vv.c.strat !== 'sort', oom = inMem && vv.plan.out === 'oom' && load >= 1;
          D.box(ctx, x, yM, mw, hM, { fill: 'panel', stroke: oom ? 'bad' : 'line', width: oom ? 2 : 1.5 });
          D.text(ctx, 'mapper ' + (i + 1), x0, yM + 14, { size: 11, weight: 600 });
          const gx = x + 10, gw = mw - 20, frac = inMem ? Math.min(vv.plan.mem / 2, 1) * load : 0;
          D.rrect(ctx, gx, yM + 26, gw, 10, 4); ctx.fillStyle = th.panel2; ctx.fill();
          if (frac > 0) { D.rrect(ctx, gx, yM + 26, Math.max(gw * frac, 4), 10, 4); ctx.fillStyle = vv.plan.mem > 2 ? th.bad : th.accent; ctx.fill(); }
          D.text(ctx, !vv ? 'memory idle' : !inMem ? 'memory: small' : oom ? 'needs ' + fmtGB(vv.plan.mem) : fmtGB(vv.plan.mem * load) + ' of 2 GB', x0, yM + 48, { size: 10.5, color: oom ? 'bad' : 'muted' });
          D.box(ctx, x + 8, yM + 62, mw - 16, 56, { fill: 'panel2', stroke: false, label: 'views block', sub: '100 GB', size: 11 });
          const res = last ? last.plan.out : null;
          D.box(ctx, x, yOut, mw, 40, { stroke: res === 'ok' ? 'ok' : res ? 'bad' : 'line', label: (sortMode ? 'reducer ' : 'output ') + (i + 1), sub: res === 'ok' ? 'joined' : res === 'wrong' ? '67% unmatched' : res === 'oom' ? 'nothing' : (sortMode ? 'merge join' : 'local file'), size: 11, subInk: res === 'ok' ? 'ok' : res ? 'bad' : 'muted' });
        });
        D.box(ctx, 8, yBand, w - 16, 26, { fill: sortMode ? 'panel' : 'bg', stroke: sortMode ? 'accent' : 'line', dash: sortMode ? null : [4, 4], label: sortMode ? 'shuffle: sort everything by show id' : 'no shuffle', size: 11, ink: sortMode ? 'accent' : 'muted' });
        net.draw(ctx);
      }
    });
    const bar = lab.controls();
    const strat = bar.choice('', [{ value: 'sort', label: 'Sort-merge' }, { value: 'broadcast', label: 'Broadcast hash' }, { value: 'part', label: 'Partitioned hash' }], 'sort', cancel);
    bar.button('Run the join', start, 'primary');
    const bar2 = lab.controls();
    const size = bar2.slider('Shows table', { min: 0, max: 5, step: 1, value: 1, fmt: v => fmtGB(SIZES[Lab.clamp(v, 0, 5)]) }, cancel);
    const copart = bar2.toggle('Both inputs are split into the same 3 partitions by show id', false, cancel);
    const tiles = lab.tiles(), tNet = tiles.tile('Sent over the network'), tMem = tiles.tile('Table in each mapper'), tOut = tiles.tile('Outcome');
    const log = lab.log();
    lab.note('Three machines each store 100 GB of page views. Every mapper has 2 GB of memory.');
  }

  /* ---------- station 5: skew and hot keys (2D) ---------- */
  const SK_OTHERS = (function () { const a = []; for (let i = 0; i < 24; i++) a.push(['u' + (i * 7 + 3), 1 + (i % 3)]); return a; })();
  function skewPlan(R, share, split) {
    const TOTAL = 400, hot = TOTAL * share, rest = TOTAL - hot, wsum = SK_OTHERS.reduce((n, o) => n + o[1], 0), loads = [];
    for (let i = 0; i < R; i++) loads.push({ other: 0, hot: 0 });
    SK_OTHERS.forEach(o => { loads[hashStr(o[0]) % R].other += rest * o[1] / wsum; });
    if (split) loads.forEach(l => { l.hot = hot / R; }); else loads[hashStr('anon') % R].hot = hot;
    const mins = loads.map(l => (l.other + l.hot) / 10), stage1 = Math.max.apply(null, mins), total = stage1 + (split ? 1.5 : 0);
    return { loads, mins, stage1, total, idle: mins.reduce((a, m) => a + (stage1 - m), 0), top: stage1 * 10 / TOTAL, hot };
  }
  function simSkew(stage, lab) {
    let clock = 0, running = false, finished = false, plan = skewPlan(4, 0.65, false);
    function replan() { running = false; finished = false; clock = 0; plan = skewPlan(reds.value, share.value / 100, split.value); tTime.set('\u2013'); tTop.set(Math.round(plan.top * 100) + '% of records', plan.top > 0.5 ? 'bad' : ''); tIdle.set('\u2013'); }
    function finish() {
      running = false; finished = true; clock = plan.total; const R = reds.value, sh = share.value;
      tTime.set(fmtMin(plan.total), plan.total > 20 ? 'bad' : 'ok'); tIdle.set(Math.round(plan.idle) + ' min', plan.idle > 30 ? 'warn' : 'ok');
      if (split.value) { log.add('Hot key split into ' + R + ' pieces. Every reducer got about the same work and finished near ' + fmtMin(plan.stage1) + '. A second step added the ' + R + ' partial counts for anon: ' + Math.round(plan.hot) + ' million views, the same total as before.', 'ok'); if (sh >= 50) lab.done('split'); }
      else {
        log.add('The job took ' + fmtMin(plan.total) + ' because one reducer held ' + Math.round(plan.top * 100) + '% of the records. The other ' + (R - 1) + ' reducers sat idle for ' + Math.round(plan.idle) + ' minutes in total.', plan.top > 0.4 ? 'bad' : 'ink');
        if (sh >= 50) { lab.done('wait'); if (R === 8) { lab.done('more'); log.add('Eight reducers instead of four changed almost nothing. All of anon still hashes to one reducer.', 'warn'); } }
      }
    }
    lab.canvas({
      height: 320,
      draw(ctx, w, h, t, dt) {
        const th = lab.theme(), R = plan.loads.length, x0 = 40, x1 = w - 16, X = m => x0 + (x1 - x0) * m / 40, top = 34, bottom = h - 58, laneH = (bottom - top) / R, bh = Math.min(laneH - 5, 28);
        if (running) { clock += dt * 9; if (clock >= plan.total) finish(); }
        const now = finished ? plan.total : clock, s1 = Math.min(now, plan.stage1);
        ctx.fillStyle = th.hot; ctx.fillRect(14, 10, 10, 10); D.text(ctx, 'anon', 30, 15, { align: 'left', size: 10.5, color: 'muted' });
        ctx.fillStyle = th.accent2; ctx.fillRect(78, 10, 10, 10); D.text(ctx, 'all other fans', 94, 15, { align: 'left', size: 10.5, color: 'muted' });
        [0, 10, 20, 30, 40].forEach(m => { ctx.strokeStyle = th.line; ctx.lineWidth = 1; ctx.beginPath(); ctx.moveTo(X(m), top - 4); ctx.lineTo(X(m), h - 24); ctx.stroke(); D.text(ctx, m === 40 ? '40 min' : String(m), X(m), h - 12, { size: 10.5, color: 'muted', align: m === 40 ? 'right' : 'center' }); });
        plan.loads.forEach((l, i) => {
          const y = top + laneH * i + (laneH - bh) / 2, a = X(l.other / 10), b = X(plan.mins[i]);
          D.text(ctx, 'r' + i, 22, y + bh / 2, { size: 10.5, color: 'muted' });
          const seg = alpha => { ctx.globalAlpha = alpha; ctx.fillStyle = th.accent2; ctx.fillRect(x0, y, a - x0, bh); ctx.fillStyle = th.hot; ctx.fillRect(a, y, b - a, bh); ctx.globalAlpha = 1; };
          seg(0.3);
          if (running || finished) { ctx.save(); ctx.beginPath(); ctx.rect(x0, y - 1, X(s1) - x0, bh + 2); ctx.clip(); seg(1); ctx.restore(); }
          if ((running || finished) && plan.mins[i] < s1 - 0.01) {
            const e = X(s1); ctx.strokeStyle = th.muted; ctx.lineWidth = 1; ctx.setLineDash([3, 4]); ctx.beginPath(); ctx.moveTo(b + 3, y + bh / 2); ctx.lineTo(e, y + bh / 2); ctx.stroke(); ctx.setLineDash([]);
            if (e - b > 54) D.text(ctx, 'idle', (b + e) / 2, y + bh / 2 - 8, { size: 10.5, color: 'muted' });
          }
        });
        if (split.value) {
          const a = X(plan.stage1), b = X(plan.total), on = now > plan.stage1;
          ctx.globalAlpha = on ? 1 : 0.3; ctx.fillStyle = th.accent; ctx.fillRect(a, bottom + 4, Math.max((on ? X(now) : b) - a, 2), 12); ctx.globalAlpha = 1;
          D.text(ctx, 'step 2: add up the pieces', a + (b - a) + 6 + 150 < w ? b + 6 : a - 6, bottom + 10, { size: 10.5, color: 'muted', align: a + (b - a) + 6 + 150 < w ? 'left' : 'right' });
        }
        if (running || finished) { const x = X(now); ctx.strokeStyle = th.ink; ctx.lineWidth = 1.5; ctx.beginPath(); ctx.moveTo(x, top - 8); ctx.lineTo(x, h - 24); ctx.stroke(); D.text(ctx, fmtMin(now), Lab.clamp(x, 70, w - 40), top - 16, { size: 10.5, weight: 600, align: x > w - 80 ? 'right' : 'left' }); }
      }
    });
    const bar = lab.controls();
    bar.button('Run the job', () => { replan(); running = true; }, 'primary');
    const share = bar.slider('Share of views from anon', { min: 5, max: 90, step: 5, value: 65, fmt: v => v + '%' }, replan);
    const bar2 = lab.controls();
    const reds = bar2.choice('Reducers', [{ value: 4, label: '4' }, { value: 8, label: '8' }], 4, replan);
    const split = bar2.toggle('Split the hot key across all reducers', false, replan);
    const tiles = lab.tiles(), tTime = tiles.tile('Job time'), tTop = tiles.tile('Busiest reducer'), tIdle = tiles.tile('Reducer time spent idle');
    const log = lab.log();
    lab.note('400 million views, grouped by fan id. Each reducer gets through 10 million a minute. A bar is one reducer\u2019s workload laid out along the clock.');
    replan();
  }

  /* ---------- station 6: derived output, immutable input (2D) ---------- */
  const DOCS = [[1, 'lanterns fall tour'], [2, 'moth choir tour'], [3, 'glass owls'], [4, 'night owls'], [5, 'lanterns acoustic']];
  function buildIndex(bug) { const ix = {}; DOCS.forEach(d => { let ws = d[1].split(' '); if (bug) ws = ws.slice(0, 2); ws.forEach(wd => { (ix[wd] = ix[wd] || []).push(d[0]); }); }); return ix; }
  const indexSum = ix => (hashStr(Object.keys(ix).sort().map(k => k + ':' + ix[k].join(',')).join('|')) % 65536).toString(16).padStart(4, '0');
  function simOutput(stage, lab) {
    const TRUE = buildIndex(false), mk = (n, bug) => { const ix = buildIndex(bug); return { n, bug, ix, sum: indexSum(ix) }; };
    let runs = [mk(41, false)], live = 0, job = null, nextN = 42, hadBug = false;
    const title = id => id + '  ' + DOCS[id - 1][1];
    function evaluate() {
      const r = runs[live], q = query.value, hits = r.ix[q] || [], want = TRUE[q] || [];
      tLive.set('run ' + r.n + (r.bug ? ' (v2)' : ' (v1)'), ''); tFind.set(hits.length + ' of ' + want.length, hits.length < want.length ? 'bad' : 'ok');
      if (r.bug && hits.length < want.length) lab.done('bug');
    }
    function complete() {
      const r = mk(nextN++, job.bug); job = null; runs.push(r);
      if (runs.length > 3) { const drop = live === 0 ? 1 : 0; runs.splice(drop, 1); if (live > drop) live--; }
      const prev = runs[live]; live = runs.length - 1;
      if (r.bug) { hadBug = true; log.add('Run ' + r.n + ' finished and went live. It was built by code v2, which cuts every title off after two words. Nothing failed, so nobody was warned. Search for tour.', 'warn'); }
      else {
        const same = runs.find(o => o !== r && !o.bug && o.sum === r.sum);
        log.add('Run ' + r.n + ' finished and went live.' + (same ? ' Same input, same code as run ' + same.n + ', so the output is byte for byte the same: checksum ' + r.sum + '.' : ' Checksum ' + r.sum + '.'), 'ok');
        if (hadBug) lab.done('fix');
      }
      if (prev && prev !== r) log.add('Run ' + prev.n + ' is still on disk, complete, in case you need to go back.', 'ink');
      evaluate();
    }
    lab.canvas({
      height: 286,
      draw(ctx, w, h, t, dt) {
        const th = lab.theme(), lw = w * 0.46 - 12, rx = Math.round(w * 0.52), rw = w - 12 - rx;
        if (job) { job.p += dt / 1.3; if (job.p >= 1) complete(); }
        D.text(ctx, 'shows/', 12, 16, { align: 'left', size: 11, weight: 600 }); D.text(ctx, 'input, read-only', 12 + 50, 16, { align: 'left', size: 10.5, color: 'muted' });
        DOCS.forEach((d, i) => D.text(ctx, title(d[0]), 12, 38 + i * 17, { align: 'left', size: 11 }));
        D.box(ctx, 12, 132, lw, 46, { fill: 'panel', stroke: bug.value ? 'warn' : 'line', label: 'build_index', sub: bug.value ? 'code v2, has a bug' : 'code v1', size: 11 });
        if (job) { ctx.fillStyle = th.accent; ctx.fillRect(18, 172, (lw - 12) * Math.min(job.p, 1), 3); }
        D.arrow(ctx, 12 + lw + 2, 155, rx - 3, 155, { color: job ? 'accent' : 'muted' });
        D.text(ctx, 'index/', rx, 16, { align: 'left', size: 11, weight: 600 }); D.text(ctx, 'one folder per run', rx + 48, 16, { align: 'left', size: 10.5, color: 'muted' });
        runs.forEach((r, i) => {
          const y = 30 + i * 38, on = i === live;
          D.box(ctx, rx, y, rw, 32, { fill: 'panel', stroke: on ? 'accent' : 'line', width: on ? 2 : 1.5 });
          D.text(ctx, 'run ' + r.n, rx + 8, y + 10, { align: 'left', size: 11, weight: 600 });
          D.text(ctx, (r.bug ? 'code v2' : 'code v1') + ' \u00b7 ' + r.sum, rx + 8, y + 23, { align: 'left', size: 10.5, color: 'muted' });
          if (on) D.pill(ctx, 'live', rx + rw - 24, y + 11, { bg: 'accent', fg: 'accent-ink', size: 10.5 });
        });
        if (job) { const y = 30 + runs.length * 38; D.box(ctx, rx, y, rw, 32, { fill: 'bg', dash: [4, 4], label: 'run ' + nextN + ': writing ' + Math.round(Math.min(job.p, 1) * 100) + '%', size: 10.5, ink: 'muted' }); }
        ctx.strokeStyle = th.line; ctx.lineWidth = 1; ctx.beginPath(); ctx.moveTo(12, 196); ctx.lineTo(w - 12, 196); ctx.stroke();
        const r = runs[live], q = query.value, hits = r.ix[q] || [], want = TRUE[q] || [];
        D.text(ctx, 'search "' + q + '" on the live index, run ' + r.n, 12, 214, { align: 'left', size: 11, weight: 600 });
        let y = 234;
        hits.forEach(id => { D.text(ctx, title(id), 12, y, { align: 'left', size: 11, color: 'ok' }); y += 17; });
        want.filter(id => hits.indexOf(id) < 0).forEach(id => { D.text(ctx, 'missing: ' + title(id), 12, y, { align: 'left', size: 11, color: 'bad' }); y += 17; });
      }
    });
    const bar = lab.controls();
    bar.button('Run tonight\u2019s job', () => { if (job) return; job = { p: 0, bug: bug.value }; log.add('The job reads shows/ and writes a brand-new folder. The live index is not touched while it runs.', 'ink'); }, 'primary');
    bar.button('Point live at the previous run', () => {
      if (live === 0) { log.add('There is no older run to go back to.', 'warn'); return; }
      const was = runs[live]; live--; const now = runs[live];
      log.add('The live pointer now names run ' + now.n + '. Nothing was copied or repaired. The switch took no time.', now.bug ? 'warn' : 'ok');
      if (was.bug && !now.bug) lab.done('rollback');
      evaluate();
    });
    const bug = bar.toggle('Tonight\u2019s code has a bug', false);
    const bar2 = lab.controls();
    const query = bar2.choice('Search for', [{ value: 'tour', label: 'tour' }, { value: 'owls', label: 'owls' }, { value: 'lanterns', label: 'lanterns' }], 'tour', evaluate);
    const tiles = lab.tiles(), tLive = tiles.tile('Live output'), tFind = tiles.tile('Search finds'), tIn = tiles.tile('Input files changed', '0');
    tIn.set('0', 'ok');
    const log = lab.log();
    evaluate();
  }

  /* ---------- station 7: materialize every stage, or pipe and recompute from lineage (2D) ---------- */
  function simLineage(stage, lab) {
    const OPS = ['clean', 'enrich', 'score'], DUR = [2, 3, 2], F = [1, 1.15, 0.9], WRITE = 1.5, SUM = (hashStr('lanterns:4|moth:3|dune:2|owls:2|pine:1') % 16777216).toString(16).padStart(6, '0');
    let mode = 'disk', running, finished, clock, cells, stg, redone, killed, pause, flash, spare;
    function reset() {
      running = false; finished = false; clock = 0; stg = 0; redone = 0; killed = false; spare = false; pause = [0, 0, 0]; flash = [0, 0, 0];
      cells = [0, 1, 2].map(() => OPS.map(() => ({ p: 0, w: 0 })));
      if (tTime) { tTime.set('0 min'); tRedo.set('0 min', 'ok'); tSum.set('\u2013'); }
    }
    function finish() {
      running = false; finished = true; tTime.set(fmtMin(clock), 'ok'); tSum.set(SUM, 'ok');
      log.add((mode === 'disk' ? 'Done in ' + fmtMin(clock) + '. Six intermediate files were written and replicated along the way.' : 'Done in ' + fmtMin(clock) + '. Nothing was written until the final output.') + ' Output checksum ' + SUM + (killed ? ', the same as a run where nothing failed.' : '.'), 'ok');
      lab.done(mode === 'disk' ? 'disk' : 'pipe'); if (killed) lab.done(mode === 'disk' ? 'killdisk' : 'killpipe');
    }
    function tick(dt) {
      clock += dt; let all = true;
      for (let r = 0; r < 3; r++) {
        if (pause[r] > 0) { pause[r] -= dt; all = false; continue; }
        if (mode === 'disk') {
          const c = cells[r][stg];
          if (c.p < 1) { c.p = Math.min(1, c.p + dt / (DUR[stg] * F[r])); all = false; } else if (c.w < 1) { c.w = Math.min(1, c.w + dt / WRITE); if (c.w < 1) all = false; }
        } else {
          const o = cells[r].findIndex(c => c.p < 1);
          if (o >= 0) { cells[r][o].p = Math.min(1, cells[r][o].p + dt / (DUR[o] * F[r])); all = false; }
          else { const c = cells[r][2]; c.w = Math.min(1, c.w + dt / WRITE); if (c.w < 1) all = false; }
        }
      }
      tTime.set(fmtMin(clock));
      if (!all) return;
      if (mode === 'disk' && stg < 2) { log.add('Every partition of "' + OPS[stg] + '" is written and replicated. Only now can "' + OPS[stg + 1] + '" start.', 'ink'); stg++; }
      else finish();
    }
    function kill() {
      if (!running) { log.add(finished ? 'The run is over. Reset, start a run, and kill the worker while it is busy.' : 'Start a run first, then kill the worker while it is busy.', 'warn'); return; }
      if (pause[1] > 0) return;
      const row = cells[1]; let lost = 0;
      if (mode === 'disk') {
        const c = row[stg];
        if (c.w >= 1) { log.add('Worker 2 died after its "' + OPS[stg] + '" output was already saved. Nothing to redo.', 'ok'); }
        else { lost = c.p * DUR[stg] * F[1] + c.w * WRITE; c.p = 0; c.w = 0; log.add('Worker 2 died during "' + OPS[stg] + '". Earlier stages are safe in the file system, so a spare worker reruns only this one task: ' + fmtMin(lost) + ' of work lost.', 'warn'); }
      } else if (row[2].w >= 1) log.add('Worker 2 died after its final output was saved. Nothing to redo.', 'ok');
      else {
        row.forEach((c, o) => { lost += c.p * DUR[o] * F[1]; c.p = 0; }); lost += row[2].w * WRITE; row[2].w = 0;
        log.add('Worker 2 died and took its in-memory results with it. The lineage of partition 2 says: input part 2, then clean, enrich, score. A spare worker replays that chain from the input: ' + fmtMin(lost) + ' of work lost.', 'bad');
      }
      redone += lost; killed = true; spare = true; pause[1] = 0.7; flash[1] = 1.2; tRedo.set(fmtMin(redone), redone > 0 ? 'warn' : 'ok');
    }
    lab.canvas({
      height: 312,
      draw(ctx, w, h, t, dt) {
        if (running) tick(dt * 1.5);
        const th = lab.theme(), colW = (w - 16) / 5, X = i => 8 + colW * (i + 0.5), bw = colW - 12, pipe = mode === 'pipe';
        ['input', OPS[0], OPS[1], OPS[2], 'output'].forEach((s2, i) => D.text(ctx, s2, X(i), 16, { size: 11, weight: 600, color: i === 0 || i === 4 ? 'muted' : 'ink' }));
        function cell(x, y, label, p, wr, dashed, tone) {
          D.box(ctx, x - bw / 2, y - 14, bw, 28, { fill: 'panel', stroke: dashed ? 'muted' : 'line', dash: dashed ? [4, 3] : null });
          if (p > 0) { ctx.save(); D.rrect(ctx, x - bw / 2, y - 14, bw, 28, 6); ctx.clip(); ctx.globalAlpha = p >= 1 ? 0.55 : 0.35; ctx.fillStyle = th[tone || 'accent']; ctx.fillRect(x - bw / 2, y - 14, bw * p, 28); ctx.restore(); }
          if (label) D.text(ctx, label, x, y + 1, { size: 10.5, weight: 600 });
          if (wr != null) { D.rrect(ctx, x - bw / 2, y + 18, bw, 5, 2); ctx.fillStyle = th.panel2; ctx.fill(); if (wr > 0) { D.rrect(ctx, x - bw / 2, y + 18, Math.max(bw * wr, 3), 5, 2); ctx.fillStyle = th.accent2; ctx.fill(); } }
        }
        for (let r = 0; r < 3; r++) {
          const y = 70 + r * 74, row = cells[r];
          if (flash[r] > 0) { flash[r] -= dt; ctx.globalAlpha = Math.min(Math.max(flash[r], 0), 1) * 0.16; ctx.fillStyle = th.bad; ctx.fillRect(4, y - 38, w - 8, 68); ctx.globalAlpha = 1; }
          const gone = r === 1 && pause[1] > 0;
          D.text(ctx, gone ? 'worker 2 is gone, a spare is starting' : r === 1 && spare ? 'spare worker \u00b7 partition 2' : 'worker ' + (r + 1) + ' \u00b7 partition ' + (r + 1), 10, y - 27, { align: 'left', size: 10.5, color: gone ? 'bad' : r === 1 && spare ? 'warn' : 'muted' });
          for (let i = 0; i < 4; i++) D.arrow(ctx, X(i) + bw / 2 + 1, y, X(i + 1) - bw / 2 - 2, y, { color: 'line' });
          cell(X(0), y, 'part ' + (r + 1), 0, 1, false);
          row.forEach((c, o) => cell(X(o + 1), y, c.p >= 1 ? 'ready' : c.p > 0 ? Math.round(c.p * 100) + '%' : '', c.p, pipe ? null : c.w, pipe));
          cell(X(4), y, row[2].w >= 1 ? 'saved' : '', row[2].w >= 1 ? 1 : 0, row[2].w, false, 'ok');
        }
        D.wrap(ctx, pipe ? 'Dashed box: the result exists only on that worker. Teal bar: saved in the file system. Only the final output is saved.' : 'Teal bar under a box: that result is saved in the file system on three machines and survives a crash.', 10, h - 40, w - 20, 15, { size: 10.5, color: 'muted' });
      }
    });
    const bar = lab.controls();
    bar.choice('', [{ value: 'disk', label: 'Write every stage to disk' }, { value: 'pipe', label: 'Pipe operators together' }], 'disk', v => { mode = v; reset(); log.add(v === 'disk' ? 'Three separate jobs. Each writes its whole output before the next one starts.' : 'One job. Each partition flows through all three operators without stopping.', 'ink'); });
    const bar2 = lab.controls();
    bar2.button('Run', () => { if (running) return; reset(); running = true; }, 'primary');
    bar2.button('Kill worker 2', kill, 'danger');
    bar2.button('Reset', () => reset());
    const tiles = lab.tiles(), tTime = tiles.tile('Elapsed', '0 min'), tRedo = tiles.tile('Work redone', '0 min'), tSum = tiles.tile('Output checksum');
    const log = lab.log();
    reset();
  }

  /* ---------- challenge: the nightly job ---------- */
  function lcg(seed) { let a = seed >>> 0; return () => { a = (Math.imul(a, 1664525) + 1013904223) >>> 0; return a / 4294967296; }; }
  const B_GENRE = { 'lanterns': 'pop', 'moth-choir': 'pop', 'glass-owls': 'rock', 'night-owls': 'rock', 'dune-radio': 'folk', 'pine-static': 'folk' };
  const B_FANS = { anon: 'visitor', f1: 'free', f2: 'paid', f3: 'free', f4: 'free', f5: 'paid', f6: 'free' };
  const B_OPS = { ok: 'keep 200s', jr: 'join shows', ju: 'join fans', count: 'count', topg: 'top 2 per group', top: 'top 2 overall' };
  const B_SHORT = { ok: 'filter', jr: 'join', ju: 'join', count: 'count', topg: 'top 2', top: 'top 2' };
  const B_KEYS = { show: ['show'], cs: ['city', 'show'], genre: ['genre'], plan: ['plan'] };
  const B_KEYNAME = { show: 'show', cs: 'city and show', genre: 'genre', plan: 'plan' };
  const B_SAMPLE = (function () {
    const r = lcg(11), out = [], shows = Object.keys(B_GENRE), cities = ['Lima', 'Oslo', 'Kobe'];
    const weighted = ws => { let x = r() * ws.reduce((a, b) => a + b, 0); for (let i = 0; i < ws.length; i++) { x -= ws[i]; if (x < 0) return i; } return ws.length - 1; };
    const TASTE = [[9, 3, 4, 6, 2, 1], [2, 8, 5, 3, 6, 1], [3, 2, 4, 9, 1, 6]];
    for (let i = 0; i < 260; i++) {
      const ci = weighted([9, 7, 5]), show = shows[weighted(TASTE[ci])];
      out.push({ fan: r() < 0.55 ? 'anon' : 'f' + (1 + Math.floor(r() * 6)), show, city: cities[ci], status: r() < (show === 'glass-owls' ? 0.45 : 0.06) ? 500 : 200 });
    }
    return out;
  })();
  const B_LEVELS = {
    top: { title: 'Top shows per city', soft: 25, softNet: 50, answer: { pipe: ['ok', 'count', 'topg'], countBy: 'cs' },
      brief: 'Promoters want the two most viewed shows in each city, counting only pages that loaded successfully (status 200). Every field this needs is already in the view record: fan, show, city, status.' },
    lookup: { title: 'Views per genre', soft: 25, softNet: 50, answer: { pipe: ['ok', 'jr', 'count'], countBy: 'genre' },
      brief: 'The booking team wants successful views per genre: pop, rock, folk. The genre is not in the view record. It lives in the shows table, which is 40 MB.' },
    skew: { title: 'Views per membership plan', soft: 40, balance: 2, answer: { pipe: ['ok', 'ju', 'count'], countBy: 'plan' },
      brief: 'Finance wants successful views per membership plan. The plan lives in the fans table, which is 60 GB. More than half of all views come from visitors who are not signed in, and every one of them carries the fan id anon.' }
  };
  /* run the stages literally on the sample: returns { rows } or { error: { at, text } } */
  function execJob(cfg) {
    let rows = B_SAMPLE, agg = false, klen = 0; const have = { fan: 1, show: 1, status: 1, city: 1 };
    const fail = (i, text) => ({ error: { at: i, text } });
    if (!cfg.pipe.length) return fail(-1, 'The job has no stages.');
    for (let i = 0; i < cfg.pipe.length; i++) {
      const op = cfg.pipe[i];
      if (op === 'ok') { if (agg) return fail(i, 'keep 200s needs the status field, and count already turned the rows into totals. Filter before you count.'); rows = rows.filter(r => r.status === 200); }
      else if (op === 'jr' || op === 'ju') {
        const f = op === 'jr' ? 'genre' : 'plan';
        if (agg) return fail(i, 'In this lab a join works on single views, and count already turned the rows into totals. Join before you count.');
        if (have[f]) return fail(i, 'The rows already carry ' + f + '. Joining the same table twice does nothing useful.');
        rows = rows.map(r => Object.assign({}, r, op === 'jr' ? { genre: B_GENRE[r.show] } : { plan: B_FANS[r.fan] })); have[f] = 1;
      } else if (op === 'count') {
        if (agg) return fail(i, 'count already ran. Counting the totals again gives the number of groups, which no report here asks for.');
        const ks = B_KEYS[cfg.countBy] || B_KEYS.show, miss = ks.find(f => !have[f]);
        if (miss) return fail(i, 'count groups by ' + miss + ', and no earlier stage added that field. Put the join that supplies it before count.');
        const g = {}; rows.forEach(r => { const k = ks.map(f => r[f]).join(' / '); g[k] = (g[k] || 0) + 1; });
        rows = Object.keys(g).map(k => ({ k, g: k.split(' / ')[0], n: g[k] })); agg = true; klen = ks.length;
      } else {
        if (!agg) return fail(i, B_OPS[op] + ' ranks totals, and the rows are still single views. Put count before it.');
        if (op === 'topg' && klen < 2) return fail(i, 'The count key has one field, so there are no groups to rank within. Count by two fields, with the group first.');
        const by = (a, b) => b.n - a.n || (a.k < b.k ? -1 : 1), sorted = rows.slice().sort(by), seen = {};
        rows = op === 'top' ? sorted.slice(0, 2) : sorted.filter(r => (seen[r.g] = (seen[r.g] || 0) + 1) <= 2);
      }
    }
    if (!agg) return fail(cfg.pipe.length - 1, 'The job ends with single views. A report needs a count stage.');
    return { rows: rows.map(r => r.k + '  ' + r.n).sort() };
  }
  /* one shuffle stage: D GB into P partitions on 16 workers, hottest key holding share h of the records */
  function shuffleCost(Dgb, P, h) {
    const largest = Dgb * (h + (1 - h) / P), typical = Dgb * (1 - h) / P;
    return { min: Math.max(largest / 2, Math.ceil(P / 16) * typical / 2) + P * 0.01, x: largest / (Dgb / P), share: largest / Dgb };
  }
  function diagnose(cfg, lv) {
    const p = cfg.pipe, a = lv.answer, wantTop = a.pipe.indexOf('topg') >= 0, hasG = p.indexOf('topg') >= 0, hasT = p.indexOf('top') >= 0;
    if (p.indexOf('ok') < 0) return 'no stage removed the failed requests, so error responses were counted as views. Stage responsible: a missing keep 200s before count.';
    if (cfg.countBy !== a.countBy) return 'count grouped the rows by ' + B_KEYNAME[cfg.countBy] + '. This report needs one total per ' + B_KEYNAME[a.countBy] + '. Stage responsible: count.';
    if (wantTop && hasT) return 'top 2 overall kept two rows for the whole site. The report wants two per city. Stage responsible: top 2 overall.';
    if (wantTop && !hasG) return 'every city and show total is in the output. Nothing cut each city down to its top 2.';
    if (!wantTop && (hasG || hasT)) return 'a top 2 stage threw away rows this report needs. It wants every group.';
    return 'the rows do not match the report.';
  }
  /* Pure model: job configuration + level -> metrics, per-stage story, requirement results and stars. No randomness. */
  function simulate(cfg, levelId) {
    const lv = B_LEVELS[levelId], story = [], stages = [], m = { wrong: false, rejected: false, oom: false, time: 0, mem: 0.3, net: 0, skewX: 1 };
    const P = cfg.parts, want = execJob(lv.answer).rows, res = execJob(cfg);
    const add = (short, name, min, kind, note, tone) => { stages.push({ short, min, kind, tone: tone || '' }); m.time += min; story.push({ text: name + ', ' + fmtMin(min) + '. ' + note, tone: tone || 'ink', stage: true }); };
    const taskNote = () => (P >= 1000 ? ' Starting ' + P + ' tasks cost ' + fmtMin(P * 0.01) + ' before any of them did useful work.' : '');
    if (res.error) {
      m.rejected = m.wrong = true;
      story.push({ text: 'The planner rejected the job' + (res.error.at >= 0 ? ' at stage ' + (res.error.at + 1) + ' (' + B_OPS[cfg.pipe[res.error.at]] + ')' : '') + '. ' + res.error.text, tone: 'bad' });
    } else {
      let cur = 400, joined = false;
      if (cfg.split) add('sample', 'Sample the keys', 2, 'extra', 'An extra pass over a sample of the input to find hot keys.', 'ink');
      add('read', 'Read the input', 20, 'map', 'Sixteen workers each read the blocks of views stored on their own disks. 400 GB in total.', 'ink');
      for (let i = 0; i < cfg.pipe.length && !m.oom; i++) {
        const op = cfg.pipe[i];
        if (op === 'ok') { cur *= 0.9; add('filter', 'keep 200s', 0, 'map', joined ? 'The failed requests had already been dragged through the join before this dropped them. Filtering first would have been cheaper.' : 'Runs inside the mappers as they read. One row in ten is dropped before anything is shuffled.', joined ? 'warn' : 'ok'); }
        else if (op === 'jr' || op === 'ju') {
          const tbl = op === 'jr' ? 0.04 : 60, hot = op === 'jr' ? 0.03 : 0.55, tname = op === 'jr' ? 'shows' : 'fans';
          if (cfg.join === 'broadcast') {
            m.mem = Math.max(m.mem, tbl + 0.3);
            if (tbl > 2) { m.oom = true; add('join', B_OPS[op] + ' (broadcast)', 1, 'map', 'Every mapper tried to load the ' + fmtGB(tbl) + ' ' + tname + ' table into 2 GB of memory and died. The job stopped here.', 'bad'); }
            else add('join', B_OPS[op] + ' (broadcast)', 1, 'map', 'Every mapper loaded the ' + fmtGB(tbl) + ' ' + tname + ' table into memory and looked up each view where it sat. Nothing was shuffled.', 'ok');
          } else {
            const Dgb = cur + tbl, sh = shuffleCost(Dgb, P, cfg.split ? 0 : hot); m.net += Dgb; m.mem = Math.max(m.mem, 0.5);
            const skewed = sh.x > 2 && op === 'ju'; if (op === 'ju') m.skewX = Math.max(m.skewX, sh.x);
            let note = fmtGB(Dgb) + ' was sorted and sent through the shuffle into ' + P + ' partitions.', tone = 'ok';
            if (skewed) { note += ' One reducer received ' + Math.round(sh.share * 100) + '% of it, because every anonymous view has the same fan id. The whole job waited on that one task.'; tone = 'bad'; }
            else if (op === 'ju' && cfg.split) note += ' The hot fan id was split across all partitions, and its one profile row was copied to each.';
            if (op === 'jr') { note += ' A 40 MB table did not need any of this. A broadcast join skips the shuffle.'; tone = 'warn'; }
            if (P < 16) { note += ' With ' + P + ' partitions only ' + P + ' of the 16 workers had a task.'; if (tone === 'ok') tone = 'warn'; }
            if (P >= 1000 && tone === 'ok') tone = 'warn';
            add('join', B_OPS[op] + ' (sort-merge)', sh.min, 'shuffle', note + taskNote(), tone);
          }
          joined = true;
        } else if (op === 'count') {
          const sh = shuffleCost(1, P, 0); m.net += 1;
          add('count', 'count by ' + B_KEYNAME[cfg.countBy], sh.min, 'shuffle', 'Each mapper adds up its own rows first, so only about 1 GB of partial totals is shuffled.' + taskNote(), P >= 1000 ? 'warn' : 'ok'); cur = 1;
        } else add('top 2', B_OPS[op], 0.5, 'reduce', 'Ranks the totals. The data is tiny by now.', 'ok');
      }
      if (m.oom) m.wrong = true;
      else { m.wrong = res.rows.join('|') !== want.join('|'); story.push(m.wrong ? { text: 'Output check failed: ' + diagnose(cfg, lv), tone: 'bad' } : { text: 'Output check: every row matches the report.', tone: 'ok' }); }
    }
    m.time = Math.round(m.time * 10) / 10;
    const ran = !m.rejected && !m.oom;
    const reqs = [
      ['The output is exactly the report asked for', !m.wrong, true],
      ['No task needs more than 2 GB of memory', !m.oom && m.mem <= 2, true],
      ['Finished by 05:00, which is 180 min after the start', ran && m.time <= 180, true],
      ['Finished within ' + lv.soft + ' min', ran && m.time <= lv.soft, false],
      lv.softNet ? ['Under ' + lv.softNet + ' GB sent through shuffles', ran && m.net <= lv.softNet, false] : ['The busiest join reducer gets at most twice the average load', ran && m.skewX <= lv.balance, false]
    ];
    const hard = reqs.filter(q => q[2] && !q[1]).length, softFail = reqs.filter(q => !q[2] && !q[1]).length;
    return { m, story, stages, got: res.rows || [], want, reqs, stars: hard ? 0 : softFail === 0 ? 3 : softFail === 1 ? 2 : 1 };
  }
  function simBoss(stage, lab) {
    const IDLE = '<p class="note">Assemble a job, then run it.</p>', MAXP = 6, KIND = { map: 'accent2', shuffle: 'accent', extra: 'warn', reduce: 'accent2' };
    let lvId = 'top', pipe = [], runId = 0, playing = false, shown = null, revealN = 0;
    const head = lab.controls();
    const pick = head.choice('', Object.keys(B_LEVELS).map(k => ({ value: k, label: B_LEVELS[k].title })), lvId, v => { lvId = v; runId++; playing = false; shown = null; log.clear(); paintBrief(); out.body.innerHTML = IDLE; });
    const brief = lab.panel('Tonight\u2019s report', '');
    function paintBrief() { const r = simulate({ pipe: [], countBy: 'show', join: 'sort', parts: 8, split: false }, lvId).reqs; brief.body.innerHTML = '<p style="margin:0 0 8px">' + B_LEVELS[lvId].brief + '</p><ul class="reqs">' + r.map(q => '<li>' + q[0] + (q[2] ? ' <small>must have</small>' : '') + '</li>').join('') + '</ul>'; }
    const pal = lab.controls();
    Object.keys(B_OPS).forEach(id => pal.button('+ ' + B_OPS[id], () => { if (pipe.length >= MAXP) { log.add('Six stages is the limit. Remove one first.', 'warn'); return; } pipe.push(id); paintPipe(); }));
    pal.button('Remove last', () => { pipe.pop(); paintPipe(); });
    pal.button('Clear', () => { pipe = []; paintPipe(); });
    const jobNote = lab.note('');
    function paintPipe() { jobNote.set('Job: <code>views</code>' + pipe.map(id => ' \u2192 <code>' + B_OPS[id] + (id === 'count' ? ' by ' + B_KEYNAME[cKey.value] : '') + '</code>').join('') + (pipe.length ? '' : ' \u2192 <i>add stages with the buttons above</i>')); }
    const form = lab.el('div', { class: 'grid2' }); stage.append(form);
    const field = (label, opts, value, fn) => { const f = lab.el('div', { class: 'field' }, lab.el('span', { text: label })); form.append(f); return lab.controls(f).choice('', opts, value, fn); };
    const cKey = field('count groups by', [{ value: 'show', label: 'show' }, { value: 'cs', label: 'city, show' }, { value: 'genre', label: 'genre' }, { value: 'plan', label: 'plan' }], 'show', () => paintPipe());
    const cJoin = field('Join strategy', [{ value: 'sort', label: 'Sort-merge' }, { value: 'broadcast', label: 'Broadcast hash' }], 'sort');
    const cParts = field('Partitions per shuffle', [{ value: 8, label: '8' }, { value: 64, label: '64' }, { value: 2000, label: '2000' }], 8);
    const cSplit = field('Hot keys', [{ value: false, label: 'Leave alone' }, { value: true, label: 'Find and split' }], false);
    lab.canvas({
      height: 96,
      draw(ctx, w, h) {
        const th = lab.theme(), lv = B_LEVELS[lvId], x0 = 14, x1 = w - 14;
        if (!shown) { D.text(ctx, 'Run the job to see its stage timeline.', w / 2, h / 2, { size: 11, color: 'muted' }); return; }
        const total = shown.m.time, max = Math.max(total, lv.soft) * 1.12 || 1, X = v => x0 + (x1 - x0) * v / max;
        D.rrect(ctx, x0, 30, x1 - x0, 22, 4); ctx.fillStyle = th.panel2; ctx.fill();
        let acc = 0, lastLabel = -99;
        shown.stages.forEach((sg, i) => {
          const a = X(acc), b = X(acc + sg.min); acc += sg.min;
          if (i >= revealN || b - a < 0.6) return;
          ctx.fillStyle = sg.tone === 'bad' ? th.bad : th[KIND[sg.kind]]; ctx.fillRect(a, 30, Math.max(b - a - 1, 1), 22);
          ctx.font = D.font(10.5); const tw = ctx.measureText(sg.short).width;
          if (b - a >= tw + 8 && a > lastLabel) { D.text(ctx, sg.short, (a + b) / 2, 64, { size: 10.5, color: 'muted' }); lastLabel = (a + b) / 2 + tw / 2; }
        });
        const tx = X(lv.soft); ctx.strokeStyle = th.ink; ctx.lineWidth = 1.5; ctx.setLineDash([4, 3]); ctx.beginPath(); ctx.moveTo(tx, 22); ctx.lineTo(tx, 58); ctx.stroke(); ctx.setLineDash([]);
        D.text(ctx, 'target ' + lv.soft + ' min', tx, 12, { size: 10.5, color: 'muted', align: tx > w - 70 ? 'right' : tx < 70 ? 'left' : 'center' });
        if (!playing) D.text(ctx, shown.m.rejected ? 'The job never started.' : 'total ' + fmtMin(total) + (shown.m.oom ? ', then it crashed' : ''), x0, 84, { align: 'left', size: 11, weight: 600, color: shown.m.rejected || shown.m.oom ? 'bad' : total <= lv.soft ? 'ok' : 'warn' });
      }
    });
    const run = lab.controls();
    run.button('Run tonight\u2019s job', () => {
      if (playing) return; playing = true; log.clear(); const my = ++runId, lv = B_LEVELS[lvId], level = lvId;
      const cfg = { pipe: pipe.slice(), countBy: cKey.value, join: cJoin.value, parts: cParts.value, split: cSplit.value };
      const result = simulate(cfg, level); shown = result; revealN = 0; out.body.innerHTML = '<p class="note">Running\u2026</p>';
      result.story.forEach((ev, i) => lab.after(0.3 + i * 0.6, () => { if (my !== runId) return; log.add(ev.text, ev.tone); if (ev.stage) revealN++; }));
      lab.after(0.5 + result.story.length * 0.6, () => {
        if (my !== runId) return; playing = false; const m = result.m, stars = result.stars;
        const rows = result.reqs.map(q => '<li class="' + (q[1] ? 'pass' : 'fail') + '">' + q[0] + (q[2] ? ' <small>must have</small>' : '') + '</li>').join('');
        const list = (title, a) => '<p class="note" style="margin-top:8px"><b>' + title + '</b><br><span class="mono">' + (a.length ? a.slice(0, 6).join('<br>') + (a.length > 6 ? '<br>\u2026 and ' + (a.length - 6) + ' more rows' : '') : 'nothing') + '</span></p>';
        out.body.innerHTML = '<ul class="reqs">' + rows + '</ul>'
          + (m.rejected ? '' : '<p class="note" style="margin-top:10px">Time <b>' + fmtMin(m.time) + '</b> \u00b7 peak task memory <b>' + fmtGB(m.mem) + '</b> \u00b7 through shuffles <b>' + fmtGB(m.net) + '</b>' + (lv.balance ? ' \u00b7 busiest join reducer <b>' + (Math.round(m.skewX * 10) / 10) + '\u00d7</b> average' : '') + '</p>')
          + (m.rejected || m.oom ? '' : list(m.wrong ? 'Your output (wrong)' : 'Your output', result.got) + (m.wrong ? list('The report should read', result.want) : ''))
          + '<p style="margin:10px 0 0"><b>' + (stars === 3 ? 'Right report, inside every budget. Three stars.' : stars ? 'The report is right and on time. ' + stars + (stars > 1 ? ' stars.' : ' star.') + ' The postmortem above shows where the waste is.' : 'A must-have failed. The postmortem above names the stage. Change the job and run it again.') + '</b></p>';
        lab.score(stars, '', level);
      });
    }, 'primary');
    const log = lab.log({ max: 12 });
    const out = lab.panel('Morning report', IDLE);
    paintBrief(); paintPipe(); pick.set(lvId);
  }
  Lab._ch10simulate = simulate; Lab._ch10levels = B_LEVELS; Lab._ch10joinPlan = joinPlan; Lab._ch10skewPlan = skewPlan;

  Lab.chapter({
    id: 'ch10',
    stations: [
      {
        id: 'pipes', title: 'Small tools in a line',
        body: `<p>Promoters want numbers each morning, and nobody waits on the answer. That is a <span class="term">batch job</span>: a fixed pile of input, judged by <span class="term">throughput</span>. The oldest kind is a row of small programs joined by <span class="term">pipes</span>, each reading lines and writing lines.</p>`,
        more: `<p>A <span class="term">service</span> answers requests and is judged by response time. A batch job runs for minutes or hours over input that does not change. A <span class="term">stream</span> job sits between the two: it handles input soon after it arrives, and the input never ends.</p>
<p>Every tool here does one job and speaks plain lines of text, so any output can feed any input. None of them changes the input file. You can rerun the pipeline and look at what each stage produced.</p>
<p>The file below is a slice of Stagelark's access log: time, status, path, fan. The tool names are simplified.</p>`,
        tasks: [
          { id: 'broken', text: 'Count show pages without sorting first, and get a wrong count', cue: ['cut path', 'uniq -c'],
            predict: { q: 'An access log is in time order, so hits for one show page are scattered through it. You cut the path out of each line and pipe that straight into <code>uniq -c</code>. What comes out?', options: ['The same show several times, each with a small count', 'One line per show, with its total', 'An error. uniq refuses unsorted input.'], answer: 0, why: '<code>uniq -c</code> compares each line only with the one before it. Equal lines that sit apart count as separate runs, so you sort first.' },
            hint: 'Press <b>cut path</b>, then <b>uniq -c</b>, with no sort between them. Red lines are shows that appear more than once.' },
          { id: 'top3', text: 'Build the report: the three most served show pages, status 200 only', cue: ['Clear the pipeline', 'grep " 200 "', 'grep /show/'],
            predict: { q: 'A pipeline sorts show paths and counts repeats with <code>uniq -c</code>. The report is the three biggest counts. What must come between <code>uniq -c</code> and <code>head -3</code>?', options: ['Nothing. uniq -c already lists the biggest first.', 'A second uniq -c', 'A second sort, this time by count'], answer: 2, why: '<code>uniq -c</code> emits groups in the order they arrive, which is alphabetical here. <code>head</code> takes the first lines it sees, so the counts must be sorted first.' },
            hint: 'Press <b>Clear the pipeline</b>, then in order: <b>grep " 200 "</b>, <b>grep /show/</b>, <b>cut path</b>, <b>sort</b>, <b>uniq -c</b>, <b>sort -rn</b>, <b>head -3</b>.' },
          { id: 'inspect', text: 'Look at what an earlier stage emitted', cue: 'earlier stage',
            predict: { q: 'Seven tools joined by pipes have turned an 18-line access log into a three-line report. You open the log file again. What is in it?', options: ['The three report lines', 'All 18 original lines', 'Only the lines that passed the filters'], answer: 1, why: 'Each tool reads its input and writes new output. Nothing writes back to the file, so any stage can be rerun or inspected later.' },
            hint: 'With two or more stages in the pipeline, click <b>views.log</b> or any stage before the last one in the pipeline row.' }
        ],
        check: { q: 'The log grows to 200 GB on a machine with 16 GB of memory. Which stage of your pipeline has the hardest job?', options: ['grep, because it has to look at every line', 'sort, because it needs the whole input before it can emit one line', 'head, because it has to find the largest counts'], answer: 1, why: 'grep, cut and uniq handle one line at a time in constant memory. sort must see everything first, so real sort tools write sorted chunks to disk and merge them. MapReduce uses the same trick at scale.' },
        takeaway: 'One job per tool, plain lines between them, and an input nobody modifies. Every batch system in this chapter keeps those three habits.',
        sim: simPipes
      },
      {
        id: 'mapreduce', title: 'Map, shuffle, reduce',
        body: `<p>A pipe works until the log outgrows one disk. <span class="term">MapReduce</span> spreads the same idea over many machines. You write a <span class="term">mapper</span> that emits key-value pairs and a <span class="term">reducer</span> that sees all values for one key. The <span class="term">shuffle</span> between them brings equal keys together.</p>`,
        more: `<p>The input sits in a <span class="term">distributed file system</span>, cut into blocks, with each block stored on several machines. Here it is a file of ticket orders, and the job counts tickets sold per show.</p>
<ul><li>The mapper runs once per record and emits <code>(show, 1)</code> for each order.</li>
<li>The shuffle sends every pair to reducer number <code>hash(key) mod R</code>, sorted by key.</li>
<li>The reducer runs once per key and adds up the 1s.</li></ul>
<p>The framework starts each mapper on a machine that already stores its block, so the code travels to the data. The shuffle is the expensive part. It sorts everything the mappers emit and copies it between machines.</p>`,
        tasks: [
          { id: 'run', text: 'Run map, shuffle and reduce, one step at a time', cue: ['Run the mappers', 'Shuffle', 'Reduce', 'Start over'],
            predict: { q: 'A MapReduce job counts tickets sold per show. Its input is 12 orders for 5 different shows, and it runs with 2 reducers. How many times is the reduce function called?', options: ['12 times, once per order', '5 times, once per show', '2 times, once per reducer'], answer: 1, why: 'The shuffle groups the pairs by key. Reduce runs once per key and gets every value for that key, here a list of 1s to add up.' },
            hint: 'Press <b>Run the mappers</b>. When the same button reads <b>Shuffle</b> press it again, and once more for <b>Reduce</b>.' },
          { id: 'rekey', text: 'Change the number of reducers and run the job again', cue: ['Reducers', 'Run all three steps'],
            predict: { q: 'A MapReduce job counts tickets sold per show with 2 reducers. You run it again on the same orders with 3 reducers. What is different about the output?', options: ['Same totals, now in 3 output files', 'The totals shift a little', 'Nothing, not even the files'], answer: 0, why: 'Each reducer writes one output file. <code>hash(key) mod R</code> picks the reducer, so a new R moves keys between files and leaves every total alone.' },
            hint: 'Finish one run first. Then pick another number under <b>Reducers</b> and press <b>Run all three steps</b>. Every cube of one color still lands on one reducer.' },
          { id: 'remote', text: 'Run the mappers away from their data', cue: ['Start each mapper on the machine that stores its block', 'Run the mappers'],
            predict: { q: 'A batch job starts every mapper on a machine that does not store that mapper\u2019s input block. What does that cost?', options: ['Nothing. Reading over the network is free.', 'The job fails, because the block is missing', 'The whole input crosses the network before any work starts'], answer: 2, why: 'A mapper reads its block from wherever it lives. Run it elsewhere and every input record is copied first. At real sizes that is the whole dataset.' },
            hint: 'Untick <b>Start each mapper on the machine that stores its block</b>, then press <b>Run the mappers</b>.' }
        ],
        check: { q: 'You raise the reducer count from 2 to 3. What happens to the four orders for Lanterns?', options: ['They are spread across the three reducers to balance the load', 'They still all arrive at one reducer, possibly a different one than before', 'Each mapper keeps its own Lanterns count and the reducers are skipped'], answer: 1, why: 'The reducer is chosen by hash(key) mod R. The same key always gives the same number, so all its pairs meet in one place. Changing R can change which place.' },
        takeaway: 'Map picks the key. The shuffle brings equal keys together, sorted. Reduce sees one key at a time.',
        sim: simMR
      },
      {
        id: 'sortjoin', title: 'Joining by sorting',
        body: `<p>An order records a fan id. The promoter wants sales by city, and the city is in the fans table. Bringing the two together is a <span class="term">join</span>. A <span class="term">sort-merge join</span> lets the shuffle do it: both files are keyed by fan id, so matching records meet in one reducer.</p>`,
        more: `<p>Asking the fans database once per order would mean millions of round trips against a database that is busy selling tickets. A batch job copies the fans table into the same file system as the orders and joins the two files.</p>
<p>One set of mappers reads orders and another reads fan profiles. Both emit the fan id as the key. If the sort also puts the profile first, the reducer keeps one profile in memory and attaches it to each order as it streams past.</p>
<p>The cost: both inputs, in full, go through the shuffle. And if the profile does not come first, the reducer must hold a fan's orders in memory until it shows up.</p>`,
        tasks: [
          { id: 'shuffle', text: 'Shuffle both files by fan id', cue: 'Shuffle and sort',
            predict: { q: 'Orders and fan profiles are two separate files. A job shuffles both with the fan id as the key. Where does the profile of fan f3 end up?', options: ['In the same reducer as the orders of f3, next to them', 'In a reducer that holds only profiles', 'On whichever reducer has room'], answer: 0, why: 'Same key, same hash, same reducer. Sorting by key then puts the profile and that fan\u2019s orders side by side.' },
            hint: 'Press <b>Shuffle and sort</b>.' },
          { id: 'join', text: 'Run the join to the end with profiles sorted first', cue: 'Run to the end',
            predict: { q: 'In a sort-merge join, each fan\u2019s profile is sorted ahead of that fan\u2019s orders. One fan has 3 orders. How many records must the reducer hold in memory to join them?', options: ['4: the profile and all three orders', '1: just the profile', '3: the orders, until the profile turns up'], answer: 1, why: 'The profile arrives first, so each order is joined and written out the moment it streams past. Nothing waits.' },
            hint: 'Leave <b>Sort each fan\u2019s profile ahead of their orders</b> ticked and press <b>Run to the end</b>. Watch the tile <b>Most records held by a reducer</b>.' },
          { id: 'buffer', text: 'Run the join again without the profile-first sort', cue: ['Sort each fan\u2019s profile ahead of their orders', 'Run to the end'],
            predict: { q: 'A sort-merge join sorts by fan id only, and one fan\u2019s profile arrives after that fan\u2019s 3 orders. What does the reducer do with the orders meanwhile?', options: ['Drops them, since no profile matched', 'Writes them out with the city left empty', 'Holds all 3 in memory until the profile arrives'], answer: 2, why: 'It cannot join an order before it has the profile, so it buffers. A fan with a million orders would run the reducer out of memory.' },
            hint: 'Untick <b>Sort each fan\u2019s profile ahead of their orders</b>, then press <b>Run to the end</b>.' }
        ],
        takeaway: 'A sort-merge join lets the shuffle do the matching. Sorting one side first within each key keeps reducer memory flat, however many records a key has.',
        sim: simSortJoin
      },
      {
        id: 'hashjoin', title: 'When one side is small',
        body: `<p>The shows table has a few thousand rows. Sorting 300 GB of page views to line them up against something that small is wasteful. A <span class="term">broadcast hash join</span> loads the small table into memory in every mapper and looks each view up where it sits. No shuffle.</p>`,
        more: `<div class="vs"><div><h4>Sort-merge</h4><ul><li class="good">Works at any table size.</li><li class="bad">Both inputs, in full, go through the shuffle.</li></ul></div>
<div><h4>Broadcast hash</h4><ul><li class="good">The big input never leaves the machine that stores it.</li><li class="bad">The small table must fit in every mapper's memory.</li></ul></div>
<div><h4>Partitioned hash</h4><ul><li class="good">Each mapper loads only its own slice of the table.</li><li class="bad">Wrong output, with no error, if the inputs are split differently.</li></ul></div></div>
<p>A <span class="term">partitioned hash join</span> needs both inputs already split into the same number of partitions, by the same key, with the same hash function. Then partition 2 of the views can only match partition 2 of the table.</p>`,
        tasks: [
          { id: 'broadcast', text: 'Run sort-merge, then broadcast, and compare the network cost', cue: ['Sort-merge', 'Broadcast hash', 'Run the join'],
            predict: { q: 'Three machines hold 300 GB of page views. A broadcast hash join loads a 100 MB shows table into the mapper on each machine. How much data crosses the network?', options: ['About 300 GB, as with any join', '300 MB: three copies of the table', 'Nothing at all'], answer: 1, why: 'Only the small table travels, once to each of the 3 mappers. The views are joined on the machines that already store them.' },
            hint: 'Keep <b>Shows table</b> at 100 MB. With <b>Sort-merge</b> selected press <b>Run the join</b> and let it finish. Then pick <b>Broadcast hash</b> and run again. Compare the tile <b>Sent over the network</b>.' },
          { id: 'oom', text: 'Make the table too big to broadcast', cue: ['Shows table', 'Broadcast hash', 'Run the join'],
            predict: { q: 'A broadcast hash join has to load a 4 GB table. Each mapper has 2 GB of memory. What happens when the job runs?', options: ['It runs slower, spilling the table to disk', 'It joins only the rows that fit in memory', 'Every mapper fails before it reads a single view'], answer: 2, why: 'The hash table has to be in memory before the first lookup. It fits or the task dies. There is no slow middle ground.' },
            hint: 'Drag <b>Shows table</b> to 4 GB, pick <b>Broadcast hash</b> and press <b>Run the join</b>.' },
          { id: 'mismatch', text: 'Run a partitioned join on inputs that are split differently', cue: ['Partitioned hash', 'Run the join'],
            predict: { q: 'A partitioned hash join assumes both inputs are split the same way. This time they are not, and you run it anyway. What happens?', options: ['It finishes with no error, and the output is wrong', 'It stops with a partitioning error', 'It falls back to a sort-merge join'], answer: 0, why: 'Each mapper looks only in its own slice of the table. A view whose show sits in another slice finds no match, and nothing checks.' },
            hint: 'Pick <b>Partitioned hash</b>, leave the box about shared partitions unticked, and press <b>Run the join</b>. Keep <b>Shows table</b> at 4 GB or less.' },
          { id: 'copart', text: 'Join a 4 GB table inside 2 GB mappers, correctly', cue: ['Both inputs are split into the same 3 partitions by show id', 'Shows table', 'Partitioned hash', 'Run the join'],
            predict: { q: 'Page views and a 4 GB shows table are both split into the same 3 partitions by show id. Mappers have 2 GB. In a partitioned hash join, how much of the table does each mapper load?', options: ['All 4 GB, so it fails', 'About 1.3 GB, its own third', '2 GB, as much as fits'], answer: 1, why: 'Partition i of the views can only match partition i of the table, so a mapper needs just that slice. A third of 4 GB fits.' },
            hint: 'Tick <b>Both inputs are split into the same 3 partitions by show id</b>, set <b>Shows table</b> to 4 GB, pick <b>Partitioned hash</b> and press <b>Run the join</b>.' }
        ],
        check: { q: 'Stagelark\u2019s fans table is 60 GB and each mapper has 2 GB. The page views and the fans table are not partitioned the same way. Which join gives a correct result?', options: ['Broadcast hash', 'Partitioned hash', 'Sort-merge'], answer: 2, why: '60 GB fits in no mapper, and a partitioned join is only correct when both sides share a partitioning. Sort-merge works at any size and pays for it with a full shuffle.' },
        takeaway: 'If one input fits in memory, ship it to the big one and skip the shuffle. If the inputs share a partitioning, use it, and be sure they really do.',
        sim: simHashJoin
      },
      {
        id: 'skew', title: 'One key that is too popular',
        body: `<p>The shuffle sends every record with the same key to the same reducer. On Stagelark, visitors who are not signed in all carry the fan id <code>anon</code>. Group by fan and one reducer gets most of the data. That is <span class="term">skew</span>, and <code>anon</code> is a <span class="term">hot key</span>.</p>`,
        more: `<p>A job is finished when its slowest task is finished. The other reducers end early and wait.</p>
<p>The fix is to split the hot key. Mappers add a random suffix to it, <code>anon#0</code> to <code>anon#3</code>, so its records spread out. Each reducer produces a partial result, and a small second step adds the pieces together.</p>
<p>The cost: a second step, more code, and you have to know which keys are hot. In a join, the matching row from the other input must also be copied to every reducer that holds a piece.</p>`,
        tasks: [
          { id: 'wait', text: 'Run the job with anon at 50% or more', cue: 'Run the job',
            predict: { q: 'A job groups 400 million page views by fan id on 4 reducers. 65% of the views carry the id anon. Three reducers finish within minutes. What do they do next?', options: ['Take over part of the fourth reducer\u2019s work', 'Sit idle until the fourth one finishes'], answer: 1, why: 'All records of one key must reach one reducer, so its work cannot be handed over. The job lasts as long as its slowest task.' },
            hint: 'Leave <b>Share of views from anon</b> at 65% and press <b>Run the job</b>. Watch which bars stop early.' },
          { id: 'more', text: 'Try to fix it with 8 reducers', cue: ['Reducers', 'Run the job'],
            predict: { q: 'A job groups page views by fan id, and 65% of them carry the id anon. With 4 reducers it takes 28 minutes. You switch to 8 reducers. How long now?', options: ['About 28 minutes again', 'About 14 minutes', 'Longer than before'], answer: 0, why: 'More reducers only thin out the other keys. Every anon record still hashes to the same single reducer, and the job waits for it.' },
            hint: 'Pick <b>8</b> under <b>Reducers</b>, keep the split off and anon at 50% or more, then press <b>Run the job</b>.' },
          { id: 'split', text: 'Split the hot key and run again', cue: ['Split the hot key across all reducers', 'Run the job'],
            predict: { q: 'A job on 4 reducers takes 28 minutes because 65% of its records share one key. Mappers now spread that key over all 4 reducers, and a second step adds up the pieces. How long now?', options: ['Longer. There are two steps now.', 'The same. The total work has not changed.', 'Well under half the time'], answer: 2, why: 'The work is the same, but now all four reducers share it. The extra step only adds four partial counts, so it is short.' },
            hint: 'Tick <b>Split the hot key across all reducers</b>, keep anon at 50% or more, and press <b>Run the job</b>.' }
        ],
        check: { q: 'A job computes the median ticket price per city, and one city holds half of the orders. Can you split that city across four reducers and combine the four results?', options: ['Yes. Take the median of the four medians.', 'No. Four partial medians do not determine the true median.', 'Yes, as long as the number of reducers is even'], answer: 1, why: 'Splitting works for results that combine exactly, such as sums, counts and maximums. A median cannot be rebuilt from medians of parts. You need a different plan, such as counting values into buckets first.' },
        takeaway: 'More reducers do not fix a hot key. Splitting the key does, when partial results can be combined, and it costs you a second step.',
        sim: simSkew
      },
      {
        id: 'output', title: 'What a batch job leaves behind',
        body: `<p>A batch job usually produces a <span class="term">derived dataset</span>: something computed from raw input that could be deleted and computed again. Stagelark's show search index is one. The job reads its input without changing it, writes a fresh folder, then switches a pointer. Nothing is updated in place.</p>`,
        more: `<p>Promoter reports, recommendation tables and files loaded into a key-value store each morning are derived datasets too.</p>
<p>Compare a job that writes rows straight into the live database: a bug overwrites good data, and a crash halfway leaves the database half updated.</p>
<p>The cost: every run rebuilds everything, and the output is only as fresh as the last run.</p>
<p>Below, a job turns five show titles into an index from each word to the shows that contain it.</p>`,
        tasks: [
          { id: 'bug', text: 'Ship a buggy index build, then search for "tour"', cue: ['Tonight\u2019s code has a bug', 'Run tonight\u2019s job'],
            predict: { q: 'Tonight\u2019s build of the show search index has a bug that cuts every title off after two words. The job finishes without an error. What do fans notice?', options: ['Nothing. Yesterday\u2019s index stays live.', 'Searching for "tour" finds no shows', 'Search is down until the job is rerun'], answer: 1, why: 'The job cannot tell wrong output from right. It finished, so its output went live, and the cut-off words are simply not in the index.' },
            hint: 'Tick <b>Tonight\u2019s code has a bug</b>, press <b>Run tonight\u2019s job</b>, and keep <b>Search for</b> on <b>tour</b>.' },
          { id: 'rollback', text: 'Get search working again without rebuilding anything', cue: 'Point live at the previous run',
            predict: { q: 'A buggy search index went live last night. The output of the run before it is still in its own folder. How long does going back take?', options: ['About no time. One pointer changes.', 'As long as a full rebuild', 'Until the broken entries are repaired by hand'], answer: 0, why: 'Every run wrote a complete output into a fresh folder and updated nothing in place. Going back means naming the older folder.' },
            hint: 'With the buggy run live, press <b>Point live at the previous run</b>.' },
          { id: 'fix', text: 'Fix the code and build the index again', cue: ['Tonight\u2019s code has a bug', 'Run tonight\u2019s job'],
            predict: { q: 'A batch job built a search index. After a buggy release, you restore the old code and run it again on the same input. How does the new index compare with the old good one?', options: ['Different. Every run gets its own checksum.', 'Close, with some entries in another order', 'Identical, byte for byte'], answer: 2, why: 'The input is read-only and the code is deterministic, so the same run gives the same bytes. That is what makes a rerun safe.' },
            hint: 'Untick <b>Tonight\u2019s code has a bug</b>, then press <b>Run tonight\u2019s job</b>. Compare the new checksum with the last good run.' }
        ],
        takeaway: 'Read-only input plus write-then-switch output means a buggy run costs you a rerun. It cannot cost you your data.',
        sim: simOutput
      },
      {
        id: 'lineage', title: 'Chains of jobs, and a lost machine',
        body: `<p>Real reports chain several steps. Classic MapReduce writes every <span class="term">intermediate result</span> to the distributed file system: durable, and slow. <span class="term">Dataflow engines</span> run the chain as one job and keep intermediate data in memory. When a worker dies, they recompute what it lost from its <span class="term">lineage</span>.</p>`,
        more: `<p>Writing every stage costs twice. The writes take time, and a step cannot start until the one before it has finished everywhere.</p>
<p>Lineage records which input partition a piece of data came from and which operators were applied. To rebuild lost data, the engine runs those operators again on that partition. That gives the right answer only if the input is unchanged and the operators are deterministic.</p>
<p>The three steps here each work on one partition at a time. Real plans also contain shuffles, and the lineage records those too.</p>`,
        tasks: [
          { id: 'disk', text: 'Run the chain with every stage written to disk', cue: ['Write every stage to disk', 'Run'],
            predict: { q: 'Three steps run as three separate jobs. Each writes its whole output to the distributed file system. One partition finishes the first step early. What does it do next?', options: ['Starts the second step straight away', 'Waits until every partition of the first step is written'], answer: 1, why: 'The next job reads the finished output of the one before. Until the slowest partition is written and replicated, that output does not exist yet.' },
            hint: 'Leave <b>Write every stage to disk</b> selected, press <b>Run</b> and wait for the checksum. Note the elapsed time.' },
          { id: 'pipe', text: 'Run the same chain with the operators piped together', cue: ['Pipe operators together', 'Run'],
            predict: { q: 'Three steps that each wrote their output to disk took 12.6 minutes. A dataflow engine runs them as one job and hands records from operator to operator in memory. How long now?', options: ['Less. Fewer writes and no waiting between steps.', 'The same. The work has not changed.', 'More. Memory is smaller than disk.'], answer: 0, why: 'Only the final output is written, and a partition moves on to the next operator without waiting for the others.' },
            hint: 'Pick <b>Pipe operators together</b> and press <b>Run</b>. Compare the elapsed time with the disk run.' },
          { id: 'killdisk', text: 'Kill a worker mid-run in disk mode and let it finish', cue: ['Write every stage to disk', 'Run', 'Kill worker 2'],
            predict: { q: 'A chain of jobs writes every stage to the distributed file system. A worker dies partway through the second step. How much work has to be redone?', options: ['The whole chain, from the input', 'None. The file system has everything.', 'Only that worker\u2019s task in the second step'], answer: 2, why: 'The first step\u2019s output is safe on other machines. A spare worker reads it and reruns just the one task that was lost.' },
            hint: 'Pick <b>Write every stage to disk</b>, press <b>Run</b>, then press <b>Kill worker 2</b> while a box is filling. Wait for the run to end.' },
          { id: 'killpipe', text: 'Kill a worker mid-run in piped mode and compare', cue: ['Pipe operators together', 'Run', 'Kill worker 2'],
            predict: { q: 'A dataflow engine keeps intermediate results in memory. The worker handling partition 2 dies during the third operator. What has to run again?', options: ['Only the third operator, on partition 2', 'All three operators, on partition 2', 'All three operators, on every partition'], answer: 1, why: 'The earlier results died with the worker. Lineage says how partition 2 was made, so a spare replays that chain from the input. Other partitions are untouched.' },
            hint: 'Pick <b>Pipe operators together</b>, press <b>Run</b>, then press <b>Kill worker 2</b> while a box is filling. Compare the tile <b>Work redone</b> with the disk run.' }
        ],
        check: { q: 'One operator stamps each record with the current clock time. A worker dies and its partition is recomputed from lineage. What is the risk?', options: ['None. Lineage replays the same bytes.', 'The recomputed records carry different timestamps from the lost ones', 'The engine notices and refuses to recompute'], answer: 1, why: 'Recomputing only reproduces lost data if an operator gives the same output for the same input. Clocks, random numbers and hash-table iteration order break that. Make the operator deterministic or save its output.' },
        takeaway: 'Saving every intermediate result buys cheap recovery at a price you pay on every run. Lineage makes the normal run fast and pays only when a machine is lost.',
        sim: simLineage
      },
      {
        id: 'boss', kind: 'challenge', title: 'The nightly job',
        body: `<p>You own Stagelark's nightly job. It starts at 02:00 and reads a year of page views: 400 GB, on 16 workers with 2 GB of memory per task. Each scenario names a report someone wants by morning. Assemble the stages, pick the settings and run it.</p>`,
        more: `<p>Add stages in order, choose what <code>count</code> groups by, pick a join strategy and a partition count, and decide whether to hunt for hot keys. The lab executes your stages on a fixed sample of views to check the output, and prices every stage at full size.</p>
<p>Requirements marked <b>must have</b> cost every star if they fail. Each of the others costs one star. No single setup wins all three scenarios. The postmortem names the stage responsible.</p>`,
        levels: [{ id: 'top', title: 'Top shows per city' }, { id: 'lookup', title: 'Views per genre' }, { id: 'skew', title: 'Views per membership plan' }],
        sim: simBoss
      }
    ]
  });
})();
