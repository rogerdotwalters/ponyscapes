'use strict';
/* TOOLS - the Apple Kingdom in Node (no browser):  node tools/test-apple-kingdom.js
 * it lands inside the Orchard on every seed tried, on clear ground, the same on the server and a player's machine; it starts as a town with its
 * farmhouse, Granary, a cottage and orchard rows, the barn and two cottages as repairs that cannot be called off and buildings that cannot be taken
 * down; Applejack lives there and her two quests follow the town; it all survives a save. */
const assert = require('assert');
const { run } = require('./headless')();
let passed = 0;
const same = (a, b, m) => assert.strictEqual(JSON.stringify(a), JSON.stringify(b), m);
const test = (name, fn) => { try { fn(); passed++; console.log('  ok   ' + name); } catch (e) { console.error('  FAIL ' + name + '\n       ' + (e.stack || e).split('\n').slice(0, 5).join('\n       ')); process.exitCode = 1; } };

run(`globalThis.S = new GameServer(777); globalThis.A = S.addPlayer(); globalThis.P = S.players[A];
  GameSettings.setClock(S.tick, 10); S.step();
  globalThis.L = S.map.terrain.apple; globalThis.AK = S.map.towns.apple_kingdom;
  S.map.ensureAround(L.spot('centre').x, L.spot('centre').y, 3);
  globalThis.pony = (x, y) => { const a = S.animals.release('pony_earth', x, y, A, undefined, { level: 2 }); a.leashed = false; a.main = false; return a; };
  globalThis.go = (x, y) => { P.x = x; P.y = y; S.map.ensureAround(x, y, 2); };
`);

test('it lands inside the Orchard on clear ground, on every seed', () => {
  const out = run(`(() => { const bad = [];
    for (const seed of [1, 7, 42, 777, 1234, 9001, 31337, 55555, 2024, 86]) {
      const T = new TerrainGenerator(seed), r = T.apple.rect, z = T.layers.zones, orchard = Zones.all().find(d => d.id === 'orchard').index;
      for (let y = r.y0 - 1; y <= r.y1 + 1; y++) for (let x = r.x0 - 1; x <= r.x1 + 1; x++) {
        const t = T.tile(x, y);
        if (z.kindAt(x, y) !== ZONE_KIND.LAND || z.at(x, y).index !== orchard || (t !== TILE.GRASS && t !== TILE.DIRT && !T.highways.has(x, y)) || T.caveSites.covers(x, y) || T.hasTree(x, y, t)) { bad.push(seed + '@' + x + ',' + y); break; }
      }
    } return bad; })()`);
  same(out, []);
});

test('a player machine puts it in the same place', () => {
  same(run('new TerrainGenerator(777).apple.rect'), run('L.rect'));
});

test('it starts as a town: farmhouse, Granary with apples, a cottage, and orchard rows of many kinds', () => {
  const out = run(`(() => {
    const at = b => (S.map.built[tileKey(b.tx, b.ty)] || {}).c || null, plan = L.plan, r = L.rect, kinds = new Set(); let trees = 0;
    for (let y = r.y0; y <= r.y1; y++) for (let x = r.x0; x <= r.x1; x++) { const p = S.map.propAt(x, y); if (p && p.t === 'tree' && p.forage === 'apple_tree') { trees++; kinds.add(p.drop); } }
    const g = Stockpiles.list(S.map).find(q => q.resource === 'produce' && L.inside(q.tx, q.ty));
    return { town: AK && AK.name, built: plan.filter(b => !b.repair).map(at), repairs: plan.filter(b => b.repair).map(b => S.map.projects[tileKey(b.tx, b.ty)]).map(p => p && [p.type, !!p.fixed, Projects.stocked(p), Object.keys(p.have).length > 0]), trees, kinds: kinds.size, apples: g && g.items.apple };
  })()`);
  assert.strictEqual(out.town, 'Apple Kingdom');
  same(out.built, ['farmhouse', 'stockpile_food', 'stockpile_wood', 'stockpile_craft', 'stockpile_bat', 'pony_cottage', 'stockpile_silo', 'cider_mill', 'apple_stand']);
  same(out.repairs, [['barn', true, false, true], ['pony_cottage', true, false, true], ['pony_cottage', true, false, true]]);
  assert(out.trees >= 30, out.trees + ' trees'); assert(out.kinds >= 4, out.kinds + ' kinds');
  assert(out.apples >= 30);
});

test('its own buildings cannot be taken down, nor its repairs called off', () => {
  const out = run(`(() => {
    const fh = L.plan.find(b => b.type === 'farmhouse'), barn = L.plan.find(b => b.type === 'barn');
    go(fh.tx + 1.5, fh.ty + 3.4); P.facing = -Math.PI / 2;
    const hit = BuildSystem.findDemolishable(S.map, P, 3, true);
    go(barn.tx + 2.5, barn.ty + 5); S._townCancel(A, { key: String(tileKey(barn.tx, barn.ty)) });
    return { hit: hit && hit.type, still: !!S.map.projects[tileKey(barn.tx, barn.ty)] };
  })()`);
  assert(!out.hit || !/farmhouse/.test(out.hit), 'demolishable: ' + out.hit);
  assert(out.still, 'the barn repair stays');
});

test('Applejack lives there; Applebuck Season ends when three ponies move in', () => {
  const out = run(`(() => {
    const aj = Object.values(S.npcs.npcs).find(n => n.type === 'applejack'), spot = L.spot('applejack');
    go(aj.x + 0.5, aj.y + 1);
    S.quests.accept(A, 'applebuck_season');
    const took = !!S.quests.log.active.applebuck_season;
    for (let i = 0; i < 3; i++) { const a = pony(aj.x + 1 + i, aj.y + 2); S._townJoin(A, { animal: a.id, town: 'apple_kingdom', house: '' }); }
    for (let i = 0; i < 30 * 6; i++) { go(aj.x + 0.5, aj.y + 1); S.step(); }
    return { near: Math.hypot(aj.x - spot.x, aj.y - spot.y), took, done: !!S.quests.log.done.applebuck_season, residents: S.map.townInfo.apple_kingdom.residents };
  })()`);
  assert(out.near < 6, 'Applejack is at her spot (' + out.near + ')');
  assert(out.took, 'quest taken'); assert.strictEqual(out.residents, 3); assert(out.done, 'Applebuck Season done');
});

test('Raise the Barn ends when builder ponies finish the Big Red Barn', () => {
  const out = run(`(() => {
    const aj = Object.values(S.npcs.npcs).find(n => n.type === 'applejack'), barn = L.plan.find(b => b.type === 'barn'), key = tileKey(barn.tx, barn.ty);
    go(aj.x + 0.5, aj.y + 1); S.quests.accept(A, 'barn_raising');
    const took = !!S.quests.log.active.barn_raising;
    const g = Stockpiles.list(S.map).find(q => q.resource === 'wood' && L.inside(q.tx, q.ty));
    Object.assign(S.map.stockpiles[g.key].items, { plank: 60, rope: 20, string: 20, stone: 20 });
    const b = pony(barn.tx + 2.5, barn.ty + 5.5); S._ponyJob(A, { animal: b.id, job: 'build' });
    for (let i = 0; i < 30 * 240 && S.map.projects[key]; i++) { go(b.x + 2, b.y + 2); S.step(); }
    for (let i = 0; i < 30 * 3; i++) S.step();
    return { took, built: (S.map.built[key] || {}).c, done: !!S.quests.log.done.barn_raising, st: b.work.st };
  })()`);
  assert(out.took, 'quest taken'); assert.strictEqual(out.built, 'barn', 'the barn stands (' + out.st + ')'); assert(out.done, 'Raise the Barn done');
});

test('it survives a save', () => {
  const out = run(`(() => {
    S.playerKeys[A] = 'tester';
    const data = JSON.parse(JSON.stringify(SaveData.exportWorld(S))), clean = SaveData.sanitizeWorld ? SaveData.sanitizeWorld(data) : data;
    const fixed = Object.values(clean.stockpiles.projects).filter(p => p.fixed).length;
    return { town: !!clean.stockpiles.towns.apple_kingdom, fixed };
  })()`);
  assert(out.town); assert.strictEqual(out.fixed, 2, 'the two cottage repairs (the barn was built)');
});

console.log(`\n${passed} passed${process.exitCode ? ', some FAILED' : ''}`);
