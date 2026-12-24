/* test only: how a reader completes each experiment of chapter 10 (see js/play.js) */
(function () {
  /* wait until a button with this exact text is on screen (the step button changes its label when a phase ends), then press it */
  const press = async (h, text) => { await h.until(() => [...h.stage.querySelectorAll('button')].some(b => b.textContent === text)); h.click(text); };
  /* wait until the tiles or the log show this text */
  const shows = (h, re) => h.until(() => re.test(h.stage.textContent));
  const clicks = (h, list) => list.forEach(t => h.click(t));
  const SPLIT3 = 'Both inputs are split into the same 3 partitions by show id', PROFILE1ST = 'Sort each fan\u2019s profile ahead of their orders';
  const BUG = 'Tonight\u2019s code has a bug', NIGHT = 'Run tonight\u2019s job';
  PLAY.ch10 = {
    pipes: {
      broken: async h => clicks(h, ['cut path', 'uniq -c']),
      top3: async h => clicks(h, ['Clear the pipeline', 'grep " 200 "', 'grep /show/', 'cut path', 'sort', 'uniq -c', 'sort -rn', 'head -3']),
      inspect: async h => clicks(h, ['cut path', 'sort', 'views.log*'])
    },
    mapreduce: {
      run: async h => { h.click('Run the mappers'); await press(h, 'Shuffle'); await press(h, 'Reduce'); },
      rekey: async h => { h.click('Run all three steps'); await press(h, 'Start over'); h.click('3'); h.click('Run all three steps'); },
      remote: async h => { h.toggle('Start each mapper on the machine that stores its block', false); h.click('Run the mappers'); }
    },
    sortjoin: {
      shuffle: async h => h.click('Shuffle and sort'),
      join: async h => h.click('Run to the end'),
      buffer: async h => { h.toggle(PROFILE1ST, false); h.click('Run to the end'); }
    },
    hashjoin: {
      broadcast: async h => { h.click('Run the join'); await shows(h, /correct/); h.click('Broadcast hash'); h.click('Run the join'); },
      oom: async h => { h.slide('Shows table', 4); h.click('Broadcast hash'); h.click('Run the join'); },
      mismatch: async h => { h.click('Partitioned hash'); h.click('Run the join'); },
      copart: async h => { h.toggle(SPLIT3, true); h.slide('Shows table', 4); h.click('Partitioned hash'); h.click('Run the join'); }
    },
    skew: {
      wait: async h => h.click('Run the job'),
      more: async h => { h.click('8'); h.click('Run the job'); },
      split: async h => { h.toggle('Split the hot key across all reducers', true); h.click('Run the job'); }
    },
    output: {
      bug: async h => { h.toggle(BUG, true); h.click(NIGHT); },
      rollback: async h => { h.toggle(BUG, true); h.click(NIGHT); await shows(h, /run 42 \(v2\)/); h.click('Point live at the previous run'); },
      fix: async h => { h.toggle(BUG, true); h.click(NIGHT); await shows(h, /run 42 \(v2\)/); h.toggle(BUG, false); h.click(NIGHT); }
    },
    lineage: {
      disk: async h => { h.click('Run'); await h.wait(4000); },
      pipe: async h => { h.click('Pipe operators together'); h.click('Run'); },
      killdisk: async h => { h.click('Run'); await h.wait(1500); h.click('Kill worker 2'); await h.wait(4000); },
      killpipe: async h => { h.click('Pipe operators together'); h.click('Run'); await h.wait(1500); h.click('Kill worker 2'); await h.wait(3000); }
    },
    boss: {
      top: async h => clicks(h, ['+ keep 200s', '+ count', '+ top 2 per group', 'city, show', NIGHT]),
      lookup: async h => clicks(h, ['Views per genre', '+ keep 200s', '+ join shows', '+ count', 'genre', 'Broadcast hash', NIGHT]),
      skew: async h => clicks(h, ['Views per membership plan', '+ keep 200s', '+ join fans', '+ count', 'plan', '64', 'Find and split', NIGHT])
    }
  };
})();
