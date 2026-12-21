'use strict';
/* TOOLS - wages, the treasury and the Bank (townBank.js, docs/AUTONOMOUS_TOWNS_ROADMAP.md M3):  node tools/test-bank.js
 * a town starts with a treasury; town ponies are paid for their work from it (more at a higher profession level); an empty treasury means unpaid
 * work and a less happy town; players deposit and (with a Bank) withdraw; shop sales pay the town a share; with a Bank ponies save in the evening and
 * earn interest in the morning; purses, savings, the treasury and the ledger survive a save. */
const assert = require('assert');
const { run } = require('./headless')();
let passed = 0;
const test = (name, fn) => { try { fn(); passed++; console.log('  ok   ' + name); } catch (e) { console.error('  FAIL ' + name + '\n       ' + (e.stack || e).split("\n").slice(0, 12).join('\n       ')); process.exitCode = 1; } };

run(`globalThis.S = new GameServer(777); globalThis.A = S.addPlayer(); globalThis.P = S.players[A]; globalThis.INV = S.inventories[A];
  globalThis.at = (day, hour) => GameSettings.setClock(S.tick, day * 24 + hour);
  at(10, 9);
  globalThis.MB = S._ensureTowns().meadows;
  P.x = MB.x + 400; P.y = MB.y + 400;
  globalThis.pony = () => { const a = S.animals.release('pony_earth', MB.x, MB.y + 2, A, undefined, { level: 1 }); a.leashed = false; a.main = false; return a; };
  globalThis.secs = n => { for (let i = 0; i < n * CONFIG.sim.tickRate; i++) S.step(); };
  globalThis.spotNear = (x, y, type, from = 3) => { x = Math.floor(x); y = Math.floor(y);
    for (let r = from; r < 40; r++) for (let dx = -r; dx <= r; dx++) for (let dy = -r; dy <= r; dy++) if ((Math.abs(dx) === r || Math.abs(dy) === r) && BuildSystem.canPlace(S.map, x + dx, y + dy, 'c', [], null, type).ok && !Projects.overlaps(S.map, type, x + dx, y + dy)) return [x + dx, y + dy];
    return null; };
  globalThis.build = (type, at) => { BuildSystem.place(S.map, at[0], at[1], type, 'c'); S.builtRev++; S._townOnBuilt(type, at[0], at[1], A); S.step(); return String(tileKey(at[0], at[1])); };
  globalThis.info = () => { S.townsDirty = true; S._townTick(); return S.map.townInfo.meadows; };
  globalThis.PA = pony(); S._townJoin(A, { animal: PA.id, town: 'meadows', house: '-', quiet: true });
  globalThis.evs = (from, type) => S.pendingEvents.slice(from).filter(e => e.type === type);
`);

test('a town starts with a treasury, and the Bank is a building ponies can build', () => {
  const out = run(`({ t: S._treasury(MB), proj: Projects.types().includes('bank'), tier: StructureDefs.bank.tier, size: StructureDefs.bank.size })`);
  assert.strictEqual(out.t, 500);
  assert(out.proj, 'builder ponies can build a Bank'); assert.strictEqual(out.tier, 1);
});

test('work is paid from the treasury, more at a higher profession level', () => {
  const out = run(`(() => {
    PA.purse = 0; MB.treasury = 500; PA.pro = {};
    S._ponyJob(A, { animal: PA.id, job: 'wood' });
    S._proGain(PA, 2, 'wood'); const novice = PA.purse;
    PA.pro.wood = 400; PA.purse = 0; S._proGain(PA, 2, 'wood'); const expert = PA.purse;
    return { novice, expert, treasury: MB.treasury, row: Object.assign({}, S._ledgerToday(MB)) };
  })()`);
  assert.strictEqual(out.novice, 2);
  assert(out.expert > out.novice * 2, `an expert earns more: ${out.novice} vs ${out.expert}`);
  assert.strictEqual(out.treasury, 500 - out.novice - out.expert);
  assert.strictEqual(out.row.wages, out.novice + out.expert);
});

test('a pony working off screen earns wages through the day', () => {
  const out = run(`(() => { PA.purse = 0; MB.treasury = 500; at(11, 9); for (let i = 0; i < 6; i++) { PA.work.cycle = -1e9; PA.work.seen = -1e9; secs(1.05); } return { purse: PA.purse, t: MB.treasury }; })()`);
  assert(out.purse > 0, 'paid: ' + out.purse); assert.strictEqual(out.t, 500 - out.purse);
});

test('an empty treasury: the pony works unpaid and the town is less happy', () => {
  const out = run(`(() => {
    MB.treasury = 500; PA.unpaidDay = undefined; const glad = info().happy;
    MB.treasury = 0; PA.purse = 0; S._proGain(PA, 3, 'wood');
    const sad = info();
    return { glad, sad: sad.happy, purse: PA.purse, owed: sad.money.today.unpaid };
  })()`);
  assert.strictEqual(out.purse, 0); assert(out.owed > 0);
  assert(out.sad < out.glad, `unpaid ponies are less happy: ${out.glad} -> ${out.sad}`);
});

test('players deposit into any treasury; withdrawing needs a Bank', () => {
  const out = run(`(() => {
    INV.purse = 1000; MB.treasury = 0;
    S._townBank(A, { town: 'meadows', op: 'deposit', copper: 300 });
    const after = { purse: INV.purse, t: MB.treasury };
    const from = S.pendingEvents.length; S._townBank(A, { town: 'meadows', op: 'withdraw', copper: 100 });
    const refused = { purse: INV.purse, said: evs(from, 'notice').map(e => e.text).join('|') };
    S._townBank(A, { town: 'meadows', op: 'deposit', copper: 5000 });
    return { after, refused, tooMuch: MB.treasury };
  })()`);
  assert.deepStrictEqual(JSON.parse(JSON.stringify(out.after)), { purse: 700, t: 300 });
  assert.strictEqual(out.refused.purse, 700); assert(/needs a Bank/.test(out.refused.said), out.refused.said);
  assert.strictEqual(out.tooMuch, 300, 'cannot deposit more than you have');
});

test('with a Bank: evening savings, morning interest, and withdrawals', () => {
  const out = run(`(() => {
    globalThis.BK = build('bank', spotNear(MB.x, MB.y, 'bank', 6));
    const has = !!TownBank.bankOf(S.map, MB);
    MB.treasury = 1000; PA.purse = 230; PA.savings = 0; MB.depositDay = MB.interestDay = undefined;
    MB.mealKey = '20:dinner'; at(20, 20.5); S._needsHours = undefined; PA.belly = 100; secs(1.05); const evening = { purse: PA.purse, savings: PA.savings };
    MB.mealKey = '21:breakfast'; at(21, 7.5); S._needsHours = undefined; PA.belly = 100; secs(1.05); const morning = { savings: PA.savings, t: MB.treasury };
    INV.purse = 0; S._townBank(A, { town: 'meadows', op: 'withdraw', copper: 400 });
    return { has, evening, morning, purse: INV.purse, t: MB.treasury, money: info().money };
  })()`);
  assert(out.has, 'the bank stands in town');
  assert.deepStrictEqual(JSON.parse(JSON.stringify(out.evening)), { purse: 30, savings: 200 });
  assert.strictEqual(out.morning.savings, 202); assert.strictEqual(out.morning.t, 998);
  assert.strictEqual(out.purse, 400); assert.strictEqual(out.t, 598);
  assert.strictEqual(out.money.bank, true); assert.strictEqual(out.money.savings, 202);
});

test('the town takes a share of what players spend in its shops', () => {
  const out = run(`(() => {
    const site = BuildingSites.list.find(s => Shops.stock(s, S.map).length && S._townAtSite(s) === MB);
    if (!site) return null;
    const before = MB.treasury; S._bankShopSale(site, 200);
    return { gain: MB.treasury - before };
  })()`);
  if (out === null) { console.log('       (no village shop inside Meadowbrook in this world: skipped)'); return; }
  assert.strictEqual(out.gain, 100);
});

test('purses, savings, the treasury and the ledger survive a save', () => {
  const out = run(`(() => {
    S.playerKeys[A] = 'tester'; PA.purse = 17; PA.savings = 202; MB.treasury = 598;
    const data = JSON.parse(JSON.stringify(SaveData.exportWorld(S))), clean = SaveData.sanitizeWorld ? SaveData.sanitizeWorld(data) : data;
    const pet = clean.pets.find(q => q.savings === 202), t = clean.stockpiles.towns.meadows;
    return { purse: pet && pet.purse, savings: pet && pet.savings, treasury: t.treasury, ledger: (t.ledger || []).length };
  })()`);
  assert.strictEqual(out.purse, 17); assert.strictEqual(out.savings, 202); assert.strictEqual(out.treasury, 598);
  assert(out.ledger >= 1);
});

console.log(`\n${passed} passed${process.exitCode ? ', some FAILED' : ''}`);
