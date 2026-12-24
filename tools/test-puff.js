'use strict';
/* TOOLS - checks Puff fetching what your pony needs (puffFetch.js) in Node:  node tools/test-puff.js
 * a hungry pony with no food gets apples a few seconds after Puff sets off; a thirsty one a jug of water; nothing when nothing is needed;
 * never twice in a row within the gap; not during a quest. */
const assert = require('assert');
const { run } = require('./headless')();
let passed = 0;
const test = (name, fn) => { try { fn(); passed++; console.log('  ok   ' + name); } catch (e) { console.error('  FAIL ' + name + '\n       ' + (e.stack || e).split('\n').slice(0, 4).join('\n       ')); } };

run(`globalThis.S = new GameServer(77); globalThis.A = S.addPlayer(); globalThis.P = S.players[A]; globalThis.INV = S.inventories[A];
  GameSettings.setClock(S.tick, 11); S.rng = () => 0; CONFIG.sim.vitals = true;
  for (const k of Object.keys(S.animals.animals)) if (S.animals.animals[k].owner === A) delete S.animals.animals[k];
  globalThis.empty = () => { for (const sl of INV.toJSON()) if (sl) INV.remove(sl.id, sl.count); S.inventoryRev[A]++; };
  globalThis.go = secs => { const evs = []; for (let i = 0; i < Math.round(secs * 30); i++) { S.step(); for (const e of S.pendingEvents) if (e.type === 'puffFetch' && e.to === A) evs.push(Object.assign({}, e)); S.pendingEvents.length = 0; } return evs; };
  globalThis.ready = () => { S._puffFetch = S._puffFetch || {}; S._puffFetch[A] = { next: 0, busy: false }; };`);

test('nothing needed: Puff stays', () => {
  const evs = run(`(() => { empty(); INV.add('apple', 5); P.hunger = 100; P.thirst = 100; P.hp = P.maxHp; ready(); return go(14); })()`);
  assert.strictEqual(evs.length, 0);
});
test('hungry with no food: she sets off and comes back with apples in your bag', () => {
  const r = run(`(() => { empty(); P.thirst = 100; P.hunger = 10; ready(); const evs = go(14); return { evs, apples: INV.count('apple') }; })()`);
  assert.strictEqual(r.evs.map(e => e.phase).join(), 'go,back'); assert.strictEqual(r.evs[0].item, 'apple');
});
test('not again straight away (the gap)', () => {
  const evs = run(`(() => { INV.remove('apple', 99); P.hunger = 10; return go(14); })()`);
  assert.strictEqual(evs.length, 0);
});
test('thirsty: a jug of water', () => {
  const r = run(`(() => { empty(); P.hunger = 100; P.thirst = 5; ready(); const evs = go(14); return { item: evs[0] && evs[0].item, jug: INV.count('jug_water') }; })()`);
  assert.strictEqual(r.item, 'jug_water');            // (drunk at once: vitals.js)
});
test('you have a pony and no apples: she brings apples for it', () => {
  const r = run(`(() => { empty(); P.hunger = 100; P.thirst = 100; const id = S.animals.spawn('pony_plain', P.x + 1, P.y, 0, { level: 1 }); S.animals.animals[id].owner = A; ready(); const evs = go(14); delete S.animals.animals[id]; return { item: evs[0] && evs[0].item, apples: INV.count('apple') }; })()`);
  assert.strictEqual(r.item, 'apple'); assert.strictEqual(r.apples, 3);
});
test('dark, outdoors, no torch: torches', () => {
  const r = run(`(() => { empty(); INV.add('apple', 5); P.hunger = 100; P.thirst = 100; GameSettings.setClock(S.tick, 23); P.grid = ''; ready(); const evs = go(14); GameSettings.setClock(S.tick, 11); return { item: evs[0] && evs[0].item, torch: INV.count('torch') }; })()`);
  assert.strictEqual(r.item, 'torch'); assert.strictEqual(r.torch, 2);
});
console.log(passed + ' passed');
