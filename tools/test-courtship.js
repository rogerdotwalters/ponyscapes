'use strict';
/* TOOLS - friendships and courtship (townFriends.js, docs/AUTONOMOUS_TOWNS_ROADMAP.md M8):  node tools/test-courtship.js
 * town ponies grow closer chatting in their free time, playing, working and eating dinner at home; bonds have levels (acquaintance, friend,
 * best friend) with milestones on the calendar; two grown single ponies who are not close family become sweethearts and go on dates in their
 * free time; it all survives a save; the Town window shows it. */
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
  globalThis.spotNear = (x, y, type, from = 3) => { x = Math.floor(x); y = Math.floor(y);
    for (let r = from; r < 40; r++) for (let dx = -r; dx <= r; dx++) for (let dy = -r; dy <= r; dy++) if ((Math.abs(dx) === r || Math.abs(dy) === r) && BuildSystem.canPlace(S.map, x + dx, y + dy, 'c', [], null, type).ok && !Projects.overlaps(S.map, type, x + dx, y + dy)) return [x + dx, y + dy];
    return null; };
  globalThis.build = (type, at) => { BuildSystem.place(S.map, at[0], at[1], type, 'c'); S.builtRev++; S._townOnBuilt(type, at[0], at[1], A); S.step(); return String(tileKey(at[0], at[1])); };
  globalThis.COT = build('pony_cottage', spotNear(MB.x, MB.y, 'pony_cottage', 6));
  globalThis.COT2 = build('pony_cottage', spotNear(MB.x, MB.y, 'pony_cottage', 12));
  globalThis.townPony = (house, years = 6) => { const a = pony(); S._townJoin(A, { animal: a.id, town: 'meadows', house, quiet: true }); a.born = Life.today(S.tick) - Math.round(years * Life.yearDays()); a.belly = 90; return a; };
  globalThis.PA = townPony(COT); globalThis.PB = townPony(COT); globalThis.PC = townPony(COT2); globalThis.PD = townPony(COT2);
  globalThis.sex = (a, f) => { a.look = a.look.slice(); a.look[6] = f ? (a.look[6] | 0x80) : (a.look[6] & ~0x80); };
  sex(PA, true); sex(PB, false); sex(PC, true); sex(PD, false);                // (mares PA and PC, stallions PB and PD)
  globalThis.ALL = [PA, PB, PC, PD];
  globalThis.reset = () => { for (const a of ALL) { delete a.pals; delete a.heart; delete a.mile; delete a.spouse; } S.pendingEvents = []; };
  globalThis.heard = () => JSON.stringify(S.pendingEvents.filter(e => e.type === 'notice').map(e => e.text));
  globalThis.bond = (a, b) => (a.pals || {})[b.id] || 0;
  globalThis.setBond = (a, b, n) => { (a.pals = a.pals || {})[b.id] = n; (b.pals = b.pals || {})[a.id] = n; };
  globalThis.notes = () => JSON.stringify(S._townLog('meadows').notes);
`);

test('bond levels: acquaintance, friend, best friend', () => {
  const out = run(`[0, 1, 5, 6, 11, 12, 30].map(n => (Friends.level(n) || { id: '' }).id)`);
  assert.deepStrictEqual(Array.from(out), ['', 'acquaintance', 'acquaintance', 'friend', 'friend', 'best', 'best']);
});

test('in their free time ponies chat in the square and grow closer, both ways', () => {
  const out = run(`(() => {
    reset(); at(10, 18);                                     // (a Thursday evening: free time)
    for (let i = 0; i < 6; i++) S._friendsHour(18);
    const pairs = []; for (let i = 0; i < ALL.length; i++) for (let j = i + 1; j < ALL.length; j++) pairs.push([bond(ALL[i], ALL[j]), bond(ALL[j], ALL[i])]);
    return { pairs, block: S._lifeBlock(PA) };
  })()`);
  assert.strictEqual(out.block, 'free');
  const total = out.pairs.reduce((n, [x]) => n + x, 0);
  assert(out.pairs.every(([x, y]) => x === y), 'the same both ways');
  assert(total >= 6, 'they talked: ' + JSON.stringify(out.pairs));
});

test('ponies who share a home grow closer over dinner; at work, ponies on the same job do', () => {
  const out = run(`(() => {
    reset(); at(10, 20);
    S._friendsHour(20);
    const dinner = { ab: bond(PA, PB), cd: bond(PC, PD), ac: bond(PA, PC) };
    reset(); S._palUp(PA, PC);
    return { dinner, work: bond(PA, PC) };
  })()`);
  assert.strictEqual(out.dinner.ab, 1); assert.strictEqual(out.dinner.cd, 1); assert.strictEqual(out.dinner.ac, 0, 'not across homes');
  assert.strictEqual(out.work, 1);
});

test('a new friend or best friend is a milestone: a bubble, a calendar note for both, and news for best friends', () => {
  const out = run(`(() => {
    reset(); at(10, 18); S.pendingEvents = [];
    setBond(PA, PC, 5); S._bondUp(PA, PC, 'chat');
    const friend = { a: JSON.parse(JSON.stringify(PA.mile)), c: JSON.parse(JSON.stringify(PC.mile)), said: S.pendingEvents.filter(e => e.type === 'ponySay').map(e => e.text) };
    setBond(PA, PC, 11); S._bondUp(PA, PC, 'chat');
    const when = Seasons.at(S.tick);
    return { friend, best: PA.mile[1], notice: heard(), notes: notes(), when: { s: when.index, y: when.year, d: when.dayInSeason }, nameC: Stable.nameOf(PC) };
  })()`);
  assert.strictEqual(out.friend.a.length, 1); assert.strictEqual(out.friend.a[0].k, 'friend'); assert.strictEqual(out.friend.a[0].w, out.nameC);
  assert.strictEqual(out.friend.c[0].k, 'friend');
  assert.deepStrictEqual([out.friend.a[0].s, out.friend.a[0].y, out.friend.a[0].d], [out.when.s, out.when.y, out.when.d], 'dated for the calendar');
  assert(out.friend.said.some(t => /friend now/.test(t)), 'a bubble: ' + out.friend.said);
  assert.strictEqual(out.best.k, 'best');
  assert(/best friends now/.test(out.notice), 'you hear: ' + out.notice);
  assert(/became best friends/.test(out.notes), 'the town log: ' + out.notes);
});

test('a grown, single mare and stallion who are close enough become sweethearts; two mares or two stallions, children, the married, the taken and close family do not', () => {
  const out = run(`(() => {
    const court = (a, b) => { setBond(a, b, BOND.sweet - 1); S._bondUp(a, b, 'chat'); return a.heart === b.id && b.heart === a.id; };
    reset(); const yes = court(PA, PB), notice = heard();
    const taken = court(PA, PC);                                                                     // (PA is PB's sweetheart)
    reset(); PC.spouse = 'someone'; const married = court(PC, PD);
    reset(); const born = PD.born; PD.born = Life.today(S.tick) - Life.yearDays() * 2; const child = court(PC, PD); PD.born = born;
    reset();
    const pa = Pedigree.ensure(PA), pb = Pedigree.ensure(PB);                                         // (PC and PD: full siblings, foals of PA and PB)
    const pc0 = PC.ped, pd0 = PD.ped;
    PC.ped = Pedigree.foalNode(Math.random, PA, PB, Stable.nameOf(PC), 'f'); PD.ped = Pedigree.foalNode(Math.random, PA, PB, Stable.nameOf(PD), 'm');
    const siblings = court(PC, PD), kin = S._friendsKin(PC, PD);
    PC.ped = pc0; PD.ped = pd0;
    reset(); const strangers = court(PC, PD), mile = PC.mile && PC.mile.map(m => m.k);
    reset(); const mares = court(PA, PC), stallions = court(PB, PD);
    return { yes, notice, taken, married, child, siblings, kin, strangers, mares, stallions, mile };
  })()`);
  assert(out.yes, 'sweethearts'); assert(/sweethearts/.test(out.notice), out.notice);
  assert(!out.taken, 'one sweetheart each'); assert(!out.married, 'not the married'); assert(!out.child, 'not a young pony');
  assert(!out.siblings && out.kin >= 0.25, 'not brother and sister: kinship ' + out.kin);
  assert(out.strangers, 'two unrelated ponies can');
  assert(!out.mares && !out.stallions, 'only a mare and a stallion');
  assert(out.mile.includes('sweetheart'), 'on the calendar');
});

test('sweethearts go on dates in their free time: every rest day, some weekday evenings; dates grow their bond', () => {
  const out = run(`(() => {
    reset(); setBond(PA, PB, BOND.sweet - 1); S._bondUp(PA, PB, 'chat');
    at(12, 18);                                                                                      // (a Saturday evening)
    const da = S._friendsDate(PA), db = S._friendsDate(PB), spot = S._lifeSpot(PA, 'free'), act = S._lifeSummary(PA).act;
    const b0 = bond(PA, PB); S._friendsHour(18); const b1 = bond(PA, PB);
    let weekdays = 0, dates = 0;
    for (let d = 14; d < 14 + 35; d++) { if (Life.restDay(d)) continue; at(d, 18); weekdays++; if (S._friendsDate(PA)) dates++; }
    at(12, 10); const morning = !!S._friendsDate(PA);                                               // (a rest day morning is free time too)
    at(15, 10); const work = !!S._friendsDate(PA);
    return { da: da && { kind: da.kind, x: da.spot.x, y: da.spot.y, w: da.with.id }, db: db && { kind: db.kind, x: db.spot.x, y: db.spot.y }, spot, act, b0, b1, weekdays, dates, morning, work, idB: PB.id };
  })()`);
  assert(out.da && out.db, 'a date on a rest day');
  assert.strictEqual(out.da.w, out.idB); assert.strictEqual(out.da.kind, out.db.kind, 'the same date for both');
  assert(Math.abs(out.da.x - out.db.x) > 1 && Math.abs(out.da.y - out.db.y) < 0.01, 'side by side');
  assert(Math.abs(out.spot.x - out.da.x) < 0.01, 'its free time takes it there (townLife.js)');
  assert(/On a date with/.test(out.act), out.act);
  assert.strictEqual(out.b1, Math.min(30, out.b0 + 1));
  assert(out.dates > 0 && out.dates < out.weekdays, `some weekday evenings: ${out.dates} of ${out.weekdays}`);
  assert(out.morning, 'a rest day is free all day'); assert(!out.work, 'not in work hours');
});

test('friends and sweethearts survive a save (by pedigree id: the animal ids change)', () => {
  const out = run(`(() => {
    reset(); setBond(PA, PB, BOND.sweet - 1); S._bondUp(PA, PB, 'chat'); setBond(PA, PC, 8); setBond(PC, PD, 3);
    S.playerKeys[A] = 'friendkey001';
    const raw = JSON.parse(JSON.stringify(S._exportOwnedPets())), list = raw.map(q => SaveData._pet(q)).filter(Boolean);
    const names = ALL.map(a => Stable.nameOf(a)), uids = ALL.map(a => a.ped[Pedigree.U]);
    for (const a of ALL) delete S.animals.animals[a.id];
    S._restoreOwnedPets(list.filter(q => uids.includes(q.ped && q.ped[Pedigree.U])));
    const back = uids.map(u => Object.values(S.animals.animals).find(a => a.ped && a.ped[Pedigree.U] === u));
    const [a, b, c, d] = back;
    globalThis.ALL = back; [globalThis.PA, globalThis.PB, globalThis.PC, globalThis.PD] = back;
    return { found: back.filter(Boolean).length, sweet: a.heart === b.id && b.heart === a.id, ab: bond(a, b), ac: bond(a, c), ca: bond(c, a), cd: bond(c, d), mile: (a.mile || []).map(m => m.k), newIds: a.id !== undefined };
  })()`);
  assert.strictEqual(out.found, 4);
  assert(out.sweet, 'still sweethearts');
  assert.strictEqual(out.ab, run('BOND.sweet')); assert.strictEqual(out.ac, 8); assert.strictEqual(out.ca, 8); assert.strictEqual(out.cd, 3);
  assert(out.mile.includes('sweetheart'), 'the calendar notes too');
});

test('the Town window shows friends and sweethearts, and each pony card its sweetheart and friends', () => {
  const fs = require('fs');
  run(fs.readFileSync(__dirname + '/../public/js/client/ui/townUI.js', 'utf8') + '\n;globalThis.TownUI = TownUI; 0');
  const out = run(`(() => {
    const sum = S._friendsSummary(MB);
    at(12, 18); const sumDate = S._friendsSummary(MB);
    const html = TownUI.prototype._friends.call({}, { friends: sumDate });
    const pet = S.animals.friendsOf(PA), petC = S.animals.friendsOf(PC);
    return { sum, html, pet, petC, nameB: Stable.nameOf(PB), nameA: Stable.nameOf(PA) };
  })()`);
  assert.strictEqual(out.sum.couples.length, 1); assert.strictEqual(out.sum.friends, 1);
  assert(out.html.includes(out.nameA) && out.html.includes(out.nameB) && /on (a picnic|a walk|the sunset)/.test(out.html), out.html);
  assert(/1 pair of friends/.test(out.html), out.html);
  assert.strictEqual(out.pet.heart, out.nameB); assert(['picnic', 'walk', 'sunset'].includes(out.pet.date), 'on a date: ' + out.pet.date);
  assert(out.petC.friends.includes(out.nameA), 'PA is a friend of PC');
});

test('friends free at the same time hang out together in a little circle; strangers each go their own way', () => {
  const out = run(`(() => {
    reset(); at(10, 18); S._hangMemo = null;
    setBond(PA, PC, 8); setBond(PC, PD, 7);                   // (PA and PD are not friends, but both are PC's: one circle of three)
    const g = [PA, PC, PD].map(x => S._lifeSpot(x, 'free')), lone = S._lifeSpot(PB, 'free');
    const mid = g[0].face, d = (p, q) => Math.hypot(p.x - q.x, p.y - q.y);
    const label = S._friendsHangLabel(PA), sumLabel = S._lifeSummary(PC).act;
    setBond(PA, PC, 3); S._hangMemo = null;                   // (only acquaintances now)
    const after = S._lifeSpot(PA, 'free');
    return { same: g.every(x => x.face && d(x.face, mid) < 0.01), close: g.every(x => d(x, mid) < 2), apart: d(g[0], g[1]) > 0.5 && d(g[1], g[2]) > 0.5, lone: !lone.face, label, sumLabel, after: !after.face };
  })()`);
  assert(out.same, 'one circle round one middle'); assert(out.close, 'standing close to it'); assert(out.apart, 'side by side, not on top of each other');
  assert(out.lone, 'a pony with no friend free wanders on its own');
  assert(/Hanging out with/.test(out.label) && /Hanging out with/.test(out.sumLabel), 'the Town window says so: ' + out.label + ' / ' + out.sumLabel);
  assert(out.after, 'acquaintances do not');
});

console.log(passed + ' passed');
