/* Chapter 7: Transactions. */
(function () {
  'use strict';
  const D = Lab.draw;

  /* =====================================================================================
     A tiny two-transaction database, pure and deterministic. Stations 2, 4, 5 and the
     challenge all run on it. A spec is { mode, rows, tx: [T1, T2], fmt, verdict }.
       mode  'none' (no isolation) | 'rc' (read committed) | 'si' (snapshot) | 'ser' (serializable, optimistic)
       step  { op: 'read' | 'count' | 'write' | 'inc' | 'cas' | 'rollback' | 'commit', text, ... }
     ===================================================================================== */
  const freshTx = (i, retries) => ({ i, pc: 0, L: {}, writes: {}, held: [], reads: [], scans: [], snap: 0, state: 'idle', retries: retries || 0, marks: [], seqs: [], waitKey: null });
  function newRun(spec) {
    const R = { spec, mode: spec.mode, clock: 0, seq: 0, vers: {}, dirty: {}, locks: {}, commits: [], tx: [freshTx(0), freshTx(1)], waits: 0, aborts: 0, deadlocks: 0, picks: [], trace: [] };
    spec.rows.forEach(r => { R.vers[r.key] = [{ v: r.init, c: 0 }]; });
    return R;
  }
  const ended = t => t.state === 'done' || t.state === 'rolled' || t.state === 'refused';
  const latest = (R, key) => R.vers[key][R.vers[key].length - 1];
  const snapMode = R => R.mode === 'si' || R.mode === 'ser';
  const show = (spec, key, v) => (spec.fmt ? spec.fmt(key, v) : v == null ? 'no row' : String(v));
  const rowName = (spec, key) => { const r = spec.rows.find(x => x.key === key); return r ? r.name || r.label : key; };
  const finalOf = R => { const f = {}; R.spec.rows.forEach(r => { f[r.key] = latest(R, r.key).v; }); return f; };
  function visible(R, t, key) {
    if (key in t.writes) return t.writes[key];
    if (R.mode === 'none') return R.dirty[key] ? R.dirty[key].v : latest(R, key).v;
    if (R.mode === 'rc') return latest(R, key).v;
    const a = R.vers[key];
    for (let k = a.length - 1; k >= 0; k--) if (a[k].c <= t.snap) return a[k].v;
    return a[0].v;
  }
  function take(R, t, key) {
    if (R.locks[key] != null && R.locks[key] !== t.i) return false;
    if (R.locks[key] !== t.i) { R.locks[key] = t.i; t.held.push(key); }
    return true;
  }
  function release(R, t) {
    t.held.forEach(k => { if (R.locks[k] === t.i) delete R.locks[k]; }); t.held = [];
    if (R.mode === 'none') Object.keys(t.writes).forEach(k => { if (R.dirty[k] && R.dirty[k].by === t.i) delete R.dirty[k]; });
  }
  /* run the next step of transaction i. Returns { type: 'ok' | 'blocked' | 'abort' | 'deadlock' | 'noop', text, tone, flag } */
  function stepRun(R, i) {
    const spec = R.spec, t = R.tx[i], o = R.tx[1 - i], nm = spec.tx[i].name, om = spec.tx[1 - i].name;
    if (ended(t)) return { type: 'noop' };
    R.picks.push(i);
    if (t.state === 'idle') t.snap = R.clock;
    const s = spec.tx[i].steps[t.pc], key = s.key, row = key ? rowName(spec, key) : '', sh = v => show(spec, key, v);
    const restart = () => { R.aborts++; release(R, t); R.tx[i] = freshTx(i, t.retries + 1); R.trace.push(nm + ' is aborted and starts over'); };
    const abort = text => { restart(); return { type: 'abort', tone: 'warn', text }; };
    const wait = k => {
      const first = t.state !== 'wait', rn = rowName(spec, k);
      t.state = 'wait'; t.waitKey = k;
      if (o.state === 'wait' && R.locks[o.waitKey] === i) {
        R.deadlocks++; restart();
        return { type: 'deadlock', tone: 'bad', text: nm + ' needs the lock on ' + rn + ', which ' + om + ' holds. ' + om + ' is already waiting for a lock ' + nm + ' holds. Neither can move: a deadlock. The database aborts ' + nm + ', and the app runs it again.' };
      }
      if (first) { R.waits++; R.trace.push(nm + ' waits for the lock on ' + rn); }
      return { type: 'blocked', first, tone: 'warn', text: nm + ' needs the lock on ' + rn + ', but ' + om + ' holds it until it ends. ' + nm + ' waits.' };
    };
    let mark = '', text = '', tone = 'ink', end = 'run', flag = '';
    if (s.op === 'read') {
      if (s.lock) {
        if (!take(R, t, key)) return wait(key);
        if (snapMode(R) && latest(R, key).c > t.snap) return abort(nm + ' locks ' + row + ', but ' + om + ' committed a change to it after ' + nm + ' took its snapshot. The database aborts ' + nm + ', and the app runs it again.');
      }
      const v = visible(R, t, key), lt = latest(R, key);
      t.L[s.as] = v; if (t.reads.indexOf(key) < 0) t.reads.push(key);
      mark = s.as + ' = ' + sh(v); text = nm + ' reads ' + row + ': ' + sh(v) + '.';
      if (R.mode === 'none' && R.dirty[key] && R.dirty[key].by !== i) { text += ' That is ' + om + '\'s uncommitted write. A dirty read.'; tone = 'bad'; flag = 'dirty'; }
      else if (!ended(o) && key in o.writes) { text += ' ' + om + ' has an unfinished write to this row. ' + nm + ' is given the last committed value instead.'; flag = 'hidden'; }
      else if (snapMode(R) && lt.c > t.snap) { text += ' A newer committed value (' + sh(lt.v) + ') exists, but ' + nm + ' keeps reading from its snapshot.'; flag = 'snap'; }
      if (s.lock) text += ' The row stays locked until ' + nm + ' ends.';
    } else if (s.op === 'count') {
      const keys = spec.rows.map(r => r.key).filter(k => k.indexOf(s.prefix) === 0), test = s.where || (v => v != null);
      let lockNote = '';
      if (s.lock) {
        const targets = keys.filter(k => visible(R, t, k) != null);
        for (let k = 0; k < targets.length; k++) if (!take(R, t, targets[k])) return wait(targets[k]);
        if (snapMode(R) && targets.some(k => latest(R, k).c > t.snap)) return abort(nm + ' locks the rows it counted, but ' + om + ' changed one of them after ' + nm + ' took its snapshot. The database aborts ' + nm + ', and the app runs it again.');
        lockNote = targets.length ? ' It locked the ' + targets.length + ' rows it looked at.' : ' It asked for row locks, but no row matched. Nothing is locked.';
      }
      const n = keys.filter(k => test(visible(R, t, k))).length;
      t.L[s.as] = n; if (t.scans.indexOf(s.prefix) < 0) t.scans.push(s.prefix);
      mark = s.as + ' = ' + n; text = nm + ' counts ' + s.what + ': ' + n + '.' + lockNote;
      if (snapMode(R) && keys.some(k => latest(R, k).c > t.snap)) text += ' It counts from its snapshot and does not see the newer commit.';
    } else if (s.op === 'write' || s.op === 'inc' || s.op === 'cas') {
      if (s.when && !s.when(t.L)) { release(R, t); t.writes = {}; mark = 'skipped'; end = 'refused'; tone = 'ok'; text = nm + ' ' + s.deny; }
      else if (R.mode === 'none') {
        const base = visible(R, t, key), v = s.op === 'inc' ? base + s.by : s.val(t.L), over = !!(R.dirty[key] && R.dirty[key].by !== i);
        R.dirty[key] = { v, by: i }; t.writes[key] = v; mark = 'wrote ' + sh(v);
        text = nm + ' writes ' + row + ' = ' + sh(v) + '.' + (over ? ' It overwrote ' + om + '\'s uncommitted value. A dirty write.' : ' It is not committed, yet everyone can already read it.');
        if (over) { tone = 'bad'; flag = 'dirtywrite'; }
      } else {
        if (!take(R, t, key)) return wait(key);
        if (snapMode(R) && latest(R, key).c > t.snap) return abort(nm + ' tries to write ' + row + '. ' + om + ' committed a change to that row after ' + nm + ' took its snapshot, so the database aborts ' + nm + '. The app runs it again from the top.');
        const cur = key in t.writes ? t.writes[key] : latest(R, key).v;
        if (s.op === 'cas' && cur !== t.L[s.expect]) return abort(nm + ' asks to change ' + row + ' only if it still holds ' + sh(t.L[s.expect]) + '. It holds ' + sh(cur) + ' now, so zero rows change. The app starts over.');
        const v = s.op === 'inc' ? cur + s.by : s.val(t.L);
        t.writes[key] = v; mark = cur == null ? 'inserted' : 'wrote ' + sh(v);
        if (s.op === 'inc' && t.reads.indexOf(key) < 0) t.reads.push(key);
        text = s.op === 'inc' ? nm + ' runs one statement. The database locks ' + row + ', reads ' + sh(cur) + ' and writes ' + sh(v) + ' in a single step.'
          : s.op === 'cas' ? nm + ' sets ' + row + ' = ' + sh(v) + ' on the condition that it still held ' + sh(cur) + '. It did.'
          : cur == null ? nm + ' inserts ' + row + '. Nobody else can see the new row until ' + nm + ' commits.'
          : nm + ' writes ' + row + ' = ' + sh(v) + '. The row is locked, and the change stays private until ' + nm + ' commits.';
      }
    } else if (s.op === 'rollback') {
      release(R, t); t.writes = {}; end = 'rolled'; mark = 'undone'; text = nm + ' rolls back. Every change it made is discarded.';
    } else {   // commit
      const keys = Object.keys(t.writes);
      if (R.mode === 'ser' && keys.length) {
        let hit = null;
        R.commits.forEach(cr => { if (cr.c > t.snap && cr.by !== i) cr.keys.forEach(k => { if (t.reads.indexOf(k) >= 0 || t.scans.some(p => k.indexOf(p) === 0)) hit = k; }); });
        if (hit) return abort(nm + ' asks to commit. The database tracked what ' + nm + ' read, and ' + om + ' has since committed a write to ' + rowName(spec, hit) + '. ' + nm + '\'s decision may rest on stale data, so it is aborted and run again.');
      }
      if (keys.length) {
        const c = ++R.clock;
        keys.forEach(k => { if (R.mode !== 'none' || (R.dirty[k] && R.dirty[k].by === i)) R.vers[k].push({ v: t.writes[k], c }); });
        R.commits.push({ c, by: i, keys });
      }
      release(R, t); end = 'done'; mark = 'done';
      text = s.say ? s.say(t.L, nm) : nm + ' commits.' + (keys.length && R.mode !== 'none' ? ' Its writes become visible to everyone and its locks are released.' : '');
    }
    R.trace.push(nm + ': ' + s.text + (mark && s.op !== 'commit' ? ' (' + mark + ')' : ''));
    t.marks[t.pc] = mark; t.seqs[t.pc] = ++R.seq; t.pc++; t.state = end; t.waitKey = null;
    return { type: 'ok', text, tone, flag };
  }
  /* play a chosen order of turns, then let both transactions run to the end */
  function runOrder(spec, order) {
    const R = newRun(spec); let prefer = 0;
    order.forEach(i => { stepRun(R, i); });
    for (let g = 0; g < 80 && !(ended(R.tx[0]) && ended(R.tx[1])); g++) {
      for (let n = 0; n < 2; n++) {
        const i = n === 0 ? prefer : 1 - prefer;
        if (ended(R.tx[i])) continue;
        const ev = stepRun(R, i);
        if (ev.type === 'ok') break;
        if (ev.type === 'abort' || ev.type === 'deadlock') { prefer = 1 - i; break; }
      }
    }
    return R;
  }
  function orders(n0, n1) {
    const out = [], a = [];
    (function rec(z, o) {
      if (z === n0 && o === n1) { out.push(a.slice()); return; }
      if (z < n0) { a.push(0); rec(z + 1, o); a.pop(); }
      if (o < n1) { a.push(1); rec(z, o + 1); a.pop(); }
    })(0, 0);
    return out;
  }
  /* every interleaving of the two step lists */
  function explore(spec) {
    const all = orders(spec.tx[0].steps.length, spec.tx[1].steps.length), res = { total: all.length, bad: 0, firstBad: null, waits: 0, aborts: 0, deadlocks: 0 };
    all.forEach(order => {
      const R = runOrder(spec, order);
      if (spec.verdict(finalOf(R), R).bad) { res.bad++; if (!res.firstBad) res.firstBad = order; }
      if (R.waits) res.waits++; if (R.aborts) res.aborts++; if (R.deadlocks) res.deadlocks++;
    });
    return res;
  }

  /* ---------- the shared two-lane view of that engine ---------- */
  function padlock(ctx, x, y, color) {
    const c = Lab.theme()[color] || color;
    ctx.save(); ctx.strokeStyle = ctx.fillStyle = c; ctx.lineWidth = 1.5;
    ctx.beginPath(); ctx.arc(x, y - 2, 3.5, Math.PI, 0); ctx.stroke(); ctx.fillRect(x - 5, y - 2, 10, 7); ctx.restore();
  }
  function race(lab, o) {
    const COL = ['accent', 'accent2'], geo = { pad: 10, top: 92, lw: 100 };
    let spec = null, R = null, gen = 0, endSent = false;
    const api = {
      load(sp) { spec = sp; R = newRun(sp); gen++; endSent = false; },
      reset() { if (spec) api.load(spec); },
      step(i) {
        if (!R) return;
        const ev = stepRun(R, i);
        if (ev.type === 'noop') { if (o.onIdle) o.onIdle(i, R); return ev.type; }
        if (ev.type === 'blocked' && !ev.first) return ev.type;
        o.onEvent(ev, R, i);
        if (!endSent && ended(R.tx[0]) && ended(R.tx[1])) { endSent = true; o.onEnd(R, spec.verdict(finalOf(R), R)); }
        return ev.type;
      },
      /* let both transactions run to the end, one step every 0.45 s, in the same order runOrder uses */
      finish() {
        const my = gen; let prefer = 0, left = 40;
        (function turn() {
          if (my !== gen || !R || left-- <= 0 || (ended(R.tx[0]) && ended(R.tx[1]))) return;
          for (let n = 0; n < 2; n++) {
            const i = n ? 1 - prefer : prefer; if (ended(R.tx[i])) continue;
            const ty = api.step(i);
            if (ty === 'ok') break;
            if (ty === 'abort' || ty === 'deadlock') { prefer = 1 - i; break; }
          }
          lab.after(0.45, turn);
        })();
      },
      play(picks) { api.load(spec); const my = gen; picks.forEach((i, k) => lab.after(0.55 * (k + 1), () => { if (my === gen) api.step(i); })); },
      get run() { return R; }
    };
    lab.canvas({
      height: Math.max(260, 134 + o.steps * 54),
      onClick(x, y) { if (y > geo.top) api.step(x < geo.pad * 1.5 + geo.lw ? 0 : 1); },
      draw(ctx, w) {
        if (!R) return;
        const th = lab.theme(), pad = geo.pad, rows = spec.rows, nR = rows.length;
        const rw = Math.min(240, (w - pad * (nR + 1)) / nR), x0 = (w - (nR * rw + (nR - 1) * pad)) / 2;
        rows.forEach((r, k) => {
          const x = x0 + k * (rw + pad), cur = latest(R, r.key).v, lockBy = R.locks[r.key];
          let pend = null;
          if (R.mode === 'none') pend = R.dirty[r.key] || null;
          else R.tx.forEach(t => { if (!ended(t) && r.key in t.writes) pend = { by: t.i, v: t.writes[r.key] }; });
          D.box(ctx, x, 8, rw, 74, { fill: 'panel', stroke: 'line', dash: cur == null ? [4, 4] : null });
          D.text(ctx, r.label, x + 10, 22, { align: 'left', size: 10.5, color: 'muted' });
          D.text(ctx, show(spec, r.key, cur), x + 10, 43, { align: 'left', size: 15, weight: 600, color: cur == null ? 'muted' : 'ink' });
          if (pend) {
            const s = 'T' + (pend.by + 1) + ': ' + show(spec, r.key, pend.v);
            ctx.font = D.font(11, { weight: 600 });
            D.pill(ctx, s, x + 10 + (ctx.measureText(s).width + 12) / 2, 66, { bg: 'bg', fg: COL[pend.by], stroke: COL[pend.by] });
          }
          if (lockBy != null) { padlock(ctx, x + rw - 33, 66, COL[lockBy]); D.text(ctx, 'T' + (lockBy + 1), x + rw - 10, 66, { align: 'right', size: 10.5, weight: 600, color: COL[lockBy] }); }
        });
        const lw = (w - pad * 3) / 2; geo.lw = lw;
        R.tx.forEach((t, i) => {
          const x = pad + i * (lw + pad), col = COL[i], steps = spec.tx[i].steps, om = spec.tx[1 - i].name;
          const blockedNow = t.state === 'wait' && R.locks[t.waitKey] != null && R.locks[t.waitKey] !== i;
          let st = 'not started', tone = 'muted';
          if (t.state === 'idle' && t.retries) { st = 'aborted · retry ' + t.retries; tone = 'warn'; }
          else if (t.state === 'run') { st = (t.retries ? 'retry ' + t.retries + ' · ' : '') + (snapMode(R) ? (t.retries ? 'new snapshot' : 'reads a snapshot') : 'running'); tone = 'ink'; }
          else if (t.state === 'wait') { st = blockedNow ? 'waiting for a lock' : 'lock is free now'; tone = 'warn'; }
          else if (t.state === 'done') { st = 'committed'; tone = 'ok'; }
          else if (t.state === 'rolled') st = 'rolled back';
          else if (t.state === 'refused') { st = 'stopped itself'; tone = 'ok'; }
          D.text(ctx, spec.tx[i].name + ' · ' + spec.tx[i].who, x + 2, geo.top + 8, { align: 'left', size: 12, weight: 600, color: col });
          D.text(ctx, st, x + 2, geo.top + 24, { align: 'left', size: 10.5, color: tone });
          steps.forEach((s, k) => {
            const y = geo.top + 36 + k * 54, done = k < t.pc, next = k === t.pc && !ended(t), blocked = next && blockedNow;
            D.box(ctx, x, y, lw, 48, { fill: done ? 'panel2' : 'panel', stroke: blocked ? 'warn' : next ? col : 'line', width: next ? 2 : 1.5, dash: blocked ? [4, 3] : null });
            D.wrap(ctx, s.text, x + 9, y + 6, lw - 16, 13, { size: 10.5, color: done || next ? 'ink' : 'muted' });
            if (done) {
              ctx.beginPath(); ctx.arc(x + 15, y + 38.5, 7.5, 0, 7); ctx.fillStyle = th[col]; ctx.fill();
              D.text(ctx, String(t.seqs[k]), x + 15, y + 39, { size: 10.5, weight: 600, color: 'accent-ink' });
              D.text(ctx, t.marks[k], x + 28, y + 39, { align: 'left', size: 10.5, weight: 600, color: col });
            } else if (blocked) D.text(ctx, 'waits for ' + om, x + 9, y + 39, { align: 'left', size: 10.5, weight: 600, color: 'warn' });
          });
        });
      }
    });
    return api;
  }
  /* canvas + step buttons + tiles + log, for the stations that only differ in their specs */
  function raceStation(stage, lab, cfg) {
    let log = null, tOut = null, tW = null, tA = null, note = null, hid = false;
    const rc = race(lab, {
      steps: cfg.steps,
      onEvent(ev, R) { log.add(ev.text, ev.tone); if (ev.flag === 'hidden') hid = true; paint(R); },
      onEnd(R, v) { tOut.set(v.short, v.bad ? 'bad' : 'ok'); log.add(v.long, v.bad ? 'bad' : 'ok'); cfg.end(R, v, hid); },
      onIdle(i, R) { note.set('<b>' + R.spec.tx[i].name + '</b> has finished. Step the other transaction, or press Reset to run a new order.'); }
    });
    function paint(R) { tW.set(String(R.waits), R.waits ? 'warn' : ''); tA.set(String(R.aborts), R.aborts ? 'warn' : ''); }
    function reload() { hid = false; rc.load(cfg.build()); if (log) { log.clear(); tOut.set('…'); paint(rc.run); note.set(cfg.hint); } }
    const bar = lab.controls();
    bar.button('Step T1', () => rc.step(0), 'primary'); bar.button('Step T2', () => rc.step(1), 'primary'); bar.button('Finish both', () => rc.finish()); bar.button('Reset', reload);
    cfg.choices(lab.controls(), reload);
    const tiles = lab.tiles(); tOut = tiles.tile('Outcome', '…'); tW = tiles.tile('Lock waits', '0'); tA = tiles.tile('Aborts and retries', '0');
    log = lab.log(); note = lab.note(cfg.hint);
    reload();
  }
  const HINT = 'Each press runs one step, so you choose the interleaving. Finish both plays out the rest. Big value: last committed. Colored tag: a write that is not committed yet. Padlock: who holds the row lock.';
  const commitStep = () => ({ op: 'commit', text: 'commit' });

  /* ---------- station 1: all or nothing (2D) ---------- */
  function simAtomic(stage, lab) {
    const NAME = { n: 'Door', s: 'Web' };
    let useTx = false, base, wal, mem, up, pc, dir, cur, justCommitted, nextId, crash, tTotal = null, tState = null, log = null, note = null;
    function plan() {
      const from = dir, to = dir === 'n' ? 's' : 'n';
      const a = { label: NAME[from] + ' − 5', rec: NAME[from][0] + ' −5', k: from, d: -5 }, b = { label: NAME[to] + ' + 5', rec: NAME[to][0] + ' +5', k: to, d: 5 };
      return useTx ? [{ label: 'BEGIN' }, a, b, { label: 'COMMIT' }] : [a, b];
    }
    function reset() { base = { n: 30, s: 30 }; wal = []; mem = { n: 30, s: 30 }; up = true; pc = 0; dir = 'n'; cur = null; justCommitted = false; nextId = 1; crash = null; paint(); }
    function pushLog(tx) { wal.push(tx); while (wal.length > 5) { const old = wal.shift(); if (old.committed) old.recs.forEach(r => { base[r.k] += r.d; }); } }
    function paint() {
      if (!tTotal) return;
      if (!up) { tTotal.set('?'); tState.set('power off', 'bad'); return; }
      const total = mem.n + mem.s;
      tTotal.set(total + (pc > 0 && total !== 60 ? ' (5 in transit)' : ''), total === 60 ? 'ok' : pc > 0 ? 'warn' : 'bad');
      tState.set(cur ? 't' + cur.id + ' open' : 'idle', cur ? 'accent' : '');
    }
    function step() {
      if (!up) { note.set('The power is off. Press <b>Restart</b> first.'); return; }
      if (pc === 0) dir = mem.n >= mem.s ? 'n' : 's';
      const st = plan()[pc]; justCommitted = false;
      if (st.label === 'BEGIN') { cur = { id: nextId++, recs: [], committed: false, dead: false, auto: false }; pushLog(cur); log.add('BEGIN. The database opens transaction t' + cur.id + '. Nothing has changed yet.', 'ink'); }
      else if (st.label === 'COMMIT') { log.add('COMMIT. The commit record for t' + cur.id + ' is flushed to the log on disk. Only then does the app hear "done".', 'ok'); cur.committed = true; cur = null; justCommitted = true; }
      else {
        mem[st.k] += st.d;
        if (useTx) { cur.recs.push(st); log.add(st.label + '. Logged under t' + cur.id + ', which has no commit record yet.', 'ink'); }
        else { pushLog({ id: nextId++, recs: [st], committed: true, dead: false, auto: true }); log.add(st.label + '. With no transaction around it, this one write commits by itself.', 'ink'); }
      }
      pc = (pc + 1) % plan().length; note.set(hint()); paint();
    }
    function pull() {
      if (!up) return;
      crash = { mid: pc > 0, tx: useTx, open: cur ? cur.recs.length : 0, id: cur ? cur.id : 0, after: justCommitted };
      up = false; mem = null; pc = 0; cur = null; justCommitted = false;
      log.add('Power cut. Everything in memory is gone. Only the log on disk is left.', 'bad'); note.set('The database is down. Press <b>Restart</b> to run crash recovery.'); paint();
    }
    function restart() {
      if (up) return;
      wal.forEach(t => { if (!t.committed) t.dead = true; });
      mem = { n: base.n, s: base.s }; wal.forEach(t => { if (t.committed) t.recs.forEach(r => { mem[r.k] += r.d; }); });
      up = true;
      log.add('Restart. Recovery reads the log and keeps every transaction that has a commit record.', 'ink');
      if (crash.tx && crash.mid) { log.add('t' + crash.id + ' has no commit record, so ' + (crash.open ? 'its ' + crash.open + ' logged change' + (crash.open > 1 ? 's are' : ' is') + ' thrown away' : 'there is nothing to keep') + '. The move never happened. It is safe to try again.', 'ok'); if (crash.open) lab.done('rollback'); }
      if (!crash.tx && crash.mid) { log.add('The first write had already committed by itself. The second never ran. Five tickets are on nobody\'s books.', 'bad'); if (mem.n + mem.s !== 60) lab.done('lose'); }
      if (crash.after) { log.add('The last move had its commit record on disk before the plug was pulled, so it survived intact.', 'ok'); lab.done('durable'); }
      note.set(hint()); paint();
    }
    const hint = () => 'Next step: <b>' + (function () { const d = pc === 0 && mem ? (mem.n >= mem.s ? 'n' : 's') : dir, keep = dir; dir = d; const l = plan()[pc].label; dir = keep; return l; })() + '</b>. Pull the plug whenever you like.';
    lab.canvas({
      height: 300,
      draw(ctx, w) {
        const th = lab.theme(), bw = Math.min(190, w * 0.38), bh = 104, by = 12, sz = Math.min(11, (bw - 20) / 10 - 2);
        ['n', 's'].forEach((k, i) => {
          const x = w * (i ? 0.74 : 0.26) - bw / 2;
          D.box(ctx, x, by, bw, bh, { fill: 'panel', stroke: up ? 'muted' : 'bad', dash: up ? null : [4, 4] });
          D.text(ctx, NAME[k] + ' pool', x + 10, by + 15, { align: 'left', size: 11, color: 'muted' });
          if (!up) { D.text(ctx, '?', x + bw / 2, by + bh / 2 + 6, { size: 26, color: 'muted' }); return; }
          D.text(ctx, String(mem[k]), x + bw - 10, by + 15, { align: 'right', size: 15, weight: 600 });
          ctx.fillStyle = th.accent2;
          for (let c = 0; c < Math.min(mem[k], 60); c++) ctx.fillRect(x + 10 + (c % 10) * (sz + 2), by + 30 + Math.floor(c / 10) * (sz + 2), sz, sz);
        });
        const from = dir === 'n' ? 0.26 : 0.74, sgn = dir === 'n' ? 1 : -1, gx = w * 0.5 - sgn * (w * 0.24 - bw / 2 - 4);
        if (up) D.arrow(ctx, gx, by + bh / 2, w - gx, by + bh / 2, { color: pc > 0 ? 'hot' : 'line', width: 2 });
        const mid = up && pc > 0 && mem.n + mem.s !== 60 + (base.n + base.s - 60) && (useTx ? cur && cur.recs.length === 1 : pc === 1);
        D.text(ctx, !up ? 'power off: memory lost' : mid ? '5 tickets taken out, not yet put in' : 'books balanced', w / 2, by + bh + 16, { size: 10.5, color: !up ? 'bad' : mid ? 'hot' : 'muted' });
        void from;
        D.text(ctx, 'log on disk (survives a crash)', 12, 150, { align: 'left', size: 10.5, color: 'muted' });
        if (!wal.length) D.text(ctx, 'empty', 12, 172, { align: 'left', size: 11, color: 'muted' });
        wal.forEach((t, i) => {
          const y = 172 + i * 23, col = t.dead ? 'muted' : t.committed ? 'ok' : 'warn';
          const s = 't' + t.id + '  ' + (t.auto ? '' : 'BEGIN · ') + t.recs.map(r => r.rec).join(' · ') + (t.committed ? (t.recs.length || !t.auto ? ' · ' : '') + 'COMMIT' : '');
          D.box(ctx, 10, y - 10, w - 20, 20, { fill: 'panel', stroke: col, r: 5, width: 1 });
          D.text(ctx, s, 18, y, { align: 'left', size: 10.5, color: t.dead ? 'muted' : 'ink' });
          if (t.dead) { ctx.font = D.font(10.5); const tw = ctx.measureText(s).width; ctx.strokeStyle = th.muted; ctx.lineWidth = 1; ctx.beginPath(); ctx.moveTo(18, y); ctx.lineTo(18 + tw, y); ctx.stroke(); }
          D.text(ctx, t.dead ? 'discarded' : t.committed ? 'committed' : 'open', w - 18, y, { align: 'right', size: 10.5, color: col });
        });
      }
    });
    const bar = lab.controls();
    bar.button('Next step', step, 'primary'); bar.button('Pull the plug', pull, 'danger'); bar.button('Restart', restart);
    bar.button('Reset', () => { reset(); log.clear(); note.set(hint()); });
    const bar2 = lab.controls();
    bar2.toggle('Wrap the move in a transaction', false, v => { useTx = v; reset(); log.clear(); log.add(v ? 'Transaction on. A move is now BEGIN, two writes, COMMIT.' : 'Transaction off. A move is two separate writes, and each commits by itself.', 'accent'); note.set(hint()); });
    const tiles = lab.tiles(); tTotal = tiles.tile('Door + Web'); tState = tiles.tile('Transaction');
    log = lab.log(); reset(); note = lab.note(hint());
  }

  /* ---------- station 2: dirty reads and dirty writes ---------- */
  function simDirty(stage, lab) {
    let scn = 'read', mode = 'none';
    const SPECS = {
      read: () => ({
        mode, rows: [{ key: 'stock', label: 'seats left: row C', name: 'seats left', init: 4 }],
        tx: [{ name: 'T1', who: 'box office', steps: [{ op: 'write', key: 'stock', val: () => 12, text: 'write seats = 12' }, { op: 'rollback', text: 'wrong show: roll back' }] },
          { name: 'T2', who: 'fan app', steps: [{ op: 'read', key: 'stock', as: 's', text: 'read seats → s' }, { op: 'commit', text: 'tell fan: s seats left', say: (L, nm) => nm + ' tells a fan that ' + L.s + ' seats are left, and commits.' }] }],
        verdict(f, R) {
          const s = R.tx[1].L.s;
          return s === f.stock ? { bad: false, short: 'app says ' + s, long: 'The app promised ' + s + ' seats, and ' + s + ' is the committed count.' }
            : { bad: true, short: 'app says ' + s + ', real ' + f.stock, long: 'The app promised ' + s + ' seats. That number was never committed. The real count is ' + f.stock + '.' };
        }
      }),
      write: () => ({
        mode, fmt: (k, v) => '$' + v,
        rows: [{ key: 'price', label: 'checkout price', name: 'the checkout price', init: 18 }, { key: 'label', label: 'listed price', name: 'the listed price', init: 18 }],
        tx: [{ name: 'T1', who: 'promoter', steps: [{ op: 'write', key: 'price', val: () => 20, text: 'write checkout = $20' }, { op: 'write', key: 'label', val: () => 20, text: 'write listed = $20' }, commitStep()] },
          { name: 'T2', who: 'presale script', steps: [{ op: 'write', key: 'price', val: () => 25, text: 'write checkout = $25' }, { op: 'write', key: 'label', val: () => 25, text: 'write listed = $25' }, commitStep()] }],
        verdict: f => (f.price === f.label ? { bad: false, short: 'both $' + f.price, long: 'The show page and checkout both say $' + f.price + '. One transaction\'s pair of writes won as a whole.' }
          : { bad: true, short: 'pays $' + f.price + ', listed $' + f.label, long: 'The show page says $' + f.label + ' and checkout charges $' + f.price + '. Each row kept a different transaction\'s write.' })
      })
    };
    raceStation(stage, lab, {
      steps: 3, hint: HINT, build: () => SPECS[scn](),
      choices(bar, reload) {
        bar.choice('Scenario', [{ value: 'read', label: 'Dirty read' }, { value: 'write', label: 'Dirty write' }], scn, v => { scn = v; reload(); });
        bar.choice('Isolation', [{ value: 'none', label: 'None' }, { value: 'rc', label: 'Read committed' }], mode, v => { mode = v; reload(); });
      },
      end(R, v, hid) {
        if (scn === 'read' && mode === 'none' && v.bad) lab.done('leak');
        if (scn === 'read' && mode === 'rc' && hid) lab.done('rc');
        if (scn === 'write' && mode === 'none' && v.bad) lab.done('dwrite');
        if (scn === 'write' && mode === 'rc' && R.waits) lab.done('wait');
      }
    });
  }

  /* ---------- station 3: read skew and snapshots (3D) ---------- */
  function simSnapshot(stage, lab) {
    const narrow = (stage.clientWidth || 640) < 480, SP = narrow ? 1.4 : 2, CW = narrow ? 0.95 : 1.15, H = 4.2, MAXM = 5;
    const s = lab.scene3d({ height: 400, camera: narrow ? [0.7, 3.4, 13.6] : [1.2, 3.4, 10.4], target: [narrow ? -0.2 : 0.1, 2.05, 0] });
    if (!s) return;
    const XS = [-1.5, -0.5, 0.5, 1.5].map(k => k * SP), NAMES = ['A', 'B', 'C', 'D'], half = CW / 2;
    let mode = 'rc', rows, tick, audit, things = [], tags = [];
    const top = r => r.vers[r.vers.length - 1], sum = a => a.reduce((n, v) => n + v, 0);
    function init() { rows = [12, 8, 15, 5].map(v => ({ vers: [{ v, c: 0 }] })); tick = 0; audit = null; }
    function gc() { rows.forEach(r => { r.vers = [{ v: top(r).v, c: 0 }]; }); tick = 0; }
    const kept = () => (audit && !audit.done && mode === 'si' ? rows.reduce((n, r) => n + r.vers.length - 1, 0) : 0);
    function rebuild() {
      things.forEach(ob => s.remove(ob)); tags.forEach(l => l.remove()); things = []; tags = [];
      const U = H / (tick + 1), open = audit && !audit.done;
      rows.forEach((r, i) => {
        r.vers.forEach((ver, k) => {
          const end = k + 1 < r.vers.length ? r.vers[k + 1].c : tick + 1, y0 = ver.c * U, y1 = end * U, newest = k === r.vers.length - 1;
          things.push(s.box({ size: [CW, Math.max(0.06, y1 - y0 - 0.06), CW], pos: [XS[i], (y0 + y1) / 2, 0], color: newest ? 'accent' : mode === 'si' ? 'accent2' : 'muted', opacity: newest ? 0.95 : mode === 'si' ? 0.9 : 0.4 }));
          tags.push(s.label(String(ver.v), [XS[i] + CW * 0.16, (y0 + y1) / 2, half + 0.05], { tone: newest ? '' : 'plain' }));
        });
        tags.push(s.label('pool ' + NAMES[i], [XS[i], -0.05, half + 0.8], { tone: 'plain' }));
      });
      for (let n = 0; n <= tick; n++) {
        things.push(s.line([XS[0] - half - 0.25, n * U, half], [XS[3] + half + 0.25, n * U, half], { color: 'muted', opacity: 0.5 }));
        tags.push(s.label(n === 0 ? 'start' : 'move ' + n, [XS[0] - half - 0.85, n * U + 0.17, half], { tone: 'plain' }));
      }
      if (audit && mode === 'si') {
        const y = (audit.snap + 0.5) * U;
        things.push(s.box({ size: [XS[3] - XS[0] + CW + 0.9, 0.03, CW + 0.9], pos: [0, y, 0], color: 'hot', opacity: 0.3 }));
        if (!narrow) tags.push(s.label('snapshot', [XS[3] + half + 1.2, y, 0], { tone: 'plain' }));
      }
      if (audit) {
        let prev = null;
        audit.marks.forEach(m => {
          const p = [XS[m.i] - CW * 0.27, (m.T + 0.5) * U, half + 0.14];
          things.push(s.sphere({ r: 0.15, pos: p, color: 'hot' }));
          if (prev) things.push(s.line(prev, p, { color: 'hot', opacity: 1 }));
          prev = p;
        });
        if (open) tags.push(s.label('next read', [XS[audit.at], (tick + 1) * U + 0.42, 0], { tone: 'accent' }));
      }
    }
    function paint() {
      const k = kept();
      if (!audit) tAudit.set('not started');
      else { const t = sum(audit.got); if (audit.done) tAudit.set(String(t), t === 40 ? 'ok' : 'bad'); else tAudit.set(t + ' after ' + audit.at + ' of 4', 'accent'); }
      tKept.set(String(k), k ? 'warn' : '');
    }
    function readNext() {
      if (!audit || audit.done) {
        gc(); audit = { snap: 0, at: 0, got: [], marks: [], moves: 0, done: false };
        log.add(mode === 'si' ? 'The audit begins and takes a snapshot. It will read every pool as of this moment.' : 'The audit begins. Under read committed, each read gets the newest committed version at that instant.', 'accent');
      }
      const i = audit.at, r = rows[i], newest = top(r);
      let ver = newest;
      if (mode === 'si') for (let k = r.vers.length - 1; k >= 0; k--) if (r.vers[k].c <= audit.snap) { ver = r.vers[k]; break; }
      audit.got.push(ver.v); audit.marks.push({ i, T: mode === 'si' ? audit.snap : tick }); audit.at++;
      log.add('The audit reads pool ' + NAMES[i] + ': ' + ver.v + '.' + (ver !== newest ? ' A newer version holding ' + newest.v + ' exists. It was committed after the snapshot, so the audit skips it.' : ''), 'ink');
      if (audit.at === 4) {
        const total = sum(audit.got), old = kept(); audit.done = true;
        if (total !== 40) { log.add('Audit total: ' + total + '. The pools held exactly 40 tickets at every moment. The audit mixed values from before and after a move.', 'bad'); if (mode === 'rc') lab.done('skew'); }
        else {
          log.add(audit.moves ? 'Audit total: 40. Correct, although ' + audit.moves + (audit.moves > 1 ? ' moves' : ' move') + ' committed while it ran.' : 'Audit total: 40. No move committed during the audit, so there was nothing to get wrong.', 'ok');
          if (mode === 'si' && audit.moves) lab.done('snap');
        }
        if (old) log.add('The snapshot is closed. The ' + old + ' old versions it was holding can now be cleaned up.', 'ink');
      }
      note.set(NOTE); rebuild(); paint();
    }
    function move(from, to) {
      const open = audit && !audit.done;
      if (top(rows[from]).v < 5) { note.set('Pool ' + NAMES[from] + ' holds fewer than 5 tickets. Move the other way.'); return; }
      if (open && audit.moves >= MAXM) { note.set('Five moves is plenty of history. Let the audit finish reading.'); return; }
      const what = 'A promoter commits: 5 tickets from pool ' + NAMES[from] + ' to pool ' + NAMES[to] + '.';
      if (!open) { audit = null; gc(); rows[from].vers[0].v -= 5; rows[to].vers[0].v += 5; log.add(what + ' No reader is open, so the old versions are deleted at once.', 'ink'); }
      else {
        tick++; const a = top(rows[from]).v - 5, b = top(rows[to]).v + 5;
        rows[from].vers.push({ v: a, c: tick }); rows[to].vers.push({ v: b, c: tick }); audit.moves++;
        log.add(what + (mode === 'si' ? ' The old versions stay, because the audit\'s snapshot still needs them.' : ' The old versions are drawn faintly. A read committed reader never looks at them.'), 'ink');
        if (mode === 'si' && audit.moves >= 3) lab.done('pile');
      }
      note.set(NOTE); rebuild(); paint();
    }
    const NOTE = 'Height is time. Each column is a pool of unsold tickets, and its top block is the newest version. Orange dots mark what the audit read, and when. Under snapshot isolation the orange sheet is the moment the audit reads from.';
    const bar = lab.controls();
    bar.choice('', [{ value: 'rc', label: 'Read committed' }, { value: 'si', label: 'Snapshot isolation' }], mode, v => { mode = v; audit = null; gc(); log.add(v === 'si' ? 'Snapshot isolation. The next audit reads everything from one moment.' : 'Read committed. Each read sees whatever is newest.', 'accent'); rebuild(); paint(); });
    bar.button('Reset', () => { init(); log.clear(); note.set(NOTE); rebuild(); paint(); });
    const bar2 = lab.controls();
    bar2.button('Audit: read next pool', readNext, 'primary');
    bar2.button('Move 5: A → D', () => move(0, 3)); bar2.button('Move 5: D → A', () => move(3, 0));
    const tiles = lab.tiles(), tAudit = tiles.tile('Audit total'), tTrue = tiles.tile('True total', '40'), tKept = tiles.tile('Old versions kept', '0');
    tTrue.set('40', 'ok');
    const log = lab.log(), note = lab.note(NOTE);
    init(); rebuild(); paint();
  }

  /* ---------- station 4: lost updates ---------- */
  /* a read-modify-write on one row, in the shape each fix gives it */
  function rmw(fix, key, short, name, who, v, add) {
    const read = { op: 'read', key, as: v, lock: fix === 'lock', text: 'read ' + short + (fix === 'lock' ? ' FOR UPDATE' : '') + ' → ' + v };
    const steps = fix === 'atomic' ? [{ op: 'inc', key, by: add, text: short + ' = ' + short + ' + ' + add }]
      : fix === 'cas' ? [read, { op: 'cas', key, expect: v, val: L => L[v] + add, text: short + ' = ' + v + ' + ' + add + ' if still ' + v }]
      : [read, { op: 'write', key, val: L => L[v] + add, text: 'write ' + short + ' = ' + v + ' + ' + add }];
    return { name, who, steps: steps.concat(commitStep()) };
  }
  function simLost(stage, lab) {
    let fix = 'none';
    raceStation(stage, lab, {
      steps: 3, hint: HINT,
      build: () => ({
        mode: fix === 'detect' ? 'si' : 'rc', rows: [{ key: 'stock', label: 'sold: Lanterns', name: 'the sold count', init: 40 }],
        tx: [rmw(fix, 'stock', 'sold', 'T1', 'checkout A', 'a', 5), rmw(fix, 'stock', 'sold', 'T2', 'checkout B', 'b', 3)],
        verdict: f => (f.stock === 48 ? { bad: false, short: 'sold 48', long: 'The count ends at 48. Both orders were counted.' }
          : { bad: true, short: 'sold ' + f.stock + ', not 48', long: 'The count ends at ' + f.stock + '. Eight tickets were sold on top of 40. One checkout computed its total from a value the other had already replaced.' })
      }),
      choices(bar, reload) {
        bar.choice('', [{ value: 'none', label: 'No fix' }, { value: 'atomic', label: 'Atomic' }, { value: 'lock', label: 'FOR UPDATE' }, { value: 'cas', label: 'Compare-and-set' }, { value: 'detect', label: 'Detect' }], fix, v => { fix = v; reload(); });
      },
      end(R, v) {
        if (fix === 'none' && v.bad) lab.done('lose');
        if (fix === 'atomic' && !v.bad) lab.done('atomic');
        if (fix === 'lock' && !v.bad && R.waits) lab.done('block');
        if ((fix === 'cas' || fix === 'detect') && !v.bad && R.aborts) lab.done('retry');
      }
    });
  }

  /* ---------- station 5: write skew and phantoms ---------- */
  function simSkew(stage, lab) {
    let scn = 'docks', guard = 'si';
    const dock = (lock, name, who, mine) => ({ name, who, steps: [
      { op: 'count', prefix: 'dock:', where: v => v === 1, as: 'n', what: 'the open gates', lock, text: 'count open gates' + (lock ? ' FOR UPDATE' : '') + ' → n' },
      { op: 'write', key: 'dock:' + mine, val: () => 0, when: L => L.n >= 2, deny: 'sees only one open gate, so it leaves gate ' + mine + ' open.', text: 'if n ≥ 2: close gate ' + mine },
      commitStep()] });
    const slot = (lock, name, who, mine) => ({ name, who, steps: [
      { op: 'count', prefix: 'slot:', as: 'n', what: 'the orders for seat 14C', lock, text: 'count orders' + (lock ? ' FOR UPDATE' : ' for 14C') + ' → n' },
      { op: 'write', key: 'slot:' + mine, val: () => 1, when: L => L.n === 0, deny: 'finds the seat taken and orders nothing.', text: 'if n = 0: insert order' },
      commitStep()] });
    raceStation(stage, lab, {
      steps: 3, hint: HINT,
      build() {
        const lock = guard === 'lock', mode = lock ? 'rc' : guard;
        if (scn === 'docks') return {
          mode, fmt: (k, v) => (v === 1 ? 'open' : 'closed'),
          rows: [{ key: 'dock:1', label: 'gate 1', name: 'gate 1', init: 1 }, { key: 'dock:2', label: 'gate 2', name: 'gate 2', init: 1 }],
          tx: [dock(lock, 'T1', 'Mira', 1), dock(lock, 'T2', 'Tomas', 2)],
          verdict(f) { const n = f['dock:1'] + f['dock:2']; return n ? { bad: false, short: n + ' gate' + (n > 1 ? 's' : '') + ' open', long: 'The rule holds: ' + n + ' gate' + (n > 1 ? 's are' : ' is') + ' still open.' } : { bad: true, short: 'no gate open', long: 'Both gates are closed. Each transaction checked the rule against a state the other was about to change.' }; }
        };
        return {
          mode, fmt: (k, v) => (v == null ? 'no row' : 'seat 14C'),
          rows: [{ key: 'slot:m', label: 'order: Ana', name: 'an order for Ana', init: null }, { key: 'slot:t', label: 'order: Ben', name: 'an order for Ben', init: null }],
          tx: [slot(lock, 'T1', 'fan Ana', 'm'), slot(lock, 'T2', 'fan Ben', 't')],
          verdict(f) { const n = (f['slot:m'] != null) + (f['slot:t'] != null); return n < 2 ? { bad: false, short: n + ' order', long: 'One seat, ' + n + ' order for 14C. The rule holds.' } : { bad: true, short: '2 orders, 1 seat', long: 'Seat 14C is sold twice. Each insert made the other transaction\'s "no orders" answer wrong after it had been given.' }; }
        };
      },
      choices(bar, reload) {
        bar.choice('Scenario', [{ value: 'docks', label: 'Two gates' }, { value: 'slot', label: 'Seat 14C' }], scn, v => { scn = v; reload(); });
        bar.choice('', [{ value: 'rc', label: 'Read committed' }, { value: 'si', label: 'Snapshot' }, { value: 'lock', label: 'Row locks' }, { value: 'ser', label: 'Serializable' }], guard, v => { guard = v; reload(); });
      },
      end(R, v) {
        if (scn === 'docks' && guard === 'si' && v.bad) lab.done('skew');
        if (scn === 'docks' && guard === 'lock' && !v.bad && R.waits) lab.done('lockfix');
        if (scn === 'slot' && guard === 'lock' && v.bad) lab.done('phantom');
        if (scn === 'slot' && guard === 'ser' && !v.bad && R.aborts) lab.done('serial');
      }
    });
  }

  /* ---------- station 6: three roads to serializable ---------- */
  /* Four clients, each transaction: read row a, write row b, commit. One step per tick. Seeded, so a run is repeatable. */
  function makeSched(mode, K, seed) {
    const rnd = Lab.rng(seed), W = 4;
    const S = { mode, K, tick: 0, commits: 0, aborts: 0, deadlocks: 0, cseq: 0, nextId: 1, turn: 0, rows: [], workers: [], events: [] };
    for (let k = 0; k < K; k++) S.rows.push({ sh: [], ex: 0, wx: [], last: 0, by: 0 });
    const drop = (arr, id) => { const j = arr.indexOf(id); if (j >= 0) arr.splice(j, 1); };
    function fresh(w) { const a = rnd.int(0, K - 1), b = (a + 1 + rnd.int(0, K - 2)) % K; w.t = { id: S.nextId++, a, b, pc: 0, start: S.cseq, state: mode === 'serial' ? 'queue' : 'run', tries: 0 }; w.back = 0; }
    for (let k = 0; k < W; k++) { const w = { t: null, back: 0 }; fresh(w); S.workers.push(w); }
    function commit(w) { const t = w.t, rb = S.rows[t.b]; drop(S.rows[t.a].sh, t.id); if (rb.ex === t.id) rb.ex = 0; rb.last = ++S.cseq; rb.by = t.id; t.pc = 3; t.state = 'done'; S.commits++; }
    function abortTx(w, back) { const t = w.t, rb = S.rows[t.b]; drop(S.rows[t.a].sh, t.id); drop(rb.wx, t.id); if (rb.ex === t.id) rb.ex = 0; t.pc = 0; t.state = 'abort'; t.tries++; w.back = back; S.aborts++; }
    function detect() {
      for (let guard = 0; guard < 4; guard++) {
        const by = {}; S.workers.forEach(w => { by[w.t.id] = w; });
        const edges = id => { const t = by[id] && by[id].t; if (!t || t.state !== 'wait' || t.pc !== 1) return []; const rb = S.rows[t.b], out = rb.sh.filter(x => x !== id); if (rb.ex && rb.ex !== id) out.push(rb.ex); return out; };
        let cycle = null; const path = [];
        const dfs = id => { if (cycle) return; const at = path.indexOf(id); if (at >= 0) { cycle = path.slice(at); return; } if (path.length > 6) return; path.push(id); edges(id).forEach(dfs); path.pop(); };
        S.workers.forEach(w => dfs(w.t.id));
        if (!cycle) return;
        const victim = Math.max.apply(null, cycle);
        S.events.push({ kind: 'deadlock', victim, cycle: cycle.map(id => ({ id, a: by[id].t.a, b: by[id].t.b })) });
        abortTx(by[victim], 1 + rnd.int(0, 2)); S.deadlocks++;
      }
    }
    S.step = function () {
      S.tick++; S.events = [];
      S.workers.forEach(w => { if (w.t.state === 'done') fresh(w); });
      if (mode === 'serial') {
        const w = S.workers[S.turn];
        S.workers.forEach(x => { x.t.state = x === w ? 'run' : 'queue'; });
        w.t.pc++; if (w.t.pc === 3) { commit(w); S.turn = (S.turn + 1) % W; }
        return;
      }
      for (let n = 0; n < W; n++) {
        const w = S.workers[(n + S.tick) % W], t = w.t;
        if (w.back > 0) { w.back--; continue; }
        if (mode === '2pl') {
          if (t.pc === 0) { const ra = S.rows[t.a]; if ((ra.ex && ra.ex !== t.id) || ra.wx.length) t.state = 'wait'; else { ra.sh.push(t.id); t.pc = 1; t.state = 'run'; } }
          else if (t.pc === 1) {
            const rb = S.rows[t.b];
            if (rb.ex || rb.sh.some(id => id !== t.id) || (rb.wx.length && rb.wx[0] !== t.id)) { t.state = 'wait'; if (rb.wx.indexOf(t.id) < 0) rb.wx.push(t.id); }
            else { drop(rb.wx, t.id); rb.ex = t.id; t.pc = 2; t.state = 'run'; }
          } else commit(w);
        } else if (t.pc === 0) { t.start = S.cseq; t.pc = 1; t.state = 'run'; }
        else if (t.pc === 1) t.pc = 2;
        else {
          const ra = S.rows[t.a], rb = S.rows[t.b];
          if (ra.last > t.start || rb.last > t.start) { const read = ra.last > t.start; S.events.push({ kind: 'abort', id: t.id, row: read ? t.a : t.b, by: read ? ra.by : rb.by, read }); abortTx(w, rnd.int(0, 1)); }
          else commit(w);
        }
      }
      if (mode === '2pl') detect();
    };
    return S;
  }
  function bench(mode, K, ticks) { const b = makeSched(mode, K, 7); for (let k = 0; k < ticks; k++) b.step(); return { mode, commits: b.commits, aborts: b.aborts, deadlocks: b.deadlocks }; }
  function simSerial(stage, lab) {
    const ROWS = [48, 16, 8, 4, 2], MODES = ['serial', '2pl', 'occ'], LABEL = { serial: 'serial', '2pl': 'locking', occ: 'optimistic' }, TICK = 0.32, BENCH = 1200;
    let mode = 'serial', lvl = 2, S = null, acc = 0, running = true, flash = null, marks = [];
    const flat = { lo: false, hi: false };
    let tC = null, tA = null, tD = null, tT = null, log = null;
    function rebench() { marks = MODES.map(m => bench(m, ROWS[lvl], BENCH)); }
    function paint() { if (!tC) return; tC.set(String(S.commits)); tA.set(String(S.aborts), S.aborts ? 'warn' : ''); tD.set(String(S.deadlocks), S.deadlocks ? 'bad' : ''); tT.set(S.tick ? String(Math.round(S.commits / S.tick * 100)) : '–', 'accent'); }
    function restart() { S = makeSched(mode, ROWS[lvl], 11 + lvl); flash = null; acc = 0; paint(); }
    function narrate(ev) {
      if (ev.kind === 'deadlock') {
        const c = ev.cycle;
        log.add(c.length === 2 ? 'T' + c[0].id + ' holds a shared lock on row ' + c[0].a + ' and wants to write row ' + c[0].b + '. T' + c[1].id + ' holds row ' + c[1].a + ' and wants row ' + c[1].b + '. Neither can move: a deadlock. The database aborts T' + ev.victim + ', the younger one, and it starts over.'
          : 'Deadlock in a ring: ' + c.map(x => 'T' + x.id).join(', ') + ' each wait for a lock the next one holds. The database aborts T' + ev.victim + ', the youngest, and it starts over.', 'bad');
      } else log.add(ev.read ? 'T' + ev.id + ' read row ' + ev.row + '. Then T' + ev.by + ' committed a write to row ' + ev.row + '. T' + ev.id + ' fails its commit check, throws its work away and runs again.'
        : 'T' + ev.id + ' and T' + ev.by + ' both wrote row ' + ev.row + '. T' + ev.by + ' committed first, so T' + ev.id + ' is aborted and runs again.', 'warn');
    }
    function tick() {
      S.step();
      const ev = S.events[0];
      if (ev) { narrate(ev); if (ev.kind === 'deadlock') flash = { ids: ev.cycle.map(c => c.id), at: S.tick }; }
      if (mode === '2pl' && S.deadlocks) lab.done('deadlock');
      if (mode === 'occ' && S.aborts >= 10) lab.done('abort10');
      if (mode !== 'serial' && lvl === 0 && S.commits >= 40) lab.done('low');
      if (mode === 'serial' && S.commits >= 5) { if (lvl === 0) flat.lo = true; if (lvl === ROWS.length - 1) flat.hi = true; if (flat.lo && flat.hi) lab.done('flat'); }
      paint();
    }
    function holder(t) {
      const r = S.rows[t.pc === 0 ? t.a : t.b];
      return r.ex && r.ex !== t.id ? r.ex : (r.sh.find(id => id !== t.id) || r.wx.find(id => id !== t.id) || 0);
    }
    function table() {
      const T = id => 'T' + id;
      if (mode === 'serial') return { title: 'run queue', lines: [['one thread, no locks, no aborts', 'muted'], ['running: ' + T(S.workers[S.turn].t.id), 'ink'], ['queued: ' + S.workers.filter((w, k) => k !== S.turn).map(w => T(w.t.id)).join(' '), 'muted']] };
      const lines = [];
      if (mode === '2pl') {
        S.rows.forEach((r, k) => { if (!r.sh.length && !r.ex && !r.wx.length) return; lines.push(['row ' + k + ' · ' + (r.ex ? 'X ' + T(r.ex) : r.sh.length ? 'S ' + r.sh.map(T).join(' ') : 'free') + (r.wx.length ? ' · ' + r.wx.map(T).join(' ') + ' waits' : ''), r.wx.length ? 'warn' : 'ink']); });
        return { title: 'lock table (S shared, X exclusive)', lines: lines.length ? lines : [['no locks held', 'muted']] };
      }
      const seen = {};
      S.workers.forEach(w => { const t = w.t; if (t.pc < 1 || t.pc > 2) return; [t.a, t.b].forEach(k => { seen[k] = seen[k] || []; if (S.rows[k].last > t.start) seen[k].push(t.id); }); });
      Object.keys(seen).forEach(k => { const r = S.rows[k]; lines.push(['row ' + k + ' · ' + (r.last ? 'commit #' + r.last + ' by ' + T(r.by) : 'unchanged') + (seen[k].length ? ' · ' + seen[k].map(T).join(' ') + ' stale' : ''), seen[k].length ? 'warn' : 'ink']); });
      return { title: 'rows in play (# = commit number)', lines: lines.length ? lines : [['nothing read yet', 'muted']] };
    }
    lab.canvas({
      height: w => (w < 480 ? 412 : 326),
      draw(ctx, w, h, t, dt) {
        if (running) { acc += dt; if (acc >= TICK) { acc = 0; tick(); } }
        const th = lab.theme(), narrow = w < 480, pad = 10, laneH = narrow ? 38 : 44, top = 26, lanesW = narrow ? w - pad * 2 : Math.floor(w * 0.57) - pad;
        D.text(ctx, 'four clients · tick ' + S.tick, pad, 13, { align: 'left', size: 10.5, color: 'muted' });
        S.workers.forEach((wk, k) => {
          const tx = wk.t, y = top + k * laneH, bh = laneH - 6, hot = flash && S.tick - flash.at < 3 && flash.ids.indexOf(tx.id) >= 0;
          D.box(ctx, pad, y, lanesW, bh, { fill: 'panel', stroke: hot ? 'bad' : 'line' });
          D.text(ctx, 'T' + tx.id, pad + 7, y + bh / 2 + 1, { align: 'left', size: 11, weight: 600 });
          const px = pad + 42, pw = 54;
          ['read ' + tx.a, 'write ' + tx.b, 'commit'].forEach((lb, j) => {
            const done = tx.pc > j, cur = tx.pc === j, waiting = cur && tx.state === 'wait';
            D.box(ctx, px + j * (pw + 3), y + 5, pw, bh - 10, { r: 4, fill: done ? 'accent' : 'panel2', stroke: waiting ? 'warn' : cur && tx.state === 'run' ? 'accent' : false, label: lb, size: 10.5, ink: done ? 'accent-ink' : cur ? 'ink' : 'muted' });
          });
          let st = 'running', tone = 'muted';
          if (tx.state === 'done') { st = 'committed'; tone = 'ok'; }
          else if (tx.state === 'queue') st = 'queued';
          else if (tx.state === 'abort') { st = 'retrying'; tone = hot ? 'bad' : 'warn'; }
          else if (tx.state === 'wait') { const hd = holder(tx); st = hd ? 'waits T' + hd : 'waits'; tone = 'warn'; }
          else if (mode === 'occ' && tx.pc > 0) st = 'snap #' + tx.start;
          D.text(ctx, st, px + 3 * (pw + 3) + 5, y + bh / 2 + 1, { align: 'left', size: 10.5, color: tone });
        });
        const tb = table(), tx0 = narrow ? pad : pad + lanesW + 12, ty = narrow ? top + 4 * laneH + 16 : 13, maxL = narrow ? 4 : 9, tw = w - tx0 - pad;
        ctx.save(); ctx.beginPath(); ctx.rect(tx0, ty - 10, tw, 16 * (maxL + 1) + 6); ctx.clip();
        D.text(ctx, tb.title, tx0, ty, { align: 'left', size: 10.5, color: 'muted' });
        tb.lines.slice(0, maxL).forEach((ln, k) => D.text(ctx, k === maxL - 1 && tb.lines.length > maxL ? '+ ' + (tb.lines.length - maxL + 1) + ' more rows' : ln[0], tx0, ty + 18 + k * 16, { align: 'left', size: 10.5, color: ln[1] }));
        ctx.restore();
        const by = narrow ? ty + 16 * (maxL + 1) + 12 : top + 4 * laneH + 16, bx = pad + 74, bw = w - bx - 132;
        D.text(ctx, 'same workload, ' + BENCH + ' ticks, ' + ROWS[lvl] + ' rows:', pad, by, { align: 'left', size: 10.5, color: 'muted' });
        marks.forEach((m, j) => {
          const y = by + 20 + j * 20, on = m.mode === mode;
          D.text(ctx, LABEL[m.mode], pad, y, { align: 'left', size: 10.5, weight: on ? 600 : 500, color: on ? 'ink' : 'muted' });
          D.rrect(ctx, bx, y - 5, bw, 10, 5); ctx.fillStyle = th.panel2; ctx.fill();
          D.rrect(ctx, bx, y - 5, Math.max(4, bw * Math.min(1, m.commits / (BENCH * 4 / 3))), 10, 5); ctx.fillStyle = on ? th.accent : th.muted; ctx.fill();
          D.text(ctx, m.commits + ' · ' + m.aborts + ' aborts', bx + bw + 8, y, { align: 'left', size: 10.5, color: on ? 'ink' : 'muted' });
        });
      }
    });
    const bar = lab.controls();
    bar.choice('', [{ value: 'serial', label: 'Serial' }, { value: '2pl', label: 'Two-phase locking' }, { value: 'occ', label: 'Optimistic' }], mode, v => { mode = v; restart(); log.clear(); log.add({ serial: 'Serial execution. One transaction runs at a time and the rest queue.', '2pl': 'Two-phase locking. A read takes a shared lock, a write takes an exclusive one, and every lock is held until commit.', occ: 'Optimistic. Nobody waits. Each commit checks whether a row the transaction read or wrote was changed by someone who committed first.' }[v], 'accent'); });
    const bar2 = lab.controls();
    bar2.slider('Contention', { min: 0, max: ROWS.length - 1, step: 1, value: lvl, fmt: v => ROWS[v] + ' rows' }, v => { lvl = Lab.clamp(Math.round(v), 0, ROWS.length - 1); rebench(); restart(); });
    bar2.toggle('Running', true, v => { running = v; });
    bar2.button('One tick', () => tick());
    const tiles = lab.tiles(); tC = tiles.tile('Committed', '0'); tA = tiles.tile('Aborted and retried', '0'); tD = tiles.tile('Deadlocks', '0'); tT = tiles.tile('Commits per 100 ticks');
    log = lab.log();
    lab.note('The bars replay the same 1,200 ticks under each road, so you can compare them at this contention. The optimistic rule here is simplified: abort if any row you touched changed before you commit. Real engines abort somewhat less often.');
    rebench(); restart();
  }

  /* ---------- challenge: race detective ---------- */
  const PRICE = { iso: { rc: 0, si: 3, ser: 6 }, code: { none: 0, atomic: 1, cas: 2, lock: 4 } };
  const ISO_NAME = { rc: 'read committed', si: 'snapshot isolation', ser: 'serializable' }, CODE_NAME = { none: 'no code change', atomic: 'an atomic update', cas: 'compare-and-set', lock: 'FOR UPDATE' };
  const doorTx = (lock, name, who, mine, win) => ({ name, who, steps: [
    { op: 'count', prefix: 'door:', as: 'n', what: 'the bookings that overlap ' + win, lock, text: 'count overlaps ' + (lock ? 'FOR UPDATE' : 'with ' + win) + ' → n' },
    { op: 'write', key: 'door:' + mine, val: () => 1, when: L => L.n === 0, deny: 'finds an overlapping booking and inserts nothing.', text: 'if n = 0: insert ' + win },
    commitStep()] });
  const binRead = (lock, key, short, v) => ({ op: 'read', key, as: v, lock, text: 'read ' + short + (lock ? ' FOR UPDATE' : '') + ' → ' + v });
  const picker = () => ({ name: 'T1', who: 'box office', steps: [{ op: 'inc', key: 'bin:a', by: -50, text: 'door = door − 50' }, { op: 'inc', key: 'bin:b', by: 50, text: 'web = web + 50' }, commitStep()] });
  const reporter = lock => ({ name: 'T2', who: 'report', steps: [binRead(lock, 'bin:b', 'web', 'w'), binRead(lock, 'bin:a', 'door', 'd'), { op: 'commit', text: 'report d + w', say: (L, nm) => nm + ' reports ' + (L.d + L.w) + ' tickets and commits.' }] });
  const LEVELS = {
    pallets: {
      title: 'Fans who vanish',
      report: 'Case 4412, main hall. "Two door scanners let groups in at the same moment, 12 fans and 9. The headcount went from 100 to 109. Security counted the room: 121."',
      rule: 'The headcount must end at 121.',
      rows: [{ key: 'bay', label: 'inside: main hall', name: 'the headcount', init: 100 }],
      code: { none: 1, atomic: 1, cas: 1, lock: 1 },
      tx: code => [rmw(code, 'bay', 'inside', 'T1', 'scanner 1', 'a', 12), rmw(code, 'bay', 'inside', 'T2', 'scanner 2', 'b', 9)],
      verdict: f => (f.bay === 121 ? { bad: false, short: 'inside 121', long: 'The headcount ends at 121. Both groups were counted.' } : { bad: true, short: 'inside ' + f.bay, long: 'The headcount ends at ' + f.bay + '. It should say 121. One scanner wrote a total based on a count the other had already replaced.' }),
      fail: () => 'Under read committed both transactions can read 100 before either writes. Each write is legal by itself, and the second one silently replaces the first.'
    },
    report: {
      title: 'The report that is off by 50',
      report: 'Case 4498, promoter report. "The 14:00 report says the door and web pools hold 950 tickets. Nobody sold or added any. The box office moved 50 from door to web around then."',
      rule: 'The report must say 1,000.',
      rows: [{ key: 'bin:a', label: 'door pool: tickets', name: 'the door pool', init: 500 }, { key: 'bin:b', label: 'web pool: tickets', name: 'the web pool', init: 500 }],
      code: { none: 1, lock: 1 },
      na: { atomic: 'An atomic update changes nothing here. The box office already uses single-statement updates, and the report has no write to fold into one.', cas: 'Compare-and-set changes nothing here. The report never writes, so there is no write to make conditional.' },
      tx: code => [picker(), reporter(code === 'lock')],
      verdict(f, R) { const L = R.tx[1].L, n = L.d + L.w; return n === 1000 ? { bad: false, short: 'report 1,000', long: 'The report says 1,000 tickets, which is what the pools held all along.' } : { bad: true, short: 'report ' + n, long: 'The report says ' + n + ' tickets. The pools held exactly 1,000 at every moment. It read one pool before the move and the other after.' }; },
      fail: () => 'Read committed gives every query the newest committed data. The report\'s two reads can land on either side of the move\'s commit, so it adds one pool from before the move to one from after.'
    },
    door: {
      title: 'Two bands, one stage',
      report: 'Case 4533, main stage. "Band X is booked 09:00 to 11:00 and band Y 10:00 to 12:00. Both promoters saw an empty calendar when they checked."',
      rule: 'Bookings for the main stage must never overlap.',
      fmt: (k, v) => (v == null ? 'no row' : k === 'door:x' ? '09–11' : '10–12'),
      rows: [{ key: 'door:x', label: 'stage: band X', name: 'a booking for band X', init: null }, { key: 'door:y', label: 'stage: band Y', name: 'a booking for band Y', init: null }],
      code: { none: 1, lock: 1 },
      na: { atomic: 'An atomic update does not apply. The check reads other bookings and the write inserts a new row, so there is no read and write of one row to merge. Even a single INSERT ... WHERE NOT EXISTS statement cannot see the other transaction\'s uncommitted insert.', cas: 'Compare-and-set does not apply. There is no existing row whose old value you could compare against.' },
      tx: code => [doorTx(code === 'lock', 'T1', 'promoter 1', 'x', '09–11'), doorTx(code === 'lock', 'T2', 'promoter 2', 'y', '10–12')],
      verdict: f => (f['door:x'] != null && f['door:y'] != null ? { bad: true, short: 'stage booked twice', long: 'The main stage is booked 09–11 and 10–12. Two bands will want it between 10 and 11.' } : { bad: false, short: 'one booking', long: 'Only one booking went in. The other promoter was told the stage is taken.' }),
      fail: cfg => (cfg.code === 'lock' ? 'FOR UPDATE locks the rows a query returns. This query returned none, because the conflicting booking did not exist yet. There was nothing to lock, so both inserts went ahead. Some engines add range locks for this case, which is two-phase locking under another name.'
        : cfg.iso === 'si' ? 'Snapshot isolation stops two transactions from changing the same row. Here each one inserts a different row, so the database sees no conflict, and each snapshot shows an empty calendar.'
        : 'Under read committed each promoter can count before the other has committed. Both see zero overlaps, and both insert.')
    }
  };
  function specFor(id, cfg) {
    const L = LEVELS[id], applies = !!L.code[cfg.code];
    return { mode: cfg.iso, rows: L.rows, fmt: L.fmt, tx: L.tx(applies ? cfg.code : 'none'), verdict: L.verdict, applies };
  }
  const bestPrice = {};
  /* Pure: level + fix -> every interleaving checked, price, cheapest working price, stars. */
  function judge(id, cfg) {
    const spec = specFor(id, cfg), res = explore(spec), price = PRICE.iso[cfg.iso] + PRICE.code[cfg.code];
    if (bestPrice[id] == null) {
      let min = Infinity;
      Object.keys(PRICE.iso).forEach(iso => Object.keys(PRICE.code).forEach(code => { if (!explore(specFor(id, { iso, code })).bad) min = Math.min(min, PRICE.iso[iso] + PRICE.code[code]); }));
      bestPrice[id] = min;
    }
    const min = bestPrice[id], stars = res.bad ? 0 : price === min ? 3 : price - min <= 3 ? 2 : 1;
    return { spec, res, price, min, stars, applies: spec.applies };
  }
  function simBoss(stage, lab) {
    const ids = Object.keys(LEVELS), repro = {};
    let lv = ids[0], cfg = { iso: 'rc', code: 'none' }, last = null;
    const baseline = () => cfg.iso === 'rc' && cfg.code === 'none';
    const head = lab.controls();
    head.choice('', ids.map(k => ({ value: k, label: LEVELS[k].title })), lv, v => { lv = v; cfg = { iso: 'rc', code: 'none' }; cIso.set('rc'); cCode.set('none'); reload(); });
    const brief = lab.panel('Bug report', '');
    function paintBrief() {
      const L = LEVELS[lv];
      brief.body.innerHTML = '<p style="margin:0 0 8px">' + L.report + '</p><ul class="reqs"><li class="' + (repro[lv] ? 'pass' : '') + '">Reproduce it: step T1 and T2 until the rule breaks <small>must have</small></li><li>' + L.rule + ' In every interleaving <small>must have</small></li><li>Pay no more than the cheapest fix that works</li></ul>';
    }
    const rc = race(lab, {
      steps: 3,
      onEvent(ev) { note.set(ev.text); },
      onEnd(R, v) {
        if (baseline() && v.bad) { repro[lv] = true; paintBrief(); note.set('<b>Reproduced.</b> ' + v.long + ' Now choose a fix below and check it against every interleaving.'); }
        else note.set((v.bad ? '<b>The rule broke.</b> ' : '<b>The rule held in this order.</b> ') + v.long + (baseline() ? ' The ticket came from a different order. Press Reset and try another.' : ''));
      },
      onIdle(i, R) { note.set('<b>' + R.spec.tx[i].name + '</b> has finished. Step the other transaction, or press Reset.'); }
    });
    const bar = lab.controls();
    bar.button('Step T1', () => rc.step(0), 'primary'); bar.button('Step T2', () => rc.step(1), 'primary'); bar.button('Finish both', () => rc.finish()); bar.button('Reset', () => { rc.reset(); note.set(START); });
    const START = 'The lanes show the code as it would run with the fix selected below. With no fix selected, find the order that breaks the rule.';
    const note = lab.note(START);
    const form = lab.el('div', { class: 'grid2' }); stage.append(form);
    const field = (label, opts, key) => { const f = lab.el('div', { class: 'field' }, lab.el('span', { text: label })); form.append(f); return lab.controls(f).choice('', opts, cfg[key], v => { cfg[key] = v; reload(); }); };
    const cIso = field('Isolation level · price', [{ value: 'rc', label: 'Read committed · 0' }, { value: 'si', label: 'Snapshot · 3' }, { value: 'ser', label: 'Serializable · 6' }], 'iso');
    const cCode = field('Code change · price', [{ value: 'none', label: 'None · 0' }, { value: 'atomic', label: 'Atomic update · 1' }, { value: 'cas', label: 'Compare-and-set · 2' }, { value: 'lock', label: 'FOR UPDATE · 4' }], 'code');
    const run = lab.controls();
    run.button('Check every interleaving', check, 'primary');
    run.button('Replay a failing order', () => {
      if (!last || !last.res.firstBad) { note.set('There is no failing order to replay. Run the check first. If the check passed, nothing fails.'); return; }
      note.set('Replaying an order that still breaks the rule.'); rc.play(runOrder(last.spec, last.res.firstBad).picks);
    });
    const out = lab.panel('Verdict', '');
    const IDLE = '<p class="note">Reproduce the bug, choose a fix, then check it.</p>';
    function reload() { last = null; rc.load(specFor(lv, cfg)); note.set(START); out.body.innerHTML = IDLE; paintBrief(); }
    function check() {
      const L = LEVELS[lv], j = judge(lv, cfg), r = j.res, ok = !!repro[lv], cheap = !r.bad && j.price === j.min;
      last = j;
      const li = (pass, text, must) => '<li class="' + (pass == null ? '' : pass ? 'pass' : 'fail') + '">' + text + (must ? ' <small>must have</small>' : '') + '</li>';
      let h = '<ul class="reqs">' + li(ok, 'You reproduced the bug by hand', true)
        + li(!r.bad, r.bad ? 'The rule breaks in ' + r.bad + ' of ' + r.total + ' interleavings' : 'The rule holds in all ' + r.total + ' interleavings', true)
        + li(r.bad ? null : cheap, 'Price paid: ' + j.price + '. Cheapest fix that works: ' + j.min) + '</ul>';
      const why = [];
      if (!j.applies) why.push(L.na[cfg.code]);
      if (r.bad) {
        why.push(L.fail(cfg));
        h += '<p style="margin:10px 0 4px"><b>One order that still fails</b> with ' + ISO_NAME[cfg.iso] + ' and ' + CODE_NAME[cfg.code] + ':</p><ol style="margin:0;padding-left:22px;font-size:13.5px">' + runOrder(j.spec, r.firstBad).trace.slice(0, 12).map(s => '<li>' + s + '</li>').join('') + '</ol>';
      } else {
        why.push('Across the ' + r.total + ' interleavings: ' + r.waits + ' made a transaction wait for a lock, ' + r.aborts + ' ended in an abort and a retry, ' + r.deadlocks + ' hit a deadlock.');
        if (!cheap) {
          if (cfg.iso === 'ser') why.push('Serializable makes the database track what every transaction reads and abort on suspicion. That is a lot of machinery for this bug.');
          else if (cfg.iso === 'si') why.push('Snapshot isolation changes how every query in these transactions reads, and it keeps old row versions alive while they run.');
          if (cfg.code === 'lock') why.push('FOR UPDATE makes other transactions queue behind a read' + (r.deadlocks ? ', and here it can deadlock.' : '.'));
          if (cfg.code === 'cas') why.push('Compare-and-set works, but every collision costs a full retry of the application code.');
          why.push('Something lighter closes every interleaving too.');
        }
      }
      const stars = ok ? j.stars : 0;
      h += why.map(s => '<p class="note" style="margin-top:8px">' + s + '</p>').join('');
      h += '<p style="margin:10px 0 0"><b>' + (!ok ? 'No stars yet. Select "Read committed" and "None", then step the two transactions until the rule breaks.'
        : r.bad ? 'The bug is still there. No stars. Press "Replay a failing order" to watch it happen.'
        : stars === 3 ? 'Fixed with the lightest tool that works. Three stars.'
        : 'Fixed, but heavier than it needs to be. ' + stars + (stars > 1 ? ' stars.' : ' star.')) + '</b></p>';
      out.body.innerHTML = h;
      if (ok) lab.score(stars, '', lv);
    }
    reload();
  }
  Lab._ch07judge = judge; Lab._ch07explore = explore; Lab._ch07levels = LEVELS; Lab._ch07bench = bench;

  Lab.chapter({
    id: 'ch07',
    stations: [
      {
        id: 'atomic', title: 'All or nothing',
        body: `<p>Moving five tickets from Stagelark's door pool to its web pool takes two writes. Crash between them and five tickets belong to nobody. A <span class="term">transaction</span> groups writes into one unit with <span class="term">atomicity</span>: all of them happen, or none do.</p>`,
        more: `<p>You open a transaction with <code>BEGIN</code> and close it with <code>COMMIT</code>. If anything fails before commit, the database <span class="term">aborts</span> it and undoes every change, so a retry is safe. Three more promises come with it:</p>
<ul><li><span class="term">Isolation</span>. Transactions running at the same time stay out of each other's way. How well is the subject of the next five stations.</li>
<li><span class="term">Durability</span>. Once commit returns, the data survives a crash. The commit record reaches a log on disk before the database answers.</li>
<li><span class="term">Consistency</span>. Your rules stay true, such as "the pools add up to 60". This is mostly your job. The database only enforces rules you declare as constraints.</li></ul>
<p>The cost: every commit waits for a disk flush. Without <code>BEGIN</code>, each statement is its own tiny transaction.</p>`,
        tasks: [
          { id: 'lose', text: 'Lose five tickets with a power cut between two plain writes', cue: ['Next step', 'Pull the plug', 'Restart'],
            predict: { q: 'Two ticket pools hold 60 between them. Moving five is two separate writes, with no transaction. The power fails after the first write. What do the pools add up to after restart?', options: ['60. Restart undoes the half-finished move.', '55. The first write stuck and the second never ran.'], answer: 1, why: 'With no transaction, each write commits by itself. Recovery sees one finished write and has no idea a second was meant to follow.' },
            hint: 'Leave <b>Wrap the move in a transaction</b> off. Press <b>Next step</b> once, then <b>Pull the plug</b>, then <b>Restart</b>.' },
          { id: 'rollback', text: 'Cut the power in the middle of a transaction and keep all 60', cue: ['Wrap the move in a transaction', 'Next step', 'Pull the plug', 'Restart'],
            predict: { q: 'A move of five tickets runs inside a transaction. Its first write is in the log on disk when the power fails, before COMMIT. What does recovery do with that write?', options: ['Keeps it, because it reached the disk', 'Runs the missing second write to finish the move', 'Throws it away. The move never happened.'], answer: 2, why: 'Recovery keeps only transactions that have a commit record. This one has none, so its logged change is discarded and a retry is safe.' },
            hint: 'Tick <b>Wrap the move in a transaction</b>. Press <b>Next step</b> twice (BEGIN, then the first change), then <b>Pull the plug</b>, then <b>Restart</b>.' },
          { id: 'durable', text: 'Commit a move, cut the power right after, and find it intact', cue: ['Wrap the move in a transaction', 'Next step', 'Pull the plug', 'Restart'],
            predict: { q: 'A transaction moves five tickets and COMMIT returns. An instant later the power fails and everything in memory is gone. After restart, is the move still there?', options: ['Yes. Recovery rebuilds it from the log on disk.', 'No. The new counts only existed in memory.'], answer: 0, why: 'The commit record was flushed to the log before the app heard "done". Recovery replays every transaction that has one.' },
            hint: 'Tick <b>Wrap the move in a transaction</b>. Press <b>Next step</b> four times, until COMMIT has run. Then <b>Pull the plug</b> and <b>Restart</b>.' }
        ],
        check: { q: 'A bug in your code removes 5 tickets from the door pool and adds 50 to the web pool, inside one transaction, and commits. What does the database do?', options: ['Aborts, because the totals no longer match', 'Commits both writes, exactly as asked', 'Commits the first write and rejects the second'], answer: 1, why: 'The database has no idea the two numbers should add up to 60 unless you declare that as a constraint. Atomicity and durability worked perfectly, on wrong data. Keeping the rules true is the application\'s job.' },
        takeaway: 'A transaction makes a group of writes all-or-nothing and crash-proof. Whether those writes are right is still up to you.',
        sim: simAtomic
      },
      {
        id: 'dirty', title: 'Dirty reads and dirty writes',
        body: `<p>Atomicity covers crashes. Isolation covers other transactions. The weakest level worth using is <span class="term">read committed</span>, and it makes two promises. <span class="term">No dirty reads</span>: you never see a write that is not committed. <span class="term">No dirty writes</span>: you never overwrite one.</p>`,
        more: `<p>For dirty writes the database uses a <span class="term">row lock</span>, which a writer holds until it commits or aborts. A second writer to that row waits.</p>
<p>For dirty reads it remembers the old committed value and hands that to readers, so readers never wait.</p>
<p>The cost is small: writers to the same row queue up. That is why read committed is the default in many databases. It still allows several races, which the next stations cover.</p>
<p>Two transactions run side by side. You decide which one takes the next step.</p>`,
        tasks: [
          { id: 'leak', text: 'Make the fan app promise seats that never existed', cue: ['Step T1', 'Step T2', 'Finish both'],
            predict: { q: 'No isolation at all. The box office writes "seats left = 12" and has not committed. The fan app reads the row, and then the box office rolls back to 4. What did the app tell the fan?', options: ['4, the committed value', '12, a number that was never committed', 'Nothing. Its read waited for the box office.'], answer: 1, why: 'With no isolation an unfinished write is visible to everyone at once. The app acted on it before the rollback took it away.' },
            hint: 'Leave isolation on <b>None</b>. Press <b>Step T1</b>, then <b>Step T2</b>, then <b>Finish both</b>.' },
          { id: 'rc', text: 'Run the same order under read committed', cue: ['Read committed', 'Step T1', 'Step T2', 'Finish both'],
            predict: { q: 'Read committed. The committed count of seats left is 4, and the box office has an uncommitted write of 12 on that row. The fan app reads it. What happens?', options: ['It gets 4 at once', 'It waits until the box office commits or rolls back', 'It gets an error and has to retry'], answer: 0, why: 'The database keeps the last committed value beside the unfinished write and gives that to readers. Readers never wait for writers.' },
            hint: 'Pick <b>Read committed</b>. Press <b>Step T1</b>, then <b>Step T2</b>, then <b>Finish both</b>.' },
          { id: 'dwrite', text: 'Make the checkout price and the listed price disagree', cue: ['Dirty write', 'Step T1', 'Step T2', 'Finish both'],
            predict: { q: 'No isolation. A ticket price is stored twice: checkout and show page. One transaction sets both to $20 while another sets both to $25, and their writes interleave. What can the two rows end up as?', options: ['Always a matching pair. The last committer wins both.', 'A mixed pair: one row from each transaction', 'Both stay at the old price'], answer: 1, why: 'With no row locks every write lands the moment it runs. Each row keeps its own last writer, and those can be different transactions.' },
            hint: 'Pick scenario <b>Dirty write</b> and isolation <b>None</b>. Press <b>Step T1</b>, <b>Step T2</b>, <b>Step T2</b>, <b>Step T1</b>, then <b>Finish both</b>.' },
          { id: 'wait', text: 'Under read committed, make T2 queue behind T1\'s row lock', cue: ['Dirty write', 'Read committed', 'Step T1', 'Step T2', 'Finish both'],
            predict: { q: 'Read committed. T1 has written a new checkout price and has not committed. T2 now tries to write the same row. What happens to T2?', options: ['It overwrites T1\'s value straight away', 'It is aborted with an error', 'It waits until T1 ends, then writes'], answer: 2, why: 'A writer holds its row lock until it commits or rolls back. T2 queues behind it, so one transaction\'s pair of writes wins as a whole.' },
            hint: 'Pick scenario <b>Dirty write</b> and isolation <b>Read committed</b>. Press <b>Step T1</b>, then <b>Step T2</b>, which gets stuck. Then <b>Finish both</b>.' }
        ],
        takeaway: 'Read committed hides unfinished work. You never read it and you never overwrite it. That is all it promises.',
        sim: simDirty
      },
      {
        id: 'snapshot', title: 'One frozen moment',
        body: `<p>Under read committed each query sees the newest committed data, so a task that runs several queries sees several moments. Mixing them up is <span class="term">read skew</span>. <span class="term">Snapshot isolation</span> gives each transaction one frozen moment to read from: the instant it started.</p>`,
        more: `<p>Read skew in one line: an audit reads pool A, a promoter commits a move of five tickets from A to D, the audit reads D. Every value it read was committed, and the combination never existed.</p>
<p>To freeze a moment the database keeps several versions of a row, each tagged with the transaction that wrote it. A reader takes the newest version committed before its snapshot and ignores anything later. Readers never block writers, and writers never block readers.</p>
<p>The cost is storage and cleanup. An old version has to stay until no open snapshot can need it, so one long-running transaction holds back cleanup for every table it might read.</p>
<p>In the scene each column is a ticket pool and height is time. A new block is a new version of that pool.</p>`,
        tasks: [
          { id: 'skew', text: 'Read committed: get a wrong audit total out of committed data', cue: ['Audit: read next pool', 'Move 5: A → D'],
            predict: { q: 'Four pools hold 40 unsold tickets. Under read committed an audit reads pool A. A promoter then commits a move of 5 tickets from A to D. The audit reads B, C and D. What total does it get?', options: ['40. Every value it read was committed.', '45. The five moved tickets are counted twice.', '35. The five moved tickets are missed.'], answer: 1, why: 'It read A before the move and D after it. Each read was correct for its own moment, and the moments differ.' },
            hint: 'Press <b>Audit: read next pool</b> once, then <b>Move 5: A → D</b>, then <b>Audit: read next pool</b> three more times.' },
          { id: 'snap', text: 'Repeat it under snapshot isolation and get 40', cue: ['Snapshot isolation', 'Audit: read next pool', 'Move 5: A → D'],
            predict: { q: 'An audit adds up four ticket pools under snapshot isolation. A move of 5 tickets between two pools commits after its first read. What happens to the audit?', options: ['It reports the true total, 40, without waiting', 'It counts the moved tickets twice', 'It is aborted because the data changed under it'], answer: 0, why: 'The audit skips every version committed after its snapshot, so all four reads come from one moment. Nobody waited and nobody was aborted.' },
            hint: 'Pick <b>Snapshot isolation</b>. Press <b>Audit: read next pool</b> once, then <b>Move 5: A → D</b>, then <b>Audit: read next pool</b> three more times.' },
          { id: 'pile', text: 'Hold a snapshot open while three moves commit', cue: ['Snapshot isolation', 'Audit: read next pool', 'Move 5: A → D', 'Move 5: D → A'],
            predict: { q: 'A snapshot audit is still open. Three moves commit meanwhile, and each one rewrites the same two pools. How many old row versions pile up?', options: ['0. A committed write replaces the old value.', '2. One old value for each pool.', '6. Each move leaves two behind.'], answer: 2, why: 'Cleanup cannot go past the oldest open snapshot. Every version written since then stays until the audit ends.' },
            hint: 'Pick <b>Snapshot isolation</b> and press <b>Audit: read next pool</b> once. Then press <b>Move 5: A → D</b>, <b>Move 5: D → A</b> and <b>Move 5: A → D</b>.' }
        ],
        check: { q: 'A promoter report runs for two hours under snapshot isolation while the orders table takes 1,000 updates a second. What is the main cost?', options: ['Writers are blocked for two hours', 'Old row versions pile up for two hours, because the report might still read them', 'The report sees a mix of old and new rows'], answer: 1, why: 'Nobody blocks and the report stays consistent. The price is that every version the snapshot could still need must be kept, and cleanup waits until the report ends.' },
        takeaway: 'A snapshot is one consistent moment, paid for with old row versions that must be kept until their last reader is gone.',
        sim: simSnapshot
      },
      {
        id: 'lost', title: 'The update that vanished',
        body: `<p>A <span class="term">read-modify-write cycle</span> reads a value, computes a new one in application code and writes it back. Run two on the same row and both can read the old value. The later write replaces the earlier one with no error: a <span class="term">lost update</span>.</p>`,
        more: `<p>Read committed allows it. Four ways to stop it:</p>
<div class="vs"><div><h4>Atomic operation</h4><ul><li class="good"><code>SET n = n + 5</code>. The database reads and writes in one locked step.</li><li class="bad">Only fits changes one statement can express.</li></ul></div>
<div><h4>Explicit lock</h4><ul><li class="good"><code>SELECT ... FOR UPDATE</code> locks the row as you read it. Any logic can follow.</li><li class="bad">Forget it in one code path and the bug is back.</li></ul></div>
<div><h4>Compare-and-set</h4><ul><li class="good">Write only if the value is still what you read. No lock while you think.</li><li class="bad">On a miss you loop and retry.</li></ul></div>
<div><h4>Automatic detection</h4><ul><li class="good">Under snapshot isolation, many databases abort a writer whose row changed since its snapshot.</li><li class="bad">Some do not, so check yours. You still need retry code.</li></ul></div></div>
<p>Two checkout servers add sales to one show's count. It starts at 40, and 8 more tickets sell.</p>`,
        tasks: [
          { id: 'lose', text: 'Lose a sale: let both checkouts read before either writes', cue: ['Step T1', 'Step T2', 'Finish both'],
            predict: { q: 'A show has 40 tickets sold. Checkout A reads 40 to add 5. Checkout B reads 40 to add 3. A writes and commits, then B does, under read committed. What is the result?', options: ['48. Both commits succeeded, so both count.', '43, and checkout A is told its sale failed', '43, and both checkouts are told OK'], answer: 2, why: 'B computed 43 from a value A had already replaced. Each write was legal by itself, so nobody got an error.' },
            hint: 'Leave it on <b>No fix</b>. Press <b>Step T1</b>, then <b>Step T2</b>, then <b>Finish both</b>.' },
          { id: 'atomic', text: 'Let the database do the adding, in any order you like', cue: ['Atomic', 'Step T1', 'Step T2', 'Finish both'],
            predict: { q: 'Each checkout now runs a single statement: sold = sold + n. Two of them overlap as badly as you can arrange. Can a sale still be lost?', options: ['Yes, if both start before either commits', 'No. The second waits, then adds to the new value.'], answer: 1, why: 'The statement locks the row, reads and writes in one step. The second one waits for the first to commit, so it never works from a stale value.' },
            hint: 'Pick <b>Atomic</b>. Press <b>Step T1</b>, then <b>Step T2</b>, then <b>Finish both</b>.' },
          { id: 'block', text: 'Lock the row while reading, and watch T2 wait', cue: ['FOR UPDATE', 'Step T1', 'Step T2', 'Finish both'],
            predict: { q: 'Both checkouts read the sold count with SELECT ... FOR UPDATE. Checkout A has read 40 and has not committed. Checkout B now runs its read. What does B get?', options: ['Nothing yet. It waits, then reads A\'s new total.', '40 as well. Reads never wait.', 'An error, and it must start over'], answer: 0, why: 'FOR UPDATE takes the row lock at read time and holds it until commit. B queues, so it reads 45 and writes 48.' },
            hint: 'Pick <b>FOR UPDATE</b>. Press <b>Step T1</b>, then <b>Step T2</b>, which gets stuck. Then <b>Finish both</b>.' },
          { id: 'retry', text: 'Compare-and-set: have one write rejected and retried', cue: ['Compare-and-set', 'Step T1', 'Step T2', 'Finish both'],
            predict: { q: 'Compare-and-set: each checkout writes only if the sold count is still what it read. Both read 40. A writes 45 and commits. What happens to B\'s write?', options: ['It waits for A, then writes 43', 'It changes zero rows. B reads again and retries.', 'The database redoes B\'s sum and writes 48'], answer: 1, why: 'The row no longer holds 40, so B\'s condition fails and nothing is written. B\'s own code has to loop: read 45, write 48.' },
            hint: 'Pick <b>Compare-and-set</b> (or <b>Detect</b>). Press <b>Step T1</b>, then <b>Step T2</b>, then <b>Finish both</b>.' }
        ],
        check: { q: 'A show\'s sold count is 10. Two requests each run "read sold, then write sold + 1" under read committed with no other protection. Which final values are possible?', options: ['Only 12', '11 or 12', '10, 11 or 12'], answer: 1, why: 'If one finishes before the other reads, you get 12. If both read 10 before either writes, both write 11 and one sale is lost. 10 is impossible, because at least one write of 11 always lands.' },
        takeaway: 'Read, compute, write back is a race. Let the database do the arithmetic, lock the row first, or check before you write.',
        sim: simLost
      },
      {
        id: 'skew', title: 'Two right decisions, one wrong result',
        body: `<p>Two fans were sold seat 14C. Each checkout confirmed the seat was free, then inserted its own order. This is <span class="term">write skew</span>: a transaction reads some rows, decides, then writes a different row. No row is written twice, so nothing looks like a conflict.</p>`,
        more: `<p>A second case: one entry gate must stay open. Mira and Tomas each count two open gates and each close their own. Snapshot isolation does not help, because each snapshot truthfully shows two.</p>
<p>For the gates you can lock the rows the decision rests on with <code>FOR UPDATE</code>. That fails when the decision rests on rows that are absent: no order for 14C exists yet, so there is nothing to lock. A write that changes the result of another transaction's search is a <span class="term">phantom</span>.</p>
<p>The cost of the lock fix is vigilance. You have to find every such check yourself. A unique constraint on show and seat would stop this exact double sale, but most rules have no constraint to lean on. The general cure is serializable isolation, at the next station.</p>`,
        tasks: [
          { id: 'skew', text: 'Close both gates under snapshot isolation', cue: ['Step T1', 'Step T2', 'Finish both'],
            predict: { q: 'Rule: one entry gate must stay open. Two are open. Under snapshot isolation Mira and Tomas each count the open gates, then each closes their own. What does the database do?', options: ['Aborts one of them for a write conflict', 'Commits both. No gate is left open.', 'Makes Tomas wait, so he counts only one'], answer: 1, why: 'They wrote different rows, so there is no write conflict to detect. Each snapshot truthfully showed two open gates.' },
            hint: 'Leave it on <b>Two gates</b> and <b>Snapshot</b>. Press <b>Step T1</b>, then <b>Step T2</b>, then <b>Finish both</b>.' },
          { id: 'lockfix', text: 'Save the gate rule by locking the rows you counted', cue: ['Row locks', 'Step T1', 'Step T2', 'Finish both'],
            predict: { q: 'Mira and Tomas now count the open gates with FOR UPDATE, which locks every row the count read. Mira counts first. What happens when Tomas counts?', options: ['He waits, then counts one open gate and leaves his open', 'He is aborted with an error', 'He counts two and closes his gate'], answer: 0, why: 'Mira holds locks on both gate rows until she commits. Tomas reads after that, sees one open gate and stops himself.' },
            hint: 'Pick <b>Row locks</b>. Press <b>Step T1</b>, then <b>Step T2</b>, which gets stuck. Then <b>Finish both</b>.' },
          { id: 'phantom', text: 'Sell seat 14C twice, even with row locks', cue: ['Seat 14C', 'Row locks', 'Step T1', 'Step T2', 'Finish both'],
            predict: { q: 'Seat 14C has no order yet. Ana and Ben each run "count orders for 14C FOR UPDATE", get zero, and insert an order. What do the row locks do?', options: ['Ben waits, then sees Ana\'s order', 'One of the two is aborted', 'Nothing. No row matched, so nothing was locked.'], answer: 2, why: 'FOR UPDATE locks the rows a query returns. This query returned none, so both inserts went ahead: a phantom.' },
            hint: 'Pick scenario <b>Seat 14C</b> and <b>Row locks</b>. Press <b>Step T1</b>, then <b>Step T2</b>, then <b>Finish both</b>.' },
          { id: 'serial', text: 'Sell seat 14C once, with serializable isolation', cue: ['Seat 14C', 'Serializable', 'Step T1', 'Step T2', 'Finish both'],
            predict: { q: 'Serializable isolation. Ana and Ben each count zero orders for seat 14C and each insert one. Ana commits first. What happens when Ben asks to commit?', options: ['He commits too. They inserted different rows.', 'He is aborted. On retry he finds the seat taken.'], answer: 1, why: 'The database tracked what Ben read. Ana\'s insert changed the answer to his count, so his commit is refused and he runs again.' },
            hint: 'Pick scenario <b>Seat 14C</b> and <b>Serializable</b>. Press <b>Step T1</b>, then <b>Step T2</b>, then <b>Finish both</b>.' }
        ],
        takeaway: 'When a decision reads one set of rows and writes another, there is no write conflict for the database to notice. Lock what you read, or go serializable.',
        sim: simSkew
      },
      {
        id: 'serial', title: 'Three roads to serializable',
        body: `<p><span class="term">Serializable</span> isolation is the strongest level. Transactions may overlap in time, but the outcome must equal some order in which they ran one after another. Every race in this chapter becomes impossible. There are three ways to build it, and each sends a different bill.</p>`,
        more: `<div class="vs"><div><h4>Serial execution</h4><ul><li class="good">One transaction at a time on one thread. No locks, no aborts.</li><li class="bad">One CPU core of throughput. One slow transaction stalls everyone.</li></ul></div>
<div><h4>Two-phase locking</h4><ul><li class="good">Readers take shared locks and writers exclusive ones. Locks pile up as a transaction runs and are all released at commit: two phases.</li><li class="bad">Readers and writers block each other. Two transactions can each wait on the other, a <span class="term">deadlock</span>, and one must be aborted.</li></ul></div>
<div><h4>Optimistic</h4><ul><li class="good">Serializable snapshot isolation: everyone runs on a snapshot and nobody waits.</li><li class="bad">At commit the database checks whether anything you read has changed. If so, your work is thrown away and redone.</li></ul></div></div>
<p>Four checkout clients run the same workload: read one row, write another. Fewer rows means more collisions.</p>`,
        tasks: [
          { id: 'deadlock', text: 'Two-phase locking on 4 rows: wait for a deadlock', cue: ['Two-phase locking', 'Contention'],
            predict: { q: 'Two-phase locking. T1 holds a lock on row 0 and wants row 1. T2 holds row 1 and wants row 0. What does the database do?', options: ['Nothing. Both wait until someone gives up.', 'Aborts both and runs them one at a time', 'Aborts one of them so the other can finish'], answer: 2, why: 'Neither can ever move, so waiting is pointless. The database finds the cycle and aborts one transaction, which starts over.' },
            hint: 'Pick <b>Two-phase locking</b> and drag <b>Contention</b> to 4 rows. Watch the log for the red line that says who was aborted.' },
          { id: 'abort10', text: 'Optimistic on 2 rows: let 10 commit checks fail', cue: ['Optimistic', 'Contention'],
            predict: { q: 'Optimistic serializable isolation. T5 reads row 0. Before T5 finishes, T6 commits a write to row 0. When does T5 find out its work is wasted?', options: ['At once. Its next step fails.', 'At its own commit, after doing all its work', 'Never. It commits on stale data.'], answer: 1, why: 'Nobody waits and nobody is interrupted. The check runs at commit, so a doomed transaction does all its work before it is thrown away.' },
            hint: 'Pick <b>Optimistic</b> and drag <b>Contention</b> all the way to 2 rows. Wait until <b>Aborted and retried</b> reaches 10.' },
          { id: 'low', text: 'On 48 rows, let locking or optimistic commit 40 transactions', cue: ['Contention', 'Two-phase locking', 'Optimistic'],
            predict: { q: 'Four clients share 48 rows, so two transactions rarely touch the same row. Serial execution commits 33 per 100 ticks. Roughly what do locking and optimistic reach?', options: ['About 125. The four clients really run side by side.', 'About 33. Safety costs the same everywhere.', 'About 60. Half the work is still wasted.'], answer: 0, why: 'With few collisions there is almost no waiting and almost no redone work, so four clients get close to four times the serial rate.' },
            hint: 'Drag <b>Contention</b> to 48 rows and pick <b>Two-phase locking</b> or <b>Optimistic</b>. Wait about ten seconds for <b>Committed</b> to reach 40.' },
          { id: 'flat', text: 'Serial: commit 5 transactions on 48 rows, then 5 on 2 rows', cue: ['Serial', 'Contention'],
            predict: { q: 'Serial execution runs one transaction at a time. You squeeze the same four clients from 48 rows down to 2. What happens to its commits per 100 ticks?', options: ['It drops, as it does for the other two', 'It stays the same', 'It rises, because the hot rows are cached'], answer: 1, why: 'One transaction runs at a time, so nothing can collide and contention does not matter. The price is a low ceiling: one core, always.' },
            hint: 'Pick <b>Serial</b>. Drag <b>Contention</b> to 48 rows and wait for 5 commits. Then drag it to 2 rows and wait for 5 more.' }
        ],
        check: { q: 'The Lanterns on-sale makes every transaction touch the same few rows. The database uses optimistic serializable isolation. What happens to throughput, and why?', options: ['It holds steady, because nobody waits for locks', 'It drops, because most transactions fail their commit check and are run again', 'It drops, because readers queue behind writers'], answer: 1, why: 'Optimistic control never blocks, so its cost shows up as discarded work. Under heavy contention the database runs many transactions several times to commit each one once.' },
        takeaway: 'Serial pays in parallelism, locking pays in waiting, optimistic pays in redone work. Contention decides which bill is smallest.',
        sim: simSerial
      },
      {
        id: 'boss', kind: 'challenge', title: 'Race detective',
        body: `<p>Three bug reports from Stagelark support. Each ran under read committed with no extra protection.</p>
<p><b>Reproduce it.</b> Step T1 and T2 until the rule breaks. <b>Then fix it.</b> Choose the cheapest isolation level and code change that closes every interleaving.</p>`,
        more: `<p>If you cannot make a bug happen, you do not understand it yet. That is why reproducing comes first.</p>
<p>Each tool has a price, shown next to it. The price stands for what the tool costs everything else: waiting, retries, old versions kept, code to maintain.</p>
<ul><li>The cheapest pair that closes every order earns three stars.</li><li>Heavier fixes that work earn fewer.</li><li>A fix that leaves one bad order open scores nothing.</li></ul>
<p>Each case needs a different answer.</p>`,
        levels: [{ id: 'pallets', title: 'Fans who vanish' }, { id: 'report', title: 'The report that is off by 50' }, { id: 'door', title: 'Two bands, one stage' }],
        sim: simBoss
      }
    ]
  });
})();
