/* test only: how a reader completes each experiment of chapter 6 (see js/play.js) */
(function () {
  const W20 = 'Write 20 keys', LAND = 1500;   // a batch of 20 takes about a second to land, and the buttons ignore clicks until it has
  PLAY.ch06 = {
    why: {
      fit: async h => { h.slide('Nodes', 2); },
      // three nodes sit centered in the picture, so the middle one is under the middle of the canvas
      lose: async h => { h.slide('Nodes', 3); await h.wait(300); h.tap(0.5, 0.5); },
      survive: async h => { h.click('Restart crashed nodes'); h.click('2'); h.slide('Nodes', 3); await h.wait(300); h.tap(0.5, 0.5); }
    },
    range: {
      names: async h => { h.click(W20); await h.wait(LAND); h.click(W20); },
      hot: async h => { h.click('Order time'); h.click(W20); },
      scan: async h => { h.click(W20); await h.wait(LAND); h.click('Range scan'); },
      split: async h => { h.click('Order time'); h.click(W20); await h.wait(LAND); h.click('Split the fullest partition'); h.click(W20); }
    },
    hash: {
      even: async h => { h.click(W20); await h.wait(LAND); h.click(W20); },
      scatter: async h => { h.click(W20); await h.wait(LAND); h.click('Range scan'); },
      pair: async h => { h.click('(show, time)'); h.click(W20); await h.wait(LAND); h.click('Range scan'); }
    },
    hot: {
      overload: async h => { h.click('Send 100 writes'); },
      spread: async h => { h.click('16 sub-keys'); h.click('Send 100 writes'); },
      read16: async h => { h.click('16 sub-keys'); h.click('Read the sold count'); }
    },
    rebalance: {
      mod: async h => { h.click('Add a node'); },
      fixed: async h => { h.click('Fixed partitions'); h.click('Add a node'); },
      ring: async h => { h.click('Ring + vnodes'); h.click('Add a node'); },
      v1: async h => { h.click('Ring + vnodes'); h.slide('Virtual nodes per node', 1); }
    },
    secondary: {
      scatter: async h => { h.click('Find folk shows'); },
      localw: async h => { h.click('Add a folk show'); },
      one: async h => { h.click('Global, split by term'); h.click('Find folk shows'); },
      stale: async h => { h.click('Global, split by term'); h.click('Add a folk show'); await h.wait(1000); h.click('Find folk shows'); }
    },
    routing: {
      direct: async h => { h.click('Send a request'); },
      stale: async h => { h.click('Move a partition'); h.click('Send a request'); },
      tier: async h => { h.click('Routing tier'); h.click('Send a request'); },
      push: async h => { h.toggle('Push map changes to whoever routes', true); h.click('Move a partition'); h.click('Send a request'); }
    },
    // challenge levels: pick the workload, set the four choices, run the week
    boss: {
      sensors: async h => { h.click('Scanner telemetry'); h.click('Owner, sorted ranges'); h.click('No keys'); h.click('Local'); h.click('Fixed partitions'); h.click('Run the week'); },
      social: async h => { h.click('One very loud artist'); h.click('Owner, hashed'); h.click('Hot keys only'); h.click('Global'); h.click('Hash ring'); h.click('Run the week'); },
      launch: async h => { h.click('Tour season'); h.click('Owner, hashed'); h.click('No keys'); h.click('Local'); h.click('Fixed partitions'); h.click('Run the week'); }
    }
  };
})();
