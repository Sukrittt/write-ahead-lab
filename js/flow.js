/* test only: flow.html?step=N#ch05-1 presses the forward button N times; flow.html?audit=1 walks every station of every chapter and reports */
(async function () {
  const q = new URLSearchParams(location.search), sleep = ms => new Promise(r => setTimeout(r, ms));
  await sleep(1200);
  if (q.get('step')) { for (let i = 0; i < +q.get('step'); i++) { document.querySelector('.stepnav .btn:last-child').click(); await sleep(60); } return; }
  if (!q.get('audit')) return;
  const out = [], errs = []; window.addEventListener('error', e => errs.push(e.message));
  for (const c of Lab.TOC) {
    Lab._def = null; location.hash = c.id; await sleep(900); const def = Lab._def; if (!def) { out.push(c.id + ' NOT LOADED'); continue; }
    for (let i = 0; i < def.stations.length; i++) {
      Lab._go(i); await sleep(120);
      const s = def.stations[i], tmp = document.createElement('div'); tmp.innerHTML = s.body || '';
      const want = tmp.textContent.replace(/\s+/g, ''), steps = [...document.querySelectorAll('.stepcard .step')];
      const got = steps.map(x => x.textContent).join('').replace(/\s+/g, '');
      const visible = steps.filter(x => !x.hidden).length, bodyOk = [...tmp.childNodes].every(n => n.nodeType === 1 || !n.textContent.trim());
      const reads = steps.filter(x => /^The idea/.test(x.textContent)).map(x => x.textContent.trim().split(/\s+/).length);
      let clicks = 0; while (!/Next station|cheat sheet/.test(document.querySelector('.stepnav .btn:last-child').textContent) && clicks < 30) { document.querySelector('.stepnav .btn:last-child').click(); clicks++; }
      const bad = visible !== 1 || !bodyOk || clicks !== steps.length - 1 || !got.includes(want.slice(0, 40));
      out.push((bad ? 'BAD ' : 'ok ') + c.id + '/' + s.id + ' steps=' + steps.length + ' visible=' + visible + ' clicks=' + clicks + ' bareText=' + !bodyOk + ' readWords=' + reads.join(','));
    }
  }
  document.body.innerHTML = ''; const pre = document.createElement('pre'); pre.id = 'flow'; pre.textContent = JSON.stringify({ errors: errs, bad: out.filter(x => x.startsWith('BAD')), n: out.length, sample: out.filter((x, i) => i % 9 === 0) }, null, 1); document.body.append(pre);
})();
