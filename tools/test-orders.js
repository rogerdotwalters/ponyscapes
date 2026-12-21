'use strict';
/* TOOLS - town standing orders and tasks, the midday meal, happiness and work speed, the morning report (townOrders.js):  node tools/test-orders.js */
const assert = require('assert');
const { run } = require('./headless')();
let passed = 0;
const test = (name, fn) => { try { fn(); passed++; console.log('  ok   ' + name); } catch (e) { console.error('  FAIL ' + name + '\n       ' + (e.stack || e).split('\n').slice(0, 5).join('\n       ')); process.exitCode = 1; } };

run(`globalThis.S = new GameServer(515); globalThis.A = S.addPlayer(); globalThis.P = S.players[A];
  GameSettings.setClock(S.tick, 10);
  globalThis.MB = S._ensureTowns().meadows;
  P.x = MB.x; P.y = MB.y;
  globalThis.info = id => { S.townsDirty = true; S._townTick(); return S.map.townInfo[id]; };
  globalThis.pony = () => { const a = S.animals.release('pony_earth', MB.x + 1, MB.y + 1, A, undefined, { level: 1 }); a.leashed = false; a.main = false; S._townJoin(A, { animal: a.id, town: 'meadows', house: '', quiet: true }); return a; };
  globalThis.granary = () => Stockpiles.keysNear(S.map, MB.x, MB.y, MB.r).find(k => Stockpiles.resourceAt(S.map, k) === 'produce');
  globalThis.evs = (from, type) => S.pendingEvents.slice(from).filter(e => e.type === type);
`);

test('orders: add, toggle, remove, at most ' + 8 + ', and they are saved with the town', () => {
  const out = run(`(() => {
    S._townOrder(A, { town: 'meadows', op: 'add', kind: 'keep', goods: 'food', count: 20 });
    S._townOrder(A, { town: 'meadows', op: 'add', kind: 'deliver', goods: 'wood', count: 5000 });
    S._townOrder(A, { town: 'meadows', op: 'add', kind: 'keep', goods: 'gold', count: 5 });
    const list = MB.orders.map(o => Object.assign({}, o));
    S._townOrder(A, { town: 'meadows', op: 'toggle', id: list[1].id });
    const off = MB.orders[1].on;
    const saved = Towns.sanitize('meadows', MB).orders;
    for (let i = 0; i < 10; i++) S._townOrder(A, { town: 'meadows', op: 'add', kind: 'keep', goods: 'stone', count: 3 });
    const many = MB.orders.length;
    MB.orders = MB.orders.slice(0, 2);
    S._townOrder(A, { town: 'meadows', op: 'remove', id: list[1].id });
    return { list, off, saved, many, left: MB.orders.length };
  })()`);
  assert.strictEqual(out.list.length, 2, 'an unknown kind of goods is refused');
  assert.strictEqual(out.list[1].count, 999, 'counts are capped');
  assert.strictEqual(out.off, false);
  assert.strictEqual(out.saved.length, 2); assert.strictEqual(out.saved[1].on, false, 'saved, paused');
  assert.strictEqual(out.many, 8); assert.strictEqual(out.left, 1);
});

test('an open order gets idle ponies volunteering as Helpers, its job first; they go back once it is met', () => {
  const out = run(`(() => {
    MB.orders = []; S._townOrder(A, { town: 'meadows', op: 'add', kind: 'keep', goods: 'stone', count: 500 });
    const a = pony(), b = pony(), c = pony();
    S._orderVolunteers(MB);
    const vols = [a, b, c].filter(p => p.work && p.work.volunteer).length;
    const order = S._helperOrder(S._workSite(a));
    const saved = S._exportPets ? null : null;
    MB.orders[0].count = 1; Object.assign(S.map.stockpiles[Stockpiles.keysNear(S.map, MB.x, MB.y, MB.r).find(k => Stockpiles.resourceAt(S.map, k) === 'stone') || granary()].items, { stone: 5 });
    S._orderVolunteers(MB);
    const after = [a, b, c].filter(p => p.work).length;
    for (const p of [a, b, c]) delete S.animals.animals[p.id];
    return { vols, order: order.slice(0, 2), after };
  })()`);
  assert.strictEqual(out.vols, 2, 'two volunteers for one order');
  assert.strictEqual(out.order[0], 'rocks', 'helpers go for what the order wants first: ' + out.order);
  assert.strictEqual(out.after, 0, 'released once it is met');
});

test('a deliver task counts what workers bring in, and is struck off when done', () => {
  const out = run(`(() => {
    MB.orders = []; S._townOrder(A, { town: 'meadows', op: 'add', kind: 'deliver', goods: 'food', count: 6 });
    const a = pony(), from = S.pendingEvents.length;
    S._townDelivered(a, 'raspberry', 4); const mid = MB.orders[0].done;
    S._townDelivered(a, 'apple', 3);
    const done = MB.orders[0].done, said = evs(from, 'notice').map(e => e.text);
    const made = Object.assign({}, S._townLog('meadows').made);
    while (S.tick % secondsToTicks(5)) S.tick++;
    S._orderTick();
    delete S.animals.animals[a.id];
    return { mid, done, said, left: MB.orders.length, made };
  })()`);
  assert.strictEqual(out.mid, 4); assert.strictEqual(out.done, 6);
  assert(out.said.some(t => /Task done/.test(t)), out.said.join(' | '));
  assert.strictEqual(out.left, 0, 'struck off');
  assert.strictEqual(out.made.food, 7); assert.strictEqual(out.made.apples, 3, 'an apple is food too');
});

test('lunch: each resident eats one food from the Granary; missing it hurts happiness', () => {
  const out = run(`(() => {
    MB.orders = [];
    const ps = [pony(), pony()], k = granary(), items = S.map.stockpiles[k].items;
    for (const i of Object.keys(items)) if (!ItemDefs[i].seed) delete items[i];
    items.carrot = 1;
    S._townMeals();
    const meal = Object.assign({}, S.townMeals.meadows), sad = info('meadows').happy, left = items.carrot || 0;
    items.carrot = 10; S._townMeals();
    const glad = info('meadows').happy;
    for (const p of ps) delete S.animals.animals[p.id];
    return { meal, sad, glad, left };
  })()`);
  assert.strictEqual(out.meal.ate, 1); assert(out.meal.missed >= 1);
  assert.strictEqual(out.left, 0, 'the food was eaten');
  assert(out.glad > out.sad, 'fed ponies are happier: ' + out.sad + ' -> ' + out.glad);
});

test('happier towns work faster', () => {
  const out = run(`[Mood.speed(0), Mood.speed(50), Mood.speed(100)]`);
  assert(out[0] < 1 && out[2] > 1 && out[1] > out[0] && out[2] > out[1], out.join(' '));
  const pace = run(`(() => { const a = pony(); S.map.townInfo.meadows.happy = 100; const fast = S._workPace(a); S.map.townInfo.meadows.happy = 0; const slow = S._workPace(a); delete S.animals.animals[a.id]; return { fast, slow }; })()`);
  assert(pace.fast < pace.slow, JSON.stringify(pace));
});

test('the morning report tells every player what each town did yesterday', () => {
  const out = run(`(() => {
    S._townNote('meadows', 'Pony Cottage built');
    S._townLog('meadows').arrived.push('Clover');
    S._townLog('meadows').made.wood = 12;
    const from = S.pendingEvents.length;
    S._morningReport(3);
    const e = evs(from, 'morningReport')[0];
    return { e, summary: info('meadows').report, cleared: Object.keys(S.townLogs).length };
  })()`);
  assert(out.e && out.e.to === run('A'), 'sent to the player');
  const r = out.e.towns.find(t => t.town === 'meadows');
  assert(r && r.made.wood === 12 && r.arrived[0] === 'Clover' && r.notes.includes('Pony Cottage built'), JSON.stringify(r));
  assert(out.summary && out.summary.made.wood === 12, 'the Town window keeps yesterday');
  assert.strictEqual(out.cleared, 0, 'a new day starts');
});

test('volunteer helpers are not saved as a job', () => {
  const out = run(`(() => {
    MB.orders = []; S._townOrder(A, { town: 'meadows', op: 'add', kind: 'keep', goods: 'wood', count: 900 });
    const a = pony(); S._orderVolunteers(MB);
    const vol = !!(a.work && a.work.volunteer);
    S.playerKeys[A] = 'testkey0001'; const data = JSON.stringify(S._exportOwnedPets().filter(p => p.x === a.x && p.y === a.y));
    delete S.animals.animals[a.id];
    return { vol, saved: /Helping with an order/.test(data) || new RegExp('"job":"helper"').test(data) };
  })()`);
  assert(out.vol);
  assert.strictEqual(out.saved, false);
});

console.log(passed + ' passed');
