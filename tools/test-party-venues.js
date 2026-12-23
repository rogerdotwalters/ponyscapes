'use strict';
/* TOOLS - where parties are held, what is there and what everypony does, in Node (no browser):  node tools/test-party-venues.js
 * a party or a town event picks a venue (the town square, the green, a meadow outside town, or the birthday pony's home); the same each time for a day;
 * tables with food, chairs, games and presents stand where the guests use them; guests dance, eat, play and chat (conversations about the party);
 * a player wins a treat at a game and helps themselves at the food; a party at home happens inside the room and everypony walks back out after. */
const assert = require('assert');
const { run } = require('./headless')();
let passed = 0;
const test = (name, fn) => { try { fn(); passed++; console.log('  ok   ' + name); } catch (e) { console.error('  FAIL ' + name + '\n       ' + (e.stack || e).split('\n').slice(0, 5).join('\n       ')); process.exitCode = 1; } };
const J = code => JSON.parse(run(`JSON.stringify(${code})`));

run(`globalThis.S = new GameServer(4242); globalThis.A = S.addPlayer(); globalThis.P = S.players[A]; globalThis.INV = S.inventories[A];
  S.playerKeys[A] = 'venuekey'; P.name = 'Robin';
  GameSettings.setClock(S.tick, 10);
  globalThis.T = S._ensureTowns().meadows;
  globalThis.pony = (x, y) => { const a = S.animals.release('pony_earth', x, y, A, undefined, { level: 1 }); a.leashed = false; a.main = false; a.follow = false; return a; };
  globalThis.townPony = () => { const a = pony(T.x + 3, T.y + 3); S._townJoin(A, { animal: a.id, town: 'meadows', house: '-' }); return a; };
  globalThis.birthday = a => { const L = Seasons.at(S.tick).length * 4, base = (Seasons.at(S.tick).day - Seasons.at(S.tick).day % L + L + Birthdays.dayOf(a)) * 24; return h => GameSettings.setClock(S.tick, base + h); };
`);

test('venues: the square is on the plaza, the green is the event green, the meadow is open grass outside town; picks vary by day but never change for one', () => {
  const out = J(`(() => {
    const Q = Village.square, sq = S._venueSpot(T, 'square'), gr = S._venueSpot(T, 'green'), fi = S._venueSpot(T, 'field');
    const picks = new Set(); for (let d = 0; d < 40; d++) picks.add(S._venuePick('birthday', T, d + ':meadows:x', A));
    const again = S._venuePick('game_day', T, '7:meadows:game_day', null, ['green', 'field']) === S._venuePick('game_day', T, '7:meadows:game_day', null, ['green', 'field']);
    return { sq: [sq.venue, sq.x >= Q.x0 && sq.x <= Q.x1 + 1 && sq.y >= Q.y0 && sq.y <= Q.y1 + 1, sq.r], gr: [gr.venue, gr.x === Village.green.x && gr.y === Village.green.y],
      fi: fi && [fi.venue, Math.hypot(fi.x - T.x, fi.y - T.y) > Math.min(30, T.r || 12), S.map.tile(Math.floor(fi.x), Math.floor(fi.y)) === TILE.GRASS, !circleBlocked(S.map, fi.x, fi.y, fi.r), fi.r],
      picks: [...picks].sort(), again };
  })()`);
  assert.deepStrictEqual(out.sq.slice(0, 2), ['square', true], 'square ' + JSON.stringify(out.sq)); assert(out.sq[2] >= 2.6);
  assert.deepStrictEqual(out.gr, ['green', true]);
  assert(out.fi, 'a meadow was found'); assert.deepStrictEqual(out.fi.slice(0, 4), ['field', true, true, true], JSON.stringify(out.fi));
  assert.deepStrictEqual(out.picks, ['field', 'green', 'square'], 'no home yet: three venues ' + out.picks); assert(out.again, 'the same pick for the same day');
});

test('the layout: tables with food, chairs round them, three games and presents outdoors; at home, a table with the cake inside the walls; Pizza Day gets chairs', () => {
  const out = J(`(() => {
    const o = PartyLayout.of({ x: 50, y: 50, r: 5, venue: 'green' }), h = PartyLayout.of({ x: 4.5, y: 4, r: 2.6, venue: 'home', w: 3.5, h: 3 }), z = PartyLayout.of({ x: 50, y: 50, r: 6, event: 'pizza_day' });
    const inside = p => p.x > 1 && p.x < 8 && p.y > 1 && p.y < 7;
    return { tables: o.food.length, foods: [...new Set(o.food.map(t => t.food))].length, chairs: o.chairs.length, games: o.games.map(g => g.game), gifts: o.props.some(p => p.what === 'gifts'),
      apart: o.props.every((p, i) => o.props.every((q, j) => i === j || Math.hypot(p.x - q.x, p.y - q.y) > 0.3)),
      home: { cake: h.food.some(t => t.food === 'cake'), chairs: h.chairs.length, games: h.games.map(g => g.game), inside: h.props.every(inside) && h.games.every(g => g.spots.every(([x, y]) => inside({ x, y }))) },
      pizza: z.chairs.length, wed: PartyLayout.of({ x: 50, y: 50, r: 5, venue: 'green', wedding: true }).props.some(p => p.what === 'gifts') };
  })()`);
  assert(out.tables >= 6 && out.foods >= 5, JSON.stringify(out)); assert(out.chairs >= 12); assert.deepStrictEqual(out.games, ['ringtoss', 'pinata', 'beanbag']);
  assert(out.gifts && !out.wed, 'presents at a birthday, not a wedding'); assert(out.apart, 'nothing stands on anything else');
  assert(out.home.cake && out.home.chairs >= 6 && out.home.inside, JSON.stringify(out.home)); assert.deepStrictEqual(out.home.games, ['pinata']);
  assert.strictEqual(out.pizza, 10);
});

test('at an outdoor party the guests dance, eat at the tables, play the games and go off to chat; they talk about the party; a player wins a treat and gets a snack', () => {
  const out = J(`(() => {
    const b = townPony(), others = [townPony(), townPony(), townPony(), townPony(), townPony()];
    const at = birthday(b); S.partyVenue = 'green';
    at(10); S.partyDay = -1; for (let i = 0; i < 40; i++) S.step();
    const Pt = S.parties.meadows, L = PartyLayout.of(Pt);
    at(16.2); S.pendingEvents = [];
    const kinds = new Set(), acts = new Set(); let pairs = 0;
    for (let i = 0; i < 30 * 240; i++) {
      if (i % 600 === 0) at(16.2);
      P.x = Pt.x + 0.5; P.y = Pt.y + 2; S.step();
      if (i % 30 === 0) for (const a of [b, ...others]) { if (a.pAct) kinds.add(a.pAct.k); if (a.act) acts.add(a.act); }
    }
    const says = S.pendingEvents.filter(e => e.type === 'ponySay').map(e => e.text);
    const g = L.games.find(x => x.game === 'ringtoss'), before = INV.count('sugar_cookie');
    for (let i = 0; i < 30 * 3; i++) { P.x = g.spots[0][0]; P.y = g.spots[0][1]; S.step(); }
    const won = INV.count('sugar_cookie') - before;
    const tb = L.food.find(t => t.food === 'cupcakes'), cup = INV.count('cupcake');
    for (let i = 0; i < 30 * 2; i++) { P.x = tb.x + 0.6; P.y = tb.y + 0.6; S.step(); }
    const snack = INV.count('cupcake') - cup;
    const flat = [].concat(...Object.values(PonyTalk).filter(Array.isArray)).concat(...Object.values(PonyTalk.eventTalk));
    const partyLines = new Set([].concat(...['partyHonor', 'partyToHonor', 'partyGuest', 'partyFood', 'partyGames', 'partyFun', 'partyAt_green'].map(k => [].concat(...PonyTalk[k]))));
    const talked = says.filter(t => [...partyLines].some(l => l.split('{')[0].length > 6 && t.startsWith(l.split('{')[0])));
    delete S.partyVenue;
    return { venue: Pt.venue, kinds: [...kinds].sort(), acts: [...acts].sort(), talked: talked.length, sample: talked.slice(0, 3), won, snack };
  })()`);
  assert.strictEqual(out.venue, 'green');
  assert.deepStrictEqual(out.kinds, ['chat', 'dance', 'eat', 'game'], 'every activity ' + out.kinds);
  assert(out.acts.length >= 3, 'eating and playing show what they hold ' + out.acts);
  assert(out.talked >= 3, 'party conversations ' + JSON.stringify(out));
  assert.strictEqual(out.won, 1, 'a treat from the ring toss'); assert.strictEqual(out.snack, 1, 'a cupcake from the table');
});

test('a birthday at home: the birthday pony and its best friends go inside your home, you join them there (cake, the piñata), and they walk back out after', () => {
  const out = J(`(() => {
    S.interiors.claimHome('venuekey', 'Robin');
    const b = townPony(), friends = Array.from({ length: 8 }, () => townPony());
    friends.slice(0, 3).forEach(f => { b.pals = b.pals || {}; b.pals[f.id] = 30; });
    const at = birthday(b); S.partyVenue = 'home';
    const picks = S._venuePick('birthday', T, 'x', A);
    const elsewhere = Object.values(S.animals.animals).filter(q => q.owner === A && !(q.town && q.town.id === 'meadows')); elsewhere.forEach(q => { q.owner = 'away'; });   // (one party per home: keep other towns' birthdays out of it)
    at(10); S.partyDay = -1; S.pendingEvents = []; for (let i = 0; i < 40; i++) S.step();
    for (const k of Object.keys(S.parties)) if (k !== 'meadows') delete S.parties[k];
    elsewhere.forEach(q => { q.owner = A; });
    const Pt = S.parties.meadows, note = (P.notices || []).concat(S.pendingEvents.filter(e => e.type === 'notice').map(e => e.text)).join(' | ');
    at(15.3); for (let i = 0; i < 40; i++) S.step();
    const inside = Object.values(S.animals.animals).filter(a => a.party === 'meadows');
    const allIn = inside.every(a => a.grid === Pt.grid), best = friends.slice(0, 3).every(f => f.party === 'meadows');
    const site = BuildingSites.list[S.interiors.homeOf('venuekey')]; S.interiors.enter(A, P, site.index);
    const home = P.grid === Pt.grid;
    at(16.2); const cake = INV.count('cake_slice'), cup = INV.count('cupcake');
    for (let i = 0; i < 30 * 20; i++) S.step();
    const g = PartyLayout.of(Pt).games[0]; for (let i = 0; i < 30 * 3; i++) { P.x = g.spots[0][0]; P.y = g.spots[0][1]; S.step(); }
    const busy = inside.filter(a => a.pAct).length;
    const saved = SaveData.exportWorld(S).pets.filter(q => inside.some(a => a.look.join() === (q.look || []).join()));
    const savedOut = saved.length > 0 && saved.every(q => !q.grid);
    at(19.1); for (let i = 0; i < 40; i++) S.step();
    const door = BuildingSites.doorFront(site), back = inside.every(a => !a.grid && Math.hypot(a.x - door.x, a.y - door.y) < 3 && !a.party);
    delete S.partyVenue;
    return { picks, venue: Pt.venue, grid: !!Pt.grid, n: inside.length, allIn, best, home, cake: INV.count('cake_slice') - cake, prize: INV.count('cupcake') - cup, busy, savedOut, back, note };
  })()`);

  assert.strictEqual(out.picks, 'home'); assert.strictEqual(out.venue, 'home'); assert(out.grid);
  assert(/party at your home at 16:00. Go home to join in/.test(out.note), out.note);
  assert(out.n >= 2 && out.n <= 6, 'as many as fit: ' + out.n); assert(out.allIn, 'everypony is inside'); assert(out.best, 'its best friends were asked');
  assert(out.home, 'you go home'); assert.strictEqual(out.cake, 1, 'cake for you'); assert(out.prize >= 1, 'the piñata'); assert(out.busy >= 1, 'busy at the party');
  assert(out.savedOut, 'a save puts them outside'); assert(out.back, 'they walked back out of the door');
});

test('town events pick their venue too: the notice says where, and the clients get it', () => {
  const out = J(`(() => {
    const res = {};
    for (const [ev, v] of [['ice_cream_day', 'square'], ['bunny_day', 'field'], ['game_day', 'green']]) {
      delete S.parties['ev:meadows']; S.partyVenue = v; S.pendingEvents = [];
      const E = S._eventStart('meadows', ev);
      S._townsChanged && S._townsChanged(); S._townTick && S._townTick();
      res[ev] = [E.venue, S._eventSummary(E).venue, PartyLayout.of(Object.assign({}, E)).props.length > 0];
    }
    delete S.parties['ev:meadows']; delete S.partyVenue;
    return res;
  })()`);
  assert.deepStrictEqual(out.ice_cream_day, ['square', 'square', true]);
  assert.deepStrictEqual(out.bunny_day, ['field', 'field', true]);
  assert.deepStrictEqual(out.game_day, ['green', 'green', true]);
});

test('the party button: refused outside your home and late at night; inside, your ponies come over, the clients see it, it runs, and ending it sends them home', () => {
  const out = J(`(() => {
    for (const k of Object.keys(S.parties)) { S._partyEnd(S.parties[k]); delete S.parties[k]; }
    S.interiors.claimHome('venuekey', 'Robin');
    const site = BuildingSites.list[S.interiors.homeOf('venuekey')];
    const day = Math.floor(GameSettings.totalHours(S.tick) / 24) * 24 + 24 * 3, at = h => GameSettings.setClock(S.tick, day + h);
    const mine = [pony(P.x + 1, P.y), pony(P.x + 2, P.y), pony(P.x + 3, P.y)];
    at(10); S._moveToGrid(A, P, '', site.x0 + 1, site.y1 + 2); S.pendingEvents = [];
    const outside = !S._homeParty(A, {}), why = S.pendingEvents.filter(e => e.type === 'notice').map(e => e.text).join(' | ');
    S.interiors.enter(A, P, site.index);
    at(23); const late = !S._homeParty(A, {});
    at(10); S.pendingEvents = [];
    const Pt = S._homeParty(A, {}), guests = Pt.invited.map(i => S.animals.animals[i]), said = S.pendingEvents.filter(e => e.type === 'notice').map(e => e.text).join(' | ');
    for (let i = 0; i < 30 * 3; i++) S.step();
    const seen = S.map.homeParties && S.map.homeParties[Pt.grid], sent = Stockpiles.exportState(S.map).homeParties;
    at(10.5); for (let i = 0; i < 30 * 20; i++) S.step();
    const inside = guests.filter(a => a.grid === Pt.grid && a.party === Pt.key).length, busy = guests.filter(a => a.pAct).length;
    const twice = !S._homeParty(A, {});
    S._homeParty(A, { stop: true }); for (let i = 0; i < 40; i++) S.step();
    const door = BuildingSites.doorFront(site), home = guests.every(a => ponyFollows(a) ? (a.grid === Pt.grid && !a.party) : !a.grid && !a.party && Math.hypot(a.x - door.x, a.y - door.y) < 3);
    return { outside, why, late, venue: Pt.venue, n: Pt.invited.length, said, seen: seen && [seen.venue, seen.host === A, seen.phase], sent: !!(sent && sent[Pt.grid]), inside, busy, twice, home,
      gone: !S.parties[Pt.key] && !S.map.homeParties, gifts: PartyLayout.of(Pt).props.some(p => p.what === 'gifts') };
  })()`);
  assert(out.outside && /inside your home/.test(out.why), out.why); assert(out.late, 'not late at night');
  assert.strictEqual(out.venue, 'home'); assert(out.n >= 3, 'your ponies are asked'); assert(/throwing a party/.test(out.said), out.said);
  assert.deepStrictEqual(out.seen.slice(0, 2), ['home', true]); assert(['setup', 'party'].includes(out.seen[2]), out.seen[2]); assert(out.sent, 'sent to the clients');
  assert.strictEqual(out.inside, out.n, 'they all came in'); assert(out.busy >= 1, 'and are partying'); assert(out.twice, 'one party at a time');
  assert(!out.gifts, 'no birthday presents at a party for no reason');
  assert(out.home && out.gone, 'ended: the guests walked out (the pony at your side stays with you) and it is gone');
});

console.log(passed + ' passed');
