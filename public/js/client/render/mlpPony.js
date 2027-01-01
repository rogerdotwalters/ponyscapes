'use strict';
/* CLIENT - the show-style pony (pixelPony.js draws every view with it): the side view (mirrored for 'left'), the front ('down') and the back ('up'),
 * standing, trotting or flying (wings spread and beating).
 * A 64 x 64 sprite, designed in a 104 x 100 space and rasterised down: big round head and eye, short snout, sturdy legs, hair as ribbons with the colours
 * running along each lock as stripes. Everything is painted into a colour / part buffer, then outlined in a darker shade of each part's own colour
 * (a part touching empty space, or a part drawn before it). Hair styles: 'straight', 'swoop' (straight with big curls), 'curly', 'spiky'.
 *   MlpPony.render(spec) -> a 64 x 64 canvas. spec: { coat, mane: [hex], tail: [hex] (defaults to mane), wings, horn, sex: 'f'|'m', maneStyle, eye,
 *     mark: { rows, colors } (one letter a colour; '.' is coat), blink, frame: { a, b, lift: [farFront, farHind, nearFront, nearHind], bob, sway },
 *     view: 'right' | 'down' (facing the camera) | 'up' (facing away), flying, wing (the wingbeat: radians above level), dress: { style, color, trim },
 *     crown: { style, color, gem } (a wardrobe crown: crown / royal, tiara, circlet or spiked, between the ears)
 *     (style 'armor': plate barding and a plumed helmet, the town guards' kit), shifter (a Shapeshifter's true shape: glowing slit eyes, a jagged horn and
 *     mouth, a mottled coat), hornColor, stripes (a zebra: the stripes' colour, banded across the coat) }
 *   MlpPony.GROUND_ROW: the sprite row the hooves stand on; MlpPony.MARK7: the 7 x 7 cutie marks that have show-style art. */
const MlpPony = (() => {
  const W = 64, H = 64, DW = 104, DH = 100, S = W / DW, OY = H - DH * S, GROUND = 94, HEAD = 0.86;   // (HEAD: the head's size, against the body)   // design space 104 x 100, drawn onto a 64 x 64 grid
  const hex = c => { if (c[0] !== '#') return c.match(/\d+/g).slice(0, 3).map(Number); const n = parseInt(c.slice(1), 16); return [n >> 16, (n >> 8) & 255, n & 255]; };   // '#rrggbb' or 'rgb(r,g,b)'
  const css = ([r, g, b]) => '#' + [r, g, b].map(v => Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, '0')).join('');
  const shade = (c, k) => css(hex(c).map(v => v * k));
  const light = (c, k) => css(hex(c).map(v => v + (255 - v) * k));
  const mix = (a, b, k) => { const A = hex(a), B = hex(b); return css(A.map((v, i) => v + (B[i] - v) * k)); };
  const tones = c => ({ b: c, l: light(c, 0.32), h: light(c, 0.13), m: shade(c, 0.9), d: shade(c, 0.8), o: shade(c, 0.5) });
  /** Each dress style's cut: [the hem's height in the design space (the ground is 94), how far the skirt flares]. */
  const DRESS_CUT = { ball: [88, 9], gala: [88, 9], star: [88, 9], scaled: [84, 6], sundress: [80, 5], party: [80, 6], flower: [81, 5], tutu: [76, 11], tunic: [77, 1], doublet: [75, 1], hunter: [76, 1], suit: [75, 0], armor: [78, 1] };

  function canvasBuf() {
    const col = new Array(W * H).fill(null), part = new Int16Array(W * H).fill(-1), edge = new Array(W * H).fill(null);
    let z = 0;
    const B = {
      col, part, edge,
      next() { return ++z; },
      set(x, y, c, p, o) { [x, y] = fwd(B, x, y); B.setT(x * S, y * S + OY, c, p, o); },
      setT(x, y, c, p, o) { x = Math.round(x); y = Math.round(y); if (x < 0 || y < 0 || x >= W || y >= H || !c) return; const i = y * W + x; col[i] = c; part[i] = p; edge[i] = o; },
      get(x, y) { if (x < 0 || y < 0 || x >= W || y >= H) return null; return col[y * W + x]; },
    };
    return B;
  }
  /** B.xf = { cx, cy, k }: everything drawn while it is set is scaled by k about (cx, cy), in design space. The head, its hair, eyes, horn and helmet
   *  are drawn through it, so the head's size is one number (HEAD) and every part of it stays where it belongs. */
  const fwd = (B, x, y) => (B.xf ? [B.xf.cx + (x - B.xf.cx) * B.xf.k, B.xf.cy + (y - B.xf.cy) * B.xf.k] : [x, y]);
  /** Fill every pixel for which inside(x+.5,y+.5) is true; colour(x,y,ny) picks the shade; o is the outline colour of this part. */
  function fill(B, bbox, inside, colour, o, p = B.next()) {
    const f = B.xf;
    if (f) {                                                                                          // (scaled: test and colour each pixel at the point it came from)
      const inv = (x, y) => [f.cx + (x - f.cx) / f.k, f.cy + (y - f.cy) / f.k], ins = inside, col = colour;
      bbox = [...fwd(B, bbox[0], bbox[1]), ...fwd(B, bbox[2], bbox[3])];
      inside = (x, y) => ins(...inv(x, y));
      colour = (px, py, ny) => { const [X, Y] = inv((px + 0.5) / S, (py + 0.5 - OY) / S); return col(Math.round(X * S - 0.5), Math.round(Y * S + OY - 0.5), ny); };
    }
    const x0 = Math.floor(bbox[0] * S), y0 = Math.floor(bbox[1] * S + OY), x1 = Math.ceil(bbox[2] * S), y1 = Math.ceil(bbox[3] * S + OY);
    const ys = {};
    for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) if (inside((x + 0.5) / S, (y + 0.5 - OY) / S)) (ys[x] || (ys[x] = [])).push(y);
    for (const x in ys) { const list = ys[x], top = list[0], bot = list[list.length - 1]; for (const y of list) B.setT(+x, y, colour(+x, y, (y - top) / Math.max(1, bot - top)), p, o); }
    return p;
  }
  const ellipse = (cx, cy, rx, ry) => [[cx - rx - 1, cy - ry - 1, cx + rx + 1, cy + ry + 1], (x, y) => ((x - cx) / rx) ** 2 + ((y - cy) / ry) ** 2 <= 1];
  const union = (...shapes) => [[Math.min(...shapes.map(s => s[0][0])), Math.min(...shapes.map(s => s[0][1])), Math.max(...shapes.map(s => s[0][2])), Math.max(...shapes.map(s => s[0][3]))], (x, y) => shapes.some(s => s[1](x, y))];
  const poly = pts => [[Math.min(...pts.map(p => p[0])), Math.min(...pts.map(p => p[1])), Math.max(...pts.map(p => p[0])), Math.max(...pts.map(p => p[1]))], (x, y) => {
    let inn = false; for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) { const [xi, yi] = pts[i], [xj, yj] = pts[j]; if ((yi > y) !== (yj > y) && x < (xj - xi) * (y - yi) / (yj - yi) + xi) inn = !inn; } return inn; }];
  const shaded = (t, lit = 0.18, dark = 0.8) => (x, y, ny) => ny < lit ? t.l : ny > dark ? t.d : t.b;
  /** Rounded form shading for a body or a head, lit from above: a bright rim, the coat, a soft highlight where a muscle catches the light (hl: ellipses
   *  in design space: the haunch, the shoulder, the brow), a half-shadow as the form turns under, and the shadowed underside. */
  const form = (t, hl = [], lit = 0.12, half = 0.66, dark = 0.84) => (px, py, ny) => {
    if (ny < lit) return t.l;
    if (ny > dark) return t.d || t.b;
    if (ny > half) return t.m || t.d || t.b;
    const X = (px + 0.5) / S, Y = (py + 0.5 - OY) / S;
    for (const [cx, cy, rx, ry] of hl) if (((X - cx) / rx) ** 2 + ((Y - cy) / ry) ** 2 < 1) return t.h || t.l;
    return t.b;
  };
  /** A cutie mark: one pixel per letter, in its own colours, no outline. */
  function mark(B, rows, x0, y0, colors) {
    const p = B.next();
    rows.forEach((r, j) => [...r].forEach((ch, i) => { const c = colors[ch]; if (!c) return; B.setT(Math.round(x0 * S) + i, Math.round(y0 * S + OY) + j, c, p, c); }));
  }

  /** A lock of hair as a RIBBON: a cubic bezier swept with a width w0 -> w1. Every pixel knows how far along (t) and how far across (u, -1..1) it is, so
   *  the mane's colours run as STRIPES along the lock (`bands`: colour indices from one edge to the other), a shine streak follows its curve, and its
   *  edges darken so two locks side by side read as two. */
  const rib = { gen: 0, D: new Float64Array(W * H), U: new Float64Array(W * H), T: new Float64Array(W * H), seen: new Int32Array(W * H), list: new Int32Array(W * H) };   // ribbon()'s scratch
  function ribbon(B, p0, p1, p2, p3, w0, w1, manes, bands, p, bulge = 0, full = 0, soft = false) {
    if (B.xf) { [p0, p1, p2, p3] = [p0, p1, p2, p3].map(q => fwd(B, q[0], q[1])); w0 *= B.xf.k; w1 *= B.xf.k; full *= B.xf.k; }
    const steps = 120, gen = ++rib.gen, { D, U, T, seen, list } = rib; let count = 0;            // (each pixel's best so far, in typed arrays: no objects made per pixel)
    const at = t => { const u = 1 - t; return [u * u * u * p0[0] + 3 * u * u * t * p1[0] + 3 * u * t * t * p2[0] + t * t * t * p3[0], u * u * u * p0[1] + 3 * u * u * t * p1[1] + 3 * u * t * t * p2[1] + t * t * t * p3[1]]; };
    for (let s = 0; s <= steps; s++) {
      const t = s / steps, [x, y] = at(t), [xa, ya] = at(Math.max(0, t - 0.01)), [xb, yb] = at(Math.min(1, t + 0.01));
      let nx = -(yb - ya), ny = xb - xa; const nl = Math.hypot(nx, ny) || 1; nx /= nl; ny /= nl;
      const r = Math.max(0.5, (full ? (t < 0.35 ? w0 + (full - w0) * Math.sin(t / 0.35 * Math.PI / 2) : t < 0.62 ? full : w1 + (full - w1) * Math.sqrt((1 - t) / 0.38))
        : (w0 + (w1 - w0) * Math.pow(t, 0.8)) * (1 + bulge * Math.sin(Math.PI * Math.min(1, t * 1.15)))) / 2), X = x * S, Y = y * S + OY, R = r * S;
      const reach = Math.ceil(R) + 1, far = R + 0.35;
      for (let dy = -reach; dy <= reach; dy++) {
        const py = Math.round(Y + dy), ey = py + 0.5 - Y;
        if (py < 0 || py >= H || Math.abs(ey) > far) continue;                                     // (a row off the grid or out of reach)
        for (let dx = -reach; dx <= reach; dx++) {
          const px = Math.round(X + dx); if (px < 0 || px >= W) continue;
          const ex = px + 0.5 - X, d = Math.sqrt(ex * ex + ey * ey);
          if (d > far) continue;
          const k = py * W + px, dr = d / R;
          if (seen[k] !== gen) { seen[k] = gen; list[count++] = k; } else if (!(dr < D[k])) continue;
          D[k] = dr; U[k] = Math.max(-1, Math.min(1, (ex * nx + ey * ny) / R)); T[k] = t;
        }
      }
    }
    for (let i = 0; i < count; i++) {
      const k = list[i], u = U[k], t = T[k], band = bands[Math.min(bands.length - 1, Math.floor((u + 1) / 2 * bands.length))], M = manes[band % manes.length];
      const shine = u > -0.55 && u < -0.2 && t > 0.12 && t < 0.8;
      B.setT(k % W, (k / W) | 0, Math.abs(u) > 0.8 ? M.d : shine ? M.l : M.b, p, soft ? M.d : M.o);
    }
  }
  /** The stripe pattern of a mane across one lock: one colour fills it; two make a stripe; three or more a stripe of each. */
  const bandsOf = n => (n <= 1 ? [0] : n === 2 ? [0, 0, 1, 0, 0] : n === 3 ? [0, 0, 1, 1, 2, 0, 0] : [0, 1, 2, 3, 4, 5].slice(0, n));

  /** A curl: a round puff of hair (lit upper left, shadowed lower right) with a little swirl. */
  function puff(B, cx, cy, r, t, p) {
    if (B.xf) { [cx, cy] = fwd(B, cx, cy); r *= B.xf.k; }
    const X = cx * S, Y = cy * S + OY, R = r * S;
    for (let dy = -Math.ceil(R); dy <= Math.ceil(R); dy++) for (let dx = -Math.ceil(R); dx <= Math.ceil(R); dx++) {
      const d = dx * dx + dy * dy; if (d > R * R + 0.4) continue;
      const lit = (-dx - dy) / Math.max(1, R);
      B.setT(X + dx, Y + dy, lit > 0.7 ? t.l : lit < -0.75 ? t.d : t.b, p, t.o);
    }
    if (R > 2.5) { B.setT(X + R * 0.35, Y + R * 0.15, t.d, p, t.o); B.setT(X + R * 0.1, Y + R * 0.45, t.d, p, t.o); }
  }

  function render(spec) {
    const B = canvasBuf(), coat = tones(spec.coat), far = { b: shade(spec.coat, 0.9), l: shade(spec.coat, 0.95), m: shade(spec.coat, 0.82), d: shade(spec.coat, 0.8), o: shade(spec.coat, 0.6) };
    const manes = spec.mane.map(tones), n = manes.length, tails = (spec.tail || spec.mane).map(tones), style0 = spec.maneStyle || 'curly',
      // the stallion styles: a mohawk, a buzz cut, slicked back, shaggy. Each draws its own mane and forelock; its tail borrows one of the four first styles.
      MANE4 = { mohawk: 'spiky', buzz: 'straight', slick: 'straight', shaggy: 'spiky' }, extra = MANE4[style0] ? style0 : '', style = MANE4[style0] || style0, F = spec.frame || { a: 0, b: 0, lift: [0, 0, 0, 0], bob: 0 }, y0 = F.bob || 0, yb = y0 - 2, hy = y0 + 1;
    let hair = manes, hn = n;                                                                   // the colours the hair being drawn uses (the tail can have its own)
    const R = (p0, p1, p2, p3, w0, w1, part, o = {}) => { if (Array.isArray(o)) o = { bands: o }; ribbon(B, p0, p1, p2, p3, w0, w1, hair, o.bands || bandsOf(hn), part, o.bulge || 0, o.full || 0, !!o.soft); };
    /** A leg with joints, still sturdy: a muscled forearm (or gaskin) tapering to the knee (or the hock, which juts back on a hind leg), a cannon, the
     *  fetlock, and a hoof a darker shade of the coat with a pale coronet band. Lit down its front, shadowed down its back. Lifted, a front leg folds
     *  back at the knee and a hind leg at the hock. side: drawn in profile (the facing views draw it straight). */
    const hoofOf = t => { const h = mix(t.b, '#3a3036', 0.42); return { b: h, l: light(h, 0.25), c: light(t.b, 0.22), d: shade(h, 0.8) }; };
    const leg = (x, top, t, part, dx = 0, lift = 0, hind = false, thick = 0) => {
      const bot = GROUND - lift, side = view === 'right' || view === 'left', len = bot - top, hf = hoofOf(t);
      const bend = k => {                                                                              // how far the leg's centre sits from its top, k: 0 (top) .. 1 (ground)
        if (!side) return dx * k;
        if (hind) return dx * k + (k < 0.55 ? -3.2 * k / 0.55 : -3.2 + 2.2 * (k - 0.55) / 0.45) - (lift > 0 ? lift * 0.5 * Math.max(0, k - 0.55) / 0.45 : 0);
        return dx * k + (lift > 0 ? -lift * 0.9 * Math.max(0, k - 0.5) / 0.5 : 0.6 * Math.sin(k * Math.PI));
      };
      const half = k => {
        const base = hind ? (k < 0.5 ? 6.4 - 2.6 * (k / 0.5) : k < 0.62 ? 3.8 + (side ? 0.5 : 0) : 3.6) : (k < 0.48 ? 5.3 - 1.3 * (k / 0.48) : k < 0.58 ? 4.2 : 3.7);   // gaskin / forearm, hock / knee, cannon
        return base + thick + (k > 0.8 ? 0.4 : 0) + (k > 0.88 ? 0.5 * (k - 0.88) / 0.12 : 0);                                                                    // the fetlock, the hoof flaring
      };
      fill(B, [x - 12 + Math.min(0, dx) - lift, top, x + 12 + Math.max(0, dx), bot], (px, py) => { const k = (py - top) / len; return Math.abs(px - x - bend(k)) <= half(k); },
        (px, py) => {
          const X = (px + 0.5) / S, Y = (py + 0.5 - OY) / S, k = (Y - top) / len, c = x + bend(k), h = half(k);
          if (Y > bot - 4.6) return Y < bot - 3.4 ? hf.c : X < c - h + 1.6 ? hf.l : X > c + h - 1.8 ? hf.d : hf.b;                           // the hoof, under its coronet band
          if (X < c - h + 1.7) return t.l;                                                                                                  // (lit down the front...)
          if (X > c + h - 1.9) return t.m || t.d;                                                                                            // (...shadowed down the back)
          return k < 0.14 ? t.m || t.b : t.b;                                                                                                // (in the body's shade at the top)
        }, t.o, part);
    };
    const view = spec.view || 'right', wt = tones(light(spec.coat, 0.18)), wfar = { b: shade(wt.b, 0.86), l: wt.b, d: shade(wt.b, 0.72), o: shade(spec.coat, 0.5) };
    /** A wing spread for flight: feathers fanning from the shoulder (sx, sy) out to the tip (tx, ty), the shorter ones back toward (kx, ky). */
    const spread = (sx, sy, tx, ty, kx, ky, t) => {
      const p = B.next();
      for (let i = 3; i >= 0; i--) {
        const f = i / 4, ex = tx + (kx - tx) * f, ey = ty + (ky - ty) * f;
        ribbon(B, [sx, sy], [sx + (ex - sx) * 0.35, sy + (ey - sy) * 0.35 - 3], [sx + (ex - sx) * 0.7, sy + (ey - sy) * 0.7 - 2], [ex, ey], 9 - i, 3, [t], [0], p);
      }
    };
    const beat = spec.flying ? spec.wing || 0 : null;                                           // radians above level, or null for folded wings
    /** What the pony wears (spec.dress = { style, color, trim }): a dress or a suit over the barrel. Gowns reach the knees and flare, sundresses and
     *  party dresses are shorter, a tutu sticks out, tunics, doublets and suits stop at the belly. Trim at the collar, the waist and the hem, and each
     *  style its own touch (polka dots, flowers, scales, buttons, a bow tie). */
    const dress = () => {
      const D = spec.dress; if (!D) return;
      const [hem0, flare] = DRESS_CUT[D.style] || DRESS_CUT.sundress, c = D.color || '#e070a0', t = tones(c), tr = tones(D.trim || light(c, 0.65));
      const side = view === 'right', front = view === 'down', top = (front ? 52 : 58) + yb, skirt = flare > 1;
      const xl = side ? 22 - flare : (front ? 38 : 36) - flare, xr = side ? 75 + flare * 0.7 : (front ? 66 : 68) + flare;
      const hemAt = x => hem0 + yb + (skirt ? 2.2 : 0.8) * Math.sin(Math.PI * Math.max(0, Math.min(1, (x - xl) / (xr - xl)))) - (skirt ? 1.2 : 0), hem = hem0 + yb + 2.2;   // (the hem hangs lower in the middle)
      const shape = side ? union(ellipse(44, 66 + yb, 19.5, 10.2), ellipse(61, 66 + yb, 12, 9.8), ellipse(69, 62 + yb, 7.5, 7.8), poly([[23, 68 + yb], [74, 68 + yb], [75 + flare * 0.7, hem], [22 - flare, hem]]))
        : front ? union(ellipse(52, 62 + yb, 14.5, 10), ellipse(52, 56 + yb, 9.5, 6.5), poly([[38, 64 + yb], [66, 64 + yb], [66 + flare, hem], [38 - flare, hem]]))
        : union(ellipse(52, 66 + yb, 17.5, 11), poly([[36, 66 + yb], [68, 66 + yb], [68 + flare, hem], [36 - flare, hem]]));
      const waist = side ? [69.5, 72] : front ? [63.5, 65.8] : [68, 70.5], dp = B.next();
      fill(B, shape[0], (x, y) => y >= top && y <= hemAt(x) && shape[1](x, y), (px, py, ny) => {
        const X = (px + 0.5) / S, Y = (py + 0.5 - OY) / S;
        if (Y > hemAt(X) - 2.6 && (skirt || D.style === 'tunic')) return D.style === 'tutu' || D.style === 'party' ? (px % 2 ? tr.b : tr.l) : tr.b;      // the hem (a ruffle on a tutu or party dress)
        if (Y < top + 2.2 && D.style !== 'suit') return tr.l;                                                                                 // the collar
        if (skirt && Y >= waist[0] + yb && Y <= waist[1] + yb) return tr.b;                                                                    // the sash
        if (D.style === 'hunter' && Y >= waist[0] + yb && Y <= waist[1] + yb) return shade(tr.b, 0.7);                                         // a belt
        if (D.style === 'party' && (px * 3 + py * 5) % 9 === 0) return tr.l;                                                                  // polka dots
        if (D.style === 'flower' && (px * 7 + py * 5) % 13 === 0) return tr.l;                                                                // little flowers
        if (D.style === 'scaled' && (px + py) % 3 === 0) return t.d;                                                                          // scales
        if (D.style === 'star' && (px * 5 + py * 11) % 17 === 0) return '#fff6b0';                                                             // stars
        if (D.style === 'armor') return py % 3 === 0 ? t.d : (px * 5 + py * 3) % 11 === 0 && py % 3 === 1 ? tr.l : ny < 0.3 ? t.l : t.b;   // plates with seams between them, and rivets
        if ((D.style === 'doublet' || D.style === 'suit') && Math.abs(X - (side ? 71 : 52)) < 1.4 && py % 2 === 0 && Y < hem - 1) return tr.b;   // buttons
        return ny < 0.15 ? t.l : ny > 0.85 ? t.d : t.b;
      }, t.o, dp);
      if (D.style === 'suit' || D.style === 'gala') { const bx = side ? 74 : 52, by = (side ? 57 : 51) + yb, bt = D.style === 'suit' ? tones(D.trim || '#202028') : tr;   // a bow tie, or a bow at the throat
        fill(B, ...union(ellipse(bx - 2.6, by, 2.4, 1.8), ellipse(bx + 2.6, by, 2.4, 1.8), ellipse(bx, by, 1.2, 1.2)), (x, y, ny) => (ny < 0.3 ? bt.l : bt.b), bt.o); }
    };
    /** The guard's helmet (with the 'armor' outfit): a steel cap with a brim over the brow and a red plume, drawn over the mane and ears. */
    const helmet = () => {
      const D = spec.dress; if (!D || D.style !== 'armor') return;
      const t = tones(D.color || '#9aa4b0'), tr = tones(D.trim || '#d4a23a'), pl = tones('#c8303a'), side = view === 'right', front = view === 'down';
      const cx = side ? 72 : 52, cy = 21 + hy, rx = side ? 20 : 22, ry = 20, brim = 22 + hy, hp = B.next();   // (tall enough to cover the ears)
      const [box, inE] = ellipse(cx, cy, rx, ry);
      fill(B, box, (x, y) => y <= brim && inE(x, y), (px, py, ny) => { const Y = (py + 0.5 - OY) / S; return Y > brim - 2.4 ? tr.b : ny < 0.25 ? t.l : (px + py) % 7 === 0 ? t.d : t.b; }, t.o, hp);
      if (side) { fill(B, ...poly([[86, brim - 1], [92, brim - 1], [90, brim + 7], [87, brim + 7]]), () => t.d, t.o); }   // a nose guard down the front
      const pp = B.next(), save = hair, sn = hn; hair = [pl, tones('#e85a5a')]; hn = 2;
      if (side) R([cx + 2, cy - ry + 1], [cx - 8, cy - ry - 10], [cx - 20, cy - ry - 6], [cx - 27, cy - ry + 6], 7, 3, pp, { bands: [0, 1, 0] });
      else R([cx, cy - ry + 2], [cx - 1, cy - ry - 5], [cx + 1, cy - ry - 9], [cx, cy - ry - 13], 6, 4, pp, { bands: [0, 1, 0] });
      hair = save; hn = sn;
      if (front) fill(B, ...ellipse(cx, brim - 1, 2, 2), () => tr.l, tr.o);    // a badge on the brow
    };
    /** A crown from the wardrobe (spec.crown = { style, color, gem }), on the head between the ears: a crown with points, a tiara rising to the
     *  middle, a plain circlet or a spiked crown, in its colour, with its gem at the front (not seen from behind). Never over the guard's helmet. */
    /** Locks for the stallion styles: each [[bx, by], [tx, ty], width] from its base to its tip (y gets hy added); bend pushes the middle sideways. */
    const locks = (list, part, opts = {}) => list.forEach(([a, b, w, bend = 0], i) => {
      const mx = (a[0] + b[0]) / 2, my = (a[1] + b[1]) / 2, dx = b[0] - a[0], dy = b[1] - a[1], L = Math.hypot(dx, dy) || 1, nx = -dy / L * bend, ny = dx / L * bend;
      R([a[0], a[1] + hy], [(a[0] + mx) / 2 + nx, (a[1] + my) / 2 + hy + ny], [(mx + b[0]) / 2 + nx, (my + b[1]) / 2 + hy + ny], [b[0], b[1] + hy], w, opts.end || 1, part, { bands: [i % n], bulge: opts.bulge || 0.35 });
    });
    const crown = () => {
      const C = spec.crown; if (!C || (spec.dress && spec.dress.style === 'armor')) return;
      const side = view === 'right', t = tones(C.color || '#f2c14e'), g = C.gem && view !== 'up' ? tones(C.gem) : null;
      const cx = side ? 74 : 52, b = (side ? 16 : 15) + hy, w = side ? 10 : 11, st = C.style === 'royal' ? 'crown' : C.style;
      const pts = st === 'tiara' ? [[cx - w, b], [cx - w + 2, b - 3.9], [cx - 3, b - 6.5], [cx, b - 11.7], [cx + 3, b - 6.5], [cx + w - 2, b - 3.9], [cx + w, b]]
        : st === 'circlet' ? [[cx - w, b], [cx - w, b - 4.5], [cx + w, b - 4.5], [cx + w, b]]
        : st === 'spiked' ? [[cx - w, b], [cx - w, b - 11.7], [cx - w + 3, b - 5.2], [cx - w + 5, b - 14.3], [cx - 1.5, b - 5.2], [cx, b - 16.9], [cx + 1.5, b - 5.2], [cx + w - 5, b - 14.3], [cx + w - 3, b - 5.2], [cx + w, b - 11.7], [cx + w, b]]
        : [[cx - w, b], [cx - w, b - 13.0], [cx - w + 4, b - 6.5], [cx, b - 14.3], [cx + w - 4, b - 6.5], [cx + w, b - 13.0], [cx + w, b]];
      fill(B, ...poly(pts), (px, py, ny) => (ny > 0.78 ? t.d : ny < 0.3 ? t.l : t.b), t.o);
      if (g) fill(B, ...ellipse(cx, st === 'circlet' ? b - 2.3 : b - 4.6, 2.8, 2.8), () => g.b, g.o);
    };
    if (view === 'down' || view === 'up') { drawFacing(); } else {
    // far legs, behind the body
    if (spec.wings && beat !== null) spread(58, 58 + yb, 58 - 12 - 14 * Math.cos(beat), 54 + yb - 38 * Math.sin(beat), 44, 58 + yb, wfar);
    leg(70.5, 72 + yb, far, B.next(), F.b, F.lift[0]); leg(40, 72 + yb, far, B.next(), F.a, F.lift[1], true);
    // the tail, in the mane's style: curls, spiky locks, or long smooth locks curling up at the tip
    { const tp = B.next(), manes = tails, n = tails.length; hair = tails; hn = n;
      if (style === 'curly') [[24, 60, 7], [16, 63, 7.5], [10, 70, 7.5], [9, 79, 7], [13, 87, 6.5], [21, 90, 5]].forEach(([x, y, r], i) => puff(B, x, y + yb, r, manes[i % n], tp));
      // one long full lock, every colour a stripe along it: down from the rump, wide almost to the end, flicking forward near the ground
      else if (style === 'spiky') R([27, 58 + yb], [10, 54 + yb], [3, 88], [19, 90], 10, 1, tp, { bands: n > 1 ? manes.map((_, i) => i) : [0], full: 19 });
      else { R([28, 58 + yb], [11, 56 + yb], [4, 90], [20, 90], 10, 1, tp, { full: 19 }); R([27, 61 + yb], [16, 62 + yb], [10, 84], [17, 88], 6, 1, B.next(), { full: 8, bands: [n > 1 ? 1 : 0], soft: true });
        if (style === 'swoop') R([14, 91], [24, 97], [33, 88], [25, 80], 9, 2, B.next(), { bulge: 0.3 }); } }
    hair = manes; hn = n;
    // near legs (their tops go under the body)
    leg(61, 72 + yb, coat, B.next(), F.a, F.lift[2]); leg(33, 72 + yb, coat, B.next(), F.b, F.lift[3], true);
    // the body: one compact bean (rump, barrel, chest, the round haunch and shoulder), shaded as one shape
    const body = fill(B, ...union(ellipse(41, 67 + yb, 16, 10.5), ellipse(56, 67.5 + yb, 15, 10), ellipse(34, 67 + yb, 12.5, 12.5), ellipse(62, 68.5 + yb, 7, 8), ellipse(67, 64 + yb, 7.5, 9), ellipse(37, 73 + yb, 8.5, 7.5), ellipse(62, 73 + yb, 5.5, 5)), form(coat, [[31, 62 + yb, 7, 5], [65, 62 + yb, 4.5, 4], [50, 61 + yb, 9, 2.4]], 0.1, 0.68, 0.86), coat.o);
    // near legs
    if (spec.mark) mark(B, spec.mark.rows, 27, 59 + yb, spec.mark.colors);
    const foldWing = () => { const wp = B.next();
      const tips = [[45, 63.5 + yb, 7, 3.2], [42.5, 66.5 + yb, 6.5, 2.9], [46.5, 69.3 + yb, 6, 2.6]];
      const inTip = (x, y, [cx, cy, rx, ry]) => ((x - cx) / rx) ** 2 + ((y - cy) / ry) ** 2;
      fill(B, ...union(ellipse(54, 64 + yb, 9.5, 5), ...tips.map(t => ellipse(...t))), (px, py, ny) => {
        const x = (px + 0.5) / S, y = (py + 0.5 - OY) / S;                                           // a feather's edge, inside the wing, is a soft line
        for (const t of tips.slice(1)) { const v = inTip(x, y, t); if (v > 0.55 && v < 1 && y < t[1]) return wt.d; }
        return ny < 0.3 ? wt.l : wt.b; }, wt.o, wp); };
    if (spec.wings && beat === null && !spec.dress) foldWing();
    // a short, slim neck (the same part as the body, so no line where they join)
    fill(B, ...poly([[54, 61 + yb], [57, 55 + yb], [61, 48 + hy], [66, 41 + hy], [80, 42 + hy], [79, 50 + hy], [77, 57 + yb], [77, 64 + yb]]), (px, py) => ((px + 0.5) / S > 75 ? coat.m : coat.b), coat.o, body);   // (the throat in half-shade)
    if (spec.dress) { dress(); if (spec.wings && beat === null) foldWing(); }                    // (a dress goes over the body and the neck's base; a folded wing over the dress)
    // the mane behind the head, in its style
    B.xf = { cx: 72, cy: 47 + hy, k: HEAD };
    { const mp = B.next();
      if (extra === 'mohawk') { R([70, 12 + hy], [58, 12 + hy], [52, 30 + hy], [58, 50 + hy], 8, 6, mp, { bulge: 0.3 });
        locks([[[70, 11], [72, -6], 9], [[64, 12], [59, -4], 9], [[58, 16], [47, 3], 9], [[55, 24], [41, 15], 9], [[53, 33], [39, 29], 8], [[54, 42], [42, 44], 8], [[58, 50], [48, 57], 7]], mp); }
      else if (extra === 'buzz') R([68, 13 + hy], [58, 14 + hy], [54, 32 + hy], [60, 48 + hy], 9, 6, mp, { bulge: 0.3 });
      else if (extra === 'slick') { R([70, 9 + hy], [50, 4 + hy], [41, 28 + hy], [45, 52 + hy], 16, 5, mp, { bulge: 0.4 }); R([68, 13 + hy], [56, 10 + hy], [50, 30 + hy], [52, 46 + hy], 8, 2, B.next(), { bulge: 0.3, soft: true, bands: [n > 1 ? 1 : 0] }); }
      else if (extra === 'shaggy') { R([68, 14 + hy], [58, 16 + hy], [54, 36 + hy], [60, 52 + hy], 12, 6, mp, { bulge: 0.4 });
        locks([[[68, 12], [43, 20], 13, 4], [[66, 18], [41, 36], 13, -4], [[64, 26], [43, 48], 12, 4], [[64, 34], [49, 57], 11, -3], [[66, 42], [58, 61], 10, 3]], mp, { end: 3, bulge: 0.6 }); }
      else if (style === 'curly') [[64, 16, 8], [55, 18, 8.5], [49, 27, 8.5], [48, 38, 8], [52, 48, 7.5], [59, 55, 6.5], [62, 24, 7]].forEach(([x, y, r], i) => puff(B, x, y + hy, r, manes[i % n], mp));
      else if (style === 'spiky') [[[68, 14], [42, 10], 18], [[66, 20], [38, 24], 18], [[66, 26], [40, 38], 17], [[66, 32], [44, 50], 16], [[66, 40], [54, 58], 13]].forEach(([a, b, w], i) =>
        R([a[0], a[1] + hy], [(a[0] + b[0]) / 2, a[1] + hy - 3], [(a[0] + b[0]) / 2 - 2, (a[1] + b[1]) / 2 + hy], [b[0], b[1] + hy], w, 1, mp, { bands: [i % n], bulge: 0.5 }));
      else { R([66, 22 + hy], [56, 26 + hy], [54, 42 + hy], [62, 54 + hy], 12, 3, mp, { bulge: 0.6, bands: [n > 1 ? 1 : 0] }); R([70, 12 + hy], [44, 5 + hy], [38, 34 + hy], [52, 53 + hy], 17, 6, mp, { bulge: 0.7 }); R([69, 15 + hy], [54, 12 + hy], [49, 32 + hy], [57, 47 + hy], 9, 2, B.next(), { bulge: 0.5, soft: true }); if (style === 'swoop') R([50, 48 + hy], [48, 62 + hy], [64, 63 + hy], [62, 52 + hy], 10, 2, B.next(), { bulge: 0.3 }); else R([52, 51 + hy], [53, 58 + hy], [61, 59 + hy], [63, 52 + hy], 7, 1.5, mp); }
    }
    // the far ear, the big round head with a short, soft, slightly upturned snout, the near ear
    const hp = fill(B, ...union(ellipse(74, 31 + hy, 20, 18), ellipse(91, 39 + hy, 10.5, 7.4), ellipse(97, 37.5 + hy, 5, 5)), (px, py, ny) => {
      const X = (px + 0.5) / S, Y = (py + 0.5 - OY) / S;
      if (((X - 74) / 9) ** 2 + ((Y - 47 - hy) / 3.2) ** 2 < 1 && Y > 45 + hy) return coat.m;                                     // (the shadow under the cheek and jaw)
      if (((X - 96) / 4) ** 2 + ((Y - 35 - hy) / 2.2) ** 2 < 1) return coat.h;                                                       // (the lit top of the muzzle)
      return form(coat, [[80, 22 + hy, 9, 4]], 0.08, 0.76, 0.9)(px, py, ny); }, coat.o);
    fill(B, ...union(poly([[56, 23 + hy], [58, 10 + hy], [61.5, 1.5 + hy], [66.5, 5 + hy], [70.5, 15 + hy], [72, 22 + hy]]), ellipse(62.5, 4.5 + hy, 3.2, 3.4)), (x, y, ny) => (ny < 0.15 ? coat.l : coat.b), coat.o, hp);
    fill(B, ...poly([[62, 4.5 + hy], [60, 16 + hy], [67, 16 + hy], [66, 10 + hy]]), () => mix(shade(spec.coat, 0.82), '#d77a9a', 0.35), coat.o, hp);
    // the eye: big and tall, a coloured iris, a pupil, two shines, lashes for a mare
    { const ep = B.next(), cx = 85, cy = 32 + hy, iris = tones(spec.eye || '#6a3fb0'), ink = '#24141c';
      if (spec.blink) {                                                                           // shut: a lid line curving down, lashes for a mare
        for (let dx = -6; dx <= 6; dx += 0.5) B.set(cx + dx, cy + 3 + Math.sqrt(Math.max(0, 36 - dx * dx)) * 0.35, ink, ep, ink);
        if (spec.sex === 'f') for (const [dx, dy] of [[6, 2], [8, 1]]) B.set(cx + dx, cy + dy, ink, ep, ink);
      } else if (spec.shifter) {                                                                    // a shapeshifter: a glowing green eye with a slit pupil, no shine
      fill(B, ...ellipse(cx, cy, 7, 10), (x, y, ny) => (ny < 0.25 ? '#3fbf6a' : ny > 0.8 ? '#2a8a4a' : '#8dffb0'), '#0c1a10', ep);
      fill(B, ...ellipse(cx + 1.5, cy + 1, 1.4, 6.5), () => '#0c1a10', '#0c1a10', ep);
      } else {
      fill(B, ...ellipse(cx, cy, 7, 10), () => '#ffffff', ink, ep);
      fill(B, ...ellipse(cx + 1.6, cy + 1.4, 5.4, 7.8), (x, y, ny) => (ny < 0.3 ? iris.d : ny > 0.7 ? iris.l : iris.b), ink, ep);
      fill(B, ...ellipse(cx + 2.2, cy + 1.2, 3, 4.6), () => '#180c16', '#180c16', ep);
      fill(B, ...ellipse(cx - 0.2, cy - 3.6, 2.2, 2.6), () => '#ffffff', '#ffffff', ep);
      fill(B, ...ellipse(cx + 3.6, cy + 6, 1.2, 1.2), () => '#ffffff', '#ffffff', ep);
      if (spec.sex === 'f') for (const [dx, dy] of [[6, -8], [8, -9], [7, -5], [9, -6]]) B.set(cx + dx, cy + dy, ink, ep, ink);
      }
    }
    if (spec.shifter) { for (const [x, y] of [[90, 44], [92, 45.5], [94, 44], [96, 45.5], [98, 44]]) B.set(x, y + hy, coat.o, hp, coat.o); B.set(93, 46.5 + hy, '#f0f0e0', hp, '#f0f0e0'); B.set(97, 46.5 + hy, '#f0f0e0', hp, '#f0f0e0'); }   // a jagged grin with two fangs
    else for (const [x, y] of [[93, 43.5], [95, 45], [97.5, 44]]) B.set(x, y + hy, coat.o, hp, coat.o);          // a small smile near the front of the snout
    B.set(100, 37 + hy, coat.o, hp, coat.o);                                                               // the nostril
    // the forelock over the brow, above the eye, in the mane's style
    { const fp = B.next();
      if (extra === 'mohawk') locks([[[71, 14], [79, -9], 10]], fp);
      else if (extra === 'buzz') R([64, 14 + hy], [72, 8 + hy], [82, 8 + hy], [86, 15 + hy], 8, 2, fp, { bulge: 0.4 });
      else if (extra === 'slick') { R([90, 20 + hy], [95, 5 + hy], [80, -3 + hy], [64, 8 + hy], 12, 5, fp, { bulge: 0.5 }); R([86, 18 + hy], [89, 9 + hy], [78, 3 + hy], [68, 10 + hy], 6, 2, B.next(), { soft: true, bands: [n > 1 ? 1 : 0] }); }
      else if (extra === 'shaggy') { R([62, 15 + hy], [78, 6 + hy], [94, 12 + hy], [92, 27 + hy], 12, 3, fp, { bulge: 0.5 }); locks([[[70, 14], [77, 27], 8, 2], [[78, 12], [88, 24], 7, -2]], B.next(), { end: 2 }); }
      else if (style === 'curly') [[64, 16, 5.5], [72, 13, 5.5], [80, 12, 5.5], [87, 15, 5], [91, 21, 4]].forEach(([x, y, r], i) => puff(B, x, y + hy, r, manes[(i + 1) % n], fp));
      else if (style === 'spiky') [[[62, 15], [90, 8], 11], [[66, 18], [95, 13], 10], [[70, 20], [96, 22], 8]].forEach(([a, b, w], i) => R([a[0], a[1] + hy], [(a[0] + b[0]) / 2, a[1] + hy - 5], [(a[0] + b[0]) / 2 + 3, (a[1] + b[1]) / 2 + hy - 2], [b[0], b[1] + hy], w, 1, fp, { bands: [i % n], bulge: 0.4 }));
      else { R([62, 15 + hy], [76, 5 + hy], [97, 8 + hy], [93, 24 + hy], 13, 3, fp, { bulge: 0.5 }); R([68, 18 + hy], [79, 11 + hy], [89, 14 + hy], [87, 24 + hy], 7, 1.5, B.next(), { bands: [n > 1 ? 1 : 0], soft: true });
        if (style === 'swoop') R([91, 20 + hy], [94, 30 + hy], [86, 33 + hy], [86, 26 + hy], 7, 1.5, B.next()); }
    }
    // the ears and the horn stand up out of the mane (the horn is the coat's colour, with a spiral)
    if (spec.horn) { const g = tones(spec.hornColor || light(spec.coat, 0.1));
      fill(B, ...poly(spec.shifter ? [[81, 22 + hy], [85, 15 + hy], [83.5, 13 + hy], [90, 6 + hy], [88.5, 4 + hy], [98, -2 + hy], [94, 23 + hy]] : [[81, 22 + hy], [98, -2 + hy], [94, 23 + hy]]), (x, y) => ((y * 2 - x) % 4 === 0 ? g.d : g.b), g.o, B.next()); }
    B.xf = null;
    if (spec.wings && beat !== null) spread(54, 61 + yb, 54 - 14 - 14 * Math.cos(beat), 58 + yb - 38 * Math.sin(beat), 38, 64 + yb, wt);   // the near wing, over the mane
    B.xf = { cx: 72, cy: 47 + hy, k: HEAD }; helmet(); crown(); B.xf = null;
    }

    /** The FRONT ('down': walking toward the camera) and BACK ('up') views, centred on x = 52. */
    function drawFacing() {
      const front = view === 'down', sw = (F.sway || 0) * 2;
      const fold = (x) => fill(B, ...union(ellipse(x, 62 + yb, 5.5, 7.5), ellipse(x + (x < 52 ? -1 : 1), 68 + yb, 4, 4)), (px, py, ny) => (ny < 0.3 ? wt.l : wt.b), wt.o);
      const wingsOut = t => { spread(42, 60 + yb, 52 - 16 - 30 * Math.cos(beat), 58 + yb - 32 * Math.sin(beat), 34, 68 + yb, t); spread(62, 60 + yb, 52 + 16 + 30 * Math.cos(beat), 58 + yb - 32 * Math.sin(beat), 70, 68 + yb, t); };
      const tailDown = () => { const tp = B.next(); hair = tails; hn = tails.length;
        if (style === 'curly') [[52, 60, 6.5], [50, 68, 7], [53, 76, 7], [51, 84, 6.5], [53 + sw, 90, 5]].forEach(([x, y, r], i) => puff(B, x, y + (y < 80 ? yb : 0), r, tails[i % tails.length], tp));
        else R([52, 57 + yb], [49, 68 + yb], [55, 80], [52 + sw, 92], 8, 2, tp, { full: 15, bands: style === 'spiky' && tails.length > 1 ? tails.map((_, i) => i) : undefined });
        if (style === 'swoop') R([52 + sw, 88], [46, 96], [40, 88], [45, 82], 7, 1.5, B.next());
        hair = manes; hn = n; };
      const ears = (hp) => { for (const m of [-1, 1]) {
        const X = x => 52 + m * (x - 52);
        fill(B, ...union(poly([[X(36), 22 + hy], [X(33), 9 + hy], [X(34), 1 + hy], [X(41), 6 + hy], [X(46), 16 + hy]]), ellipse(X(35), 3 + hy, 2.8, 3.2)), (x, y, ny) => (ny < 0.15 ? coat.l : coat.b), coat.o, hp);
        if (front) fill(B, ...poly([[X(36), 17 + hy], [X(35), 5 + hy], [X(41), 9 + hy], [X(43), 16 + hy]]), () => mix(shade(spec.coat, 0.82), '#d77a9a', 0.35), coat.o, hp); } };
      if (front) {
        if (spec.wings && beat !== null) wingsOut(wfar);
        leg(42, 72 + yb, far, B.next(), 0, F.lift[1], false, -0.7); leg(62, 72 + yb, far, B.next(), 0, F.lift[0], false, -0.7);       // the hind legs, behind
        if (spec.wings && beat === null) { fold(36); fold(68); }
        tailDown();                                                                                          // (peeks out under the body)
        // the mane behind the head, falling to the shoulders
        B.xf = { cx: 52, cy: 50 + hy, k: HEAD };
        { const mp = B.next();
          if (extra === 'mohawk') locks([[[52, 14], [52, -10], 12], [[47, 16], [45, -2], 8], [[57, 16], [59, -2], 8]], mp);
          else if (extra === 'buzz') { R([40, 12 + hy], [32, 14 + hy], [32, 26 + hy], [36, 34 + hy], 8, 4, mp); R([64, 12 + hy], [72, 14 + hy], [72, 26 + hy], [68, 34 + hy], 8, 4, mp); }
          else if (extra === 'slick') { R([46, 8 + hy], [30, 6 + hy], [26, 30 + hy], [32, 46 + hy], 14, 4, mp, { bulge: 0.5 }); R([58, 8 + hy], [74, 6 + hy], [78, 30 + hy], [72, 46 + hy], 14, 4, mp, { bulge: 0.5 }); }
          else if (extra === 'shaggy') locks([[[42, 10], [23, 31], 14, 3], [[62, 10], [81, 31], 14, -3], [[40, 16], [27, 47], 13, -3], [[64, 16], [77, 47], 13, 3]], mp, { end: 3, bulge: 0.6 });
          else if (style === 'curly') [[34, 18, 8], [30, 30, 8], [32, 42, 7.5], [70, 18, 8], [74, 30, 8], [72, 42, 7.5], [52, 10, 8]].forEach(([x, y, r], i) => puff(B, x, y + hy, r, manes[i % n], mp));
          else if (style === 'spiky') [[[40, 12], [22, 18], 15], [[64, 12], [82, 18], 15], [[42, 18], [26, 40], 14], [[62, 18], [78, 40], 14]].forEach(([a, b, w], i) => R([a[0], a[1] + hy], [(a[0] + b[0]) / 2, a[1] + hy - 3], [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2 + hy], [b[0], b[1] + hy], w, 1, mp, { bands: [i % n], bulge: 0.5 }));
          else { R([48, 10 + hy], [28, 6 + hy], [22, 36 + hy], [30, 56 + hy], 17, 5, mp, { bulge: 0.6 }); R([58, 10 + hy], [74, 8 + hy], [80, 32 + hy], [74, 50 + hy], 14, 4, mp, { bulge: 0.5 });
            if (style === 'swoop') R([30, 54 + hy], [26, 64 + hy], [38, 66 + hy], [38, 56 + hy], 8, 2, B.next()); } }
        B.xf = null;
        const body = fill(B, ...union(ellipse(52, 64 + yb, 13.5, 10.5), ellipse(52, 55 + yb, 8.5, 7), ellipse(44.5, 70 + yb, 6.5, 6), ellipse(59.5, 70 + yb, 6.5, 6)), form(coat, [[46, 58 + yb, 4, 4], [58, 58 + yb, 4, 4]], 0.12, 0.7, 0.86), coat.o);
        leg(45, 73 + yb, coat, B.next(), 0, F.lift[2], false, -0.3); leg(59, 73 + yb, coat, B.next(), 0, F.lift[3], false, -0.3);     // the front legs
        dress();
        if (spec.wings && beat !== null) wingsOut(wt);
        B.xf = { cx: 52, cy: 50 + hy, k: HEAD };
        const hp = fill(B, ...union(ellipse(52, 31 + hy, 21, 18), ellipse(52, 44 + hy, 11.5, 7.5)), form(coat, [[52, 20 + hy, 10, 4], [52, 41 + hy, 6, 2]], 0.08, 0.8, 0.92), coat.o);
        ears(hp);
        // two big eyes looking at you
        const iris = tones(spec.eye || '#6a3fb0'), ink = '#24141c', ep = B.next();
        for (const m of [-1, 1]) {
          const cx = 52 + m * 9.5, cy = 32 + hy;
          if (spec.blink) { for (let dx = -5.5; dx <= 5.5; dx += 0.5) B.set(cx + dx, cy + 3 + Math.sqrt(Math.max(0, 30 - dx * dx)) * 0.35, ink, ep, ink); continue; }
          if (spec.shifter) { fill(B, ...ellipse(cx, cy, 6.3, 9.5), (x, y, ny) => (ny < 0.25 ? '#3fbf6a' : ny > 0.8 ? '#2a8a4a' : '#8dffb0'), '#0c1a10', ep); fill(B, ...ellipse(cx, cy + 1, 1.3, 6), () => '#0c1a10', '#0c1a10', ep); continue; }
          fill(B, ...ellipse(cx, cy, 6.3, 9.5), () => '#ffffff', ink, ep);
          fill(B, ...ellipse(cx - m * 0.8, cy + 1.5, 4.8, 7.4), (x, y, ny) => (ny < 0.3 ? iris.d : ny > 0.7 ? iris.l : iris.b), ink, ep);
          fill(B, ...ellipse(cx - m * 0.8, cy + 1.4, 2.7, 4.3), () => '#180c16', '#180c16', ep);
          fill(B, ...ellipse(cx - 1.6, cy - 3.4, 2, 2.4), () => '#ffffff', '#ffffff', ep);
          if (spec.sex === 'f') for (const [dx, dy] of [[6, -7], [7.5, -5]]) B.set(cx + m * dx, cy + dy, ink, ep, ink);
        }
        for (const x of [48.5, 55.5]) B.set(x, 44 + hy, coat.o, hp, coat.o);                                 // nostrils
        if (spec.shifter) { for (const [x, y] of [[46, 48.5], [49, 49.5], [52, 48.5], [55, 49.5], [58, 48.5]]) B.set(x, y + hy, coat.o, hp, coat.o); B.set(49, 50.5 + hy, '#f0f0e0', hp, '#f0f0e0'); B.set(55, 50.5 + hy, '#f0f0e0', hp, '#f0f0e0'); }
        else for (const [x, y] of [[49, 48.5], [52, 49.5], [55, 48.5]]) B.set(x, y + hy, coat.o, hp, coat.o);     // a smile
        // the bangs, in the mane's style
        { const fp = B.next();
          if (extra === 'mohawk') locks([[[52, 19], [52, -8], 9]], fp);
          else if (extra === 'buzz') R([60, 13 + hy], [54, 7 + hy], [46, 8 + hy], [44, 15 + hy], 8, 2, fp, { bulge: 0.4 });
          else if (extra === 'slick') R([42, 18 + hy], [41, 2 + hy], [58, -4 + hy], [64, 12 + hy], 12, 4, fp, { bulge: 0.5 });
          else if (extra === 'shaggy') locks([[[42, 10], [35, 27], 10, 2], [[52, 8], [50, 25], 10, -2], [[62, 10], [67, 26], 10, 2]], fp, { end: 2 });
          else if (style === 'curly') [[38, 14, 5.5], [45, 9, 6], [53, 8, 6], [61, 10, 6], [67, 16, 5]].forEach(([x, y, r], i) => puff(B, x, y + hy, r, manes[(i + 1) % n], fp));
          else if (style === 'spiky') [[[50, 16], [36, 4], 10], [[52, 14], [54, 0], 10], [[54, 16], [68, 5], 9]].forEach(([a, b, w], i) => R([a[0], a[1] + hy], [(a[0] + b[0]) / 2, a[1] + hy - 3], [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2 + hy], [b[0], b[1] + hy], w, 1, fp, { bands: [i % n], bulge: 0.4 }));
          else { R([66, 12 + hy], [56, 3 + hy], [38, 7 + hy], [35, 24 + hy], 13, 3, fp, { bulge: 0.5 }); R([60, 14 + hy], [52, 9 + hy], [45, 13 + hy], [43, 22 + hy], 7, 1.5, B.next(), { bands: [n > 1 ? 1 : 0], soft: true });
            if (style === 'swoop') R([36, 22 + hy], [32, 30 + hy], [40, 33 + hy], [40, 26 + hy], 6, 1.5, B.next()); } }
        if (spec.horn) { const g = tones(spec.hornColor || light(spec.coat, 0.1)); fill(B, ...poly(spec.shifter ? [[48, 17 + hy], [50, 10 + hy], [48.5, 9 + hy], [52, -1 + hy], [55.5, 9 + hy], [54, 10 + hy], [56, 17 + hy]] : [[48, 17 + hy], [52, -1 + hy], [56, 17 + hy]]), (x, y) => (y % 3 === 0 ? g.d : g.b), g.o, B.next()); }
        helmet(); crown(); B.xf = null;
      } else {
        leg(45, 72 + yb, far, B.next(), 0, F.lift[2], false, -0.7); leg(59, 72 + yb, far, B.next(), 0, F.lift[0], false, -0.7);       // the front legs, beyond
        B.xf = { cx: 52, cy: 52 + hy, k: HEAD };
        if (spec.horn) { const g = tones(spec.hornColor || light(spec.coat, 0.1)); fill(B, ...poly([[49.5, 10 + hy], [52, -1 + hy], [54.5, 10 + hy]]), () => g.b, g.o, B.next()); }
        const hp = fill(B, ...union(ellipse(52, 30 + hy, 19, 17), ellipse(52, 50 + yb, 9, 8)), shaded(far, 0.1, 0.9), far.o);
        ears(hp);
        // the mane down the back of the head and neck
        { const mp = B.next();
          if (extra === 'mohawk') { R([52, -4 + hy], [52, 14 + hy], [52, 34 + hy], [52, 52 + hy], 10, 6, mp); locks([[[52, 14], [52, -10], 11]], B.next()); }
          else if (extra === 'buzz') R([52, 12 + hy], [46, 20 + hy], [48, 36 + hy], [51, 50 + hy], 14, 7, mp, { bulge: 0.3 });
          else if (extra === 'shaggy') locks([[[48, 12], [37, 41], 12, 3], [[56, 12], [67, 41], 12, -3], [[44, 20], [41, 51], 11, 2], [[60, 20], [63, 51], 11, -2], [[52, 20], [50, 57], 12, 2]], mp, { end: 3, bulge: 0.6 });
          else if (style === 'curly') [[46, 16, 8], [58, 16, 8], [44, 28, 8], [60, 28, 8], [48, 40, 7.5], [56, 40, 7.5], [52, 50, 6.5]].forEach(([x, y, r], i) => puff(B, x, y + hy, r, manes[i % n], mp));
          else if (style === 'spiky') [[[52, 12], [40, 34], 14], [[52, 14], [62, 38], 14], [[52, 22], [50, 52], 12]].forEach(([a, b, w], i) => R([a[0], a[1] + hy], [a[0], (a[1] + b[1]) / 2 + hy], [(a[0] + b[0]) / 2, b[1] + hy - 6], [b[0], b[1] + hy], w, 1, mp, { bands: [i % n], bulge: 0.5 }));
          else { R([52, 10 + hy], [42, 18 + hy], [44, 40 + hy], [50, 56 + hy], 22, 7, mp, { bulge: 0.3 }); R([54, 14 + hy], [58, 26 + hy], [56, 40 + hy], [53, 50 + hy], 9, 2, B.next(), { bands: [n > 1 ? 1 : 0], soft: true });
            if (style === 'swoop') R([50, 54 + hy], [44, 62 + hy], [56, 64 + hy], [56, 56 + hy], 8, 2, B.next()); } }
        B.xf = null;
        if (spec.wings && beat !== null) wingsOut(wt); else if (spec.wings && !spec.dress) { fold(35); fold(69); }
        fill(B, ...union(ellipse(52, 66 + yb, 16.5, 11.5), ellipse(44, 71 + yb, 9.5, 9), ellipse(60, 71 + yb, 9.5, 9)), form(coat, [[44, 65 + yb, 5, 4], [60, 65 + yb, 5, 4]], 0.12, 0.7, 0.86), coat.o);
        leg(44, 74 + yb, coat, B.next(), 0, F.lift[3], true, -0.7); leg(60, 74 + yb, coat, B.next(), 0, F.lift[1], true, -0.7);   // the hind legs, nearest
        if (spec.dress) { dress(); if (spec.wings && beat === null) { fold(35); fold(69); } }
        tailDown();
        B.xf = { cx: 52, cy: 52 + hy, k: HEAD }; helmet(); crown(); B.xf = null;
      }
    }
    // outline: a filled pixel touching empty space, or a part drawn earlier, takes its part's outline colour (a darker shade of itself)
    const out = new Array(W * H).fill(null);
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
      const i = y * W + x, c = B.col[i]; if (!c) continue;
      const pi = B.part[i], edgeAt = j => !B.col[j] || B.part[j] < pi;                             // (the four neighbours: right, left, below, above)
      const o = x + 1 >= W || edgeAt(i + 1) || x - 1 < 0 || edgeAt(i - 1) || y + 1 >= H || edgeAt(i + W) || y - 1 < 0 || edgeAt(i - W);
      out[i] = o && B.edge[i] ? B.edge[i] : spec.stripes && (c === coat.b || c === coat.l || c === coat.d || c === far.b || c === far.l || c === far.d) && (Math.floor(x * 0.55 + y * 0.18) % 3 === 0) ? spec.stripes : spec.shifter && (c === coat.b || c === coat.l) && ((x * 7 + y * 3) % 11 === 0 || (x * 3 + y * 5) % 17 === 0) ? coat.d : c;   // (a shapeshifter's coat is mottled)
    }
    const cv = document.createElement('canvas'); cv.width = W; cv.height = H; const ctx = cv.getContext('2d');
    const img = ctx.createImageData(W, H), px = new Uint32Array(img.data.buffer);                // (written as pixels and put once: thousands of one-pixel fillRects cost far more)
    for (let i = 0; i < W * H; i++) if (out[i]) px[i] = rgbaOf(out[i]);
    ctx.putImageData(img, 0, 0);
    return cv;
  }
  /** A colour as the pixel (in the ImageData's byte order) a one-pixel fillRect of it paints: '#rrggbb' worked out here, anything else asked of a canvas. */
  const rgbaWords = new Map(); let probe = null;
  const LE = new Uint8Array(new Uint32Array([1]).buffer)[0] === 1;
  function rgbaOf(c) {
    let v = rgbaWords.get(c);
    if (v !== undefined) return v;
    let r, g, b, a = 255;
    if (c.length === 7 && c[0] === '#' && /^#[0-9a-f]{6}$/i.test(c)) { const n = parseInt(c.slice(1), 16); r = n >> 16; g = (n >> 8) & 255; b = n & 255; }
    else {
      probe = probe || document.createElement('canvas').getContext('2d', { willReadFrequently: true });
      probe.clearRect(0, 0, 1, 1); probe.fillStyle = '#000'; probe.fillStyle = c; probe.fillRect(0, 0, 1, 1); [r, g, b, a] = probe.getImageData(0, 0, 1, 1).data;
    }
    v = LE ? ((a << 24) | (b << 16) | (g << 8) | r) >>> 0 : ((r << 24) | (g << 16) | (b << 8) | a) >>> 0;
    if (rgbaWords.size > 4096) rgbaWords.clear();
    rgbaWords.set(c, v); return v;
  }
  /** 7 x 7 cutie marks with their own colours (a letter per colour; '.' is coat). Marks not listed here use the 5 x 5 ones of pixelPony.js. */
  const MARK7 = {
  starlight:   { c: { '#': '#7a3fa0', 't': '#5fe0c8' }, r: ['...t..t', '..t..t.', '...#.t.', '..###..', '#######', '..###..', '.#...#.'] },
  sparkle:     { c: { '#': '#e8388f', 'o': '#ffffff' }, r: ['...#...', '..o#o..', '#######', '.##o##.', '..###..', '.##.##.', '.#...#.'] },
  bolt:        { c: { 'o': '#ffffff', 'r': '#e8403a', 'y': '#f9e24a', 'b': '#3f8ff0' }, r: ['.oooo..', 'ooooo..', '.ooor..', '...ry..', '..yb...', '..b....', '.b.....'] },
  apples:      { c: { '#': '#e0393e', 'h': '#ff9a9a', 'g': '#4f9a3a' }, r: ['.g...g.', '.##.##.', '#h##h##', '#######', '.#.g.#.', '..##h#.', '..####.'] },
  balloons:    { c: { 'b': '#5fb6f0', 'y': '#ffe14a', 'h': '#ffffff', 's': '#8a6a52' }, r: ['bb...bb', 'hbb.hbb', 'bbbybbb', '.bhyyb.', '..yyy..', '..s.s..', '...s...'] },
  butterflies: { c: { '#': '#ff8fc8', 'g': '#5fcfb0', 'd': '#8a4f6a' }, r: ['##...##', '#g#.#g#', '.##d##.', '..ddd..', '.##d##.', '#g#.#g#', '##...##'] },
  gems:        { c: { '#': '#5f8fe8', 'h': '#d8ecff' }, r: ['.#...#.', '#h#.#h#', '.#.#.#.', '...#...', '..#h#..', '.#####.', '..###..'] },
  bread:       { c: { '#': '#c9884a', 'h': '#f0c27a', 'd': '#8a5a2a' }, r: ['.......', '.#####.', '#h#h#h#', '#######', '#######', '.ddddd.', '.......'] },
  anvil:       { c: { '#': '#1e2128', 'h': '#e6ebf2', 'f': '#ff8a1a' }, r: ['f.f....', '.f.....', 'hhhhhhh', '.#####.', '..###..', '..###..', '.#####.'] },
  fish:        { c: { '#': '#2fa6b8', 'h': '#9fe6f0', 'e': '#ffffff' }, r: ['.......', '..###..', '.#h##.#', '#e#####', '.#h##.#', '..###..', '.......'] },
  sun:         { c: { '#': '#ffb300', 'h': '#fff3a0' }, r: ['#..#..#', '.#####.', '.#hhh#.', '###h###', '.#hhh#.', '.#####.', '#..#..#'] },
  moon:        { c: { '#': '#2b3a9a', 'm': '#e8ecff' }, r: ['#######', '#.mmm.#', '#mm...#', '#m....#', '#mm...#', '#.mmm.#', '#######'] },
  };
  return { render, DRESS_CUT, W, H, GROUND, GROUND_ROW: Math.round(GROUND * S + OY), MARK7 };
})();
