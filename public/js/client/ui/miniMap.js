'use strict';
/* CLIENT - the mini map, upper right: the land right around you in the same isometric view as the game (what is up-screen in the game is up on the map), with you,
 * your home, the village, your ponies and where your quests point. It borrows the terrain image the big Map keeps (MapUI._terrain), so it costs almost nothing.
 * Tap / click it (or press - on a controller) to open the big Map. */
const MINI_RADIUS = 20;                       // tiles from you to the edge of the mini map
const MINI_EVERY_MS = 120;
const MINI_CAVE_RADIUS = 34, MINI_CAVE_COLORS = { [TILE.CAVE]: '#8c8174', [TILE.CAVE_WALL]: '#24202b', [TILE.SHALLOW]: '#5b93ad' };      // (inside a cave or dungeon room the mini map shows that room, not the land above it)

class MiniMap {
  constructor({ canvas, game, mapUI, bus, prefs }) {
    this.canvas = canvas; this.game = game; this.mapUI = mapUI; this.since = 1e9; this.prefs = prefs || (mapUI && mapUI.prefs);
    canvas.addEventListener('pointerdown', e => { e.preventDefault(); bus.emit('toggleMap'); });
    canvas.title = 'Tap for the big map';
    if (typeof ResizeObserver !== 'undefined') new ResizeObserver(() => { this.boxW = canvas.getBoundingClientRect().width; }).observe(canvas);   // (its size, measured when it changes: not every draw, right after the frame's DOM writes)
  }

  tick(frameMs) {
    if (this.mapUI.isOpen) return;                                           // (the big Map is open over it: it paints the land itself)
    this.mapUI.advance(3);                                                   // (the terrain image is made in the background a few rows a frame: mapUI.js)
    if (this.game.worldMap && this.game.worldMap.terrain) this.mapUI.warmFar(2);       // (and the far picture of the whole world, a little each frame, ready for the Map)
    this.since += frameMs;
    if (this.since < MINI_EVERY_MS) return;
    this.since = 0;
    this.draw();
  }

  /** MapUI.badge, with the disc and its picture painted once into a little canvas (a picture of text is slow to draw): only the pulse is drawn each time. */
  _badge(ctx, x, y, icon, color, r, lit, now) {
    const C = this.badges || (this.badges = new Map()), key = icon + '|' + color + '|' + r;
    if (!this.fontsHooked && document.fonts) { this.fontsHooked = true; document.fonts.addEventListener('loadingdone', () => C.clear()); }   // (a font that came late: paint them again)
    let b = C.get(key);
    if (!b) { const pad = Math.ceil(r * 1.5) + 4, c = document.createElement('canvas'); c.width = c.height = 2 * pad; MapUI.badge(c.getContext('2d'), pad, pad, icon, color, r); b = { c, pad }; C.set(key, b); }
    if (lit) { ctx.save(); MapUI.badgeGlow(ctx, x, y, color, r, now); ctx.restore(); }
    ctx.drawImage(b.c, Math.round(x) - b.pad, Math.round(y) - b.pad);
  }

  /** A little round tree painted once at each quarter-pixel offset (16 copies): hundreds of them are stamped each draw, not painted as circles. */
  _treeSprites(r) {
    if (this.trees && this.trees.r === r) return this.trees;
    const o = Math.ceil(r * 1.5) + 2, S = []; S.r = r; S.o = o;
    for (let k = 0; k < 16; k++) {
      const c = document.createElement('canvas'), ctx = c.getContext('2d'), x = o + (k & 3) / 4, y = o + (k >> 2) / 4; c.width = c.height = 2 * o;
      ctx.fillStyle = '#3f9a45'; ctx.beginPath(); ctx.arc(x, y - r * 0.4, r, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = '#6cc463'; ctx.beginPath(); ctx.arc(x - r * 0.3, y - r * 0.7, r * 0.45, 0, Math.PI * 2); ctx.fill();
      S.push(c);
    }
    return (this.trees = S);
  }

  /** The room you are in, as one image around you (re-made when you wander 10 tiles from where it was made, or change room). */
  _caveLayer(map, grid, cx, cy) {
    const l = this.caveLayer;
    if (l && l.grid === grid && Math.hypot(l.cx - cx, l.cy - cy) < 10) return l;
    const R = MINI_CAVE_RADIUS, canvas = l && l.canvas || document.createElement('canvas'), fx = Math.floor(cx), fy = Math.floor(cy);
    canvas.width = canvas.height = (2 * R + 1) * AREA_MAP_PX;
    const ctx = canvas.getContext('2d');
    for (let dy = -R; dy <= R; dy++) for (let dx = -R; dx <= R; dx++) {
      ctx.fillStyle = MINI_CAVE_COLORS[map.tile(fx + dx, fy + dy)] || MINI_CAVE_COLORS[TILE.CAVE_WALL]; ctx.fillRect((dx + R) * AREA_MAP_PX, (dy + R) * AREA_MAP_PX, AREA_MAP_PX, AREA_MAP_PX);
    }
    return (this.caveLayer = { canvas, grid, cx: fx + 0.5, cy: fy + 0.5 });
  }

  draw() {
    const g = this.game, canvas = this.canvas;
    if (!g.local || !g.worldMap || !g.worldMap.terrain || canvas.hidden) return;
    const inCave = !!(g.grid && g.map && (g.map.kind === 'dungeon' || g.map.kind === 'cave'));
    const boxW = this.boxW !== undefined ? this.boxW : canvas.getBoundingClientRect().width, dpr = Math.min(window.devicePixelRatio || 1, 2), size = Math.round(boxW * dpr);
    if (size < 16) return;
    if (canvas.width !== size || canvas.height !== size) { canvas.width = canvas.height = size; }
    const ctx = canvas.getContext('2d'), mid = size / 2;
    const me = g.grid && !inCave ? Object.assign({}, g.local, g.outsidePosition()) : g.local;
    const tilePx = size / (2 * MINI_RADIUS + 1), K1 = 1, K2 = 0.5, u = size / 150, now = performance.now();
    ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.clearRect(0, 0, size, size);
    ctx.save(); MapUI.round(ctx, 0, 0, size, size, 16 * u); ctx.clip();
    ctx.fillStyle = inCave ? '#24202b' : AREA_COLORS[TILE.WATER]; ctx.fillRect(0, 0, size, size);
    const layer = inCave ? this._caveLayer(g.map, g.grid, me.x, me.y) : this.mapUI._terrain(me.x, me.y, Math.ceil(MINI_RADIUS * 1.5) + 2), L = inCave ? MINI_CAVE_RADIUS : AREA_MAP_LAYER_RADIUS, lp = layer.px || 1;
    ctx.save(); ctx.translate(mid, mid); ctx.transform(K1, K2, -K1, K2, 0, 0); ctx.scale(tilePx / lp, tilePx / lp); ctx.imageSmoothingEnabled = !inCave;
    ctx.drawImage(layer.canvas, -((me.x - layer.cx + L + 0.5) * lp), -((me.y - layer.cy + L + 0.5) * lp));
    ctx.restore();
    const toMap = (wx, wy) => { const dx = (wx - me.x) * tilePx, dy = (wy - me.y) * tilePx; return [mid + (dx - dy) * K1, mid + (dx + dy) * K2]; };
    const inside = (x, y, m = 4) => x > m * u && y > m * u && x < size - m * u && y < size - m * u;

    if (!inCave && layer.trees) {                                                  // little round trees
      const T = layer.trees, S = this._treeSprites(tilePx * 0.55);
      for (let i = 0; i < T.length; i += 2) {
        const [x, y] = toMap(T[i] + 0.5, T[i + 1] + 0.5); if (!inside(x, y, -2)) continue;
        const qx = Math.round(x * 4), qy = Math.round(y * 4), s = S[(qx & 3) + 4 * (qy & 3)];   // (the copy painted at the nearest quarter pixel)
        ctx.drawImage(s, (qx >> 2) - S.o, (qy >> 2) - S.o);
      }
    }
    if (!inCave) {                                                                 // the places, as picture badges (an arrow on the edge for a waypoint that is on)
      const P = this.prefs, list = Waypoints.collect(g), T = P && P.target;
      if (T && !list.some(wp => wp.id === T.id)) list.push(Object.assign({ group: 'picked' }, T));      // (a picked place that is no waypoint: a shop, a house)
      for (const wp of list) {
        const lit = wp.group === 'quest' || !!(P && P.isTarget(wp.id)), [x, y] = toMap(wp.x, wp.y);
        if (!inside(x, y, 9)) { if (lit) MapUI.edgeArrow(ctx, mid, x, y, wp.color, ''); continue; }
        if (!lit && !['meadows', 'kingdom', 'home', 'quest'].includes(wp.group)) continue;
        this._badge(ctx, x, y, wp.icon || wp.glyph, wp.color, 7.5 * u, lit, now);
      }
    }
    for (const pet of g.pets) {                                                    // your ponies (not the ones away home)
      if (pet.away) continue;
      const [x, y] = toMap(pet.x, pet.y); if (!inside(x, y)) continue;
      ctx.fillStyle = pet.gentling ? '#ffd24a' : (PONY_KIND_COLORS[pet.type] || '#f48fb1'); ctx.strokeStyle = '#fff'; ctx.lineWidth = 1.5 * u; ctx.beginPath(); ctx.arc(x, y, 3.4 * u, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
    }
    if (!g.grid || inCave) for (const o of g.otherPlayers()) {                     // the other players (same frame as you: the overworld, or the same cave room)
      const [x, y] = toMap(o.x, o.y);
      if (!inside(x, y)) { MapUI.edgeArrow(ctx, mid, x, y, o.color, ''); continue; }
      ctx.fillStyle = o.color; ctx.strokeStyle = '#fff'; ctx.lineWidth = 1.8 * u; ctx.beginPath(); ctx.arc(x, y, 4.2 * u, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
    }
    const fx = Math.cos(me.facing), fy = Math.sin(me.facing);                      // you: a blue disc with an arrow the way you face
    ctx.fillStyle = '#2f6fd0'; ctx.strokeStyle = '#fff'; ctx.lineWidth = 2 * u; ctx.beginPath(); ctx.arc(mid, mid, 7 * u, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
    ctx.save(); ctx.translate(mid, mid); ctx.rotate(Math.atan2((fx + fy) * K2, (fx - fy) * K1));
    ctx.fillStyle = '#fff'; ctx.beginPath(); ctx.moveTo(4.6 * u, 0); ctx.lineTo(-3 * u, -3.6 * u); ctx.lineTo(-1.2 * u, 0); ctx.lineTo(-3 * u, 3.6 * u); ctx.closePath(); ctx.fill(); ctx.restore();
    ctx.restore();
  }
}
