'use strict';
/* CLIENT - the furniture of a party (shared/partyLayout.js tells where each thing stands): tables in their cloths with the food on them (cupcakes,
 * sandwiches, a fruit bowl, a punch bowl, cookies, a pie, a candy jar, muffins, a birthday cake, ice cream, salad), chairs, the games (a ring toss,
 * a piñata on its post, a beanbag board) and a pile of presents. The renderer asks PartyProps.items(party) for depth-sorted items and draws each with
 * PartyProps.draw; what a pony holds while it eats or plays is drawn by EventSprites.prop. */
const PartyProps = (() => {
  const CLOTH = { pink: ['#ffc4dc', '#ff8fbf'], white: ['#ffffff', '#f2dfe8'], gingham: ['#ffffff', '#e0524a'], blue: ['#cfe8ff', '#5fa0e0'], green: ['#d8f3c4', '#6fbf5f'], red: ['#ffd9d0', '#e04a4a'] };
  const WOOD = '#8a5a33', WOOD_D = '#6a4426';
  const sc = (dx, dy) => [(dx - dy) * TILE_HALF_W, (dx + dy) * TILE_HALF_H];
  const cache = new Map();

  /** The props of a party or a town event: [{ kind: 'partyProp', what, depth, gx, gy, ... }]. While the ponies set up, they appear one by one. */
  function items(P, from = 0) {
    if (typeof PartyLayout === 'undefined' || !P) return [];
    const key = `${P.x}|${P.y}|${P.r}|${P.venue}|${P.event}|${P.wedding}|${P.festival}|${P.deco}|${P.phase}|${P.longTable ? 1 : 0}|${from}`;
    if (cache.has(key)) return cache.get(key);
    const L = PartyLayout.of(P), list = [];
    L.props.forEach((p, i) => {
      if (p.what === 'balloons') return;                                                       // (drawn by the renderer with the party's other balloons)
      const depth = p.x + p.y - (p.what === 'chair' ? 0.05 : 0);
      list.push(Object.assign({}, p, { kind: 'partyProp', wed: !!P.wedding, seed: i, depth, gx: isoX(p.x, p.y), gy: isoY(p.x, p.y) }));
    });
    const shown = P.phase === 'party' || P.phase === undefined ? list : list.slice(0, Math.ceil((P.deco || 0) * list.length));
    if (cache.size > 8) cache.clear();
    cache.set(key, shown);
    return shown;
  }

  function poly(c, pts, fill) { c.fillStyle = fill; c.beginPath(); pts.forEach(([x, y], i) => (i ? c.lineTo(x, y) : c.moveTo(x, y))); c.closePath(); c.fill(); }
  function ell(c, x, y, rx, ry, fill) { c.fillStyle = fill; c.beginPath(); c.ellipse(x, y, rx, ry, 0, 0, Math.PI * 2); c.fill(); }

  /** A flat box top (w x d tiles, along x or y) at height h over (x, y): its four corners on screen, the front corner last-but-one. */
  function corners(x, y, hu, hv, along, h) {
    const pts = [[-hu, -hv], [hu, -hv], [hu, hv], [-hu, hv]].map(([u, v]) => { const [ox, oy] = along === 'y' ? sc(v, u) : sc(u, v); return [x + ox, y + oy - h]; });
    return pts;
  }
  /** A box's top and its two front faces (a skirt hanging `drop` px). */
  function slab(c, pts, top, side, drop) {
    let f = 0; pts.forEach((p, i) => { if (p[1] > pts[f][1]) f = i; });
    const prev = pts[(f + 3) % 4], front = pts[f], next = pts[(f + 1) % 4], dn = p => [p[0], p[1] + drop];
    poly(c, [prev, front, dn(front), dn(prev)], side); poly(c, [front, next, dn(next), dn(front)], shade(side, 0.88));
    poly(c, pts, top);
  }
  function shade(hex, k) {
    const n = parseInt(hex.slice(1), 16), r = Math.round(((n >> 16) & 255) * k), g = Math.round(((n >> 8) & 255) * k), b = Math.round((n & 255) * k);
    return '#' + ((1 << 24) | (r << 16) | (g << 8) | b).toString(16).slice(1);
  }

  function table(c, d, now) {
    const x = d.gx, y = d.gy, H = 15, cl = CLOTH[d.cloth] || CLOTH.pink;
    ell(c, x, y + 1, 30, 9, 'rgba(0,0,0,.16)');
    const legs = corners(x, y, 0.4, 0.26, d.along, 0);
    c.fillStyle = WOOD_D; for (const [lx, ly] of legs) c.fillRect(lx - 1, ly - H, 2.2, H);
    const top = corners(x, y, 0.5, 0.34, d.along, H);
    slab(c, top, cl[0], cl[1], 6);
    if (d.cloth === 'gingham') { c.fillStyle = 'rgba(224,82,74,.55)'; for (let i = -2; i <= 2; i++) for (let j = -1; j <= 1; j++) if ((i + j) % 2 === 0) { const [ox, oy] = d.along === 'y' ? sc(j * 0.2, i * 0.18) : sc(i * 0.18, j * 0.2); c.fillRect(x + ox - 3, y + oy - H - 1.5, 6, 3); } }
    else { c.fillStyle = cl[1]; const [ax, ay] = d.along === 'y' ? sc(0, -0.5) : sc(-0.5, 0), [bx, by] = d.along === 'y' ? sc(0, 0.5) : sc(0.5, 0); c.globalAlpha = 0.35; c.beginPath(); c.moveTo(x + ax, y + ay - H); c.lineTo(x + bx, y + by - H); c.lineWidth = 3; c.strokeStyle = cl[1]; c.stroke(); c.globalAlpha = 1; }
    food(c, d.food, x, y - H - 1, now, d.seed || 0);
  }

  function plate(c, x, y, w = 11) { ell(c, x, y + 1, w, w * 0.42, 'rgba(0,0,0,.12)'); ell(c, x, y, w, w * 0.42, '#ffffff'); ell(c, x, y, w * 0.72, w * 0.3, '#eef0f4'); }
  function cupcake(c, x, y, frost, wrap = '#ff8fbf') {
    poly(c, [[x - 3.2, y - 4], [x + 3.2, y - 4], [x + 2.4, y], [x - 2.4, y]], wrap);
    ell(c, x, y - 5, 3.8, 2.6, frost); ell(c, x - 0.8, y - 6, 1.6, 1, '#ffffff'); ell(c, x, y - 7.6, 1.2, 1.2, '#e0283a');
  }
  function food(c, what, x, y, now, seed) {
    switch (what) {
      case 'cupcakes': plate(c, x, y); cupcake(c, x - 5, y + 0.5, '#ffd1e6'); cupcake(c, x + 5, y, '#c8f0ff', '#8fd17a'); cupcake(c, x, y - 2, '#fff1a8', '#b98cff'); break;
      case 'muffins': plate(c, x, y); for (const [ox, oy] of [[-5, 0.5], [5, 0], [0, -2]]) { poly(c, [[x + ox - 3, y + oy - 3.5], [x + ox + 3, y + oy - 3.5], [x + ox + 2.3, y + oy], [x + ox - 2.3, y + oy]], '#c9a06a'); ell(c, x + ox, y + oy - 4.6, 3.8, 2.8, '#b07a3a'); c.fillStyle = '#4a4ab0'; c.fillRect(x + ox - 1.5, y + oy - 5.5, 1.3, 1.3); c.fillRect(x + ox + 1, y + oy - 4.5, 1.3, 1.3); } break;
      case 'sandwiches': plate(c, x, y); for (const [ox, oy] of [[-4.5, 0], [0, -1.5], [4.5, 0.2]]) { poly(c, [[x + ox - 3.5, y + oy], [x + ox + 3.5, y + oy], [x + ox, y + oy - 5]], '#f3d9a2'); c.fillStyle = '#8fd17a'; c.fillRect(x + ox - 3, y + oy - 1.6, 6, 1); c.fillStyle = '#ff9fc8'; c.fillRect(x + ox - 2.5, y + oy - 2.6, 5, 0.8); } break;
      case 'fruit': case 'salad': ell(c, x, y + 1, 10, 4, 'rgba(0,0,0,.12)'); poly(c, [[x - 9, y - 3], [x + 9, y - 3], [x + 6, y + 1.5], [x - 6, y + 1.5]], what === 'salad' ? '#c8e8ff' : '#e8b06a');
        for (const [ox, oy, col] of (what === 'salad' ? [[-4, -4, '#6fbf5f'], [0, -5, '#8fd17a'], [4, -4, '#4f9f3f'], [-1, -3, '#ff8a3a'], [2, -6, '#e0283a']] : [[-4, -4, '#e0283a'], [0, -5.5, '#8fd17a'], [4, -4, '#ff9a3a'], [-1.5, -3, '#ffd54f'], [2, -6.5, '#b0285a']])) ell(c, x + ox, y + oy, 2.6, 2.4, col);
        break;
      case 'punch': ell(c, x, y + 1, 10, 4, 'rgba(0,0,0,.12)'); poly(c, [[x - 8, y - 5], [x + 8, y - 5], [x + 5, y + 1], [x - 5, y + 1]], 'rgba(220,235,245,.9)'); ell(c, x, y - 5, 8, 2.6, '#ff6f9c'); ell(c, x - 2, y - 5.5, 2.5, 0.8, '#ffb3cc');
        c.strokeStyle = '#c0c8d0'; c.lineWidth = 1.2; c.beginPath(); c.moveTo(x + 3, y - 5); c.lineTo(x + 7, y - 11); c.stroke();
        for (const ox of [-13, 12]) { poly(c, [[x + ox - 2, y - 4], [x + ox + 2, y - 4], [x + ox + 1.5, y], [x + ox - 1.5, y]], 'rgba(220,235,245,.9)'); c.fillStyle = '#ff6f9c'; c.fillRect(x + ox - 1.6, y - 3, 3.2, 2.4); }
        break;
      case 'cookies': plate(c, x, y); for (const [ox, oy] of [[-4, 0.5], [3.5, 0], [0, -1.6], [-0.5, 1.5]]) { ell(c, x + ox, y + oy - 1, 3.2, 1.8, '#d9a05a'); c.fillStyle = '#5a3a20'; c.fillRect(x + ox - 1, y + oy - 1.6, 1, 1); c.fillRect(x + ox + 1, y + oy - 0.8, 1, 1); } break;
      case 'candy': ell(c, x, y + 1, 6, 2.4, 'rgba(0,0,0,.12)'); poly(c, [[x - 5, y - 11], [x + 5, y - 11], [x + 5, y], [x - 5, y]], 'rgba(220,240,255,.75)'); ell(c, x, y - 11, 5, 1.8, '#ff6fa8');
        ['#ff4d4d', '#ffd54f', '#5fb6f0', '#8fd17a', '#b98cff', '#ff9a3a'].forEach((col, i) => ell(c, x - 3 + (i % 3) * 3, y - 2.5 - Math.floor(i / 3) * 3.5, 1.4, 1.4, col)); break;
      case 'pie': ell(c, x, y + 1, 11, 4.4, 'rgba(0,0,0,.12)'); ell(c, x, y, 11, 4.4, '#c9c3d0'); ell(c, x, y - 1.5, 9.5, 3.8, '#d99a4a'); c.strokeStyle = '#b87a30'; c.lineWidth = 1;
        for (let i = -2; i <= 2; i++) { c.beginPath(); c.moveTo(x + i * 3.2 - 1.5, y - 4.5); c.lineTo(x + i * 3.2 + 1.5, y + 1.5); c.stroke(); } break;
      case 'icecream': for (const [ox, col] of [[-6, '#ffc8dc'], [6, '#fff4e6']]) { ell(c, x + ox, y, 5, 2, '#9fe0e6'); ell(c, x + ox, y - 3, 3.6, 3, col); ell(c, x + ox, y - 6, 1.2, 1.2, '#e0283a'); } break;
      case 'cake': ell(c, x, y + 1, 13, 5, 'rgba(0,0,0,.12)'); ell(c, x, y, 13, 5, '#ffffff'); c.fillStyle = '#ffe3ef'; c.fillRect(x - 8, y - 10, 16, 9); c.fillStyle = '#ff6fa8'; c.fillRect(x - 8, y - 10, 16, 2);
        c.fillStyle = '#fff6fa'; c.fillRect(x - 5, y - 16, 10, 6); c.fillStyle = '#ff6fa8'; c.fillRect(x - 5, y - 16, 10, 1.6);
        for (let i = -1; i <= 1; i++) { c.fillStyle = ['#5fb6f0', '#ffd54f', '#8fd17a'][i + 1]; c.fillRect(x + i * 3 - 0.5, y - 21, 1.5, 5); ell(c, x + i * 3 + 0.2, y - 23, 1.2, 2, Math.sin(now / 90 + i * 3) > 0 ? '#ffd54f' : '#ff9a3a'); }
        break;
    }
  }

  function chair(c, d) {
    const x = d.gx, y = d.gy, seat = d.wed ? '#ffffff' : ['#ffd1e6', '#c8f0ff', '#fff1a8', '#d8f3c4', '#e6d4ff'][(d.seed || 0) % 5], H = 9, s = 0.2;
    ell(c, x, y + 1, 11, 4, 'rgba(0,0,0,.15)');
    c.fillStyle = d.wed ? '#d8d0c8' : WOOD; for (const [lx, ly] of corners(x, y, s * 0.85, s * 0.85, 'x', 0)) c.fillRect(lx - 0.8, ly - H, 1.6, H);
    const ux = -Math.cos(d.face), uy = -Math.sin(d.face), [bx, by] = sc(ux * s, uy * s), behind = by < 0;
    const back = () => {
      const [px, py] = sc(-uy * s, ux * s);
      poly(c, [[x + bx - px, y + by - py - H], [x + bx + px, y + by + py - H], [x + bx + px, y + by + py - H - 13], [x + bx - px, y + by - py - H - 13]], shade(seat, 0.86));
      c.fillStyle = d.wed ? '#ffc4dc' : shade(seat, 0.7); c.fillRect(x + bx - 1, y + by - H - 10, 2, 2);
    };
    if (behind) back();
    slab(c, corners(x, y, s, s, 'x', H), seat, shade(seat, 0.8), 2.5);
    if (!behind) back();
  }

  function game(c, d, now) {
    const x = d.gx, y = d.gy;
    if (d.game === 'ringtoss') {
      ell(c, x, y + 1, 20, 7, 'rgba(0,0,0,.15)');
      slab(c, corners(x, y, 0.32, 0.32, 'x', 4), '#e8c27a', '#b98a4a', 3);
      const pegs = [[-0.16, -0.16], [0.16, -0.12], [0, 0.16]];
      pegs.forEach(([u, v], i) => { const [ox, oy] = sc(u, v); c.fillStyle = WOOD_D; c.fillRect(x + ox - 1, y + oy - 18, 2.2, 14); c.fillStyle = ['#ff4d4d', '#5fb6f0', '#ffd54f'][i]; c.beginPath(); c.arc(x + ox + 0.1, y + oy - 18, 1.8, 0, Math.PI * 2); c.fill(); });
      c.lineWidth = 2;
      for (const [ox, oy, col] of [[-1, -7, '#ff6fa8'], [12, -1, '#8fd17a'], [-14, 3, '#b98cff'], [18, 5, '#ff9a3a']]) { c.strokeStyle = col; c.beginPath(); c.ellipse(x + ox, y + oy, 4.5, 1.8, 0, 0, Math.PI * 2); c.stroke(); }
      const t = (now / 1200) % 1, ax = x - 30, ay = y + 8;                                       // a ring always on its way to a peg
      c.strokeStyle = '#5fb6f0'; c.beginPath(); c.ellipse(ax + (x - ax) * t, ay + (y - 18 - ay) * t - Math.sin(t * Math.PI) * 18, 4, 1.8, 0, 0, Math.PI * 2); c.stroke();
    } else if (d.game === 'pinata') {
      ell(c, x, y + 1, 14, 5, 'rgba(0,0,0,.16)');
      c.fillStyle = WOOD_D; c.fillRect(x - 1.8, y - 58, 3.6, 58); c.fillRect(x - 24, y - 58, 24, 3);
      const sw = Math.sin(now / 320) * 0.35, sx = x - 22 + Math.sin(sw) * 16, sy = y - 55 + Math.cos(sw) * 16;
      c.strokeStyle = '#ffffff'; c.lineWidth = 0.8; c.beginPath(); c.moveTo(x - 22, y - 55); c.lineTo(sx, sy); c.stroke();
      const star = (cx, cy, R, r, col) => { c.fillStyle = col; c.beginPath(); for (let i = 0; i < 10; i++) { const a = -Math.PI / 2 + i * Math.PI / 5 + sw, rr = i % 2 ? r : R; c.lineTo(cx + Math.cos(a) * rr, cy + Math.sin(a) * rr); } c.closePath(); c.fill(); };
      star(sx, sy + 9, 11, 5.5, '#ff6fa8'); star(sx, sy + 9, 7, 3.5, '#ffd54f'); ell(c, sx, sy + 9, 2.4, 2.4, '#5fb6f0');
      ['#ff4d4d', '#8fd17a', '#b98cff'].forEach((col, i) => { c.fillStyle = col; c.fillRect(sx - 5 + i * 4, sy + 17, 1.6, 8 + Math.sin(now / 200 + i) * 2); });
      ['#ff4d4d', '#ffd54f', '#5fb6f0', '#8fd17a', '#b98cff'].forEach((col, i) => ell(c, x - 22 + (i - 2) * 5 + (i % 2) * 2, y + 2 + (i % 3) - 1, 1.6, 1, col));   // treats on the grass
    } else if (d.game === 'beanbag') {
      ell(c, x, y + 1, 20, 7, 'rgba(0,0,0,.15)');
      const a = corners(x, y, 0.36, 0.22, 'y', 0), lift = [1, 1, 8, 8];                       // a board tilted up at the back
      const pts = a.map(([px, py], i) => [px, py - lift[i]]);
      c.fillStyle = WOOD_D; c.fillRect(pts[2][0] - 1, pts[2][1], 2, 8); c.fillRect(pts[3][0] - 1, pts[3][1], 2, 8);
      poly(c, pts, '#e04a4a'); c.fillStyle = '#ffffff'; const m = [(pts[0][0] + pts[3][0]) / 2, (pts[0][1] + pts[3][1]) / 2], n = [(pts[1][0] + pts[2][0]) / 2, (pts[1][1] + pts[2][1]) / 2];
      c.strokeStyle = '#ffffff'; c.lineWidth = 2; c.beginPath(); c.moveTo(m[0], m[1]); c.lineTo(n[0], n[1]); c.stroke();
      const hx = (pts[2][0] + pts[3][0]) / 2 * 0.7 + x * 0.3, hy = (pts[2][1] + pts[3][1]) / 2 * 0.7 + (y - 11) * 0.3;
      ell(c, hx, hy, 4, 2, '#2a1a10');
      for (const [ox, oy, col] of [[-18, 4, '#5fb6f0'], [-12, 7, '#ffd54f'], [14, 6, '#5fb6f0']]) { c.fillStyle = col; c.fillRect(x + ox - 2.5, y + oy - 1.5, 5, 3); }
    }
  }

  function gifts(c, d) {
    const x = d.gx, y = d.gy;
    ell(c, x, y + 1, 18, 6, 'rgba(0,0,0,.15)');
    const box = (ox, oy, s, h, col, rib) => {
      const pts = corners(x + ox, y + oy, s, s, 'x', h); slab(c, pts, col, shade(col, 0.82), h);
      c.strokeStyle = rib; c.lineWidth = 1.6; c.beginPath(); c.moveTo((pts[0][0] + pts[1][0]) / 2, (pts[0][1] + pts[1][1]) / 2); c.lineTo((pts[2][0] + pts[3][0]) / 2, (pts[2][1] + pts[3][1]) / 2);
      c.moveTo((pts[1][0] + pts[2][0]) / 2, (pts[1][1] + pts[2][1]) / 2); c.lineTo((pts[3][0] + pts[0][0]) / 2, (pts[3][1] + pts[0][1]) / 2); c.stroke();
      ell(c, (pts[0][0] + pts[2][0]) / 2 - 2, (pts[0][1] + pts[2][1]) / 2 - 1.5, 2.2, 1.6, rib); ell(c, (pts[0][0] + pts[2][0]) / 2 + 2, (pts[0][1] + pts[2][1]) / 2 - 1.5, 2.2, 1.6, rib);
    };
    box(-9, 2, 0.15, 9, '#5fb6f0', '#ffd54f'); box(9, 3, 0.13, 7, '#8fd17a', '#ff6fa8'); box(0, 0, 0.17, 12, '#ff6fa8', '#ffffff'); box(1, -12, 0.1, 6, '#b98cff', '#ffd54f');
  }

  function draw(c, d, now) {
    if (typeof c.cut === 'function') c.cut();
    if (d.what === 'table') table(c, d, now);
    else if (d.what === 'chair') chair(c, d);
    else if (d.what === 'game') game(c, d, now);
    else if (d.what === 'gifts') gifts(c, d);
  }

  return { items, draw };
})();
