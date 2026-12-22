'use strict';
/* TOOLS - pony jobs and building projects in Node (no browser):  node tools/test-work.js
 * a woodcutter fells trees and fills a wood stockpile; a gatherer picks; a farmer plants seeds from the Granary and harvests into it; a builder
 * carries a project's materials from the stockpiles and builds it; workers out of sight still work; jobs and projects survive a save. */
const assert = require('assert');
const { run } = require('./headless')();
let passed = 0;
const test = (name, fn) => { try { fn(); passed++; console.log('  ok   ' + name); } catch (e) { console.error('  FAIL ' + name + '\n       ' + (e.stack || e).split('\n').slice(0, 5).join('\n       ')); process.exitCode = 1; } };

run(`globalThis.S = new GameServer(777); globalThis.A = S.addPlayer(); globalThis.P = S.players[A];
  GameSettings.setClock(S.tick, 10);                                                            // (mid-morning: nobody is asleep)
  globalThis.near = (tx, ty, r) => { for (let d = 1; d < r; d++) for (let y = ty - d; y <= ty + d; y++) for (let x = tx - d; x <= tx + d; x++) { const pr = S.map.propAt(x, y); if (pr && pr.t === 'tree' && pr.alive && !pr.forage) return { x, y }; } return null; };
  globalThis.pony = (x, y) => { const a = S.animals.release('pony_earth', x, y, A, undefined, { level: 1 }); a.leashed = false; a.main = false; return a; };
  globalThis.steps = (n, keep) => { for (let i = 0; i < n; i++) { if (keep) { P.x = keep.x; P.y = keep.y; } S.step(); } };
  globalThis.pile = res => { const M = S._ensureTowns().meadows; return Stockpiles.list(S.map).filter(s => s.resource === res).sort((p, q) => Math.hypot(p.tx - M.x, p.ty - M.y) - Math.hypot(q.tx - M.x, q.ty - M.y))[0]; };   // (Meadowbrook's own)
`);

test('the Granary holds food and seeds; the starter one has seeds for every season', () => {
  assert.strictEqual(run(`ItemDB.resource('apple')`), 'produce');
  assert.strictEqual(run(`ItemDB.resource('seed_carrot')`), 'produce');
  assert.strictEqual(run(`ItemDB.resource('log')`), 'wood', 'materials keep their own resource');
  const g = run('pile("produce")'); assert(g, 'a starter granary');
  assert(g.items.apple > 0);
  assert(run(`Seasons.LIST.filter(s => Crops.all().some(c => c.seasons.includes(s.id))).every(s => Object.keys(pile("produce").items).some(i => ItemDefs[i].seed && Crops.get(ItemDefs[i].seed).seasons.includes(s.id)))`));
});

test('a woodcutter pony fells trees near its site and hauls the logs to the wood stockpile', () => {
  const out = run(`(() => {
    const w = pile('wood'), t = near(w.tx, w.ty, 20); if (!t) return { none: true };
    const a = pony(t.x + 0.5, t.y + 1.6), before = pile('wood').items.log || 0;
    S._ponyJob(A, { animal: a.id, job: 'wood' });
    const sts = new Set();
    for (let i = 0; i < 30 * 90 && (pile('wood').items.log || 0) <= before; i++) { P.x = a.x + 2; P.y = a.y + 2; S.step(); sts.add(a.work.st); }
    return { job: a.work.job, before, after: pile('wood').items.log || 0, sts: [...sts] };
  })()`);
  assert(!out.none, 'a tree near the stockpile');
  assert.strictEqual(out.job, 'wood');
  assert(out.after > out.before, 'logs delivered: ' + out.before + ' -> ' + out.after + ' (' + out.sts.join(', ') + ')');
});

test('a gatherer picks ripe things near its site into the right stockpiles', () => {
  const out = run(`(() => {
    const total = () => Stockpiles.list(S.map).reduce((n, s) => n + s.total, 0);
    let spot = null; const g = pile('produce');
    for (let r = 1; r < 30 && !spot; r++) for (let y = g.ty - r; y <= g.ty + r && !spot; y++) for (let x = g.tx - r; x <= g.tx + r && !spot; x++) { const pr = S.map.propAt(x, y); if (pr && GATHER_KINDS.includes(forageKind(pr)) && pr.ripe && pr.drop && ItemDB.resource(pr.drop)) spot = { x, y, kind: forageKind(pr) }; }
    if (!spot) return { none: true };
    const a = pony(spot.x + 0.5, spot.y + 1.5), before = total();
    S._ponyJob(A, { animal: a.id, job: 'gather' });
    for (let i = 0; i < 30 * 120 && total() <= before; i++) { P.x = a.x + 2; P.y = a.y + 2; S.step(); }
    const st = a.work.st; S._ponyJob(A, { animal: a.id, job: '' });
    return { before, after: total(), st, kind: spot.kind, stopped: !a.work };
  })()`);
  if (out.none) { console.log('       (nothing to gather near the town on this seed)'); return; }
  assert(out.after > out.before, out.kind + ': ' + out.before + ' -> ' + out.after + ' (' + out.st + ')');
  assert(out.stopped, 'the job can be taken away');
});

test('a farmer plants seeds from the Granary and harvests ripe crops into it', () => {
  const out = run(`(() => {
    const g = pile('produce');
    let spot = null;
    for (let r = 2; r < 18 && !spot; r++) for (let dx = -r; dx <= r && !spot; dx++) for (let dy = -r; dy <= r && !spot; dy++) if (Farming.tillable(S.map, (g.tx + dx) * 2, (g.ty + dy) * 2)) spot = [g.tx + dx, g.ty + dy];
    S._farm()[Farming.key(spot[0], spot[1])] = Farming.newField();
    const a = pony(spot[0] + 0.5, spot[1] + 1.8), seedsBefore = Object.entries(pile('produce').items).filter(([i]) => ItemDefs[i].seed).reduce((n, [, c]) => n + c, 0);
    S._ponyJob(A, { animal: a.id, job: 'farm' });
    const field = () => S._farm()[Farming.key(spot[0], spot[1])];
    for (let i = 0; i < 30 * 120 && !field().cells.every(c => c.c && c.v); i++) { P.x = a.x + 2; P.y = a.y + 2; S.step(); }
    const planted = field().cells.filter(c => c.c).length, covered = field().cells.filter(c => c.v).length, watered = field().cells.filter(c => c.w === S._today()).length;
    const seedsAfter = Object.entries(pile('produce').items).filter(([i]) => ItemDefs[i].seed).reduce((n, [, c]) => n + c, 0);
    for (const c of field().cells) c.d = Farming.growDays(c.c);                          // (skip ahead: everything is ripe)
    const food = () => Object.entries(pile('produce').items).filter(([i]) => !ItemDefs[i].seed).reduce((n, [, c]) => n + c, 0), before = food();
    for (let i = 0; i < 30 * 120 && food() <= before; i++) { P.x = a.x + 2; P.y = a.y + 2; S.step(); }
    return { planted, covered, watered, seedsBefore, seedsAfter, before, after: food(), st: a.work.st };
  })()`);
  assert.strictEqual(out.planted, 9, 'all nine plots planted (' + out.st + ')');
  assert.strictEqual(out.covered, 9);
  assert(out.watered > 0, 'watered');
  assert(out.seedsAfter < out.seedsBefore, 'seeds came from the granary');
  assert(out.after > out.before, 'the harvest went into the granary: ' + out.before + ' -> ' + out.after);
});

test('a building project is built by a builder pony from the stockpiles', () => {
  const out = run(`(() => {
    const w = pile('wood');
    for (const [k, v] of Object.entries({ plank: 40, rope: 10 })) w.items[k] = v;
    Object.assign(S.map.stockpiles[w.key].items, { plank: 60, rope: 10 });
    let spot = null;
    for (let r = 2; r < 14 && !spot; r++) for (let dx = -r; dx <= r && !spot; dx++) for (let dy = -r; dy <= r && !spot; dy++) if (BuildSystem.canPlace(S.map, w.tx + dx, w.ty + dy, 'c', [], null, 'stockpile_food').ok) spot = [w.tx + dx, w.ty + dy];
    P.x = spot[0] + 0.5; P.y = spot[1] + 3;
    S._townBuild(A, { structure: 'stockpile_food', tx: spot[0], ty: spot[1] });
    const key = tileKey(spot[0], spot[1]), planned = !!S.map.projects[key];
    const a = pony(spot[0] + 2.5, spot[1] + 2.5);
    S._ponyJob(A, { animal: a.id, job: 'build' });
    for (let i = 0; i < 30 * 180 && S.map.projects[key]; i++) { P.x = a.x + 2; P.y = a.y + 2; S.step(); }
    return { planned, left: !!S.map.projects[key], built: (S.map.built[key] || {}).c, st: a.work.st, pile: !!S.map.stockpiles[key] };
  })()`);
  assert(out.planned, 'the blueprint was laid');
  assert(!out.left, 'the project finished (' + out.st + ')');
  assert.strictEqual(out.built, 'stockpile_food');
  assert(out.pile, 'a working granary');
});

test('delivering by hand and calling a project off returns the materials', () => {
  const out = run(`(() => {
    const w = pile('wood'), wp = S.map.stockpiles[tileKey(w.tx, w.ty)]; wp.items.plank = Math.min(wp.items.plank || 0, 10); wp.items.log = Math.min(wp.items.log || 0, 10);   // (room in the pile for what comes back)
    let spot = null;
    for (let r = 2; r < 14 && !spot; r++) for (let dx = -r; dx <= r && !spot; dx++) for (let dy = -r; dy <= r && !spot; dy++) if (BuildSystem.canPlace(S.map, w.tx + dx, w.ty + dy, 'c', [], null, 'stockpile_stone').ok && !Projects.overlaps(S.map, 'stockpile_stone', w.tx + dx, w.ty + dy)) spot = [w.tx + dx, w.ty + dy];
    P.x = spot[0] + 0.5; P.y = spot[1] + 2;
    S._townBuild(A, { structure: 'stockpile_stone', tx: spot[0], ty: spot[1] });
    const key = tileKey(spot[0], spot[1]), inv = S.inventories[A];
    inv.add('plank', 3);
    const carried = inv.count('plank');
    S._townDeliver(A, { key });
    const have = S.map.projects[key].have.plank || 0, planksAt = () => pile('wood').items.plank || 0, before = planksAt();
    S._townCancel(A, { key });
    return { have, carried, now: inv.count('plank'), gone: !S.map.projects[key], back: planksAt() - before };
  })()`);
  assert(out.have > 0, 'planks delivered'); assert(out.now < out.carried);
  assert(out.gone); assert.strictEqual(out.back, out.have, 'they went to the wood stockpile');
});

test('a worker nobody can see still works, and sleeps at night', () => {
  const out = run(`(() => {
    const w = pile('wood'), t = near(w.tx, w.ty, 20), a = pony(t.x + 0.5, t.y + 1.6);
    S._ponyJob(A, { animal: a.id, job: 'wood' });
    P.x = a.x + 400; P.y = a.y; S.map.ensureAround(P.x, P.y, 2);
    S.map.stockpiles[w.key].items = {};                                                          // (room in the stockpile: the woodcutter before this one filled it)
    const before = pile('wood').items.log || 0;
    steps(30 * 70, { x: P.x, y: P.y });
    const day = pile('wood').items.log || 0;
    GameSettings.setClock(S.tick, 23);
    steps(30 * 20, { x: P.x, y: P.y });
    const st = a.work.st;
    GameSettings.setClock(S.tick, 10);
    return { before, day, st };
  })()`);
  assert(out.day > out.before, 'logs while away: ' + out.before + ' -> ' + out.day);
  assert.strictEqual(out.st, 'Sleeping');
});

test('jobs and projects survive a save', () => {
  const out = run(`(() => {
    S.playerKeys[A] = 'tester';
    const w = pile('wood'); P.x = w.tx + 0.5; P.y = w.ty + 4;
    let spot = null;
    for (let r = 2; r < 14 && !spot; r++) for (let dx = -r; dx <= r && !spot; dx++) for (let dy = -r; dy <= r && !spot; dy++) if (BuildSystem.canPlace(S.map, w.tx + dx, w.ty + dy, 'c', [], null, 'stockpile_clay').ok && !Projects.overlaps(S.map, 'stockpile_clay', w.tx + dx, w.ty + dy)) spot = [w.tx + dx, w.ty + dy];
    P.x = spot[0] + 0.5; P.y = spot[1] + 3;
    S._townBuild(A, { structure: 'stockpile_clay', tx: spot[0], ty: spot[1] });
    const data = JSON.parse(JSON.stringify(SaveData.exportWorld(S))), clean = SaveData.sanitizeWorld ? SaveData.sanitizeWorld(data) : null;
    const pet = data.pets.find(q => q.work);
    return { job: pet && pet.work.job, proj: Object.keys(data.stockpiles.projects || {}).length, clean: clean ? Object.keys(clean.stockpiles.projects).length : -1, cleanJob: clean ? (clean.pets.find(q => q.work) || {}).work : null };
  })()`);
  assert.strictEqual(out.job, 'wood');
  assert(out.proj >= 1);
  assert(out.clean !== 0, 'projects kept by the save cleaner');
  if (out.clean > 0) assert.strictEqual(out.cleanJob.job, 'wood');
});

test('the owned-pony list shows every worker job and what it is doing', () => {
  const pets = run(`S.animals.petsOf(A, S.tick + 1).filter(p => p.job).map(p => p.job + ':' + p.jobSt)`);
  assert(pets.length >= 3, pets.join(' | '));
});

test('a town pony works all over its town; a pony with no town works round its spot', () => {
  const out = run(`(() => {
    const T = S._ensureTowns().meadows, a = pony(T.x + 25, T.y + 25), b = pony(T.x + 25, T.y + 25);
    S._ponyJob(A, { animal: a.id, job: 'wood' }); S._ponyJob(A, { animal: b.id, job: 'wood' });
    S._townJoin(A, { animal: a.id, town: 'meadows', house: '-' });
    const sa = S._workSite(a), sb = S._workSite(b);
    return { town: [sa.x === T.x, sa.y === T.y, sa.r > WORK_RADIUS], spot: [sb.x === b.work.x, sb.r === WORK_RADIUS] };
  })()`);
  assert.strictEqual(JSON.stringify([out.town, out.spot]), JSON.stringify([[true, true, true], [true, true]]));
});

test('a Helper does what the town needs: building first, then the fields, then food or wood', () => {
  const out = run(`(() => {
    const T = S._ensureTowns().meadows, a = pony(T.x, T.y);
    S._ponyJob(A, { animal: a.id, job: 'helper' }); S._townJoin(A, { animal: a.id, town: 'meadows', house: '-' });
    const order = S._helperOrder(S._workSite(a)), t = S._workFind(a);
    return { order, cur: a.work.cur, found: typeof t !== 'string' };
  })()`);
  assert.strictEqual(JSON.stringify(out.order.slice(0, 2)), JSON.stringify(["build", "farm"]));
  assert(out.order.includes('gather') && out.order.includes('wood'));
  assert(out.found, 'there is something to do in Meadowbrook'); assert(out.order.includes(out.cur), 'it picked one of the jobs: ' + out.cur);
});

test('a worker that cannot reach a target tries something else for a while', () => {
  const out = run(`(() => {
    const w = pile('wood'), t = near(w.tx, w.ty, 20), a = pony(t.x + 0.5, t.y + 1.6);
    S._ponyJob(A, { animal: a.id, job: 'wood' });
    const first = S._workFind(a);
    a.work.bad = { [first.k]: S.tick + secondsToTicks(WORK_BAD_SECONDS) };
    const second = S._workFind(a);
    S.tick += secondsToTicks(WORK_BAD_SECONDS) + 1;
    const later = S._workFind(a);
    return { first: first.k, second: second && second.k, later: later.k };
  })()`);
  assert.notStrictEqual(out.second, out.first, 'skips the one it could not reach');
  assert.strictEqual(out.later, out.first, 'and tries it again later');
});

test('a town builder builds a Pony Cottage from logs alone: it saws the planks, and every starter stockpile has a side to fetch from', () => {
  const out = run(`(() => {
    const S2 = new GameServer(4242), A2 = S2.addPlayer(), P2 = S2.players[A2]; GameSettings.setClock(S2.tick, 24 * 3 + 9);
    const T = S2._ensureTowns().meadows; P2.x = T.x; P2.y = T.y;
    const open = Object.keys(S2.map.stockpiles).every(k => PileSpots.openSides(S2.map, keyTileX(k), keyTileY(k)) > 0);
    for (const k of Object.keys(S2.map.stockpiles)) delete S2.map.stockpiles[k].items.plank;
    Object.values(S2.map.stockpiles).find(p => p.items.log).items.log = 60;
    let spot = null; const cx = Math.floor(P2.x), cy = Math.floor(P2.y);
    for (let r = 2; r <= 16 && !spot; r++) for (let dy = -r; dy <= r && !spot; dy++) for (let dx = -r; dx <= r && !spot; dx++) if (Math.max(Math.abs(dx), Math.abs(dy)) === r && BuildSystem.canPlace(S2.map, cx + dx, cy + dy, 'c', [P2], null, 'pony_cottage').ok && !Projects.overlaps(S2.map, 'pony_cottage', cx + dx, cy + dy)) spot = [cx + dx, cy + dy];
    S2._townBuild(A2, { structure: 'pony_cottage', tx: spot[0], ty: spot[1] });
    const a = S2.animals.release('pony_earth', T.x + 2, T.y + 2, A2, undefined, { level: 1 }); a.leashed = false; a.main = false;
    S2._townJoin(A2, { animal: a.id, town: 'meadows', house: '-' }); S2._ponyJob(A2, { animal: a.id, job: 'build' });
    for (let i = 0; i < 30 * 400 && S2.map.projects[tileKey(spot[0], spot[1])]; i++) { if (i % 600 === 0) GameSettings.setClock(S2.tick, 24 * 3 + 9); S2.step(); }
    return { open, built: !S2.map.projects[tileKey(spot[0], spot[1])], rope: ItemDB.resource('rope') };
  })()`);
  assert(out.open, 'no stockpile is walled in'); assert(out.built, 'the cottage got built'); assert.strictEqual(out.rope, 'craft', 'rope has a stockpile');
});

test('an Apple Picker picks only apples and a Rock Gatherer only stones and clay', () => {
  const out = run(`(() => {
    const K = S._ensureTowns().apple_kingdom, T = S._ensureTowns().meadows, kinds = (job, x, y) => { const a = pony(x, y); S._ponyJob(A, { animal: a.id, job }); const seen = new Set(); for (let i = 0; i < 6; i++) { const t = S._workFind(a); if (typeof t === 'string') break; seen.add(t.kind); S._workRes()[t.k] = 'x'; } return [...seen]; };
    return { apples: kinds('apples', K.x, K.y), rocks: kinds('rocks', T.x + 8, T.y + 8), jobs: ['apples', 'rocks'].every(j => WorkJobs[j]) };
  })()`);
  assert(out.jobs);
  assert(out.apples.length && out.apples.every(k => k === 'apple_tree'), JSON.stringify(out.apples));
  assert(out.rocks.length && out.rocks.every(k => k === 'stone' || k === 'clay'), JSON.stringify(out.rocks));
});

console.log(passed + ' passed');
