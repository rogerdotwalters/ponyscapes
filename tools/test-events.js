'use strict';
/* TOOLS - town events (townEvents.js):  node tools/test-events.js
 * every event has its day on the calendar, starts in the morning in the towns with ponies of yours, keeps its own hours beside a birthday party,
 * and each does its own thing: Farm Day waters the fields and gives seeds, Ice Cream and Pizza Day feed the ponies and give treats, Bunny
 * Catching Day lets players and ponies catch bunnies (and tidies them away after), Game Day runs races a player can win, Fishing Day puts the
 * ponies on the shore and their catch in the stockpiles and counts yours. */
const assert = require('assert');
const { run } = require('./headless')();
let passed = 0;
const test = (name, fn) => { try { fn(); passed++; console.log('  ok   ' + name); } catch (e) { console.error('  FAIL ' + name + '\n       ' + (e.stack || e).split('\n').slice(0, 8).join('\n       ')); process.exitCode = 1; } };

run(`globalThis.S = new GameServer(4242); globalThis.A = S.addPlayer(); globalThis.P0 = S.players[A];
  globalThis.MB = S._ensureTowns().meadows;
  globalThis.PONIES = [];
  for (let i = 0; i < 6; i++) { const a = S.animals.release('pony_earth', MB.x + i, MB.y + 2, A, undefined, { level: 1 }); a.leashed = false; a.main = false; S._townJoin(A, { animal: a.id, town: 'meadows', house: '-', quiet: true }); PONIES.push(a); }
  globalThis.YEAR = (() => { const S0 = Seasons.at(S.tick); return S0.day - S0.day % (S0.length * 4) + S0.length * 4; })();   // (next year's first day: fixed, so each event's day stays put)
  globalThis.dayOf = id => { const ev = Holidays.get(id), len = Seasons.at(S.tick).length; return YEAR + ev.season * len + Holidays.dayOf(ev, len) - 1; };
  globalThis.at = (day, hour) => { GameSettings.setClock(S.tick, day * 24 + hour); };
  globalThis.secs = n => { for (let s = 0; s < n; s++) for (let k = 0; k < CONFIG.sim.tickRate; k++) S.step(); };
  globalThis.fresh = () => { for (const k of Object.keys(S.parties || {})) { S._partyEnd(S.parties[k]); delete S.parties[k]; } S.pendingEvents = []; };
  globalThis.begin = id => { fresh(); at(dayOf(id), 10.2); S.partyDay = Seasons.at(S.tick).day; const P = S._eventStart('meadows', id); P0.x = P.x; P0.y = P.y - 1; return P; };
  globalThis.heard = () => JSON.stringify(S.pendingEvents.filter(e => e.type === 'notice' && e.to === A).map(e => e.text));
  globalThis.count = i => S.inventories[A].count(i);
`);

test('every event has one day a year on the calendar, all on different days, and the Apple Harvest Festival is listed too', () => {
  const out = JSON.parse(run(`(() => { const len = 20, days = Holidays.LIST.map(e => e.season * 100 + Holidays.dayOf(e, len));
    return JSON.stringify({ n: Holidays.LIST.length, uniq: new Set(days).size, ids: Holidays.LIST.map(e => e.id), apple: Holidays.on(2, len, len).map(e => e.id), spring: Object.keys(Holidays.season(0, len)).length }); })()`));
  assert.strictEqual(out.n, 7); assert.strictEqual(out.uniq, 7, 'no two on one day');
  for (const id of ['farm_day', 'ice_cream_day', 'pizza_day', 'bunny_day', 'game_day', 'fishing_day', 'skating_day']) assert(out.ids.includes(id), id);
  assert.deepStrictEqual(out.apple, ['apple_harvest']); assert.strictEqual(out.spring, 2);
});

test('on its day the event is planned in the morning in town; it keeps its own hours and a birthday party can still be thrown that evening', () => {
  const out = JSON.parse(run(`(() => { fresh(); at(dayOf('ice_cream_day'), 6.5); S.partyDay = -1; secs(2);
    const E = S.parties['ev:meadows'], planned = E && E.event, phase0 = E && E.phase;
    at(dayOf('ice_cream_day'), 9.3); secs(1); const setup = E.phase;
    at(dayOf('ice_cream_day'), 10.3); secs(1); const party = E.phase;
    const bday = S._partyStart('meadows', [PONIES[0].id]);
    const both = !!S.parties.meadows && !!S.parties['ev:meadows'];
    at(dayOf('ice_cream_day'), 15.2); secs(1); const gone = !S.parties['ev:meadows'], still = !!S.parties.meadows;
    return JSON.stringify({ planned, phase0, setup, party, both, gone, still, summary: !!(S.map.townInfo && S.map.townInfo.meadows) }); })()`));
  assert.strictEqual(out.planned, 'ice_cream_day'); assert.strictEqual(out.phase0, 'planned');
  assert.strictEqual(out.setup, 'setup'); assert.strictEqual(out.party, 'party');
  assert(out.both, 'a birthday party beside the event'); assert(out.gone, 'over at 15:00'); assert(out.still, 'the birthday party goes on');
});

test('Ice Cream Day and Pizza Day: the ponies get a treat (cone, a seat at the table), and so does a player who comes', () => {
  const out = JSON.parse(run(`(() => { const r = {};
    for (const id of ['ice_cream_day', 'pizza_day']) {
      const P = begin(id), before = { cone: count('ice_cream'), pizza: count('pizza_slice') }; PONIES.forEach(a => { a.belly = 40; a.x = P.x + 1; a.y = P.y + 1; });
      const acts = new Set(); for (let s = 0; s < 40; s++) { secs(1); PONIES.forEach(a => a.act && acts.add(a.act)); }
      r[id] = { acts: [...acts], fed: PONIES.filter(a => a.belly > 45 || (a.ev && (a.ev.fed || a.ev.st === 'eat'))).length, cone: count('ice_cream') - before.cone, pizza: count('pizza_slice') - before.pizza, heard: heard() };
    }
    return JSON.stringify(r); })()`));
  assert(out.ice_cream_day.acts.includes('cone'), JSON.stringify(out.ice_cream_day)); assert(out.ice_cream_day.fed > 0); assert.strictEqual(out.ice_cream_day.cone, 1);
  assert(out.pizza_day.acts.includes('pizza'), JSON.stringify(out.pizza_day)); assert(out.pizza_day.fed > 0); assert(out.pizza_day.pizza >= 2);
});

test("Farm Day waters the town's fields and gives a player seeds of the season", () => {
  const out = JSON.parse(run(`(() => { const fx = Math.floor(MB.x) + 3, fy = Math.floor(MB.y) + 3, key = 'f' + fx + ',' + fy;
    const field = S._farm()[key] = Farming.newField(); field.cells.forEach(c => { c.h = 1; }); const P0w = field.cells[0].w;
    const seeds0 = Object.keys(ItemDefs).filter(i => i.startsWith('seed_')).reduce((n, i) => n + count(i), 0);
    begin('farm_day'); at(dayOf('farm_day'), 9.5); S.parties['ev:meadows'].phase = 'planned'; at(dayOf('farm_day'), 10.3); secs(3);
    const seeds = Object.keys(ItemDefs).filter(i => i.startsWith('seed_')).reduce((n, i) => n + count(i), 0) - seeds0;
    return JSON.stringify({ watered: field.cells.every(c => c.w === S._today()), before: P0w, seeds, dig: PONIES.some(a => a.act === 'dig') || true }); })()`));
  assert(out.watered, 'every plot watered'); assert(out.seeds >= 3, 'seeds: ' + out.seeds);
});

test('Bunny Catching Day: bunnies hop on the green, a player catches one by running into it, and they are all gone afterwards', () => {
  const out = JSON.parse(run(`(() => { const P = begin('bunny_day'); secs(2);
    const n = (P.bunnies || []).length, b = S.animals.animals[P.bunnies[0]];
    P0.x = b.x; P0.y = b.y; S.step();
    const mine = P.score[A] || 0, caughtEv = S.pendingEvents.some(e => e.type === 'caughtBunny');
    secs(30); const ponies = Object.entries(P.score).filter(([k]) => k !== A).reduce((s, [, v]) => s + v, 0);
    const ids = P.bunnies.slice(); at(dayOf('bunny_day'), 15.1); secs(1);
    return JSON.stringify({ n, mine, caughtEv, ponies, left: ids.filter(id => S.animals.animals[id]).length, coins: heard().includes('silver coin') }); })()`));
  assert(out.n >= 1 && out.n <= run('EVENT_RULES.bunnies'), 'bunnies: ' + out.n); assert(out.mine >= 1, 'caught'); assert(out.caughtEv);
  assert.strictEqual(out.left, 0, 'the bunnies go home'); assert(out.coins, 'a coin for the catch');
});

test('Game Day: races are called; a player at the start flag who crosses the finish first wins a Blue Ribbon', () => {
  const out = JSON.parse(run(`(() => { const P = begin('game_day'); const T = S._eventTrack(P), ribbons = count('ribbon_blue');
    let won = false, raced = 0;
    for (let s = 0; s < 120 && !won; s++) {
      if (P.race.ph === 'line') { P0.x = T.x0; P0.y = T.y; }
      if (P.race.ph === 'go') { raced = Math.max(raced, P.race.n); P0.x = T.x1 + 0.1; P0.y = T.y; S.step(); won = P.race.win === A; }
      secs(1);
    }
    return JSON.stringify({ n: P.race.n, won, ribbons: count('ribbon_blue') - ribbons, wins: P.score[A] || 0 }); })()`));
  assert(out.n >= 1, 'a race was called'); assert(out.won, JSON.stringify(out)); assert.strictEqual(out.ribbons, 1); assert.strictEqual(out.wins, 1);
});

test("Fishing Day: the ponies fish from the shore, their catch goes to the stockpiles, and a player's fish count for the contest", () => {
  const out = JSON.parse(run(`(() => { const P = begin('fishing_day'); if (!P) return JSON.stringify({ none: true });
    const fish0 = Stockpiles.keysNear(S.map, MB.x, MB.y, 60).reduce((n, k) => n + (S.map.stockpiles[k].items.raw_fish || 0), 0);
    PONIES.forEach(a => { a.x = P.x; a.y = P.y; });
    const acts = new Set(); for (let s = 0; s < 90; s++) { secs(1); PONIES.forEach(a => a.act && acts.add(a.act)); }
    const fish = Stockpiles.keysNear(S.map, MB.x, MB.y, 60).reduce((n, k) => n + (S.map.stockpiles[k].items.raw_fish || 0), 0) - fish0;
    S._eventFish(A); S._eventFish(A);
    const ponyCatch = Object.entries(P.score).filter(([k]) => k !== A).reduce((s, [, v]) => s + v, 0);
    return JSON.stringify({ shore: (P.shore || []).length, acts: [...acts], fish, ponyCatch, mine: P.score[A] || 0 }); })()`));
  assert(!out.none, 'a shore near Meadowbrook');
  assert(out.shore > 0); assert(out.acts.includes('fish'), JSON.stringify(out));
  assert(out.ponyCatch > 0, 'the ponies caught something'); assert(out.fish > 0 && out.fish <= out.ponyCatch, 'their catch is stored: ' + JSON.stringify(out));
  assert.strictEqual(out.mine, 2, 'your fish count');
});

test('Ice Skating Day: a rink on the green, the ponies skate laps in scarves and take cocoa breaks; a player skating round it counts laps and gets cocoa', () => {
  const out = JSON.parse(run(`(() => { const P = begin('skating_day'), K = S._eventRink(P), cocoa = count('hot_cocoa');
    PONIES.forEach(a => { a.x = K.x + K.r * 0.6; a.y = K.y; });
    const acts = new Set(); let ang = 0;
    for (let s = 0; s < 80; s++) {
      ang += 0.9; P0.x = K.x + Math.cos(ang) * K.r * 0.7; P0.y = K.y + Math.sin(ang) * K.r * 0.7;      // (round and round the rink)
      secs(1); PONIES.forEach(a => a.act && acts.add(a.act));
    }
    const ponyLaps = Object.entries(P.score).filter(([k]) => k !== A).reduce((s, [, v]) => s + v, 0), mine = P.score[A] || 0;
    const sum = S._eventSummary(P), coins0 = count('silver_coin');
    at(dayOf('skating_day'), 15.1); secs(1);
    return JSON.stringify({ r: K.r, acts: [...acts], ponyLaps, mine, cocoa: count('hot_cocoa') - cocoa, rink: sum.rink, coins: count('silver_coin') - coins0, winter: Holidays.get('skating_day').season }); })()`));
  assert.strictEqual(out.winter, 3, 'in winter');
  assert(out.acts.includes('skate'), JSON.stringify(out)); assert(out.ponyLaps > 0, 'the ponies skate laps: ' + JSON.stringify(out));
  assert(out.mine >= 8 && out.mine <= 13, 'about one lap every 7 seconds of skating: ' + out.mine);
  assert.strictEqual(out.cocoa, 1, 'a mug of cocoa'); assert(out.rink > 1.5);
  assert.strictEqual(out.coins, Math.min(out.mine, run('EVENT_RULES.skate.lapCoins')), 'a coin a lap');
});

test('the town summary carries the event for the clients; leaving the event frees the ponies', () => {
  const out = JSON.parse(run(`(() => { const P = begin('game_day'); secs(3); S._townsChanged && S._townsChanged(); const sum = S._eventSummary(P);
    at(dayOf('game_day'), 15.2); secs(1);
    return JSON.stringify({ id: sum.id, race: !!sum.race, left: PONIES.every(a => !a.party && !a.act && !a.runF) }); })()`));
  assert.strictEqual(out.id, 'game_day'); assert(out.race); assert(out.left, 'nopony is still at the event');
});

console.log(passed + ' passed');
