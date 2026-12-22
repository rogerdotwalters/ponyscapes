'use strict';
/* TOOLS - the kingdoms and the roads in Node (no browser):  node tools/test-kingdoms.js
 * every land without a town has a kingdom on clear land in the middle of it; each becomes a town with a castle (that nobody can take down),
 * cottages and stockpiles, and a ruler in front of the castle; stone roads join every town through the gates, and you can walk them end to end;
 * the roads come out the same on every machine; the map lists every kingdom. */
const assert = require('assert');
const { run } = require('./headless')();
let passed = 0;
const test = (name, fn) => { try { fn(); passed++; console.log('  ok   ' + name); } catch (e) { console.error('  FAIL ' + name + '\n       ' + (e.stack || e).split('\n').slice(0, 5).join('\n       ')); process.exitCode = 1; } };

run(`globalThis.S = new GameServer(1); globalThis.A = S.addPlayer(); globalThis.P = S.players[A]; S.step(); S._ensureTowns();
  globalThis.T = S.map.terrain; globalThis.KL = T.kingdoms; globalThis.H = T.highways; 0`);

test('every land without a town has one kingdom, on clear land in the middle of it', () => {
  const o = JSON.parse(run(`JSON.stringify((() => {
    const Z = T.layers.zones, lands = Zones.all().filter(z => z.parent && z.id !== 'orchard').map(z => z.id).sort();
    const placed = KL.list.map(k => k.def.zone).sort();
    const bad = KL.list.filter(k => { const r = k.rect; for (let y = r.y0; y <= r.y1; y++) for (let x = r.x0; x <= r.x1; x++) if (Z.kindAt(x, y) !== ZONE_KIND.LAND || Z.at(x, y).index !== k.zone) return true; return false; }).map(k => k.def.id);
    const overlap = KL.list.some((a, i) => KL.list.some((b, j) => i !== j && !(a.rect.x1 < b.rect.x0 || b.rect.x1 < a.rect.x0 || a.rect.y1 < b.rect.y0 || b.rect.y1 < a.rect.y0)));
    return { lands, placed, bad, overlap, n: Kingdoms.all().length };
  })())`));
  assert.strictEqual(o.n, 9, 'nine kingdoms');
  assert.deepStrictEqual(o.placed, o.lands, 'one in every land: ' + JSON.stringify(o));
  assert.deepStrictEqual(o.bad, [], 'all on land of their own land');
  assert(!o.overlap, 'no two overlap');
});

test('each kingdom is a town with a castle, cottages and stockpiles; its castle cannot be taken down', () => {
  const o = JSON.parse(run(`JSON.stringify((() => {
    const towns = S.map.towns, out = {};
    for (const k of KL.list) {
      const built = k.plan.map(b => (S.map.built[tileKey(b.tx, b.ty)] || {}).c);
      out[k.def.id] = { town: !!towns[k.def.id] && towns[k.def.id].name === k.def.name, castle: built[0], cottages: built.filter(c => c === 'pony_cottage').length, piles: built.filter(c => /^stockpile_/.test(c)).length,
        food: (S.map.stockpiles[tileKey(k.plan[5].tx, k.plan[5].ty)] || { items: {} }).items.apple || 0 };
    }
    const k = KL.get('puffcap'), c = k.plan[0]; P.x = c.tx + 4; P.y = c.ty + 7.6; P.facing = -Math.PI / 2;
    const hit = BuildSystem.findDemolishable(S.map, P, 3, true);
    return { out, demolish: hit ? hit.type || hit.structure || 'something' : null, planned: KL.isPlanned(c.tx, c.ty) };
  })())`));
  for (const [id, k] of Object.entries(o.out)) {
    assert(k.town, id + ' is a town'); assert.strictEqual(k.castle, 'palace', id + ' castle');
    assert.strictEqual(k.cottages, 4, id + ' cottages'); assert.strictEqual(k.piles, 3, id + ' stockpiles'); assert(k.food > 0, id + ' has food');
  }
  assert(o.planned, 'the castle is the kingdom\'s own'); assert.strictEqual(o.demolish, null, 'nothing to take down at the castle gate: ' + o.demolish);
});

test('every ruler lives on the royal square in front of their castle', () => {
  const o = JSON.parse(run(`JSON.stringify(Kingdoms.all().map(k => { const def = Npcs.get(k.ruler), h = npcHome(def, T), s = KL.spot(k.id, 'ruler'), n = S.npcs.npcs['n_' + k.ruler];
    return { id: k.id, ruler: !!def, home: h && Math.hypot(h.x - s.x, h.y - s.y), there: n && Math.hypot(n.x - s.x, n.y - s.y), pony: !!PonyVillagers.look(def.pony) }; }))`));
  for (const k of o) { assert(k.ruler && k.pony, k.id + ' has a ruler pony'); assert(k.home < 0.01, k.id + ' home'); assert(k.there < 4, k.id + ' ruler is there: ' + k.there); }
});

test('stone roads join every town through the gates, and you can walk each one end to end', () => {
  const o = JSON.parse(run(`JSON.stringify((() => {
    const routes = H.routes, ids = new Set(['meadows', 'apple_kingdom', ...KL.list.map(k => k.def.id)]);
    const joined = new Set(); for (const r of routes) if (r.ok) { joined.add(r.from); joined.add(r.to); }
    const tiles = [...H.set].map(k => [(k % 65536) - 32768, Math.floor(k / 65536) - 32768]);
    const stone = tiles.filter(([x, y]) => S.map.tile(x, y) === TILE.STONE).length;
    for (const z of Zones.all()) T.layers.zones.unlock(z.index);                     // (every gate open, as after every guardian has fallen)
    // walk each road: a flood over road tiles and town paving from Meadowbrook's square reaches every kingdom's square
    const onWay = (x, y) => H.has(x, y) || (S.map.tile(x, y) === TILE.STONE && !S.map.navBlocked(x, y)) || T.layers.zones.kindAt(x, y) === ZONE_KIND.GATE;
    const seen = new Set(), q = [[19, 21]]; seen.add(HighwayLayer.key(19, 21));
    while (q.length && seen.size < 200000) { const [x, y] = q.pop(); for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const nx = x + dx, ny = y + dy, k = HighwayLayer.key(nx, ny); if (seen.has(k) || !onWay(nx, ny) || S.map.navBlocked(nx, ny)) continue; seen.add(k); q.push([nx, ny]); } }
    const reached = KL.list.filter(k => { const c = k.spot('centre'); return seen.has(HighwayLayer.key(Math.floor(c.x), Math.floor(c.y))); }).map(k => k.def.id);
    return { n: routes.length, ok: routes.filter(r => r.ok).length, all: [...ids].every(i => joined.has(i)), stone, tiles: tiles.length, reached, apple: tiles.some(([x, y]) => T.apple.inside(x, y, 1) && !T.apple.inside(x, y) && seen.has(HighwayLayer.key(x, y))) };
  })())`));
  assert.strictEqual(o.n, 10, 'a road for every land off another'); assert.strictEqual(o.ok, 10, 'every road was found');
  assert(o.all, 'every town is on a road');
  assert(o.stone > o.tiles * 0.97, `the roads are stone: ${o.stone} of ${o.tiles}`);
  assert.strictEqual(o.reached.length, 9, 'walk from Meadowbrook to every kingdom: ' + JSON.stringify(o.reached)); assert(o.apple, 'and to the Apple Kingdom');
});

test('the roads and kingdoms come out the same on another machine (a pure function of the seed)', () => {
  const o = JSON.parse(run(`JSON.stringify((() => { const S2 = new GameServer(1), T2 = S2.map.terrain;
    const a = [...H.set].sort().join(','), b = [...T2.highways.set].sort().join(',');
    return { same: a === b, kings: JSON.stringify(KL.list.map(k => k.rect)) === JSON.stringify(T2.kingdoms.list.map(k => k.rect)) }; })())`));
  assert(o.same, 'the same roads'); assert(o.kings, 'the same plots');
});

test('the map lists every kingdom', () => {
  const o = JSON.parse(run(`JSON.stringify((() => { const game = { local: P, worldMap: S.map, map: S.map, questLog: { active: {}, done: {} } };
    const wps = Waypoints.collect(game).filter(w => w.group === 'kingdom'); return { n: wps.length, icons: wps.every(w => w.icon) }; })())`));
  assert.strictEqual(o.n, 10, 'nine kingdoms and the Apple Kingdom'); assert(o.icons);
});

console.log(`\n${passed} passed${process.exitCode ? ', some FAILED' : ''}`);
