'use strict';
/* TOOLS - towns and homes in Node (no browser):  node tools/test-towns.js
 * the starting village is a town; a Friendship Banner founds a new one (not too close to another); cottages give beds; ponies move in, get a bed
 * or camp; town ponies sleep inside their homes at night (seen or not); the Family House waits for a Hamlet; towns and residents survive a save. */
const assert = require('assert');
const { run } = require('./headless')();
let passed = 0;
const test = (name, fn) => { try { fn(); passed++; console.log('  ok   ' + name); } catch (e) { console.error('  FAIL ' + name + '\n       ' + (e.stack || e).split('\n').slice(0, 5).join('\n       ')); process.exitCode = 1; } };

run(`globalThis.S = new GameServer(777); globalThis.A = S.addPlayer(); globalThis.P = S.players[A];
  GameSettings.setClock(S.tick, 10);
  globalThis.pony = (x, y) => { const a = S.animals.release('pony_earth', x, y, A, undefined, { level: 1 }); a.leashed = false; a.main = false; return a; };
  globalThis.steps = (n, keep) => { for (let i = 0; i < n; i++) { if (keep) { P.x = keep.x; P.y = keep.y; } S.step(); } };
  globalThis.spotNear = (x, y, type, from = 3) => { x = Math.floor(x); y = Math.floor(y);
    for (let r = from; r < 40; r++) for (let dx = -r; dx <= r; dx++) for (let dy = -r; dy <= r; dy++) if ((Math.abs(dx) === r || Math.abs(dy) === r) && BuildSystem.canPlace(S.map, x + dx, y + dy, 'c', [], null, type).ok && !Projects.overlaps(S.map, type, x + dx, y + dy)) return [x + dx, y + dy];
    return null; };
  globalThis.build = (type, at) => { BuildSystem.place(S.map, at[0], at[1], type, 'c'); S.builtRev++; S._townOnBuilt(type, at[0], at[1], A); S.step(); return String(tileKey(at[0], at[1])); };
  globalThis.info = id => { S.townsDirty = true; S._townTick(); return S.map.townInfo[id]; };
  globalThis.MB = S._ensureTowns().meadows;
`);

test('the starting village is the town of Meadowbrook', () => {
  const t = run(`(S.step(), info('meadows'))`);
  assert(t, 'a summary for it'); assert.strictEqual(t.name, 'Meadowbrook');
  assert.strictEqual(t.tierName, 'Camp'); assert.strictEqual(t.residents, 0);
});

test('a Pony Cottage in town is a home with two beds', () => {
  const out = run(`(() => { const at = spotNear(MB.x, MB.y, 'pony_cottage'); globalThis.COT = build('pony_cottage', at); const t = info('meadows'); return { homes: t.homes.length, beds: t.beds, home: Towns.home(S.map, COT) }; })()`);
  assert(out.homes >= 1); assert(out.beds >= 2); assert(out.home && out.home.beds === 2);
});

test('ponies move in: a chosen bed, any free bed, camping, and a full home says no', () => {
  const out = run(`(() => {
    const a = pony(MB.x, MB.y + 2), b = pony(MB.x + 1, MB.y + 2), c = pony(MB.x + 2, MB.y + 2);
    globalThis.PA = a; P.x = MB.x; P.y = MB.y + 4;
    S._townJoin(A, { animal: a.id, town: 'meadows', house: COT });
    S._townJoin(A, { animal: b.id, town: 'meadows', house: '' });
    S._townJoin(A, { animal: c.id, town: 'meadows', house: COT });                         // (the cottage is full now)
    const full = !c.town;
    S._townJoin(A, { animal: c.id, town: 'meadows', house: '-' });
    const t = info('meadows'), home = t.homes.find(h => h.key === COT);
    const pets = S.animals.petsOf(A, S.tick + 1); S._petsMemo = null;
    return { a: a.town, b: b.town, c: c.town, full, residents: t.residents, bedded: t.bedded, who: home.who.length, door: a.home, listed: (S.animals.petsOf(A, S.tick + 2).find(p => p.id === a.id) || {}).town, cid: c.id };
  })()`);
  assert.deepStrictEqual([out.a.id, out.a.house], ['meadows', run('COT')]);
  assert.strictEqual(out.b.house, run('COT'), 'the free bed in the cottage');
  assert(out.full, 'a full home turns a pony away');
  assert.strictEqual(out.c.house, '', 'the third camps');
  assert.strictEqual(out.residents, 3); assert.strictEqual(out.bedded, 2); assert.strictEqual(out.who, 2);
  assert(out.door, 'its home spot is the door');
  assert.strictEqual(out.listed, 'meadows', 'the pony list says where it lives');
  run(`S._townJoin(A, { animal: '${out.cid}', town: '' })`);
  assert.strictEqual(run(`S.animals.animals['${out.cid}'].town`), undefined, 'leaving town');
});

test('at night a town pony walks home and goes inside, out of sight; it comes out in the morning', () => {
  const out = run(`(() => {
    const a = PA, h = Towns.home(S.map, COT); P.x = h.doorX + 3; P.y = h.doorY + 3;
    GameSettings.setClock(S.tick, 22);
    for (let i = 0; i < 30 * 40 && !a.inside; i++) { P.x = h.doorX + 3; P.y = h.doorY + 3; S.step(); }
    const inside = a.inside, shown = a.id in S.animals.states([P]);
    GameSettings.setClock(S.tick, 9);
    steps(30 * 2, { x: h.doorX + 3, y: h.doorY + 3 });
    return { inside, shown, after: a.inside, near: Math.hypot(a.x - h.doorX, a.y - h.doorY) };
  })()`);
  assert.strictEqual(out.inside, run('COT'), 'it went in');
  assert(!out.shown, 'not drawn while inside');
  assert(!out.after, 'out again by day'); assert(out.near < 6);
});

test('town ponies nobody can see sleep at home too', () => {
  const out = run(`(() => {
    const a = PA, h = Towns.home(S.map, COT); P.x = h.doorX + 400; P.y = h.doorY; S.map.ensureAround(P.x, P.y, 2);
    GameSettings.setClock(S.tick, 23); steps(30 * 8, { x: P.x, y: P.y });
    const night = a.inside;
    GameSettings.setClock(S.tick, 10); steps(30 * 8, { x: P.x, y: P.y });
    return { night, day: a.inside };
  })()`);
  assert.strictEqual(out.night, run('COT')); assert(!out.day);
});

test('a Friendship Banner founds a town, but not next to another one', () => {
  const out = run(`(() => {
    const before = Object.keys(S.map.towns).length, had = new Set(Object.keys(S.map.towns));
    const close = spotNear(MB.x, MB.y, 'friendship_banner'); build('friendship_banner', close);
    const mid = Object.keys(S.map.towns).length;
    let far = null; for (let d = 60; d < 200 && !far; d += 10) { S.map.ensureAround(MB.x + d, MB.y, 2); far = spotNear(MB.x + d, MB.y, 'friendship_banner', 0); if (far && Math.hypot(far[0] - MB.x, far[1] - MB.y) < FOUND_GAP) far = null; }
    build('friendship_banner', far);
    const towns = Object.values(S.map.towns), nu = towns.find(t => !had.has(t.id));
    return { before, mid, after: towns.length, name: nu && nu.name, at: Towns.at(S.map, far[0] + 0.5, far[1] + 0.5).id === (nu && nu.id), summary: !!info(nu.id) };
  })()`);
  assert.strictEqual(out.mid, out.before, 'too close: no new town');
  assert.strictEqual(out.after, out.before + 1, 'far away: a new town');
  assert(out.name && out.name !== 'Meadowbrook'); assert(out.at); assert(out.summary);
});

test('the Family House needs a Hamlet', () => {
  const out = run(`(() => {
    const spot = spotNear(MB.x, MB.y, 'family_house'); P.x = spot[0] + 0.5; P.y = spot[1] + 4;
    const tier = info('meadows').tier;
    S._townBuild(A, { structure: 'family_house', tx: spot[0], ty: spot[1] });
    const early = !!(S.map.projects || {})[tileKey(spot[0], spot[1])];
    for (let i = 0; i < 4; i++) { const p = pony(MB.x, MB.y + 2); S._townJoin(A, { animal: p.id, town: 'meadows', house: '-' }); }
    const t = info('meadows');
    S._townBuild(A, { structure: 'family_house', tx: spot[0], ty: spot[1] });
    return { tier, early, later: t.tierName, ok: !!(S.map.projects || {})[tileKey(spot[0], spot[1])] };
  })()`);
  assert.strictEqual(out.tier, 0); assert(!out.early, 'refused for a Camp');
  assert.strictEqual(out.later, 'Hamlet'); assert(out.ok, 'planned once it is a Hamlet');
});

test('campers work slower than ponies with a bed', () => {
  assert(run('CAMP_SLOW') > 1);
});

test('towns and where ponies live survive a save', () => {
  const out = run(`(() => {
    S.playerKeys[A] = 'tester';
    const data = JSON.parse(JSON.stringify(SaveData.exportWorld(S))), clean = SaveData.sanitizeWorld ? SaveData.sanitizeWorld(data) : data;
    const pet = clean.pets.find(q => q.id === PA.id) || clean.pets.find(q => q.town);
    return { towns: Object.keys(clean.stockpiles.towns || {}).sort(), town: pet && pet.town };
  })()`);
  assert(out.towns.includes('meadows') && out.towns.length >= 2, out.towns.join(','));
  assert(out.town && out.town.id === 'meadows' && out.town.house === run('COT'), JSON.stringify(out.town));
});

console.log(`\n${passed} passed${process.exitCode ? ', some FAILED' : ''}`);
