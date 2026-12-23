'use strict';
/* TOOLS - the new foods and Meadowbrook's Bakery:  node tools/test-bakery.js
 * six baked foods (muffins, cupcakes, cookies, haybread, berry tarts, carrot cake) that you can eat, keep in a Granary and buy; Meadowbrook's Bakery stands
 * beside Bramble's cottage, she keeps its counter in the morning, and it sells them; a town's own Bakery workshop bakes them from flour; at lunch a town's
 * ponies eat baked treats first and are happier for it. */
const assert = require('assert');
const { run } = require('./headless')();
let passed = 0;
const test = (name, fn) => { try { fn(); passed++; console.log('  ok   ' + name); } catch (e) { console.error('  FAIL ' + name + '\n       ' + (e.stack || e).split('\n').slice(0, 5).join('\n       ')); process.exitCode = 1; } };
const FOODS = ['blueberry_muffin', 'cupcake', 'sugar_cookie', 'hay_bread', 'berry_tart', 'carrot_cake'];

run(`globalThis.S = new GameServer(818); globalThis.A = S.addPlayer(); globalThis.P = S.players[A];
  GameSettings.setClock(S.tick, 10);
  globalThis.MB = S._ensureTowns().meadows; P.x = MB.x; P.y = MB.y;
  globalThis.SITE = BuildingSites.list.find(s => s.id === 'village_bakery');
  globalThis.pony = job => { const a = S.animals.release('pony_earth', MB.x + 1, MB.y + 1, A, undefined, { level: 1 }); a.leashed = false; a.main = false; S._townJoin(A, { animal: a.id, town: 'meadows', house: '', quiet: true }); if (job) S._ponyJob(A, { animal: a.id, job }); return a; };
  globalThis.piles = () => new StockSupply(S.map, Stockpiles.keysNear(S.map, MB.x, MB.y, MB.r));
`);

test('the new foods are food: eaten, kept in a Granary, priced, with a picture', () => {
  const out = JSON.parse(run(`JSON.stringify(${JSON.stringify(FOODS)}.map(i => [!!(ItemDefs[i] && ItemDefs[i].food && ItemDefs[i].food.hunger > 0), ItemDB.resource(i), !!(ItemDefs[i] && ItemDefs[i].price), Mood.goodsOf(i).join()]))`));
  for (const row of out) assert.deepStrictEqual(row, [true, 'produce', true, 'food']);
  const icons = require('fs').readFileSync(require('path').join(__dirname, '../public/js/client/ui/itemIcons.js'), 'utf8');
  for (const f of FOODS) assert(new RegExp('painters\\.' + f + ' =').test(icons), 'an icon for ' + f);
});

test('Meadowbrook\'s Bakery stands beside Bramble\'s cottage, on clear ground, and Bramble keeps its counter', () => {
  const out = JSON.parse(run(`JSON.stringify((() => {
    const home = BuildingSites.list.find(s => s.id === 'home_baker'), n = S.npcs.npcs.n_baker;
    let clear = true; for (let y = SITE.y0; y <= SITE.y1; y++) for (let x = SITE.x0; x <= SITE.x1; x++) if (BuildingSites.list.some(s => s !== SITE && x >= s.x0 && x <= s.x1 && y >= s.y0 && y <= s.y1) || Village.tile(x, y) !== -1) clear = false;
    return { last: SITE.index === 22 && BuildingSites.list.slice(SITE.index + 1).every(s => ['village_barn', 'critter_house'].includes(s.id)), near: Math.hypot(SITE.x0 - home.x0, SITE.y0 - home.y0) < 8, clear, works: n.workSite && n.workSite.id, want: S.npcs._want(n, 10), hours: SITE.def.hours };
  })())`));
  assert(out.last, 'new sites go at the end (rooms are named by index): the bakery keeps its index, only later sites follow it'); assert(out.near); assert(out.clear);
  assert.strictEqual(out.works, 'village_bakery'); assert.strictEqual(out.want, 'work');
});

test('its counter sells the baked goods for coins (all of them once it reaches level 3)', () => {
  const out = JSON.parse(run(`(() => {
    S.interiors.enter(A, P, SITE.index); const f = S.mapOf(P).plan.layout.furniture.find(g => g.id === 'counter'); Object.assign(P, { x: f.x + f.w / 2, y: f.y + 1.2 });
    const inv = S.inventories[A], gold = Coins.value('gold_coin'); inv.purse = 50 * gold;
    const first = Shops.stock(SITE, S.map).slice(); S.map.craftXp = { 's:village_bakery': LEVELS.hall[2] };
    const stock = Shops.stock(SITE, S.map).map(i => i.id || i.item || i), before = inv.purse;
    S._buy(A, [['blueberry_muffin', 2], ['carrot_cake', 1]], inv.coins.slice());
    return JSON.stringify({ first, stock, muffins: inv.count('blueberry_muffin'), cake: inv.count('carrot_cake'), paid: before - inv.purse });
  })()`));
  assert(!out.first.includes('carrot_cake') && out.first.includes('blueberry_muffin'), 'a new bakery sells the simple things: ' + out.first);
  for (const f of FOODS) assert(out.stock.includes(f), f + ' on sale');
  assert.strictEqual(out.muffins, 2); assert.strictEqual(out.cake, 1); assert(out.paid > 0, 'paid ' + out.paid);
});

test('a town\'s Bakery workshop bakes every one of them from flour', () => {
  const out = JSON.parse(run(`JSON.stringify(${JSON.stringify(FOODS)}.map(f => { const r = Object.values(WORKSHOPS.bakery.recipes).find(r => r.make[f]); return !!r && !!r.use.flour && Object.keys(r.use).every(i => !!ItemDefs[i]); }))`));
  assert.deepStrictEqual(out, FOODS.map(() => true));
});

test('at lunch ponies eat baked treats first, and treats make the town happier', () => {
  const out = JSON.parse(run(`(() => {
    for (const a of Object.values(S.animals.animals)) if (a.owner === A) delete S.animals.animals[a.id];
    const ps = [pony(), pony(), pony()], sup = piles();
    for (const i of ['carrot', 'apple', 'cupcake', 'blueberry_muffin', 'bread']) sup.take(i, sup.count(i));
    sup.put('carrot', 10); sup.put('cupcake', 3);
    S._townMeals(); const first = Object.assign({}, S.townMeals.meadows), cupcakes = piles().count('cupcake'), carrots = piles().count('carrot');
    S.townsDirty = true; S._townTick(); const happyTreat = S.map.townInfo.meadows.happy;
    S._townMeals(); const second = Object.assign({}, S.townMeals.meadows);
    S.townsDirty = true; S._townTick(); const happyPlain = S.map.townInfo.meadows.happy;
    return JSON.stringify({ first, cupcakes, carrots, second, happyTreat, happyPlain });
  })()`));
  assert.strictEqual(out.first.treats, 3); assert.strictEqual(out.cupcakes, 0); assert.strictEqual(out.carrots, 10, 'carrots kept for later');
  assert.strictEqual(out.second.treats, 0); assert.strictEqual(out.second.ate, 3);
  assert(out.happyTreat > out.happyPlain, `happier with treats: ${out.happyTreat} vs ${out.happyPlain}`);
});

console.log(`\n${passed} passed`);
