/* test only: how a reader completes each experiment of chapter 11 (see js/play.js) */
PLAY.ch11 = {
  queue: {
    drop: async h => { h.click('Drop'); h.slide('Sales per second', 4); },
    push: async h => { h.click('Push back'); h.slide('Sales per second', 4); await h.until(() => h.done('push'), 12000); },
    // depends on which consumer holds the later sale at the moment of the crash, so a reader may need a second try
    reorder: async h => { h.slide('Sales per second', 3); await h.wait(2500); for (let i = 0; i < 3 && !h.done('reorder'); i++) { h.click('Crash consumer A'); await h.wait(5500); } }
  },
  log: {
    catch: async h => { h.click('Sell six tickets'); h.click('Sell a ticket'); await h.until(() => h.done('catch'), 12000); },
    second: async h => { h.click('Start seat map group'); h.click('Sell a ticket'); },
    rewind: async h => { await h.wait(3500); h.click('Rewind email to 0'); },
    idle: async h => { h.slide('Email workers', 4); }
  },
  cdc: {
    diverge: async h => { h.click('Both clients move a show'); },
    cdc: async h => { h.click('Database change log'); h.click('Both clients move a show'); },
    rebuild: async h => { h.click('Database change log'); h.click('Both clients move a show'); await h.until(() => h.done('cdc')); h.click('Compact the log'); h.click('Rebuild the index'); }
  },
  time: {
    late: async h => { h.toggle('Gate B scanner is offline', true); h.click('Next minute'); h.click('Next minute'); h.toggle('Gate B scanner is offline', false); h.click('Next minute'); },
    short: async h => { h.toggle('Gate B scanner is offline', true); for (let i = 0; i < 4; i++) h.click('Next minute'); },
    skew: async h => { h.click('Reset'); h.toggle('Gate B\u2019s clock runs 2 minutes fast', true); h.click('Next minute'); }
  },
  windows: {
    wrong: async h => { h.slide('Allowed lateness', 0.5); },
    wait: async h => { h.slide('Allowed lateness', 2); },
    correct: async h => { h.click('Correct'); },
    session: async h => { h.click('Session'); h.click('Play from 0'); await h.until(() => h.done('session'), 14000); }
  },
  join: {
    stale: async h => { h.click('Flip fan 7\u2019s fraud flag'); h.click('Fan 7 buys'); },
    fresh: async h => { h.click('Flip fan 7\u2019s fraud flag'); await h.wait(2600); h.click('Fan 7 buys'); },
    match: async h => { h.click('Hold + payment'); h.click('A fan holds a seat'); h.click('Advance 1 min'); h.click('Oldest hold pays'); },
    expire: async h => { h.click('Hold + payment'); h.click('A fan holds a seat'); for (let i = 0; i < 5; i++) h.click('Advance 1 min'); }
  },
  once: {
    dup: async h => { h.click('Step'); h.click('Crash the job'); h.click('Step'); },
    lost: async h => { h.click('Save, then write'); h.click('Step'); h.click('Crash the job'); },
    fix: async h => { h.click('Idempotent write'); h.click('Step'); h.click('Crash the job'); h.click('Step'); h.click('Step'); }
  },
  boss: {
    billing: async h => { h.click('Partitioned log'); h.click('Event time'); h.click('1 h'); h.click('Upsert by key'); h.click('Play the recording'); },
    trend: async h => { h.click('Selling-fast line'); h.click('Partitioned log'); h.click('Event time'); h.click('Hopping'); h.click('Upsert by key'); h.click('Play the recording'); },
    journeys: async h => { h.click('Sessions in the fan app'); h.click('Partitioned log'); h.click('Event time'); h.click('Session'); h.click('1 min'); h.click('Correct the result'); h.click('Upsert by key'); h.click('Play the recording'); }
  }
};
