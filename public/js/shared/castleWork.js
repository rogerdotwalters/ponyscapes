'use strict';
/* SHARED - fixing up the old castle ONE ROOM AT A TIME with Pony Crystals (the crystal quests give: adventureSystem.js, questSystem.js).
 *
 *   A room   takes ONE Pony Crystal (pony_crystal). Then it is restored: its walls and floor mended (the restored layout: content/castleRooms.js),
 *            no more slimes there (castleSlimes.js), but bare: every piece of furniture it should have shows a "+" (client/ui/castleUI.js).
 *   A "+"    tapped rebuilds that piece, for a plank or two.
 *   All rooms done: the castle itself is restored (its banners fly again: BuildingVersions).
 *
 * State: { <room key>: [indexes into that room's furniture that are rebuilt] }; a key present = that room is restored. Saved with the
 * interiors (interiorSystem.js) and sent with the restored buildings (snapshotBuilder.js `castle`). */
const CastleWork = (() => {
  let rooms = {};
  const cache = new Map();
  const KEYS = () => CastleRooms.KEYS;
  const restored = key => Array.isArray(rooms[key]);
  const isBuilt = (key, i) => restored(key) && rooms[key].includes(i);
  const furnitureOf = key => (CastleRooms.MODULES[key] ? CastleRooms.MODULES[key].furniture : []);

  /** The layout a castle room is built from now: a restored room's own (with only the furniture rebuilt so far), else the building's own. */
  function layoutOf(site, key) {
    if (!restored(key)) return Interiors.get(site.def.rooms[key]);
    const sig = rooms[key].join(','), hit = cache.get(key);
    if (hit && hit.sig === sig) return hit.layout;
    const raw = CastleRooms.restored(key);
    raw.furniture = raw.furniture.filter((f, i) => rooms[key].includes(i));
    const layout = Interiors.build('castle_' + key, raw);
    cache.set(key, { sig, layout });
    return layout;
  }
  /** The pieces a restored room still lacks: [{ i, id, x, y, w, h }] (nothing for a room not restored yet). */
  function spots(key) {
    if (!restored(key)) return [];
    const out = [];
    furnitureOf(key).forEach((f, i) => {
      if (rooms[key].includes(i)) return;
      const def = FurnitureDefs.get(f.id); if (!def) return;
      const [w, h] = Interiors.footprint(def, f.rot | 0);
      out.push({ i, id: f.id, name: def.name || f.id, x: f.x, y: f.y, w, h });
    });
    return out;
  }
  /** What rebuilding a piece costs: a plank, two for a big one. */
  function cost(id) { const def = FurnitureDefs.get(id), a = def ? def.size[0] * def.size[1] : 1; return [['plank', a >= 4 ? 2 : 1]]; }

  function restore(key) { if (!CastleRooms.MODULES[key] || restored(key)) return false; rooms[key] = []; return true; }
  function build(key, i) { if (!restored(key) || isBuilt(key, i) || !furnitureOf(key)[i]) return false; rooms[key].push(i); rooms[key].sort((a, b) => a - b); return true; }
  const allDone = () => KEYS().every(restored);
  const count = () => KEYS().filter(restored).length;
  const wire = () => JSON.parse(JSON.stringify(rooms));
  /** Take what a server sent (or a save held): exactly that. True when anything changed. */
  function apply(data) {
    const next = {};
    for (const [k, v] of Object.entries(data && typeof data === 'object' ? data : {})) {
      if (!CastleRooms.MODULES[k] || !Array.isArray(v)) continue;
      next[k] = [...new Set(v.filter(n => Number.isInteger(n) && n >= 0 && n < furnitureOf(k).length))].sort((a, b) => a - b);
    }
    const changed = JSON.stringify(next) !== JSON.stringify(rooms);
    rooms = next;
    return changed;
  }
  return { restored, isBuilt, layoutOf, spots, cost, restore, build, allDone, count, wire, apply, total: () => KEYS().length };
})();

/** A castle room whose layout follows CastleWork (and the castle's own state): the same instance world is simply made again when it changes. */
class CastleRoomPlan extends RoomPlan {
  constructor(site, key) { super(site, null, key); }
  get layout() { return CastleWork.layoutOf(this.site, this.key); }
  set layout(v) { /* (follows CastleWork) */ }
}

/* ------------------------------------------------ the server ------------------------------------------------ */
if (typeof GameServer !== 'undefined') Object.assign(GameServer.prototype, {
  /** The castle room a player stands in: { site, key, grid } or null. */
  _castleRoomOf(id) {
    const p = this.players[id], grid = p && gridOf(p), g = Grids.parse(grid);
    if (!g || g.kind !== 'room') return null;
    const site = BuildingSites.list[g.site];
    if (!site || site.id !== 'castle') return null;
    const key = Grids.roomKeys(site)[g.n === undefined ? 0 : g.n];
    return key ? { site, key, grid } : null;
  },
  /** A Pony Crystal mends the room you are in. */
  _castleRestore(id) {
    const r = this._castleRoomOf(id), inv = this.inventories[id];
    if (!r || !inv || CastleWork.restored(r.key)) return;
    if (inv.count('pony_crystal') < 1) { this._notice(id, '\u{1F48E} You need a Pony Crystal. Finish quests to earn one!'); return; }
    inv.remove('pony_crystal', 1); this.inventoryRev[id]++;
    CastleWork.restore(r.key);
    if (this.castleSlimes) this.castleSlimes.clearRoom(r.grid);
    this._castleChanged(r.grid);
    const name = CastleRooms.MODULES[r.key].name || 'room';
    this.pendingEvents.push({ type: 'castleRoom', key: r.key, name, by: id });
    this._notice(id, `\u2728 The ${name} is fixed! Tap a + to bring its furniture back.`);
    if (CastleWork.allDone() && BuildingVersions.set('castle', true)) {                                // every room done: the castle stands restored (its own state follows)
      this.interiors.versionsRev++; this.interiors._syncSettings();
      for (const pid of this.humanIds()) this._notice(pid, '\u{1F3F0} Every room is fixed. The castle is restored!');
    }
  },
  /** Tap a "+": the piece of furniture is built again. */
  _castleBuild(id, cmd) {
    const r = this._castleRoomOf(id), inv = this.inventories[id];
    if (!r || !inv || !CastleWork.restored(r.key)) return;
    const spot = CastleWork.spots(r.key).find(s => s.i === (cmd.i | 0));
    if (!spot) return;
    const cost = CastleWork.cost(spot.id), short = cost.find(([item, n]) => inv.count(item) < n);
    if (short) { this._notice(id, `\u{1FAB5} You need ${short[1]} ${ItemDefs[short[0]] ? ItemDefs[short[0]].name.toLowerCase() : short[0]}${short[1] > 1 ? 's' : ''} to build the ${spot.name}`); return; }
    for (const [item, n] of cost) inv.remove(item, n);
    this.inventoryRev[id]++;
    CastleWork.build(r.key, spot.i);
    this._castleChanged(r.grid);
    this.pendingEvents.push({ type: 'castleBuilt', to: id, x: spot.x + spot.w / 2, y: spot.y + spot.h / 2, name: spot.name });
  },
  /** A room changed: its instance is made again here, and everyone is sent the new state (with the restored buildings). Anyone now inside a wall
   *  or a piece of furniture steps back to where you come in. */
  _castleChanged(grid) {
    const world = this.grids.worlds.get(grid);
    if (world) {
      world.regenerate(0, 0, Interiors.MAX, Interiors.MAX);
      for (const q of [...Object.values(this.players), ...Object.values(this.animals.animals), ...Object.values(this.npcs.npcs)]) {
        if (q && gridOf(q) === grid && world.isSolid(Math.floor(q.x), Math.floor(q.y))) { const e = world.entryPoint(); q.x = e.x; q.y = e.y; }
      }
    }
    this.interiors.versionsRev++;
  }
});
