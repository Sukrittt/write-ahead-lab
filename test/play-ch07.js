/* test only: how a reader completes each experiment of chapter 7 (see js/play.js) */
(function () {
  const TX = 'Wrap the move in a transaction', READ = 'Audit: read next pool';
  const steps = async (h, n) => { for (let i = 0; i < n; i++) h.click('Next step'); };
  const crash = h => { h.click('Pull the plug'); h.click('Restart'); };
  /* the opening of a race: optional choices, then T1, T2, and let the rest play out */
  const race = (...picks) => async h => { picks.forEach(p => h.click(p)); h.click('Step T1'); h.click('Step T2'); h.click('Finish both'); };
  const audit = async (h, mode) => { if (mode) h.click(mode); h.click(READ); h.click('Move 5: A → D'); for (let i = 0; i < 3; i++) h.click(READ); };
  /* a challenge level: reproduce by hand, wait for the lanes to finish, pick the fix, check it */
  const solve = (level, ...fix) => async h => {
    h.click(level); h.click('Step T1'); h.click('Step T2'); h.click('Finish both'); await h.wait(4000);
    fix.forEach(f => h.click(f)); h.click('Check every interleaving');
  };
  PLAY.ch07 = {
    atomic: {
      lose: async h => { steps(h, 1); crash(h); },
      rollback: async h => { h.toggle(TX, true); steps(h, 2); crash(h); },
      durable: async h => { h.toggle(TX, true); steps(h, 4); crash(h); }
    },
    dirty: {
      leak: race(),
      rc: race('Read committed'),
      dwrite: async h => { h.click('Dirty write'); ['Step T1', 'Step T2', 'Step T2', 'Step T1', 'Finish both'].forEach(b => h.click(b)); },
      wait: race('Dirty write', 'Read committed')
    },
    snapshot: {
      skew: h => audit(h),
      snap: h => audit(h, 'Snapshot isolation'),
      pile: async h => { h.click('Snapshot isolation'); h.click(READ); h.click('Move 5: A → D'); h.click('Move 5: D → A'); h.click('Move 5: A → D'); }
    },
    lost: {
      lose: race(),
      atomic: race('Atomic'),
      block: race('FOR UPDATE'),
      retry: race('Compare-and-set')
    },
    skew: {
      skew: race(),
      lockfix: race('Row locks'),
      phantom: race('Seat 14C', 'Row locks'),
      serial: race('Seat 14C', 'Serializable')
    },
    serial: {
      deadlock: async h => { h.click('Two-phase locking'); h.slide('Contention', 3); await h.until(() => h.done('deadlock'), 30000); },
      abort10: async h => { h.click('Optimistic'); h.slide('Contention', 4); await h.until(() => h.done('abort10'), 30000); },
      low: async h => { h.slide('Contention', 0); h.click('Two-phase locking'); await h.until(() => h.done('low'), 30000); },
      flat: async h => { h.slide('Contention', 0); await h.wait(6500); h.slide('Contention', 4); await h.until(() => h.done('flat'), 15000); }
    },
    boss: {
      pallets: solve('Fans who vanish', 'Atomic update · 1'),
      report: solve('The report that is off by 50', 'Snapshot · 3'),
      door: solve('Two bands, one stage', 'Serializable · 6')
    }
  };
})();
