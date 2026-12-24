/* test only: how a reader completes each experiment of chapter 8 (see js/play.js) */
(function () {
  /* station 1: one attempt that times out (2 s), then a retry that gets through */
  const lostThenRetry = async h => { h.click('Reply lost'); h.click('Send a new order'); await h.wait(2400); h.click('No fault'); h.click('Retry the same order'); };
  const night = (level, picks) => async h => { h.click(level); for (const p of picks) h.click(p); h.click('Replay the night'); };
  PLAY.ch08 = {
    silence: {
      same: async h => { h.click('Send a new order'); await h.wait(2400); h.click('Server down'); h.click('Send a new order'); await h.wait(2400); h.click('Reply lost'); h.click('Send a new order'); },
      double: async h => { h.toggle('Show the far side', true); await lostThenRetry(h); },
      key: async h => { h.toggle('Idempotency key', true); await lostThenRetry(h); }
    },
    timeout: {
      false: async h => { h.slide('Timeout', 0.5); },
      cascade: async h => { h.slide('Timeout', 0.5); h.click('Reset'); await h.until(() => h.done('cascade'), 20000); },
      slow: async h => { h.slide('Timeout', 6); h.click('Crash node B'); },
      tuned: async h => { h.click('Reset'); h.slide('Timeout', 3); await h.wait(10500); h.click('Crash node B'); }
    },
    clocks: {
      drift: async h => { h.click('Let 1 hour pass'); },
      lww: async h => { h.click('Let 1 hour pass'); h.click('C writes'); await h.wait(900); h.click('B writes'); },
      jump: async h => { h.click('Let 1 hour pass'); h.click('Sync C with the time server'); },
      mono: async h => { h.click('Let 1 hour pass'); h.click('Start a job on C'); h.click('Sync C with the time server'); h.click('Stop the job'); }
    },
    pause: {
      short: async h => { h.click('Pause worker 1'); },
      lucky: async h => { h.slide('for', 6); h.click('Pause worker 1'); },
      corrupt: async h => { h.click('Reset'); h.slide('for', 6); h.click('Between check and write'); h.click('Pause worker 1'); }
    },
    fence: {
      pass: async h => { h.toggle('Storage checks fencing tokens', true); h.click('Pause worker 1'); },
      reject: async h => { h.toggle('Storage checks fencing tokens', true); h.slide('for', 6); h.click('Pause worker 1'); }
    },
    majority: {
      cut: async h => { h.click('Cut off node 5'); },
      split: async h => { h.click('Cut off node 5'); h.click('Write on the left'); h.click('Write on the right'); },
      quorum: async h => { h.click('Heal the cut'); h.toggle('Quorum rule: act only with 3 of 5', true); h.click('Cut off node 5'); h.click('Write on the left'); h.click('Write on the right'); },
      heal: async h => { h.toggle('Quorum rule: act only with 3 of 5', true); h.click('Cut off node 5'); h.click('Write on the left'); h.click('Heal the cut'); }
    },
    boss: {
      tickets: night('Lanterns on-sale', ['5 s', 'Retry with key', 'Logical counter', 'Storage, by token', 'Majority only']),
      export: night('Promoter report', ['1 s', 'Logical counter', 'Storage, by token', 'Majority only']),
      fleet: night('Door scanners', ['30 s', 'Retry'])
    }
  };
})();
