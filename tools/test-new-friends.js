'use strict';
/* TOOLS - new characters (milestone 2):  node tools/test-new-friends.js
 * Starlight Glimmer, Zecora, Trixie, Derpy, Cheerilee, Sweetie Belle and Scootaloo are legends and villagers; Meadowbrook's live in the village,
 * the Crusaders by Apple Bloom in the Apple Kingdom; Zecora is drawn with stripes; Trixie stands by the Travelling Merchant's wagon while it is in
 * town and goes home after; Starlight's school helps Meadowbrook's blank flanks find their marks sooner. */
const assert = require('assert');
const { run } = require('./headless')();
let passed = 0;
const test = (name, fn) => { try { fn(); passed++; console.log('  ok   ' + name); } catch (e) { console.error('  FAIL ' + name + '\n       ' + (e.stack || e).split('\n').slice(0, 5).join('\n       ')); process.exitCode = 1; } };
const NEW = ['starlight_glimmer', 'zecora', 'trixie', 'derpy', 'cheerilee', 'sweetie_belle', 'scootaloo'];

run(`globalThis.S = new GameServer(777); globalThis.A = S.addPlayer(); globalThis.P = S.players[A];
  GameSettings.setClock(S.tick, 10); S.step();`);

test('each is a legend and a villager who talks and has tastes', () => {
  const out = run(`JSON.stringify(${JSON.stringify(NEW)}.map(id => { const d = Npcs.get(id); return [!!AnimalDefs['pony_' + id], !!d, d && d.pony === id, d && d.talk.length >= 3, d && Object.keys(d.tastes).length === 3]; }))`);
  for (const row of JSON.parse(out)) assert.deepStrictEqual(row, [true, true, true, true, true]);
});

test('Meadowbrook friends live in the village, the Crusaders by Apple Bloom, Zecora at the edge of the wilds', () => {
  const out = JSON.parse(run(`(() => { const n = id => S.npcs.npcs['n_' + id], A = Village.area, inV = v => v.x >= A.x0 && v.x <= A.x1 && v.y >= A.y0 && v.y <= A.y1, ab = n('apple_bloom'), L = S.map.terrain.apple;
    return JSON.stringify({ village: ['starlight_glimmer', 'trixie', 'derpy', 'cheerilee'].map(id => inV(n(id))), zecora: [n('zecora').x, n('zecora').y], crusaders: ['sweetie_belle', 'scootaloo'].map(id => Math.hypot(n(id).x - ab.x, n(id).y - ab.y) < 4 && L.inside(Math.floor(n(id).x), Math.floor(n(id).y))) }); })()`));
  assert.deepStrictEqual(out.village, [true, true, true, true]);
  assert.deepStrictEqual(out.crusaders, [true, true]);
  assert(out.zecora[0] < 0 && out.zecora[1] > 40, 'Zecora at the south-west edge: ' + out.zecora);
});

test('Zecora has stripes; nobody else does', () => {
  const src = require('fs').readFileSync(require('path').join(__dirname, '../public/js/client/render/pixelPony.js'), 'utf8');
  const m = src.match(/const MLP_STRIPES = (\{[^}]*\})/);
  assert(m, 'MLP_STRIPES'); assert.deepStrictEqual(Object.keys(eval('(' + m[1] + ')')), ['zecora']);
  assert(/spec\.stripes/.test(require('fs').readFileSync(require('path').join(__dirname, '../public/js/client/render/mlpPony.js'), 'utf8')));
});

test('Trixie travels with the Travelling Merchant\'s wagon and goes home after', () => {
  const out = JSON.parse(run(`(() => {
    const n = S.npcs.npcs.n_trixie, home = { x: n.home.x, y: n.home.y }, from = S.pendingEvents.length;
    const town = S._wagonTowns()[0], P0 = { town, items: ['lasso_rare'], end: 1e12 };
    S._wagonArrive(P0); const w = S.wagon, at = { x: n.x, y: n.y }, said = S.pendingEvents.slice(from).filter(e => e.type === 'notice').map(e => e.text);
    S._wagonLeave();
    return JSON.stringify({ near: Math.hypot(at.x - w.x, at.y - w.y), back: Math.hypot(n.home.x - home.x, n.home.y - home.y), said });
  })()`));
  assert(out.near < 3, 'beside the wagon: ' + out.near); assert(out.back < 0.01, 'home again');
  assert(out.said.some(t => /Trixie/.test(t) && /Travelling Merchant/.test(t)), out.said.join(' | '));
});

test('Starlight\'s school: a Meadowbrook blank flank finds its mark sooner', () => {
  const out = JSON.parse(run(`(() => {
    const MB = S._ensureTowns().meadows, a = S.animals.release('pony_earth', MB.x + 1, MB.y + 1, A, undefined, { level: 1 }); a.leashed = false; a.main = false;
    S._townJoin(A, { animal: a.id, town: 'meadows', house: '', quiet: true }); S._ponyJob(A, { animal: a.id, job: 'wood' }); a.mk = 'blank';
    S._rand = () => MARKS.chance * 1.2;                                     // (a roll that only the school's better chance can win)
    for (let i = 0; i < Math.ceil(MARKS.hours / MARKS.school); i++) S._markHour(a);
    return JSON.stringify({ mk: a.mk });
  })()`));
  assert.notStrictEqual(out.mk, 'blank');
});

console.log(`\n${passed} passed`);
