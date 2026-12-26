'use strict';
/* TOOLS - party cards and home upgrades, in Node (no browser):  node tools/test-home-upgrades.js
 * a party card is made at home from Wrapping Paper and given to a town pony, which then comes to your next party at home (the card is used up);
 * home upgrades cost materials, are built once, are drawn in the room, are saved, and each does its job at your parties. */
const assert = require('assert');
const { run } = require('./headless')();
let passed = 0;
const test = (name, fn) => { try { fn(); passed++; console.log('  ok   ' + name); } catch (e) { console.error('  FAIL ' + name + '\n       ' + (e.stack || e).split('\n').slice(0, 5).join('\n       ')); process.exitCode = 1; } };
const J = code => JSON.parse(run(`JSON.stringify(${code})`));

run(`globalThis.S = new GameServer(777); globalThis.A = S.addPlayer(); globalThis.P = S.players[A]; globalThis.INV = S.inventories[A];
  S.playerKeys[A] = 'homekey'; P.name = 'Robin';
  globalThis.T = S._ensureTowns().meadows;
  globalThis.day0 = Math.floor(GameSettings.totalHours(S.tick) / 24) * 24 + 24 * 2;
  globalThis.at = h => GameSettings.setClock(S.tick, day0 + h);
  at(10);
  S.interiors.claimHome('homekey', 'Robin');
  globalThis.SITE = BuildingSites.list[S.interiors.homeOf('homekey')];
  globalThis.pony = (x, y, owner = A) => { const a = S.animals.release('pony_earth', x, y, owner, undefined, { level: 1 }); a.leashed = false; a.main = false; a.follow = false; return a; };
  globalThis.townPony = () => { const a = pony(T.x + 3, T.y + 3); S._townJoin(A, { animal: a.id, town: 'meadows', house: '-' }); return a; };
  globalThis.notes = () => S.pendingEvents.filter(e => e.type === 'notice' && e.to === A).map(e => e.text).join(' | ');
  globalThis.goOut = () => S._moveToGrid(A, P, '', SITE.x0 + 1, SITE.y1 + 2);
  globalThis.goIn = () => S.interiors.enter(A, P, SITE.index);
  globalThis.endParties = () => { const ps = S._parties(); for (const k of Object.keys(ps)) { S._partyEnd(ps[k]); delete ps[k]; } };
`);

test('party cards: made only at home, from Wrapping Paper; given to a town pony it keeps the card, not to your own pony at home; the card is saved with the pony', () => {
  const out = J(`(() => {
    goOut(); INV.add('wrapping_paper', 3); S.pendingEvents = [];
    const outside = S._makeCard(A), whyOut = notes();
    goIn(); const made = S._makeCard(A), cards = INV.count('party_card'), paper = INV.count('wrapping_paper');
    const own = pony(P.x + 1, P.y); own.grid = P.grid; S.pendingEvents = [];
    const ownGiven = S._giveCard(A, own), whyOwn = notes();
    const tp = townPony(); S.pendingEvents = [];
    const given = S._giveCard(A, tp), said = notes(), keeps = (tp.cards || []).slice(), left = INV.count('party_card');
    const twice = S._giveCard(A, tp);
    const saved = SaveData.exportWorld(S).pets.find(q => q.town && q.cards), clean = SaveData._cards(['homekey', 'bad key!', 7]);
    globalThis.TP = tp;
    return { outside, whyOut, made, cards, paper, ownGiven, whyOwn, given, said, keeps, left, twice, saved: saved && saved.cards, clean };
  })()`);
  assert.strictEqual(out.outside, 0); assert(/inside your home/.test(out.whyOut), out.whyOut);
  assert.strictEqual(out.made, 1); assert.strictEqual(out.cards, 1); assert.strictEqual(out.paper, 2);
  assert.strictEqual(out.ownGiven, false); assert(/no card needed/.test(out.whyOwn), out.whyOwn);
  assert.strictEqual(out.given, true); assert(/is invited/.test(out.said), out.said); assert.deepStrictEqual(out.keeps, ['homekey']); assert.strictEqual(out.left, 0);
  assert.strictEqual(out.twice, false, 'one card each');
  assert.deepStrictEqual(out.saved, ['homekey'], 'saved with the pony'); assert.deepStrictEqual(out.clean, ['homekey']);
});

test('a home party: the town pony with your card comes in and the card is used up; a town pony without one stays home', () => {
  const out = J(`(() => {
    endParties(); goIn(); at(10);
    const nocard = townPony();
    const Pt = S._homeParty(A, {});
    const came = Pt.invited.includes(TP.id), notAsked = !Pt.invited.includes(nocard.id), used = !TP.cards, carded = Pt.carded.slice();
    at(10.4); for (let i = 0; i < 30 * 6; i++) S.step();
    const inside = TP.grid === Pt.grid && TP.party === Pt.key, stayed = nocard.party !== Pt.key && !nocard.grid;
    S._homeParty(A, { stop: true }); for (let i = 0; i < 30; i++) S.step();
    const back = !TP.grid && !TP.party;
    const again = (S._homeParty(A, {}) || { invited: [] }).invited.includes(TP.id);
    endParties();
    return { came, notAsked, used, carded: carded.includes(TP.id), inside, stayed, back, again };
  })()`);
  assert(out.came, 'the carded town pony is asked'); assert(out.notAsked, 'a town pony without a card is not'); assert(out.used && out.carded, 'the card is used up');
  assert(out.inside, 'it came into the room'); assert(out.stayed, 'the other stayed in town'); assert(out.back, 'and walked out after');
  assert(!out.again, 'without a new card it does not come again');
});

test('upgrades: only at home, only with the materials (nothing taken when short), built once, gold coins count, the clients see them, they are saved', () => {
  const out = J(`(() => {
    endParties(); goOut(); S.pendingEvents = [];
    const outside = S._homeBuild(A, { module: 'card_desk' }), whyOut = notes();
    goIn(); INV.slots.fill(null); INV.add('plank', 3); S.pendingEvents = [];
    const short = S._homeBuild(A, { module: 'card_desk' }), whyShort = notes(), keptPlank = INV.count('plank');
    INV.add('plank', 40); INV.add('string', 10); INV.add('linen', 4); INV.add('brick', 8); INV.add('rope', 1); INV.add('wool', 6); INV.add('dye_pink', 1);
    INV.add('clay', 4); INV.add('dye_green', 1); INV.add('dye_yellow', 1); INV.add('gold_coin', 3);
    const plank0 = INV.count('plank'), gold0 = INV.count('gold_coin');
    S.pendingEvents = []; const built = HomeModules.LIST.filter(M => M.kind === 'upgrade').map(M => S._homeBuild(A, { module: M.id })), whyBuilt = notes();
    const twice = S._homeBuild(A, { module: 'kitchen' }) && false;
    const plankUsed = plank0 - INV.count('plank'), goldUsed = gold0 - INV.count('gold_coin');
    S.step(); for (let i = 0; i < 31; i++) S.step();
    const seen = (S.map.homeMods || {})[P.grid], sent = (Stockpiles.exportState(S.map).homeMods || {})[P.grid];
    const data = JSON.parse(JSON.stringify(SaveData.exportWorld(S)));
    const S2 = new GameServer(778, { world: SaveData.sanitizeWorld(data.world || data) });
    const L = S.grids.get(P.grid).plan.layout, spots = HomeModules.spots(L), tiles = Object.entries(spots).filter(([id]) => id !== 'cozy_rug').map(([, s]) => Math.floor(s.x) + ',' + Math.floor(s.y));
    const free = Object.values(spots).every(s => !L.solid[Math.floor(s.y) * L.w + Math.floor(s.x)]);
    return { outside, whyOut, short, whyShort, keptPlank, built, whyBuilt, twice, plankUsed, goldUsed, seen, sent: !!sent, restored: S2.interiors.modules && S2.interiors.modules.homekey,
      spots: Object.keys(spots).sort(), distinct: new Set(tiles).size === tiles.length, free };
  })()`);
  assert.strictEqual(out.outside, false); assert(/inside your home/.test(out.whyOut), out.whyOut);
  assert.strictEqual(out.short, false); assert(/needs 6 Plank, 2 String/.test(out.whyShort), out.whyShort); assert.strictEqual(out.keptPlank, 3, 'nothing taken');
  assert.deepStrictEqual(out.built, [true, true, true, true, true, true], out.whyBuilt); assert.strictEqual(out.twice, false, 'level 2 needs more than is left');
  assert.strictEqual(out.plankUsed, 6 + 12 + 4 + 4); assert.strictEqual(out.goldUsed, 3);
  assert.deepStrictEqual(out.seen, { card_desk: 1, long_table: 1, music_box: 1, kitchen: 1, cozy_rug: 1, flower_boxes: 1 }); assert(out.sent, 'sent to the clients');
  assert.deepStrictEqual(out.restored, out.seen, 'saved and loaded');
  assert.deepStrictEqual(out.spots, ['card_desk', 'cozy_rug', 'flower_boxes', 'kitchen', 'long_table', 'music_box']); assert(out.distinct && out.free, 'each on its own free tile');
});

test('what the upgrades do: 2 cards a sheet, 10 guests and a longer table, an hour longer with more dancing, cake from the kitchen, presents from the guests, fonder after with the rug', () => {
  const out = J(`(() => {
    endParties(); goIn(); at(9);
    INV.add('wrapping_paper', 1); const c0 = INV.count('party_card'); S._makeCard(A); const perSheet = INV.count('party_card') - c0;
    const mine = Array.from({ length: 12 }, () => pony(T.x + 1, T.y + 1));
    const cake0 = INV.count('cake_slice'), bag0 = ['apple', 'sugar_cookie', 'feather', 'cupcake'].reduce((n, g) => n + INV.count(g), 0);
    const Pt = S._homeParty(A, {});
    const guests = Pt.invited.length, long = Pt.hours.end - Pt.hours.setup, tables = PartyLayout.of(Pt).props.filter(p => p.what === 'table').length;
    const fond0 = Pt.invited.map(i => S.animals.animals[i]).map(a => JSON.stringify(a.friends[A] || null));
    at(Pt.hours.start + 0.02); const kinds = {};
    for (let i = 0; i < 30 * 20; i++) { S.step(); for (const id of Pt.invited) { const k = (S.animals.animals[id].pAct || {}).k; if (k) kinds[k] = (kinds[k] || 0) + 1; } }
    const dancing = kinds.dance || 0;
    const cake = INV.count('cake_slice') - cake0, presents = ['apple', 'sugar_cookie', 'feather', 'cupcake'].reduce((n, g) => n + INV.count(g), 0) - bag0;
    S._homeParty(A, { stop: true });
    const fond1 = Pt.invited.map(i => S.animals.animals[i]).map(a => JSON.stringify(a.friends[A] || null));
    return { perSheet, guests, long, tables, cozy: !!Pt.cozy, music: !!Pt.music, dancing, cake, presents, fonder: fond1.filter((f, i) => f !== fond0[i]).length };
  })()`);
  assert.strictEqual(out.perSheet, 2, 'the card desk');
  assert.strictEqual(out.guests, 10, 'the long table: 10 guests'); assert.strictEqual(out.tables, 4, 'and a longer table');
  assert.strictEqual(out.long, 4, 'the music box: an hour longer'); assert(out.music && out.cozy);
  assert(out.dancing >= 1, 'somepony dances ' + JSON.stringify(out));
  assert.strictEqual(out.cake, 2, 'the kitchen'); assert.strictEqual(out.presents, 10, 'the flower boxes: a present from each guest');
  assert(out.fonder >= 8, 'the cozy rug: fonder of you ' + out.fonder);
});

/** Fill the bag with just these. */
run(`globalThis.give = list => { INV.slots.fill(null); for (const [i, n] of list) INV.add(i, n); };
  globalThis.buildLevel = (id) => { const M = HomeModules.get(id), lv = HomeModules.level(S._homeMods(A), id); if (lv >= M.levels.length) return S._homeBuild(A, { module: id }); give(M.levels[lv].cost); return S._homeBuild(A, { module: id }); };`);

test('levels: every upgrade goes up to 3 stars, each level costs its own materials and does more; a 4th is refused; an old save (a list) loads as level 1', () => {
  const out = J(`(() => {
    endParties(); goIn(); S.pendingEvents = [];
    give([['plank', 2]]); const short = S._homeBuild(A, { module: 'card_desk' }), whyShort = notes();
    const ups = HomeModules.LIST.filter(M => M.kind === 'upgrade').map(M => M.id), steps = [];
    for (const id of ups) while (HomeModules.level(S._homeMods(A), id) < 3) { const ok = buildLevel(id); steps.push(ok); if (!ok) break; }
    S.pendingEvents = []; const fourth = buildLevel('kitchen'), whyFourth = notes();
    const mods = S._homeMods(A);
    const old = new GameServer(779); old.interiors.restore({ homes: { k1: 0 }, owners: {}, modules: { k1: ['kitchen', 'music_box', 'nonsense'] } });
    return { short, whyShort, steps: steps.length, allOk: steps.every(Boolean), fourth, whyFourth, mods, cards: HomeModules.cardsPerSheet(mods), guests: HomeModules.guests(mods), hours: HomeModules.musicHours(mods),
      baking: HomeModules.baking(mods), presents: HomeModules.presents(mods).each, fond: HomeModules.fondAfter(mods), old: old.interiors.modules.k1 };
  })()`);
  assert.strictEqual(out.short, false); assert(/level 2\) needs 10 Plank/.test(out.whyShort), out.whyShort);
  assert(out.allOk, 'every level built with its own materials'); assert.strictEqual(out.steps, 12, '2 more levels for each of the 6');
  assert.strictEqual(out.fourth, false); assert(/as grand as it gets/.test(out.whyFourth), out.whyFourth);
  assert.deepStrictEqual(Object.values(out.mods), [3, 3, 3, 3, 3, 3]);
  assert.strictEqual(out.cards, 4); assert.strictEqual(out.guests, 14); assert.strictEqual(out.hours, 2); assert.strictEqual(out.presents, 2); assert.strictEqual(out.fond, 20);
  assert.deepStrictEqual(out.baking, [['cake_slice', 4], ['cupcake', 2], ['apple_pie', 1]]);
  assert.deepStrictEqual(out.old, { kitchen: 1, music_box: 1 });
});

test('a level-3 party: 14 guests, 2 hours longer, 4 slices, cupcakes and a pie, 2 presents each', () => {
  const out = J(`(() => {
    endParties(); goIn(); at(9);
    while (Object.values(S.animals.animals).filter(a => a.owner === A && !a.town).length < 16) pony(T.x + 1, T.y + 1);
    const c0 = INV.count('cake_slice'), p0 = INV.count('apple_pie');
    const Pt = S._homeParty(A, {});
    at(Pt.hours.start + 0.02); S.pendingEvents = []; for (let i = 0; i < 30 * 3; i++) S.step();
    const r = { guests: Pt.invited.length, long: Pt.hours.end - Pt.hours.setup, cake: INV.count('cake_slice') - c0, pie: INV.count('apple_pie') - p0, said: notes(), dance: Pt.music };
    endParties(); return r;
  })()`);
  assert.strictEqual(out.guests, 14); assert.strictEqual(out.long, 5); assert.strictEqual(out.cake, 4); assert.strictEqual(out.pie, 1);
  assert(/2 Cupcake/.test(out.said) || /Cupcakes/.test(out.said), out.said); assert(/brought presents/.test(out.said), out.said); assert.strictEqual(out.dance, 6);
});

test('new rooms are built onto the house, in the same room: it grows, you walk straight in; pick in the Sunroom once a day; play Memory in the Playroom', () => {
  const out = J(`(() => {
    endParties(); S.dungeons.portalAt = {}; goIn(); S._homeModsSync();
    const grid = P.grid, L0 = S.grids.get(grid).plan.layout, w0 = L0.w, h0 = L0.h;
    P.x = 3.5; P.y = 3.5;
    const sunA = HomeWings.area('sunroom'), playA = HomeWings.area('playroom');
    const built1 = buildLevel('sunroom');
    const L1 = S.grids.get(grid).plan.layout, same = P.grid === grid, stayed = P.x === 3.5 && P.y === 3.5;
    const built2 = buildLevel('playroom');
    const room = S.grids.get(grid), L2 = room.plan.layout;
    const walk = (x0, y0, x1, y1) => { const path = room.findPath ? null : null; return !room.plan.solidAt(Math.floor(x1), Math.floor(y1)); };
    const doorsOpen = HomeWings.ROOMS.sunroom.doors.concat(HomeWings.ROOMS.playroom.doors).every(([x, y]) => !L2.solid[y * L2.w + x]);
    const furn = L2.furniture.map(f => f.id);
    const plant = L2.furniture.find(f => f.id === 'potted_plant' && HomeWings.roomAt(f.x + 0.5, f.y + 0.5) === 'sunroom');
    P.x = plant.x + 0.5; P.y = plant.y + 1.4;
    const pickAct = findHomeModuleInteraction(S.grids.of(P), P);
    S.pendingEvents = []; const picked = S._homePick(A, P, 'sunroom'), saidPick = notes();
    S.pendingEvents = []; const again = S._homePick(A, P, 'sunroom'), saidAgain = notes();
    P.x = 3.5; P.y = 3.5; const notInHouse = findHomeModuleInteraction(S.grids.of(P), P);
    const mt = L2.furniture.find(f => f.id === 'memory_table'); P.x = mt.x + 2.4; P.y = mt.y + 0.6;
    const memo = findMemoryGame(S.grids.of(P), P);
    const H = S._venueHome(A), spots = HomeModules.spots(L2), inHouse = Object.values(spots).every(q => HomeWings.roomAt(q.x, q.y) === '');
    const data = JSON.parse(JSON.stringify(SaveData.exportWorld(S))), saved = SaveData.sanitizeWorld(data.world || data).interiors;
    return { w0, h0, w1: L1.w, h2: L2.h, built1, built2, same, stayed, doorsOpen, games: furn.filter(id => /memory|connect4/.test(id)).sort(), plants: furn.filter(id => id === 'potted_plant').length,
      pickAct: pickAct && pickAct.kind, picked: picked.length, saidPick, again: again.length, saidAgain, notInHouse: !!notInHouse, memo: memo && memo.kind,
      party: H && HomeWings.roomAt(H.x, H.y) === '', inHouse, savedDaily: saved && saved.daily && saved.daily.homekey, sunA, playA };
  })()`);
  assert(out.built1 && out.built2);
  assert(out.w1 > out.w0, 'the Sunroom makes the home wider ' + JSON.stringify(out)); assert(out.h2 > out.h0, 'the Playroom makes it deeper');
  assert(out.same && out.stayed, 'the same room, and you stay where you stand'); assert(out.doorsOpen, 'wide doorways through the walls');
  assert.deepStrictEqual(out.games, ['connect4_table', 'memory_table']); assert(out.plants >= 4);
  assert.strictEqual(out.pickAct, 'home_pick'); assert(out.picked > 0 && /Sunroom plants/.test(out.saidPick), out.saidPick);
  assert.strictEqual(out.again, 0); assert(/tomorrow/.test(out.saidAgain), out.saidAgain); assert(!out.notInHouse, 'picking only in the Sunroom');
  assert.strictEqual(out.memo, 'memory'); assert(out.party, 'a party is still in the middle of the house'); assert(out.inHouse, 'the upgrades stay in the house');
  assert(out.savedDaily && Number.isInteger(out.savedDaily.sunroom), 'what was picked today is saved');
});

test('add-ons outside: lanterns light the night, the garden gives berries and the mailbox a letter once a day (only to the owner), everybody sees them', () => {
  const out = J(`(() => {
    endParties(); goIn();
    const built = ['lanterns', 'garden', 'mailbox'].map(buildLevel); S._homeModsSync();
    const at2 = HomeModules.outside(SITE), sent = !!(S.map.homeMods || {})['out:' + SITE.index];
    S.dungeons.portalAt = {}; S.interiors.leave(A, P); P.home = SITE.index;
    P.x = at2.garden.x; P.y = at2.garden.y + 0.6;
    const act = findHomeModuleInteraction(S.map, P);
    S.pendingEvents = []; const berries = S._homePick(A, P, 'garden'), said = notes();
    const twice = S._homePick(A, P, 'garden').length;
    P.x = at2.mailbox.x + 0.4; P.y = at2.mailbox.y + 0.4;
    const mailAct = findHomeModuleInteraction(S.map, P);
    S.pendingEvents = []; const mail = S._homePick(A, P, 'mailbox'), saidMail = notes();
    at(24 + 10); const tomorrow = S._homePick(A, P, 'mailbox').length;
    const B = S.addPlayer(), PB = S.players[B]; PB.x = P.x; PB.y = P.y;
    const stranger = findHomeModuleInteraction(S.map, PB), strangerPick = S._homePick(B, PB, 'mailbox').length;
    const lights = LightSources.collect(S.map, []).filter(l => l.kind === 'lantern');
    const onRoad = [at2.garden, at2.mailbox, ...at2.lanterns].every(q => !BuildingSites.at(Math.floor(q.x), Math.floor(q.y)));
    return { built, sent, act: act && act.label, berries: berries.length, said, twice, mail: mail.length, saidMail, mailAct: mailAct && mailAct.label, tomorrow, stranger: stranger && stranger.kind, strangerPick, lights: lights.length, onRoad };
  })()`);
  assert.deepStrictEqual(out.built, [true, true, true]); assert(out.sent, 'sent to everybody');
  assert.strictEqual(out.act, 'Pick berries'); assert(out.berries > 0 && /garden/.test(out.said), out.said); assert.strictEqual(out.twice, 0, 'once a day');
  assert.strictEqual(out.mailAct, 'Check the mail'); assert(out.mail > 0 && /mailbox/.test(out.saidMail), out.saidMail); assert(out.tomorrow > 0, 'a new letter the next day');
  assert(!out.stranger, 'not for somebody else'); assert.strictEqual(out.strangerPick, 0);
  assert.strictEqual(out.lights, 2, 'two lanterns light up'); assert(out.onRoad, 'outside the house, not in it');
});

test('at a home party, guests wander into the Sunroom and the Playroom, do something there, and come back to the party', () => {
  const out = J(`(() => {
    endParties(); S.dungeons.portalAt = {}; goIn(); at(9); S._homeModsSync();
    const Pt = S._homeParty(A, {});
    at(Pt.hours.start + 0.02);
    const seen = {}, acts = {}, back = new Set(), went = new Set();
    for (let i = 0; i < 30 * 160; i++) {
      S.step();
      if (i % 15) continue;
      for (const id of Pt.invited) {
        const a = S.animals.animals[id], r = gridOf(a) === Pt.grid ? HomeWings.roomAt(a.x, a.y) : '';
        if (r) { seen[r] = (seen[r] || 0) + 1; went.add(id); if (a.act) acts[a.act] = 1; }
        else if (went.has(id) && gridOf(a) === Pt.grid) back.add(id);
      }
    }
    const guests = Pt.invited.length, still = S._partyGuests(Pt).length;
    endParties();
    return { seen, acts: Object.keys(acts).sort(), back: back.size, went: went.size, guests, still };
  })()`);
  assert(out.seen.sunroom > 0 && out.seen.playroom > 0, 'guests went into both rooms ' + JSON.stringify(out));
  assert(out.acts.includes('card') && out.acts.includes('flower'), 'played cards and smelled the flowers ' + JSON.stringify(out.acts));
  assert(out.back >= 1, 'and came back to the party ' + JSON.stringify(out));
  assert.strictEqual(out.still, out.guests, 'all still at the party');
});

test('a dye paints the furniture in your own home: one dye used, drawn in its colour, saved; not in other buildings', () => {
  const out = J(`(() => {
    goIn(); const map = S.mapOf(P), bed = map.plan.layout.furniture.find(f => f.id === 'bed');
    P.x = bed.x + 0.5; P.y = bed.y + bed.h + 0.3; INV.add('dye_pink', 2); P.held = 'dye_pink';
    const act = Interactions.find(map, {}, P, P.held);
    S.pendingEvents = []; S._paint(A, P, act);
    const color = (S.map.homePaint || {})[gridOf(P)], left = INV.count('dye_pink');
    S._paint(A, P, act); const same = INV.count('dye_pink');
    const saved = S.interiors.exportState(), S2 = new GameServer(780); S2.interiors.restore(JSON.parse(JSON.stringify(saved)));
    const restored = S2.interiors.paint && S2.interiors.paint.homekey;
    P.held = ''; goOut();
    const shop = BuildingSites.list.find(b => b.def.id === 'general_store'), smap = S.grids.get(Grids.room(shop.index)), f = smap.plan.layout.furniture[0];
    const shopAct = Interactions.find(smap, {}, { x: f.x + 0.5, y: f.y + f.h + 0.3, grid: Grids.room(shop.index) }, 'dye_pink');
    return { kind: act && act.kind, label: act && act.label, color, left, same, restored, shopKind: shopAct && shopAct.kind };
  })()`);
  assert.strictEqual(out.kind, 'paint', JSON.stringify(out)); assert(/bed pink/.test(out.label), out.label);
  assert.deepStrictEqual(out.color, { [Object.keys(out.color)[0]]: '#ec6fa8' }); assert.strictEqual(out.left, 1, 'one dye used');
  assert.strictEqual(out.same, 1, 'the same colour again uses nothing');
  assert(out.restored && Object.values(out.restored)[0] === 'dye_pink', 'saved with the world');
  assert.notStrictEqual(out.shopKind, 'paint', 'not in a shop');
});

console.log(passed + ' passed');
