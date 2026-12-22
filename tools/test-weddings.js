'use strict';
/* TOOLS - weddings and households (townFamily.js, docs/AUTONOMOUS_TOWNS_ROADMAP.md M9):  node tools/test-weddings.js
 * sweethearts who have courted long enough and grown close get engaged on a date; the Bakery is asked for a cake; on the wedding day the town
 * throws a wedding party and at its start the couple marries; newlyweds move into a Family House (the town plans one if there is none free);
 * a missed wedding day ends in a quiet wedding; a married couple shares its food money; it all survives a save; the Town window and the pony
 * cards show it. */
const assert = require('assert');
const { run } = require('./headless')();
let passed = 0;
const test = (name, fn) => { try { fn(); passed++; console.log('  ok   ' + name); } catch (e) { console.error('  FAIL ' + name + '\n       ' + (e.stack || e).split('\n').slice(0, 8).join('\n       ')); process.exitCode = 1; } };

run(`globalThis.S = new GameServer(778); globalThis.A = S.addPlayer(); globalThis.P = S.players[A];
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
  globalThis.BAKERY = build('bakery', spotNear(MB.x, MB.y, 'bakery', 14));
  globalThis.townPony = (house, years = 6) => { const a = pony(); S._townJoin(A, { animal: a.id, town: 'meadows', house, quiet: true }); a.born = Life.today(S.tick) - Math.round(years * Life.yearDays()); a.belly = 90; return a; };
  globalThis.PA = townPony(COT); globalThis.PC = townPony(COT); globalThis.PB = townPony(COT2); globalThis.PD = townPony(COT2);
  globalThis.sex = (a, f) => { a.look = a.look.slice(); a.look[6] = f ? (a.look[6] | 0x80) : (a.look[6] & ~0x80); };
  sex(PA, true); sex(PB, false); sex(PC, true); sex(PD, false);                // (mares PA and PC, stallions PB and PD; PA lives with PC, PB with PD)
  globalThis.ALL = [PA, PB, PC, PD];
  globalThis.reset = () => { for (const a of ALL) { delete a.pals; delete a.heart; delete a.heartD; delete a.wed; delete a.mile; delete a.spouse; delete a.party; delete a.wedWear; } S.parties = {}; S.pendingEvents = []; MB.crafts = []; };
  globalThis.heard = () => JSON.stringify(S.pendingEvents.filter(e => e.type === 'notice').map(e => e.text));
  globalThis.setBond = (a, b, n) => { (a.pals = a.pals || {})[b.id] = n; (b.pals = b.pals || {})[a.id] = n; };
  globalThis.notes = () => JSON.stringify(S._townLog('meadows').notes);
  globalThis.court = (day) => { setBond(PA, PB, BOND.sweet - 1); at(day, 18); S._bondUp(PA, PB, 'chat'); };                 // (sweethearts from that day)
  globalThis.engage = (day) => { court(day - WED.court); setBond(PA, PB, WED.bond); at(day, 18); return S._wedPropose.call(Object.assign(Object.create(S), { _rand: () => 0 }), PA, PB); };
`);

test('sweethearts get engaged only once they have courted long enough and grown close; the wedding is set a few days on', () => {
  const out = run(`(() => {
    reset(); court(20);
    const sure = Object.assign(Object.create(S), { _rand: () => 0 });
    at(20, 18); setBond(PA, PB, 30); const tooSoon = sure._wedPropose(PA, PB);
    at(20 + WED.court, 18); setBond(PA, PB, WED.bond - 1); const tooFar = sure._wedPropose(PA, PB);
    setBond(PA, PB, WED.bond); const never = Object.assign(Object.create(S), { _rand: () => 0.99 })._wedPropose(PA, PB);
    S.pendingEvents = [];
    const yes = sure._wedPropose(PA, PB), today = Seasons.at(S.tick).day;
    return { tooSoon, tooFar, never, yes, wedA: PA.wed, wedB: PB.wed, today, mile: (PA.mile || []).map(m => m.k), heard: heard(), notes: notes(), crafts: MB.crafts.map(q => q.recipe + ':' + q.n), when: Households.dateOf(today + WED.ahead).name, chat: (S.chatQueue || []).map(c => c.text).join('|') };
  })()`);
  assert(!out.tooSoon, 'not on the day they became sweethearts'); assert(!out.tooFar, 'not before their bond is high enough'); assert(!out.never, 'by chance');
  assert(out.yes, 'engaged');
  assert.strictEqual(out.wedA, out.today + run('WED.ahead')); assert.strictEqual(out.wedB, out.wedA);
  assert(out.mile.includes('engaged'), 'on the calendar');
  assert(out.heard.includes('engaged') && out.heard.includes(out.when), out.heard);
  assert(out.notes.includes('got engaged'), out.notes);
  assert.strictEqual(JSON.stringify(out.crafts), JSON.stringify(['pie:1']), 'a level 1 Bakery makes an apple pie for it');
  assert(/Yes!/.test(out.chat), 'she says yes: ' + out.chat);
});

test('on the wedding day the town throws a wedding: decorations, wedding clothes, vows at the start, married, the cake from the stockpiles, a slice for a guest', () => {
  const out = run(`(() => {
    reset(); engage(30); const day = PA.wed;
    const g = S._needsGranary(MB)[0]; g.apple_pie = (g.apple_pie || 0) + 1; S.stockRev++;
    at(day, 7); S.partyDay = -1; S._partyTick && (S.tick += secondsToTicks(1) - S.tick % secondsToTicks(1)); S._partyTick();
    const P = S.parties.meadows, planned = P && { wedding: P.wedding, honorees: P.honorees.slice().sort() };
    const sum0 = S._townSummary ? null : null;
    at(day, 16.2); S.tick += secondsToTicks(1) - S.tick % secondsToTicks(1); P.came = {};
    P.phase = 'setup'; S._partyTick();
    const info = S._townsInfo ? null : null;
    const wear = { a: PA.wedWear, b: PB.wedWear };
    // a player comes to the wedding
    P.came = {}; S.players[A].x = P.x + 1; S.players[A].y = P.y + 1; const inv0 = S.inventories[A].count('cake_slice');
    S.tick += secondsToTicks(1); S._partyTick();
    const inv1 = S.inventories[A].count('cake_slice');
    return { planned, ids: [PA.id, PB.id].sort(), married: PA.spouse === PB.id && PB.spouse === PA.id, heart: PA.heart || PB.heart || null, wed: PA.wed || PB.wed || null,
      mile: (PA.mile || []).map(m => m.k), cake: P.cake, pie: g.apple_pie || 0, heard: heard(), wear, slice: inv1 - inv0, honorWed: S.parties.meadows && S.parties.meadows.married };
  })()`);
  assert(out.planned && out.planned.wedding, 'a wedding party planned in the morning');
  assert.strictEqual(JSON.stringify(out.planned.honorees), JSON.stringify(out.ids));
  assert(out.married, 'married at the start of the party'); assert.strictEqual(out.heart, null); assert.strictEqual(out.wed, null);
  assert(out.mile.includes('married'));
  assert.strictEqual(out.cake, 'apple_pie', 'the Bakery\'s pie out of the stockpiles'); assert.strictEqual(out.pie, 0);
  assert(/wedding day/.test(out.heard) && /married/.test(out.heard), out.heard);
  assert.strictEqual(JSON.stringify(out.wear), JSON.stringify({ a: 'dress_wedding', b: 'garb_suit' }), 'a gown for the bride, a suit for the groom');
  assert.strictEqual(out.slice, 1, 'a guest gets a slice of cake');
  assert(/came to the wedding/.test(out.heard) && /apple pie/.test(out.heard), out.heard);
});

test('newlyweds move into a free Family House; with none, the town plans one and they move in once it is built', () => {
  const out = run(`(() => {
    reset();
    for (const k of Object.keys(S.map.projects || {})) delete S.map.projects[k];
    const builder = townPony('-'); builder.work = { job: 'build' };
    PC.town.house = '';                                                  // (a bed free in PA's cottage)
    S._wedMarry(PA, PB, true);
    const sharing = PA.town.house === PB.town.house, planned = Object.values(S.map.projects || {}).filter(p => p.type === 'family_house').length, n1 = notes();
    const proj = Object.values(S.map.projects).find(p => p.type === 'family_house');
    delete S.map.projects[tileKey(proj.tx, proj.ty)];
    const FH = build('family_house', [proj.tx, proj.ty]);
    at(45, 7); S._wedPlan(45);
    const moved = PA.town.house === FH && PB.town.house === FH, home = PA.home;
    const fam = S._wedFamily(MB, FH), hh = Households.of(S, MB).find(h => h.home === FH);
    delete builder.work; delete S.animals.animals[builder.id]; PC.town.house = COT;
    return { sharing, planned, n1, moved, door: home && Math.abs(home.x - Towns.home(S.map, FH).doorX) < 0.01, fam, members: hh && hh.members.length, couple: !!(hh && hh.couple), heard: heard(), na: Stable.nameOf(PA), nb: Stable.nameOf(PB) };
  })()`);
  assert(out.sharing, 'together at once, in whichever home had a bed');
  assert.strictEqual(out.planned, 1, 'the town planned a Family House');
  assert(out.moved && out.door, 'they moved in once it was built');
  assert.strictEqual(out.fam, out.na + ' & ' + out.nb);
  assert.strictEqual(out.members, 2); assert(out.couple, 'a household');
  assert(/moved into a Family House/.test(out.heard), out.heard);
});

test('a missed wedding day ends in a quiet wedding the next morning; married ponies never court anyone else', () => {
  const out = run(`(() => {
    reset(); engage(60); const day = PA.wed;
    at(day + 1, 7); S._wedPlan(day + 1);
    const married = PA.spouse === PB.id, said = heard();
    setBond(PA, PD, 30); setBond(PC, PB, 30);
    return { married, said, court: S._friendsCanCourt(PA, PD) || S._friendsCanCourt(PC, PB), party: !!S.parties.meadows };
  })()`);
  assert(out.married, 'married'); assert(/quiet wedding/.test(out.said), out.said);
  assert(!out.court, 'a married pony does not court'); assert(!out.party, 'no party for a missed day');
});

test('a married couple sharing a home shares its food money; a single pony with no money cannot pay', () => {
  const out = run(`(() => {
    reset(); S._wedMarry(PA, PB, true); PA.town.house = PB.town.house = COT;
    PA.purse = 0; PA.savings = 0; PB.purse = 10; PB.savings = 0; PC.purse = 0; PC.savings = 0;
    const money = S._marketMoney(PA, MB), paid = S._marketPay(PA, MB, 4), single = S._marketPay(PC, MB, 4);
    PB.town.house = COT2; const apart = S._marketMoney(PA, MB);
    return { money, paid, single, pb: PB.purse, pa: PA.purse, apart };
  })()`);
  assert.strictEqual(out.money, 10); assert(out.paid, "paid with the spouse's money"); assert.strictEqual(out.pb, 6); assert.strictEqual(out.pa, 0);
  assert(!out.single, 'a single pony with no money'); assert.strictEqual(out.apart, 0, 'only under one roof');
});

test('marriages, engagements and when courting began survive a save (by pedigree id)', () => {
  const out = run(`(() => {
    reset(); S._wedMarry(PA, PB, true); setBond(PC, PD, BOND.sweet - 1); at(70, 18); S._bondUp(PC, PD, 'chat'); PC.wed = PD.wed = 80;
    S.playerKeys[A] = 'wedkey0001';
    const raw = JSON.parse(JSON.stringify(S._exportOwnedPets())), list = raw.map(q => SaveData._pet(q)).filter(Boolean);
    const uids = ALL.map(a => a.ped[Pedigree.U]), heartD = PC.heartD;
    for (const a of ALL) delete S.animals.animals[a.id];
    S._restoreOwnedPets(list.filter(q => uids.includes(q.ped && q.ped[Pedigree.U])));
    const back = uids.map(u => Object.values(S.animals.animals).find(a => a.ped && a.ped[Pedigree.U] === u));
    globalThis.ALL = back; [globalThis.PA, globalThis.PB, globalThis.PC, globalThis.PD] = back;
    const [a, b, c, d] = back;
    return { found: back.filter(Boolean).length, married: a.spouse === b.id && b.spouse === a.id, engaged: c.heart === d.id && c.wed === 80 && d.wed === 80, heartD: c.heartD === heartD };
  })()`);
  assert.strictEqual(out.found, 4); assert(out.married, 'still married'); assert(out.engaged, 'still engaged, same day'); assert(out.heartD, 'courting since the same day');
});

test("the Town window shows the married, the engaged, a wedding today and each family's home; pony cards and the calendar show them too", () => {
  const fs = require('fs');
  run(fs.readFileSync(__dirname + '/../public/js/client/ui/townUI.js', 'utf8') + '\n;globalThis.TownUI = TownUI; 0');
  run(fs.readFileSync(__dirname + '/../public/js/client/ui/vitalsUI.js', 'utf8') + '\n;globalThis.SeasonUI = SeasonUI; 0');
  const out = run(`(() => {
    const W = S._wedSummary(MB), F = S._friendsSummary(MB);
    const html = TownUI.prototype._friends.call({}, { friends: F, weddings: W });
    const card = S.animals.friendsOf(PA), cardC = S.animals.friendsOf(PC);
    const texts = ['wedding', 'married', 'engaged'].map(k => SeasonUI.mileText({ k, a: 'X', b: 'Y' }));
    return { W, html, card, cardC, na: Stable.nameOf(PA), nb: Stable.nameOf(PB), texts };
  })()`);
  assert.strictEqual(out.W.married.length, 1); assert.strictEqual(out.W.engaged.length, 1);
  assert(out.html.includes('married') && out.html.includes('wedding on'), out.html);
  assert.strictEqual((out.html.match(/\u{1F495}/gu) || []).length, 0, 'the engaged pair is not listed twice');
  assert.strictEqual(out.card.spouse, out.nb);
  assert(out.cardC.wed && out.cardC.wed.name, "the engaged pony's card has its wedding date");
  assert.strictEqual(JSON.stringify(out.texts), JSON.stringify(["\u{1F492} X and Y's wedding", '\u{1F48D} X and Y got married', '\u{1F48D} X and Y got engaged']));
});

console.log(`\n${passed} passed`);
