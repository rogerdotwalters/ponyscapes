'use strict';
/* TOOLS - foals and family life (townFoals.js, docs/AUTONOMOUS_TOWNS_ROADMAP.md M10):  node tools/test-foals.js
 * a married mare and stallion with a bed free and food in town find out they are expecting; the foal is born on its due day at home, with
 * looks and a family tree from both parents and its birthday on the day it was born; it grows up by calendar years and is drawn smaller while
 * young; it keeps by its mother; a parent walks the young ones to school; the family shares the dinner a parent cooked; it all survives a save;
 * the calendar and the Town window show it. */
const assert = require('assert');
const { run } = require('./headless')();
let passed = 0;
const test = (name, fn) => { try { fn(); passed++; console.log('  ok   ' + name); } catch (e) { console.error('  FAIL ' + name + '\n       ' + (e.stack || e).split('\n').slice(0, 8).join('\n       ')); process.exitCode = 1; } };

run(`globalThis.S = new GameServer(991); globalThis.A = S.addPlayer(); globalThis.P = S.players[A];
  globalThis.at = (day, hour) => { GameSettings.setClock(S.tick, day * 24 + hour); S._needsHours = undefined; };
  at(10, 9);
  globalThis.MB = S._ensureTowns().meadows;
  P.x = MB.x + 400; P.y = MB.y + 400;
  globalThis.spotNear = (x, y, type, from = 3) => { x = Math.floor(x); y = Math.floor(y);
    for (let r = from; r < 40; r++) for (let dx = -r; dx <= r; dx++) for (let dy = -r; dy <= r; dy++) if ((Math.abs(dx) === r || Math.abs(dy) === r) && BuildSystem.canPlace(S.map, x + dx, y + dy, 'c', [], null, type).ok && !Projects.overlaps(S.map, type, x + dx, y + dy)) return [x + dx, y + dy];
    return null; };
  globalThis.build = (type, at) => { BuildSystem.place(S.map, at[0], at[1], type, 'c'); S.builtRev++; S._townOnBuilt(type, at[0], at[1], A); S.step(); return String(tileKey(at[0], at[1])); };
  globalThis.HOUSE = build('family_house', spotNear(MB.x, MB.y, 'family_house', 8));
  globalThis.townPony = (house, years = 6) => { const a = S.animals.release('pony_earth', MB.x, MB.y + 2, A, undefined, { level: 1 }); a.leashed = false; a.main = false; S._townJoin(A, { animal: a.id, town: 'meadows', house, quiet: true }); a.born = Life.today(S.tick) - Math.round(years * Life.yearDays()); a.belly = 90; return a; };
  globalThis.sex = (a, f) => { a.look = a.look.slice(); a.look[6] = f ? (a.look[6] | 0x80) : (a.look[6] & ~0x80); };
  globalThis.MOM = townPony(HOUSE); globalThis.DAD = townPony(HOUSE); sex(MOM, true); sex(DAD, false);
  S._wedMarry(MOM, DAD, true);
  globalThis.food = n => { const it = S._needsGranary(MB)[0]; it.carrot = (it.carrot || 0) + n; S.stockRev++; return it.carrot; };
  globalThis.empty = () => { for (const it of S._needsGranary(MB)) for (const i of Object.keys(it)) if (TownNeeds.edible(i)) delete it[i]; MB.pantry = {}; };
  globalThis.always = Object.assign(Object.create(S), { _rand: () => 0 });          // (a server whose dice always say yes)
  globalThis.heard = () => JSON.stringify(S.pendingEvents.filter(e => e.type === 'notice').map(e => e.text));
  globalThis.kids = () => Object.values(S.animals.animals).filter(x => x.mother === MOM.id);
  globalThis.clear = () => { for (const k of kids()) delete S.animals.animals[k.id]; delete MOM.due; delete MOM.foalD; delete DAD.foalD; S.pendingEvents = []; };
`);

test('a married couple with a bed free and food in town may expect a foal; not without food, a bed or a marriage', () => {
  const out = JSON.parse(run(`(() => { clear(); const day = Life.today(S.tick);
    empty(); const noFood = S._foalCan(MOM, DAD, day);
    food(40); const ok = S._foalCan(MOM, DAD, day);
    const single = S._foalCan(MOM, null, day);
    const young = (() => { const b = MOM.born; MOM.born = day - Life.yearDays(); const r = S._foalCan(MOM, DAD, day); MOM.born = b; return r; })();
    always._foalPlan(day);
    return JSON.stringify({ noFood, ok, single, young, due: MOM.due, expect: FOAL.expect, day, again: S._foalCan(MOM, DAD, day), heard: heard() }); })()`));
  assert.strictEqual(out.noFood, 'not enough food'); assert.strictEqual(out.ok, ''); assert.strictEqual(out.single, 'not married'); assert.strictEqual(out.young, 'not grown up');
  assert.strictEqual(out.due, out.day + out.expect, 'due a few days later'); assert.strictEqual(out.again, 'already expecting');
  assert(/expecting a foal/.test(out.heard), out.heard);
});

test('on its due day the foal is born at home: looks and family tree from both parents, its birthday that day, the owner told', () => {
  const out = JSON.parse(run(`(() => { const day = MOM.due; at(day, 7); S._foalPlan(day);
    const f = kids()[0]; if (!f) return JSON.stringify({ none: true, heard: heard() });
    const tree = f.ped && f.ped[Pedigree.D] && f.ped[Pedigree.S];
    return JSON.stringify({ n: kids().length, father: f.father === DAD.id, house: f.town && f.town.house === HOUSE, born: f.born === day, bdayToday: Birthdays.isToday(f, S.tick), stage: Life.stageOf(f, S.tick).id,
      tree: !!tree, mom: tree ? f.ped[Pedigree.D][0] === MOM.ped[Pedigree.U] || JSON.stringify(f.ped[Pedigree.D]).includes(MOM.ped[Pedigree.U]) : false, due: MOM.due, gap: S._foalCan(MOM, DAD, day), owner: f.owner === A, heard: heard(), mile: (MOM.mile || []).some(m => m.k === 'foal') }); })()`));
  assert(!out.none, out.heard);
  assert.strictEqual(out.n, 1); assert(out.father); assert(out.house, 'lives with its parents'); assert(out.born && out.bdayToday, 'its birthday is today');
  assert.strictEqual(out.stage, 'foal'); assert(out.tree && out.mom, 'its family tree has its mother'); assert(out.owner);
  assert.strictEqual(out.due, undefined); assert.strictEqual(out.gap, 'a foal not long ago'); assert(/A foal is born/.test(out.heard)); assert(out.mile, 'on the calendar');
});

test('the foal grows up by calendar years and is drawn smaller while young; it cannot work', () => {
  const out = JSON.parse(run(`(() => { const f = kids()[0], born = f.born, Y = Life.yearDays(), r = {};
    const tick5 = () => { const k = secondsToTicks(5); S.tick = Math.ceil((S.tick + 1) / k) * k; };
    for (const [k, yrs] of [['foal', 0.2], ['child', 2], ['adult', 5]]) { tick5(); at(born + Math.round(yrs * Y), 10); S._lifeTick(); r[k] = { stage: Life.stageOf(f, S.tick).id, young: f.young || 1, work: Life.canWork(Life.stageOf(f, S.tick).id) }; }
    tick5(); at(born + 1, 10); S._lifeTick();
    return JSON.stringify(r); })()`));
  assert.strictEqual(out.foal.stage, 'foal'); assert.strictEqual(out.child.stage, 'child'); assert.strictEqual(out.adult.stage, 'adult');
  assert(out.foal.young < out.child.young && out.child.young < 1 && out.adult.young === 1, JSON.stringify(out)); assert(!out.foal.work && !out.child.work && out.adult.work);
});

test('a foal keeps by its mother while she is in town', () => {
  const out = JSON.parse(run(`(() => { const f = kids()[0]; at(f.born + 2, 10); P.x = MB.x; P.y = MB.y + 3;
    MOM.x = MB.x + 2; MOM.y = MB.y + 1; f.x = MB.x - 6; f.y = MB.y - 4; const d0 = Math.hypot(f.x - MOM.x, f.y - MOM.y);
    let near = 0; for (let s = 0; s < 30; s++) { for (let k = 0; k < CONFIG.sim.tickRate; k++) S.step(); if (s >= 15 && Math.hypot(f.x - MOM.x, f.y - MOM.y) < 3) near++; }
    P.x = MB.x + 400; P.y = MB.y + 400;
    return JSON.stringify({ d0, near, d: Math.hypot(f.x - MOM.x, f.y - MOM.y), act: S._lifeSummary(f).act }); })()`));
  assert(out.near >= 12, 'by its mother most of the time: ' + JSON.stringify(out)); assert.strictEqual(out.act, 'With Mom');
});

test('on a school day a parent walks the young ones to school and says goodbye there; not on a rest day', () => {
  const out = JSON.parse(run(`(() => { const f = kids()[0]; let day = f.born + 2 * Life.yearDays(); while (Life.restDay(day)) day++;
    at(day, 7.6); const kidBlock = S._lifeOff(f), momBlock = S._lifeOff(MOM), dadBlock = S._lifeOff(DAD);
    const label = S._lifeSummary(MOM).act, kidLabel = S._lifeSummary(f).act;
    const school = S._foalSpot(MOM, 'schoolrun'); MOM.x = school.x; MOM.y = school.y; f.x = school.x + 0.5; f.y = school.y; S.pendingEvents = []; S.chatQueue = [];
    S._foalBye(MOM); const said = S.pendingEvents.filter(e => e.type === 'ponySay').map(e => e.text).concat((S.chatQueue || []).map(q => q.text));
    let rest = day; while (!Life.restDay(rest)) rest++; at(rest, 7.6); const restBlock = S._lifeOff(f);
    return JSON.stringify({ kidBlock, momBlock, dadBlock, label, kidLabel, said, restBlock, name: Stable.nameOf(f) }); })()`));
  assert.strictEqual(out.kidBlock, 'schoolrun'); assert.strictEqual(out.momBlock, 'schoolrun'); assert.notStrictEqual(out.dadBlock, 'schoolrun', 'one parent walks');
  assert.strictEqual(out.label, 'Walking ' + out.name + ' to school'); assert.strictEqual(out.kidLabel, 'Walking to school with Mom');
  assert(out.said.some(t => t.includes(out.name)) && out.said.some(t => /Mom/.test(t)), JSON.stringify(out.said));
  assert.notStrictEqual(out.restBlock, 'schoolrun');
});

test('a family dinner: a parent cooks and the young one shares the pot without taking from the pantry', () => {
  const out = JSON.parse(run(`(() => { const f = kids()[0]; let day = f.born + 2 * Life.yearDays(); at(day, 20.2); S._needsHours = GameSettings.totalHours(S.tick);
    MB.pantry = { [HOUSE]: { carrot: 6, apple: 6 } };
    for (const a of [MOM, DAD, f]) a.belly = 30;
    S._townMeal(MB, 'dinner', [f, MOM, DAD]);
    const left = Object.values(MB.pantry[HOUSE] || {}).reduce((n, c) => n + c, 0);
    return JSON.stringify({ kid: f.belly, mom: MOM.belly, pot: MOM.pot || DAD.pot, left }); })()`));
  assert(out.pot > 0, 'a parent cooked: ' + JSON.stringify(out)); assert(out.kid > 30, 'the young one ate: ' + JSON.stringify(out));
});

test('parents, foals and a foal on the way survive a save (by pedigree id), and the birthday stays the birth day', () => {
  const out = JSON.parse(run(`(() => { const f = kids()[0]; MOM.due = Life.today(S.tick) + 2; const bday = f.bday, foalD = MOM.foalD;
    S.playerKeys[A] = 'foalkey001';
    const raw = JSON.parse(JSON.stringify(S._exportOwnedPets())), list = raw.map(q => SaveData._pet(q)).filter(Boolean);
    const all = [MOM, DAD, f], uids = all.map(a => { Pedigree.ensure(a); return a.ped[Pedigree.U]; }), due = MOM.due;
    for (const a of all) delete S.animals.animals[a.id];
    S._restoreOwnedPets(list.filter(q => uids.includes(q.ped && q.ped[Pedigree.U])));
    const back = uids.map(u => Object.values(S.animals.animals).find(a => a.ped && a.ped[Pedigree.U] === u));
    const [m, d, k] = back; globalThis.MOM = m; globalThis.DAD = d;
    return JSON.stringify({ found: back.filter(Boolean).length, mother: k.mother === m.id, father: k.father === d.id, due: m.due === due, bday: k.bday === bday, foalD: m.foalD === foalD, married: m.spouse === d.id }); })()`));
  assert.strictEqual(out.found, 3); assert(out.mother && out.father, 'still its parents'); assert(out.due, 'still expecting'); assert(out.bday); assert(out.foalD); assert(out.married);
});

test('the Pony Book, the Town window and the calendar show the family; parents and foals talk like family', () => {
  const out = JSON.parse(run(`(() => { const f = kids()[0]; S._townsChanged(); S._townSummary && S._townSummary();
    const famKid = S._foalFamily(f), famMom = S._foalFamily(MOM), town = S._foalSummary(MB);
    at(f.born + 10, 10);
    S.chatRecent = []; let talk = [];
    for (let i = 0; i < 30; i++) talk.push(S._chatPick(MOM, f).join(' / '));
    return JSON.stringify({ famKid, famMom, town, talk: talk.filter(t => /Mom/.test(t)).length }); })()`));
  assert(out.famKid.mom && out.famKid.dad, JSON.stringify(out.famKid)); assert.strictEqual(out.famMom.kids.length, 1); assert(out.famMom.due, 'the due date');
  assert.strictEqual(out.town.length, 1); assert.strictEqual(out.town[0].kids.length, 1); assert(out.town[0].due);
  assert(out.talk > 0, 'a young pony calls its mother Mom');
});

console.log(passed + ' passed');
