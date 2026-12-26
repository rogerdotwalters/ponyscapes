'use strict';
/* TOOLS - farming autonomy (townFarm.js, docs/AUTONOMOUS_TOWNS_ROADMAP.md M6):  node tools/test-farm.js
 * a town plans its fields by season (crops that can still ripen) and by what it is short of; fields rotate between seasons; missing seeds
 * are bought with the treasury (keeping a reserve); Farmers plant the plan and keep seed back; in winter they help elsewhere unless a
 * Greenhouse shelters the fields, which then grow any crop and do not die; the plan is saved; the Town window shows it. */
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
  globalThis.fieldNear = from => { for (let r = from; r < 30; r++) for (let dx = -r; dx <= r; dx++) { const tx = Math.floor(MB.x) + dx, ty = Math.floor(MB.y) + r; const k = Farming.key(tx, ty); if (!S.map.farm[k] && !S.map.built[tileKey(tx, ty)] && S._farmFields(MB).every(f => Math.abs(f.tx - tx) > 1 || f.ty !== ty)) return [tx, ty]; } return null; };
  S.map.farm = S.map.farm || {};
  globalThis.F = [];
  for (let n = 0; n < 3; n++) { const [tx, ty] = fieldNear(8 + n); const k = Farming.key(tx, ty); S.map.farm[k] = Farming.newField(); F.push(k); }
  globalThis.day = (season, d) => season * Seasons.at(S.tick).length + d - 1;     // (0-based day number for day d of a season in year 1)
  globalThis.seeds = () => { const g = S._farmGranary(MB), o = {}; for (const i of Object.keys(ItemDefs)) if (ItemDefs[i].seed && g.count(i)) o[i] = g.count(i); return o; };
  globalThis.noSeeds = () => { for (const g of S._needsGranary(MB)) for (const i of Object.keys(g)) if (ItemDefs[i].seed) delete g[i]; };
  0`);

test('the plan grows only crops in season that can still ripen', () => {
  const out = run(`(() => {
    fresh(); MB.farmPlan = null; at(day(0, 1), 7);
    const early = Object.values(S._farmPlan(MB));
    MB.farmPlan = null; at(day(0, 18), 7);
    const late = Object.values(S._farmPlan(MB));
    return { early, late, fields: S._farmFields(MB).length };
  })()`);
  assert.strictEqual(out.fields, 3);
  assert.strictEqual(out.early.length, 3);
  for (const c of out.early) assert(['turnip', 'potato', 'strawberry', 'flax'].includes(c), 'spring crops: ' + out.early);
  for (const c of out.late) assert(!['potato', 'strawberry', 'turnip'].includes(c), 'too late for slow spring-only crops: ' + out.late);
});

test('crops the town is short of come first, and one crop does not take every field', () => {
  const out = run(`(() => {
    fresh(); MB.farmPlan = null; at(day(2, 2), 7); granary().carrot = 200;
    const plan = Object.values(S._farmPlan(MB)), d = S._farmDemand(MB);
    emptyGranary(); MB.farmPlan = null; at(day(0, 2), 7);
    const spring = Object.values(S._farmPlan(MB));
    return { plan, spring, pumpkin: d.pumpkin, carrot: d.carrot };
  })()`);
  assert(out.pumpkin > out.carrot, 'carrots are plentiful: ' + JSON.stringify(out));
  assert.strictEqual(out.plan[0], 'pumpkin');
  assert(new Set(out.spring).size >= 2, 'with nothing in store, mixed fields: ' + out.spring);
});

test('fields rotate: a new season avoids last season\'s crop in the same field', () => {
  const out = run(`(() => {
    fresh(); MB.farmPlan = null; at(day(1, 1), 7);
    const first = S._farmPlan(MB);
    at(day(1, 2), 7);
    const prevSeason = MB.farmPlan.season; MB.farmPlan.season = prevSeason - 1; MB.farmPlan.day = -1;    // (as if planned last season)
    const second = S._farmPlan(MB);
    return { first, second, last: MB.farmPlan.last };
  })()`);
  for (const k of Object.keys(out.first)) assert.strictEqual(out.last[k], out.first[k], 'last season remembered');
  const same = Object.keys(out.first).filter(k => out.first[k] === out.second[k]).length;
  assert(same < Object.keys(out.first).length, 'at least one field rotated: ' + JSON.stringify(out));
});

test('missing seeds are bought with the treasury, keeping a reserve for wages', () => {
  const out = run(`(() => {
    fresh(); noSeeds(); MB.farmPlan = null; at(day(0, 2), 7); MB.treasury = 1000; MB.ledger = [];
    S._farmPlan(MB); const nobody = S._farmSeeds(MB);
    S._ponyJob(A, { animal: PB.id, job: 'farm' });
    const plan = S._farmPlan(MB), bought = S._farmSeeds(MB), got = seeds(), spent = 1000 - MB.treasury, row = S._ledgerToday(MB).seeds;
    noSeeds(); MB.treasury = FARM.reserve + 15; const sd = Seasons.at(S.tick); MB.seedGift = sd.year + ':' + sd.index; const poor = S._farmSeeds(MB);
    noSeeds(); MB.seedGift = ''; const gift = S._farmSeeds(MB), giftAgain = (noSeeds(), S._farmSeeds(MB));
    S._ponyJob(A, { animal: PB.id, job: '' });
    return { nobody, plan, bought, got, spent, row, poor, left: MB.treasury, gift, giftAgain };
  })()`);
  assert.strictEqual(out.nobody, 0, 'no Farmer, no seeds bought');
  assert.strictEqual(out.bought, 27, '9 plots in each of 3 fields');
  for (const c of Object.values(out.plan)) assert(out.got['seed_' + c] > 0, 'seeds for ' + c);
  assert(out.spent > 0 && out.spent === out.row, 'paid and in the ledger: ' + out.spent + ' / ' + out.row);
  assert(out.poor <= 1 && out.left >= 50, 'the reserve is kept: bought ' + out.poor + ', left ' + out.left);
  assert(out.gift > 0 && out.giftAgain <= 1, 'a poor town gets seeds once a season: ' + out.gift + ' / ' + out.giftAgain);
});

test('a town Farmer plants the plan, and keeps seed back at harvest', () => {
  const out = run(`(() => {
    fresh(); noSeeds(); MB.farmPlan = null; at(day(0, 2), 7); MB.treasury = 1000;
    S._ponyJob(A, { animal: PA.id, job: 'farm' });
    S._farmPlan(MB); S._farmSeeds(MB);
    const t = S._workFindAs(PA, 'farm', S._workSite(PA)), plan = MB.farmPlan.plan;
    const fieldKey = 'f' + t.tx + ',' + t.ty;
    noSeeds(); const keep = S._farmKeepSeed(MB, 'potato');
    granary().seed_potato = 10; const enough = S._farmKeepSeed(MB, 'potato');
    S._ponyJob(A, { animal: PA.id, job: '' });
    return { seed: t.seed, planned: plan[fieldKey], op: t.op, keep, enough };
  })()`);
  assert.strictEqual(out.seed, 'seed_' + out.planned, JSON.stringify(out));
  assert(out.keep && !out.enough);
});

test('in winter a Farmer helps elsewhere; a Greenhouse keeps its fields growing', () => {
  const out = run(`(() => {
    fresh(); MB.farmPlan = null; at(day(3, 3), 9);
    const idle = S._farmIdle(MB), winterPlan = Object.keys(S._farmPlan(MB)).length;
    S._ponyJob(A, { animal: PA.id, job: 'farm' }); PA.work.cur = '';
    const t = S._workFind(PA), cur = PA.work.cur;
    const [tx, ty] = Farming.tileOf(F[0]);
    const spot = spotNear(tx, ty, 'greenhouse', 2); build('greenhouse', spot);
    const glass = TownFarm.greenhouses(S.map), under = F.filter(k => { const [x, y] = Farming.tileOf(k); return TownFarm.sheltered(glass, x, y); });
    const idle2 = S._farmIdle(MB), plan = S._farmPlan(MB);
    // a crop under glass lives through a winter night; one outside dies
    const inF = S.map.farm[under[0]], out = F.find(k => !under.includes(k));
    inF.cells[0] = { w: S._today() - 1, c: 'carrot', d: 0, v: 1 };
    if (out) S.map.farm[out].cells[0] = { w: S._today() - 1, c: 'carrot', d: 0, v: 1 };
    S._farmNewDay(S._today() - 1);
    S._ponyJob(A, { animal: PA.id, job: '' });
    return { idle, winterPlan, cur, t: typeof t === 'string' ? t : t.kind, under: under.length, idle2, planned: Object.keys(plan).filter(k => under.includes(k)).length,
      inDead: !!inF.cells[0].dead, inGrew: inF.cells[0].d, outDead: out ? !!S.map.farm[out].cells[0].dead : true };
  })()`);
  assert(out.idle, 'nothing grows outside in winter');
  assert.strictEqual(out.winterPlan, 0, 'no plan outside in winter');
  assert(out.cur && out.cur !== 'farm', 'the Farmer helps with another job: ' + JSON.stringify(out));
  assert(out.under >= 1, 'the Greenhouse shelters a field');
  assert(!out.idle2, 'with a Greenhouse there is farming to do');
  assert.strictEqual(out.planned, out.under, 'fields under glass get a plan in winter');
  assert(!out.inDead && out.inGrew === 1, 'under glass it grows in winter');
  assert(out.outDead, 'outside it dies');
});

test('the plan is planned once a day from the morning, and is saved', () => {
  const out = run(`(() => {
    fresh(); MB.farmPlan = null; at(day(1, 5), 5); secs(1.1);
    const before = MB.farmPlan;
    at(day(1, 5), 6.5); secs(1.1);
    const after = MB.farmPlan && MB.farmPlan.day;
    const clean = Towns.sanitize('meadows', JSON.parse(JSON.stringify(MB)));
    const ledger = TownBank.sanitizeLedger([{ day: 3, wages: 1, income: 2, seeds: 40 }]);
    return { before: before === null, after, today: S._today(), saved: clean.farmPlan, plan: MB.farmPlan.plan, seeds: ledger[0].seeds, bad: TownFarm.sanitize({ plan: { 'x1': 'carrot', 'f1,2': 'nope', 'f3,4': 'carrot' } }) };
  })()`);
  assert(out.before, 'not before the morning');
  assert.strictEqual(out.after, out.today);
  assert.strictEqual(JSON.stringify(out.saved.plan), JSON.stringify(out.plan));
  assert.strictEqual(out.seeds, 40);
  assert.strictEqual(JSON.stringify(out.bad.plan), JSON.stringify({ 'f3,4': 'carrot' }));
});

run(require('fs').readFileSync(require('path').join(__dirname, '../public/js/client/ui/townUI.js'), 'utf8') + '\n;globalThis.TownUI = TownUI; 0');
test('a town with a Farmer and no fields lays out fields of its own', () => {
  const out = run(`(() => {
    const keep = S.map.farm; S.map.farm = {};
    const none = S._farmLayout(MB);
    S._ponyJob(A, { animal: PA.id, job: 'farm' });
    const made = S._farmLayout(MB), again = S._farmLayout(MB), fields = S._farmFields(MB);
    const ok = fields.every(f => { const d = Math.hypot(f.tx + 0.5 - MB.x, f.ty + 0.5 - MB.y); return d >= FARM.fieldNear - 1 && d <= FARM.fieldFar + 2; });
    S._ponyJob(A, { animal: PA.id, job: '' }); S.map.farm = keep;
    return { none, made, again, n: fields.length, ok, want: FARM.fieldsBase + FARM.fieldsPer };
  })()`);
  assert.strictEqual(out.none, 0, 'no Farmer, no fields');
  assert.strictEqual(out.made, out.want, JSON.stringify(out));
  assert(out.again === 0 && out.ok, JSON.stringify(out));
});

test('the Town window shows the fields plan and the seed bill', () => {
  const out = run(`(() => {
    const ui = Object.create(TownUI.prototype);
    return { summer: ui._farmLine({ farm: { fields: 3, crops: [['Wheat', 2], ['Tomato', 1]], under: 0, idle: false, season: 'Summer' } }),
      winter: ui._farmLine({ farm: { fields: 2, crops: [], under: 0, idle: true, season: 'Winter' } }), info: (S.townsDirty = true, S._townTick(), S.map.townInfo.meadows.farm) };
  })()`);
  assert(/Summer plan: Wheat \u00D72, Tomato/.test(out.summer), out.summer);
  assert(/Greenhouse/.test(out.winter), out.winter);
  assert(out.info && out.info.fields === 3);
});

console.log(passed + ' passed');
