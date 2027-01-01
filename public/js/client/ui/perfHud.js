'use strict';
/* CLIENT - the frame-time panel (?perf=1): where each frame's time goes, measured live on the device you play on.
 * It wraps the game's main functions with timers and, twice a second, shows ms per frame for each part:
 *   frame     the time between frames (1000 / fps)
 *   js        the game's frame code (requestAnimationFrame); the server below runs on its own timer
 *   server    the solo server (all ticks, snapshots), and its three costliest systems
 *   draw      the world: ground, grass, items (their drawing code, by kind), sprite placing, texture uploads, the GPU hand-off
 *   ui        everything else in the frame code (buttons, bars, minimap, sounds)
 *   gap       frame - js - server: time the page did not spend in the game's code (GPU, compositor, the browser, or idle waiting for vsync)
 * If gap is large while js + server are small, the graphics card (or the browser compositing) is what holds the frame back, not the game's code.
 * Costs nothing unless ?perf is in the address. Tools: tools/diag-frames.js runs the same breakdown in headless Chromium. */
const PerfHud = {
  t: {}, n: {}, frames: 0, js: 0, since: 0, el: null,

  start() {
    if (this.el) return;
    const P = window.ponyscapes; if (!P) return;
    this.el = document.createElement('pre'); this.el.id = 'perfHud';
    this.el.style.cssText = 'position:fixed;left:4px;top:4px;z-index:50;margin:0;padding:6px 8px;background:rgba(20,14,30,.78);color:#fff;font:11px/1.3 ui-monospace,monospace;border-radius:6px;pointer-events:none;white-space:pre';
    document.body.appendChild(this.el);
    const R = P.renderer, S = P.adapter && P.adapter.server, G = P.game, self = this;
    const GL = GameLoop.prototype, frame = GL._frame;
    GL._frame = function (now) { const t0 = performance.now(); frame.call(this, now); self.js += performance.now() - t0; self.frames++; self._tick(); };
    this._wrap(R, 'render', 'draw');
    this._wrap(TerrainRenderer, 'draw', 'draw.ground'); this._wrap(GrassRenderer, 'draw', 'draw.grass');
    this._wrap(R, '_sortedWorldItems', 'draw.sort'); this._wrap(R, '_drawLighting', 'draw.light'); this._wrap(R, '_drawWeather', 'draw.weather'); this._wrap(R, '_drawEffects', 'draw.effects');
    if (R.app) { this._wrap(R.app, 'render', 'draw.gpu'); this._wrap(R, '_placeStamp', 'draw.place'); this._wrap(R, '_placeFigure', 'draw.place'); }
    if (R.stamps) this._wrap(R.stamps, 'flush', 'draw.upload'); if (R.atlas) this._wrap(R.atlas, 'flush', 'draw.upload');
    const di = R._drawItem;                                                          // item drawing code, by kind
    R._drawItem = function (item, now) { const t0 = performance.now(); try { return di.call(this, item, now); } finally { self._add('item.' + item.kind, performance.now() - t0); } };
    this._wrap(G, 'getRenderState', 'client'); this._wrap(G, 'streamWorld', 'client');
    if (P.adapter && P.adapter._pump) this._wrap(P.adapter, '_pump', 'server');
    if (S) { this._wrap(S, 'takeSnapshot', 'sim.snapshot'); for (const m of S.step.toString().matchAll(/this\.(\w+)\.update\(/g)) this._wrap(S[m[1]], 'update', 'sim.' + m[1]); for (const m of S.step.toString().matchAll(/this\.(_\w+Tick)\(/g)) this._wrap(S, m[1], 'sim.' + m[1]); }
  },

  _add(k, d) { this.t[k] = (this.t[k] || 0) + d; this.n[k] = (this.n[k] || 0) + 1; },
  _wrap(obj, name, label) {
    const f = obj && obj[name], self = this; if (typeof f !== 'function' || f.__perf) return;
    const g = function () { const t0 = performance.now(); try { return f.apply(this, arguments); } finally { self._add(label, performance.now() - t0); } };
    g.__perf = true; obj[name] = g;
  },

  _tick() {
    const now = performance.now(); if (!this.since) this.since = now;
    const wall = now - this.since; if (wall < 500) return;
    const f = this.frames || 1, v = k => (this.t[k] || 0) / f, ms = x => x.toFixed(1).padStart(5);
    const frame = wall / f, js = this.js / f, server = v('server'), draw = v('draw'), client = v('client');
    const drawParts = ['ground', 'grass', 'sort', 'place', 'upload', 'gpu', 'light', 'weather', 'effects'].map(k => [k, v('draw.' + k)]);
    const items = Object.keys(this.t).filter(k => k.startsWith('item.')).map(k => [k.slice(5), v(k), this.n[k] / f]).sort((a, b) => b[1] - a[1]);
    const itemMs = items.reduce((s, i) => s + i[1], 0);
    const sims = Object.keys(this.t).filter(k => k.startsWith('sim.')).map(k => [k.slice(4).replace(/^_/, ''), v(k)]).sort((a, b) => b[1] - a[1]).slice(0, 3);
    this.el.textContent =
      `fps ${(1000 / frame).toFixed(0)}   frame ${ms(frame)} ms\n` +
      `js    ${ms(js)}   (draw ${ms(draw)}, ui ${ms(Math.max(0, js - draw - client))})\n` +
      `server${ms(server)}   ${sims.map(s => s[0] + ' ' + s[1].toFixed(1)).join(', ')}\n` +
      `gap   ${ms(Math.max(0, frame - js - server))}   (GPU / browser / waiting)\n` +
      `draw: items ${itemMs.toFixed(1)}  ` + drawParts.filter(p => p[1] >= 0.05).map(p => p[0] + ' ' + p[1].toFixed(1)).join('  ') + '\n' +
      `items: ` + items.slice(0, 5).map(i => `${i[0]} ${i[1].toFixed(1)} (${i[2].toFixed(0)})`).join('  ');
    this.t = {}; this.n = {}; this.frames = 0; this.js = 0; this.since = now;
  },
};
