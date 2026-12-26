'use strict';
/* TOOLS - you are a pony, and your ponies are friends, in Node (no browser):  node tools/test-friends.js
 * the item bar takes any item; nobody rides; your own ponies are never leashed (a settled catch just follows you); a pony left alone goes home
 * and is kept as a known pony, which you can call back or move into a town (and which survives a save); food from your hand or your Bag feeds a pony. */
const assert = require('assert');
const { run } = require('./headless')();
let passed = 0;
const test = (name, fn) => { try { fn(); passed++; console.log('  ok   ' + name); } catch (e) { console.error('  FAIL ' + name + '\n       ' + (e.stack || e).split('\n').slice(0, 5).join('\n       ')); process.exitCode = 1; } };
const same = (a, b, msg) => assert.strictEqual(JSON.stringify(a), JSON.stringify(b), msg);

run(`globalThis.S = new GameServer(4242); globalThis.A = S.addPlayer(); globalThis.P = S.players[A]; globalThis.INV = S.inventories[A];
  GameSettings.setClock(S.tick, 10);
  globalThis.pony = (x, y) => { const a = S.animals.release('pony_earth', x, y, A, undefined, { level: 1 }); a.leashed = false; a.main = false; return a; };
  globalThis.steps = n => { for (let i = 0; i < n; i++) S.step(); };
`);

test('the item bar: five tools then empty slots; any item goes in; a tool points at its tool slot; a thing is on the bar once', () => {
  same(run('ItemBar.defaults()'), ['tool:lasso', 'tool:hoe', 'tool:sword', 'tool:rod', 'tool:axe', '', '', '', '', '']);
  const out = run(`(() => {
    let bar = ItemBar.defaults();
    bar = ItemBar.put(bar, 6, ItemBar.entryFor('apple'));
    bar = ItemBar.put(bar, 7, ItemBar.entryFor('apple'));                      // (moved, not copied)
    const axe = Object.keys(ItemDefs).find(id => ItemDB.getTool(id) && ItemDB.getTool(id).kind === 'axe');
    return { bar, axe: ItemBar.entryFor(axe), swapped: ItemBar.swap(bar, 0, 7), clean: ItemBar.sanitize(['apple', 'apple', 'nonsense', 'tool:wand', 5]) };
  })()`);
  same(out.bar.slice(5), ['', '', 'apple', '', '']);
  assert.strictEqual(out.axe, 'tool:axe');
  same(out.swapped.slice(0, 1).concat(out.swapped[7]), ['apple', 'tool:lasso']);
  same(out.clean, ['apple', '', '', '', '', '', '', '', '', '']);
});

test('picking a bar slot: a tool slot, or the Bag slot holding that item; the lit slot follows what is in hand', () => {
  const out = run(`(() => {
    INV.add('apple', 3);
    const bar = ItemBar.put(ItemBar.defaults(), 5, 'apple'), r = ItemBar.resolve('apple', P.gear, INV), t = ItemBar.resolve('tool:axe', P.gear, INV);
    return { r, t, missing: ItemBar.resolve('carrot', P.gear, INV), lit: ItemBar.litIndex(bar, 0, r.hand, INV), litTool: ItemBar.litIndex(bar, 4, -1, INV), view: ItemBar.view('apple', P.gear, INV),
      next: ItemBar.step(bar, 0, 1, Object.assign({}, P.gear, { hoe: '', sword: '', rod: '', axe: '' }), INV) };
  })()`);
  assert(out.r && out.r.hand >= 0, 'apple found in the bag'); same(out.t, { sel: 4 }); assert.strictEqual(out.missing, null);
  assert.strictEqual(out.lit, 5); assert.strictEqual(out.litTool, 4);
  assert(out.view.have && out.view.count >= 3);
  assert(out.next >= 1, 'stepping finds the next slot with something in it');
});

test('nobody rides: the Ride button finds nothing and the ride command does nothing', () => {
  const out = run(`(() => { const a = pony(P.x + 0.5, P.y); const found = findRide(P, { [a.id]: a }, A); S.receiveCommand(A, { type: 'ride', animal: a.id }); return { found, mount: P.mount }; })()`);
  assert.strictEqual(out.found, null); assert.strictEqual(out.mount, '');
});

test('a gentled catch becomes your friend: it follows you, no leash', () => {
  const out = run(`(() => {
    const id = S.animals.spawn('pony_earth', P.x + 1, P.y, undefined, { level: 1 }), a = S.animals.animals[id];
    S.animals.capture(id, A); a.calm = 1; S.animals._settle(a);
    return { owner: a.owner === A, leashed: a.leashed, follow: a.follow };
  })()`);
  assert(out.owner); assert.strictEqual(out.leashed, false); assert.strictEqual(out.follow, true);
});

test('a pony left alone goes home after a while and is kept as a known pony (away)', () => {
  const out = run(`(() => {
    const a = pony(P.x + 30, P.y); a.stay = true; globalThis.LONER = a;
    S._ponyAwayTick(CONFIG.sim.ponyAway.after - 1);
    const stillHere = !!S.animals.animals[a.id];
    S._ponyAwayTick(2);
    const pets = S.animals.petsOf(A, S.tick + 1), listed = pets.find(p => p.id === a.id);
    return { stillHere, gone: !S.animals.animals[a.id], away: !!S.animals.away[a.id], listed: listed && listed.away };
  })()`);
  assert(out.stillHere, 'not before its time'); assert(out.gone && out.away, 'it left the world'); assert.strictEqual(out.listed, true, 'still yours: listed as away');
});

test('ponies that follow, live in a town, work, or have you nearby never go away', () => {
  const out = run(`(() => {
    const f = pony(P.x + 30, P.y); f.follow = true;
    const n = pony(P.x + 2, P.y); n.stay = true;
    const m = pony(P.x + 40, P.y); m.main = true;
    S._ponyAwayTick(CONFIG.sim.ponyAway.after * 3);
    return [f, n, m].map(a => !!S.animals.animals[a.id]);
  })()`);
  same(out, [true, true, true]);
});

test('a known pony can be called back (it follows you) or moved into a town (it appears there)', () => {
  const out = run(`(() => {
    S._ponyCall(A, { animal: LONER.id });
    const back = S.animals.animals[LONER.id], near = back && Math.hypot(back.x - P.x, back.y - P.y) < 3, follows = back && back.follow;
    S.animals.sendAway(LONER.id);
    const town = S._ensureTowns().meadows;
    S._townJoin(A, { animal: LONER.id, town: 'meadows', house: '-' });
    const t = S.animals.animals[LONER.id];
    return { near, follows, inTown: t && t.town && t.town.id, close: t && Math.hypot(t.x - town.x, t.y - town.y) < 2, away: !!S.animals.away[LONER.id] };
  })()`);
  assert(out.near && out.follows, 'called back beside you, following');
  assert.strictEqual(out.inTown, 'meadows'); assert(out.close, 'it is in the town'); assert(!out.away);
});

test('known ponies survive a world save and a character save', () => {
  const out = run(`(() => {
    S.playerKeys[A] = 'friendkey';
    const a = pony(P.x + 5, P.y); S.animals.sendAway(a.id);
    const clean = SaveData.sanitizeWorld(JSON.parse(JSON.stringify(SaveData.exportWorld(S))));
    const saved = clean.pets.filter(q => q.away).length;
    const S2 = new GameServer(4242); S2._restoreOwnedPets(clean.pets);
    const ch = SaveData.sanitizeCharacter(JSON.parse(JSON.stringify(SaveData.exportCharacter(S, A))));
    return { saved, restored: Object.keys(S2.animals.away).length, inWorld: Object.values(S2.animals.animals).some(b => b.look && b.look.join() === a.look.join()), charAway: ch.pets.filter(q => q.away).length };
  })()`);
  assert(out.saved >= 1, 'saved as away'); assert(out.restored >= 1, 'back as away'); assert(!out.inWorld, 'not in the world');
  assert(out.charAway >= 1, 'the character save keeps it too');
});

test('feeding: food dragged from the Bag onto your pony is eaten and makes it fonder; an apple heals a hurt pony; out of reach does nothing', () => {
  const out = run(`(() => {
    const a = pony(P.x + 1, P.y);
    const food = Object.keys(ItemDefs).find(id => ItemDefs[id].food && !ItemDB.isApple(id) && a.opinionOf(id) !== 'disliked');
    INV.add(food, 2); INV.add('apple', 2);
    const slotOf = id => { for (let i = 0; i < INV.size; i++) if (INV.itemIdAt(i) === id) return i; return -1; };
    const before = INV.count(food), bond0 = JSON.stringify(a.bond(A));
    S._feedPonyItem(A, a.id, slotOf(food));
    const ate = INV.count(food) === before - 1, fonder = JSON.stringify(a.bond(A)) !== bond0;
    a.hp = 1; const apples = INV.count('apple');
    S._feedPonyItem(A, a.id, slotOf('apple'));
    const healed = a.hp > 1 && INV.count('apple') === apples - 1;
    const far = pony(P.x + 20, P.y), left = INV.count('apple');
    S._feedPonyItem(A, far.id, slotOf('apple'));
    return { food, ate, fonder, healed, farSkipped: INV.count('apple') === left };
  })()`);
  assert(out.food, 'some food exists'); assert(out.ate, 'the food was eaten'); assert(out.fonder, 'friendship went up');
  assert(out.healed, 'the apple healed it'); assert(out.farSkipped, 'too far: nothing happens');
});

test('pegasus flight: an earth pony cannot fly; a pegasus player takes off, lifts, lands when the flight runs out, then rests', () => {
  const out = run(`(() => {
    const look = CharacterLook.sanitize(P.appearance) || CharacterLook.defaults();
    look[CharacterLook.PONY] = 0; P.appearance = look.slice();
    S._useAbility(A, 'fly'); const earth = !!P.flying;
    look[CharacterLook.PONY] = 1; P.appearance = look.slice(); P.flyCd = 0;
    S._useAbility(A, 'fly'); const up = !!P.flying;
    for (let i = 0, n = Math.ceil((P.flyDur || 5) / TICK_DT) + 40; i < n; i++) { S.receiveInput(A, { moveX: 1, moveY: 0, action: false, interact: false, slot: 0, seq: 9000 + i }); S.step(); }
    return { earth, up, landed: !P.flying, cd: P.flyCd > 0 };
  })()`);
  assert(!out.earth, 'earth ponies stay on the ground'); assert(out.up, 'a pegasus flies'); assert(out.landed, 'it lands'); assert(out.cd, 'then rests');
});

test('pony chatter: a pony says something when told to follow and when fed, and near ponies chat', () => {
  const out = run(`(() => {
    S.pendingEvents = [];
    const a = pony(P.x + 1, P.y); a.follow = false; a.stay = true;
    S._ponyCmd(A, { animal: a.id, mode: 'follow' });
    const said = S.pendingEvents.filter(e => e.type === 'ponySay' && e.id === a.id).length;
    S._ponySay(a, 'fed', true);
    const fed = S.pendingEvents.filter(e => e.type === 'ponySay' && e.id === a.id).length;
    const b = pony(P.x + 2, P.y);
    S.pendingEvents = [];
    for (let i = 0; i < 4000; i++) { S.tick++; S._ponyChatterTick(); }
    return { said, fed, chat: S.pendingEvents.filter(e => e.type === 'ponySay').length };
  })()`);
  assert(out.said >= 1, 'it spoke'); assert(out.fed > out.said, 'fed line'); assert(out.chat >= 1, 'ponies chat on their own');
});

test('a wild pony does not run from you; pets, hellos and snacks fill its hearts, and with three full hearts it comes with you', () => {
  const out = JSON.parse(run(`(() => {
    const id = S.animals.spawn('pony_earth', P.x + 3, P.y, 7, { level: 1 }), w = S.animals.animals[id];
    for (let i = 0; i < 40; i++) S.step();
    const stayed = Math.hypot(w.x - P.x, w.y - P.y) < 5, state = w.state;
    const near = () => { w.x = P.x + 1; w.y = P.y; };
    near(); const acts = Interactions.list(S.map, {}, P, '', S.animals.animals, A).filter(x => x.animal && x.animal.id === id).map(x => x.kind);
    InteractionHandlers.hi(S, A, P, { animal: w }); InteractionHandlers.pet(S, A, P, { animal: w });
    const hearts = w.hearts(A), mine1 = w.owner === A;
    INV.add('apple', 5); P.held = 'apple';
    for (let k = 0; k < 6 && w.owner !== A; k++) { near(); S.tick += 200; InteractionHandlers.treat(S, A, P, { animal: w }); }
    P.held = '';
    return JSON.stringify({ stayed, state, acts, hearts, mine1, owner: w.owner === A, follow: !!w.follow });
  })()`));
  assert(out.stayed, 'it did not bolt: ' + out.state);
  assert(out.acts.includes('hi') && out.acts.includes('pet'), out.acts.join());
  assert(out.hearts > 0 && !out.mine1, JSON.stringify(out));
  assert(out.owner && out.follow, 'it came with you: ' + JSON.stringify(out));
});

console.log(`\n${passed} passed${process.exitCode ? ', some FAILED' : ''}`);
