'use strict';
/* LAYER - the KINGDOMS (js/data/kingdoms.js): one royal town in each land that has none. Like the Apple Kingdom (layers/appleKingdom.js), a kingdom's plot
 * is placed when the zone layout is known (as near its land's middle as fits, clear of the cliff walls), and everything on it is a pure function of tile
 * coordinates, so every chunk (on the server and on every player's machine) asks on its own:
 *
 *   tile(tx, ty)      the ground it forces: paving on the royal square and its roads, grass on the rest of the plot (-1 off every plot)
 *   blocks(tx, ty)    nothing wild grows on a plot (or a margin round it), and no wild animals live there
 *   propAt(tx, ty)    the well on the square, flowers and barrels
 *   list              every placed kingdom: { def, rect, plan, spot(name) }
 *   at(tx, ty)        the kingdom whose plot holds this tile, or null
 *
 * The buildings (the castle, cottages, stockpiles) are put up once by the server (townSystem.js _ensureKingdoms), like the Apple Kingdom's. */
class KingdomsLayer {
  constructor(zones) { this.zones = zones; this._list = null; this.stamps = null; }

  /** Every kingdom whose land is in this world, with its plot (worked out once, a pure function of the seed). */
  get list() {
    if (this._list) return this._list;
    const K = KINGDOM_PLAN, z = this.zones, out = [], stamps = this.stamps;   // (stamps: layers/caveSites.js, placed first: the Waterlands' water park)
    for (const def of Kingdoms.all()) {
      const zone = Zones.all().find(d => d.id === def.zone);
      if (!zone) continue;
      const c = z.centreOf(zone.index), fits = (x0, y0) => {
        for (let y = y0 - K.MARGIN; y <= y0 + K.H + K.MARGIN; y += 2) for (let x = x0 - K.MARGIN; x <= x0 + K.W + K.MARGIN; x += 2) {
          if (z.kindAt(x, y) !== ZONE_KIND.LAND || z.at(x, y).index !== zone.index || z.wallDistance(x, y) < K.WALL_GAP || (stamps && stamps.covers(x, y))) return false;
        }
        return true;
      };
      const bx = Math.round(c.x - K.W / 2), by = Math.round(c.y - K.H / 2);
      let at = null;
      for (let r = 0; r <= Math.round(c.r * 0.7) && !at; r += 2) for (let a = 0; a < (r ? 16 : 1) && !at; a++) {     // from the land's middle outward
        const x = bx + Math.round(Math.cos(a * Math.PI / 8) * r), y = by + Math.round(Math.sin(a * Math.PI / 8) * r);
        if (fits(x, y)) at = { x, y };
      }
      if (!at) at = { x: bx, y: by };
      const rect = { x0: at.x, y0: at.y, x1: at.x + K.W - 1, y1: at.y + K.H - 1 };
      out.push(Object.freeze({
        def, zone: zone.index, origin: at, rect,
        plan: K.plan.map(b => ({ type: b.type, tx: at.x + b.x, ty: at.y + b.y })),
        spot: name => { const s = K.spots[name] || K.spots.centre; return { x: at.x + s[0], y: at.y + s[1] }; }
      }));
    }
    return (this._list = out);
  }
  get(id) { return this.list.find(k => k.def.id === id) || null; }
  /** A named place of a kingdom, in world tiles. */
  spot(id, name) { const k = this.get(id); return k ? k.spot(name) : null; }
  /** The kingdom whose plot (plus `margin`) holds this tile, or null. */
  at(tx, ty, margin = 0) {
    for (const k of this.list) { const r = k.rect; if (tx >= r.x0 - margin && tx <= r.x1 + margin && ty >= r.y0 - margin && ty <= r.y1 + margin) return k; }
    return null;
  }
  /** Is this the anchor tile of one of a kingdom's own buildings (they cannot be taken down)? */
  isPlanned(tx, ty) { const k = this.at(tx, ty); return !!k && k.plan.some(b => b.tx === tx && b.ty === ty); }

  /** Paving: the royal square, the road across the plot, the road south to its gate and the path up to the castle door. */
  pavedAt(tx, ty) {
    const k = this.at(tx, ty); if (!k) return false;
    const P = KINGDOM_PLAN, x = tx - k.origin.x, y = ty - k.origin.y, S = P.square, R = P.roads;
    if (x >= S.x0 && x <= S.x1 && y >= S.y0 && y <= S.y1) return true;
    if (R.cross.includes(y)) return true;
    if (R.south.includes(x) && y > S.y1) return true;
    return R.gate.includes(x) && y >= 8 && y < S.y0;
  }
  tile(tx, ty) {
    const k = this.at(tx, ty, 1); if (!k) return -1;
    return this.pavedAt(tx, ty) ? TILE.STONE : TILE.GRASS;
  }
  blocks(tx, ty) { return !!this.at(tx, ty, KINGDOM_PLAN.MARGIN); }

  propAt(tx, ty) {
    const k = this.at(tx, ty); if (!k) return null;
    const x = tx - k.origin.x, y = ty - k.origin.y, P = KINGDOM_PLAN;
    if (x === Math.floor(P.spots.well[0]) && y === Math.floor(P.spots.well[1])) return { t: 'well', x: tx + 0.5, y: ty + 0.5, r: 0.5 / TILE_SCALE, v: 0 };
    if ((y === 8 && (x === 10 || x === 19)) || (y === 9 && (x === 9 || x === 20)) || (y === 19 && (x === 6 || x === 23))) return { t: 'flowers', x: tx + 0.5, y: ty + 0.5, r: 0.2, v: (x + y) % 4 };
    if (y === 21 && (x === 7 || x === 21)) return { t: 'barrel', x: tx + 0.5, y: ty + 0.5, r: 0.26 / TILE_SCALE, v: 0 };
    return null;
  }
}
