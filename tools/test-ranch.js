'use strict';
/* TOOLS - livestock and ranching (townRanch.js, docs/AUTONOMOUS_TOWNS_ROADMAP.md M7):  node tools/test-ranch.js
 * a fenced area with loose livestock is a pasture; a Rancher feeds the animals from the stockpiles, collects eggs, wool and milk, and herds
 * strays home; fed grown animals make produce each morning (not in winter without shelter); a male and a female with room breed and the
 * young grow up; an overfull pasture sells its surplus to the treasury; the town can buy livestock; it all survives a save; the Town window. */
const assert = require('assert');
const { run } = require('./headless')();
let passed = 0;
const test = (name, fn) => { try { fn(); passed++; console.log('  ok   ' + name); } catch (e) { console.error('  FAIL ' + name + '\n       ' + (e.stack || e).split('\n').slice(0, 8).join('\n       ')); process.exitCode = 1; } };

run(`globalThis.S = new GameServer(777); globalThis.A = S.addPlayer(); globalThis.P = S.players[A];
  globalThis.at = (day, hour) => { GameSettings.setClock(S.tick, day * 24 + hour); S._needsHours = undefined; };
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
  globalThis.fresh = () => { emptyGranary(); MB.pantry = {}; MB.treasury = 0; PA.purse = PB.purse = 0; PA.savings = PB.savings = 0; PA.belly = PB.belly = 90; };
`);


run(`
  globalThis.open = (x0, y0, w, h) => { for (let y = y0 - 1; y <= y0 + h; y++) for (let x = x0 - 1; x <= x0 + w; x++) if (S.map.isSolid(x, y) || S.map.built[tileKey(x, y)]) return false; return true; };
  globalThis.penAt = (w, h) => { for (let r = 6; r < 40; r++) for (let dx = -r; dx <= r; dx += 2) { const x0 = Math.floor(MB.x) + dx, y0 = Math.floor(MB.y) - r; if (open(x0, y0, w, h) && Math.hypot(x0 - MB.x, y0 - MB.y) < MB.r - 8) return [x0, y0]; } return null; };
  globalThis.fence = (x0, y0, w, h) => { const put = (x, y, side) => { const k = tileKey(x, y); (S.map.built[k] = S.map.built[k] || {})[side] = 'wood_fence'; };
    for (let x = x0; x < x0 + w; x++) { put(x, y0, 'n'); put(x, y0 + h - 1, 's'); } for (let y = y0; y < y0 + h; y++) { put(x0, y, 'w'); put(x0 + w - 1, y, 'e'); } S.builtRev++; };
  globalThis.PEN = penAt(6, 4); fence(PEN[0], PEN[1], 6, 4);
  globalThis.inPen = (i = 0) => [PEN[0] + 0.5 + (i % 5), PEN[1] + 0.5 + (Math.floor(i / 5) % 3)];
  globalThis.beast = (type, i = 0) => { const [x, y] = inPen(i); const b = S.animals.release(type, x, y, A, undefined, { level: 1 }); b.leashed = false; b.follow = false; return b; };
  globalThis.clearBeasts = () => { for (const b of Object.values(S.animals.animals)) if (Ranch.isLivestock(b) && b.owner) S.animals.pickup(b.id); S._ranchCache = {}; };
  globalThis.pair = (type, want) => { const out = []; for (let i = 0; out.length < 2 && i < 60; i++) { const b = beast(type, out.length); if (Ranch.sex(b) === (out.length ? 'm' : 'f')) out.push(b); else S.animals.pickup(b.id); } return out; };
  globalThis.today = () => Math.floor(GameSettings.totalHours(S.tick) / 24);
  0`);

test('a fenced area with loose livestock in town is a pasture; the animals join the town', () => {
  const out = run(`(() => {
    clearBeasts(); const h = beast('chicken', 0), s = beast('sheep', 1), lead = beast('goat', 2); lead.leashed = true;
    const { pens, strays } = S._ranchPens(MB, true);
    return { pens: pens.length, area: pens[0] && pens[0].area, n: pens[0] && pens[0].animals.length, town: h.ranch && h.ranch.town, lead: !lead.ranch, strays: strays.length };
  })()`);
  assert.strictEqual(out.pens, 1); assert.strictEqual(out.area, 24);
  assert.strictEqual(out.n, 2, 'the goat on a lead is not penned');
  assert.strictEqual(out.town, 'meadows'); assert(out.lead);
});

test('a Rancher feeds the animals from the stockpiles and collects their produce into them', () => {
  const out = run(`(() => {
    clearBeasts(); fresh(); at(20, 9);
    const hens = [beast('chicken', 0), beast('chicken', 1), beast('chicken', 2), beast('chicken', 3), beast('chicken', 4), beast('chicken', 5), beast('chicken', 6), beast('chicken', 7), beast('chicken', 8), beast('chicken', 9)];   // (20 of 24 tiles: too many to graze)
    granary().hay = 20;
    S._ponyJob(A, { animal: PA.id, job: 'ranch' });
    const t1 = S._workFindAs(PA, 'ranch', S._workSite(PA));
    S._workDo(PA, t1, true);
    const fed = hens.filter(h => h.ranch.fed === today()).length, hay = granary().hay;
    hens[0].ranch.ready = { egg: 2 };
    const t2 = S._workFindAs(PA, 'ranch', S._workSite(PA));
    S._workDo(PA, t2, true); const bag = Object.assign({}, PA.work.bag); S._workUnload(PA);
    S._ponyJob(A, { animal: PA.id, job: '' });
    return { op1: t1.op, fed, hay, op2: t2.op, bag, eggs: granary().egg || 0, ready: hens[0].ranch.ready };
  })()`);
  assert.strictEqual(out.op1, 'feed'); assert.strictEqual(out.fed, 1); assert.strictEqual(out.hay, 19);
  assert.strictEqual(out.op2, 'collect', 'produce is collected before more feeding');
  assert.strictEqual(out.bag.egg, 2); assert.strictEqual(out.eggs, 2, 'the eggs went to the Granary');
  assert.strictEqual(out.ready, undefined);
});

test('fed grown animals make produce each morning; unfed ones do not; nothing in winter without shelter', () => {
  const out = run(`(() => {
    clearBeasts(); at(21, 9);
    const hens = []; for (let i = 0; i < 10; i++) hens.push(beast('chicken', i));
    const g = beast('chicken', 10); S.animals.pickup(g.id);
    S._ranchPens(MB, true);
    for (let i = 0; i < 5; i++) hens[i].ranch.fed = today();
    at(22, 7); MB.ranchDay = undefined; S._ranchNewDay(MB, today());
    const made = hens.filter(h => h.ranch.ready && h.ranch.ready.egg).length;
    for (const h of hens) { delete h.ranch.ready; h.ranch.fed = 3 * 20 + 2; delete h.ranch.made; }
    at(3 * 20 + 3, 7); S._ranchNewDay(MB, today());
    const winter = hens.filter(h => h.ranch.ready).length;
    return { made, winter };
  })()`);
  assert.strictEqual(out.made, 5, 'the five fed hens laid');
  assert.strictEqual(out.winter, 0, 'no eggs in winter without a Barn beside the pasture');
});

test('a male and a female with room breed; the young is born small and grows up', () => {
  const out = run(`(() => {
    clearBeasts(); at(24, 7);
    const [mum, dad] = pair('goat');
    S._ranchPens(MB, true); mum.ranch.fed = dad.ranch.fed = today();          // (2 goats: 10 of 24 tiles, too few to graze: fed by a Rancher)
    S._ranchNewDay(MB, today());
    const carry = mum.ranch.carry, due = today() + RANCH.kinds.goat.gestation;
    at(carry, 7); mum.ranch.fed = dad.ranch.fed = today() - 1; S._ranchNewDay(MB, today());
    const kids = Object.values(S.animals.animals).filter(b => b.type === 'goat' && b.ranch && b.ranch.grown);
    const kid = kids[0], small = kid && kid.foal > 0, grownDay = kid && kid.ranch.grown;
    at(grownDay, 7); S._ranchNewDay(MB, today());
    return { carry, due, kids: kids.length, small, grown: kid && !kid.ranch.grown && !(kid.foal > 0), sexes: Ranch.sex(mum) + Ranch.sex(dad) };
  })()`);
  assert.strictEqual(out.sexes, 'fm');
  assert.strictEqual(out.carry, out.due, 'expecting after the gestation');
  assert.strictEqual(out.kids, 1); assert(out.small, 'born small');
  assert(out.grown, 'grown up after its days');
});

test('an overfull pasture sells its surplus into the treasury', () => {
  const out = run(`(() => {
    clearBeasts(); at(30, 7); MB.treasury = 100; MB.ledger = [];
    for (let i = 0; i < 6; i++) beast('sheep', i);                              // (6 x 5 = 30 tiles in a 24-tile pasture)
    const r = S._ranchNewDay(MB, today());
    return { sold: r.sold, left: S._ranchPens(MB, true).pens[0].animals.length, treasury: MB.treasury, row: S._ledgerToday(MB).livestock };
  })()`);
  assert.strictEqual(out.sold, 2); assert.strictEqual(out.left, 4);
  assert.strictEqual(out.treasury, 100 + 2 * 60); assert.strictEqual(out.row, 120);
});

test('the town buys livestock for its pasture from the treasury; strays are herded home', () => {
  const out = run(`(() => {
    clearBeasts(); at(31, 19); MB.treasury = 1000; beast('chicken', 0);         // (a pasture is a pen with livestock in it)
    S._townRanch(A, { town: 'meadows', op: 'buy', kind: 'goat' });
    const g = Object.values(S.animals.animals).find(b => b.type === 'goat' && b.owner);
    const inside = S._ranchPens(MB, true).pens[0].animals.includes(g);
    const paid = 1000 - MB.treasury;
    MB.treasury = 10; S._townRanch(A, { town: 'meadows', op: 'buy', kind: 'goat' });
    const goats = Object.values(S.animals.animals).filter(b => b.type === 'goat' && b.owner).length;
    g.x = PEN[0] + 3.5; g.y = PEN[1] - 0.5;                                       // (just outside the fence)
    const strays = S._ranchPens(MB, true).strays.length;
    S._ponyJob(A, { animal: PA.id, job: 'ranch' });
    const t = S._workFindAs(PA, 'ranch', S._workSite(PA)); S._workDo(PA, t, true);
    S._ponyJob(A, { animal: PA.id, job: '' });
    return { inside, paid, goats, strays, op: t.op, back: S._ranchPens(MB, true).pens[0].animals.includes(g) };
  })()`);
  assert(out.inside, 'bought into the pasture'); assert.strictEqual(out.paid, 90, 'a goat costs 90 copper'); assert.strictEqual(out.goats, 1, 'too poor to buy a second');
  assert.strictEqual(out.strays, 1); assert.strictEqual(out.op, 'herd'); assert(out.back, 'herded home');
});

test('livestock survives a save', () => {
  const out = run(`(() => {
    clearBeasts(); const h = beast('chicken', 0); S._ranchPens(MB, true); h.ranch.ready = { egg: 2, junk: 4 }; h.ranch.carry = 99; h.ranch.fed = 30;
    S.playerKeys[A] = 'ranchkey0001';
    const raw = S._exportOwnedPets().find(q => q.type === 'chicken'), clean = SaveData._pet(JSON.parse(JSON.stringify(raw)));
    return { r: clean.ranch, bad: Ranch.sanitize({ town: 'NOPE!' }) };
  })()`);
  assert.strictEqual(out.r.town, 'meadows'); assert.strictEqual(out.r.carry, 99); assert.strictEqual(out.r.fed, 30);
  assert.strictEqual(JSON.stringify(out.r.ready), JSON.stringify({ egg: 2 }));
  assert.strictEqual(out.bad, undefined);
});

run(require('fs').readFileSync(require('path').join(__dirname, '../public/js/client/ui/townUI.js'), 'utf8') + '\n;globalThis.TownUI = TownUI; 0');
test('the Town window shows the ranch and its Buy buttons', () => {
  const out = run(`(() => {
    clearBeasts(); beast('chicken', 0); beast('goat', 1);
    S.townsDirty = true; S._townTick(); const R = S.map.townInfo.meadows.ranch;
    const ui = Object.create(TownUI.prototype);
    return { R, html: ui._ranch({ id: 'meadows', ranch: R }), empty: ui._ranch({ id: 'meadows', ranch: { pens: 0 } }) };
  })()`);
  assert.strictEqual(out.R.pens, 1); assert.strictEqual(out.R.kinds.chicken.n, 1);
  assert(/Buy a goat/.test(out.html) && /1 hen/.test(out.html), out.html);
  assert(/No pasture yet/.test(out.empty));
});

console.log(passed + ' passed');
