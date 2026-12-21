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
    const stand = { x: G.tx + 30.5, y: G.ty + 0.5 };                               // close enough to see it, too far to be bitten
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
    S._ponyJob(A, { animal: guard.id, job: 'guard' });
    const xp0 = guard.xp || 0, coins0 = S.inventories[A].count('gold_coin'), raid = S._raidStart(S.map.towns.meadows);
    runRaid(raid, stand);
    return { over: !S.raids.live[raid.id], slain: raid.slain, n: raid.n, helped: Object.keys(raid.helpers).length, guardFought: !!raid.helpers[guard.id], guardXp: (guard.xp || 0) > xp0 || (guard.level || 0) > 3, coins: S.inventories[A].count('gold_coin') - coins0, hp: guard.hp > 0 };
  })()`);
  assert(out.over); assert(out.slain >= Math.ceil(out.n / 2), `slain ${out.slain} of ${out.n}`);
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

console.log(`\n${passed} passed${process.exitCode ? ', some FAILED' : ''}`);
