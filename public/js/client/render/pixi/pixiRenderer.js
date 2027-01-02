'use strict';
/* CLIENT - the Pixi (WebGL) render backend, selected with ?renderer=pixi (see backend.js and tools/README-pixi.md).
 *
 * It is the canvas Renderer with a different way of putting the frame on screen. Renderer still decides what is visible and in which order; this
 * class turns it into a Pixi scene, bottom to top:
 *
 *   terrain blocks (sprites)  ->  ground layer (a screen-sized 2D canvas: the live parts of the ground)  ->  grass + depth-sorted items (sprites)
 *   ->  overlay layer (a 2D canvas: building names, night, particles ...)
 *
 * Each depth-sorted item is still DRAWN by its existing canvas code, but into a CanvasRecorder; the recording becomes a cached texture
 * (StampCache) and the item a sprite, in sorted order, so Pixi (not a 2D canvas) composes the scene and a picture that has not changed is not
 * painted again. Later stages replace more of the recorded items with purpose-made sprites and move the layers' contents into Pixi too.
 *
 * Coordinates match the canvas path exactly: the Pixi canvas is camera.pixelW x pixelH device pixels, the world containers are scaled by
 * camera.scale and offset by the same rounded translation as Camera.applyTransform, and all textures are nearest-neighbour. */
class PixiRenderer extends Renderer {
  static _colours = new Map();
  /** Props whose copies look alike wherever they stand (little rocks, flax, a burrow): their picture is not painted again for each copy's fraction of a
   *  device pixel (a building's is, so its tile slices meet without seams), so every copy of a variant shares one. */
  static SHARED = new Set(['stone', 'clay', 'flax', 'critter_home']);
  static SPRITES = new Set(['tree', 'bush', 'hedge']);                               // props put down as sprites of saved pictures (see _sink); saplings too
  /** Things that stand still and mostly look the same from one frame to the next: what they drew is kept and put down again (see _keepMemo). */
  static MEMO = new Set(['structure', 'built', 'station', 'prop']);
  static MEMO_CHECK = 10;                                                            // a kept item is drawn again anyway every 10th frame, to see if it changed

  /** Note when anything is painted on a 2D context: { dirty }. The painting methods are wrapped on the instance (a cheap flag, no Proxy). */
  static _watch(ctx) {
    const flag = { dirty: false };
    for (const name of ['fill', 'stroke', 'fillRect', 'strokeRect', 'drawImage', 'fillText', 'strokeText', 'putImageData']) {
      const inner = ctx[name]; ctx[name] = function (...args) { flag.dirty = true; return inner.apply(this, args); };
    }
    return flag;
  }

  constructor(opts) {
    const ground = document.createElement('canvas');                                // 2D layer 1: what is not a sprite yet, under the items
    super({ ...opts, canvas: ground, ctxOptions: { alpha: true } });
    this.view = opts.canvas;                                                         // the page's #game: Pixi draws into it
    this.groundCanvas = ground; this.groundCtx = this.ctx;
    this.overlayCanvas = document.createElement('canvas'); this.overlayCtx = this.overlayCanvas.getContext('2d');   // 2D layer 2: over the items
    this.pixel = { w: 0, h: 0 };
    this.groundDirty = PixiRenderer._watch(this.groundCtx); this.overlayDirty = PixiRenderer._watch(this.overlayCtx);   // (a layer nothing was painted on this frame is not uploaded or drawn)
    this.blocks = new Map();                                                         // terrain block key -> { sprite, entry, canvas, seen }
    this.seeThroughOn = new URLSearchParams(location.search).get('seethrough') !== '0';                 // ?seethrough=0 turns the effect off (for pixel comparisons with the canvas backend)
    this._sinkAt = [0, 0, 0, 0]; this.seeThroughFilters = null;                      // (where the item being drawn is anchored, for _sink; the see-through filter as sprites take it)
    this.memos = new WeakMap(); this._placed = []; this._memoFailed = false; this._epoch = { n: 0, key: [] }; this._memoN = 0;   // (see _keepMemo)
    this.frameNo = 0; this._ready = false; this.recorder = new CanvasRecorder.Recorder(); this.broken = new Set();
    this.blockSink = (entry, key, w, h) => this._block(entry, key, w, h);
    this.grassSink = (art, x, y, w, h) => this._grass(art, x, y, w, h);
    this.propSink = (key, c, x, y, w, h, lasting) => this._sink(key, c, x, y, w, h, lasting);
    this.app = new PIXI.Application();
    this.worldA = new PIXI.Container(); this.terrain = new PIXI.Container(); this.worldA.addChild(this.terrain);        // under the ground layer
    this.worldB = new PIXI.Container(); this.grass = new PIXI.Container(); this.marker = new PIXI.Container(); this.items = new PIXI.Container();
    this.voids = new PIXI.Graphics();                                                // the black footprints of buildings cut away round you (_footprint)
    this.worldB.addChild(this.voids, this.grass, this.marker, this.items);           // over it: those, grass, the tap marker, the depth-sorted items
    this.worldC = new PIXI.Container(); this.names = new PIXI.Container(); this.worldC.addChild(this.names);                   // building names, over the items
    this.lightLayer = new PIXI.Container();                                          // night (lighting)
    this.worldD = new PIXI.Container(); this.particles = new PIXI.Container(); this.strokes = new PIXI.Container(); this.worldD.addChild(this.particles, this.strokes);   // particles, floating text
    this.ready = this.app.init({
      canvas: this.view, width: Math.max(1, this.canvas.width), height: Math.max(1, this.canvas.height), resolution: 1, autoDensity: false,
      antialias: false, backgroundAlpha: 1, background: OCEAN_COLOR, autoStart: false, preference: 'webgl', powerPreference: 'high-performance', roundPixels: false,
    }).then(() => {
      this.app.ticker.stop();
      this.groundSprite = new PIXI.Sprite(); this.overlaySprite = new PIXI.Sprite();
      this.app.stage.addChild(this.worldA, this.groundSprite, this.worldB, this.worldC, this.lightLayer, this.worldD, this.overlaySprite);
      for (const w of [this.worldA, this.worldB, this.worldC, this.worldD]) w.isRenderGroup = true;      // (each its own draw list: the camera moving is one transform on the GPU, not a new one worked out for every sprite, and a change in one does not rebuild the others)
      this.atlas = new DynamicAtlas(1024); this.grassPool = new SpritePool(this.grass); this.itemPool = new SpritePool(this.items);
      this.markerPool = new SpritePool(this.marker); this.namePool = new SpritePool(this.names); this.strokePool = new SpritePool(this.strokes); this.particlePool = [];
      this.lighting = new PixiLighting(this, this.lightLayer);
      this.stamps = new StampCache(); this.seeThrough = SeeThrough.create(); this.seeThroughFilters = [this.seeThrough.filter];
      this._ready = true; this._fit();
      this.view.addEventListener('webglcontextlost', e => { e.preventDefault(); this._lost = true; console.warn('WebGL context lost: waiting for it to come back'); });      // (without preventDefault the browser never gives it back)
      this.view.addEventListener('webglcontextrestored', () => { this._lost = false; this._reupload(); console.warn('WebGL context restored'); });
    });
  }

  get backend() { return 'pixi'; }

  resize() { super.resize(); if (this._ready) this._fit(); }

  /** Size the Pixi canvas and both 2D layers to the camera's pixel size, with fresh textures for the layers. */
  _fit() {
    const w = this.groundCanvas.width, h = this.groundCanvas.height;
    if (w === this.pixel.w && h === this.pixel.h && this.groundSprite.texture !== PIXI.Texture.EMPTY) return;
    this.pixel = { w, h };
    this.overlayCanvas.width = w; this.overlayCanvas.height = h;
    this.app.renderer.resize(w, h);
    for (const [sprite, canvas] of [[this.groundSprite, this.groundCanvas], [this.overlaySprite, this.overlayCanvas]]) {
      const old = sprite.texture;
      sprite.texture = this._textureOf(canvas);
      if (old && old !== PIXI.Texture.EMPTY) old.destroy(true);
    }
  }

  /** A nearest-neighbour texture that reads straight from a canvas (call `texture.source.update()` after repainting the canvas). */
  _textureOf(canvas) {
    return new PIXI.Texture({ source: new PIXI.CanvasSource({ resource: canvas, scaleMode: 'nearest', autoGenerateMipmaps: false }) });
  }

  /** Point all the existing draw code at one of the 2D layers. */
  _useLayer(canvas, ctx) { this.canvas = canvas; this.ctx = ctx; this.g.ctx = ctx; }

  _beginFrame(indoors) {
    this._useLayer(this.groundCanvas, this.groundCtx);
    const ctx = this.ctx;
    ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.clearRect(0, 0, this.canvas.width, this.canvas.height); this.groundDirty.dirty = this.overlayDirty.dirty = false;
    if (this._ready) { this.app.renderer.background.color = indoors ? 0x0b0d12 : OCEAN_COLOR; for (const p of [this.grassPool, this.itemPool, this.markerPool, this.namePool, this.strokePool]) p.begin(); this.stamps.beginFrame(this.camera.scale); PaletteSwap.tick(); }
    this.frameNo++;
  }

  /** The ground's baked blocks (terrainRenderer.js) are textures; one is re-uploaded only when the terrain renderer baked it again. */
  _block(entry, key, w, h) {
    if (!this._ready) return;
    let b = this.blocks.get(key);
    if (!b) { b = { sprite: new PIXI.Sprite(), entry: null, canvas: null, seen: 0 }; this.terrain.addChild(b.sprite); this.blocks.set(key, b); }
    if (b.entry !== entry) {
      const c = entry.canvas;
      if (b.canvas !== c || b.sprite.texture.width !== c.width || b.sprite.texture.height !== c.height) {
        const old = b.sprite.texture; b.sprite.texture = this._textureOf(c); b.canvas = c;
        if (old && old !== PIXI.Texture.EMPTY) old.destroy(true);
      } else b.sprite.texture.source.update();                                      // (same canvas painted again)
      b.entry = entry;
    }
    const t = b.sprite.texture;
    b.sprite.position.set(entry.x0, entry.y0); b.sprite.scale.set(w / t.width, h / t.height); b.sprite.visible = true; b.seen = this.frameNo;
  }

  /** A grass clump away from everyone: a sprite under the items (the clumps near someone are placed among the items, in depth order). */
  _grass(art, x, y, w, h) {
    if (!this._ready) return;
    const t = this.atlas.texture(art.atlasKey, () => art);
    if (t) this.grassPool.place(t, x, y, w, h);
  }

  /* ---- the depth-sorted items ---- */

  /** Where an item stands (the origin of its drawing). */
  _anchorOf(item) {
    if (item.gx !== undefined) return [item.gx, item.gy];
    const e = item.animal || item.npc || item.p || item.boat;
    return [isoX(e.x, e.y), isoY(e.x, e.y)];
  }
  /** The same without the array (the world pass, for every item every frame). */
  _anchorX(item) { if (item.gx !== undefined) return item.gx; const e = item.animal || item.npc || item.p || item.boat; return isoX(e.x, e.y); }
  _anchorY(item) { if (item.gx !== undefined) return item.gy; const e = item.animal || item.npc || item.p || item.boat; return isoY(e.x, e.y); }

  /** Items that change picture all the time go to the small texture pages. */
  _poolOf(item) {
    if (item.kind === 'structure' || item.kind === 'built' || item.kind === 'doorLeaf' || item.kind === 'station' || item.kind === 'sapling' || item.kind === 'crop') return 'static';
    if (item.kind === 'prop') { const t = item.prop.t; return t === 'tree' || t === 'bush' || t === 'hedge' || t === 'stone' || t === 'flax' || t === 'chest' || t === 'clay' || t === 'barrel' || t === 'critter_home' || t === 'well' || t === 'old_fence' || t === 'pasture_fence' || t === 'roundup_sign' || t === 'flowers' ? 'static' : 'dynamic'; }
    return 'dynamic';
  }

  _drawWorld(items, now) {
    if (!this._ready) return;
    const s = this.camera.scale, rec = this.recorder, real = this.ctx, cam = this.camera, me = this.players && this.players[this.game.myId];
    const ox = Math.round((cam.w / 2 - cam.x) * s), oy = Math.round((cam.h / 2 - cam.y) * s);                      // (the world's offset on screen, as in _endFrame)
    let hole = null;                                                                                  // the see-through effect: the player's place on screen
    if (this.seeThroughOn && me && !me.boat) {
      const lift = (me.lift || 0) * FLY_HEIGHT, reach = 78 * s;
      hole = { depth: me.x + me.y + (me.lift || 0) * 4, wx: me.x, wy: me.y, x: ox + isoX(me.x, me.y) * s, y: oy + (isoY(me.x, me.y) - 20 - lift) * s, inner: 34 * s, outer: reach, squash: 1.35 };
      this.seeThrough.set(hole.x, hole.y, hole.inner, hole.outer);
    }
    const view = cam.bounds(), epoch = this._memoEpoch(s), frame = this.frameNo, mx = me ? isoX(me.x, me.y) : 1e9, my = me ? isoY(me.x, me.y) : 1e9;   // (you: what stands near you is always drawn, see _keepMemo)
    this.voids.clear();
    if (this.figAtlas && this.figAtlas.pages.length > 6) { this.figAtlas.destroy(); this.figAtlas = null; }   // (see _figAtlas)
    for (const item of items) {
      if (item.kind === 'grass') {                                                    // a clump near someone: already a picture
        if (item.art) { const t = this.atlas.texture(item.art.atlasKey, () => item.art); if (t) this.itemPool.place(t, item.x, item.y, item.w, item.h); }
        continue;
      }
      let ax = this._anchorX(item), ay = this._anchorY(item);
      if (ax < view.minX - 150 || ax > view.maxX + 150 || ay < view.minY - 120 || ay > view.maxY + 300) continue;       // (off screen: the canvas path lets the canvas clip these; here they would be painted for nothing)
      const pool = this._poolOf(item), still = pool === 'static';
      if (!still) { ax = Math.round(ax * s) / s; ay = Math.round(ay * s) / s; }       // (something that moves is anchored on a whole device pixel: then what it draws in whole pixels (shadows, tags) is the same picture however far it has walked)
      const memoOk = still && PixiRenderer.MEMO.has(item.kind) && !(item.kind === 'prop' && PixiRenderer.SPRITES.has(item.prop.t)), memo = memoOk ? this.memos.get(item) || null : null;
      const cut = hole && this._hidesPlayer(item, hole) ? hole : null;                // (only a building in front of you is cut away)
      if (memo && memo.sure && (Math.abs(ax - mx) > 100 || Math.abs(ay - my) > 70) && memo.epoch === epoch && memo.ax === ax && memo.ay === ay && (frame + memo.phase) % PixiRenderer.MEMO_CHECK !== 0 && this._replayMemo(memo, cut, ox, oy)) continue;
      rec.begin(ax, ay, !still); this._placed.length = 0; this._memoFailed = false;
      this.ctx = this.g.ctx = rec;                                                    // (the item's own drawing code now records)
      if (item.kind === 'sapling' || (item.kind === 'prop' && PixiRenderer.SPRITES.has(item.prop.t))) { rec.sink = this.propSink; const at = this._sinkAt; at[0] = ax; at[1] = ay; at[2] = Math.floor(ax * s); at[3] = Math.floor(ay * s); }
      try { this._drawItem(item, now); }
      catch (e) { this._memoFailed = true; if (!this.broken.has(item.kind)) { this.broken.add(item.kind); console.error('pixi: drawing a "' + item.kind + '" failed:', e); } }
      finally { this.ctx = this.g.ctx = real; rec.sink = null; }
      const last = rec.end(), snap = still ? Math.floor : Math.round, bx = snap(ax * s), by = snap(ay * s);
      const phased = still && !(item.kind === 'prop' && PixiRenderer.SHARED.has(item.prop.t));   // (see SHARED)
      const parts = last.parts;
      for (let i = 0; i < parts.length; i++) {                                        // (a figure splits the item: what was drawn before it, the figure, what follows)
        const part = parts[i];
        if (part.rec) { if (!part.rec.empty) this._placeStamp(part.rec, ax, ay, bx, by, pool, phased, item, cut, ox, oy); }
        else { this._placeFigure(part.figure, ax, ay, bx, by); this._memoFailed = true; }
      }
      if (!last.empty) this._placeStamp(last, ax, ay, bx, by, pool, phased, item, cut, ox, oy);
      if (memoOk && !this._memoFailed) this._keepMemo(item, memo, last, ax, ay, bx, by, epoch, frame);
    }
    this._useLayer(this.overlayCanvas, this.overlayCtx);                              // what follows (names, night, particles) goes on top
    this.ctx.setTransform(1, 0, 0, 1, 0, 0); this.ctx.clearRect(0, 0, this.canvas.width, this.canvas.height);
    this.camera.applyTransform(this.ctx);
  }

  /** A number that changes whenever something that changes how every still thing looks does: the zoom, the buildings, the map, the season, the art
   *  pack arriving. Kept pictures from another one are not used. */
  _memoEpoch(scale) {
    const E = this._epoch, key = [scale, this.builtVersion, this.game.map, this.game.grid, typeof PropSprites !== 'undefined' && PropSprites.seasonTint, typeof ArtPack !== 'undefined' && ArtPack.loaded];
    if (key.length !== E.key.length || key.some((v, i) => v !== E.key[i])) { E.n++; E.key = key; }
    return E.n;
  }

  /** After a still item was drawn: keep the stamps it put down (only stamps: no figures, nothing that failed), so the next frames put the same ones
   *  down without running its drawing code. It is kept only once two drawings in a row gave the same pictures, and is drawn anyway every MEMO_CHECK
   *  frames; an item that ever draws something different (animated, lit, filling up...) is drawn every frame from then on, and so is anything near
   *  you (what reacts to you being close). */
  _keepMemo(item, memo, last, ax, ay, bx, by, epoch, frame) {
    const placed = this._placed;
    if (memo && memo.off) return;
    if (memo && memo.epoch === epoch && memo.ax === ax && memo.ay === ay && (!memo.sure || (frame + memo.phase) % PixiRenderer.MEMO_CHECK === 0)) {   // (the same pictures as last time?)
      let same = memo.list.length === placed.length;
      for (let i = 0; same && i < placed.length; i++) same = memo.list[i] === placed[i];
      if (!same) { memo.off = true; memo.list.length = 0; return; }
      memo.sure = true;
    }
    if (!memo) { memo = { list: [], epoch, ax, ay, bx, by, sure: false, off: false, phase: this._memoN++ % PixiRenderer.MEMO_CHECK }; this.memos.set(item, memo); }
    else if (memo.epoch !== epoch || memo.ax !== ax || memo.ay !== ay) memo.sure = false;                                   // (a new zoom, season...: to be confirmed again)
    memo.list.length = placed.length; for (let i = 0; i < placed.length; i++) memo.list[i] = placed[i];
    memo.epoch = epoch; memo.ax = ax; memo.ay = ay; memo.bx = bx; memo.by = by;
  }

  /** Put a kept item's stamps down again; false (draw it) if one of them has gone from its page since, or would be cut away round you. */
  _replayMemo(memo, hole, ox, oy) {
    const list = memo.list, s = this.camera.scale, frame = this.stamps.frame;
    for (let i = 0; i < list.length; i++) {
      const e = list[i];
      if (e.dead) return false;
      if (hole) { const l = ox + memo.bx + e.ix, t = oy + memo.by + e.iy, dx = Math.max(l - hole.x, 0, hole.x - (l + e.w)), dy = Math.max(t - hole.y, 0, hole.y - (t + e.h)) / hole.squash; if (dx * dx + dy * dy < hole.outer * hole.outer) return false; }
    }
    for (let i = 0; i < list.length; i++) { const e = list[i]; e.page.used = frame; this.itemPool.place(e.tex, (memo.bx + e.ix) / s, (memo.by + e.iy) / s, e.w / s, e.h / s); }
    return true;
  }

  /** Run some of the base class's drawing (building names, the tap marker, floating text) into the recorder and show it as sprites in `pool`. The
   *  drawing is world-space; (ax, ay) is where the recording is anchored (still: nothing in it changes position). */
  _asSprites(pool, ax, ay, still, paint) {
    const rec = this.recorder, real = this.ctx, s = this.camera.scale;
    if (!still) { ax = Math.round(ax * s) / s; ay = Math.round(ay * s) / s; }
    rec.begin(ax, ay, !still);
    if (!still) rec.snap = this._snap || (this._snap = v => Math.round(v * this.camera.scale) / this.camera.scale);   // (so a part can be anchored where it is: anchorAt)
    this.ctx = this.g.ctx = rec;
    try { paint(); } catch (e) { if (!this.broken.has('overlay')) { this.broken.add('overlay'); console.error('pixi: overlay drawing failed:', e); } } finally { this.ctx = this.g.ctx = real; rec.snap = null; }
    const last = rec.end(), snap = still ? Math.floor : Math.round, parts = last.parts;
    for (let i = 0; i <= parts.length; i++) {
      const part = i < parts.length ? parts[i].rec : last;
      if (!part || part.empty) continue;
      const px = part.ax === undefined ? ax : part.ax, py = part.ay === undefined ? ay : part.ay, e = this.stamps.stamp(part, px, py, still ? 'static' : 'dynamic', still);
      if (e) pool.place(e.tex, (snap(px * s) + e.ix) / s, (snap(py * s) + e.iy) / s, e.w / s, e.h / s);
    }
  }

  _drawBuildingNames(me) { if (this._ready) this._asSprites(this.namePool, 0, 0, true, () => super._drawBuildingNames(me)); }
  _drawTapMarker(now) {
    if (!this._ready) return;
    const m = this.getTapMarker(now);
    if (m) this._asSprites(this.markerPool, isoX(m.x, m.y), isoY(m.x, m.y), false, () => super._drawTapMarker(now));
  }

  /** The sky (weather, fireflies) as sprites on a layer of its own under the particles, as in the canvas path (painted on the overlay canvas, it
   *  sent that whole screen-sized canvas to the GPU every frame it rained). */
  _drawWeather(frameMs) {
    if (!this._ready) return;
    if (!this.sky) { this.sky = new WeatherSprites(); this.sky.layer.isRenderGroup = true; this.app.stage.addChildAt(this.sky.layer, this.app.stage.getChildIndex(this.worldD)); }   // (leaves and drops come and go every frame: only its own list is rebuilt)
    const sky = this.sky, w = this.canvas.width, h = this.canvas.height, fx = this.effects.weather;
    sky.begin();
    (this.fireflies || (this.fireflies = new Fireflies(this.game))).draw(this.ctx, w, h, performance.now(), this.camera, sky);
    if (fx) fx.draw(this.ctx, w, h, frameMs / 1000, this.camera.dpr, this.camera, sky);
    sky.end();
  }

  /** Particles are sprites (a tinted white square each); arrows, lassos and floating text are drawn by the effects code into the recorder. */
  _drawEffects(frameMs) {
    if (!this._ready) return;
    const fx = this.effects, dt = frameMs / 1000;
    fx.advanceParticles(dt);
    const list = this.particlePool;
    fx.particles.forEach((p, i) => {
      let sp = list[i];
      if (!sp) { sp = new PIXI.Sprite(PIXI.Texture.WHITE); list[i] = sp; this.particles.addChild(sp); }
      sp.visible = true; sp.position.set(p.x, p.y); sp.width = sp.height = p.size; sp.alpha = 1 - p.age / p.life; sp.tint = PixiRenderer.colour(p.color);
    });
    for (let i = fx.particles.length; i < list.length; i++) list[i].visible = false;
    this._asSprites(this.strokePool, 0, 0, false, () => fx.drawStrokes(this.g, dt, false));
    for (const f of fx.advanceFloaters(dt)) {                                        // each floating text a picture of its own, anchored where it is now: it rises without being
      const [x, y] = fx.floaterAt(f);                                                // painted again every frame (only as it fades), and one text does not repaint the rest
      this._asSprites(this.strokePool, x, y, false, () => fx.drawFloater(this.ctx, f));
    }
  }

  /** '#rrggbb' -> number (particle colours repeat: parsed once). */
  static colour(css) { let n = PixiRenderer._colours.get(css); if (n === undefined) { n = css[0] === '#' ? parseInt(css.slice(1), 16) : 0xffffff; PixiRenderer._colours.set(css, n); } return n; }

  /** One recording as a sprite (anchor (ax, ay) is on device pixel (bx, by)); a building in front of the player gets the see-through filter.
   *  phased: painted at the anchor's own fraction of a device pixel (one picture per place: see StampCache.stamp), else one shared by every copy. */
  _placeStamp(r, ax, ay, bx, by, pool, phased, item, hole, ox, oy) {
    const s = this.camera.scale, e = this.stamps.stamp(r, ax, ay, pool, phased);
    if (!e) return;
    this._placed.push(e);                                                                                 // (what this item put down, for _keepMemo)
    const px = bx + e.ix, py = by + e.iy;
    let filters = null;
    if (hole) {                                                                                           // (a building in front of you: cut it away round you)
      const l = ox + px, t = oy + py, dx = Math.max(l - hole.x, 0, hole.x - (l + e.w)), dy = Math.max(t - hole.y, 0, hole.y - (t + e.h)) / hole.squash;
      if (dx * dx + dy * dy < hole.outer * hole.outer) { filters = this.seeThroughFilters; this._footprint(item); this._memoFailed = true; this.memos.delete(item); }   // (and drawn every frame while it is: kept afresh after)
    }
    this.itemPool.place(e.tex, px / s, py / s, e.w / s, e.h / s, filters);
  }

  /** Does this wall / building stand in front of the player with the player entirely behind it (not just off to one side)? Fences, gates and
   *  props (trees...) never count: you can see through them already. */
  _hidesPlayer(item, hole) {
    if (item.kind === 'structure') return item.depth > hole.depth && hole.wx < item.tx + 1 && hole.wy < item.ty + 1;
    if (item.kind !== 'built') return false;
    const def = StructureDefs[item.structure];
    return !(def && def.fence) && item.depth > hole.depth && hole.wx < item.box[2] && hole.wy < item.box[3];
  }

  /** A building tile that is cut away shows its footprint as black void on the ground (under the items), so you can see where you cannot walk. */
  _footprint(item) {
    if (item.kind !== 'structure' || item.o === OBJ.DOOR) return;
    const { tx, ty } = item;                                                         // (a Pixi shape, not paint on the ground canvas: that would send the whole screen-sized canvas to the GPU again every frame)
    this.voids.poly([isoX(tx, ty), isoY(tx, ty), isoX(tx + 1, ty), isoY(tx + 1, ty), isoX(tx + 1, ty + 1), isoY(tx + 1, ty + 1), isoX(tx, ty + 1), isoY(tx, ty + 1)]).fill(0x000000);
  }

  /** A saved picture a prop puts down (PixelProps put / shadow), in world pixels (x, y, w, h) through the recorder's current move-and-resize, as a sprite
   *  placed at once among the items: the drawing code does not record it, so a tree is found, not hashed and stamped. `lasting`: from a bounded set
   *  (a tree's trunk or crown, a bush), kept on the lasting pages like a grass clump; else (a shadow baked at this zoom) on the pages that are renewed.
   *  False (then it is drawn into the recording) under a turn, a mirror or anything else a sprite would not show. */
  _sink(key, c, x, y, w, h, lasting) {
    const rec = this.recorder, U = rec.U, a = rec.attrs;
    if (U[1] !== 0 || U[2] !== 0 || U[0] <= 0 || U[3] <= 0 || rec.clipped || a.globalAlpha !== 1 || a.globalCompositeOperation !== 'source-over' || a.filter !== 'none' || a.shadowBlur !== 0) return false;
    const tex = (lasting ? this.atlas : this._figAtlas()).texture(key, () => c);
    if (!tex) return false;
    const s = this.camera.scale, [ax, ay, bx, by] = this._sinkAt, X = U[0] * x + U[4], Y = U[3] * y + U[5], px = bx + Math.round((X - ax) * s), py = by + Math.round((Y - ay) * s);
    this.itemPool.place(tex, px / s, py / s, Math.round(U[0] * w * s) / s, Math.round(U[3] * h * s) / s);
    return true;
  }

  /** A pony or character as one sprite. One in marker colours (see paletteFilter.js) is recoloured once per frame and palette into the figure pages
   *  (a filter on each sprite would draw it through a texture of its own and break Pixi's batches). */
  _placeFigure(f, ax, ay, bx, by) {
    const s = this.camera.scale, lut = f.lut, tex = lut ? this._figAtlas().texture(f.frame.key + '#' + lut.key + (f.wash ? '|w' : ''), () => PixiRenderer.recolour(f.frame.make(), lut.make(), f.wash))
      : this._figAtlas().texture(f.frame.key, f.frame.make);
    if (!tex) return;
    const w = Math.round(f.dw * s), h = Math.round(f.dh * s), px = bx + Math.round((f.dx - ax) * s), py = by + Math.round((f.dy - ay) * s);
    if (f.mirror) this.itemPool.place(tex, (px + w) / s, py / s, -w / s, h / s);                  // (facing left: flipped)
    else this.itemPool.place(tex, px / s, py / s, w / s, h / s);
  }

  /** A frame in marker colours painted in a palette, as the palette-swap shader does it: a solid pixel rgb(slot, 254, 254) takes the palette's colour
   *  for that slot (ABGR words, SlotArt.lutOf), anything else stays; `wash` (the red hurt flash) mixes every pixel 55% towards red. A new canvas. */
  static recolour(frame, lut, wash) {
    const c = document.createElement('canvas'); c.width = frame.width; c.height = frame.height;
    const ctx = c.getContext('2d'); ctx.drawImage(frame, 0, 0);
    const img = ctx.getImageData(0, 0, c.width, c.height), px = new Uint32Array(img.data.buffer);
    for (let i = 0; i < px.length; i++) {
      let p = px[i];
      if ((p >>> 24) >= 253 && ((p >>> 8) & 0xffff) === 0xfefe) px[i] = p = lut[p & 255];           // (alpha over 0.99, green and blue 254)
      if (wash && (p >>> 24)) {
        const k = 1 - 0.55, r = Math.round((p & 255) * k + 255 * 0.55), g = Math.round(((p >>> 8) & 255) * k + 40 * 0.55), b = Math.round(((p >>> 16) & 255) * k + 40 * 0.55);
        px[i] = ((p >>> 24) << 24 | b << 16 | g << 8 | r) >>> 0;
      }
    }
    ctx.putImageData(img, 0, 0);
    return c;
  }

  /** The pages of full-colour figures (every frame of every pony met): 1024 pages (only what is added is sent to the GPU, and fewer pages mean fewer
   *  batches); started afresh at a frame's start once they pass 6 pages (24 MB), so they stay bounded. */
  _figAtlas() { return this.figAtlas || (this.figAtlas = new DynamicAtlas(1024)); }

  _endFrame() {
    if (!this._ready || this._lost) return;
    for (const b of this.blocks.values()) if (b.seen !== this.frameNo) b.sprite.visible = false;
    if (this.frameNo % 300 === 0) this._forgetBlocks();
    for (const p of [this.grassPool, this.itemPool, this.markerPool, this.namePool, this.strokePool]) p.end();
    this.atlas.flush(this.app.renderer); this.stamps.flush(this.app.renderer); if (this.figAtlas) this.figAtlas.flush(this.app.renderer);
    const cam = this.camera, s = cam.scale, ox = Math.round((cam.w / 2 - cam.x) * s), oy = Math.round((cam.h / 2 - cam.y) * s);
    for (const w of [this.worldA, this.worldB, this.worldC, this.worldD]) { w.scale.set(s); w.position.set(ox, oy); }                       // (= Camera.applyTransform)
    this.groundSprite.visible = this.groundDirty.dirty; this.overlaySprite.visible = this.overlayDirty.dirty;
    if (this.groundDirty.dirty) this.groundSprite.texture.source.update();
    if (this.overlayDirty.dirty) this.overlaySprite.texture.source.update();
    this._useLayer(this.groundCanvas, this.groundCtx);
    this.app.render();
  }

  /** After a lost WebGL context every texture is gone from the GPU: upload the pictures kept in canvases again. */
  _reupload() {
    for (const p of this.atlas.pages.concat(this.figAtlas ? this.figAtlas.pages : [])) p.dirty = true;
    for (const pool of Object.values(this.stamps.pools)) for (const p of pool.pages) p.dirty = true;
    for (const b of this.blocks.values()) { b.sprite.texture.source.update(); }
    this.groundSprite.texture.source.update(); this.overlaySprite.texture.source.update(); if (this.sky) this.sky.reupload();
    this.groundDirty.dirty = this.overlayDirty.dirty = true;
  }

  /** Free the textures of blocks not seen for ~10 s. */
  _forgetBlocks() {
    for (const [key, b] of this.blocks) {
      if (this.frameNo - b.seen < 600) continue;
      this.terrain.removeChild(b.sprite); b.sprite.destroy({ texture: true, textureSource: true }); this.blocks.delete(key);
    }
  }
}
