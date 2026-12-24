/* Write-Ahead Lab: shell, progress and the simulation toolkit.

   HOW A CHAPTER FILE WORKS  (chapters/chNN.js, a classic script, no modules, no imports)

   Lab.chapter({
     id: 'ch05',                       // must match the entry in TOC below
     stations: [
       {
         id: 'leader',                 // unique in the chapter, never rename (progress is keyed on it)
         title: 'One writer, many readers',
         body: `<p>HTML prose. Classes: .term (key term), .aside (side note),
                .vs (grid of option cards: <div><h4>Name</h4><ul><li class="good">..</li><li class="bad">..</li></ul></div>).</p>`,
         more: `<p>Optional. Detail and trade-off grids, folded away under "Go deeper".</p>`,
         tasks: [{ id: 'write3', text: 'Write three values',      // experiments; tick with lab.done('write3')
                   predict: { q: 'Asked before the reader tries it', options: ['a', 'b'], answer: 0, why: 'Shown once the experiment is done.' },  // optional
                   hint: 'Exact clicks, shown on request.',        // optional
                   cue: 'Write a value' }],                        // optional: control(s) to ring while this experiment is open. A string or array of:
                                                                   // a button text, a slider/toggle/choice label, a [data-cue] value, or 'canvas'. End with * to match a prefix.
         check: { q: 'Question', options: ['a', 'b', 'c'], answer: 1, why: 'Shown once answered right.' },  // optional
         takeaway: 'One sentence to remember.',                    // optional
         sim(stage, lab) { ... }       // build the interactive part into `stage` using the `lab` toolkit
       },
       {
         id: 'boss', kind: 'challenge', title: '...', body: '<p>Brief.</p>',
         levels: [{ id: 'a', title: 'Payments ledger' }],          // each level is worth 3 stars
         sim(stage, lab) { ... lab.score(stars, 'message', 'a') }
       }
     ]
   });

   THE `lab` TOOLKIT (everything made through it is cleaned up when the reader leaves the station)

   lab.canvas({ height, draw(ctx, w, h, t, dt), onDown(x, y), onMove(x, y), onUp(x, y), onClick(x, y) })
        2D canvas, redrawn every frame, cleared for you. Units are CSS pixels. height may be a number or w => number.
        Returns { el, ctx, w, h }.
   lab.scene3d({ height, camera: [x,y,z], target: [x,y,z], grid, zoom })
        Three.js scene with orbit drag. Returns null when WebGL is missing (it prints a message; just `return`).
        s.box({size,pos,color,opacity}) s.sphere({r,pos,color}) s.cyl({r,h,pos,color}) s.line(a, b, {color})
        s.label(text, target, {tone, dy})  -> { set(text), tone(name), setTarget(t), remove() }   target: [x,y,z] or a mesh
        s.packet({from, to, color, dur, arc, r, onArrive})   from/to: [x,y,z] or a mesh
        s.onFrame((t, dt) => {})   s.onPick(meshes | () => meshes, (mesh) => {})   s.setColor(mesh, color)   s.remove(obj)
        s.THREE, s.scene, s.camera for anything else. Colors: a theme token name ('accent', 'ok', ...) or any CSS hex.
   lab.controls()  -> bar: .button(label, fn, kind?) .slider(label, {min,max,step,value,fmt}, fn) .toggle(label, value, fn)
                           .choice(label, [{value,label}], value, fn)   (slider/toggle/choice return { value, set(v) })
   lab.tiles()     -> .tile(label, initial) -> { set(text, tone) }      tone: 'ok' | 'warn' | 'bad' | 'accent' | ''
   lab.log()       -> { add(text, tone), clear() }
   lab.note(html)  -> { set(html) }    one line of explanation under the sim
   lab.panel(title, html) -> element   a titled box for results, requirement lists (<ul class="reqs"><li class="pass|fail">)
   lab.packets()   -> 2D message helper: .send({from:{x,y}, to:{x,y}, dur, color, label, lost, onArrive, onLost}) .update(dt) .draw(ctx)
   lab.after(seconds, fn)  lab.every(seconds, fn)  lab.onDestroy(fn)
   lab.done(taskId)                      tick an experiment (idempotent)
   lab.score(stars 0..3, message, levelId)   record a challenge result (best score is kept)
   lab.theme()     -> { bg, panel, panel2, ink, muted, line, accent, accent2, hot, ok, warn, bad }  (CSS colors, live)
   Lab.draw        -> node, arrow, rrect, box, text, wrap, pill   (2D helpers, see below)
   Lab.ease(t)  Lab.lerp(a, b, t)  Lab.clamp(v, lo, hi)
   Lab.rng(seed)   -> seeded random: r(), r.int(a, b), r.pick(array)
   Lab.el(tag, attrs, children)          DOM helper: attrs.class, .html, .text, .style{}, .onclick ...
*/
(function () {
  'use strict';
  const Lab = (window.Lab = {});
  const STORE = 'writeahead.progress.v1';

  const PARTS = [
    { name: 'One machine', sub: 'what a single node has to get right' },
    { name: 'Many machines', sub: 'what breaks when data lives in more than one place' },
    { name: 'Pipelines', sub: 'turning one dataset into another' }
  ];
  const TOC = [
    { id: 'ch01', part: 0, title: 'What good looks like', blurb: 'Faults, load and tail latency. What reliable, scalable and maintainable mean when you can measure them.',
      when: 'Launch week', story: 'Stagelark sells tickets for small club shows from one server in a closet. Friday is its first big on-sale, and nobody knows how much traffic the site can take or what will break first. You are the first engineer on call.' },
    { id: 'ch02', part: 0, title: 'Shapes of data', blurb: 'Tables, documents and graphs. The same facts cost very different amounts to query depending on the shape.',
      when: 'Month 2', story: 'Stagelark now keeps fans, artists, venues, shows, seats and orders, plus who follows which artist. The same facts can be stored as tables, documents or a graph. Each shape makes some questions cheap and others painful.' },
    { id: 'ch03', part: 0, title: 'How databases remember', blurb: 'Append-only logs, hash indexes, LSM-trees, B-trees and column stores, built up one piece at a time.',
      when: 'Month 3', story: 'Every order is a write the database has to find again later. Seat lookups are getting slower as the data grows, so you open the lid to see how a storage engine remembers things.' },
    { id: 'ch04', part: 0, title: 'Formats that survive change', blurb: 'Encoding bytes so that old code and new code can keep talking during a rolling upgrade.',
      when: 'Month 5', story: 'The phone app ships. Fans update when they feel like it, so three app versions and two server versions talk to each other at once. Nothing may break in the middle of an upgrade.' },
    { id: 'ch05', part: 1, title: 'Replication', blurb: 'Leaders, followers, lag, failover and quorums. Keeping copies in step, and what happens when they are not.',
      when: 'Month 8', story: 'The one database server died on a Saturday night and took every door scanner with it. Never again. Stagelark is getting copies of its data on several machines.' },
    { id: 'ch06', part: 1, title: 'Partitioning', blurb: 'Splitting data across nodes, hot keys, rebalancing and finding the right shard.',
      when: 'Year 1', story: 'The orders no longer fit on one machine. You split them across nodes, a week before a stadium tour sends most of the traffic to a single show.' },
    { id: 'ch07', part: 1, title: 'Transactions', blurb: 'Race conditions you can cause on purpose, and the isolation level that stops each one.',
      when: 'Year 1, tour on-sale', story: 'Two fans were sold seat 14C for the same night. Support has both of them on the phone. You go looking for the race, and for the isolation level that stops it.' },
    { id: 'ch08', part: 1, title: 'When the network lies', blurb: 'Lost packets, drifting clocks and paused processes. Why a node cannot trust what it thinks it knows.',
      when: 'Year 2', story: 'Stagelark runs in two data centers. Links drop, clocks disagree and processes freeze in the middle of a request. Every node has to act on what it believes, and that belief may be out of date.' },
    { id: 'ch09', part: 1, title: 'Agreeing on one truth', blurb: 'Linearizability, ordering, two-phase commit and consensus.',
      when: 'Year 2', story: 'One seat, one owner. One username, one fan. Some facts need every node to agree, even while machines fail. You find out what that agreement costs.' },
    { id: 'ch10', part: 2, title: 'Batch processing', blurb: 'Pipes, MapReduce, joins and dataflow engines. Crunching the whole pile at once.',
      when: 'Year 3', story: 'Promoters want numbers every morning: sales per show, no-shows, which fans come back. Getting them means crunching a year of logs overnight.' },
    { id: 'ch11', part: 2, title: 'Stream processing', blurb: 'Logs, change capture, event time and windows. Data that never stops arriving.',
      when: 'Year 3', story: 'Overnight is too slow. The live seat map, fraud alerts and “almost sold out” emails need an answer within seconds of each event.' },
    { id: 'ch12', part: 2, title: 'Putting it together', blurb: 'Derived data, end-to-end correctness and designing a whole system from parts.',
      when: 'Year 4', story: 'Database, search index, cache, warehouse, streams. Stagelark is now many systems that each hold a version of the same facts. Your last job is keeping them honest with each other.' }
  ];
  TOC.forEach((c, i) => { c.num = i + 1; c.off = String(i + 1).padStart(4, '0'); });
  Lab.TOC = TOC;

  /* ---------- DOM helper ---------- */
  function el(tag, attrs, kids) {
    const n = document.createElement(tag);
    if (attrs) for (const k in attrs) {
      const v = attrs[k];
      if (v == null || v === false) continue;
      if (k === 'class') n.className = v;
      else if (k === 'html') n.innerHTML = v;
      else if (k === 'text') n.textContent = v;
      else if (k === 'style' && typeof v === 'object') Object.assign(n.style, v);
      else if (k.slice(0, 2) === 'on') n.addEventListener(k.slice(2), v);
      else n.setAttribute(k, v === true ? '' : v);
    }
    if (kids != null) (Array.isArray(kids) ? kids : [kids]).forEach(c => { if (c != null) n.append(c.nodeType ? c : document.createTextNode(String(c))); });
    return n;
  }
  Lab.el = el;

  /* ---------- progress (one browser only, may be unavailable) ---------- */
  let state = {};
  try { state = JSON.parse(localStorage.getItem(STORE)) || {}; } catch (e) { state = {}; }
  function save() { try { localStorage.setItem(STORE, JSON.stringify(state)); } catch (e) { /* private mode */ } }
  function prog(id) { return state[id] || (state[id] = { tasks: {}, stars: {} }); }
  function sum(o) { let n = 0; for (const k in o) n += o[k]; return n; }
  function stats(id) {
    const p = state[id] || { tasks: {}, stars: {} };
    const stars = sum(p.stars), tasks = Object.keys(p.tasks).length;
    const levels = p.lv || 0, starred = Object.keys(p.stars).filter(k => p.stars[k] > 0).length;
    return { tasks, stars, tt: p.tt || 0, st: p.st || 0, started: tasks + stars > 0 || !!p.at, committed: levels > 0 && starred >= levels };
  }
  function xp() { return TOC.reduce((n, c) => { const s = stats(c.id); return n + s.tasks * 10 + s.stars * 40; }, 0); }
  const RANKS = [[0, 'New on call'], [150, 'Junior operator'], [500, 'Replica wrangler'], [1100, 'Partition tamer'], [1900, 'Consensus keeper'], [2900, 'Principal of uptime']];
  function rank(x) { let r = RANKS[0][1]; RANKS.forEach(k => { if (x >= k[0]) r = k[1]; }); return r; }

  /* ---------- theme ---------- */
  let themeCache = null;
  const TOKENS = ['bg', 'panel', 'panel2', 'ink', 'muted', 'line', 'accent', 'accent-ink', 'accent2', 'hot', 'ok', 'warn', 'bad'];
  function theme() {
    if (themeCache) return themeCache;
    const cs = getComputedStyle(document.documentElement), t = {};
    TOKENS.forEach(k => { t[k] = cs.getPropertyValue('--' + k).trim() || '#888888'; });
    t.display = cs.getPropertyValue('--display').trim(); t.body = cs.getPropertyValue('--body').trim(); t.mono = cs.getPropertyValue('--mono').trim();
    return (themeCache = t);
  }
  Lab.theme = theme;
  try {
    matchMedia('(prefers-color-scheme: dark)').addEventListener('change', () => { themeCache = null; });
    new MutationObserver(() => { themeCache = null; }).observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });
  } catch (e) { /* old browser */ }

  /* ---------- seeded random ---------- */
  Lab.rng = function (seed) {
    let a = (seed || 1) >>> 0;
    const r = function () { a |= 0; a = (a + 0x6D2B79F5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
    r.int = (lo, hi) => lo + Math.floor(r() * (hi - lo + 1));
    r.pick = arr => arr[Math.floor(r() * arr.length)];
    return r;
  };

  /* ---------- 2D drawing helpers ---------- */
  function font(size, o) { o = o || {}; const t = theme(); return (o.weight || 500) + ' ' + size + 'px ' + (o.mono === false ? (o.display ? t.display : t.body) : t.mono); }
  const draw = (Lab.draw = {
    font,
    /* rounded rectangle path (call ctx.fill()/stroke() after) */
    rrect(ctx, x, y, w, h, r) {
      r = Math.min(r == null ? 6 : r, w / 2, h / 2);
      ctx.beginPath(); ctx.moveTo(x + r, y); ctx.arcTo(x + w, y, x + w, y + h, r); ctx.arcTo(x + w, y + h, x, y + h, r); ctx.arcTo(x, y + h, x, y, r); ctx.arcTo(x, y, x + w, y, r); ctx.closePath();
    },
    /* text(ctx, 'hi', x, y, {size, color, align, baseline, weight, mono:false for body font}) */
    text(ctx, s, x, y, o) {
      o = o || {};
      ctx.font = font(o.size || 12, o); ctx.fillStyle = theme()[o.color] || o.color || theme().ink;
      ctx.textAlign = o.align || 'center'; ctx.textBaseline = o.baseline || 'middle'; ctx.fillText(s, x, y);
    },
    /* node(ctx, x, y, r, {fill, stroke, label, sub, dead, ring}) a round machine with a label inside and a caption under it */
    node(ctx, x, y, r, o) {
      o = o || {}; const t = theme();
      ctx.save();
      if (o.ring) { ctx.beginPath(); ctx.arc(x, y, r + 5, 0, 7); ctx.strokeStyle = t[o.ring] || o.ring; ctx.lineWidth = 2; ctx.stroke(); }
      ctx.beginPath(); ctx.arc(x, y, r, 0, 7);
      ctx.fillStyle = o.dead ? t.panel2 : (t[o.fill] || o.fill || t.panel); ctx.fill();
      ctx.lineWidth = 2; ctx.strokeStyle = o.dead ? t.bad : (t[o.stroke] || o.stroke || t.ink);
      if (o.dead) ctx.setLineDash([4, 4]);
      ctx.stroke(); ctx.setLineDash([]);
      if (o.dead) { ctx.beginPath(); ctx.moveTo(x - r * .4, y - r * .4); ctx.lineTo(x + r * .4, y + r * .4); ctx.moveTo(x + r * .4, y - r * .4); ctx.lineTo(x - r * .4, y + r * .4); ctx.strokeStyle = t.bad; ctx.stroke(); }
      else if (o.label != null) draw.text(ctx, o.label, x, y + 1, { size: o.size || 12, weight: 600, color: o.ink || 'ink' });
      if (o.sub != null) draw.text(ctx, o.sub, x, y + r + 13, { size: 11, color: o.dead ? 'bad' : 'muted' });
      ctx.restore();
    },
    /* arrow(ctx, x1, y1, x2, y2, {color, width, dash, head:false}) */
    arrow(ctx, x1, y1, x2, y2, o) {
      o = o || {}; const t = theme();
      ctx.save(); ctx.strokeStyle = ctx.fillStyle = t[o.color] || o.color || t.line; ctx.lineWidth = o.width || 1.5;
      if (o.dash) ctx.setLineDash(o.dash);
      ctx.beginPath(); ctx.moveTo(x1, y1); ctx.lineTo(x2, y2); ctx.stroke(); ctx.setLineDash([]);
      if (o.head !== false) { const a = Math.atan2(y2 - y1, x2 - x1), s = 7; ctx.beginPath(); ctx.moveTo(x2, y2); ctx.lineTo(x2 - s * Math.cos(a - .4), y2 - s * Math.sin(a - .4)); ctx.lineTo(x2 - s * Math.cos(a + .4), y2 - s * Math.sin(a + .4)); ctx.closePath(); ctx.fill(); }
      ctx.restore();
    },
    /* box(ctx, x, y, w, h, {fill, stroke, label, sub, r, ink, size, dash, width}) labelled rectangle, x,y = top-left */
    box(ctx, x, y, w, h, o) {
      o = o || {}; const t = theme();
      ctx.save(); draw.rrect(ctx, x, y, w, h, o.r == null ? 6 : o.r);
      ctx.fillStyle = t[o.fill] || o.fill || t.panel; ctx.fill();
      if (o.stroke !== false) { if (o.dash) ctx.setLineDash(o.dash); ctx.lineWidth = o.width || 1.5; ctx.strokeStyle = t[o.stroke] || o.stroke || t.line; ctx.stroke(); }
      ctx.restore();
      if (o.label != null) draw.text(ctx, o.label, x + w / 2, y + h / 2 + (o.sub != null ? -6 : 1), { size: o.size || 12, weight: 600, color: o.ink || 'ink' });
      if (o.sub != null) draw.text(ctx, o.sub, x + w / 2, y + h / 2 + 9, { size: 10.5, color: o.subInk || 'muted' });
    },
    /* wrap(ctx, 'long text', x, y, maxWidth, lineHeight, {size, color, align}) word-wrapped text from the top line; returns the y after the last line */
    wrap(ctx, s, x, y, maxW, lh, o) {
      o = o || {}; ctx.font = font(o.size || 12, o); const words = String(s).split(' '); let line = '';
      const put = () => { draw.text(ctx, line, x, y, Object.assign({ align: 'left', baseline: 'top' }, o)); y += lh || 16; };
      words.forEach(wd => { const next = line ? line + ' ' + wd : wd; ctx.font = font(o.size || 12, o); if (ctx.measureText(next).width > maxW && line) { put(); line = wd; } else line = next; });
      if (line) put();
      return y;
    },
    /* pill(ctx, 'v3', x, y, {bg, fg, size}) small rounded tag centred on x,y; returns its width */
    pill(ctx, s, x, y, o) {
      o = o || {}; const t = theme(), size = o.size || 11;
      ctx.font = font(size, { weight: 600 }); const w = ctx.measureText(s).width + 12, h = size + 9;
      draw.rrect(ctx, x - w / 2, y - h / 2, w, h, h / 2); ctx.fillStyle = t[o.bg] || o.bg || t.panel2; ctx.fill();
      if (o.stroke) { ctx.strokeStyle = t[o.stroke] || o.stroke; ctx.lineWidth = 1.5; ctx.stroke(); }
      draw.text(ctx, s, x, y + 0.5, { size, weight: 600, color: o.fg || 'ink' });
      return w;
    }
  });
  const ease = t => (t < .5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2);
  Lab.ease = ease;
  Lab.lerp = (a, b, t) => a + (b - a) * t;
  Lab.clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));

  /* ---------- toast ---------- */
  let toastTimer = 0;
  function toast(msg) {
    const t = document.getElementById('toast'); if (!t) return;
    t.textContent = msg; t.classList.add('show'); clearTimeout(toastTimer);
    toastTimer = setTimeout(() => t.classList.remove('show'), 2200);
  }
  function starsHTML(n, max) { let s = ''; for (let i = 0; i < max; i++) s += i < n ? '<b>★</b>' : '★'; return s; }

  /* ---------- the per-station toolkit ---------- */
  function makeLab(ch, st, stage, hooks) {
    const bin = [];
    const lab = { el, theme, draw, onDestroy: fn => bin.push(fn) };

    lab.done = function (taskId) {
      const p = prog(ch.id), key = st.id + '.' + taskId;
      if (p.tasks[key]) return;
      p.tasks[key] = 1; save(); hooks.task(taskId); toast('Experiment done  +10 XP');
    };
    lab.score = function (stars, msg, levelId) {
      stars = Math.max(0, Math.min(3, Math.round(stars)));
      const p = prog(ch.id), key = st.id + '.' + (levelId || 'main'), best = p.stars[key] || 0;
      if (stars > best) { p.stars[key] = stars; save(); toast('★'.repeat(stars) + '  +' + (stars - best) * 40 + ' XP'); }
      hooks.star(levelId || 'main', Math.max(stars, best));
      return stars;
    };
    lab.after = function (sec, fn) { const id = setTimeout(fn, sec * 1000); bin.push(() => clearTimeout(id)); return id; };
    lab.every = function (sec, fn) { const id = setInterval(fn, sec * 1000); bin.push(() => clearInterval(id)); return id; };

    lab.canvas = function (o) {
      const wrap = el('div', { class: 'sim-canvas-wrap' });
      const c = el('canvas', { class: 'sim-canvas', role: 'img', 'aria-label': o.label || st.title + ' simulation' });
      wrap.append(c); (o.parent || stage).append(wrap);
      const ctx = c.getContext('2d');
      let w = 0, h = 0, dpr = 1, raf = 0, last = 0, t = 0, dead = false;
      function size() {
        dpr = Math.min(window.devicePixelRatio || 1, 2); w = wrap.clientWidth || 600;
        h = typeof o.height === 'function' ? o.height(w) : (o.height || 360);
        c.style.height = h + 'px'; c.width = Math.round(w * dpr); c.height = Math.round(h * dpr);
      }
      const ro = new ResizeObserver(size); ro.observe(wrap); size();
      function frame(now) {
        if (dead) return;
        raf = requestAnimationFrame(frame);
        const dt = Math.min(Math.max((now - last) / 1000 || 0, 0), 0.05); last = now; t += dt;
        ctx.setTransform(dpr, 0, 0, dpr, 0, 0); ctx.clearRect(0, 0, w, h);
        try { o.draw(ctx, w, h, t, dt); } catch (e) { dead = true; console.error(e); wrap.replaceWith(el('p', { class: 'sim-error', text: 'Simulation stopped: ' + e.message })); }
      }
      raf = requestAnimationFrame(frame);
      const pos = e => { const r = c.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top]; };
      const bind = (type, fn) => { if (fn) c.addEventListener(type, e => { const p = pos(e); fn(p[0], p[1], e); }); };
      if (o.onMove && o.onDown) c.addEventListener('pointerdown', e => { try { c.setPointerCapture(e.pointerId); } catch (x) { /* synthetic event */ } });
      bind('pointerdown', o.onDown); bind('pointermove', o.onMove); bind('pointerup', o.onUp); bind('click', o.onClick);
      if (o.onDown || o.onClick) c.style.cursor = 'pointer';
      bin.push(() => { dead = true; cancelAnimationFrame(raf); ro.disconnect(); });
      return { el: c, ctx, get w() { return w; }, get h() { return h; } };
    };

    lab.packets = function () {
      const list = [];
      return {
        list,
        send(p) { p.t = 0; p.dur = p.dur || 0.8; list.push(p); return p; },
        update(dt) {
          for (let i = list.length - 1; i >= 0; i--) {
            const p = list[i]; p.t += dt / p.dur;
            if (p.lost != null && p.t >= p.lost) { list.splice(i, 1); if (p.onLost) p.onLost(p); }
            else if (p.t >= 1) { list.splice(i, 1); if (p.onArrive) p.onArrive(p); }
          }
        },
        draw(ctx) {
          const t = theme();
          list.forEach(p => {
            const k = ease(Math.min(p.t, 1)), x = p.from.x + (p.to.x - p.from.x) * k, y = p.from.y + (p.to.y - p.from.y) * k;
            ctx.beginPath(); ctx.arc(x, y, p.r || 5, 0, 7); ctx.fillStyle = t[p.color] || p.color || t.hot; ctx.fill();
            if (p.label) draw.text(ctx, p.label, x, y - 12, { size: 10.5, color: 'muted' });
          });
        },
        clear() { list.length = 0; }
      };
    };

    lab.controls = function (parent) {
      const bar = el('div', { class: 'ctl' }); (parent || stage).append(bar);
      let uid = 0; const idFor = () => 'c-' + st.id + '-' + bar.parentNode.children.length + '-' + uid++;
      return {
        el: bar,
        button(label, fn, kind) { const b = el('button', { class: 'btn' + (kind ? ' ' + kind : ''), type: 'button', text: label, onclick: () => fn(b) }); bar.append(b); return b; },
        slider(label, o, fn) {
          const fmt = o.fmt || (v => v), out = el('output', { text: fmt(o.value) });
          const inp = el('input', { type: 'range', id: idFor(), min: o.min, max: o.max, step: o.step || 1, value: o.value });
          inp.addEventListener('input', () => { out.textContent = fmt(+inp.value); if (fn) fn(+inp.value); });
          bar.append(el('label', null, [label, inp, out]));
          return { el: inp, get value() { return +inp.value; }, set(v) { inp.value = v; out.textContent = fmt(+inp.value); } };
        },
        toggle(label, value, fn) {
          const inp = el('input', { type: 'checkbox', id: idFor() }); inp.checked = !!value;
          inp.addEventListener('change', () => fn && fn(inp.checked));
          bar.append(el('label', null, [inp, label]));
          return { el: inp, get value() { return inp.checked; }, set(v) { inp.checked = !!v; } };
        },
        choice(label, opts, value, fn) {
          const seg = el('div', { class: 'seg', role: 'group', 'aria-label': label || 'options' }); let cur = value;
          const paint = () => [...seg.children].forEach((b, i) => b.setAttribute('aria-pressed', String(opts[i].value === cur)));
          opts.forEach(op => seg.append(el('button', { type: 'button', text: op.label, onclick: () => { if (cur === op.value) return; cur = op.value; paint(); if (fn) fn(cur); } })));
          paint(); bar.append(label ? el('label', null, [label, seg]) : seg);
          return { el: seg, get value() { return cur; }, set(v) { cur = v; paint(); } };
        }
      };
    };
    lab.tiles = function (parent) {
      const box = el('div', { class: 'tiles' }); (parent || stage).append(box);
      return { el: box, tile(label, initial) { const b = el('b', { text: initial == null ? '–' : initial }), t = el('div', { class: 'tile' }, [el('small', { text: label }), b]); box.append(t); return { el: t, set(v, tone) { b.textContent = v; t.className = 'tile' + (tone ? ' ' + tone : ''); } }; } };
    };
    lab.log = function (o) {
      const box = el('div', { class: 'simlog', 'aria-live': 'off' }); ((o && o.parent) || stage).append(box);
      const max = (o && o.max) || 40;
      return { el: box, add(text, tone) { box.append(el('div', { class: tone || '', text })); while (box.children.length > max) box.firstChild.remove(); box.scrollTop = box.scrollHeight; }, clear() { box.innerHTML = ''; } };
    };
    lab.note = function (html, parent) { const p = el('p', { class: 'note', html: html || '' }); (parent || stage).append(p); return { el: p, set(h) { p.innerHTML = h; } }; };
    lab.panel = function (title, html, parent) { const p = el('div', { class: 'panel' }); if (title) p.append(el('h4', { text: title })); const b = el('div', { html: html || '' }); p.append(b); (parent || stage).append(p); p.body = b; return p; };

    lab.scene3d = function (o) {
      o = o || {};
      const T = window.THREE, wrap = el('div', { class: 'sim-3d' });
      wrap.style.height = (o.height || 420) + 'px'; (o.parent || stage).append(wrap);
      let renderer;
      try { if (!T) throw new Error('no three'); renderer = new T.WebGLRenderer({ antialias: true, alpha: true }); }
      catch (e) { wrap.style.height = 'auto'; wrap.append(el('p', { class: 'sim-error', text: 'This 3D view needs WebGL, which is turned off in this browser. The other stations still work.' })); return null; }
      renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
      const overlay = el('div', { class: 'sim-3d-labels' });
      wrap.append(renderer.domElement, overlay, el('div', { class: 'sim-3d-hint', text: 'drag to rotate' }));
      const th = theme(), scene = new T.Scene(), camera = new T.PerspectiveCamera(o.fov || 40, 1, 0.1, 500);
      camera.position.set.apply(camera.position, o.camera || [8, 7, 10]);
      const controls = new T.OrbitControls(camera, renderer.domElement);
      controls.target.set.apply(controls.target, o.target || [0, 0, 0]);
      controls.enableDamping = true; controls.enablePan = false; controls.enableZoom = !!o.zoom; controls.maxPolarAngle = Math.PI * 0.49;
      scene.add(new T.HemisphereLight(0xffffff, 0x7f8db0, 0.95));
      const sun = new T.DirectionalLight(0xffffff, 0.65); sun.position.set(5, 10, 6); scene.add(sun);
      const col = c => new T.Color(th[c] || c || th.accent);
      if (o.grid !== false) { const g = new T.GridHelper(o.gridSize || 24, o.gridSize || 24, col('line'), col('line')); g.material.transparent = true; g.material.opacity = 0.55; g.position.y = o.gridY || 0; scene.add(g); }
      const mat = (c, op) => new T.MeshStandardMaterial({ color: col(c), roughness: 0.6, metalness: 0.05, transparent: op != null && op < 1, opacity: op == null ? 1 : op });
      const vec = p => (p && p.isObject3D ? p.getWorldPosition(new T.Vector3()) : new T.Vector3(p[0], p[1], p[2]));
      const add = (geo, a) => { a = a || {}; const m = new T.Mesh(geo, mat(a.color || 'accent', a.opacity)); if (a.pos) m.position.set(a.pos[0], a.pos[1], a.pos[2]); (a.parent || scene).add(m); return m; };
      const frames = [], labels = [], packets = [];
      let dead = false, raf = 0, last = 0, t = 0;
      const s = {
        THREE: T, scene, camera, renderer, controls, el: wrap, color: col, vec,
        box: a => add(new T.BoxGeometry((a.size || [1, 1, 1])[0], (a.size || [1, 1, 1])[1], (a.size || [1, 1, 1])[2]), a),
        sphere: a => add(new T.SphereGeometry(a.r || 0.3, 24, 16), a),
        cyl: a => add(new T.CylinderGeometry(a.r || 0.5, a.r2 == null ? (a.r || 0.5) : a.r2, a.h || 1, a.seg || 28), a),
        line(a, b, lo) {
          lo = lo || {};
          const geo = new T.BufferGeometry().setFromPoints([vec(a), vec(b)]);
          const ln = new T.Line(geo, new T.LineBasicMaterial({ color: col(lo.color || 'muted'), transparent: true, opacity: lo.opacity == null ? 0.7 : lo.opacity }));
          ln.setEnds = (p, q) => { geo.setFromPoints([vec(p), vec(q)]); };
          scene.add(ln); return ln;
        },
        setColor(m, c) { m.material.color.copy(col(c)); },
        label(text, target, lo) {
          lo = lo || {};
          const sp = el('span', { class: lo.tone || '', text }); overlay.append(sp);
          const L = { el: sp, target, dy: lo.dy || 0, set(v) { sp.textContent = v; }, tone(n) { sp.className = n || ''; }, setTarget(v) { L.target = v; }, remove() { sp.remove(); const i = labels.indexOf(L); if (i >= 0) labels.splice(i, 1); } };
          labels.push(L); return L;
        },
        packet(p) {
          const m = s.sphere({ r: p.r || 0.13, color: p.color || 'hot' }); m.material.emissive = col(p.color || 'hot'); m.material.emissiveIntensity = 0.5;
          const P = { m, p, t: 0 }; m.position.copy(vec(p.from)); packets.push(P); return P;
        },
        onFrame(fn) { frames.push(fn); },
        onPick(objs, cb) {
          const ray = new T.Raycaster(), v = new T.Vector2(); let sx = 0, sy = 0;
          const dom = renderer.domElement;
          dom.addEventListener('pointerdown', e => { sx = e.clientX; sy = e.clientY; });
          dom.addEventListener('pointerup', e => {
            if (Math.abs(e.clientX - sx) + Math.abs(e.clientY - sy) > 6) return;
            const r = dom.getBoundingClientRect(); v.set(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1);
            ray.setFromCamera(v, camera);
            const hit = ray.intersectObjects(typeof objs === 'function' ? objs() : objs, true)[0];
            if (hit) cb(hit.object, hit);
          });
        },
        remove(obj) { if (!obj) return; if (obj.parent) obj.parent.remove(obj); if (obj.geometry) obj.geometry.dispose(); if (obj.material) obj.material.dispose(); }
      };
      function size() { const w = wrap.clientWidth || 600, h = wrap.clientHeight || 420; renderer.setSize(w, h, false); camera.aspect = w / h; camera.updateProjectionMatrix(); }
      const ro = new ResizeObserver(size); ro.observe(wrap); size();
      const tmp = new T.Vector3();
      function frame(now) {
        if (dead) return;
        raf = requestAnimationFrame(frame);
        const dt = Math.min(Math.max((now - last) / 1000 || 0, 0), 0.05); last = now; t += dt;
        try {
          for (let i = packets.length - 1; i >= 0; i--) {
            const P = packets[i], p = P.p; P.t += dt / (p.dur || 0.8);
            const k = ease(Math.min(P.t, 1)), a = vec(p.from), b = vec(p.to);
            P.m.position.lerpVectors(a, b, k); P.m.position.y += Math.sin(k * Math.PI) * (p.arc == null ? 0.8 : p.arc);
            if (P.t >= 1) { packets.splice(i, 1); s.remove(P.m); if (p.onArrive) p.onArrive(p); }
          }
          frames.forEach(fn => fn(t, dt));
        } catch (e) { dead = true; console.error(e); overlay.append(el('p', { class: 'sim-error', text: 'Simulation stopped: ' + e.message })); return; }
        controls.update(); renderer.render(scene, camera);
        const w = wrap.clientWidth, h = wrap.clientHeight;
        labels.forEach(L => {
          tmp.copy(vec(L.target)); tmp.y += L.dy; tmp.project(camera);
          const hide = tmp.z > 1 || tmp.z < -1;
          L.el.style.display = hide ? 'none' : '';
          if (!hide) L.el.style.transform = 'translate(' + ((tmp.x * 0.5 + 0.5) * w).toFixed(1) + 'px,' + ((-tmp.y * 0.5 + 0.5) * h).toFixed(1) + 'px) translate(-50%,-50%)';
        });
      }
      raf = requestAnimationFrame(frame);
      bin.push(() => {
        dead = true; cancelAnimationFrame(raf); ro.disconnect(); controls.dispose();
        scene.traverse(ob => { if (ob.geometry) ob.geometry.dispose(); if (ob.material) ob.material.dispose(); });
        renderer.dispose(); try { renderer.forceContextLoss(); } catch (e) { /* already gone */ }
      });
      Lab._s3 = s;   // test hook: the newest 3D scene
      return s;
    };

    lab.destroy = () => { bin.splice(0).forEach(fn => { try { fn(); } catch (e) { console.error(e); } }); };
    return lab;
  }

  /* ---------- chapter registry and loading ---------- */
  const chapters = {}, waiting = {};
  Lab.chapter = function (def) {
    const p = prog(def.id); let tt = 0, lv = 0;
    def.stations.forEach(s => {
      tt += (s.tasks ? s.tasks.length : 0) + (s.check ? 1 : 0);
      if (s.kind === 'challenge') { if (!s.levels || !s.levels.length) s.levels = [{ id: 'main', title: s.title }]; lv += s.levels.length; }
    });
    p.tt = tt; p.lv = lv; p.st = lv * 3; save();
    chapters[def.id] = def;
    if (waiting[def.id]) { waiting[def.id](def); delete waiting[def.id]; }
  };
  function loadChapter(id) {
    return new Promise((resolve, reject) => {
      if (chapters[id]) return resolve(chapters[id]);
      waiting[id] = resolve;
      const s = el('script', { src: 'chapters/' + id + '.js' });
      s.onerror = () => reject(new Error('Could not load chapters/' + id + '.js'));
      s.onload = () => { if (!chapters[id]) reject(new Error(id + ' did not register itself')); };
      document.head.append(s);
    });
  }
  Lab.loadChapter = loadChapter;

  /* ---------- views ---------- */
  const app = document.getElementById('app');
  let current = null;   // { lab } of the mounted station
  let cleanupView = null;
  function clearView() {
    if (current) { current.lab.destroy(); current = null; }
    if (cleanupView) { cleanupView(); cleanupView = null; }
    app.innerHTML = '';
  }
  function topBar() {
    const x = xp(), committed = TOC.filter(c => stats(c.id).committed).length;
    return el('header', { class: 'top' }, [
      el('a', { class: 'brand', href: '#home', 'aria-label': 'Write-Ahead Lab, chapter log' }, [el('i', null, [el('b'), el('b'), el('b')]), 'write-ahead lab']),
      el('div', { class: 'meter', html: 'commit index <b>' + committed + '/12</b> &nbsp; <b>' + x + '</b> XP &nbsp; <b>' + rank(x) + '</b>' })
    ]);
  }

  function renderHome() {
    clearView(); document.title = 'Write-Ahead Lab';
    const wrap = el('div', { class: 'wrap' }); app.append(wrap); wrap.append(topBar());
    const next = TOC.find(c => !stats(c.id).committed) || TOC[0], started = TOC.some(c => stats(c.id).started);
    const fig = el('figure', { class: 'hero-sim' });
    wrap.append(el('section', { class: 'hero' }, [
      el('div', null, [
        el('p', { class: 'eyebrow', text: 'A playable workbook for data systems' }),
        el('h1', { html: 'Don\u2019t read about distributed systems. <em>Break one.</em>' }),
        el('p', { class: 'lede', text: 'Twelve chapters of simulations you can poke, crash and repair. You play the first engineer at Stagelark, a made-up ticketing startup, from one server in a closet to a platform in two data centers. Each chapter ends with an on-call challenge that scores what you can do. It follows the chapter order of Designing Data-Intensive Applications, so it works beside the book or on its own.' }),
        el('a', { class: 'btn primary big', href: '#' + next.id, text: (started ? 'Resume at chapter ' : 'Start with chapter ') + next.num + ': ' + next.title })
      ]),
      fig
    ]));
    heroSim(fig);
    if (TOC.some(c => stats(c.id).tasks > 0)) {
      const n = streak(), today = state._rev && state._rev.day === dayOf(Date.now());
      wrap.append(el('a', { class: 'revcard', href: '#review' }, [el('b', { text: '5-minute review' }), el('span', { text: 'Five questions from stations you have finished. Missed ones come back first.' }), el('i', { text: (n ? 'streak: ' + n + (n === 1 ? ' day' : ' days') : 'no streak yet') + (today ? ' · done today' : '') })]));
    }
    PARTS.forEach((part, pi) => {
      const list = TOC.filter(c => c.part === pi), n = list.filter(c => stats(c.id).committed).length;
      const ol = el('ol', { class: 'log' });
      wrap.append(el('details', { class: 'partbox', open: next.part === pi }, [
        el('summary', { class: 'part', html: '<b>Part ' + (pi + 1) + ' · ' + part.name + '</b><span># ' + part.sub + '</span><i>' + (n ? n + ' of ' + list.length + ' committed' : list.length + ' chapters') + '</i>' }), ol]));
      list.forEach(c => {
        const s = stats(c.id);
        const pill = s.committed ? '<span class="pill ok">committed</span>' : s.started ? '<span class="pill accent">in progress</span>' : c === next ? '<span class="pill accent">up next</span>' : '<span class="pill">not started</span>';
        const detail = s.started && s.tt ? '<span>' + s.tasks + '/' + s.tt + ' experiments</span><span class="stars" aria-label="' + s.stars + ' of ' + s.st + ' stars">★ ' + s.stars + '/' + s.st + '</span>' : '';
        ol.append(el('li', null, el('a', { class: 'entry' + (s.committed ? ' committed' : ''), href: '#' + c.id }, [
          el('span', { class: 'off', text: c.off }),
          el('div', null, [el('h3', { text: c.title }), el('p', { text: c.blurb })]),
          el('div', { class: 'st', html: detail + pill })
        ])));
      });
    });
    wrap.append(el('p', { class: 'foot', html: 'An unofficial study companion. Every explanation, example and simulation here is original. The chapter order follows <em>Designing Data-Intensive Applications</em> by Martin Kleppmann (O\u2019Reilly, 2017), which is well worth reading alongside. Progress is saved in this browser only.' }));
  }

  /* small always-on cluster for the home page: click a node to crash or revive it */
  function heroSim(fig) {
    const fake = makeLab({ id: '_home' }, { id: 'hero', title: 'Replication preview' }, fig, { task() {}, star() {} });
    fake.done = fake.score = () => {};
    const nodes = [], net = fake.packets(); let acc = 0, seq = 0;
    for (let i = 0; i < 5; i++) nodes.push({ x: 0, y: 0, dead: false, seq: 0, leader: i === 0 });
    const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
    fake.canvas({
      parent: fig, height: 320, label: 'A leader copying writes to four followers',
      draw(ctx, w, h, t, dt) {
        const cx = w / 2, cy = h / 2 + 4, R = Math.min(w * 0.36, 120);
        nodes.forEach((n, i) => { if (n.leader && nodes[0] === n) { n.x = cx; n.y = cy; } });
        const fol = nodes.filter(n => !n.leader), lead = nodes.find(n => n.leader);
        if (lead) { lead.x = cx; lead.y = cy; }
        fol.forEach((n, i) => { const a = -Math.PI / 2 + (i / fol.length) * Math.PI * 2 + 0.6; n.x = cx + Math.cos(a) * R * 1.25; n.y = cy + Math.sin(a) * R * 0.82; });
        acc += still ? 0 : dt;
        if (acc > 0.9 && lead && !lead.dead) { acc = 0; seq++; lead.seq = seq; fol.forEach(n => { if (!n.dead) net.send({ from: lead, to: n, dur: 0.5 + Math.random() * 0.9, onArrive: () => { if (!n.dead) n.seq = Math.max(n.seq, seq); } }); }); }
        net.update(dt);
        fol.forEach(n => draw.arrow(ctx, lead.x, lead.y, n.x, n.y, { head: false, dash: n.dead ? [3, 5] : null }));
        net.draw(ctx);
        nodes.forEach(n => draw.node(ctx, n.x, n.y, n.leader ? 30 : 23, { dead: n.dead, label: n.seq, fill: n.leader ? 'accent' : 'panel', ink: n.leader ? 'accent-ink' : 'ink', stroke: n.leader ? 'accent' : (lead && n.seq < lead.seq - 1 ? 'warn' : 'ink'), sub: n.leader ? 'leader' : (n.dead ? 'down' : 'follower') }));
      },
      onClick(x, y) {
        const n = nodes.find(n => Math.hypot(n.x - x, n.y - y) < 32); if (!n) return;
        n.dead = !n.dead;
        if (n.leader && n.dead) { const up = nodes.filter(m => !m.dead && !m.leader).sort((a, b) => b.seq - a.seq)[0]; if (up) { n.leader = false; up.leader = true; seq = up.seq; } }
      }
    });
    fig.append(el('figcaption', { text: 'Live: a leader copying each write to four followers. Click a node to crash it, click again to bring it back.' }));
    cleanupView = () => fake.destroy();
  }

  /* cut a station's body into short reads: a new one starts after about 80 words, and a comparison grid stands alone */
  function beats(html) {
    const out = []; let cur = [], words = 0;
    const flush = () => { if (cur.length) out.push(cur); cur = []; words = 0; };
    [...el('div', { html: html || '' }).children].forEach(n => {
      const w = n.textContent.trim().split(/\s+/).length, solo = n.classList.contains('vs');
      if (cur.length && (solo || words + w > 80)) flush();
      cur.push(n); words += w;
      if (solo) flush();
    });
    flush();
    return out;
  }

  function renderChapter(toc, startAt) {
    clearView(); document.title = toc.title + ' · Write-Ahead Lab';
    const wrap = el('div', { class: 'wrap' }); app.append(wrap); wrap.append(topBar());
    const holder = el('div', null, el('p', { class: 'note', style: { padding: '40px 0' }, text: 'Loading chapter ' + toc.num + '…' })); wrap.append(holder);
    loadChapter(toc.id).then(def => {
      if (location.hash.replace('#', '').slice(0, 4) !== toc.id) return;
      holder.innerHTML = '';
      const p = prog(toc.id); p.at = startAt != null ? startAt : (p.at || 0); save();
      const cprog = el('div', { class: 'cprog' }), tabs = el('nav', { class: 'tabs', 'aria-label': 'Stations' });
      const prose = el('article', { class: 'prose' }), stage = el('section', { class: 'stage', 'aria-label': 'Simulation' }), station = el('div', { class: 'station' }, [prose, stage]);
      /* phones: the simulation sits below the text, so the current experiment rides along in a bar at the bottom */
      const dockBody = el('p'), dockBtn = el('button', { class: 'btn', type: 'button', onclick: () => stepBy(1) }), dock = el('div', { class: 'dock', hidden: true }, [dockBody, dockBtn]);
      const narrow = matchMedia('(max-width: 960px)');
      holder.append(
        el('div', { class: 'chead' }, [el('div', null, [el('a', { class: 'off', href: '#home', text: '← Chapter ' + toc.off + ' · Part ' + (toc.part + 1) + ' ' + PARTS[toc.part].name }), el('h1', { text: toc.title })]), cprog]),
        tabs, station, dock
      );
      const recapAt = def.stations.length;   // one extra stop after the challenge: the cheat sheet
      const stationDone = s => {
        const need = (s.tasks || []).map(t => s.id + '.' + t.id).concat(s.check ? [s.id + '.check'] : []);
        if (s.kind === 'challenge') return s.levels.every(l => (p.stars[s.id + '.' + l.id] || 0) > 0);
        return need.length > 0 && need.every(k => p.tasks[k]);
      };
      function paintMeta() {
        const s = stats(toc.id);
        cprog.innerHTML = '<b>' + s.tasks + '/' + s.tt + '</b> experiments &nbsp;<span class="stars">' + starsHTML(s.stars, s.st) + '</span>';
        [...tabs.children].forEach((b, i) => b.classList.toggle('done', i === recapAt ? s.committed : stationDone(def.stations[i])));
        const m = document.querySelector('.meter'); if (m) m.replaceWith(topBar().querySelector('.meter'));
      }
      def.stations.forEach((s, i) => tabs.append(el('button', { class: 'tab' + (s.kind === 'challenge' ? ' boss' : ''), type: 'button', title: s.title, 'aria-label': (s.kind === 'challenge' ? 'Challenge: ' : 'Station ' + (i + 1) + ': ') + s.title, onclick: () => go(i) }, [el('span', { class: 'n' }, el('span', { text: s.kind === 'challenge' ? '!' : i + 1 })), el('span', { class: 't', text: s.title })])));
      tabs.append(el('button', { class: 'tab', type: 'button', title: 'Cheat sheet', 'aria-label': 'Chapter cheat sheet', onclick: () => go(recapAt) }, [el('span', { class: 'n' }, el('span', { text: '≡' })), el('span', { class: 't', text: 'Cheat sheet' })]));
      let at = Math.min(p.at, recapAt), refresh = () => {}, stepBy = () => {}, cueNow = null, cueTimer = 0;

      /* ring the controls the current experiment needs. Sims rebuild their controls at will, so this is re-applied on a timer. */
      const ownText = n => [...n.childNodes].filter(c => c.nodeType === 3).map(c => c.textContent).join(' ');
      function applyCue() {
        const want = [].concat(cueNow || []).map(c => String(c).trim().toLowerCase());
        stage.querySelectorAll('button, label, [data-cue], .sim-canvas-wrap, .sim-3d').forEach(n => {
          const name = (n.dataset.cue || (n.matches('.sim-canvas-wrap, .sim-3d') ? 'canvas' : n.tagName === 'LABEL' ? ownText(n) : n.textContent)).trim().toLowerCase();
          n.classList.toggle('cue', want.some(c => c.slice(-1) === '*' ? name.startsWith(c.slice(0, -1)) : name === c));
        });
      }

      function go(i, fromEnd) {
        if (i < 0 || i > recapAt) return;
        at = i; p.at = i; save();
        if (current) { current.lab.destroy(); current = null; }
        clearInterval(cueTimer); cueNow = null; dock.hidden = true;
        prose.innerHTML = ''; stage.innerHTML = '';
        station.className = 'station' + (i === recapAt ? ' solo' : '');
        [...tabs.children].forEach((b, j) => { b.setAttribute('aria-current', String(j === i)); if (j === i && b.scrollIntoView) b.scrollIntoView({ block: 'nearest', inline: 'nearest' }); });
        if (i === recapAt) return recap();
        const s = def.stations[i], boss = s.kind === 'challenge';

        /* the station as a list of steps: the story so far, short reads, one experiment each, the check, the takeaway */
        const steps = [], read = beats(s.body), nt = (s.tasks || []).length;
        if (i === 0 && toc.story) steps.push({ label: 'Stagelark · ' + toc.when, node: el('p', { class: 'story', html: toc.story }) });
        if (!read.length && s.more) read.push([]);
        read.forEach((nodes, k) => steps.push({ label: read.length > 1 ? 'The idea · ' + (k + 1) + ' of ' + read.length : 'The idea', node: el('div', null, nodes) }));
        if (s.more) steps[steps.length - 1].node.append(el('details', { class: 'deeper' }, [el('summary', { text: 'Go deeper' }), el('div', { html: s.more })]));
        (s.tasks || []).forEach((t, k) => steps.push({ label: 'Your turn · experiment ' + (k + 1) + ' of ' + nt, key: s.id + '.' + t.id, task: t, node: el('div', { 'data-task': t.id }) }));
        if (s.check) steps.push({ label: 'Quick check', key: s.id + '.check', node: checkBox(s) });
        if (s.takeaway) steps.push({ node: el('p', { class: 'takeaway', html: s.takeaway }) });
        if (boss) steps.push({ label: s.levels.length > 1 ? 'Scenarios' : 'Score', node: el('ul', { class: 'levels' }, s.levels.map(l => { const n = p.stars[s.id + '.' + l.id] || 0; return el('li', { 'data-level': l.id, class: n ? 'done' : '' }, [el('span', { class: 'tick', text: '✓' }), el('span', { text: l.title }), el('span', { class: 'stars', html: starsHTML(n, 3) })]); })) });

        /* an experiment: first a prediction (when it has one), then the task, then what the prediction was worth */
        function paintTask(st) {
          const t = st.task, pr = t.predict, done = !!p.tasks[st.key], mine = (p.pred || {})[st.key], box = st.node;
          st.asking = !!pr && mine == null;   // still asked when the experiment ticked early, so no prediction is skipped
          box.className = 'todo' + (done ? ' done' : '') + (st.asking ? ' asking' : ''); box.innerHTML = '';
          if (st.asking) {
            box.append(el('p', { class: 'ask', text: done ? 'You already set this one off. Before the answer, what do you think it showed?' : 'Predict first. Nothing rides on it.' }), el('p', { class: 'do', html: pr.q }),
              el('div', { class: 'opts' }, pr.options.map((html, j) => el('button', { type: 'button', html, onclick: () => { (p.pred || (p.pred = {}))[st.key] = j; save(); paintTask(st); show(step, true); } }))));
            return;
          }
          if (pr && mine != null) box.append(el('p', { class: 'call', html: 'Your call: <b>' + pr.options[mine] + '</b>' }));
          box.append(el('p', { class: 'do', html: t.text }), el('p', { class: 'wait' }));
          if (done && pr) box.append(el('p', { class: 'verdict' + (mine == null ? '' : mine === pr.answer ? ' ok' : ' bad'), html: (mine == null ? '' : mine === pr.answer ? '<b>You called it.</b> ' : '<b>Not what you expected.</b> ') + pr.why }));
          if (!done && t.hint) box.append(el('details', { class: 'hint' }, [el('summary', { text: 'Stuck? Show a hint' }), el('p', { html: t.hint })]));
        }
        steps.forEach(st => { if (st.task) paintTask(st); });

        const bar = el('div', { class: 'stepbar', role: 'tablist', 'aria-label': 'Steps in this station' }), card = el('div', { class: 'stepcard' });
        const back = el('button', { class: 'btn', type: 'button', text: '← Back', onclick: () => stepBy(-1) }), fwd = el('button', { class: 'btn primary', type: 'button', onclick: () => stepBy(1) });
        const mode = el('button', { class: 'linkbtn', type: 'button', onclick: () => { state._full = !state._full; save(); show(step); } });
        steps.forEach((st, k) => {
          st.wrap = el('section', { class: 'step' }, [st.label ? el('h3', { text: st.label }) : null, st.node]); card.append(st.wrap);
          bar.append(el('button', { type: 'button', role: 'tab', title: st.label || 'Keep this', 'aria-label': st.label || 'Keep this', onclick: () => show(k) }));
        });
        const open = k => !steps[k].key || p.tasks[steps[k].key];
        let step = 0;
        if (fromEnd) step = steps.length - 1;
        else if (steps.some(st => st.key && p.tasks[st.key])) { step = steps.findIndex(st => st.key && !p.tasks[st.key]); if (step < 0) step = steps.length - 1; }
        function show(k, moved) {
          step = Math.max(0, Math.min(steps.length - 1, k));
          const full = !!state._full, end = step === steps.length - 1 || full, cur = steps[step];
          steps.forEach((st, j) => { st.wrap.hidden = !full && j !== step; });
          [...bar.children].forEach((b, j) => { b.setAttribute('aria-selected', String(j === step)); b.classList.toggle('done', steps[j].key ? !!p.tasks[steps[j].key] : j < step); });
          bar.hidden = full; back.hidden = full && i === 0; back.disabled = step === 0 && i === 0;
          fwd.textContent = end ? (i + 1 === recapAt ? 'Chapter cheat sheet →' : 'Next station: ' + def.stations[i + 1].title + ' →') : open(step) ? 'Next →' : 'Skip for now →';
          fwd.classList.toggle('primary', !!(end || open(step)));
          mode.textContent = full ? 'Go step by step' : 'Show this whole station at once';
          const doing = !full && !!cur.task && !cur.asking, done = doing && !!p.tasks[cur.key], v = done && cur.node.querySelector('.verdict');
          cueNow = doing && !done ? cur.task.cue : null; applyCue();
          dock.hidden = !doing; dock.className = 'dock' + (done ? ' done' : ''); station.classList.toggle('docked', doing);
          if (doing) { dockBody.innerHTML = done ? (v ? v.innerHTML : '<b>Done.</b> +10 XP') : '<b>Your turn.</b> ' + cur.task.text; dockBtn.textContent = done ? 'Next →' : 'Skip →'; dockBtn.className = 'btn' + (done ? ' primary' : ''); }
          if (moved && narrow.matches) (doing && !done ? stage : prose).scrollIntoView({ block: 'start' });
        }
        refresh = () => show(step);
        stepBy = d => {
          const full = !!state._full;
          if (d < 0) { if (step > 0 && !full) show(step - 1, true); else if (i > 0) { go(i - 1, !full); window.scrollTo(0, 0); } return; }
          if (step < steps.length - 1 && !full) return show(step + 1, true);
          go(i + 1); window.scrollTo(0, 0);
        };
        prose.append(el('div', { class: 'kick', text: boss ? 'On-call challenge' : 'Station ' + (i + 1) + ' of ' + def.stations.length }), el('h2', { text: s.title }), bar, card, el('div', { class: 'stepnav' }, [back, fwd]), mode);

        const lab = makeLab(def, s, stage, {
          task(id) { const st = steps.find(x => x.task && x.task.id === id); if (st) paintTask(st); paintMeta(); refresh(); },
          star(id, n) { const li = prose.querySelector('[data-level="' + id + '"]'); if (li) { li.classList.toggle('done', n > 0); li.querySelector('.stars').innerHTML = starsHTML(n, 3); } paintMeta(); }
        });
        current = { lab };
        try { if (s.sim) s.sim(stage, lab); } catch (e) { console.error(e); stage.append(el('p', { class: 'sim-error', text: 'This simulation failed to start: ' + e.message })); }
        show(step); cueTimer = setInterval(applyCue, 600);
        paintMeta();
      }

      /* the last stop: every takeaway of the chapter on one page */
      function recap() {
        const s = stats(toc.id), nx = TOC[toc.num], ol = el('ol', { class: 'sheet' }); let asked = 0, called = 0;
        def.stations.forEach((st, j) => {
          (st.tasks || []).forEach(t => { if (t.predict) { asked++; if ((p.pred || {})[st.id + '.' + t.id] === t.predict.answer) called++; } });
          if (st.kind === 'challenge') return;
          const left = (st.tasks || []).filter(t => !p.tasks[st.id + '.' + t.id]).length + (st.check && !p.tasks[st.id + '.check'] ? 1 : 0);
          ol.append(el('li', null, [el('button', { class: 'linkbtn', type: 'button', text: st.title, onclick: () => { go(j); window.scrollTo(0, 0); } }), left ? el('span', { class: 'pill', text: left + ' left' }) : null, el('p', { html: st.takeaway || '' })]));
        });
        stepBy = d => { if (d < 0) { go(recapAt - 1, true); window.scrollTo(0, 0); } else location.hash = nx ? nx.id : 'home'; };
        refresh = () => {};
        prose.append(
          el('div', { class: 'kick', text: 'Chapter ' + toc.num + ' recap' }), el('h2', { text: 'Cheat sheet: ' + toc.title }),
          el('p', { class: 'note', html: '<b>' + s.tasks + ' of ' + s.tt + '</b> experiments done. <b>' + s.stars + ' of ' + s.st + '</b> stars.' + (asked ? ' Predictions you called right: <b>' + called + ' of ' + asked + '</b>.' : '') + (s.committed ? ' This chapter is committed.' : ' Score at least one star on every challenge scenario to commit this chapter.') }),
          ol,
          el('div', { class: 'stepnav' }, [el('button', { class: 'btn', type: 'button', text: '← Back', onclick: () => stepBy(-1) }), el('button', { class: 'btn primary', type: 'button', text: nx ? 'Next chapter: ' + nx.title + ' →' : 'Back to the log →', onclick: () => stepBy(1) })])
        );
        paintMeta();
      }

      function checkBox(s) {
        const c = s.check, key = s.id + '.check', box = el('div', { class: 'check' }, el('p', { text: c.q })), opts = el('div', { class: 'opts' }), why = el('p', { class: 'why' });
        const finish = () => { [...opts.children].forEach((b, j) => { b.disabled = true; if (j === c.answer) b.classList.add('right'); }); why.textContent = c.why || ''; };
        c.options.forEach((text, j) => opts.append(el('button', { type: 'button', text, onclick: e => {
          if (j === c.answer) { finish(); if (!p.tasks[key]) { p.tasks[key] = 1; save(); toast('Right  +10 XP'); paintMeta(); refresh(); } }
          else { e.currentTarget.classList.add('wrong'); e.currentTarget.disabled = true; why.textContent = 'Not that one. Try the simulation, then pick again.'; }
        } })));
        box.append(opts, why); if (p.tasks[key]) finish();
        return box;
      }
      const key = e => { if (/INPUT|TEXTAREA|SELECT/.test(e.target.tagName) || e.metaKey || e.ctrlKey || e.altKey) return; if (e.key === 'ArrowRight') stepBy(1); if (e.key === 'ArrowLeft') stepBy(-1); };
      window.addEventListener('keydown', key);
      cleanupView = () => { window.removeEventListener('keydown', key); clearInterval(cueTimer); };
      Lab._go = go; Lab._def = def; Lab._cue = c => { cueNow = c; applyCue(); return stage.querySelectorAll('.cue').length; }; Lab._state = () => state;
      go(at);
    }).catch(e => { holder.innerHTML = ''; holder.append(el('p', { class: 'sim-error', text: e.message + '. This chapter is not available yet.' }), el('a', { class: 'btn', href: '#home', text: '← Back to the log' })); });
  }

  /* five questions from stations the reader has finished: missed ones first, then the ones seen longest ago */
  const dayOf = ms => new Date(ms).toLocaleDateString('en-CA');
  function streak() { const r = state._rev; return r && (r.day === dayOf(Date.now()) || r.day === dayOf(Date.now() - 864e5)) ? r.streak : 0; }
  function renderReview() {
    clearView(); document.title = 'Review · Write-Ahead Lab';
    const wrap = el('div', { class: 'wrap' }); app.append(wrap); wrap.append(topBar());
    const box = el('div', { class: 'review' }, el('p', { class: 'note', text: 'Collecting questions…' })); wrap.append(box);
    Promise.all(TOC.filter(c => stats(c.id).tasks > 0).map(c => loadChapter(c.id).catch(() => null))).then(defs => {
      if (location.hash !== '#review') return;
      const rev = state._rev || (state._rev = {}), seen = rev.seen || (rev.seen = {}), pool = [];
      defs.forEach(def => {
        if (!def) return; const done = prog(def.id).tasks, c = TOC.find(x => x.id === def.id);
        def.stations.forEach((s, j) => {
          const add = (q, id) => pool.push({ q, c, s, j, key: def.id + '.' + s.id + '.' + id, r: Math.random() });
          if (s.check && done[s.id + '.check']) add(s.check, 'check');
          (s.tasks || []).forEach(t => { if (t.predict && done[s.id + '.' + t.id]) add(t.predict, t.id); });
        });
      });
      const rank = x => { const v = seen[x.key]; return !v ? 1e12 : v.ok ? v.t : 0; };   // missed, then seen longest ago, then never seen
      const pick = pool.sort((a, b) => rank(a) - rank(b) || a.r - b.r).slice(0, 5); let n = 0, right = 0;
      function card() {
        box.innerHTML = '';
        if (pool.length < 3) return box.append(el('h2', { text: 'Nothing to review yet' }), el('p', { text: 'Review pulls its questions from stations you have finished. Do a few experiments first.' }), el('a', { class: 'btn primary', href: '#home', text: '← Back to the log' }));
        if (n >= pick.length) {
          const today = dayOf(Date.now());
          if (rev.day !== today) { rev.streak = streak() + 1; rev.day = today; } save();
          return box.append(el('div', { class: 'kick', text: 'Review done' }), el('h2', { text: right + ' of ' + pick.length + ' right' }), el('p', { text: 'Review streak: ' + rev.streak + (rev.streak === 1 ? ' day' : ' days') + '. The ones you missed come back first next time.' }),
            el('div', { class: 'stepnav' }, [el('a', { class: 'btn', href: '#home', text: '← Back to the log' }), pool.length > 5 ? el('button', { class: 'btn primary', type: 'button', text: 'Another five →', onclick: renderReview }) : null]));
        }
        const it = pick[n], q = it.q, opts = el('div', { class: 'opts' }), after = el('div');
        const order = q.options.map((_, j) => j).sort(() => Math.random() - 0.5);
        order.forEach(j => opts.append(el('button', { type: 'button', html: q.options[j], onclick: e => {
          const ok = j === q.answer; right += ok ? 1 : 0; seen[it.key] = { t: Date.now(), ok }; save();
          [...opts.children].forEach((b, k) => { b.disabled = true; if (order[k] === q.answer) b.classList.add('right'); });
          if (!ok) e.currentTarget.classList.add('wrong');
          after.append(el('p', { class: 'why', html: (ok ? '<b>Right.</b> ' : '<b>Not that one.</b> ') + (q.why || '') }), it.s.takeaway ? el('p', { class: 'takeaway', html: it.s.takeaway }) : null,
            el('div', { class: 'stepnav' }, [el('a', { class: 'btn', href: '#' + it.c.id + '-' + (it.j + 1), text: 'Open this station' }), el('button', { class: 'btn primary', type: 'button', text: n + 1 < pick.length ? 'Next question →' : 'Finish →', onclick: () => { n++; card(); } })]));
        } })));
        box.append(el('div', { class: 'kick', text: 'Review · ' + (n + 1) + ' of ' + pick.length + ' · Chapter ' + it.c.num + ' · ' + it.s.title }), el('div', { class: 'check' }, [el('p', { html: q.q }), opts, after]));
      }
      card();
    });
  }

  function route() {
    const h = location.hash.replace('#', ''), m = /^(ch\d\d)(?:-(\d+))?$/.exec(h), toc = m && TOC.find(c => c.id === m[1]);   // #ch05 or #ch05-3 (station 3)
    if (toc) renderChapter(toc, m[2] ? m[2] - 1 : null); else if (h === 'review') renderReview(); else renderHome();
    window.scrollTo(0, 0);
  }
  window.addEventListener('hashchange', route);
  route();
})();
