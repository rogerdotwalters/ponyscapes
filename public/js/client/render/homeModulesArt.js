'use strict';
/* CLIENT - the upgrades built in a home (shared/homeModules.js), drawn in the room where HomeModules.spots puts them: a card desk with its paper and
 * pens, a long table folded against the wall (it is laid out at a party), a music box that plays (notes float up while a party is on), a kitchen
 * stove with a pot, a big round cozy rug, and flower boxes. The renderer asks HomeModulesArt.items(room, mods, partyOn) and draws each with draw(). */
const HomeModulesArt = (() => {
  const sc = (dx, dy) => [(dx - dy) * TILE_HALF_W, (dx + dy) * TILE_HALF_H];
  const WOOD = '#9a6a3e', WOOD_D = '#6e4826', WOOD_L = '#c08a58';
  let memo = { key: '', list: [] };

  function items(map, mods, partyOn) {
    const L = map && map.plan && map.plan.layout;
    if (!L || !Array.isArray(mods) || !mods.length) return [];
    const key = map.grid + '|' + mods.join(',') + '|' + (partyOn ? 1 : 0);
    if (memo.key === key) return memo.list;
    const at = HomeModules.spots(L), list = [];
    for (const id of mods) {
      const s = at[id];
      if (!s || (id === 'long_table' && partyOn)) continue;                                    // (at a party the long table is set out: partyLayout.js)
      list.push({ kind: 'homeModule', id, x: s.x, y: s.y, depth: s.flat ? -1000 : s.x + s.y, gx: isoX(s.x, s.y), gy: isoY(s.x, s.y), partyOn });
    }
    memo = { key, list };
    return list;
  }

  function poly(c, pts, fill) { c.fillStyle = fill; c.beginPath(); pts.forEach(([x, y], i) => (i ? c.lineTo(x, y) : c.moveTo(x, y))); c.closePath(); c.fill(); }
  function ell(c, x, y, rx, ry, fill) { c.fillStyle = fill; c.beginPath(); c.ellipse(x, y, rx, ry, 0, 0, Math.PI * 2); c.fill(); }
  /** A box hu x hv tiles round (x, y) on screen, h px tall: its two front faces and its top. */
  function box(c, x, y, hu, hv, h, top, left, right, lift = 0) {
    const P = [[-hu, -hv], [hu, -hv], [hu, hv], [-hu, hv]].map(([u, v]) => { const [ox, oy] = sc(u, v); return [x + ox, y + oy - lift]; });
    const up = p => [p[0], p[1] - h];
    poly(c, [P[3], P[2], up(P[2]), up(P[3])], left);
    poly(c, [P[2], P[1], up(P[1]), up(P[2])], right);
    poly(c, P.map(up), top);
    return P.map(up);
  }

  function rug(c, x, y) {
    ell(c, x, y, 118, 59, '#e06a9a'); ell(c, x, y, 108, 54, '#ffc4dc');
    ell(c, x, y, 84, 42, '#f59ac0'); ell(c, x, y, 76, 38, '#fff0f6');
    ell(c, x, y, 50, 25, '#bfa3ff'); ell(c, x, y, 42, 21, '#ffe8a8');
    c.fillStyle = '#e06a9a';
    for (let i = 0; i < 18; i++) { const a = i / 18 * Math.PI * 2; c.fillRect(x + Math.cos(a) * 113 - 1.5, y + Math.sin(a) * 56.5 - 1.5, 3, 3); }   // the tassels
  }
  function desk(c, x, y) {
    ell(c, x, y + 2, 34, 12, 'rgba(0,0,0,.18)');
    c.fillStyle = WOOD_D; for (const [dx, dy] of [[-0.36, -0.26], [0.36, -0.26], [0.36, 0.26], [-0.36, 0.26]]) { const [ox, oy] = sc(dy, dx); c.fillRect(x + ox - 1.5, y + oy - 20, 3, 20); }
    const T = box(c, x, y, 0.3, 0.42, 5, WOOD_L, WOOD, WOOD_D, 20);
    const [px, py] = [x - 6, y - 27];
    poly(c, [[px - 12, py], [px, py - 6], [px + 10, py - 1], [px - 2, py + 5]], '#ffffff');      // a card and its envelope
    poly(c, [[px + 4, py + 2], [px + 15, py - 3], [px + 22, py + 1], [px + 11, py + 6]], '#ff8fc8');
    ell(c, px + 13, py + 1.5, 2.2, 1.6, '#e0304f');
    c.fillStyle = '#5fa0e0'; c.fillRect(x + 12, y - 40, 4, 12); c.fillStyle = '#f2c94c'; c.fillRect(x + 17, y - 38, 3, 10);   // a pot of pens
    ell(c, x + 16, y - 28, 6, 3, '#8a5a33');
    void T;
  }
  function table(c, x, y) {                                                                      // folded against the wall, with chairs stacked by it
    ell(c, x, y + 2, 34, 12, 'rgba(0,0,0,.16)');
    poly(c, [[x - 20, y - 2], [x - 6, y - 10], [x - 6, y - 52], [x - 20, y - 44]], WOOD);
    poly(c, [[x - 6, y - 10], [x - 2, y - 8], [x - 2, y - 50], [x - 6, y - 52]], WOOD_D);
    poly(c, [[x - 18, y - 6], [x - 8, y - 12], [x - 8, y - 48], [x - 18, y - 42]], '#ffc4dc');
    for (let i = 0; i < 3; i++) { const yy = y - 4 - i * 8; box(c, x + 16, yy, 0.17, 0.17, 3, ['#ffd0e4', '#cfe8ff', '#fff2a8'][i], '#c58aa6', '#a87a92'); }
    c.fillStyle = '#c58aa6'; c.fillRect(x + 22, y - 44, 3, 20);
  }
  function music(c, x, y, now, on) {
    ell(c, x, y + 2, 22, 8, 'rgba(0,0,0,.18)');
    box(c, x, y, 0.2, 0.2, 14, '#ffd0e4', '#e78ab6', '#c96f98', 8);
    c.fillStyle = WOOD_D; c.fillRect(x - 13, y - 6, 3, 8); c.fillRect(x + 10, y - 6, 3, 8);
    poly(c, [[x - 16, y - 22], [x, y - 30], [x + 4, y - 44], [x - 12, y - 36]], '#ffb0d0');      // its open lid, with a mirror
    poly(c, [[x - 13, y - 24], [x - 1, y - 30], [x + 2, y - 41], [x - 10, y - 35]], '#dff2ff');
    const t = now / 1000, turn = Math.sin(t * 3) * 3;
    ell(c, x + turn, y - 30, 2.5, 5, '#ffffff'); ell(c, x + turn, y - 36, 2, 2, '#ffe0c8');      // the little dancer on top
    if (on) for (let i = 0; i < 3; i++) {                                                        // notes float up while a party is on
      const k = (t * 0.6 + i / 3) % 1, nx = x + 8 + Math.sin((k + i) * 6) * 8, ny = y - 40 - k * 46;
      c.globalAlpha = 1 - k; c.fillStyle = ['#e0304f', '#5fa0e0', '#9b59d0'][i];
      ell(c, nx, ny, 3, 2.3, c.fillStyle); c.fillRect(nx + 2, ny - 10, 1.5, 10); c.globalAlpha = 1;
    }
  }
  function stove(c, x, y, now, on) {
    ell(c, x, y + 2, 34, 12, 'rgba(0,0,0,.2)');
    box(c, x, y, 0.34, 0.3, 30, '#5a5f6a', '#3f434c', '#30333a');
    const [fx, fy] = sc(0.34, 0); c.fillStyle = '#1e2026'; c.fillRect(x + fx / 2 - 6, y + fy / 2 - 20, 12, 10);
    c.fillStyle = on ? '#ff9a3c' : '#a8401e'; c.fillRect(x + fx / 2 - 4, y + fy / 2 - 16, 8, 5);   // the fire in its door
    ell(c, x - 6, y - 32, 9, 4.5, '#2a2c32');
    box(c, x + 8, y - 30, 0.12, 0.12, 10, '#c0c8d0', '#9aa4ae', '#7f8892', 0);                   // a pot on the stove, steaming
    const t = now / 1000;
    for (let i = 0; i < 2; i++) { const k = (t * 0.5 + i / 2) % 1; c.globalAlpha = 0.5 * (1 - k); ell(c, x + 8 + Math.sin(k * 7 + i) * 4, y - 46 - k * 26, 4 + k * 4, 3 + k * 3, '#ffffff'); c.globalAlpha = 1; }
    c.fillStyle = WOOD_D; c.fillRect(x - 30, y - 52, 3, 26); c.fillStyle = '#c0c8d0'; ell(c, x - 28.5, y - 54, 4, 3, '#c0c8d0');   // a spoon on its hook
  }
  function flowers(c, x, y, now) {
    ell(c, x, y + 2, 34, 10, 'rgba(0,0,0,.16)');
    const T = box(c, x, y, 0.16, 0.42, 14, '#b8673a', '#a0552c', '#86461f');
    ell(c, x, y - 15, 20, 7, '#5a3a20');
    const cols = ['#ff6fa8', '#ffd84a', '#ff8a3c', '#b07ce8', '#ff6fa8', '#ffffff'];
    for (let i = 0; i < 6; i++) {
      const u = (i - 2.5) / 2.5, [ox, oy] = sc(0, u * 0.36), sway = Math.sin(now / 700 + i) * 1.5, fx = x + ox + sway, fy = y + oy - 26 - (i % 2) * 5;
      c.fillStyle = '#4f9a3a'; c.fillRect(x + ox - 0.8, fy, 1.6, y + oy - 15 - fy);
      for (let k = 0; k < 5; k++) { const a = k / 5 * Math.PI * 2; ell(c, fx + Math.cos(a) * 3, fy + Math.sin(a) * 2.4, 2.4, 2, cols[i]); }
      ell(c, fx, fy, 1.6, 1.4, '#ffe066');
    }
    void T;
  }

  function draw(c, d, now) {
    c.save();
    if (d.id === 'cozy_rug') rug(c, d.gx, d.gy);
    else if (d.id === 'card_desk') desk(c, d.gx, d.gy);
    else if (d.id === 'long_table') table(c, d.gx, d.gy);
    else if (d.id === 'music_box') music(c, d.gx, d.gy, now, d.partyOn);
    else if (d.id === 'kitchen') stove(c, d.gx, d.gy, now, d.partyOn);
    else if (d.id === 'flower_boxes') flowers(c, d.gx, d.gy, now);
    c.restore();
  }
  return { items, draw };
})();
