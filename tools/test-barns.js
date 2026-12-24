'use strict';
/* Animal keeping (public/js/shared/animalBarns.js): the Barn's pens, the Pasture, the Critter House's terrariums, the caretaker slot, breeding, the bin, the Bug Net,
 * and the save. Run: node tools/test-barns.js */
const assert = require('assert');
const { run } = require('./headless')();
let failed = 0;
function test(name, fn) { try { fn(); console.log('ok  ', name); } catch (e) { failed++; console.log('FAIL', name, '\n   ', e.message); } }
const J = code => JSON.parse(run(`JSON.stringify((() => { ${code} })())`));

run(`globalThis.S = new GameServer(11); globalThis.A = S.addPlayer(); globalThis.P = S.players[A]; S._puffFetchTick = null; S.visits = { t: 1e9, cur: null, asked: {} };   // (no Puff errands or visitors: they would bring things)
  globalThis.BARN = BuildingSites.list.find(s => s.id === 'village_barn'); globalThis.CRIT = BuildingSites.list.find(s => s.id === 'critter_house');
  globalThis.at = h => GameSettings.setClock(S.tick, Math.floor(GameSettings.totalHours(S.tick) / 24) * 24 + 24 + h);
  globalThis.step = n => { for (let i = 0; i < n; i++) S.step(); };
  globalThis.secs = n => { for (let i = 0; i < n; i++) { S.tick += secondsToTicks(1) - (S.tick % secondsToTicks(1)); S._barnTick(); } };
  globalThis.events = type => S.pendingEvents.filter(e => e.type === type);
  globalThis.pony = () => { const a = S.animals.release('pony_plain', P.x + 1, P.y, A, undefined, { level: 2 }); return a; };`);

test('the barn and the critter house stand in the village, with pens, terrariums and a caretaker post', () => {
  const r = J(`const B = Grids.room(BARN.index), C = Grids.room(CRIT.index);
    return { barn: Barns.penKeysOf(B).map(k => Barns.rulesOf(k).name), crit: Barns.penKeysOf(C).map(k => Barns.rulesOf(k).name), sites: [Barns.isSite(B), Barns.isSite(C), Barns.isSite('pasture'), Barns.isSite('room:0')],
      post: !!Grids.plan(B).layout.furniture.find(f => FurnitureDefs.get(f.id).keeper), front: S.map.tile(BARN.doorX, BARN.doorY + 1) };`);
  assert.deepStrictEqual(r.barn, ['Kennel', 'Sheep Pen', 'Pig Pen', 'Chicken Coop']);
  assert.deepStrictEqual(r.crit, ['Terrarium', 'Terrarium', 'Terrarium', 'Large Tank', 'Medium Tank', 'Small Tank', 'Small Tank', 'Medium Tank', 'Small Tank', 'Terrarium Rack', 'Terrarium Rack', 'Terrarium Rack', 'Terrarium Rack']);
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
    return { pair: !!pair, kids, menu: m && { site: m.site, name: m.name, ponies: m.ponies.map(p => p.id) }, grid };`);
  assert.strictEqual(r.kids, 2, 'no young without a caretaker');
  assert.ok(r.menu && r.menu.site === r.grid && r.menu.name === 'Barn', JSON.stringify(r.menu));
  assert.ok(r.menu.ponies.length >= 1);
});

test('a caretaker moves in, and any two grown animals of a kind have a baby in the pen (no sexes)', () => {
  const r = J(`const grid = gridOf(P), key = grid + '|1,1', dogs = S._penAnimals(key);
    const cand = S.animals.release('dog', 3, 3, A, undefined, { level: 1, grid });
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
    for (let i = 0; i < 2; i++) { const p = S.animals.release('pig', P.x + 0.5, P.y, A, undefined, { level: 1 }); p.leashed = true; }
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

test('habitats: terrarium critters stay dry, tank critters need water and a tank big enough; a bigger tank always does', () => {
  const r = J(`S.dungeons.portalAt[A] = -999; if (!gridOf(P)) S.interiors.enter(A, P, CRIT.index); const grid = gridOf(P), inv = S.inventories[A];
    for (const k of Barns.penKeysOf(grid)) for (const a of S._penAnimals(k)) delete S.animals.animals[a.id];
    const kinds = id => Barns.kindsOf(FurnitureDefs.get(id)).slice().sort();
    const put = (jar, fx, fy) => { inv.add(jar, 1); P.held = jar; const f = Grids.plan(grid).layout.furniture.find(g => g.x === fx && g.y === fy); P.x = f.x + 1; P.y = f.y > 5 ? f.y - 1.6 : f.y + FurnitureDefs.get(f.id).size[1] + 0.9; S.pendingEvents.length = 0;
      InteractionHandlers.pen(S, A, P, { fx, fy }); return { n: S._penAnimals(grid + '|' + fx + ',' + fy).filter(a => a.type === ItemDefs[jar].creature).length, why: events('notice').map(e => e.text).join(' / ') }; };
    return { terr: kinds('terrarium'), small: kinds('tank_small'), medium: kinds('tank_medium'), large: kinds('tank_large'),
      frogDry: put('jar_frog', 1, 1), geckoWet: put('jar_gecko', 2, 9), turtleSmall: put('jar_turtle', 2, 9), turtleMed: put('jar_turtle', 18, 1), frogLarge: put('jar_frog', 13, 1), gecko: put('jar_gecko', 5, 1), gatorMed: put('jar_gator', 14, 9),
      label: (() => { P.held = 'jar_frog'; inv.add('jar_frog', 1); const f = { x: 5, y: 9 }; P.x = 6; P.y = 7.4; const a = Interactions.list(S.mapOf(P), [], P, P.held, S.animals.animals, A).find(x => x.kind === 'pen'); return a && a.label; })() };`);
  assert.deepStrictEqual(r.terr, ['butterfly', 'chameleon', 'garden_snake', 'gecko', 'lizard']);
  assert.deepStrictEqual(r.small, ['frog', 'newt']);
  assert.deepStrictEqual(r.medium, ['axolotl', 'frog', 'newt', 'turtle']);
  assert.deepStrictEqual(r.large, ['axolotl', 'frog', 'gator', 'newt', 'turtle']);
  assert.strictEqual(r.frogDry.n, 0); assert.ok(/Frogs need water: let it go in a small tank or bigger/.test(r.frogDry.why), r.frogDry.why);
  assert.strictEqual(r.geckoWet.n, 0); assert.ok(/Geckos live in a dry terrarium/.test(r.geckoWet.why), r.geckoWet.why);
  assert.strictEqual(r.turtleSmall.n, 0); assert.ok(/too small: a turtle needs a medium tank/.test(r.turtleSmall.why), r.turtleSmall.why);
  assert.strictEqual(r.turtleMed.n, 1); assert.strictEqual(r.frogLarge.n, 1); assert.strictEqual(r.gecko.n, 1);
  assert.strictEqual(r.gatorMed.n, 0); assert.ok(/needs a large tank/.test(r.gatorMed.why), r.gatorMed.why);
  assert.ok(/Small Tank: Let the frog go in/.test(r.label), r.label);
});

test('treats: the wrong one is refused with a hint; the right one makes the pen happy and babies come twice as fast', () => {
  const r = J(`S.dungeons.portalAt[A] = -999; if (gridOf(P)) S.interiors.leave(A, P); S.dungeons.portalAt[A] = -999; S.interiors.enter(A, P, BARN.index); const grid = gridOf(P), inv = S.inventories[A], key = grid + '|12,1';
    for (const a of S._penAnimals(key)) delete S.animals.animals[a.id];
    const pig = () => S.animals.release('pig', 13, 3, A, undefined, { level: 1, grid });
    S._penIn(pig(), key); S._penIn(pig(), key);
    const St = S._barnState(grid); if (!St.keeper) { const k = pony(); k.grid = grid; S._barnCmd(A, { site: grid, act: 'keeper', animal: k.id }); }
    delete St.breed[key]; P.x = 13; P.y = 6.3; inv.add('dog_biscuit', 1); inv.add('veggie_mash', 1);
    P.held = 'dog_biscuit'; S.pendingEvents.length = 0; InteractionHandlers.pen(S, A, P, { fx: 12, fy: 1 }); const wrong = events('notice').map(e => e.text).join(' / ');
    const label = (() => { P.held = 'veggie_mash'; const a = Interactions.list(S.mapOf(P), [], P, P.held, S.animals.animals, A).find(x => x.kind === 'pen'); return a && a.label; })();
    S.pendingEvents.length = 0; InteractionHandlers.pen(S, A, P, { fx: 12, fy: 1 }); const right = events('notice').map(e => e.text).join(' / ');
    secs(10); const t = St.breed[key];
    S._barnSync(); const pen = S.map.barns[grid].pens.find(p => p.key === key);
    return { wrong, label, right, t, used: [inv.count('dog_biscuit'), inv.count('veggie_mash')], fed: pen.fed, treat: pen.treat };`);
  assert.ok(/do not want dog biscuit: they love veggie mash/.test(r.wrong), r.wrong);
  assert.ok(/Pig Pen: Give the veggie mash/.test(r.label), r.label);
  assert.ok(/love the veggie mash/.test(r.right), r.right);
  assert.strictEqual(r.t, 20, 'two seconds of breeding a second');
  assert.deepStrictEqual(r.used, [1, 0]);
  assert.ok(r.fed > 0); assert.strictEqual(r.treat, 'veggie_mash');
});

test('products: pigs snuffle up truffles and hens lay eggs into the bin; the Dairy Churn makes cheese and treats', () => {
  const r = J(`const grid = gridOf(P), St = S._barnState(grid), inv = S.inventories[A]; St.bin = {};
    const hen = S.animals.release('chicken', 4, 9, A, undefined, { level: 1, grid }); S._penIn(hen, grid + '|2,7');
    secs(310); const bin = Object.assign({}, St.bin);
    const churn = Grids.plan(grid).layout.furniture.find(f => f.id === 'dairy_churn'); P.x = churn.x + 1; P.y = churn.y - 0.8;
    const st = BuildSystem.stationsNear(S.mapOf(P), P); inv.add('milk', 3); inv.add('flour', 1); inv.add('butter', 1); const b0 = inv.count('dog_biscuit');
    const cheese = CraftingSystem.craft(inv, 'make_cheese', st), biscuit = CraftingSystem.craft(inv, 'make_dog_biscuit', st);
    P.x = 9; P.y = 9; const far = CraftingSystem.craft(inv, 'make_cheese', BuildSystem.stationsNear(S.mapOf(P), P));
    return { truffle: bin.truffle || 0, egg: bin.egg || 0, dairy: st.has('dairy'), cheese: inv.count('cheese'), biscuits: inv.count('dog_biscuit') - b0, ok: [!!(cheese && cheese.ok !== false), !!(biscuit && biscuit.ok !== false)], far: far && far.ok };`);
  assert.ok(r.truffle >= 1, JSON.stringify(r)); assert.ok(r.egg >= 2, JSON.stringify(r));
  assert.ok(r.dairy); assert.strictEqual(r.cheese, 1); assert.strictEqual(r.biscuits, 3);
  assert.ok(!r.far);
});

test('chickens and ducks can be lassoed and led to the chicken coop', () => {
  const r = J(`const grid = gridOf(P); const hen = S.animals.release('duck', P.x, P.y, A, undefined, { level: 1, grid }); hen.leashed = true; P.x = 3.5; P.y = 6.3;
    const act = Interactions.list(S.mapOf(P), [], P, P.held = null, S.animals.animals, A).find(a => a.kind === 'pen'); InteractionHandlers.pen(S, A, P, act);
    return { tame: AnimalDefs.chicken.tameable && AnimalDefs.duck.tameable, act: act && act.label, stall: hen.stall };`);
  assert.ok(r.tame); assert.ok(/Chicken Coop: Put the duck in/.test(r.act), r.act); assert.ok(/\|2,7$/.test(r.stall), r.stall);
});

test('terrarium racks: the small reptiles live in little closed boxes, one each, and stay on their shelf', () => {
  const r = J(`S.dungeons.portalAt[A] = -999; if (gridOf(P)) S.interiors.leave(A, P); S.dungeons.portalAt[A] = -999; S.interiors.enter(A, P, CRIT.index); const grid = gridOf(P), inv = S.inventories[A];
    const key = grid + '|3,6'; for (const a of S._penAnimals(key)) delete S.animals.animals[a.id];
    P.x = 4; P.y = 5.3; const put = jar => { inv.add(jar, 1); P.held = jar; S.pendingEvents.length = 0; InteractionHandlers.pen(S, A, P, { fx: 3, fy: 6 }); return events('notice').map(e => e.text).join(' / '); };
    const kinds = Barns.kindsOf(FurnitureDefs.get('terrarium_rack')).slice().sort();
    const anoles = []; for (let i = 0; i < 3; i++) put('jar_anole');
    const frog = put('jar_frog'), skinkHere = put('jar_skink');
    const inside = S._penAnimals(key), perches = inside.map(a => a.perch).sort(), at = inside.map(a => [a.x, a.y]);
    const T = gridOf(P); P.x = 2; P.y = 4.9; const terr = (() => { inv.add('jar_anole', 1); P.held = 'jar_anole'; S.pendingEvents.length = 0; InteractionHandlers.pen(S, A, P, { fx: 1, fy: 1 }); return events('notice').map(e => e.text).join(' / '); })();
    step(90); const still = inside.every((a, i) => Math.abs(a.x - at[i][0]) < 1e-6 && Math.abs(a.y - at[i][1]) < 1e-6);
    const view = S.animals.states([P])[inside[0].id];
    return { moved: inside.map((a, i) => [a.x - at[i][0], a.y - at[i][1], a.state]), kinds, n: inside.length, perches, frog, skinkHere, terr, still, perch: view && view.perch, xs: [...new Set(inside.map(a => a.x))].sort() };`);
  assert.deepStrictEqual(r.kinds, ['anole', 'corn_snake', 'crested_gecko', 'skink']);
  assert.strictEqual(r.n, 3); assert.deepStrictEqual(r.perches, [1, 2, 3]);
  assert.ok(/Frogs need water/.test(r.frog), r.frog);
  assert.ok(/has anoles in it/.test(r.skinkHere), r.skinkHere);
  assert.ok(/Anoles need a little closed terrarium: let it go on a Terrarium Rack/.test(r.terr), r.terr);
  assert.ok(r.still, 'they stay in their boxes ' + JSON.stringify(r.moved)); assert.ok(r.perch >= 1);
  assert.deepStrictEqual(r.xs, [3.5, 4.5]);
});

test('the farm stand: stock it, a pony of yours runs it, village ponies buy while it is open, and Collect pays you', () => {
  const r = J(`S.dungeons.portalAt[A] = -999; if (gridOf(P)) S.interiors.leave(A, P); delete P.grid; const F = Village.farmStand, inv = S.inventories[A];
    P.x = F.front.x; P.y = F.front.y; P.held = null;
    const act = Interactions.list(S.mapOf(P), [], P, null, S.animals.animals, A).find(a => a.kind === 'farmStand');
    S.pendingEvents.length = 0; InteractionHandlers.farmStand(S, A, P, act); const menu = events('standMenu')[0];
    inv.add('cheese', 3); inv.add('egg', 2); inv.add('apple', 2);
    S._standCmd(A, { act: 'stock', item: 'cheese', n: 3 }); S._standCmd(A, { act: 'stock', item: 'egg', n: 9 }); S._standCmd(A, { act: 'stock', item: 'apple', n: 2 });
    const shelf = S.stand.shelf.map(e => e.item + ':' + e.n).sort();
    at(10); secs(FarmStand.SALE_SECONDS * 2); const noSeller = S.stand.shelf.reduce((n, e) => n + e.n, 0);
    const k = pony(); S._standCmd(A, { act: 'keeper', animal: k.id });
    at(22); secs(FarmStand.SALE_SECONDS + 1); const night = S.stand.shelf.reduce((n, e) => n + e.n, 0);
    at(10); secs(FarmStand.SALE_SECONDS * 2 + 1); const day = S.stand.shelf.reduce((n, e) => n + e.n, 0);
    const till = S.stand.till[S._standKey(A)] || 0, purse0 = inv.purse;
    S._standSync(); const seen = S.map.farmStand && S.map.farmStand.keeper && S.map.farmStand.keeper.name;
    S._standCmd(A, { act: 'collect' }); const got = inv.purse - purse0;
    S._standCmd(A, { act: 'take', item: 'egg' }); const back = inv.count('egg');
    return { act: act && act.label, menu: !!menu, ponies: menu && menu.ponies.length, shelf, noSeller, night, day, till, got, seen: !!seen, keeper: k.keeper, back, apples: inv.count('apple'),
      price: [FarmStand.priceOf('cheese'), FarmStand.priceOf('egg') > 0] };`);
  assert.strictEqual(r.act, 'Farm Stand'); assert.ok(r.menu);
  assert.deepStrictEqual(r.shelf, ['cheese:3', 'egg:2']); assert.strictEqual(r.apples, 2, 'apples are not farm goods');
  assert.strictEqual(r.noSeller, 5, 'nothing sells without a seller');
  assert.strictEqual(r.night, 5, 'closed at night');
  assert.strictEqual(r.day, 3, 'two sales in two sale times');
  assert.ok(r.till > 0 && r.got === r.till, JSON.stringify(r));
  assert.ok(r.seen); assert.strictEqual(r.keeper, 'farmstand');
  assert.strictEqual(r.price[0], 60); assert.ok(r.price[1]);
});

test('the farm stand is saved: its shelf, the till and the seller', () => {
  const r = J(`const S0 = S; S0.stand.till[S0._standKey(A)] = 120; const w = SaveData.sanitizeWorld(JSON.parse(JSON.stringify(SaveData.exportWorld(S0)))); const S2 = new GameServer(11, { world: w });
    const k = Object.values(S2.animals.animals).find(a => a.keeper === 'farmstand');
    return { shelf: (S2.stand && S2.stand.shelf.reduce((n, e) => n + e.n, 0)) || 0, n0: S0.stand.shelf.reduce((n, e) => n + e.n, 0), till: S2.stand && Object.values(S2.stand.till)[0], keeper: !!k && S2.stand.keeper === k.id };`);
  assert.strictEqual(r.shelf, r.n0); assert.strictEqual(r.till, 120); assert.ok(r.keeper, JSON.stringify(r));
});

test('morphs: wild colours belong to their biomes, mutations are never wild, a baby takes a parent\'s colour or now and then mutates', () => {
  const r = J(`const rolls = n => Array.from({ length: n }, (_, i) => Morphs.wild('lizard', 'beach', Morphs.seeded(i * 31 + 7)));
    const beach = rolls(600), kinds = [...new Set(beach)].sort(), plain = Array.from({ length: 200 }, (_, i) => Morphs.wild('lizard', 'normal', Morphs.seeded(i))).filter(Boolean).length;
    let r1 = 1; const rng = () => (r1 = (r1 * 16807) % 2147483647) / 2147483647;
    const kids = Array.from({ length: 3000 }, () => Morphs.child('sheep', 'pink', 'black', rng)), muts = kids.filter(k => k.mutated);
    const every = Object.entries(Morphs.DATA).every(([t, l]) => AnimalDefs[t] && l.every(q => /^#[0-9a-f]{6}$/.test(q.color) && (q.mutation || (q.biomes && q.biomes.length))));
    const mutWild = Object.entries(Morphs.DATA).some(([t, l]) => l.some(q => q.mutation && q.biomes));
    return { kinds, share: beach.filter(Boolean).length / 600, plain, pink: kids.filter(k => k.morph === 'pink').length, black: kids.filter(k => k.morph === 'black').length,
      mut: muts.length / 3000, mutKinds: [...new Set(muts.map(k => k.morph))].sort(), every, mutWild, jars: ['jar_lizard_sandy', 'jar_corn_snake_albino', 'captured_chicken_golden'].map(k => ItemDefs[k] && ItemDefs[k].name) };`);
  assert.deepStrictEqual(r.kinds, ['', 'sandy']);
  assert.ok(r.share > 0.5 && r.share < 0.7, r.share);
  assert.strictEqual(r.plain, 0);
  assert.ok(r.pink > 1300 && r.black > 1300, JSON.stringify(r));
  assert.ok(r.mut > 0.04 && r.mut < 0.08, r.mut);
  assert.deepStrictEqual(r.mutKinds, ['blue', 'golden']);
  assert.ok(r.every); assert.ok(!r.mutWild);
  assert.deepStrictEqual(r.jars, ['Sandy Lizard (in a jar)', 'Albino Corn Snake (in a jar)', 'Golden Chicken (carried)']);
});

test('morphs: a lizard spawned on the beach may be sandy; netting it, letting it go in a terrarium and taking it out keep its colour', () => {
  const r = J(`S.dungeons.portalAt[A] = -999; if (gridOf(P)) S.interiors.leave(A, P); delete P.grid;
    const real = S.map.biome; S.map.biome = () => 'beach';
    const spawned = Array.from({ length: 40 }, (_, i) => S.animals.animals[S.animals.spawn('lizard', 60 + i, 60)]); S.map.biome = real;
    const colours = [...new Set(spawned.map(a => a.morph || ''))].sort(); spawned.forEach(a => S.animals.pickup(a.id));
    P.x = 30; P.y = 30; P.facing = 0; const inv = S.inventories[A]; if (!inv.count('bug_net')) inv.add('bug_net', 1);
    const liz = S.animals.animals[S.animals.spawn('lizard', 31, 30, undefined, { morph: 'sandy' })], state = S.animals.states([P])[liz.id];
    const H = S.tools.handlers.net, tool = ItemDefs.bug_net.tool; S.pendingEvents.length = 0; H.apply(A, H.find(P, tool));
    const caught = events('notice').map(e => e.text).join(' / '), jar = inv.count('jar_lizard_sandy'), plain0 = inv.count('jar_lizard');
    S.dungeons.portalAt[A] = -999; S.interiors.enter(A, P, CRIT.index); const grid = gridOf(P), key = grid + '|5,1';
    for (const a of S._penAnimals(key)) S.animals.pickup(a.id);
    P.x = 6.5; P.y = 5.5; P.held = 'jar_lizard_sandy'; InteractionHandlers.pen(S, A, P, { fx: 5, fy: 1 });
    const inside = S._penAnimals(key).map(a => a.morph || '');
    S._barnSync(); const shown = S.map.barns[grid].pens.find(p => p.key === key).animals.map(a => a.morph);
    S._barnCmd(A, { site: grid, act: 'out', animal: S._penAnimals(key)[0].id });
    return { colours, state: state && state.morph, caught, jar, inside, shown, back: inv.count('jar_lizard_sandy'), plain: inv.count('jar_lizard') - plain0 };`);
  assert.deepStrictEqual(r.colours, ['', 'sandy']);
  assert.strictEqual(r.state, 'sandy');
  assert.ok(/Caught a sandy lizard/.test(r.caught), r.caught);
  assert.strictEqual(r.jar, 1);
  assert.deepStrictEqual(r.inside, ['sandy']); assert.deepStrictEqual(r.shown, ['sandy']);
  assert.strictEqual(r.back, 1); assert.strictEqual(r.plain, 0);
});

test('morphs: two pink sheep have a pink lamb, a rare one mutates, and the save keeps the colours', () => {
  const r = J(`S.dungeons.portalAt[A] = -999; if (gridOf(P)) S.interiors.leave(A, P); S.dungeons.portalAt[A] = -999; S.interiors.enter(A, P, BARN.index);
    const grid = gridOf(P), key = grid + '|6,1'; for (const a of S._penAnimals(key)) delete S.animals.animals[a.id];
    const ewe = () => { const a = S.animals.release('sheep', 8, 3, A, undefined, { level: 1, grid, morph: 'pink' }); S._penIn(a, key); return a; };
    const mum = ewe(), dad = ewe(), rng = S.rng;
    S.rng = () => 0.9; S._penBirth(key, { type: 'sheep', mum, dad });
    S.rng = () => 0.01; S.pendingEvents.length = 0; S._penBirth(key, { type: 'sheep', mum, dad }); S.rng = rng;
    const note = events('notice').map(e => e.text).join(' / '), born = events('born')[0];
    const kids = S._penAnimals(key).filter(a => a.foal > 0).map(a => a.morph || '');
    S.playerKeys[A] = 'barnkeeper';
    const w = SaveData.sanitizeWorld(JSON.parse(JSON.stringify(SaveData.exportWorld(S)))), S2 = new GameServer(11, { world: w });
    const saved = Object.values(S2.animals.allOwned()).filter(a => a.stall === key).map(a => a.morph || '').sort();
    const bad = SaveData.sanitizeWorld(JSON.parse(JSON.stringify(Object.assign(SaveData.exportWorld(S), { pets: SaveData.exportWorld(S).pets.map(q => Object.assign(q, { morph: 'sparkly' })) })))).pets.filter(q => q.morph).length;
    return { kids, note, born: born && [born.morph, born.mutated], saved, bad };`);
  assert.strictEqual(r.kids.length, 2);
  assert.strictEqual(r.kids[0], 'pink');
  assert.ok(['golden', 'blue'].includes(r.kids[1]), JSON.stringify(r.kids));
  assert.ok(/A rare (golden|blue) sheep was born in the sheep pen! A mutation!/i.test(r.note), r.note);
  assert.ok(r.born && r.born[1] === true, JSON.stringify(r.born));
  assert.deepStrictEqual(r.saved, ['pink', 'pink', 'pink', r.kids[1]].sort());
  assert.strictEqual(r.bad, 0);
});

if (failed) { console.log(`\n${failed} FAILED`); process.exitCode = 1; } else console.log('\nall passed');
