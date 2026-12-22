'use strict';
/* TOOLS - the weekly shapeshifter attack (shapeshifterSystem.js) in Node:  node tools/test-shapeshifters.js */
const assert = require('assert');
const { run } = require('./headless')();
let passed = 0;
const test = (name, fn) => { try { fn(); passed++; console.log('  ok   ' + name); } catch (e) { console.error('  FAIL ' + name + '\n       ' + (e.stack || e).split('\n').slice(0, 5).join('\n       ')); process.exitCode = 1; } };

run(`globalThis.S = new GameServer(4321); globalThis.A = S.addPlayer(); globalThis.P = S.players[A];
  GameSettings.setClock(S.tick, 10);
  globalThis.MB = S._ensureTowns().meadows;
  globalThis.notes = () => S.pendingEvents.filter(e => e.type === 'notice' && e.to === A).map(e => e.text);
  globalThis.sec = () => { S.tick += secondsToTicks(1) - (S.tick % secondsToTicks(1)); };
  globalThis.at = (day, hour) => { GameSettings.setClock(S.tick, day * 24 + hour); sec(); S._shiftTick(); };
`);

test('one attack a week, on a set day, on a town where ponies live (else Meadowbrook)', () => {
  const out = run(`(() => {
    const plans = [0, 7, 14, 21].map(d => S._shiftPlan(d));
    return { plans, again: S._shiftPlan(3), inWeek: plans.every(p => p.day > p.week * 7 && p.day < (p.week + 1) * 7) };
  })()`);
  assert(out.inWeek, 'a day of its week, never the first: ' + JSON.stringify(out.plans));
  assert.strictEqual(JSON.stringify(out.again), JSON.stringify(out.plans[0]), 'the same plan all week (no saving needed)');
  assert(out.plans.every(p => p.town === 'meadows'), 'no town has ponies yet: Meadowbrook');
  const t = run(`(() => { const a = S.animals.release('pony_earth', MB.x, MB.y, A, undefined, { level: 1 }); S._townJoin(A, { animal: a.id, town: 'meadows', house: '-' }); return S._shiftPlan(0).town; })()`);
  assert.strictEqual(t, 'meadows');
});

test('the player is warned that morning, with an arrow to the town; a reminder an hour before', () => {
  const out = run(`(() => {
    const plan = S._shiftPlan(7), day = plan.day; S.pendingEvents.length = 0;
    at(day, 7); const early = notes().length;
    at(day, 8.2); S.townsDirty = true; S._townTick();
    const warned = notes().slice(), info = S.map.townInfo[plan.town].shift;
    const wps = Waypoints.collect({ local: P, worldMap: S.map, questLog: QuestLog.empty(), npcs: {}, map: S.map }).filter(w => w.id.startsWith('shift:'));
    at(day, 17.1);
    return { day, early, warned, info, wps, remind: notes().filter(t => /within the hour/.test(t)).length };
  })()`);
  assert.strictEqual(out.early, 0, 'nothing before the warning hour');
  assert(out.warned.some(t => /Shapeshifters will attack Meadowbrook tonight at 18:00/.test(t)), out.warned.join(' | '));
  assert.strictEqual(JSON.stringify(out.info), JSON.stringify({ phase: 'warn', at: 18 }));
  assert.strictEqual(out.wps.length, 1, 'an arrow (a quest waypoint) points to the town'); assert.strictEqual(out.wps[0].group, 'quest');
  assert.strictEqual(out.remind, 1);
});

test('at dusk, with a player there, disguised shapeshifters walk in and steal from the stockpiles', () => {
  const out = run(`(() => {
    const plan = S._shiftPlan(7); P.x = MB.x + 25; P.y = MB.y + 25;
    const piles = S._shiftPiles(MB); if (!piles.length) return { piles: 0 };
    const before = piles.reduce((n, k) => n + Object.values(S.map.stockpiles[k].items).reduce((m, c) => m + c, 0), 0);
    at(plan.day, 18.05);
    const raid = Object.values(S.raids.live).find(r => r.kind === 'shift');
    const bands = raid.bats.map(id => S.animals.animals[id]);
    const disguised = bands.every(b => Array.isArray(b.look));
    const b = bands[0], k = piles[0]; b.raid.tgt = { kind: 'pile', key: k, x: keyTileX(k) + 0.5, y: keyTileY(k) + 0.5 }; b.x = b.raid.tgt.x; b.y = b.raid.tgt.y;
    S.animals.raidSteal(b);
    const after = piles.reduce((n, k) => n + Object.values(S.map.stockpiles[k].items).reduce((m, c) => m + c, 0), 0);
    globalThis.RAID1 = raid;
    return { piles: piles.length, n: raid.n, disguised, stolen: before - after, loot: Object.values(b.raid.loot).reduce((a, c) => a + c, 0), out: b.raid.phase, still: !!b.look };
  })()`);
  assert(out.piles > 0, 'Meadowbrook has stockpiles');
  assert(out.n >= 3, 'a band: ' + out.n);
  assert(out.disguised, 'every one wears a pony disguise');
  assert(out.stolen > 0 && out.stolen <= 4, 'it took up to 4: ' + out.stolen);
  assert.strictEqual(out.loot, out.stolen, 'and carries it');
  assert.strictEqual(out.out, 'out'); assert(out.still, 'still disguised: nobody saw it');
});

test('a player close by unmasks one; a guard pony sees through them; only unmasked ones are fought', () => {
  const out = run(`(() => {
    const raid = RAID1, ids = raid.bats.slice(), a = S.animals.animals[ids[1]], c = S.animals.animals[ids[2]];
    const seenFar = S._shiftSeen(a, [Object.assign({}, P, { x: a.x + 6, y: a.y })]);
    const seenNear = S._shiftSeen(a, [Object.assign({}, P, { x: a.x + 1, y: a.y })]);
    S.pendingEvents.length = 0; S._shiftReveal(a);
    const ev = S.pendingEvents.find(e => e.type === 'shiftReveal');
    const guard = S.animals.release('pony_earth', c.x + 2, c.y, A, undefined, { level: 3 }); guard.work = { job: 'guard', x: c.x + 2, y: c.y };
    const guardSees = S._shiftSeen(c, []);
    delete guard.work; guard.x = a.x + 2; guard.y = a.y;                                       // (then, a free pony beside the unmasked one)
    const fights = S._raidDefend(guard, AnimalDefs[guard.type], 0.1) && guard.fighting;
    return { seenFar, seenNear, unmasked: a.look === null, ev: !!ev, guardSees, fights, cStill: !!c.look };
  })()`);
  assert.strictEqual(out.seenFar, false); assert.strictEqual(out.seenNear, true);
  assert(out.unmasked && out.ev, 'unmasked, with a puff of smoke');
  assert(out.guardSees, 'a guard pony spots a disguised one');
  assert(out.fights, 'a pony charges the unmasked one: ' + out.fights);
  assert(out.cStill, 'the other is still disguised until somebody sees it');
});

test('when the last one is gone: a notice, a bounty for the defenders, and the arrow goes', () => {
  const out = run(`(() => {
    const raid = RAID1; S.pendingEvents.length = 0;
    for (const id of raid.bats.slice()) { const b = S.animals.animals[id]; S._raidKilled(b); delete S.animals.animals[id]; }
    const coins = () => S.inventories[A].count('gold_coin');
    const before = coins();
    S._raidUpdate(raid, true); S.townsDirty = true; S._townTick();
    return { over: notes().filter(t => /shapeshifters are gone from Meadowbrook/.test(t)), coins: coins() - before, live: Object.keys(S.raids.live).length, arrow: S.map.townInfo.meadows.shift || null };
  })()`);
  assert.strictEqual(out.over.length, 1, out.over.join('|'));
  assert(out.coins > 0, 'coins for the defenders: ' + out.coins);
  assert.strictEqual(out.live, 0); assert.strictEqual(out.arrow, null);
});

test('nobody near: guards drive them off; without them, the band steals', () => {
  const out = run(`(() => {
    P.x = MB.x + 300; P.y = MB.y + 300;
    const piles = S._shiftPiles(MB), total = () => piles.reduce((n, k) => n + Object.values(S.map.stockpiles[k].items).reduce((m, c) => m + c, 0), 0);
    S.pendingEvents.length = 0; const b0 = total(); S._shiftStart(MB); const stolen = b0 - total(), t1 = notes().slice();
    const guards = []; for (let i = 0; i < 6; i++) { const g = S.animals.release('pony_earth', MB.x, MB.y, A, undefined, { level: 1 }); S._townJoin(A, { animal: g.id, town: 'meadows', house: '-' }); g.work = { job: 'guard', x: MB.x, y: MB.y }; guards.push(g); }
    S.pendingEvents.length = 0; const b1 = total(); S._shiftStart(MB); const kept = b1 - total(), t2 = notes().slice();
    return { stolen, kept, t1, t2 };
  })()`);
  assert(out.stolen > 0, 'stolen with nobody to stop them: ' + out.stolen); assert(out.t1.some(t => /crept into Meadowbrook/.test(t)), out.t1.join('|'));
  assert.strictEqual(out.kept, 0); assert(out.t2.some(t => /saw through/.test(t)), out.t2.join('|'));
});

test('a town guard on duty wears its armor and helmet; off duty it does not', () => {
  const out = run(`(() => {
    P.x = MB.x; P.y = MB.y; const g = S.animals.release('pony_earth', MB.x + 3, MB.y, A, undefined, { level: 1 });
    S._townJoin(A, { animal: g.id, town: 'meadows', house: '-' }); S._ponyJob(A, { animal: g.id, job: 'guard' });
    const on = (S.animals.states([P])[g.id] || {}).wear;
    S._ponyJob(A, { animal: g.id, job: '' });
    const off = (S.animals.states([P])[g.id] || {}).wear;
    return { on, off: off || null, look: ItemDefs.garb_guard && ItemDefs.garb_guard.look.style };
  })()`);
  assert.strictEqual(out.on, 'garb_guard'); assert.strictEqual(out.off, null); assert.strictEqual(out.look, 'armor');
});

console.log(`${passed} passed`);
