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
  if (typeof PixelIcons !== 'undefined') {
    const { icon, T, add } = PixelIcons, { poly, ell, cap, and, not } = PixelIcons.shapes;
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
  }

  return { fence };
})();
