'use strict';
/* CLIENT - the Map, made for young players: soft, bright land drawn from the terrain function (no chunks are generated for it), with big picture
 * badges for every place (the village, Meadowbrook, the Apple Kingdom, your home, the shops, stables, treasure, quests), little trees, your ponies
 * and you. World north is up-right, as in the game (the map uses the same isometric turn).
 *   ZOOM LEVELS (MAP_ZOOMS): 32, 65, 90, 260 and 640 tiles across. Pinch with two fingers (or roll the mouse wheel, or press 🔍+ / 🔍-) to step
 *   from one to the next. The three closest show trees, buildings with their pictures and your ponies; the others the lands (biomes) and their names,
 *   a locked land dimmed with a 🔒.
 * TAP a place's picture to be guided there: it glows, gets an arrow on the map's edge when it is off it, and a line on the game screen
 * (waypointOverlay.js), and a far one a ROUTE along the roads, like a GPS (the same path on the map and the game screen); tap it again (or Stop on the card beside the map) to let it go. Quests always glow and are always guided.
 * Speed: the land is painted into a small image, one pixel a tile, straight into its pixels (ImageData), a few rows a frame in the background, and
 * drawn scaled up and smoothed (soft edges for free). Trees are found while painting and kept in a list, so drawing them costs nothing to find. */
const TOWN = Waypoints.TOWN;          // the village square: the map always points the way back
const AREA_MAP_RADIUS = 32, AREA_MAP_LAYER_RADIUS = 84, AREA_MAP_PX = 1;      // (the land image: one pixel a tile)
const MAP_LOGICAL = 300;                                                       // the map is laid out in this many units across (the canvas has more pixels: sharp on any screen)
const MAP_K1_NEAR = 1.0, MAP_K1_FAR = 1.3;
const FAR_MAP_SPAN = 640, FAR_MAP_STEP = 4;
const MAP_ZOOMS = [32, 65, 90, 260, 640], MAP_ZOOM_NEAR_MAX = 100;               // tiles across at each zoom level (up to MAP_ZOOM_NEAR_MAX: drawn tile by tile)
const MAP_FONT = "'Nunito','Trebuchet MS','Segoe UI',sans-serif";
const AREA_COLORS = { [TILE.GRASS]: '#7ccd5f', [TILE.DIRT]: '#c7a271', [TILE.STONE]: '#c9c4b8', [TILE.WATER]: '#4aa8e0', [TILE.SAND]: '#f1dc9c', [TILE.CLAY]: '#d68f62', [TILE.SHALLOW]: '#8fdaf2' };
/** Map colours by biome: the biome table's, a little brighter and softer. */
const BIOME_MAP_COLORS = Object.fromEntries(Biomes.all().map(b => [b.id, MapUI_soft(b.mapColor)]));
function MapUI_soft(hex) { const n = parseInt(String(hex).slice(1), 16), m = c => Math.round(c + (255 - c) * 0.16); return '#' + [n >> 16 & 255, n >> 8 & 255, n & 255].map(m).map(c => c.toString(16).padStart(2, '0')).join(''); }
/** A colour as a little-endian RGBA word for ImageData. */
const MAP_RGBA = {};
function MapUI_rgba(hex) { let v = MAP_RGBA[hex]; if (v === undefined) { const n = parseInt(hex.slice(1), 16); v = MAP_RGBA[hex] = (255 << 24 | (n & 255) << 16 | (n >> 8 & 255) << 8 | n >> 16) >>> 0; } return v; }
/** A picture for a biome (the place card under the map). */
const BIOME_ICONS = { normal: '\u{1F337}', forest: '\u{1F332}', jungle: '\u{1F334}', apple: '\u{1F34E}', ice: '\u2744\uFE0F', fire: '\u{1F30B}', crystal: '\u{1F48E}', rainbow: '\u{1F308}', candy: '\u{1F36C}', magic: '\u2728', beach: '\u{1F3D6}\uFE0F', clay: '\u{1F3FA}', mushroom: '\u{1F344}', giant_forest: '\u{1F333}', water: '\u{1F30A}' };
/** Pictures for the buildings players and towns put up (only these get one: walls and stockpiles would crowd the map). */
const BUILT_ICONS = { pony_cottage: '\u{1F3E1}', family_house: '\u{1F3E1}', sawmill: '\u{1FAB5}', bakery: '\u{1F950}', cider_mill: '\u{1F9C3}', workshop: '\u{1F528}', crafting_table: '\u{1F6E0}\uFE0F' };

class MapUI {
  /** A little compass: a disc with N, and a tick pointing the way north really goes on screen (world -y = up and to the right). */
  static compass(ctx, cx, cy, K1, K2, k = 1) {
    const dx = K1, dy = -K2, len = Math.hypot(dx, dy), ux = dx / len, uy = dy / len;
    ctx.save(); ctx.translate(cx, cy); ctx.scale(k, k);
    ctx.fillStyle = 'rgba(255,255,255,.92)'; ctx.strokeStyle = 'rgba(90,60,30,.6)'; ctx.lineWidth = 2; ctx.beginPath(); ctx.arc(0, 0, 13, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
    ctx.fillStyle = '#ff5a4a'; ctx.beginPath(); ctx.moveTo(ux * 16, uy * 16); ctx.lineTo(ux * 7 - uy * 4.5, uy * 7 + ux * 4.5); ctx.lineTo(ux * 7 + uy * 4.5, uy * 7 - ux * 4.5); ctx.closePath(); ctx.fill();
    ctx.fillStyle = '#5a3a1a'; ctx.font = `900 12px ${MAP_FONT}`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText('N', -ux * 2, -uy * 2 + 0.5); ctx.restore();
  }
  /** The kingdom marker of old (a crown on a shield): kept for anything that still draws it. */
  static crown(ctx, x, y, k, label) { MapUI.badge(ctx, x, y, '\u{1F34E}', '#e5483a', 11 * k); if (label) MapUI.pill(ctx, x, y + 16 * k, label, '#e5483a'); }

  /** A round picture badge: a white disc with a coloured ring and a soft shadow, the picture in the middle. `glow`: it pulses (a waypoint that is on). */
  static badge(ctx, x, y, icon, color, r = 11, glow = false, now = 0) {
    ctx.save();
    if (glow) MapUI.badgeGlow(ctx, x, y, color, r, now);
    ctx.fillStyle = 'rgba(0,0,0,.22)'; ctx.beginPath(); ctx.ellipse(x, y + r * 0.9, r * 0.9, r * 0.35, 0, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#fff'; ctx.strokeStyle = color; ctx.lineWidth = Math.max(2, r * 0.22); ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
    ctx.font = `${Math.round(r * 1.15)}px ${MAP_FONT}`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillStyle = '#333'; ctx.fillText(icon, x, y + r * 0.08);
    ctx.restore();
  }
  /** The pulse behind a lit badge. */
  static badgeGlow(ctx, x, y, color, r, now) { const p = 0.5 + 0.5 * Math.sin(now / 260); ctx.fillStyle = color; ctx.globalAlpha = 0.25 + 0.25 * p; ctx.beginPath(); ctx.arc(x, y, r + 5 + 3 * p, 0, Math.PI * 2); ctx.fill(); ctx.globalAlpha = 1; }
  /** A rounded name tag, centred at (x, y). Returns its box. */
  static pill(ctx, x, y, text, color = '#3a6ea5', size = 11) {
    ctx.save(); ctx.font = `800 ${size}px ${MAP_FONT}`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    const w = ctx.measureText(text).width + size * 1.1, h = size + 7, x0 = x - w / 2, y0 = y - h / 2;
    ctx.fillStyle = 'rgba(255,255,255,.95)'; ctx.strokeStyle = color; ctx.lineWidth = 2; MapUI.round(ctx, x0, y0, w, h, h / 2); ctx.fill(); ctx.stroke();
    ctx.fillStyle = '#3b2a1a'; ctx.fillText(text, x, y + 0.5); ctx.restore();
    return { x0, y0, x1: x0 + w, y1: y0 + h };
  }
  static round(ctx, x, y, w, h, r) { ctx.beginPath(); ctx.moveTo(x + r, y); ctx.arcTo(x + w, y, x + w, y + h, r); ctx.arcTo(x + w, y + h, x, y + h, r); ctx.arcTo(x, y + h, x, y, r); ctx.arcTo(x, y, x + w, y, r); ctx.closePath(); }
  /** Something off the map: an arrow on the map's edge pointing at it, with its picture (and, given one, a name). */
  static edgeArrow(ctx, mid, x, y, color, label, icon) {
    const a = Math.atan2(y - mid, x - mid), r = mid - 14, ax = mid + Math.cos(a) * r, ay = mid + Math.sin(a) * r;
    ctx.save(); ctx.translate(ax, ay); ctx.rotate(a); ctx.fillStyle = color; ctx.strokeStyle = '#fff'; ctx.lineWidth = 2; ctx.lineJoin = 'round';
    ctx.beginPath(); ctx.moveTo(11, 0); ctx.lineTo(-5, -9); ctx.lineTo(-1, 0); ctx.lineTo(-5, 9); ctx.closePath(); ctx.fill(); ctx.stroke(); ctx.restore();
    if (icon) MapUI.badge(ctx, ax - Math.cos(a) * 20, ay - Math.sin(a) * 20, icon, color, 10);
    else if (label) MapUI.pill(ctx, ax - Math.cos(a) * 24, ay - Math.sin(a) * 18, label, color, 10);
  }

  constructor({ panel, body, closeButton, game, onTreasure, prefs }) {
    this.prefs = prefs; this.panel = panel; this.body = body; this.game = game; this.onTreasure = onTreasure; this.layer = null; this.farLayer = null; this.sinceDraw = 1e9; this.canvas = null; this.level = 1; this.zoom = 'near';
    this.pan = { x: 0, y: 0 }; this.drag = null; this.frame = 0;                 // dragging the map moves the view away from you (📍 brings it back)
    closeButton.addEventListener('click', () => this.close());
  }
  get isOpen() { return !this.panel.hidden; }
  open() {
    this.panel.hidden = false;
    this.body.innerHTML = `<div class="mapcontent kidmap"><div class="mapwrap"><canvas id="areaMap" width="${MAP_LOGICAL * 2}" height="${MAP_LOGICAL * 2}"></canvas>` +
      '<div class="mapbtns"><button id="zoomNear" title="Look closer">\u{1F50D}<b>+</b></button><span class="zoomDots" id="zoomDots"></span><button id="zoomFar" title="Look far away">\u{1F50D}<b>\u2212</b></button><button id="mapCentre" title="Back to me">\u{1F4CD}</button></div></div>' +
      '<div class="mapside"><div class="mapplace" id="areaInfo"></div>' +
      '<div class="mapway" id="mapWay"></div>' +
      '<div class="mapnav"><button id="areaTreasure">\u{1F5FA}\uFE0F Treasure maps</button></div></div></div>';
    this.canvas = this.body.querySelector('#areaMap');
    const t = this.body.querySelector('#areaTreasure'); if (t) t.addEventListener('click', () => this.onTreasure());
    const near = this.body.querySelector('#zoomNear'), far = this.body.querySelector('#zoomFar');
    if (near) near.addEventListener('click', () => this.zoomBy(-1)); if (far) far.addEventListener('click', () => this.zoomBy(1));
    this._renderWay();
    const centre = this.body.querySelector('#mapCentre'); if (centre) centre.addEventListener('click', () => { this.pan = { x: 0, y: 0 }; this.draw(); });
    this.pan = { x: 0, y: 0 }; this._bindDrag(this.canvas);
    this.setZoom(this.level);
  }
  close() { this.panel.hidden = true; this.canvas = null; this.drag = null; }

  /** The card beside the map: where you are being guided (with Stop), or how to pick a place. */
  _renderWay() {
    const box = this.body.querySelector('#mapWay'); if (!box) return;
    const T = this.prefs && this.prefs.target, E = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
    const html = T ? `<div class="maphead">Going to</div><div class="mgo" style="--c:${E(T.color)}"><span class="mgoi">${E(T.icon)}</span><b>${E(T.label)}</b></div><button class="mgostop" id="mapStop">\u2716 Stop</button>`
      : '<div class="maphead">Where to?</div><div class="mgohint"><span>\u{1F446}</span>Tap a place on the map to get a guide there</div>';
    if (html === this.wayHtml) return;
    this.wayHtml = html; box.innerHTML = html;
    const stop = box.querySelector('#mapStop'); if (stop) stop.addEventListener('click', () => { this.prefs.setTarget(null); this._renderWay(); this.draw(); });
  }
  /** A tap on the map (not a drag): pick the place whose picture is under it, or let it go if it is the one picked. */
  _tap(e) {
    if (!this.prefs || !this.canvas || !this.hits) return;
    const rect = this.canvas.getBoundingClientRect(), k = MAP_LOGICAL / (rect.width || 1), x = (e.clientX - rect.left) * k, y = (e.clientY - rect.top) * k;
    let best = null;
    for (const h of this.hits) { const d = Math.hypot(h.x - x, h.y - y); if (d <= h.r + 8 && (!best || d < best.d)) best = { d, p: h.p }; }
    if (!best) return;
    this.prefs.setTarget(this.prefs.isTarget(best.p.id) ? null : best.p);
    this._renderWay(); this.draw();
  }

  /** Tiles a map unit is, and the isometric squash, for the zoom. */
  _scale() { const span = MAP_ZOOMS[this.level] || 65, far = span > MAP_ZOOM_NEAR_MAX, px = MAP_LOGICAL / span, K1 = far ? MAP_K1_FAR : MAP_K1_NEAR; return { px, K1, K2: K1 / 2 }; }
  /** Drag (mouse or finger) to look around the map. The map is isometric, so a drag on screen is turned back into a step in the world. */
  _bindDrag(canvas) {
    if (!canvas || !canvas.addEventListener) return;
    canvas.style.touchAction = 'none'; canvas.style.cursor = 'grab';
    const fingers = new Map(), spread = () => { const [a, b] = [...fingers.values()]; return Math.hypot(a.x - b.x, a.y - b.y) || 1; };
    canvas.addEventListener('pointerdown', e => {
      e.preventDefault(); fingers.set(e.pointerId, { x: e.clientX, y: e.clientY }); try { canvas.setPointerCapture(e.pointerId); } catch (x) { /* (not a live pointer) */ }
      if (fingers.size >= 2) { this.drag = null; this.pinch = { d: spread() }; return; }                       // two fingers: pinch to zoom (no drag, no tap)
      this.drag = { id: e.pointerId, x: e.clientX, y: e.clientY, pan: Object.assign({}, this.pan), moved: 0 }; canvas.style.cursor = 'grabbing';
    });
    canvas.addEventListener('wheel', e => {                                                                     // the mouse wheel steps the zoom too
      e.preventDefault(); this.wheel = (this.wheel || 0) + e.deltaY;
      if (Math.abs(this.wheel) >= 60) { this.zoomBy(this.wheel > 0 ? 1 : -1); this.wheel = 0; }
    }, { passive: false });
    canvas.addEventListener('pointermove', e => {
      if (fingers.has(e.pointerId)) fingers.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (this.pinch && fingers.size >= 2) {                                                                    // fingers apart: closer, together: further (a level at a time)
        const d = spread(), r = d / this.pinch.d;
        if (r > 1.3 && this.zoomBy(-1)) this.pinch.d = d; else if (r < 1 / 1.3 && this.zoomBy(1)) this.pinch.d = d;
        return;
      }
      const d = this.drag; if (!d || d.id !== e.pointerId || !this.canvas) return;
      d.moved = Math.max(d.moved, Math.hypot(e.clientX - d.x, e.clientY - d.y));
      if (d.moved < 8) return;                                                                 // (a finger that wobbles a little is still a tap)
      const rect = canvas.getBoundingClientRect(), k = MAP_LOGICAL / (rect.width || 1), { px, K1, K2 } = this._scale();
      const a = (e.clientX - d.x) * k / (px * K1), b = (e.clientY - d.y) * k / (px * K2);   // screen = ((dx - dy) K1, (dx + dy) K2) * px, so...
      this.pan = { x: d.pan.x - (a + b) / 2, y: d.pan.y - (b - a) / 2 };
      if (!this.frame) this.frame = requestAnimationFrame(() => { this.frame = 0; this.draw(); });
    });
    const end = (e, tap) => { const d = this.drag; if (d && d.id === e.pointerId) { this.drag = null; canvas.style.cursor = 'grab'; if (tap && d.moved < 8) this._tap(e); else this.draw(); } };
    const lift = (e, tap) => { fingers.delete(e.pointerId); if (this.pinch) { if (!fingers.size) this.pinch = null; this.drag = null; return; } end(e, tap); };
    canvas.addEventListener('pointerup', e => lift(e, true)); canvas.addEventListener('pointercancel', e => lift(e, false));
  }
  /** Move the view by this many screen pixels (a stick instead of a drag: right looks further right on the map). */
  panView(dx, dy) {
    const canvas = this.canvas; if (!canvas || !this.isOpen) return;
    const rect = canvas.getBoundingClientRect(), k = MAP_LOGICAL / (rect.width || 1), { px, K1, K2 } = this._scale();
    const a = dx * k / (px * K1), b = dy * k / (px * K2);
    this.pan = { x: this.pan.x + (a + b) / 2, y: this.pan.y + (b - a) / 2 };
    if (!this.frame) this.frame = requestAnimationFrame(() => { this.frame = 0; this.draw(); });
  }
  /** Go to a zoom level (0: closest .. MAP_ZOOMS.length - 1: the whole world; 'near' and 'far' still mean the two of old). */
  setZoom(level) {
    if (level === 'near') level = 1; else if (level === 'far') level = MAP_ZOOMS.length - 1;
    this.level = Math.max(0, Math.min(MAP_ZOOMS.length - 1, level | 0)); this.zoom = MAP_ZOOMS[this.level] > MAP_ZOOM_NEAR_MAX ? 'far' : 'near'; this.sinceDraw = 1e9;
    const near = this.body.querySelector('#zoomNear'), far = this.body.querySelector('#zoomFar');
    if (near) near.disabled = this.level === 0; if (far) far.disabled = this.level === MAP_ZOOMS.length - 1;
    const dots = this.body.querySelector('#zoomDots'); if (dots) dots.innerHTML = MAP_ZOOMS.map((_, i) => `<i class="${i === this.level ? 'on' : ''}"></i>`).join('');
    this.draw();
  }
  /** One zoom level closer (-1) or further (+1); false when there is none. */
  zoomBy(step) { const to = this.level + step; if (to < 0 || to >= MAP_ZOOMS.length) return false; this.setZoom(to); return true; }
  tick(frameMs) { if (!this.isOpen) return; if (this.zoom === 'far') this.advanceFar(this.farLayer ? 6 : 10); else if (this.job) { this.advance(6); if (!this.job) this.sinceDraw = 1e9; } if ((this.sinceDraw += frameMs) > 120) { this.sinceDraw = 0; this.draw(); } }

  /** Terrain colour of a tile, tinted by biome. */
  _color(T, tx, ty, tile = T.tile(tx, ty)) {
    if (tile === TILE.GRASS || tile === TILE.DIRT) return BIOME_MAP_COLORS[T.biomeAt(tx, ty, tile)] || AREA_COLORS[tile];
    return AREA_COLORS[tile] || '#7ccd5f';
  }

  /** The land image (117 x 117 tiles) around a centre. The view only needs `need` tiles of it from its middle (the mini map about 32, the big map about 49),
   *  so it is NOT re-made until the view is within a dozen tiles of its edge, and then it is made in the BACKGROUND, a few rows a frame (advance()),
   *  centred a little ahead of you; the old image keeps being shown until the new one is whole. (Re-made at once when asked to by the big map with
   *  nothing to show, or at the very start.) */
  _terrain(cx, cy, need = AREA_MAP_LAYER_RADIUS - 8, wait = false) {
    const L = AREA_MAP_LAYER_RADIUS, cur = this.layer;
    const slack = c => (c ? L - need - Math.max(Math.abs(c.cx - cx), Math.abs(c.cy - cy)) : -Infinity);          // tiles to spare before a corner of the view leaves the image
    if (!cur) { this._startLayer(cx, cy); this.advance(Infinity); return this.layer; }                           // (the first one: there is nothing to show until it is made)
    if (slack(cur) < 12 && !this.job) { const v = this.game.local || {}; this._startLayer(cx + (v.vx || 0) * 0.6, cy + (v.vy || 0) * 0.6); }
    if (wait && slack(cur) < 0) this.advance(Infinity);                                                          // (the big map must not open on an empty picture)
    return this.layer;
  }
  _startLayer(cx, cy) {
    const R = AREA_MAP_LAYER_RADIUS, size = 2 * R + 1, canvas = this.spareLayer || document.createElement('canvas');
    this.spareLayer = null;
    if (canvas.width !== size) canvas.width = canvas.height = size;
    const ctx = canvas.getContext('2d'), img = ctx.createImageData(size, size);
    this.job = { canvas, ctx, img, px: new Uint32Array(img.data.buffer), trees: [], fx: Math.floor(cx), fy: Math.floor(cy), dy: -R };
  }
  /** Paint rows of the next land image for up to `ms` milliseconds (called every frame by the mini map); the finished image replaces the old one. */
  advance(ms = 3) {
    const j = this.job; if (!j) return;
    const R = AREA_MAP_LAYER_RADIUS, size = 2 * R + 1, T = this.game.worldMap.terrain, t0 = performance.now();
    while (j.dy <= R) {
      const ty = j.fy + j.dy, row = (j.dy + R) * size;
      for (let dx = -R; dx <= R; dx++) {
        const tx = j.fx + dx, tile = T.tile(tx, ty);
        j.px[row + dx + R] = MapUI_rgba(this._color(T, tx, ty, tile));
        if (tile === TILE.GRASS && T.hasTree(tx, ty, tile)) j.trees.push(tx, ty);
      }
      j.dy++;
      if (j.dy <= R && performance.now() - t0 >= ms) return;
    }
    j.ctx.putImageData(j.img, 0, 0);
    if (this.layer) this.spareLayer = this.layer.canvas;                                                         // (the old canvas is painted over next time: no new one each time)
    this.layer = { canvas: j.canvas, cx: j.fx + 0.5, cy: j.fy + 0.5, px: AREA_MAP_PX, trees: j.trees }; this.job = null;
  }

  /** The far-away land: ONE picture of the whole world (the lands' bounds), every 4th tile one pixel, made once and kept. It is made in the background
   *  a few rows a frame (advanceFar; the mini map starts it long before the Map is opened), a quick coarse one (every 20th tile) first. Each pixel's
   *  land is kept with its colour, so when a gate opens the picture is only re-tinted (a locked land is dimmed, the edges between lands drawn lightly). */
  _farBounds() {
    if (this.farBox) return this.farBox;
    const nodes = this.game.worldMap.layers.rings.layout(), m = 24;
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    for (const n of nodes) { x0 = Math.min(x0, n.x - n.r - m); y0 = Math.min(y0, n.y - n.r - m); x1 = Math.max(x1, n.x + n.r + m); y1 = Math.max(y1, n.y + n.r + m); }
    const q = FAR_MAP_STEP * 5;                                                                    // (whole steps of the coarse picture, so both line up)
    return (this.farBox = { x0: Math.floor(x0 / q) * q, y0: Math.floor(y0 / q) * q, x1: Math.ceil(x1 / q) * q, y1: Math.ceil(y1 / q) * q });
  }
  _farTerrain() {
    const locks = this.game.worldMap.layers.rings.unlockedList().join(), cur = this.farLayer;
    if (!cur && !this.farJob) this.farJob = this._farStart(FAR_MAP_STEP * 5);
    if (cur && cur.locks !== locks) this._farTint(cur, locks);
    return this.farLayer;
  }
  _farStart(step) {
    const B = this._farBounds(), nx = (B.x1 - B.x0) / step, ny = (B.y1 - B.y0) / step, canvas = document.createElement('canvas'); canvas.width = nx; canvas.height = ny;
    return { canvas, ctx: canvas.getContext('2d'), base: new Uint32Array(nx * ny), zone: new Uint8Array(nx * ny), nx, ny, step, j: 0, x0: B.x0, y0: B.y0 };
  }
  /** Paint rows of the far picture for up to `ms` milliseconds (every frame while the Map is open far away; a little every frame before that). */
  advanceFar(ms = 4) {
    const J = this.farJob; if (!J) return;
    const T = this.game.worldMap.terrain, rings = this.game.worldMap.layers.rings, n = J.nx, S = J.step, t0 = performance.now();
    const more = rings.sparsely(() => {                                                              // (one tile in every few: the zones classify just that tile, not its whole chunk)
      while (J.j < J.ny) {
        const y = J.y0 + J.j * S, row = J.j * n;
        for (let i = 0; i < n; i++) { const x = J.x0 + i * S; J.zone[row + i] = rings.at(x, y).index; J.base[row + i] = MapUI_rgba(this._color(T, x, y)); }
        J.j++;
        if (J.j < J.ny && performance.now() - t0 >= ms) return true;
      }
      return false;
    });
    if (more) return;
    const layer = { canvas: J.canvas, ctx: J.ctx, base: J.base, zone: J.zone, nx: J.nx, ny: J.ny, x0: J.x0, y0: J.y0, step: S, locks: null };
    this._farTint(layer, this.game.worldMap.layers.rings.unlockedList().join());
    this.farLayer = layer; this.farJob = S > FAR_MAP_STEP ? this._farStart(FAR_MAP_STEP) : null;   // (a coarse one done: now the sharp one)
    if (this.zoom === 'far') this.sinceDraw = 1e9;
  }
  /** Colour the far picture for which lands are open (no terrain is looked at: each pixel keeps its colour and its land). */
  _farTint(L, locks) {
    const rings = this.game.worldMap.layers.rings, n = L.nx, img = L.ctx.createImageData(n, L.ny), px = new Uint32Array(img.data.buffer), open = [];
    const dim = c => (((c & 0xff) * 0.62 + 28) | 0) | ((((c >> 8) & 0xff) * 0.62 + 16) | 0) << 8 | ((((c >> 16) & 0xff) * 0.62 + 46) | 0) << 16 | 0xff000000;
    for (let k = 0; k < 256; k++) open[k] = rings.isUnlocked(k);
    for (let j = 0; j < L.ny; j++) for (let i = 0; i < n; i++) {
      const k = j * n + i, z = L.zone[k];
      px[k] = (i && L.zone[k - 1] !== z) || (j && L.zone[k - n] !== z) ? 0xfff4f4f4 : open[z] ? L.base[k] : dim(L.base[k]) >>> 0;     // (a soft line where two lands meet)
    }
    L.ctx.putImageData(img, 0, 0); L.locks = locks;
  }
  /** A little of the far picture each frame while nothing else is being painted, so it is ready when the Map is first opened. */
  warmFar(ms = 1) { if (this.job) return; if (!this.farLayer && !this.farJob) this._farTerrain(); this.advanceFar(ms); }

  /** Every place the map shows, as waypoints (shared/waypoints.js), plus the village's own buildings and what players have built (near view only). */
  _places(g, far) {
    const out = Waypoints.collect(g).map(w => Object.assign({ icon: w.glyph }, w));
    if (far) return out;
    for (const s of (typeof BuildingSites !== 'undefined' ? BuildingSites.list : [])) out.push({ id: 'site:' + s.id, group: '', x: (s.x0 + s.x1 + 1) / 2, y: (s.y0 + s.y1 + 1) / 2, label: s.def.name, icon: s.def.glyph || '\u{1F3E0}', color: '#c9a26b', small: true });
    for (const key in g.worldMap.built || {}) {
      const b = g.worldMap.built[key], icon = b && BUILT_ICONS[(b.c || '').replace(/_e$/, '')];
      if (!icon) continue;
      const def = StructureDefs[b.c] || {}, sz = def.size || [1, 1];
      out.push({ id: 'b:' + key, group: '', x: keyTileX(key) + sz[0] / 2, y: keyTileY(key) + sz[1] / 2, label: def.name || '', icon, color: '#b58a5a', small: true, quiet: true });
    }
    return out;
  }

  draw() {
    const canvas = this.canvas; if (!canvas) return;
    const g = this.game; if (!g.local || !g.worldMap) return;
    const me = g.grid ? Object.assign({}, g.local, g.outsidePosition()) : g.local, far = this.zoom === 'far', now = performance.now();
    const rect = canvas.getBoundingClientRect ? canvas.getBoundingClientRect() : { width: MAP_LOGICAL }, dpr = Math.min(window.devicePixelRatio || 1, 2), want = Math.round(Math.max(MAP_LOGICAL, (rect.width || MAP_LOGICAL) * dpr));
    if (canvas.width !== want) canvas.width = canvas.height = want;
    const ctx = canvas.getContext('2d'), size = MAP_LOGICAL, mid = size / 2, u = canvas.width / MAP_LOGICAL;
    ctx.setTransform(u, 0, 0, u, 0, 0); ctx.clearRect(0, 0, size, size);
    ctx.save(); MapUI.round(ctx, 0, 0, size, size, 22); ctx.clip();                                            // (soft rounded corners)
    const view = { x: me.x + this.pan.x, y: me.y + this.pan.y };                     // where the map is looking (dragged away from you, or on you)
    const { px, K1, K2 } = this._scale();
    ctx.fillStyle = AREA_COLORS[TILE.WATER]; ctx.fillRect(0, 0, size, size);
    /* The world is drawn ISOMETRICALLY, so the map is turned the same way: what is up-screen in the game is up-map here. The land is drawn in a turned
     * frame; pictures and names are placed with toMap() and stay upright. */
    ctx.save(); ctx.translate(mid, mid); ctx.transform(K1, K2, -K1, K2, 0, 0); ctx.imageSmoothingEnabled = true; ctx.imageSmoothingQuality = 'high';
    if (far) {
      const layer = this._farTerrain(), S = layer ? layer.step : 1; ctx.scale(px * S, px * S);
      if (layer) ctx.drawImage(layer.canvas, (layer.x0 - view.x) / S, (layer.y0 - view.y) / S);
    } else {
      const layer = this._terrain(view.x, view.y, Math.ceil(Math.max(2 * AREA_MAP_RADIUS + 1, MAP_ZOOMS[this.level]) * 0.75) + 1, !this.drag && !this.pan.x && !this.pan.y), L = AREA_MAP_LAYER_RADIUS; ctx.scale(px, px);   // (looking around: the new land is painted over the next frames, not while you wait)
      ctx.drawImage(layer.canvas, -(view.x - layer.cx + L + 0.5), -(view.y - layer.cy + L + 0.5));
    }
    ctx.restore();
    const toMap = (wx, wy) => { const dx = (wx - view.x) * px, dy = (wy - view.y) * px; return [mid + (dx - dy) * K1, mid + (dx + dy) * K2]; }, inside = (x, y, m = 6) => x > m && y > m && x < size - m && y < size - m;

    if (!far && this.layer) {                                                                                 // little round trees, back to front
      const T = this.layer.trees, r = px * 0.62;
      for (let i = 0; i < T.length; i += 2) {
        const [x, y] = toMap(T[i] + 0.5, T[i + 1] + 0.5); if (!inside(x, y, -4)) continue;
        ctx.fillStyle = 'rgba(0,0,0,.16)'; ctx.beginPath(); ctx.ellipse(x, y + r * 0.6, r, r * 0.4, 0, 0, Math.PI * 2); ctx.fill();
        ctx.fillStyle = '#7a5434'; ctx.fillRect(x - r * 0.15, y - r * 0.2, r * 0.3, r * 0.8);
        ctx.fillStyle = '#3f9a45'; ctx.beginPath(); ctx.arc(x, y - r * 0.55, r, 0, Math.PI * 2); ctx.fill();
        ctx.fillStyle = '#6cc463'; ctx.beginPath(); ctx.arc(x - r * 0.3, y - r * 0.85, r * 0.5, 0, Math.PI * 2); ctx.fill();
      }
    }
    const P = this.prefs, labels = [], places = this._places(g, far), hits = this.hits = [];
    if (P && P.route && !g.grid) {                                                                            // road routes, like a GPS: the picked place's, and each quest place's
      const ways = places.filter(p => p.group === 'quest' && !p.follow);
      if (P.target && !ways.some(p => p.id === P.target.id)) { const live = places.find(p => p.id === P.target.id); ways.push(Object.assign({}, P.target, live ? { x: live.x, y: live.y } : {})); }
      for (const wp of ways) {
        const R = P.route(g, me, wp, now); if (!R) continue;
        const pts = R.pts.map(([x, y]) => toMap(x, y)), line = () => { ctx.beginPath(); pts.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y))); ctx.stroke(); };
        ctx.save(); ctx.lineCap = 'round'; ctx.lineJoin = 'round';
        if (wp.group === 'quest') { ctx.strokeStyle = 'rgba(255,255,255,.85)'; ctx.lineWidth = 7; line(); ctx.setLineDash([0.1, 7]); ctx.lineDashOffset = -now / 60; ctx.strokeStyle = wp.color || '#ffd24a'; ctx.lineWidth = 5; line(); }   // (a quest: a trail of beads)
        else { ctx.strokeStyle = '#fff'; ctx.lineWidth = 7; line(); ctx.strokeStyle = wp.color || '#ff7ab8'; ctx.lineWidth = 4; line(); ctx.setLineDash([2, 7]); ctx.lineDashOffset = -now / 60; ctx.strokeStyle = 'rgba(255,255,255,.9)'; ctx.lineWidth = 2; line(); }
        ctx.restore();
      }
    }
    if (P && P.target && !places.some(p => p.id === P.target.id)) places.push(Object.assign({ group: 'picked' }, P.target));   // (picked when looking closer: still shown far away)
    const free = b => !labels.some(o => b.x0 < o.x1 && b.x1 > o.x0 && b.y0 < o.y1 && b.y1 > o.y0);
    places.sort((a, b) => (a.small ? 0 : 1) - (b.small ? 0 : 1) || a.y + a.x - b.y - b.x);
    for (const p of places) {                                                                                 // the places: a picture badge each, a name tag where there is room
      const [x, y] = toMap(p.x, p.y), lit = p.group === 'quest' || !!(P && P.isTarget(p.id));
      if (!inside(x, y, 10)) { if (lit) MapUI.edgeArrow(ctx, mid, x, y, p.color, '', p.icon); continue; }
      if (p.small && far) continue;
      const r = p.small ? 7.5 : far ? 9 : 12;
      MapUI.badge(ctx, x, y, p.icon, p.color, r, lit, now); hits.push({ x, y, r, p });
      if (!p.small) labels.push({ x0: x - r, y0: y - r, x1: x + r, y1: y + r });                            // (nothing else is written over a place's picture)
      if (p.label && !p.small) {                                                                             // (names on the main places only: the shop pictures speak for themselves)
        const text = p.label.length > 18 ? p.label.slice(0, 17) + '\u2026' : p.label, size2 = p.small ? 9 : 11;
        ctx.font = `800 ${size2}px ${MAP_FONT}`; const w = ctx.measureText(text).width + size2 * 1.1, ty = y + r + 9, box = { x0: x - w / 2, y0: ty - 9, x1: x + w / 2, y1: ty + 9 };
        if (free(box)) { labels.push(box); MapUI.pill(ctx, x, ty, text, p.color, size2); }
      }
    }
    if (far) {                                                                                                // the lands' names
      const rings = g.worldMap.layers.rings, O = CONFIG.sim.levels.origin;
      for (const def of Zones.all()) {
        const c = rings.centreOf(def.index), [lx, ly] = toMap(def.index ? c.x : O.x + 40, def.index ? c.y : O.y + 70);
        if (!inside(lx, ly, 40)) continue;
        const text = (rings.isUnlocked(def.index) ? '' : '\u{1F512} ') + def.name.replace(/^The /, '');
        ctx.font = `800 10px ${MAP_FONT}`; const w = ctx.measureText(text).width + 12, box = { x0: lx - w / 2, y0: ly - 9, x1: lx + w / 2, y1: ly + 9 };
        if (free(box)) { labels.push(box); MapUI.pill(ctx, lx, ly, text, def.color, 10); }
      }
    }

    for (const pet of g.pets) {                                                                               // your ponies (and ones you are gentling; not the ones away home)
      if (pet.away) continue;
      const [x, y] = toMap(pet.x, pet.y); if (!inside(x, y)) continue;
      ctx.fillStyle = pet.gentling ? '#ffd24a' : (PONY_KIND_COLORS[pet.type] || '#f48fb1'); ctx.strokeStyle = '#fff'; ctx.lineWidth = 2; ctx.beginPath(); ctx.arc(x, y, far ? 3.5 : 5, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
    }
    if (!g.grid) for (const o of g.otherPlayers()) {                                                          // the other players
      const [x, y] = toMap(o.x, o.y); if (!inside(x, y)) continue;
      ctx.fillStyle = o.color; ctx.strokeStyle = '#fff'; ctx.lineWidth = 2.4; ctx.beginPath(); ctx.arc(x, y, far ? 5 : 7, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
    }
    const [mx, my] = toMap(me.x, me.y);                                                                       // you: a blue disc with an arrow the way you face, and "You"
    if (inside(mx, my)) {
      const fx = Math.cos(me.facing), fy = Math.sin(me.facing), pulse = 1 + 0.08 * Math.sin(now / 200);
      ctx.fillStyle = 'rgba(47,111,208,.25)'; ctx.beginPath(); ctx.arc(mx, my, 17 * pulse, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = '#2f6fd0'; ctx.strokeStyle = '#fff'; ctx.lineWidth = 3; ctx.beginPath(); ctx.arc(mx, my, 11, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
      ctx.save(); ctx.translate(mx, my); ctx.rotate(Math.atan2((fx + fy) * K2, (fx - fy) * K1));
      ctx.fillStyle = '#fff'; ctx.beginPath(); ctx.moveTo(7, 0); ctx.lineTo(-4.5, -5.5); ctx.lineTo(-2, 0); ctx.lineTo(-4.5, 5.5); ctx.closePath(); ctx.fill(); ctx.restore();
      MapUI.pill(ctx, mx, my - 22, 'You', '#2f6fd0', 11);
    } else MapUI.edgeArrow(ctx, mid, mx, my, '#2f6fd0', 'You');
    ctx.restore();                                                                                            // (out of the rounded clip)
    ctx.strokeStyle = 'rgba(255,255,255,.85)'; ctx.lineWidth = 4; MapUI.round(ctx, 2, 2, size - 4, size - 4, 20); ctx.stroke();
    MapUI.compass(ctx, size - 28, 28, K1, K2);

    const info = this.body.querySelector('#areaInfo');                                                       // the place card: where you are, and how wild it is
    if (info) {
      const tx = Math.floor(me.x), ty = Math.floor(me.y), water = isWaterTile(g.worldMap.tile(tx, ty)), bio = water ? 'water' : g.worldMap.biome(tx, ty);
      const name = water ? 'Water' : (BiomeNames[bio] || 'Meadow'), level = AnimalLevels.zoneLevel(me.x, me.y, g.worldMap.layers), paws = Math.max(1, Math.min(5, Math.ceil(level / 5)));
      const rings = g.worldMap.layers.rings, locked = !rings.isUnlocked(rings.at(me.x, me.y).index);
      const html = `<span class="mpicon">${BIOME_ICONS[bio] || '\u{1F337}'}</span><span class="mpname">${name}</span><span class="mpwild" title="How strong the wild animals are here">${'\u{1F43E}'.repeat(paws)}</span>${locked ? '<span class="mplock">\u{1F512} Locked</span>' : ''}`;
      if (html !== this.infoHtml) { this.infoHtml = html; info.innerHTML = html; }
    }
  }
}
