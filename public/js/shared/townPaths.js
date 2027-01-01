'use strict';
/* SHARED - ROADS AND TOWN PATHS.
 *  - ROADS: the village's paving, the Apple Kingdom's farm roads, and the town paths below (Roads.at). No building can be planned or put on a
 *    road (buildSystem.js canPlace), so a town's streets stay open.
 *  - TOWN PATHS: a floor ('town_path': cobbles, walked on like any floor). Every home and workshop of a town gets a path from its door to the
 *    nearest road or path (or, in a town with no roads yet, to the town's middle): the shortest way round buildings, water, fields and
 *    stockpiles, going straight where it can. The server lays them by itself whenever the town's buildings change (GameServer._pathsTick). */
const PATHS = Object.freeze({ type: 'town_path', reach: 40, turn: 0.6, maxLen: 60 });

const Roads = {
  /** Is this tile a road (paving, a farm road or a town path)? */
  at(map, tx, ty) {
    if (map.floors && map.floors[tileKey(tx, ty)] === PATHS.type) return true;
    if (typeof Village !== 'undefined' && Village.tile(tx, ty) === TILE.STONE) return true;
    const apple = map.layers && map.layers.apple;
    return !!(apple && apple.roadAt && apple.roadAt(tx, ty));
  },
  /** Can a path go over this tile? Open ground: no building, water, field, stockpile, tree or rock, nor a planned building. */
  open(map, tx, ty, planned) {
    const key = tileKey(tx, ty), b = map.built[key];
    if ((b && Object.keys(b).length) || (map.floors[key] && map.floors[key] !== PATHS.type) || planned.has(key)) return false;
    if (isWaterTile(map.tile(tx, ty)) || map.objAt(tx, ty) !== OBJ.NONE || map.propAt(tx, ty) || map.isSolid(tx, ty)) return false;
    if (map.stockpiles && map.stockpiles[key]) return false;
    const f = map.farm; if (f && (f['f' + tx + ',' + ty] || f['g' + tx + ',' + ty] || f['h' + tx + ',' + ty])) return false;
    if (typeof Groves !== 'undefined' && Groves.at(map, tx, ty)) return false;
    if (typeof BuildingSites !== 'undefined' && BuildingSites.at(tx, ty)) return false;
    return true;
  },
  /** The tiles every planned building will stand on (paths keep off them). */
  planned(map) {
    const out = new Set();
    for (const p of Object.values(map.projects || {})) for (const [x, y] of footprintOf(p.type, p.tx, p.ty)) out.add(tileKey(x, y));
    return out;
  },
  /** The way from a door (the tile in front of it) to the nearest road, or to the town's middle: [[tx, ty], ...] of tiles to pave (empty when
   *  it is on a road already), or null when there is no way. */
  route(map, from, town, planned = Roads.planned(map)) {
    const sx = Math.floor(from.x), sy = Math.floor(from.y);
    if (Roads.at(map, sx, sy)) return [];
    const hasRoad = Roads._townHasRoad(map, town), R = PATHS.reach;
    const goal = (x, y) => hasRoad ? Roads.at(map, x, y) : Math.hypot(x + 0.5 - town.x, y + 0.5 - town.y) <= 1.5;
    const K = (x, y, d) => ((y - sy + R) * (2 * R + 1) + (x - sx + R)) * 5 + d;
    const dist = new Map([[K(sx, sy, 4), 0]]), prev = new Map(), open = new MinHeap(), DIRS = [[1, 0], [-1, 0], [0, 1], [0, -1]];
    open.push(0, [0, sx, sy, 4]);
    let end = null, guard = 0;
    while (open.length && guard++ < 40000) {
      const [d, x, y, dir] = open.pop();
      const k = K(x, y, dir);
      if (d > dist.get(k)) continue;
      if ((x !== sx || y !== sy) && goal(x, y)) { end = k; break; }
      if (d > PATHS.maxLen) continue;
      for (let i = 0; i < 4; i++) {
        const nx = x + DIRS[i][0], ny = y + DIRS[i][1];
        if (Math.abs(nx - sx) > R || Math.abs(ny - sy) > R) continue;
        if (!goal(nx, ny) && !Roads.open(map, nx, ny, planned)) continue;
        const nd = d + 1 + (dir !== 4 && dir !== i ? PATHS.turn : 0), nk = K(nx, ny, i);
        if (nd < (dist.has(nk) ? dist.get(nk) : Infinity)) { dist.set(nk, nd); prev.set(nk, k); open.push(nd, [nd, nx, ny, i]); }
      }
    }
    if (end === null) return null;
    const out = [];
    for (let k = prev.get(end); k !== undefined; k = prev.get(k)) {
      const c = Math.floor(k / 5), x = c % (2 * R + 1) - R + sx, y = Math.floor(c / (2 * R + 1)) - R + sy;
      if (!Roads.at(map, x, y)) out.push([x, y]);
    }
    return out;
  },
  /** Does the town have any road near its middle (paving, a farm road, or a path laid already)? */
  _townHasRoad(map, t) {
    const r = Math.min(PATHS.reach, Math.ceil(t.r));
    for (let y = Math.floor(t.y) - r; y <= t.y + r; y++) for (let x = Math.floor(t.x) - r; x <= t.x + r; x++) if (Roads.at(map, x, y)) return true;
    return false;
  },
  /** The doors of a town that want a path: its homes and workshops (and any other big building with a door): [{ key, x, y }] of the tile in front. */
  doors(map, t) {
    const out = [];
    for (const key of Object.keys(map.built)) {
      const c = map.built[key].c, def = c && StructureDefs[c];
      if (!def || !def.size || def.partOf || !(def.beds || def.workshop || def.door)) continue;
      const tx = keyTileX(key), ty = keyTileY(key), [w, h] = def.size;
      if (Math.hypot(tx + w / 2 - t.x, ty + h / 2 - t.y) > t.r) continue;
      const d = doorOf(c, tx, ty);
      out.push({ key: String(key), x: d.x, y: d.y });
    }
    return out;
  }
};

if (typeof GameServer !== 'undefined') Object.assign(GameServer.prototype, {
  /** Once a second: when the buildings have changed, every door of every town without a way to a road gets a path. */
  _pathsTick() {
    const q = this._pathsQueue;
    if (q && q.length) { const t = this._ensureTowns()[q.shift()]; if (t) this._pathsLay(t); return; }   // one town a tick: routing every town at once froze the game for a moment
    if (this.tick % secondsToTicks(1) || this._pathsRev === this.builtRev) return;
    this._pathsRev = this.builtRev;
    this._pathsQueue = Object.keys(this._ensureTowns());
    this._pathsTick();
  },
  /** Lay the missing paths of a town. Returns how many tiles were paved. */
  _pathsLay(t) {
    const planned = Roads.planned(this.map), floors = this.map.floors;
    let laid = 0;
    for (const d of Roads.doors(this.map, t)) {
      const way = Roads.route(this.map, d, t, planned);
      if (!way || !way.length) continue;
      for (const [x, y] of way) { floors[tileKey(x, y)] = PATHS.type; laid++; }
    }
    if (laid) { this.floorsRev++; if (this._townNote) this._townNote(t.id, `The ponies laid ${laid} tile${laid === 1 ? '' : 's'} of path to their doors`); }
    return laid;
  }
});
