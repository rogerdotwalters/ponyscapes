'use strict';
/* CLIENT - DRAGON ART: Spike (dragonSprite.js) and Puff (helperFriend.js) painted the way the ponies are (mlpPony.js): smooth shapes in a design space,
 * rasterised at the ponies' pixel size into a colour / part buffer, shaded as round forms lit from the upper left, and outlined in a darker shade of
 * each part's own colour wherever a part meets empty space or a part drawn before it. So a dragon has what a pony has: a lit rim and a shadowed
 * underside, a big glossy eye with an iris, a pupil and two shines, and parts that read as parts (belly plates, spines, claws, frills, wing struts).
 *   DragonArt.spike(state)        state: 'stand' | 'blink' | 'step'   -> { canvas, ground } (ground: the canvas row his feet stand on)
 *   DragonArt.puff(state, colors) state: { flap, face: 'open' | 'blink' | 'happy' }; colors: { scales, tummy, wings } -> { canvas, cx, cy }
 * Canvases are cached per state and colours. One canvas pixel = one pony art pixel. */
const DragonArt = (() => {
  const hex = c => { const n = parseInt(c.slice(1), 16); return [n >> 16, (n >> 8) & 255, n & 255]; };
  const css = a => '#' + a.map(v => Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, '0')).join('');
  const shade = (c, k) => css(hex(c).map(v => v * k));
  const light = (c, k) => css(hex(c).map(v => v + (255 - v) * k));
  const tones = c => ({ b: c, l: light(c, 0.34), h: light(c, 0.16), m: shade(c, 0.88), d: shade(c, 0.76), o: shade(c, 0.48) });
  const INK = '#1e1426';

  function buf(W, H, S) {
    const col = new Array(W * H).fill(null), part = new Int16Array(W * H).fill(-1), edge = new Array(W * H).fill(null);
    let z = 0;
    const B = {
      W, H, S, col, part, edge, next: () => ++z,
      px(x, y, c, p, o) { x = Math.round(x); y = Math.round(y); if (x < 0 || y < 0 || x >= W || y >= H || !c) return; const i = y * W + x; col[i] = c; part[i] = p; edge[i] = o || c; },
      dot(x, y, c, p, o) { B.px(x * S - 0.5, y * S - 0.5, c, p, o); }                     // (a single pixel at a design point)
    };
    return B;
  }
  const ellipse = (cx, cy, rx, ry) => [[cx - rx - 1, cy - ry - 1, cx + rx + 1, cy + ry + 1], (x, y) => ((x - cx) / rx) ** 2 + ((y - cy) / ry) ** 2 <= 1];
  const poly = pts => [[Math.min(...pts.map(p => p[0])) - 1, Math.min(...pts.map(p => p[1])) - 1, Math.max(...pts.map(p => p[0])) + 1, Math.max(...pts.map(p => p[1])) + 1], (x, y) => {
    let inn = false; for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) { const [xi, yi] = pts[i], [xj, yj] = pts[j]; if ((yi > y) !== (yj > y) && x < (xj - xi) * (y - yi) / (yj - yi) + xi) inn = !inn; } return inn; }];
  const union = (...s) => [[Math.min(...s.map(q => q[0][0])), Math.min(...s.map(q => q[0][1])), Math.max(...s.map(q => q[0][2])), Math.max(...s.map(q => q[0][3]))], (x, y) => s.some(q => q[1](x, y))];
  const clip = (a, b) => [a[0], (x, y) => a[1](x, y) && b[1](x, y)];
  /** Fill a shape. colour(ny, nx, X, Y): ny / nx are how far down / across the shape the pixel sits (0..1), X, Y its design point. */
  function fill(B, shape, colour, o, p = B.next()) {
    const [bb, inside] = shape, S = B.S, cols = {}, rows = {}, hit = [];
    for (let y = Math.floor(bb[1] * S); y <= Math.ceil(bb[3] * S); y++) for (let x = Math.floor(bb[0] * S); x <= Math.ceil(bb[2] * S); x++) {
      if (!inside((x + 0.5) / S, (y + 0.5) / S)) continue;
      hit.push([x, y]); (cols[x] || (cols[x] = [])).push(y); (rows[y] || (rows[y] = [])).push(x);
    }
    for (const [x, y] of hit) {
      const c = cols[x], r = rows[y], ny = (y - c[0]) / Math.max(1, c[c.length - 1] - c[0]), nx = (x - r[0]) / Math.max(1, r[r.length - 1] - r[0]);
      B.px(x, y, colour(ny, nx, (x + 0.5) / S, (y + 0.5) / S), p, o);
    }
    return p;
  }
  /** Round-form shading, lit from the upper left: a bright rim, the colour, highlight spots (ellipses in design space), a half shadow, a dark underside. */
  const form = (t, spots = [], opt = {}) => (ny, nx, X, Y) => {
    if (ny < (opt.lit || 0.1) || nx < 0.06) return t.l;
    if (ny > (opt.dark || 0.86) || nx > 0.94) return t.d;
    if (ny > (opt.half || 0.68) || nx > 0.82) return t.m;
    for (const [cx, cy, rx, ry] of spots) if (((X - cx) / rx) ** 2 + ((Y - cy) / ry) ** 2 < 1) return t.h;
    return t.b;
  };
  const flat = c => () => c;
  /** A tapering tube along a cubic bezier (a tail, an arm, a wing strut): shaded across its width, lit along its upper edge. */
  function tube(B, p0, p1, p2, p3, w0, w1, t, o, p = B.next()) {
    const S = B.S, best = new Map(), at = s => { const u = 1 - s; return [0, 1].map(k => u * u * u * p0[k] + 3 * u * u * s * p1[k] + 3 * u * s * s * p2[k] + s * s * s * p3[k]); };
    for (let i = 0; i <= 80; i++) {
      const s = i / 80, [x, y] = at(s), [xa, ya] = at(Math.max(0, s - 0.01)), [xb, yb] = at(Math.min(1, s + 0.01));
      let nx = -(yb - ya), ny = xb - xa; const nl = Math.hypot(nx, ny) || 1; nx /= nl; ny /= nl;
      const R = Math.max(0.55, (w0 + (w1 - w0) * s) / 2 * S), X = x * S, Y = y * S;
      for (let dy = -Math.ceil(R) - 1; dy <= Math.ceil(R) + 1; dy++) for (let dx = -Math.ceil(R) - 1; dx <= Math.ceil(R) + 1; dx++) {
        const qx = Math.round(X + dx - 0.5), qy = Math.round(Y + dy - 0.5), ex = qx + 0.5 - X, ey = qy + 0.5 - Y, d = Math.hypot(ex, ey);
        if (d > R + 0.3) continue;
        const k = qy * 10000 + qx, prev = best.get(k), u = Math.max(-1, Math.min(1, (ex * nx + ey * ny) / R));
        if (!prev || d / R < prev.d) best.set(k, { d: d / R, u, x: qx, y: qy });
      }
    }
    for (const v of best.values()) B.px(v.x, v.y, v.u < -0.45 ? t.l : v.u > 0.55 ? t.d : t.b, p, o);
    return p;
  }
  /** The finished picture: every filled pixel touching empty space, or a part drawn before it, takes its part's outline colour. */
  function finish(B) {
    const { W, H, col, part, edge } = B, cv = document.createElement('canvas'); cv.width = W; cv.height = H;
    const g = cv.getContext('2d');
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
      const i = y * W + x, c = col[i]; if (!c) continue;
      let o = false;
      for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const nx = x + dx, ny = y + dy; if (nx < 0 || ny < 0 || nx >= W || ny >= H) { o = true; break; } const j = ny * W + nx; if (!col[j] || part[j] < part[i]) { o = true; break; } }
      g.fillStyle = o ? edge[i] : c; g.fillRect(x, y, 1, 1);
    }
    return cv;
  }
  /** A big glossy eye (as a pony's): white, a coloured iris darker at the top, a pupil, a big and a small shine; lashes for a girl. */
  function eye(B, cx, cy, rx, ry, irisCol, face, lashes) {
    const p = B.next(), iris = tones(irisCol);
    if (face === 'blink') { for (let dx = -rx; dx <= rx; dx += 0.4) B.dot(cx + dx, cy + 2 + Math.sqrt(Math.max(0, rx * rx - dx * dx)) * 0.4, INK, p, INK); if (lashes) { B.dot(cx + rx + 1, cy + 1.5, INK, p, INK); B.dot(cx + rx + 2, cy + 0.5, INK, p, INK); } return; }
    if (face === 'happy') { for (let dx = -rx; dx <= rx; dx += 0.4) { const yy = cy + 1 - Math.sqrt(Math.max(0, rx * rx - dx * dx)) * 0.55; B.dot(cx + dx, yy, INK, p, INK); B.dot(cx + dx, yy + 1.6, INK, p, INK); } return; }
    fill(B, ellipse(cx, cy, rx, ry), flat('#ffffff'), INK, p);
    fill(B, ellipse(cx + rx * 0.22, cy + ry * 0.12, rx * 0.74, ry * 0.76), ny => (ny < 0.3 ? iris.d : ny > 0.72 ? iris.l : iris.b), INK, p);
    fill(B, ellipse(cx + rx * 0.3, cy + ry * 0.12, rx * 0.4, ry * 0.44), flat('#170c18'), '#170c18', p);
    fill(B, ellipse(cx - rx * 0.08, cy - ry * 0.38, Math.max(1.1, rx * 0.3), Math.max(1.2, ry * 0.26)), flat('#ffffff'), '#ffffff', p);
    B.dot(cx + rx * 0.55, cy + ry * 0.58, '#ffffff', p, '#ffffff');
    if (lashes) for (const [dx, dy] of [[rx * 0.75, -ry * 0.95], [rx + 0.6, -ry * 0.75], [rx + 1.4, -ry * 0.4]]) B.dot(cx + dx, cy + dy, INK, p, INK);
  }
  const spike = (B, x, y, len, ang, w, t, o) => {                                       // a spine: a fat cone with a rounded base, lit down one side
    const a = ang * Math.PI / 180, ux = Math.cos(a), uy = Math.sin(a), nx = -uy * w / 2, ny = ux * w / 2;
    const pts = [[x - nx, y - ny], [x - nx * 0.55 + ux * len * 0.55, y - ny * 0.55 + uy * len * 0.55], [x + ux * len, y + uy * len], [x + nx * 0.55 + ux * len * 0.55, y + ny * 0.55 + uy * len * 0.55], [x + nx, y + ny]];
    return fill(B, union(poly(pts), ellipse(x, y, w / 2, w / 2)), (ny2, nx2) => (nx2 < 0.35 || ny2 < 0.2 ? t.l : nx2 > 0.75 ? t.d : t.b), o);
  };

  const cache = new Map();
  const remember = (k, make) => { let v = cache.get(k); if (!v) { v = make(); if (cache.size > 200) cache.clear(); cache.set(k, v); } return v; };

  /* ---- Spike: a little dragon standing up, purple scales, a lime belly in plates, green spines and ear frills, big green eyes, a curly tail ---- */
  const SPIKE = { scales: '#9b6bd6', belly: '#c8f08a', spines: '#3fbf5f', eye: '#2faa52', claw: '#f6f0dc' };
  function spikeArt(state) {
    const S = 0.5, W = 46, H = 58, B = buf(W, H, S), sc = tones(SPIKE.scales), far = tones(shade(SPIKE.scales, 0.86)), be = tones(SPIKE.belly), sp = tones(SPIKE.spines);
    const step = state === 'step', bob = step ? -2 : 0, G = 112;          // G: the ground, in design units
    // the tail, curling up behind him with a spade of green at its tip
    tube(B, [30, 92 + bob], [12, 106], [-2, 98], [8, 80], 11, 4, sc, sc.o);
    spike(B, 8, 82, 9, -95, 7, sp, sp.o); spike(B, 6, 86, 7, -160, 6, sp, sp.o);
    // the far leg and arm, a shade darker
    fill(B, ellipse(31 + (step ? -4 : 0), 97 + bob, 8, 9), form(far), far.o);
    fill(B, ellipse(35 + (step ? -5 : 0), G - 4, 8.5, 4.5), form(far, [], { half: 0.5 }), far.o);
    tube(B, [36, 68 + bob], [32, 72 + bob], [29, 76 + bob], [29, 80 + bob], 6, 5, far, far.o);
    // the spines down his back, and the frills at the back of his head
    for (const [x, y, a] of [[27, 56, -150], [24, 65, -165], [23, 75, 180], [25, 85, 168]]) spike(B, x, y + bob, 11, a, 9, sp, sp.o);
    for (const [x, y, a] of [[35, 32, -158], [34, 41, 176]]) spike(B, x, y + bob, 14, a, 11, sp, sp.o);
    // the body: a round pear, lit from the upper left
    fill(B, ellipse(41, 77 + bob, 17, 21), form(sc, [[36, 66 + bob, 6, 5]]), sc.o);
    // the belly, in plates
    const bellyP = fill(B, clip(ellipse(47, 81 + bob, 11, 16), ellipse(41, 77 + bob, 17, 21)), (ny, nx, X, Y) => {
      const row = (Y - (66 + bob)) % 7; if (row > 0 && row < 1.3) return be.d;
      return ny < 0.12 ? be.l : nx > 0.8 ? be.m : be.b;
    }, be.o);
    // the near leg: a thick thigh and a foot with three pale claws
    const lx = step ? 6 : 0;
    fill(B, ellipse(45 + lx, 96 + bob, 9.5, 9.5), form(sc, [[42 + lx, 92 + bob, 4, 3]]), sc.o);
    const footY = G - 4 - (step ? 3 : 0);
    fill(B, ellipse(51 + lx, footY, 10, 4.8), form(sc, [], { half: 0.5 }), sc.o);
    for (const k of [0, 1, 2]) B.dot(58 + lx + k * 2.2 - (k === 1 ? 0 : 0), footY + 2.6 - (k === 1 ? 0.6 : 0), SPIKE.claw, bellyP + 1, SPIKE.claw);
    // the near arm, held up in front of his belly, with a little clawed hand
    const ap = tube(B, [49, 64 + bob], [55, 68 + bob], [59, 72 + bob], [61, 77 + bob], 10, 8, sc, sc.o);
    fill(B, ellipse(62, 78 + bob, 4.6, 4.2), form(sc), sc.o, ap);
    const cp = B.next(); B.dot(66.5, 79 + bob, SPIKE.claw, cp, SPIKE.claw); B.dot(65.5, 81.5 + bob, SPIKE.claw, cp, SPIKE.claw);
    // the head: big and round, with a snout, and spines on top
    for (const [x, y, a] of [[46, 26, -100], [39, 27, -125], [33, 32, -148]]) spike(B, x, y + bob, 12, a, 10, sp, sp.o);
    const hp = fill(B, union(ellipse(50, 42 + bob, 19, 17), ellipse(66, 48 + bob, 13, 9.5)), (ny, nx, X, Y) => {
      if (Y > 53 + bob && X > 58) return sc.m;                                             // (under the jaw)
      return form(sc, [[44, 32 + bob, 7, 4], [68, 43 + bob, 5, 2.5]], { half: 0.74, dark: 0.9 })(ny, nx, X, Y);
    }, sc.o);
    fill(B, ellipse(70, 51 + bob, 5, 2.6), flat(sc.h), sc.h, hp);                           // (a paler muzzle)
    eye(B, 57, 38 + bob, 6.6, 8.6, SPIKE.eye, state === 'blink' ? 'blink' : 'open', false);
    const mp = B.next();
    for (const [x, y] of [[64, 54], [66.5, 55.6], [69, 56.2], [71.5, 55.6], [74, 54.4]]) B.dot(x, y + bob, sc.o, mp, sc.o);   // a wide grin
    B.dot(70.5, 57.6 + bob, '#ffffff', mp, '#ffffff');                                       // (one little fang)
    B.dot(76, 45 + bob, sc.o, mp, sc.o);                                                     // the nostril
    for (const [x, y] of [[50, 29], [53, 28], [56, 28]]) B.dot(x, y + bob, sc.o, mp, sc.o); // a brow
    return { canvas: finish(B), ground: Math.round(G * S) };
  }

  /* ---- Puff: a baby dragon girl flying, round, a pale tummy in plates, a pink bow between two little horns, long lashes, rosy cheeks, bat-like wings ---- */
  function puffArt(state, c) {
    const S = 0.6, W = 46, H = 46, B = buf(W, H, S), sc = tones(c.scales), far = tones(shade(c.scales, 0.84)), be = tones(c.tummy), wi = tones(c.wings), bow = tones('#ff5c9a'), horn = tones('#fff0c8');
    const up = !!state.flap;
    // the wings: a far one peeking out, then the near one; bony struts (darker scales) fanning from the shoulder, membrane between with a scalloped edge
    const wing = (dx, dy, t, st) => {
      const P = (x, y) => [x + dx, y + dy], root = P(38, 46), elbow = up ? P(28, 18) : P(22, 46);
      const tips = up ? [P(18, 4), P(6, 14), P(4, 30)] : [P(4, 40), P(4, 54), P(14, 64)];
      const dips = up ? [P(15, 18), P(12, 28), P(22, 40)] : [P(12, 48), P(12, 58), P(24, 60)];   // the scallops between the fingers
      const wp = fill(B, poly([root, elbow, tips[0], dips[0], tips[1], dips[1], tips[2], dips[2], up ? P(32, 50) : P(32, 56)]), (ny, nx, X, Y) => {
        return ny < 0.22 ? t.l : ny > 0.8 ? t.m : t.b;                                      // the membrane: lit along the top, a little shadow along the scallops
      }, t.o);
      tube(B, root, [(root[0] + elbow[0]) / 2, (root[1] + elbow[1]) / 2 - 1], elbow, elbow, 3.6, 2.6, st, st.d);   // the arm bone, to the elbow knob
      fill(B, ellipse(elbow[0], elbow[1], 2, 2), flat(st.l), st.d);
      for (const tip of tips) tube(B, elbow, [(elbow[0] * 2 + tip[0]) / 3, (elbow[1] * 2 + tip[1]) / 3], [(elbow[0] + tip[0] * 2) / 3, (elbow[1] + tip[1] * 2) / 3], tip, 1.8, 1, st, st.b);
      return wp;
    };
    wing(9, -3, tones(shade(c.wings, 0.8)), tones(shade(c.wings, 0.68)));
    // the tail, curling under her, with a little heart at the tip
    tube(B, [34, 62], [20, 72], [8, 64], [12, 54], 9, 3, sc, sc.o);
    fill(B, union(ellipse(10.5, 51, 2.6, 2.4), ellipse(14.5, 51, 2.6, 2.4), poly([[8, 52], [17, 52], [12.5, 57]])), flat(wi.b), wi.o);
    // the far foot, dangling
    fill(B, ellipse(49, 71, 4.2, 3.6), form(far), far.o);
    wing(0, 0, wi, tones(shade(c.wings, 0.74)));
    // the body: round and soft
    fill(B, ellipse(42, 58, 13.5, 13), form(sc, [[37, 51, 5, 4]]), sc.o);
    fill(B, clip(ellipse(47, 61, 8.5, 10), ellipse(42, 58, 13.5, 13)), (ny, nx, X, Y) => { const row = (Y - 52) % 6; if (row > 0 && row < 1.2) return be.d; return ny < 0.12 ? be.l : nx > 0.8 ? be.m : be.b; }, be.o);
    fill(B, ellipse(41, 71, 4.4, 3.8), form(sc), sc.o);                                     // the near foot
    const ap = tube(B, [51, 55], [54, 57], [56, 59], [57, 62], 5, 4.4, sc, sc.o);           // a little arm
    fill(B, ellipse(57.5, 62.5, 2.6, 2.4), form(sc), sc.o, ap);
    // the head: big and round, a short snout
    for (const [x, y, a] of [[34, 30, -165], [34, 38, 170]]) spike(B, x, y, 9, a, 8, wi, wi.o);   // two soft frills behind her cheek, in her wing colour
    fill(B, poly([[40, 24], [36, 11], [45, 21]]), (ny, nx) => (nx < 0.45 ? horn.l : horn.b), horn.o);   // her two little horns
    fill(B, poly([[49, 21], [51, 9], [55, 22]]), (ny, nx) => (nx < 0.45 ? horn.l : horn.b), horn.o);
    const hp = fill(B, union(ellipse(48, 35, 16.5, 14.5), ellipse(62, 40, 9, 7)), form(sc, [[43, 27, 6, 3.5], [63, 36, 3.5, 2]], { half: 0.74, dark: 0.9 }), sc.o);
    fill(B, ellipse(59, 44, 3.6, 2.2), flat(light(c.wings, 0.25)), light(c.wings, 0.25), hp);   // a rosy cheek
    // the bow, between the horns: two loops and a knot
    const bp = fill(B, union(ellipse(40.5, 18, 6, 4.4), ellipse(53.5, 18, 6, 4.4)), (ny, nx, X) => (Math.abs(X - 40.5) < 2.2 || Math.abs(X - 53.5) < 2.2 ? bow.d : ny < 0.3 ? bow.l : bow.b), bow.o);
    fill(B, ellipse(47, 18.5, 2.8, 3), flat(bow.m), bow.o);
    fill(B, poly([[44, 20], [41, 26], [44.5, 25]]), flat(bow.d), bow.o, bp); fill(B, poly([[50, 20], [53, 26], [49.5, 25]]), flat(bow.d), bow.o, bp);
    eye(B, 53, 32, 5.6, 7.2, '#8a46c8', state.face, true);
    const mp = B.next();
    for (const [x, y] of state.face === 'happy' ? [[63, 44], [65, 46], [67, 46.4], [69, 45]] : [[63.5, 44.6], [65.5, 45.6], [67.5, 45]]) B.dot(x, y, sc.o, mp, sc.o);   // a smile (a bigger one when happy)
    B.dot(69.5, 37.5, sc.o, mp, sc.o);                                                       // the nostril
    return { canvas: finish(B), cx: Math.round(46 * S), cy: Math.round(44 * S) };
  }

  /* ---- the image pipeline's sprites (tools/dragon-pipeline.js -> dragonSprites.js): material + tone codes, painted in a palette here ---- */
  const TONE = (c, t) => { const k = tones(c); return [null, k.l, k.h, k.b, k.m, k.d, k.o][t]; };
  function paint(frame, mats) {
    const cv = document.createElement('canvas'); cv.width = frame.w; cv.height = frame.h; const g = cv.getContext('2d');
    frame.rows.forEach((row, y) => { for (let x = 0; x < frame.w; x++) { const m = row[2 * x], t = +row[2 * x + 1]; if (m === '.') continue; const base = mats[m]; if (!base) continue; g.fillStyle = t === 6 && 'KW'.includes(m) ? base : TONE(base, t); g.fillRect(x, y, 1, 1); } });
    return cv;
  }
  const mats = (scales, belly, extra) => Object.assign({ S: scales, F: shade(scales, 0.84), B: belly, E: '#ffffff', K: INK, W: '#ffffff', C: '#fff0c8', M: '#c8305c' }, extra);
  const SP = () => (typeof DragonSprites !== 'undefined' ? DragonSprites : null);
  return {
    spike: state => remember('spike.' + state, () => {
      const f = SP() && SP().spike[state]; if (!f) return spikeArt(state);
      return { canvas: paint(f, mats(SPIKE.scales, SPIKE.belly, { G: SPIKE.spines, I: SPIKE.eye, C: SPIKE.claw })), ground: f.ground };
    }),
    puff: (state, colors) => remember('puff.' + (state.flap ? 1 : 0) + state.face + '.' + colors.scales + colors.tummy + colors.wings, () => {
      const f = SP() && SP().puff[(state.flap ? 'up' : 'down') + '.' + state.face]; if (!f) return puffArt(state, colors);
      return { canvas: paint(f, mats(colors.scales, colors.tummy, { I: '#8a46c8', R: '#ff5c9a', N: colors.wings, n: shade(colors.wings, 0.8), T: shade(colors.wings, 0.72), P: light(colors.wings, 0.25) })), cx: f.cx, cy: f.cy };
    }),
    /** A mirrored copy of a canvas (cached on it). */
    flip(cv) { if (cv._flip) return cv._flip; const f = document.createElement('canvas'); f.width = cv.width; f.height = cv.height; const g = f.getContext('2d'); g.translate(cv.width, 0); g.scale(-1, 1); g.drawImage(cv, 0, 0); return (cv._flip = f); }
  };
})();
