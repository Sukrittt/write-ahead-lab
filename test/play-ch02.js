/* test only: how a reader completes each experiment of chapter 2 (see js/play.js) */
PLAY.ch02 = {
  shapes: {
    three: async h => { h.click('Tables'); await h.wait(200); h.click('Graph'); },
    split: async h => { h.click('Home venue'); await h.wait(200); h.click('Tables'); },
    edge: async h => { h.click('An order'); await h.wait(200); h.click('Graph'); }
  },
  locality: {
    doc: async h => { h.click('Fetch'); },
    scatter: async h => { h.click('Tables'); h.slide('Orders on file', 12); h.click('Fetch'); },
    field: async h => { h.slide('Orders on file', 16); h.click('Name only'); h.click('Fetch'); },
    grow: async h => { h.click('Place one more order'); await h.wait(1500); h.click('Tables'); h.click('Place one more order'); }
  },
  manytomany: {
    one: async h => { h.click('Rename the artist'); },
    many: async h => { h.click('Copy the name'); h.click('Rename the artist'); },
    stale: async h => { h.click('Copy the name'); h.toggle('Update job crashes partway', true); h.click('Rename the artist'); },
    join: async h => { h.click('Open a profile'); await h.wait(300); h.click('Copy the name'); h.click('Open a profile'); }
  },
  schema: {
    migrate: async h => { h.click('Change the format'); },
    reject: async h => { h.click('Add a bad record'); },
    break: async h => { h.click('Schema on read'); h.click('Change the format'); h.click('Read all'); },
    both: async h => { h.click('Schema on read'); h.click('Change the format'); h.toggle('Reader handles both formats', true); h.click('Read all'); }
  },
  declarative: {
    loop: async h => { h.click('Run the loop'); },
    index: async h => { h.toggle('Index on sold', true); h.click('Run the query'); },
    stuck: async h => { h.toggle('Index on sold', true); h.click('Run the loop'); },
    flip: async h => { h.toggle('Index on sold', true); h.slide('Sold above', 2000); h.click('Run the query'); }
  },
  graph: {
    two: async h => { h.click('Run traversal'); },
    deep: async h => { h.slide('Up to', 4); h.click('Run traversal'); },
    kind: async h => { h.click('Run traversal'); await h.wait(2800); h.click('went with'); h.click('Run traversal'); }
  },
  boss: {
    journal: async h => { h.click('Copy into each record'); h.click('Run the month'); },
    vouch: async h => { h.click('Presale chain'); h.click('Graph'); h.click('Separate records'); h.click('Run the month'); },
    gear: async h => { h.click('Venue calendar'); h.click('Relational'); h.click('Separate records'); h.click('Run the month'); }
  }
};
