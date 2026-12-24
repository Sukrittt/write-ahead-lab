/* Smoke test: open smoke.html (all chapters) or smoke.html#ch05 (one). Mounts every station, presses every
   control, pokes the canvas, and prints errors as JSON into <pre id="smoke">. Run headless:
   "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome" --headless=new --enable-unsafe-swiftshader \
     --virtual-time-budget=400000 --dump-dom "file://$PWD/smoke.html#ch05" | sed -n '/<pre id="smoke">/,/<\/pre>/p' */
(async function () {
  const errors = [], report = []; let cur = 'boot';
  window.addEventListener('error', e => errors.push({ where: cur, msg: e.message + ' @' + String(e.filename || '').split('/').pop() + ':' + e.lineno }));
  window.addEventListener('unhandledrejection', e => errors.push({ where: cur, msg: 'rejection: ' + (e.reason && e.reason.message) }));
  const orig = console.error;
  console.error = function () { errors.push({ where: cur, msg: [].map.call(arguments, a => (a && a.stack) || String(a)).join(' ').slice(0, 500) }); orig.apply(console, arguments); };
  const sleep = ms => new Promise(r => setTimeout(r, ms));
  const only = location.hash.replace('#', '');
  const ids = Lab.TOC.map(c => c.id).filter(id => !only || id === only);
  for (const id of ids) {
    cur = id; Lab._def = null; location.hash = id; await sleep(900);
    const def = Lab._def;
    if (!def || def.id !== id) { report.push(id + ': NOT LOADED'); continue; }
    for (let i = 0; i < def.stations.length; i++) {
      const st = def.stations[i]; cur = id + '/' + st.id; Lab._go(i); await sleep(500);
      const stage = document.querySelector('.stage');
      for (let round = 0; round < 3; round++) {
        for (const b of stage.querySelectorAll('button')) { if (!b.disabled && b.isConnected) b.click(); await sleep(25); }
        for (const inp of stage.querySelectorAll('input[type=range]')) { inp.value = round % 2 ? inp.min : inp.max; inp.dispatchEvent(new Event('input', { bubbles: true })); }
        for (const cb of stage.querySelectorAll('input[type=checkbox]')) cb.click();
        for (const c of stage.querySelectorAll('canvas')) {
          const r = c.getBoundingClientRect();
          for (let k = 0; k < 7; k++) { const o = { clientX: r.left + r.width * (0.08 + 0.14 * k), clientY: r.top + r.height * (0.15 + 0.11 * ((k * 3 + round) % 7)), bubbles: true, pointerId: 1 }; ['pointerdown', 'pointermove', 'pointerup', 'click'].forEach(t => c.dispatchEvent(new PointerEvent(t, o))); }
        }
        await sleep(900);
      }
      const bad = stage.querySelector('.sim-error');
      report.push(cur + ': ' + (bad ? 'SIM-ERROR ' + bad.textContent : 'ok') + (stage.querySelector('canvas') ? '' : ' (no canvas)'));
    }
  }
  document.body.innerHTML = '';
  const pre = document.createElement('pre'); pre.id = 'smoke'; pre.textContent = JSON.stringify({ errors: errors.length, report, detail: errors.slice(0, 30) }, null, 1);
  document.body.append(pre);
})();
