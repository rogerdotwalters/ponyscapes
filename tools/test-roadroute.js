'use strict';
/* TOOLS - the road route, a GPS for young players (shared/roadRoute.js):  node tools/test-roadroute.js
 * from the village to a far town the way keeps to the stone roads (not straight across the land), starts at your feet and ends at the place, is
 * simplified to the turns, and a near place gets no route (go straight). */
const assert = require('assert');
const { run } = require('./headless')();
let passed = 0;
const test = (name, fn) => { try { fn(); passed++; console.log('  ok   ' + name); } catch (e) { console.error('  FAIL ' + name + '\n       ' + (e.stack || e).split('\n').slice(0, 8).join('\n       ')); process.exitCode = 1; } };

run(`globalThis.W = new World(5); globalThis.T = W.terrain; T.highways.has(0, 0);
  const sq = Village.square; globalThis.from = { x: (sq.x0 + sq.x1) / 2 + 0.5, y: (sq.y0 + sq.y1) / 2 + 0.5 };`);

test('to every far town the route keeps to the roads, from your feet to the place', () => {
  const r = JSON.parse(run(`JSON.stringify(T.kingdoms.list.slice(0, 4).map(k => { const g = k.spot('gate'), p = RoadRoute.find(T, from, g);
    if (!p) return { k: k.def.id, none: true };
    let len = 0; for (let i = 1; i < p.length; i++) len += Math.hypot(p[i][0] - p[i - 1][0], p[i][1] - p[i - 1][1]);
    return { k: k.def.id, road: RoadRoute.onRoad(T, p), start: p[0], end: p[p.length - 1], g: [g.x, g.y], pts: p.length, len, straight: Math.hypot(g.x - from.x, g.y - from.y) }; }))`));
  for (const x of r) {
    assert.ok(!x.none, 'a route was found to ' + x.k);
    assert.ok(x.road > 0.85, `${x.k}: mostly on the roads (${x.road.toFixed(2)})`);
    assert.deepStrictEqual(x.start, [run('from.x'), run('from.y')], 'it starts where you are');
    assert.deepStrictEqual(x.end, x.g, 'it ends at the place');
    assert.ok(x.len >= x.straight - 1 && x.len < x.straight * 4, `${x.k}: not wildly longer than straight (the roads follow the lands) (${x.len.toFixed(0)} vs ${x.straight.toFixed(0)})`);
    assert.ok(x.pts < x.len / 2, 'only the turns are kept');
  }
});

test('a near place gets no route (just go straight)', () => {
  assert.strictEqual(run(`RoadRoute.find(T, from, { x: from.x + 6, y: from.y + 4 })`), null);
});

test('asking again is quick (the land is remembered)', () => {
  const ms = run(`(() => { const g = T.kingdoms.list[2].spot('gate'); RoadRoute.find(T, from, g); const t0 = Date.now(); RoadRoute.find(T, from, g); return Date.now() - t0; })()`);
  assert.ok(ms < 150, 'second search ' + ms + ' ms');
});

console.log(`${passed} passed`);
