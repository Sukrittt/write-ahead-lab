/* Chapter 4: Formats that survive change. Encoding, schemas, and keeping old and new code talking. */
(function () {
  'use strict';
  const D = Lab.draw;

  /* ---------- shared helpers ---------- */
  const hex = b => (b < 16 ? '0' : '') + b.toString(16).toUpperCase();
  const ascii = s => Array.from(String(s), c => c.charCodeAt(0) & 127);
  const has = (list, x) => list.indexOf(x) >= 0;
  const inBox = (b, x, y) => x >= b.x && x <= b.x + b.w && y >= b.y && y <= b.y + b.h;
  /* base-128 varint, lowest 7 bits first: the integer encoding tagged binary formats use */
  function varint(v) { let n = BigInt(v); const out = []; do { const b = Number(n & 127n); n >>= 7n; out.push(n > 0n ? b | 128 : b); } while (n > 0n); return out; }
  /* shorten a string until it fits maxW in the canvas font of that size */
  function fit(ctx, s, maxW, size, o) { ctx.font = D.font(size || 12, o); s = String(s); if (ctx.measureText(s).width <= maxW) return s; while (s.length > 1 && ctx.measureText(s + '…').width > maxW) s = s.slice(0, -1); return s + '…'; }
  function tint(ctx, color, alpha, x, y, w, h) { ctx.save(); ctx.globalAlpha *= alpha; D.rrect(ctx, x, y, w, h, 3); ctx.fillStyle = color; ctx.fill(); ctx.restore(); }
  /* a wrapped strip of byte cells: [{s, color, on, soft, dim}]. Returns the y below it; fills `cells` for hit testing. */
  function strip(ctx, th, bytes, y, w, cells) {
    const cw = 20, ch = 24, cols = Math.max(6, Math.floor((w - 28) / cw)), x0 = Math.round((w - cols * cw) / 2);
    bytes.forEach((B, k) => {
      const x = x0 + (k % cols) * cw, yy = y + Math.floor(k / cols) * (ch + 4), col = th[B.color] || th.muted;
      ctx.globalAlpha = B.dim ? 0.3 : 1;
      D.rrect(ctx, x + 1, yy, cw - 2, ch, 3); ctx.fillStyle = th.panel; ctx.fill();
      if (B.on) tint(ctx, col, B.soft ? 0.16 : 0.4, x + 1, yy, cw - 2, ch);
      ctx.fillStyle = col; ctx.fillRect(x + 2, yy + ch - 3, cw - 4, 3);
      D.text(ctx, B.s, x + cw / 2, yy + ch / 2 - 1, { size: 10.5 });
      ctx.globalAlpha = 1;
      if (cells) cells.push({ x, y: yy, w: cw, h: ch, k });
    });
    return y + Math.ceil(bytes.length / cols) * (ch + 4);
  }

  /* ---------- station 1: one record, two encodings (2D) ---------- */
  function simBytes(stage, lab) {
    const NAMES = ['Mira', 'Mirabel', 'Mirabel Okonkwo'], BIG = '9007199254740993', COL = ['accent', 'accent2', 'hot', 'ok'];
    const st = { mode: 'text', sel: -1, name: 0, seats: 3, big: false, seenText: false, seenBin: false };
    const hit = { cards: [], cells: [] };
    let enc = null;
    const fields = () => [
      { name: 'id', type: 'int', v: st.big ? BIG : '7421', show: st.big ? '2^53 + 1' : '7421' },
      { name: 'fan', type: 'str', v: NAMES[st.name], show: NAMES[st.name] },
      { name: 'seats', type: 'int', v: String(st.seats), show: String(st.seats) },
      { name: 'paid', type: 'bool', v: 'true', show: 'true' }
    ];
    function encText(fs) {
      const out = [], put = (s, f, role) => ascii(s).forEach(b => out.push({ b, f, role }));
      put('{', -1, 'punct');
      fs.forEach((f, i) => { put('"' + f.name + '"', i, 'name'); put(':', i, 'punct'); put(f.type === 'str' ? '"' + f.v + '"' : f.v, i, 'value'); if (i < fs.length - 1) put(',', i, 'punct'); });
      put('}', -1, 'punct');
      return out;
    }
    function encBin(fs) {
      const out = [];
      fs.forEach((f, i) => {
        const str = f.type === 'str', body = str ? ascii(f.v) : varint(f.type === 'bool' ? (f.v === 'true' ? 1 : 0) : f.v);
        out.push({ b: ((i + 1) << 3) | (str ? 2 : 0), f: i, role: 'tag' });
        if (str) varint(body.length).forEach(b => out.push({ b, f: i, role: 'len' }));
        body.forEach(b => out.push({ b, f: i, role: 'value' }));
      });
      return out;
    }
    function decodeBin(b) {
      const out = {}; let p = 0;
      const rv = () => { let n = 0n, s = 0n; while (p < b.length) { const x = b[p++]; n |= BigInt(x & 127) << s; s += 7n; if (!(x & 128)) break; } return n; };
      while (p < b.length) { const key = Number(rv()), num = key >> 3; if ((key & 7) === 2) { const len = Number(rv()); out[num] = String.fromCharCode.apply(null, b.slice(p, p + len)); p += len; } else out[num] = rv().toString(); }
      return out;
    }
    const count = (list, f, roles) => list.filter(B => B.f === f && has(roles, B.role)).length;
    function describe() {
      const i = st.sel;
      if (i < 0) return st.mode === 'text' ? 'Tap a field or a byte. Every character is one byte, and the field names are spelled out inside the record.' : 'Tap a field or a byte. Each field starts with one tag byte that holds its number and wire type. No names are sent.';
      const f = fields()[i];
      if (st.mode === 'text') return f.name + ': ' + count(enc.text, i, ['name', 'punct']) + ' bytes of name and punctuation, ' + count(enc.text, i, ['value']) + ' bytes of value.';
      const len = count(enc.bin, i, ['len']), val = count(enc.bin, i, ['value']);
      return f.name + ': 1 tag byte (field ' + (i + 1) + ', ' + (len ? 'length-prefixed' : 'varint') + ')' + (len ? ', 1 length byte' : '') + ', ' + val + ' value byte' + (val === 1 ? '' : 's') + '.' + (f.type === 'int' ? ' A varint carries 7 bits per byte, so small numbers stay small.' : '');
    }
    function refresh() {
      const fs = fields(); enc = { text: encText(fs), bin: encBin(fs) };
      const over = enc.text.filter(B => B.role !== 'value').length;
      tText.set(enc.text.length + ' bytes'); tBin.set(enc.bin.length + ' bytes', 'ok'); tOver.set(over + ' of ' + enc.text.length, 'warn');
      if (st.sel >= 0) { if (st.mode === 'text') st.seenText = true; else st.seenBin = true; if (st.seenText && st.seenBin) lab.done('both'); }
      if (st.mode === 'bin' && st.seats > 127) lab.done('varint');
    }
    function decode() {
      const fs = fields();
      if (st.mode === 'text') {
        let o;
        try { o = JSON.parse(String.fromCharCode.apply(null, enc.text.map(B => B.b))); } catch (e) { log.add('The text did not parse.', 'bad'); return; }
        const same = String(o.id) === fs[0].v;
        log.add('Text parsed, numbers kept as 64-bit floats: id = ' + o.id + ', fan = "' + o.fan + '", seats = ' + o.seats + ', paid = ' + o.paid + '.', same ? 'ok' : 'ink');
        if (!same) { log.add('The writer sent id ' + fs[0].v + '. A float cannot hold that exactly, so the parser returned ' + o.id + '. No error was raised.', 'bad'); lab.done('precise'); }
      } else {
        const o = decodeBin(enc.bin.map(B => B.b));
        log.add('Binary decoded with the schema: id = ' + o[1] + ' (64-bit integer, exact), fan = "' + o[2] + '", seats = ' + o[3] + ', paid = ' + (o[4] === '1') + '.', 'ok');
        log.add('Without the schema the same bytes only say: field 1 is a number, field 2 is ' + o[2].length + ' bytes long, fields 3 and 4 are numbers.', 'ink');
      }
    }
    lab.canvas({
      height: w => (w < 440 ? 348 : 248),
      draw(ctx, w) {
        if (!enc) return;
        const th = lab.theme(), fs = fields(), pad = 14, list = st.mode === 'text' ? enc.text : enc.bin, gap = 6, cw = (w - pad * 2 - gap * 3) / 4;
        hit.cards = []; hit.cells = [];
        D.text(ctx, 'in memory: one order with four fields', pad, 17, { align: 'left', size: 11, color: 'muted' });
        fs.forEach((f, i) => {
          const x = pad + i * (cw + gap), on = st.sel === i;
          D.box(ctx, x, 30, cw, 46, { fill: on ? 'panel2' : 'panel', stroke: COL[i], width: on ? 3 : 1.5 });
          D.text(ctx, f.name, x + cw / 2, 45, { size: 11, color: 'muted' });
          D.text(ctx, fit(ctx, f.show, cw - 10, 12, { weight: 600 }), x + cw / 2, 62, { size: 12, weight: 600 });
          hit.cards.push({ x, y: 30, w: cw, h: 46, i });
        });
        D.text(ctx, (st.mode === 'text' ? 'encoded as text: ' : 'encoded as tagged binary: ') + list.length + ' bytes', pad, 98, { align: 'left', size: 11, color: 'muted' });
        const cells = list.map(B => ({ s: st.mode === 'text' ? String.fromCharCode(B.b) : hex(B.b), color: B.f < 0 ? 'muted' : COL[B.f], on: st.sel >= 0 && B.f === st.sel, soft: B.role !== 'value' }));
        const yEnd = strip(ctx, th, cells, 110, w, hit.cells);
        D.wrap(ctx, describe(), pad, yEnd + 6, w - pad * 2, 15, { size: 11, mono: false, color: st.sel >= 0 ? 'ink' : 'muted' });
      },
      onClick(x, y) {
        if (!enc) return;
        const card = hit.cards.find(c => inBox(c, x, y)), cell = hit.cells.find(c => inBox(c, x, y)), list = st.mode === 'text' ? enc.text : enc.bin;
        const f = card ? card.i : cell && list[cell.k] ? list[cell.k].f : null;
        if (f == null) return;
        st.sel = f === st.sel ? -1 : f; refresh();
      }
    });
    const bar = lab.controls();
    bar.choice('', [{ value: 'text', label: 'Text' }, { value: 'bin', label: 'Tagged binary' }], 'text', v => { st.mode = v; refresh(); });
    bar.button('Decode it back', decode, 'primary');
    const bar2 = lab.controls();
    bar2.button('Longer fan name', () => { st.name = (st.name + 1) % NAMES.length; refresh(); });
    bar2.slider('seats', { min: 1, max: 300, step: 1, value: 3 }, v => { st.seats = v; refresh(); });
    bar2.toggle('Huge id: 2^53 + 1', false, v => { st.big = v; refresh(); });
    const tiles = lab.tiles(), tText = tiles.tile('As text'), tBin = tiles.tile('As tagged binary'), tOver = tiles.tile('Text bytes that are not values');
    const log = lab.log({ max: 12 });
    refresh();
  }

  /* ---------- station 2: field tags and an old reader (2D) ---------- */
  function simTags(stage, lab) {
    const TCOL = { 1: 'accent', 2: 'accent2', 3: 'hot', 4: 'ok', 5: 'warn' };
    const READER = [{ tag: 1, key: 'id', name: 'id' }, { tag: 2, key: 'fan', name: 'fan' }, { tag: 3, key: 'seats', name: 'seats', def: '1' }, { tag: 4, key: 'paid', name: 'paid', def: 'false' }];
    const st = { renamed: false, email: false, seats: 'keep' };
    let wire = [], bytes = [], got = {}, state = [], cur = -1, run = 0, msg = '';
    const btn = {};
    function writer() {
      const fs = [{ tag: 1, key: 'id', name: 'id', type: 'int', v: 7421 }, { tag: 2, key: 'fan', name: st.renamed ? 'fanName' : 'fan', type: 'string', v: 'Mira' }];
      if (st.seats === 'keep') fs.push({ tag: 3, key: 'seats', name: 'seats', type: 'int', v: 3 });
      if (st.seats === 'reused') fs.push({ tag: 3, key: 'discount', name: 'discount', type: 'int', v: 15 });
      fs.push({ tag: 4, key: 'paid', name: 'paid', type: 'bool', v: 1 });
      if (st.email) fs.push({ tag: 5, key: 'email', name: 'email', type: 'string', v: 'mira@fan.example' });
      return fs;
    }
    const show = f => (f.type === 'string' ? '"' + f.v + '"' : f.type === 'bool' ? String(!!f.v) : String(f.v));
    function build() {
      run++; cur = -1; got = {}; msg = 'Press "Send to the old reader". Its schema is the original one on the right.';
      wire = writer(); bytes = []; state = wire.map(() => '');
      wire.forEach((f, i) => {
        const str = f.type === 'string', body = str ? ascii(f.v) : varint(f.v);
        bytes.push({ b: (f.tag << 3) | (str ? 2 : 0), i, soft: true });
        if (str) bytes.push({ b: body.length, i, soft: true });
        body.forEach(b => bytes.push({ b, i }));
        f.len = body.length;
      });
      tSize.set(bytes.length + ' bytes'); tGot.set('not sent yet');
      btn.rename.classList.toggle('on', st.renamed); btn.email.classList.toggle('on', st.email);
      btn.gone.classList.toggle('on', st.seats === 'gone'); btn.reuse.classList.toggle('on', st.seats === 'reused');
    }
    function send() {
      const my = ++run; cur = -1; got = {}; state = wire.map(() => ''); tGot.set('reading…', 'accent');
      msg = 'The old reader starts at the first byte.';
      wire.forEach((f, i) => lab.after(0.6 * (i + 1), () => {
        if (my !== run) return;
        cur = i; const r = READER.find(x => x.tag === f.tag);
        if (!r) {
          state[i] = 'skip';
          msg = 'Tag ' + f.tag + ' is not in the old schema. The wire type says ' + (f.type === 'string' ? 'length-prefixed, and the next byte gives ' + f.len + ' bytes' : 'varint') + '. The reader skips exactly that much and carries on.';
          log.add(msg, 'warn');
        } else if (r.key === f.key) {
          state[i] = 'ok'; got[r.tag] = { s: show(f), tone: 'ok' };
          msg = 'Tag ' + f.tag + ' is ' + r.name + ' in the old schema. Value ' + show(f) + '.' + (f.name !== r.name ? ' The writer now calls it ' + f.name + ', but names are not in the bytes.' : '');
          log.add(msg, f.name !== r.name ? 'ok' : '');
        } else {
          state[i] = 'wrong'; got[r.tag] = { s: show(f), tone: 'bad' };
          msg = 'Tag ' + f.tag + ' is ' + r.name + ' in the old schema, so the reader stores ' + show(f) + ' as ' + r.name + '. The writer meant a ' + f.v + ' percent ' + f.name + '. No error.';
          log.add(msg, 'bad');
        }
      }));
      lab.after(0.6 * (wire.length + 1), () => {
        if (my !== run) return;
        cur = -1; const filled = READER.filter(r => !got[r.tag]), wrong = state.some(s => s === 'wrong'), skipped = state.filter(s => s === 'skip').length;
        filled.forEach(r => { got[r.tag] = { s: r.def + ' (default)', tone: 'accent' }; log.add('No tag ' + r.tag + ' arrived. ' + r.name + ' is optional, so the old reader uses its default, ' + r.def + '.', 'accent'); });
        msg = wrong ? 'Decoding finished without an error, and one value is wrong.' : 'Decoding finished. Every value the old reader knows about is right' + (skipped ? ', and it skipped what it did not know.' : filled.length ? ', with a default where a field was missing.' : '.');
        tGot.set(wrong ? 'wrong data, no error' : skipped ? 'correct, ' + skipped + ' skipped' : filled.length ? 'correct, 1 default' : 'all correct', wrong ? 'bad' : 'ok');
        if (st.renamed && got[2] && got[2].tone === 'ok') lab.done('rename');
        if (st.email && skipped) lab.done('skip');
        if (st.seats === 'gone') lab.done('gone');
        if (wrong) lab.done('reuse');
      });
    }
    lab.canvas({
      height: w => (w < 440 ? 404 : 336),
      draw(ctx, w) {
        const th = lab.theme(), pad = 14, gap = 12, cw = (w - pad * 2 - gap) / 2, xr = pad + cw + gap;
        D.text(ctx, 'new code writes', pad, 17, { align: 'left', size: 11, weight: 600 });
        D.text(ctx, 'old code reads', xr, 17, { align: 'left', size: 11, weight: 600 });
        wire.forEach((f, i) => {
          const y = 30 + i * 27;
          D.box(ctx, pad, y, cw, 23, { fill: cur === i ? 'panel2' : 'panel', stroke: cur === i ? 'ink' : 'line', r: 5 });
          D.pill(ctx, String(f.tag), pad + 15, y + 11.5, { bg: TCOL[f.tag], fg: 'bg' });
          D.text(ctx, fit(ctx, f.name + ': ' + f.type, cw - 38, 11), pad + 31, y + 12, { align: 'left', size: 11 });
        });
        READER.forEach((r, i) => {
          const y = 30 + i * 41, g = got[r.tag], active = cur >= 0 && wire[cur] && wire[cur].tag === r.tag;
          D.box(ctx, xr, y, cw, 37, { fill: active ? 'panel2' : 'panel', stroke: g ? g.tone : active ? 'ink' : 'line', r: 5 });
          D.pill(ctx, String(r.tag), xr + 15, y + 12, { bg: TCOL[r.tag], fg: 'bg' });
          D.text(ctx, r.name, xr + 31, y + 12, { align: 'left', size: 11 });
          D.text(ctx, fit(ctx, g ? '= ' + g.s : 'no value yet', cw - 18, 11, { weight: 600 }), xr + 9, y + 27, { align: 'left', size: 11, weight: 600, color: g ? g.tone : 'muted' });
        });
        D.text(ctx, 'on the wire: ' + bytes.length + ' bytes, no names', pad, 212, { align: 'left', size: 11, color: 'muted' });
        const cells = bytes.map(B => ({ s: hex(B.b), color: TCOL[wire[B.i].tag], on: cur === B.i || state[B.i] === 'ok' || state[B.i] === 'wrong', soft: B.soft, dim: state[B.i] === 'skip' && cur !== B.i }));
        const yEnd = strip(ctx, th, cells, 224, w);
        D.wrap(ctx, msg, pad, yEnd + 6, w - pad * 2, 15, { size: 11, mono: false });
      }
    });
    const bar = lab.controls();
    btn.rename = bar.button('Rename fan', () => { st.renamed = !st.renamed; build(); });
    btn.email = bar.button('Add email, tag 5', () => { st.email = !st.email; build(); });
    btn.gone = bar.button('Remove seats', () => { st.seats = st.seats === 'gone' ? 'keep' : 'gone'; build(); });
    btn.reuse = bar.button('Give tag 3 to discount', () => { st.seats = st.seats === 'reused' ? 'keep' : 'reused'; build(); }, 'danger');
    const bar2 = lab.controls();
    bar2.button('Send to the old reader', send, 'primary');
    bar2.button('Reset schema', () => { st.renamed = st.email = false; st.seats = 'keep'; build(); log.clear(); });
    const tiles = lab.tiles(), tSize = tiles.tile('On the wire'), tGot = tiles.tile('Old reader got');
    const log = lab.log({ max: 14 });
    build();
  }

  /* ---------- station 3: the compatibility grid (2D) ---------- */
  const OLD = [{ tag: 1, key: 'id', req: true }, { tag: 2, key: 'fan', req: true }, { tag: 3, key: 'seats' }, { tag: 4, key: 'paid' }];
  const CHANGES = {
    addOpt: { label: 'Add optional', what: 'The new schema adds <code>5 email</code>, optional, with an empty default.', make: s => s.concat([{ tag: 5, key: 'email' }]) },
    addReq: { label: 'Add required', what: 'The new schema adds <code>5 email</code>, required.', make: s => s.concat([{ tag: 5, key: 'email', req: true }]) },
    rmOpt: { label: 'Drop optional', what: 'The new schema removes <code>3 seats</code>, which was optional.', make: s => s.filter(f => f.key !== 'seats') },
    rmReq: { label: 'Drop required', what: 'The new schema removes <code>2 fan</code>, which was required.', make: s => s.filter(f => f.key !== 'fan') },
    rename: { label: 'Rename', what: 'The new schema renames <code>2 fan</code> to <code>2 fanName</code>. The tag stays.', make: s => s.map(f => (f.key === 'fan' ? Object.assign({}, f, { name: 'fanName' }) : f)) },
    reuse: { label: 'Reuse tag', what: 'The new schema removes <code>3 seats</code> and gives tag 3 to a new field, <code>discount</code>.', make: s => s.map(f => (f.key === 'seats' ? { tag: 3, key: 'discount' } : f)) }
  };
  /* Pure: what happens when a reader with schema rs decodes a record written with schema ws (tagged family). */
  function readWith(ws, rs) {
    const nm = f => f.name || f.key, skipped = [], wrong = [], missing = [], filled = [];
    ws.forEach(f => { const r = rs.find(x => x.tag === f.tag); if (!r) skipped.push(f); else if (r.key !== f.key) wrong.push([f, r]); });
    rs.forEach(r => { if (!ws.some(f => f.tag === r.tag)) (r.req ? missing : filled).push(r); });
    if (missing.length) return { ok: false, kind: 'error', why: 'The reader requires ' + nm(missing[0]) + ' (tag ' + missing[0].tag + ') and the record does not have it. Decoding fails.' };
    if (wrong.length) return { ok: false, kind: 'wrong data', why: 'Tag ' + wrong[0][0].tag + ' arrives holding ' + nm(wrong[0][0]) + '. The reader stores it as ' + nm(wrong[0][1]) + '. No error, wrong value.' };
    const bits = [];
    if (skipped.length) bits.push('skips unknown tag ' + skipped[0].tag);
    if (filled.length) bits.push('fills ' + nm(filled[0]) + ' from its default');
    if (ws.some(f => { const r = rs.find(x => x.tag === f.tag); return r && nm(r) !== nm(f); })) bits.push('matches by tag, so the changed name does not matter');
    return { ok: true, kind: 'works', why: bits.length ? 'The reader ' + bits.join(' and ') + '.' : 'Writer and reader share one schema.' };
  }
  function simCompat(stage, lab) {
    const NAMES = ['Old data, old code', 'Old data, new code (backward)', 'New data, old code (forward)', 'New data, new code'], CAP = ['same version', 'backward', 'forward', 'same version'];
    let change = 'addOpt', guess = [0, 0, 0, 0], asked = [0, 0, 0, 0], shown = [null, null, null, null], run = 0;
    const hit = [];
    const results = () => { const nw = CHANGES[change].make(OLD); return [readWith(OLD, OLD), readWith(OLD, nw), readWith(nw, OLD), readWith(nw, nw)]; };
    function reset() {
      run++; guess = [0, 0, 0, 0]; asked = [0, 0, 0, 0]; shown = [null, null, null, null];
      tBack.set('?'); tFwd.set('?'); tYou.set('not run');
      note.set('Old schema: <code>1 id</code> and <code>2 fan</code> required, <code>3 seats</code> and <code>4 paid</code> optional. <b>' + CHANGES[change].what + '</b> Tap cells to mark a guess, then run.');
    }
    function runAll() {
      const my = ++run, res = results(); asked = guess.slice(); shown = [null, null, null, null];
      res.forEach((r, k) => lab.after(0.3 * (k + 1), () => { if (my !== run) return; shown[k] = r; log.add(NAMES[k] + ': ' + r.kind + '. ' + r.why, r.ok ? 'ok' : 'bad'); }));
      lab.after(1.5, () => {
        if (my !== run) return;
        tBack.set(res[1].kind, res[1].ok ? 'ok' : 'bad'); tFwd.set(res[2].kind, res[2].ok ? 'ok' : 'bad');
        const marked = asked.every(v => v > 0), right = asked.filter((v, k) => v === (res[k].ok ? 1 : 2)).length;
        tYou.set(marked ? right + ' of 4 right' : 'not all marked', marked ? (right === 4 ? 'ok' : 'warn') : '');
        if (res.every(r => r.ok)) lab.done('safe');
        if (!res[1].ok && res[2].ok) lab.done('back');
        if (res[1].ok && !res[2].ok) lab.done('fwd');
        if (marked && right === 4 && res.some(r => !r.ok)) lab.done('predict');
      });
    }
    lab.canvas({
      height: 316,
      draw(ctx, w, h) {
        const pad = 12, gut = w < 440 ? 58 : 100, top = 44, gap = 8, cw = (w - pad * 2 - gut - gap) / 2, chh = (h - top - gap - pad) / 2;
        hit.length = 0;
        for (let k = 0; k < 4; k++) {
          const c = k % 2, r = k >> 1, x = pad + gut + c * (cw + gap), y = top + r * (chh + gap), res = shown[k], g = res ? asked[k] : guess[k];
          if (r === 0) { D.text(ctx, 'reader:', x + cw / 2, 14, { size: 10.5, color: 'muted' }); D.text(ctx, c ? 'new code' : 'old code', x + cw / 2, 30, { size: 11, weight: 600 }); }
          if (c === 0) { D.text(ctx, 'writer:', pad, y + chh / 2 - 9, { align: 'left', size: 10.5, color: 'muted' }); D.text(ctx, r ? 'new code' : 'old code', pad, y + chh / 2 + 8, { align: 'left', size: 11, weight: 600 }); }
          D.box(ctx, x, y, cw, chh, { stroke: res ? (res.ok ? 'ok' : 'bad') : 'line', width: res ? 2 : 1.5 });
          D.text(ctx, CAP[k], x + cw / 2, y + 16, { size: 10.5, color: k === 1 || k === 2 ? 'accent' : 'muted' });
          D.text(ctx, res ? (res.ok ? '✓' : '✕') : '?', x + cw / 2, y + chh / 2 - 8, { size: 24, weight: 600, color: res ? (res.ok ? 'ok' : 'bad') : 'muted' });
          if (res) D.text(ctx, res.kind, x + cw / 2, y + chh / 2 + 14, { size: 12, weight: 600, color: res.ok ? 'ok' : 'bad' });
          const hitIt = res && g ? (g === 1) === res.ok : null;
          D.pill(ctx, g ? 'you: ' + (g === 1 ? 'works' : 'breaks') : res ? 'no guess' : 'tap to guess', x + cw / 2, y + chh - 17, { size: 10.5, bg: 'panel2', fg: hitIt == null ? (g ? 'ink' : 'muted') : hitIt ? 'ok' : 'bad', stroke: hitIt == null ? null : hitIt ? 'ok' : 'bad' });
          hit.push({ x, y, w: cw, h: chh, k });
        }
      },
      onClick(x, y) { const c = hit.find(b => inBox(b, x, y)); if (c) guess[c.k] = (guess[c.k] + 1) % 3; if (c && shown[c.k]) { shown = [null, null, null, null]; run++; } }
    });
    const bar = lab.controls();
    bar.choice('', Object.keys(CHANGES).map(k => ({ value: k, label: CHANGES[k].label })), change, v => { change = v; reset(); });
    bar.button('Run the four reads', runAll, 'primary');
    const tiles = lab.tiles(), tBack = tiles.tile('New code reads old data'), tFwd = tiles.tile('Old code reads new data'), tYou = tiles.tile('Your guesses');
    const note = lab.note('');
    const log = lab.log({ max: 12 });
    reset();
  }

  /* ---------- station 4: writer's schema meets reader's schema (2D) ---------- */
  function simResolve(stage, lab) {
    const st = { wEmail: false, wDrop: false, rTier: false, tierDef: true, rRename: false, alias: false, has: true, sawLost: false };
    let W = [], R = [], res = [], used = [], total = 0;
    const zz = v => varint(v * 2);   // zigzag of a non-negative integer, then varint
    const enc = f => { if (f.type === 'string') { const b = ascii(f.v); return zz(b.length).concat(b); } return f.type === 'boolean' ? [f.v ? 1 : 0] : zz(f.v); };
    const show = (type, v) => (type === 'string' ? '"' + v + '"' : String(v));
    /* decode the bytes in the reader's own field order, as if no writer schema existed */
    function blind(bytes, truth) {
      let p = 0, dead = false;
      const rv = () => { let n = 0, s = 1, x; do { if (p >= bytes.length) throw new Error('eof'); x = bytes[p++]; n += (x & 127) * s; s *= 128; } while (x & 128); return n; };
      return R.map((r, j) => {
        if (dead) return { s: 'not reached', tone: 'muted' };
        let s;
        try {
          if (r.type === 'string') { const z = rv(); if (z % 2 || z / 2 > bytes.length - p) throw new Error('len'); s = '"' + bytes.slice(p, p + z / 2).map(b => (b >= 32 && b < 127 ? String.fromCharCode(b) : '.')).join('') + '"'; p += z / 2; }
          else if (r.type === 'boolean') { if (p >= bytes.length) throw new Error('eof'); const x = bytes[p++]; if (x > 1) { dead = true; return { s: '0x' + hex(x) + ', not boolean', tone: 'bad' }; } s = String(!!x); }
          else { const z = rv(); s = String(z % 2 ? -(z + 1) / 2 : z / 2); }
        } catch (e) { dead = true; return { s: 'ran out of bytes', tone: 'bad' }; }
        return { s, tone: s === truth[j].raw ? 'ok' : 'bad' };
      });
    }
    function refresh(say) {
      W = [{ name: 'id', type: 'long', v: 7421 }, { name: 'fan', type: 'string', v: 'Mira' }];
      if (st.wEmail) W.push({ name: 'email', type: 'string', v: 'mira@fan.example' });
      if (!st.wDrop) W.push({ name: 'seats', type: 'int', v: 3 });
      W.push({ name: 'paid', type: 'boolean', v: true });
      R = [{ name: 'id', type: 'long' }, { name: st.rRename ? 'fanName' : 'fan', type: 'string', def: '', aliases: st.rRename && st.alias ? ['fan'] : [] }, { name: 'seats', type: 'int', def: 1 }, { name: 'paid', type: 'boolean', def: false }];
      if (st.rTier) R.push({ name: 'tier', type: 'string', def: st.tierDef ? 'general' : undefined });
      W.forEach(f => { f.bytes = enc(f); });
      const all = [].concat.apply([], W.map(f => f.bytes)); total = all.length;
      used = W.map(() => false);
      const truth = R.map(r => {
        const i = W.findIndex(f => f.name === r.name || has(r.aliases || [], f.name));
        if (i >= 0) { used[i] = true; return { from: i, s: show(r.type, W[i].v), raw: show(r.type, W[i].v), tone: 'ok', alias: W[i].name !== r.name, name: r.name }; }
        if (r.def !== undefined) return { s: show(r.type, r.def) + ' (default)', raw: show(r.type, r.def), tone: 'accent', filled: true, name: r.name };
        return { s: 'error: no default', raw: '', tone: 'bad', name: r.name };
      });
      res = st.has ? truth : blind(all, truth);
      const errs = res.filter(r => r.tone === 'bad').length, fills = truth.filter(r => r.filled).length, lostName = st.rRename && !st.alias;
      tSize.set(total + ' bytes'); 
      tGot.set(!st.has ? (errs ? 'garbage' : 'right, by luck') : errs ? 'decode error' : lostName ? 'fan name lost' : fills ? fills + ' from defaults' : 'all matched', !st.has ? (errs ? 'bad' : 'warn') : errs ? 'bad' : lostName ? 'warn' : 'ok');
      if (st.has && lostName) st.sawLost = true;
      if (st.has && st.rTier && st.tierDef && !errs) lab.done('default');
      if (st.has && st.rTier && !st.tierDef) lab.done('nodefault');
      if (st.has && st.rRename && st.alias && st.sawLost) lab.done('rename');
      if (!st.has && errs) lab.done('blind');
      if (!say) return;
      if (!st.has) { log.add(errs ? 'With no writer schema the reader walks the bytes in its own field order. The fields do not line up, so it reads lengths as numbers and letters as flags.' : 'The reader guessed with its own schema and got lucky: both schemas list the same fields in the same order. Change either one and it falls apart.', errs ? 'bad' : 'warn'); return; }
      const bits = [];
      W.forEach((f, i) => { if (!used[i]) bits.push(f.name + ' is in the data and not in the reader\u2019s schema: decoded, then ignored.'); });
      truth.forEach(r => {
        if (r.alias) bits.push(r.name + ' found the writer\u2019s fan through its alias.');
        else if (r.filled && r.name === 'fanName') bits.push('Nothing in the data is called fanName, so the reader fills it with its default, an empty string. The name is lost and no error is raised.');
        else if (r.filled) bits.push(r.name + ' is not in the data: filled from the reader\u2019s default.');
        else if (r.tone === 'bad') bits.push(r.name + ' is not in the data and has no default. The reader refuses the record.');
      });
      log.add(bits.length ? bits.join(' ') : 'Every reader field found a writer field with the same name.', errs ? 'bad' : lostName ? 'warn' : 'ok');
    }
    lab.canvas({
      height: 336,
      draw(ctx, w) {
        const pad = 12, mid = w < 440 ? 22 : 84, cw = (w - pad * 2 - mid) / 2, xr = pad + cw + mid, top = 46, rh = 46, step = 54;
        D.text(ctx, 'writer\u2019s schema', pad, 15, { align: 'left', size: 11, weight: 600 });
        D.text(ctx, st.has ? 'sent with the data' : 'reader has no copy', pad, 31, { align: 'left', size: 10.5, color: st.has ? 'muted' : 'bad' });
        D.text(ctx, 'reader\u2019s schema', xr, 15, { align: 'left', size: 11, weight: 600 });
        D.text(ctx, 'what its code expects', xr, 31, { align: 'left', size: 10.5, color: 'muted' });
        if (st.has) res.forEach((r, j) => { if (r.from != null) D.arrow(ctx, pad + cw + 1, top + r.from * step + rh / 2, xr - 2, top + j * step + rh / 2, { color: r.alias ? 'accent' : 'ok', width: 2, dash: r.alias ? [4, 3] : null }); });
        W.forEach((f, i) => {
          const y = top + i * step, dead = st.has && !used[i];
          ctx.globalAlpha = st.has ? 1 : 0.5;
          D.box(ctx, pad, y, cw, rh, { stroke: dead ? 'warn' : 'line', dash: dead || !st.has ? [4, 3] : null });
          D.text(ctx, fit(ctx, f.name + ': ' + f.type, cw - 14, 11, { weight: 600 }), pad + 8, y + 15, { align: 'left', size: 11, weight: 600 });
          D.text(ctx, dead ? 'ignored by reader' : fit(ctx, f.bytes.map(hex).join(' '), cw - 14, 10.5), pad + 8, y + 32, { align: 'left', size: 10.5, color: dead ? 'warn' : 'muted' });
          ctx.globalAlpha = 1;
        });
        R.forEach((r, j) => {
          const y = top + j * step, v = res[j] || { s: '', tone: 'muted' };
          D.box(ctx, xr, y, cw, rh, { stroke: v.tone === 'muted' ? 'line' : v.tone, width: 2 });
          D.text(ctx, fit(ctx, r.name + ': ' + r.type, cw - 14, 11, { weight: 600 }), xr + 8, y + 15, { align: 'left', size: 11, weight: 600 });
          D.text(ctx, fit(ctx, v.s, cw - 14, 10.5), xr + 8, y + 32, { align: 'left', size: 10.5, color: v.tone });
        });
      }
    });
    const flag = (bar, label, key) => bar.toggle(label, st[key], v => { st[key] = v; refresh(true); });
    const b1 = lab.controls(); flag(b1, 'Writer adds email', 'wEmail'); flag(b1, 'Writer drops seats', 'wDrop');
    const b2 = lab.controls(); flag(b2, 'Reader adds tier', 'rTier'); flag(b2, 'tier has a default', 'tierDef');
    const b3 = lab.controls(); flag(b3, 'Reader renames fan to fanName', 'rRename'); flag(b3, 'with alias fan', 'alias');
    const b4 = lab.controls(); flag(b4, 'Reader has the writer\u2019s schema', 'has');
    const tiles = lab.tiles(), tSize = tiles.tile('This record'), tGot = tiles.tile('Reader result');
    const log = lab.log({ max: 10 });
    refresh(false);
    log.add('The bytes hold values only, in the writer\u2019s field order. Lines show which reader field takes which value.', 'ink');
  }

  /* ---------- station 5: rolling upgrade (3D) ---------- */
  function simRolling(stage, lab) {
    const s = lab.scene3d({ height: 372, camera: [0, 7.4, 9.2], target: [0, 0.3, 0.4] });
    if (!s) return;
    if ((s.el.clientWidth || 600) < 440) s.camera.position.set(0, 10.8, 13.4);
    const N = 6, RAD = 3.5, rnd = Lab.rng(4104), nodes = [], zero = () => ({ ok: 0, fail: 0, o2n: 0, n2o: 0, refused: 0 });
    let change = 'opt', run = 0, busy = false, auto = false, bang = false, usedBang = false, c = zero(), said = {};
    for (let i = 0; i < N; i++) {
      const a = (i / N) * Math.PI * 2 - Math.PI / 2, x = Math.cos(a) * RAD, z = Math.sin(a) * RAD;
      const mesh = s.box({ size: [1.3, 1.1, 1.3], pos: [x, 0.55, z], color: 'accent2' });
      nodes.push({ i, mesh, top: [x, 1.2, z], ver: 1, down: false, flash: 0, key: '', label: s.label('v1', mesh, { dy: 1.05 }) });
    }
    const canRead = (wv, rv) => wv === rv || change === 'opt' || (change === 'req' ? !(wv === 1 && rv === 2) : !(wv === 2 && rv === 1));
    function paint() {
      const k = nodes.filter(n => n.ver === 2).length;
      tV2.set(k + ' of ' + N, k === N ? 'ok' : k ? 'accent' : ''); tOk.set(String(c.ok)); tFail.set(String(c.fail), c.fail ? 'bad' : 'ok'); tRef.set(String(c.refused), c.refused ? 'warn' : '');
      if (change === 'req' && c.o2n >= 5) lab.done('unsafe');
      if (change === 'drop' && c.n2o >= 1) lab.done('other');
    }
    function tick() {
      if (bang) { c.refused++; paint(); return; }
      const up = nodes.filter(n => !n.down); if (up.length < 2) return;
      const a = rnd.pick(up), b = rnd.pick(up.filter(n => n !== a)), wv = a.ver, my = run;
      s.packet({ from: a.top, to: b.top, dur: 0.7, arc: 1.4, r: 0.15, color: wv === 2 ? 'accent' : 'accent2', onArrive() {
        if (my !== run || b.down) return;
        if (canRead(wv, b.ver)) c.ok++;
        else {
          c.fail++; b.flash = 0.5; const dir = wv === 1 ? 'o2n' : 'n2o'; c[dir]++;
          if (!said[dir]) { said[dir] = 1; log.add(dir === 'o2n' ? 'A v1 server sent an order without email. The v2 server that received it requires email and rejected the message.' : 'A v2 server sent an order without seats. The v1 server that received it still requires seats and rejected the message.', 'bad'); }
        }
        paint();
      } });
    }
    function finish() {
      if (c.fail) log.add('All six are on v2 and the failures have stopped. ' + c.fail + ' messages were rejected along the way, and nothing on the dashboard shows it now.', 'warn');
      else log.add('All six are on v2. Every message was readable the whole way through' + (c.refused ? ', but ' + c.refused + ' requests were refused while everything was down.' : '.'), 'ok');
      if (!usedBang && change === 'opt' && c.fail === 0) lab.done('safe');
      if (usedBang && change !== 'opt' && c.fail === 0 && c.refused > 0) lab.done('stop');
    }
    function next() {
      if (busy || bang) return;
      const n = nodes.find(m => m.ver === 1); if (!n) { auto = false; return; }
      const my = run; busy = true; n.down = true;
      lab.after(1.1, () => {
        if (my !== run) return;
        n.down = false; n.ver = 2; busy = false; said = {};
        const k = nodes.filter(m => m.ver === 2).length;
        log.add('Server ' + (n.i + 1) + ' restarted on v2. ' + k + ' of ' + N + ' upgraded, so ' + k * (N - k) + ' old-new pairs can meet.', 'ink');
        paint();
        if (k === N) { auto = false; finish(); } else if (auto) lab.after(1.4, () => { if (my === run && auto) next(); });
      });
    }
    function reset() {
      run++; busy = auto = bang = usedBang = false; c = zero(); said = {};
      nodes.forEach(n => { n.ver = 1; n.down = false; n.flash = 0; });
      paint();
    }
    s.onFrame((t, dt) => nodes.forEach(n => {
      if (n.flash > 0) n.flash -= dt;
      const key = n.down ? 'down' : n.flash > 0 ? 'bad' : 'v' + n.ver;
      if (key === n.key) return;
      n.key = key; s.setColor(n.mesh, n.down ? 'muted' : n.flash > 0 ? 'bad' : n.ver === 2 ? 'accent' : 'accent2');
      n.label.set(n.down ? 'restarting' : n.flash > 0 ? 'v' + n.ver + ' rejected it' : 'v' + n.ver); n.label.tone(n.down ? 'warn' : n.flash > 0 ? 'bad' : n.ver === 2 ? 'accent' : '');
    }));
    lab.every(0.3, tick);
    const bar = lab.controls();
    bar.choice('v2 will', [{ value: 'opt', label: 'Add optional field' }, { value: 'req', label: 'Add required field' }, { value: 'drop', label: 'Drop a required field' }], 'opt', v => { change = v; reset(); log.clear(); log.add(v === 'opt' ? 'v2 adds email as optional with a default.' : v === 'req' ? 'v2 adds email and refuses any order without it.' : 'v2 stops sending seats. v1 still refuses any order without it.', 'ink'); });
    const bar2 = lab.controls();
    bar2.button('Upgrade next server', next, 'primary');
    bar2.button('Roll through all', () => { auto = true; next(); });
    bar2.button('Stop everything and upgrade', () => {
      if (bang || nodes.every(n => n.ver === 2)) return;
      const my = ++run; busy = false; auto = false; bang = usedBang = true; nodes.forEach(n => { n.down = true; });
      log.add('All servers are down at once. Every request in this window is refused.', 'warn');
      lab.after(3.2, () => { if (my !== run) return; bang = false; nodes.forEach(n => { n.down = false; n.ver = 2; }); paint(); finish(); });
    }, 'danger');
    bar2.button('Reset to v1', () => { reset(); log.clear(); });
    const tiles = lab.tiles(), tV2 = tiles.tile('On v2'), tOk = tiles.tile('Messages read'), tFail = tiles.tile('Failed reads'), tRef = tiles.tile('Refused in downtime');
    const log = lab.log({ max: 12 });
    lab.note('Each ball is an order message from one server to another, colored by the version that wrote it. A server flashes red when it cannot read what arrived.');
    paint();
  }

  /* ---------- station 6: database, service call, message broker (2D) ---------- */
  function simFlows(stage, lab) {
    const net = lab.packets(); let path = 'db';
    const P = { a2: { x: 0, y: 0 }, a1: { x: 0, y: 0 }, st: { x: 0, y: 0 }, c: { x: 0, y: 0 }, s: { x: 0, y: 0 }, p: { x: 0, y: 0 }, qi: { x: 0, y: 0 }, qo: { x: 0, y: 0 }, k: { x: 0, y: 0 } };
    const db = { rec: null, keep: false }, rpc = { c: 1, s: 1, last: null }, mq = { p: 1, c: 1, q: [], strict: true, read: 0, failed: 0, last: '' };
    const at = (o, x, y) => { o.x = x; o.y = y; };
    const head = lab.controls();
    head.choice('', [{ value: 'db', label: 'Via database' }, { value: 'rpc', label: 'Via service call' }, { value: 'mq', label: 'Via message broker' }], 'db', v => { path = v; net.clear(); show(); });
    lab.canvas({
      height: 290,
      draw(ctx, w, h, t, dt) {
        net.update(dt);
        if (path === 'db') {
          const nx = Math.max(w * 0.17, 56), sx = Math.max(w * 0.42, nx + 78), sw = w - sx - 12, r = db.rec;
          at(P.a2, nx, 62); at(P.a1, nx, 190); at(P.st, sx, h / 2);
          D.arrow(ctx, nx + 24, 70, sx - 4, h / 2 - 16, { head: false }); D.arrow(ctx, nx + 24, 182, sx - 4, h / 2 + 16, { head: false });
          D.box(ctx, sx, 26, sw, h - 52, {});
          D.text(ctx, 'database: order 7421', sx + 10, 44, { align: 'left', size: 11, weight: 600 });
          if (!r) D.text(ctx, 'nothing stored yet', sx + 10, 74, { align: 'left', size: 11, color: 'muted' });
          else {
            [['id', '7421'], ['fan', '"Mira"'], ['seats', String(r.seats)], ['email', r.email ? 'mira@fan.example' : 'missing']].forEach((row, i) => {
              const y = 76 + i * 30, lost = i === 3 && !r.email;
              D.box(ctx, sx + 10, y - 12, sw - 20, 24, { fill: 'bg', stroke: lost ? 'bad' : i === 3 ? 'accent' : 'line', r: 5, dash: lost ? [4, 3] : null });
              D.text(ctx, fit(ctx, row[0] + ' = ' + row[1], sw - 36, 11), sx + 18, y, { align: 'left', size: 11, color: lost ? 'bad' : 'ink' });
            });
            D.text(ctx, 'last saved by ' + r.by, sx + 10, h - 42, { align: 'left', size: 10.5, color: 'muted' });
          }
          D.node(ctx, nx, 62, 22, { label: 'v2', fill: 'accent', ink: 'accent-ink', stroke: 'accent', sub: 'new server' });
          D.node(ctx, nx, 190, 22, { label: 'v1', sub: 'old server' });
          D.text(ctx, db.keep ? 'keeps unknowns' : 'drops unknowns', nx, 241, { size: 10.5, color: db.keep ? 'ok' : 'warn' });
        } else if (path === 'rpc') {
          const cx = Math.max(w * 0.16, 44), sx = w - cx, L = rpc.last;
          at(P.c, cx, 124); at(P.s, sx, 124);
          D.text(ctx, fit(ctx, 'request:  ' + (L ? L.req : 'none yet'), w - 28, 11), 14, 22, { align: 'left', size: 11, color: L ? 'ink' : 'muted' });
          D.text(ctx, fit(ctx, 'response: ' + (L && L.resp ? L.resp : 'none yet'), w - 28, 11), 14, 42, { align: 'left', size: 11, color: L && L.resp ? 'ink' : 'muted' });
          D.arrow(ctx, cx + 28, 116, sx - 28, 116); D.arrow(ctx, sx - 28, 132, cx + 28, 132);
          D.node(ctx, cx, 124, 24, { label: 'v' + rpc.c, fill: rpc.c === 2 ? 'accent' : 'panel', ink: rpc.c === 2 ? 'accent-ink' : 'ink', stroke: rpc.c === 2 ? 'accent' : 'ink', sub: 'client' });
          D.node(ctx, sx, 124, 24, { label: 'v' + rpc.s, fill: rpc.s === 2 ? 'accent' : 'panel', ink: rpc.s === 2 ? 'accent-ink' : 'ink', stroke: rpc.s === 2 ? 'accent' : 'ink', sub: 'server' });
          if (L && L.shown) { D.text(ctx, 'client shows: ' + L.shown, 14, 190, { align: 'left', size: 13, weight: 600, color: L.tone }); D.wrap(ctx, L.why, 14, 204, w - 28, 15, { size: 11, mono: false, color: 'muted' }); }
          else D.text(ctx, 'v2 lets a client ask for a currency. v1 only knows dollars.', 14, 190, { align: 'left', size: 11, mono: false, color: 'muted' });
        } else {
          const px = Math.max(w * 0.13, 42), kx = w - px, qx = px + 40, qw = kx - 40 - qx, sw = qw / 6;
          at(P.p, px, 112); at(P.qi, qx, 112); at(P.qo, qx + qw, 112); at(P.k, kx, 112);
          D.text(ctx, 'queue: oldest message on the right', w / 2, 70, { size: 10.5, color: 'muted' });
          D.box(ctx, qx, 88, qw, 48, { fill: 'panel' });
          mq.q.forEach((v, i) => { const x = qx + qw - (i + 1) * sw; D.box(ctx, x + 2, 94, sw - 4, 36, { fill: v === 2 ? 'accent' : 'panel2', stroke: v === 2 ? 'accent' : 'muted', r: 4, label: sw > 34 ? 'v' + v : String(v), ink: v === 2 ? 'accent-ink' : 'ink', size: 11 }); });
          D.node(ctx, px, 112, 22, { label: 'v' + mq.p, fill: mq.p === 2 ? 'accent' : 'panel', ink: mq.p === 2 ? 'accent-ink' : 'ink', stroke: mq.p === 2 ? 'accent' : 'ink', sub: 'producer' });
          D.node(ctx, kx, 112, 22, { label: 'v' + mq.c, fill: mq.c === 2 ? 'accent' : 'panel', ink: mq.c === 2 ? 'accent-ink' : 'ink', stroke: mq.c === 2 ? 'accent' : 'ink', sub: 'consumer' });
          D.text(ctx, 'read ' + mq.read + '   failed ' + mq.failed, 14, 186, { align: 'left', size: 13, weight: 600, color: mq.failed ? 'bad' : 'ink' });
          D.wrap(ctx, mq.last || 'v2 messages carry a new field, locale. Messages wait in the queue while deploys happen around them.', 14, 202, w - 28, 15, { size: 11, mono: false, color: 'muted' });
        }
        net.draw(ctx);
      }
    });
    const group = () => { const d = lab.el('div', { style: { display: 'grid', gap: '10px' } }); stage.append(d); return d; };
    const gDb = group(), gRpc = group(), gMq = group();
    function show() { gDb.style.display = path === 'db' ? 'grid' : 'none'; gRpc.style.display = path === 'rpc' ? 'grid' : 'none'; gMq.style.display = path === 'mq' ? 'grid' : 'none'; }

    /* database */
    const d1 = lab.controls(gDb);
    d1.button('v2 saves an order', () => {
      if (path !== 'db') return;
      net.send({ from: P.a2, to: P.st, dur: 0.5, color: 'accent', onArrive() { db.rec = { seats: 3, email: true, by: 'v2', kept: false, lost: false }; log.add('v2 saves order 7421 with four fields: id, fan, seats and the new email.', 'ink'); } });
    }, 'primary');
    d1.button('v1 edits seats and saves', () => {
      if (path !== 'db') return;
      if (!db.rec) { log.add('Nothing is stored yet. Let v2 save an order first.', ''); return; }
      net.send({ from: P.st, to: P.a1, dur: 0.5, color: 'accent2', onArrive() {
        if (!db.rec) return;
        const had = db.rec.email, keep = db.keep;
        log.add(keep ? 'v1 decodes the record. It knows id, fan and seats. The fourth field is unknown, so it sets those bytes aside untouched.' : 'v1 decodes the record into its own Order object. That object has no slot for email, so the value is dropped right here.', keep ? 'ok' : 'warn');
        net.send({ from: P.a1, to: P.st, dur: 0.5, color: 'accent2', onArrive() {
          if (!db.rec) return;
          const r = db.rec; r.seats = r.seats >= 9 ? 2 : r.seats + 1; r.by = 'v1';
          if (had && !keep) { r.email = false; r.lost = true; r.kept = false; } else if (had) r.kept = true;
          log.add('v1 sets seats to ' + r.seats + ' and writes the whole record back' + (had && !keep ? ', built only from the fields it knows.' : had ? ', unknown bytes included.' : '.'), 'ink');
        } });
      } });
    });
    d1.button('v2 reads it back', () => {
      if (path !== 'db') return;
      if (!db.rec) { log.add('Nothing is stored yet.', ''); return; }
      net.send({ from: P.st, to: P.a2, dur: 0.5, color: 'accent', onArrive() {
        const r = db.rec; if (!r) return;
        if (r.email) { log.add('v2 reads the order. seats = ' + r.seats + ', email intact.' + (r.kept ? ' The old code changed the record without damaging what it did not understand.' : ''), 'ok'); if (r.kept) lab.done('keep'); }
        else { log.add('v2 reads the order and email is empty. v1 never raised an error, and neither did the database.', 'bad'); if (r.lost) lab.done('drop'); }
      } });
    });
    lab.controls(gDb).toggle('Old code carries unknown fields through', false, v => { db.keep = v; });

    /* service call */
    const r1 = lab.controls(gRpc);
    r1.button('Call: price 3 seats', () => {
      if (path !== 'rpc') return;
      const cv = rpc.c, L = { req: cv === 2 ? 'seats=3, currency=EUR' : 'seats=3', resp: '', shown: '', why: '', tone: 'ok' }; rpc.last = L;
      net.send({ from: P.c, to: P.s, dur: 0.6, color: cv === 2 ? 'accent' : 'accent2', onArrive() {
        const sv = rpc.s, eur = sv === 2 && cv === 2;
        L.resp = sv === 2 ? 'total=' + (eur ? 111 : 120) + ', currency=' + (eur ? 'EUR' : 'USD') : 'total=120';
        net.send({ from: P.s, to: P.c, dur: 0.6, color: sv === 2 ? 'accent' : 'accent2', onArrive() {
          if (cv === 1) { L.shown = '120 USD'; L.why = sv === 2 ? 'The new server got a request with no currency and used its default, dollars. Its response has a new currency field, which the old client skips. Correct.' : 'Both sides are on v1. Dollars are the only currency v1 knows. Correct.'; }
          else if (sv === 2) { L.shown = '111 EUR'; L.why = 'The server understood currency=EUR and answered in euros. Correct.'; }
          else { L.shown = '120 EUR'; L.tone = 'bad'; L.why = 'The old server skipped the unknown currency field and priced in dollars. The new client assumed the currency it asked for. The fan sees 120 EUR for a 120 USD order, and nothing raised an error.'; lab.done('first'); }
          log.add('Client v' + cv + ', server v' + sv + ': ' + L.shown + '. ' + L.why, L.tone);
        } });
      } });
    }, 'primary');
    r1.toggle('Client on v2', false, v => { rpc.c = v ? 2 : 1; });
    r1.toggle('Server on v2', false, v => { rpc.s = v ? 2 : 1; });

    /* message broker */
    const m1 = lab.controls(gMq);
    m1.button('Publish a message', () => {
      if (path !== 'mq') return;
      if (mq.q.length >= 6) { mq.last = 'The queue is full. Consume something first.'; return; }
      const v = mq.p;
      net.send({ from: P.p, to: P.qi, dur: 0.4, color: v === 2 ? 'accent' : 'accent2', onArrive() { if (mq.q.length < 6) mq.q.push(v); mq.last = 'Producer v' + v + ' published an order event' + (v === 2 ? ' with the locale field.' : ' and moved on. It does not wait for anyone to read it.'); } });
    }, 'primary');
    m1.button('Consume one', () => {
      if (path !== 'mq') return;
      if (!mq.q.length) { mq.last = 'The queue is empty.'; return; }
      const v = mq.q.shift();
      net.send({ from: P.qo, to: P.k, dur: 0.4, color: v === 2 ? 'accent' : 'accent2', onArrive() {
        const cv = mq.c; let tone = 'ok';
        if (v === cv) mq.last = 'Consumer v' + cv + ' read a v' + v + ' message. Same schema on both ends.';
        else if (v === 2) mq.last = 'Consumer v1 read a v2 message and skipped the locale field it does not know.';
        else if (mq.strict) { tone = 'bad'; mq.last = 'Consumer v2 requires locale. This message was published before the producer was upgraded and has none. It is rejected.'; lab.done('backlog'); }
        else mq.last = 'Consumer v2 read an old v1 message and filled locale with its default.';
        if (tone === 'bad') mq.failed++; else mq.read++;
        log.add(mq.last, tone);
      } });
    });
    const m2 = lab.controls(gMq);
    m2.toggle('Producer on v2', false, v => { mq.p = v ? 2 : 1; });
    m2.toggle('Consumer on v2', false, v => { mq.c = v ? 2 : 1; });
    m2.toggle('v2 consumer requires locale', true, v => { mq.strict = v; });
    const log = lab.log({ max: 12 });
    show();
  }

  /* ---------- challenge: ship the change ---------- */
  const LEVELS = {
    retire: {
      title: 'Retire the fax column',
      brief: 'No venue has given Stagelark a fax number in years. Column <code>fax</code> on the venues table is required today. The app reads and writes it, and the invoice service, owned by another team, reads it from the same rows. Remove it.',
      fields: ['fax'], schema: { fax: 'req' }, app: { ver: 'app v1', reads: ['fax'], writes: ['fax'] },
      ext: [{ id: 'inv', name: 'invoice service v1', reads: ['fax'] }], keeps: {},
      steps: [
        { id: 'relax', k: 'relax', f: ['fax'], label: 'Schema: make fax optional', short: 'fax optional', ok: 'fax may now be left empty. Running code still fills it, so nothing changes yet.' },
        { id: 'inv', k: 'ext', ext: 'inv', ver: 'invoice service v2', reads: [], label: 'Deploy invoice service v2: ignores fax', short: 'invoice v2', ok: 'The invoice service no longer depends on fax. It works whether a row has one or not.' },
        { id: 'noread', k: 'deploy', ver: 'app v2', reads: [], writes: ['fax'], label: 'Deploy app v2: stops reading fax, still writes it', short: 'app v2', ok: 'App v2 ignores fax when reading and still fills it when writing, so v1 instances that are still running find a value in every row.' },
        { id: 'nowrite', k: 'deploy', ver: 'app v3', reads: [], writes: [], label: 'Deploy app v3: neither reads nor writes fax', short: 'app v3', ok: 'App v3 writes rows without fax, and nothing that is still running needs one.' },
        { id: 'drop', k: 'drop', f: ['fax'], label: 'Schema: drop column fax', short: 'drop fax', ok: 'Nothing reads or writes fax any more. Nobody notices the column go.' }
      ],
      goals: [['The invoice service no longer reads fax', f => !has(f.ext[0].reads, 'fax')], ['The app neither reads nor writes fax', f => !has(f.app.reads, 'fax') && !has(f.app.writes, 'fax')], ['Column fax is dropped', f => !f.schema.fax]],
      debrief: 'Readers let go first, then writers, then the schema. Removing a field runs in the opposite order from adding one.'
    },
    split: {
      title: 'Split the fan name in two',
      brief: 'Orders keep the buyer\u2019s whole name in <code>fan</code>. The app should use <code>first</code> and <code>last</code>, and the old column should go. Four million rows already exist. Every column here is optional unless a step changes that.',
      fields: ['fan', 'first', 'last'], schema: { fan: 'opt' }, app: { ver: 'app v1', reads: ['fan'], writes: ['fan'] },
      ext: [], keeps: { fan: ['first', 'last'] },
      steps: [
        { id: 'add', k: 'add', f: ['first', 'last'], label: 'Schema: add first and last, optional', short: 'add columns', ok: 'Two empty optional columns appear. Running code neither reads nor writes them yet.' },
        { id: 'dual', k: 'deploy', ver: 'app v2', reads: ['fan'], writes: ['fan', 'first', 'last'], label: 'Deploy app v2: writes fan, first and last. Still reads fan', short: 'app v2 writes all', ok: 'App v2 writes the name three ways. v1 instances still running find fan in every row.' },
        { id: 'fill', k: 'backfill', from: ['fan'], to: ['first', 'last'], label: 'Backfill: fill first and last from fan in existing rows', short: 'backfill' },
        { id: 'read', k: 'deploy', ver: 'app v3', reads: ['first', 'last'], writes: ['fan', 'first', 'last'], label: 'Deploy app v3: reads first and last. Still writes all three', short: 'app v3 reads new', ok: 'App v3 reads first and last. Every row has them: old rows from the backfill, new rows from the double writes.' },
        { id: 'only', k: 'deploy', ver: 'app v4', reads: ['first', 'last'], writes: ['first', 'last'], label: 'Deploy app v4: writes only first and last', short: 'app v4 new only', ok: 'App v4 stops writing fan. The only other release still running, v3, does not read it.' },
        { id: 'drop', k: 'drop', f: ['fan'], label: 'Schema: drop column fan', short: 'drop fan', ok: 'Nothing reads or writes fan, and every row has first and last. The column goes without loss.' },
        { id: 'req', k: 'require', f: ['first', 'last'], label: 'Schema: make first and last required', short: 'require new' }
      ],
      goals: [['The app reads first and last', f => has(f.app.reads, 'first') && has(f.app.reads, 'last')], ['Column fan is dropped', f => !f.schema.fan], ['first and last are required, so no future row can lack them', f => f.schema.first === 'req' && f.schema.last === 'req']],
      debrief: 'Seven steps for what looks like one rename. Each step was safe to stop after, which is the point of doing it this way.'
    },
    type: {
      title: 'Change a type, with phones you cannot upgrade',
      brief: 'Ticket prices are stored as text in <code>price</code>, like "12.50". Move to an integer column, <code>cents</code>. The nightly promoter report reads price and can be redeployed. Old phone apps also read price straight from the rows the API returns, and 11% of fans never update them.',
      fields: ['price', 'cents'], schema: { price: 'opt' }, app: { ver: 'app v1', reads: ['price'], writes: ['price'] },
      ext: [{ id: 'phones', name: 'old phone apps', reads: ['price'] }, { id: 'fin', name: 'promoter report v1', reads: ['price'] }], keeps: { price: ['cents'] },
      steps: [
        { id: 'add', k: 'add', f: ['cents'], label: 'Schema: add cents, optional', short: 'add cents', ok: 'An empty optional column appears. Running code neither reads nor writes it yet.' },
        { id: 'retype', k: 'retype', f: ['price'], label: 'Schema: change price from text to integer in place', short: 'retype price' },
        { id: 'dual', k: 'deploy', ver: 'app v2', reads: ['price'], writes: ['price', 'cents'], label: 'Deploy app v2: writes price and cents. Still reads price', short: 'app v2 writes both', ok: 'App v2 writes every price twice. Everything that reads price still finds it.' },
        { id: 'fill', k: 'backfill', from: ['price'], to: ['cents'], label: 'Backfill: fill cents from price in existing rows', short: 'backfill' },
        { id: 'read', k: 'deploy', ver: 'app v3', reads: ['cents'], writes: ['price', 'cents'], label: 'Deploy app v3: reads cents. Still writes both', short: 'app v3 reads cents', ok: 'App v3 does its arithmetic on cents. It keeps writing price for everyone who still reads it.' },
        { id: 'fin', k: 'ext', ext: 'fin', ver: 'promoter report v2', reads: ['cents'], label: 'Deploy promoter report v2: reads cents', short: 'report v2', ok: 'The promoter report reads cents, and every row has a value there.' },
        { id: 'req', k: 'require', f: ['cents'], label: 'Schema: make cents required', short: 'require cents' },
        { id: 'only', k: 'deploy', ver: 'app v4', reads: ['cents'], writes: ['cents'], label: 'Deploy app v4: writes only cents', short: 'app v4 cents only', ok: 'App v4 stops writing price.' },
        { id: 'drop', k: 'drop', f: ['price'], label: 'Schema: drop column price', short: 'drop price', ok: 'Nothing reads or writes price any more.' }
      ],
      goals: [['The app reads cents', f => has(f.app.reads, 'cents')], ['The promoter report reads cents', f => has(f.ext[1].reads, 'cents')], ['cents is required, so no future row can lack it', f => f.schema.cents === 'req']],
      debrief: 'price stays, written on every order, for as long as those phones exist. A change is only finished when the last reader you cannot upgrade is gone.'
    }
  };
  /* Pure model: level + ordered step ids -> every failed read, rejected write and lost value, tagged with its step. No randomness.
     Each deploy is rolling: the old and the new release both write rows, and both read every kind of row in the table. */
  function simulate(levelId, plan) {
    const L = LEVELS[levelId], schema = Object.assign({}, L.schema), gone = {}, events = [], frames = [], seen = {};
    let app = { ver: L.app.ver, reads: L.app.reads.slice(), writes: L.app.writes.slice() }, bad = 0;
    const ext = L.ext.map(e => ({ id: e.id, ver: e.name, reads: e.reads.slice() }));
    let rows = [{ f: L.app.writes.slice(), from: 'rows from before the change', short: 'before the change' }];
    const sig = f => f.slice().sort().join('+'), names = f => f.join(' and ');
    const say = (step, tone, text) => { events.push({ step, tone, text }); if (tone === 'bad') bad++; };
    const once = (key, step, text) => { if (seen[key]) return; seen[key] = 1; say(step, 'bad', text); };
    const merge = () => { const got = {}; rows = rows.filter(r => { const k = sig(r.f); if (got[k]) return false; got[k] = 1; return true; }); };
    const addRows = (f, from, short) => { if (!rows.some(r => sig(r.f) === sig(f))) rows.push({ f: f.slice(), from, short }); };
    function canWrite(v, n) {
      const ghost = v.writes.filter(f => !schema[f]), miss = Object.keys(schema).filter(f => schema[f] === 'req' && !has(v.writes, f));
      if (ghost.length) once('g|' + v.ver + ghost, n, v.ver + ' writes ' + names(ghost) + ', and the table has no such column. Its writes are rejected.');
      if (miss.length) once('m|' + v.ver + miss, n, v.ver + ' inserts rows without ' + names(miss) + ', which the schema still requires. Its writes are rejected.');
      return !ghost.length && !miss.length;
    }
    function readAll(v, n) {
      rows.forEach(r => { const miss = v.reads.filter(f => !has(r.f, f)); if (miss.length) once('r|' + v.ver + '|' + sig(r.f) + '|' + miss, n, v.ver + ' needs ' + names(miss) + ', and ' + r.from + ' have no value there. Those reads fail.'); });
    }
    const snap = () => ({ schema: Object.assign({}, schema), gone: Object.assign({}, gone), app: { ver: app.ver, reads: app.reads.slice(), writes: app.writes.slice() }, ext: ext.map(e => ({ id: e.id, ver: e.ver, reads: e.reads.slice() })), rows: rows.map(r => ({ f: r.f.slice(), short: r.short })) });
    const start = snap();
    (plan || []).forEach((id, i) => {
      const st = L.steps.find(x => x.id === id), n = i + 1, before = bad;
      if (!st) return;
      if (st.k === 'add') st.f.forEach(f => { if (!schema[f]) { schema[f] = 'opt'; delete gone[f]; } });
      else if (st.k === 'relax') st.f.forEach(f => { if (schema[f]) schema[f] = 'opt'; });
      else if (st.k === 'require') {
        const absent = st.f.filter(f => !schema[f]), holes = rows.filter(r => st.f.some(f => !has(r.f, f))), unwritten = st.f.filter(f => !has(app.writes, f));
        if (absent.length) say(n, 'bad', 'The table has no ' + names(absent) + ' yet, and existing rows would have nothing to put in a required column. The migration is rejected.');
        else if (holes.length) say(n, 'bad', 'Cannot require ' + names(st.f) + ': ' + holes[0].from + ' have no value there. The migration is rejected.');
        else if (unwritten.length) say(n, 'bad', app.ver + ' inserts rows without ' + names(unwritten) + '. Once the column is required, every insert it makes is rejected.');
        else { st.f.forEach(f => { schema[f] = 'req'; }); say(n, 'ok', 'Every row has ' + names(st.f) + ' and the running code always writes ' + (st.f.length > 1 ? 'them' : 'it') + ', so the requirement holds from now on.'); }
      } else if (st.k === 'retype') {
        const f = st.f[0], users = [app].concat(ext).filter(v => has(v.reads, f)).map(v => v.ver);
        if (users.length) say(n, 'bad', 'The column changed type underneath running code. ' + users.join(', ') + ' still parse ' + f + ' as text like "12.50" and now receive 1250. Every one of those reads is wrong or fails.');
        if (has(app.writes, f)) say(n, 'bad', app.ver + ' still writes ' + f + ' as text. An integer column rejects it.');
        if (bad === before) say(n, 'ok', 'Nothing reads or writes ' + f + ' right now, so the type change goes unnoticed.');
      } else if (st.k === 'drop') {
        st.f.forEach(f => {
          if (!schema[f]) return;
          const keep = L.keeps[f], lost = keep ? rows.filter(r => has(r.f, f) && keep.some(k => !has(r.f, k))) : [];
          if (lost.length) say(n, 'bad', 'Dropping ' + f + ' destroyed the only copy of that value in ' + lost[0].from + '. ' + names(keep) + ' had never been filled for them. That data is lost.');
          delete schema[f]; gone[f] = true; rows.forEach(r => { r.f = r.f.filter(x => x !== f); });
        });
        merge(); canWrite(app, n); [app].concat(ext).forEach(v => readAll(v, n));
      } else if (st.k === 'backfill') {
        const absent = st.to.concat(st.from).filter(f => !schema[f]);
        if (absent.length) say(n, 'bad', 'The backfill job fails at once: the table has no column ' + names(absent) + '.');
        else {
          rows.forEach(r => { if (st.from.every(f => has(r.f, f))) st.to.forEach(f => { if (!has(r.f, f)) r.f.push(f); }); });
          merge();
          const still = st.to.filter(f => !has(app.writes, f));
          if (still.length) { addRows(app.writes, 'rows written by ' + app.ver + ' after the step ' + n + ' backfill', 'after step ' + n + ' backfill'); say(n, 'warn', 'The backfill finished, but ' + app.ver + ' is still running and keeps writing rows without ' + names(still) + '. Rows that arrive after the job stay unfilled.'); }
          else say(n, 'ok', 'Every existing row now has ' + names(st.to) + ', and the running code fills ' + (st.to.length > 1 ? 'them' : 'it') + ' in for new rows.');
        }
      } else if (st.k === 'ext') {
        const e = ext.find(x => x.id === st.ext);
        if (e) { e.ver = st.ver; e.reads = st.reads.slice(); readAll(e, n); }
      } else if (st.k === 'deploy') {
        const old = app, next = { ver: st.ver, reads: st.reads.slice(), writes: st.writes.slice() };
        if (canWrite(old, n)) addRows(old.writes, 'rows written by ' + old.ver + ' during step ' + n, old.ver + ', step ' + n);
        if (canWrite(next, n)) addRows(next.writes, 'rows written by ' + next.ver, 'written by ' + next.ver);
        [old, next].concat(ext).forEach(v => readAll(v, n));
        app = next;
      }
      if (st.ok && bad === before) say(n, 'ok', st.ok);
      frames.push(snap());
    });
    const final = frames.length ? frames[frames.length - 1] : start, goals = L.goals.map(g => !!g[1](final));
    return { events, frames, start, final, bad, goals, stars: bad ? 0 : goals.filter(Boolean).length };
  }
  function simBoss(stage, lab) {
    let lv = 'retire', plan = [], tones = [], view = null, runId = 0, playing = false;
    const head = lab.controls();
    head.choice('', Object.keys(LEVELS).map(k => ({ value: k, label: LEVELS[k].title })), lv, v => { lv = v; plan = []; log.clear(); touch(); paintBrief(); });
    const brief = lab.panel('The change', '');
    function paintBrief() { const L = LEVELS[lv]; brief.body.innerHTML = '<p style="margin:0 0 8px">' + L.brief + '</p><ul class="reqs"><li>No failed read, rejected write or lost value at any step <small>must have</small></li>' + L.goals.map(g => '<li>' + g[0] + ' <small>1 star</small></li>').join('') + '</ul>'; }
    lab.canvas({
      height: w => (w < 440 ? 300 : 250),
      draw(ctx, w) {
        const L = LEVELS[lv], th = lab.theme(), pad = 14, v = view || simStart, n = plan.length;
        if (!n) D.text(ctx, 'the plan is empty: add steps below', pad, 20, { align: 'left', size: 11, color: 'muted' });
        const sp = n > 1 ? Math.min(40, (w - pad * 2 - 22) / (n - 1)) : 0;
        plan.forEach((id, i) => {
          const x = pad + 11 + i * sp, tone = tones[i];
          if (i) { ctx.strokeStyle = th.line; ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(x - sp + 11, 20); ctx.lineTo(x - 11, 20); ctx.stroke(); }
          ctx.beginPath(); ctx.arc(x, 20, 10, 0, 7); ctx.fillStyle = tone ? th[tone] : th.panel; ctx.fill(); ctx.strokeStyle = tone ? th[tone] : th.muted; ctx.lineWidth = 1.5; ctx.stroke();
          D.text(ctx, String(i + 1), x, 20.5, { size: 10.5, weight: 600, color: tone ? 'bg' : 'ink' });
        });
        D.text(ctx, 'columns', pad, 48, { align: 'left', size: 10.5, color: 'muted' });
        let x = pad, y = 68;
        L.fields.forEach(f => {
          const s = v.schema[f], lbl = f + ': ' + (s === 'req' ? 'required' : s === 'opt' ? 'optional' : v.gone[f] ? 'dropped' : 'not added');
          ctx.font = D.font(11, { weight: 600 }); const pw = ctx.measureText(lbl).width + 12;
          if (x + pw > w - pad && x > pad) { x = pad; y += 26; }
          D.pill(ctx, lbl, x + pw / 2, y, { bg: 'panel', stroke: s === 'req' ? 'accent' : s === 'opt' ? 'accent2' : 'line', fg: s ? 'ink' : 'muted' });
          x += pw + 6;
        });
        y += 20;
        const list = v => v.length ? v.join(', ') : 'none of these';
        y = D.wrap(ctx, v.app.ver + ' · reads ' + list(v.app.reads) + ' · writes ' + list(v.app.writes), pad, y, w - pad * 2, 15, { size: 11 });
        v.ext.forEach(e => { y = D.wrap(ctx, e.ver + ' · reads ' + list(e.reads), pad, y, w - pad * 2, 15, { size: 11 }); });
        y += 14;
        D.text(ctx, 'kinds of rows in the table', pad, y, { align: 'left', size: 10.5, color: 'muted' });
        v.rows.slice(0, 3).forEach((r, i) => {
          const yy = y + 22 + i * 25; let xx = pad;
          L.fields.forEach(f => {
            if (!v.schema[f]) return;
            ctx.font = D.font(10.5); const bw = ctx.measureText(f).width + 12, on = has(r.f, f);
            D.box(ctx, xx, yy - 10, bw, 20, { fill: on ? 'panel2' : 'bg', stroke: on ? 'accent2' : 'line', dash: on ? null : [3, 3], r: 4 });
            D.text(ctx, f, xx + bw / 2, yy + 0.5, { size: 10.5, color: on ? 'ink' : 'muted' });
            xx += bw + 4;
          });
          D.text(ctx, fit(ctx, r.short, w - pad - xx - 8, 10.5), xx + 6, yy + 0.5, { align: 'left', size: 10.5, color: 'muted' });
        });
        if (v.rows.length > 3) D.text(ctx, '+' + (v.rows.length - 3) + ' more', w - pad, y, { align: 'right', size: 10.5, color: 'muted' });
      }
    });
    const pool = lab.panel('Available steps: click to add', ''), mine = lab.panel('Your plan: click a step to remove it', '');
    let simStart = simulate(lv, []).start;
    function touch() { runId++; playing = false; view = null; tones = []; simStart = simulate(lv, []).start; paintPlan(); out.body.innerHTML = '<p class="note">Build a plan, then run the rollout.</p>'; }
    function paintPlan() {
      const L = LEVELS[lv], a = lab.el('div', { class: 'ctl' }), b = lab.el('div', { class: 'ctl' }), small = { fontSize: '13px', padding: '7px 10px', textAlign: 'left', maxWidth: '100%' };
      L.steps.forEach(s => { const used = has(plan, s.id); a.append(lab.el('button', { class: 'btn', type: 'button', text: s.label, disabled: used, style: small, onclick: () => { if (has(plan, s.id)) return; plan.push(s.id); touch(); } })); });
      plan.forEach((id, i) => { const s = L.steps.find(x => x.id === id); if (s) b.append(lab.el('button', { class: 'btn on', type: 'button', text: (i + 1) + '. ' + s.short, style: small, onclick: () => { plan = plan.filter(x => x !== id); touch(); } })); });
      if (!plan.length) b.append(lab.el('span', { class: 'note', text: 'Nothing yet.' }));
      pool.body.innerHTML = ''; mine.body.innerHTML = ''; pool.body.append(a); mine.body.append(b);
    }
    const bar = lab.controls();
    bar.button('Run the rollout', () => {
      if (playing) return;
      if (!plan.length) { out.body.innerHTML = '<p class="note">Add at least one step first.</p>'; return; }
      const my = ++runId, L = LEVELS[lv], res = simulate(lv, plan), steps = plan.slice();
      playing = true; view = null; tones = []; log.clear(); out.body.innerHTML = '<p class="note">Rolling out…</p>';
      res.frames.forEach((fr, i) => lab.after(0.25 + i * 0.7, () => {
        if (my !== runId) return;
        const evs = res.events.filter(e => e.step === i + 1);
        view = fr; tones[i] = evs.some(e => e.tone === 'bad') ? 'bad' : evs.some(e => e.tone === 'warn') ? 'warn' : 'ok';
        evs.forEach(e => log.add('step ' + e.step + '  ' + e.text, e.tone));
      }));
      lab.after(0.5 + res.frames.length * 0.7, () => {
        if (my !== runId) return;
        playing = false;
        const first = res.events.find(e => e.tone === 'bad'), fs = first && L.steps.find(x => x.id === steps[first.step - 1]);
        out.body.innerHTML = '<ul class="reqs"><li class="' + (res.bad ? 'fail' : 'pass') + '">No failed read, rejected write or lost value' + (res.bad ? ' (' + res.bad + ' found)' : '') + ' <small>must have</small></li>'
          + L.goals.map((g, i) => '<li class="' + (res.goals[i] ? 'pass' : 'fail') + '">' + g[0] + '</li>').join('') + '</ul>'
          + (first ? '<p class="note" style="margin-top:10px">First problem at <b>step ' + first.step + (fs ? ', ' + fs.short : '') + '</b>: ' + first.text + '</p>' : '')
          + '<p style="margin:10px 0 0"><b>' + (res.bad ? 'Something broke in production. No stars. The log names the step that caused each problem.' : res.stars === 3 ? 'Clean rollout, every goal reached. Three stars.' : res.stars ? 'Nothing broke. ' + res.stars + (res.stars > 1 ? ' stars' : ' star') + ' for the goals reached. The change is not finished yet.' : 'Nothing broke, but no goal is reached yet. Keep going.') + '</b>' + (res.stars === 3 ? ' ' + L.debrief : '') + '</p>';
        lab.score(res.stars, '', lv);
      });
    }, 'primary');
    bar.button('Clear plan', () => { plan = []; log.clear(); touch(); });
    const log = lab.log({ max: 14 });
    const out = lab.panel('Rollout report', '');
    paintBrief(); touch();
  }

  Lab._ch04simulate = simulate; Lab._ch04levels = LEVELS; Lab._ch04readWith = readWith;

  Lab.chapter({
    id: 'ch04',
    stations: [
      {
        id: 'bytes', title: 'From object to bytes',
        body: `<p>To store an order or send it to the phone app, you turn the in-memory object into bytes. That is <span class="term">encoding</span>. Reading the bytes back is <span class="term">decoding</span>. The format you pick decides how big each order is and whether its numbers survive the trip.</p>`,
        more: `<p>In memory an order is fields tied together by pointers, and a pointer only means something inside one process. Bytes have to stand on their own.</p>
<div class="vs"><div><h4>Text, such as JSON</h4><ul><li class="good">People can read it. No setup.</li><li class="bad">Every record spells out every field name.</li><li class="bad">One number type. A parser that keeps numbers as 64-bit floats cannot hold integers above 2<sup>53</sup> exactly.</li></ul></div>
<div><h4><span class="term">Binary with a schema</span></h4><ul><li class="good">Field names live once, in a shared schema. Each record carries a small number per field.</li><li class="good">Compact and typed.</li><li class="bad">Nobody can read the bytes without the schema.</li></ul></div></div>`,
        tasks: [
          { id: 'both', text: 'See one field\u2019s bytes in both encodings', cue: ['canvas', 'Tagged binary'],
            predict: { q: 'An order holds fan = "Mira". As JSON text that field costs 13 bytes, counting its name, quotes and comma. What does it cost in a tagged binary format?', options: ['6 bytes: a tag, a length and four letters', '4 bytes: only the letters', '13 bytes: strings do not shrink'], answer: 0, why: 'Binary swaps the quoted name for one tag byte and the quotes for one length byte. The letters cost the same either way.' },
            hint: 'Click the <b>fan</b> card at the top of the canvas, then switch between <b>Text</b> and <b>Tagged binary</b>.' },
          { id: 'varint', text: 'In tagged binary, push seats past 127', cue: ['Tagged binary', 'seats'],
            predict: { q: 'In a tagged binary format, a seat count of 3 takes one value byte. A promoter orders 200 seats. How many value bytes now?', options: ['Still 1', '2', '4, a full 32-bit integer'], answer: 1, why: 'A varint carries 7 bits per byte, so one byte reaches 127. Anything from 128 to 16,383 takes two.' },
            hint: 'Pick <b>Tagged binary</b>, drag the <b>seats</b> slider above 127, then click the seats card to see its bytes.' },
          { id: 'precise', text: 'Send an id above 2<sup>53</sup> through a text parser', cue: ['Huge id: 2^53 + 1', 'Decode it back'],
            predict: { q: 'An order id is 2^53 + 1. It travels as JSON text, and the parser on the other side keeps numbers as 64-bit floats. What comes out?', options: ['The same id, exactly', 'A parse error', 'A slightly different id, with no error'], answer: 2, why: 'A 64-bit float has 53 bits of precision, so it cannot hold 2^53 + 1. The parser rounds to the nearest number it can hold and says nothing.' },
            hint: 'Tick <b>Huge id: 2^53 + 1</b>, leave the encoding on <b>Text</b>, then press <b>Decode it back</b>.' }
        ],
        check: { q: 'You store 10 million of these orders as text. Which change saves the most space?', options: ['Shortening every fan name by two letters', 'A schema-based binary format, so field names are stored once and not in every record', 'Removing the outer braces'], answer: 1, why: 'In this record 31 of 46 bytes are names and punctuation, and they repeat in all 10 million records. The values are the small part. General-purpose compression recovers some of this too, at a CPU cost on every read and write.' },
        takeaway: 'Encoding turns an in-memory object into bytes that mean the same thing anywhere. Text spends most of its bytes on names. A schema lets you send the names once.',
        sim: simBytes
      },
      {
        id: 'tags', title: 'Numbers instead of names',
        body: `<p>In a tagged binary format the schema gives every field a number, its <span class="term">tag</span>. Field names stay in the schema and only tags go on the wire. That lets an old phone app read orders from a newer server, as long as a tag means one thing forever.</p>`,
        more: `<p>On the wire each field is its tag, a <span class="term">wire type</span> that says how to find the end of the value, and the value.</p>
<ul><li>An old reader that meets an unknown tag uses the wire type to skip exactly that many bytes.</li>
<li>A renamed field keeps its tag, so the bytes do not change at all.</li>
<li>A missing optional field gets the reader's default.</li></ul>
<p>The cost is the rule. If you retire a field and later hand its number to a different one, old readers and old stored records treat the new value as the old field. Nothing raises an error. The data is quietly wrong.</p>`,
        tasks: [
          { id: 'rename', text: 'Rename a field and send it to the old reader', cue: ['Rename fan', 'Send to the old reader'],
            predict: { q: 'A tagged binary schema renames field 2 from fan to fanName. New code sends an order to an app still on the old schema. What does the old app read for the fan?', options: ['Nothing. It finds no field called fan.', 'The right name. The bytes are the same.', 'A decode error'], answer: 1, why: 'The bytes carry tag 2 and no name at all. The old app looks up tag 2 in its own schema, where it is still called fan.' },
            hint: 'Press <b>Rename fan</b>, then <b>Send to the old reader</b>. Wait for the read to finish.' },
          { id: 'skip', text: 'Send a field the old reader has never heard of', cue: ['Add email, tag 5', 'Send to the old reader'],
            predict: { q: 'A new server adds an email field on tag 5. A phone app on the old tagged schema, which stops at tag 4, receives the order. What does the app do?', options: ['Skips those bytes and reads the rest correctly', 'Rejects the whole order as malformed', 'Reads the email into the wrong field'], answer: 0, why: 'Each field carries a wire type that tells any reader how long the value is. The old app steps over a tag it does not know.' },
            hint: 'Press <b>Add email, tag 5</b>, then <b>Send to the old reader</b>.' },
          { id: 'gone', text: 'Stop sending an optional field the old reader expects', cue: ['Remove seats', 'Send to the old reader'],
            predict: { q: 'New code stops sending seats, an optional field on tag 3. An old reader still has seats in its schema, with default 1. What does it end up with?', options: ['A decode error', 'An empty value', 'seats = 1, the default from its schema'], answer: 2, why: 'An optional field may be absent. The reader sees that no tag 3 arrived and fills in its own default.' },
            hint: 'Press <b>Remove seats</b>, then <b>Send to the old reader</b>.' },
          { id: 'reuse', text: 'Reuse a retired tag and see what the old reader stores', cue: ['Give tag 3 to discount', 'Send to the old reader'],
            predict: { q: 'Tag 3 used to be seats. New code retires seats and sends a 15 percent discount on tag 3. An old reader gets the order. What does it report?', options: ['A type mismatch error', 'seats = 15, with no error', 'Nothing. It skips tag 3 as unknown.'], answer: 1, why: 'The old schema still says tag 3 is seats, and both are integers on the wire. Nothing in the bytes says the meaning changed.' },
            hint: 'Press <b>Give tag 3 to discount</b>, then <b>Send to the old reader</b>. Read the seats box on the right.' }
        ],
        check: { q: 'Field seats on tag 3 was removed a year ago. Tag 3 looks free, so a teammate assigns it to a new discount field. What happens to year-old orders still in storage?', options: ['New code reads their old seat count as a discount', 'They fail to decode with a clear error', 'Nothing. Removed fields are erased from old records.'], answer: 0, why: 'Old records still hold tag 3 with a seat count in it. New code finds tag 3, calls it discount, and takes 3 percent off an order nobody discounted. A retired tag has to stay retired.' },
        takeaway: 'Names are for people and can change. Tags are the contract: add new ones freely, never reuse an old one.',
        sim: simTags
      },
      {
        id: 'compat', title: 'Who can read whom',
        body: `<p><span class="term">Backward compatibility</span> means new code can read data written by old code. <span class="term">Forward compatibility</span> means old code can read data written by new code. Old orders sit in storage for years and old app versions stay on phones, so you usually need both.</p>`,
        more: `<p>The grid has one cell for each pairing of writer and reader. The two cells where the versions match always work. The other two are the tests.</p>
<p>The outcome turns on whether a field is <span class="term">required</span> or <span class="term">optional</span>. A reader rejects a record that lacks a required field. For a missing optional field it fills in a default.</p>
<ul><li>Adding a required field breaks new code on old records.</li>
<li>Removing a required field breaks old code on new records.</li>
<li>Optional fields with defaults can come and go in both directions. The price is that your code must always cope with the default.</li></ul>`,
        tasks: [
          { id: 'safe', text: 'Run a change where all four cells work', cue: 'Run the four reads',
            predict: { q: 'A new order schema adds an optional email field with a default. Old and new code both stay in service. Which pairings of writer and reader still work?', options: ['All four', 'All except old code reading new data', 'Only the two where versions match'], answer: 0, why: 'Old code skips the tag it does not know. New code fills the default when the field is absent. Neither side needs the other to upgrade.' },
            hint: 'Leave <b>Add optional</b> selected and press <b>Run the four reads</b>.' },
          { id: 'back', text: 'Break backward compatibility and nothing else', cue: ['Add required', 'Run the four reads'],
            predict: { q: 'A new schema adds a required email field. New code then loads an order saved last year, before email existed. What happens?', options: ['It reads fine, with email left empty', 'Decoding fails: a required field is missing', 'The database upgrades the old order first'], answer: 1, why: 'Required means the reader rejects any record without the field, and every order written before the change lacks it.' },
            hint: 'Pick <b>Add required</b>, then press <b>Run the four reads</b>. Backward is the cell where new code reads old data.' },
          { id: 'fwd', text: 'Break forward compatibility and nothing else', cue: ['Drop required', 'Run the four reads'],
            predict: { q: 'A new schema drops fan, a required field. Mid-deploy, a server still on old code receives an order written by new code. What happens?', options: ['The old server fills in a default for fan', 'Every server fails, old and new', 'Only the old server fails to decode it'], answer: 2, why: 'Old code still requires fan and the new record has none. New code copes with old records: it skips the tag it no longer knows.' },
            hint: 'Pick <b>Drop required</b>, then press <b>Run the four reads</b>.' },
          { id: 'predict', text: 'Guess all four cells right on a change that breaks something', cue: ['canvas', 'Run the four reads'],
            predict: { q: 'A compatibility grid has four cells: old or new writer, read by old or new code. Which cells work for every schema change, however reckless?', options: ['The two where new code does the reading', 'The two where writer and reader are the same version', 'None. Any cell can break.'], answer: 1, why: 'A version can always read its own output. A schema change is only tested by the two mixed pairings, backward and forward.' },
            hint: 'Pick <b>Reuse tag</b>. Tap each cell until it shows your guess, works or breaks, then press <b>Run the four reads</b>. To retry, tap a cell and guess again.' }
        ],
        takeaway: 'Add and remove only optional fields with defaults, and both directions keep working. "Required" is a promise about every record already written and every record still to come.',
        sim: simCompat
      },
      {
        id: 'resolve', title: 'Two schemas, matched by name',
        body: `<p>A second family of binary formats drops the tags and sends only values, in the order of the <span class="term">writer's schema</span>. The reader decodes with two schemas side by side: the writer's, and its own <span class="term">reader's schema</span>. It matches fields by name and fills gaps with defaults.</p>`,
        more: `<p>Nothing could be smaller, and the bytes mean nothing without the exact schema that wrote them. So the writer's schema travels with the data: once at the top of a file, or as a version number the reader looks up.</p>
<ul><li>A writer field the reader does not have is decoded and ignored.</li>
<li>A reader field the writer did not send is filled from the reader's default. With no default, decoding fails.</li>
<li>A rename is now a real change, because names do the matching. A reader can list the old name as an <span class="term">alias</span>, which lets new readers take old data. Old readers still cannot find the new name.</li></ul>`,
        tasks: [
          { id: 'default', text: 'Add a field to the reader and see it filled', cue: 'Reader adds tier',
            predict: { q: 'Fields are matched by name. A reader\u2019s schema gains a field, tier, with default "general". It decodes an order whose writer never had tier. What does the reader get?', options: ['A decode error', '"general", from its own default', 'Whatever bytes come next in the record'], answer: 1, why: 'The reader lines the two schemas up by name. Nothing in the writer\u2019s schema is called tier, so the reader\u2019s default fills the gap.' },
            hint: 'Tick <b>Reader adds tier</b>.' },
          { id: 'nodefault', text: 'Take the default away and get the decode error', cue: ['Reader adds tier', 'tier has a default'],
            predict: { q: 'Fields are matched by name. A reader\u2019s schema adds tier with no default. It decodes an order written before tier existed. What happens?', options: ['The reader refuses the whole record', 'tier comes back as an empty string', 'The reader drops tier and carries on'], answer: 0, why: 'There is no value in the data and no default to fall back on. The reader has nothing honest to put there, so decoding fails.' },
            hint: 'Tick <b>Reader adds tier</b>, then untick <b>tier has a default</b>.' },
          { id: 'rename', text: 'Lose the fan name to a rename, then recover it', cue: ['Reader renames fan to fanName', 'with alias fan'],
            predict: { q: 'Fields are matched by name. The reader renames fan to fanName, with an empty default. It decodes an order whose writer still says fan. What does fanName hold?', options: ['"Mira", the same as before', 'A decode error', 'An empty default. The name is silently lost.'], answer: 2, why: 'Nothing in the data is called fanName, so the default fills in and no error is raised. An alias for the old name finds it again.' },
            hint: 'Tick <b>Reader renames fan to fanName</b> and watch the value go empty. Then tick <b>with alias fan</b>.' },
          { id: 'blind', text: 'Decode without the writer\u2019s schema and get garbage', cue: ['Writer adds email', 'Reader has the writer\u2019s schema'],
            predict: { q: 'A tagless format: the bytes are values only. The writer added email between fan and seats. A reader decodes with just its own older schema. What does it get?', options: ['Garbage. Its fields no longer line up with the bytes.', 'Every field right except email', 'A clean error naming the missing schema'], answer: 0, why: 'The bytes hold values in the writer\u2019s order and nothing else. Without that schema the reader cannot tell where one field ends and the next begins.' },
            hint: 'Tick <b>Writer adds email</b>, then untick <b>Reader has the writer\u2019s schema</b>.' }
        ],
        takeaway: 'With name matching, a reader needs two schemas: the one the data was written with and the one its code wants. Defaults fill the gaps between them.',
        sim: simResolve
      },
      {
        id: 'rolling', title: 'Upgrading while running',
        body: `<p>A <span class="term">rolling upgrade</span> replaces servers one at a time while the rest keep selling tickets. There is no downtime. The price is a stretch of minutes or days in which old and new code exchange data, so both directions of compatibility are in use at once.</p>`,
        more: `<p>You could stop every server, install the new version and start them all again. No server would ever meet a different version. Fans would also get errors for as long as that takes.</p>
<p>Rolling also lets you catch a bad release after the first server. But a break in one direction is hard to spot, because it is invisible before the rollout and gone after it. It shows up only in the middle, on the pairs of servers that happen to disagree.</p>
<p>Here six servers pass order messages to each other. Pick a change, then upgrade.</p>`,
        tasks: [
          { id: 'safe', text: 'Roll an optional field through all six servers with zero failed reads', cue: 'Roll through all',
            predict: { q: 'Six servers swap order messages. Version 2 adds an optional email field. You upgrade the servers one at a time. How many reads fail along the way?', options: ['None', 'A few, only while versions are mixed', 'Most of them, until the last server is done'], answer: 0, why: 'v1 skips the field it does not know, and v2 fills a default when the field is absent. Both directions work, so mixed versions are harmless.' },
            hint: 'Leave <b>Add optional field</b> selected, press <b>Roll through all</b> and wait about 15 seconds.' },
          { id: 'unsafe', text: 'Upgrade three servers to a required field and watch reads fail', cue: ['Add required field', 'Upgrade next server'],
            predict: { q: 'Version 2 adds a required email field and rejects any order without it. Three of six servers run v2. Which messages fail?', options: ['Every message between any two servers', 'v2 messages arriving at v1 servers', 'v1 messages arriving at v2 servers'], answer: 2, why: 'v1 never sends email, and v2 refuses a message without it. In the other direction v1 just skips the extra field.' },
            hint: 'Pick <b>Add required field</b>, press <b>Upgrade next server</b> three times, a second apart, then watch until five reads have failed.' },
          { id: 'other', text: 'Drop a required field on one server and find who rejects', cue: ['Drop a required field', 'Upgrade next server'],
            predict: { q: 'Version 2 stops sending seats, a field version 1 still requires. One of six servers runs v2. Which servers reject messages?', options: ['The v2 server, reading v1 messages', 'The v1 servers, reading messages from v2', 'Nobody, until half are upgraded'], answer: 1, why: 'v2 reads old messages fine and ignores seats. v1 needs seats and finds none in what v2 wrote. That is a forward compatibility break.' },
            hint: 'Pick <b>Drop a required field</b>, press <b>Upgrade next server</b> once, then read the red line in the log.' },
          { id: 'stop', text: 'Ship an unsafe change with no failed reads, and count the cost', cue: ['Add required field', 'Stop everything and upgrade'],
            predict: { q: 'Version 2 adds a required field. You stop all six servers, upgrade them together and start them again. What does that cost?', options: ['Failed reads between mismatched servers', 'Nothing. It is the safe way to upgrade.', 'Every request during the stop is refused'], answer: 2, why: 'No two versions ever meet, so nothing is misread. But for those seconds nobody can buy a ticket.' },
            hint: 'Pick <b>Add required field</b>. If any server is already on v2, press <b>Reset to v1</b>. Then press <b>Stop everything and upgrade</b> and wait three seconds.' }
        ],
        check: { q: 'Six servers, and a change where new code cannot read messages from old code. During a rolling upgrade, when are failed reads most frequent?', options: ['Right after the first server is upgraded', 'When three servers are upgraded and three are not', 'After the last server is upgraded'], answer: 1, why: 'A read fails when an old server sends to a new one. With k new servers there are k × (6 − k) such pairs: 5, 8, 9, 8, 5, then 0. Halfway is the worst point, and the end looks healthy again.' },
        takeaway: 'During a rolling upgrade every version reads every other version. A change has to be safe in both directions before the first server restarts.',
        sim: simRolling
      },
      {
        id: 'flows', title: 'Three roads between programs',
        body: `<p>Encoded data moves between programs in three ways: <span class="term">through a database</span>, <span class="term">through a service call</span>, or <span class="term">through a message broker</span>. On every road the writer and the reader can be different versions, and each road sets its own rule for who must tolerate whom.</p>`,
        more: `<ul><li><b>Database.</b> Writer and reader may be years apart, because data outlives code. There is a trap. Old code reads a record written by new code, changes one field and saves it. If it rebuilt the record from only the fields it knows, the newer field is gone, with no error.</li>
<li><b>Service call.</b> The phone app sends a request and waits for the response. Servers are usually upgraded before clients, so servers must accept old requests and clients must tolerate new responses.</li>
<li><b>Message broker.</b> The sender drops a message in a queue and moves on. The receiver may read it seconds or days later, possibly after a deploy.</li></ul>
<p>The fix for the database trap is for old code to carry unknown fields through untouched. That takes care in every piece of code that rewrites records.</p>`,
        tasks: [
          { id: 'drop', text: 'Database: lose a field when old code edits a new record', cue: ['v2 saves an order', 'v1 edits seats and saves', 'v2 reads it back'],
            predict: { q: 'A new server saves an order with a new email field. An old server loads it, changes the seat count and saves it. What does the new server find in email?', options: ['The email, untouched', 'Nothing. The old server wiped it, with no error.', 'A database error from the old server\u2019s save'], answer: 1, why: 'The old code decoded the order into an object with no slot for email, then wrote the whole record back from that object.' },
            hint: 'On <b>Via database</b>, press <b>v2 saves an order</b>, then <b>v1 edits seats and saves</b>, then <b>v2 reads it back</b>. Let each packet land before the next click.' },
          { id: 'keep', text: 'Make the same edit without losing the field', cue: ['Old code carries unknown fields through', 'v2 saves an order', 'v1 edits seats and saves', 'v2 reads it back'],
            predict: { q: 'Old code is rewritten to keep the bytes of any field it does not recognize and write them back. It edits an order holding a newer email field. What happens to email?', options: ['It survives, though the old code never understood it', 'It is still lost', 'The old code fails on the unknown field'], answer: 0, why: 'The old code treats unknown fields as opaque bytes and copies them into the record it writes. It does not need to know what they mean.' },
            hint: 'Tick <b>Old code carries unknown fields through</b>, then press <b>v2 saves an order</b>, <b>v1 edits seats and saves</b> and <b>v2 reads it back</b>, in that order.' },
          { id: 'first', text: 'Service call: upgrade the client before the server and get a wrong price', cue: ['Via service call', 'Client on v2', 'Call: price 3 seats'],
            predict: { q: 'A new phone app asks for a price in euros. The server is still old: it knows only dollars and skips fields it does not recognize. What does the fan see?', options: ['An error: currency not supported', '120 USD, correctly labeled', '120 EUR, for a price that is really 120 USD'], answer: 2, why: 'The old server skipped the currency field and priced in dollars. The new app assumed it got what it asked for. Nothing raised an error.' },
            hint: 'Pick <b>Via service call</b>, tick <b>Client on v2</b>, leave the server on v1, then press <b>Call: price 3 seats</b>.' },
          { id: 'backlog', text: 'Broker: make an upgraded consumer choke on an old message', cue: ['Via message broker', 'Publish a message', 'Consumer on v2', 'Consume one'],
            predict: { q: 'A v1 producer leaves a message in a queue. Then the consumer is upgraded to v2, which requires a new locale field. What happens when it reads that message?', options: ['It reads it and fills in a default locale', 'It rejects it. The old message has no locale.', 'The broker converts the message on the way out'], answer: 1, why: 'Messages written before a deploy get read after it. A new consumer that requires a new field breaks on its own backlog.' },
            hint: 'Pick <b>Via message broker</b>, press <b>Publish a message</b>, tick <b>Consumer on v2</b>, then press <b>Consume one</b>.' }
        ],
        takeaway: 'Whichever road the data takes, writer and reader are rarely the same version. Code that rewrites data must preserve what it does not understand.',
        sim: simFlows
      },
      {
        id: 'boss', kind: 'challenge', title: 'Ship the change',
        body: `<p>Three changes to Stagelark's live order system. Nothing may go down, and several versions of the code run at once along the way. Put schema migrations, code deploys and backfill jobs in an order, then run the rollout. One failed read, rejected write or lost value costs all three stars.</p>`,
        more: `<p>Click a step to add it to your plan. You do not have to use every step, and in one scenario some steps can never be safe. Every deploy is rolling, so the old and the new release both read and write while it happens.</p>
<p>The model reports each failed read, rejected write and lost value with the step that caused it. After a clean rollout you earn one star per goal reached.</p>`,
        levels: [{ id: 'retire', title: 'Retire the fax column' }, { id: 'split', title: 'Split the fan name in two' }, { id: 'type', title: 'Change a type, with phones you cannot upgrade' }],
        sim: simBoss
      }
    ]
  });
})();
