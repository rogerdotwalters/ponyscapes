'use strict';
/* TOOLS - profession and building levels (craftLevels.js):  node tools/test-levels.js
 * ponies grow in their job by working, faster for an owner they love, and with presents and snacks; each level makes them faster. Workshops grow with
 * what is made in them (fewer goes, finer recipes, extra batches); village shops grow with what you buy, gifts for their keeper and your friendship with
 * them (more for sale, better prices at the General Store). Both are saved. */
const assert = require('assert');
const { run } = require('./headless')();
let passed = 0;
const test = (name, fn) => { try { fn(); passed++; console.log('  ok   ' + name); } catch (e) { console.error('  FAIL ' + name + '\n       ' + (e.stack || e).split('\n').slice(0, 5).join('\n       ')); process.exitCode = 1; } };

run(`globalThis.S = new GameServer(818); globalThis.A = S.addPlayer(); globalThis.P = S.players[A];
  GameSettings.setClock(S.tick, 10);
  globalThis.MB = S._ensureTowns().meadows; P.x = MB.x; P.y = MB.y;
  globalThis.spotNear = (x, y, type, from = 3) => { x = Math.floor(x); y = Math.floor(y);
    for (let r = from; r < 40; r++) for (let dx = -r; dx <= r; dx++) for (let dy = -r; dy <= r; dy++) if ((Math.abs(dx) === r || Math.abs(dy) === r) && BuildSystem.canPlace(S.map, x + dx, y + dy, 'c', [], null, type).ok && !Projects.overlaps(S.map, type, x + dx, y + dy)) return [x + dx, y + dy];
    return null; };
  globalThis.build = type => { const at = spotNear(MB.x, MB.y, type); BuildSystem.place(S.map, at[0], at[1], type, 'c'); S.builtRev++; S._townOnBuilt(type, at[0], at[1], A); return String(tileKey(at[0], at[1])); };
  globalThis.info = () => { S.townsDirty = true; S._townTick(); return S.map.townInfo.meadows; };
  globalThis.pony = job => { const a = S.animals.release('pony_earth', MB.x + 1, MB.y + 1, A, undefined, { level: 1 }); a.leashed = false; a.main = false; S._townJoin(A, { animal: a.id, town: 'meadows', house: '', quiet: true }); if (job) S._ponyJob(A, { animal: a.id, job }); return a; };
  globalThis.piles = () => new StockSupply(S.map, Stockpiles.keysNear(S.map, MB.x, MB.y, MB.r));
  globalThis.notices = () => S.pendingEvents.filter(e => e.type === 'notice').map(e => e.text);
`);

test('the level tables: five levels from Novice to Master, and friendship counts up to double', () => {
  const out = JSON.parse(run(`JSON.stringify({ names: LEVELS.names.join(), lv: [0, 24, 25, 74, 75, 375, 9999].map(x => Levels.of(x, LEVELS.pro)), hall: Levels.of(120, LEVELS.hall), mul: [1, 5, 21, 24].map(Levels.bondMul), top: Levels.progress(400, LEVELS.pro).next })`));
  assert.strictEqual(out.names, 'Novice,Apprentice,Skilled,Expert,Master');
  assert.deepStrictEqual(out.lv, [1, 1, 2, 2, 3, 5, 5]); assert.strictEqual(out.hall, 3);
  assert.deepStrictEqual(out.mul, [1, 1.2, 2, 2]); assert.strictEqual(out.top, null);
});

test('a working pony grows in its job by delivering its work, faster for an owner it loves, and works faster for it', () => {
  const out = run(`(() => {
    const a = pony('wood'), b = pony('wood'), sup = piles(); sup.take('log', sup.count('log'));
    b.friends[A] = { level: 11, into: 0 };                                   // (a close friend: each piece counts 1.5x)
    const pace0 = S._workPace(a);
    for (const p of [a, b]) { p.work.bag = { log: 10 }; S._workUnload(p); }
    const ev = S.pendingEvents.length;
    a.work.bag = { log: 20 }; S._workUnload(a);
    const up = notices().filter(t => /Apprentice Woodcutter/.test(t)).length;
    return { a: a.pro.wood, b: b.pro.wood, lv: Levels.pro(a, 'wood'), up, faster: pace0 / S._workPace(a), other: Levels.pro(a, 'farm') };
  })()`);
  assert.strictEqual(out.a, 30); assert.strictEqual(out.b, 15, 'friendship counts');
  assert.strictEqual(out.lv, 2); assert(out.up >= 1, 'told of the new level');
  assert(Math.abs(out.faster - 1.1) < 1e-9, 'an Apprentice works 10% faster: ' + out.faster); assert.strictEqual(out.other, 1, 'levels are per job');
});

test('a wrapped present and a snack while working cheer a pony on', () => {
  const out = run(`(() => {
    const a = pony('farm'), inv = S.inventories[A];
    inv.add(GIFTS.gift, 1); S._giveGift(A, a);
    const gift = (a.pro || {}).farm || 0;
    inv.add('carrot', 1); S.friendship.act(A, a, 'feed', 'carrot');
    return { gift, snack: a.pro.farm - gift };
  })()`);
  assert.strictEqual(out.gift, 10); assert.strictEqual(out.snack, 3);
});

test('a workshop grows with what is made in it: finer recipes open, fewer goes a batch, and it shows in the Town window', () => {
  const out = run(`(() => {
    globalThis.BAK = build('bakery'); const a = pony('craft'), shop = Workshops.of(S.map, MB).find(s => s.key === BAK);
    const lockedAdd = (S._townCraft(A, { town: 'meadows', op: 'add', at: BAK, recipe: 'cake', n: 2 }), (MB.crafts || []).length);
    const locked = notices().some(t => /needs a level 3 Bakery/.test(t));
    const goes0 = Workshops.goes(S.map, shop);
    const sup = piles(); sup.put('flour', 20);
    const t = { town: 'meadows', shop: BAK, type: 'bakery', x: shop.doorX, y: shop.doorY };
    for (let i = 0; i < 6; i++) S._craftDo(a, t, true);
    const xp1 = Levels.hallXp(S.map, 'w' + BAK);
    S.map.craftXp['w' + BAK] = LEVELS.hall[2];
    const s = info().shops.find(x => x.key === BAK);
    S._townCraft(A, { town: 'meadows', op: 'add', at: BAK, recipe: 'cake', n: 2 });
    return { lockedAdd, locked, goes0, xp1, artisan: (a.pro || {}).craft, lv: s.lv.lv, goes: s.goes, cake: s.recipes.find(r => r.id === 'cake').open, queued: (MB.crafts || []).length };
  })()`);
  assert.strictEqual(out.lockedAdd, 0, 'carrot cake cannot be queued at a new bakery'); assert(out.locked, 'and you are told why');
  assert.strictEqual(out.goes0, 3); assert(out.xp1 >= 12, 'bread made counts: ' + out.xp1); assert(out.artisan >= 12, 'the Artisan grows too');
  assert.strictEqual(out.lv, 3); assert.strictEqual(out.goes, 2); assert.strictEqual(out.cake, true); assert.strictEqual(out.queued, 1);
});

test('a village shop grows with what you buy, gifts for its keeper and friendship: more for sale', () => {
  const out = run(`(() => {
    const SITE = BuildingSites.list.find(s => s.id === 'village_bakery'), n = S.npcs.npcs.n_baker, inv = S.inventories[A];
    S.interiors.enter(A, P, SITE.index); const f = S.mapOf(P).plan.layout.furniture.find(g => g.id === 'counter'); Object.assign(P, { x: f.x + f.w / 2, y: f.y + 1.2 });
    inv.purse = 50 * Coins.value('gold_coin');
    const before = Shops.stock(SITE, S.map).includes('cupcake');
    S._buy(A, [['bread', 5]], inv.coins.slice());
    const bought = Levels.hallXp(S.map, 's:village_bakery');
    n.friends[A] = { level: 21, into: 0 };
    S._buy(A, [['bread', 5]], inv.coins.slice());
    const friendly = Levels.hallXp(S.map, 's:village_bakery') - bought;
    const loved = (n.def.tastes && n.def.tastes.loved || [])[0] || 'apple_pie'; n.lastActs = {}; n.cool = {};
    inv.add(loved, 1); const x0 = Levels.hallXp(S.map, 's:village_bakery'); S.friendship.act(A, n, 'gift', loved);
    const gift = Levels.hallXp(S.map, 's:village_bakery') - x0;
    S.map.craftXp['s:village_bakery'] = LEVELS.hall[1];
    return { want: 5 * Shops.coinPrice(Shops.price('bread')) / Coins.value('silver_coin'), before, bought, friendly, gift, after: Shops.stock(SITE, S.map).includes('cupcake'), title: Shops.title(SITE, S.map), locked: Object.keys(Shops.locked(SITE, S.map)).join() };
  })()`);
  assert.strictEqual(out.before, false, 'a new bakery has no cupcakes'); assert.strictEqual(out.bought, out.want, 'what 5 breads cost, in silver');
  assert.strictEqual(out.friendly, 2 * out.want, 'a best friend purchases count double'); assert(out.gift >= 2, 'a gift for Bramble counts: ' + out.gift);
  assert.strictEqual(out.after, true); assert(/Level 2 \(Apprentice\)/.test(out.title), out.title); assert.strictEqual(out.locked, '3');
});

test('a better General Store pays more for what you sell', () => {
  const out = run(`(() => {
    const SITE = BuildingSites.list.find(s => s.id === 'general_store'), inv = S.inventories[A];
    S.interiors.enter(A, P, SITE.index); const f = S.mapOf(P).plan.layout.furniture.find(g => g.id === 'counter' || FurnitureDefs.get(g.id).shop); Object.assign(P, { x: f.x + f.w / 2, y: f.y + 1.2 });
    CONFIG.playerSelling = true; const sell = () => { inv.add('log', 1); const p0 = inv.purse; S._sell(A, 'log', 1); return inv.purse - p0; };
    const plain = sell(); S.map.craftXp['s:general_store'] = LEVELS.hall[4]; const master = sell();
    return { plain, master, each: Shops.sellPrice('log') };
  })()`);
  assert(out.plain > 0); assert.strictEqual(out.master, Math.round(out.each * 1.2));
});

test('profession and building levels are saved', () => {
  const out = JSON.parse(run(`(() => {
    const a = Object.values(S.animals.animals).find(x => x.owner === A && x.pro && x.pro.wood);
    const data = SaveData.exportWorld ? SaveData.exportWorld(S) : null;
    const ch = SaveData.exportCharacter(S, A), pet = ch.pets.find(q => q.pro && q.pro.wood);
    pet.pro = Object.assign({}, pet.pro, { bogus: 5, farm: -3 });
    const back = SaveData.sanitizeCharacter(JSON.parse(JSON.stringify(ch))), clean = back.pets.find(q => q.pro && q.pro.wood);
    const world = data ? SaveData.sanitizeWorld(JSON.parse(JSON.stringify(data))) : null;
    return JSON.stringify({ pro: clean.pro, xp: world && world.stockpiles.craftXp['s:general_store'], bad: Levels.sanitizeHall({ 'w12': 5, 'nope': 3, 's:x': 'a' }) });
  })()`));
  assert.strictEqual(out.pro.wood, 30); assert(!('bogus' in out.pro) && !('farm' in out.pro));
  assert.strictEqual(out.xp, 600); assert.deepStrictEqual(out.bad, { w12: 5 });
});

console.log(`\n${passed} passed`);
