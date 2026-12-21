'use strict';
/* LAYER - the Apple Kingdom: the Apple family's farm town in the Orchard (the zone 'orchard'). The Orchard is laid out from the world seed, so the town is
 * placed when the zone layout is known: a 40 x 30 plot as near the zone's middle as fits, clear of its cliff walls. Like the village, everything here is a
 * pure function of tile coordinates, so every chunk (on the server and on every player's machine) asks it on its own:
 *
 *   tile(tx, ty)      the ground it forces: dirt farm roads, grass everywhere else on the plot (-1 off the plot)
 *   blocks(tx, ty)    no wild trees, bushes or stones grow on the plot (and a margin round it), and no wild animals live there
 *   propAt(tx, ty)    what stands there from the start: rows of apple trees of every kind, the paddock's rail fences, the well, barrels and flowers
 *   plan              the buildings, as StructureDefs placed by the server once (townSystem.js _ensureAppleKingdom): the Big Red Barn, the Farmhouse,
 *                     the Granary and woodpile, and three Pony Cottages. The town starts run-down: the barn and two cottages are repair projects
 *   spot(name)        named places: 'centre', 'applejack' (where she works), 'gate'
 *   batTrees          the Fruit Bat Trees in the south-east corner, where the fruit bats roost by day and swarm on a hungry night (fruitBatSystem.js);
 *                     the Fruit Bat Trough beside them must be full of apples at dusk
 *
 * Plan coordinates are relative to the plot's north-west corner. */
const APPLE_KINGDOM = Object.freeze({
  W: 40, H: 30, MARGIN: 3, WALL_GAP: 4,
  roads: { lane: 10, main: 17, cross: 20 },                                                   // the orchard lane (y), the main road (y), the road south to the gate (x)
  rows: [2, 5, 8],                                                                            // apple tree rows (y)
  kinds: ['apple', 'green_apple', 'golden_apple', 'pink_apple', 'crab_apple', 'russet_apple', 'apple', 'green_apple'],
  plan: [
    { type: 'barn', x: 2, y: 13, repair: true, name: 'Big Red Barn' },
    { type: 'farmhouse', x: 9, y: 14 },
    { type: 'stockpile_food', x: 15, y: 16 },
    { type: 'stockpile_wood', x: 17, y: 16 },
    { type: 'stockpile_craft', x: 19, y: 16 },
    { type: 'stockpile_bat', x: 32, y: 21 },
    { type: 'pony_cottage', x: 25, y: 14 },
    { type: 'pony_cottage', x: 29, y: 14, repair: true },
    { type: 'pony_cottage', x: 33, y: 14, repair: true },
    { type: 'stockpile_silo', x: 23, y: 23, extra: true },                                   // the Apple Silo, the Cider Mill and the Apple Stand (appleHarvest.js)
    { type: 'cider_mill', x: 25, y: 19, extra: true },
    { type: 'apple_stand', x: 21, y: 18, extra: true }
  ],
  batTrees: [[28, 24], [32, 25], [36, 24], [30, 27], [34, 27]],
  spots: { centre: [20, 15], applejack: [13.5, 18.5], gate: [20.5, 29.5], bats: [32, 25], big_mac: [5.5, 18.2], granny_smith: [11.2, 18.2], apple_bloom: [22.5, 18.6], sweetie_belle: [23.6, 19.6], scootaloo: [21.6, 20.2] }
});

class AppleKingdomLayer {
  constructor(zones) { this.zones = zones; this._at = null; }
  /** The plot's north-west corner (worked out once from the zone layout). */
  get origin() {
    if (this._at) return this._at;
    const K = APPLE_KINGDOM, z = this.zones, zone = Zones.all().find(d => d.id === 'orchard');
    if (!zone) return (this._at = { x: 1e7, y: 1e7 });                                        // (a world without an orchard: nowhere)
    const c = z.centreOf(zone.index), fits = (x0, y0) => {
      for (let y = y0 - K.MARGIN; y <= y0 + K.H + K.MARGIN; y += 2) for (let x = x0 - K.MARGIN; x <= x0 + K.W + K.MARGIN; x += 2) {
        if (z.kindAt(x, y) !== ZONE_KIND.LAND || z.at(x, y).index !== zone.index || z.wallDistance(x, y) < K.WALL_GAP) return false;
      }
      return true;
    };
    const bx = Math.round(c.x - K.W / 2), by = Math.round(c.y - K.H / 2);
    for (let r = 0; r <= Math.round(c.r * 0.7); r += 2) for (let a = 0; a < (r ? 16 : 1); a++) {           // from the zone's middle outward
      const x = bx + Math.round(Math.cos(a * Math.PI / 8) * r), y = by + Math.round(Math.sin(a * Math.PI / 8) * r);
      if (fits(x, y)) return (this._at = { x, y });
    }
    return (this._at = { x: bx, y: by });                                                     // (nowhere clear: the middle anyway)
  }
  get rect() { const o = this.origin, K = APPLE_KINGDOM; return { x0: o.x, y0: o.y, x1: o.x + K.W - 1, y1: o.y + K.H - 1 }; }
  inside(tx, ty, margin = 0) { const r = this.rect; return tx >= r.x0 - margin && tx <= r.x1 + margin && ty >= r.y0 - margin && ty <= r.y1 + margin; }
  /** A named place, in world tiles: { x, y }. */
  spot(name) { const s = APPLE_KINGDOM.spots[name] || APPLE_KINGDOM.spots.centre, o = this.origin; return { x: o.x + s[0], y: o.y + s[1] }; }
  /** The buildings, in world tiles: [{ type, tx, ty, repair, name }]. */
  get plan() { const o = this.origin; return APPLE_KINGDOM.plan.map(b => ({ type: b.type, tx: o.x + b.x, ty: o.y + b.y, repair: !!b.repair, name: b.name || null, extra: !!b.extra })); }
  /** Is this the anchor tile of one of the town's own buildings (they cannot be taken down)? */
  isPlanned(tx, ty) { return this.plan.some(b => b.tx === tx && b.ty === ty); }

  roadAt(tx, ty) {
    if (!this.inside(tx, ty)) return false;
    const o = this.origin, x = tx - o.x, y = ty - o.y, R = APPLE_KINGDOM.roads;
    return y === R.main || (y === R.lane && x >= 1 && x <= APPLE_KINGDOM.W - 2) || (x === R.cross && y >= R.lane);
  }
  tile(tx, ty) {
    if (!this.inside(tx, ty, 1)) return -1;
    return this.roadAt(tx, ty) ? TILE.DIRT : TILE.GRASS;
  }
  blocks(tx, ty) { return this.inside(tx, ty, APPLE_KINGDOM.MARGIN); }

  propAt(tx, ty) {
    if (!this.inside(tx, ty)) return null;
    const o = this.origin, x = tx - o.x, y = ty - o.y, K = APPLE_KINGDOM;
    const row = K.rows.indexOf(y);
    if (row >= 0) {                                                                            // the orchard: a tree every third tile, every other row shifted
      const sx = x - 2 - (row % 2 ? 1 : 0);
      if (sx >= 0 && sx % 3 === 0 && x <= K.W - 3 && x !== K.roads.cross) {
        const drop = K.kinds[(sx / 3 + row * 3) % K.kinds.length];
        return { t: 'tree', sp: 'apple', x: tx + 0.5, y: ty + 0.5, r: 0.33 / TILE_SCALE, v: 2 * ((sx / 3 + row) % 4), hp: TreeDef.maxHp, forage: 'apple_tree', drop, ripe: true, orchard: true };
      }
      return null;
    }
    if (K.batTrees.some(([bx, by]) => bx === x && by === y)) return { t: 'tree', sp: 'bat_tree', x: tx + 0.5, y: ty + 0.5, r: 0.36 / TILE_SCALE, v: 2 * (x % 4), hp: TreeDef.maxHp * 2, batTree: true };   // the fruit bats' roost
    if ((y === 19 || y === 28) && x >= 2 && x <= 17 && x !== 9 && x !== 10) return { t: 'old_fence', x: tx + 0.5, y: ty + 0.5, r: 0.46, v: x + y, rot: 0 };   // the paddock
    if (x === 22 && y === 14) return { t: 'well', x: tx + 0.5, y: ty + 0.5, r: 0.5 / TILE_SCALE, v: 0 };
    if ((x === 7 && y === 16) || (x === 8 && y === 15) || (x === 23 && y === 16) || (x === 14 && y === 15)) return { t: 'barrel', x: tx + 0.5, y: ty + 0.5, r: 0.26 / TILE_SCALE, v: 0 };
    if ((y === 12 && (x === 26 || x === 30 || x === 34)) || (y === 21 && (x === 22 || x === 37))) return { t: 'flowers', x: tx + 0.5, y: ty + 0.5, r: 0.2, v: x % 4 };
    return null;
  }
}
