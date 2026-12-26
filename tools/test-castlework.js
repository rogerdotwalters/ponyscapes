'use strict';
/* TOOLS - checks fixing up the castle room by room with Pony Crystals in Node (no browser):  node tools/test-castlework.js
 * quests give crystals, a crystal mends the room you are in (no more slimes there), "+" spots rebuild its furniture, all rooms restore the castle, and it is saved. */
const assert = require('assert');
const { run } = require('./headless')();
let passed = 0;
const test = (name, fn) => { try { fn(); passed++; console.log('  ok   ' + name); } catch (e) { console.error('  FAIL ' + name + '\n       ' + (e.stack || e).split('\n').slice(0, 4).join('\n       ')); process.exitCode = 1; } };
run(`globalThis.S = new GameServer(4242); globalThis.A = S.addPlayer(); globalThis.PA = S.players[A]; globalThis.INV = S.inventories[A]; globalThis.CASTLE = BuildingSites.list.find(b => b.id === 'castle');
  globalThis.roomGrid = key => Grids.room(CASTLE.index, Grids.roomKeys(CASTLE).indexOf(key) || undefined);
  globalThis.into = key => { const grid = roomGrid(key), w = S.grids.get(grid), e = w.entryPoint(); S._moveToGrid(A, PA, grid, e.x, e.y); S.castleSlimes.enter(grid); return grid; };
  globalThis.slimes = grid => Object.values(S.animals.animals).filter(a => a.type === 'slime' && a.grid === grid).length;`);

test('a finished quest gives a Pony Crystal', () => {
  const out = JSON.parse(run(`(() => { const before = INV.count('pony_crystal'); const q = { id: 'tq', title: 'Test', giver: 'none', steps: [], reward: { coins: 1 } }; S.quests.log.active.tq = { step: 0 }; S.quests._complete(q); return JSON.stringify({ before, after: INV.count('pony_crystal') }); })()`));
  assert.strictEqual(out.after, out.before + 1, JSON.stringify(out));
});

test('no crystal, no fixing; a crystal mends the room: slimes gone, walls whole, furniture waiting behind "+" spots', () => {
  const out = JSON.parse(run(`(() => {
    INV.remove('pony_crystal', INV.count('pony_crystal'));
    const grid = into('library'), had = slimes(grid), w = S.grids.get(grid), ruinedFurn = w.plan.layout.furniture.length;
    S._castleRestore(A); const stillRuined = !CastleWork.restored('library');
    INV.add('pony_crystal', 1); S._castleRestore(A);
    const spots = CastleWork.spots('library');
    return JSON.stringify({ had, stillRuined, restored: CastleWork.restored('library'), left: INV.count('pony_crystal'), slimesNow: slimes(grid), layoutId: w.plan.layout.id,
      furnNow: w.plan.layout.furniture.length, spots: spots.length, all: CastleRooms.MODULES.library.furniture.length });
  })()`));
  assert(out.had > 0 && out.stillRuined, JSON.stringify(out));
  assert(out.restored && out.left === 0 && out.slimesNow === 0, JSON.stringify(out));
  assert.strictEqual(out.layoutId, 'castle_library'); assert.strictEqual(out.furnNow, 0); assert(out.spots > 0 && out.spots === out.all, JSON.stringify(out));
});

test('a mended room never fills with slimes again', () => {
  const n = run(`(() => { S.castleSlimes.populated.clear(); const g = into('library'); return slimes(g); })()`);
  assert.strictEqual(n, 0);
});

test('tapping a "+" builds that piece for planks (and not without them); it stands in the room, solid', () => {
  const out = JSON.parse(run(`(() => {
    const grid = roomGrid('library'), w = S.grids.get(grid), s = CastleWork.spots('library').find(q => FurnitureDefs.get(q.id).solid) || CastleWork.spots('library')[0];
    INV.remove('plank', INV.count('plank')); S._castleBuild(A, { i: s.i }); const without = CastleWork.isBuilt('library', s.i);
    INV.add('plank', 5); S._castleBuild(A, { i: s.i });
    const prop = w.propAt(s.x, s.y);
    return JSON.stringify({ without, built: CastleWork.isBuilt('library', s.i), planks: INV.count('plank'), prop: prop && prop.id, id: s.id, solid: FurnitureDefs.get(s.id).solid ? w.isSolid(s.x, s.y) : true, spotsLeft: CastleWork.spots('library').length, all: CastleRooms.MODULES.library.furniture.length });
  })()`));
  assert(!out.without && out.built && out.planks < 5, JSON.stringify(out));
  assert.strictEqual(out.prop, out.id); assert(out.solid); assert.strictEqual(out.spotsLeft, out.all - 1);
});

test('saved and restored with the world; sent to players', () => {
  const out = JSON.parse(run(`(() => { const saved = JSON.parse(JSON.stringify(S.interiors.exportState())); const before = JSON.stringify(CastleWork.wire());
    CastleWork.apply({}); const cleared = !CastleWork.restored('library'); S.interiors.restore(saved);
    const welcome = S.snapshots ? null : null; return JSON.stringify({ cleared, back: JSON.stringify(CastleWork.wire()) === before, wire: CastleWork.wire() }); })()`));
  assert(out.cleared && out.back && out.wire.library, JSON.stringify(out));
});

test('every room fixed: the castle stands restored', () => {
  const out = JSON.parse(run(`(() => { for (const k of CastleRooms.KEYS) { if (CastleWork.restored(k)) continue; into(k); INV.add('pony_crystal', 1); S._castleRestore(A); }
    return JSON.stringify({ all: CastleWork.allDone(), castle: BuildingVersions.isRestored('castle'), setting: S.settings.castleRestored, gateFurn: S.grids.get(roomGrid('gatehall')).plan.layout.furniture.length }); })()`));
  assert(out.all && out.castle && out.setting, JSON.stringify(out));
  assert.strictEqual(out.gateFurn, 0, 'still bare until the + spots are tapped');
});

console.log(`\n${passed} passed`);
