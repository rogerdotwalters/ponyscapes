'use strict';
/* CLIENT - the ground: textured half-tile cells of grass, dirt, sand, clay, cobbles and cave rock (pixelGround.js; tilled soil where the farm is),
 * and animated water. The season colours the grass. */
const OCEAN_COLOR = '#2c6b99';
const DETAIL = TILE_HALF_W / 32;          // ground detail was authored for 64px tiles

const TerrainRenderer = (() => {
  const GRASS = ['#5f9c4a', '#68a652', '#589145'], DIRT = ['#a07a52', '#a98258', '#98724b'], STONE = ['#a9a59c', '#b3afa5', '#9d998f'];
  const SAND = ['#dccb94', '#d4c18a', '#e2d29d'], CLAY = ['#b8734a', '#c27d52', '#ad6a44'];
  const WATER = ['#2c6b99', '#2f70a0', '#2a6794'], SHALLOW = ['#6fb4c6', '#76bacb', '#68adc0'];      // (the shallows: sand seen through clear water)

  /** Ground colours and effects by biome come from the BIOME TABLE (js/data/biomes/): [grass x3, dirt x3]. A biome with ground: null uses the plain meadow colours. */
  const GROUND = Object.fromEntries(Biomes.all().filter(b => b.ground).map(b => [b.id, [b.ground.grass, b.ground.dirt]]));
  const EFFECT = Object.fromEntries(Biomes.all().filter(b => b.effect && BiomeEffects.has(b.effect)).map(b => [b.id, BiomeEffects.get(b.effect)]));
  const CAVE_POOL = ['#3f5b70', '#42607a', '#3b566a'];                                    // a cave pool: dark, clear water over the stone
  const CAVE_FLOOR = ['#2b2f3a', '#30343f', '#272b35'], CAVE_WALL = ['#15171e', '#181b22', '#12141a'];

  let season = 'spring', today = 0;
  /** The renderer tells us the season (it colours the grass) and the day (watered soil is dark for the rest of it). */
  function setDate(seasonId, day) { season = seasonId; today = day; }

  /** The ground as 2 x 2 half-tile cells of pixel texture (pixelGround.js); a tilled tile is drawn as soil with its 3 x 3 plots on top. */
  function cells(ctx, kind, pal, tx, ty, farm, seasonal) {
    const field = farm && farm['f' + tx + ',' + ty], wet = !!field && field.cells.filter(p => p.w === today).length * 2 > field.cells.length;
    for (let sy = 0; sy < 2; sy++) for (let sx = 0; sx < 2; sx++) {
      const cx = tx * 2 + sx, cy = ty * 2 + sy, wx = tx + 0.25 + sx * 0.5, wy = ty + 0.25 + sy * 0.5;
      const v = Math.floor(PixelTerrain.hash(cx, cy, 1) * 997);
      const c = field ? PixelTerrain.cell('soil', SOIL, v, season, wet) : PixelTerrain.cell(kind, pal, v, seasonal ? season : '');
      PixelTerrain.draw(ctx, c, (wx - wy) * TILE_HALF_W, (wx + wy) * TILE_HALF_H);
    }
    if (field) plots(ctx, tx, ty, field);
  }
  const SOIL = ['#7a5233', '#83593a', '#704b2e'];
  /** A one-pixel-thick line of hard pixels (no antialiasing, like the rest of the ground). */
  function pxLine(ctx, x0, y0, x1, y1) {
    const n = Math.max(Math.abs(x1 - x0), Math.abs(y1 - y0)) | 0;
    for (let i = 0; i <= n; i++) ctx.fillRect(Math.round(x0 + (x1 - x0) * i / (n || 1)), Math.round(y0 + (y1 - y0) * i / (n || 1)), 1, 1);
  }
  /** A filled ellipse in rows of hard pixels. */
  function pxOval(ctx, x, y, rx, ry) {
    for (let dy = -ry; dy <= ry; dy++) { const w = Math.round(rx * Math.sqrt(1 - (dy * dy) / ((ry + 0.5) * (ry + 0.5)))); ctx.fillRect(Math.round(x) - w, Math.round(y) + dy, w * 2 + 1, 1); }
  }
  /** The nine plots of a field: an inked, furrowed diamond each (dark when watered, pale when packed hard), with a hole, a seed or a mound of earth on it. */
  function plots(ctx, tx, ty, field) {
    const hw = Math.round(TILE_HALF_W / 3 * 0.9), hh = Math.round(TILE_HALF_H / 3 * 0.9);
    for (let i = 0; i < 9; i++) {
      const plot = field.cells[i], wx = tx + (i % 3 + 0.5) / 3, wy = ty + (Math.floor(i / 3) + 0.5) / 3, x = Math.round((wx - wy) * TILE_HALF_W), y = Math.round((wx + wy) * TILE_HALF_H);
      ctx.fillStyle = plot.u ? 'rgba(205,175,125,.4)' : plot.w === today ? 'rgba(28,14,6,.42)' : 'rgba(40,22,10,.12)';             // the bed's soil, row by row
      for (let dy = -hh; dy <= hh; dy++) { const w = Math.round(hw * (1 - Math.abs(dy) / (hh + 0.5))); ctx.fillRect(x - w, y + dy, w * 2 + 1, 1); }
      ctx.fillStyle = 'rgba(29,18,10,.7)';                                                                                              // the ink edge
      pxLine(ctx, x - hw, y, x, y - hh); pxLine(ctx, x, y - hh, x + hw, y); pxLine(ctx, x + hw, y, x, y + hh); pxLine(ctx, x, y + hh, x - hw, y);
      if (plot.h && !plot.v) {                                                                                                          // a dug hole (with a seed in it, if planted)
        ctx.fillStyle = '#1d120a'; pxOval(ctx, x, y + 1, 5, 3); ctx.fillStyle = '#2a170b'; pxOval(ctx, x, y + 1, 4, 2);
        if (plot.c) { const c = Crops.get(plot.c); ctx.fillStyle = '#1d120a'; ctx.fillRect(x - 2, y, 4, 3); ctx.fillStyle = c ? c.colors.crop : '#e8d9a0'; ctx.fillRect(x - 1, y + 1, 2, 1); }
      } else if (plot.v) {                                                                                                              // a mound the crop grows from
        ctx.fillStyle = '#1d120a'; pxOval(ctx, x, y + 2, 6, 3); ctx.fillStyle = plot.w === today ? '#4a2f1b' : '#8a6340'; pxOval(ctx, x, y + 2, 5, 2); ctx.fillStyle = plot.w === today ? '#5e3b24' : '#a47a50'; ctx.fillRect(x - 2, y + 1, 4, 1);
      }
    }
  }

  /* ---- the ground in BLOCKS: the overworld's still ground (grass, dirt, sand, clay, stone) is painted once into screen-aligned blocks (canvases)
   * and drawn as a few pictures instead of four cells per tile, every frame. Blocks load around what the camera sees (and a margin), one or two
   * a frame, nearest first, and the least recently seen are forgotten. Water, the biomes' animated details, tilled soil, ring barriers and
   * built floors stay live on top. Baking is a QUEUE worked through for a few milliseconds a frame, a tile at a time (a block half painted is
   * finished next frame), and only over land whose chunks are loaded (clientGame.js streams them): a block not baked yet shows as plain
   * ground of its colour for a moment, so nothing ever waits for one. */
  const BLOCK_TILES = 6;                                                             // a block's size, in tile widths
  const BW = BLOCK_TILES * TILE_HALF_W, BH = BLOCK_TILES * TILE_HALF_H;              // a block: a screen-aligned rectangle of the ground, in world pixels
  const MARGIN = 2 * TILE_HALF_W;                                                    // blocks are loaded this far (world pixels) beyond the screen's edges
  const PAD = 1;                                                                     // each block is painted (and drawn) 1 pixel bigger all round: no seams
  let bakeMs = 3;                                                                   // a frame bakes for this long at most (setBudget: what the chunk streaming left of the frame's budget)
  const BORDER = 14;                                                                 // a block looks this many half tiles past its edges (blends, the sea's depth), so their chunks must be loaded
  const REACH = BLOCK_TILES + BORDER + 2;                                            // and a block on screen reaches this many half tiles past it: the land the streaming loads (clientGame.js)
  const spare = [];                                                                  // canvases of forgotten blocks, reused (making a canvas is slow)
  const blockStore = new WeakMap();                                                 // map -> Map(key -> { canvas, x0, y0, season, scale })
  // Ground you have passed stays painted until the blocks use more than this (a small phone gets less): walking back finds it ready, nothing is re-baked.
  const BLOCK_BYTES = ((typeof navigator !== 'undefined' && navigator.deviceMemory && navigator.deviceMemory <= 4) ? 40 : 128) * 1e6;
  let bakeScale = 1, keepBlocks = 0;
  /** The renderer passes the camera's scale: blocks are baked at it (to 1.5x at most, to keep their memory small). */
  function setScale(s) { bakeScale = clamp(Math.round(s * 2) / 2, 1, 1.5); }
  /** How many milliseconds this frame's baking may take (at least a little, so the ground always gets on). */
  function setBudget(ms) { bakeMs = Math.max(1, Math.min(4, ms)); }
  const blockKey = (bx, by) => (bx + 32768) * 65536 + (by + 32768);
  const blocksOf = map => { let m = blockStore.get(map); if (!m) { m = new Map(); blockStore.set(map, m); } return m; };
  /** The blocks that meet a world-pixel rectangle: [[bx, by], ...]. */
  function blocksIn(b) {
    const out = [];
    for (let by = Math.floor(b.minY / BH); by * BH < b.maxY; by++) for (let bx = Math.floor(b.minX / BW); bx * BW < b.maxX; bx++) out.push([bx, by]);
    return out;
  }
  const grow = (b, m) => ({ minX: b.minX - m, maxX: b.maxX + m, minY: b.minY - m, maxY: b.maxY + m });
  /** Was every block this tile (centred at cx, cy) reaches into drawn this frame? (else the tile is drawn on its own) */
  function inDrawn(drawn, cx, cy, b) {                                                       // (only the blocks on screen count: past the edge nothing shows, so a tile there is not redrawn live every frame)
    const bx0 = Math.max(Math.floor((cx - TILE_HALF_W) / BW), Math.floor(b.minX / BW)), bx1 = Math.min(Math.floor((cx + TILE_HALF_W) / BW), Math.ceil(b.maxX / BW) - 1);
    const by0 = Math.max(Math.floor((cy - TILE_HALF_H) / BH), Math.floor(b.minY / BH)), by1 = Math.min(Math.floor((cy + TILE_HALF_H) / BH), Math.ceil(b.maxY / BH) - 1);
    for (let by = by0; by <= by1; by++) for (let bx = bx0; bx <= bx1; bx++) if (!drawn.has(blockKey(bx, by))) return false;
    return true;
  }
  /** Still ground: baked into its block. (Everything else is drawn every frame.) */
  const STILL = t => t === TILE.GRASS || t === TILE.DIRT || t === TILE.SAND || t === TILE.CLAY || t === TILE.STONE || t === TILE.CAVE || t === TILE.CAVE_WALL || t === TILE.WATER || t === TILE.SHALLOW;
  /** One tile's still ground (no tilled soil: that is drawn live). */
  function stillGround(ctx, map, type, tx, ty) {
    const look = lookOf(map, tx, ty, type); if (!look) return;
    cells(ctx, look.kind, look.pal, tx, ty, null, look.seasonal);
    if (look.seasonal && map.kind === 'world') wildflowers(ctx, tx, ty);              // (the meadow's own grass)
    else if (type === TILE.STONE && map.kind === 'world') moss(ctx, tx, ty);
  }

  /* ---- autotiling (autoTile.js): each tile's ground is a LOOK (kind + palette, and a rank); a neighbour that outranks it spills into it ---- */
  const looks = new Map(), BIOME_ORDER = Object.fromEntries(Biomes.ids().map((id, i) => [id, i + 1]));
  /** One look per kind and palette (made once). The rank orders kinds (AutoTile.RANKS) and, within a kind, biomes (a biome's grass over the meadow's). */
  const WATER_OF = Object.fromEntries(Biomes.all().filter(b => b.water).map(b => [b.id, b.water]));       // biome id -> { deep, shallow } palettes
  function look(kind, pal, seasonal, biome) {
    const id = kind + '|' + pal[0];
    let l = looks.get(id);
    if (!l) { l = { id, kind, pal, seasonal, rank: (AutoTile.RANKS[kind] ?? -1) * 100 + (biome ? BIOME_ORDER[biome] || 0 : 0), dark: PixelCharacter.util.shade(pal[0], 0.68) }; looks.set(id, l); }
    return l;
  }
  /** The still ground of a tile as a look, or null (water, room floors: they are drawn otherwise and never blend). */
  function lookOf(map, tx, ty, type = map.tile(tx, ty)) {
    if (type === TILE.GRASS) { const b = map.biome(tx, ty), p = GROUND[b]; return p ? look('grass', p[0], false, b) : look('grass', GRASS, true); }
    if (type === TILE.DIRT) { const b = map.biome(tx, ty), p = GROUND[b]; return p ? look('dirt', p[1], false, b) : look('dirt', DIRT, false); }
    if (type === TILE.SAND) return look('sand', SAND, false);
    if (type === TILE.CLAY) return look('clay', CLAY, false);
    if (type === TILE.CAVE) return look('cave', CAVE_FLOOR, false);
    if (type === TILE.CAVE_WALL) return look('cave', CAVE_WALL, false);
    if (type === TILE.STONE) return look('stone', STONE, false);
    if (type === TILE.WATER) { const wb = map.kind === 'world' ? map.waterBiome(tx, ty) : '', w = WATER_OF[wb]; return look('water', w ? w.deep : WATER, false, w ? wb : ''); }   // (a zone's own water outranks the sea's: it laps over it at the border, not a staircase)                        // (lakes take their zone's colours: syrup, molten rock...)
    if (type === TILE.SHALLOW) { const wb = map.kind === 'world' ? map.waterBiome(tx, ty) : '', w = WATER_OF[wb]; return look('shallow', map.kind === 'dungeon' ? CAVE_POOL : w ? w.shallow : SHALLOW, false, w && map.kind !== 'dungeon' ? wb : ''); }
    return null;
  }
  const scratch = document.createElement('canvas'), tint = document.createElement('canvas');
  scratch.width = tint.width = AutoTile.TW; scratch.height = tint.height = AutoTile.TH;
  const sc = scratch.getContext('2d'), tc = tint.getContext('2d');
  const ART = AutoTile.TW / (2 * TILE_HALF_W);                                        // art pixels per world pixel
  const CAVE_EDGE = ['#15171c', '#1b1e24', '#22252c', '#1a1c21', '#292d35', '#1e2127'];   // a cave pool's border: dark greys, varied along the edge
  const edgeArt = new Map();
  /** A pool's border for one fringe mask: a line 1-2 pixels wide along the fringe's edge, each pixel one of the dark greys (varying in short runs along it). */
  function caveEdge(m) {
    let c = edgeArt.get(m);
    if (c) return c;
    const W = AutoTile.TW, H = AutoTile.TH, fill = m.fill.getContext('2d').getImageData(0, 0, W, H).data, rim = m.rim.getContext('2d').getImageData(0, 0, W, H).data;
    c = document.createElement('canvas'); c.width = W; c.height = H;
    const g = c.getContext('2d'), isRim = (x, y) => x >= 0 && y >= 0 && x < W && y < H && rim[(y * W + x) * 4 + 3] > 0, h = (x, y, k) => { let v = (x * 374761393 + y * 668265263 + k * 2147483647) | 0; v = (v ^ (v >> 13)) * 1274126177; return ((v ^ (v >> 16)) >>> 0) / 4294967296; };
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
      if (fill[(y * W + x) * 4 + 3] === 0) continue;
      const edge = isRim(x, y), thick = !edge && (isRim(x + 1, y) || isRim(x - 1, y) || isRim(x, y + 1) || isRim(x, y - 1)) && h(x >> 1, y >> 1, 3) < 0.55;      // (now and then a second pixel in)
      if (!edge && !thick) continue;
      g.fillStyle = CAVE_EDGE[Math.floor((h(x >> 1, y >> 1, 1) * 0.7 + h(x, y, 2) * 0.3) * CAVE_EDGE.length)];
      g.fillRect(x, y, 1, 1);
    }
    edgeArt.set(m, c);
    return c;
  }
  const FOAM = '#eef8fb', SHALLOW_RIM = 'rgba(190,235,245,.7)', WET = 'rgba(30,55,80,.3)';
  const watery = l => !!l && !!AutoTile.WATERY[l.kind];
  /** Paint over a tile the fringes of every neighbouring ground that outranks it. Land running out over water is the SHORE: the outer half of
   *  its fringe is wet (darker) and its rim is foam. */
  function blend(ctx, map, tx, ty, here) {
    if (here && AutoTile.CRISP[here.kind]) { curb(ctx, map, tx, ty, here); return; }
    const list = AutoTile.spills(here, tx, ty, (x, y) => lookOf(map, x, y));
    if (!list) return;
    const cx = (tx - ty) * TILE_HALF_W, cy = (tx + ty + 1) * TILE_HALF_H, variant = AutoTile.variantOf(tx, ty);
    for (const { look: l, edges, corners } of list) {
      const soft = map.kind === 'dungeon' && watery(here), m = AutoTile.mask(edges, corners, variant, 1, soft);
      sc.globalCompositeOperation = 'source-over'; sc.setTransform(1, 0, 0, 1, 0, 0); sc.clearRect(0, 0, AutoTile.TW, AutoTile.TH);
      sc.setTransform(ART, 0, 0, ART, AutoTile.TW / 2 - cx * ART, -(cy - TILE_HALF_H) * ART); sc.imageSmoothingEnabled = false;
      cells(sc, l.kind, l.pal, tx, ty, null, l.seasonal);                             // the neighbour's ground, laid over this whole tile ...
      sc.setTransform(1, 0, 0, 1, 0, 0);
      sc.globalCompositeOperation = 'destination-in'; sc.drawImage(m.fill, 0, 0);   // ... cut to the fringe
      if (watery(here) && !watery(l) && !soft) {                                                // the shore: wet ground along the waterline
        const thin = AutoTile.mask(edges, corners, variant, true, soft);
        tc.globalCompositeOperation = 'source-over'; tc.clearRect(0, 0, AutoTile.TW, AutoTile.TH); tc.fillStyle = WET; tc.fillRect(0, 0, AutoTile.TW, AutoTile.TH);
        tc.globalCompositeOperation = 'destination-in'; tc.drawImage(m.fill, 0, 0);
        tc.globalCompositeOperation = 'destination-out'; tc.drawImage(thin.fill, 0, 0);
        sc.globalCompositeOperation = 'source-atop'; sc.drawImage(tint, 0, 0);
      }
      if (soft) { sc.globalCompositeOperation = 'source-over'; sc.drawImage(caveEdge(m), 0, 0); }          // a cave pool: a thin dark grey border instead of foam
      else {
        const rim = !watery(here) ? l.dark : watery(l) ? SHALLOW_RIM : FOAM;             // a dark outline on land; on water, foam where the beach meets it
        tc.globalCompositeOperation = 'source-over'; tc.clearRect(0, 0, AutoTile.TW, AutoTile.TH); tc.fillStyle = rim; tc.fillRect(0, 0, AutoTile.TW, AutoTile.TH);
        tc.globalCompositeOperation = 'destination-in'; tc.drawImage(m.rim, 0, 0);
        sc.globalCompositeOperation = 'source-over'; sc.drawImage(tint, 0, 0);       // and a dark rim where it meets this tile's own ground
      }
      ctx.drawImage(scratch, cx - TILE_HALF_W, cy - TILE_HALF_H, 2 * TILE_HALF_W, 2 * TILE_HALF_H);
    }
  }
  /** Paving's CURB: wherever cobbles meet other ground, a straight edging of bigger, paler stones, a dark line inside it, and a dark gap at
   *  the very edge (between the paving and whatever is next to it). */
  const CURB = ['#c9c4b8', '#d2cdc1', '#bfbaae'], CURB_GAP = 'rgba(40,36,30,.75)';
  function curb(ctx, map, tx, ty, here) {
    const t = AutoTile.touching(tx, ty, (x, y) => lookOf(map, x, y), l => !l || l.kind !== here.kind);
    if (!t) return;
    const cx = (tx - ty) * TILE_HALF_W, cy = (tx + ty + 1) * TILE_HALF_H, band = AutoTile.mask(t.edges, t.corners, -1, 0.6), gap = AutoTile.mask(t.edges, t.corners, -1, 0.15);
    sc.globalCompositeOperation = 'source-over'; sc.setTransform(1, 0, 0, 1, 0, 0); sc.clearRect(0, 0, AutoTile.TW, AutoTile.TH);
    sc.setTransform(ART, 0, 0, ART, AutoTile.TW / 2 - cx * ART, -(cy - TILE_HALF_H) * ART); sc.imageSmoothingEnabled = false;
    cells(sc, 'stone', CURB, tx, ty, null, false);                                    // the edging: paler stones
    sc.setTransform(1, 0, 0, 1, 0, 0);
    sc.globalCompositeOperation = 'destination-in'; sc.drawImage(band.fill, 0, 0);
    tc.globalCompositeOperation = 'source-over'; tc.clearRect(0, 0, AutoTile.TW, AutoTile.TH); tc.fillStyle = shadeOf(here); tc.fillRect(0, 0, AutoTile.TW, AutoTile.TH);
    tc.globalCompositeOperation = 'destination-in'; tc.drawImage(band.rim, 0, 0);
    sc.globalCompositeOperation = 'source-over'; sc.drawImage(tint, 0, 0);       // the line where the curb meets the paving
    tc.globalCompositeOperation = 'source-over'; tc.clearRect(0, 0, AutoTile.TW, AutoTile.TH); tc.fillStyle = CURB_GAP; tc.fillRect(0, 0, AutoTile.TW, AutoTile.TH);
    tc.globalCompositeOperation = 'destination-in'; tc.drawImage(gap.fill, 0, 0);
    sc.globalCompositeOperation = 'source-over'; sc.drawImage(tint, 0, 0);       // and the gap at its outer edge
    ctx.drawImage(scratch, cx - TILE_HALF_W, cy - TILE_HALF_H, 2 * TILE_HALF_W, 2 * TILE_HALF_H);
  }
  const shadeOf = l => l.dark;
  /* ---- BEAUTY: soft light and shade over the baked ground, so a wide field or square never looks like one flat texture. Sunny and lush patches
   * drift across the grass, the cobbles have worn and weathered spots, deep water darkens away from the shore, and wildflowers grow in the
   * meadow's sunny patches (by season). All of it is painted into the blocks once: it costs nothing a frame. ---- */
  const smooth = t => t * t * (3 - 2 * t);
  /** Value noise in [0, 1] at a world tile position (scale: tiles per cell). */
  function vnoise(x, y, scale, k) {
    const fx = x / scale, fy = y / scale, ix = Math.floor(fx), iy = Math.floor(fy), u = smooth(fx - ix), v = smooth(fy - iy);
    const h = (a, b) => hash2(a * 7 + k * 131, b * 13 - k * 71);
    return (h(ix, iy) * (1 - u) + h(ix + 1, iy) * u) * (1 - v) + (h(ix, iy + 1) * (1 - u) + h(ix + 1, iy + 1) * u) * v;
  }
  /** The patchiness of the ground at a world tile position, 0..1 (0.5 is plain). */
  const patch = (x, y) => vnoise(x, y, 9, 1) * 0.65 + vnoise(x, y, 3.5, 2) * 0.35;
  const depthOf = new WeakMap();
  /** How far a water tile is from land, 0 (by the shore) to 1 (5 tiles out or more). Remembered per map. */
  function depth(map, tx, ty) {
    let m = depthOf.get(map); if (!m) { m = new LruCache(60000); depthOf.set(map, m); }
    const key = tileKey(tx, ty); let d = m.get(key);
    if (d !== undefined) return d;
    d = 1;
    for (let r = 1; r <= 5 && d === 1; r++) for (let dy = -r; dy <= r && d === 1; dy++) for (let dx = -r; dx <= r; dx++) {
      if (Math.max(Math.abs(dx), Math.abs(dy)) !== r) continue;
      const t = map.tile(tx + dx, ty + dy);
      if (t !== TILE.WATER && t !== TILE.SHALLOW) { d = (r - 1) / 5; break; }
    }
    m.set(key, d); return d;
  }
  const rgb = hex => [parseInt(hex.slice(1, 3), 16), parseInt(hex.slice(3, 5), 16), parseInt(hex.slice(5, 7), 16)];
  const SUN = [255, 238, 150], LUSH = [18, 64, 30], WORN = [44, 38, 32], BRIGHT = [255, 250, 236];
  /** The tint at one world tile position: [r, g, b, a] (a in 0..1), or null. */
  function tintAt(map, fx, fy) {
    const tx = Math.floor(fx), ty = Math.floor(fy), type = map.tile(tx, ty), n = patch(fx, fy);
    if (type === TILE.GRASS) return n > 0.55 ? [...SUN, Math.min(0.26, (n - 0.55) * 0.9)] : n < 0.45 ? [...LUSH, Math.min(0.3, (0.45 - n) * 1.0)] : null;
    if (type === TILE.STONE) return n > 0.57 ? [...BRIGHT, Math.min(0.18, (n - 0.57) * 0.65)] : n < 0.43 ? [...WORN, Math.min(0.26, (0.43 - n) * 0.9)] : null;
    if (type === TILE.DIRT || type === TILE.SAND || type === TILE.CLAY) return n > 0.6 ? [...BRIGHT, Math.min(0.1, (n - 0.6) * 0.4)] : n < 0.4 ? [...WORN, Math.min(0.12, (0.4 - n) * 0.45)] : null;
    if (type === TILE.WATER) {                                                     // deep water darkens smoothly away from the shore (blended between tile centres, no steps)
      const gx = fx - 0.5, gy = fy - 0.5, ix = Math.floor(gx), iy = Math.floor(gy), u = gx - ix, v = gy - iy, D = (x, y) => (map.tile(x, y) === TILE.WATER ? depth(map, x, y) : 0);
      const d = (D(ix, iy) * (1 - u) + D(ix + 1, iy) * u) * (1 - v) + (D(ix, iy + 1) * (1 - u) + D(ix + 1, iy + 1) * u) * v, l = lookOf(map, tx, ty, type);
      return d > 0.02 ? [...rgb(l.dark), Math.max(0, Math.min(0.42, d * 0.42 + (n - 0.5) * 0.08))] : null;
    }
    return null;
  }
  const PATCH_STEP = 8;                                                             // a sample every 8 world pixels, drawn smoothly between them
  const patchCanvas = document.createElement('canvas'), pc = patchCanvas.getContext('2d');
  /** Lay the soft light and shade over a block just baked (ctx is in world pixels). Samples sit on a world-wide grid, so blocks meet seamlessly. */
  function patches(ctx, map, x0, y0, w, h) {
    const i0 = Math.floor(x0 / PATCH_STEP) - 1, j0 = Math.floor(y0 / PATCH_STEP) - 1, nw = Math.ceil((x0 + w) / PATCH_STEP) + 2 - i0, nh = Math.ceil((y0 + h) / PATCH_STEP) + 2 - j0;
    if (patchCanvas.width !== nw || patchCanvas.height !== nh) { patchCanvas.width = nw; patchCanvas.height = nh; }
    const img = pc.createImageData(nw, nh), d = img.data;
    let any = false;
    for (let j = 0; j < nh; j++) for (let i = 0; i < nw; i++) {
      const x = (i0 + i) * PATCH_STEP, y = (j0 + j) * PATCH_STEP, fx = (x / TILE_HALF_W + y / TILE_HALF_H) / 2, fy = (y / TILE_HALF_H - x / TILE_HALF_W) / 2;
      const c = tintAt(map, fx, fy); if (!c) continue;
      const o = (j * nw + i) * 4; d[o] = c[0]; d[o + 1] = c[1]; d[o + 2] = c[2]; d[o + 3] = Math.round(c[3] * 255); any = true;
    }
    if (!any) return;
    pc.putImageData(img, 0, 0);
    const was = ctx.imageSmoothingEnabled; ctx.imageSmoothingEnabled = true;
    ctx.drawImage(patchCanvas, i0 * PATCH_STEP - PATCH_STEP / 2, j0 * PATCH_STEP - PATCH_STEP / 2, nw * PATCH_STEP, nh * PATCH_STEP);   // (each sample's centre on its grid point)
    ctx.imageSmoothingEnabled = was;
  }
  /** Wildflowers in the meadow's sunny patches: a few tiny blooms on a tile, their colours by season (none in winter; fallen leaves in autumn). */
  const BLOOMS = { spring: ['#ffffff', '#ffb3d1', '#ffe066', '#c9a8ff'], summer: ['#ffe066', '#8fc8ff', '#ffffff', '#ff8fb0'], autumn: ['#d9772e', '#c9572a', '#e8b23a'] };
  function wildflowers(ctx, tx, ty) {
    const cols = BLOOMS[season]; if (!cols) return;
    const n = patch(tx + 0.5, ty + 0.5); if (n < 0.53 || hash2(tx * 3 + 1, ty * 5 + 2) > (n - 0.53) * 4) return;
    const u = Math.max(1, Math.round(DETAIL)), count = 3 + Math.floor(hash2(tx * 7, ty * 3) * 4), mx = tx + 0.25 + hash2(tx, ty * 7) * 0.5, my = ty + 0.25 + hash2(tx * 5, ty) * 0.5;
    const col0 = Math.floor(hash2(tx + 41, ty - 37) * cols.length);
    for (let k = 0; k < count; k++) {                                                // a little clump of them, mostly one colour
      const a = hash2(tx * 17 + k * 3, ty * 29 - k) - 0.5, b = hash2(tx * 23 - k * 7, ty * 11 + k * 5) - 0.5, wx = mx + a * 0.4, wy = my + b * 0.4;
      const x = Math.round((wx - wy) * TILE_HALF_W), y = Math.round((wx + wy) * TILE_HALF_H), col = cols[hash2(tx - k, ty + k * 3) < 0.75 ? col0 : (col0 + 1) % cols.length];
      if (season === 'autumn') { ctx.fillStyle = col; ctx.fillRect(x - u, y, 3 * u, u); ctx.fillRect(x, y - u, u, u); continue; }   // a fallen leaf
      ctx.fillStyle = '#3f7a32'; ctx.fillRect(x, y + u, u, 2 * u);                   // its stalk
      ctx.fillStyle = col; ctx.fillRect(x - u, y, 3 * u, u); ctx.fillRect(x, y - u, u, 3 * u);   // a cross of petals
      ctx.fillStyle = col === '#ffe066' ? '#e07a2e' : '#ffd43a'; ctx.fillRect(x, y, u, u);            // and its middle
    }
  }
  /** Moss and little weeds between the cobbles in a square's weathered patches. */
  function moss(ctx, tx, ty) {
    const n = patch(tx + 0.5, ty + 0.5); if (n > 0.42) return;
    const u = Math.max(1, Math.round(DETAIL)), count = Math.floor((0.42 - n) * 30 * hash2(tx * 11, ty * 13));
    for (let k = 0; k < Math.min(count, 5); k++) {
      const wx = tx + 0.1 + hash2(tx * 19 + k, ty * 7 - k) * 0.8, wy = ty + 0.1 + hash2(tx * 3 - k, ty * 31 + k) * 0.8, x = Math.round((wx - wy) * TILE_HALF_W), y = Math.round((wx + wy) * TILE_HALF_H);
      ctx.fillStyle = k % 3 ? 'rgba(86,128,56,.75)' : 'rgba(120,160,70,.8)'; ctx.fillRect(x - u, y, 3 * u, u);
      if (k % 2) ctx.fillRect(x, y - u, u, u);                                       // (a blade sticking up)
    }
  }
  /** A block's BAKE JOB: its canvas and the tiles whose ground reaches into it. Stepped a tile at a time (step()): all their still ground, then the
   *  borders over all of it, then the soft light and shade; only then is the block put in the store (so a half-painted one is never drawn). */
  const bakeLog = [];                                                               // how long the last bakes took (ms, all their steps together): TerrainRenderer.stats()
  const jobs = new Map();                                                           // blockKey -> job, a few half-done ones (the oldest is dropped: it scrolled away)
  function tilesOf(bx, by) {                                                        // the tile box a block's ground comes from
    const x0 = bx * BW - PAD, y0 = by * BH - PAD, ex = TILE_HALF_W + 4, ey = TILE_HALF_H + 4, l = x0 - ex, r = x0 + BW + 2 * PAD + ex, t = y0 - ey, b = y0 + BH + 2 * PAD + ey;
    const tile = (x, y) => [(x / TILE_HALF_W + y / TILE_HALF_H) / 2, (y / TILE_HALF_H - x / TILE_HALF_W) / 2];
    const cs = [tile(l, t), tile(r, t), tile(l, b), tile(r, b)];
    return { x0, y0, l, r, t, b, tx0: Math.floor(Math.min(...cs.map(c => c[0]))), tx1: Math.ceil(Math.max(...cs.map(c => c[0]))), ty0: Math.floor(Math.min(...cs.map(c => c[1]))), ty1: Math.ceil(Math.max(...cs.map(c => c[1]))) };
  }
  /** Is all the land a block needs loaded? (else baking it would make chunks, which only the streaming queue does) */
  function readyFor(map, bx, by) { const x0 = bx * BW, y0 = by * BH; return map.loadedOnScreen(x0 - (BORDER + 1) * TILE_HALF_W, x0 + BW + (BORDER + 1) * TILE_HALF_W, y0 - (BORDER + 1) * TILE_HALF_H, y0 + BH + (BORDER + 1) * TILE_HALF_H, TILE_HALF_W, TILE_HALF_H); }
  function startJob(map, bx, by) {
    const s = bakeScale, k = tilesOf(bx, by), W = Math.ceil((BW + 2 * PAD) * s), H = Math.ceil((BH + 2 * PAD) * s);
    const canvas = spare.pop() || document.createElement('canvas'), ctx = canvas.getContext('2d');
    if (canvas.width !== W || canvas.height !== H) { canvas.width = W; canvas.height = H; } else { ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.clearRect(0, 0, W, H); }
    ctx.setTransform(s, 0, 0, s, -k.x0 * s, -k.y0 * s); ctx.imageSmoothingEnabled = false;
    const inBlock = [];
    for (let ty = k.ty0; ty <= k.ty1; ty++) for (let tx = k.tx0; tx <= k.tx1; tx++) {
      const cx = (tx - ty) * TILE_HALF_W, cy = (tx + ty + 1) * TILE_HALF_H;
      if (cx < k.l || cx > k.r || cy < k.t || cy > k.b) continue;
      const type = map.tile(tx, ty); if (STILL(type)) inBlock.push(tx, ty, type);
    }
    return { map, key: blockKey(bx, by), canvas, ctx, x0: k.x0, y0: k.y0, season, scale: s, inBlock, i: 0, phase: inBlock.length ? 0 : 2, ms: 0 };
  }
  /** Paint one more piece of a job (one tile's ground, one tile's borders, or the light and shade). Returns true once the block is done. */
  function step(job) {
    const { map, ctx, inBlock } = job;
    if (job.phase === 0) { stillGround(ctx, map, inBlock[job.i + 2], inBlock[job.i], inBlock[job.i + 1]); if ((job.i += 3) >= inBlock.length) { job.phase = 1; job.i = 0; } return false; }
    if (job.phase === 1) { blend(ctx, map, inBlock[job.i], inBlock[job.i + 1], lookOf(map, inBlock[job.i], inBlock[job.i + 1], inBlock[job.i + 2])); if ((job.i += 3) >= inBlock.length) job.phase = 2; return false; }
    patches(ctx, map, job.x0, job.y0, BW + 2 * PAD, BH + 2 * PAD);                  // the soft light and shade over everything
    const store = blocksOf(map), old = store.get(job.key);
    if (old && spare.length < 6) spare.push(old.canvas);
    store.delete(job.key); store.set(job.key, { canvas: job.canvas, x0: job.x0, y0: job.y0, season: job.season, scale: job.scale });
    return true;
  }
  /** Paint one block now, whole (the loading screen). */
  function bake(map, bx, by) { const t0 = performance.now(), job = startJob(map, bx, by); while (!step(job)); logBake(performance.now() - t0); }
  let baked = 0;
  const logBake = ms => { baked++; bakeLog.push(ms); if (bakeLog.length > 200) bakeLog.shift(); };
  const fresh = p => p && p.season === season && p.scale === bakeScale;
  /** Bake what is missing (or out of date) around a world-pixel rectangle (plus MARGIN), nearest its middle first: at most `budget` blocks, and
   *  only while less than `ms` has gone by (then the block being painted is kept, half done, for the next call). With a time limit, a block whose
   *  land is not all loaded waits (it is never generated here); without one (the loading screen) everything is made and baked whole. Forgets the
   *  least recently used blocks beyond what is needed. Returns how many are left. */
  function load(map, bounds, budget, ms = Infinity) {
    if (map.kind !== 'world') return 0;
    const want = blocksIn(grow(bounds, MARGIN)), store = blocksOf(map), mx = (bounds.minX + bounds.maxX) / 2, my = (bounds.minY + bounds.maxY) / 2, todo = [];
    for (const [bx, by] of want) if (!fresh(store.get(blockKey(bx, by)))) todo.push([Math.hypot((bx + 0.5) * BW - mx, (by + 0.5) * BH - my), bx, by]);
    todo.sort((u, v) => u[0] - v[0]);
    const t0 = performance.now(), timed = ms !== Infinity; let done = 0;
    for (let n = 0; n < todo.length && done < budget && performance.now() - t0 < ms; n++) {
      const [, bx, by] = todo[n], key = blockKey(bx, by);
      let job = jobs.get(key);
      if (job && (job.map !== map || job.scale !== bakeScale || job.season !== season)) { jobs.delete(key); if (spare.length < 6) spare.push(job.canvas); job = null; }
      if (!job) {
        if (timed && !readyFor(map, bx, by)) continue;                              // (its land is still in the streaming queue)
        if (!timed) { bake(map, bx, by); done++; continue; }
        job = startJob(map, bx, by);
        if (jobs.size >= 3) { const [k0, j0] = jobs.entries().next().value; jobs.delete(k0); if (spare.length < 6) spare.push(j0.canvas); }   // (the oldest half-done one scrolled away)
      } else if (timed && !readyFor(map, bx, by)) continue;                         // (its land was forgotten meanwhile: wait for it again)
      jobs.delete(key); jobs.set(key, job);
      const s0 = performance.now(); let fin = false;
      while (!(fin = step(job)) && performance.now() - t0 < ms);
      job.ms += performance.now() - s0;
      if (fin) { jobs.delete(key); logBake(job.ms); done++; }
    }
    const blockBytes = (BW + 2 * PAD) * (BH + 2 * PAD) * bakeScale * bakeScale * 4;
    keepBlocks = Math.max(Math.ceil(want.length * 2), Math.floor(BLOCK_BYTES / blockBytes));
    if (store.size > keepBlocks) for (const [k, p] of store) { store.delete(k); if (spare.length < 6) spare.push(p.canvas); if (store.size <= keepBlocks) break; }
    return todo.length - done;
  }
  /** Every ground cell picture the game can ask PixelTerrain for: [{ kind, pal, season, wet }] (the meadow's grass in all four seasons; a biome's
   *  own grass and dirt in none), each at all its variants. The warm-up jobs and the art pack's exporter both walk this list, so it must cover
   *  every PixelTerrain.cell call this file makes (cells(): the ground's looks, the curb's pale stones, tilled soil). */
  function cellSets() {
    const sets = [], add = (kind, pal, season = '', wet = false) => sets.push({ kind, pal, season, wet });
    for (const season of Seasons.LIST.map(x => x.id)) add('grass', GRASS, season);
    for (const [kind, pal] of [['dirt', DIRT], ['sand', SAND], ['clay', CLAY], ['stone', STONE], ['water', WATER], ['shallow', SHALLOW], ['cave', CAVE_FLOOR], ['cave', CAVE_WALL], ['stone', CURB]]) add(kind, pal);
    for (const [, [grass, dirt]] of Object.entries(GROUND)) { add('grass', grass); add('dirt', dirt); }
    for (const w of Object.values(WATER_OF)) { add('water', w.deep); add('shallow', w.shallow); }
    add('soil', SOIL, '', false); add('soil', SOIL, '', true);
    return sets;
  }
  /** Jobs that make every biome's ground cells (all their varieties) for this season, so new ground never has to (the loader runs them while you play). */
  function warmJobs(seasonId) {
    const sets = cellSets().filter(x => x.kind !== 'grass' || x.season === seasonId || x.season === '');
    return sets.map(({ kind, pal, season, wet }) => () => { for (let v = 0; v < 6; v++) PixelTerrain.cell(kind, pal, v, season, wet); });   // one small job per ground
  }

  /** The colour of a block's plain stand-in until it is baked: the average colour of the ground at its middle (made without its chunk). */
  const flatCache = new Map(), cellColour = new Map(); let flats = 0, last = null;             // (flats: how many stood in for blocks last frame: stats())
  function flatOf(map, bx, by) {
    const key = blockKey(bx, by) + '|' + season; let c = flatCache.get(key);
    if (c) return c;
    const px = (bx + 0.5) * BW, py = (by + 0.5) * BH, tx = Math.floor((px / TILE_HALF_W + py / TILE_HALF_H) / 2), ty = Math.floor((py / TILE_HALF_H - px / TILE_HALF_W) / 2);
    const T = map.terrain, type = map.peekTile(tx, ty) >= 0 ? map.peekTile(tx, ty) : T.tile(tx, ty);
    const b = type === TILE.GRASS || type === TILE.DIRT ? (map.peekTile(tx, ty) >= 0 ? map.biome(tx, ty) : T.biomeAt(tx, ty, type)) : '', p = GROUND[b];
    const l = type === TILE.GRASS ? (p ? look('grass', p[0], false, b) : look('grass', GRASS, true)) : type === TILE.DIRT ? (p ? look('dirt', p[1], false, b) : look('dirt', DIRT, false)) : lookOf(map, tx, ty, type);
    c = l ? averageOf(l) : GRASS[0];
    if (flatCache.size > 4000) flatCache.clear();
    flatCache.set(key, c); return c;
  }
  function averageOf(l) {                                                                  // a look's cell, averaged (once per look and season)
    const key = l.id + '|' + (l.seasonal ? season : ''); let c = cellColour.get(key);
    if (c) return c;
    const cell = PixelTerrain.cell(l.kind, l.pal, 0, l.seasonal ? season : ''), g = document.createElement('canvas').getContext('2d');
    g.canvas.width = cell.width; g.canvas.height = cell.height; g.drawImage(cell, 0, 0);
    const d = g.getImageData(0, 0, cell.width, cell.height).data; let r = 0, gg = 0, bb = 0, n = 0;
    for (let i = 0; i < d.length; i += 4) if (d[i + 3] > 128) { r += d[i]; gg += d[i + 1]; bb += d[i + 2]; n++; }
    c = n ? `rgb(${Math.round(r / n)},${Math.round(gg / n)},${Math.round(bb / n)})` : l.pal[0];
    cellColour.set(key, c); return c;
  }

  function draw(g, map, bounds, range, now, onBlock) {      // onBlock(entry, key, w, h): a backend that draws baked blocks itself (Pixi); else they are drawn here
    const anyFloors = Object.keys(map.floors).length > 0, ctx = g.ctx, farm = map.farm && Object.keys(map.farm).length ? map.farm : null;
    const t = now / 1000, { minX, maxX, minY, maxY } = bounds, rings = map.layers && map.layers.rings;
    const smooth = ctx.imageSmoothingEnabled; ctx.imageSmoothingEnabled = false;
    const blocked = map.kind === 'world', store = blocked ? blocksOf(map) : null, drawn = new Set(); flats = 0;
    surfSpent = 0;                                                                                // (a fresh budget for making waves this frame)
    if (blocked) {
      const t0 = performance.now(), mx = (minX + maxX) / 2, my = (minY + maxY) / 2, vx = last ? mx - last.x : 0, vy = last ? my - last.y : 0; last = { x: mx, y: my };
      const left = load(map, bounds, Infinity, bakeMs), k = Math.min(1, (maxX - minX) / 2 / (Math.hypot(vx, vy) * 30 || 1e9));   // the screen first; then, with time to spare,
      if (left === 0 && (vx || vy) && k > 0.05) load(map, { minX: minX + vx * 30 * k, maxX: maxX + vx * 30 * k, minY: minY + vy * 30 * k, maxY: maxY + vy * 30 * k }, Infinity, bakeMs - (performance.now() - t0));   // where it will be in half a second (at most half a screen on)
      for (const [bx, by] of blocksIn(bounds)) {
        const key = blockKey(bx, by), p = store.get(key);
        if (!p) { ctx.fillStyle = flatOf(map, bx, by); ctx.fillRect(bx * BW - PAD, by * BH - PAD, BW + 2 * PAD, BH + 2 * PAD); flats++; continue; }   // (not baked yet: plain ground of its colour)
        if (onBlock) onBlock(p, key, BW + 2 * PAD, BH + 2 * PAD); else ctx.drawImage(p.canvas, p.x0, p.y0, BW + 2 * PAD, BH + 2 * PAD);
        store.delete(key); store.set(key, p); drawn.add(key);                                  // (recently used)
      }
    }
    for (let ty = range.ty0; ty <= range.ty1; ty++) for (let tx = range.tx0; tx <= range.tx1; tx++) {
      const cx = (tx - ty) * TILE_HALF_W, cy = (tx + ty + 1) * TILE_HALF_H;
      if (cx < minX - TILE_HALF_W || cx > maxX + TILE_HALF_W || cy < minY - TILE_HALF_H || cy > maxY + TILE_HALF_H) continue;
      if (blocked && !map.loadedAround(tx, ty)) continue;                                  // (its land is not made yet: the plain ground shows)
      const type = map.tile(tx, ty), noise = hash2(tx, ty), variant = (noise * 3) | 0, baked = !blocked || inDrawn(drawn, cx, cy, bounds), live = !blocked;   // (the overworld's ground is only ever baked; rooms and caves paint theirs)
      if (type === TILE.WATER || type === TILE.SHALLOW) {                                  // water: baked with its shore; only the ripples move
        const here = lookOf(map, tx, ty, type);
        if (live) { stillGround(ctx, map, type, tx, ty); blend(ctx, map, tx, ty, here); }
        if (baked) {                                                                       // (no waves on plain ground)
          ripples(ctx, type === TILE.SHALLOW, tx, ty, cx, cy, t, map.kind === 'dungeon');
          if (map.kind !== 'dungeon') surf(ctx, map, tx, ty, cx, cy, here, t);                                        // waves washing up the shore
        }
      }
      else if (type >= INTERIOR_TILE_BASE) { diamondPath(ctx, cx, cy); InteriorSprites.tile(ctx, type, cx, cy, tx, ty); }   // a room's floor (or the dark outside it)
      else {
        if (live) { stillGround(ctx, map, type, tx, ty); blend(ctx, map, tx, ty, lookOf(map, tx, ty, type)); }
        if (farm && (type === TILE.GRASS || type === TILE.DIRT) && farm['f' + tx + ',' + ty]) {
          const p = GROUND[map.biome(tx, ty)];                                                  // tilled soil: live (it darkens when watered)
          cells(ctx, type === TILE.GRASS ? 'grass' : 'dirt', p ? p[type === TILE.GRASS ? 0 : 1] : (type === TILE.GRASS ? GRASS : DIRT), tx, ty, farm, type === TILE.GRASS && !p);
        }
        if (type === TILE.GRASS) {
          const effect = EFFECT[map.biome(tx, ty)];
          if (effect) {
            diamondPath(ctx, cx, cy);
            if (effect.tint) effect.tint(ctx, tx, ty, t);
            if (noise > effect.above) effect.detail(ctx, cx + (hash2(tx + 9, ty) - 0.5) * 30 * DETAIL, cy + (hash2(tx, ty + 9) - 0.5) * 12 * DETAIL, noise, tx, ty, t);
          }
        }
      }
      if (rings && rings.gateAt(tx, ty) >= 0) drawBarrier(ctx, cx, cy, t, tx, ty);          // a shut gateway's magical wall (the far sea's barrier is invisible)
      if (anyFloors && map.floors[tileKey(tx, ty)]) StructureSprites.drawFloor(ctx, cx, cy, map.floors[tileKey(tx, ty)], tx, ty);   // built floors sit on top of the ground
    }
    ctx.imageSmoothingEnabled = smooth;
  }

  /** Slightly oversized diamond so neighbouring tiles never show seams. */
  function diamondPath(ctx, cx, cy) {
    ctx.beginPath();
    ctx.moveTo(cx, cy - TILE_HALF_H - 0.5); ctx.lineTo(cx + TILE_HALF_W + 0.5, cy);
    ctx.lineTo(cx, cy + TILE_HALF_H + 0.5); ctx.lineTo(cx - TILE_HALF_W - 0.5, cy); ctx.closePath();
  }

  /** The ring barrier: a shimmering violet wall of light. */
  function drawBarrier(ctx, cx, cy, t, tx, ty) {
    const pulse = 0.5 + 0.5 * Math.sin(t * 2.4 + tx * 0.7 + ty * 0.9);
    diamondPath(ctx, cx, cy); ctx.fillStyle = `rgba(130,80,230,${(0.35 + 0.25 * pulse).toFixed(2)})`; ctx.fill();
    const h = 30 + 10 * pulse, grad = ctx.createLinearGradient(0, cy - h, 0, cy);
    grad.addColorStop(0, 'rgba(190,150,255,0)'); grad.addColorStop(1, `rgba(170,120,255,${(0.45 + 0.3 * pulse).toFixed(2)})`);
    ctx.fillStyle = grad; ctx.fillRect(cx - TILE_HALF_W * 0.55, cy - h, TILE_HALF_W * 1.1, h);
    ctx.fillStyle = `rgba(255,255,255,${(0.25 + 0.4 * pulse).toFixed(2)})`; ctx.fillRect(cx - 1, cy - h * (0.4 + 0.5 * pulse), 2, 5);
  }





  /* ---- the SURF: on water beside land, waves wash up over the wet ground and draw back, a foam line at their edge (stepped, the retro way) ---- */
  const SURF_STEPS = 7, SURF_REACH = 0.55, SURF_WATER = 'rgba(118,186,203,.86)', SURF_FOAM = '#f4fbfd';
  const surfShape = new WeakMap(), surfArt = new LruCache(6000);
  /** Where land meets this water tile: { edges, corners, variant } (all the land around it together), or 0. Remembered per map. */
  function shoreOf(map, tx, ty, here) {
    let m = surfShape.get(map); if (!m) { m = new LruCache(60000); surfShape.set(map, m); }
    const key = tileKey(tx, ty); let s = m.get(key);
    if (s !== undefined) return s;
    const list = AutoTile.spills(here, tx, ty, (x, y) => lookOf(map, x, y));
    let edges = 0, corners = 0;
    for (const sp of list || []) if (!watery(sp.look)) { edges |= sp.edges; corners |= sp.corners; }
    s = edges || corners ? { edges, corners, variant: AutoTile.variantOf(tx, ty) } : 0;
    m.set(key, s); return s;
  }
  /** A checkerboard of foam pixels, made once: the dither of foam just behind a wave's edge. */
  let dither = null;
  function foamDither() {
    if (dither) return dither;
    const TW = AutoTile.TW, TH = AutoTile.TH, px = new Uint32Array(TW * TH), [r, g, b] = [0xf4, 0xfb, 0xfd];   // (SURF_FOAM)
    for (let y = 0; y < TH; y++) for (let x = (y & 1); x < TW; x += 2) px[y * TW + x] = (0xff << 24 | b << 16 | g << 8 | r) >>> 0;
    return (dither = AutoTile.pixelCanvas(px));
  }
  let foamScratch = null;
  const surfKey = (s, k) => s.edges * 16 + s.corners + 256 * s.variant + 1024 * k;
  /** One frame of the surf for a shore: water from the fringe's edge in to depth step k (0 = drawn right back), with its foam line. */
  function surfFrame(s, k) {
    const key = surfKey(s, k);
    let c = surfArt.get(key);
    if (c) return c;
    const full = AutoTile.mask(s.edges, s.corners, s.variant, 1), reach = AutoTile.mask(s.edges, s.corners, s.variant, 1 - SURF_REACH * k / (SURF_STEPS - 1));
    c = document.createElement('canvas'); c.width = AutoTile.TW; c.height = AutoTile.TH;
    const g = c.getContext('2d');
    g.fillStyle = SURF_WATER; g.fillRect(0, 0, c.width, c.height);
    g.globalCompositeOperation = 'destination-in'; g.drawImage(full.fill, 0, 0);       // the water over the fringe ...
    g.globalCompositeOperation = 'destination-out'; g.drawImage(reach.fill, 0, 0);     // ... up to where this wave reaches
    g.globalCompositeOperation = 'source-over';
    const depth = 1 - SURF_REACH * k / (SURF_STEPS - 1), wake = AutoTile.mask(s.edges, s.corners, s.variant, Math.min(1, depth + 0.16));
    if (!foamScratch) { foamScratch = document.createElement('canvas'); foamScratch.width = c.width; foamScratch.height = c.height; }
    const foam = foamScratch, f = foam.getContext('2d');
    f.globalCompositeOperation = 'source-over'; f.clearRect(0, 0, c.width, c.height);
    f.drawImage(foamDither(), 0, 0);                                                   // a dither of foam just behind the wave's edge ...
    f.globalCompositeOperation = 'destination-in'; f.drawImage(wake.fill, 0, 0);
    f.globalCompositeOperation = 'destination-out'; f.drawImage(reach.fill, 0, 0);
    f.globalCompositeOperation = 'source-over'; g.drawImage(foam, 0, 0);
    f.clearRect(0, 0, c.width, c.height); f.fillStyle = SURF_FOAM; f.fillRect(0, 0, c.width, c.height);   // ... and a solid line of it at the edge
    f.globalCompositeOperation = 'destination-in'; f.drawImage(reach.rim, 0, 0);
    g.drawImage(foam, 0, 0);
    surfArt.set(key, c); return c;
  }

  /* A new stretch of coast must not stall a frame making its waves: each frame may spend SURF_BUILD_MS making them; a wave not made yet shows
   * its shore's nearest made step (or nothing for a moment), and the shore is queued so the browser makes all its steps when it is idle. */
  const SURF_BUILD_MS = 2, surfQueue = new Map();
  let surfSpent = 0, surfIdle = false;
  const idleCall = typeof requestIdleCallback === 'function' ? cb => requestIdleCallback(cb, { timeout: 500 }) : cb => setTimeout(() => cb({ timeRemaining: () => 8 }), 50);
  function queueShore(s) {
    const id = s.edges * 16 + s.corners + 256 * s.variant;
    if (!surfQueue.has(id)) surfQueue.set(id, s);
    if (!surfIdle) { surfIdle = true; idleCall(buildQueued); }
  }
  function buildQueued(deadline) {
    for (const [id, s] of surfQueue) {
      for (let k = 0; k < SURF_STEPS; k++) { if (deadline.timeRemaining() < 3 && !deadline.didTimeout) { idleCall(buildQueued); return; } surfFrame(s, k); }
      surfQueue.delete(id);
      if (deadline.didTimeout) break;                                                   // (a busy browser: one shore per call)
    }
    if (surfQueue.size) idleCall(buildQueued); else surfIdle = false;
  }
  /** The frame to draw for step k, within this frame's budget: the step itself, or the nearest one already made, or null. */
  function surfArtFor(s, k) {
    const have = surfArt.get(surfKey(s, k));
    if (have) return have;
    if (surfSpent < SURF_BUILD_MS) { const t0 = performance.now(); const c = surfFrame(s, k); surfSpent += performance.now() - t0; queueShore(s); return c; }
    queueShore(s);
    for (let d = 1; d < SURF_STEPS; d++) for (const j of [k - d, k + d]) { if (j < 0 || j >= SURF_STEPS) continue; const c = surfArt.get(surfKey(s, j)); if (c) return c; }
    return null;
  }
  /** The waves on one shore tile at time t: each wave washes in and draws back; neighbouring tiles lag a little, so the waves run along the coast. */
  function surf(ctx, map, tx, ty, cx, cy, here, t) {
    const s = shoreOf(map, tx, ty, here);
    if (!s) return;
    const w = (Math.sin(t * 1.1 - (tx + ty) * 0.35 + Math.sin(tx * 0.37 - ty * 0.21) * 0.8) + 1) / 2, k = Math.round(Math.pow(w, 1.6) * (SURF_STEPS - 1));
    const art = surfArtFor(s, k);
    if (art) ctx.drawImage(art, cx - TILE_HALF_W, cy - TILE_HALF_H, 2 * TILE_HALF_W, 2 * TILE_HALF_H);
  }

  /** The water's ripples: two short bright strokes that drift to and fro (live, over the baked water and its shore). */
  function ripples(ctx, shallow, tx, ty, cx, cy, t, dim) {
    const drift = Math.sin(t * (shallow ? 1.8 : 1.4) + tx * 0.8 + ty * 0.6) * (shallow ? 5 : 4) * DETAIL;
    ctx.strokeStyle = dim ? 'rgba(170,200,220,.22)' : shallow ? 'rgba(240,250,255,.5)' : 'rgba(190,225,240,.35)'; ctx.lineWidth = shallow ? 1.2 : 1.5; ctx.beginPath();
    ctx.moveTo(cx - 12 * DETAIL + drift, cy - 2 * DETAIL); ctx.lineTo(cx - 3 * DETAIL + drift, cy - 2 * DETAIL);
    ctx.moveTo(cx + 3 * DETAIL - drift, cy + 4 * DETAIL); ctx.lineTo(cx + 12 * DETAIL - drift, cy + 4 * DETAIL); ctx.stroke();
  }

  /** Throw away every baked block of a map (its ground changed: the village's buildings moved). */
  function reset(map) { const st = blockStore.get(map); if (st) { for (const p of st.values()) if (p.canvas && spare.length < 6) spare.push(p.canvas); st.clear(); } for (const [k, j] of jobs) if (j.map === map) jobs.delete(k); depthOf.delete(map); }
  return { REACH, reset, draw, setDate, setScale, setBudget, load, warmJobs, cellSets, lookOf, stats: map => { let px = 0; const st = blocksOf(map); for (const p of st.values()) px += p.canvas.width * p.canvas.height; return { blocks: st.size, megabytes: Math.round(px * 4 / 1e6), bakeMs: bakeLog.slice(), baked, flats, jobs: jobs.size }; } };
})();
