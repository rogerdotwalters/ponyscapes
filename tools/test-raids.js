'use strict';
/* TOOLS - random town events in Node (no browser):  node tools/test-raids.js
 * a bat raid flies at the Granary and steals apples; ponies (a guard most of all) fight the bats off and get experience; a fallen bat drops what it
 * stole; a guard keeps watch all night; a raid nobody sees is settled by the town's guards; raids are only rolled after dark and never with monsters off. */
const assert = require('assert');
const { run } = require('./headless')();
let passed = 0;
const test = (name, fn) => { try { fn(); passed++; console.log('  ok   ' + name); } catch (e) { console.error('  FAIL ' + name + '\n       ' + (e.stack || e).split('\n').slice(0, 5).join('\n       ')); process.exitCode = 1; } };

run(`globalThis.S = new GameServer(777); globalThis.A = S.addPlayer(); globalThis.P = S.players[A];
  S.step(); P.hp = P.maxHp = 9999;
  globalThis.G = Stockpiles.list(S.map).find(q => q.resource === 'produce' && Towns.at(S.map, q.tx, q.ty) && Towns.at(S.map, q.tx, q.ty).id === 'meadows');
  globalThis.apples = () => Object.entries(S.map.stockpiles[G.key].items).filter(([i]) => ItemDB.isApple(i)).reduce((n, [, c]) => n + c, 0);
  globalThis.stock = () => { S.map.stockpiles[G.key].items.apple = 20; };
  globalThis.pony = (x, y, lv = 3) => { const a = S.animals.release('pony_earth', x, y, A, undefined, { level: lv }); a.leashed = false; a.main = false; return a; };
  globalThis.clearPonies = () => { for (const a of Object.values(S.animals.animals)) if (a.owner === A) delete S.animals.animals[a.id]; S._petsMemo = null; };
  globalThis.night = () => { GameSettings.setClock(S.tick, 22.5); S.lightCache = []; };
  globalThis.runRaid = (raid, stand, max = 30 * 150) => { for (let i = 0; i < max && S.raids.live[raid.id]; i++) { P.x = stand.x; P.y = stand.y; S.lightCache = []; S.step(); } };
`);

test('undefended, the bats steal apples from the Granary and fly off with them', () => {
  const out = run(`(() => {
    clearPonies(); stock(); night();
    const T = S.map.towns.meadows, stand = [[30.5, 0.5], [-29.5, 0.5], [0.5, 30.5], [0.5, -29.5]].map(([dx, dy]) => ({ x: G.tx + dx, y: G.ty + dy }))
      .sort((p, q) => Math.hypot(p.x - T.x, p.y - T.y) - Math.hypot(q.x - T.x, q.y - T.y))[0];   // close enough to see it, too far to be bitten (and in town)
    S.map.ensureAround(stand.x, stand.y, 2); P.x = stand.x; P.y = stand.y;
    const before = apples(), raid = S._raidStart(S.map.towns.meadows);
    runRaid(raid, stand);
    return { live: raid.live, n: raid.n, over: !S.raids.live[raid.id], stolen: raid.stolen, before, after: apples(), slain: raid.slain };
  })()`);
  assert(out.live, 'a live raid'); assert(out.n >= 3);
  assert(out.over, 'the bats left'); assert.strictEqual(out.slain, 0);
  assert(out.stolen > 0 && out.after < out.before, `stolen ${out.stolen}: ${out.before} -> ${out.after}`);
});

test('ponies (the guard first) fight them off, grow stronger, and you get a bounty', () => {
  const out = run(`(() => {
    clearPonies(); stock(); night();
    const stand = { x: G.tx + 0.5, y: G.ty + 7 };
    const guard = pony(G.tx + 1.5, G.ty + 2.5), free = pony(G.tx - 1.5, G.ty + 2.5);
    S._ponyJob(A, { animal: guard.id, job: 'guard' }); P.x = stand.x; P.y = stand.y;       // (you watch from beside the Granary)
    const xp0 = guard.xp || 0, coins0 = S.inventories[A].count('gold_coin'), raid = S._raidStart(S.map.towns.meadows);
    runRaid(raid, stand);
    return { over: !S.raids.live[raid.id], slain: raid.slain, n: raid.n, helped: Object.keys(raid.helpers).length, guardFought: !!raid.helpers[guard.id], guardXp: (guard.xp || 0) > xp0 || (guard.level || 0) > 3, coins: S.inventories[A].count('gold_coin') - coins0, hp: guard.hp > 0 };
  })()`);
  assert(out.over); assert(out.slain >= 1, `slain ${out.slain} of ${out.n}`);                       // (how many fall depends on the world's random draw: at least one)
  assert(out.guardFought, 'the guard fought'); assert(out.guardXp, 'the guard got experience'); assert(out.hp);
  assert(out.coins > 0, 'a bounty');
});

test('a bat that falls drops the apples it stole', () => {
  const out = run(`(() => {
    const id = S.animals.spawn('fruit_bat', G.tx + 0.5, G.ty + 3, undefined, { level: 3 }), b = S.animals.animals[id];
    b.raid = { id: 'x', town: 'meadows', home: { x: 0, y: 0 }, phase: 'out', loot: { apple: 3 }, tgt: null };
    const res = S.animals.damage(id, 999);
    return res.drops.filter(d => d.item === 'apple').reduce((n, d) => n + d.count, 0);
  })()`);
  assert.strictEqual(out, 3);
});

test('a guard keeps watch all night instead of sleeping', () => {
  const st = run(`(() => {
    clearPonies(); GameSettings.setClock(S.tick, 23);
    const g = pony(G.tx + 2.5, G.ty + 2.5); S._ponyJob(A, { animal: g.id, job: 'guard' });
    for (let i = 0; i < 30 * 5; i++) { P.x = g.x + 2; P.y = g.y + 2; S.step(); }
    return g.work.st;
  })()`);
  assert(/watch/i.test(st), st);
});

test('a raid nobody sees: guards drive it off, an unguarded town loses apples', () => {
  const out = run(`(() => {
    clearPonies(); stock(); night();
    P.x = G.tx + 300; P.y = G.ty; S.map.ensureAround(P.x, P.y, 2);
    const t = S.map.towns.meadows, a = S._raidStart(t), lost = a.stolen, left = apples();
    stock();
    for (let i = 0; i < 3; i++) { const g = pony(t.x, t.y); S._townJoin(A, { animal: g.id, town: 'meadows', house: '-' }); S._ponyJob(A, { animal: g.id, job: 'guard' }); }
    const b = S._raidStart(t);
    return { aLive: a.live, lost, left, bStolen: b.stolen, bSlain: b.slain, n: b.n };
  })()`);
  assert(!out.aLive, 'settled at once');
  assert(out.lost > 0 && out.left < 20, 'unguarded: apples lost');
  assert.strictEqual(out.bStolen, 0, 'guarded: nothing lost'); assert.strictEqual(out.bSlain, out.n);
});

test('raids are only rolled after dark, and never with monsters switched off', () => {
  const out = run(`(() => {
    clearPonies(); stock(); S.raids = null;
    const roll = (hour, off) => { S.raids = null; S.animals.hostilesOff = off; GameSettings.setClock(S.tick, hour); const real = S.rng; S.rng = () => 0; for (let i = 0; i < 60; i++) S._raidTick && (S.tick++, S._raidTick()); S.rng = real; S.animals.hostilesOff = false; return Object.keys(S.raids.pending).length + Object.keys(S.raids.live).length + Object.keys(S.raids.rolled).length; };
    return { day: roll(12, false), dark: roll(22.5, false), off: roll(22.5, true) };
  })()`);
  assert.strictEqual(out.day, 0, 'no raids by day'); assert(out.dark > 0, 'rolled at night'); assert.strictEqual(out.off, 0, 'none with monsters off');
});

test('the Apple Kingdom fruit bats: a full trough at dusk keeps the peace; a short one brings a swarm all night that strips the orchard; apple pickers fill the trough first', () => {
  const out = run(`(() => {
    clearPonies(); S.raids = null; S.bats = null;
    const S9 = new GameServer(777); S9._ensureTowns(); const start = FruitBats.trough(S9.map).apples;
    const K = S._ensureTowns().apple_kingdom, L = S.map.terrain.apple, T0 = FruitBats.trough(S.map);
    S.map.stockpiles[T0.key].items.apple = T0.cap;
    const trees = APPLE_KINGDOM.batTrees.map(([x, y]) => S.map.propAt(L.origin.x + x, L.origin.y + y)).filter(p => p && p.sp === 'bat_tree').length;
    const a = pony(K.x + 2, K.y + 2); S._townJoin(A, { animal: a.id, town: 'apple_kingdom', house: '-' });
    P.x = 20; P.y = 24;
    const said = []; const tell = S._notice.bind(S); S._notice = (id, text) => { said.push(text); tell(id, text); };
    const at = (day, h) => { GameSettings.setClock(S.tick, day * 24 + h); S.lightCache = []; };
    const steps = n => { for (let i = 0; i < n; i++) { S.lightCache = []; S.step(); } };
    const ripe = () => { let n = 0; for (let ty = L.rect.y0; ty <= L.rect.y1; ty++) for (let tx = L.rect.x0; tx <= L.rect.x1; tx++) { const p = S.map.propAt(tx, ty); if (p && p.orchard && p.ripe) n++; } return n; };
    at(3, 22); steps(60);
    const fed = { hungry: S.bats.hungry, eaten: FruitBats.trough(S.map).apples, raids: Object.keys(S.raids.live).length };
    S.map.stockpiles[T0.key].items.apple = 10;
    at(4, 16); steps(40);
    const warned = said.some(t => t.includes("Fruit Bat Trough") && t.includes("10/30"));
    const before = ripe();
    at(4, 22); for (let i = 0; i < 30 * 200 && S.bats.waves < 3; i++) { if (i % 900 === 0) at(4, 22); S.lightCache = []; S.step(); }
    const hungry = S.bats.hungry, waves = S.bats.waves, after = ripe();
    const pick = S._workPilesFor({ x: K.x, y: K.y, range: 40 }, 'apple')[0];
    S._townsChanged(); S._townTick();
    return { trees, cap: T0.cap, start, fed, warned, hungry, waves, before, after, swarm: said.some(t => /swarming/.test(t)), troughFirst: pick === T0.key, info: S.map.townInfo.apple_kingdom.bats, said: said.slice(-6) };
  })()`);
  assert.strictEqual(out.trees, 5, 'five bat trees'); assert.strictEqual(out.start, out.cap, 'the trough starts full');
  assert.strictEqual(out.fed.hungry, false); assert.strictEqual(out.fed.eaten, 0, 'they ate it all'); assert.strictEqual(out.fed.raids, 0, 'no raid');
  assert(out.warned, 'warned in the afternoon ' + JSON.stringify(out.said));
  assert(out.hungry && out.swarm, 'a hungry swarm'); assert.strictEqual(out.waves, 3, 'wave after wave');
  assert(out.after < out.before, 'the orchard was stripped: ' + out.before + ' -> ' + out.after);
  assert(out.troughFirst, 'an apple picker fills the trough first'); assert(out.info && out.info.cap === out.cap, 'the clients see it');
});

console.log(`\n${passed} passed${process.exitCode ? ', some FAILED' : ''}`);
