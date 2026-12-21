'use strict';
/* TOOLS - trade routes between towns, and towns planning their own cottages (townTrade.js):  node tools/test-routes.js */
const assert = require('assert');
const { run } = require('./headless')();
let passed = 0;
const test = (name, fn) => { try { fn(); passed++; console.log('  ok   ' + name); } catch (e) { console.error('  FAIL ' + name + '\n       ' + (e.stack || e).split('\n').slice(0, 5).join('\n       ')); process.exitCode = 1; } };

run(`globalThis.S = new GameServer(616); globalThis.A = S.addPlayer(); globalThis.P = S.players[A];
  GameSettings.setClock(S.tick, 10);
  globalThis.T = S._ensureTowns(); globalThis.MB = T.meadows;
  globalThis.AK = Object.values(T).find(t => t.id !== 'meadows');
  P.x = MB.x; P.y = MB.y;
  globalThis.info = () => { S.townsDirty = true; S._townTick(); return S.map.townInfo; };
  globalThis.pony = (town, job) => { const a = S.animals.release('pony_earth', town.x + 1, town.y + 1, A, undefined, { level: 1 }); a.leashed = false; a.main = false; S._townJoin(A, { animal: a.id, town: town.id, house: '', quiet: true }); if (job) S._ponyJob(A, { animal: a.id, job }); return a; };
  globalThis.far = () => { P.x = MB.x + 500; P.y = MB.y + 500; };
`);

test('there are two towns to trade between', () => {
  assert(run('!!AK'), 'the Apple Kingdom is a town: ' + run('Object.keys(T)'));
});

test('a route needs a Hamlet; it is saved with the town', () => {
  const out = run(`(() => {
    S._townRoute(A, { town: 'meadows', op: 'add', to: AK.id, goods: 'wood', count: 10 });
    const before = (MB.routes || []).length;
    for (let i = 0; i < 5; i++) pony(MB); info();
    S._townRoute(A, { town: 'meadows', op: 'add', to: AK.id, goods: 'wood', count: 500 });
    S._townRoute(A, { town: 'meadows', op: 'add', to: 'meadows', goods: 'wood', count: 5 });
    return { before, routes: MB.routes, saved: Towns.sanitize('meadows', MB).routes, tier: info().meadows.tier };
  })()`);
  assert.strictEqual(out.before, 0, 'a Camp cannot send goods');
  assert(out.tier >= 1, 'a Hamlet now');
  assert.strictEqual(out.routes.length, 1, 'not to itself'); assert.strictEqual(out.routes[0].count, 60, 'capped');
  assert.strictEqual(JSON.stringify(out.saved), JSON.stringify(out.routes));
});

test('in the morning a pony takes the goods, keeps what a Keep order wants, and delivers them out of sight', () => {
  const out = run(`(() => {
    far();
    MB.routes[0].count = 15; MB.orders = [{ id: 'o1', kind: 'keep', goods: 'wood', count: 5, done: 0, on: true }];
    const wk = Stockpiles.keysNear(S.map, MB.x, MB.y, MB.r).find(k => Stockpiles.resourceAt(S.map, k) === 'wood');
    S.map.stockpiles[wk].items = { log: 12 };
    const akStock = () => S._townStock(AK, 'wood');
    const before = akStock();
    S._tradeSetOut();
    const hauler = Object.values(S.animals.animals).find(a => a.trade);
    const took = hauler && hauler.trade.n, left = S._townStock(MB, 'wood'), road = info().meadows.road.length;
    S.tick = hauler.trade.eta + 1; while (S.tick % secondsToTicks(1)) S.tick++; S._tradeTick();
    const mid = hauler.trade && hauler.trade.phase, after = akStock();
    S.tick = (hauler.trade ? hauler.trade.eta : S.tick) + secondsToTicks(2); while (S.tick % secondsToTicks(1)) S.tick++; S._tradeTick();
    return { took, left, road, mid, gained: after - before, home: !hauler.trade, notes: S._townLog(AK.id).notes };
  })()`);
  assert.strictEqual(out.took, 7, 'it leaves the 5 kept back: took ' + out.took);
  assert.strictEqual(out.left, 5);
  assert.strictEqual(out.road, 1, 'the Town window shows it on the road');
  assert.strictEqual(out.mid, 'back'); assert.strictEqual(out.gained, 7, 'delivered');
  assert(out.home, 'and home again');
  assert(out.notes.some(n => /brought 7 wood/.test(n)), out.notes.join(' | '));
});

test('a town with ponies camping and a Builder plans a Pony Cottage by itself, once', () => {
  const out = run(`(() => {
    for (const k of Object.keys(S.map.projects || {})) delete S.map.projects[k];
    const i = info().meadows, camping = i.residents - i.beds;
    const noBuilder = S._townGrow(MB);
    pony(MB, 'build'); info();
    const ok = S._townGrow(MB), again = S._townGrow(MB);
    const proj = Object.values(S.map.projects).filter(p => p.type === 'pony_cottage');
    const p = proj[0], d = p && Math.hypot(p.tx - MB.x, p.ty - MB.y);
    MB.grow = false; for (const k of Object.keys(S.map.projects)) delete S.map.projects[k];
    const off = S._townGrow(MB); MB.grow = undefined;
    return { camping, noBuilder, ok, again, n: proj.length, d, r: MB.r, growing: info().meadows.growing, off };
  })()`);
  assert(out.camping > 0, 'some ponies camp');
  assert.strictEqual(out.noBuilder, false, 'not without a Builder');
  assert.strictEqual(out.ok, true); assert.strictEqual(out.again, false, 'one at a time'); assert.strictEqual(out.n, 1);
  assert(out.d < out.r, 'inside the town');
  assert.strictEqual(out.off, false, 'switched off');
});

console.log(passed + ' passed');
