'use strict';
/* TOOLS - town workshops: the Sawmill, Bakery, Cider Mill and Workshop, the Artisan job, queues and the shelf (workshopSystem.js):  node tools/test-workshops.js */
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
  globalThis.work = (a, n) => { for (let i = 0; i < n; i++) { a.work.seen = 0; a.work.cycle = -1e9; while (S.tick % secondsToTicks(1)) S.tick++; S._workTick(); S.tick++; } };
`);

test('the four workshops can be planned as building projects, with their goods as items', () => {
  const out = run(`({ types: Projects.types(), items: ['flour', 'bread', 'apple_pie', 'apple_cider'].map(i => !!ItemDefs[i]), flour: Mood.goodsOf('flour'), bread: Mood.goodsOf('bread'), job: !!WorkJobs.craft })`);
  for (const t of ['sawmill', 'bakery', 'cider_mill', 'workshop']) assert(out.types.includes(t), t);
  assert(out.items.every(Boolean)); assert.strictEqual(out.flour.length, 0, 'flour is not food'); assert.strictEqual(JSON.stringify(out.bread), '["food"]');
  assert(out.job, 'the Artisan job');
});

test('a Sawmill with an Artisan turns logs into planks by itself (its everyday job), out of sight too', () => {
  const out = run(`(() => {
    globalThis.SAW = build('sawmill');
    const sup = piles(); sup.take('plank', sup.count('plank')); sup.put('log', 10); const logs0 = sup.count('log');
    const a = pony('craft'); globalThis.ART = a;
    const t = info(), shop = t.shops.find(s => s.type === 'sawmill');
    const before = piles().count('plank');
    work(a, 4);
    return { shop: !!shop, now: shop && shop.now, before, after: piles().count('plank'), logs: logs0 - piles().count('log'), artisans: info().artisans };
  })()`);
  assert(out.shop, 'the town lists its Sawmill'); assert(/planks/i.test(out.now), out.now);
  assert(out.after >= out.before + 6, 'planks made: ' + out.before + ' -> ' + out.after);
  assert(out.logs >= 2, 'logs used: ' + out.logs);
  assert.strictEqual(out.artisans, 1);
});

test('a queued job goes first, counts up, and is struck off; things no stockpile holds go on the shelf', () => {
  const out = run(`(() => {
    piles().put('plank', 30);
    S._townCraft(A, { town: 'meadows', op: 'add', at: SAW, recipe: 'fence', n: 6 });
    const q = MB.crafts[0];
    work(ART, 6);
    const shelf = Object.assign({}, MB.shelf);
    while (S.tick % secondsToTicks(5)) S.tick++; S._orderTick();
    P.x = MB.x; P.y = MB.y;
    S._townShelf(A, { town: 'meadows', item: 'wood_fence', count: 2 });
    return { done: q.done, shelf, left: (MB.crafts || []).length, inv: S.inventories[A].count('wood_fence'), after: (MB.shelf || {}).wood_fence || 0 };
  })()`);
  assert.strictEqual(out.done, 6);
  assert(out.shelf.wood_fence >= 6, 'fences on the shelf: ' + JSON.stringify(out.shelf));
  assert.strictEqual(out.left, 0, 'struck off');
  assert.strictEqual(out.inv, 2); assert.strictEqual(out.after, out.shelf.wood_fence - 2);
});

test('the Bakery mills flour first when a bread order has none, and keep orders stop when met', () => {
  const out = run(`(() => {
    MB.crafts = [];
    const sup = piles(); sup.put('wheat', 8);
    const bake = build('bakery');
    S._townCraft(A, { town: 'meadows', op: 'add', at: bake, recipe: 'bread', n: 4, keep: true });
    const town = MB, shop = Workshops.of(S.map, town).find(s => s.key === bake);
    const first = S._craftNext(town, shop);
    const ids = S.animals.animals; const b = pony('craft');
    for (let i = 0; i < 14; i++) { work(b, 1); work(ART, 1); }
    const bread = piles().count('bread'), next = S._craftNext(town, shop);
    return { first: first.r && first.r.name, bread, next: typeof next === 'string' ? next : next.r.name };
  })()`);
  assert.strictEqual(out.first, 'Flour', 'flour first');
  assert(out.bread >= 4, 'bread baked: ' + out.bread);
  assert(/done|Plenty|Needs/.test(out.next), 'kept: ' + out.next);
});

test('queues and the shelf are saved with the town', () => {
  const out = run(`(() => {
    S._townCraft(A, { town: 'meadows', op: 'add', at: SAW, recipe: 'planks', n: 40, keep: true });
    MB.shelf = { wood_fence: 3, nonsense: 4 };
    return Towns.sanitize('meadows', MB);
  })()`);
  assert.strictEqual(out.crafts.length, 2); assert(out.crafts.some(q => q.keep && q.recipe === 'planks'));
  assert.strictEqual(JSON.stringify(out.shelf), JSON.stringify({ wood_fence: 3 }));
});

console.log(passed + ' passed');
