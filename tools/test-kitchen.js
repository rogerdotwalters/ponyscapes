'use strict';
/* TOOLS - home cooking (townKitchen.js, docs/AUTONOMOUS_TOWNS_ROADMAP.md M5):  node tools/test-kitchen.js
 * at dinner a pony cooks a dish from its pantry (fills more than raw food), its favourite when it can; raw meat is roasted; cooking skill grows
 * and is saved; a Family House has a bigger kitchen; the market buys what the favourite dish needs; on rest days every home buys a treat,
 * eaten after dinner; the town is happier for home-cooked dinners and the Town window says how dinner went. */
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


test('a dish from the pantry fills more than the same food raw', () => {
  const out = run(`(() => {
    fresh(); PA.belly = 10; PA.cook = 0;
    MB.pantry = { [COT]: { carrot: 2 } };
    const raw = 2 * TownNeeds.fill('carrot');
    const r = S._kitchenDinner(PA, MB, MB.pantry[COT]);
    return { r, belly: PA.belly, raw, left: MB.pantry[COT], cook: PA.cook };
  })()`);
  assert(out.r && out.r.dish, JSON.stringify(out));
  assert(out.belly - 10 > out.raw, 'cooked ' + (out.belly - 10) + ' vs raw ' + out.raw);
  assert.strictEqual(Object.keys(out.left).length, 0, 'the carrots were used');
  assert(out.cook >= 1, 'it learned from cooking');
});

test('a pony cooks its favourite dish when it can, and loves it', () => {
  const out = run(`(() => {
    fresh(); PA.belly = 10;
    const fav = Kitchen.favourite(PA), pantry = {};
    for (const [want, n] of Object.entries(fav.use)) { const item = ItemDefs[want] ? want : want === 'veg' ? 'carrot' : want === 'fruit' ? 'blueberry' : want === 'mushroom' ? 'button_mushroom' : 'apple'; pantry[item] = (pantry[item] || 0) + n; }
    pantry.wheat = (pantry.wheat || 0) + 2; pantry.potato = (pantry.potato || 0) + 2;
    const again = Kitchen.favourite(PA).id;
    const r = S._kitchenDinner(PA, MB, pantry);
    return { fav: fav.name, again: again === fav.id, r };
  })()`);
  assert(out.again, 'the same favourite every time');
  assert.strictEqual(out.r.dish, out.fav);
  assert.strictEqual(out.r.loved, true);
});

test('with no dish to make, raw meat is roasted the way a campfire cooks it', () => {
  const out = run(`(() => {
    fresh(); PA.belly = 10; const pantry = { rabbit_meat: 1 };
    const r = S._kitchenDinner(PA, MB, pantry);
    return { r, belly: PA.belly, roast: TownNeeds.fill('cooked_rabbit'), left: pantry };
  })()`);
  assert.strictEqual(out.r.dish, 'Roast Rabbit');
  assert.strictEqual(Math.round(out.belly - 10), Math.round(out.roast));
  assert.strictEqual(Object.keys(out.left).length, 0);
});

test('dinner at 20:00 is cooked at home; the town remembers it and is happier', () => {
  const out = run(`(() => {
    fresh(); MB.pantry = { [COT]: { carrot: 3, potato: 3 } }; PA.belly = PB.belly = 30;
    const before = info().happy; S.townDinners = {};
    const plain = info().happy;
    at(13, 19.9); secs(1.1); at(13, 20.05); secs(1.1);
    const i = info();
    return { dinner: i.dinner, happy: i.happy, plain, a: PA.belly, b: PB.belly };
  })()`);
  assert(out.dinner, 'the town summary has the dinner');
  assert.strictEqual(out.dinner.cooked, 2, JSON.stringify(out.dinner));
  assert(out.dinner.dishes.length >= 1);
  assert(out.happy > out.plain, 'home-cooked dinners make the town happier: ' + out.plain + ' -> ' + out.happy);
});

test('cooking skill levels up, makes dinners fill more, and is saved', () => {
  const out = run(`(() => {
    fresh(); PA.cook = 0;
    const take = { carrot: 2 }, novice = Kitchen.fill(take, 1, 1), expert = Kitchen.fill(take, 1, 4), family = Kitchen.fill(take, 2, 1);
    for (let i = 0; i < 12; i++) S._kitchenLearn(PA, 1);
    const lv = Kitchen.level(PA), notices = (P.notices || []).length;
    S.playerKeys[A] = 'kitchenkey01';
    const raw = S._exportOwnedPets().find(q => q.x === PA.x && q.y === PA.y), saved = raw && SaveData._pet(Object.assign({}, raw));
    return { novice, expert, family, lv, cook: PA.cook, savedCook: saved && saved.cook, kitchen: StructureDefs.family_house.kitchen, sum: S._kitchenSummary(PA) };
  })()`);
  assert(out.expert > out.novice && out.family > out.novice, JSON.stringify(out));
  assert.strictEqual(out.kitchen, 2, 'a Family House has the bigger kitchen');
  assert.strictEqual(out.lv, 2);
  assert.strictEqual(out.savedCook, 12, 'saved with the pony');
  assert.strictEqual(out.sum.lv, 2); assert(out.sum.fav);
});

test('at the market a pony buys what its favourite dish needs first', () => {
  const out = run(`(() => {
    fresh(); PA.purse = 500; PB.purse = 0;
    for (const i of ['carrot', 'potato', 'pumpkin', 'corn', 'wheat', 'apple', 'blueberry', 'button_mushroom', 'egg', 'milk']) granary()[i] = 20;
    const fav = Kitchen.favourite(PA);
    at(14, 17.2); MB.stockDay = undefined; secs(1.1);
    const pantry = MB.pantry[COT] || {};
    return { fav: fav.name, plan: !!Kitchen.plan(fav, pantry), pantry };
  })()`);
  assert(out.plan, 'the pantry holds what ' + out.fav + ' needs: ' + JSON.stringify(out.pantry));
});

test('on rest days every home buys a treat, eaten after dinner', () => {
  const out = run(`(() => {
    fresh(); PA.purse = 200; PB.purse = 200; granary().carrot = 20; granary().bread = 5;
    const sat = 12; const rest = Life.restDay(sat), weekday = Life.restDay(14);
    at(14, 17.2); MB.stockDay = undefined; secs(1.1);
    const weekdayTreats = Object.keys(MB.pantry[COT] || {}).filter(i => Kitchen.treat(i)).length;
    MB.pantry = {}; at(sat, 17.2); MB.stockDay = undefined; secs(1.1);
    const p = Object.assign({}, MB.pantry[COT]);
    PA.belly = PB.belly = 30; at(sat, 19.9); secs(1.1); at(sat, 20.05); secs(1.1);
    return { rest, weekday, weekdayTreats, bread: p.bread || 0, after: (MB.pantry[COT] || {}).bread || 0, din: S.townDinners.meadows };
  })()`);
  assert(out.rest && !out.weekday, 'Saturday is a rest day');
  assert.strictEqual(out.weekdayTreats, 0, 'no treat on a working day');
  assert.strictEqual(out.bread, 1, 'one treat for the home');
  assert.strictEqual(out.after, 0, 'eaten after dinner');
  assert.strictEqual(out.din.desserts, 1);
});

run(require('fs').readFileSync(require('path').join(__dirname, '../public/js/client/ui/townUI.js'), 'utf8') + '\n;globalThis.TownUI = TownUI; 0');
test("the Town window shows the dinner and each pony's cooking", () => {
  const out = run(`(() => {
    const ui = Object.create(TownUI.prototype);
    const t = { dinner: { ate: 2, cooked: 2, loved: 1, desserts: 1, dishes: [['Veggie Stew', 2]] } };
    return { line: ui._dinnerLine(t), cook: ui._cookLine({ cook: { lv: 2, name: 'Apprentice', xp: 12, next: 30, fav: 'Pumpkin Soup' } }), life: S._lifeSummary(PA).cook };
  })()`);
  assert(/2 home-cooked/.test(out.line) && /Veggie Stew/.test(out.line) && /favourite/.test(out.line) && /treat/.test(out.line), out.line);
  assert(/Apprentice/.test(out.cook) && /Pumpkin Soup/.test(out.cook), out.cook);
  assert(out.life && out.life.fav);
});

console.log(passed + ' passed');
