/* test only: how a reader completes each experiment of chapter 5 (see js/play.js) */
PLAY.ch05 = {
  leader: {
    write3: async h => { for (let i = 0; i < 3; i++) { h.click('Write a value'); await h.wait(1800); } },
    down: async h => { h.tap3([-3.9, 0.25, -1.8]); await h.wait(300); h.click('Write a value'); },
    catchup: async h => { h.tap3([-3.9, 0.25, -1.8]); await h.wait(300); h.click('Write a value'); await h.wait(1500); h.tap3([-3.9, 0.25, -1.8]); }
  },
  sync: {
    lose: async h => { h.toggle('Crash the leader right after it says OK', true); h.click('Write'); },
    block: async h => { h.click('Fully synchronous'); h.toggle('Follower B is down', true); h.click('Write'); },
    semi: async h => { h.click('Semi-synchronous'); h.toggle('Crash the leader right after it says OK', true); h.click('Write'); }
  },
  failover: {
    lost: async h => { h.click('Crash the leader'); },
    patient: async h => { h.slide('Failure timeout', 5); h.click('Network hiccup (4 s)'); },
    split: async h => { h.click('Reset'); h.slide('Failure timeout', 3); h.click('Network hiccup (4 s)'); },
    fence: async h => { h.click('Reset'); h.toggle('Fencing (epoch numbers)', true); h.click('Network hiccup (4 s)'); }
  },
  lag: {
    vanish: async h => { h.click('Buy a ticket'); await h.wait(1000); h.click('Refresh My Tickets'); },
    backward: async h => { h.slide('Replica 2 lag', 6); h.click('Buy a ticket'); for (let i = 0; i < 3; i++) { await h.wait(1000); h.click('Refresh My Tickets'); } },
    fix: async h => { h.click('Track my position'); h.click('Buy a ticket'); for (let i = 0; i < 3; i++) { await h.wait(1000); h.click('Refresh My Tickets'); } }
  },
  multi: {
    conflict: async h => { h.toggle('Link between regions', false); h.click('West adds a guest'); await h.wait(400); h.click('East adds a guest'); await h.wait(400); h.toggle('Link between regions', true); },
    lww: async h => { h.click('Last write wins'); h.toggle('Link between regions', false); h.click('West adds a guest'); await h.wait(400); h.click('East adds a guest'); await h.wait(400); h.toggle('Link between regions', true); },
    merge: async h => { h.click('Merge'); h.toggle('Link between regions', false); h.click('West adds a guest'); await h.wait(400); h.click('East adds a guest'); await h.wait(400); h.toggle('Link between regions', true); }
  },
  quorum: {
    stale: async h => { h.click('Write'); h.click('Read (worst case)'); },
    overlap: async h => { h.slide('w', 3); h.slide('r', 3); h.click('Write'); h.click('Read (worst case)'); },
    tolerate: async h => { h.slide('w', 3); h.slide('r', 3); h.tap3([2.116, 0.45, 2.912]); await h.wait(300); h.tap3([-2.116, 0.45, 2.912]); await h.wait(300); h.click('Write'); h.click('Read (worst case)'); },
    repair: async h => { h.toggle('Read repair', true); h.slide('w', 3); h.slide('r', 3); h.click('Write'); h.click('Read (worst case)'); }
  },
  boss: {
    ledger: async h => { h.click('Leader, semi-sync'); h.click('Run the night'); },
    feed: async h => { h.click('Artist feed'); h.click('Own writes from leader'); h.click('Run the night'); },
    notes: async h => { h.click('Tour notes, two continents'); h.click('Leader per region'); h.click('Own writes from leader'); h.click('Merge'); h.click('Run the night'); }
  }
};
