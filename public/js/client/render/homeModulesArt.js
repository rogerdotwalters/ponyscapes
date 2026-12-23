'use strict';
/* CLIENT - what is built at a home (shared/homeModules.js), drawn where HomeModules puts it. Every upgrade has a look for each level (1 plain and sweet,
 * 2 bigger and brighter, 3 grand with gold): a card desk, a long table folded against the wall (laid out at a party: partyLayout.js), a music box that
 * plays (notes float up while a party is on), a kitchen, a big round cozy rug, flower boxes. The doors to the home's expansions are drawn in its walls;
 * the add-ons stand outside the front door (lanterns that glow at night, a front garden, a mailbox with its flag up).
 * The renderer asks items(room, mods, partyOn) in a home and outsideItems(map.homeMods) outdoors, and draws each with draw(). */
const HomeModulesArt = (() => {
  const sc = (dx, dy) => [(dx - dy) * TILE_HALF_W, (dx + dy) * TILE_HALF_H];
  const WOOD = '#a8743f', WOOD_D = '#714a26', WOOD_L = '#cf9a62', LINE = 'rgba(60,32,20,.55)', GOLD = '#f2c94c', GOLD_D = '#b8892a';
  const LV = { 1: { trim: '#ffffff', a: '#ff9ac6', b: '#ffd0e4' }, 2: { trim: '#cfe8ff', a: '#7ab8ff', b: '#d6ecff' }, 3: { trim: GOLD, a: '#c08af0', b: '#f0dcff' } };
  let memo = { key: '', list: [] }, outMemo = { src: null, list: [] };

  /** The pieces to draw in a home's room. */
  function items(map, mods, partyOn) {
    const L = map && map.plan && map.plan.layout;
    if (!L || !mods || typeof HomeWings === 'undefined' || HomeWings.keyOf(map.grid)) return [];             // (an expansion has its own furniture)
    const key = map.grid + '|' + JSON.stringify(mods) + '|' + (partyOn ? 1 : 0);
    if (memo.key === key) return memo.list;
    const at = HomeModules.spots(L), doors = HomeModules.doors(L), list = [];
    for (const M of HomeModules.LIST) {
      const lv = HomeModules.level(mods, M.id);
      if (!lv) continue;
      if (M.kind === 'room') {
        const D = doors[M.id];
        if (D) { const [fx, fy] = D.side === 'back' ? [D.wx + 0.5, D.wy + 1] : [D.wx + 1, D.wy + 0.5]; list.push({ kind: 'homeModule', id: 'door', wing: M.id, side: D.side, x: fx, y: fy, depth: fx + fy + 0.02, gx: isoX(fx, fy), gy: isoY(fx, fy), lv }); }
        continue;
      }
      const s = at[M.id];
      if (M.kind !== 'upgrade' || !s || (M.id === 'long_table' && partyOn)) continue;               // (at a party the long table is set out: partyLayout.js)
      list.push({ kind: 'homeModule', id: M.id, x: s.x, y: s.y, depth: s.flat ? -1000 : s.x + s.y, gx: isoX(s.x, s.y), gy: isoY(s.x, s.y), partyOn, lv });
    }
    memo = { key, list };
    return list;
  }
  /** The add-ons outside every home that has some. */
  function outsideItems(all) {
    if (outMemo.src === all) return outMemo.list;
    const list = [], push = (id, p, extra = {}) => list.push(Object.assign({ kind: 'homeModule', id, x: p.x, y: p.y, depth: p.x + p.y, gx: isoX(p.x, p.y), gy: isoY(p.x, p.y), lv: 1 }, extra));
    for (const [k, mods] of Object.entries(all || {})) {
      if (!k.startsWith('out:')) continue;
      const at = HomeModules.outside(BuildingSites.list[+k.slice(4)]);
      if (HomeModules.has(mods, 'lanterns')) at.lanterns.forEach((p, i) => push('lantern', p, { side: i }));
      if (HomeModules.has(mods, 'garden')) push('garden', at.garden, { along: at.garden.along });
      if (HomeModules.has(mods, 'mailbox')) push('mailbox', at.mailbox);
    }
    outMemo = { src: all, list };
    return list;
  }

  /* ---- drawing helpers ---- */
  function poly(c, pts, fill, stroke) { c.fillStyle = fill; c.beginPath(); pts.forEach(([x, y], i) => (i ? c.lineTo(x, y) : c.moveTo(x, y))); c.closePath(); c.fill(); if (stroke) { c.strokeStyle = stroke; c.lineWidth = 1; c.stroke(); } }
  function ell(c, x, y, rx, ry, fill) { c.fillStyle = fill; c.beginPath(); c.ellipse(x, y, rx, ry, 0, 0, Math.PI * 2); c.fill(); }
  function shadow(c, x, y, rx, ry, a = 0.2) { ell(c, x, y + 2, rx, ry, `rgba(30,15,10,${a})`); }
  function shade(hex) { const n = parseInt(hex.slice(1), 16), f = v => Math.round(v * 0.78); return `rgb(${f(n >> 16)},${f((n >> 8) & 255)},${f(n & 255)})`; }
  /** A box hu x hv tiles round (x, y) on screen, h px tall, `lift` px off the floor: its two front faces and its top (outlined, with a light edge). */
  function box(c, x, y, hu, hv, h, top, left, right, lift = 0) {
    const P = [[-hu, -hv], [hu, -hv], [hu, hv], [-hu, hv]].map(([u, v]) => { const [ox, oy] = sc(u, v); return [x + ox, y + oy - lift]; });
    const up = p => [p[0], p[1] - h];
    poly(c, [P[3], P[2], up(P[2]), up(P[3])], left, LINE);
    poly(c, [P[2], P[1], up(P[1]), up(P[2])], right, LINE);
    const T = P.map(up);
    poly(c, T, top, LINE);
    c.strokeStyle = 'rgba(255,255,255,.35)'; c.lineWidth = 1; c.beginPath(); c.moveTo(T[3][0], T[3][1]); c.lineTo(T[2][0], T[2][1]); c.lineTo(T[1][0], T[1][1]); c.stroke();
    return T;
  }
  function legs(c, x, y, hu, hv, h, col) { c.fillStyle = col; for (const [u, v] of [[-hu, -hv], [hu, -hv], [hu, hv], [-hu, hv]]) { const [ox, oy] = sc(u, v); c.fillRect(x + ox - 1.5, y + oy - h, 3, h); } }
  function sparkle(c, x, y, now, k = 0) { const t = (now / 900 + k) % 1, a = Math.sin(t * Math.PI); c.globalAlpha = a; c.fillStyle = '#fff6c8'; c.fillRect(x - 0.75, y - 4 * a, 1.5, 8 * a); c.fillRect(x - 4 * a, y - 0.75, 8 * a, 1.5); c.globalAlpha = 1; }
  function heart(c, x, y, r, fill) { ell(c, x - r * 0.5, y, r * 0.6, r * 0.6, fill); ell(c, x + r * 0.5, y, r * 0.6, r * 0.6, fill); poly(c, [[x - r * 1.05, y + r * 0.2], [x + r * 1.05, y + r * 0.2], [x, y + r * 1.3]], fill); }
  function edge(c, x, y, u0, v0, u1, v1, h, col, w = 1.5) { const [ax, ay] = sc(u0, v0), [bx, by] = sc(u1, v1); c.strokeStyle = col; c.lineWidth = w; c.beginPath(); c.moveTo(x + ax, y + ay - h); c.lineTo(x + bx, y + by - h); c.stroke(); }

  /* ---- the upgrades ---- */
  function rug(c, x, y, lv) {
    const s = [1, 1, 1.12, 1.22][lv], rx = 112 * s, ry = 56 * s;
    const rings = lv === 3 ? ['#e05050', '#ff9a3c', '#ffd84a', '#6cc46c', '#5fa0e0', '#9b6ee0', '#fff4fa'] : lv === 2 ? ['#7a5ad0', '#c8b0ff', '#9b7ef0', '#f6f0ff', '#ffb0d0', '#fff4fa'] : ['#e06a9a', '#ffc4dc', '#f59ac0', '#fff0f6', '#bfa3ff', '#ffe8a8'];
    ell(c, x, y + 3, rx + 4, ry + 2, 'rgba(30,15,10,.15)');
    rings.forEach((col, i) => ell(c, x, y, rx * (1 - i * 0.13), ry * (1 - i * 0.13), col));
    c.fillStyle = rings[0];
    for (let i = 0; i < 22; i++) { const a = i / 22 * Math.PI * 2; c.fillRect(x + Math.cos(a) * (rx + 3) - 1.5, y + Math.sin(a) * (ry + 1.5) - 1.5, 3, 3); }   // the tassels
    if (lv >= 2) for (let i = 0; i < 6; i++) { const a = i / 6 * Math.PI * 2 + 0.3; heart(c, x + Math.cos(a) * rx * 0.58, y + Math.sin(a) * ry * 0.58 - 2, 4, lv === 3 ? '#ffffff' : '#ff6fa8'); }
    if (lv >= 3) for (const [a, col] of [[0.6, '#ff9ac6'], [2.2, '#9fd8ff'], [3.6, '#ffe08a'], [5.0, '#c8a8ff']]) {          // cushions round the edge
      const px = x + Math.cos(a) * rx * 0.86, py = y + Math.sin(a) * ry * 0.86;
      ell(c, px, py + 3, 13, 6, 'rgba(30,15,10,.2)'); ell(c, px, py - 3, 13, 8, col); ell(c, px - 3, py - 6, 6, 3, 'rgba(255,255,255,.5)'); ell(c, px, py - 3, 2, 1.5, GOLD_D);
    }
  }
  function desk(c, x, y, lv, now) {
    const top = lv === 3 ? '#f7e6f0' : lv === 2 ? '#e2f0ff' : WOOD_L, side = lv === 3 ? '#e2c6d8' : lv === 2 ? '#b8d4f0' : WOOD, dark = lv === 3 ? '#c4a0b8' : lv === 2 ? '#8eb0d4' : WOOD_D;
    shadow(c, x, y, 34, 12);
    legs(c, x, y, 0.28, 0.4, 20, dark);
    if (lv >= 2) box(c, x, y, 0.27, 0.38, 9, side, side, dark, 10);                                  // a drawer under the top
    box(c, x, y, 0.3, 0.42, 5, top, side, dark, 20);
    if (lv === 3) edge(c, x, y, 0.3, -0.42, 0.3, 0.42, 21, GOLD);
    const [px, py] = [x - 6, y - 27];
    if (lv >= 2) for (let i = 0; i < 3; i++) poly(c, [[px - 16 + i * 2, py - 6 - i * 2], [px - 6 + i * 2, py - 11 - i * 2], [px + 2 + i * 2, py - 7 - i * 2], [px - 8 + i * 2, py - 2 - i * 2]], ['#fff4c8', '#d8f0ff', '#ffe0f0'][i], LINE);   // a stack of paper
    poly(c, [[px - 12, py], [px, py - 6], [px + 10, py - 1], [px - 2, py + 5]], '#ffffff', LINE);  // a card and its envelope
    poly(c, [[px + 4, py + 2], [px + 15, py - 3], [px + 22, py + 1], [px + 11, py + 6]], '#ff8fc8', LINE);
    heart(c, px + 13, py + 0.5, 2, '#e0304f');
    c.fillStyle = '#5fa0e0'; c.fillRect(x + 12, y - 40, 3, 12); c.fillStyle = '#f2c94c'; c.fillRect(x + 16, y - 38, 3, 10); c.fillStyle = '#e0304f'; c.fillRect(x + 20, y - 39, 2, 11);
    box(c, x + 17, y - 27, 0.07, 0.07, 6, '#a0603a', '#8a5030', '#6e3e24');                    // the pot of pens
    if (lv === 3) { box(c, x - 16, y - 25, 0.06, 0.06, 5, GOLD, GOLD_D, '#8a6a20'); ell(c, x - 16, y - 34, 4, 2.4, '#e0304f'); sparkle(c, x - 16, y - 40, now); }   // the seal and its stamp
  }
  function table(c, x, y, lv) {                                                                    // folded against the wall, with chairs stacked by it
    const cloth = lv === 3 ? '#ffffff' : lv === 2 ? '#cfe8ff' : '#ffc4dc';
    shadow(c, x, y, 36, 12, 0.16);
    poly(c, [[x - 20, y - 2], [x - 6, y - 10], [x - 6, y - 54], [x - 20, y - 46]], WOOD, LINE);
    poly(c, [[x - 6, y - 10], [x - 2, y - 8], [x - 2, y - 52], [x - 6, y - 54]], WOOD_D, LINE);
    poly(c, [[x - 18, y - 6], [x - 8, y - 12], [x - 8, y - 50], [x - 18, y - 44]], cloth);
    if (lv === 3) { c.strokeStyle = GOLD; c.lineWidth = 1.5; c.beginPath(); c.moveTo(x - 18, y - 9); c.lineTo(x - 8, y - 15); c.stroke(); for (let i = 0; i < 4; i++) ell(c, x - 17 + i * 3, y - 8 - i * 1.8, 1.4, 1.4, '#ffd6e8'); }
    const chairs = 2 + lv;
    for (let i = 0; i < chairs; i++) { const yy = y - 3 - i * 7; box(c, x + 16, yy, 0.17, 0.17, 3, ['#ffd0e4', '#cfe8ff', '#fff2a8', '#d8f5d0', '#f0dcff'][i], '#c58aa6', '#a87a92'); }
    c.fillStyle = '#c58aa6'; c.fillRect(x + 22, y - 10 - chairs * 7, 3, chairs * 7 - 4);
  }
  function music(c, x, y, lv, now, on) {
    const L = LV[lv], t = now / 1000, lift = lv >= 2 ? 12 : 8, h = 14 + lv * 2;
    shadow(c, x, y, 24, 9);
    if (lv >= 2) legs(c, x, y, 0.18, 0.18, 12, WOOD_D);
    box(c, x, y, 0.2, 0.2, h, L.b, L.a, shade(L.a), lift);
    edge(c, x, y, -0.2, 0.2, 0.2, 0.2, lift + h / 2, L.trim, 2); edge(c, x, y, 0.2, 0.2, 0.2, -0.2, lift + h / 2, L.trim, 2);
    const top = y - lift - h;
    poly(c, [[x - 16, top + 2], [x, top - 6], [x + 4, top - 20], [x - 12, top - 12]], L.a, LINE);   // its open lid, with a mirror
    poly(c, [[x - 13, top], [x - 1, top - 6], [x + 2, top - 17], [x - 10, top - 11]], '#dff2ff');
    const turn = Math.sin(t * 3) * 3;
    ell(c, x + turn, top - 4, 3, 6, '#ffffff'); ell(c, x + turn, top - 11, 2.2, 2.2, '#ffe0c8'); ell(c, x + turn, top - 3, 5, 1.6, L.a);   // the little dancer on top, in a tutu
    if (lv === 3) {                                                                                // a golden horn beside it, like a gramophone
      c.fillStyle = GOLD_D; c.fillRect(x + 12, top + 4, 2, 10);
      poly(c, [[x + 13, top + 4], [x + 22, top - 14], [x + 34, top - 4], [x + 14, top + 6]], GOLD, LINE);
      ell(c, x + 28, top - 9, 7, 9, '#fff1b8');
      sparkle(c, x + 30, top - 20, now, 0.3);
    }
    if (on) for (let i = 0; i < 2 + lv; i++) {                                                        // notes float up while a party is on
      const k = (t * 0.6 + i / (2 + lv)) % 1, nx = x + 8 + Math.sin((k + i) * 6) * (8 + lv * 3), ny = top - 12 - k * 50, col = ['#e0304f', '#5fa0e0', '#9b59d0', '#f29a2e', '#3fae6a'][i % 5];
      c.globalAlpha = 1 - k; ell(c, nx, ny, 3, 2.3, col); c.fillStyle = col; c.fillRect(nx + 2, ny - 10, 1.5, 10); c.globalAlpha = 1;
    }
  }
  function stove(c, x, y, lv, now, on) {
    const t = now / 1000, body = lv === 3 ? '#f4eee6' : lv === 2 ? '#7aa6d8' : '#5a5f6a', bodyL = lv === 3 ? '#e2d8ca' : lv === 2 ? '#5f8cc0' : '#3f434c', bodyD = lv === 3 ? '#c8bca8' : lv === 2 ? '#4a74a6' : '#30333a';
    if (lv >= 2) {                                                                                  // a counter beside it with a little cake on it
      const [ox, oy] = sc(0, 0.62);
      shadow(c, x + ox, y + oy, 26, 10);
      box(c, x + ox, y + oy, 0.3, 0.28, 24, '#f0e2c8', WOOD, WOOD_D);
      ell(c, x + ox, y + oy - 28, 10, 4.5, '#ffffff'); box(c, x + ox, y + oy - 29, 0.09, 0.09, 8, '#ffd0e4', '#f5b8d0', '#e8a0bc'); ell(c, x + ox - 1, y + oy - 38, 2, 2, '#e0304f');
    }
    shadow(c, x, y, 34, 12);
    box(c, x, y, 0.34, 0.3, 30, body, bodyL, bodyD);
    const [fx, fy] = sc(0.34, 0); c.fillStyle = '#1e2026'; c.fillRect(x + fx / 2 - 7, y + fy / 2 - 21, 14, 11);
    c.globalAlpha = on ? 0.7 + Math.sin(t * 9) * 0.3 : 0.4; c.fillStyle = '#ff9a3c'; c.fillRect(x + fx / 2 - 5, y + fy / 2 - 17, 10, 6); c.fillStyle = '#ffe07a'; c.fillRect(x + fx / 2 - 2, y + fy / 2 - 15, 4, 3); c.globalAlpha = 1;   // the fire in its door
    if (lv === 3) { c.strokeStyle = GOLD; c.lineWidth = 1.5; c.strokeRect(x + fx / 2 - 8, y + fy / 2 - 22, 16, 13); }
    ell(c, x - 6, y - 32, 9, 4.5, '#2a2c32'); ell(c, x - 6, y - 32, 6, 3, '#40444c');
    const pot = lv === 3 ? ['#e8955a', '#c87440', '#a85e30'] : ['#c0c8d0', '#9aa4ae', '#7f8892'];
    box(c, x + 8, y - 30, 0.12, 0.12, 10, pot[0], pot[1], pot[2]);                                 // a pot on the stove, steaming
    for (let i = 0; i < 2; i++) { const k = (t * 0.5 + i / 2) % 1; c.globalAlpha = 0.5 * (1 - k); ell(c, x + 8 + Math.sin(k * 7 + i) * 4, y - 46 - k * 26, 4 + k * 4, 3 + k * 3, '#ffffff'); c.globalAlpha = 1; }
    c.fillStyle = WOOD_D; c.fillRect(x - 30, y - 56, 2, 26); c.fillRect(x - 36, y - 56, 14, 2);   // a rail of hanging spoons (and a pan, higher up)
    ell(c, x - 33, y - 47, 3, 2.4, '#c0c8d0'); ell(c, x - 26, y - 46, 3, 2.4, '#c0c8d0');
    if (lv === 3) { ell(c, x - 30, y - 62, 6, 4, '#c87440'); ell(c, x - 30, y - 62, 4, 2.6, '#e8955a'); }
  }
  function flowers(c, x, y, lv, now) {
    const boxes = lv >= 2 ? [[0, -0.22], [0, 0.22]] : [[0, 0]], pot = lv === 3 ? ['#f4eee6', '#e2d8ca', '#c8bca8'] : lv === 2 ? ['#7fb8e0', '#6aa0c8', '#5588b0'] : ['#c8784a', '#a8582c', '#86461f'];
    const cols = lv === 3 ? ['#ff6fa8', '#ffffff', '#ffd84a', '#c08af0', '#ff8a3c'] : lv === 2 ? ['#5fa0e0', '#ffd84a', '#ff6fa8', '#ffffff', '#b07ce8'] : ['#ff6fa8', '#ffd84a', '#ff8a3c', '#b07ce8', '#ffffff'];
    for (const [u, v] of boxes) {
      const [ox, oy] = sc(u, v), bx = x + ox, by = y + oy, hv = lv >= 2 ? 0.2 : 0.4, n = lv >= 2 ? 4 : 6;
      shadow(c, bx, by, 26, 9, 0.16);
      box(c, bx, by, 0.17, hv, 14, pot[0], pot[1], pot[2]);
      if (lv === 3) edge(c, bx, by, 0.17, -hv, 0.17, hv, 8, GOLD);
      ell(c, bx, by - 15, 14, 5, '#5a3a20');
      for (let i = 0; i < n; i++) {
        const w = (i - (n - 1) / 2) / ((n - 1) / 2), [sx, sy] = sc(0, w * (hv - 0.06)), sway = Math.sin(now / 700 + i + v * 5) * 1.5, fx = bx + sx + sway, fy = by + sy - 26 - (i % 2) * 6;
        c.fillStyle = '#4f9a3a'; c.fillRect(bx + sx - 0.8, fy, 1.6, by + sy - 15 - fy);
        ell(c, bx + sx + 3, fy + 6, 3, 1.6, '#6cbf4a');
        for (let k = 0; k < 5; k++) { const a = k / 5 * Math.PI * 2; ell(c, fx + Math.cos(a) * 3, fy + Math.sin(a) * 2.4, 2.5, 2.1, cols[(i + (v > 0 ? 2 : 0)) % cols.length]); }
        ell(c, fx, fy, 1.6, 1.4, '#ffe066');
      }
    }
    if (lv >= 2) {                                                                                   // a butterfly visits
      const t = now / 1000, bx = x + Math.sin(t * 0.8) * 16, by = y - 52 + Math.sin(t * 1.7) * 6, f = Math.abs(Math.sin(t * 12)), wing = lv === 3 ? '#ffd84a' : '#9fd8ff';
      ell(c, bx - 3 * f, by, 3 * f + 0.5, 2.6, wing); ell(c, bx + 3 * f, by, 3 * f + 0.5, 2.6, wing); c.fillStyle = '#3a2a2a'; c.fillRect(bx - 0.6, by - 2.5, 1.2, 5);
    }
  }

  /* ---- the doors to the expansions, in the walls ---- */
  function door(c, d, now) {
    const back = d.side === 'back', F = (u, h) => { const fx = back ? d.x - 0.5 + u : d.x, fy = back ? d.y : d.y - 0.5 + u; return [isoX(fx, fy), isoY(fx, fy) - h]; };
    const arch = (u0, u1, h0, h1, n = 10) => { const pts = [F(u0, 0)]; for (let i = 0; i <= n; i++) { const a = Math.PI * i / n, u = (u0 + u1) / 2 - Math.cos(a) * (u1 - u0) / 2; pts.push(F(u, h0 + Math.sin(a) * (h1 - h0))); } pts.push(F(u1, 0)); return pts; };
    const win = (u0, u1) => { const pts = [F(u0, 30)]; for (let i = 0; i <= 6; i++) { const a = Math.PI * i / 6, u = (u0 + u1) / 2 - Math.cos(a) * (u1 - u0) / 2; pts.push(F(u, 36 + Math.sin(a) * 5)); } pts.push(F(u1, 30)); return pts; };
    const sun = d.wing === 'sunroom', frame = sun ? '#ffd27a' : '#9fd0ff', panel = sun ? '#ffb84a' : '#6aa8e8', dark = sun ? '#c88420' : '#3f78b8';
    poly(c, arch(0.12, 0.88, 46, 60), frame, LINE);                                                // the frame
    poly(c, arch(0.2, 0.8, 42, 54), panel, LINE);                                                  // the door
    const [mx0, my0] = F(0.5, 2), [mx1, my1] = F(0.5, 53); c.strokeStyle = dark; c.lineWidth = 1.5; c.beginPath(); c.moveTo(mx0, my0); c.lineTo(mx1, my1); c.stroke();
    poly(c, win(0.27, 0.45), '#fff6dc', LINE); poly(c, win(0.55, 0.73), '#fff6dc', LINE);          // two little windows
    const [kx, ky] = F(0.62, 22); ell(c, kx, ky, 2.2, 2.2, GOLD);                                   // the knob
    const [sx, sy] = F(0.5, 72);                                                                    // and a sign over it
    ell(c, sx, sy, 11, 9, '#ffffff'); ell(c, sx, sy, 9.5, 7.5, sun ? '#fff1b8' : '#e4f2ff');
    if (sun) { ell(c, sx, sy, 3.5, 3.5, '#ffb000'); for (let i = 0; i < 8; i++) { const a = i / 8 * Math.PI * 2; ell(c, sx + Math.cos(a) * 5.5, sy + Math.sin(a) * 5, 1.6, 1.6, '#ffd84a'); } }
    else {                                                                                          // a die
      poly(c, [[sx - 5, sy - 2], [sx, sy - 5], [sx + 5, sy - 2], [sx, sy + 1]], '#ffffff', LINE); poly(c, [[sx - 5, sy - 2], [sx, sy + 1], [sx, sy + 6], [sx - 5, sy + 3]], '#e8e8f4', LINE); poly(c, [[sx, sy + 1], [sx + 5, sy - 2], [sx + 5, sy + 3], [sx, sy + 6]], '#d0d0e4', LINE);
      ell(c, sx, sy - 2, 1, 0.8, '#e0304f'); ell(c, sx - 2.5, sy + 2, 0.9, 0.9, '#e0304f'); ell(c, sx + 2.5, sy + 2, 0.9, 0.9, '#e0304f');
    }
    sparkle(c, sx + 9, sy - 8, now, sun ? 0 : 0.5);
  }

  /* ---- outside the front door ---- */
  function lantern(c, x, y, now) {
    const g = typeof window !== 'undefined' && window.ponyscapes && window.ponyscapes.game, night = !!(g && typeof DayCycle !== 'undefined' && LightSources.isDark(g.tick || 0));
    shadow(c, x, y, 8, 3.5);
    c.fillStyle = '#3a2a24'; c.fillRect(x - 1.5, y - 44, 3, 44); c.fillRect(x - 4, y - 3, 8, 3); c.fillRect(x - 1, y - 46, 9, 2); c.fillRect(x + 6, y - 46, 1.5, 5);
    const lx = x + 7, ly = y - 34;
    if (night) { c.globalAlpha = 0.3; ell(c, lx, ly, 15, 15, '#ffd27a'); c.globalAlpha = 1; }
    poly(c, [[lx - 4, ly - 6], [lx + 4, ly - 6], [lx + 5, ly + 5], [lx - 5, ly + 5]], '#3a2a24');
    c.globalAlpha = night ? 0.85 + Math.sin(now / 300) * 0.1 : 0.45; poly(c, [[lx - 3, ly - 4], [lx + 3, ly - 4], [lx + 3.5, ly + 4], [lx - 3.5, ly + 4]], '#ffcf5a'); c.globalAlpha = 1;
    poly(c, [[lx - 5, ly - 6], [lx + 5, ly - 6], [lx, ly - 11]], '#e0304f');
  }
  function garden(c, d, now) {
    const along = d.along === 'y', S = (u, v) => sc(along ? v : u, along ? u : v);
    const P = [[-0.78, -0.3], [0.78, -0.3], [0.78, 0.3], [-0.78, 0.3]].map(([u, v]) => { const [ox, oy] = S(u, v); return [d.gx + ox, d.gy + oy]; });
    shadow(c, d.gx, d.gy, 60, 22, 0.12);
    poly(c, P.map(([px, py]) => [px, py - 5]), '#6b4528', LINE);                                    // a raised bed of earth in a little white fence
    poly(c, [P[3], P[2], [P[2][0], P[2][1] - 5], [P[3][0], P[3][1] - 5]], '#4a2e18');
    poly(c, [P[2], P[1], [P[1][0], P[1][1] - 5], [P[2][0], P[2][1] - 5]], '#3a2412');
    const fence = (a, b) => { c.fillStyle = '#ffffff'; for (let i = 0; i <= 6; i++) { const k = i / 6; c.fillRect(a[0] + (b[0] - a[0]) * k - 1, a[1] + (b[1] - a[1]) * k - 12, 2, 10); } c.strokeStyle = '#ffffff'; c.lineWidth = 1.5; c.beginPath(); c.moveTo(a[0], a[1] - 8); c.lineTo(b[0], b[1] - 8); c.stroke(); };
    fence(P[0], P[1]);
    for (let i = 0; i < 3; i++) {                                                                   // berry bushes
      const [ox, oy] = S(-0.5 + i * 0.5, -0.02), bx = d.gx + ox, by = d.gy + oy - 8;
      ell(c, bx, by, 10, 7, '#3f8a3a'); ell(c, bx - 3, by - 3, 6, 4.5, '#56a84a'); ell(c, bx + 4, by - 1, 5, 4, '#4a9a40');
      for (let k = 0; k < 4; k++) ell(c, bx - 5 + k * 3.4, by - 1 + (k % 2) * 3, 1.8, 1.8, ['#e0304f', '#5a5ad0', '#e0304f', '#9b3fd0'][(k + i) % 4]);
    }
    for (let i = 0; i < 5; i++) {                                                                   // flowers along the front
      const [ox, oy] = S(-0.66 + i * 0.33, 0.2), fx = d.gx + ox + Math.sin(now / 800 + i), fy = d.gy + oy - 13;
      c.fillStyle = '#4f9a3a'; c.fillRect(fx - 0.6, fy, 1.2, 7);
      for (let k = 0; k < 5; k++) { const a = k / 5 * Math.PI * 2; ell(c, fx + Math.cos(a) * 2.4, fy + Math.sin(a) * 2, 2, 1.7, ['#ff6fa8', '#ffd84a', '#ffffff', '#b07ce8', '#ff8a3c'][i]); }
      ell(c, fx, fy, 1.2, 1.1, '#ffe066');
    }
    fence(P[0], P[3]); fence(P[1], P[2]); fence(P[3], P[2]);
  }
  function mailbox(c, x, y, now) {
    shadow(c, x, y, 10, 4);
    c.fillStyle = WOOD_D; c.fillRect(x - 2, y - 26, 4, 26);
    box(c, x, y, 0.1, 0.2, 12, '#ff7a9c', '#e05078', '#c03a60', 26);
    const T = y - 38;
    ell(c, x, T, 8.5, 5, '#ff9ab4');                                                                 // its round top
    const [fx, fy] = sc(0, 0.2); c.fillStyle = '#ffffff'; c.fillRect(x + fx - 3, y + fy - 34, 6, 4);   // a letter peeking out
    heart(c, x + fx, y + fy - 33, 1.2, '#e0304f');
    c.fillStyle = '#3a2a24'; c.fillRect(x + 7, T - 6, 1.5, 12);                                    // the flag is up: mail!
    poly(c, [[x + 8.5, T - 6], [x + 15, T - 4 + Math.sin(now / 500) * 1.5], [x + 8.5, T - 1]], '#ffd84a', LINE);
  }

  function draw(c, d, now) {
    c.save();
    const { gx: x, gy: y, lv } = d;
    if (d.id === 'cozy_rug') rug(c, x, y, lv);
    else if (d.id === 'card_desk') desk(c, x, y, lv, now);
    else if (d.id === 'long_table') table(c, x, y, lv);
    else if (d.id === 'music_box') music(c, x, y, lv, now, d.partyOn);
    else if (d.id === 'kitchen') stove(c, x, y, lv, now, d.partyOn);
    else if (d.id === 'flower_boxes') flowers(c, x, y, lv, now);
    else if (d.id === 'door') door(c, d, now);
    else if (d.id === 'lantern') lantern(c, x, y, now);
    else if (d.id === 'garden') garden(c, d, now);
    else if (d.id === 'mailbox') mailbox(c, x, y, now);
    c.restore();
  }
  return { items, outsideItems, draw };
})();
