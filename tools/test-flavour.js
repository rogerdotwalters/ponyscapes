'use strict';
/* TOOLS - cutie marks earned at work, best friends, the weather team (ponyFlavour.js):  node tools/test-flavour.js */
const assert = require('assert');
const { run } = require('./headless')();
let passed = 0;
const test = (name, fn) => { try { fn(); passed++; console.log('  ok   ' + name); } catch (e) { console.error('  FAIL ' + name + '\n       ' + (e.stack || e).split('\n').slice(0, 5).join('\n       ')); process.exitCode = 1; } };

run(`globalThis.S = new GameServer(919); globalThis.A = S.addPlayer(); globalThis.P = S.players[A];
  GameSettings.setClock(S.tick, 10);
  globalThis.MB = S._ensureTowns().meadows; P.x = MB.x; P.y = MB.y;
  globalThis.pony = (job, type) => { const a = S.animals.release(type || 'pony_earth', MB.x + 1, MB.y + 1, A, undefined, { level: 1 }); a.leashed = false; a.main = false; S._townJoin(A, { animal: a.id, town: 'meadows', house: '', quiet: true }); if (job) S._ponyJob(A, { animal: a.id, job }); return a; };
  globalThis.hours = n => { for (let i = 0; i < n; i++) { S.flavourHour = (S.flavourHour || 0) - 1; S._flavourTick(); } };
  S.flavourHour = 1;
`);

test('a blank flank working finds its cutie mark after enough hours, and then works faster', () => {
  const out = run(`(() => {
    const a = pony('wood'); a.mk = 'blank';
    const slow = S._workPace(a);
    S._rand = () => 0.99; hours(MARKS.hours + 3); const still = a.mk;
    S._rand = () => 0; const from = S.pendingEvents.length; hours(1);
    const ev = S.pendingEvents.slice(from), fast = S._workPace(a);
    const st = (() => { P.x = a.x; P.y = a.y; return S.animals.states([P])[a.id]; })();
    return { still, mk: a.mk, slow, fast, sparkle: ev.some(e => e.type === 'cutieMark'), said: ev.filter(e => e.type === 'notice').map(e => e.text), st: st && st.mk, saved: SaveData._mark(a.mk) };
  })()`);
  assert.strictEqual(out.still, 'blank', 'no luck yet');
  assert(['saw', 'leaf'].includes(out.mk), 'woodcutter mark: ' + out.mk);
  assert(out.sparkle); assert(out.said.some(t => /cutie mark/.test(t)), out.said.join(' | '));
  assert(out.fast < out.slow, 'faster: ' + out.slow + ' -> ' + out.fast);
  assert.strictEqual(out.st, out.mk, 'the client sees the mark'); assert.strictEqual(out.saved, out.mk, 'and it is saved');
});

test('newcomers are sometimes blank flanks', () => {
  const out = run(`(() => { const r = Math.random; let n = 0; Math.random = () => 0.01; const a = S._arrive('meadows', 70); Math.random = r; return a.mk; })()`);
  assert.strictEqual(out, 'blank');
});

test('two ponies working the same job become best friends and work faster together', () => {
  const out = run(`(() => {
    const a = pony('gather'), b = pony('gather'), c = pony('wood');
    a.mk = b.mk = 'heart';
    const before = S._workPace(a), from = S.pendingEvents.length;
    hours(FRIENDS.best);
    const after = S._workPace(a);
    S._ponyJob(A, { animal: b.id, job: 'wood' }); const apart = S._workPace(a);
    return { ab: a.pals[b.id], ac: (a.pals || {})[c.id] || 0, before, after, apart, said: S.pendingEvents.slice(from).filter(e => e.type === 'notice').map(e => e.text), best: S._bestFriends(a) };
  })()`);
  assert.strictEqual(out.ab, run('FRIENDS.best')); assert.strictEqual(out.ac, 0, 'not with a pony at another job');
  assert(out.after < out.before && out.apart > out.after, JSON.stringify(out));
  assert(out.said.some(t => /best friends/.test(t)));
  assert.strictEqual(out.best.length, 1);
});

test('only a pegasus can be a Weather Pony; it waters a whole field', () => {
  const out = run(`(() => {
    const e = pony('weather'); const earth = !!e.work;
    const p = pony('weather', 'pony_pegasus');
    let key = null; for (let d = 2; d < 12 && !key; d++) { const tx = Math.floor(MB.x) + d, ty = Math.floor(MB.y) + d; if (Farming.till && Farming.till(S.map, tx, ty)) key = 'f' + tx + ',' + ty; }
    if (!key) { const tx = Math.floor(MB.x) + 3, ty = Math.floor(MB.y) + 3; key = 'f' + tx + ',' + ty; S.map.farm = S.map.farm || {}; S.map.farm[key] = { cells: Array.from({ length: 9 }, () => ({ c: 'carrot', d: 0, w: -1, v: 1 })), idle: 0 }; }
    else for (const c of S.map.farm[key].cells) { c.c = 'carrot'; c.w = -1; }
    const t = S._workFindAs(p, 'weather', S._workSite(p));
    for (let i = 0; i < 3; i++) S._workDo(p, t, false);
    const today = S._today();
    return { earth, pegasus: p.work && p.work.job, t: t.kind, watered: S.map.farm[key].cells.every(c => c.w === today) };
  })()`);
  assert.strictEqual(out.earth, false, 'an earth pony cannot'); assert.strictEqual(out.pegasus, 'weather');
  assert.strictEqual(out.t, 'rain'); assert(out.watered, 'every plot watered');
});

test('the Travelling Merchant sets up a wagon in a town once a week, sells rare things, and leaves', () => {
  const out = run(`(() => {
    const day = Seasons.at(S.tick).day, week = Math.floor(day / WAGON.week);
    const plan = Wagon.plan(S.map.seed | 0, week + 1, S._wagonTowns()), plan2 = Wagon.plan(S.map.seed | 0, week + 1, S._wagonTowns());
    S.wagonPlan = Object.assign({}, plan, { week, start: 0, end: 1e9 });
    while (S.tick % secondsToTicks(1)) S.tick++;
    const from = S.pendingEvents.length; S._wagonTick();
    const w = S.wagon, built = w && (S.map.built[tileKey(w.tx, w.ty)] || {}).c;
    S.townsDirty = true; S._townTick();
    const info = S.map.townInfo[w.town];
    P.x = w.x + 1.2; P.y = w.y;
    const near = Shops.counterNear(S.map, P), inter = findShopInteraction(S.map, P);
    const evFrom = S.pendingEvents.length; InteractionHandlers.shop(S, A, P, inter);
    const shop = S.pendingEvents.slice(evFrom).find(e => e.type === 'shop');
    const demolish = BuildSystem.findDemolishable(S.map, P, 3, true);
    S.wagonPlan.end = 0; S._wagonTick();
    return { same: JSON.stringify(plan) === JSON.stringify(plan2), items: plan.items, said: S.pendingEvents.slice(from, from + 3).filter(e => e.type === 'notice').map(e => e.text), built, info: !!info.wagon, near: !!near, label: inter && inter.label, shop: shop && shop.items, name: shop && shop.name, demolish: demolish && demolish.type, gone: !S.wagon && !S.map.built[tileKey(w.tx, w.ty)] };
  })()`);
  assert(out.same, 'the same week plans the same visit');
  assert.strictEqual(out.items.length, 6);
  assert(out.said.some(t => /Travelling Merchant/.test(t)), out.said.join(' | '));
  assert.strictEqual(out.built, 'merchant_wagon'); assert(out.info, 'the town shows it');
  assert(out.near); assert.strictEqual(out.label, 'Wagon');
  assert.strictEqual(JSON.stringify(out.shop), JSON.stringify(out.items)); assert(/Merchant/.test(out.name));
  assert.notStrictEqual(out.demolish, 'merchant_wagon', 'players cannot take it down');
  assert(out.gone, 'it packs up and leaves');
});

console.log(passed + ' passed');
