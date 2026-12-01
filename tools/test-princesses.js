'use strict';
/* TOOLS - Princess Celestia and Princess Luna, the pony villagers (data/npcs/celestia.js, luna.js; legends in data/ponies/legends.js):  node tools/test-princesses.js */
const assert = require('assert');
const { run } = require('./headless')();
let passed = 0, failed = 0;
const test = (name, fn) => { try { fn(); passed++; console.log('  ok   ' + name); } catch (e) { failed++; console.log('  FAIL ' + name + '\n       ' + String(e.stack || e).split('\n').slice(0, 4).join('\n       ')); } };
run(`globalThis.S = new GameServer(1337); globalThis.A = S.addPlayer();`);

test('both are villagers, named for a legendary alicorn each, with a look the pony sprite can draw', () => {
  const o = JSON.parse(run(`JSON.stringify(['celestia', 'luna'].map(id => { const d = Npcs.get(id), v = PonyVariants.findIndex(x => x.id === d.pony), look = PonyLook.fromGene(9100, v, 'legendary'), k = AnimalDefs['pony_' + d.pony];
    return { id, pony: d.pony, role: d.role, variant: v, legend: !!PonyVariants[v].legend, horn: !!k.horn, wings: !!k.wings, rarity: PonyLook.describe(look).rarity.name, mark: PonyLook.describe(look).mark }; }))`));
  assert.deepStrictEqual(o.map(x => x.id), ['celestia', 'luna']);
  for (const x of o) { assert(x.variant > 0 && x.legend, x.id + ' is a legend variety'); assert(x.horn && x.wings, x.id + ' is an alicorn'); assert.strictEqual(x.rarity, 'Legendary'); }
  assert.strictEqual(o[0].mark, 'sun'); assert.strictEqual(o[1].mark, 'moon');
});
test('they stand in the village on open ground, apart from everyone else, and keep out all day (no house to go to)', () => {
  const o = JSON.parse(run(`JSON.stringify(['n_celestia', 'n_luna'].map(id => { const n = S.npcs.npcs[id], m = S.map; return { id, x: n.x, y: n.y, blocked: circleBlocked(m, n.x, n.y, 0.3), inVillage: n.x > Village.area.x0 && n.x < Village.area.x1 && n.y > Village.area.y0 && n.y < Village.area.y1, at: n.at, inside: n.inside, house: !!n.houseSite,
    nearest: Math.min(...Object.values(S.npcs.npcs).filter(o => o !== n).map(o => Math.hypot(o.x - n.x, o.y - n.y))) }; }))`));
  for (const x of o) { assert(!x.blocked && x.inVillage, x.id + ' stands in the open'); assert.strictEqual(x.house, false); assert.strictEqual(x.inside, false); assert(x.nearest > 2, x.id + ' is not on top of someone: ' + x.nearest.toFixed(1)); }
});
test('they talk, more as you become friends, and fill in your name', () => {
  const o = JSON.parse(run(`JSON.stringify(['n_celestia', 'n_luna'].map(id => { const n = S.npcs.npcs[id], line = n.lineFor(A, 'Sam'); return { line, bands: n.def.talk.map(b => b.min) }; }))`));
  for (const x of o) { assert(x.line.length > 10); assert.deepStrictEqual(x.bands, [1, 3, 7, 13]); }
});
test('days and nights: they are still out at midnight', () => {
  run(`S.tick = Math.round(CONFIG.sim.tickRate * 60 * 1); for (let i = 0; i < 5; i++) S.step();`);
  const o = JSON.parse(run(`JSON.stringify(['n_celestia', 'n_luna'].map(id => ({ at: S.npcs.npcs[id].at, inside: S.npcs.npcs[id].inside })))`));
  for (const x of o) assert.strictEqual(x.inside, false);
});
console.log(passed + ' passed' + (failed ? ', ' + failed + ' FAILED' : ''));
process.exit(failed ? 1 : 0);
