/* Test only. Drives headless Chrome in real time (animation frames tick normally). Needs the static server on :8765.
     node test/run.mjs play ch05
         plays every experiment through test/play-ch05.js and prints the report (takes a few minutes)
     node test/run.mjs shot 'index.html#ch05-2' /abs/out.png [width=1360] [height=1100] [waitMs=1500] ['js'] ['more js'] ...
         screenshot. Each optional JS string runs in the page in turn before the shot (1.2 s apart, so one may reload) and may be async, for example:
         "document.querySelector('.stepnav .btn:last-child').click()"   or   "localStorage.clear()"
     node test/run.mjs eval 'index.html#ch05-2' 'js expression'   prints the (awaited) value as JSON */
import { spawn } from 'node:child_process';
import { mkdtempSync, readFileSync, existsSync, writeFileSync, rmSync } from 'node:fs';
import { join } from 'node:path';
const CHROME = '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', BASE = 'http://localhost:8765/';
const [cmd, a, b, c, d, e, f] = process.argv.slice(2);
const udd = mkdtempSync(join(import.meta.dirname, '.tmp-')), sleep = ms => new Promise(r => setTimeout(r, ms));
const chrome = spawn(CHROME, ['--headless=new', '--enable-unsafe-swiftshader', '--hide-scrollbars', '--remote-debugging-port=0', '--user-data-dir=' + udd, '--window-size=1360,1100', 'about:blank'], { stdio: 'ignore' });
let code = 0;
try {
  let port; for (let i = 0; i < 150 && !port; i++) { await sleep(100); const p = join(udd, 'DevToolsActivePort'); if (existsSync(p)) port = readFileSync(p, 'utf8').split('\n')[0]; }
  const tabs = await (await fetch('http://127.0.0.1:' + port + '/json')).json();
  const ws = new WebSocket(tabs.find(t => t.type === 'page').webSocketDebuggerUrl); await new Promise((r, x) => { ws.onopen = r; ws.onerror = x; });
  let id = 0; const pending = new Map();
  ws.onmessage = m => { const msg = JSON.parse(m.data); if (pending.has(msg.id)) { pending.get(msg.id)(msg); pending.delete(msg.id); } };
  const send = (method, params) => new Promise(r => { pending.set(++id, r); ws.send(JSON.stringify({ id, method, params: params || {} })); });
  const run = async expr => { const r = (await send('Runtime.evaluate', { expression: expr, awaitPromise: true, returnByValue: true })).result; if (!r) return;   /* the page navigated away mid-call */ if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception.description || r.exceptionDetails.text); return r.result.value; };
  const open = async (url, w, h) => { await send('Emulation.setDeviceMetricsOverride', { width: w, height: h, deviceScaleFactor: 1, mobile: false }); await send('Page.enable'); await send('Page.navigate', { url: /^https?:/.test(url) ? url : BASE + url }); };
  if (cmd === 'play') {
    await open('play.html#' + a, 1360, 1100); let out;
    for (let i = 0; i < 900 && !out; i++) { await sleep(1000); out = await run("(document.querySelector('#play') || {}).textContent || ''").catch(() => ''); }
    console.log(out || 'TIMEOUT: no report after 15 minutes'); if (!out || !/"fail": \[\]/.test(out)) code = 1;
  } else if (cmd === 'shot') {
    await open(a, +c || 1360, +d || 1100); await sleep(+e || 1500);
    for (const js of process.argv.slice(8)) { await run('(async () => { ' + js + ' })()'); await sleep(1200); }   // several scripts run in turn, so one may reload the page
    writeFileSync(b, Buffer.from((await send('Page.captureScreenshot', { format: 'png' })).result.data, 'base64')); console.log('saved ' + b);
  } else if (cmd === 'eval') {
    await open(a, 1360, 1100); await sleep(1500); console.log(JSON.stringify(await run('(async () => (' + b + '))()'), null, 1));
  } else { console.log('usage: play <chNN> | shot <url> <out.png> [w] [h] [waitMs] [js] | eval <url> <js>'); code = 2; }
  ws.close();
} catch (err) { console.error(String(err && err.stack || err)); code = 1; }
chrome.kill(); await sleep(300); try { rmSync(udd, { recursive: true, force: true }); } catch (x) { /* chrome still letting go */ }
process.exit(code);
