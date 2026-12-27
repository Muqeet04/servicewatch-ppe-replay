// ServiceWatch | Synthetic PPE alert replay, one camera per run.
const {tracker} = require('./tracker');
const assert = require('node:assert/strict');

// M = missing hard hat, H = hard hat seen, ? = uncertain, - = no box.
// Rows are independent tracks. Order of boxes alternates between frames.
function replay(rows, reset = 2) {
  const track = tracker(), active = new Map(), events = [];
  let raw = 0;
  for (let i = 0; i < Math.max(...rows.map(r => r.length)); i++) {
    const samples = rows.map((r,j) => ({
      box: [0.12 + 0.5*j + 0.01*i, 0.2, 0.15, 0.52], label:r[i]
    })).filter(s => s.label && s.label !== '-');
    if (i % 2) samples.reverse();
    const people = track(samples.map(s => s.box), i/4);
    const visible = new Set(people.map(p => p.id));
    for (const id of active.keys()) {
      if (!visible.has(id)) active.set(id, 0);
    }
    people.forEach(({id}, j) => {
      const label = samples[j].label;
      if (label === 'M') {
        raw++;
        if (!active.has(id)) events.push({id, seconds:i/4});
        active.set(id, 0);
      } else if (active.has(id)) {
        const count = label === 'H' ? active.get(id) + 1 : 0;
        if (count >= reset) active.delete(id);
        else active.set(id, count);
      }
    });
  }
  return {raw, queued:events.length, events};
}

const cases = [
  // Scenario, input, per-frame alerts, expected queue, scripted incidents
  ['Persistent', ['MMMMMM'], 6, 1, 1],
  ['Brief occlusion', ['MM--MM'], 4, 1, 1],
  ['Uncertain view', ['M??M'], 2, 1, 1],
  ['One noisy reading', ['MMHMM'], 4, 1, 1],
  ['Clear and recur', ['MMHHMM'], 4, 2, 2],
  ['Two people', ['MMMM','HMMM'], 7, 2, 2],
  ['No violation', ['HH?HH'], 0, 0, 0],
  ['Long gap, same person', ['MM-----MM'], 4, 2, 1],
  ['Brief genuine recovery', ['MMHMM'], 4, 1, 2],
  ['Isolated false detection', ['HHMHH'], 1, 1, 0]
];

if (require.main === module) {
  for (const [name, rows, raw, expected, truth] of cases) {
    const r = replay(rows);
    assert.equal(r.raw, raw, name);
    assert.equal(r.queued, expected, name);
    console.log(name, {raw, queued:r.queued, scripted:truth});
  }
  assert.equal(replay(['HMMM']).events[0].seconds, 0.25);
  assert.equal(replay(['MHHM']).events[1].seconds, 0.75);
  assert.equal(replay(['MH?HM']).queued, 1);
  assert.equal(replay(['MH-HM']).queued, 1);
  assert.equal(replay(['MMHMM'],1).queued, 2);
  assert.equal(replay(['MMHHMM'],3).queued, 1);
  console.log('10 scenario checks and 6 timing/reset checks passed.');
}
module.exports = {replay, cases};
