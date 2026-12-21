'use strict';
/* TOOLS - town life (townLife.js, docs/AUTONOMOUS_TOWNS_ROADMAP.md M1):  node tools/test-life.js
 * ages in calendar years and stages; the daily schedule (work, meals, school, free time) and rest days; town ponies work only in work hours, seen
 * or not; the young and the old take no job; growing up is announced; the birth day survives a save. */
const assert = require('assert');
const { run } = require('./headless')();
let passed = 0;
const test = (name, fn) => { try { fn(); passed++; console.log('  ok   ' + name); } catch (e) { console.error('  FAIL ' + name + '\n       ' + (e.stack || e).split('\n').slice(0, 5).join('\n       ')); process.exitCode = 1; } };

run(`globalThis.S = new GameServer(777); globalThis.A = S.addPlayer(); globalThis.P = S.players[A];
  globalThis.at = (day, hour) => GameSettings.setClock(S.tick, day * 24 + hour);
  at(10, 10);
  globalThis.pony = (x, y) => { const a = S.animals.release('pony_earth', x, y, A, undefined, { level: 1 }); a.leashed = false; a.main = false; return a; };
  globalThis.steps = (n, keep) => { for (let i = 0; i < n; i++) { if (keep) { P.x = keep.x; P.y = keep.y; } S.step(); } };
  globalThis.far = () => { P.x = MB.x + 400; P.y = MB.y + 400; };
  globalThis.evs = (from, type) => S.pendingEvents.slice(from).filter(e => e.type === type);
  globalThis.MB = S._ensureTowns().meadows;
  globalThis.spotNear = (x, y, type, from = 3) => { x = Math.floor(x); y = Math.floor(y);
    for (let r = from; r < 40; r++) for (let dx = -r; dx <= r; dx++) for (let dy = -r; dy <= r; dy++) if ((Math.abs(dx) === r || Math.abs(dy) === r) && BuildSystem.canPlace(S.map, x + dx, y + dy, 'c', [], null, type).ok && !Projects.overlaps(S.map, type, x + dx, y + dy)) return [x + dx, y + dy];
    return null; };
  globalThis.build = (type, at) => { BuildSystem.place(S.map, at[0], at[1], type, 'c'); S.builtRev++; S._townOnBuilt(type, at[0], at[1], A); S.step(); return String(tileKey(at[0], at[1])); };
  globalThis.COT = build('pony_cottage', spotNear(MB.x, MB.y, 'pony_cottage', 6));
  globalThis.yr = Life.yearDays();
`);

test('the schedule: work, meals, school and free time, and rest days at the weekend', () => {
  const b = JSON.parse(run(`JSON.stringify({ w10: Life.blockAt('adult', 10, 0), w12: Life.blockAt('adult', 12.5, 0), w18: Life.blockAt('adult', 18, 0), w22: Life.blockAt('adult', 22, 0), w7: Life.blockAt('adult', 7, 0),
    sat10: Life.blockAt('adult', 10, 5), sun10: Life.blockAt('adult', 10, 6), mon10: Life.blockAt('adult', 10, 7),
    c10: Life.blockAt('child', 10, 0), c15: Life.blockAt('child', 15, 0), cs10: Life.blockAt('child', 10, 5), e10: Life.blockAt('elder', 10, 0), f10: Life.blockAt('foal', 10, 0) })`));
  assert.deepStrictEqual(b, { w10: 'work', w12: 'lunch', w18: 'free', w22: 'sleep', w7: 'breakfast', sat10: 'free', sun10: 'free', mon10: 'work', c10: 'school', c15: 'play', cs10: 'play', e10: 'free', f10: 'play' });
});

test('stages by age in calendar years', () => {
  const s = JSON.parse(run(`JSON.stringify([0, 0.5, 1, 3.9, 4, 15.9, 16, 30].map(y => Life.stageOfAge(y).id))`));
  assert.deepStrictEqual(s, ['foal', 'foal', 'child', 'child', 'adult', 'adult', 'elder', 'elder']);
  assert.strictEqual(run('yr'), run('Seasons.at(0).length * 4'));
});

test('a pony that moves into town gets an adult age (4 to 12 years), the same every time', () => {
  const out = run(`(() => { const a = pony(MB.x, MB.y + 2); globalThis.WK = a; S._townJoin(A, { animal: a.id, town: 'meadows', house: COT }); far(); steps(secondsToTicks(5) + 1);
    return { age: Life.ageYears(a, S.tick), stage: Life.stageOf(a, S.tick).id, again: Life.adultBorn(a.id, S.tick) === a.born, life: S._lifeSummary(a) }; })()`);
  assert(out.age >= 4 && out.age <= 12.01, String(out.age));
  assert.strictEqual(out.stage, 'adult'); assert(out.again);
  assert.strictEqual(out.life.stage, 'adult'); assert.strictEqual(out.life.stageName, 'Adult');
});

test('off screen, a town pony works in work hours and stops for lunch, the evening and the weekend', () => {
  const out = run(`(() => {
    S._ponyJob(A, { animal: WK.id, job: 'gather' }); far();
    const said = (day, hour) => { at(day, hour); WK.work.cycle = -1e9; WK.work.seen = -1e9; steps(secondsToTicks(1) + 1); return WK.work.st; };
    return { work: said(10, 10), lunch: said(10, 12.5), evening: said(10, 18), weekend: said(12, 10), monday: said(14, 10) };
  })()`);
  assert.strictEqual(out.lunch, 'Lunch break');
  assert.strictEqual(out.evening, 'Free time in the square');
  assert.strictEqual(out.weekend, 'Free time in the square');
  assert(!/Lunch|Free time/.test(out.work) && !/Lunch|Free time/.test(out.monday), out.work + ' / ' + out.monday);
});

test('a seen town pony walks home for lunch and to the square after work', () => {
  const out = run(`(() => {
    const h = Towns.home(S.map, COT);
    at(10, 12.2); WK.x = MB.x + 12; WK.y = MB.y + 12; WK.vx = WK.vy = 0;
    const d0 = Math.hypot(WK.x - h.doorX, WK.y - h.doorY);
    steps(secondsToTicks(6), { x: WK.x, y: WK.y - 3 });
    const d1 = Math.hypot(WK.x - h.doorX, WK.y - h.doorY), st = WK.work.st;
    at(10, 18); WK.x = MB.x + 14; WK.y = MB.y - 10; const s0 = Math.hypot(WK.x - MB.x, WK.y - MB.y);
    steps(secondsToTicks(6), { x: WK.x, y: WK.y + 3 });
    return { d0, d1, st, s0, s1: Math.hypot(WK.x - MB.x, WK.y - MB.y), st2: WK.work.st };
  })()`);
  assert(out.d1 < out.d0 - 1, `home: ${out.d0} -> ${out.d1}`); assert.strictEqual(out.st, 'Lunch break');
  assert(out.s1 < out.s0 - 1, `square: ${out.s0} -> ${out.s1}`); assert.strictEqual(out.st2, 'Free time in the square');
});

test('young ponies and elders take no job; a worker that is still a child loses it', () => {
  const out = run(`(() => {
    at(10, 10); far();
    const k = pony(MB.x + 1, MB.y + 2); S._townJoin(A, { animal: k.id, town: 'meadows', house: '-' }); k.born = Life.today(S.tick) - Math.round(2 * yr);
    const from = S.pendingEvents.length;
    S._ponyJob(A, { animal: k.id, job: 'wood' });
    const refused = !k.work, why = evs(from, 'notice').map(e => e.text).join(' | ');
    const e = pony(MB.x + 2, MB.y + 2); S._townJoin(A, { animal: e.id, town: 'meadows', house: '-' }); e.born = Life.today(S.tick) - Math.round(20 * yr);
    S._ponyJob(A, { animal: e.id, job: 'wood' });
    const w = pony(MB.x + 3, MB.y + 2); S._townJoin(A, { animal: w.id, town: 'meadows', house: '-' }); S._ponyJob(A, { animal: w.id, job: 'wood' });
    w.born = Life.today(S.tick) - Math.round(1.5 * yr); steps(secondsToTicks(5) + 1);
    globalThis.KID = k;
    return { refused, why, elder: !e.work, dropped: !w.work, kidLife: S._lifeSummary(k) };
  })()`);
  assert(out.refused, 'a child gets no job'); assert(/too young/.test(out.why), out.why);
  assert(out.elder, 'an elder gets no job'); assert(out.dropped, 'a child worker stops working');
  assert.strictEqual(out.kidLife.stage, 'child'); assert.strictEqual(out.kidLife.act, 'At school');
});

test('growing up is announced, a year at a time on the calendar', () => {
  const out = run(`(() => {
    far(); KID.born = Life.today(S.tick) - Math.round(4 * yr) + 1; KID.lifeStage = 'child';
    const from = S.pendingEvents.length; steps(secondsToTicks(5) + 1);
    const before = evs(from, 'notice').length;
    at(Life.today(S.tick) + 2, 10); const from2 = S.pendingEvents.length; steps(secondsToTicks(5) + 1);
    return { before, after: evs(from2, 'notice').map(e => e.text), stage: Life.stageOf(KID, S.tick).id };
  })()`);
  assert.strictEqual(out.before, 0);
  assert(out.after.some(t => /all grown up/.test(t)), out.after.join(' | '));
  assert.strictEqual(out.stage, 'adult');
});

test('volunteers only step in during work hours', () => {
  const out = run(`(() => {
    far(); MB.orders = [{ id: 1, kind: 'keep', goods: 'wood', count: 999, on: true }];
    const v = pony(MB.x + 4, MB.y + 2); S._townJoin(A, { animal: v.id, town: 'meadows', house: '-' }); steps(secondsToTicks(5) + 1);
    at(10, 18); S._orderVolunteers(MB); const evening = !!(v.work && v.work.volunteer);
    at(10, 10); S._orderVolunteers(MB); const morning = !!(v.work && v.work.volunteer);
    at(10, 18); S._orderVolunteers(MB); const released = !v.work;
    MB.orders = [];
    return { evening, morning, released };
  })()`);
  assert(!out.evening, 'no volunteering in the evening');
  assert(out.morning, 'volunteers in work hours');
  assert(out.released, 'goes home when work hours end');
});

test('the birth day survives a save', () => {
  const out = run(`(() => {
    S.playerKeys[A] = 'tester';
    const data = JSON.parse(JSON.stringify(SaveData.exportWorld(S))), clean = SaveData.sanitizeWorld ? SaveData.sanitizeWorld(data) : data;
    const pet = clean.pets.find(q => q.id === KID.id) || clean.pets.find(q => q.born === KID.born);
    return { born: pet && pet.born, want: KID.born };
  })()`);
  assert.strictEqual(out.born, out.want);
});

console.log(`\n${passed} passed${process.exitCode ? ', some FAILED' : ''}`);
