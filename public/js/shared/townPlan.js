'use strict';
/* SHARED - TOWN PLANNING (the Town Plan window: client/ui/townPlanUI.js). A town seen from above: every building you built there (homes, workshops,
 * stockpiles, decorations) and every building you planned (blueprints) can be picked up and dropped somewhere else in the town. The village's own
 * hand-built buildings stay where they are. When something moves, the town's paths are laid again from scratch to fit the new layout (townPaths.js).
 *
 *   TownPlan.pieces(map, town)          what is on the plan: [{ key, type, tx, ty, w, h, name, plan, fixed }]
 *   TownPlan.canMove(map, town, piece, tx, ty)   { ok, reason }: is there room for it there (its own old spot and the town's paths do not count)
 *   GameServer._planMove(id, { key, tx, ty, plan })   moves it, with everything that belongs to it, and lays the paths again. */
const TownPlan = {
  /** Every movable thing in a town, and (fixed: true) the village's own buildings, for drawing. */
  pieces(map, town) {
    const out = [], inTown = (tx, ty, w, h) => Math.hypot(tx + w / 2 - town.x, ty + h / 2 - town.y) <= town.r;
    for (const key of Object.keys(map.built)) {
      const c = map.built[key].c, def = c && StructureDefs[c];
      if (!def || def.partOf || /_part$/.test(c)) continue;
      const tx = keyTileX(key), ty = keyTileY(key), [w, h] = def.size || [1, 1];
      if (!inTown(tx, ty, w, h)) continue;
      out.push({ key: String(key), type: c, tx, ty, w, h, name: def.name, plan: false, fixed: false });
    }
    for (const [key, p] of Object.entries(map.projects || {})) {
      const def = StructureDefs[p.type]; if (!def) continue;
      const [w, h] = def.size || [1, 1];
      if (!inTown(p.tx, p.ty, w, h)) continue;
      out.push({ key: String(key), type: p.type, tx: p.tx, ty: p.ty, w, h, name: def.name, plan: true, fixed: false });
    }
    if (typeof BuildingSites !== 'undefined') for (const s of BuildingSites.list) {
      const w = s.x1 - s.x0 + 1, h = s.y1 - s.y0 + 1;
      if (inTown(s.x0, s.y0, w, h)) out.push({ key: 'site' + s.index, type: s.id, tx: s.x0, ty: s.y0, w, h, name: (s.def && s.def.name) || 'Building', plan: false, fixed: true });
    }
    return out;
  },
  /** Can this piece stand with its top-left corner on (tx, ty)? Its own tiles and town paths count as free (the paths are laid again afterwards). */
  canMove(map, town, piece, tx, ty) {
    const no = reason => ({ ok: false, reason });
    if (!piece || piece.fixed) return no('That building stays where it is');
    if (!Number.isInteger(tx) || !Number.isInteger(ty)) return no('Nowhere');
    if (Math.hypot(tx + piece.w / 2 - town.x, ty + piece.h / 2 - town.y) > town.r) return no('That is outside the town');
    const own = new Set();
    for (let y = 0; y < piece.h; y++) for (let x = 0; x < piece.w; x++) own.add(tileKey(piece.tx + x, piece.ty + y));
    const planned = new Set();
    for (const [k, p] of Object.entries(map.projects || {})) if (!(piece.plan && String(k) === piece.key)) for (const [x, y] of footprintOf(p.type, p.tx, p.ty)) planned.add(tileKey(x, y));
    for (let y = ty; y < ty + piece.h; y++) for (let x = tx; x < tx + piece.w; x++) {
      const k = tileKey(x, y);
      if (isWaterTile(map.tile(x, y))) return no('There is water there');
      if (map.objAt(x, y) !== OBJ.NONE || map.propAt(x, y) || (typeof Groves !== 'undefined' && Groves.at(map, x, y))) return no('A tree or rock is in the way');
      if (typeof BuildingSites !== 'undefined' && BuildingSites.at(x, y)) return no('A building is in the way');
      if (!own.has(k)) {
        if (map.built[k] && Object.keys(map.built[k]).length) return no('Something is built there');
        if (planned.has(k)) return no('Another building is planned there');
        if (map.floors[k] && map.floors[k] !== PATHS.type) return no('There is a floor there');
        const f = map.farm; if (f && (f['f' + x + ',' + y] || f['g' + x + ',' + y] || f['h' + x + ',' + y])) return no('A field is there');
      }
      if (map.floors[k] !== PATHS.type && typeof Roads !== 'undefined' && Roads.at(map, x, y)) return no('Buildings cannot go on a road');
    }
    return { ok: true };
  }
};

if (typeof GameServer !== 'undefined') Object.assign(GameServer.prototype, {
  /** The Town Plan window moved something: { key, tx, ty, plan }. Everything kept under its tile goes with it (what a stockpile holds, its level,
   *  a workshop's experience, the ponies who live in a home), then the town's paths are pulled up and laid again to fit. */
  _planMove(id, cmd) {
    const p = this.players[id], map = this.map;
    if (!p || !cmd || typeof cmd.key !== 'string') return false;
    const town = (map.towns || {})[cmd.town] || Towns.at(map, p.x, p.y);
    if (!town) { this._notice(id, 'Open the plan in a town'); return false; }
    const piece = TownPlan.pieces(map, town).find(q => q.key === cmd.key && q.plan === !!cmd.plan);
    if (!piece) return false;
    const tx = cmd.tx | 0, ty = cmd.ty | 0;
    if (tx === piece.tx && ty === piece.ty) return false;
    const can = TownPlan.canMove(map, town, piece, tx, ty);
    if (!can.ok) { this._notice(id, can.reason); return false; }
    const nk = tileKey(tx, ty), ok = String(piece.key);
    if (piece.plan) {                                                                   // a blueprint: just its place
      const proj = map.projects[ok]; delete map.projects[ok];
      proj.tx = tx; proj.ty = ty; map.projects[nk] = proj;
    } else {
      const old = Number(ok);
      for (let y = 0; y < piece.h; y++) for (let x = 0; x < piece.w; x++) { const k = tileKey(tx + x, ty + y); if (map.floors[k] === PATHS.type) delete map.floors[k]; }   // (a path under its new spot)
      BuildSystem.remove(map, piece.tx, piece.ty, 'c'); BuildSystem.place(map, tx, ty, piece.type, 'c');
      for (const dict of [map.stockpiles, map.buildingLevels, map.craftXp, map.roomStores]) if (dict && dict[old] !== undefined) { dict[nk] = dict[old]; delete dict[old]; }
      for (const a of Object.values(this.animals.animals)) {                            // its residents follow their home; a pony inside walks out of the new door
        if (a.town && String(a.town.house) === ok) { a.town.house = String(nk); if (a.inside) { const d = doorOf(piece.type, tx, ty); a.x = d.x; a.y = d.y; delete a.inside; } }
      }
    }
    const laid = this._planRepave(town);
    this.builtRev = (this.builtRev || 0) + 1; this.floorsRev = (this.floorsRev || 0) + 1; this.stockRev = (this.stockRev || 0) + 1;
    this.pendingEvents.push({ type: 'planMoved', to: id, key: String(nk), x: tx + piece.w / 2, y: ty + piece.h / 2, laid });
    return true;
  },
  /** Pull up every town path of a town and lay them again for the buildings as they stand now. Returns the tiles laid. */
  _planRepave(town) {
    const floors = this.map.floors, r = Math.ceil(town.r) + 2;
    for (let y = Math.floor(town.y) - r; y <= town.y + r; y++) for (let x = Math.floor(town.x) - r; x <= town.x + r; x++) {
      const k = tileKey(x, y); if (floors[k] === PATHS.type) delete floors[k];
    }
    const laid = this._pathsLay(town);
    this._pathsRev = this.builtRev + 1;                                                  // (the paths tick need not lay them again)
    return laid;
  }
});
