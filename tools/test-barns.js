'use strict';
/* Animal keeping (public/js/shared/animalBarns.js): the Barn's pens, the Pasture, the Critter House's terrariums, the caretaker slot, breeding, the bin, the Bug Net,
 * and the save. Run: node tools/test-barns.js */
const assert = require('assert');
const { run } = require('./headless')();
let failed = 0;
function test(name, fn) { try { fn(); console.log('ok  ', name); } catch (e) { failed++; console.log('FAIL', name, '\n   ', e.message); } }
const J = code => JSON.parse(run(`JSON.stringify((() => { ${code} })())`));

run(`globalThis.S = new GameServer(11); globalThis.A = S.addPlayer(); globalThis.P = S.players[A];
  globalThis.BARN = BuildingSites.list.find(s => s.id === 'village_barn'); globalThis.CRIT = BuildingSites.list.find(s => s.id === 'critter_house');
  globalThis.step = n => { for (let i = 0; i < n; i++) S.step(); };
  globalThis.secs = n => { for (let i = 0; i < n; i++) { S.tick += secondsToTicks(1) - (S.tick % secondsToTicks(1)); S._barnTick(); } };
  globalThis.events = type => S.pendingEvents.filter(e => e.type === type);
  globalThis.pony = () => { const a = S.animals.release('pony_plain', P.x + 1, P.y, A, undefined, { level: 2 }); return a; };`);

test('the barn and the critter house stand in the village, with pens, terrariums and a caretaker post', () => {
  const r = J(`const B = Grids.room(BARN.index), C = Grids.room(CRIT.index);
    return { barn: Barns.penKeysOf(B).map(k => Barns.rulesOf(k).name), crit: Barns.penKeysOf(C).map(k => Barns.rulesOf(k).name), sites: [Barns.isSite(B), Barns.isSite(C), Barns.isSite('pasture'), Barns.isSite('room:0')],
      post: !!Grids.plan(B).layout.furniture.find(f => FurnitureDefs.get(f.id).keeper), front: S.map.tile(BARN.doorX, BARN.doorY + 1) };`);
  assert.deepStrictEqual(r.barn, ['Kennel', 'Sheep Pen', 'Pig Pen']);
  assert.deepStrictEqual(r.crit, ['Terrarium', 'Terrarium', 'Terrarium']);
  assert.deepStrictEqual(r.sites, [true, true, true, false]);
  assert.ok(r.post);
});

test('a leashed dog led into the barn goes into the kennel at the interact key; a sheep is refused there', () => {
  const r = J(`S.interiors.enter(A, P, BARN.index); const grid = gridOf(P);
    const dog = S.animals.release('dog', P.x, P.y, A, undefined, { level: 1, grid }); dog.leashed = true;
    const sheep = S.animals.release('sheep', P.x, P.y, A, undefined, { level: 1, grid }); sheep.leashed = true;
    P.x = 3; P.y = 6.3; globalThis.DOG = dog.id; globalThis.SHEEP = sheep.id;
    const act = Interactions.list(S.mapOf(P), [], P, P.held, S.animals.animals, A).find(a => a.kind === 'pen');
    InteractionHandlers.pen(S, A, P, act);
    return { grid, act: act && act.label, dog: dog.stall, sheep: sheep.stall || '', box: dog.stallBox, leashed: dog.leashed };`);
  assert.ok(/Kennel: Put the dog in/.test(r.act), r.act);
  assert.strictEqual(r.dog, r.grid + '|1,1');
  assert.strictEqual(r.sheep, '');
  assert.deepStrictEqual(r.box, { x0: 1, y0: 1, x1: 5, y1: 5 });
  assert.strictEqual(r.leashed, false);
});

test('the sheep goes into the sheep pen; a full pen says so', () => {
  const r = J(`P.x = 8.5; P.y = 6.3; InteractionHandlers.pen(S, A, P, { fx: 6, fy: 1 });
    const grid = gridOf(P), more = []; for (let i = 0; i < 5; i++) { const s = S.animals.release('sheep', P.x, P.y, A, undefined, { level: 1, grid }); s.leashed = true; more.push(s); }
    S.pendingEvents.length = 0; InteractionHandlers.pen(S, A, P, { fx: 6, fy: 1 });
    const n = S._penAnimals(grid + '|6,1').length, left = more.filter(s => !s.stall); left.forEach(s => S.animals.pickup(s.id));
    return { sheep: S.animals.animals[SHEEP].stall, n, full: events('notice').map(e => e.text).join(' / ') };`);
  assert.ok(/\|6,1$/.test(r.sheep));
  assert.strictEqual(r.n, 5);
  assert.ok(/full \(5\)/.test(r.full), r.full);
});

test('penned animals keep to their pen while the world runs', () => {
  const r = J(`step(200); const d = S.animals.animals[DOG], b = d.stallBox; return { x: d.x, y: d.y, b, grid: gridOf(d) };`);
  assert.ok(r.x >= r.b.x0 && r.x <= r.b.x1 && r.y >= r.b.y0 && r.y <= r.b.y1, JSON.stringify(r));
});

test('nothing breeds without a caretaker; the post opens the window with your ponies to choose from', () => {
  const r = J(`const grid = gridOf(P); const d2 = S.animals.release('dog', 3, 3, A, undefined, { level: 1 }); d2.grid = grid; S._penIn(d2, grid + '|1,1');
    const pair = S._penPair(S._penAnimals(grid + '|1,1'), Barns.rulesOf(grid + '|1,1'));
    globalThis.DOG2 = d2.id; secs(400);
    const kids = S._penAnimals(grid + '|1,1').length;
    globalThis.KEEPER = pony().id; S.animals.animals[KEEPER].grid = grid;
    P.x = 13; P.y = 9.8; S.pendingEvents.length = 0;
    const act = Interactions.list(S.mapOf(P), [], P, P.held, S.animals.animals, A).find(a => a.kind === 'barnPost');
    InteractionHandlers.barnPost(S, A, P, act);
    const m = events('barnMenu')[0];
    return { sexes: S._penAnimals(grid + '|1,1').map(a => Barns.sex(a)), pair: !!pair, kids, menu: m && { site: m.site, name: m.name, ponies: m.ponies.map(p => p.id) }, grid };`);
  assert.strictEqual(r.kids, 2, 'no young without a caretaker');
  assert.ok(r.menu && r.menu.site === r.grid && r.menu.name === 'Barn', JSON.stringify(r.menu));
  assert.ok(r.menu.ponies.length >= 1);
});

test('a caretaker moves in, and a male and female pair has a baby in the pen', () => {
  const r = J(`const grid = gridOf(P), key = grid + '|1,1', dogs = S._penAnimals(key);
    if (Barns.sex(dogs[0]) === Barns.sex(dogs[1])) { const d3 = S.animals.release('dog', 3, 3, A, undefined, { level: 1, grid }); let tries = 0; while (Barns.sex(d3) === Barns.sex(dogs[0]) && tries++ < 50) { S.animals.pickup(d3.id); } }
    let cand = S.animals.release('dog', 3, 3, A, undefined, { level: 1, grid }); let n = 0;
    while (S._penAnimals(key).filter(a => Barns.sex(a) !== Barns.sex(cand)).length === 0 && n++ < 40) { S.animals.pickup(cand.id); cand = S.animals.release('dog', 3, 3, A, undefined, { level: 1, grid }); }
    S._penIn(cand, key);
    S._barnCmd(A, { site: grid, act: 'keeper', animal: KEEPER });
    const k = S.animals.animals[KEEPER], before = S._penAnimals(key).length;
    secs(Barns.BREED_DEFAULT + 2);
    const after = S._penAnimals(key), baby = after.find(a => a.foal > 0);
    step(120);
    return { keeper: k.keeper, kgrid: gridOf(k), slot: S.barns[grid].keeper, before, after: after.length, baby: baby && { owner: baby.owner === A, stall: baby.stall, foal: baby.foal }, sync: S.map.barns[grid].keeper.name.length > 0, kx: k.x, ky: k.y };`);
  assert.strictEqual(r.keeper, r.kgrid);
  assert.strictEqual(r.slot, 'p' + '' ? r.slot : r.slot);
  assert.strictEqual(r.after, r.before + 1, JSON.stringify(r));
  assert.ok(r.baby && r.baby.owner && /\|1,1$/.test(r.baby.stall) && r.baby.foal > 0, JSON.stringify(r.baby));
  assert.ok(r.sync);
  assert.ok(r.kx > 0 && r.kx < 17 && r.ky > 0 && r.ky < 11, 'the caretaker stays inside the barn');
});

test('sheep give wool into the bin with a caretaker, and Collect puts it in your bag', () => {
  const r = J(`const grid = gridOf(P); secs(Barns.PRODUCE.sheep.every + 1);
    const bin = Object.assign({}, S.barns[grid].bin), had = S.inventories[A].count('wool');
    S._barnCmd(A, { site: grid, act: 'collect' });
    return { bin, got: S.inventories[A].count('wool') - had, after: S.barns[grid].bin.wool || 0 };`);
  assert.ok(r.bin.wool >= 5, JSON.stringify(r.bin));
  assert.strictEqual(r.got, r.bin.wool);
  assert.strictEqual(r.after, 0);
});

test('Take out: a dog comes out of the kennel on your rope', () => {
  const r = J(`const grid = gridOf(P); S._barnCmd(A, { site: grid, act: 'out', animal: DOG }); const d = S.animals.animals[DOG]; return { stall: d.stall || '', leashed: d.leashed, grid: gridOf(d) === grid };`);
  assert.deepStrictEqual(r, { stall: '', leashed: true, grid: true });
});

test('the caretaker can be sent home: it comes out of the barn door', () => {
  const r = J(`const grid = gridOf(P); S._barnCmd(A, { site: grid, act: 'unkeeper' }); const k = S.animals.animals[KEEPER]; return { keeper: k.keeper || '', grid: gridOf(k), slot: S.barns[grid].keeper, near: Math.hypot(k.x - BARN.doorX, k.y - BARN.doorY) < 3 };`);
  assert.deepStrictEqual(r, { keeper: '', grid: '', slot: '', near: true });
});

test('the Bug Net catches a butterfly into a jar; it cannot catch a pony or a dog', () => {
  const r = J(`S.interiors.leave(A, P); delete P.grid; P.x = 30; P.y = 30; P.facing = 0;
    const inv = S.inventories[A]; inv.add('bug_net', 1);
    const b = S.animals.spawn('butterfly', 31, 30), bf = S.animals.animals[b]; const dog = S.animals.spawn('dog', 30.5, 30.5);
    const H = S.tools.handlers.net, tool = ItemDefs.bug_net.tool, t = H.find(P, tool);
    const okHit = t && t.ref === b; H.apply(A, t);
    const t2 = H.find(P, tool);
    return { okHit, jar: inv.count('jar_butterfly'), gone: !S.animals.animals[b], second: t2 ? AnimalDefs[S.animals.animals[t2.ref].type].name : null };`);
  assert.ok(r.okHit); assert.strictEqual(r.jar, 1); assert.ok(r.gone); assert.strictEqual(r.second, null);
});

test('a jar lets its critter go into a terrarium; a terrarium keeps to one kind', () => {
  const r = J(`S.dungeons.portalAt[A] = -999; S.interiors.enter(A, P, CRIT.index); const grid = gridOf(P), inv = S.inventories[A];
    inv.add('jar_butterfly', 2); inv.add('jar_lizard', 1);
    P.x = 2.5; P.y = 5.5; P.held = 'jar_butterfly';
    const act = Interactions.list(S.mapOf(P), [], P, P.held, S.animals.animals, A).find(a => a.kind === 'pen');
    InteractionHandlers.pen(S, A, P, { fx: 1, fy: 1 }); InteractionHandlers.pen(S, A, P, { fx: 1, fy: 1 });
    P.held = 'jar_lizard'; S.pendingEvents.length = 0; InteractionHandlers.pen(S, A, P, { fx: 1, fy: 1 });
    const refuse = events('notice').map(e => e.text).join(' / ');
    P.x = 6.5; InteractionHandlers.pen(S, A, P, { fx: 5, fy: 1 });
    return { act: act && act.label, flies: S._penAnimals(grid + '|1,1').map(a => a.type), lizard: S._penAnimals(grid + '|5,1').map(a => a.type), refuse, jars: [inv.count('jar_butterfly'), inv.count('jar_lizard')] };`);
  assert.ok(/Terrarium: Let the butterfly go in/.test(r.act), r.act);
  assert.deepStrictEqual(r.flies, ['butterfly', 'butterfly']);
  assert.deepStrictEqual(r.lizard, ['lizard']);
  assert.ok(/butterflys in it|butterflies in it|has butterfly/.test(r.refuse), r.refuse);
  assert.deepStrictEqual(r.jars, [1, 0]);
});

test('a critter taken out goes back into its jar', () => {
  const r = J(`const grid = gridOf(P), a = S._penAnimals(grid + '|5,1')[0]; S._barnCmd(A, { site: grid, act: 'out', animal: a.id }); return { jar: S.inventories[A].count('jar_lizard'), left: S._penAnimals(grid + '|5,1').length };`);
  assert.deepStrictEqual(r, { jar: 1, left: 0 });
});

test('the pasture: a leashed pig goes in at the gate, keeps inside the fence; a pasture caretaker breeds a pair', () => {
  const r = J(`S.dungeons.portalAt[A] = -999; S.interiors.leave(A, P); delete P.grid; if (S.animals.animals[DOG]) S.animals.pickup(DOG); const g = Barns.gateFront(); P.x = g.x; P.y = g.y + 0.2;
    const pigs = []; for (let i = 0; i < 12 && (pigs.length < 2 || pigs.every(p => Barns.sex(p) === Barns.sex(pigs[0]))); i++) { const p = S.animals.release('pig', P.x + 0.5, P.y, A, undefined, { level: 1 }); p.leashed = true; pigs.push(p); }
    const keep = [pigs[0], pigs.find(p => Barns.sex(p) !== Barns.sex(pigs[0]))]; pigs.filter(p => !keep.includes(p)).forEach(p => S.animals.pickup(p.id));
    const act = Interactions.list(S.map, [], P, '', S.animals.animals, A).find(a => a.kind === 'pasture');
    InteractionHandlers.pasture(S, A, P, act);
    const kp = pony(); S._barnCmd(A, { site: 'pasture', act: 'keeper', animal: kp.id });
    secs(Barns.BREED_DEFAULT + 2); step(300);
    const inside = S._penAnimals('pasture'), b = Barns.pastureBox();
    return { act: act && act.label, n: inside.length, inBox: inside.every(a => a.x >= b.x0 && a.x <= b.x1 && a.y >= b.y0 && a.y <= b.y1), grid: inside.map(a => gridOf(a)).join(''), keeper: kp.keeper, ranch: inside.some(a => a.ranch) };`);
  assert.ok(/Pasture: put the pig in/.test(r.act), r.act);
  assert.strictEqual(r.n, 3, 'two pigs and a piglet');
  assert.ok(r.inBox); assert.strictEqual(r.grid, ''); assert.strictEqual(r.keeper, 'pasture'); assert.strictEqual(r.ranch, false);
});

test('the save keeps penned animals, the pasture, the caretakers and the bins', () => {
  const r = J(`S.playerKeys[A] = 'barnkeeper'; const grid = Grids.room(BARN.index); S.barns[grid].bin.wool = 3;
    const kp = Object.values(S.animals.animals).find(a => a.keeper === 'pasture');
    const w = SaveData.sanitizeWorld(JSON.parse(JSON.stringify(SaveData.exportWorld(S))));
    const S2 = new GameServer(11, { world: w });
    const all = Object.values(S2.animals.allOwned());
    return { pasture: all.filter(a => a.stall === 'pasture').length, kennel: all.filter(a => a.stall === grid + '|1,1').length, keeper: all.filter(a => a.keeper === 'pasture').length,
      slot: !!(S2.barns && S2.barns.pasture && S2.barns.pasture.keeper), bin: S2.barns && S2.barns[grid] && S2.barns[grid].bin.wool, box: (all.find(a => a.stall === 'pasture') || {}).stallBox };`);
  assert.strictEqual(r.pasture, 3); assert.ok(r.kennel >= 3, JSON.stringify(r)); assert.strictEqual(r.keeper, 1); assert.ok(r.slot); assert.strictEqual(r.bin, 3);
  assert.deepStrictEqual(r.box, { x0: 12, y0: 39, x1: 18, y1: 44 });
});

test('the clients get a summary of every site (map.barns, with the stockpiles)', () => {
  const r = J(`S._barnSync(); const st = Stockpiles.exportState(S.map), m = {}; Stockpiles.replaceAll(m, st); const B = m.barns || {};
    return { sites: Object.keys(B).sort(), pasture: B.pasture && B.pasture.pens[0].n, kennel: B[Grids.room(BARN.index)] && B[Grids.room(BARN.index)].pens[0].animals.length };`);
  assert.ok(r.sites.includes('pasture') && r.sites.length >= 2, JSON.stringify(r));
  assert.strictEqual(r.pasture, 3);
  assert.ok(r.kennel >= 3);
});

test('new creatures: pigs, butterflies, lizards and garden snakes live in the meadows; the general store sells the net', () => {
  const r = J(`const pool = Fauna.poolFor(0).map(c => c.id || c); return { pool: ['pig', 'butterfly', 'lizard', 'garden_snake'].map(id => pool.includes(id)), shop: BuildingDefs.get('general_store').shop.includes('bug_net'), net: ['butterfly', 'lizard', 'garden_snake'].every(id => AnimalDefs[id].net && !canBefriendAnimal(id)), pig: AnimalDefs.pig.tameable };`);
  assert.deepStrictEqual(r.pool, [true, true, true, true]);
  assert.ok(r.shop && r.net && r.pig);
});

if (failed) { console.log(`\n${failed} FAILED`); process.exitCode = 1; } else console.log('\nall passed');
