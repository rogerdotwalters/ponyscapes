'use strict';
/* CLIENT - PIXEL UPSCALE: lifts chunky character art (Spike: dragonSprite.js, Puff: helperFriend.js) to the ponies' pixel size. The ponies are
 * painted at about one screen pixel per art pixel (mlpPony.js), with thin one-pixel outlines; the dragons were drawn three times coarser. Here
 * their art grows three times (Scale3x, which rounds off the stair-steps instead of making blocks), and then gets the ponies' kind of outline:
 *   1. every outline pixel ('o') is first filled with the colour beside it, so the shape keeps its size and detail without its thick border
 *   2. the filled shape is scaled up three times (Scale3x)
 *   3. a one-pixel outline is put back round the outside
 *   4. outlines that ran inside the shape (between a spine and a head, say) are drawn again as one-pixel lines through the middle of where they were
 * The result is cached as a small canvas (one art pixel = one canvas pixel) per frame, palette and facing, and drawn with drawImage. */
const PixelUp = (() => {
  const T = '.', N = 3;
  /** The size of one pony art pixel in world pixels (mlpPony.js is drawn at PX * W / 64: pixelPony.js). */
  const PONY_PX = 1.25 * 52 / 64;
  const cache = new Map();

  /** Paint layers ({ rows, dx, dy }, in order, '.' or ' ' see-through) onto one W x H grid. */
  function compose(layers, W, H) {
    const g = Array.from({ length: H }, () => new Array(W).fill(T));
    for (const { rows, dx = 0, dy = 0 } of layers) rows.forEach((row, r) => { for (let c = 0; c < row.length; c++) { const ch = row[c], x = c + dx, y = r + dy; if (ch !== T && ch !== ' ' && x >= 0 && x < W && y >= 0 && y < H) g[y][x] = ch; } });
    return g.map(r => r.join(''));
  }

  function scale3x(rows) {
    const H = rows.length, W = rows[0].length, at = (x, y) => (x < 0 || y < 0 || x >= W || y >= H) ? T : rows[y][x];
    const out = Array.from({ length: H * N }, () => new Array(W * N));
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
      const A = at(x - 1, y - 1), B = at(x, y - 1), C = at(x + 1, y - 1), D = at(x - 1, y), E = at(x, y), F = at(x + 1, y), G = at(x - 1, y + 1), H2 = at(x, y + 1), I = at(x + 1, y + 1);
      let e = [E, E, E, E, E, E, E, E, E];
      if (B !== H2 && D !== F) {
        e = [D === B ? D : E, (D === B && E !== C) || (B === F && E !== A) ? B : E, B === F ? F : E,
             (D === B && E !== G) || (D === H2 && E !== A) ? D : E, E, (B === F && E !== I) || (H2 === F && E !== C) ? F : E,
             D === H2 ? D : E, (D === H2 && E !== I) || (H2 === F && E !== G) ? H2 : E, H2 === F ? F : E];
      }
      for (let k = 0; k < 9; k++) out[y * N + (k / 3 | 0)][x * N + k % 3] = e[k];
    }
    return out;
  }

  /** The art with its outline ('o') redone at the new pixel size: rows of strings, three times the size. */
  function upscale(rows, O = 'o') {
    const H = rows.length, W = Math.max(...rows.map(r => r.length)), g = rows.map(r => (r + T.repeat(W)).slice(0, W).split(''));
    const inside = (x, y) => x >= 0 && y >= 0 && x < W && y < H;
    const edge = (x, y) => [[1, 0], [-1, 0], [0, 1], [0, -1]].some(([a, b]) => !inside(x + a, y + b) || g[y + b][x + a] === T);
    const inner = [];
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) if (g[y][x] === O && !edge(x, y)) inner.push([x, y]);
    // 1. fill each outline pixel with the colour most common around it (a few passes, for thick runs of outline)
    const fill = g.map(r => r.slice());
    for (let pass = 0; pass < 4; pass++) {
      let changed = false;
      const next = fill.map(r => r.slice());
      for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
        if (fill[y][x] !== O) continue;
        const count = {};
        for (let b = -1; b <= 1; b++) for (let a = -1; a <= 1; a++) { if (!a && !b) continue; const ch = inside(x + a, y + b) ? fill[y + b][x + a] : T; if (ch !== T && ch !== O) count[ch] = (count[ch] || 0) + ((a && b) ? 1 : 2); }
        const best = Object.keys(count).sort((p, q) => count[q] - count[p])[0];
        if (best) { next[y][x] = best; changed = true; }
      }
      for (let y = 0; y < H; y++) fill[y] = next[y];
      if (!changed) break;
    }
    // 2. three times the size
    const big = scale3x(fill.map(r => r.join(''))), BH = big.length, BW = big[0].length;
    // 3. a one-pixel outline round the outside (the grid grows a pixel each side so it fits)
    const out = Array.from({ length: BH + 2 }, (_, y) => Array.from({ length: BW + 2 }, (_, x) => (y && x && y <= BH && x <= BW) ? big[y - 1][x - 1] : T));
    const solid = (x, y) => y >= 0 && x >= 0 && y < BH + 2 && x < BW + 2 && out[y][x] !== T && out[y][x] !== '*';
    for (let y = 0; y < BH + 2; y++) for (let x = 0; x < BW + 2; x++) if (out[y][x] === T && (solid(x + 1, y) || solid(x - 1, y) || solid(x, y + 1) || solid(x, y - 1))) out[y][x] = '*';
    for (let y = 0; y < BH + 2; y++) for (let x = 0; x < BW + 2; x++) if (out[y][x] === '*') out[y][x] = O;
    // 4. the inside outlines, as thin lines through the middle of where they were, joined to their neighbours
    const isO = (x, y) => inside(x, y) && g[y][x] === O;
    const put = (x, y) => { const X = x + 1, Y = y + 1; if (Y >= 0 && X >= 0 && Y < BH + 2 && X < BW + 2 && out[Y][X] !== T) out[Y][X] = O; };
    for (const [x, y] of inner) {
      const cx = x * N + 1, cy = y * N + 1; put(cx, cy);
      for (const [a, b] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const nx = x + a, ny = y + b;
        if (isO(nx, ny) || !inside(nx, ny) || g[ny][nx] === T) { put(cx + a, cy + b); if (isO(nx, ny)) put(cx + 2 * a, cy + 2 * b); }
      }
    }
    return out.map(r => r.join(''));
  }

  /** A cached canvas of `rows` (already upscaled) in palette `pal` ({ char: colour }); `key` names it; mirrored when `flip`. */
  function sprite(key, make, pal, palKey, flip) {
    const k = key + '|' + palKey + '|' + (flip ? 1 : 0);
    let c = cache.get(k);
    if (c) return c;
    const rows = make(), H = rows.length, W = rows[0].length;
    c = document.createElement('canvas'); c.width = W; c.height = H;
    const g = c.getContext('2d');
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { const col = pal[rows[y][x]]; if (!col) continue; g.fillStyle = col; g.fillRect(flip ? W - 1 - x : x, y, 1, 1); }
    if (cache.size > 300) cache.clear();
    cache.set(k, c);
    return c;
  }

  const upCache = new Map();
  /** compose + upscale, remembered by key. */
  function art(key, layers, W, H) { let r = upCache.get(key); if (!r) { r = upscale(compose(layers, W, H)); upCache.set(key, r); } return r; }

  return { PONY_PX, N, compose, scale3x, upscale, sprite, art };
})();
