'use strict';
/* TOOLS - the Town Plan window's moves, in Node:  node tools/test-townplan.js
 * a home you built moves (its residents go with it), a stockpile moves with what it holds, a blueprint moves, the village's own buildings stay put,
 * and the town's paths are laid again to fit. */
const assert = require('assert');
const { run } = require('./headless')();
let passed = 0;
const test = (name, fn) => { try { fn(); passed++; console.log('  ok   ' + name); } catch (e) { console.error('  FAIL ' + name + '\n       ' + (e.stack || e).split('\n').slice(0, 5).join('\n       ')); process.exitCode = 1; } };

run(`globalThis.S = new GameServer(4242); globalThis.A = S.addPlayer(); globalThis.P = S.players[A];
  globalThis.T = S._ensureTowns().meadows; P.x = T.x; P.y = T.y;
  globalThis.spot = (w, h, from) => {                                    // a free place in town for a w x h building
    for (let r = from || 4; r < T.r - 3; r++) for (let a = 0; a < 24; a++) {
      const tx = Math.floor(T.x + Math.cos(a / 24 * 6.283) * r), ty = Math.floor(T.y + Math.sin(a / 24 * 6.283) * r);
      if (TownPlan.canMove(S.map, T, { tx: -999, ty: -999, w, h, key: 'x', plan: false }, tx, ty).ok) return [tx, ty];
    }
    return null;
  };
`);

test('a home moves to a free spot; its pony goes with it; paths are laid to its new door', () => {
  const out = JSON.parse(run(`(() => {
    const [x, y] = spot(3, 3, 6); BuildSystem.place(S.map, x, y, 'pony_cottage', 'c'); S.builtRev++;
    const key = String(tileKey(x, y)), a = S.animals.release('pony_earth', x + 1, y + 4, A, undefined, { level: 1 }); a.town = { id: 'meadows', house: key };
    for (let i = 0; i < 40; i++) S.step();
    const piece = TownPlan.pieces(S.map, T).find(q => q.key === key);
    let to = null; for (let r = 8; r < T.r - 3 && !to; r++) { const s = spot(3, 3, r); if (s && Math.hypot(s[0] - x, s[1] - y) > 6) to = s; }
    const moved = S._planMove(A, { key, tx: to[0], ty: to[1], plan: false, town: 'meadows' });
    const nk = String(tileKey(to[0], to[1])), d = doorOf('pony_cottage', to[0], to[1]);
    return JSON.stringify({ found: !!piece, moved, oldGone: !S.map.built[key] || !S.map.built[key].c, here: (S.map.built[nk] || {}).c, house: a.town.house === nk,
      routeToDoor: Roads.route(S.map, d, T) });
  })()`));
  assert(out.found && out.moved, JSON.stringify(out));
  assert(out.oldGone && out.here === 'pony_cottage' && out.house, JSON.stringify(out));
  assert(Array.isArray(out.routeToDoor) && out.routeToDoor.length === 0, 'the new door is on a path: ' + JSON.stringify(out.routeToDoor));
});

test('a stockpile moves with what it holds; a blueprint moves; nothing goes on water, outside the town or onto the village buildings', () => {
  const out = JSON.parse(run(`(() => {
    const [x, y] = spot(1, 1, 5); BuildSystem.place(S.map, x, y, 'stockpile_wood', 'c'); Stockpiles.ensure(S.map, x, y); S.map.stockpiles[tileKey(x, y)].items.log = 7;
    const [x2, y2] = spot(1, 1, 9), key = String(tileKey(x, y)), moved = S._planMove(A, { key, tx: x2, ty: y2, town: 'meadows' });
    const kept = ((S.map.stockpiles[tileKey(x2, y2)] || {}).items || {}).log;
    const [bx, by] = spot(2, 2, 7); S.map.projects = S.map.projects || {}; S.map.projects[tileKey(bx, by)] = { type: 'pony_cottage', tx: bx, ty: by, need: {}, have: {} };
    const [cx, cy] = spot(3, 3, 12), plan = S._planMove(A, { key: String(tileKey(bx, by)), tx: cx, ty: cy, plan: true, town: 'meadows' });
    const pc = { tx: x2, ty: y2, w: 1, h: 1, key: String(tileKey(x2, y2)), plan: false };
    const site = BuildingSites.list[0], fixed = TownPlan.pieces(S.map, T).find(q => q.fixed);
    return JSON.stringify({ moved, kept, plan, projAt: !!S.map.projects[tileKey(cx, cy)],
      outside: TownPlan.canMove(S.map, T, pc, Math.floor(T.x + T.r + 5), Math.floor(T.y)).ok,
      onSite: TownPlan.canMove(S.map, T, pc, site.x0, site.y0).ok, fixedMoves: fixed ? TownPlan.canMove(S.map, T, fixed, fixed.tx + 1, fixed.ty).ok : false });
  })()`));
  assert(out.moved && out.kept === 7, JSON.stringify(out));
  assert(out.plan && out.projAt, JSON.stringify(out));
  assert(!out.outside && !out.onSite && !out.fixedMoves, JSON.stringify(out));
});

test('the village\'s own buildings: locked until the town is a Town, then they move (the ground is made again, and it is saved)', () => {
  const out = JSON.parse(run(`(() => {
    S._townTick(); const info = S.map.townInfo.meadows, site = BuildingSites.list.find(s => s.id === 'vacant_home'), key = 'site' + site.index;
    info.residents = 2;
    const before = TownPlan.pieces(S.map, T).find(q => q.key === key), castle = TownPlan.pieces(S.map, T).find(q => q.type === 'castle');
    info.residents = 25;
    const after = TownPlan.pieces(S.map, T).find(q => q.key === key), castleAfter = TownPlan.pieces(S.map, T).find(q => q.type === 'castle');
    let to = null;
    for (let r = 6; r < T.r - 5 && !to; r++) for (let a = 0; a < 32 && !to; a++) {
      const tx = Math.floor(T.x + Math.cos(a / 32 * 6.283) * r), ty = Math.floor(T.y + Math.sin(a / 32 * 6.283) * r);
      if (Math.hypot(tx - site.x0, ty - site.y0) > 8 && TownPlan.canMove(S.map, T, after, tx, ty).ok) to = [tx, ty];
    }
    const old = [site.x0, site.y0], moved = S._planMove(A, { key, tx: to[0], ty: to[1], town: 'meadows' });
    const res = { lockedBefore: before.fixed, lock: before.lock, openAfter: !after.fixed, castleStays: castle.fixed && castleAfter.fixed, moved, to,
      now: [site.x0, site.y0], objNew: S.map.objAt(site.x0 + 1, site.y0 + 1) === OBJ.HOUSE, objOld: S.map.objAt(old[0] + 1, old[1] + 1) === OBJ.HOUSE && !BuildingSites.at(old[0] + 1, old[1] + 1) };
    const saved = JSON.parse(JSON.stringify(S.interiors.exportState()));
    BuildingSites.applyMoves({}); res.backHome = site.x0 === old[0] && site.y0 === old[1];
    S.interiors.restore(saved); res.restored = site.x0 === to[0] && site.y0 === to[1];
    BuildingSites.applyMoves({}); S._sitesMoved();
    return JSON.stringify(res);
  })()`));
  assert(out.lockedBefore && /Town/.test(out.lock), JSON.stringify(out));
  assert(out.openAfter && out.castleStays, JSON.stringify(out));
  assert(out.moved && out.now[0] === out.to[0] && out.now[1] === out.to[1], JSON.stringify(out));
  assert(out.objNew && !out.objOld, 'the ground was made again: ' + JSON.stringify(out));
  assert(out.backHome && out.restored, 'saved and restored: ' + JSON.stringify(out));
});

console.log(`\n${passed} passed`);
