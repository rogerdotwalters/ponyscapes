'use strict';
/* TOOLS - the market (townMarket.js, docs/AUTONOMOUS_TOWNS_ROADMAP.md M4):  node tools/test-market.js
 * food has a price that follows supply; after work ponies buy their home's pantry with their own money (favourite food first, savings with a Bank),
 * and the money goes to the treasury; Granary meals are paid, or given free to a pony with no money; a pony with no money buys nothing; a dear
 * market makes the morning report; the Town window gets the prices; seen ponies go shopping after work. */
const assert = require('assert');
const { run } = require('./headless')();
let passed = 0;
const test = (name, fn) => { try { fn(); passed++; console.log('  ok   ' + name); } catch (e) { console.error('  FAIL ' + name + '\n       ' + (e.stack || e).split('\n').slice(0, 8).join('\n       ')); process.exitCode = 1; } };

run(`globalThis.S = new GameServer(777); globalThis.A = S.addPlayer(); globalThis.P = S.players[A];
  globalThis.at = (day, hour) => { GameSettings.setClock(S.tick, day * 24 + hour); S._needsHours = undefined; };
  at(10, 9);
  globalThis.MB = S._ensureTowns().meadows;
  P.x = MB.x + 400; P.y = MB.y + 400;
  globalThis.pony = () => { const a = S.animals.release('pony_earth', MB.x, MB.y + 2, A, undefined, { level: 1 }); a.leashed = false; a.main = false; return a; };
  globalThis.secs = n => { for (let i = 0; i < n * CONFIG.sim.tickRate; i++) S.step(); };
  globalThis.spotNear = (x, y, type, from = 3) => { x = Math.floor(x); y = Math.floor(y);
    for (let r = from; r < 40; r++) for (let dx = -r; dx <= r; dx++) for (let dy = -r; dy <= r; dy++) if ((Math.abs(dx) === r || Math.abs(dy) === r) && BuildSystem.canPlace(S.map, x + dx, y + dy, 'c', [], null, type).ok && !Projects.overlaps(S.map, type, x + dx, y + dy)) return [x + dx, y + dy];
    return null; };
  globalThis.build = (type, at) => { BuildSystem.place(S.map, at[0], at[1], type, 'c'); S.builtRev++; S._townOnBuilt(type, at[0], at[1], A); S.step(); return String(tileKey(at[0], at[1])); };
  globalThis.COT = build('pony_cottage', spotNear(MB.x, MB.y, 'pony_cottage', 6));
  globalThis.granary = () => S._needsGranary(MB)[0];
  globalThis.emptyGranary = () => { for (const g of S._needsGranary(MB)) for (const i of Object.keys(g)) if (!ItemDefs[i].seed) delete g[i]; };
  globalThis.info = () => { S.townsDirty = true; S._townTick(); return S.map.townInfo.meadows; };
  globalThis.PA = pony(); globalThis.PB = pony();
  S._townJoin(A, { animal: PA.id, town: 'meadows', house: COT, quiet: true }); S._townJoin(A, { animal: PB.id, town: 'meadows', house: COT, quiet: true });
  globalThis.fresh = () => { emptyGranary(); MB.pantry = {}; MB.treasury = 0; PA.purse = PB.purse = 0; PA.savings = PB.savings = 0; PA.belly = PB.belly = 90; };
`);

test('prices follow supply: cheap with plenty in store, dear when the Granary runs low', () => {
  const out = run(`({ plenty: TownMarket.factor(60, 2), normal: TownMarket.factor(18, 2), low: TownMarket.factor(2, 2), none: TownMarket.factor(0, 2), base: TownMarket.base('carrot'), bread: TownMarket.base('bread') })`);
  assert(out.plenty < out.normal && out.normal < out.low && out.low <= out.none, JSON.stringify(out));
  assert(out.plenty >= 0.6 && out.none <= 2.5);
  assert(Math.abs(out.normal - 1) < 0.15, 'about 1 at three days of food: ' + out.normal);
  assert(out.base >= 1 && out.base <= 5, 'a carrot costs a few copper: ' + out.base);
});

test('after work the ponies buy their pantry with their own money, and the treasury gets it', () => {
  const out = run(`(() => {
    fresh(); granary().carrot = 30; PA.purse = 100; PB.purse = 100;
    const price = S._marketPrice(MB, 'carrot');
    at(12, 17.2); MB.stockDay = undefined; secs(1.1);
    return { pantry: S._needsPantry(MB, COT), spent: 200 - PA.purse - PB.purse, treasury: MB.treasury, price, sales: S._ledgerToday(MB).sales };
  })()`);
  assert.strictEqual(out.pantry, 6);
  assert(out.spent > 0 && out.spent <= 6 * out.price * 1.2, 'spent ' + out.spent + ' at ' + out.price);
  assert.strictEqual(out.treasury, out.spent, 'the money went to the treasury');
  assert.strictEqual(out.sales, out.spent);
});

test('no money, no shopping; savings pay only with a Bank', () => {
  const out = run(`(() => {
    fresh(); granary().carrot = 30; PA.savings = 100;
    const broke = S._marketShop(MB);
    globalThis.BK = build('bank', spotNear(MB.x, MB.y, 'bank', 6));
    MB.pantry = {}; const banked = S._marketShop(MB);
    return { broke, banked, savings: PA.savings };
  })()`);
  assert.strictEqual(out.broke, 0, 'nothing bought with empty pockets and no Bank');
  assert.strictEqual(out.banked, 3, 'with a Bank, PA buys its share from its savings');
  assert(out.savings < 100);
});

test('a pony buys its favourite food first when it can afford it', () => {
  const out = run(`(() => {
    fresh(); for (const i of ['carrot', 'apple', 'bread', 'potato']) granary()[i] = 20; PA.purse = 500;
    const choices = Object.keys(granary()).filter(i => TownNeeds.edible(i) && !Workshops.treat(i)).filter((i, n, all) => all.indexOf(i) === n);
    const fav = (S._kitchenWant && S._kitchenWant(PA, choices, MB.pantry && MB.pantry[COT])) || TownMarket.favourite(PA.id, choices);   // (what it wants most: an ingredient for its favourite dish, else its favourite food)
    S._marketShop(MB); return { fav, got: Object.assign({}, MB.pantry[COT]) };
  })()`);
  assert(out.got[out.fav] >= 1, `favourite ${out.fav}: ${JSON.stringify(out.got)}`);
});

test('Granary meals are paid for; a pony with no money is fed for free', () => {
  const out = run(`(() => {
    fresh(); granary().carrot = 10; PA.purse = 50; PB.purse = 0; const free0 = S._ledgerToday(MB).free || 0;
    S._townMeal(MB, 'lunch');
    return { paid: 50 - PA.purse, treasury: MB.treasury, free: (S._ledgerToday(MB).free || 0) - free0, ate: S.townMeals.meadows.ate };
  })()`);
  assert(out.paid > 0); assert.strictEqual(out.treasury, out.paid);
  assert.strictEqual(out.free, 1); assert.strictEqual(out.ate, 2, 'both ate');
});

test('a dear market goes into the morning report and the Town window shows prices', () => {
  const out = run(`(() => {
    fresh(); granary().carrot = 1; PA.purse = 100; S.townLogs = {};
    S._marketShop(MB); const notes = S._townLog('meadows').notes.slice();
    granary().carrot = 5; granary().apple = 3;
    const m = info().market;
    return { notes, factor: m.factor, prices: m.prices };
  })()`);
  assert(out.notes.some(n => /dear/.test(n)), out.notes.join(' | '));
  assert(out.factor >= 1.5); assert(out.prices.length >= 1 && out.prices[0][1] >= 1);
});

test('a seen pony goes to the market after work, and says so', () => {
  const out = run(`(() => {
    fresh(); granary().carrot = 20; PA.purse = 100;
    at(13, 17.1); P.x = MB.x; P.y = MB.y + 3;
    const k = Stockpiles.keysNear(S.map, MB.x, MB.y, MB.r).find(q => Stockpiles.resourceAt(S.map, q) === 'produce');
    const gx = keyTileX(k) + 0.5, gy = keyTileY(k) + 1.6;
    PA.x = gx + (gx > MB.x ? -10 : 10); PA.y = gy + 6; PA.vx = PA.vy = 0; delete PA.inside;
    const d0 = Math.hypot(PA.x - gx, PA.y - gy);
    for (let i = 0; i < 8 * CONFIG.sim.tickRate; i++) { P.x = MB.x; P.y = MB.y + 3; S.step(); }
    return { d0, d1: Math.hypot(PA.x - gx, PA.y - gy), act: S._lifeSummary(PA).act };
  })()`);
  assert(out.d1 < out.d0 - 1, `towards the Granary: ${out.d0} -> ${out.d1}`);
  assert.strictEqual(out.act, 'Shopping at the market');
});

console.log(`\n${passed} passed${process.exitCode ? ', some FAILED' : ''}`);
