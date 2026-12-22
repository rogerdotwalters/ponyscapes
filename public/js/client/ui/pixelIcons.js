'use strict';
/* CLIENT - pixel-art item icons, drawn on a 24 x 24 grid and shown at twice the size, in the style of the game's sprites.
 *
 * Each part of an icon is a SHAPE (a polygon, an ellipse, a thick line, or a mix) filled with three tones of one colour and bevelled by
 * itself: pixels with open space above or to the left catch the light, pixels with open space below or to the right fall into shadow.
 * The finished icon gets a dark outline round the whole of it. Tools and weapons lie on the diagonal, handle at the bottom left and
 * working end at the top right, with short, thick handles and big heads so they read at a glance in a slot.
 *
 * ItemIcons (itemIcons.js) asks PixelIcons.painter(id, def) first; anything without a pixel icon here keeps its old painter. */
const PixelIcons = (() => {
  const N = 24;
  const hex = c => { const v = parseInt(c.slice(1), 16); return [(v >> 16) & 255, (v >> 8) & 255, v & 255]; };
  const css = ([r, g, b]) => '#' + [r, g, b].map(v => Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, '0')).join('');
  const shade = (c, k) => css(hex(c).map(v => v * k));
  const light = (c, k) => css(hex(c).map(v => v + (255 - v) * k));
  /** Three tones of a colour: light, mid, dark (and a fourth, deeper shadow). */
  const T = (c, l = 0.32, d = 0.68) => ({ l: light(c, l), m: c, d: shade(c, d), dd: shade(c, d * 0.75) });

  const WOOD = T('#8a5a32'), IRON = T('#9aa3ae', 0.45, 0.62), STONE = T('#8a8580'), GOLD = T('#d9a93a'), LEATHER = T('#6a4028');

  /* ---- shapes: tests (x, y) -> inside? at pixel centres ---- */
  const poly = pts => (x, y) => {
    let inside = false;
    for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) { const [xi, yi] = pts[i], [xj, yj] = pts[j]; if ((yi > y) !== (yj > y) && x < (xj - xi) * (y - yi) / (yj - yi) + xi) inside = !inside; }
    return inside;
  };
  const ell = (cx, cy, rx, ry) => (x, y) => ((x - cx) / rx) ** 2 + ((y - cy) / ry) ** 2 <= 1;
  const cap = (x0, y0, x1, y1, r) => (x, y) => {                           // a thick line with round ends
    const dx = x1 - x0, dy = y1 - y0, t = Math.max(0, Math.min(1, ((x - x0) * dx + (y - y0) * dy) / (dx * dx + dy * dy || 1)));
    return Math.hypot(x - x0 - dx * t, y - y0 - dy * t) <= r;
  };
  const and = (...ts) => (x, y) => ts.every(t => t(x, y));
  const or = (...ts) => (x, y) => ts.some(t => t(x, y));
  const not = t => (x, y) => !t(x, y);

  /** Paint an icon: draw(api) on a 24-grid, outlined, into a 48 canvas context. */
  function icon(ctx, draw, outline = '#1c1410') {
    const grid = Array.from({ length: N }, () => new Array(N).fill(null));
    const api = {
      px(x, y, c) { x = Math.round(x); y = Math.round(y); if (x >= 0 && y >= 0 && x < N && y < N) grid[y][x] = c; },
      /** A bevelled shape: t is T(colour). flat: one tone. lit: which sides catch the light ('tl' default, 't' top only). */
      fill(test, t, o = {}) {
        const inside = (x, y) => x >= 0 && y >= 0 && x < N && y < N && test(x + 0.5, y + 0.5);
        for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
          if (!inside(x, y)) continue;
          if (o.flat) { grid[y][x] = t.m; continue; }
          const up = inside(x, y - 1), left = inside(x - 1, y), down = inside(x, y + 1), right = inside(x + 1, y);
          let c = t.m;
          if (!up || (!left && o.lit !== 't')) c = t.l;
          else if (!down || !right) c = (!down && !right) ? t.dd : t.d;
          grid[y][x] = c;
        }
      },
      line(x0, y0, x1, y1, c) {                                            // a 1-pixel line
        const n = Math.max(Math.abs(x1 - x0), Math.abs(y1 - y0), 1);
        for (let i = 0; i <= n; i++) api.px(x0 + (x1 - x0) * i / n, y0 + (y1 - y0) * i / n, c);
      },
      /** A wooden (or leather...) handle along the diagonal from (x0, y0) to (x1, y1), r thick, with a light grain stripe. */
      handle(x0, y0, x1, y1, r = 1.2, t = WOOD) { api.fill(cap(x0, y0, x1, y1, r), t); },
    };
    draw(api);
    // the outline: every empty pixel touching the icon (sides only) turns dark
    const out = [];
    for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) if (!grid[y][x] && [[1, 0], [-1, 0], [0, 1], [0, -1]].some(([dx, dy]) => grid[y + dy] && grid[y + dy][x + dx])) out.push([x, y]);
    for (const [x, y] of out) grid[y][x] = outline;
    for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) if (grid[y][x]) { ctx.fillStyle = grid[y][x]; ctx.fillRect(x * 2, y * 2, 2, 2); }
  }

  /* ================================================ TOOLS ================================================ */
  const P = {};
  P.axe = ctx => icon(ctx, g => {
    g.handle(3, 21, 15, 7, 1.25);
    g.fill(poly([[12, 6], [14, 4], [16, 6], [14, 8]]), T('#5d6470'));                                   // the poll behind the eye
    g.fill(poly([[14, 5], [18, 2.5], [22, 8], [21.5, 13.5], [16.5, 10]]), IRON);                       // the bearded blade
    g.line(22, 8, 21, 13, IRON.l); g.px(21, 7, '#ffffff');                                                // the bright edge
  });
  P.stone_hammer = ctx => icon(ctx, g => {
    g.handle(3, 21, 14, 10, 1.25);
    g.fill(poly([[10, 6.5], [15, 1.5], [22, 8.5], [17, 13.5]]), STONE);                                   // the stone head, across the handle
    g.line(12, 9, 16, 13, '#7a5230'); g.line(13, 8, 17, 12, '#a8763f');                                   // the lashing
    for (const [x, y] of [[16, 5], [18, 8], [14, 6]]) g.px(x, y, STONE.d);                               // a few chips in the stone
  });
  P.shovel = ctx => icon(ctx, g => {
    g.handle(3, 21, 13, 11, 1.1);
    g.fill(cap(2, 21, 5, 23, 0.9), WOOD);                                                                 // the cross-grip
    g.fill(cap(13, 11, 15.5, 8.5, 0.9), T('#5d6470'));                                                    // the iron neck
    g.fill(poly([[14, 8], [16, 5], [19.5, 2.5], [22, 3], [21.5, 6], [19, 9.5], [16, 11]]), IRON);       // the rounded spade
    g.line(17, 6, 20, 4, IRON.l); g.px(20, 4, '#ffffff');
  });
  P.hoe = ctx => icon(ctx, g => {
    g.handle(2, 22, 17, 7, 1.1);
    g.fill(poly([[15, 6], [17, 4], [22, 9], [22, 13], [19, 13], [19, 9]]), IRON);                        // the blade, turned down
    g.line(22, 10, 22, 12, IRON.l);
  });
  P.hand_trowel = ctx => icon(ctx, g => {
    g.fill(cap(3, 21, 8, 16, 1.5), WOOD);                                                                 // the fat grip
    g.fill(cap(8, 16, 11, 13, 0.7), T('#5d6470'));                                                        // the neck
    g.fill(poly([[10, 12], [13, 7], [18, 3], [21, 2], [20, 6], [16, 11], [12, 14]]), IRON);             // the pointed scoop
    g.line(13, 10, 18, 5, IRON.d); g.px(19, 4, '#ffffff');
  });
  P.sickle = ctx => icon(ctx, g => {
    g.fill(cap(3, 21, 7, 17, 1.5), WOOD);
    g.fill(cap(7, 17, 6, 14, 0.9), T('#5d6470'));                                                         // the tang, into the blade
    const blade = and(ell(13, 11, 8.6, 8.6), not(ell(14, 12.5, 6.6, 7)), (x, y) => y < 15 && x > 4.5); // the crescent, opening to the right
    g.fill(blade, IRON);
    g.px(19, 5, '#ffffff'); g.px(20, 7, '#ffffff');
  });
  P.shears = ctx => icon(ctx, g => {
    const red = T('#c0392b');
    g.fill(or(ell(5.5, 18.5, 3, 2.4), ell(9, 21, 2.4, 3)), red);                                         // the handle loops
    g.fill(or(ell(5.5, 18.5, 1.4, 1), ell(9, 21, 1, 1.4)), { l: '#2a1a14', m: '#2a1a14', d: '#2a1a14', dd: '#2a1a14' }, { flat: true });
    g.fill(poly([[8, 16], [19, 3], [21, 3], [10, 17]]), IRON);                                           // two blades crossing at the pivot
    g.fill(poly([[9, 17], [20, 6], [21, 8], [10, 18]]), T('#8a929c'));
    g.px(10, 16, '#3a3a40'); g.px(20, 3, '#ffffff');
  });
  P.hedge_cutter = ctx => icon(ctx, g => {
    g.handle(2, 22, 8, 16, 1.2); g.handle(4, 23, 9, 17, 1.1);                                            // two long wooden handles
    g.fill(poly([[8, 15], [20, 2], [22, 3], [10, 16]]), IRON);
    g.fill(poly([[9, 17], [21, 5], [22, 7], [11, 18]]), T('#8a929c'));
    for (let i = 0; i < 4; i++) g.px(12 + i * 2, 12 - i * 2, IRON.d);                                     // the serrated edge
    g.px(9, 16, '#3a3a40'); g.px(21, 3, '#ffffff');
  });
  P.fishing_rod = ctx => icon(ctx, g => {
    g.fill(cap(3, 22, 19, 4, 0.75), T('#7a4a24'));                                                        // the rod, tapering
    g.fill(cap(3, 22, 7, 18, 1.2), LEATHER);                                                              // the cork grip
    g.fill(ell(8, 16, 1.7, 1.7), IRON);                                                                   // the reel
    g.line(20, 4, 21, 13, '#e8f0f6');                                                                     // the line
    g.fill(ell(21, 15, 1.6, 1.6), T('#e0453a')); g.px(21, 16, '#ffffff');                                 // a red-and-white float
  });
  P.knife = ctx => icon(ctx, g => {
    g.handle(3, 21, 8, 16, 1.4, LEATHER);
    g.fill(cap(7, 14, 11, 18, 0.9), T('#5d6470'));                                                        // the guard
    g.fill(poly([[9, 14], [18, 4], [21.5, 2.5], [20, 6], [11, 16.5]]), IRON);                            // the blade
    g.line(11, 14, 19, 5, IRON.l); g.px(20, 4, '#ffffff');
    g.px(3, 21, GOLD.m);
  });
  P.spear = ctx => icon(ctx, g => {
    g.fill(cap(2, 22, 16, 8, 0.85), WOOD);                                                                // the long shaft
    g.fill(poly([[14, 9], [16, 5], [20, 2.5], [22.5, 1.5], [21.5, 4], [19, 8], [15, 10]]), IRON);        // a leaf-shaped head
    g.line(16, 8, 20, 4, IRON.l);
    g.line(13, 10, 15, 12, '#c0392b'); g.line(12, 11, 14, 13, '#c0392b');                                // a red binding
  });
  P.bow = ctx => icon(ctx, g => {
    const limb = and(ell(20, 20, 16, 16), not(ell(20, 20, 13.6, 13.6)), (x, y) => x < 20.5 && y < 20.5);
    g.fill(limb, WOOD);                                                                                   // the curved limbs
    g.line(5, 19, 19, 5, '#efe6cc');                                                                      // the string
    g.fill(cap(7, 7, 9, 9, 1.3), LEATHER);                                                                // the grip
    g.px(5, 19, '#3a2a1a'); g.px(19, 5, '#3a2a1a');
  });
  P.arrow = ctx => icon(ctx, g => {
    g.fill(cap(4, 20, 18, 6, 0.6), WOOD);
    g.fill(poly([[16, 5], [22, 2], [19, 8]]), IRON);
    g.fill(poly([[3, 17], [6, 18], [5, 21], [2, 21]]), T('#e04a3a')); g.fill(poly([[6, 20], [7, 18], [8, 22], [5, 22]]), T('#e04a3a'));   // the fletching
  });
  const brush = bristle => ctx => icon(ctx, g => {
    g.fill(ell(12, 9, 9, 4.6), WOOD);                                                                     // the wooden back
    g.fill(poly([[4.5, 12], [19.5, 12], [18.5, 18], [5.5, 18]]), T(bristle));                             // the bristles
    for (let x = 6; x <= 18; x += 2) g.line(x, 13, x, 17, shade(bristle, 0.75));
    g.fill(poly([[7, 7], [17, 7], [17, 9], [7, 9]]), LEATHER, { lit: 't' });                              // the strap over the back
  });
  P.brush = brush('#3e2c1e'); P.soft_brush = brush('#efe3cc');

  /* ---- swords (any item with a `blade`): the blade's colour and its edge ---- */
  function sword(ctx, blade, edge, def) {
    const wooden = def && /wood/.test(def.id || ''), gilded = def && /gild|gold/.test(def.id || '');
    icon(ctx, g => {
      g.fill(poly([[7, 14.5], [18.5, 3], [21.5, 2.5], [21, 5.5], [9.5, 17]]), T(blade, 0.4, 0.62));       // the blade
      g.line(9, 15, 19, 5, shade(blade, 0.78));                                                           // the fuller
      if (!wooden) { g.line(8, 14, 19, 3, edge); g.px(21, 3, '#ffffff'); }                                 // the bright edge
      g.fill(cap(5, 13, 11, 19, 1), gilded ? GOLD : wooden ? WOOD : T('#6b5a3a'));                          // the cross-guard
      g.handle(3.5, 20.5, 7, 17, 1.1, LEATHER);                                                          // the grip
      g.fill(ell(2.6, 21.4, 1.5, 1.5), GOLD);                                                            // the pommel
    });
  }

  /* ================================================ MATERIALS ================================================ */
  P.goo = ctx => icon(ctx, g => {
    const goo = T('#5fbf6a', 0.4, 0.62);
    g.fill(or(ell(12, 15, 8.5, 6), ell(9, 11, 4, 3.5), cap(17, 18, 18, 21.5, 1)), goo);                  // a wobbly blob, dripping
    g.fill(ell(14, 16, 2, 1.5), T('#3f9a4a'), { flat: true }); g.px(16, 13, '#3f9a4a');                   // bubbles inside
    g.line(6, 11, 8, 9, '#e8ffe8'); g.px(6, 13, '#e8ffe8');                                               // the shine
  }, '#1a3a1e');
  P.dragon_scale = ctx => icon(ctx, g => {
    const sc = T('#9b4fd8', 0.35, 0.6);
    g.fill(poly([[12, 2], [19.5, 6], [19.5, 13], [12, 22], [4.5, 13], [4.5, 6]]), sc);                   // a heavy, shield-shaped scale
    g.line(12, 4, 12, 19, sc.d); g.line(12, 4, 12, 12, light('#9b4fd8', 0.5));                            // its ridge
    for (const [x, y] of [[8, 9], [16, 9], [9, 14], [15, 14]]) g.px(x, y, sc.d);
    g.px(7, 6, '#ffffff'); g.px(8, 5, '#ffffff');
  });
  P.claw = ctx => icon(ctx, g => {
    const ivory = T('#e8dcc0', 0.4, 0.66);
    g.fill(and(ell(15, 15, 10, 12.5), not(ell(17.5, 17, 8.4, 10.6)), (x, y) => y < 19 || x < 9), ivory); // the hooked claw
    g.fill(ell(6.5, 20, 3, 2.6), T('#6a4a32'));                                                          // the root
    g.px(19, 4, '#ffffff');
  });
  P.fang = ctx => icon(ctx, g => {
    g.fill(poly([[8, 4], [16, 3.5], [15, 10], [12.5, 21.5], [10, 10]]), T('#f2ead6', 0.4, 0.68));        // the long tooth
    g.fill(poly([[8, 4], [16, 3.5], [15.5, 7], [8.5, 7.5]]), T('#b08a62'));                               // the root end
    g.line(11, 9, 12, 17, '#ffffff');
  });
  P.chitin = ctx => icon(ctx, g => {
    const sh = T('#3f5a4a', 0.35, 0.6);
    g.fill(and(ell(12, 15, 10, 10), (x, y) => y < 17), sh);                                              // a curved shell plate
    for (const y of [9, 12, 15]) g.line(4 + (y - 9) / 2, y, 20 - (y - 9) / 2, y, sh.d);                   // its segments
    g.line(7, 7, 11, 6, '#9fd8c0'); g.px(15, 7, '#c8a8f0');                                               // an oily sheen
  });
  P.flour = ctx => icon(ctx, g => {
    const sack = T('#e8dcbc', 0.35, 0.7);
    g.fill(or(ell(12, 15, 8, 7), poly([[7, 8], [17, 8], [19, 14], [5, 14]])), sack);                    // the plump sack
    g.fill(poly([[9, 4], [15, 4], [14, 8], [10, 8]]), sack);                                               // its gathered neck
    g.line(9, 8, 15, 8, '#8a5f33'); g.line(9, 7, 15, 7, '#a8763f');                                       // the tie
    g.line(12, 18, 12, 12, '#c99a3a'); for (const y of [12, 14, 16]) { g.px(11, y, '#d9b04a'); g.px(13, y + 1, '#d9b04a'); }   // a sprig of wheat
    g.px(8, 12, '#ffffff'); g.px(16, 19, sack.d);
  });

  /* ---- meat: a cut with its fat and a bone, raw (red, marbled) or cooked (browned, with grill marks) ---- */
  const meat = (base, fat, cooked) => ctx => icon(ctx, g => {
    g.fill(or(cap(3, 19, 7, 15, 1.2), ell(3, 20.5, 1.6, 1.6), ell(1.8, 18.6, 1.4, 1.4)), T('#efe6d2', 0.3, 0.75));   // the bone
    g.fill(ell(13, 11.5, 9.5, 7.5), T(fat, 0.3, 0.8));                                                   // the fat round the cut
    g.fill(ell(13.5, 11, 7.8, 6), T(base, 0.25, 0.7));                                                   // the meat
    if (cooked) for (let i = 0; i < 3; i++) g.line(9 + i * 3, 15, 13 + i * 3, 7, shade(base, 0.55));    // grill marks
    else for (const [x, y] of [[10, 9], [15, 12], [12, 13], [17, 9], [14, 8]]) g.px(x, y, light(base, 0.45));   // marbling
    g.px(9, 7, '#ffffff');
  });
  P.rabbit_meat = meat('#d9776b', '#f2c4b8'); P.venison = meat('#9e2c36', '#e8b8b0'); P.mutton = meat('#c4585a', '#f2d8cc'); P.bear_meat = meat('#7a2228', '#e0c0b0');
  P.cooked_rabbit = meat('#a8643a', '#d9a878', true); P.cooked_venison = meat('#7a3a22', '#c08a5a', true); P.cooked_mutton = meat('#8a4a2a', '#d0a070', true); P.cooked_bear = meat('#6a3018', '#b07a50', true);

  P.cake_slice = ctx => icon(ctx, g => {
    g.fill(poly([[3, 12], [20, 7], [21, 17], [4, 21]]), T('#f2d29a', 0.35, 0.72));                       // the sponge
    g.line(4, 16, 20.5, 11.5, '#fff4e0'); g.line(4, 17, 20.5, 12.5, '#e86a8a');                           // cream and jam between the layers
    g.fill(poly([[3, 12], [11, 6.5], [21, 6], [20, 8], [4, 13.5]]), T('#f7a8c4', 0.4, 0.75));            // pink icing on top
    g.fill(ell(13, 6, 1.8, 1.8), T('#d0283a')); g.px(12, 5, '#ffffff'); g.line(13, 4, 14, 2, '#3f7a2e'); // a cherry
  });
  P.ice_cream = ctx => icon(ctx, g => {
    g.fill(poly([[7, 11], [17, 11], [12, 22]]), T('#d9a05a', 0.35, 0.7));                                // the wafer cone
    for (let i = 0; i < 4; i++) { g.line(8 + i * 2.5, 11, 12 + i * 0.6, 20, '#a8763f'); }                // its criss-cross
    g.fill(ell(12, 9, 5.5, 3.6), T('#fff4e6', 0.4, 0.8));                                               // vanilla
    g.fill(ell(12, 5.5, 4.2, 3.4), T('#f7a8c4', 0.4, 0.75));                                             // strawberry on top
    g.fill(ell(12.5, 2.2, 1.5, 1.5), T('#d0283a')); g.px(12, 1, '#ffffff');                              // a cherry
    for (const [x, y, c] of [[9, 9, '#5fb6f0'], [14, 8, '#ffd54f'], [11, 6, '#8fd17a'], [15, 10, '#ff6fa8']]) g.px(x, y, c);   // sprinkles
  });
  P.pizza_slice = ctx => icon(ctx, g => {
    g.fill(poly([[3, 6], [21, 4], [12, 22]]), T('#f2c46a', 0.35, 0.72));                                 // the base
    g.fill(poly([[5, 7.5], [19.5, 5.8], [12, 19.5]]), T('#e04a2a', 0.3, 0.75));                         // tomato
    g.fill(poly([[6, 8], [18.5, 6.6], [12, 18]]), T('#ffd76a', 0.35, 0.8));                             // melted cheese
    g.fill(cap(3, 6, 21, 4, 1.6), T('#c8863a', 0.35, 0.7));                                             // the crust
    for (const [x, y] of [[10, 9], [14, 10], [12, 14], [9, 11.5]]) { g.fill(ell(x, y, 1.4, 1.2), T('#b0282e', 0.3, 0.7)); }   // pepperoni
  });
  P.hot_cocoa = ctx => icon(ctx, g => {
    g.fill(cap(17, 11, 19.5, 15, 2.2), T('#e8e0f0', 0.4, 0.7)); g.fill(cap(17.5, 12, 18.6, 14.2, 0.9), T('#2a1c10'));   // the handle (hollow)
    g.fill(poly([[5, 9], [18, 9], [17, 21], [6, 21]]), T('#e04a4a', 0.35, 0.7));                         // a red mug
    g.line(6, 14, 17.5, 14, '#ffffff'); g.line(6, 15, 17.5, 15, '#ffffff');                               // a white stripe
    g.fill(ell(11.5, 9, 6.5, 1.8), T('#7a4426', 0.3, 0.7));                                              // the cocoa
    g.fill(ell(10, 8, 2, 1.4), T('#fffaf4', 0.4, 0.85)); g.fill(ell(13.5, 8.2, 1.8, 1.3), T('#fffaf4', 0.4, 0.85));   // marshmallows
    g.line(9, 5, 10, 3, '#d8d8e0'); g.line(13, 5, 12, 2, '#d8d8e0');                                       // steam
  });
  P.ribbon_blue = ctx => icon(ctx, g => {
    g.fill(poly([[8, 12], [11, 13], [9, 22], [7, 19.5], [4.5, 21]]), T('#2f63b8', 0.35, 0.7));            // the tails
    g.fill(poly([[16, 12], [13, 13], [15, 22], [17, 19.5], [19.5, 21]]), T('#2f63b8', 0.35, 0.7));
    g.fill(ell(12, 9, 7.5, 7.5), T('#3a7bd5', 0.4, 0.7));                                                // the rosette
    g.fill(ell(12, 9, 4.4, 4.4), T('#f2c94c', 0.4, 0.7));                                                // its gold middle
    for (let i = 0; i < 12; i++) { const a = i / 12 * Math.PI * 2; g.px(12 + Math.cos(a) * 6.5, 9 + Math.sin(a) * 6.5, '#6fa3ec'); }
    g.px(11, 7, '#ffffff');
  });
  P.dungeon_scroll = ctx => icon(ctx, g => {
    const parch = T('#ead8a8', 0.35, 0.72);
    g.fill(poly([[5, 5], [19, 5], [19, 19], [5, 19]]), parch);                                           // the sheet
    for (const y of [8, 10, 12, 14]) g.line(8, y, 16, y, '#b89a64');                                      // writing
    g.fill(or(cap(4, 4.5, 20, 4.5, 1.7)), T('#c8b07a'));                                                  // the rolls at top and bottom
    g.fill(or(cap(4, 19.5, 20, 19.5, 1.7)), T('#c8b07a'));
    g.fill(ell(16, 16.5, 2.2, 2.2), T('#b0282e')); g.px(15, 15, '#e86a6a');                               // a wax seal
  });

  /** More icons, added by pixelIconSets.js: by id, or by a family test on the item's data (first match wins). */
  const families = [];
  const add = (id, fn) => { P[id] = fn; };
  const family = (test, make) => families.push([test, make]);
  /** The pixel painter for an item, or null. */
  function painter(id, def) {
    if (P[id]) return P[id];
    for (const [test, make] of families) if (test(id, def || {})) { const fn = make(id, def || {}); if (fn) return fn; }
    if (id === 'wooden_sword') return ctx => sword(ctx, '#c9a26a', '#f0d9ae', { id });
    if (id === 'stone_sword') return ctx => sword(ctx, '#8f8f98', '#d2d2d8', { id });
    if (def && def.blade && !P[id]) return ctx => sword(ctx, def.blade, def.edge || '#f4f8ff', def);
    return null;
  }
  return { painter, icon, shapes: { poly, ell, cap, and, or, not }, T, add, family, util: { shade, light, WOOD, IRON, STONE, GOLD, LEATHER } };
})();
