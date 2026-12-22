'use strict';
/* LAYER - the HIGHWAYS: stone roads that join every town of the world. The lands are a tree (layers/zoneLayer.js), so the roads follow it: from each land's
 * town to the town of every land that branches off it, through the gateway between them. A land's town is Meadowbrook for the Meadows, the Apple Kingdom
 * for the Orchard and a kingdom (layers/kingdoms.js) for every other land.
 *
 * Each road is found once, the first time any tile is asked about, by a path search over the land (a pure function of the seed, so the server and every
 * player's machine find the same roads): it goes round cliffs, cave mouths, houses and the towns' buildings, keeps a little off the cliff walls, prefers
 * the paving and roads that are already there (so roads join up), and goes round water when it can (over it, as a stone causeway, when it cannot).
 * A road is two tiles wide. `has(tx, ty)` answers for any tile; `routes` lists them (for tests and the map). */
const HIGHWAY = Object.freeze({ water: 7, nearWall: 3, wallReach: 4, paved: 0.35, reuse: 0.4, maxNodes: 400000, heuristic: 2 });
class HighwayLayer {
  constructor(terrain, zones, apple, kingdoms) { this.terrain = terrain; this.zones = zones; this.apple = apple; this.kingdoms = kingdoms; this._set = null; this.routes = []; }

  static key(x, y) { return (y + 32768) * 65536 + (x + 32768); }

  has(tx, ty) { return this.set.has(HighwayLayer.key(tx, ty)); }
  get set() { if (!this._set) this._build(); return this._set; }

  /** The town of a land: { id, start: the tile a road leaves from, goals: tiles where a road may arrive }. */
  _townOf(zoneIndex) {
    const def = this.zones.def(zoneIndex);
    if (!def) return null;
    if (!def.parent) { const sq = Village.square; const x = Math.floor((sq.x0 + sq.x1) / 2), y = Math.floor((sq.y0 + sq.y1) / 2); return { id: 'meadows', start: [x, y], goals: [[x, y]] }; }
    if (def.id === 'orchard' && this.apple) { const g = this.apple.spot('gate'); const t = [Math.floor(g.x), Math.floor(g.y)]; return { id: 'apple_kingdom', start: t, goals: [t] }; }
    const k = this.kingdoms.list.find(q => q.zone === zoneIndex);
    if (!k) return null;
    const goals = ['west', 'east', 'gate'].map(n => { const s = k.spot(n); return [Math.floor(s.x), Math.floor(s.y)]; });
    return { id: k.def.id, start: goals[2], goals };
  }

  /** What a step onto this tile costs (Infinity: it cannot be crossed). */
  _cost(x, y) {
    if (this._set && this._set.has(HighwayLayer.key(x, y))) return HIGHWAY.reuse;            // a road already found: join it
    const k = HighwayLayer.key(x, y), memo = this._memo || (this._memo = new Map());
    let c = memo.get(k);
    if (c === undefined) { c = this._land(x, y); memo.set(k, c); }
    return c;
  }
  _land(x, y) {
    const Z = this.zones, kind = Z.kindAt(x, y);
    if (kind !== ZONE_KIND.LAND && kind !== ZONE_KIND.GATE) return Infinity;
    const T = this.terrain;
    if (T.caveSites && T.caveSites.covers(x, y)) return Infinity;                          // (a hill, a cave mouth or a set piece: the stamps are placed first, on the land without roads)
    if (Village.obj(x, y) || Village.propAtTile(x, y)) return Infinity;                      // the village's houses, the well, barrels...
    const v = Village.tile(x, y);
    if (v === TILE.STONE) return HIGHWAY.paved;                                               // the village's own paving: the way through town
    if (v === TILE.WATER || v === TILE.SHALLOW) return Infinity;                              // (the village's lake and pond)
    if (this.apple && this.apple.inside(x, y)) return this.apple.roadAt(x, y) ? HIGHWAY.paved : Infinity;
    const k = this.kingdoms.at(x, y);
    if (k) return this.kingdoms.pavedAt(x, y) ? HIGHWAY.paved : Infinity;
    let c = 1;
    const land = T.landTile(x, y);
    if (land === TILE.WATER || land === TILE.SHALLOW) c += HIGHWAY.water;
    if (kind === ZONE_KIND.LAND && Z.wallDistance(x, y) < HIGHWAY.wallReach) c += HIGHWAY.nearWall;
    return c;
  }

  /** The cheapest way from `from` to any of `goals` (4 ways round), or null. A* with a binary heap. */
  _route(from, goals) {
    const K = HighwayLayer.key, goalSet = new Set(goals.map(([x, y]) => K(x, y)));
    const h = (x, y) => Math.min(...goals.map(([gx, gy]) => Math.abs(gx - x) + Math.abs(gy - y))) * HIGHWAY.heuristic;
    const g = new Map(), prev = new Map(), heap = [];
    const push = (f, k, x, y) => { heap.push([f, k, x, y]); let i = heap.length - 1; while (i > 0) { const p = (i - 1) >> 1; if (heap[p][0] <= heap[i][0]) break; [heap[p], heap[i]] = [heap[i], heap[p]]; i = p; } };
    const pop = () => { const top = heap[0], last = heap.pop(); if (heap.length) { heap[0] = last; let i = 0; for (;;) { const l = 2 * i + 1, r = l + 1; let m = i; if (l < heap.length && heap[l][0] < heap[m][0]) m = l; if (r < heap.length && heap[r][0] < heap[m][0]) m = r; if (m === i) break; [heap[m], heap[i]] = [heap[i], heap[m]]; i = m; } } return top; };
    const k0 = K(from[0], from[1]); g.set(k0, 0); push(h(from[0], from[1]), k0, from[0], from[1]);
    let n = 0;
    while (heap.length && n++ < HIGHWAY.maxNodes) {
      const [, k, x, y] = pop();
      if (goalSet.has(k)) { const path = []; for (let q = k; q !== undefined; q = prev.get(q)) path.push([(q % 65536) - 32768, Math.floor(q / 65536) - 32768]); return path.reverse(); }
      const gk = g.get(k);
      for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const nx = x + dx, ny = y + dy, nk = K(nx, ny);
        const c = goalSet.has(nk) ? 0.5 : this._cost(nx, ny);
        if (c === Infinity) continue;
        const ng = gk + c;
        if (ng < (g.has(nk) ? g.get(nk) : Infinity)) { g.set(nk, ng); prev.set(nk, k); push(ng + h(nx, ny), nk, nx, ny); }
      }
    }
    return null;
  }

  _build() {
    this._set = new Set(); this.routes = []; this._memo = new Map();
    const nodes = this.zones.layout(), order = nodes.filter(n => n.parent).sort((a, b) => a.def.index - b.def.index);
    for (const n of order) {
      const a = this._townOf(n.parent.def.index), b = this._townOf(n.def.index);
      if (!a || !b) continue;
      const path = this._route(a.start, b.goals);
      this.routes.push({ from: a.id, to: b.id, length: path ? path.length : 0, ok: !!path });
      if (!path) continue;
      for (const [x, y] of path) {
        const own = Village.tile(x, y) === TILE.STONE || (this.apple && this.apple.inside(x, y)) || this.kingdoms.at(x, y);
        if (own) continue;                                                                       // (a town's own paving stays its own)
        this._set.add(HighwayLayer.key(x, y));
        for (const [ex, ey] of [[x + 1, y], [x, y + 1]]) if (this._cost(ex, ey) !== Infinity && Village.tile(ex, ey) !== TILE.STONE && !this.kingdoms.at(ex, ey) && !(this.apple && this.apple.inside(ex, ey))) this._set.add(HighwayLayer.key(ex, ey));   // two tiles wide
      }
    }
    this._memo = null;                                                                           // (only needed while the roads are found)
  }
}
