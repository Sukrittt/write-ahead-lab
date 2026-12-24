/* test only: how a reader completes each experiment of chapter 3 (see js/play.js) */
(function () {
  const times = async (h, n, text, gap) => { for (let i = 0; i < n; i++) { h.click(text); await h.wait(gap || 60); } };
  /* press a button until the experiment ticks: for steps whose count depends on what the sim already holds */
  const until = async (h, id, text, max) => { for (let i = 0; i < max && !h.done(id); i++) { h.click(text); await h.wait(200); } };
  /* a split needs a full leaf. If there is none the sim says so, and the reader inserts one more key and tries again. */
  const crash = async (h, id) => { for (let i = 0; i < 4 && !h.done(id); i++) { h.click('Crash during a split'); await h.wait(300); h.click('Restart'); await h.wait(300); if (!h.done(id)) h.click('Insert a key'); } };
  /* challenge: several fields share the options Off and On, so pick the button inside the field with that heading */
  const pick = (h, field, option) => { const f = [...h.stage.querySelectorAll('.field')].find(n => n.querySelector('span').textContent.trim().startsWith(field)); [...f.querySelectorAll('button')].find(b => b.textContent.trim() === option).click(); };
  const design = async (h, level, picks) => { h.click(level); await h.wait(200); for (const field in picks) pick(h, field, picks[field]); h.click('Run the workload'); };
  PLAY.ch03 = {
    log: {
      over: h => times(h, 3, 'Set'),
      far: async h => { h.click('Set'); h.click('20 random sets'); h.click('Get'); },
      miss: async h => { h.click('20 random sets'); h.click('31F'); h.click('Get'); }
    },
    hash: {
      jump: async h => { h.click('12 random sets'); for (const seat of ['14A', '14B', '14C', '14D', '14E', '14F']) { if (h.done('jump')) break; h.click(seat); h.click('Get'); await h.wait(100); } },
      rebuild: async h => { h.click('12 random sets'); h.click('Crash'); h.click('Restart'); },
      snap: async h => { h.click('12 random sets'); h.click('Save index snapshot'); await times(h, 2, 'Set'); h.click('Crash'); h.click('Restart'); }
    },
    compact: {
      full: h => times(h, 4, '12 random updates'),
      reclaim: async h => { await times(h, 3, '12 random updates'); h.click('Compact and merge'); },
      tomb: async h => { h.click('Set'); h.click('Delete'); h.click('Get'); }
    },
    lsm: {
      flush: h => until(h, 'flush', 'Write a key', 8),
      compact: async h => { h.click('Compact L0 now'); },
      waste: async h => { h.click('Get a missing key'); },
      bloom: async h => { h.toggle('Bloom filters', true); h.click('Get a missing key'); }
    },
    btree: {
      split: h => until(h, 'split', 'Insert a key', 8),
      path: async h => { for (let fx = 0.06; fx < 0.95 && !h.done('path'); fx += 0.02) { h.tap(fx, 105 / 324); await h.wait(40); } },
      torn: h => crash(h, 'torn'),
      wal: async h => { h.click('Reset'); h.toggle('Write-ahead log', true); await crash(h, 'wal'); }
    },
    duel: {
      wheavy: async h => { h.slide('Workload', 95); },
      rheavy: async h => { h.slide('Workload', 5); },
      stall: async h => { h.slide('Compaction budget', 0); h.slide('Workload', 90); await h.until(() => h.done('stall'), 40000); }
    },
    column: {
      row: async h => { h.click('Run query'); },
      col: async h => { h.click('Column store'); h.click('Run query'); },
      skip: async h => { h.click('Column store'); h.toggle('Sort rows by venue', true); h.click('Sum for club'); h.click('Run query'); },
      rle: async h => { h.click('Column store'); h.toggle('Run-length encode venue', true); await h.wait(300); h.toggle('Sort rows by venue', true); }
    },
    boss: {
      ingest: h => design(h, 'Door scans', { Engine: 'LSM-tree', Layout: 'Rows', Compaction: 'Full speed', Bloom: 'On', 'Write-ahead': 'On' }),
      desk: h => design(h, 'Box office', { Engine: 'B-tree', Layout: 'Rows', 'Write-ahead': 'On' }),
      report: h => design(h, 'Sales report', { Engine: 'LSM-tree', Layout: 'Columns', 'Column files': 'Sorted + compressed' })
    }
  };
})();
