'use strict';
/* CLIENT - the pictures of animal keeping (shared/animalBarns.js): the PASTURE's fence round its field beside the Barn (prop 'pasture_fence': v 0 rails along x, 1 along y,
 * 2 a corner post, 3 the gate), painted with PixelDecor's ray-cast scenes and cached; and the pixel icons of the Bug Net and the critter jars. */
const BarnArt = (() => {
  const { scene, render, M, ART } = PixelDecor;
  const cache = new Map();
  const art = (key, build) => { let a = cache.get(key); if (!a) { const s = scene(); build(s); a = render(s); cache.set(key, a); } return a; };
  const RAIL = '#b08454', POST = '#6d4c2f', GATE = '#c49a62';
  function stamp(ctx, a, sx, sy) {
    const smooth = ctx.imageSmoothingEnabled;
    ctx.imageSmoothingEnabled = false;
    ctx.drawImage(a.canvas, sx + a.minX * ART, sy + a.minY * ART, a.canvas.width * ART, a.canvas.height * ART);
    ctx.imageSmoothingEnabled = smooth;
  }
  const post = (s, x, y, z = 30) => { s.box(x - 0.08, y - 0.08, x + 0.08, y + 0.08, 0, z, M.wood(POST, { dir: 'v', pw: 3 })); s.box(x - 0.1, y - 0.1, x + 0.1, y + 0.1, z, z + 2, M.solid('#8a6a48')); };
  const railsX = (s, x0, x1, y = 0) => { for (const [a, b] of [[9, 14], [20, 25]]) s.box(x0, y - 0.035, x1, y + 0.035, a, b, M.wood(RAIL, { dir: 'h', pw: 4, seed: 3 })); };
  const railsY = (s, y0, y1, x = 0) => { for (const [a, b] of [[9, 14], [20, 25]]) s.box(x - 0.035, y0, x + 0.035, y1, a, b, M.wood(RAIL, { dir: 'h', pw: 4, seed: 5 })); };

  /** One tile of the pasture fence, at its middle (sx, sy). */
  function fence(ctx, sx, sy, prop) {
    const v = prop.v | 0, F = typeof Village !== 'undefined' && Village.pasture ? Village.pasture.fence : null;
    let key = 'f' + v;
    if (v === 2 && F) { const tx = Math.floor(prop.x), ty = Math.floor(prop.y); key += (tx === F.x0 ? 'w' : 'e') + (ty === F.y0 ? 'n' : 's'); }
    stamp(ctx, art(key, s => {
      if (v === 0) { railsX(s, -0.5, 0.5); post(s, -0.42, 0); post(s, 0.42, 0, 27); }
      else if (v === 1) { railsY(s, -0.5, 0.5); post(s, 0, -0.42); post(s, 0, 0.42, 27); }
      else if (v === 2) {
        const east = key[2] === 'w' ? 1 : -1, south = key[3] === 'n' ? 1 : -1;                          // the corner's rails run into the field: towards +x or -x, +y or -y
        railsX(s, Math.min(0, east * 0.5), Math.max(0, east * 0.5)); railsY(s, Math.min(0, south * 0.5), Math.max(0, south * 0.5));
        post(s, 0, 0, 34);
      } else {                                                                                           // the gate: two tall posts and a braced leaf between them
        post(s, -0.46, 0, 34); post(s, 0.46, 0, 34);
        const leaf = M.wood(GATE, { dir: 'h', pw: 4, seed: 9 });
        for (const [a, b] of [[6, 10], [15, 19], [24, 28]]) s.box(-0.38, -0.04, 0.38, 0.04, a, b, leaf);
        for (const x of [-0.36, 0.3]) s.box(x, -0.04, x + 0.07, 0.04, 6, 28, leaf);
        s.decal((g, P, px) => { const [x0, y0] = P(-0.3, 0.04, 9), [x1, y1] = P(0.3, 0.04, 25); const n = Math.max(Math.abs(x1 - x0), Math.abs(y1 - y0)); for (let i = 0; i <= n; i++) px(Math.round(x0 + (x1 - x0) * i / n), Math.round(y0 + (y1 - y0) * i / n), '#8a6438'); });   // the brace
      }
    }), sx, sy);
  }

  /* ---- icons (pixelIcons.js kit): the Bug Net and the jars ---- */
  /** The glass of one little box of a Terrarium Rack (pixelDecor.js `rack`), drawn over the critter inside it: pixel-art glass (PixelDecor.glassArt), faint,
   *  on its front pane, its side pane and its lid, so the critter shows through. (x0, y0): the rack's footprint corner. */
  function rackGlass(ctx, x0, y0, col, shelf, h = 1) {
    const B = PixelDecor.RACK_BOX, SH = PixelDecor.RACK_SHELF, z = SH.z0 + shelf * SH.step + 2, zt = SH.z0 + shelf * SH.step + SH.box;
    const ax = col + B.x0, bx = col + B.x1, ay = B.y0, by = h - B.y0, bxW = Math.floor(x0), byW = Math.floor(y0), dx = x0 - bxW, dy = y0 - byW;
    PixelDecor.drawGlass(ctx, bxW, byW, { a: [ax + dx, by + dy], b: [bx + dx, by + dy], z0: z, z1: zt });                // the front pane (south)
    PixelDecor.drawGlass(ctx, bxW, byW, { a: [bx + dx, by + dy], b: [bx + dx, ay + dy], z0: z, z1: zt, alpha: 0.8 });   // the side pane (east)
    PixelDecor.drawGlass(ctx, bxW, byW, { top: [ax + dx, ay + dy, bx + dx, by + dy], z: zt, alpha: 0.7 });               // the lid
  }

  /** One strip of a see-through pane of a tank or terrarium (PixelDecor.GLASS_FACES): the vertical face from tile (ax, ay) to (bx, by), from z0 to z1 world px
   *  high, cut to its part t0..t1 (0..1 along it: the renderer sorts each tile's strip on its own); its streaks run on across the strips. */
  function glassFace(ctx, ax, ay, bx, by, z0, z1, t0, t1, alpha) {
    const at = t => [ax + (bx - ax) * t, ay + (by - ay) * t], [px, py] = at(t0), [qx, qy] = at(t1), X = Math.floor(Math.min(px, qx)), Y = Math.floor(Math.min(py, qy));
    const r = v => Math.round(v * 1000) / 1000;
    PixelDecor.drawGlass(ctx, X, Y, { a: [r(px - X), r(py - Y)], b: [r(qx - X), r(qy - Y)], z0: r(z0 / ART), z1: r(z1 / ART), u0: r(t0 * Math.hypot(bx - ax, by - ay)), alpha });
  }

  /** The Farm Stand (farmStand.js), drawn by its first tile (sx, sy: that tile's middle; it spans two tiles along x): a plank counter with a striped
   *  awning on four posts, a green sign board, and on the counter the things it has for sale (map.farmStand's shelf: up to four kinds, as their icons). */
  function stand(ctx, sx, sy, prop, info) {
    if (prop.v) return;                                                                              // (the second tile is only there to be solid)
    const wood = '#b07a3a', dark = '#6d4c2f';
    stamp(ctx, art('stand', s => {
      const plank = M.wood(wood, { dir: 'h', pw: 4, seed: 7 }), postM = M.wood(dark, { dir: 'v', pw: 3 });
      s.box(-0.42, -0.05, 1.42, 0.42, 0, 19, plank);                                                 // the counter
      s.box(-0.47, -0.1, 1.47, 0.47, 19, 21.5, M.wood('#c89a5e', { dir: 'h', pw: 5 }));               // its top board
      s.box(-0.2, 0.42, 1.2, 0.46, 5, 14, M.solid('#4f8a3a'));                                        // the sign board on its front
      s.decal((g, P, px, rect) => { const [x, y] = P(0.5, 0.46, 8); for (const [dx, c] of [[-9, '#f2c94c'], [-3, '#fff8e8'], [3, '#f6f2e6'], [9, '#d9b45a']]) { rect(x + dx - 1, y - 2, 3, 3, c); } });   // cheese, an egg, milk, a truffle
      for (const [x, y, z] of [[-0.44, -0.44, 44], [1.36, -0.44, 44], [-0.44, 0.36, 36], [1.36, 0.36, 36]]) s.box(x, y, x + 0.08, y + 0.08, 0, z, postM);   // the posts
      for (let i = 0; i < 6; i++) {                                                                  // the striped awning, high at the back, low at the front
        const x0 = -0.5 + i * 0.333, x1 = x0 + 0.333, col = i % 2 ? '#fff4f0' : '#d9463a';
        s.box(x0, -0.5, x1, -0.1, 43, 46, M.solid(col)); s.box(x0, -0.1, x1, 0.25, 39.5, 42.5, M.solid(col)); s.box(x0, 0.25, x1, 0.5, 36, 39, M.solid(col));
        s.box(x0, 0.48, x1, 0.52, 33, 36, M.solid(i % 2 ? '#d9463a' : '#fff4f0'));                    // its scalloped edge
      }
      s.box(-0.44, -0.44, -0.3, 0.4, 0, 3, M.wood(dark, { pw: 2 }));                                  // a crate underneath
      s.box(1.0, 0.0, 1.35, 0.35, 21.5, 26, M.wood('#a8763f', { pw: 2 })); s.box(1.03, 0.03, 1.32, 0.32, 26, 27, M.hay('#e8cf74'));   // a basket on the counter
    }), sx, sy);
    const items = info && Array.isArray(info.shelf) ? [...new Set(info.shelf.filter(e => e.n > 0).map(e => e.item))].slice(0, 4) : [];
    if (!items.length || typeof ItemIcons === 'undefined') return;
    const smooth = ctx.imageSmoothingEnabled; ctx.imageSmoothingEnabled = false;
    items.forEach((id, i) => {
      const img = ItemIcons.image(id); if (!img || !img.complete || !img.naturalWidth) return;
      const dx = -0.2 + i * 0.36, dy = 0.15, x = sx + (dx - dy) * 48, y = sy + (dx + dy) * 24 - 21.5 * ART;
      ctx.drawImage(img, Math.round(x - 11), Math.round(y - 19), 22, 22);
    });
    ctx.imageSmoothingEnabled = smooth;
  }

  if (typeof PixelIcons !== 'undefined') {
    const { icon, T, add } = PixelIcons, { light, shade } = PixelIcons.util, { poly, ell, cap, and, or, not } = PixelIcons.shapes;
    const ring = (cx, cy, rx, ry, w) => and(ell(cx, cy, rx, ry), not(ell(cx, cy, rx - w, ry - w)));
    add('bug_net', ctx => icon(ctx, g => {
      g.fill(cap(3, 21, 12, 12, 1.3), T('#a8763f'));                                                    // the handle
      g.fill(ell(16, 7.5, 6.2, 5.2), T('#eef4f6', 0.25, 0.6));                                          // the mesh
      for (const [x0, y0, x1, y1] of [[12, 5, 19, 12], [14, 3, 21, 9], [11, 9, 16, 12]]) g.line(x0, y0, x1, y1, '#b8c4ca');
      g.fill(ring(16, 7.5, 6.4, 5.4, 1.2), T('#d9d2c2'));                                               // the hoop
    }));
    const jar = (id, draw) => add(id, ctx => icon(ctx, g => {
      g.fill(poly([[6, 6], [18, 6], [19, 9], [19, 21], [5, 21], [5, 9]]), T('#d6ecf2', 0.35, 0.7));    // the glass
      draw(g);
      g.fill(poly([[6, 3], [18, 3], [18, 6], [6, 6]]), T('#b8875a'));                                   // the cork lid
      g.line(7, 9, 7, 18, '#ffffff');
    }));
    jar('jar_butterfly', g => {
      g.fill(poly([[12, 13], [7, 9], [8, 15]]), T('#f29a2e')); g.fill(poly([[12, 13], [17, 9], [16, 15]]), T('#f29a2e'));
      g.fill(poly([[12, 14], [8, 17], [11, 18]]), T('#d9731a')); g.fill(poly([[12, 14], [16, 17], [13, 18]]), T('#d9731a'));
      g.line(12, 11, 12, 17, '#2a2220'); g.px(9, 11, '#fff8e8'); g.px(15, 11, '#fff8e8');
    });
    jar('jar_lizard', g => {
      g.fill(cap(7, 18, 11, 15, 1), T('#4f8f3f')); g.fill(ell(13, 14, 3.6, 1.8), T('#5aa84a')); g.fill(poly([[15, 13], [18, 13], [18, 15], [15, 15.5]]), T('#5aa84a'));
      g.px(17, 13, '#141414'); g.line(11, 16, 10, 18, '#3e7a32'); g.line(15, 16, 16, 18, '#3e7a32');
    });
    jar('jar_garden_snake', g => {
      g.fill(ring(12, 15, 5, 3.4, 1.6), T('#4a5a30')); g.fill(ell(15.5, 12, 2, 1.5), T('#4a5a30')); g.px(16, 11.5, '#f2d43a'); g.px(18, 12.5, '#d93a2f');
    });
    jar('jar_gecko', g => {
      g.fill(cap(7, 18, 11, 15, 1), T('#d9a83a')); g.fill(ell(13, 14, 3.6, 1.8), T('#e8c25a')); g.fill(poly([[15, 13], [18, 13], [18, 15], [15, 15.5]]), T('#e8c25a'));
      g.px(17, 13, '#141414'); for (const [x, y] of [[12, 13], [14, 14], [11, 15]]) g.px(x, y, '#b8742a'); g.line(11, 16, 10, 18, '#b8742a'); g.line(15, 16, 16, 18, '#b8742a');
    });
    jar('jar_chameleon', g => {
      g.fill(ring(9, 16, 2.4, 2.4, 1), T('#5aa83a')); g.fill(ell(13, 14, 3.8, 2.4), T('#7ac24a')); g.fill(poly([[15, 12], [18, 13.5], [16, 16]]), T('#7ac24a'));
      g.fill(poly([[13, 11], [15, 9.5], [16, 12]]), T('#5aa83a')); g.px(16, 13, '#141414'); g.line(12, 16, 12, 18, '#4a8a2e');
    });
    jar('jar_anole', g => { g.fill(cap(7, 17, 11, 15, 0.8), T('#4f9a3a')); g.fill(ell(13, 14, 3.2, 1.6), T('#6ac24a')); g.fill(poly([[15, 13], [18, 13], [18, 15], [15, 15]]), T('#6ac24a')); g.fill(ell(15.5, 16.4, 1.4, 1.2), T('#ff6a8a')); g.px(17, 13, '#141414'); });
    jar('jar_skink', g => { g.fill(cap(6, 17, 11, 15, 1), T('#3a6ad8')); g.fill(ell(13, 14, 3.6, 1.8), T('#6a5a3a')); g.fill(poly([[15, 13], [18, 13], [18, 15], [15, 15.5]]), T('#6a5a3a')); g.line(10, 14, 16, 13, '#e8d08a'); g.px(17, 13, '#141414'); });
    jar('jar_crested_gecko', g => { g.fill(cap(7, 18, 11, 15, 1), T('#b8682a')); g.fill(ell(13, 14, 3.6, 2), T('#d9883a')); g.fill(poly([[15, 12.5], [18.5, 13], [18, 15.5], [15, 15.5]]), T('#d9883a')); for (const x of [12, 14, 16]) g.px(x, 11.6, '#f2c94c'); g.px(17, 13, '#141414'); });
    jar('jar_corn_snake', g => { g.fill(ring(12, 15, 5, 3.4, 1.6), T('#e8743a')); g.fill(ell(15.5, 12, 2, 1.5), T('#e8743a')); for (const [x, y] of [[8, 15], [12, 18], [16, 15], [12, 12]]) g.px(x, y, '#c0392b'); g.px(16, 11.5, '#141414'); });
    /* a jar (or a carried hen) of a colour morph (morphs.js): the plain jar's icon with the critter recoloured. Pixels near the critter's usual
     * colour in hue take the morph's colour at the same relative lightness; a critter with no usual colour (a hen) gets a coloured dot. */
    const hsl = (r, g, b) => { r /= 255; g /= 255; b /= 255; const mx = Math.max(r, g, b), mn = Math.min(r, g, b), l = (mx + mn) / 2, d = mx - mn;
      if (!d) return [0, 0, l]; const s = d / (1 - Math.abs(2 * l - 1)); const h = mx === r ? ((g - b) / d + 6) % 6 : mx === g ? (b - r) / d + 2 : (r - g) / d + 4; return [h * 60, s, l]; };
    const rgb = hex => [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16));
    PixelIcons.family((id, d) => !!d.baseJar, (id, d) => {
      const base = PixelIcons.painter(d.baseJar, ItemDefs[d.baseJar] || {});
      if (!base || !d.color) return null;
      const def = AnimalDefs[d.creature], from = def && def.sprite && def.sprite.color;
      return ctx => {
        base(ctx);
        const W = ctx.canvas.width, H = ctx.canvas.height, to = rgb(d.color);
        if (from) {
          const img = ctx.getImageData(0, 0, W, H), px = img.data, [fh, fs] = hsl(...rgb(from)), fl = hsl(...rgb(from))[2] || 0.5;
          for (let i = 0; i < px.length; i += 4) {
            if (px[i + 3] < 200) continue;
            const [h, s, l] = hsl(px[i], px[i + 1], px[i + 2]), dh = Math.min(Math.abs(h - fh), 360 - Math.abs(h - fh));
            if (s < 0.22 || dh > 32 || fs < 0.15) continue;
            const k = Math.max(0.35, Math.min(1.6, l / fl));
            for (let c = 0; c < 3; c++) px[i + c] = Math.max(0, Math.min(255, Math.round(k <= 1 ? to[c] * k : to[c] + (255 - to[c]) * (k - 1) * 0.8)));
          }
          ctx.putImageData(img, 0, 0);
        } else {
          const r = W / 9, x = W - r * 1.4, y = H - r * 1.4;
          ctx.fillStyle = '#4a3428'; ctx.fillRect(Math.round(x - r - 2), Math.round(y - r - 2), Math.round(2 * r + 4), Math.round(2 * r + 4));
          ctx.fillStyle = d.color; ctx.fillRect(Math.round(x - r), Math.round(y - r), Math.round(2 * r), Math.round(2 * r));
        }
      };
    });
    // tank dwellers come in a bucket of water
    const bucket = (id, draw) => add(id, ctx => icon(ctx, g => {
      g.fill(poly([[4, 8], [20, 8], [18, 21], [6, 21]]), T('#9aa4aa'));                                     // the bucket
      g.fill(ell(12, 9, 7.4, 2.2), T('#5aaed0', 0.3, 0.75), { flat: true });                                // the water
      draw(g);
      g.line(5, 13, 19, 13, '#7a8288'); g.line(6, 18, 18, 18, '#7a8288');                                   // the hoops
      g.fill(and(ell(12, 8, 9, 7), not(ell(12, 8, 7.8, 5.8)), (x, y) => y < 8), T('#6d6a66'));               // the handle
    }));
    bucket('jar_frog', g => { g.fill(ell(12, 8, 3.4, 2.4), T('#5ab04a')); g.px(10, 6, '#fff8e8'); g.px(14, 6, '#fff8e8'); g.px(10, 6.6, '#141414'); g.px(14, 6.6, '#141414'); g.line(10, 9, 14, 9, '#3e7a32'); });
    bucket('jar_newt', g => { g.fill(cap(7, 9.5, 17, 8.5, 1.2), T('#e8743a')); g.px(16, 8, '#141414'); g.px(11, 10, '#2a1c14'); });
    bucket('jar_turtle', g => { g.fill(ell(11.5, 7.5, 4.6, 3), T('#5f8a3a')); g.fill(ell(16.5, 8.5, 1.6, 1.3), T('#9ab86a')); g.px(11, 7, '#8ab86a'); g.px(13, 6, '#8ab86a'); g.px(9, 7, '#8ab86a'); g.px(17, 8, '#141414'); });
    bucket('jar_axolotl', g => { g.fill(cap(7, 9, 15, 8.5, 1.4), T('#f4b4c4')); g.fill(ell(15.5, 8, 2.2, 1.8), T('#f4b4c4')); for (const [x, y] of [[14, 5], [15, 4.5], [17, 5], [18, 6]]) g.px(x, y, '#e8576a'); g.px(16, 7.6, '#141414'); });
    bucket('jar_gator', g => { g.fill(cap(5, 9, 15, 8.5, 1.6), T('#4a6a3a')); g.fill(poly([[14, 7], [20, 8], [20, 9.5], [14, 10]]), T('#4a6a3a')); g.px(15, 7.4, '#f2d43a'); for (const x of [7, 9, 11]) g.px(x, 7.2, '#2e4a24'); g.px(18, 9, '#fff8e8'); });
    /* ---- the barn's products and what the Dairy Churn makes ---- */
    add('truffle', ctx => icon(ctx, g => { g.fill(or(ell(12, 14, 7, 5.6), ell(9, 11, 3.4, 3), ell(15, 11, 3.6, 3.2)), T('#5a4030')); for (const [x, y] of [[9, 13], [12, 11], [15, 14], [11, 16], [14, 17], [8, 15]]) g.px(x, y, '#7a5a42'); }));
    const wedge = (id, c, holes, extra) => add(id, ctx => icon(ctx, g => {
      g.fill(poly([[3, 15], [20, 7], [21, 18], [3, 19]]), T(c)); g.fill(poly([[3, 15], [20, 7], [21, 9.5], [4, 16.5]]), T(light(c, 0.22)), { flat: true });   // the wedge and its top
      for (const [x, y, r] of holes) g.fill(ell(x, y, r, r * 0.8), T(shade(c, 0.78)), { flat: true });
      if (extra) extra(g);
    }));
    wedge('cheese', '#f2c94c', [[8, 17, 1.2], [14, 15, 1.6], [18, 17.5, 0.9], [17, 12, 0.8]]);
    wedge('truffle_cheese', '#e8d08a', [[14, 15, 1.2]], g => { for (const [x, y] of [[7, 17], [9, 15], [11, 18], [16, 17], [18, 14], [12, 16], [19, 17]]) g.px(x, y, '#4a3426'); });
    add('butter', ctx => icon(ctx, g => { g.fill(poly([[3, 15], [12, 19], [21, 14], [21, 17], [12, 22], [3, 18]]), T('#c9c4bc')); g.fill(poly([[5, 12], [12, 8], [19, 12], [19, 15], [12, 18.5], [5, 15]]), T('#f6e08a')); g.fill(poly([[5, 12], [12, 8], [19, 12], [12, 15.5]]), T('#fff0b0'), { flat: true }); }));
    const cup = (id, c, top, extra) => add(id, ctx => icon(ctx, g => {
      g.fill(poly([[6, 9], [18, 9], [16.5, 21], [7.5, 21]]), T('#f6f2e6')); g.fill(ell(12, 9, 6, 2), T(top), { flat: true }); if (extra) extra(g);
    }));
    cup('berry_yogurt', '#f6f2e6', '#b48ae0', g => { g.fill(ell(10, 8.4, 1.4, 1.1), T('#4a6fd1')); g.fill(ell(13.5, 8, 1.3, 1), T('#4a6fd1')); g.line(8, 14, 16, 14, '#b48ae0'); });
    add('milkshake', ctx => icon(ctx, g => {
      g.fill(poly([[6, 8], [18, 8], [15.5, 21], [8.5, 21]]), T('#ff9ccc', 0.3, 0.75)); g.fill(ell(12, 7.5, 6.6, 3), T('#fff4f8'));   // the glass and its cream
      g.fill(ell(12, 4.6, 1.6, 1.5), T('#d6336c')); g.line(14, 7, 17, 1, '#e8576a'); g.line(15, 7, 18, 1, '#ffffff');               // a raspberry and a straw
    }));
    add('custard', ctx => icon(ctx, g => { g.fill(ell(12, 18, 8, 3), T('#f6f2e6')); g.fill(poly([[6, 17], [7.5, 10], [16.5, 10], [18, 17]]), T('#f2d06a')); g.fill(ell(12, 10, 4.5, 1.6), T('#a8642a'), { flat: true }); }));
    add('cheese_toastie', ctx => icon(ctx, g => {
      g.fill(poly([[3, 12], [12, 6], [21, 12], [12, 18]]), T('#d9a04a')); g.fill(poly([[3, 14], [12, 8], [21, 14], [12, 20]]), T('#e0a64a'));
      g.fill(poly([[4, 13], [7, 15], [6, 17]]), T('#f2c94c')); g.fill(poly([[19, 13], [17, 16], [20, 16]]), T('#f2c94c')); for (const [x, y] of [[9, 12], [13, 10], [15, 14], [11, 15]]) g.px(x, y, '#b87a30');
    }));
    add('cheese_omelette', ctx => icon(ctx, g => { g.fill(ell(12, 16, 9.5, 4.5), T('#e6e2da')); g.fill(and(ell(12, 15, 7.5, 3.6), (x, y) => y > 12.5 - (x - 12) * 0.1), T('#f6d860')); g.fill(ell(10, 13.6, 2, 1), T('#f2c94c'), { flat: true }); g.px(14, 15, '#6abf4a'); g.px(9, 16, '#6abf4a'); }));
    add('cocoa_truffle', ctx => icon(ctx, g => { for (const [x, y] of [[8, 15], [16, 15], [12, 10]]) { g.fill(ell(x, y, 4, 3.6), T('#6a3a20')); g.px(x - 1, y - 2, '#a8643a'); g.px(x + 1, y - 1, '#4a2410'); } }));
    /* ---- animal treats ---- */
    add('dog_biscuit', ctx => icon(ctx, g => { g.fill(or(cap(7, 15, 17, 9, 2.2), ell(6, 13.5, 2.4, 2.4), ell(8, 17, 2.4, 2.4), ell(16, 7.5, 2.4, 2.4), ell(18.5, 11, 2.4, 2.4)), T('#c98a3e')); g.px(11, 12, '#a8642a'); g.px(13, 11, '#a8642a'); }));
    const bowl = (id, food, bits) => add(id, ctx => icon(ctx, g => {
      g.fill(ell(12, 12, 8.4, 3.4), T(food)); for (const [x, y, c] of bits) g.px(x, y, c);
      g.fill(and(ell(12, 13, 9, 7), (x, y) => y > 12.4), T('#c0503a')); g.fill(ell(12, 13.6, 8, 1), T('#e06a4a'), { flat: true });
    }));
    bowl('veggie_mash', '#e8873a', [[9, 11, '#6abf4a'], [13, 10, '#f2c94c'], [15, 12, '#c0392b'], [11, 12, '#6abf4a']]);
    bowl('chicken_scratch', '#f2c94c', [[8, 11, '#d9a03a'], [11, 10, '#fff0b0'], [14, 11, '#d9a03a'], [16, 12, '#fff0b0'], [12, 12, '#c98a3e']]);
    bowl('critter_chow', '#a8763f', [[9, 11, '#e6d9bd'], [12, 10, '#4a6fd1'], [15, 11, '#e6d9bd'], [13, 12, '#7a5230']]);
    bowl('pond_pellets', '#5a9ab0', [[8, 11, '#c98a3e'], [10, 12, '#c98a3e'], [13, 10, '#c98a3e'], [15, 12, '#c98a3e'], [12, 11, '#e0a64a']]);
    add('clover_cake', ctx => icon(ctx, g => {
      g.fill(poly([[4, 13], [12, 17], [20, 13], [20, 17], [12, 21], [4, 17]]), T('#c9a04a')); g.fill(poly([[4, 13], [12, 9], [20, 13], [12, 17]]), T('#d9b45a'));
      for (const [x, y] of [[10, 12], [14, 12], [12, 10.5]]) g.fill(ell(x, y, 1.8, 1.6), T('#6abf4a')); g.px(12, 14, '#3e7a32');
    }));
    add('flower_nectar', ctx => icon(ctx, g => {
      g.fill(or(ell(12, 15, 6, 5.6), poly([[10, 4], [14, 4], [14, 10], [10, 10]])), T('#ff8fc8', 0.3, 0.75)); g.fill(poly([[9.5, 2], [14.5, 2], [14.5, 4.5], [9.5, 4.5]]), T('#b8875a'));
      g.fill(or(ell(12, 13, 1.6, 2.4), ell(12, 17, 1.6, 2.4), ell(10, 15, 2.4, 1.6), ell(14, 15, 2.4, 1.6)), T('#fff4f8')); g.px(12, 15, '#f2c94c');
    }));
    add('shed_skin', ctx => icon(ctx, g => { g.fill(and(cap(4, 18, 19, 6, 3.2), not(cap(4, 18, 19, 6, 1.4))), T('#e6dcc0', 0.15, 0.8)); g.fill(ell(19.5, 5.5, 2.6, 2.2), T('#e6dcc0', 0.15, 0.8)); for (const [x, y] of [[8, 13], [11, 11], [14, 9], [9, 16], [16, 8]]) g.px(x, y, '#c9bc98'); }));
  }

  return { fence, stand, rackGlass, glassFace };
})();
