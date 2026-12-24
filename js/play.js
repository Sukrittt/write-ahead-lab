/* Test only. play.html#ch05 plays every experiment of a chapter the way a reader would and reports which ones tick.
   The moves live in test/play-chNN.js:

     PLAY.ch05 = {
       leader: {                                   // station id
         write3: async h => { for (let i = 0; i < 3; i++) { h.click('Write a value'); await h.wait(1500); } },   // task id
         ...
       }
     };

   Each move starts from a freshly opened station with no progress. Helpers:
     h.click('Button text')         exact text, or 'Prefix*'. Works for lab.controls buttons, choice options and any <button> in the stage.
     h.slide('Slider label', 2.5)   h.toggle('Toggle label', true)
     h.tap(fx, fy, n)               click the n-th canvas (default 0) at a fraction of its width and height
     h.tap3([x, y, z])              click a point in the 3D scene (world coordinates, for s.onPick targets)
     h.drag(fx1, fy1, fx2, fy2, n)  press, move, release
     h.wait(ms)                     h.done('taskId') -> has it ticked yet      h.stage -> the stage element
     h.until(() => cond, ms)        wait until cond is true (default limit 8000 ms)
   Run headless:
     "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome" --headless=new --enable-unsafe-swiftshader --virtual-time-budget=900000 \
       --dump-dom "http://localhost:8765/play.html#ch05" 2>/dev/null | sed -n '/<pre id="play">/,/<\/pre>/p'
   Challenge levels get a move too, keyed by level id under the challenge station id: boss: { ledger: async h => { ... } }.
   It must reach three stars through the controls. Same helpers, plus h.stars('levelId'). Use h.stage.querySelector(...) for selects and other inputs.
   "together" lists experiments that ticked as a side effect of another one's move (some are natural prerequisites, some steal a prediction).
   The report also flags: experiments with no move, a cue that matches no control, missing predict or hint, and long text. */
window.PLAY = {};
(async function () {
  const id = location.hash.replace('#', ''), errors = [], fail = [], warn = [], together = []; let ok = 0, total = 0, levels = 0, cur = 'boot';
  window.addEventListener('error', e => errors.push(cur + ': ' + e.message));
  const sleep = ms => new Promise(r => setTimeout(r, ms));
  await new Promise(r => { const s = document.createElement('script'); s.src = 'test/play-' + id + '.js'; s.onload = s.onerror = r; document.head.append(s); });
  await sleep(1200);
  const def = Lab._def, moves = PLAY[id] || {}, words = html => { const d = document.createElement('div'); d.innerHTML = html || ''; const t = d.textContent.trim(); return t ? t.split(/\s+/).length : 0; };
  const helper = (stage, s, p) => {
    const name = n => (n.tagName === 'LABEL' ? [...n.childNodes].filter(c => c.nodeType === 3).map(c => c.textContent).join(' ') : n.textContent).trim().toLowerCase();
    const find = (sel, text) => { const w = text.toLowerCase(), n = [...stage.querySelectorAll(sel)].find(n => w.slice(-1) === '*' ? name(n).startsWith(w.slice(0, -1)) : name(n) === w); if (!n) throw new Error('no ' + sel + ' "' + text + '"'); return n; };
    const ev = (c, type, fx, fy) => { const r = c.getBoundingClientRect(); c.dispatchEvent(new PointerEvent(type, { clientX: r.left + r.width * fx, clientY: r.top + r.height * fy, bubbles: true, pointerId: 1 })); };
    return {
      stage, wait: sleep, done: tid => !!p.tasks[s.id + '.' + tid], stars: lid => p.stars[s.id + '.' + lid] || 0,
      click(text) { const b = find('button', text); if (b.disabled) throw new Error('"' + text + '" is disabled'); b.click(); },
      slide(label, v) { const inp = find('label', label).querySelector('input[type=range]'); inp.value = v; inp.dispatchEvent(new Event('input', { bubbles: true })); },
      toggle(label, on) { const inp = find('label', label).querySelector('input[type=checkbox]'); if (inp.checked !== !!on) inp.click(); },
      tap(fx, fy, n) { const c = stage.querySelectorAll('canvas')[n || 0]; ['pointerdown', 'pointerup', 'click'].forEach(type => ev(c, type, fx, fy)); },
      tap3(pos) { const s3 = Lab._s3, c = s3.renderer.domElement; s3.camera.updateMatrixWorld(); const v = new THREE.Vector3(pos[0], pos[1], pos[2]).project(s3.camera); ['pointerdown', 'pointerup', 'click'].forEach(type => ev(c, type, (v.x + 1) / 2, (1 - v.y) / 2)); },
      drag(a, b, c2, d, n) { const c = stage.querySelectorAll('canvas')[n || 0]; ev(c, 'pointerdown', a, b); for (let k = 1; k <= 6; k++) ev(c, 'pointermove', a + (c2 - a) * k / 6, b + (d - b) * k / 6); ev(c, 'pointerup', c2, d); },
      async until(fn, ms) { for (let k = 0; k < (ms || 8000) / 100; k++) { if (fn()) return true; await sleep(100); } return false; }
    };
  };
  if (!def) { errors.push('chapter did not load'); }
  else for (let i = 0; i < def.stations.length; i++) {
    const s = def.stations[i], p = Lab._state()[id];
    if (words(s.body) > 60) warn.push(s.id + ': body is ' + words(s.body) + ' words (limit 60)');
    if (words(s.more) > 140) warn.push(s.id + ': more is ' + words(s.more) + ' words (limit 140)');
    for (const t of s.tasks || []) {
      total++; cur = s.id + '.' + t.id; p.tasks = {}; p.pred = {}; Lab._go(i); await sleep(400);
      const h = helper(document.querySelector('.stage'), s, p);
      if (!t.predict) warn.push(cur + ': no predict');
      else if (!(t.predict.options.length >= 2 && t.predict.answer < t.predict.options.length && t.predict.why)) warn.push(cur + ': predict is malformed');
      if (!t.hint) warn.push(cur + ': no hint');
      if (words(t.text) > 18) warn.push(cur + ': task text is ' + words(t.text) + ' words (limit 18)');
      if (!t.cue) warn.push(cur + ': no cue'); else if (!Lab._cue(t.cue)) fail.push(cur + ': cue ' + JSON.stringify(t.cue) + ' matches no control when the station opens');
      Lab._cue(null);
      const move = (moves[s.id] || {})[t.id];
      if (!move) { fail.push(cur + ': no move written'); continue; }
      try { await move(h); await h.until(() => h.done(t.id), 8000); } catch (e) { fail.push(cur + ': move threw: ' + e.message); continue; }
      if (h.done(t.id)) ok++; else fail.push(cur + ': did not tick');
      const also = (s.tasks || []).filter(o => o !== t && h.done(o.id)).map(o => o.id);
      if (also.length) together.push(cur + ' also ticked ' + also.join(', '));
    }
    /* challenge levels: the move must earn all three stars through the controls */
    if (s.kind === 'challenge') for (const l of s.levels) {
      cur = s.id + '.' + l.id; p.stars = {}; Lab._go(i); await sleep(400);
      const h = helper(document.querySelector('.stage'), s, p), move = (moves[s.id] || {})[l.id];
      if (!move) { fail.push(cur + ': no move written for this challenge level'); continue; }
      try { await move(h); await h.until(() => h.stars(l.id) === 3, 15000); } catch (e) { fail.push(cur + ': move threw: ' + e.message); continue; }
      if (h.stars(l.id) === 3) levels++; else fail.push(cur + ': scored ' + h.stars(l.id) + ' stars, wanted 3');
    }
  }
  document.body.innerHTML = ''; const pre = document.createElement('pre'); pre.id = 'play';
  pre.textContent = JSON.stringify({ chapter: id, ticked: ok + ' of ' + total, levels3: levels, errors, fail, warn, together }, null, 1); document.body.append(pre);
})();
