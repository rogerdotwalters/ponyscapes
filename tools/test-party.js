'use strict';
/* TOOLS - dresses and pony birthday parties in Node (no browser):  node tools/test-party.js
 * any pony wears any dress (you, and your ponies: dragged onto one, back off into the bag, kept in a save); dresses are made and sold;
 * every pony has a fixed birthday; on it the town throws a party: set-up, outfits, dancing, wishes, cake for a visitor, and all tidied away after. */
const assert = require('assert');
const { run } = require('./headless')();
let passed = 0;
const test = (name, fn) => { try { fn(); passed++; console.log('  ok   ' + name); } catch (e) { console.error('  FAIL ' + name + '\n       ' + (e.stack || e).split('\n').slice(0, 5).join('\n       ')); process.exitCode = 1; } };

run(`globalThis.S = new GameServer(4242); globalThis.A = S.addPlayer(); globalThis.P = S.players[A]; globalThis.INV = S.inventories[A];
  GameSettings.setClock(S.tick, 10);
  globalThis.T = S._ensureTowns().meadows;
  globalThis.pony = (x, y) => { const a = S.animals.release('pony_earth', x, y, A, undefined, { level: 1 }); a.leashed = false; a.main = false; return a; };
  globalThis.slotOf = id => { for (let i = 0; i < INV.size; i++) if (INV.itemIdAt(i) === id) return i; return -1; };
`);

test('every outfit fits any pony; new dresses can be crafted and bought at the General Store', () => {
  const out = run(`(() => {
    const outfits = Object.keys(ItemDefs).filter(id => Wardrobe.slotFor(id) === 'outfit');
    const store = BuildingDefs.get('general_store').shop;
    return { all: outfits.every(id => Wardrobe.fits(id, P.appearance)), n: outfits.length, crafted: ['dress_party', 'dress_tutu', 'garb_suit'].every(id => RecipeDefs['make_' + id] || Object.values(RecipeDefs).some(r => r.output && (r.output.item || r.output) === id)),
      sold: ['dress_party', 'dress_gala', 'garb_suit'].every(id => store.includes(id) && Shops.price(id).length) };
  })()`);
  assert(out.all, 'any pony wears any outfit'); assert(out.n >= 12); assert(out.crafted, 'craftable'); assert(out.sold, 'sold');
});

test('a dress dragged onto your pony: it wears it, a second swaps back into your bag, and it comes off again; a wild pony does not', () => {
  const out = run(`(() => {
    const a = pony(P.x + 1, P.y); INV.add('dress_party', 1); INV.add('dress_tutu', 1);
    S._feedPonyItem(A, a.id, slotOf('dress_party')); const first = a.outfit, left1 = INV.count('dress_party');
    S._feedPonyItem(A, a.id, slotOf('dress_tutu')); const second = a.outfit, back = INV.count('dress_party');
    S._undressPony(A, { animal: a.id }); const off = a.outfit, tutu = INV.count('dress_tutu') + (S.closetOf(A).dress_tutu || 0);     // (taken off: into the wardrobe at home, closetSystem.js)
    const seen = (() => { a.outfit = 'dress_gala'; return S.animals.states([P])[a.id].wear; })();
    return { first, left1, second, back, off: off || '', tutu, seen };
  })()`);
  assert.strictEqual(out.first, 'dress_party'); assert.strictEqual(out.left1, 0);
  assert.strictEqual(out.second, 'dress_tutu'); assert.strictEqual(out.back, 1, 'the old dress went back in the bag');
  assert.strictEqual(out.off, ''); assert.strictEqual(out.tutu, 1); assert.strictEqual(out.seen, 'dress_gala', 'everyone sees it');
});

test('a pony keeps its dress through a save', () => {
  const out = run(`(() => {
    S.playerKeys[A] = 'partykey';
    const a = pony(P.x + 2, P.y); a.outfit = 'dress_flower'; a.follow = true;
    const clean = SaveData.sanitizeWorld(JSON.parse(JSON.stringify(SaveData.exportWorld(S))));
    const S2 = new GameServer(4242); S2._restoreOwnedPets(clean.pets);
    return Object.values(Object.assign({}, S2.animals.animals, S2.animals.away)).some(b => b.outfit === 'dress_flower' && b.look.join() === a.look.join());
  })()`);
  assert(out);
});

test('every pony has a birthday that never changes', () => {
  const out = run(`(() => { const a = pony(P.x, P.y + 3), b = Birthdays.of(a), again = Birthdays.of({ look: a.look.slice() }); return { b, same: b.name === again.name, ok: b.day >= 1 && b.day <= Seasons.at(S.tick).length }; })()`);
  assert(out.same && out.ok, JSON.stringify(out.b));
});

test('a birthday party: planned in the morning, set up, outfits and dancing and wishes, cake for a visitor, tidied up in the evening', () => {
  const out = run(`(() => {
    const mk = () => { const a = pony(T.x + 3, T.y + 3); S._townJoin(A, { animal: a.id, town: 'meadows', house: '-' }); return a; };
    const b = mk(), c = mk(), d = mk(); d.outfit = 'garb_suit';
    const L = Seasons.at(S.tick).length * 4, base = (Seasons.at(S.tick).day - Seasons.at(S.tick).day % L + L + Birthdays.dayOf(b)) * 24, at = h => GameSettings.setClock(S.tick, base + h);
    const others = Object.values(S.animals.animals).filter(x => x !== b && x.owner === A && Birthdays.dayOf(x) === Birthdays.dayOf(b)).length;
    at(10); S.partyDay = -1; S.pendingEvents = [];
    for (let i = 0; i < 40; i++) S.step();
    const planned = !!(S.parties && S.parties.meadows), honor = planned && S.parties.meadows.honorees.includes(b.id);
    const spot = S.parties.meadows;
    at(15.3); for (let i = 0; i < 40; i++) { P.x = spot.x; P.y = spot.y + 1; S.step(); }
    const setup = spot.phase;
    let danced = false; at(16.2); for (let i = 0; i < 30 * 150; i++) { if (i % 600 === 0) at(16.2); P.x = spot.x; P.y = spot.y + 1; S.step(); if ([b, c, d].some(a => a.dance)) danced = true; }
    const guests = [b, c, d].map(a => a.party === 'meadows'), wear = [b, c, d].map(a => a.outfit || a.partyWear), dancing = danced;
    const says = S.pendingEvents.filter(e => e.type === 'ponySay').map(e => e.text);
    globalThis.__says = says;
    const info = S.map.townInfo.meadows.party, cake = INV.count('cake_slice');
    at(19.1); for (let i = 0; i < 40; i++) S.step();
    return { planned, honor, setup, guests, wear, dancing, wished: says.some(t => t.startsWith('Happy birthday')), info: info && info.phase, cake, gone: !S.parties.meadows, clean: [b, c, d].every(a => !a.party && !a.partyWear && !a.dance), suit: d.outfit };
  })()`);
  assert(out.planned && out.honor, 'a party for the birthday pony'); assert.strictEqual(out.setup, 'setup');
  assert(out.guests.every(Boolean), 'the town comes'); assert(out.wear.every(Boolean), 'everyone dressed up'); assert.strictEqual(out.wear[2], 'garb_suit', 'its own suit');
  assert(out.dancing, 'dancing'); assert(out.wished, 'happy birthday! ' + JSON.stringify(run('globalThis.__says'))); assert.strictEqual(out.info, 'party', 'the clients see it');
  assert.strictEqual(out.cake, 1, 'cake for the visitor'); assert(out.gone && out.clean, 'tidied away'); assert.strictEqual(out.suit, 'garb_suit');
});

test('the Balloon Maker and the Dressmaker work at the town Craft Stockpile: string and dye into balloons, wool and string and dye into dresses', () => {
  const out = run(`(() => {
    const at = h => GameSettings.setClock(S.tick, 24 * 3 + h); at(9);
    const piles = Stockpiles.keysNear(S.map, T.x, T.y, Math.max(TOWN_RANGE, T.r)).filter(k => Stockpiles.resourceAt(S.map, k) === 'craft');
    const sup = new StockSupply(S.map, piles); sup.put('wool', 20); sup.put('string', 20); sup.put('dye_pink', 4);
    const before = { b: sup.count('balloon'), d: Object.keys(ItemDefs).filter(id => Wardrobe.slotFor(id) === 'outfit').reduce((n, id) => n + sup.count(id), 0) };
    const mk = job => { const a = pony(T.x + 2, T.y + 2); S._townJoin(A, { animal: a.id, town: 'meadows', house: '-' }); S._ponyJob(A, { animal: a.id, job }); return a; };
    const m = mk('balloons'), d = mk('sew');
    for (let i = 0; i < 30 * 240; i++) { if (i % 600 === 0) at(9); S.step(); }
    const dresses = Object.keys(ItemDefs).filter(id => Wardrobe.slotFor(id) === 'outfit').reduce((n, id) => n + sup.count(id), 0);
    return { piles: piles.length, balloons: sup.count('balloon') - before.b, dresses: dresses - before.d, jobs: [m.work && m.work.job, d.work && d.work.job], res: ['dye_pink', 'balloon', 'dress_party', 'wool'].map(id => ItemDB.resource(id)) };
  })()`);
  assert(out.piles >= 1, 'the town has a Craft Stockpile');
  assert.strictEqual(JSON.stringify(out.jobs), '["balloons","sew"]');
  assert(out.balloons > 0, 'balloons made ' + JSON.stringify(out)); assert(out.dresses > 0, 'dresses sewn ' + JSON.stringify(out));
  assert.strictEqual(JSON.stringify(out.res), JSON.stringify(['craft', 'craft', 'craft', 'craft']));
  assert.strictEqual(run(`JSON.stringify([Makers.talented(S.animals.release('pony_pinkie_pie', 10, 10, A, undefined, { level: 1 }), 'balloons'), Makers.talented(S.animals.release('pony_pinkie_pie', 10, 10, A, undefined, { level: 1 }), 'sew')])`), '[true,false]', 'Pinkie Pie is born to make balloons');
});

test('a present: wrapped only at home with wrapping paper, given to your pony on its birthday it shows what was inside (a dress goes on), and it is kept in a save', () => {
  const out = run(`(() => {
    const a = pony(P.x + 1, P.y); INV.add('wrapping_paper', 3); INV.add('dress_tutu', 1); INV.add('apple', 2);
    S._wrapGift(A, { slot: slotOf('dress_tutu') }); const outside = INV.count('wrapped_gift');
    const site = BuildingSites.list.find(s => s.def.instance === 'player'), grid = S.interiors.gridFor(A, site), map = S.grids.get(grid), e = map.plan.entryPoint();
    S._moveToGrid(A, P, grid, e.x, e.y); const home = Gifts.isHome(S.mapOf(P));
    S._wrapGift(A, { slot: slotOf('dress_tutu') }); S._wrapGift(A, { slot: slotOf('apple') });
    const wrapped = INV.count('wrapped_gift'), paper = INV.count('wrapping_paper'), queue = JSON.stringify(P.gifts);
    S.playerKeys[A] = S.playerKeys[A] || 'giftkey';
    const clean = SaveData.sanitizeCharacter(JSON.parse(JSON.stringify(SaveData.exportCharacter(S, A)))), kept = JSON.stringify(clean.gifts);
    S._moveToGrid(A, P, '', a.x - 1, a.y);
    const L = Seasons.at(S.tick).length * 4, base = (Seasons.at(S.tick).day - Seasons.at(S.tick).day % L + L + Birthdays.dayOf(a)) * 24; GameSettings.setClock(S.tick, base + 12);
    const before = Friendship.hearts ? JSON.stringify(a.friends[A] || null) : '';
    S.pendingEvents = []; S._feedPonyItem(A, a.id, slotOf('wrapped_gift'));
    const said = S.pendingEvents.filter(x => x.type === 'ponySay').map(x => x.text).join(' | ');
    return { outside, home, wrapped, paper, queue, wears: a.outfit, said, left: INV.count('wrapped_gift'), next: JSON.stringify(P.gifts), kept, fonder: JSON.stringify(a.friends[A] || null) !== before };
  })()`);
  assert.strictEqual(out.outside, 0, 'not outside'); assert(out.home, 'in the home');
  assert.strictEqual(out.wrapped, 2); assert.strictEqual(out.paper, 1); assert.strictEqual(out.queue, '["dress_tutu","apple"]');
  assert.strictEqual(out.wears, 'dress_tutu', 'the dress went on'); assert(/birthday present.*Tutu/i.test(out.said), out.said);
  assert.strictEqual(out.left, 1); assert.strictEqual(out.next, '["apple"]'); assert(out.fonder, 'fonder of you'); assert.strictEqual(out.kept, '["dress_tutu","apple"]', 'saved');
});

console.log(passed + ' passed');
