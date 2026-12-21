'use strict';
/* TOOLS - new ponies arrive in healthy towns (arrivalSystem.js), and wild ponies cannot be lassoed:  node tools/test-arrivals.js */
const assert = require('assert');
const { run } = require('./headless')();
let passed = 0;
const test = (name, fn) => { try { fn(); passed++; console.log('  ok   ' + name); } catch (e) { console.error('  FAIL ' + name + '\n       ' + (e.stack || e).split('\n').slice(0, 5).join('\n       ')); process.exitCode = 1; } };

run(`globalThis.S = new GameServer(4242); globalThis.A = S.addPlayer(); globalThis.P = S.players[A];
  GameSettings.setClock(S.tick, 10);
  globalThis.info = id => { S.townsDirty = true; S._townTick(); return S.map.townInfo[id]; };
  globalThis.MB = S._ensureTowns().meadows;
`);

test('wild ponies cannot be lassoed: not a target, and a direct throw is refused with a reason', () => {
  const out = run(`(() => {
    const id = S.animals.spawn('pony_plain', P.x + 1, P.y, 0, { level: 1 }), a = S.animals.animals[id];
    const target = S.animals.nearestLassoable(P, 4);
    const L = new LeashHandler(Object.assign({}, S.toolDeps, { rng: () => 0 }));
    const notes = []; const emit = L.emit; L.emit = e => { if (e.type === 'notice') notes.push(e.text); emit(e); };
    P.held = 'leash'; P.gear = P.gear || {}; P.gear.lasso = 'leash';
    L.find(P, { reach: 4 });
    L.apply(A, { ref: id });
    const r = { target: target ? target.animal.type : null, owner: a.owner || null, captor: a.captor || null, notes };
    delete S.animals.animals[id];
    return r;
  })()`);
  assert.strictEqual(out.target, null, 'not a lasso target');
  assert.strictEqual(out.owner, null); assert.strictEqual(out.captor, null, 'nor caught by a direct throw');
  assert(out.notes.some(n => /cannot be lassoed/.test(n)), 'the player is told why: ' + out.notes.join(' | '));
});

test('health: a town with beds and food is healthier; no free bed means no newcomers', () => {
  const out = run(`(() => {
    const t = info('meadows'), odds = S._arrivalOdds(t, S._kingdomHealth());
    return { odds, k: S._kingdomHealth(), arrive: t.arrive, word: Arrivals.word(90), bands: [Arrivals.perDay(30), Arrivals.perDay(60), Arrivals.perDay(95)] };
  })()`);
  assert(out.arrive && Number.isFinite(out.arrive.health), 'the Town window gets the odds: ' + JSON.stringify(out.arrive));
  assert(out.bands[0] === 0 && out.bands[1] > 0 && out.bands[2] > out.bands[1], 'a healthier kingdom brings more ponies: ' + out.bands);
  const full = run(`S._arrivalOdds({ happy: 90, beds: 2, bedded: 2, residents: 5 }, 90)`);
  assert.strictEqual(full.room, false); assert.strictEqual(full.perDay, 0, 'no bed, no newcomer');
  const tiny = run(`S._arrivalOdds({ happy: 90, beds: 0, bedded: 0, residents: 0 }, 90)`);
  assert(tiny.perDay > 0, 'a tiny town takes its first campers');
  const sad = run(`S._arrivalOdds({ happy: 20, beds: 4, bedded: 0, residents: 0 }, 20)`);
  assert.strictEqual(sad.perDay, 0, 'an unhappy kingdom brings nobody');
});

test('a newcomer walks in from the edge of town, is yours, lives in the town and brings its coin', () => {
  const out = run(`(() => {
    const coins = () => PonyCoins.ids.reduce((n, c) => n + (S.inventories[A].count ? S.inventories[A].count('pony_coin_' + c) : 0), 0) + Object.values(S.drops).filter(d => /^pony_coin_/.test(d.item)).length;
    const before = coins(), notes = S.pendingEvents.length;
    const a = S._arrive('meadows', 75);
    const said = S.pendingEvents.slice(notes).filter(e => e.type === 'notice' && e.to === A).map(e => e.text);
    return { owner: a.owner, town: a.town && a.town.id, kind: a.type, d: Math.hypot(a.x - MB.x, a.y - MB.y), r: MB.r, follow: a.follow, coin: coins() - before, said, listed: !!S.animals.petsOf(A, S.tick + 5).find(p => p.id === a.id) };
  })()`);
  assert.strictEqual(out.owner, run('A')); assert.strictEqual(out.town, 'meadows');
  assert(['pony_plain', 'pony_earth', 'pony_pegasus'].includes(out.kind), out.kind);
  assert(out.d > out.r * 0.5, 'it appears on the edge of town: ' + out.d.toFixed(1));
  assert.strictEqual(out.follow, false, 'it stays in town');
  assert.strictEqual(out.coin, 1, 'one pony coin');
  assert(out.said.some(t => /new pony came to Meadowbrook/.test(t)), out.said.join(' | '));
  assert(out.listed, 'it is in your ponies');
});

test('by day, a healthy town gets ponies over a few days; at night nobody comes', () => {
  const out = run(`(() => {
    const count = () => Object.values(S.animals.animals).filter(a => a.arrived).length;
    S._arrivalOdds = function () { return { health: 95, word: 'Flourishing', perDay: 10, room: true }; };   // (a sure thing, to test the clock)
    const start = count();
    S.arrivalSlot = undefined; S.tick = S.tick - (S.tick % secondsToTicks(1));
    let night = 0;
    for (const h of [22, 23, 0, 1, 2, 3]) { GameSettings.setClock(S.tick, 24 * 5 + h); S.tick += secondsToTicks(1); S._arrivalTick(); }
    night = count() - start;
    for (let h = 8; h < 18; h++) { GameSettings.setClock(S.tick, 24 * 6 + h); S.tick += secondsToTicks(1); S._arrivalTick(); }
    delete S._arrivalOdds;
    return { night, day: count() - start - night };
  })()`);
  assert.strictEqual(out.night, 0, 'none at night');
  assert(out.day >= 3, 'several by day: ' + out.day);
});

test('with the old switch on, wild ponies can be lassoed again', () => {
  const t = run(`(() => { CONFIG.sim.ponyLasso = true; const id = S.animals.spawn('pony_plain', P.x + 1, P.y, 0, { level: 1 }); const r = S.animals.nearestLassoable(P, 4); CONFIG.sim.ponyLasso = false; delete S.animals.animals[id]; return r && r.id === id; })()`);
  assert(t);
});

console.log(`${passed} passed`);
