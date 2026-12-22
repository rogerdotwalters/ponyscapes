'use strict';
/* TOOLS - town needs (townNeeds.js, docs/AUTONOMOUS_TOWNS_ROADMAP.md M2):  node tools/test-needs.js
 * bellies empty through the day (more slowly asleep); breakfast, lunch and dinner come round on the clock; home meals come from the pantry first,
 * lunch from the Granary; pantries are stocked after work; a hungry pony works slower and makes the town less happy; a starving one stops
 * working and forages; bellies and pantries survive a save. */
const assert = require('assert');
const { run } = require('./headless')();
let passed = 0;
const test = (name, fn) => { try { fn(); passed++; console.log('  ok   ' + name); } catch (e) { console.error('  FAIL ' + name + '\n       ' + (e.stack || e).split('\n').slice(0, 5).join('\n       ')); process.exitCode = 1; } };

run(`globalThis.S = new GameServer(777); globalThis.A = S.addPlayer(); globalThis.P = S.players[A];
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
  globalThis.COT = build('pony_cottage', spotNear(MB.x, MB.y, 'pony_cottage', 6));
  globalThis.granary = () => S._needsGranary(MB)[0];
  globalThis.emptyGranary = () => { for (const g of S._needsGranary(MB)) for (const i of Object.keys(g)) if (!ItemDefs[i].seed) delete g[i]; };
  globalThis.info = () => { S.townsDirty = true; S._townTick(); return S.map.townInfo.meadows; };
  globalThis.PA = pony(); globalThis.PB = pony();
  S._townJoin(A, { animal: PA.id, town: 'meadows', house: COT, quiet: true }); S._townJoin(A, { animal: PB.id, town: 'meadows', house: COT, quiet: true });
`);

test('a granary is there to eat from', () => {
  assert(run('!!granary()'), 'Meadowbrook has a Granary');
});

test('bellies empty with the clock: about 4 an hour awake, 2 asleep', () => {
  const out = run(`(() => {
    PA.belly = 80; at(10, 9); secs(2); const b0 = PA.belly;
    at(10, 11); secs(1.2); const awake = b0 - PA.belly;
    PA.belly = 80; at(10, 23); secs(2); const n0 = PA.belly; PA.inside = COT; at(11, 1); secs(1.2); const asleep = n0 - PA.belly; delete PA.inside;
    return { awake, asleep };
  })()`);
  assert(out.awake > 7 && out.awake < 9, 'awake: ' + out.awake);
  assert(out.asleep > 3 && out.asleep < 5, 'asleep: ' + out.asleep);
});

test('breakfast, lunch and dinner come round on their own', () => {
  const out = JSON.parse(run(`(() => {
    emptyGranary(); MB.pantry = {}; granary().carrot = 30; const seen = [];
    for (const [d, h] of [[12, 5], [12, 6.6], [12, 9], [12, 12.2], [12, 15], [12, 20.2]]) { PA.belly = 30; PB.belly = 30; at(d, h); secs(1.1); seen.push((S.townMeals || {}).meadows ? S.townMeals.meadows.meal + ':' + Math.round(PA.belly) : '-'); }
    return JSON.stringify(seen);
  })()`));
  assert.strictEqual(out.filter(s => s.startsWith('breakfast')).length >= 1, true, out.join(' '));
  assert(out.some(s => s.startsWith('lunch')) && out.some(s => s.startsWith('dinner')), out.join(' '));
  const fed = out.filter((s, i) => i === 1 || i === 3 || i === 5).map(s => +s.split(':')[1]);
  assert(fed.every(b => b > 30), 'each meal fills them: ' + out.join(' '));
});

test('after work the ponies buy food for the home pantry from the Granary; dinner comes from it', () => {
  const out = run(`(() => {
    emptyGranary(); MB.pantry = {}; granary().carrot = 20; PA.belly = PB.belly = 80; PA.purse = PB.purse = 1000;
    at(13, 17.2); S._needsHours = undefined; secs(1.1);
    const stocked = S._needsPantry(MB, COT), left = granary().carrot;
    PA.belly = 40; PB.belly = 40; at(13, 20.1); secs(1.1);
    return { stocked, left, after: S._needsPantry(MB, COT), granary: granary().carrot, shown: info().homes.find(h => h.key === COT).pantry };
  })()`);
  assert.strictEqual(out.stocked, 6, 'two beds x 3');
  assert.strictEqual(out.left, 14);
  assert(out.after <= 2, 'dinner was cooked from the pantry: a two- or three-carrot stew each (townKitchen.js): ' + out.after);
  assert.strictEqual(out.granary, 14, 'not from the Granary');
  assert.strictEqual(out.shown, out.after, 'the Town window sees the pantry');
});

test('a very hungry pony eats a second helping; one food fills 20 to 60', () => {
  const out = run(`(() => { emptyGranary(); MB.pantry = {}; granary().carrot = 10; PA.belly = 0; S._needsEat(PA, MB, 'lunch'); return { belly: PA.belly, left: granary().carrot, fill: TownNeeds.fill('carrot') }; })()`);
  assert.strictEqual(out.left, 8); assert.strictEqual(out.belly, out.fill * 2);
  assert(out.fill >= 20 && out.fill <= 60);
});

test('no food: ponies go without, the town hears of it and is less happy', () => {
  const out = run(`(() => {
    emptyGranary(); MB.pantry = {}; PA.belly = 60; PB.belly = 60; const happy = info().happy;
    S._townMeal(MB, 'dinner'); const meal = Object.assign({}, S.townMeals.meadows);
    PA.belly = 10; PB.belly = 10; const sad = info();
    return { meal, happy, sad: sad.happy, hungry: sad.hungry, belly: sad.belly };
  })()`);
  assert.strictEqual(out.meal.ate, 0); assert.strictEqual(out.meal.missed, 2); assert.strictEqual(out.meal.meal, 'dinner');
  assert(out.sad < out.happy, `hungry ponies are less happy: ${out.happy} -> ${out.sad}`);
  assert.strictEqual(out.hungry, 2); assert.strictEqual(out.belly, 10);
});

test('a hungry pony works slower; a starving one stops work and forages', () => {
  const out = run(`(() => {
    S._ponyJob(A, { animal: PA.id, job: 'gather' });
    PA.belly = 80; const fed = S._workPace(PA); PA.belly = 20; const hungry = S._workPace(PA);
    at(14, 10); PA.belly = 2; const off = S._lifeOff(PA), said = S._lifeSummary(PA).act;
    emptyGranary(); MB.pantry = {}; granary().apple = 3; PA.foraged = -1e9; secs(1.1);
    return { fed, hungry, off, said, after: PA.belly, apples: granary().apple || 0 };
  })()`);
  assert(out.hungry > out.fed * 1.3, `slower: ${out.fed} -> ${out.hungry}`);
  assert.strictEqual(out.off, 'hungry'); assert(/hungry/i.test(out.said), out.said);
  assert(out.after > 2, 'it found something to eat'); assert(out.apples < 3);
});

test('bellies and pantries survive a save', () => {
  const out = run(`(() => {
    S.playerKeys[A] = 'tester'; PA.belly = 42; MB.pantry = { [COT]: { carrot: 2, apple: 1 } };
    const data = JSON.parse(JSON.stringify(SaveData.exportWorld(S))), clean = SaveData.sanitizeWorld ? SaveData.sanitizeWorld(data) : data;
    const pet = clean.pets.find(q => q.belly === 42);
    return { belly: pet && pet.belly, pantry: clean.stockpiles.towns.meadows.pantry };
  })()`);
  assert.strictEqual(out.belly, 42);
  assert.deepStrictEqual(JSON.parse(JSON.stringify(out.pantry)), { [run('COT')]: { carrot: 2, apple: 1 } });
});

console.log(`\n${passed} passed${process.exitCode ? ', some FAILED' : ''}`);
