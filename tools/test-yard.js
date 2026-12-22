'use strict';
/* TOOLS - Meadowbrook's town yard (townSystem.js TownYard, _spreadMeadowYard):  node tools/test-yard.js
 * the starting stockpiles stand in a row on open grass with a free tile between each (not crammed into the home's yard); an old world's
 * crammed piles move there with what they hold and their upgrade level; it happens once. */
const assert = require('assert');
const { run } = require('./headless')();
let passed = 0;
const test = (name, fn) => { try { fn(); passed++; console.log('  ok   ' + name); } catch (e) { console.error('  FAIL ' + name + '\n       ' + (e.stack || e).split('\n').slice(0, 8).join('\n       ')); process.exitCode = 1; } };

run(`globalThis.S = new GameServer(777); S.addPlayer(); S._ensureTowns(); globalThis.MB = S.map.towns.meadows;
  globalThis.meadowPiles = () => Object.keys(S.map.stockpiles).map(Number).filter(k => Math.hypot(keyTileX(k) - MB.x, keyTileY(k) - MB.y) <= MB.r);
  0`);

test('the starting stockpiles stand apart in the town yard, each open on every side', () => {
  const out = run(`(() => {
    const piles = meadowPiles(), xy = piles.map(k => [keyTileX(k), keyTileY(k)]);
    const old = xy.filter(([x, y]) => x >= TOWN_YARD.old[0] && x <= TOWN_YARD.old[2] && y >= TOWN_YARD.old[1] && y <= TOWN_YARD.old[3]).length;
    let touching = 0; for (const a of xy) for (const b of xy) if (a !== b && Math.abs(a[0] - b[0]) + Math.abs(a[1] - b[1]) <= 1) touching++;
    return { n: piles.length, old, touching, open: xy.map(([x, y]) => PileSpots.openSides(S.map, x, y)), kinds: piles.map(k => Stockpiles.resourceAt(S.map, k)), food: S.map.stockpiles[piles.find(k => Stockpiles.resourceAt(S.map, k) === 'produce')].items };
  })()`);
  assert.strictEqual(out.n, 5, JSON.stringify(out));
  assert.strictEqual(out.old, 0, 'none left in the home yard');
  assert.strictEqual(out.touching, 0, 'a free tile between them');
  assert(out.open.every(n => n === 4), 'open on all sides: ' + out.open);
  assert(out.food.apple > 0, 'they kept what they hold');
});

test('an old world with crammed piles has them moved once, with their goods and upgrades', () => {
  const out = run(`(() => {
    for (const k of meadowPiles()) { BuildSystem.remove(S.map, keyTileX(k), keyTileY(k), 'c'); Stockpiles.forget(S.map, keyTileX(k), keyTileY(k)); }
    const put = (x, y, type, items) => { BuildSystem.place(S.map, x, y, type, 'c'); Stockpiles.ensure(S.map, x, y); Object.assign(S.map.stockpiles[tileKey(x, y)].items, items); };
    const cram = [[18, 29], [18, 30], [19, 29]];
    const free = ([x, y]) => !S.map.isSolid(x, y) && !S.map.objAt(x, y) && !S.map.propAt(x, y);
    if (!cram.every(free)) return { skip: true };
    put(18, 29, 'stockpile_wood', { log: 7 }); put(18, 30, 'stockpile_stone', { stone: 5 }); put(19, 29, 'stockpile_food', { apple: 9 });
    S.map.buildingLevels[tileKey(19, 29)] = 3;
    const moved = S._spreadMeadowYard(), again = S._spreadMeadowYard();
    const piles = meadowPiles(), food = piles.find(k => Stockpiles.resourceAt(S.map, k) === 'produce'), wood = piles.find(k => Stockpiles.resourceAt(S.map, k) === 'wood');
    return { moved, again, n: piles.length, apples: S.map.stockpiles[food].items.apple, logs: S.map.stockpiles[wood].items.log, level: S.map.buildingLevels[food], at: [keyTileX(food), keyTileY(food)] };
  })()`);
  if (out.skip) { console.log('       (this world has something on the old yard tiles: skipped)'); return; }
  assert.strictEqual(out.moved, 3); assert.strictEqual(out.again, 0, 'only once');
  assert.strictEqual(out.apples, 9); assert.strictEqual(out.logs, 7); assert.strictEqual(out.level, 3, 'its upgrade went with it');
  assert(!(out.at[0] >= 12 && out.at[0] <= 21 && out.at[1] >= 27 && out.at[1] <= 33), 'moved out of the home yard: ' + out.at);
});

console.log(passed + ' passed');
