/* test only: how a reader completes each experiment of chapter 9 (see js/play.js) */
(function () {
  const CLAIM = 'A and B both claim "moss"', PART = 'Partition: leader + 1 cut off';
  /* station 6: followers N3, N4, N5 in the 3D ring (radius 3.5, node i at angle i/5 of a turn, starting at the back) */
  const N3 = [2.057, 0.45, 2.832], N4 = [-2.057, 0.45, 2.832], N5 = [-3.329, 0.45, -1.082];
  const tile = (h, label) => { const t = [...h.stage.querySelectorAll('.tile')].find(n => n.querySelector('small').textContent === label); return t ? t.querySelector('b').textContent : ''; };
  const twoLeaders = h => h.until(() => tile(h, 'Acting as leader').includes(','), 9000);   // what the hint tells the reader to wait for
  const incidents = (level, picks) => async h => { h.click(level); for (const p of picks) h.click(p); h.click('Run the incidents'); };
  PLAY.ch09 = {
    linear: {
      stale: async h => { h.click('Run the race'); },
      overlap: async h => { h.click('A writes a higher bid'); await h.wait(700); h.click('B reads'); },
      fix: async h => { h.click('The leader'); h.click('Run the race'); }
    },
    partition: {
      refuse: async h => { h.toggle('Link up', false); h.click('Sell one at South'); },
      oversell: async h => {
        h.click('Reset'); h.click('Answers locally'); h.toggle('Link up', false);
        for (const b of ['Sell one at North', 'Sell one at North', 'Sell one at South', 'Sell one at South']) { h.click(b); await h.wait(250); }
        h.toggle('Link up', true);
      },
      latency: async h => { h.click('Sell one at South'); await h.wait(1500); h.click('Answers locally'); h.click('Sell one at South'); }
    },
    lamport: {
      jump: async h => { for (let i = 0; i < 3; i++) h.click('A works'); h.click('A \u2192 B'); },
      race: async h => { h.click(CLAIM); },
      wait: async h => { h.click('After hearing from all'); h.click(CLAIM); },
      stuck: async h => { h.click('After hearing from all'); h.toggle('C is down', true); h.click(CLAIM); }
    },
    log: {
      diverge: async h => { h.click('Race two commands'); },
      agree: async h => { h.click('Total order'); h.click('Race two commands'); },
      replay: async h => { h.click('Total order'); h.click('Race two commands'); await h.wait(2500); h.click('Wipe node 3 and replay'); }
    },
    twopc: {
      commit: async h => { h.click('Start a checkout'); },
      abort: async h => { h.click('No'); h.click('Start a checkout'); },
      doubt: async h => { h.click('Crashes after the votes'); h.click('Start a checkout'); await h.until(() => h.done('doubt'), 12000); },
      recover: async h => { h.click('Crashes after the votes'); h.click('Start a checkout'); await h.wait(2500); h.click('Restart the coordinator'); }
    },
    election: {
      elect: async h => { h.click('Crash the leader'); },
      minority: async h => { h.toggle(PART, true); await twoLeaders(h); h.click('Client writes'); },
      stepdown: async h => { h.toggle(PART, true); await twoLeaders(h); h.toggle(PART, false); },
      stall: async h => { for (const n of [N3, N4, N5]) { h.tap3(n); await h.wait(300); } h.click('Client writes'); }
    },
    equiv: {
      race: async h => { h.click('Race two proposals'); },
      flip: async h => { h.toggle('B is on the faster link', true); h.click('Race two proposals'); },
      four: async h => { for (const v of ['Lock', 'Username', 'Commit', 'Order']) { h.click(v); h.click('Race two proposals'); await h.wait(1600); } }
    },
    boss: {
      name: incidents('One username, one fan', ['Leader + majority log', 'Answers lookups only', 'Majority vote, new term']),
      lock: incidents('One payout run at a time', ['Leader + majority log', 'Its 10 s lease runs out', 'Yes', 'Refuses everything']),
      transfer: incidents('Both sides or neither', ['2PC, replicated coordinator', 'Asks the other shard', 'A majority of its nodes'])
    }
  };
})();
