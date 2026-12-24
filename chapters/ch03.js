/* Chapter 3: How databases remember. Storage engines and indexes, built up one piece at a time. */
(function () {
  'use strict';
  const D = Lab.draw, clamp = Lab.clamp;
  const plural = (n, word) => n + ' ' + word + (n === 1 ? '' : 's');
  const num = n => Math.round(n).toLocaleString('en-US');

  /* ---------- station 1: append-only log (2D) ---------- */
  function simLog(stage, lab) {
    const CAP = 40, KS = ['14C', '15A', '15B', '15C', '31F'], BULK = ['15A', '15B', '15C'];
    let recs = [], cnt = {}, scan = null, key = '14C', rnd = Lab.rng(11);
    function put(k) {
      if (recs.length >= CAP) return false;
      cnt[k] = (cnt[k] || 0) + 1; recs.push({ k, v: cnt[k] });
      tN.set(String(recs.length)); tW.set('1 append', 'ok');
      return true;
    }
    function finish(found) {
      scan.done = true; const n = scan.read;
      tR.set(plural(n, 'record'), n >= 15 ? 'bad' : n >= 5 ? 'warn' : 'ok');
      if (found) { log.add('get ' + scan.k + ' = ' + recs[scan.hit].v + '. The scan read ' + plural(n, 'record') + ', newest first, before it met a record for ' + scan.k + '.', n >= 15 ? 'warn' : 'ok'); if (n >= 15) lab.done('far'); }
      else { log.add('get ' + scan.k + ': not found. To be sure, the scan had to read all ' + plural(n, 'record') + '.', 'bad'); if (n >= 15) lab.done('miss'); }
    }
    function step() {
      if (scan.i < 0) return finish(false);
      scan.read++;
      if (recs[scan.i].k === scan.k) { scan.hit = scan.i; finish(true); } else if (--scan.i < 0) finish(false);
    }
    lab.canvas({
      height: w => clamp(60 + Math.ceil(CAP / Math.max(4, Math.floor((w - 16) / 62))) * 32, 260, 380),
      draw(ctx, w, h, t, dt) {
        if (scan && !scan.done) { scan.acc += dt; let guard = 0; while (scan.acc >= 0.07 && !scan.done && guard++ < 3) { scan.acc -= 0.07; step(); } }
        const cols = Math.max(4, Math.floor((w - 16) / 62)), cw = (w - 16) / cols, rows = Math.ceil(CAP / cols), top = 32, ch = Math.min(46, (h - top - 28) / rows);
        const newest = {}; recs.forEach((r, i) => { newest[r.k] = i; });
        D.text(ctx, 'seats.log', 10, 16, { align: 'left', size: 12, weight: 600 });
        D.text(ctx, recs.length + ' of ' + CAP + ' records', w - 10, 16, { align: 'right', size: 10.5, color: 'muted' });
        for (let i = 0; i < CAP && i <= recs.length; i++) {
          const x = 8 + (i % cols) * cw + 2, y = top + Math.floor(i / cols) * ch + 2, bw = cw - 4, bh = ch - 4;
          if (i === recs.length) { D.box(ctx, x, y, bw, bh, { fill: 'bg', stroke: 'accent', dash: [3, 3], label: 'next', size: 10.5, ink: 'accent' }); break; }
          const r = recs[i], cur = scan && !scan.done && i === scan.i, hit = scan && scan.hit === i, passed = scan && i > scan.i && i <= scan.from && !hit;
          D.box(ctx, x, y, bw, bh, { fill: passed ? 'panel2' : 'panel', stroke: hit ? 'ok' : cur ? 'hot' : 'line', width: hit || cur ? 2.5 : 1.5, label: r.k + '=' + r.v, size: 11, ink: hit ? 'ok' : newest[r.k] === i ? 'ink' : 'muted' });
        }
        const msg = !scan ? 'set appends, get scans backward from the end' : !scan.done ? 'scanning backward: ' + plural(scan.read, 'record') + ' read' : scan.hit >= 0 ? 'found after reading ' + plural(scan.read, 'record') : 'not found after reading all ' + plural(scan.read, 'record');
        D.text(ctx, msg, w / 2, h - 13, { size: 10.5, color: scan && scan.done && scan.hit < 0 ? 'bad' : 'muted' });
      }
    });
    const bar = lab.controls();
    bar.choice('Seat', KS.map(k => ({ value: k, label: k })), key, v => { key = v; });
    bar.button('Set', () => {
      if (!put(key)) { log.add('This demo file holds ' + CAP + ' records and is full. Press Reset to start a new one.', 'warn'); return; }
      log.add('set ' + key + ' = ' + cnt[key] + '. One record appended at the end. Nothing else in the file was touched.', 'ink');
      if (cnt[key] >= 3) lab.done('over');
    }, 'primary');
    bar.button('Get', () => {
      if (!recs.length) { log.add('The file is empty. Set a seat first.'); return; }
      scan = { k: key, i: recs.length - 1, from: recs.length - 1, read: 0, acc: 0, done: false, hit: -1 }; tR.set('…');
    });
    const bar2 = lab.controls();
    bar2.button('20 random sets', () => {
      let n = 0; for (let i = 0; i < 20; i++) if (put(rnd.pick(BULK))) n++;
      log.add(n ? 'Appended ' + plural(n, 'set') + ' for seats 15A, 15B and 15C.' + (n < 20 ? ' The demo file is now full.' : ' Each one cost a single append.') : 'This demo file is full. Press Reset to start a new one.', n ? 'ink' : 'warn');
    });
    bar2.button('Reset', () => { recs = []; cnt = {}; scan = null; rnd = Lab.rng(11); tN.set('0'); tW.set('–'); tR.set('–'); log.clear(); });
    const tiles = lab.tiles(), tN = tiles.tile('Records in file', '0'), tW = tiles.tile('Cost of last set'), tR = tiles.tile('Last get had to read');
    const log = lab.log();
  }

  /* ---------- station 2: hash index in memory (2D) ---------- */
  function simHash(stage, lab) {
    const CAP = 30, KS = ['14A', '14B', '14C', '14D', '14E', '14F'], REC = 10;
    let recs = [], cnt = {}, idx = {}, up = true, snap = null, boot = null, jump = null, key = '14A', now = 0, rnd = Lab.rng(23);
    const size = () => Object.keys(idx).length;
    function put(k) {
      if (recs.length >= CAP) return false;
      cnt[k] = (cnt[k] || 0) + 1; recs.push({ k, v: cnt[k] }); idx[k] = recs.length - 1; tRam.set(String(size())); return true;
    }
    function ready() { if (up) return true; log.add(boot ? 'Still starting up. The map is being rebuilt.' : 'The process is down. Press Restart.', 'warn'); return false; }
    function booted() {
      const n = boot.n, viaSnap = boot.snap; boot = null; up = true;
      tBoot.set(n + ' of ' + recs.length, n > 5 ? 'warn' : 'ok'); tRam.set(String(size()));
      log.add(viaSnap ? 'Ready. The snapshot supplied most of the map, and only ' + plural(n, 'record') + ' written after it had to be scanned.' : 'Ready. The map was rebuilt by reading all ' + plural(n, 'record') + '. A file a million times longer takes a million times as long.', viaSnap ? 'ok' : 'warn');
      if (!viaSnap && n >= 12) lab.done('rebuild');
      if (viaSnap && recs.length >= 12 && n <= 5) lab.done('snap');
    }
    lab.canvas({
      height: w => (w < 520 ? 352 : 252),
      draw(ctx, w, h, t, dt) {
        now = t;
        if (boot) { boot.acc += dt; let guard = 0; while (boot && boot.acc >= 0.09 && guard++ < 3) { boot.acc -= 0.09; if (boot.i >= recs.length) booted(); else { idx[recs[boot.i].k] = boot.i; boot.i++; boot.n++; } } }
        const ramCols = w < 520 ? 3 : 6, ew = (w - 16) / ramCols, eh = 30, ramTop = 26, dTop = ramTop + (6 / ramCols) * eh + 34, at = {};
        D.text(ctx, 'RAM', 10, 14, { align: 'left', size: 12, weight: 600, color: up ? 'ink' : 'bad' });
        D.text(ctx, up ? 'hash map: seat \u2192 byte offset' : boot ? 'rebuilding the map\u2026' : 'process down, map lost', 44, 14, { align: 'left', size: 10.5, color: up ? 'muted' : 'bad' });
        KS.forEach((k, j) => {
          const x = 8 + (j % ramCols) * ew + 2, y = ramTop + Math.floor(j / ramCols) * eh + 2, has = idx[k] != null, lit = jump && jump.k === k && now - jump.t < 2.4;
          D.box(ctx, x, y, ew - 4, eh - 4, { fill: has ? 'panel' : 'bg', stroke: lit ? 'accent' : !up && !boot ? 'bad' : 'line', width: lit ? 2.5 : 1.5, dash: has ? null : [3, 3], label: k + ' \u2192 ' + (has ? '@' + idx[k] * REC : '\u2013'), size: 11, ink: has ? 'ink' : 'muted' });
          at[k] = { x: x + (ew - 4) / 2, y: y + eh - 4 };
        });
        D.text(ctx, 'DISK', 10, dTop - 14, { align: 'left', size: 12, weight: 600 });
        D.text(ctx, snap ? 'data file \u00b7 bar = in the snapshot' : 'data file, ' + REC + ' bytes per record', 50, dTop - 14, { align: 'left', size: 10.5, color: 'muted' });
        const cols = Math.max(5, Math.floor((w - 16) / 62)), cw = (w - 16) / cols, rows = Math.ceil(CAP / cols), ch = Math.min(38, (h - dTop - 6) / rows), th = lab.theme();
        const newest = {}; recs.forEach((r, i) => { newest[r.k] = i; });
        recs.forEach((r, i) => {
          const x = 8 + (i % cols) * cw + 2, y = dTop + Math.floor(i / cols) * ch + 2, bw = cw - 4, bh = ch - 4;
          const cur = boot && i === boot.i, seen = boot && i >= boot.from && i < boot.i, tgt = jump && up && jump.i === i && now - jump.t < 2.4;
          D.box(ctx, x, y, bw, bh, { fill: seen ? 'panel2' : 'panel', stroke: tgt ? 'accent' : cur ? 'hot' : 'line', width: tgt || cur ? 2.5 : 1.5 });
          D.text(ctx, r.k + '=' + r.v, x + bw / 2, y + bh / 2 - 6, { size: 11, weight: 600, color: newest[r.k] === i ? 'ink' : 'muted' });
          D.text(ctx, '@' + i * REC, x + bw / 2, y + bh / 2 + 8, { size: 10.5, color: 'muted' });
          if (snap && i < snap.upto) { ctx.fillStyle = th.accent2; ctx.fillRect(x + 4, y + bh - 3, bw - 8, 2); }
          if (tgt) D.arrow(ctx, at[r.k].x, at[r.k].y, x + bw / 2, y - 2, { color: 'accent', width: 2 });
        });
        if (!recs.length) D.text(ctx, 'empty file', w / 2, dTop + 24, { size: 11, color: 'muted' });
      }
    });
    const bar = lab.controls();
    bar.choice('Seat', KS.map(k => ({ value: k, label: k })), key, v => { key = v; });
    bar.button('Set', () => {
      if (!ready()) return;
      if (!put(key)) { log.add('This demo file holds ' + CAP + ' records and is full. Press Reset to start a new one.', 'warn'); return; }
      log.add('set ' + key + ' = ' + cnt[key] + '. One record appended at offset @' + (recs.length - 1) * REC + ', one map entry updated.', 'ink');
    }, 'primary');
    bar.button('Get', () => {
      if (!ready()) return;
      if (idx[key] == null) { tRead.set('0', 'ok'); log.add('get ' + key + ': the map has no entry, so the key does not exist. No disk read at all.', 'ok'); return; }
      jump = { k: key, i: idx[key], t: now }; tRead.set('1', 'ok');
      log.add('get ' + key + ': the map says offset @' + idx[key] * REC + '. One jump, one read: ' + key + ' = ' + recs[idx[key]].v + '. The file holds ' + plural(recs.length, 'record') + ' and none of the others were touched.', 'ok');
      if (recs.length >= 12) lab.done('jump');
    });
    bar.button('12 random sets', () => {
      if (!ready()) return;
      let n = 0; for (let i = 0; i < 12; i++) if (put(rnd.pick(KS))) n++;
      log.add(n ? 'Appended ' + plural(n, 'record') + ' and updated the map for each.' + (n < 12 ? ' The demo file is now full.' : '') : 'This demo file is full. Press Reset to start a new one.', n ? 'ink' : 'warn');
    });
    const bar2 = lab.controls();
    bar2.button('Crash', () => {
      if (!up && !boot) { log.add('The process is already down.', 'warn'); return; }
      up = false; boot = null; idx = {}; jump = null; tRam.set('0', 'bad');
      log.add('The process crashed. The data file is on disk and intact. The hash map lived in memory, and it is gone.', 'bad');
    }, 'danger');
    bar2.button('Restart', () => {
      if (up) { log.add('The process is already running.'); return; }
      if (boot) return;
      const from = snap ? Math.min(snap.upto, recs.length) : 0;
      idx = snap ? Object.assign({}, snap.map) : {}; boot = { i: from, from, n: 0, acc: 0, snap: !!snap }; tBoot.set('…');
      log.add(snap ? 'Restart: loaded the snapshot of the map. Now scanning only the records written after it.' : 'Restart: there is no saved map, so the file is read from its first record to rebuild one.', 'accent');
    });
    bar2.button('Save index snapshot', () => {
      if (!ready()) return;
      snap = { map: Object.assign({}, idx), upto: recs.length };
      log.add('Wrote the map to disk as a snapshot that covers the first ' + plural(recs.length, 'record') + '. A restart can load it and scan only what came later.', 'ok');
    });
    bar2.button('Reset', () => { recs = []; cnt = {}; idx = {}; up = true; snap = null; boot = null; jump = null; rnd = Lab.rng(23); tRead.set('–'); tRam.set('0'); tBoot.set('–'); log.clear(); });
    const tiles = lab.tiles(), tRead = tiles.tile('Disk reads, last get'), tRam = tiles.tile('Keys held in RAM', '0'), tBoot = tiles.tile('Records scanned at restart');
    const log = lab.log();
  }

  /* ---------- station 3: segments, compaction, tombstones (2D) ---------- */
  function simCompact(stage, lab) {
    const SEG = 6, MAXSEG = 5, KS = ['14A', '14B', '14C', '14D'];
    let segs = [], sid = 1, active = { id: sid++, recs: [] }, cnt = {}, merging = null, hl = null, key = '14A', now = 0, rnd = Lab.rng(5);
    const all = () => segs.concat([active]);
    function append(rec) {
      if (active.recs.length >= SEG) { if (segs.length >= MAXSEG) return false; segs.push(active); active = { id: sid++, recs: [] }; }
      active.recs.push(rec); return true;
    }
    function mark() {
      const seen = {}, list = all(); let total = 0, live = 0;
      for (let i = list.length - 1; i >= 0; i--) for (let j = list[i].recs.length - 1; j >= 0; j--) { const rc = list[i].recs[j]; total++; rc.stale = !!seen[rc.k]; seen[rc.k] = 1; if (!rc.stale && !rc.del) live++; }
      const waste = total ? Math.round(100 * (total - live) / total) : 0;
      tTot.set(String(total)); tLive.set(String(live)); tWaste.set(waste + '%', waste >= 50 ? 'bad' : waste >= 25 ? 'warn' : 'ok');
    }
    function find(k) {
      const list = all(), ids = [];
      for (let i = list.length - 1; i >= 0; i--) { ids.push(list[i].id); for (let j = list[i].recs.length - 1; j >= 0; j--) if (list[i].recs[j].k === k) return { rec: list[i].recs[j], ids }; }
      return { rec: null, ids };
    }
    function full() { log.add('Disk full: ' + MAXSEG + ' closed segments plus the active one, and most of what they hold is out of date. Compact to get the space back.', 'bad'); lab.done('full'); }
    function finishMerge() {
      const ids = merging.ids, keep = {}; let before = 0; merging = null; hl = null;
      segs.filter(sg => ids.indexOf(sg.id) >= 0).forEach(sg => sg.recs.forEach(rc => { before++; keep[rc.k] = rc; }));
      const out = KS.filter(k => keep[k] && !keep[k].del).map(k => ({ k, v: keep[k].v })), tombs = KS.filter(k => keep[k] && keep[k].del).length;
      segs = (out.length ? [{ id: sid++, name: 'merged', recs: out }] : []).concat(segs.filter(sg => ids.indexOf(sg.id) < 0));
      mark();
      log.add('Compaction done. ' + plural(before, 'record') + ' in ' + plural(ids.length, 'segment') + ' became ' + plural(out.length, 'record') + ' in one new segment. The old files were deleted.' + (tombs ? ' ' + plural(tombs, 'tombstone') + ' went with them, since nothing older is left to hide.' : ''), 'ok');
      if (before - out.length >= 12) lab.done('reclaim');
    }
    lab.canvas({
      height: 292,
      draw(ctx, w, h, t, dt) {
        now = t;
        if (merging) { merging.t += dt; if (merging.t >= 1.6) finishMerge(); }
        const th = lab.theme(), narrow = w < 430, lw = narrow ? 54 : 84, cw = (w - lw - 14) / SEG, rh = 38, top = 26, list = all();
        D.text(ctx, 'oldest', 10, 13, { align: 'left', size: 10.5, color: 'muted' });
        list.forEach((sg, r) => {
          const y = top + r * rh, isAct = sg === active, inMerge = merging && merging.ids.indexOf(sg.id) >= 0, checked = hl && now - hl.t < 3.5 && hl.ids.indexOf(sg.id) >= 0;
          if (checked) { ctx.fillStyle = th.accent; ctx.fillRect(4, y + 3, 3, rh - 8); }
          D.text(ctx, sg.name ? (narrow ? 'mrgd' : 'merged') : (narrow ? 's' : 'seg ') + sg.id, 12, y + 10, { align: 'left', size: 11, weight: 600, color: inMerge ? 'accent' : 'ink' });
          D.text(ctx, isAct ? 'active' : inMerge ? (narrow ? 'merge' : 'compacting') : 'closed', 12, y + 24, { align: 'left', size: 10.5, color: isAct ? 'hot' : inMerge ? 'accent' : 'muted' });
          for (let i = 0; i < SEG; i++) {
            const x = lw + i * cw + 2, rc = sg.recs[i], bw = cw - 4, bh = rh - 8;
            if (!rc) { if (isAct) D.box(ctx, x, y + 2, bw, bh, { fill: 'bg', stroke: 'line', dash: [3, 3] }); continue; }
            const isHit = checked && hl.rec === rc;
            ctx.save(); if (inMerge && rc.stale) ctx.globalAlpha = Math.max(0.15, 1 - merging.t / 1.2);
            D.box(ctx, x, y + 2, bw, bh, { fill: rc.stale ? 'panel2' : 'panel', stroke: isHit ? (rc.del ? 'bad' : 'ok') : inMerge && !rc.stale ? 'accent' : rc.del && !rc.stale ? 'bad' : 'line', width: isHit || (inMerge && !rc.stale) ? 2.5 : 1.5, label: rc.del ? rc.k + ' \u2715' : rc.k + '=' + (rc.v % 100), size: narrow ? 10.5 : 11.5, ink: rc.stale ? 'muted' : rc.del ? 'bad' : 'ink' });
            if (rc.stale) { ctx.strokeStyle = th.muted; ctx.lineWidth = 1; ctx.beginPath(); ctx.moveTo(x + 6, y + 2 + bh / 2 + 1); ctx.lineTo(x + bw - 6, y + 2 + bh / 2 + 1); ctx.stroke(); }
            ctx.restore();
          }
        });
        D.text(ctx, merging ? 'compacting closed segments in the background\u2026' : 'a get checks segments from the bottom up', w / 2, h - 13, { size: 10.5, color: merging ? 'accent' : 'muted' });
      }
    });
    const bar = lab.controls();
    bar.choice('Seat', KS.map(k => ({ value: k, label: k })), key, v => { key = v; });
    bar.button('Set', () => {
      const v = (cnt[key] || 0) + 1;
      if (!append({ k: key, v })) return full();
      cnt[key] = v; mark(); log.add('set ' + key + ' = ' + v + ': appended to the active segment. Any older ' + key + ' record is now dead weight.', 'ink');
    }, 'primary');
    bar.button('Delete', () => {
      if (!append({ k: key, del: true })) return full();
      mark(); log.add('delete ' + key + ': appended a tombstone. Every older ' + key + ' record is still on disk until compaction removes it.', 'warn');
    });
    bar.button('Get', () => {
      const r = find(key); hl = { ids: r.ids, rec: r.rec, t: now };
      if (!r.rec) log.add('get ' + key + ': checked ' + plural(r.ids.length, 'segment') + ', newest first. No record for it anywhere.');
      else if (r.rec.del) { log.add('get ' + key + ': met a tombstone after checking ' + plural(r.ids.length, 'segment') + '. The key is deleted, and the search stops before any older value is reached.', 'warn'); lab.done('tomb'); }
      else log.add('get ' + key + ' = ' + r.rec.v + ': found after checking ' + plural(r.ids.length, 'segment') + ', newest first.', 'ok');
    });
    const bar2 = lab.controls();
    bar2.button('12 random updates', () => {
      let n = 0;
      for (let i = 0; i < 12; i++) { const k = rnd.pick(KS), v = (cnt[k] || 0) + 1; if (!append({ k, v })) break; cnt[k] = v; n++; }
      mark(); if (n) log.add('Appended ' + plural(n, 'update') + ' spread over the same four seats.', 'ink');
      if (n < 12) full();
    });
    bar2.button('Compact and merge', () => {
      if (merging) return;
      if (!segs.length) { log.add('Nothing to compact yet. Only the active segment exists, and it is still being written.'); return; }
      merging = { ids: segs.map(sg => sg.id), t: 0 }; hl = null;
      log.add('Compaction started on ' + plural(segs.length, 'closed segment') + '. It keeps the newest record of each key and drops the rest. Writes still go to the active segment.', 'accent');
    });
    bar2.button('Reset', () => { segs = []; sid = 1; active = { id: sid++, recs: [] }; cnt = {}; merging = null; hl = null; rnd = Lab.rng(5); mark(); log.clear(); });
    const tiles = lab.tiles(), tTot = tiles.tile('Records on disk', '0'), tLive = tiles.tile('Seats with a live value', '0'), tWaste = tiles.tile('Space wasted', '0%');
    const log = lab.log();
    mark();
  }

  /* ---------- station 4: LSM-tree as stacked levels (3D) ---------- */
  function simLsm(stage, lab) {
    const s = lab.scene3d({ height: 400, camera: [3.3, 4.5, 10.3], target: [0, 1.9, 0] });
    if (!s) return;
    const WK = ['A03', 'A11', 'B02', 'B07', 'B14', 'C05', 'D01', 'D09', 'D12', 'E04', 'F08', 'G02', 'G10', 'H06', 'J03', 'K11'], MISS = ['C09', 'E10', 'H01'];   // seats: row letter, then number
    const FILE = 4, LY = [2.5, 1.3, 0.1], MEMY = 3.7, TOP = [0, MEMY, 0], CLIENT = [-3.3, MEMY + 0.15, 0];
    const KIND = { range: { txt: 'range: no', short: 'no', tone: '' }, bloom: { txt: 'filter: no', short: 'skip', tone: 'ok', col: 'ok' }, miss: { txt: 'read: miss', short: 'miss', tone: 'bad', col: 'bad' }, hit: { txt: 'read: hit', short: 'hit', tone: 'accent', col: 'hot' } };
    let mem = {}, L = [[], [], []], seq = 0, rnd = Lab.rng(17), turn = 0, now = 0, quiet = false, bloomOn = false, narrow = null, lastW = 0, drawn = [];
    const code = (k, i) => k.charCodeAt(i);
    const bit1 = k => (code(k, 0) * 7 + code(k, 1) * 13 + code(k, 2) * 29) % 16, bit2 = k => (code(k, 0) * 3 + code(k, 1) * 31 + code(k, 2) * 11 + 5) % 16;
    const maybe = (f, k) => !!(f.bits & (1 << bit1(k))) && !!(f.bits & (1 << bit2(k)));
    function mkFile(ents) {
      const f = { keys: ents.map(e => e[0]), vals: {}, bits: 0, flash: null, shown: '' };
      ents.forEach(e => { f.vals[e[0]] = e[1]; f.bits |= (1 << bit1(e[0])) | (1 << bit2(e[0])); });
      f.lo = f.keys[0]; f.hi = f.keys[f.keys.length - 1]; return f;
    }
    const chunk = map => { const ks = Object.keys(map).sort(), out = []; for (let i = 0; i < ks.length; i += FILE) out.push(mkFile(ks.slice(i, i + FILE).map(k => [k, map[k]]))); return out; };
    const range = f => (narrow ? f.lo.slice(0, 1) + '\u2013' + f.hi.slice(0, 1) : f.lo + '\u2013' + f.hi);

    LY.forEach((y, i) => { s.box({ size: [7.7, 0.06, 1.9], pos: [0, y - 0.27, 0], color: 'muted', opacity: 0.22 }); s.label('L' + i, [-4.25, y, 0], { tone: 'plain' }); });
    const memMesh = s.box({ size: [2.6, 0.46, 1.4], pos: TOP, color: 'hot' }), memLabel = s.label('', memMesh, { dy: 0.62 });
    const client = s.sphere({ r: 0.26, pos: CLIENT, color: 'ink' }); const clientLabel = s.label('client', client, { dy: 0.5, tone: 'plain' });

    function rebuild() {
      drawn.forEach(f => { s.remove(f.mesh); f.label.remove(); }); drawn = [];
      L.forEach((files, lv) => files.forEach((f, j) => {
        f.pos = [(j - (files.length - 1) / 2) * 1.85, LY[lv], 0]; f.lv = lv; f.flash = null; f.shown = '';
        f.mesh = s.box({ size: [1.6, 0.42, 1.3], pos: f.pos, color: lv ? 'accent2' : 'accent' }); f.mesh.userData.file = f;
        f.label = s.label('', f.mesh, { dy: 0.46 }); drawn.push(f);
      }));
      tFiles.set(String(drawn.length));
      const ks = Object.keys(mem).sort(); memLabel.set('memtable ' + ks.length + '/' + FILE + (ks.length ? ': ' + ks.join(' ') : ''));
    }
    function compact() {
      if (!L[0].length) { if (!quiet) log.add('L0 is empty. There is nothing to compact.'); return; }
      const map = {}, n0 = L[0].length; let before = 0;
      L[1].forEach(f => { before += f.keys.length; Object.assign(map, f.vals); });
      for (let i = n0 - 1; i >= 0; i--) { before += L[0][i].keys.length; Object.assign(map, L[0][i].vals); }
      L[0] = []; L[1] = chunk(map);
      const after = Object.keys(map).length;
      if (!quiet) {
        log.add('Compaction: ' + plural(n0, 'L0 file') + ' merged with L1 in one sorted pass. ' + before + ' entries went in, ' + after + ' came out' + (before > after ? ', because older values of the same key were dropped' : '') + '. L1 files do not overlap.', 'accent');
        lab.done('compact'); s.packet({ from: [0, LY[0], 0], to: [0, LY[1], 0], dur: 0.6, color: 'accent', r: 0.22, arc: 0.3 });
      }
      if (L[1].length > 2) {
        const m2 = {}; L[2].forEach(f => Object.assign(m2, f.vals)); L[1].forEach(f => Object.assign(m2, f.vals)); L[1] = []; L[2] = chunk(m2);
        if (!quiet) { log.add('L1 grew past two files, so it was merged down into L2, the largest and oldest level.', 'accent'); s.packet({ from: [0, LY[1], 0], to: [0, LY[2], 0], dur: 0.7, color: 'accent2', r: 0.22, arc: 0.3 }); }
      }
    }
    function flush() {
      const f = mkFile(Object.keys(mem).sort().map(k => [k, mem[k]])); L[0].unshift(f); mem = {};
      if (!quiet) { log.add('The memtable was full. Its ' + FILE + ' keys were written out, already sorted, as one new file in L0: ' + f.lo + ' to ' + f.hi + '.', 'accent'); lab.done('flush'); s.packet({ from: TOP, to: [0, LY[0], 0], dur: 0.5, color: 'accent', r: 0.2, arc: 0.2 }); }
      if (L[0].length > 3) compact();
    }
    function write1() { const k = rnd.pick(WK); mem[k] = ++seq; if (Object.keys(mem).length >= FILE) flush(); return k; }
    function depth(k) { if (mem[k] != null) return 0; for (let lv = 0; lv < 3; lv++) if (L[lv].some(f => f.vals[k] != null)) return lv + 1; return -1; }
    function get(k) {
      const pts = [CLIENT, TOP]; let reads = 0, skipped = 0, found = null, where = '', i = 0;
      drawn.forEach(f => { f.flash = null; f.shown = ''; });
      const visit = (f, kind) => { f.flash = { kind, from: now + 0.7 + i * 0.4, until: now + 4.2 + i * 0.4 }; pts.push(f.pos); i++; };
      if (mem[k] != null) { found = mem[k]; where = 'memtable'; }
      else for (let lv = 0; lv < 3 && found == null; lv++) for (const f of L[lv]) {
        if (k < f.lo || k > f.hi) { if (lv === 0) visit(f, 'range'); continue; }
        if (bloomOn && !maybe(f, k)) { skipped++; visit(f, 'bloom'); continue; }
        reads++;
        if (f.vals[k] != null) { found = f.vals[k]; where = 'L' + lv; visit(f, 'hit'); break; }
        visit(f, 'miss');
      }
      for (let j = 0; j + 1 < pts.length; j++) { const a = pts[j], b = pts[j + 1]; lab.after(j * 0.4, () => s.packet({ from: a, to: b, dur: 0.36, arc: 0.25, color: 'hot' })); }
      tReads.set(String(reads), reads > 1 ? 'bad' : 'ok'); tSkip.set(bloomOn ? String(skipped) : 'filters off', bloomOn && skipped ? 'ok' : '');
      const skipTxt = skipped ? ' Bloom filters ruled out ' + plural(skipped, 'file') + ' without touching the disk.' : '';
      if (found != null && where === 'memtable') log.add('get ' + k + ' = ' + found + ': found in the memtable. No disk read.', 'ok');
      else if (found != null) log.add('get ' + k + ' = ' + found + ': found in ' + where + ' after ' + plural(reads, 'disk read') + '.' + skipTxt + (reads > 1 ? ' The other ' + plural(reads - 1, 'read') + ' hit files whose key range covers ' + k + ' but which do not hold it.' : ''), reads > 1 ? 'warn' : 'ok');
      else if (!bloomOn) log.add('get ' + k + ': not found. ' + (reads ? plural(reads, 'file') + ' had a key range that covers ' + k + ', and each one had to be read to learn that it is not there.' : 'No file has a key range that covers it, so no disk read was needed.'), reads ? 'bad' : 'ok');
      else log.add('get ' + k + ': not found.' + skipTxt + (reads ? ' ' + plural(reads, 'filter') + ' said "maybe", the file was read, and the key was not in it: a false positive.' : ' No disk read.'), reads ? 'warn' : 'ok');
      if (found == null && !bloomOn && reads >= 2) lab.done('waste');
      if (found == null && bloomOn && skipped >= 1) lab.done('bloom');
    }
    function reset() {
      mem = {}; L = [[], [], []]; seq = 0; rnd = Lab.rng(17); turn = 0; quiet = true;
      for (let i = 0; i < 9; i++) write1(); compact(); for (let i = 0; i < 9; i++) write1();
      quiet = false; rebuild(); tReads.set('–'); tSkip.set(bloomOn ? '–' : 'filters off');
    }
    s.onFrame(t => {
      now = t;
      const cw = s.el.clientWidth || 600;
      if (cw !== lastW) {   // widen the lens only as far as this width needs, so the stack stays large in the frame
        lastW = cw; narrow = cw < 460; s.camera.fov = clamp(2 * Math.atan(182 / cw) * 180 / Math.PI, 40, 62); s.camera.updateProjectionMatrix();
        clientLabel.dy = narrow ? -0.55 : 0.5; drawn.forEach(f => { f.shown = ''; });
      }
      drawn.forEach(f => {
        const fl = f.flash && t >= f.flash.from && t < f.flash.until ? f.flash.kind : 'none';
        if (f.shown === fl) return; f.shown = fl;
        const k = KIND[fl]; s.setColor(f.mesh, (k && k.col) || (f.lv ? 'accent2' : 'accent')); f.label.set(k ? (narrow ? k.short : k.txt) : range(f)); f.label.tone(k ? k.tone : '');
      });
    });
    s.onPick(() => drawn.map(f => f.mesh), mesh => {
      const f = mesh.userData.file; if (!f) return;
      let bits = ''; for (let i = 0; i < 16; i++) bits += f.bits & (1 << i) ? '1' : '0';
      note.set('<b>L' + f.lv + ' file ' + f.lo + '\u2013' + f.hi + '</b> holds ' + f.keys.map(k => k + '=' + f.vals[k]).join(', ') + ', in sorted order. Its Bloom filter is 16 bits, two per key: <code>' + bits + '</code>');
    });
    const bar = lab.controls();
    bar.button('Write a key', () => { const k = write1(); s.packet({ from: CLIENT, to: TOP, dur: 0.35, arc: 0.2 }); log.add('set ' + k + ' = ' + seq + ': logged to disk, then placed in the memtable.', 'ink'); rebuild(); }, 'primary');
    bar.button('Write 6', () => { const ks = []; for (let i = 0; i < 6; i++) ks.push(write1()); s.packet({ from: CLIENT, to: TOP, dur: 0.35, arc: 0.2 }); log.add('Wrote ' + ks.join(', ') + '.', 'ink'); rebuild(); });
    bar.button('Compact L0 now', () => { compact(); rebuild(); });
    const bar2 = lab.controls();
    bar2.button('Get an old key', () => {
      const have = WK.map(k => [k, depth(k)]).filter(e => e[1] >= 0), deep = Math.max.apply(null, have.map(e => e[1]).concat(-1));
      if (deep < 0) { log.add('Nothing has been written yet.'); return; }
      const pool = have.filter(e => e[1] === deep); get(pool[turn++ % pool.length][0]);
    });
    bar2.button('Get a missing key', () => {
      const cover = k => L[0].filter(f => k >= f.lo && k <= f.hi).length + L[1].filter(f => k >= f.lo && k <= f.hi).length + L[2].filter(f => k >= f.lo && k <= f.hi).length;
      get(MISS.slice().sort((a, b) => cover(b) - cover(a))[0]);
    });
    bar2.toggle('Bloom filters', false, v => { bloomOn = v; tSkip.set(v ? '–' : 'filters off'); log.add(v ? 'Bloom filters on. Each file keeps a small bitmap in memory that can say "this key is certainly not in me".' : 'Bloom filters off. The only way to know whether a file holds a key is to read it.', 'accent'); });
    bar2.button('Reset', () => { log.clear(); reset(); });
    const tiles = lab.tiles(), tReads = tiles.tile('Disk reads, last get'), tSkip = tiles.tile('Files skipped by filter'), tFiles = tiles.tile('Sorted files on disk');
    const log = lab.log();
    const note = lab.note('Newest data is at the top. Each box below the memtable is one sorted file, labelled with its first and last seat. Click a file to see what is inside.');
    reset();
  }

  /* ---------- station 5: B-tree, page splits and the write-ahead log (2D) ---------- */
  function simBtree(stage, lab) {
    const MAXK = 16, FULL = 3, PH = 26;
    let root, pid = 0, acked, orphan, down, torn, hl, rnd, wal, walOn = false, now = 0, quiet = false, cell = 20;
    const mk = (keys, kids) => ({ id: ++pid, keys, kids: kids || null, x: null, y: null, born: quiet ? -9 : now });
    const walk = (n, fn) => { fn(n); if (n.kids) n.kids.forEach(c => walk(c, fn)); };
    const count = () => { let c = 0; walk(root, n => { c += n.keys.length; }); return c; };
    const height = () => { let hgt = 1, n = root; while (n.kids) { n = n.kids[0]; hgt++; } return hgt; };
    function path(key) {
      const p = []; let n = root;
      for (;;) { p.push(n); if (n.keys.indexOf(key) >= 0) return { p, found: true }; if (!n.kids) return { p, found: false }; let i = 0; while (i < n.keys.length && key > n.keys[i]) i++; n = n.kids[i]; }
    }
    function ins(n, key, st) {
      if (!n.kids) { n.keys.push(key); n.keys.sort((a, b) => a - b); st.writes++; }
      else { let i = 0; while (i < n.keys.length && key > n.keys[i]) i++; const up = ins(n.kids[i], key, st); if (up) { n.keys.splice(i, 0, up.key); n.kids.splice(i + 1, 0, up.right); st.writes++; } }
      if (n.keys.length <= FULL) return null;
      const right = mk(n.keys.slice(3), n.kids ? n.kids.slice(3) : null), mid = n.keys[2];
      right.x = n.x; right.y = n.y; n.keys = n.keys.slice(0, 2); if (n.kids) n.kids = n.kids.slice(0, 3);
      st.splits++; st.writes++; return { key: mid, right };
    }
    function insert(key) {
      const st = { writes: 0, splits: 0, grew: false }, up = ins(root, key, st);
      if (up) { const old = root; root = mk([up.key], [old, up.right]); root.x = old.x; root.y = old.y; st.writes++; st.grew = true; }
      return st;
    }
    function freshKey() {
      for (let i = 0; i < 300; i++) { const k = rnd.int(10, 99); if (!acked.has(k) && !path(k).found) return k; }
      for (let k = 10; k < 100; k++) if (!acked.has(k) && !path(k).found) return k;
      return null;
    }
    function logRec(text, state) { wal.push({ text, state }); if (wal.length > 3) wal.shift(); }
    function paint() {
      let reach = 0; acked.forEach(k => { if (path(k).found) reach++; });
      tReach.set(reach + ' of ' + acked.size, reach === acked.size ? 'ok' : 'bad'); tH.set(String(height()));
    }
    function doInsert() {
      if (down) { log.add('The process is down. Press Restart first.', 'warn'); return false; }
      if (count() >= MAXK) { log.add('This demo tree stops at ' + MAXK + ' keys. Press Reset to grow a new one.', 'warn'); return false; }
      const key = freshKey(); if (key == null) { log.add('No unused keys are left. Press Reset.', 'warn'); return false; }
      if (walOn) logRec('ins ' + key, 'ok');
      const st = insert(key); acked.add(key);
      hl = { ids: path(key).p.map(n => n.id), key, found: true, t: now };
      tW.set(st.writes + (walOn ? ' + log' : ''), st.splits ? 'warn' : 'ok');
      if (!quiet) {
        log.add('insert ' + key + ': ' + (st.splits ? 'the leaf was full, so it split in two and its middle key moved up to the parent' + (st.grew ? '. The root split as well, and the tree is one level taller' : '') + '. ' + st.writes + ' pages written.' : 'walked down ' + plural(height(), 'page') + ' and rewrote 1 leaf page.') + (walOn ? ' The change went to the log first.' : ''), st.splits ? 'accent' : 'ink');
        if (st.splits) lab.done('split');
      }
      paint(); return true;
    }
    function doCrash() {
      if (down) { log.add('The process is already down. Press Restart.', 'warn'); return; }
      let pick = null; const start = rnd.int(0, 89);
      for (let j = 0; j < 90 && !pick; j++) { const k = 10 + (start + j) % 90; if (acked.has(k)) continue; const r = path(k), leaf = r.p[r.p.length - 1]; if (!r.found && leaf.keys.length === FULL) pick = { k, leaf }; }
      if (!pick) { log.add('No leaf page is full, so no insert would cause a split right now. Insert a few more keys first.', 'warn'); return; }
      const leaf = pick.leaf, orig = leaf.keys.slice(), four = orig.concat(pick.k).sort((a, b) => a - b);
      torn = { leaf, orig, key: pick.k, wal: walOn, lost: [four[2], four[3]].filter(k => k !== pick.k) };
      leaf.keys = four.slice(0, 2); orphan = { keys: [four[3]], up: four[2], x: leaf.x, dead: false }; down = true; hl = null;
      if (walOn) logRec('ins ' + pick.k + ' + split', 'open');
      tW.set('2 of 3', 'bad');
      log.add('insert ' + pick.k + ' hit the full leaf [' + orig.join(' ') + '] and began a split. The left half and the new right page reached the disk. The process crashed before the parent page was updated.', 'bad');
      paint();
    }
    function doRestart() {
      if (!down) { log.add('The process is already running.'); return; }
      down = false;
      if (torn && torn.wal) {
        torn.leaf.keys = torn.orig; orphan = null; insert(torn.key); acked.add(torn.key); wal.forEach(r => { if (r.state === 'open') r.state = 'done'; });
        log.add('Restart: the write-ahead log holds the whole insert, written before any page was touched. Replaying it redoes all three page writes. Every acknowledged key is reachable.', 'ok'); lab.done('wal');
      } else if (torn) {
        orphan.dead = true;
        log.add('Restart: there is no log, so the database has to trust the pages as they are. No parent points at the new page, and key ' + orphan.up + ' was on its way up. Acknowledged keys now unreachable: ' + (torn.lost.join(' and ') || 'none') + '.', 'bad'); lab.done('torn');
      }
      torn = null; paint();
    }
    function lookup(key) {
      if (down) { log.add('The process is down. Press Restart to see what a lookup finds.', 'warn'); return; }
      const r = path(key); hl = { ids: r.p.map(n => n.id), key, found: r.found, t: now };
      if (r.found) { log.add('lookup ' + key + ': read ' + plural(r.p.length, 'page') + ' from the root down and found it.', 'ok'); if (r.p.length >= 2) lab.done('path'); }
      else log.add('lookup ' + key + ': followed the pointers through ' + plural(r.p.length, 'page') + ' and it is not there. That key was acknowledged before the crash.', 'bad');
    }
    function reset() {
      pid = 0; quiet = true; rnd = Lab.rng(31); root = mk([]); acked = new Set(); orphan = null; down = false; torn = null; hl = null; wal = [];
      for (let i = 0; i < 7; i++) doInsert();   // seven keys leave one leaf full, so a split can be shown at once
      quiet = false; hl = null; tW.set('–'); paint();
    }
    lab.canvas({
      height: 324,
      draw(ctx, w, h, t, dt) {
        now = t; const th = lab.theme(), leaves = []; walk(root, n => { if (!n.kids) leaves.push(n); });
        const gap = 6, cells = leaves.reduce((a, n) => a + Math.max(1, n.keys.length), 0);
        cell = clamp((w - 20 - leaves.length * (gap + 6)) / cells, 15, 30);
        let x = (w - (cells * cell + leaves.length * 6 + (leaves.length - 1) * gap)) / 2, leafY = 24;
        leaves.forEach(n => { n.w = Math.max(1, n.keys.length) * cell + 6; n.tx = x + n.w / 2; x += n.w + gap; });
        (function place(n, d) { n.ty = 24 + d * 68; if (n.kids) { n.kids.forEach(c => place(c, d + 1)); n.w = n.keys.length * cell + 6; n.tx = (n.kids[0].tx + n.kids[n.kids.length - 1].tx) / 2; } else leafY = n.ty; })(root, 0);
        const k = Math.min(1, dt * 9);
        walk(root, n => { if (n.x == null) n.x = n.tx; if (n.y == null) n.y = n.ty; n.x += (n.tx - n.x) * k; n.y += (n.ty - n.y) * k; });
        walk(root, n => { if (n.kids) n.kids.forEach((c, i) => { ctx.beginPath(); ctx.moveTo(n.x - n.w / 2 + 3 + i * cell, n.y + PH); ctx.lineTo(c.x, c.y); ctx.strokeStyle = th.muted; ctx.lineWidth = 1; ctx.stroke(); }); });
        walk(root, n => {
          const pi = hl ? hl.ids.indexOf(n.id) : -1, lit = pi >= 0 && now - hl.t > pi * 0.3 && now - hl.t < 5, fresh = now - n.born < 1.6;
          D.box(ctx, n.x - n.w / 2, n.y, n.w, PH, { fill: 'panel', stroke: lit ? 'accent' : fresh ? 'hot' : 'muted', width: lit || fresh ? 2.5 : 1.5, r: 5 });
          n.keys.forEach((key, i) => {
            const kx = n.x - n.w / 2 + 3 + (i + 0.5) * cell, on = lit && hl.found && hl.key === key;
            if (on) { D.rrect(ctx, kx - cell / 2 + 1, n.y + 4, cell - 2, PH - 8, 4); ctx.fillStyle = th.ok; ctx.fill(); }
            D.text(ctx, String(key), kx, n.y + PH / 2 + 1, { size: cell < 19 ? 10.5 : 12, weight: 600, color: on ? 'bg' : 'ink' });
          });
        });
        if (orphan) {
          const ox = clamp(orphan.x == null ? w / 2 : orphan.x + 10, 96, w - 96), oy = leafY + PH + 16, tone = orphan.dead ? 'bad' : 'warn';
          orphan.rect = { x: ox - 40, y: oy, w: 80, h: PH };
          D.box(ctx, ox - 40, oy, 34, PH, { fill: 'panel', stroke: tone, dash: [4, 3], label: String(orphan.keys[0]), size: 11.5, r: 5 });
          D.pill(ctx, orphan.up + ' \u2191', ox + 18, oy + PH / 2, { bg: 'panel2', fg: tone, stroke: tone, size: 11 });
          D.text(ctx, orphan.dead ? 'lost: no parent points here' : 'written, not linked yet', ox, oy + PH + 12, { size: 10.5, color: tone });
        }
        const y0 = h - 64; let wx = 10;
        D.text(ctx, walOn || wal.length ? 'write-ahead log' + (walOn ? '' : ' (now off)') : 'write-ahead log: off', 10, y0, { align: 'left', size: 10.5, color: walOn ? 'ink' : 'muted' });
        wal.forEach(r => { const wd = r.state === 'ok' ? 58 : 110; D.box(ctx, wx, y0 + 10, wd, 22, { fill: 'panel', stroke: r.state === 'open' ? 'hot' : r.state === 'done' ? 'ok' : 'line', label: r.text, size: 10.5, r: 4 }); wx += wd + 6; });
        D.text(ctx, down ? 'PROCESS CRASHED. Press Restart.' : 'click any key to look it up', w / 2, h - 12, { size: 10.5, color: down ? 'bad' : 'muted', weight: down ? 600 : 500 });
      },
      onClick(x, y) {
        let key = null;
        walk(root, n => { if (n.x != null && y >= n.y && y <= n.y + PH) n.keys.forEach((kk, i) => { const kx = n.x - n.w / 2 + 3 + i * cell; if (x >= kx && x <= kx + cell) key = kk; }); });
        if (key == null && orphan && orphan.rect && y >= orphan.rect.y && y <= orphan.rect.y + orphan.rect.h && x >= orphan.rect.x && x <= orphan.rect.x + orphan.rect.w) key = x < orphan.rect.x + 40 ? orphan.keys[0] : orphan.up;
        if (key != null) lookup(key);
      }
    });
    const bar = lab.controls();
    bar.button('Insert a key', doInsert, 'primary');
    bar.button('Insert 5', () => { for (let i = 0; i < 5; i++) if (!doInsert()) break; });
    bar.toggle('Write-ahead log', false, v => { walOn = v; log.add(v ? 'Write-ahead log on. Every change is appended to the log and synced before any page is modified.' : 'Write-ahead log off. Pages are changed in place with no record of what was intended.', 'accent'); });
    const bar2 = lab.controls();
    bar2.button('Crash during a split', doCrash, 'danger');
    bar2.button('Restart', doRestart);
    bar2.button('Reset', () => { log.clear(); reset(); });
    const tiles = lab.tiles(), tReach = tiles.tile('Acknowledged keys reachable'), tH = tiles.tile('Levels = page reads per lookup'), tW = tiles.tile('Pages written, last insert');
    const log = lab.log();
    reset();
  }

  /* ---------- station 6: LSM-tree versus B-tree on the same workload (2D) ---------- */
  /* Two small real engines over 256 keys, 16 records per page. They count what they write and read. No tuned constants. */
  const DK = 256, DPAGE = 16;
  function makeDuel(seed) {
    const r = Lab.rng(seed), lsm = { mem: new Set(), l0: [], l1: new Set(), budget: 0, w: 0, rd: 0, stalls: 0 }, bt = { leaves: [[]], dirty: new Set(), n: 0, w: 0, rd: 0 }, tot = { writes: 0, reads: 0 };
    const leaves = bt.leaves, order = []; for (let i = 0; i < DK; i++) order.push(i);
    for (let i = DK - 1; i > 0; i--) { const j = r.int(0, i), tmp = order[i]; order[i] = order[j]; order[j] = tmp; }
    const leafOf = k => { let i = 0; while (i + 1 < leaves.length && leaves[i + 1][0] <= k) i++; return i; };
    order.forEach(k => { const i = leafOf(k), lf = leaves[i]; lf.push(k); lf.sort((a, b) => a - b); if (lf.length > DPAGE) leaves.splice(i, 1, lf.slice(0, DPAGE / 2), lf.slice(DPAGE / 2)); });
    function compact(force) {
      const ev = {};
      if (lsm.l0.length >= 4 || (force && lsm.l0.length)) {
        const out = new Set(lsm.l1); lsm.l0.forEach(run => run.forEach(k => out.add(k)));
        if (force || lsm.budget >= out.size) { lsm.budget -= out.size; lsm.w += out.size; lsm.l1 = out; lsm.l0 = []; ev.c01 = true; }
      }
      if (lsm.l1.size > 64 && lsm.budget >= DK) { lsm.budget -= DK; lsm.w += DK; lsm.l1 = new Set(); ev.c12 = true; }   // L2 always holds all 256 keys, so the merge rewrites 256 records
      return ev;
    }
    function step(writePct, perTick, bloom) {
      const ev = { reads: [], ckpt: null, flush: false, stall: false };
      for (let i = 0; i < 4; i++) {
        const k = r.int(0, DK - 1), lf = leafOf(k);
        if (r() * 100 < writePct) {
          tot.writes++;
          lsm.w++; lsm.mem.add(k);                                    // log record, then memtable
          if (lsm.mem.size >= DPAGE) { lsm.w += lsm.mem.size; lsm.l0.push(lsm.mem); lsm.mem = new Set(); ev.flush = true; if (lsm.l0.length >= 12) { lsm.stalls++; ev.stall = true; compact(true); } }
          bt.w++; bt.dirty.add(lf);                                   // log record, then the page is changed in memory
          if (++bt.n % DPAGE === 0) { bt.w += bt.dirty.size * DPAGE; ev.ckpt = Array.from(bt.dirty); bt.dirty.clear(); }
        } else {
          tot.reads++; const scanRange = tot.reads % 5 === 0; let pages = 0;
          if (scanRange) pages = lsm.l0.length + (lsm.l1.size ? 1 : 0) + 1;      // a range scan has to merge every run
          else if (!lsm.mem.has(k)) {
            let found = false;
            for (let j = lsm.l0.length - 1; j >= 0 && !found; j--) { if (lsm.l0[j].has(k)) { found = true; pages++; } else if (!bloom) pages++; }
            if (!found && lsm.l1.size) { if (lsm.l1.has(k)) { found = true; pages++; } else if (!bloom) pages++; }
            if (!found) pages++;
          }
          lsm.rd += pages;
          const leaf = leaves[lf], at = leaf.indexOf(k);
          bt.rd += scanRange && at + 4 > leaf.length && lf + 1 < leaves.length ? 2 : 1;
          ev.reads.push(lf);
        }
      }
      lsm.budget = Math.max(-DK, Math.min(lsm.budget + perTick, 2 * DK));
      const c = compact(false); ev.c01 = c.c01; ev.c12 = c.c12;
      return ev;
    }
    const space = () => (lsm.l0.reduce((a, run) => a + run.size, 0) + lsm.l1.size + DK) / DK;
    return { lsm, bt, tot, step, space };
  }
  /* Pure: the same workload run for 6,000 operations on fresh engines. */
  function duelModel(writePct, budgetPct, bloom) {
    const e = makeDuel(3), T = 1500, p = writePct / 100; let sp = 0;
    for (let t = 0; t < T; t++) { e.step(writePct, budgetPct * 0.4, bloom); sp += e.space(); }
    const W = Math.max(1, e.tot.writes), R = Math.max(1, e.tot.reads);
    const side = (o, space) => { const wa = o.w / W, rd = o.rd / R; return { wa, rd, space, work: 100 * (p * wa / DPAGE + (1 - p) * rd) }; };
    const out = { lsm: side(e.lsm, sp / T), bt: side(e.bt, e.bt.leaves.length * DPAGE / DK) };
    out.lsm.stalls = e.lsm.stalls; return out;
  }
  function simDuel(stage, lab) {
    let pct = 50, budget = 100, bloom = false, live = makeDuel(9), model = duelModel(pct, budget, bloom), acc = 0, now = 0, dwell = 0, stalls = 0, stallUntil = -1;
    const flushT = {}, readT = {};
    const METRICS = [['Bytes written to disk per byte of user data', 'wa', v => v.toFixed(1) + '\u00d7'], ['Disk pages read per lookup', 'rd', v => v.toFixed(2)], ['Disk space per byte of live data', 'space', v => v.toFixed(2) + '\u00d7'], ['Disk pages per 100 operations, this mix', 'work', v => v.toFixed(0)]];
    function changed() { model = duelModel(pct, budget, bloom); dwell = 0; }
    lab.canvas({
      height: 408,
      draw(ctx, w, h, t, dt) {
        now = t; acc += dt; dwell += dt;
        let guard = 0;
        while (acc >= 1 / 12 && guard++ < 3) {
          acc -= 1 / 12; const ev = live.step(pct, budget * 0.4, bloom);
          if (ev.ckpt) ev.ckpt.forEach(i => { flushT[i] = now + 0.4; });
          ev.reads.forEach(i => { readT[i] = now + 0.2; });
          if (ev.stall) { stalls++; stallUntil = now + 1.6; tStall.set(String(stalls), 'bad'); lab.done('stall'); }
        }
        if (acc > 0.5) acc = 0;
        if (dwell > 1.5) { if (pct >= 90 && model.lsm.work < model.bt.work) lab.done('wheavy'); if (pct <= 10 && model.bt.work < model.lsm.work) lab.done('rheavy'); }
        const th = lab.theme(), mid = w / 2, pw = mid - 16, lx = 8, rx = mid + 8, L = live.lsm, n0 = L.l0.length;
        tRuns.set(String(n0 + (L.l1.size ? 1 : 0) + 1), n0 >= 8 ? 'bad' : n0 >= 5 ? 'warn' : 'ok');
        D.text(ctx, 'LSM-tree', lx, 14, { align: 'left', size: 12.5, weight: 600, color: 'accent' });
        D.text(ctx, 'B-tree', rx, 14, { align: 'left', size: 12.5, weight: 600, color: 'accent2' });
        ctx.strokeStyle = th.line; ctx.lineWidth = 1; ctx.beginPath(); ctx.moveTo(mid, 6); ctx.lineTo(mid, 166); ctx.stroke();
        const bx = lx + 30, bw = pw - 30;
        const lane = (name, y, hgt, frac, color) => { D.text(ctx, name, lx, y + hgt / 2, { align: 'left', size: 10.5, color: 'muted' }); D.rrect(ctx, bx, y, bw, hgt, 3); ctx.fillStyle = th.panel2; ctx.fill(); if (frac > 0) { D.rrect(ctx, bx, y, Math.max(4, bw * Math.min(1, frac)), hgt, 3); ctx.fillStyle = th[color]; ctx.fill(); } };
        lane('mem', 28, 10, L.mem.size / DPAGE, 'hot');
        D.text(ctx, 'L0', lx, 50, { align: 'left', size: 10.5, color: 'muted' });
        for (let i = 0; i < 12; i++) { const x = bx + (i % 2) * (bw / 2 + 1), y = 44 + Math.floor(i / 2) * 11; D.rrect(ctx, x, y, bw / 2 - 1, 8, 2); ctx.fillStyle = i < n0 ? (n0 >= 10 ? th.bad : n0 >= 6 ? th.warn : th.accent) : th.panel2; ctx.fill(); }
        lane('L1', 114, 12, L.l1.size / DK, 'accent');
        lane('L2', 132, 14, 1, 'accent');
        if (now < stallUntil) D.text(ctx, 'WRITE STALL', bx + bw / 2, 157, { size: 11, weight: 600, color: 'bad' });
        else D.text(ctx, plural(n0, 'run') + ' waiting in L0', bx + bw / 2, 157, { size: 10.5, color: n0 >= 6 ? 'warn' : 'muted' });
        const cxr = rx + pw / 2;
        [[cxr - pw / 4, 52], [cxr + pw / 4, 52]].forEach(b => { D.arrow(ctx, cxr, 40, b[0], b[1], { head: false, color: 'muted', width: 1 }); D.box(ctx, b[0] - 20, b[1], 40, 13, { fill: 'panel', stroke: 'accent2', r: 3 }); });
        D.box(ctx, cxr - 20, 27, 40, 13, { fill: 'panel', stroke: 'accent2', r: 3 });
        const cols = Math.max(6, Math.floor(pw / 17)), pitch = pw / cols, sq = Math.min(14, pitch - 3);
        live.bt.leaves.forEach((lf, i) => {
          const x = rx + (i % cols) * pitch, y = 78 + Math.floor(i / cols) * (sq + 4), hot = flushT[i] > now;
          D.rrect(ctx, x, y, sq, sq, 2); ctx.fillStyle = hot ? th.hot : th.panel; ctx.fill();
          ctx.lineWidth = readT[i] > now ? 2 : 1; ctx.strokeStyle = readT[i] > now ? th.accent2 : live.bt.dirty.has(i) ? th.hot : th.muted; ctx.stroke();
        });
        D.text(ctx, 'filled = page rewritten', rx, 157, { align: 'left', size: 10.5, color: 'muted' });
        METRICS.forEach((mt, i) => {
          const y = 178 + i * 56, a = model.lsm[mt[1]], b = model.bt[mt[1]], mx = Math.max(a, b, 1e-6), x0 = 62, bwid = w - 62 - 64;
          D.text(ctx, mt[0], 10, y + 6, { align: 'left', size: 10.5, color: i === 3 ? 'ink' : 'muted', weight: i === 3 ? 600 : 500 });
          [['LSM', a, b, 'accent'], ['B-tree', b, a, 'accent2']].forEach((e, j) => {
            const yy = y + 17 + j * 16;
            D.text(ctx, e[0], 10, yy + 6, { align: 'left', size: 10.5 });
            D.rrect(ctx, x0, yy, bwid, 12, 3); ctx.fillStyle = th.panel2; ctx.fill();
            D.rrect(ctx, x0, yy, Math.max(4, bwid * e[1] / mx), 12, 3); ctx.fillStyle = th[e[3]]; ctx.fill();
            D.text(ctx, mt[2](e[1]), w - 10, yy + 6, { align: 'right', size: 11, weight: 600, color: e[1] < e[2] ? 'ok' : 'ink' });
          });
        });
      }
    });
    const bar = lab.controls();
    bar.slider('Workload', { min: 5, max: 95, step: 5, value: 50, fmt: v => v + '% writes' }, v => { pct = v; changed(); });
    bar.slider('Compaction budget', { min: 0, max: 100, step: 10, value: 100, fmt: v => v + '%' }, v => { budget = v; changed(); });
    bar.toggle('Bloom filters', false, v => { bloom = v; changed(); });
    const tiles = lab.tiles(), tRuns = tiles.tile('Runs an LSM lookup may check, live'), tStall = tiles.tile('LSM write stalls so far', '0');
    lab.note('The top half is live. The bars are measured over 6,000 operations at the current settings, and <b>lower is better on every row</b>. Reads are four point lookups to one short range scan, counted with only the index levels held in memory. The B-tree flushes its changed pages after every 16 writes.');
  }

  /* ---------- station 7: rows versus columns (2D) ---------- */
  function simColumn(stage, lab) {
    const N = 14, COLS = [['day', 4], ['venue', 8], ['tier', 12], ['seats', 4], ['notes', 100]], ROWB = 128;
    const SITE = ['hall', 'club', 'tent', 'club', 'hall', 'hall', 'tent', 'club', 'hall', 'tent', 'club', 'hall', 'club', 'tent'];
    const r = Lab.rng(42), base = SITE.map((site, i) => ({ day: i + 1, site, animal: r.pick(['floor', 'lower', 'upper', 'box', 'vip']), count: r.int(1, 9) }));
    let layout = 'row', query = 'all', sorted = false, rle = false, scan = null, read = {};
    const rows = () => (sorted ? base.slice().sort((a, b) => (a.site < b.site ? -1 : a.site > b.site ? 1 : a.day - b.day)) : base);
    const runs = rs => { const out = []; rs.forEach((rw, i) => { const last = out[out.length - 1]; if (last && last.site === rw.site) last.len++; else out.push({ site: rw.site, start: i, len: 1 }); }); return out; };
    const siteBytes = () => (layout === 'col' && rle ? runs(rows()).length * 12 : N * 8);
    function paint() {
      scan = null; read = {}; tRead.set('–'); tAns.set('–');
      const b = siteBytes(); tSite.set(b + ' B', b < 56 ? 'ok' : b > N * 8 ? 'bad' : '');
      if (layout === 'col' && rle && sorted && b < 56) lab.done('rle');
    }
    function run() {
      const rs = rows(), steps = []; let bytes = 0, sum = 0, partial = 0; read = {};
      rs.forEach(rw => { if (query === 'all' || rw.site === 'club') sum += rw.count; });
      if (layout === 'row') { rs.forEach((rw, i) => steps.push([0, 1, 2, 3, 4].map(c => i + ':' + c))); bytes = N * ROWB; }
      else {
        if (query === 'creek') {
          if (rle) runs(rs).forEach(rn => { const cs = []; for (let i = rn.start; i < rn.start + rn.len; i++) cs.push(i + ':1'); steps.push(cs); });
          else rs.forEach((rw, i) => steps.push([i + ':1']));
          bytes += siteBytes();
        }
        rs.forEach((rw, i) => { if (query === 'creek' && sorted && rw.site !== 'club') { partial++; return; } steps.push([i + ':3']); bytes += 4; });
      }
      scan = { steps, pos: 0, acc: 0, bytes, sum, partial, layout, query, site: siteBytes() }; tRead.set('…'); tAns.set('…');
    }
    function finish() {
      const sc = scan; scan = null;
      tRead.set(num(sc.bytes) + ' B', sc.bytes > 500 ? 'bad' : 'ok'); tAns.set(String(sc.sum));
      const what = sc.query === 'all' ? 'the total of all seats' : 'the total for club';
      if (sc.layout === 'row') { log.add('Row store, ' + what + ' = ' + sc.sum + '. Every row came off the disk whole: ' + num(sc.bytes) + ' bytes read, and ' + (sc.query === 'all' ? '56 of them (the seats column) were used.' : '168 of them (venue and seats) were used.'), 'bad'); lab.done('row'); }
      else {
        log.add('Column store, ' + what + ' = ' + sc.sum + '. ' + (sc.query === 'all' ? 'Only the seats file was opened: ' + sc.bytes + ' bytes.' : 'The venue file (' + sc.site + ' bytes) said which rows are club. ' + (sc.partial ? 'Sorted by venue, those rows sit together, so ' + plural(sc.partial, 'row') + ' outside that stretch were never read. ' : 'Then the whole seats file was read. ') + sc.bytes + ' bytes in total.'), 'ok');
        if (sc.bytes <= N * ROWB / 10) lab.done('col');
        if (sc.partial) lab.done('skip');
      }
    }
    lab.canvas({
      height: 336,
      draw(ctx, w, h, t, dt) {
        if (scan) { scan.acc += dt; let guard = 0; while (scan && scan.acc >= 0.07 && guard++ < 3) { scan.acc -= 0.07; if (scan.pos >= scan.steps.length) finish(); else scan.steps[scan.pos++].forEach(c => { read[c] = 1; }); } }
        const th = lab.theme(), narrow = w < 430, col = layout === 'col', g = col ? 8 : 0, fixed = narrow ? [28, 58, 40, 40] : [56, 98, 84, 70];
        const ws = fixed.concat([w - 16 - fixed.reduce((a, b) => a + b, 0) - g * 4]), xs = []; let x = 8; ws.forEach(wd => { xs.push(x); x += wd + g; });
        const top = 40, rh = 19, ch = col ? rh : rh - 3, rs = rows(), useRle = col && rle, need = query === 'all' ? [3] : [1, 3];
        COLS.forEach((c, j) => { D.text(ctx, c[0], xs[j] + ws[j] / 2, 13, { size: 11.5, weight: 600, color: need.indexOf(j) >= 0 ? 'ink' : 'muted' }); D.text(ctx, j === 1 && useRle ? '12 B/run' : c[1] + ' B', xs[j] + ws[j] / 2, 28, { size: 10.5, color: 'muted' }); });
        const cellAt = (j, y, hgt, label, lit, ink) => {
          ctx.fillStyle = th.panel; ctx.fillRect(xs[j], y, ws[j], hgt);
          if (lit) { ctx.save(); ctx.globalAlpha = 0.3; ctx.fillStyle = need.indexOf(j) >= 0 ? th.ok : th.hot; ctx.fillRect(xs[j], y, ws[j], hgt); ctx.restore(); }
          ctx.strokeStyle = th.line; ctx.lineWidth = 1; ctx.strokeRect(xs[j] + 0.5, y + 0.5, ws[j] - 1, hgt - 1);
          D.text(ctx, label, xs[j] + ws[j] / 2, y + hgt / 2 + 1, { size: 10.5, color: ink || 'ink' });
        };
        rs.forEach((rw, i) => {
          const y = top + i * rh, vals = [rw.day, rw.site, rw.animal, rw.count, narrow ? 'text\u2026' : 'free text\u2026'];
          vals.forEach((v, j) => { if (j === 1 && useRle) return; cellAt(j, y, ch, String(v), read[i + ':' + j], j === 4 ? 'muted' : 'ink'); });
        });
        if (useRle) runs(rs).forEach(rn => cellAt(1, top + rn.start * rh, rn.len * rh, rn.site + ' \u00d7' + rn.len, read[rn.start + ':1']));
        D.text(ctx, col ? 'on disk: one file per column, same row order' : 'on disk: whole rows, one after another', w / 2, h - 13, { size: 10.5, color: 'muted' });
      }
    });
    const bar = lab.controls();
    bar.choice('', [{ value: 'row', label: 'Row store' }, { value: 'col', label: 'Column store' }], layout, v => { layout = v; paint(); if (v === 'row' && rle) log.add('Run-length encoding needs a column stored by itself, so it does nothing in the row layout.'); });
    bar.choice('', [{ value: 'all', label: 'Sum all seats' }, { value: 'creek', label: 'Sum for club' }], query, v => { query = v; paint(); });
    bar.button('Run query', run, 'primary');
    const bar2 = lab.controls();
    bar2.toggle('Sort rows by venue', false, v => { sorted = v; paint(); log.add(v ? 'Rows are now ordered by venue in every column file. Equal venue values sit next to each other.' : 'Rows are back in arrival order, by day.', 'accent'); });
    bar2.toggle('Run-length encode venue', false, v => {
      rle = v; paint(); if (!v) return;
      if (layout !== 'col') log.add('Run-length encoding needs a column stored by itself. Switch to the column store to see it.');
      else log.add('The venue column is stored as (value, count) pairs, 12 bytes each: ' + plural(runs(rows()).length, 'run') + ', ' + siteBytes() + ' bytes instead of ' + N * 8 + '.' + (sorted ? '' : ' Unsorted, the runs are so short that this is larger than the plain column.'), sorted ? 'ok' : 'warn');
    });
    const tiles = lab.tiles(), tRead = tiles.tile('Bytes read, last query'), tAns = tiles.tile('Query answer'), tSite = tiles.tile('Venue column on disk');
    const log = lab.log();
    paint();
  }

  /* ---------- challenge: three workloads, one machine each ---------- */
  /* The machine. Every number the model reports is arithmetic on these constants and on the workload. */
  const HW = {
    ram: 32,          // GB of memory
    seq: 150e6,       // bytes per second of sequential writing or reading
    rand: 2000,       // scattered 4 KB page writes per second
    page: 4096,
    mem: 64e6,        // memtable size in bytes
    throttle: 5e6,    // bytes per second that throttled compaction may write
    merge: 8,         // times compaction rewrites a record over its life in an LSM-tree
    entry: 40,        // bytes of RAM per key in a hash map
    filter: 1.25,     // bytes of RAM per key for a Bloom filter (10 bits)
    fp: 0.01,         // Bloom filter false-positive rate
    val: 4,           // bytes per value in a numeric column file
    pack: 0.45        // size of sorted, compressed column files relative to plain ones
  };
  const big = n => (n >= 1e9 ? +(n / 1e9).toFixed(2) + ' billion' : Math.round(n / 1e6) + ' million');
  const fRate = v => num(v) + '/s', fGB = v => (v < 1 ? v.toFixed(2) : v < 10 ? v.toFixed(1) : num(v)) + ' GB';
  const fReads = v => (!isFinite(v) ? 'every key' : v < 1 ? v.toFixed(2) : v < 10 ? v.toFixed(1) : num(v));
  const fTime = v => (v < 1 ? Math.max(1, Math.round(v * 60)) + ' min' : v.toFixed(1) + ' h');
  /* A requirement: t text, k metric key, must. With lim it is numeric (min: at least, otherwise at most); s and f label and format its gauge. */
  const SCENARIOS = {
    ingest: {
      title: 'Door scans', point: true, keys: 1.04e9, recB: 100, cols: 6, wps: 12000,
      brief: 'On tour nights 4,000 door scanners each store three ticket scans a second, every one under a new key. The table keeps the latest day, about 1 billion scans of 100 bytes. The fraud check fetches one scan by its exact key, and often asks for a key that was never stored.',
      reqs: [
        { t: 'Sustains 12,000 writes a second', k: 'cap', lim: 12000, min: true, must: true, s: 'writes sustained', f: fRate },
        { t: 'No acknowledged scan is lost or damaged by a crash', k: 'safe', must: true },
        { t: 'The index fits in 32 GB of RAM', k: 'ram', lim: HW.ram, must: true, s: 'RAM for the index', f: fGB },
        { t: 'A lookup for a key that was never stored costs 1 disk read or less', k: 'miss', lim: 1, s: 'disk reads, missing key', f: fReads },
        { t: 'A lookup for a stored scan costs 2 disk reads or less', k: 'hit', lim: 2, s: 'disk reads, stored key', f: fReads }
      ]
    },
    desk: {
      title: 'Box office', point: true, keys: 40e6, recB: 250, cols: 12, wps: 400, scanRows: 30,
      brief: 'Box offices at 900 venues fetch one order by its number, or list the orders for one show: about 30 neighboring keys. 40 million orders of 250 bytes, 400 changes a second, and many more reads than writes.',
      reqs: [
        { t: 'Sustains 400 writes a second', k: 'cap', lim: 400, min: true, must: true, s: 'writes sustained', f: fRate },
        { t: 'No acknowledged order is lost or damaged by a crash', k: 'safe', must: true },
        { t: 'Lists one show without checking every key', k: 'ordered', must: true },
        { t: 'Fetching one order costs 2 disk reads or less', k: 'hit', lim: 2, s: 'disk reads, one order', f: fReads },
        { t: 'Listing one show costs 4 disk reads or less', k: 'range', lim: 4, s: 'disk reads, show list', f: fReads }
      ]
    },
    report: {
      title: 'Sales report', keys: 2e9, recB: 120, cols: 30, bulk: 5e6, days: 1095, groups: 60,
      brief: 'Three years of ticket sales: 2 billion rows of 30 columns, 240 GB as plain rows. 5 million new rows arrive each night in one load. Promoters ask for ticket totals from one column, across all 60 venues or for a single venue.',
      reqs: [
        { t: 'The all-venues total reads 20 GB or less', k: 'q1', lim: 20, must: true, s: 'all-venues total', f: fGB },
        { t: 'The index fits in 32 GB of RAM', k: 'ram', lim: HW.ram, must: true, s: 'RAM for the index', f: fGB },
        { t: 'A crash during the nightly load damages nothing on disk', k: 'whole', must: true },
        { t: 'The one-venue total reads 1 GB or less', k: 'q2', lim: 1, s: 'one-venue total', f: fGB },
        { t: 'Everything fits on 160 GB of disk', k: 'disk', lim: 160, s: 'disk used', f: fGB },
        { t: 'The nightly load finishes within 1 hour', k: 'load', lim: 1, s: 'nightly load', f: fTime }
      ]
    }
  };
  const pass = (q, m) => (q.lim == null ? !!m[q.k] : q.min ? m[q.k] >= q.lim : m[q.k] <= q.lim);
  /* Pure model: design + workload -> metrics, a pass or fail per requirement, stars, and a postmortem. No randomness. */
  function simulate(cfg, sc) {
    const hash = cfg.engine === 'hash', lsm = cfg.engine === 'lsm', bt = cfg.engine === 'btree', col = cfg.layout === 'col';
    const sorted = col && cfg.files === 'sorted' && !hash, comp = cfg.compaction, m = {}, story = [];
    const rate = sc.wps || sc.bulk / 86400, allGB = sc.keys * sc.recB / 1e9, colGB = sc.keys * HW.val / 1e9;
    /* sorted runs a read may have to check: five when compaction keeps up, otherwise every file ever flushed (one day of them for the live tables) */
    const runs = !lsm ? 1 : comp === 'off' ? Math.max(5, Math.round(rate * sc.recB * 86400 * (sc.days || 1) / HW.mem)) : 5;
    const merge = bt || comp === 'off' ? 0 : lsm ? HW.merge : 1, wa = (lsm && cfg.wal ? 1 : 0) + 1 + merge;
    const leaf = Math.ceil((sc.scanRows || 0) * sc.recB / HW.page);

    m.cap = bt ? HW.rand / (sorted ? sc.cols : 1) : Math.min(HW.seq / (sc.recB * wa), comp === 'slow' ? HW.throttle / (sc.recB * merge) : Infinity);
    m.load = (sc.bulk || 0) / m.cap / 3600;
    m.ram = (hash ? sc.keys * HW.entry : sc.keys * sc.recB / HW.page * 16 + (lsm && cfg.bloom ? sc.keys * HW.filter : 0)) / 1e9;
    m.lost = lsm && !cfg.wal; m.whole = !(bt && !cfg.wal); m.safe = m.whole && !m.lost;
    m.miss = hash ? 0 : bt ? 2 : cfg.bloom ? runs * HW.fp : runs;
    m.hit = (hash ? 1 : bt ? 2 : cfg.bloom ? 1 + (runs - 1) * HW.fp : runs - 0.5) + (col ? sc.cols - 1 : 0);
    m.range = hash ? Infinity : col ? (bt ? 1 : 0) + runs * sc.cols : (bt ? 1 : runs - 1) + leaf;
    m.ordered = !hash;
    m.q1 = col ? (sorted ? 1 : 2) * colGB : allGB;
    m.q2 = !sc.groups ? 0 : col ? (sorted ? colGB / sc.groups + runs * 3 * HW.page / 1e9 : 3 * colGB) : hash ? allGB : allGB / sc.groups;
    m.disk = allGB * (sorted ? HW.pack : 1) * (bt ? 1.3 : 1.1);

    const checks = sc.reqs.map(q => pass(q, m));
    let hard = 0, soft = 0; sc.reqs.forEach((q, i) => { if (!checks[i]) q.must ? hard++ : soft++; });
    const stars = hard ? 0 : soft === 0 ? 3 : soft === 1 ? 2 : 1;
    /* a postmortem line is red when a requirement it explains failed */
    const tone = function () { const ks = Array.prototype.slice.call(arguments); return sc.reqs.some((q, i) => ks.indexOf(q.k) >= 0 && !checks[i]) ? 'bad' : 'ok'; };
    const say = (text, t) => story.push({ text, tone: t });

    if (bt) say('B-tree: each write lands on a different leaf page, and this disk rewrites ' + num(HW.rand) + ' scattered pages a second.' + (sorted ? ' Keeping ' + sc.cols + ' sorted column files in order costs a page in each, which leaves ' + num(m.cap) + ' rows a second.' : ''), tone('cap', 'load'));
    else if (lsm && comp === 'slow' && sc.wps > m.cap) say('Compaction is throttled to ' + HW.throttle / 1e6 + ' MB a second, and this write rate needs ' + (sc.wps * sc.recB * merge / 1e6).toFixed(1) + ' MB a second of merging. Unmerged files pile up until the engine blocks writers. It sustains ' + num(m.cap) + ' writes a second.', 'bad');
    else if (lsm) say('LSM-tree: writes go to memory and reach the disk as sequential files. Counting ' + [cfg.wal && 'the log', 'the flush', merge && 'compaction'].filter(Boolean).join(', ').replace(/, ([^,]*)$/, ' and $1') + ', each byte is written ' + (wa === 1 ? 'once' : wa === 2 ? 'twice' : 'about ' + wa + ' times') + ', and the disk keeps up with ' + num(m.cap) + ' writes a second.', tone('cap', 'load'));
    else say('Log + hash map: a write is one sequential append. The disk keeps up with ' + num(m.cap) + ' of them a second.', tone('cap', 'load'));
    if (sc.bulk) say('The nightly load of ' + big(sc.bulk) + ' rows takes ' + fTime(m.load) + '.', tone('load'));
    if (hash) say('The hash map keeps every key in memory. ' + big(sc.keys) + ' keys at ' + HW.entry + ' bytes each come to ' + fGB(m.ram) + ' of RAM.', tone('ram'));
    if (m.lost) say(sc.bulk ? 'No write-ahead log: a crash empties the memtable. The files on disk are never modified, so nothing is damaged, and the load job sends the batch again.' : 'No write-ahead log: a crash empties the memtable, and up to ' + num(HW.mem / sc.recB) + ' acknowledged writes go with it.', sc.bulk ? 'warn' : 'bad');
    if (!m.whole) say('No write-ahead log: a crash halfway through a page split leaves a page that no parent points to. The keys on it cannot be found again.', 'bad');

    if (sc.point) {
      /* the engine's own share of a lookup, so a miss caused by the column layout is not blamed on the engine */
      const lim = k => { const q = sc.reqs.filter(x => x.k === k)[0]; return q ? q.lim : Infinity; };
      const eng = m.miss > lim('miss') || m.hit - (col ? sc.cols - 1 : 0) > lim('hit') ? 'bad' : 'ok';
      if (hash) say('A lookup asks the map for an offset and reads one record. A key that is not in the map costs no disk read.', eng);
      else if (bt) say('A lookup follows one pointer per level. The upper levels stay in memory, so 2 pages come off the disk every time, whether the key exists or not.', eng);
      else if (!cfg.bloom) say((comp === 'off' ? 'Compaction is off, so flushed files are never merged. ' : '') + 'With no Bloom filters, a lookup reads the ' + num(runs) + ' sorted runs one after another until it finds the key. A missing key reads all of them.', eng);
      else if (comp === 'off') say('Compaction is off, so one day leaves ' + num(runs) + ' unmerged files. Bloom filters skip most of them, but 1 filter in 100 says "maybe" by mistake: about ' + fReads(runs * HW.fp) + ' wasted reads per lookup.', eng);
      else say('Bloom filters rule out the files that cannot hold a key, for 10 bits of RAM per key. A lookup reads about 1 of the ' + runs + ' sorted runs, and a missing key reads almost none.', eng);
      if (col) say('Columns: one record is spread over ' + sc.cols + ' files, so fetching all of it costs ' + (sc.cols - 1) + ' more reads.', tone('hit'));
    }
    if (sc.scanRows) {
      if (hash) say('A hash map has no order. Listing ' + sc.scanRows + ' neighboring keys means checking all ' + big(sc.keys) + '.', 'bad');
      else if (bt) say('Neighboring keys sit on neighboring leaf pages. A show list is one step down the tree, then ' + (col ? 'a page from each of the ' + sc.cols + ' column files.' : plural(leaf, 'leaf page') + '.'), tone('range'));
      else say('A range has to be gathered from all ' + num(runs) + ' sorted runs' + (col ? ', in each of the ' + sc.cols + ' column files,' : '') + ' and merged. Bloom filters cannot help, because they only answer questions about one exact key.', tone('range'));
    }
    if (sc.groups) {
      if (lsm && comp === 'off') say('Compaction is off, so three years of nightly loads leave ' + num(runs) + ' small sorted files, and every query has to open all of them. Rows here are never updated or deleted, so that is the whole cost.', 'warn');
      if (hash && col && cfg.files === 'sorted') say('An append-only log stays in arrival order, so its column files cannot be kept sorted.', 'warn');
      if (!col) say('Rows: to total one column, every whole row comes off the disk. That is ' + fGB(m.q1) + ', about ' + Math.round(m.q1 * 1e9 / HW.seq / 60) + ' minutes of reading.' + (hash ? '' : ' With rows keyed by venue, the one-venue total reads only that venue\u2019s rows, still ' + fGB(m.q2) + '.'), tone('q1', 'q2'));
      else if (!sorted) say('Columns: the all-venues total opens 2 of the ' + sc.cols + ' column files, ' + fGB(m.q1) + '. In arrival order one venue\u2019s rows are scattered through every file, so the one-venue total reads 3 whole files: ' + fGB(m.q2) + '.', tone('q1', 'q2'));
      else say('Columns sorted by venue: each venue\u2019s rows sit together, and run-length encoding shrinks the venue column to almost nothing. The all-venues total reads ' + fGB(m.q1) + '. The one-venue total reads only that venue\u2019s stretch: ' + fGB(m.q2) + '.', tone('q1', 'q2'));
      say('Disk used: ' + fGB(m.disk) + '. ' + (sorted ? 'Sorted columns hold long runs of equal values and compress to under half their size.' : 'Nothing is compressed.') + (bt ? ' B-tree pages are kept about a quarter empty to leave room for inserts.' : ''), tone('disk'));
    }
    return { m, checks, stars, story };
  }
  function simBoss(stage, lab) {
    let scId = 'ingest', playing = false, shown = null, runId = 0, now = 0;
    const IDLE = 'Choose a design, then run the workload. Each bar is one measured number, and the mark in the middle is its limit.';
    const head = lab.controls();
    const pickSc = head.choice('', Object.keys(SCENARIOS).map(k => ({ value: k, label: SCENARIOS[k].title })), scId, v => { scId = v; runId++; playing = false; shown = null; log.clear(); paintBrief(); verdict.set(IDLE); });
    const brief = lab.panel('The workload', '');
    /* checks: pass or fail per requirement after a run, absent before one */
    function paintBrief(checks) { const sc = SCENARIOS[scId]; brief.body.innerHTML = '<p style="margin:0 0 8px">' + sc.brief + '</p><ul class="reqs">' + sc.reqs.map((q, i) => '<li' + (checks ? ' class="' + (checks[i] ? 'pass' : 'fail') + '"' : '') + '>' + q.t + (q.must ? ' <small>must have</small>' : '') + '</li>').join('') + '</ul>'; }
    const form = lab.el('div', { class: 'grid2' }); stage.append(form);
    const field = (label, opts, value) => { const f = lab.el('div', { class: 'field' }, lab.el('span', { text: label })); form.append(f); return lab.controls(f).choice('', opts, value); };
    const onOff = [{ value: false, label: 'Off' }, { value: true, label: 'On' }];
    const cEngine = field('Engine', [{ value: 'hash', label: 'Log + hash map' }, { value: 'lsm', label: 'LSM-tree' }, { value: 'btree', label: 'B-tree' }], 'hash');
    const cLayout = field('Layout on disk', [{ value: 'row', label: 'Rows' }, { value: 'col', label: 'Columns' }], 'row');
    const cComp = field('Compaction (log, LSM-tree)', [{ value: 'off', label: 'Off' }, { value: 'slow', label: 'Throttled' }, { value: 'full', label: 'Full speed' }], 'off');
    const cBloom = field('Bloom filters (LSM-tree)', onOff, false);
    const cWal = field('Write-ahead log', onOff, false);
    const cFiles = field('Column files', [{ value: 'plain', label: 'Arrival order' }, { value: 'sorted', label: 'Sorted + compressed' }], 'plain');
    const run = lab.controls();
    run.button('Run the workload', () => {
      if (playing) return; playing = true; shown = null; log.clear(); const my = ++runId;
      const sc = SCENARIOS[scId], cfg = { engine: cEngine.value, layout: cLayout.value, compaction: cComp.value, bloom: cBloom.value, wal: cWal.value, files: cFiles.value };
      const res = simulate(cfg, sc); paintBrief(); verdict.set('Running\u2026');
      res.story.forEach((ev, i) => lab.after(0.3 + i * 0.6, () => { if (my === runId) log.add(ev.text, ev.tone); }));
      lab.after(0.5 + res.story.length * 0.6, () => {
        if (my !== runId) return; playing = false; shown = { m: res.m, t: now };
        paintBrief(res.checks);
        verdict.set('<b>' + (res.stars === 3 ? 'Every requirement met. Three stars.' : res.stars ? 'The must-haves held. ' + plural(res.stars, 'star') + '.' : 'A must-have failed. No stars.') + '</b> ' + (res.stars === 3 ? 'The list at the top shows each requirement ticked.' : 'The list at the top marks each requirement, and the postmortem below says which choice caused each miss.'));
        lab.score(res.stars, '', scId);
        if (log.el.scrollIntoView) log.el.scrollIntoView({ block: 'nearest' });   // the stage scrolls by itself on short screens, so bring the postmortem into view
      });
    }, 'primary');
    lab.canvas({
      height: 162,
      draw(ctx, w, h, t) {
        now = t;
        const sc = SCENARIOS[scId], th = lab.theme(), qs = sc.reqs.filter(q => q.lim != null), rh = Math.min(40, (h - 8) / qs.length), y0 = (h - rh * qs.length) / 2;
        const grow = shown ? Lab.ease(clamp((t - shown.t) / 0.8, 0, 1)) : 0, bx = 10, bw = w - 20;
        qs.forEach((q, i) => {
          const y = y0 + i * rh, v = shown ? shown.m[q.k] : null, ok = shown && pass(q, shown.m), frac = v == null ? 0 : !isFinite(v) ? 1 : v / (v + q.lim);
          D.text(ctx, q.s + ' \u00b7 ' + (q.min ? 'need ' : 'limit ') + q.f(q.lim), bx, y + 9, { align: 'left', size: 10.5, color: 'muted' });
          D.text(ctx, v == null ? '\u2013' : q.f(v), w - 10, y + 9, { align: 'right', size: 11, weight: 600, color: v == null ? 'muted' : ok ? 'ok' : 'bad' });
          D.rrect(ctx, bx, y + 18, bw, 9, 3); ctx.fillStyle = th.panel2; ctx.fill();
          if (frac > 0) { D.rrect(ctx, bx, y + 18, Math.max(4, bw * frac * grow), 9, 3); ctx.fillStyle = ok ? th.ok : th.bad; ctx.fill(); }
          ctx.fillStyle = th.ink; ctx.fillRect(bx + bw / 2 - 1, y + 15, 2, 15);
        });
      }
    });
    const verdict = lab.note(IDLE);
    const log = lab.log({ max: 12 });
    paintBrief(); pickSc.set(scId);
  }
  Lab._ch03simulate = simulate; Lab._ch03scenarios = SCENARIOS; Lab._ch03duel = duelModel;

  Lab.chapter({
    id: 'ch03',
    stations: [
      {
        id: 'log', title: 'A file you only add to',
        body: `<p>Stagelark's seat lookups slow down as orders pile up. To see why, start with the simplest database there is: an <span class="term">append-only log</span>. Every <code>set</code> adds one record to the end of a file. Every <code>get</code> scans backward until it meets the key.</p>`,
        more: `<p>Appending is the cheapest write a disk can do. Nothing is searched and nothing is moved. An update is a newer record for the same key, and the newest record wins.</p>
<p>Reads pay for that. A key written long ago, or never, means reading most of the file. The cost of a read grows with every write anyone has ever made.</p>
<p>Here the keys are seats. The value is a counter, so you can tell which record is newest. Every storage engine in this chapter answers one question: how do you keep writes close to this cheap and stop reads from scanning?</p>`,
        tasks: [
          { id: 'over', text: 'Set seat 14C three times', cue: 'Set',
            predict: { q: 'An append-only log already holds one record for seat 14C. You set 14C twice more. How many records for 14C are in the file now?', options: ['One. Each set replaces the last.', 'Two. The oldest is dropped.', 'Three. Nothing is ever overwritten.'], answer: 2, why: 'A set only appends. The older records stay where they are, and a get stops at the newest one.' },
            hint: 'Leave the seat on <b>14C</b> and press <b>Set</b> three times.' },
          { id: 'far', text: 'Bury seat 14C under 20 newer records, then get it', cue: ['Set', '20 random sets', 'Get'],
            predict: { q: 'Seat 14C was written once to an append-only log. Then 20 records for other seats were appended. With no index, how many records does a get for 14C read?', options: ['1. It goes straight to the record.', '21. All 20 newer ones, then 14C.', 'About 10, half the file on average'], answer: 1, why: 'The scan starts at the newest record and walks backward. Everything written after 14C is in the way.' },
            hint: 'With <b>14C</b> selected press <b>Set</b> once, then <b>20 random sets</b>, then <b>Get</b>.' },
          { id: 'miss', text: 'With 15 or more records, get seat 31F, which nobody set', cue: ['20 random sets', '31F', 'Get'],
            predict: { q: 'An append-only log has no index. Which lookup costs the most?', options: ['A seat written a moment ago', 'A seat written halfway through the file', 'A seat that was never written'], answer: 2, why: 'To be sure a key is absent, the scan has to read every record. Any key that exists lets it stop early.' },
            hint: 'Press <b>20 random sets</b>, pick <b>31F</b> in the seat row, then press <b>Get</b>.' }
        ],
        check: { q: 'The seat log grows from 40 records to 40 million. What happens to the cost of a set, and of a get for a seat that does not exist?', options: ['Both cost a million times as much', 'The set costs the same. The get reads a million times as many records.', 'The set slows down. The get costs the same.'], answer: 1, why: 'An append never looks at what is already in the file. A scan for a missing key has to read every record before it can say no.' },
        takeaway: 'Appending makes a write as cheap as it can be. With no index, every read pays for it.',
        sim: simLog
      },
      {
        id: 'hash', title: 'A map from key to offset',
        body: `<p>An <span class="term">index</span> is extra data kept only to make reads faster. The simplest one is a <span class="term">hash map</span> in memory that holds, for every seat, the byte offset of its newest record. A read asks the map, jumps to that offset and reads one record.</p>`,
        more: `<p>A write appends as before and also updates one map entry. Every index you add slows writes a little in the same way.</p>
<p>Two costs come with this one:</p>
<ul><li>Every key must fit in RAM. Values stay on disk and can be large, but a billion keys need a billion map entries.</li>
<li>Memory does not survive a crash. The file does, so the map is rebuilt by reading the whole file. A <span class="term">snapshot</span> of the map, saved to disk now and then, shortens that: load it, then scan only the records written after it.</li></ul>
<p>A hash map also has no order. It cannot answer "every seat in row 14" without checking every key.</p>`,
        tasks: [
          { id: 'jump', text: 'Write 12 records, then get any seat the map holds', cue: ['12 random sets', 'Get'],
            predict: { q: 'A hash map in memory holds the byte offset of each seat\'s newest record. The data file grows from 12 records to 12 million. How many disk reads does one get need?', options: ['More and more as the file grows', 'None. The value comes from RAM.', 'One, whatever the file length'], answer: 2, why: 'The map gives the exact offset, so the read jumps straight there. Only offsets live in RAM. The value still comes off the disk.' },
            hint: 'Press <b>12 random sets</b>. Pick a seat whose box in the RAM row shows an offset, then press <b>Get</b>.' },
          { id: 'rebuild', text: 'Crash with 12 or more records and no snapshot, then restart', cue: ['12 random sets', 'Crash', 'Restart'],
            predict: { q: 'A database keeps its hash index only in memory, with no snapshot. The process crashes while the data file holds 12 records. What does restart have to do?', options: ['Read every record in the file to rebuild the map', 'Read only the newest record of each seat', 'Start again with an empty database'], answer: 0, why: 'A crash wipes RAM. The file survives, but the only way to learn where each key lives is to read all of it again.' },
            hint: 'Press <b>12 random sets</b>, then <b>Crash</b>, then <b>Restart</b>. The scan walks the whole file.' },
          { id: 'snap', text: 'Snapshot the index, write a few more records, crash and restart', cue: ['12 random sets', 'Save index snapshot', 'Set', 'Crash', 'Restart'],
            predict: { q: 'A snapshot of a hash index was saved when the data file held 12 records. Two more records were written, then the process crashed. How many records does restart scan?', options: ['All 14', '2: only those written after the snapshot', 'None. The snapshot is the whole map.'], answer: 1, why: 'The snapshot covers everything up to the moment it was saved. Only later records are missing from it, so only those are scanned.' },
            hint: 'Press <b>12 random sets</b>, <b>Save index snapshot</b>, <b>Set</b> twice, then <b>Crash</b> and <b>Restart</b>.' }
        ],
        takeaway: 'A hash index gives one disk read per lookup. It works as long as every key fits in RAM and nobody asks for a range.',
        sim: simHash
      },
      {
        id: 'compact', title: 'Throwing away the past',
        body: `<p>An append-only file never shrinks. Update one seat a thousand times and 999 dead records stay on disk. <span class="term">Compaction</span> rewrites old parts of the log and keeps only the newest record for each key, so the space comes back.</p>`,
        more: `<p>The log is cut into <span class="term">segments</span>. Writes go to one active segment. At a size limit it is closed and never changed again. Compaction reads closed segments, writes the survivors into a fresh segment and deletes the old files. Reads and writes carry on meanwhile, because the old segments stay in place until the new one is complete.</p>
<p>A delete is an append too. It writes a marker called a <span class="term">tombstone</span>. A read that meets the tombstone stops and reports the key as gone. Compaction drops the tombstone once no older segment holds a value for it to hide.</p>
<p>Compaction is not free. It uses disk and CPU time, and every record that survives is written again.</p>`,
        tasks: [
          { id: 'full', text: 'Fill the disk until a write is refused', cue: '12 random updates',
            predict: { q: 'An append-only store holds 4 seats and never removes anything. You keep updating them until all 36 slots on the disk are used. How many of those records can a read still return?', options: ['All 36', 'About half of them', 'Only 4: the newest for each seat'], answer: 2, why: 'Only the newest record of a key is ever returned. The other 32 are dead weight that still takes up disk.' },
            hint: 'Press <b>12 random updates</b> four times. The fourth press finds the disk full.' },
          { id: 'reclaim', text: 'Compact and win back the space of 12 records or more', cue: ['12 random updates', 'Compact and merge'],
            predict: { q: 'Five closed log segments hold 30 records, all of them updates to the same 4 seats. Compaction merges the five. How many records does the new segment hold?', options: ['30, packed more tightly', '4', '15'], answer: 1, why: 'Compaction keeps one record per key, the newest. Everything a newer record replaced is left out and deleted with the old files.' },
            hint: 'Press <b>12 random updates</b> three times, then <b>Compact and merge</b>.' },
          { id: 'tomb', text: 'Delete a seat, then get it', cue: ['Set', 'Delete', 'Get'],
            predict: { q: 'You delete seat 14A from an append-only store. What happens on disk right away?', options: ['One more record is appended: a deletion marker', 'Every record for 14A is erased', 'Nothing until compaction runs'], answer: 0, why: 'Closed files are never edited, so a delete is written as a tombstone. Older values stay on disk, hidden, until compaction drops them.' },
            hint: 'Press <b>Set</b>, then <b>Delete</b>, then <b>Get</b>. The search stops at the tombstone.' }
        ],
        check: { q: 'Compaction merges only the two newest segments. One of them holds a tombstone for seat 14D. An older segment, left out of this merge, still holds 14D = 4. What must the merged output contain for 14D?', options: ['Nothing. A deleted key needs no record.', 'The tombstone', '14D = 4, copied forward'], answer: 1, why: 'Drop the tombstone and the next read for 14D walks past the merged segment, reaches the old one and returns 4. A deleted seat comes back to life. The tombstone can go only when the last older value goes with it.' },
        takeaway: 'A log stays usable only if something keeps removing what newer records have replaced. A delete frees no space until compaction runs.',
        sim: simCompact
      },
      {
        id: 'lsm', title: 'Sorted files in levels',
        body: `<p>Keep every segment sorted by key and you get a <span class="term">log-structured merge-tree</span>, or LSM-tree. Writes collect in a sorted <span class="term">memtable</span> in memory, then land on disk as sorted files that compaction merges into deeper levels. Writing stays sequential. Reads may have to check several files.</p>`,
        more: `<p>Sorted segment files are called <span class="term">SSTables</span>. Sorting buys three things. Merging becomes one sequential pass, like the merge step of a merge sort. A file needs only a sparse index, one key per block, since any key lies between two neighbors. And range queries work, such as every seat in row B.</p>
<p>A small log on disk protects the memtable from a crash.</p>
<p>The cost lands on reads. A key may be in the memtable or in any level, so a lookup checks them newest first, and a key that does not exist is the worst case. A <span class="term">Bloom filter</span> is a small bitmap kept in memory for each file. It answers "certainly not here" or "maybe here", and that skips most wasted reads.</p>`,
        tasks: [
          { id: 'flush', text: 'Write keys until the memtable fills and flushes to L0', cue: 'Write a key',
            predict: { q: 'The memtable of an LSM-tree holds 4 keys and is full. What reaches the data files on disk?', options: ['Each key is inserted into the sorted file it belongs to', 'One new sorted file holding those 4 keys', 'Nothing yet. It waits for compaction.'], answer: 1, why: 'A flush writes the whole memtable out in key order as one new file. Existing files are never modified.' },
            hint: 'Press <b>Write a key</b> until the memtable label reaches 4/4. It flushes at once.' },
          { id: 'compact', text: 'Merge L0 into L1', cue: 'Compact L0 now',
            predict: { q: 'Files in the top level of an LSM-tree overlap: one seat can be in several of them. Compaction merges them into the next level. Do the files it writes overlap?', options: ['No. Each key ends up in exactly one file.', 'Yes. There are fewer files, but they still overlap.'], answer: 0, why: 'The merge reads its inputs in key order, keeps the newest value of each key and cuts one sorted stream into files.' },
            hint: 'Press <b>Compact L0 now</b>. If L0 is empty, press <b>Write 6</b> first.' },
          { id: 'waste', text: 'Filters off: get a missing key and waste two or more reads', cue: 'Get a missing key',
            predict: { q: 'An LSM-tree with no Bloom filters is asked for a seat that was never written. Three files have a key range that covers it. How many of them are read from disk?', options: ['None. A missing key is rejected in memory.', 'One. The search stops at the first miss.', 'All three'], answer: 2, why: 'A key range only says the key could be there. Without a filter, the one way to rule a file out is to read it.' },
            hint: 'Leave <b>Bloom filters</b> off and press <b>Get a missing key</b>. If fewer than two files are read, press <b>Write 6</b> and try again.' },
          { id: 'bloom', text: 'Turn Bloom filters on and get a missing key again', cue: ['Bloom filters', 'Get a missing key'],
            predict: { q: 'Every sorted file of an LSM-tree has a Bloom filter in memory. You ask for a seat that was never written. How many files are read from disk?', options: ['The same number as without filters', 'Usually none', 'Exactly one per level'], answer: 1, why: 'A filter never says "no" for a key its file holds, so "no" is safe to trust. A rare false "maybe" costs one wasted read.' },
            hint: 'Tick <b>Bloom filters</b>, then press <b>Get a missing key</b>.' }
        ],
        takeaway: 'An LSM-tree turns scattered writes into sequential ones. Reads pay, because they check several files unless a filter rules them out.',
        sim: simLsm
      },
      {
        id: 'btree', title: 'Pages you overwrite',
        body: `<p>The <span class="term">B-tree</span> goes the other way from the log. It splits the key space into fixed-size <span class="term">pages</span> and overwrites them in place. A lookup starts at the root and follows one pointer per level, so even billions of seats are a few page reads away.</p>`,
        more: `<p>A page holds sorted keys and pointers to child pages that cover the gaps between them. Real pages point to hundreds of children. The pages here hold 3 keys, so you can watch them fill. The keys are seat numbers.</p>
<p>To insert, find the leaf page and add the key. A full page splits in two, and the parent gains a key and a pointer. If the process dies between those page writes, the tree is left half updated.</p>
<p>So a B-tree keeps a log as well. The <span class="term">write-ahead log</span> records each change before any page is touched. After a crash the log is replayed and the pages are made whole. The price is that every change reaches the disk twice.</p>`,
        tasks: [
          { id: 'split', text: 'Insert keys until a full page splits', cue: 'Insert a key',
            predict: { q: 'A B-tree leaf page is full. One more insert lands on it and the page splits. How many pages does that single insert write?', options: ['1: the leaf', '2: the two halves', '3 or more: both halves and the parent'], answer: 2, why: 'The old leaf keeps half the keys, a new page takes the rest, and the parent needs a key and a pointer for the new page.' },
            hint: 'Press <b>Insert a key</b> until the log reports a split. The last tile shows how many pages were written.' },
          { id: 'path', text: 'Click a key in a leaf page and trace its lookup', cue: 'canvas',
            predict: { q: 'A B-tree is two levels deep: a root page above a row of leaf pages. How many pages does a lookup for a key in a leaf read?', options: ['2: the root, then one leaf', 'The root, then each leaf until it is found', '1: the leaf'], answer: 0, why: 'The keys in the root say which child covers the key. The lookup follows one pointer per level and never looks sideways.' },
            hint: 'Click any number in the bottom row of pages. The pages on its path light up from the root down.' },
          { id: 'torn', text: 'Log off: crash during a split, then restart', cue: ['Crash during a split', 'Restart'],
            predict: { q: 'A B-tree runs with no write-ahead log. The process dies during a page split: both leaf halves are on disk, the parent was never updated. After restart, what about keys acknowledged earlier?', options: ['All of them are still found', 'Some can no longer be found', 'The database refuses to open'], answer: 1, why: 'No parent points at the new page, so its keys are on disk but unreachable. Nothing tells the database a split was in progress.' },
            hint: 'Leave <b>Write-ahead log</b> off. Press <b>Crash during a split</b>, then <b>Restart</b>. If no leaf is full, press <b>Insert a key</b> and try again.' },
          { id: 'wal', text: 'Log on: repeat the crash and restart', cue: ['Reset', 'Write-ahead log', 'Crash during a split', 'Restart'],
            predict: { q: 'A B-tree with a write-ahead log dies halfway through a page split. What does restart do with the half-finished insert?', options: ['Replays it from the log and finishes the split', 'Rolls it back and reports the key as lost', 'Ignores it. The log is only for audits.'], answer: 0, why: 'The whole change was in the log before any page was touched, so restart can redo every page write. Nothing acknowledged is lost.' },
            hint: 'Press <b>Reset</b>, tick <b>Write-ahead log</b>, press <b>Crash during a split</b>, then <b>Restart</b>.' }
        ],
        check: { q: 'Each page of a B-tree points to 500 children, and three levels hold 125 million orders. The table grows to 100 times as many. How many levels does a lookup read then?', options: ['4', '5', '300'], answer: 0, why: 'Each extra level multiplies the capacity by 500. Four levels cover 62.5 billion keys, so a table 100 times larger costs one more page read per lookup.' },
        takeaway: 'A B-tree keeps each key in one known place, a few page reads from the root. The write-ahead log is what makes overwriting pages safe.',
        sim: simBtree
      },
      {
        id: 'duel', title: 'Same workload, two engines',
        body: `<p>Both engines keep keys sorted, and both work at any size. They spend their effort in different places. Here two small engines run the same stream of operations and count every page they write and read.</p>`,
        more: `<div class="vs"><div><h4>LSM-tree</h4><ul><li class="good">Writes are sequential, so it absorbs a high write rate.</li><li class="good">Compacted files are dense and take less space.</li><li class="bad">A read may have to check several files.</li><li class="bad">Compaction shares the disk with live traffic. If it falls behind, files pile up, reads slow down and writes finally stall.</li></ul></div>
<div><h4>B-tree</h4><ul><li class="good">Each key lives in one place, so a read costs the same every time.</li><li class="good">No background merging that can fall behind.</li><li class="bad">A small change rewrites a whole page, and the log as well.</li><li class="bad">Pages left behind by splits sit partly empty.</li></ul></div></div>
<p><span class="term">Write amplification</span> is the number of bytes an engine writes to disk for each byte you asked it to store. Both engines have it, for different reasons.</p>`,
        tasks: [
          { id: 'wheavy', text: 'Set the workload to 90% writes or more', cue: 'Workload',
            predict: { q: 'An LSM-tree and a B-tree get the same stream: 95% writes, 5% lookups. Which one writes fewer bytes to disk for each byte of data?', options: ['The LSM-tree. It writes in sequential batches.', 'The B-tree. It updates each key in place.', 'Both write the same amount'], answer: 0, why: 'In this run the B-tree writes about 13 bytes per byte stored and the LSM-tree about 5. A B-tree rewrites a whole page for one small change.' },
            hint: 'Drag <b>Workload</b> to 90% writes or more and wait two seconds. Compare the top row of bars, then the bottom row.' },
          { id: 'rheavy', text: 'Set the workload to 10% writes or less', cue: 'Workload',
            predict: { q: 'An LSM-tree and a B-tree get the same stream: 5% writes, 95% lookups, Bloom filters off. Which one reads fewer disk pages per lookup?', options: ['The LSM-tree. Its files are dense.', 'The B-tree. Each key lives in one place.'], answer: 1, why: 'A B-tree lookup goes to one leaf page. The LSM-tree may check several sorted runs before it finds the key, about 2.6 pages here.' },
            hint: 'Drag <b>Workload</b> to 10% writes or less and wait two seconds. Compare the second row of bars.' },
          { id: 'stall', text: 'Starve compaction under heavy writes until writes stall', cue: ['Compaction budget', 'Workload'],
            predict: { q: 'An LSM-tree takes 90% writes while compaction gets no disk time at all. What happens to the writes?', options: ['Nothing. Compaction only helps reads.', 'They speed up, with no merging to compete with', 'Unmerged files pile up until writes are forced to stall'], answer: 2, why: 'Every flush adds a file that nothing merges away. At a limit the engine blocks writers and compacts, because reads would otherwise keep getting slower.' },
            hint: 'Drag <b>Compaction budget</b> to 0% and <b>Workload</b> to 90% or more. Watch L0 fill. It takes about ten seconds.' }
        ],
        takeaway: 'Neither engine wins everywhere. Test with your own mix of reads and writes, and watch compaction if you choose the LSM-tree.',
        sim: simDuel
      },
      {
        id: 'column', title: 'Rows or columns',
        body: `<p>Everything so far serves lookups by key. A promoter's question is different: total the seats sold across millions of orders, using two or three columns. A <span class="term">column store</span> writes each column to its own file, so a query opens only the files it needs.</p>`,
        more: `<p>Finding a few records by key and changing them is <span class="term">transaction processing</span>. Reading millions of rows to return a total is <span class="term">analytics</span>. A row store keeps the values of one row together. That suits the first and makes the second pull every column off the disk.</p>
<p>Column files share one row order, and a file of similar values compresses well. Sort the rows and equal values sit side by side, so <span class="term">run-length encoding</span> can store "club, 5 times" in place of five copies. Sorting also lets a query skip the stretches that cannot match.</p>
<p>The costs: reading one whole row touches every column file, and a row cannot be inserted into the middle of sorted, compressed files without rewriting them. Column stores therefore collect writes in memory and merge them in bulk.</p>`,
        tasks: [
          { id: 'row', text: 'Run a query on the row store', cue: 'Run query',
            predict: { q: 'A row store holds 14 orders of 128 bytes each. A query totals one 4-byte column. How many bytes come off the disk?', options: ['56: only that column', '1,792: every whole row', 'About 900: half the table'], answer: 1, why: 'Rows are stored whole, one after another. To reach one column the engine reads all the others along with it.' },
            hint: 'Leave <b>Row store</b> selected and press <b>Run query</b>.' },
          { id: 'col', text: 'Total all seats on the column store', cue: ['Column store', 'Run query'],
            predict: { q: 'A column store holds 14 orders, one file per column. A query totals one 4-byte column. How many bytes come off the disk?', options: ['1,792: the whole table', '448: a quarter of it', '56: only that column file'], answer: 2, why: 'Each column is a separate file, so the query opens one file of 14 values and leaves the rest closed.' },
            hint: 'Pick <b>Column store</b>, keep <b>Sum all seats</b>, and press <b>Run query</b>.' },
          { id: 'skip', text: 'Sort by venue, then total one venue on the column store', cue: ['Column store', 'Sort rows by venue', 'Sum for club', 'Run query'],
            predict: { q: 'Column files are sorted by venue. A query totals the seats for one venue. How much of the seats file does it read?', options: ['Only the stretch for that venue', 'All of it', 'None of it'], answer: 0, why: 'Sorted, one venue\'s rows sit together at the same positions in every file. The query reads that stretch and skips the rest.' },
            hint: 'Pick <b>Column store</b>, tick <b>Sort rows by venue</b>, pick <b>Sum for club</b>, press <b>Run query</b>.' },
          { id: 'rle', text: 'Shrink the venue column below 56 bytes', cue: ['Column store', 'Run-length encode venue', 'Sort rows by venue'],
            predict: { q: 'Run-length encoding stores a column as (value, count) pairs. You apply it to a venue column whose rows are in arrival order, venues all mixed up. Does the column get smaller?', options: ['Yes. Encoding always saves space.', 'No. It gets bigger.'], answer: 1, why: 'Unsorted, most runs are one value long, and a pair takes more bytes than the value alone. Sorting makes the runs long.' },
            hint: 'Pick <b>Column store</b> and tick <b>Run-length encode venue</b>. The tile grows. Then tick <b>Sort rows by venue</b>.' }
        ],
        check: { q: 'A column store is sorted by venue. Which query gains nothing from that sort order?', options: ['Sum of seats where venue is club', 'Sum of seats where tier is floor', 'Number of rows where venue is hall'], answer: 1, why: 'Rows for floor are scattered through every venue, so the whole tier file and the whole seats file are read. A table has one sort order, and only filters on the leading sort column can skip rows.' },
        takeaway: 'Lay data out the way it is read: whole rows together for lookups by key, each column together for totals over millions of rows.',
        sim: simColumn
      },
      {
        id: 'boss', kind: 'challenge', title: 'Three tables, one machine each',
        body: `<p>Stagelark is about to need three more tables, each on its own machine. For each one, choose an engine, a layout and the options, then run the workload. No single design passes all three.</p>`,
        more: `<p>Each machine has 32 GB of RAM and a disk that writes 150 MB a second in sequence, or 2,000 scattered 4 KB pages a second.</p>
<p>The model is plain arithmetic on the numbers in each brief, and the postmortem tells you which choice produced which number. An option that does not apply to the engine you picked is ignored.</p>
<p>A failed <b>must have</b> costs every star. Each other miss costs one star, down to one.</p>`,
        levels: [{ id: 'ingest', title: 'Door scans' }, { id: 'desk', title: 'Box office' }, { id: 'report', title: 'Sales report' }],
        sim: simBoss
      }
    ]
  });
})();
