'use strict';
/* TOOLS - main characters come to find you (shared/visitors.js):  node tools/test-visitors.js
 * a town's needs come first (an empty Granary, no apples, a building short of supplies), each with its own help quest that really fixes the town;
 * only one visitor at a time (Spike too), never on top of another pony; with nothing needed a fun visitor comes; left alone they go home. */
const assert = require('assert');
const { run } = require('./headless')();
let passed = 0;
const test = (name, fn) => { try { fn(); passed++; console.log('  ok   ' + name); } catch (e) { console.error('  FAIL ' + name + '\n       ' + (e.stack || e).split('\n').slice(0, 8).join('\n       ')); process.exitCode = 1; } };

run(`globalThis.S = new GameServer(5); globalThis.A = S.addPlayer(); globalThis.P = S.players[A];
  GameSettings.setClock(S.tick, 10 * 24 + 10);
  S.visits = { t: 1e9, cur: null, asked: {} };                                   // (no visits on their own: the tests call them)
  globalThis.T = S._ensureTowns().meadows;
  globalThis.piles = () => Stockpiles.keysNear(S.map, T.x, T.y, T.r).filter(k => Stockpiles.resourceAt(S.map, k) === 'produce');
  if (!piles().length) { for (let d = 3; d < 20 && !piles().length; d++) { const tx = Math.floor(T.x) + d, ty = Math.floor(T.y) + 2; if (BuildSystem.canPlace ? BuildSystem.canPlace(S.map, tx, ty, 'stockpile_food') : true) { BuildSystem.place(S.map, tx, ty, 'stockpile_food', 'c'); Stockpiles.ensure(S.map, tx, ty); } } }
  globalThis.setFood = items => { for (const k of piles()) S.map.stockpiles[k].items = {}; Object.assign(S.map.stockpiles[piles()[0]].items, items); };
  globalThis.stand = () => { P.x = T.x + 2.5; P.y = T.y + 4.5; const l = findLanding(S.map, P.x, P.y, 0.3); P.x = l.x; P.y = l.y; };
  globalThis.food = () => piles().reduce((n, k) => n + Object.entries(S.map.stockpiles[k].items).filter(([i]) => TownNeeds.edible(i)).reduce((m, [, c]) => m + c, 0), 0);
  globalThis.apples = () => piles().reduce((n, k) => n + (S.map.stockpiles[k].items.apple || 0), 0);
  globalThis.clearProjects = () => { S.map.projects = {}; };
  /* a player who keeps up: walks after the leader and into the things to find */
  globalThis.play = maxSecs => {
    for (let i = 0; i < maxSecs * 20; i++) {
      const st = S.adventures.stateFor(); if (!st.on) return i / 20;
      let tx = null, ty = null; const lead = S.npcs.npcs[st.lead];
      if (st.step && st.step.do === 'find' && !st.pause) { const o = st.objs.filter(o => !o.done).sort((a, b) => Math.hypot(a.x - P.x, a.y - P.y) - Math.hypot(b.x - P.x, b.y - P.y))[0]; if (o) { tx = o.x; ty = o.y; } }
      if (tx === null) { tx = lead.x - 1.5; ty = lead.y; }
      const d = Math.hypot(tx - P.x, ty - P.y), v = 3.4 / 20; if (d > 0.05) { P.x += (tx - P.x) / d * Math.min(v, d); P.y += (ty - P.y) / d * Math.min(v, d); }
      S.step();
    }
    return null;
  };
  /* someone came: walk up to them and start their quest, play it through */
  globalThis.doVisit = () => {
    const V = S.visits.cur, n = S.npcs.npcs[V.id];
    for (let i = 0; i < 20 * 8; i++) S.step();
    P.x = n.x + 1; P.y = n.y;
    const started = S.adventures.start(A, n.id), def = S.adventures.cur && S.adventures.cur.def;
    const secs = started ? play(900) : null;
    for (let i = 0; i < 20 * 3; i++) S.step();
    return { started, id: def && def.id, help: !!(def && def.help), secs, home: Math.hypot(n.home.x - V.home0.x, n.home.y - V.home0.y), visitGone: !S.visits.cur };
  };`);

test('an empty Granary comes first: a helper finds you, and the quest fills it', () => {
  const r = JSON.parse(run(`JSON.stringify((() => {
    clearProjects(); setFood({}); stand();
    const came = S._visitCome(A), V = S.visits.cur, st = S.adventures.stateFor().visit, spikeAway = !S._spikeHere();
    const before = food(), out = doVisit();
    return Object.assign(out, { came, who: V && V.id, star: st, spikeAway, before, after: food() });
  })())`));
  assert.strictEqual(r.came, 'need', JSON.stringify(r));
  assert.ok(r.star && r.star.help && /Granary/.test(r.star.help.title), 'the client sees the help quest: ' + JSON.stringify(r.star));
  assert.ok(r.spikeAway, 'Spike does not come at the same time');
  assert.ok(r.started && r.id === 'help_granary' && r.help, 'talking to them starts the help quest: ' + JSON.stringify(r));
  assert.ok(r.secs !== null, 'the quest finishes');
  assert.ok(r.after >= 12 && r.after > r.before, 'the Granary has food now: ' + r.before + ' -> ' + r.after);
  assert.ok(r.visitGone && r.home < 0.01, 'the visit is over and they have their own home back: ' + JSON.stringify(r));
});

test('no apples next: Applejack brings a hidden stash', () => {
  const r = JSON.parse(run(`JSON.stringify((() => {
    clearProjects(); setFood({ blueberry: 60 }); stand(); S.visits.asked = {};
    const came = S._visitCome(A), who = S.visits.cur && S.visits.cur.id, before = apples(), out = doVisit();
    return Object.assign(out, { came, who, before, after: apples() });
  })())`));
  assert.ok(r.came === 'need' && r.who === 'n_applejack', JSON.stringify(r));
  assert.ok(r.started && r.id === 'help_apples' && r.secs !== null, 'the apple quest runs: ' + JSON.stringify(r));
  assert.ok(r.after >= 10, 'apples in the Granary: ' + r.before + ' -> ' + r.after);
});

test('a building short of supplies: the quest gets everything to the site', () => {
  const r = JSON.parse(run(`JSON.stringify((() => {
    setFood({ blueberry: 60, apple: 30 }); stand(); S.visits.asked = {}; clearProjects();
    const type = Projects.types().find(t => Projects.needOf(t).plank) || Projects.types()[0], tx = Math.floor(T.x) - 6, ty = Math.floor(T.y) + 6, key = tileKey(tx, ty);
    S.map.projects[key] = Projects.create(type, tx, ty);
    const came = S._visitCome(A), q = S.visits.cur && S.visits.cur.quest, out = doVisit(), p = S.map.projects[key];
    return Object.assign(out, { came, qid: q && q.id, missing: p ? Object.keys(Projects.missing(p)).length : 0 });
  })())`));
  assert.ok(r.came === 'need' && r.qid === 'help_build', JSON.stringify(r));
  assert.ok(r.started && r.secs !== null, 'the building quest runs: ' + JSON.stringify(r));
  assert.strictEqual(r.missing, 0, 'the building has all its supplies');
});

test('one visitor at a time, never on top of another pony; with nothing needed a fun visitor comes, and left alone goes home', () => {
  const r = JSON.parse(run(`JSON.stringify((() => {
    clearProjects(); setFood({ blueberry: 60, apple: 30 }); stand(); S.visits.asked = {};
    for (const t of Object.values(S._ensureTowns())) for (const k of Stockpiles.keysNear(S.map, t.x, t.y, t.r).filter(k => Stockpiles.resourceAt(S.map, k) === 'produce')) Object.assign(S.map.stockpiles[k].items, { blueberry: 60, apple: 30 });
    const need = S._visitNeed(P);
    let came = '', tries = 0; while (!came && tries++ < 20) { came = S._visitCome(A); if (S.spike.visit) { S._spikeGone(); came = ''; } }
    const V = S.visits.cur, n = V && S.npcs.npcs[V.id];
    const second = S._visitCome(A), spike = S._spikeCome(A);
    for (let i = 0; i < 20 * 8; i++) S.step();
    const others = Object.values(S.npcs.npcs).filter(o => o !== n && !o.away && !o.grid && Math.hypot(o.x - n.x, o.y - n.y) < 1.0).map(o => o.id);
    const close = Math.hypot(n.x - P.x, n.y - P.y);
    V.stay = 0; for (let i = 0; i < 20 * 2; i++) S.step();
    return { need, came, who: V && V.id, help: V && !!V.quest, second, spike, others, close, gone: !S.visits.cur, adv: n.adv, home: Math.hypot(n.home.x - V.home0.x, n.home.y - V.home0.y) };
  })())`));
  assert.ok(!r.need, 'no town needs anything: ' + JSON.stringify(r.need));
  assert.ok(r.came === 'fun' && !r.help, 'a fun visitor came: ' + JSON.stringify(r));
  assert.ok(r.second === '' && r.spike === false, 'nobody else comes while they are here');
  assert.ok(r.close < 3.5, 'they walk up to you: ' + r.close);
  assert.deepStrictEqual(r.others, [], 'not standing on another pony');
  assert.ok(r.gone && r.home < 0.01, 'left alone they say bye and go home: ' + JSON.stringify(r));
});

console.log(`${passed} passed`);
