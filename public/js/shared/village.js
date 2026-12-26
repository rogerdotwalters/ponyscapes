'use strict';
/* SHARED - the hand-built starting village that is stamped into the otherwise procedural world.
 * Everything is a pure function of tile coordinates, so any chunk can ask "what is at (tx, ty)?" independently. */
const Village = (() => {
  const AREA = { x0: -14, y0: -4, x1: 64, y1: 52 };
  const LAKE = { cx: 31, cy: 9, rx: 7.2, ry: 5 }, POND = { cx: 6.2, cy: 31.4, rx: 4.1, ry: 3.5 };
  const SHALLOW_RING = 1.28;                           // the shallows reach this much farther than the deep water
  const PLAZA = { x0: 8, y0: 14, x1: 30, y1: 29 };                     // the town square: 23 x 16 tiles of paving round the well (it was 7 x 7)
  const GREEN = { x: 5, y: 52, r: 14 };                                // the event green: a big round meadow south-west of the square, where the town's holidays happen
  const KEEP = { x0: 4, y0: 4, x1: 11, y1: 10 };
  const HOME_SITE = BuildingSites.list.find(s => s.def.instance === 'player');           // the buildings themselves are BuildingSites (data: js/data/buildings/)
  const HOME = HOME_SITE ? { x0: HOME_SITE.x0, y0: HOME_SITE.y0, x1: HOME_SITE.x1, y1: HOME_SITE.y1 } : { x0: 14, y0: 30, x1: 17, y1: 32 };   // the player home
  const WORKSHOP = { x: 19, y: 31 };                                   // the open-air crafting table in the home's yard (the testing version builds it)
  const PADDOCK = { x0: 21, y0: 31, x1: 26, y1: 35 };                  // the starter paddock area (the stable; no fence), east of the home
  const SPAWNS = [{ x: 19.5, y: 25.5 }, { x: 21.5, y: 25.5 }, { x: 19.5, y: 27.5 }, { x: 21.5, y: 27.5 }];
  const INFLUENCE_FALLOFF = 16;                       // tiles over which natural terrain is lifted above sea level

  const onGreen = (tx, ty, pad = 0) => { const dx = tx + 0.5 - GREEN.x, dy = ty + 0.5 - GREEN.y, r = GREEN.r + pad; return dx * dx + dy * dy <= r * r; };   // (squared: it is asked for every tile round the village)
  const within = (r, tx, ty) => tx >= r.x0 && tx <= r.x1 && ty >= r.y0 && ty <= r.y1;
  const inEllipse = (e, tx, ty, scale = 1) => {       // jittered edge so the shore is not a perfect oval
    const nx = (tx + 0.5 - e.cx) / (e.rx * scale), ny = (ty + 0.5 - e.cy) / (e.ry * scale);
    return nx * nx + ny * ny < 1 + (hash2(tx, ty) - 0.5) * 0.35;
  };

  /** The village's concrete (paving): the two main roads, the gate road, the two streets, the plaza and the keep's court. */
  function pavedAt(tx, ty) {
    if (within(PLAZA, tx, ty) || within(KEEP, tx, ty) || ((tx === 7 || tx === 8) && ty === 11)) return true;
    const inX = tx >= AREA.x0 && tx <= AREA.x1, inY = ty >= AREA.y0 && ty <= AREA.y1;
    if (inX && (ty === 20 || ty === 21)) return true;                                        // east-west road
    if (inY && (tx === 20 || tx === 21)) return true;                                        // north-south road
    if ((tx === 7 || tx === 8) && ty >= 11 && ty <= 19) return true;                         // keep gate road
    if (ty === 28 && tx >= 10 && tx <= 19) return true;                                      // west street
    if (ty === 29 && tx >= 21 && tx <= 60) return true;                                      // east street
    return false;
  }

  /** The concrete path from every door to the nearest paving (or to another path): a shortest way round the buildings, water and the home's yard that
   *  goes straight where it can. Worked out once, the first time the ground is asked for (the tiles are a pure function of the site list). */
  let spurs = null;
  function spurSet() {
    if (spurs) return spurs;
    spurs = new Set();
    const key = (x, y) => y * 4096 + x + 2048, rects = [PADDOCK, { x0: HOME.x0 - 2, y0: HOME.y0 - 1, x1: HOME.x1 + 3, y1: HOME.y1 + 1 }];
    const blocked = (x, y) => x < AREA.x0 || y < AREA.y0 || x > AREA.x1 || y > AREA.y1 || !!obj(x, y) || inEllipse(LAKE, x, y, SHALLOW_RING) || inEllipse(POND, x, y, SHALLOW_RING) || props.has(tileKey(x, y))
      || (x === WORKSHOP.x && y === WORKSHOP.y) || rects.some(r => within(r, x, y));
    for (const site of BuildingSites.list) {
      const sx = site.frontX, sy = site.frontY;
      if (pavedAt(sx, sy) || spurs.has(key(sx, sy))) continue;
      const dist = new Map([[key(sx, sy) * 5 + 4, 0]]), open = [[0, sx, sy, 4]], prev = new Map();           // state: tile + the way we came in (4: none)
      const DIRS = [[1, 0], [-1, 0], [0, 1], [0, -1]];
      let goal = null, guard = 0;
      while (open.length && !goal && guard++ < 60000) {
        let bi = 0; for (let i = 1; i < open.length; i++) if (open[i][0] < open[bi][0]) bi = i;
        const [d, x, y, dir] = open.splice(bi, 1)[0], sk = key(x, y) * 5 + dir;
        if (d > dist.get(sk)) continue;
        if (pavedAt(x, y) || (spurs.has(key(x, y)))) { goal = sk; break; }
        for (let k = 0; k < 4; k++) {
          const nx = x + DIRS[k][0], ny = y + DIRS[k][1];
          if (blocked(nx, ny)) continue;
          const nd = d + 1 + (dir !== 4 && dir !== k ? 0.7 : 0), nk = key(nx, ny) * 5 + k;
          if (nd < (dist.has(nk) ? dist.get(nk) : Infinity)) { dist.set(nk, nd); prev.set(nk, sk); open.push([nd, nx, ny, k]); }
        }
      }
      for (let k = goal; k !== undefined; k = prev.get(k)) spurs.add(Math.floor(k / 5));
    }
    return spurs;
  }
  const spurAt = (tx, ty) => spurSet().has(ty * 4096 + tx + 2048);

  /** Ground type forced by the village, or -1 to leave it to the terrain generator. */
  let BOX = null;                                                                              // everything tile() can change lies in this box (worked out once)
  function box() {
    if (BOX) return BOX;
    const b = { x0: AREA.x0 - 2, y0: AREA.y0 - 2, x1: AREA.x1 + 2, y1: AREA.y1 + 2 }, grow = (x0, y0, x1, y1) => { b.x0 = Math.min(b.x0, Math.floor(x0)); b.y0 = Math.min(b.y0, Math.floor(y0)); b.x1 = Math.max(b.x1, Math.ceil(x1)); b.y1 = Math.max(b.y1, Math.ceil(y1)); };
    for (const E of [LAKE, POND]) grow(E.cx - E.rx * SHALLOW_RING - 2, E.cy - E.ry * SHALLOW_RING - 2, E.cx + E.rx * SHALLOW_RING + 2, E.cy + E.ry * SHALLOW_RING + 2);
    grow(GREEN.x - GREEN.r - 3, GREEN.y - GREEN.r - 3, GREEN.x + GREEN.r + 3, GREEN.y + GREEN.r + 3);
    for (const k of spurSet()) { const tx = (((k % 4096) + 4096) % 4096) - 2048, ty = Math.round((k - tx - 2048) / 4096); grow(tx - 1, ty - 1, tx + 1, ty + 1); }
    return (BOX = b);
  }
  function tile(tx, ty) {
    const B = BOX || box();
    if (tx < B.x0 || tx > B.x1 || ty < B.y0 || ty > B.y1) return -1;                             // (far from the village: the quick answer for nearly every tile)
    if (inEllipse(LAKE, tx, ty) || inEllipse(POND, tx, ty)) return TILE.WATER;
    if (pavedAt(tx, ty) || spurAt(tx, ty)) return TILE.STONE;
    if (onGreen(tx, ty, 1)) return TILE.GRASS;                                               // the event green: soft grass, whatever the ground is like round it
    if (inEllipse(LAKE, tx, ty, SHALLOW_RING) || inEllipse(POND, tx, ty, SHALLOW_RING)) return TILE.SHALLOW;   // wading ring round the deep water
    return -1;
  }

  /** Solid structure on this tile (the castle on the keep's footprint, houses: BuildingSites). */
  function obj(tx, ty) {
    return BuildingSites.obj(tx, ty);                                                       // the carpenter, store, veterinary, homes...
  }

  /** 1 inside the village, fading to 0 over INFLUENCE_FALLOFF tiles. Used to lift natural terrain so the village stays on land. */
  function influence(tx, ty) {
    const dx = Math.max(AREA.x0 - tx, 0, tx - AREA.x1), dy = Math.max(AREA.y0 - ty, 0, ty - AREA.y1);
    const dg = Math.max(0, Math.hypot(tx + 0.5 - GREEN.x, ty + 0.5 - GREEN.y) - GREEN.r - 2);   // (the event green stays dry land too)
    const t = clamp(1 - Math.min(Math.hypot(dx, dy), dg) / INFLUENCE_FALLOFF, 0, 1);
    return t * t * (3 - 2 * t);
  }

  /** Keep random trees away from buildings and the spawn area. */
  let TREE_BOX = null;                                                                         // everything blocksTrees() can say yes to lies in this box
  function treeBox() {
    if (TREE_BOX) return TREE_BOX;
    const b = Object.assign({}, box()), grow = r => { b.x0 = Math.min(b.x0, r.x0 - 3); b.y0 = Math.min(b.y0, r.y0 - 3); b.x1 = Math.max(b.x1, r.x1 + 4); b.y1 = Math.max(b.y1, r.y1 + 4); };
    for (const r of [HOME, PADDOCK, ROUNDUP.area, KEEP, { x0: 11, y0: 38, x1: 18, y1: 44 }]) grow(r);
    if (typeof BuildingSites !== 'undefined') for (const st of BuildingSites.list) grow(st);
    return (TREE_BOX = b);
  }
  function blocksTrees(tx, ty) {
    const B = TREE_BOX || treeBox();
    if (tx < B.x0 || tx > B.x1 || ty < B.y0 || ty > B.y1) return false;                         // (far from the village)
    if (Math.hypot(tx + 0.5 - 20.5, ty + 0.5 - 26.5) < 4 || within(PLAZA, tx, ty) || onGreen(tx, ty, 2)) return true;   // (the spawn, the square and the green stay open)
    if (tx >= HOME.x0 - 2 && tx <= HOME.x1 + 2 && ty >= HOME.y0 - 2 && ty <= HOME.y1 + 3) return true;   // keep the starter home's yard clear
    if (tx >= PADDOCK.x0 - 1 && tx <= PADDOCK.x1 + 1 && ty >= PADDOCK.y0 - 1 && ty <= PADDOCK.y1 + 1) return true;   // ...and the paddock
    if (tx >= ROUNDUP.area.x0 && tx <= ROUNDUP.area.x1 && ty >= ROUNDUP.area.y0 && ty <= ROUNDUP.area.y1) return true;   // ...and the old fence
    if (tx >= 10 && tx <= 19 && ty >= 37 && ty <= 46) return true;                                         // ...and the pasture
    if (tx >= 7 && tx <= 12 && ty >= 45 && ty <= 48) return true;                                          // ...and the farm stand
    for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) if (obj(tx + dx, ty + dy)) return true;
    return spurAt(tx, ty);                                                                  // (the concrete paths stay clear)
  }

  // well + barrels: fixed list with small deterministic jitter
  const props = new Map();
  const rng = mulberry32(4242);
  props.set(tileKey(20, 20), { t: 'well', x: 20.5, y: 20.5, r: 0.5 / TILE_SCALE, v: 0 });
  [[8.5, 14.5], [30.5, 14.5], [8.5, 29.5], [30.5, 29.5],
   [37.5, 22.5], [36.5, 23.5]].forEach(([x, y]) => {
    props.set(tileKey(Math.floor(x), Math.floor(y)), { t: 'barrel', x: x + (rng() - 0.5) * 0.2, y: y + (rng() - 0.5) * 0.2, r: 0.26 / TILE_SCALE, v: 0 });
  });
  props.set(tileKey(23, 26), { t: 'chest', x: 23.5, y: 26.5, r: 0.32 / TILE_SCALE, v: 0 });          // the beginner's loot chest, next to the spawn
  // three apple trees near the home (ordinary trees you can also pick fruit from)
  [[19, 33], [12, 33], [18, 36]].forEach(([tx, ty], i) => props.set(tileKey(tx, ty), {
    t: 'tree', x: tx + 0.5, y: ty + 0.5, r: 0.33 / TILE_SCALE, v: 2 + i, hp: TreeDef.maxHp, forage: 'apple_tree', drop: 'apple', ripe: true
  }));
  // THE OLD FENCE (the Round-Up minigame: roundupSystem.js): a weathered rail fence east of the village, a gap in it for a gate, a signpost beside the gap, and Marnie the shepherd (data/npcs/shepherd.js) nearby.
  // Stand on the GATE spot (just south of the gap) and press Use to start a round-up.
  const ROUNDUP = { fence: [[44, 37], [45, 37], [46, 37], [49, 37], [50, 37], [51, 37]], sign: { x: 47.5, y: 37.5 }, gate: { x: 48.5, y: 38.45 }, area: { x0: 42, y0: 35, x1: 53, y1: 41 } };
  ROUNDUP.fence.forEach(([tx, ty], i) => props.set(tileKey(tx, ty), { t: 'old_fence', x: tx + 0.5, y: ty + 0.5, r: 0.46, v: i, rot: 0 }));
  props.set(tileKey(47, 37), { t: 'roundup_sign', x: ROUNDUP.sign.x, y: ROUNDUP.sign.y, r: 0.3 / TILE_SCALE, v: 0 });
  // THE PASTURE (animalBarns.js): a fenced field beside the Barn. Its rails run round the box, a post at each corner and a gate in the south side; the animals
  // put in it keep inside (x0..x1, y0..y1 is the grass inside the fence), and the caretaker pony you choose at the gate looks after them.
  const PASTURE = { fence: { x0: 11, y0: 38, x1: 18, y1: 44 }, gate: { tx: 14, ty: 44 }, x0: 12, y0: 39, x1: 18, y1: 44 };
  for (let ty = PASTURE.fence.y0; ty <= PASTURE.fence.y1; ty++) for (let tx = PASTURE.fence.x0; tx <= PASTURE.fence.x1; tx++) {
    const F = PASTURE.fence, edgeX = tx === F.x0 || tx === F.x1, edgeY = ty === F.y0 || ty === F.y1;
    if (!edgeX && !edgeY) continue;
    const v = tx === PASTURE.gate.tx && ty === PASTURE.gate.ty ? 3 : edgeX && edgeY ? 2 : edgeY ? 0 : 1;            // 0 rails along x, 1 along y, 2 a corner post, 3 the gate
    props.set(tileKey(tx, ty), { t: 'pasture_fence', x: tx + 0.5, y: ty + 0.5, r: 0.46, v, rot: 0 });
  }
  // THE FARM STAND (farmStand.js): a little wooden stand with a striped awning on the road beside the pasture. Two tiles: the first draws it, both are solid.
  // Its counter faces south (toward the camera); the pony you choose to run it stands behind it, on the road side. Walk up to it from either side to stock it.
  const FARM_STAND = { tx: 9, ty: 46, w: 2, mid: { x: 10, y: 46.5 }, front: { x: 10, y: 47.5 }, back: { x: 10, y: 45.35 } };
  for (let i = 0; i < FARM_STAND.w; i++) props.set(tileKey(FARM_STAND.tx + i, FARM_STAND.ty), { t: 'farm_stand', x: FARM_STAND.tx + i + 0.5, y: FARM_STAND.ty + 0.5, r: 0.46, v: i, rot: 0 });
  const propAtTile = (tx, ty) => props.get(tileKey(tx, ty)) || null;

  /** Chunks that contain the lake / pond always get a boat. */
  const hasBoatFeature = (cx, cy) => (cx === (LAKE.cx >> CHUNK_SHIFT) && cy === (LAKE.cy >> CHUNK_SHIFT)) || (cx === (POND.cx >> CHUNK_SHIFT) && cy === (POND.cy >> CHUNK_SHIFT));

  /** The village buildings moved (BuildingSites.move): work out the paths to their doors and the boxes again. */
  function reset() { spurs = null; BOX = null; TREE_BOX = null; }
  return { reset, tile, obj, influence, blocksTrees, propAtTile, hasBoatFeature, spawns: SPAWNS, home: HOME, workshop: WORKSHOP, paddock: PADDOCK, area: AREA, roundup: ROUNDUP, pasture: PASTURE, farmStand: FARM_STAND, square: PLAZA, green: GREEN, onGreen };
})();
