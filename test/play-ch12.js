/* test only: how a reader completes each experiment of chapter 12 (see js/play.js) */
(function () {
  const CACHE = [0.9, 0.3, -2.4];                                   // the page cache tower in the 3D view
  const caughtUp = h => h.until(() => h.stage.textContent.includes('replayed the whole history'), 12000);   // the log line a reader waits for
  const presses = async (h, text, n, ms) => { for (let i = 0; i < n; i++) { h.click(text); await h.wait(ms); } };
  const design = (level, picks) => async h => { h.click(level); for (const p of picks) h.click(p); h.click('Run the week'); };
  PLAY.ch12 = {
    derived: {
      flow: async h => { await presses(h, 'List a show', 3, 600); },
      rebuild: async h => { h.click('List five'); await h.wait(4000); h.tap3(CACHE); await h.wait(600); h.tap3(CACHE); },
      missed: async h => { h.tap3(CACHE); await h.wait(400); await presses(h, 'List a show', 2, 700); h.tap3(CACHE); }
    },
    order: {
      diverge: async h => { h.click('Both writers send'); await presses(h, 'Deliver next', 4, 600); },
      /* the four pills: P to database, P to index, D to database, D to index */
      lucky: async h => { h.click('Both writers send'); await h.wait(300); for (const fy of [0.27, 0.445, 0.555, 0.73]) { h.tap(0.335, fy); await h.wait(600); } },
      log: async h => { h.click('One log'); h.click('Both writers send'); await presses(h, 'Deliver next', 6, 600); }
    },
    rebuild: {
      early: async h => { h.click('Build v2 from the log'); await h.wait(1500); h.slide('Readers on v2', 50); },
      rollback: async h => { h.click('Reset'); h.toggle('v2 code has a bug', true); h.click('Build v2 from the log'); await caughtUp(h); h.slide('Readers on v2', 30); await h.until(() => h.stage.textContent.includes('v2 returned wrong results')); h.slide('Readers on v2', 0); },
      clean: async h => { h.click('Reset'); h.click('Build v2 from the log'); await caughtUp(h); h.slide('Readers on v2', 100); await h.wait(300); h.click('Retire v1'); }
    },
    dial: {
      readheavy: async h => { h.slide('Reads', 3); h.slide('Dial', 2); },
      writeheavy: async h => { h.slide('Dial', 2); h.slide('Reads', 0); h.slide('Writes', 4); h.slide('Matches per show', 3); await h.wait(300); h.slide('Dial', 1); },   // starts from precompute, where the read-heavy experiment leaves the dial
      behind: async h => { h.slide('Writes', 4); h.slide('Matches per show', 3); h.slide('Dial', 2); }
    },
    e2e: {
      double: async h => { h.click('Pay $90'); },
      middle: async h => { h.click('API memory'); h.toggle('Retry lands on the other API server', true); h.click('Pay $90'); },
      fixed: async h => { h.click('Ledger'); h.toggle('Retry lands on the other API server', true); h.click('Pay $90'); }
    },
    integrity: {
      oversell: async h => { h.click('Both press Buy'); },
      compensate: async h => { h.toggle('Check in the consumer', true); h.click('Both press Buy'); },
      silent: async h => { h.click('Corrupt a balance'); await presses(h, 'Next day', 2, 300); },
      audit: async h => { h.toggle('Nightly audit', true); h.click('Corrupt a balance'); h.click('Next day'); }
    },
    people: {
      hoard: async h => { h.click('Breach'); },
      broke: async h => { h.toggle('gate', false); },
      minimal: async h => { for (const f of ['phone number', 'home address', 'GPS trail', 'search history', 'ID photo']) h.toggle(f, false); h.click('30 days'); h.click('Breach'); }
    },
    boss: {
      checkout: design('Ticket checkout', ['One ordered log', 'With the charge', 'One log partition', 'Recompute nightly']),
      reports: design('Promoter reports', ['Nightly rebuild', 'Everything', 'Fan ID only']),
      members: design('Fan club and erasure', ['With the charge', 'One log partition', 'Recompute nightly', 'Everything', 'Fan ID only'])
    }
  };
})();
