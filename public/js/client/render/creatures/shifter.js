'use strict';
/* CLIENT - creature sprite: the Shapeshifter unmasked (a disguised one is drawn as the pony it pretends to be: animalSprite.js). A pony-sized shape of
 * violet smoke: a lean body on four thin smoky legs, a jagged crest down its neck, a wispy tail, glowing green eyes, and smoke curling off it. */
CreatureSprites.register({
  id: 'shifter',
  draw(s, { sprite, now, speed, phase, seed, hunting }) {
    const g = s.g, ctx = g.ctx, col = sprite.color || '#3b2a5a', dark = g.shade(col, 0.7), rim = g.shade(col, 1.5), walk = speed > 0.2;
    const bob = walk ? Math.abs(Math.sin(phase)) * 1.5 : Math.sin(now / 600 + seed) * 1, stride = walk ? Math.sin(phase) * 4 : 0, hover = Math.sin(now / 450 + seed) * 1.2;
    g.ellipse(0, 3, 18, 6, 'rgba(40,0,60,.3)');
    for (const [x, sw, c] of [[9, -stride, dark], [-9, stride, dark], [12, stride, col], [-6, -stride, col]]) {       // legs: smoke trailing to points
      g.polygon([x - 2.6, -18 - bob, x + 2.6, -18 - bob, x + 1.4 + sw, -2, x + sw, 1, x - 1.4 + sw, -2], c);
    }
    for (let i = 0; i < 3; i++) {                                                          // the tail: three wisps
      const w = Math.sin(now / 300 + i * 1.7) * 3;
      g.polygon([-14, -26 - bob, -11, -22 - bob, -24 - i * 3 + w, -12 + i * 4, -27 - i * 2 + w, -18 + i * 3], i === 1 ? rim : dark);
    }
    g.ellipse(0, -23 - bob, 16, 8.5, col);                                                // body
    g.ellipse(-2, -26 - bob, 11, 3.2, rim);                                               // its sheen
    g.polygon([9, -27 - bob, 15, -40 - bob + hover, 21, -38 - bob + hover, 17, -24 - bob], col);   // neck
    g.ellipse(21, -41 - bob + hover, 7, 5.2, col); g.polygon([24, -43 - bob + hover, 32, -39 - bob + hover, 27, -36 - bob + hover], col);   // head and long muzzle
    for (let i = 0; i < 5; i++) {                                                         // the jagged crest
      const x = 18 - i * 2.6, y = -45 - bob + hover + i * 3.2;
      g.polygon([x - 2, y + 3, x - 4 - i * 0.4, y - 5, x + 1.5, y + 1], dark);
    }
    g.polygon([18, -45 - bob + hover, 17, -52 - bob + hover, 21, -46 - bob + hover], dark);   // an ear like a horn
    const glow = hunting ? '#9dff6a' : '#6cf0a0', pulse = 0.6 + 0.4 * Math.sin(now / 200 + seed);
    g.ellipse(24, -42 - bob + hover, 4.5, 3.4, `rgba(140,255,160,${(0.25 * pulse).toFixed(2)})`);
    g.ellipse(24, -42 - bob + hover, 2, 1.5, glow);                                       // the eye
    for (let i = 0; i < 4; i++) {                                                         // smoke curling up off it
      const t = ((now / 1400 + i / 4 + seed * 0.1) % 1), x = -10 + i * 7 + Math.sin(t * 6 + i) * 3, y = -30 - bob - t * 22;
      g.ellipse(x, y, 3 * (1 - t) + 1, 3 * (1 - t) + 1, `rgba(110,70,150,${(0.45 * (1 - t)).toFixed(2)})`);
    }
    ctx.globalAlpha = 1;
  }
});
