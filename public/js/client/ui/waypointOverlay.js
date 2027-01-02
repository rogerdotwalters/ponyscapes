'use strict';
/* CLIENT - on-screen waypoints. A canvas laid over the game (screen space, under the buttons) draws, for every active quest (shared/waypoints.js: quests,
 * adventures, shapeshifter attacks) and the one place picked on the Map (WaypointPrefs.target), a dashed line from your pony or feet to the place, with a pin and a label ("Eggs for the Oven - 23") where it is. A place off screen gets
 * the line up to the edge of the view and an arrow there instead. Nothing else gets a guide: the screen stays clear. A picked place you reach is let go a moment later.
 * A far PLACE (picked on the Map, or where a quest sends you) gets a ROUTE instead of a straight line, like a GPS: a path along the roads and through the
 * towns (shared/roadRoute.js), drawn from your feet, shortening as you go, found again if you wander off it. No turn-by-turn: just the path to follow.
 * A picked place's route is dashed; a quest's is a trail of glowing beads and stars. Someone who walks about (a pony to talk to, your adventure friends,
 * a lost cub: `follow`) keeps the straight guide. */
const WAYPOINT_STORAGE_KEY = 'ponyscapes.waypoints.v2';

/** The one place you picked on the Map to be guided to (tap its picture; tap it again to stop), kept in this browser. Quests are always guided. */
class WaypointPrefs {
  constructor() { this.target = null; this._load(); }
  _load() {
    try {
      const raw = JSON.parse(localStorage.getItem(WAYPOINT_STORAGE_KEY) || 'null'), t = raw && raw.target;
      if (t && Number.isFinite(t.x) && Number.isFinite(t.y) && typeof t.id === 'string') this.target = t;
    } catch (e) { /* none */ }
  }
  _save() { try { localStorage.setItem(WAYPOINT_STORAGE_KEY, JSON.stringify({ target: this.target })); } catch (e) { /* kept for this visit only */ } }
  /** Guide to this place (a waypoint or map place: { id, x, y, label, icon, color, near }), or to nothing (null). */
  setTarget(p) {
    this.target = p ? { id: p.id, x: p.x, y: p.y, label: p.label || '', icon: p.icon || p.glyph || '\u{1F4CD}', color: p.color || '#ffd24a', near: p.near || 0, sub: p.sub || '' } : null;
    this._save();
  }
  isTarget(id) { return !!this.target && this.target.id === id; }
  /** The road route to a place (`wp`: the picked place, where it is now) from `me`, like a GPS: { pts: world points from you along the roads to it, left:
   *  how far that is } or null (near enough to go straight, or no way found). Found once and kept; found again when the place moves or you wander more
   *  than a few tiles off it (not more than once in 1.5 s). The part you have walked is cut off. */
  route(game, me, wp, now = performance.now()) {
    const terrain = game.worldMap && game.worldMap.terrain; if (typeof RoadRoute === 'undefined' || !terrain || !wp) return null;
    const all = this.routes || (this.routes = {}), key = Math.round(wp.x) + ',' + Math.round(wp.y), R = all[wp.id], same = R && R.key === key;
    let path = same ? R.path : undefined;
    const off = path ? WaypointOverlay.nearOn(path, me.x, me.y) : null, far = Math.hypot(wp.x - me.x, wp.y - me.y) >= ROAD_ROUTE.minDist;
    if ((path === undefined || (off && off.d > 6) || (path === null && far)) && !(same && now - R.at < 1500)) {
      if (now - (this.lastFind || -1e9) < 250 && path === undefined) return null;                // (one new search at a time: the others wait a moment, straight meanwhile)
      path = RoadRoute.find(terrain, me, wp); all[wp.id] = { key, path, at: now }; this.lastFind = now;
      if (wp.id === (this.target && this.target.id)) this.rt = all[wp.id];
    }
    if (!path) return null;
    const n = WaypointOverlay.nearOn(path, me.x, me.y), pts = [[me.x, me.y], [n.x, n.y]].concat(path.slice(n.i + 1));
    let left = 0; for (let i = 1; i < pts.length; i++) left += Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]);
    return { pts, left };
  }
}

class WaypointOverlay {
  constructor({ game, camera, prefs }) {
    this.game = game; this.camera = camera; this.prefs = prefs;
    const canvas = this.canvas = document.createElement('canvas');
    canvas.id = 'waypointLayer'; canvas.setAttribute('aria-hidden', 'true');
    document.body.appendChild(canvas);
    this.ctx = canvas.getContext('2d'); this.w = this.h = 0; this.dpr = 1;
  }

  _fit() {
    const w = window.innerWidth, h = window.innerHeight, dpr = Math.min(window.devicePixelRatio || 1, 2);
    if (w === this.w && h === this.h && dpr === this.dpr) return;
    this.w = w; this.h = h; this.dpr = dpr; this.canvas.width = Math.round(w * dpr); this.canvas.height = Math.round(h * dpr); this.blank = true;   // (a resized canvas starts empty)
  }
  /** Wipe the layer, unless it is already empty (a whole-screen clear each frame costs even when nothing is on it). */
  _clear() {
    if (this.blank) return;
    this.ctx.setTransform(1, 0, 0, 1, 0, 0); this.ctx.clearRect(0, 0, this.canvas.width, this.canvas.height); this.blank = true;
  }

  /** Where a world spot is on the screen, in CSS pixels (the camera follows the player in iso space). */
  toScreen(wx, wy, lift = 0) {
    const cam = this.camera, z = cam.zoom;
    return [(isoX(wx, wy) - cam.x + cam.w / 2) * z, (isoY(wx, wy) - lift - cam.y + cam.h / 2) * z];
  }

  /** The point where the ray from (x0, y0) through (x1, y1) leaves the rectangle (a point inside it). */
  static exit(x0, y0, x1, y1, left, top, right, bottom) {
    const dx = x1 - x0, dy = y1 - y0;
    let t = Infinity;
    if (dx > 0) t = Math.min(t, (right - x0) / dx); else if (dx < 0) t = Math.min(t, (left - x0) / dx);
    if (dy > 0) t = Math.min(t, (bottom - y0) / dy); else if (dy < 0) t = Math.min(t, (top - y0) / dy);
    return [x0 + dx * t, y0 + dy * t];
  }

  /** One frame. `now` in ms. */
  draw(now) {
    this._fit();
    const ctx = this.ctx, g = this.game, me = g.local;
    this._clear();
    if (!me || !g.worldMap || g.grid || g.map.kind !== 'world' || !this.camera.w) return;
    const all = Waypoints.collect(g), list = all.filter(wp => wp.group === 'quest'), T = this.prefs && this.prefs.target;
    if (T && !list.some(wp => wp.id === T.id)) {                                                  // the place you picked on the Map (where it is now, if it is a waypoint)
      const live = all.find(wp => wp.id === T.id), wp = live ? Object.assign({}, live, { color: T.color }) : T;
      list.push(wp);
      if (Math.hypot(wp.x - me.x, wp.y - me.y) <= (wp.near || Waypoints.ARRIVED)) { if (!this.arrivedAt) this.arrivedAt = now; else if (now - this.arrivedAt > 4000) { this.prefs.setTarget(null); this.arrivedAt = 0; } }
      else this.arrivedAt = 0;
    }
    if (!list.length) return;
    ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0); this.blank = false;
    const [px, py] = this.toScreen(me.x, me.y, 8), pad = 26, top = 70, bottom = this.h - 90;     // (room kept for the bars at the top and the buttons below)
    list.sort((a, b) => Math.hypot(b.x - me.x, b.y - me.y) - Math.hypot(a.x - me.x, a.y - me.y));          // far ones first: the near ones are drawn on top
    const labels = [];
    for (const wp of list) {
      const dist = Math.hypot(wp.x - me.x, wp.y - me.y), arrived = dist <= (wp.near || Waypoints.ARRIVED), [tx, ty] = this.toScreen(wp.x, wp.y, 4);
      const inside = tx > pad && tx < this.w - pad && ty > top && ty < bottom;
      let ex = tx, ey = ty;
      if (!inside) [ex, ey] = WaypointOverlay.exit(px, py, tx, ty, pad, top, this.w - pad, bottom);
      const R = !arrived && !wp.follow ? this.prefs.route(this.game, me, wp, now) : null, route = R && R.pts;
      if (route) {                                                                              // along the roads: the path, and an arrow where it leaves the screen
        this.routeLeft = R.left;
        const pts = route.map(([x, y]) => this.toScreen(x, y, 4)); pts[0] = [px, py];
        const out = this._path(ctx, pts, wp.color, now, pad, top, this.w - pad, bottom, wp.group === 'quest');
        if (out) { ex = out[0]; ey = out[1]; }
        if (inside && !out) this._pin(ctx, tx, ty, wp, now, arrived);
        else this._arrow(ctx, ex, ey, out ? out[2] : Math.atan2(ty - py, tx - px), wp);
        labels.push({ wp, x: ex, y: ey, inside: inside && !out, dist: this.routeLeft, arrived });
        continue;
      }
      if (!arrived) this._line(ctx, px, py, ex, ey, wp.color, now);
      if (inside) this._pin(ctx, tx, ty, wp, now, arrived);
      else this._arrow(ctx, ex, ey, Math.atan2(ty - py, tx - px), wp);
      labels.push({ wp, x: ex, y: ey, inside, dist, arrived });
    }
    const slim = this.h <= 520 && document.body.classList.contains('adv');                         // (a phone on an adventure: the card at the top already says it, so its label goes)
    for (const l of labels) if (!(slim && l.wp.id === 'adv')) this._label(ctx, l);
  }

  /** The nearest point on a path to (x, y): { i: the segment, x, y, d }. */
  static nearOn(path, x, y) {
    let best = { i: 0, x: path[0][0], y: path[0][1], d: Infinity };
    for (let i = 0; i < path.length - 1; i++) {
      const [ax, ay] = path[i], [bx, by] = path[i + 1], L2 = (bx - ax) ** 2 + (by - ay) ** 2 || 1, t = Math.max(0, Math.min(1, ((x - ax) * (bx - ax) + (y - ay) * (by - ay)) / L2));
      const qx = ax + (bx - ax) * t, qy = ay + (by - ay) * t, d = Math.hypot(x - qx, y - qy);
      if (d < best.d) best = { i, x: qx, y: qy, d };
    }
    return best;
  }
  /** A route on the screen: a soft wide band and marching dashes along it, up to where it leaves the view. Returns [x, y, angle] there, or null when it all fits. */
  _path(ctx, pts, color, now, left, top, right, bottom, quest = false) {
    let cut = null, upto = pts.length;
    for (let i = 1; i < pts.length; i++) {
      const [x, y] = pts[i];
      if (x < left || x > right || y < top || y > bottom) { const [ax, ay] = pts[i - 1], e = WaypointOverlay.exit(ax, ay, x, y, left, top, right, bottom); cut = [e[0], e[1], Math.atan2(y - ay, x - ax)]; upto = i; break; }
    }
    const show = pts.slice(0, upto); if (cut) show.push([cut[0], cut[1]]);
    if (show.length < 2) return cut;
    ctx.lineCap = 'round'; ctx.lineJoin = 'round';
    if (quest) { WaypointOverlay.beads(ctx, show, color, now); return cut; }
    ctx.globalAlpha = 0.28; ctx.strokeStyle = color; ctx.lineWidth = 14; ctx.beginPath(); show.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y))); ctx.stroke(); ctx.globalAlpha = 1;
    const dash = 9, gap = 8, step = dash + gap, off = (now / 28) % step;
    for (const [width, style] of [[5, 'rgba(10,18,28,.55)'], [2.6, color]]) {
      ctx.lineWidth = width; ctx.strokeStyle = style; ctx.setLineDash([dash, gap]); ctx.lineDashOffset = -off;
      ctx.beginPath(); show.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y))); ctx.stroke();
    }
    ctx.setLineDash([]); ctx.lineDashOffset = 0;
    return cut;
  }

  /** A quest's route: a soft glow with beads that march along it, a little star every few beads. */
  static beads(ctx, pts, color, now) {
    ctx.globalAlpha = 0.22; ctx.strokeStyle = color; ctx.lineWidth = 16; ctx.beginPath(); pts.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y))); ctx.stroke(); ctx.globalAlpha = 1;
    const step = 18, off = (now / 40) % (step * 4);
    let s = off - step * 4, k = 0;
    for (let i = 1; i < pts.length; i++) {
      const [ax, ay] = pts[i - 1], [bx, by] = pts[i], L = Math.hypot(bx - ax, by - ay);
      for (; s < L; s += step, k++) {
        if (s < 14) continue;
        const x = ax + (bx - ax) * s / L, y = ay + (by - ay) * s / L, star = k % 4 === 0;
        ctx.fillStyle = color; ctx.strokeStyle = 'rgba(10,18,28,.75)'; ctx.lineWidth = 1.6; ctx.beginPath();
        if (star) { for (let j = 0; j < 10; j++) { const r = j % 2 ? 2.6 : 6.5, a = -Math.PI / 2 + j * Math.PI / 5; ctx.lineTo(x + Math.cos(a) * r, y + Math.sin(a) * r); } ctx.closePath(); }
        else ctx.arc(x, y, 3.3, 0, Math.PI * 2);
        ctx.fill(); ctx.stroke();
      }
      s -= L;
    }
  }

  /** A dashed line that marches toward the place: dark underneath so it reads on grass, sand and water. */
  _line(ctx, x0, y0, x1, y1, color, now) {
    const len = Math.hypot(x1 - x0, y1 - y0);
    if (len < 24) return;
    const ux = (x1 - x0) / len, uy = (y1 - y0) / len, dash = 9, gap = 8, step = dash + gap, off = (now / 28) % step;
    ctx.lineCap = 'round';
    for (const [width, style, a] of [[5, 'rgba(10,18,28,.55)', 1], [2.6, color, 0.95]]) {
      ctx.lineWidth = width; ctx.strokeStyle = style; ctx.beginPath();
      for (let s = off - step; s < len; s += step) {
        const a0 = Math.max(s, 16), a1 = Math.min(s + dash, len - 4);                       // (it leaves your feet and stops short of the pin)
        if (a1 <= a0) continue;
        ctx.moveTo(x0 + ux * a0, y0 + uy * a0); ctx.lineTo(x0 + ux * a1, y0 + uy * a1);
      }
      ctx.stroke();
    }
  }

  /** A pin: a bobbing teardrop with the group's glyph, a ring on the ground beneath it. */
  _pin(ctx, x, y, wp, now, arrived) {
    const bob = Math.sin(now / 280 + wp.x) * 3, r = 11, ring = 1 + 0.25 * Math.sin(now / 350);
    ctx.save(); ctx.translate(x, y);
    ctx.strokeStyle = wp.color; ctx.globalAlpha = 0.7; ctx.lineWidth = 2; ctx.beginPath(); ctx.ellipse(0, 6, 15 * ring, 7 * ring, 0, 0, Math.PI * 2); ctx.stroke(); ctx.globalAlpha = 1;
    ctx.translate(0, -16 + bob);
    ctx.fillStyle = wp.color; ctx.strokeStyle = 'rgba(10,18,28,.9)'; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.arc(0, 0, r, Math.PI * 0.8, Math.PI * 0.2 + Math.PI * 2); ctx.lineTo(0, r + 9); ctx.closePath(); ctx.fill(); ctx.stroke();
    ctx.fillStyle = 'rgba(10,18,28,.9)'; ctx.font = wp.icon ? '13px sans-serif' : '900 14px Nunito, sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText(wp.icon || wp.glyph, 0, 1);
    ctx.restore();
  }

  /** An arrow on the edge of the view, pointing out at the place. */
  _arrow(ctx, x, y, angle, wp) {
    ctx.save(); ctx.translate(x, y); ctx.rotate(angle);
    ctx.fillStyle = wp.color; ctx.strokeStyle = 'rgba(10,18,28,.9)'; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.moveTo(13, 0); ctx.lineTo(-8, -10); ctx.lineTo(-3, 0); ctx.lineTo(-8, 10); ctx.closePath(); ctx.fill(); ctx.stroke();
    ctx.restore();
  }

  /** "Eggs for the Oven  23" in a dark tag beside the pin (above it) or the edge arrow (inward of it). */
  _label(ctx, { wp, x, y, inside, dist, arrived }) {
    const text = arrived ? `${wp.label}: you are here` : `${wp.label}  ${Math.round(dist)}`, sub = !arrived && wp.sub ? wp.sub : '';
    ctx.font = '800 13px Nunito, sans-serif'; ctx.textBaseline = 'middle';
    const w1 = ctx.measureText(text).width; ctx.font = '700 12px Nunito, sans-serif';
    const w2 = sub ? ctx.measureText(sub).width : 0, w = Math.max(w1, w2) + 12, h = sub ? 30 : 17;
    let lx = x - w / 2, ly = inside ? y - 56 - h / 2 : y - h / 2;
    if (!inside) { const cx = this.w / 2, cy = this.h / 2, d = Math.hypot(cx - x, cy - y) || 1; lx += (cx - x) / d * (w / 2 + 20); ly += (cy - y) / d * (h / 2 + 14); }
    lx = Math.max(4, Math.min(this.w - w - 4, lx)); ly = Math.max(4, Math.min(this.h - h - 4, ly));
    ctx.fillStyle = 'rgba(10,18,28,.82)'; ctx.strokeStyle = wp.color; ctx.lineWidth = 1.2;
    ctx.beginPath(); if (ctx.roundRect) ctx.roundRect(lx, ly, w, h, 6); else ctx.rect(lx, ly, w, h); ctx.fill(); ctx.stroke();
    ctx.textAlign = 'center'; ctx.fillStyle = wp.color; ctx.font = '800 13px Nunito, sans-serif'; ctx.fillText(text, lx + w / 2, ly + (sub ? 9 : h / 2 + 0.5));
    if (sub) { ctx.fillStyle = '#e9eef5'; ctx.font = '700 12px Nunito, sans-serif'; ctx.fillText(sub, lx + w / 2, ly + 21); }
  }
}
