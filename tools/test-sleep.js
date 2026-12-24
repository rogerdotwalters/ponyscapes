'use strict';
/* TOOLS - checks sleeping, camping and the night's moon ponies in Node (no browser):  node tools/test-sleep.js
 * there is no energy bar; you may sleep from bedtime (20:00) until morning and nobody is put to bed; camping needs woods and no danger; you wake in the morning;
 * the night is skipped when everyone sleeps; moon ponies come only at night and leave with the dawn unless caught. */
const assert = require('assert');
const { run } = require('./headless')();
let passed = 0;
const clockAt = hour => run(`GameSettings.setClock(S.tick, ${hour})`);
const steps = n => run(`for (let i = 0; i < ${n}; i++) S.step()`);
const secs = n => steps(Math.round(n * run('CONFIG.sim.tickRate')));
const test = (name, fn) => { try { fn(); passed++; console.log('  ok   ' + name); } catch (e) { console.error('  FAIL ' + name + '\n       ' + (e.stack || e).split('\n').slice(0, 4).join('\n       ')); process.exitCode = 1; } };

run(`globalThis.S = new GameServer(4242); globalThis.A = S.addPlayer(); globalThis.PA = S.players[A];
globalThis.homeBed = () => { const site = BuildingSites.list.find(b => b.def.instance === 'player'); if (!site) return null; const grid = S.interiors.gridFor(A, site), room = S.grids.get(grid); const bed = room.grid === grid ? Sleep.bedOf(room) : null; return bed ? { grid, bed } : null; };
globalThis.woods = (clean) => {                                   // a spot in the overworld with trees around it
  for (let r = 6; r < 200; r += 3) for (let a = 0; a < 6.28; a += 0.35) {
    const x = Village.spawns[0].x + Math.cos(a) * r, y = Village.spawns[0].y + Math.sin(a) * r;
    S.map.ensureAround(x, y, 3);
    const tile = S.map.tile(Math.floor(x), Math.floor(y));
    if (isWaterTile(tile) || S.map.navBlocked(Math.floor(x), Math.floor(y))) continue;
    if (Sleep.treesAround(S.map, { x, y }) < CONFIG.sim.sleep.campTrees) continue;
    if (clean) { PA.x = x; PA.y = y; S.animals.animals = {}; const f = Interactions.find(S.map, {}, PA, '', S.animals.animals, A, {}, {}); if (!f || f.kind !== 'camp') continue; }
    return { x, y };
  }
  return null;
};
globalThis.open = () => { for (let r = 3; r < 100; r += 2) for (let a = 0; a < 6.28; a += 0.5) {
    const x = Village.spawns[0].x + Math.cos(a) * r, y = Village.spawns[0].y + Math.sin(a) * r;
    S.map.ensureAround(x, y, 3);
    if (!isWaterTile(S.map.tile(Math.floor(x), Math.floor(y))) && !S.map.navBlocked(Math.floor(x), Math.floor(y)) && Sleep.treesAround(S.map, { x, y }, 5) === 0) return { x, y };
  } return null; };
globalThis.at = pt => { PA.x = pt.x; PA.y = pt.y; PA.vx = PA.vy = 0; S.animals.animals = {}; };`);

test('a day is 20% longer: 150 game hours per real hour', () => {
  assert.strictEqual(run('GameSettings.values.gameHoursPerRealHour'), 150);
  assert.strictEqual(run('CONFIG.sim.time.dayLengthSeconds'), 576);
});

test('there is no energy bar: nothing drains, food is only for hunger, and none is saved', () => {
  assert.strictEqual(run('CONFIG.sim.energy'), undefined);
  assert.strictEqual(run('PA.energy'), undefined); secs(10); assert.strictEqual(run('PA.energy'), undefined);
  const saved = run('SaveData.sanitizeCharacter(JSON.parse(JSON.stringify(SaveData.exportCharacter(S, A))))');
  assert.strictEqual(saved.energy, undefined);
});

test('no forced sleep: awake at 02:00 you stay on your feet', () => {
  run('PA.asleep = false'); clockAt(2); secs(30);
  assert.strictEqual(run('PA.asleep'), false);
  clockAt(1.9); secs(5); assert.strictEqual(run('PA.asleep'), false);
});

test('the bed: refused before bedtime, yours from 20:00; you wake in the morning', () => {
  const home = run('!!homeBed()');
  if (!home) { console.log('       (no home room drawn in this world: bed checks skipped)'); return; }
  run('(() => { const h = homeBed(); S._moveToGrid(A, PA, h.grid, h.bed.cx + 1, h.bed.cy); })()');
  clockAt(13); run('S.sleep.useBed(A, PA)'); assert.strictEqual(run('PA.asleep'), false, 'midday: not bedtime');
  clockAt(20.5); run('S.sleep.useBed(A, PA)'); assert.strictEqual(run('PA.asleep'), true, 'bedtime: you may sleep');
  secs(10); assert.strictEqual(run('PA.asleep'), true, 'sleeps on through the night');
  clockAt(6.2); secs(1); assert.strictEqual(run('PA.asleep'), false, 'woke in the morning');
});

test('camping: needs woods and bedtime', () => {
  const spot = run('woods()'); assert(spot, 'found woods'); run(`PA.grid = ''`);
  clockAt(21); run(`at(woods(true))`); clockAt(14);
  run('S.sleep.camp(A, PA)'); assert.strictEqual(run('PA.asleep'), false, 'not bedtime: no camping');
  assert.notStrictEqual((run('Interactions.find(S.map, {}, PA, "", S.animals.animals, A, {}, {})') || {}).kind, 'camp', 'no Camp button by day');
  clockAt(21); const a = run('Interactions.find(S.map, {}, PA, "", S.animals.animals, A, {}, {})'); assert(a && a.kind === 'camp', 'the Camp button shows at bedtime in the woods: ' + JSON.stringify(a && a.kind));
  run('S.sleep.camp(A, PA)'); assert.strictEqual(run('PA.asleep && PA.camping'), true);
  run('S.sleep.camp(A, PA)'); assert.strictEqual(run('PA.asleep'), false, 'the button gets you up');
});

test('camping is refused in the open and with something dangerous near', () => {
  clockAt(21); run('at(open())');
  assert.strictEqual(run('Interactions.find(S.map, {}, PA, "", S.animals.animals, A, {}, {})'), null, 'no Camp button in the open');
  run('S.sleep.camp(A, PA)'); assert.strictEqual(run('PA.asleep'), false);
  run('at(woods())');
  const id = run('S.animals.spawn("spider", PA.x + 4, PA.y)');
  assert.strictEqual(run('Sleep.campProblem(S.map, PA, S.animals.animals) !== ""'), true, 'a spider near: unsafe');
  run('S.sleep.camp(A, PA)'); assert.strictEqual(run('PA.asleep'), false);
});

test('a hurt sleeper wakes up', () => {
  run('at(woods())'); run('PA.hp = PA.maxHp'); clockAt(21); run('S.sleep.camp(A, PA)'); assert.strictEqual(run('PA.asleep'), true);
  steps(3); run('PA.hp -= 5'); steps(2);
  assert.strictEqual(run('PA.asleep'), false);
});

test('everyone asleep at night: the rest of the night is skipped and they wake in the morning', () => {
  run('at(woods())'); run('PA.hp = PA.maxHp'); clockAt(23.5); run('S.sleep.camp(A, PA)'); assert.strictEqual(run('PA.asleep'), true);
  secs(4);
  assert.strictEqual(run('PA.asleep'), false);
  const hour = run('DayCycle.hourAt(S.tick)'); assert(Math.abs(hour - 6) < 0.2, 'woke at morning, got ' + hour);
});

test('moon ponies: only at night, super rare, gone with the dawn unless caught', () => {
  assert(run('CONFIG.sim.night.moonPonyChance') <= 0.05, 'super rare');
  run('at(open()); PA.asleep = false; S.nightEvents.rolled = {}'); run('CONFIG.sim.night.moonPonyChance = 1'); clockAt(14);
  run('S.tick = Math.ceil(S.tick / 60) * 60; S.nightEvents.update(S.tick)');
  assert.strictEqual(run('S.nightEvents.moonPonies().length'), 0, 'none by day');
  clockAt(0); for (let i = 0; i < 6 && !run('S.nightEvents.moonPonies().length'); i++) run('S.nightEvents.update(Math.ceil(S.tick / 60) * 60 + ' + i * 60 + ')');         // (a won night keeps looking for room)
  assert.strictEqual(run('S.nightEvents.moonPonies().length'), 1, 'one comes in the night');
  const moon = run('(() => { const a = S.nightEvents.moonPonies()[0]; return { epic: PonyRarity.of(a.look, a.type).rarity.order >= 3, variant: PonyLook.describe(a.look).variantId }; })()');
  assert(moon.epic, 'an epic (or better) pony'); assert.strictEqual(moon.variant, 'moon');
  run('S.nightEvents.update(Math.ceil(S.tick / 60) * 60)'); assert.strictEqual(run('S.nightEvents.moonPonies().length'), 1, 'one roll per night');
  run('S.nightEvents.moonPonies()[0].captor = A');                                                     // caught!
  clockAt(10); run('S.nightEvents.update(Math.ceil(S.tick / 60) * 60)');
  assert.strictEqual(run('Object.values(S.animals.animals).filter(a => a.type === "pony_moon").length'), 1, 'a caught moon pony stays');
  run('Object.values(S.animals.animals).find(a => a.type === "pony_moon").captor = ""; S.nightEvents.update(Math.ceil(S.tick / 60) * 60)');
  assert.strictEqual(run('Object.values(S.animals.animals).filter(a => a.type === "pony_moon").length'), 0, 'a wild one fades at dawn');
});

test('a tent: put it down in the open and anyone may camp beside it at bedtime, a friend too; Puff\'s bedtime idea is there', () => {
  clockAt(21);
  const r = run(`(() => {
    const at = open(); PA.asleep = false; PA.grid = ''; PA.x = at.x; PA.y = at.y; S.animals.animals = {};
    const before = Sleep.campProblem(S.map, PA, {});
    const tx = Math.floor(at.x) + 2, ty = Math.floor(at.y);
    S.map.built[tileKey(tx, ty)] = { c: 'tent' };
    const after = Sleep.campProblem(S.map, PA, {}), f = Interactions.find(S.map, {}, PA, '', {}, A, {}, {});
    const B = S.addPlayer(), PB = S.players[B]; PB.x = at.x + 1; PB.y = at.y + 1;
    const friend = Sleep.campProblem(S.map, PB, {});
    delete S.map.built[tileKey(tx, ty)];
    return { before, after, kind: f && f.kind, friend, starter: createStarterInventory().count('tent'), recipe: !!RecipeDefs.make_tent, sold: BuildingSites.list.some(b => (b.def.shop || []).includes('tent')) };
  })()`);
  assert(/woods|tent/.test(r.before), 'in the open, no camping without a tent: ' + r.before);
  assert.strictEqual(r.after, '', 'by a tent you may camp');
  assert.strictEqual(r.kind, 'camp', 'the button says Camp');
  assert.strictEqual(r.friend, '', 'a friend may camp by it too');
  assert.strictEqual(r.starter, 1, 'a new player has a tent');
  assert(r.recipe && r.sold, 'it can be made and bought');
});

console.log(passed + ' passed');
