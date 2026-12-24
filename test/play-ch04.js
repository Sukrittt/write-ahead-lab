/* test only: how a reader completes each experiment of chapter 4 (see js/play.js) */
(function () {
  const send = async (h, change) => { h.click(change); h.click('Send to the old reader'); };
  const run4 = async (h, change) => { if (change) h.click(change); h.click('Run the four reads'); };
  /* database road: save, edit, read back, letting each packet land */
  const roundTrip = async h => { h.click('v2 saves an order'); await h.wait(800); h.click('v1 edits seats and saves'); await h.wait(1400); h.click('v2 reads it back'); };
  const plan = async (h, level, steps) => { h.click(level); await h.wait(200); for (const s of steps) { h.click(s); await h.wait(60); } h.click('Run the rollout'); };
  PLAY.ch04 = {
    bytes: {
      both: async h => { h.tap(0.375, 0.21); await h.wait(200); h.click('Tagged binary'); },
      varint: async h => { h.click('Tagged binary'); h.slide('seats', 200); },
      precise: async h => { h.toggle('Huge id: 2^53 + 1', true); h.click('Decode it back'); }
    },
    tags: {
      rename: h => send(h, 'Rename fan'),
      skip: h => send(h, 'Add email, tag 5'),
      gone: h => send(h, 'Remove seats'),
      reuse: h => send(h, 'Give tag 3 to discount')
    },
    compat: {
      safe: h => run4(h),
      back: h => run4(h, 'Add required'),
      fwd: h => run4(h, 'Drop required'),
      /* cells: one tap marks "works", two mark "breaks". Reusing a tag breaks both mixed pairings. */
      predict: async h => { h.click('Reuse tag'); h.tap(0.35, 0.34); h.tap(0.78, 0.34); h.tap(0.78, 0.34); h.tap(0.35, 0.76); h.tap(0.35, 0.76); h.tap(0.78, 0.76); h.click('Run the four reads'); }
    },
    resolve: {
      default: async h => { h.toggle('Reader adds tier', true); },
      nodefault: async h => { h.toggle('Reader adds tier', true); h.toggle('tier has a default', false); },
      rename: async h => { h.toggle('Reader renames fan to fanName', true); await h.wait(300); h.toggle('with alias fan', true); },
      blind: async h => { h.toggle('Writer adds email', true); h.toggle('Reader has the writer\u2019s schema', false); }
    },
    rolling: {
      safe: async h => { h.click('Roll through all'); await h.until(() => h.done('safe'), 25000); },
      unsafe: async h => { h.click('Add required field'); for (let i = 0; i < 3; i++) { h.click('Upgrade next server'); await h.wait(1400); } await h.until(() => h.done('unsafe'), 20000); },
      other: async h => { h.click('Drop a required field'); h.click('Upgrade next server'); await h.until(() => h.done('other'), 20000); },
      stop: async h => { h.click('Add required field'); h.click('Stop everything and upgrade'); }
    },
    flows: {
      drop: h => roundTrip(h),
      keep: async h => { h.toggle('Old code carries unknown fields through', true); await roundTrip(h); },
      first: async h => { h.click('Via service call'); h.toggle('Client on v2', true); h.click('Call: price 3 seats'); },
      backlog: async h => { h.click('Via message broker'); h.click('Publish a message'); await h.wait(700); h.toggle('Consumer on v2', true); h.click('Consume one'); }
    },
    boss: {
      retire: h => plan(h, 'Retire the fax column', ['Schema: make fax optional', 'Deploy invoice service v2*', 'Deploy app v2*', 'Deploy app v3*', 'Schema: drop column fax']),
      split: h => plan(h, 'Split the fan name in two', ['Schema: add first and last, optional', 'Deploy app v2*', 'Backfill*', 'Deploy app v3*', 'Deploy app v4*', 'Schema: drop column fan', 'Schema: make first and last required']),
      type: h => plan(h, 'Change a type, with phones you cannot upgrade', ['Schema: add cents, optional', 'Deploy app v2*', 'Backfill*', 'Deploy app v3*', 'Deploy promoter report v2*', 'Schema: make cents required'])
    }
  };
})();
