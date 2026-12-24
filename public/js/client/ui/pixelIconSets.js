'use strict';
/* CLIENT - the rest of the pixel item icons (see pixelIcons.js for the kit): materials, coins, food, lassos, clothes, buildings, bags, seeds,
 * saplings and creatures, drawn on the same 24 x 24 grid with the same bevelled shapes and outline, so every icon in a slot looks of one set.
 * Most are families: one painter for every berry, mushroom, apple, dye, coin, lasso, crown, cape, dress, seed packet or sapling, coloured
 * from the item's own data. */
(() => {
  const { icon, T, add, family } = PixelIcons, { poly, ell, cap, and, or, not } = PixelIcons.shapes, { shade, light, WOOD, IRON, STONE, GOLD, LEATHER } = PixelIcons.util;
  const R = (x0, y0, x1, y1) => poly([[x0, y0], [x1, y0], [x1, y1], [x0, y1]]);
  const ring = (cx, cy, rx, ry, w) => and(ell(cx, cy, rx, ry), not(ell(cx, cy, rx - w, ry - w)));
  const below = y0 => (x, y) => y > y0, above = y0 => (x, y) => y < y0, leftOf = x0 => (x) => x < x0;
  const flat = c => ({ l: c, m: c, d: c, dd: c });
  const LEAF = T('#4f9a3a'), STEM = T('#6a4a28'), GLASS = T('#cfe6ee', 0.4, 0.8), CORK = T('#b8875a');
  const I = (id, draw, out) => add(id, ctx => icon(ctx, draw, out));
  const leaf = (g, x0, y0, x1, y1, w = 1.6) => { g.fill(cap(x0, y0, x1, y1, w), LEAF); g.line(x0, y0, x1, y1, LEAF.d); };

  /* ================================================ MATERIALS ================================================ */
  I('log', g => {
    const bark = T('#6e4526');
    g.fill(cap(4, 18, 17, 7, 4.3), bark);
    for (const [x, y] of [[7, 14], [10, 15], [9, 11], [12, 12], [14, 9]]) g.line(x, y, x + 2, y - 2, bark.d);   // the bark's furrows
    g.fill(ell(18, 6.5, 3.6, 3.6), T('#d9b27a'));                                                        // the cut end, with its rings
    g.fill(ring(18, 6.5, 2.4, 2.4, 0.8), flat('#b08a52')); g.px(18, 6, '#8a6a3a');
  });
  I('plank', g => {
    const w = T('#c08a4e');
    g.fill(poly([[2, 15], [15, 5], [22, 8], [9, 19]]), w);
    g.fill(poly([[3, 19], [15, 10], [21, 12.5], [9, 22]]), T('#a8743e'));
    g.line(5, 15, 14, 8, w.d); g.line(9, 16, 16, 11, w.d); g.px(13, 9, '#5a3a20'); g.px(12, 16, '#4a2e18');
  });
  I('stone', g => {
    g.fill(or(ell(12, 15, 9, 6), ell(9, 11, 5, 4), ell(15, 11, 4, 3)), STONE);
    g.line(10, 13, 13, 16, STONE.d); g.line(13, 16, 16, 15, STONE.d); g.px(8, 10, '#d8d4cc');
  });
  I('hide', g => {
    const h = T('#a8784a');
    g.fill(poly([[6, 5], [10, 3], [14, 3], [18, 5], [17, 9], [21, 11], [18, 14], [19, 20], [14, 18], [12, 21.5], [10, 18], [5, 20], [6, 14], [3, 11], [7, 9]]), h);
    g.fill(ell(12, 11.5, 4, 5), flat(light('#a8784a', 0.18)));                                           // the paler middle of the pelt
    for (const [x, y] of [[9, 8], [15, 15], [10, 16]]) g.px(x, y, h.d);
  });
  I('wool', g => {
    const w = T('#f2ede2', 0.5, 0.8);
    g.fill(or(ell(8, 14, 5, 4.5), ell(13, 11, 5.5, 5), ell(17, 14.5, 5, 4.5), ell(12, 16, 6, 4)), w);
    for (const [x, y] of [[8, 13], [12, 10], [16, 13], [12, 16], [15, 17]]) { g.px(x, y, w.d); g.px(x + 1, y - 1, '#ffffff'); }   // curls
  });
  I('bone', g => {
    const b = T('#efe6d2', 0.3, 0.75);
    g.fill(or(cap(6, 17, 17, 6, 1.6), ell(4.5, 17, 2, 2), ell(6, 19.5, 2, 2), ell(17, 4.5, 2, 2), ell(19.5, 6, 2, 2)), b);
  });
  I('antler', g => {
    const a = T('#d8c8a0', 0.35, 0.7);
    g.fill(or(cap(6, 21, 9, 13, 1.6), cap(9, 13, 15, 5, 1.2), cap(15, 5, 19, 2, 0.9), cap(9, 13, 4, 7, 1), cap(12, 9, 19, 9, 0.9), cap(15, 5, 13, 1.5, 0.8)), a);
    g.fill(ell(6, 21.5, 2.4, 1.5), T('#8a6a48'));                                                         // the burr at its base
  });
  I('coffee_beans', g => {
    const b = T('#6b3e22', 0.3, 0.6);
    for (const [x, y] of [[8, 9], [15, 10], [11, 16]]) { g.fill(ell(x, y, 3.6, 4.4), b); g.line(x, y - 3, x + 0.5, y + 3, b.dd); }
  });
  I('bamboo', g => {
    const b = T('#9cc25a', 0.35, 0.65);
    g.fill(cap(7, 22, 11, 2, 1.6), b); g.fill(cap(13, 22, 16, 4, 1.6), b);
    for (const y of [7, 13, 18]) { g.line(6.5 + (22 - y) * 0.2 - 1, y, 11 + (22 - y) * 0.2 - 2, y, b.dd); g.line(12 + (22 - y) * 0.15, y + 1, 16 + (22 - y) * 0.15, y + 1, b.dd); }
    leaf(g, 16, 6, 21, 3, 1.2);
  });
  I('hay', g => {
    const h = T('#d9b45a', 0.35, 0.68);
    g.fill(poly([[5, 3], [19, 3], [16, 12], [19, 21], [5, 21], [8, 12]]), h);
    for (const x of [7, 10, 13, 16]) { g.line(x, 4, x + 1, 11, h.d); g.line(x + 1, 13, x, 20, h.d); }
    g.fill(R(6, 11, 18, 13.5), T('#a8763f'));                                                              // the band round the bundle
  });
  I('rope', g => {
    const r = T('#b8925a', 0.35, 0.68);
    g.fill(ring(12, 12, 9, 7.5, 3), r);
    for (let a = 0; a < 6.28; a += 0.5) g.px(12 + Math.cos(a) * 7.5, 12 + Math.sin(a) * 6, r.d);          // the twist of the strands
    g.fill(cap(5, 16, 2, 22, 1.4), r);
  });
  I('clay', g => {
    const c = T('#b8643c', 0.3, 0.68);
    g.fill(or(ell(12, 15, 9, 6), ell(11, 11, 6, 4)), c);
    g.line(9, 12, 10, 15, c.d); g.line(13, 11, 14, 14, c.d); g.px(8, 10, '#e0a07a');
  });
  I('brick', g => {
    const b = T('#b44a2e', 0.3, 0.7);
    g.fill(poly([[3, 11], [15, 8], [21, 10], [21, 17], [9, 20], [3, 18]]), b);
    g.fill(poly([[3, 11], [15, 8], [21, 10], [9, 13]]), flat(light('#b44a2e', 0.25)));                     // its top face
    g.line(9, 13, 9, 20, b.dd); g.line(9, 13, 21, 10, b.d);
  });
  I('string', g => {
    g.fill(or(R(6, 4, 18, 6.5), R(6, 17.5, 18, 20)), WOOD);                                             // a wooden spool...
    g.fill(R(8, 6.5, 16, 17.5), T('#efe6d0', 0.4, 0.75));                                                // ...wound with thread
    for (let y = 8; y < 17; y += 2) g.line(8, y, 15, y + 1, '#cfc2a4');
    g.line(16, 12, 21, 18, '#efe6d0'); g.line(21, 18, 19, 22, '#efe6d0');
  });
  family((id, d) => id === 'balloon', (id, d) => ctx => icon(ctx, g => {
    const b = T(d.color || '#ff6fa8', 0.4, 0.7);
    g.line(12, 17, 11, 20, '#d8d0c0'); g.line(11, 20, 13, 23, '#d8d0c0');                                 // the string
    g.fill(ell(12, 8.5, 6.5, 7.5), b); g.fill(poly([[11, 15.5], [13, 15.5], [12, 17.5]]), b);            // the balloon and its knot
    g.px(9, 5, '#ffffff'); g.px(9, 6, '#ffffff'); g.px(10, 4, '#ffffff');
  }));
  family((id) => id === 'wrapping_paper', (id, d) => ctx => icon(ctx, g => {
    const p = T(d.color || '#ff8fc8', 0.4, 0.7);
    g.fill(cap(5, 18, 17, 6, 4), p);
    for (const [x, y] of [[8, 13], [11, 13], [10, 16], [13, 10], [14, 7], [7, 18]]) g.px(x, y, '#ffffff');   // its pattern
    g.fill(ell(18, 5, 3.4, 3.4), T(shade(d.color || '#ff8fc8', 0.8))); g.fill(ell(18, 5, 1.4, 1.4), flat('#efe0c8'));   // the rolled end
  }));
  family((id) => id === 'party_card', (id, d) => ctx => icon(ctx, g => {                               // a party invitation: a pink envelope with a heart seal
    const e = T(d.color || '#ff8fc8', 0.4, 0.75);
    g.fill(R(3, 7, 21, 19), e);
    g.fill(poly([[3, 7], [21, 7], [12, 14]]), T(light(d.color || '#ff8fc8', 0.18)));                      // the flap
    g.line(3, 19, 10, 13, shade(d.color || '#ff8fc8', 0.75)); g.line(21, 19, 14, 13, shade(d.color || '#ff8fc8', 0.75));
    g.fill(or(ell(10.8, 13, 1.9, 1.9), ell(13.2, 13, 1.9, 1.9)), flat('#e0304f')); g.fill(poly([[9, 13.6], [15, 13.6], [12, 17]]), flat('#e0304f'));   // the heart
    g.px(10, 12, '#ffffff');
  }));
  family((id) => id === 'wrapped_gift', (id, d) => ctx => icon(ctx, g => {
    const b = T(d.color || '#e5483a', 0.35, 0.7), rib = T('#f2c94c', 0.4, 0.7);
    g.fill(R(4, 10, 20, 21), b); g.fill(R(3, 7, 21, 10), T(light(d.color || '#e5483a', 0.1)));          // the box and its lid
    g.fill(or(R(10.5, 7, 13.5, 21), R(3, 14, 21, 16)), rib);                                             // the ribbon
    g.fill(or(ell(8.5, 5, 3.4, 2.4), ell(15.5, 5, 3.4, 2.4)), rib); g.fill(ell(12, 6, 1.6, 1.6), rib);  // the bow
  }));
  family((id) => id === 'linen', (id, d) => ctx => icon(ctx, g => {
    const c = T(d.color || '#efe8d6', 0.45, 0.78);
    for (const [y, k] of [[16, 0], [11, 1], [6, 2]]) { g.fill(R(4 + k, y, 20 - k, y + 4.5), c); g.line(5 + k, y + 4, 19 - k, y + 4, c.d); }   // three folded lengths
    g.line(12, 7, 12, 9, c.d);
  }));
  family((id, d) => d.dye, (id, d) => ctx => icon(ctx, g => {                                            // a dye: a round flask of colour
    const c = T(d.color, 0.35, 0.65);
    g.fill(R(9.5, 3, 14.5, 9), GLASS); g.fill(R(9, 1.5, 15, 4), CORK);                                    // the neck and cork
    g.fill(ell(12, 15, 7.2, 7), GLASS);
    g.fill(and(ell(12, 15, 6.2, 6), below(13)), c);                                                       // the dye inside
    g.line(9, 11, 8, 15, '#ffffff'); g.px(9, 10, '#ffffff');
  }, '#22242a'));
  I('feather', g => {
    const f = T('#efeae0', 0.4, 0.75);
    g.fill(poly([[19, 2], [21, 4], [16, 13], [9, 19], [6, 18], [8, 12], [14, 5]]), f);
    g.line(20, 3, 4, 21, '#b0a890');                                                                       // the quill
    for (const [x, y] of [[16, 6], [13, 10], [11, 13]]) g.line(x, y, x - 2, y - 1, f.d);
  });

  /* ================================================ COINS ================================================ */
  const METAL = { gold_coin: '#e8b830', copper_coin: '#c8743a', silver_coin: '#c0c8d0', platinum_coin: '#dce8f2', titanium_coin: '#7a8494' };
  const GEM = { ruby_coin: '#d8283a', sapphire_coin: '#2f5fd8', emerald_coin: '#2fb060', amethyst_coin: '#9a4ae0', diamond_coin: '#bff2ff' };
  const coin = (metal, gem) => ctx => icon(ctx, g => {
    const m = T(metal, 0.4, 0.66);
    g.fill(ell(12, 13, 9.5, 9), flat(shade(metal, 0.62)));                                               // the coin's edge
    g.fill(ell(12, 11.5, 9.5, 9), m);
    g.fill(ring(12, 11.5, 7.5, 7, 1), flat(shade(metal, 0.8)));                                           // the raised rim
    if (gem) { const t = T(gem, 0.5, 0.62); g.fill(poly([[12, 6.5], [16, 11], [12, 16.5], [8, 11]]), t); g.px(11, 9, '#ffffff'); }
    else { g.fill(or(cap(9, 9, 9, 14, 0.8), cap(15, 9, 15, 14, 0.8), cap(9, 14, 15, 14, 0.8)), flat(shade(metal, 0.72))); }   // a horseshoe stamped on it
    g.px(7, 7, '#ffffff'); g.px(8, 6, '#ffffff');
  });
  for (const id in METAL) add(id, coin(METAL[id]));
  for (const id in GEM) add(id, coin('#e8b830', GEM[id]));

  /* ================================================ FOOD ================================================ */
  family((id, d) => d.kind === 'berry', (id, d) => ctx => icon(ctx, g => {
    const b = T(d.color, 0.35, 0.62);
    g.line(12, 2, 12, 7, STEM.m); leaf(g, 12, 5, 18, 3, 1.4);
    for (const [x, y] of [[9, 10], [15, 10], [12, 13], [7, 15], [17, 15], [12, 18]]) { g.fill(ell(x, y, 3, 3), b); g.px(x - 1, y - 1, light(d.color, 0.6)); }
  }));
  family((id, d) => d.kind === 'mushroom', (id, d) => ctx => icon(ctx, g => {
    const c = T(d.color, 0.35, 0.66), stem = T('#efe6d2', 0.3, 0.75);
    g.fill(poly([[9.5, 12], [14.5, 12], [15, 21], [9, 21]]), stem);
    g.fill(and(ell(12, 12, 9.5, 8), above(13)), c);                                                      // the cap
    g.line(4, 12, 20, 12, shade(d.color, 0.55));                                                           // (the gills under its rim)
    if (id === 'red_cap') for (const [x, y] of [[8, 8], [12, 6], [16, 9], [11, 10]]) { g.px(x, y, '#ffffff'); g.px(x + 1, y, '#ffffff'); }
    if (id === 'glow_cap') for (const [x, y] of [[6, 3], [19, 5], [18, 15], [4, 16]]) g.px(x, y, '#d8fff8');
    g.px(8, 6, light(d.color, 0.6));
  }));
  const apple = (col, o = {}) => ctx => icon(ctx, g => {
    const a = T(col, 0.38, 0.62), k = o.small ? 0.75 : 1, cx = 12, cy = 14;
    g.fill(or(ell(cx - 2.6 * k, cy, 6 * k, 6.8 * k), ell(cx + 2.6 * k, cy, 6 * k, 6.8 * k), ell(cx, cy + 1.5, 7 * k, 6 * k)), a);
    g.line(cx, cy - 6 * k, cx + 1, cy - 10 * k, STEM.m); leaf(g, cx + 1, cy - 8 * k, cx + 6, cy - 10 * k, 1.4);
    g.px(cx - 4 * k, cy - 3 * k, '#ffffff'); g.px(cx - 4 * k, cy - 2 * k, light(col, 0.6));
    if (o.facets) for (const [x0, y0, x1, y1] of [[8, 11, 12, 20], [16, 11, 12, 20], [6, 15, 18, 15]]) g.line(x0, y0, x1, y1, light(col, 0.45));
    if (o.sparkle) for (const [x, y] of [[4, 6], [19, 18], [20, 9]]) { g.px(x, y, '#fff6c0'); }
    if (o.russet) for (const [x, y] of [[9, 16], [14, 13], [15, 18], [11, 12]]) g.px(x, y, shade(col, 0.7));
  });
  add('apple', apple('#d9382b')); add('green_apple', apple('#7cc142')); add('golden_apple', apple('#f2c94c', { sparkle: true })); add('pink_apple', apple('#f07fa0'));
  add('crab_apple', apple('#b5482e', { small: true })); add('crystal_apple', apple('#9fe0e6', { facets: true })); add('russet_apple', apple('#b07a3a', { russet: true }));
  const jug = (top, label) => ctx => icon(ctx, g => {
    const j = T('#b87a4a', 0.3, 0.68);
    g.fill(ring(17, 12, 4, 4.5, 1.4), j);                                                                  // the handle
    g.fill(or(ell(11, 15, 7, 7), R(8, 3, 14, 9)), j);                                                     // the body and neck
    g.fill(R(7.5, 2, 14.5, 4), T(top));                                                                    // a stopper, or the water at the mouth
    for (const y of [13, 16]) g.line(5, y, 17, y, j.d);
    if (label) { g.fill(ell(11, 15, 2.6, 2.6), T('#d9382b')); g.px(11, 12, '#4f9a3a'); }
  });
  add('jug', jug('#b8875a')); add('jug_water', jug('#5ab0e8')); add('apple_cider', jug('#e0a23a', true));
  const drumstick = (meat, cooked) => ctx => icon(ctx, g => {
    g.fill(or(cap(8, 16, 4, 20, 1.2), ell(3, 19.5, 1.6, 1.6), ell(4.5, 21.5, 1.6, 1.6)), T('#efe6d2', 0.3, 0.75));   // the bone
    g.fill(or(ell(14, 10, 7, 6.5), ell(10, 14, 3.4, 3.4)), T(meat, 0.3, 0.66));
    if (cooked) for (const [x, y] of [[12, 8], [16, 11], [14, 13]]) g.px(x, y, shade(meat, 0.6)); else g.px(12, 7, '#ffffff');
  });
  add('chicken_meat', drumstick('#f0b8a8')); add('cooked_chicken', drumstick('#c8843a', true));
  add('milk', jug('#f6f2e6'));
  I('egg', g => { g.fill(ell(12, 13, 6.4, 8), T('#f2ead6', 0.5, 0.75)); g.px(9, 8, '#ffffff'); g.px(9, 9, '#ffffff'); });
  I('fried_egg', g => {
    g.fill(or(ell(12, 13, 9, 7), ell(8, 10, 5, 4), ell(16, 16, 5, 4)), T('#fafaf4', 0.4, 0.84));
    g.fill(ell(12, 12, 3.8, 3.6), T('#f2b020', 0.4, 0.7)); g.px(11, 11, '#fff2b0');
  });
  const loaf = (col, straw) => ctx => icon(ctx, g => {
    const b = T(col, 0.35, 0.66);
    g.fill(and(ell(12, 15, 10, 8), above(19)), b); g.fill(R(2.5, 17, 21.5, 19.5), T(shade(col, 0.85)));
    for (const x of [8, 12, 16]) g.line(x - 1, 10, x + 1, 14, light(col, 0.4));                        // the scoring
    if (straw) for (const [x, y] of [[6, 13], [17, 12], [10, 9]]) g.line(x, y, x + 2, y - 1, '#f2dc8a');
  });
  add('bread', loaf('#c98a3e')); add('hay_bread', loaf('#d9b45a', true));
  const pie = (crust, fill, lattice) => ctx => icon(ctx, g => {
    g.fill(ell(12, 15, 10.5, 6), IRON);                                                                   // the tin
    g.fill(ell(12, 13.5, 9.5, 5), T(crust, 0.35, 0.68));
    if (lattice) { for (const x of [7, 11, 15]) g.line(x, 10, x + 2, 17, shade(crust, 0.7)); g.line(4, 13, 20, 13, shade(crust, 0.7)); }
    else { g.fill(ell(12, 13, 7, 3.4), T(fill, 0.35, 0.65)); for (const [x, y] of [[9, 12], [14, 13], [12, 14]]) g.px(x, y, light(fill, 0.5)); }
  });
  add('apple_pie', pie('#e0a85a', null, true)); add('berry_tart', pie('#d9a45a', '#c0392b'));
  const cupcake = (paper, top, berries) => ctx => icon(ctx, g => {
    g.fill(poly([[6, 13], [18, 13], [16, 21], [8, 21]]), T(paper, 0.4, 0.7));                           // the paper case
    for (const x of [9, 12, 15]) g.line(x, 14, x, 20, shade(paper, 0.8));
    g.fill(or(ell(12, 11, 7.5, 4), ell(12, 7.5, 5, 3), ell(12, 5, 2.6, 2)), T(top, 0.4, 0.68));         // the top
    if (berries) for (const [x, y] of [[9, 10], [14, 8], [12, 12], [16, 11]]) g.px(x, y, '#3a3a8a');
    else { g.fill(ell(12, 2.5, 1.6, 1.6), T('#d0283a')); g.px(9, 9, '#ffffff'); g.px(15, 7, '#7ad0f0'); }
  });
  add('cupcake', cupcake('#7ad0f0', '#ff9ccc')); add('blueberry_muffin', cupcake('#e8e0f8', '#d9a45a', true));
  I('sugar_cookie', g => {
    g.fill(ell(12, 12, 9, 8.5), T('#e8c27a', 0.35, 0.66));
    for (const [x, y, c] of [[9, 9, '#ff6fa8'], [14, 8, '#5fb6f0'], [11, 13, '#ffe14a'], [16, 13, '#8fd17a'], [8, 15, '#b98cff'], [13, 16, '#ff6fa8']]) g.px(x, y, c);
  });
  I('carrot_cake', g => {
    g.fill(poly([[3, 12], [20, 7], [21, 17], [4, 21]]), T('#c87a3a', 0.3, 0.7));                         // the spiced sponge
    g.line(4, 16, 20.5, 11.5, '#fff4e0');
    g.fill(poly([[3, 12], [11, 6.5], [21, 6], [20, 8], [4, 13.5]]), T('#fff4e0', 0.3, 0.85));            // cream-cheese frosting
    g.fill(poly([[11, 3], [15, 5], [12, 6]]), T('#ef7d1a')); g.line(10, 3, 9, 1, LEAF.m);                // a little icing carrot
  });
  const fish = (body, cooked) => ctx => icon(ctx, g => {
    const f = T(body, 0.35, 0.66);
    g.fill(poly([[2, 7], [6, 11], [2, 16]]), f);                                                          // the tail
    g.fill(ell(13, 11.5, 8.5, 5), f);
    g.fill(poly([[11, 7], [15, 4], [16, 7.5]]), T(shade(body, 0.85)));                                   // the dorsal fin
    if (cooked) for (const x of [9, 12, 15]) g.line(x - 1, 14, x + 1, 9, shade(body, 0.55));
    else { g.line(7, 13, 19, 13, light(body, 0.45)); g.px(17, 10, '#ffffff'); }
    g.px(18, 10, '#1a1a1a'); g.line(20, 12, 21, 12, shade(body, 0.6));
  });
  add('raw_fish', fish('#7aa8c8')); add('cooked_fish', fish('#c8843a', true));
  I('banana', g => {
    const b = T('#f2d43a', 0.4, 0.68);
    for (const dx of [0, 3, 6]) g.fill(and(ell(17 - dx, 6, 13, 14), not(ell(20 - dx, 3, 12, 13))), b);   // three curved fingers
    g.fill(cap(15, 3, 17, 2, 1.2), STEM); g.px(4, 17, '#4a3a1a'); g.px(7, 19, '#4a3a1a');
  });
  I('cocoa_pod', g => {
    const c = T('#b8642a', 0.35, 0.66);
    g.fill(or(ell(12, 12, 6, 9), ell(12, 18, 4, 4), ell(12, 5, 3.4, 3.4)), c);
    for (const x of [9, 12, 15]) g.line(x, 5, x, 19, c.d); g.line(12, 1, 12, 3, STEM.m);
  });
  I('sugar_cane', g => {
    const c = T('#a9c95a', 0.35, 0.65);
    g.fill(cap(7, 22, 10, 3, 1.5), c); g.fill(cap(13, 22, 15, 5, 1.5), c);
    for (const y of [8, 13, 18]) { g.line(6, y, 11, y, c.dd); g.line(12, y + 1, 16, y + 1, c.dd); }
    leaf(g, 10, 4, 4, 1, 1.1); leaf(g, 15, 6, 21, 2, 1.1);
  });
  I('turnip', g => {
    leaf(g, 11, 7, 7, 1, 1.4); leaf(g, 13, 7, 17, 1, 1.4); leaf(g, 12, 7, 12, 1, 1.2);
    g.fill(or(ell(12, 13, 7, 6.5), poly([[10, 17], [14, 17], [12, 23]])), T('#ece4f0', 0.4, 0.8));
    g.fill(and(ell(12, 13, 7, 6.5), above(11.5)), T('#a85ab8', 0.35, 0.7));                              // the purple shoulders
    g.px(9, 13, '#ffffff');
  });
  I('potato', g => {
    g.fill(or(ell(12, 13, 9, 6.5), ell(9, 11, 5, 4.5)), T('#c9a06a', 0.35, 0.66));
    for (const [x, y] of [[8, 11], [14, 12], [11, 16], [17, 15]]) g.px(x, y, '#7a5a32');
  });
  I('strawberry', g => {
    const s = T('#e53935', 0.35, 0.62);
    g.fill(or(ell(12, 11, 7.5, 5), poly([[5, 11], [19, 11], [12, 22]])), s);
    for (const [x, y] of [[8, 11], [12, 10], [16, 11], [10, 14], [14, 14], [12, 17]]) g.px(x, y, '#ffe07a');   // the seeds
    g.fill(poly([[6, 6], [12, 8], [18, 6], [15, 9], [9, 9]]), LEAF); g.line(12, 3, 12, 7, LEAF.d);
  });
  I('wheat', g => {
    for (const [x0, x1] of [[8, 6], [12, 12], [16, 18]]) {
      g.line(x0 + (12 - x0) * 0.6, 22, x1, 9, '#b8943a');
      for (let k = 0; k < 4; k++) { g.fill(ell(x1 - 0.5, 3 + k * 2, 1.3, 1.2), T('#e2c46a', 0.3, 0.7)); g.fill(ell(x1 + 1.3, 4 + k * 2, 1.3, 1.2), T('#e2c46a', 0.3, 0.7)); }
    }
  });
  I('tomato', g => {
    g.fill(or(ell(12, 14, 8.5, 7)), T('#e0402a', 0.35, 0.62));
    g.fill(poly([[7, 7], [12, 9], [17, 7], [15, 10], [9, 10]]), LEAF); g.line(12, 5, 12, 8, LEAF.d);
    g.px(8, 12, '#ffffff'); g.px(8, 13, '#ffb0a0');
  });
  I('corn', g => {
    g.fill(cap(7, 18, 16, 6, 4), T('#f2c94c', 0.35, 0.66));
    for (let k = 0; k < 6; k++) for (let j = -1; j <= 1; j++) g.px(8.5 + k * 1.5 + j * 1.6, 16 - k * 2 + j * 1.2, '#d8a82a');   // rows of kernels
    g.fill(poly([[3, 22], [6, 13], [9, 20]]), LEAF); g.fill(poly([[5, 23], [14, 18], [9, 22]]), T('#6aae4a'));   // the husk
  });
  I('carrot', g => {
    const c = T('#ef7d1a', 0.35, 0.66);
    g.fill(poly([[11, 6], [18, 9], [5, 22]]), c);
    for (const [x, y] of [[13, 10], [11, 13], [9, 16]]) g.line(x, y, x + 2, y + 1, c.d);
    leaf(g, 15, 7, 19, 1, 1.2); leaf(g, 16, 7, 22, 4, 1.2);
  });
  I('pumpkin', g => {
    const p = T('#e07a2e', 0.35, 0.65);
    g.fill(or(ell(7, 14, 5, 7), ell(17, 14, 5, 7), ell(12, 14, 5.5, 7.5)), p);
    g.line(9.5, 9, 9.5, 20, p.d); g.line(14.5, 9, 14.5, 20, p.d);
    g.fill(cap(12, 7, 14, 3, 1.2), STEM); leaf(g, 13, 6, 18, 5, 1);
  });

  /* ================================================ TOOLS ================================================ */
  I('watering_can', g => {
    const c = T('#5a8ab8', 0.35, 0.66);
    g.fill(ring(9, 8, 5, 5, 1.4), c);                                                                      // the handle
    g.fill(cap(15, 15, 21, 7, 1.1), c); g.fill(ell(21.5, 6.5, 1.8, 1.8), T('#8ab4d8'));                   // the spout and its rose
    g.fill(R(3, 10, 16, 21), c); g.line(4, 13, 15, 13, c.l);
    g.px(22, 9, '#7ad0f0'); g.px(23, 11, '#7ad0f0');
  });
  family((id) => id === 'leash' || /^lasso_/.test(id), id => ctx => icon(ctx, g => {                     // a lasso: a coiled loop, its ring, the tail
    const L = (typeof lassoLook === 'function' ? lassoLook(id) : null) || { rope: '#8a6a3c', braid: '#f0e0b0', honda: '#b0b6bf', tip: '#f0e0b0' };
    const bands = L.bands || [L.rope], tier = (typeof ItemDB !== 'undefined' && ItemDB.getLasso && (ItemDB.getLasso(id) || {}).tier) || 1;
    if (L.tails) { g.fill(cap(8, 15, 3, 22, 0.9), T(L.tails[0])); g.fill(cap(9, 16, 7, 23, 0.9), T(L.tails[1])); }
    else g.fill(cap(8, 15, 3, 22, 1.1), T(L.rope));
    const loop = ring(13, 10, 8.5, 7.5, 2.4), n = bands.length * 4;
    for (let k = 0; k < n; k++) {                                                                          // the loop, its strands banded
      const a0 = -Math.PI + k * 2 * Math.PI / n, a1 = a0 + 2 * Math.PI / n;
      g.fill(and(loop, (x, y) => { const a = Math.atan2(y - 10, x - 13); return a >= a0 && a < a1; }), T(bands[k % bands.length], 0.35, 0.68));
    }
    g.fill(ring(7, 15, 2.6, 2.6, 1.1), T(L.honda, 0.4, 0.62));                                            // the ring (honda)
    for (let k = 1; k < tier && k < 4; k++) { const x = 21 - (k % 2) * 2, y = k * 4 - 2; g.px(x, y, L.tip); g.px(x - 1, y, L.tip); g.px(x + 1, y, L.tip); g.px(x, y - 1, L.tip); g.px(x, y + 1, L.tip); }
  }));

  /* ================================================ CLOTHES ================================================ */
  family((id, d) => d.equip && d.look && d.equip.slot === 'crown', (id, d) => ctx => icon(ctx, g => {
    const L = d.look, c = T(L.color || '#e8b830', 0.4, 0.62);
    if (L.style === 'tiara') {
      g.fill(and(ring(12, 22, 11, 9, 2.4), above(18)), c);
      for (const x of [6, 12, 18]) g.fill(poly([[x - 1.6, x === 12 ? 12 : 15], [x, x === 12 ? 6 : 10], [x + 1.6, x === 12 ? 12 : 15]]), c);
    } else if (L.style === 'circlet') {
      g.fill(ring(12, 16, 10, 4.5, 2), c);
      for (const [x0, x1] of [[6, 3], [9, 8], [15, 16], [18, 21]]) g.fill(cap(x0, 14, x1, 6, 0.9), c);       // little antler tines
    } else if (L.style === 'spiked') {
      g.fill(poly([[3, 19], [3, 12], [6, 4], [9, 12], [12, 2], [15, 12], [18, 4], [21, 12], [21, 19]]), c);
    } else {
      g.fill(poly([[3, 19], [3, 8], [7.5, 13], [12, 5], [16.5, 13], [21, 8], [21, 19]]), c);
      for (const x of [3, 12, 21]) g.fill(ell(x, x === 12 ? 4.5 : 7.5, 1.4, 1.4), c);
      g.fill(R(3, 16, 21, 19), T(shade(L.color || '#e8b830', 0.85)));
    }
    if (L.gem) { g.fill(ell(12, 15, 2, 2), T(L.gem, 0.45, 0.6)); g.px(11, 14, '#ffffff'); }
  }));
  family((id, d) => d.equip && d.look && d.equip.slot === 'cape', (id, d) => ctx => icon(ctx, g => {
    const L = d.look, c = T(L.color, 0.3, 0.66), tr = T(L.trim || '#f2c14e', 0.35, 0.7);
    g.fill(poly([[8, 4], [16, 4], [22, 21], [17, 19], [12, 21], [7, 19], [2, 21]]), c);
    g.fill(poly([[12, 5], [16, 4], [22, 21], [17, 19], [12, 21]]), T(shade(L.color, 0.85)));           // the far half in shade
    for (const x of [7, 12, 17]) g.line(x, 9, x + (x - 12) * 0.3, 18, shade(L.color, 0.7));             // its folds
    if (L.style === 'fur' || L.style === 'royal') g.fill(or(ell(8, 4.5, 2.4, 2), ell(12, 4.5, 2.4, 2), ell(16, 4.5, 2.4, 2)), tr);   // a fur collar
    else g.fill(R(8, 3, 16, 5.5), tr);
    if (L.style === 'star') for (const [x, y] of [[9, 11], [14, 14], [17, 9], [8, 17]]) g.px(x, y, L.trim || '#f2c14e');
    if (L.style === 'scaled') for (let r = 0; r < 3; r++) for (let k = 0; k < 4; k++) g.px(6 + k * 3 + r, 9 + r * 3, light(L.color, 0.35));
    g.fill(ell(12, 6, 1.4, 1.4), GOLD);                                                                    // the clasp
  }));
  family((id, d) => d.equip && d.look && d.equip.slot !== 'crown' && d.equip.slot !== 'cape', (id, d) => {
    const L = d.look, dress = d.equip.body === 'princess', col = L.color || (dress ? '#e0709a' : '#2f5fc0'), trim = L.trim || '#f2c14e';
    const c = T(col, 0.32, 0.66), tr = T(trim, 0.35, 0.7);
    if (dress) return ctx => icon(ctx, g => {                                                              // a gown: a fitted bodice and a full skirt
      const w = L.style === 'tutu' ? 11 : L.style === 'ball' || L.style === 'gala' ? 10 : 8, hem = L.style === 'tutu' ? 16 : 22;
      g.fill(poly([[9, 3], [15, 3], [15, 10], [12 + w, hem], [12 - w, hem], [9, 10]]), c);
      g.fill(poly([[12, 10], [15, 10], [12 + w, hem], [12, hem]]), T(shade(col, 0.88)));
      for (const k of [-0.5, 0.2]) g.line(12 + k * 4, 12, 12 + k * w * 1.3, hem - 1, shade(col, 0.72));   // the skirt's folds
      g.fill(R(9, 9, 15, 11), tr); g.fill(R(12 - w, hem - 1, 12 + w, hem + 0.5), tr);                   // the sash, the hem
      g.fill(R(9, 2, 15, 3.5), tr);
      if (L.style === 'scaled') for (let r = 0; r < 3; r++) for (let k = -2; k <= 2; k++) g.px(12 + k * 2 + (r % 2), 13 + r * 3, light(col, 0.35));
      if (L.style === 'star' || L.style === 'party') for (const [x, y] of [[8, 15], [14, 13], [16, 18], [10, 19]]) g.px(x, y, L.style === 'star' ? '#fff6b0' : light(trim, 0.3));
    });
    return ctx => icon(ctx, g => {                                                                         // garb: a tunic with sleeves, a belt and a collar
      g.fill(poly([[7, 3], [10, 2], [12, 5], [14, 2], [17, 3], [22, 10], [18.5, 12], [17, 9], [17, 22], [7, 22], [7, 9], [5.5, 12], [2, 10]]), c);
      g.fill(poly([[12, 5], [14, 2], [17, 3], [22, 10], [18.5, 12], [17, 9], [17, 22], [12, 22]]), T(shade(col, 0.9)));
      g.fill(R(7, 13, 17, 15), tr); g.fill(R(11, 13, 13, 15), GOLD);                                        // the belt and its buckle
      g.fill(poly([[10, 2], [12, 6], [14, 2]]), tr);                                                         // the collar
      if (L.style === 'doublet' || L.style === 'suit') for (const y of [7, 10, 17, 20]) g.px(12, y, trim);
      if (L.style === 'suit') g.fill(or(ell(10.5, 6, 1.4, 1), ell(13.5, 6, 1.4, 1)), T(trim));
      if (L.style === 'armor' || id === 'garb_guard') for (const y of [6, 9, 17, 20]) g.line(8, y, 16, y, shade(col, 0.7));
    });
  });

  /* ================================================ BUILDINGS ================================================ */
  I('campfire', g => {
    g.fill(cap(3, 21, 18, 16, 1.6), WOOD); g.fill(cap(6, 16, 21, 21, 1.6), T('#7a4a28'));                // crossed logs
    g.fill(or(ell(12, 13, 5, 5), poly([[7, 13], [12, 2], [17, 13]])), T('#f28a1c', 0.5, 0.7));          // the flame...
    g.fill(or(ell(12, 14, 2.8, 2.8), poly([[9.5, 14], [12, 7], [14.5, 14]])), T('#ffe14a', 0.5, 0.8));   // ...and its hot heart
  }, '#2a140a');
  I('tent', g => {
    g.fill(poly([[2, 20], [11, 4], [22, 20]]), T('#ff8fbd', 0.4, 0.7));                                 // the tent...
    g.fill(poly([[8, 20], [11, 10], [15, 20]]), T('#ffd27a', 0.5, 0.8));                                // ...its glowing door
    g.fill(poly([[11, 4], [11, 0], [16, 2]]), T('#ffd84a'));                                            // ...and a pennant
  }, '#7a2a4a');
  I('wood_fence', g => {
    for (const x of [4, 12, 20]) g.fill(poly([[x - 1.6, 6], [x, 3.5], [x + 1.6, 6], [x + 1.6, 21], [x - 1.6, 21]]), WOOD);
    g.fill(R(2, 8, 22, 10.5), T('#a8743e')); g.fill(R(2, 14, 22, 16.5), T('#a8743e'));
  });
  I('wood_gate', g => {
    g.fill(or(R(2, 3, 5, 21), R(19, 3, 22, 21)), WOOD);
    g.fill(R(5, 6, 19, 8.5), T('#a8743e')); g.fill(R(5, 15, 19, 17.5), T('#a8743e')); g.fill(cap(6, 16, 18, 8, 1), T('#a8743e'));
    g.px(18, 12, '#3a3a40');
  });
  I('wood_wall', g => {
    const w = T('#a8743e');
    for (let k = 0; k < 4; k++) { g.fill(R(3 + k * 4.6, 3, 7 + k * 4.6, 21), k % 2 ? w : WOOD); }
    for (const [x, y] of [[5, 5], [10, 5], [14, 19], [19, 19]]) g.px(x, y, '#3a2a1a');
  });
  I('wood_window', g => {
    g.fill(R(3, 3, 21, 21), WOOD); g.fill(R(6, 6, 18, 18), T('#9fd0ee', 0.45, 0.7));
    g.fill(or(R(11, 6, 13, 18), R(6, 11, 18, 13)), WOOD); g.line(7, 9, 9, 7, '#ffffff');
  });
  I('wood_door', g => {
    g.fill(R(5, 2, 19, 22), WOOD);
    for (const x of [9.5, 14.5]) g.line(x, 3, x, 21, WOOD.d);
    g.fill(R(5, 6, 19, 7.5), T('#5d6470')); g.fill(R(5, 16, 19, 17.5), T('#5d6470')); g.fill(ell(16, 12, 1.2, 1.2), GOLD);
  });
  I('wood_floor', g => {
    const w = T('#c08a4e');
    g.fill(poly([[12, 4], [22, 12], [12, 20], [2, 12]]), w);
    for (let k = -2; k <= 2; k++) g.line(7 + k * 2.5 + 5, 4 + 4 + k * 2, 2 + k * 2.5 + 5, 8 + 4 + k * 2, w.d);
  });
  I('crafting_table', g => {
    g.fill(poly([[2, 9], [14, 5], [22, 8], [10, 12]]), T('#c08a4e'));                                    // the top
    g.fill(poly([[2, 9], [10, 12], [10, 14], [2, 11]]), WOOD); g.fill(poly([[10, 12], [22, 8], [22, 10], [10, 14]]), T('#7a4a28'));
    g.fill(or(R(3, 11, 5, 20), R(9, 14, 11, 22), R(19.5, 10, 21.5, 19)), WOOD);                           // legs
    g.fill(cap(12, 7, 16, 8, 0.8), IRON); g.fill(R(16, 6, 18, 8), WOOD);                                 // a hammer left on it
  });
  const house = (wall, roof, mark) => ctx => icon(ctx, g => {
    g.fill(R(4, 11, 20, 21), T(wall, 0.3, 0.7));
    g.fill(poly([[1.5, 12], [12, 3], [22.5, 12]]), T(roof, 0.35, 0.65));
    g.fill(R(10, 15, 14, 21), T('#5a3a22')); g.fill(R(5.5, 13.5, 8.5, 16.5), T('#9fd0ee', 0.4, 0.7)); g.fill(R(15.5, 13.5, 18.5, 16.5), T('#9fd0ee', 0.4, 0.7));
    if (mark) mark(g);
  });
  add('pony_cottage', house('#efe4cc', '#5a8ad8', g => g.fill(ell(12, 8, 1.4, 1.4), T('#ff8fc8'))));
  add('family_house', house('#f2d8e8', '#9a5ab8', g => g.fill(or(ell(11.3, 8, 1, 1), ell(12.7, 8, 1, 1), poly([[10.4, 8.3], [13.6, 8.3], [12, 10]])), T('#e5483a'))));
  add('bakery', house('#f2e0c0', '#c8643a', g => g.fill(and(ell(18, 4.5, 3.6, 2.6), above(6)), T('#d9a45a'))));
  add('greenhouse', house('#cfeee6', '#9fd8cc', g => { g.fill(ell(16, 20, 2.4, 2.4), T('#4fae4e')); g.px(16, 17, '#7fd06a'); }));
  add('bank', house('#ece6d8', '#3f5a7a', g => { g.fill(ell(18.5, 5, 2.6, 2.6), T('#e8b030')); g.px(18, 4, '#fff0a8'); }));
  add('cider_mill', house('#d9b88a', '#8a2a2a', g => { g.fill(ell(18.5, 5, 2.6, 2.6), T('#d9382b')); g.px(19, 2, LEAF.m); }));
  add('workshop', house('#c8b090', '#5a6a7a', g => { g.fill(cap(16, 7, 20, 3, 0.8), WOOD); g.fill(R(19, 2, 22, 4), IRON); }));
  add('sawmill', house('#b8875a', '#6a7a5a', g => { g.fill(ell(18.5, 5, 3, 3), IRON); for (let a = 0; a < 6.28; a += 0.8) g.px(18.5 + Math.cos(a) * 3.4, 5 + Math.sin(a) * 3.4, IRON.d); }));
  I('stable', g => {
    g.fill(R(3, 10, 21, 21), T('#b8643c')); g.fill(poly([[1, 11], [12, 4], [23, 11]]), T('#7a4a28'));
    g.fill(R(8, 13, 16, 21), T('#5a3a22')); g.line(8, 13, 16, 21, '#a8743e'); g.line(16, 13, 8, 21, '#a8743e');
    g.fill(R(7, 19, 17, 21), T('#d9b45a'));                                                                // hay on the floor
  });
  I('barn', g => {
    g.fill(R(3, 10, 21, 21), T('#b83a2e')); g.fill(poly([[2, 11], [6, 4], [18, 4], [22, 11]]), T('#5a4a44'));
    g.fill(R(8, 13, 16, 21), T('#efe4cc')); g.line(8, 13, 16, 21, '#b83a2e'); g.line(16, 13, 8, 21, '#b83a2e');
    g.fill(R(10.5, 6, 13.5, 9), T('#efe4cc'));
  });
  I('stockpile_silo', g => {
    g.fill(R(6, 7, 18, 22), T('#c8443a', 0.3, 0.7)); g.fill(and(ell(12, 7, 6, 5), above(7.5)), T('#9aa3ae', 0.45, 0.62));
    for (const y of [11, 15, 19]) g.line(6, y, 17, y, '#efe4cc'); g.fill(R(10.5, 17, 13.5, 22), T('#5a3a22'));
  });
  I('friendship_banner', g => {
    g.fill(cap(4, 2, 4, 22, 0.9), WOOD); g.fill(ell(4, 2, 1.4, 1.4), GOLD);
    ['#e8384a', '#f28a2a', '#f2e23a', '#4ac84a', '#3a8af2', '#9a4ae0'].forEach((c, k) => g.fill(poly([[5, 3 + k * 1.6], [21 - (k % 2), 3 + k * 1.6], [21 - (k % 2), 4.7 + k * 1.6], [5, 4.7 + k * 1.6]]), flat(c)));   // a rainbow flag
    g.fill(or(ell(12, 7, 1.3, 1.3), ell(14.4, 7, 1.3, 1.3), poly([[10.8, 7.4], [15.6, 7.4], [13.2, 10]])), flat('#ffffff'));
  });
  I('clay_furnace', g => {
    g.fill(and(ell(11, 20, 9.5, 14), above(21)), T('#b8643c', 0.3, 0.68));
    g.fill(R(16, 2, 19, 9), T('#8a4a2e'));                                                                // the chimney
    g.fill(and(ell(11, 19, 3.6, 4), above(21)), flat('#2a140a')); g.fill(ell(11, 19.5, 2.2, 1.6), T('#f2a02a', 0.5, 0.7));   // the glowing mouth
  });
  const stockpile = (heap) => ctx => icon(ctx, g => {
    g.fill(R(2, 17, 22, 20), T('#a8743e')); g.fill(or(R(3, 20, 6, 22), R(10.5, 20, 13.5, 22), R(18, 20, 21, 22)), WOOD);   // the pallet
    heap(g);
  });
  const heap = (pts, draw) => g => pts.forEach(([x, y], k) => draw(g, x, y, k));
  const HEAP = [[6, 14], [12, 14], [18, 14], [9, 9.5], [15, 9.5], [12, 5]];
  add('stockpile_wood', stockpile(heap(HEAP, (g, x, y) => { g.fill(ell(x, y, 2.8, 2.8), T('#8a5a32')); g.fill(ell(x, y, 1.4, 1.4), flat('#d9b27a')); })));
  add('stockpile_stone', stockpile(heap(HEAP, (g, x, y) => g.fill(ell(x, y, 3, 2.5), STONE))));
  add('stockpile_clay', stockpile(heap(HEAP, (g, x, y) => g.fill(ell(x, y, 3, 2.4), T('#b8643c')))));
  add('stockpile_food', stockpile(heap(HEAP, (g, x, y, k) => { g.fill(ell(x, y, 2.7, 2.7), T(['#d9382b', '#e8c15a', '#7cc142', '#e8c15a', '#d9382b', '#f2c94c'][k], 0.4, 0.62)); })));
  add('stockpile_craft', stockpile(heap(HEAP, (g, x, y, k) => g.fill(ell(x, y, 2.7, 2.7), T(['#ec6fa8', '#5fb6f0', '#ffd54f', '#8fd17a', '#b98cff', '#ffffff'][k], 0.4, 0.66)))));
  add('stockpile_bat', stockpile(g => {
    g.fill(R(3, 11, 21, 17), T('#4a2a5a')); for (const [x, y] of [[6, 10], [10, 9], [14, 10], [18, 9]]) g.fill(ell(x, y, 2.4, 2.4), T('#d9382b', 0.4, 0.6));
    g.fill(or(poly([[7, 5], [12, 3], [17, 5], [14, 6], [12, 5], [10, 6]]), ell(12, 4.5, 1.4, 1.4)), T('#2a1a3a'));   // a fruit bat on top
  }));
  I('hedge_bush', g => {
    const l = T('#3f7d3a', 0.35, 0.62);
    g.fill(or(ell(7, 15, 5.5, 5), ell(17, 15, 5.5, 5), ell(12, 10, 6, 6), ell(12, 16, 7, 5)), l);
    for (const [x, y] of [[9, 9], [14, 12], [6, 15], [17, 17], [12, 17]]) g.px(x, y, l.l);
    g.fill(R(10.5, 20, 13.5, 22.5), STEM);
  });

  /* ================================================ BAGS AND OTHER THINGS ================================================ */
  family((id, d) => d.kind === 'bag', (id, d) => ctx => icon(ctx, g => {
    const c = T(d.color || '#9a6b3f', 0.3, 0.66), pony = d.bag && /pony/.test(JSON.stringify(d.bag));
    if (pony) {                                                                                             // saddlebags: two pouches on a strap
      g.fill(and(ring(12, 9, 8, 6, 1.6), above(9)), T(shade(d.color || '#6d4c2f', 0.7)));
      for (const x of [2.5, 13.5]) { g.fill(R(x, 9, x + 8, 21), c); g.fill(poly([[x, 9], [x + 8, 9], [x + 8, 13], [x + 4, 14.5], [x, 13]]), T(shade(d.color, 0.82))); g.fill(R(x + 3, 12.5, x + 5, 14.5), GOLD); }
    } else {                                                                                                // a backpack: a body, a flap, a buckle, a pocket
      g.fill(ring(12, 6, 4, 3.6, 1.4), T(shade(d.color || '#9a6b3f', 0.7)));
      g.fill(poly([[5, 7], [19, 7], [20, 21], [4, 21]]), c);
      g.fill(poly([[5, 7], [19, 7], [19, 13], [12, 14.5], [5, 13]]), T(shade(d.color || '#9a6b3f', 0.82)));
      g.fill(R(11, 12.5, 13, 15), GOLD); g.fill(R(7, 16, 17, 20), T(light(d.color || '#9a6b3f', 0.08)));
    }
  }));
  I('message_bottle', g => {
    g.fill(cap(5, 19, 15, 9, 4), GLASS); g.fill(cap(15, 9, 19, 5, 1.6), GLASS); g.fill(cap(19, 5, 21, 3, 1.4), CORK);
    g.fill(cap(7, 16, 12, 11, 1.4), T('#ead8a8')); g.line(8, 15, 11, 12, '#c84a3a');                       // the rolled note
    g.line(6, 14, 11, 9, '#ffffff');
  }, '#1e2a30');
  I('treasure_map', g => {
    const p = T('#ead8a8', 0.35, 0.72);
    g.fill(poly([[3, 5], [9, 3], [15, 5], [21, 3], [21, 19], [15, 21], [9, 19], [3, 21]]), p);
    g.line(9, 4, 9, 19, p.d); g.line(15, 5, 15, 20, p.d);                                                 // the folds
    for (const [x, y] of [[5, 16], [7, 14], [10, 13], [12, 11], [14, 10]]) g.px(x, y, '#8a5a32');           // the dotted path
    g.line(16, 7, 19, 10, '#d0283a'); g.line(19, 7, 16, 10, '#d0283a');                                    // X marks the spot
    g.fill(ell(6, 8, 1.6, 1.4), T('#5fb6f0'));
  });
  I('brick_form', g => {
    g.fill(R(2, 7, 22, 18), WOOD); g.fill(R(4, 9, 11, 16), flat('#4a2e18')); g.fill(R(13, 9, 20, 16), flat('#4a2e18'));
    g.fill(R(5, 12, 10, 16), T('#b8643c'));                                                                // clay pressed into one side
  });
  I('torch', g => {
    g.fill(cap(7, 22, 13, 10, 1.3), WOOD); g.fill(cap(12, 11, 14, 8, 1.8), T('#5a4a3a'));                // the handle, the wrapped head
    g.fill(or(ell(14.5, 6, 3.4, 3.4), poly([[11.5, 6], [16, -1], [17.5, 6]])), T('#f28a1c', 0.5, 0.7));
    g.fill(ell(14.5, 6.5, 1.6, 1.8), T('#ffe14a', 0.5, 0.8));
  }, '#2a140a');

  /* ---- creatures you carry: a face (or a whole small body) ---- */
  const face = (fur, draw) => ctx => icon(ctx, g => draw(g, T(fur, 0.3, 0.66)));
  add('captured_rabbit', face('#a98d6c', (g, f) => {
    g.fill(or(cap(8, 11, 7, 2, 1.8), cap(15, 11, 17, 2, 1.8)), f); g.line(7.5, 4, 8, 10, '#d99a96'); g.line(16.5, 4, 16, 10, '#d99a96');
    g.fill(ell(12, 15, 7, 6), f); g.fill(ell(12, 18, 3, 2), T('#efe4d6'));
    g.px(9, 14, '#1a110c'); g.px(15, 14, '#1a110c'); g.px(12, 17, '#c97f7f');
  }));
  add('captured_cat', face('#9a9a9a', (g, f) => {
    g.fill(or(ell(12, 14, 8, 7), poly([[4, 10], [6, 3], [10, 8]]), poly([[20, 10], [18, 3], [14, 8]])), f);
    g.fill(ell(12, 17, 3.4, 2.4), T('#e8e4dc')); g.line(10, 8, 10, 10, f.d); g.line(14, 8, 14, 10, f.d);
    g.px(9, 13, '#5ac05a'); g.px(15, 13, '#5ac05a'); g.px(12, 16, '#d98a8a');
  }));
  add('captured_chicken', face('#f2ede2', (g, f) => {
    g.fill(or(ell(12, 14, 7, 7)), f); g.fill(or(ell(10, 6, 1.6, 2), ell(12.5, 5, 1.6, 2.2), ell(15, 6, 1.6, 2)), T('#d8342a'));
    g.fill(poly([[11, 14], [14, 14], [12.5, 17]]), T('#e8a530')); g.fill(ell(12.5, 18.5, 1.2, 1.4), T('#d8342a'));
    g.px(9, 12, '#2a1a10'); g.px(16, 12, '#2a1a10');
  }));
  add('captured_duck', face('#24704a', (g, f) => {
    g.fill(ell(12, 12, 7, 7), f); g.fill(R(6, 18, 18, 19.5), flat('#f0ede6'));
    g.fill(or(ell(12, 15, 4.5, 2)), T('#e8c030')); g.px(9, 10, '#141210'); g.px(15, 10, '#141210');
  }));
  add('captured_lemur', face('#9a9a9e', (g, f) => {
    g.fill(or(ell(12, 13, 8, 7), ell(5, 7, 2.6, 2.6), ell(19, 7, 2.6, 2.6)), f);
    g.fill(ell(12, 15, 5, 5), T('#f2f0ea')); g.fill(or(ell(9, 12, 2.2, 2), ell(15, 12, 2.2, 2)), flat('#26262c'));
    g.px(9, 12, '#f2a33a'); g.px(15, 12, '#f2a33a'); g.fill(ell(12, 17, 1.4, 1), flat('#26262c'));
  }));
  add('captured_toucan', face('#1e1e26', (g, f) => {
    g.fill(ell(9, 12, 6.5, 7), f); g.fill(ell(8.5, 15, 3.4, 3.4), T('#f4dc6a'));
    g.fill(poly([[13, 8], [20, 8], [23, 11], [20, 13], [13, 13]]), T('#f28c1a', 0.4, 0.66)); g.px(22, 11, '#d03020');
    g.fill(ell(10, 9, 1.6, 1.6), T('#5ad0d0')); g.px(10, 9, '#141418');
  }));
  add('bear_cub', face('#8a5a32', (g, f) => {
    g.fill(or(ell(12, 13, 8, 7.5), ell(5, 6, 2.6, 2.6), ell(19, 6, 2.6, 2.6)), f);
    g.fill(ell(12, 16, 3.6, 2.8), T('#d9b48a')); g.fill(ell(12, 15, 1.4, 1), flat('#1a110c'));
    g.px(9, 12, '#1a110c'); g.px(15, 12, '#1a110c'); g.px(5, 6, '#d9b48a'); g.px(19, 6, '#d9b48a');
  }));

  /* ---- seeds: a paper packet with the crop on it; saplings: a pot with the young tree ---- */
  family((id, d) => d.kind === 'seed', (id, d) => ctx => icon(ctx, g => {
    const p = T('#ead8a8', 0.35, 0.72);
    g.fill(R(5, 4, 19, 22), p); g.fill(poly([[5, 4], [19, 4], [17, 1.5], [7, 1.5]]), T('#d8c08a'));       // the packet, its folded top
    g.fill(R(7, 8, 17, 18), flat('#f6ecd0'));
    g.fill(ell(12, 14, 3.4, 3.4), T(d.color || '#7cc142', 0.4, 0.62)); leaf(g, 12, 10, 15, 8.5, 1);       // the crop it grows
    for (const x of [8, 11, 14]) g.px(x, 20, '#8a6a3a');
  }));
  family((id, d) => d.kind === 'sapling', (id, d) => ctx => icon(ctx, g => {
    const c = d.color || '#5f9c4a', t = T(c, 0.38, 0.62), conifer = /pine|spruce|redwood/.test(id);
    g.fill(poly([[6, 16], [18, 16], [16.5, 22.5], [7.5, 22.5]]), T('#b8643c', 0.3, 0.7)); g.fill(R(5, 15, 19, 17), T('#a8543a'));   // the pot
    g.fill(cap(12, 15, 12, 9, 0.8), STEM);
    if (conifer) g.fill(or(poly([[6, 13], [12, 6], [18, 13]]), poly([[7.5, 9.5], [12, 2.5], [16.5, 9.5]])), t);
    else { g.fill(or(ell(12, 7, 5.5, 4.6), ell(8.5, 10, 3.4, 3), ell(15.5, 10, 3.4, 3)), t); if (id === 'sapling_apple') for (const [x, y] of [[9, 7], [14, 9], [12, 5]]) g.px(x, y, '#d9382b'); }
    g.px(10, 5, light(c, 0.55));
  }));
})();
