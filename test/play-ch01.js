/* test only: how a reader completes each experiment of chapter 1 (see js/play.js) */
(function () {
  const SLOW = 'Send one slow request (4 s)', DEPLOY = 'Deploy build 2 (it has a bug)';
  // module boxes in the maintainability picture, as fractions of the canvas (pricing first)
  const MODS = [[0.62, 0.59], [0.13, 0.59], [0.87, 0.59], [0.5, 0.82], [0.38, 0.59], [0.3, 0.36], [0.72, 0.36], [0.5, 0.13]];
  PLAY.ch01 = {
    faults: {
      spof: async h => { h.toggle('Redundancy (two of each part)', false); await h.wait(300); h.tap3([1, 0.55, 0]); },
      tolerate: async h => { for (const p of [[-1.7, 0.3, 1.5], [1, 0.55, 1.5], [3.7, 0.5, 1.5]]) { h.tap3(p); await h.wait(300); } },
      bug: async h => { h.click(DEPLOY); },
      canary: async h => { h.click('Roll back'); h.click('Repair all'); h.toggle('Staged rollout', true); h.click(DEPLOY); }
    },
    load: {
      ratio: async h => { h.slide('Feed loads / s', 500); h.slide('Updates / s', 1000); },
      backlog: async h => { h.click('Compute on write'); h.slide('Lanterns followers', 1e7); h.click('Lanterns post'); },
      hybrid: async h => { h.click('Hybrid'); h.slide('Lanterns followers', 1e7); h.click('Lanterns post'); }
    },
    percentiles: {
      limit: async h => { await h.wait(4500); h.tap(0.42, 0.5); },
      tail: async h => { h.click('2%'); await h.wait(4500); },
      hidden: async h => { h.click('0.5%'); await h.wait(7500); }
    },
    tail: {
      half: async h => { h.slide('Backends per page', 75); },
      rare: async h => { h.click('1 time in 1,000'); h.slide('Backends per page', 100); },
      hedge: async h => { h.click('1 time in 100'); h.slide('Backends per page', 60); h.toggle('Hedge after 80 ms', true); }
    },
    queue: {
      // random arrivals: a reader sets the slider and waits for the line to build
      knee: async h => { h.slide('Arrivals', 4.75); await h.until(() => h.done('knee'), 60000); },
      hol: async h => { h.slide('Arrivals', 3); h.click('Empty the line'); h.click(SLOW); },
      bypass: async h => { h.click('2'); h.click(SLOW); }
    },
    scale: {
      ceiling: async h => { h.slide('Load', 40000); },
      blastup: async h => { h.tap(0.5, 0.43); },
      spare: async h => { h.click('Many small machines'); h.toggle('Stateful (machines hold data)', false); h.toggle('Redundancy', true); await h.wait(300); h.tap(0.5, 0.256); },
      state: async h => { h.click('Many small machines'); h.toggle('Stateful (machines hold data)', true); h.toggle('Redundancy', false); await h.wait(300); h.tap(0.53, 0.256); }
    },
    maintain: {
      ripple: async h => { h.tap(0.62, 0.59); },
      contain: async h => { h.click('Layered'); await h.wait(200); h.tap(0.62, 0.59); },
      // the reader inspects boxes one at a time until the log says "Found it"
      blind: async h => { h.toggle('Per-module metrics', false); h.click('Break something'); for (const m of MODS) { if (h.done('blind')) break; h.tap(m[0], m[1]); await h.wait(250); } },
      // the reader sees which box is marked "the cause". The test cannot read the canvas, so it keeps breaking things until pricing is the cause.
      seen: async h => { h.toggle('Per-module metrics', true); for (let i = 0; i < 40 && !h.done('seen'); i++) { h.click('Break something'); await h.wait(150); h.tap(0.62, 0.59); await h.wait(150); } }
    },
    // challenge levels: pick the scenario, set the plan, run the week. The machine-count slider has an empty label.
    boss: {
      feed: async h => { h.click('The fan feed'); h.click('Compute on write'); h.click('Small'); h.slide('', 11); h.click('Run launch week'); },
      ingest: async h => { h.click('Door scanners'); h.click('Compute on read'); h.click('Medium'); h.slide('', 3); h.click('Run launch week'); },
      giant: async h => { h.click('The Lanterns tour'); h.click('Hybrid'); h.click('Small'); h.slide('', 7); h.click('Run launch week'); }
    }
  };
})();
