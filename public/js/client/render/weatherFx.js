'use strict';
/* CLIENT - the sky you see. WeatherFx keeps the weather layers the server sent (rain, wind, lightning, snow) and eases the ones it draws towards
 * them, then paints on top of the finished picture, in screen space: a grey veil under clouds, rain streaks slanted by the wind with splashes on
 * the ground, snowflakes, leaves blown about in a strong wind, and the white flash of lightning. It also tells the sound (weatherAudio.js) what is
 * happening, schedules each clap of thunder by how far the strike was, and answers "how far do things sway?" for the plants (sway()) and the
 * particles (Effects). Rooms and caves are shielded: no weather in a cave, a muffled and dimmer storm through a window. */
const WEATHER_RAMP = 0.12;                                                       // layers per second (the same as the server's: CONFIG.sim.weather.rampPerSecond)
const THUNDER_TILES_PER_SECOND = 14;                                              // how far thunder travels in a second, in game tiles
const GUST_LEAF_COLORS = { spring: ['#6fbf5a', '#9fd06a'], summer: ['#4f9a3c', '#78b24a'], autumn: ['#d9772a', '#c0502a', '#e8b13a'], winter: ['#b9a98a', '#8c7b5e'] };

class WeatherFx {
  constructor(game) {
    this.game = game; this.audio = null;
    this.cur = { rain: 0, wind: 0, lightning: 0, snow: 0, dir: 0 };              // what is drawn (eased)
    this.gust = 1;                                                              // the wind swells and drops around its strength
    this.t = 0; this.drops = []; this.flakes = []; this.leaves = []; this.splashes = []; this.pulses = []; this.thunders = [];
    this.flash = 0; this.w = 0; this.h = 0;
    Weather.view = this.cur;
    game.events.on('lightning', e => this.onLightning(e));
  }

  /** The wind as a push on the screen, left (-1) to right (+1), times its strength (and gusts). */
  windX() { const c = this.cur; return ((Math.cos(c.dir) - Math.sin(c.dir)) * Math.SQRT1_2) * c.wind * this.gust; }
  /** How far a plant leans, in pixels (a whole number, so a cached picture of it is only one of a few): `key` makes each plant sway on its own beat. */
  sway(key, now, amount = 3) {
    const c = this.cur; if (c.wind < 0.12) return 0;
    const k = typeof key === 'number' ? key : (String(key).length * 7 + (String(key).charCodeAt(0) | 0));
    const lean = this.windX() * amount * 0.9, flutter = Math.sin(now * 0.004 * (0.6 + c.wind) + k * 1.7) * amount * c.wind * 0.7;
    return Math.round(lean + flutter);
  }

  /* ---- lightning ---- */
  /** A strike at (wx, wy): the flash is at once (brighter and sharper the closer it is), the thunder follows by how far away it was. */
  onLightning(e) {
    const me = this.game.local; if (!me) return;
    const dist = Math.hypot(e.wx - me.x, e.wy - me.y), amp = clamp(1.15 - dist / 70, 0.3, 1);
    const kind = this.game.map.kind, shield = kind === 'cave' || kind === 'dungeon' ? 0 : kind === 'room' ? 0.35 : 1;      // a cave sees nothing; a room, a flicker at the window
    if (shield > 0) {
      this.pulses.push({ t0: this.t, amp: amp * shield, k: 9 });
      if (e.double) this.pulses.push({ t0: this.t + 0.14, amp: amp * shield * 0.7, k: 7 });
      this.pulses.push({ t0: this.t + 0.05, amp: amp * shield * 0.35, k: 3 });                                 // the afterglow
    }
    this.thunders.push({ at: this.t + clamp(dist / THUNDER_TILES_PER_SECOND, 0.25, 6), amp, dist });
  }

  /** Ease the layers and the flash by dt seconds, then tell the sound. */
  update(dt) {
    this.t += dt;
    const target = this.game.weather || this.cur, step = WEATHER_RAMP * dt;
    if (!this.started && this.game.weather) { this.started = true; Object.assign(this.cur, this.game.weather); }     // joining in the middle of a storm: it is already raging
    for (const k of Weather.LAYERS) { const d = (target[k] || 0) - this.cur[k]; this.cur[k] = Math.abs(d) <= step ? (target[k] || 0) : this.cur[k] + Math.sign(d) * step; }
    const dd = Weather.angleDiff(target.dir || 0, this.cur.dir); this.cur.dir += Math.abs(dd) <= step * 3 ? dd : Math.sign(dd) * step * 3;       // (the wind turns slowly)
    this.gust = 1 + Math.sin(this.t * 0.9) * 0.18 + Math.sin(this.t * 2.3 + 1) * 0.1 + Math.sin(this.t * 0.31) * 0.12;
    let flash = 0;
    this.pulses = this.pulses.filter(p => this.t - p.t0 < 1.2);
    for (const p of this.pulses) if (this.t >= p.t0) flash = Math.max(flash, p.amp * Math.exp(-(this.t - p.t0) * p.k));
    this.flash = flash;
    const kind = this.game.map.kind, indoors = kind === 'world' || kind === 'roundup' ? 0 : kind === 'room' ? 0.7 : 1;
    for (let i = this.thunders.length - 1; i >= 0; i--) {
      const th = this.thunders[i];
      if (this.t < th.at) continue;
      this.thunders.splice(i, 1);
      if (this.audio) this.audio.thunder(th.amp, indoors, th.dist);
    }
    if (this.audio) this.audio.update(this.cur, indoors, this.gust, dt);
  }

  /** Draw over the finished picture (ctx is the screen canvas; w and h its size in device pixels; dpr = device pixels per CSS pixel). `gpu` (a
   *  WeatherSprites, Pixi backend): the same pictures as sprites instead of paint on ctx, so no screen-sized canvas goes to the GPU every frame. */
  draw(ctx, w, h, dt, dpr = 1, camera = null, gpu = null) {
    this.update(dt);
    const c = this.cur, kind = this.game.map.kind;
    if (kind === 'cave' || kind === 'dungeon') return;
    const outdoors = kind === 'world' || kind === 'roundup';
    this.gpu = gpu; if (!gpu) ctx.setTransform(1, 0, 0, 1, 0, 0);
    if (outdoors) {
      const day = DayCycle.daylight(this.game.hour()), veil = Math.min(0.46, c.rain * 0.36 + c.snow * 0.12 + c.lightning * 0.14 + c.wind * 0.04) * (0.4 + 0.6 * day);
      if (veil > 0.005) { if (gpu) gpu.rect(0, 0, w, h, 0x222e46, +veil.toFixed(3)); else { ctx.fillStyle = `rgba(34,46,70,${veil.toFixed(3)})`; ctx.fillRect(0, 0, w, h); } }
      if (c.rain > 0.02) this._rain(ctx, w, h, dt, dpr, camera); else this.splashes.length = 0;
      if (c.snow > 0.02) this._snow(ctx, w, h, dt, dpr);
      if (c.wind > 0.35) this._leaves(ctx, w, h, dt, dpr);
    }
    const fl = Math.min(0.85, this.flash * 0.8).toFixed(3);
    if (this.flash > 0.01) { if (gpu) gpu.rect(0, 0, w, h, 0xe4ecff, +fl); else { ctx.fillStyle = `rgba(228,236,255,${fl})`; ctx.fillRect(0, 0, w, h); } }
  }

  /** Rain: streaks that fall faster and thicker as it gets heavier, slanted by the wind; splashes where they land. */
  _rain(ctx, w, h, dt, dpr, cam) {
    const c = this.cur, want = Math.min(520, Math.round(c.rain * 260 * (w * h) / (1280 * 720 * dpr * dpr))), slant = this.windX() * 0.55;
    while (this.drops.length < want) this.drops.push({ x: Math.random() * (w + h * 0.6) - h * 0.3, y: Math.random() * h, v: 0.8 + Math.random() * 0.5, len: 0.7 + Math.random() * 0.6 });
    if (this.drops.length > want) this.drops.length = want;
    const fall = (700 + c.rain * 600) * dpr, long = (9 + c.rain * 12) * dpr, gpu = this.gpu;
    const lw = Math.max(1, dpr * (c.rain > 0.6 ? 1.6 : 1.1)), alpha = (0.28 + c.rain * 0.3).toFixed(2);
    if (!gpu) { ctx.lineWidth = lw; ctx.strokeStyle = `rgba(196,218,242,${alpha})`; ctx.lineCap = 'round'; ctx.beginPath(); }
    for (const d of this.drops) {
      const vy = fall * d.v, vx = vy * slant;
      d.x += vx * dt; d.y += vy * dt;
      if (d.y > h) { if (cam && Math.random() < 0.35 && this.splashes.length < 90) this._splash(cam, d.x, h * (0.35 + Math.random() * 0.65)); d.y -= h + long; d.x = Math.random() * (w + h * 0.6) - h * 0.3; }
      if (gpu) gpu.streak(d.x, d.y, slant, long * d.len, lw, 0xc4daf2, +alpha);
      else { ctx.moveTo(d.x, d.y); ctx.lineTo(d.x - slant * long * d.len, d.y - long * d.len); }
    }
    if (!gpu) ctx.stroke();
    this._drawSplashes(ctx, dt, cam);
  }

  /** A splash lands on the ground at a screen spot: remember it in WORLD pixels (snapped to the art's pixel grid) so it stays put as the camera moves. */
  _splash(cam, sx, sy) {
    const s = cam.scale, offX = Math.round((cam.w / 2 - cam.x) * s), offY = Math.round((cam.h / 2 - cam.y) * s), PX = 1.25;
    this.splashes.push({ x: Math.round((sx - offX) / s / PX) * PX, y: Math.round((sy - offY) / s / PX) * PX, age: 0 });
  }

  /** Splashes as little pixel rings (a dot, then a small diamond, then a wider one), squashed to sit flat on the ground like the world's own art. */
  _drawSplashes(ctx, dt, cam) {
    this.splashes = this.splashes.filter(p => (p.age += dt) < 0.3);
    if (!cam || !this.splashes.length) return;
    const s = cam.scale, offX = Math.round((cam.w / 2 - cam.x) * s), offY = Math.round((cam.h / 2 - cam.y) * s), b = Math.max(1, Math.round(1.25 * s));
    const rings = [[[0, 0]], [[-1, 0], [1, 0], [0, -1], [0, 1]], [[-2, 0], [2, 0], [-1, -1], [1, -1], [-1, 1], [1, 1]]];
    const gpu = this.gpu; if (!gpu) ctx.fillStyle = 'rgba(214,232,250,.75)';
    for (const p of this.splashes) {
      const bx = Math.round(p.x * s) + offX, by = Math.round(p.y * s) + offY, ring = Math.min(2, Math.floor(p.age / 0.1));
      if (gpu) { gpu.image(gpu.ring(rings, ring, b), bx - 2 * b, by - b, 0xd6e8fa, 0.75); continue; }     // (the same squares, as one picture)
      for (const [dx, dy] of rings[ring]) ctx.fillRect(bx + dx * b, by + dy * b, b, b);
    }
    if (!gpu) ctx.globalAlpha = 1;
  }

  _snow(ctx, w, h, dt, dpr) {
    const c = this.cur, want = Math.min(420, Math.round(c.snow * 220 * (w * h) / (1280 * 720 * dpr * dpr))), drift = this.windX() * 170 * dpr;
    while (this.flakes.length < want) this.flakes.push({ x: Math.random() * w, y: Math.random() * h, s: 1.6 + Math.random() * 2.2, ph: Math.random() * 6.28, v: 0.6 + Math.random() * 0.7 });
    if (this.flakes.length > want) this.flakes.length = want;
    const gpu = this.gpu; if (!gpu) ctx.fillStyle = 'rgba(255,255,255,.85)';
    for (const f of this.flakes) {
      f.y += (50 + 55 * c.snow) * f.v * dpr * dt; f.x += (drift * f.v + Math.sin(this.t * 1.3 + f.ph) * 18 * dpr) * dt;
      if (f.y > h) { f.y = -4; f.x = Math.random() * w; } if (f.x > w + 4) f.x = -4; else if (f.x < -4) f.x = w + 4;
      if (gpu) gpu.soft(f.x, f.y, f.s * dpr, f.s * dpr, 0xffffff, 0.85); else ctx.fillRect(f.x, f.y, f.s * dpr, f.s * dpr);
    }
  }

  /** A strong wind carries leaves across the screen. */
  _leaves(ctx, w, h, dt, dpr) {
    const c = this.cur, want = Math.round((c.wind - 0.3) * 40), season = Seasons.at(this.game.clockTick).season.id, colors = GUST_LEAF_COLORS[season], dir = Math.sign(this.windX() || 1);
    while (this.leaves.length < want) this.leaves.push({ x: dir > 0 ? -10 : w + 10, y: Math.random() * h, ph: Math.random() * 6.28, v: 0.7 + Math.random() * 0.7, c: colors[(Math.random() * colors.length) | 0], s: 2 + Math.random() * 2 });
    if (this.leaves.length > want + 6) this.leaves.length = want + 6;
    const speed = (120 + Math.abs(this.windX()) * 520) * dpr;
    for (const l of this.leaves) {
      l.x += dir * speed * l.v * dt; l.y += (Math.sin(this.t * 3 + l.ph) * 50 + 22) * dpr * dt;
      if (l.x > w + 12 || l.x < -12 || l.y > h + 8) { l.x = dir > 0 ? -10 : w + 10; l.y = Math.random() * h; }
      const lw = l.s * dpr * (1.3 + Math.sin(this.t * 6 + l.ph) * 0.4);
      if (this.gpu) this.gpu.soft(l.x, l.y, lw, l.s * dpr, parseInt(l.c.slice(1), 16), 1); else { ctx.fillStyle = l.c; ctx.fillRect(l.x, l.y, lw, l.s * dpr); }
    }
  }
}

/** The Pixi backend's sky: the weather (and the fireflies) as pooled sprites on one layer, redrawn from the start each frame (begin, the pictures in
 *  painting order, end). Each call stands for one canvas call of the 2D path and looks the same: plain rects are tinted white squares; the
 *  anti-aliased bits (rain streaks, flakes, leaves, glows) use small smooth-scaled pictures drawn once by a 2D canvas. */
class WeatherSprites {
  constructor() {
    this.layer = new PIXI.Container(); this.pool = []; this.n = 0; this.streaks = new Map(); this.glows = new Map(); this.rings = new Map(); this.dying = []; this.dead = [];
    const c = document.createElement('canvas'); c.width = c.height = 4; const x = c.getContext('2d'); x.fillStyle = '#fff'; x.fillRect(1, 1, 2, 2);
    this.softTex = WeatherSprites._tex(c);                                          // a 2x2 white square in a clear border: smooth-scaled, its edges blend like the canvas's
  }
  static _tex(canvas) { return new PIXI.Texture({ source: new PIXI.CanvasSource({ resource: canvas, scaleMode: 'linear', autoGenerateMipmaps: false }) }); }

  begin() { this.n = 0; }
  /** After a lost WebGL context: send the pictures again. */
  reupload() { for (const t of [this.softTex, ...[...this.streaks.values()].map(s => s.base), ...this.glows.values(), ...this.rings.values()]) t.source.update(); }
  end() {
    for (let i = this.n; i < this.pool.length; i++) { const sp = this.pool[i]; if (!sp.visible) break; sp.visible = false; sp.texture = PIXI.Texture.WHITE; }
    for (const t of this.dead) t.destroy(true);                                     // (pictures replaced last frame: no sprite shows them any more)
    this.dead = this.dying; this.dying = [];
  }

  _next(tex, tint, alpha, blend) {
    let sp = this.pool[this.n];
    if (!sp) { sp = new PIXI.Sprite(tex); this.pool.push(sp); this.layer.addChild(sp); }
    this.n++;
    blend = blend || 'normal';
    if (sp.texture !== tex) sp.texture = tex;
    if (sp.wTint !== tint) { sp.tint = tint; sp.wTint = tint; }                    // (only what changed: setting a tint or a blend mode is not free)
    if (sp.wBlend !== blend) { sp.blendMode = blend; sp.wBlend = blend; }
    sp.visible = true; sp.alpha = alpha;
    return sp;
  }

  /** fillRect(x, y, w, h) in one colour. */
  rect(x, y, w, h, tint, alpha) { const sp = this._next(PIXI.Texture.WHITE, tint, alpha); sp.anchor.set(0, 0); sp.rotation = 0; sp.position.set(x, y); sp.width = w; sp.height = h; }
  /** fillRect at a fraction of a pixel (flakes, leaves): the soft square, twice the size (its clear border), so the same amount of colour lands. */
  soft(x, y, w, h, tint, alpha) { const sp = this._next(this.softTex, tint, alpha); sp.anchor.set(0, 0); sp.rotation = 0; sp.position.set(x - w / 2, y - h / 2); sp.width = w * 2; sp.height = h * 2; }
  /** A picture drawn once (a splash ring) at whole pixel (x, y), its own size. */
  image(tex, x, y, tint, alpha) { const sp = this._next(tex, tint, alpha); sp.anchor.set(0, 0); sp.rotation = 0; sp.position.set(x, y); sp.scale.set(1, 1); }
  /** The stroke from (x, y) up to (x - slant * len, y - len), `lw` wide with round ends: a picture of a straight-up streak, turned. */
  streak(x, y, slant, len, lw, tint, alpha) {
    const full = len * Math.hypot(1, slant), L = Math.max(1, Math.round(full)), tex = this._streak(lw, L), sp = this._next(tex, tint, alpha);
    sp.anchor.set(0.5, tex.bottom); sp.position.set(x, y); sp.rotation = -Math.atan(slant); sp.scale.set(1, full / L);
  }
  /** A filled circle added onto what is below ('lighter'). */
  glow(x, y, r, tint, alpha) {
    const tex = this._glow(r), sp = this._next(tex, tint, alpha, 'add'); sp.anchor.set(0.5, 0.5); sp.rotation = 0; sp.position.set(x, y); sp.scale.set(1, 1);
  }

  /** The streak pictures: one strip canvas per width with every length side by side (so they batch); drawn again longer when a longer one is asked for. */
  _streak(lw, L) {
    let s = this.streaks.get(lw);
    if (!s || L > s.max) {
      const max = Math.max(L, s ? s.max : 0, 40), pad = 2 + Math.ceil(lw / 2), col = Math.ceil(lw) + 4, c = document.createElement('canvas');
      c.width = col * max; c.height = max + pad * 2;
      const x = c.getContext('2d'); x.strokeStyle = '#fff'; x.lineWidth = lw; x.lineCap = 'round'; x.beginPath();
      for (let l = 1; l <= max; l++) { const cx = (l - 1) * col + col / 2; x.moveTo(cx, pad + max - l); x.lineTo(cx, pad + max); }
      x.stroke();
      if (s) this.dying.push(s.base);
      const base = WeatherSprites._tex(c);
      s = { max, base, tex: [] }; this.streaks.set(lw, s);
      for (let l = 1; l <= max; l++) { const t = new PIXI.Texture({ source: base.source, frame: new PIXI.Rectangle((l - 1) * col, max - l, col, l + pad * 2) }); t.bottom = (l + pad) / (l + pad * 2); s.tex[l] = t; }
    }
    return s.tex[L];
  }
  /** Splash ring `i` of `rings` (squares of b pixels, offsets -2..2 by -1..1) as a picture 5b x 3b. */
  ring(rings, i, b) {
    const k = b * 4 + i; let t = this.rings.get(k);
    if (!t) {
      const c = document.createElement('canvas'); c.width = 5 * b; c.height = 3 * b; const x = c.getContext('2d'); x.fillStyle = '#fff';
      for (const [dx, dy] of rings[i]) x.fillRect((dx + 2) * b, (dy + 1) * b, b, b);
      t = new PIXI.Texture({ source: new PIXI.CanvasSource({ resource: c, scaleMode: 'nearest', autoGenerateMipmaps: false }) }); this.rings.set(k, t);
    }
    return t;
  }
  _glow(r) {
    const k = Math.round(r * 100); let t = this.glows.get(k);
    if (!t) {
      const size = Math.ceil(r * 2) + 4, c = document.createElement('canvas'); c.width = c.height = size;
      const x = c.getContext('2d'); x.fillStyle = '#fff'; x.beginPath(); x.arc(size / 2, size / 2, r, 0, 6.2832); x.fill();
      t = WeatherSprites._tex(c); this.glows.set(k, t);
      if (this.glows.size > 16) { const [old, ot] = this.glows.entries().next().value; if (old !== k) { this.dying.push(ot); this.glows.delete(old); } }   // (the camera zoomed: forget the oldest)
    }
    return t;
  }
}
