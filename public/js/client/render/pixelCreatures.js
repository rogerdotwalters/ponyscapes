'use strict';
/* CLIENT - retro pixel-art creatures, in the style of the pixel characters and ponies. Each creature kind (a sprite.kind in the creature data)
 * has a painter here that draws its PROFILE, facing right, into a small canvas; the result is outlined, cached and drawn scaled up with hard
 * edges. One drawing serves every size (a whelp and an elder dragon): the painter draws it AT the data's sprite.scale, so every creature has
 * the same pixel size on screen, a big one just has more pixels. Left is the mirror; walking towards
 * or away from the camera shows the last profile, as before.
 * Each frame knows: i (0-3 of the walk, or of the idle loop), moving, swing (-1 / 0 / 1: legs apart one way or the other), bob, hunting,
 * and t (a time-based frame, for wings and wriggles). A kind with no painter here keeps its smooth drawing (creatures/*.js). */
const PixelCreatures = (() => {
  const { shade, light, mix, tones, outline } = PixelCharacter.util;
  const PX = 1.25, cache = new PackedCache(4000, 'creature'), kinds = {}, palettes = new LruCache(300);
  const OUTLINE = '#1c130e', RED = '#ff3a2a';

  /** The painter works in ART coordinates, but paints at the creature's real size (m = its scale): outlines, bodies, lines and wings
   *  are drawn at full resolution, so a boss has the same pixel size as a rabbit, just more of them. */
  function painter(ctx, m = 1) {
    let ox = 0, oy = 0;
    const X = x => Math.round((x + ox) * m), Y = y => Math.round((y + oy) * m);
    const dot = (cx, cy, c) => { ctx.fillStyle = c; ctx.fillRect(cx, cy, 1, 1); };                 // one real pixel, in canvas space
    const P = {
      at(dx, dy, fn) { const sx = ox, sy = oy; ox += dx; oy += dy; fn(); ox = sx; oy = sy; },
      /** A block of art space: x, y, w, h in art pixels. */
      rect(x, y, w, h, c) {
        if (!c || w <= 0 || h <= 0) return;
        const x0 = X(x), y0 = Y(y), x1 = Math.max(x0 + 1, X(x + w)), y1 = Math.max(y0 + 1, Y(y + h));
        ctx.fillStyle = c; ctx.fillRect(x0, y0, x1 - x0, y1 - y0);
      },
      px(x, y, c) {                                                                                   // one art pixel; on a big creature, a block with its own 1-pixel shading
        if (!c) return;
        P.rect(Math.round(x), Math.round(y), 1, 1, c);
        if (m >= 1.5) { const x0 = X(Math.round(x)), y0 = Y(Math.round(y)), x1 = X(Math.round(x) + 1), y1 = Y(Math.round(y) + 1); ctx.fillStyle = shade(c, 0.82); ctx.fillRect(x0, y1 - 1, x1 - x0, 1); ctx.fillRect(x1 - 1, y0, 1, y1 - y0); ctx.fillStyle = light(c, 0.18); ctx.fillRect(x0, y0, 1, 1); }
      },
      row(y, x0, x1, c) { P.rect(Math.min(x0, x1), y, Math.abs(Math.round(x1) - Math.round(x0)) + 1, 1, c); },
      /** A line w art pixels thick, drawn at full resolution. */
      line(x0, y0, x1, y1, c, w = 1) {
        const ax = (x0 + ox + 0.5) * m, ay = (y0 + oy + 0.5) * m, bx = (x1 + ox + 0.5) * m, by = (y1 + oy + 0.5) * m, t = Math.max(1, Math.round(w * m));
        const n = Math.max(1, Math.ceil(Math.max(Math.abs(bx - ax), Math.abs(by - ay)) * 1.5)), steep = Math.abs(by - ay) >= Math.abs(bx - ax);
        ctx.fillStyle = c;
        for (let s = 0; s <= n; s++) { const x = Math.floor(ax + (bx - ax) * s / n), y = Math.floor(ay + (by - ay) * s / n); if (steep) ctx.fillRect(x - (t >> 1), y, t, 1); else ctx.fillRect(x, y - (t >> 1), 1, t); }
      },
      /** Ellipses merged into one shape, shaded as one: lit along the top, shadowed underneath (belly: a lighter underside instead). */
      shape(parts, t, opts = {}) {
        const cols = {}, pts = [];
        for (const [acx, acy, arx, ary] of parts) {
          const cx = (acx + ox + 0.5) * m, cy = (acy + oy + 0.5) * m, rx = (arx + 0.5) * m, ry = (ary + 0.5) * m;
          for (let y = Math.ceil(cy - ry); y < cy + ry; y++) {
            const ny = (y + 0.5 - cy) / ry, half = rx * Math.sqrt(Math.max(0, 1 - ny * ny));
            for (let x = Math.round(cx - half); x < Math.round(cx + half); x++) { const c = cols[x] || (cols[x] = new Set()); if (!c.has(y)) { c.add(y); pts.push([x, y]); } }
          }
        }
        const span = {}, lit = Math.max(1, Math.round((opts.lit || 1) * m)), dark = Math.max(1, Math.round(2 * m));
        for (const x in cols) { const ys = [...cols[x]]; span[x] = [Math.min(...ys), Math.max(...ys)]; }
        for (const [x, y] of pts) {                                                                     // lit from above: a light rim, the coat, a dithered turn into shadow, a dark (or pale-bellied) underside
          const [top, bot] = span[x], r = (y - top) / Math.max(1, bot - top);
          let c = y - top < lit ? t.l : bot - y < dark ? (opts.belly || t.d) : t.b;
          if (opts.texture !== false && c === t.b && !opts.belly && (r > 0.72 || (r > 0.6 && ((x + y) & 1)))) c = t.d;   // (the side turns into shadow: one dithered row, then shade)
          if (opts.texture !== false && c === t.b && r > 0.2 && r < 0.5 && (x * 7 + y * 3) % (opts.grain || 23) === 0) c = t.l;   // a few glints of fur
          dot(x, y, c);
        }
      },
      /** A leg from (x, top) to the ground, w wide, swung dx at the foot and lifted; a paw / hoof / claw at the bottom. */
      leg(x, top, ground, dx, lift, w, t, foot) {
        const end = ground - lift;
        for (let y = top; y <= end; y++) { const k = (y - top) / Math.max(1, end - top), xx = x + Math.round(dx * k); P.rect(xx, y, w, 1, t.b); if (w > 1) P.px(xx + w - 1, y, t.d); }
        if (foot) P.rect(x + dx - (w > 2 ? 0 : 0), end, w + 1, 1, foot);
      },
      /** A jointed, tapering limb through joints [[x, y]...] with widths [w...] (art pixels): its back edge in shadow, a paw / hoof at the end
       *  (foot: { c, w, h, toe } or null). Drawn as one solid piece, so it reads as a leg with a knee and a hock, not a stick. */
      limb(joints, widths, t, foot) {
        const seg = (shift, cut, c) => {
          for (let i = 0; i < joints.length - 1; i++) {
            const [x0, y0] = joints[i], [x1, y1] = joints[i + 1], len = Math.hypot(x1 - x0, y1 - y0) || 1, nx = -(y1 - y0) / len, ny = (x1 - x0) / len;
            const w0 = Math.max(0.5, widths[i] / 2 - cut), w1 = Math.max(0.5, widths[i + 1] / 2 - cut);
            P.poly([[x0 + nx * w0 + shift, y0 + ny * w0], [x1 + nx * w1 + shift, y1 + ny * w1], [x1 - nx * w1 + shift, y1 - ny * w1], [x0 - nx * w0 + shift, y0 - ny * w0]], c);
          }
        };
        seg(0, 0, t.d); seg(0.6, 0.5, t.b);                                                            // (the shadowed back edge shows behind the coat)
        if (t.l) { const [x0, y0] = joints[0], [x1, y1] = joints[1]; P.line(x0 + widths[0] / 2 - 0.5, y0 + 1, x1 + widths[1] / 2 - 0.5, y1 - 1, t.l); }   // a light along the front of the upper leg
        if (foot) { const [fx, fy] = joints[joints.length - 1]; P.rect(Math.round(fx - (foot.w - 1) / 2), Math.round(fy) - (foot.h || 1) + 1, foot.w + (foot.toe || 0), foot.h || 1, foot.c); }
      },
      /** A filled polygon ([[x, y], ...]) in art space, at full resolution. */
      poly(pts, c) {
        const q = pts.map(([x, y]) => [(x + ox + 0.5) * m, (y + oy + 0.5) * m]), xs = q.map(p => p[0]), ys = q.map(p => p[1]);
        ctx.fillStyle = c;
        for (let y = Math.floor(Math.min(...ys)); y <= Math.ceil(Math.max(...ys)); y++) for (let x = Math.floor(Math.min(...xs)); x <= Math.ceil(Math.max(...xs)); x++) {
          let inside = false;
          for (let i = 0, j = q.length - 1; i < q.length; j = i++) { const [xi, yi] = q[i], [xj, yj] = q[j]; if ((yi > y + 0.5) !== (yj > y + 0.5) && x + 0.5 < (xj - xi) * (y + 0.5 - yi) / (yj - yi) + xi) inside = !inside; }
          if (inside) ctx.fillRect(x, y, 1, 1);
        }
      },
      clear(x, y) { const x0 = X(Math.round(x)), y0 = Y(Math.round(y)); ctx.clearRect(x0, y0, Math.max(1, X(Math.round(x) + 1) - x0), Math.max(1, Y(Math.round(y) + 1) - y0)); },
      eye(x, y, F, color = '#1a110c', big = false) {
        if (F.hunting) { P.px(x, y, RED); if (big) { P.px(x + 1, y, RED); P.px(x, y + 1, '#ffb0a0'); } return; }
        P.px(x, y, color); if (big) { P.px(x + 1, y, color); P.px(x, y + 1, color); P.px(x + 1, y + 1, color); P.px(x, y, '#ffffff'); }
      },
    };
    return P;
  }

  /* ---- frames ---- */
  const SWING = [1, 0, -1, 0], BOB = [0, -1, 0, -1];
  function frameOf(kind, anim, variant = anim.variant) {
    const two = Math.PI * 2, phase = ((anim.phase % two) + two) % two, moving = anim.moving;
    const i = moving ? Math.floor(phase / (Math.PI / 2)) % 4 : Math.floor((anim.now / 450 + anim.seed * 3) % 4);
    const F = { i, moving, swing: moving ? SWING[i] : 0, bob: moving ? BOB[i] : (i === 2 ? -1 : 0), hunting: !!anim.hunting, t: 0, v: variant || '', extra: anim.extra || '' };
    if (kind.tick) F.t = Math.floor(anim.now / (typeof kind.tick === 'function' ? kind.tick(F) : kind.tick)) % (kind.ticks || 4);
    return F;
  }

  /**
   * Registers a creature: { id, W, H, ground (the row the feet stand on), anchor (the column over the footprint), shadow [rx, ry] in art pixels,
   * tick (ms per time-frame, optional), ticks, palette(sprite, variant) -> colours, paint(P, C, F, ctx) }.
   */
  function register(k) { kinds[k.id] = k; }
  const has = kindId => !!kinds[kindId];

  /** Draws a creature at its footprint. sprite: the data's sprite { kind, color, variant, scale, antlers }. flip: 1 faces right, -1 left. */
  function draw(ctx, sprite, sx, sy, flip, anim) {
    const k = kinds[sprite.kind], base = `${sprite.kind}|${sprite.variant || ''}|${sprite.color || ''}|${sprite.antlers || ''}`;
    let C = palettes.get(base);                                                                      // (the palettes only read the sprite's own fields: worked out once per look)
    if (!C) { C = k.palette(sprite, anim); palettes.set(base, C); }
    const F = frameOf(k, anim, sprite.variant);
    const m = (sprite.scale || 1) * (C.k || 1), u = PX * m;                                          // u: screen size of one ART pixel; real pixels are always PX
    const key = `${base}|${m}|${anim.extra || ''}|${F.i}${F.moving ? 'm' : 's'}${F.t}${F.hunting ? 'h' : ''}`;
    let canvas = cache.get(key);
    if (!canvas) {
      canvas = document.createElement('canvas'); canvas.width = Math.ceil(k.W * m); canvas.height = Math.ceil(k.H * m);
      const c2 = canvas.getContext('2d', { willReadFrequently: true }); k.paint(painter(c2, m), C, F, c2); outline(c2, C.outline || OUTLINE, canvas.width, canvas.height);
      cache.set(key, canvas);
    }
    const [srx, sry] = k.shadow || [k.W * 0.3, 3], lifted = k.flying ? k.flying(F) : 0;
    SpriteCache.shadow(ctx, sx, sy + 1, srx * u, sry * u, 0.26);
    const top = sy - (k.ground + 1) * u - lifted * u, left = -k.anchor * u, d = Math.max(1, Math.round(m)) * PX;   // (live sparks and flames: art-pixel sized, on the same grid)
    const dw = canvas.width * PX, dh = canvas.height * PX, smooth = ctx.imageSmoothingEnabled;
    ctx.imageSmoothingEnabled = false;
    if (!k.live) {                                                                                   // (most creatures: one drawImage; facing left, a mirrored copy made once)
      if (flip < 0) ctx.drawImage(SpriteCache.mirror(key, canvas), sx - left - dw, top, dw, dh); else ctx.drawImage(canvas, sx + left, top, dw, dh);
      ctx.imageSmoothingEnabled = smooth;
    } else {
      ctx.save(); ctx.translate(sx, 0); ctx.scale(flip < 0 ? -1 : 1, 1);
      ctx.drawImage(canvas, left, top, dw, dh);
      k.live(ctx, C, F, anim, (ax, ay, color, a = 1) => { ctx.globalAlpha = Math.max(0, Math.min(1, a)); ctx.fillStyle = color; ctx.fillRect(left + Math.round(ax * m) * PX, top + Math.round(ay * m) * PX, d, d); ctx.globalAlpha = 1; });
      ctx.restore();
    }
    return { h: (k.ground + 1 - (k.top || 0)) * u };
  }

  /** A leathery wing: a solid membrane between the leading edge (root -> tip) and the body (rear), with finger bones fanning out to a
   *  scalloped trailing edge. */
  function membrane(P, root, tip, rear, t) {
    const lerp = (a, b, k) => [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k];
    P.poly([root, tip, rear], t.b);
    const ribs = [0.33, 0.66];
    for (const k of ribs) { const e = lerp(rear, tip, k); P.line(root[0], root[1], e[0], e[1], t.d); }
    for (const [a, b] of [[0, 0.33], [0.33, 0.66], [0.66, 1]]) {                                         // a bite out of the edge between each pair of bones
      const m = lerp(lerp(rear, tip, a), lerp(rear, tip, b), 0.5), toward = lerp(m, root, 0.12);
      P.clear(m[0], m[1]); P.clear((m[0] + toward[0]) / 2, (m[1] + toward[1]) / 2);
    }
    P.line(root[0], root[1], tip[0], tip[1], t.l, 2);
  }

  return { register, has, draw, util: { tones, shade, light, mix, membrane } };
})();

/* =========================================================================================================================
 * THE CREATURES (each draws its profile facing right)
 * ========================================================================================================================= */
(() => {
  const { tones, shade, light, mix, membrane } = PixelCreatures.util;
  const HOOF = '#2e2622';
  /* Legs with joints, for the four-legged animals. Walking, the legs move in diagonal pairs: the far front and near hind lift on frame 1,
   * the near front and far hind on frame 3. front: shoulder, elbow, knee, fetlock, hoof. hind: hip, stifle (forward), hock (back, high),
   * fetlock, hoof. w thickens the whole leg; a paw leg (plantigrade bears, big cats) is the same shape with a broad foot. */
  const lifted = (F, n) => (F.moving && F.i === n ? 1 : 0);
  const darker = t => ({ b: shade(t.b, 0.72), d: shade(t.d, 0.7) });
  function frontLeg(P, x, top, G, d, up, t, o = {}) {
    const w = o.w || 1, h = G - top, y = G - up * 2, fx = x + d * 2.5;
    P.limb([[x + 1, top], [x + d * 0.4, top + h * 0.42], [x + d * 1.2 + (o.paw ? 0 : 0.3), G - h * 0.3 + up], [fx, y - 1], [fx + 0.5, y]], [3.6 * w, 2.6 * w, 2 * w, 1.7 * w, 2 * w], t, o.foot === null ? null : { c: o.foot || HOOF, w: Math.max(2, Math.round((o.paw ? 3 : 2) * w)), h: 1, toe: o.paw ? 1 : 0 });
  }
  function hindLeg(P, x, top, G, d, up, t, o = {}) {
    const w = o.w || 1, h = G - top, y = G - up * 2, fx = x + d * 2.5;
    P.limb([[x, top], [x + 2.6 * w + d * 0.5, top + h * 0.4], [x - 1.4 * w + d * 1.5, G - h * 0.36 + up], [fx - 0.3, y - 1], [fx, y]], [5.4 * w, 3.2 * w, 2 * w, 1.7 * w, 2 * w], t, o.foot === null ? null : { c: o.foot || HOOF, w: Math.max(2, Math.round((o.paw ? 3 : 2) * w)), h: 1, toe: o.paw ? 1 : 0 });
  }
  /** All four legs around a body: far pair (in shade) first, then draw(), then the near pair. */
  function fourLegs(P, F, L, body) {
    const sw = F.swing;
    frontLeg(P, L.fx - (L.gap || 2), L.ftop, L.G, -sw, lifted(F, 1), darker(L.t), L.o); hindLeg(P, L.hx - (L.gap || 2), L.htop, L.G, sw, lifted(F, 3), darker(L.t), L.o);
    body();
    hindLeg(P, L.hx, L.htop, L.G, -sw, lifted(F, 1), L.t, L.o); frontLeg(P, L.fx, L.ftop, L.G, sw, lifted(F, 3), L.t, L.o);
  }

  /* ---- RABBIT: hops ---- */
  PixelCreatures.register({
    id: 'rabbit', W: 24, H: 22, ground: 20, anchor: 11, shadow: [8, 2.5],
    palette: s => ({ coat: tones(s.color || '#a98d6c'), ear: '#e8b3b3' }),
    paint(P, C, F) {
      const hop = F.moving ? [0, 3, 4, 2][F.i] : 0, ear = !F.moving && F.i === 1 ? 1 : 0, stretch = F.moving && F.i === 2;
      P.at(0, -hop, () => {
        P.rect(stretch ? 4 : 6, 19, 4, 1, C.coat.d);                                                       // the long hind foot
        P.shape([[10, 15, 6.5, 4], [6, 15, 4, 4]], C.coat);                                              // body and haunch
        P.shape([[4, 13, 1.6, 1.6]], tones('#f3efe6'), { texture: false });                              // the white tail
        P.rect(stretch ? 17 : 15, 17, 2, 3, C.coat.b);                                                    // front paw
        P.shape([[17, 11, 3.6, 3]], C.coat, { texture: false });                                          // head
        P.rect(13, 3 + ear, 2, 6, C.coat.d); P.rect(16, 2, 2, 7, C.coat.b); P.rect(16, 3, 1, 5, C.ear);  // ears
        P.eye(18, 10, F); P.px(21, 11, '#d98a8a');
      });
    },
  });

  /* ---- SHEEP: a woolly cloud on dark legs ---- */
  PixelCreatures.register({
    id: 'sheep', W: 34, H: 26, ground: 24, anchor: 16, shadow: [13, 4],
    palette: s => ({ wool: tones(s.color || '#efeadf'), face: tones('#3b3a3a') }),
    paint(P, C, F) {
      const sw = F.swing;
      frontLeg(P, 21, 16, 24, -sw, lifted(F, 1), { b: '#2c2b2b', d: '#1e1d1d' }, { w: 0.8 }); hindLeg(P, 10, 16, 24, sw, lifted(F, 3), { b: '#2c2b2b', d: '#1e1d1d' }, { w: 0.8 });
      const shorn = F.extra === 'shorn';
      P.at(0, F.bob, () => {
        if (shorn) {                                                                                       // shorn: a slim pink-grey body with a short fuzz
          const skin = tones('#d9c2b8');
          P.shape([[16, 13, 8.5, 4.5], [10, 13, 4, 4]], skin, { texture: false });
          for (let y = 10; y < 17; y += 2) for (let x = 9 + (y % 4 ? 1 : 0); x < 24; x += 3) P.px(x, y, '#efe6dc');   // stubble
          P.px(6, 11, '#efe6dc'); P.px(5, 10, '#efe6dc');                                                   // a little tuft left on its tail
        } else {
          P.shape([[16, 12, 10, 6], [9, 13, 5, 5], [23, 13, 5, 5], [16, 8, 7, 4]], C.wool, { texture: false });
          for (let y = 6; y < 18; y += 3) for (let x = 7 + (y % 2); x < 26; x += 4) { P.px(x, y, C.wool.d); P.px(x + 1, y - 1, C.wool.l); }   // curls
        }
      });
      hindLeg(P, 12, 16, 24, -sw, lifted(F, 1), C.face, { w: 0.8 }); frontLeg(P, 22, 16, 24, sw, lifted(F, 3), C.face, { w: 0.8 });
      P.at(0, F.bob + (!F.moving && F.i === 3 ? 2 : 0), () => {                                          // (it grazes now and then)
        P.shape([[28, 11, 3.6, 3.4]], C.face, { texture: false }); P.row(9, 24, 25, C.face.d);        // head, ear
        if (!shorn) P.shape([[27, 7, 2.4, 1.6]], C.wool, { texture: false });                            // woolly forehead
        P.px(29, 10, '#e8e8e8'); P.px(31, 12, '#555');
      });
    },
  });

  /* ---- GOAT: a lean, angular body, a straight back, horns sweeping back, a beard, a short upright tail ---- */
  PixelCreatures.register({
    id: 'goat', W: 34, H: 30, ground: 28, anchor: 16, shadow: [12, 3.5],
    palette: s => ({ coat: tones(s.color || '#e4dccb'), horn: tones('#8a7a63'), leg: tones(s.color || '#e4dccb'), outline: shade(s.color || '#e4dccb', 0.3) }),
    paint(P, C, F) {
      const G = 28, graze = !F.moving && F.i === 3 ? 3 : 0;
      fourLegs(P, F, { G, fx: 22, ftop: 17, hx: 10, htop: 15, t: C.leg }, () => P.at(0, F.moving ? F.bob : 0, () => {
        P.shape([[10, 15, 4.2, 3.8], [16, 14.5, 5, 3.4], [21, 15, 4, 4.2]], C.coat);                       // haunch, barrel, chest
        P.poly([[6, 12], [5, 9], [7, 9], [8, 12]], C.coat.b);                                                 // the short tail, held up
        P.poly([[20, 12], [24, 6 + graze], [27, 7 + graze], [24, 17]], C.coat.b); P.line(20, 12, 24, 6 + graze, C.coat.l);   // the neck
      }));
      P.at(0, (F.moving ? F.bob : 0) + graze, () => {
        P.shape([[26, 6, 2.6, 2.4]], C.coat, { texture: false });
        P.poly([[27, 4.5], [31, 6.5], [31, 8.5], [27, 8.5]], C.coat.b); P.px(31, 7, '#3a2a22');               // the long face, the nose
        P.poly([[25, 4], [21, 0], [20, 1], [24, 5]], C.horn.b); P.line(25, 4, 21, 0, C.horn.l);               // horns sweeping back
        P.poly([[24, 6], [21, 7], [21, 8], [24, 7]], C.coat.d);                                               // the ear, out to the side
        P.px(27, 5, F.hunting ? '#ff3a2a' : '#c9a227');                                                       // a goat's golden eye
        P.poly([[29, 9], [31, 9], [30, 12]], C.coat.l);                                                       // beard
      });
    },
  });

  /* ---- CANINES (and the cats): dog, fox, wolf, cat, panther. Drawn from the animal's anatomy: a deep chest and a tucked-up waist, elbows
   *  level with the bottom of the chest, hind legs that bend forward at the knee and back at a high hock, a neck rising from the
   *  shoulders, and a head with a skull, a stop and a muzzle. Each variant changes the proportions: h (height at the withers), len
   *  (body length), sn (muzzle), ears, tail, and the colours of the coat, the pale underside and the legs. ---- */
  const CANINE = {
    dog:  { k: 1.0,  body: '#b07f48', belly: '#e6cfa2', leg: '#b07f48', h: 15, len: 0.95, sn: 3, ear: 'floppy', tail: 'up',   tip: null,      nose: '#22160f', sock: null,      mask: '#e6cfa2', head: 1.15 },
    fox:  { k: 0.95, body: '#d06a26', belly: '#f6efe2', leg: '#3a2a22', h: 12, len: 1.05, sn: 4, ear: 'point',  tail: 'bush', tip: '#f6efe2', nose: '#1a1410', sock: null,      mask: '#f6efe2' },
    wolf: { k: 1.15, body: '#8a8d93', belly: '#d4d6da', leg: '#7a7d83', h: 16, len: 1.05, sn: 4, head: 1.1, ear: 'point',  tail: 'low',  tip: '#3c3e44', nose: '#141416', sock: null,      mask: '#d4d6da', saddle: '#5b5e64' },
    cat:  { k: 0.75, body: '#8f8f93', belly: '#e8e4dc', leg: '#8f8f93', h: 11, len: 0.92, sn: 1, ear: 'cat',    tail: 'curl', tip: null,      nose: '#d98a8a', sock: '#e8e4dc', mask: '#e8e4dc', stripes: '#6a6a70' },
    panther: { k: 1.2, body: '#2a2630', belly: '#34303b', leg: '#24212a', h: 12, len: 1.1, sn: 1, ear: 'cat',    tail: 'curl', tip: null,      nose: '#4a4450', sock: null,      mask: null, eye: '#f2d43a' },
  };
  PixelCreatures.register({
    id: 'canine', W: 44, H: 32, ground: 30, anchor: 21, shadow: [12, 3.5],
    palette: s => {
      const V = CANINE[s.variant] || CANINE.dog, body = s.color || V.body;
      return { V, k: V.k, body: tones(body), belly: V.belly, leg: tones(s.color && V.leg === V.body ? body : V.leg), outline: shade(body, 0.3) };
    },
    paint(P, C, F) {
      const V = C.V, G = 30, T = G - V.h, L = V.len, X = x => 21 + (x - 21) * L, sw = F.swing, cat = V.ear === 'cat';
      const wag = F.moving ? [0, 1, 0, -1][F.i] : [0, 1, 2, 1][F.i], low = F.hunting ? 2 : 0, look = !F.moving && F.i === 3 ? 1 : 0;
      const far = t => ({ b: shade(t.b, 0.72), d: shade(t.d, 0.7) }), paw = c => ({ c, w: cat ? 2 : 3, h: 1, toe: cat ? 1 : 0 });
      const lift = n => (F.moving && F.i === n ? 1 : 0);
      // a leg: front (shoulder, elbow, wrist, paw) or hind (hip, knee, hock, paw); d swings the foot, up lifts it while it steps forward
      const front = (x, d, up, t, sock) => {
        const fx = X(x) + d * 3, y = G - up * 2;
        P.limb([[X(x + 1), T + 5], [X(x) + d, T + 9], [fx - 0.5, y - 3 + up], [fx + 0.5, y]], [cat ? 3 : 3.4, 2.6, 2, 2], t, paw(sock || shade(t.d, 0.8)));
        if (sock) P.rect(Math.round(fx - 1), y - 2, 3, 2, sock);
      };
      const hind = (x, d, up, t, sock) => {
        const fx = X(x) + d * 3, y = G - up * 2;
        P.limb([[X(x), T + 3], [X(x + 4) + d, T + 9], [X(x - 1) + d * 2, y - 5 + up], [fx, y]], [6, 3.6, 2, 2], t, paw(sock || shade(t.d, 0.8)));
        if (sock) P.rect(Math.round(fx - 1), y - 2, 3, 2, sock);
      };
      // the far legs, behind the body (in shade)
      front(27, -sw, lift(1), far(C.leg)); hind(12, sw, lift(3), far(C.leg));
      P.at(0, F.moving ? F.bob : 0, () => {
        // the tail, from the croup
        const tx = X(9), ty = T + 2;
        if (V.tail === 'up') { P.line(tx, ty, tx - 3, ty - 3, C.body.b, 2); P.line(tx - 3, ty - 3, tx - 3 + wag, ty - 7, C.body.b, 2); P.px(tx - 3 + wag, ty - 7, C.body.l); }
        else if (V.tail === 'bush') { P.shape([[tx - 3, ty + 4, 2.4, 3.6], [tx - 5 + wag * 0.5, ty + 8, 2.2, 2.4]], C.body, { texture: false }); P.shape([[tx - 5 + wag * 0.5, ty + 10, 1.6, 1.4]], tones(V.tip), { texture: false }); }
        else if (V.tail === 'low') { P.shape([[tx - 2, ty + 4, 1.8, 3.4], [tx - 3, ty + 8 + (wag > 0 ? 1 : 0), 1.6, 2]], C.body, { texture: false }); P.px(tx - 3, ty + 10, V.tip); }
        else { P.line(tx, ty + 1, tx - 4, ty + 3, C.body.b, 2); P.line(tx - 4, ty + 3, tx - 6, ty - 1 - wag, C.body.b, 2); P.line(tx - 6, ty - 1 - wag, tx - 5, ty - 4 - wag, C.body.b, 2); }
        // the body: haunch, a tucked-up waist, a deep chest, the shoulder
        P.shape([[X(13), T + 3.5, 4.6 * L, 4.2], [X(18), T + 2.6, 4.5 * L, 2.4], [X(25), T + 4.2, 5.4 * L, 5], [X(28), T + 2.5, 3, 3.4]], C.body);
        if (V.saddle) P.shape([[X(18), T + 1.6, 6 * L, 1.4]], tones(V.saddle), { texture: false });                       // a wolf's dark saddle
        if (V.stripes) for (const sx of [14, 18, 22]) { P.px(X(sx), T + 1, V.stripes); P.px(X(sx), T + 2, V.stripes); P.px(X(sx) + 1, T + 3, V.stripes); }   // a tabby's stripes
        if (V.mask) P.shape([[X(29.5), T + 5.5, 1.6, 2.6]], tones(V.mask), { texture: false });                                   // a pale chest / bib
      });
      // the near legs
      hind(14, -sw, lift(1), C.leg, V.sock); front(28, sw, lift(3), C.leg, V.sock);
      // the neck and the head
      P.at(0, (F.moving ? F.bob : 0) + low, () => {
        const nx = X(29), hx = nx + 4 + look, hy = T - 4 - (cat ? -2 : 0);
        P.poly([[nx - 2, T + 1], [hx - 2, hy - 1], [hx + 1, hy + 1], [nx + 2, T + 6]], C.body.b);                             // the neck, rising forward
        P.line(nx - 2, T + 1, hx - 2, hy - 1, C.body.l);                                                                       // (lit along its crest)
        if (V.mask) P.poly([[nx + 1, T + 5], [hx, hy + 2], [hx + 1, hy + 3], [nx + 2, T + 6]], V.mask);                       // a pale throat
        const hs = V.head || 1; P.shape([[hx, hy, (cat ? 2.8 : 2.9) * hs, (cat ? 2.6 : 2.5) * hs]], C.body, { texture: false });                                    // the skull
        if (V.sn > 1) {                                                                                                       // the muzzle, below the stop
          P.poly([[hx + 2, hy - 1], [hx + 2 + V.sn, hy - 0.4], [hx + 2 + V.sn, hy + 1.8], [hx + 1, hy + 2.8]], C.body.b);
          P.row(Math.round(hy - 1), hx + 2, hx + 1 + V.sn, C.body.l);                                                          // (the bridge of the nose catches the light)
          if (V.mask) P.row(Math.round(hy + 2), hx, hx + V.sn, V.mask);
          P.row(Math.round(hy + 1), hx + 2, hx + 1 + V.sn, F.hunting ? '#f4efe6' : C.body.d);                                   // the mouth (teeth when it snarls)
          P.px(hx + 2 + V.sn, hy, V.nose); P.px(hx + 2 + V.sn, hy - 1, V.nose);
        } else {                                                                                                              // a cat's short face: a little nose, a pale chin
          if (V.mask) P.rect(hx + 1, hy + 1, 2, 2, V.mask);
          P.px(hx + 3, hy, V.nose);
          if (F.hunting) P.px(hx + 2, hy + 2, '#f4efe6');
        }
        if (V.ear === 'floppy') { P.poly([[hx - 2.5, hy - 2.5], [hx + 0.5, hy - 3], [hx, hy + 2.5], [hx - 1.5, hy + 3.5], [hx - 3, hy + 1]], shade(C.body.b, 0.6)); P.line(hx - 2, hy - 2, hx - 0.5, hy - 2.5, C.body.d); }
        else if (V.ear === 'cat') { P.poly([[hx - 2, hy - 2], [hx - 1.5, hy - 5], [hx + 1, hy - 2]], C.body.b); P.px(hx - 1, hy - 3, V.mask ? '#e8a8a8' : shade(C.body.b, 0.6)); }
        else { P.poly([[hx - 3, hy - 1], [hx - 2, hy - 6], [hx + 0.5, hy - 2]], C.body.b); P.line(hx - 2, hy - 2, hx - 2, hy - 4, V.tip && V.tail !== 'low' ? '#2a1a12' : shade(C.body.b, 0.6)); }
        P.eye(hx + 1, hy - 1, F, V.eye || '#1a110c');
        if (cat) { P.px(hx + 4, hy + 1, 'rgba(255,255,255,0.7)'); P.px(hx + 4, hy - 0, 'rgba(255,255,255,0.5)'); }            // whiskers
      });
    },
  });
  function sprite_is(C, v) { return C.V === CANINE[v]; }

  /* ---- DEER (and the elk): slender legs with high hocks, a deep chest over a light belly, a long neck carried up, a narrow head with big
   *  ears, a white scut; stags carry antlers ---- */
  PixelCreatures.register({
    id: 'deer', W: 40, H: 46, ground: 44, anchor: 18, shadow: [13, 3.5],
    palette: s => ({ coat: tones(s.color || '#a8794a'), belly: '#e6d2ad', antler: tones('#d9c9a6'), great: s.antlers === 'great', outline: shade(s.color || '#a8794a', 0.3) }),
    paint(P, C, F) {
      const G = 44, stag = C.great || F.extra === 'stag', graze = !F.moving && F.i === 3 ? 4 : 0;
      fourLegs(P, F, { G, fx: 26, ftop: 29, hx: 12, htop: 27, t: C.coat, o: { w: 0.9 } }, () => P.at(0, F.moving ? F.bob : 0, () => {
        P.shape([[12, 27, 5, 4.6], [19, 27, 6, 4.2], [26, 28, 4.8, 5.2]], C.coat, { belly: C.belly });   // haunch, barrel, chest
        P.shape([[7.5, 24.5, 1.4, 2]], tones('#f6f2ea'), { texture: false });                               // the white scut
        for (const [x, y] of [[14, 24], [18, 23], [11, 26], [21, 24], [16, 26]]) P.px(x, y, '#f0e4cc');      // dapples
        P.poly([[25, 24], [30, 12 + graze], [33, 13 + graze], [30, 31]], C.coat.b); P.line(25, 24, 30, 12 + graze, C.coat.l);   // the neck, carried up
        P.poly([[29, 28], [32, 15 + graze], [33, 16 + graze], [30, 30]], C.belly);                       // the pale throat
      }));
      P.at(0, (F.moving ? F.bob : 0) + graze, () => {
        P.shape([[32, 11.5, 2.8, 2.5]], C.coat, { texture: false });                                       // the skull
        P.poly([[33, 9.5], [38, 12], [38, 13.5], [33, 14]], C.coat.b); P.row(10, 34, 36, C.coat.l);       // the long, narrow muzzle
        P.px(38, 12, '#1e1612'); P.px(38, 13, '#1e1612'); P.px(35, 14, C.belly); P.px(36, 14, C.belly);    // nose, chin
        P.poly([[30, 10], [26, 6], [27, 5], [31, 9]], C.coat.d); P.px(28, 7, '#e8c9a8');                   // the big ear
        P.eye(33, 11, F);
        if (stag) {                                                                                       // antlers: a beam sweeping back and up, tines forward
          const a = C.antler.b, l = C.antler.l;
          P.line(31, 9, 29, 3, a); P.line(29, 3, 31, -1, a); P.line(30, 6, 33, 4, l); P.line(30, 2, 33, 0, l);
          if (C.great) { P.line(31, -1, 28, -3, a); P.line(29, 3, 25, 1, a); P.line(26, 2, 25, -2, l); P.line(31, -1, 34, -3, l); }
        }
      });
    },
  });

  /* ---- BOAR: heavy forequarters over short legs, a high bristled ridge, a long wedge of a head, tusks ---- */
  PixelCreatures.register({
    id: 'boar', W: 38, H: 28, ground: 26, anchor: 17, shadow: [13, 3.5],
    palette: s => ({ coat: tones(s.color || '#5e4232'), snout: light(s.color || '#5e4232', 0.3), outline: shade(s.color || '#5e4232', 0.3) }),
    paint(P, C, F) {
      const G = 26, legs = tones(shade(C.coat.b, 0.7)), root = !F.moving && F.i === 3 ? 1 : 0;
      fourLegs(P, F, { G, fx: 24, ftop: 18, hx: 10, htop: 16, t: legs, o: { w: 0.95 } }, () => P.at(0, F.moving ? F.bob : 0, () => {
        P.shape([[10, 15, 5, 4.6], [17, 14, 6, 5.4], [23, 13, 5.4, 6.4]], C.coat);                         // the body: low behind, massive at the shoulder
        for (let x = 9; x < 27; x += 2) P.poly([[x, 9 - (x > 18 ? 2 : 0)], [x + 1, 6 - (x > 18 ? 2 : 0) + (x % 4 ? 1 : 0)], [x + 2, 9 - (x > 18 ? 2 : 0)]], C.coat.d);   // the bristled ridge
        P.line(6, 12, 4, 14, C.coat.d); P.px(4, 15, C.coat.d);                                              // the thin tail
      }));
      P.at(0, (F.moving ? F.bob : 0) + root, () => {
        P.poly([[26, 9], [33, 14], [35, 17], [33, 19], [26, 19]], C.coat.b); P.line(26, 9, 33, 14, C.coat.l);   // the long wedge of the head
        P.rect(34, 15, 2, 3, C.snout); P.px(35, 16, '#2a1c14');                                             // the disc of the snout
        P.poly([[31, 18], [33, 15], [34, 16], [32, 19]], '#f3eee3');                                         // tusk
        P.poly([[26, 9], [24, 6], [27, 7]], C.coat.d);                                                       // ear
        P.eye(29, 13, F);
      });
    },
  });

  /* ---- BEAR (the cub, the bear, the Cave Bear): a shoulder hump, a long heavy body, thick legs on broad plantigrade paws, a low head
   *  with a long muzzle and small round ears ---- */
  PixelCreatures.register({
    id: 'bear', W: 50, H: 38, ground: 36, anchor: 23, shadow: [19, 4.5],
    palette: s => ({ coat: tones(s.color || '#5a3a22'), muzzle: tones(light(s.color || '#5a3a22', 0.35)), outline: shade(s.color || '#5a3a22', 0.3) }),
    paint(P, C, F) {
      const G = 36, paw = shade(C.coat.d, 0.55);
      fourLegs(P, F, { G, fx: 33, ftop: 23, hx: 13, htop: 21, gap: 3, t: C.coat, o: { w: 2.1, paw: true, foot: paw } }, () => P.at(0, F.moving ? F.bob : 0, () => {
        P.shape([[14, 21, 8, 7.4], [22, 22, 9, 7.6], [31, 19, 7.4, 8.6]], C.coat);                         // rump, belly, the hump of the shoulders
        P.shape([[6, 19, 2, 2]], C.coat, { texture: false });                                               // the stub of a tail
        for (const [x, y] of [[12, 16], [20, 17], [28, 13], [33, 14], [24, 16]]) P.px(x, y, C.coat.l);     // shaggy fur catching the light
      }));
      P.at(0, F.moving ? F.bob : 0, () => {
        P.shape([[40, 21, 5.2, 4.6]], C.coat, { texture: false });                                          // the head, carried low
        P.poly([[43, 19], [49, 21], [49, 24], [43, 25]], C.muzzle.b); P.row(19, 44, 47, C.muzzle.l);       // the long muzzle
        P.rect(48, 20, 2, 2, '#1c1410');                                                                    // nose
        P.shape([[37, 16, 1.8, 1.6]], tones(C.coat.d), { texture: false });                                  // the small round ear
        P.eye(42, 19, F);
        if (F.hunting) { P.row(24, 44, 48, '#3a1010'); P.px(45, 24, '#f2ead8'); P.px(47, 24, '#f2ead8'); } // a roar
      });
    },
  });

  /* ---- LION and MANTICORE (bat wings, a scorpion's tail) ---- */
  const lion = manticore => ({
    id: manticore ? 'manticore' : 'lion', W: 50, H: manticore ? 52 : 38, ground: manticore ? 50 : 36, anchor: 22, shadow: [18, 4.5],
    tick: 260,
    palette: s => { const col = s.color || '#c9a24a'; return { coat: tones(col), mane: tones(manticore ? '#5a2a1a' : shade(col, 0.62)), face: tones(manticore ? '#e0b48a' : col), wing: tones('#a3452a'), outline: shade(col, 0.28) }; },
    paint(P, C, F) {
      const G = manticore ? 50 : 36, sw = F.swing, far = { b: shade(C.coat.b, 0.72), d: shade(C.coat.d, 0.75) };
      if (manticore) {                                                                                   // bat wings behind the shoulders
        const up = [-4, -1, 2, -1][F.t];
        for (const [dx, t] of [[-4, tones(shade(C.wing.b, 0.75))], [0, C.wing]]) membrane(P, [24 + dx, G - 22], [6 + dx, G - 44 + up * 2], [12 + dx, G - 18], t);
      }
      frontLeg(P, 30, G - 14, G, -sw, lifted(F, 1), far, { w: 1.3, paw: true, foot: shade(C.coat.d, 0.6) }); hindLeg(P, 12, G - 15, G, sw, lifted(F, 3), far, { w: 1.3, paw: true, foot: shade(C.coat.d, 0.6) });
      P.at(0, F.bob, () => {
        if (manticore) {                                                                                 // the scorpion's tail, arching over the back
          const segs = [[9, G - 16], [5, G - 22], [4, G - 29], [6, G - 35], [11, G - 38], [16, G - 37]];
          segs.forEach(([x, y], i) => P.shape([[x, y, 2.6 - i * 0.2, 2.4 - i * 0.2]], tones(shade(C.coat.b, 0.85 - i * 0.03)), { texture: false }));
          P.line(17, G - 37, 20, G - 34, '#3a1f1a', 2);
        } else { P.line(9, G - 17, 4, G - 24, C.coat.b, 2); P.shape([[4, G - 26, 2, 2.4]], C.mane, { texture: false }); }   // tail with a dark tuft
        P.shape([[14, G - 17, 5.4, 5.2], [21, G - 17.5, 6, 4.2], [29, G - 17, 6, 6.2]], C.coat);                       // haunch, a lean waist, a deep chest
      });
      hindLeg(P, 15, G - 15, G, -sw, lifted(F, 1), C.coat, { w: 1.3, paw: true, foot: shade(C.coat.d, 0.6) }); frontLeg(P, 33, G - 14, G, sw, lifted(F, 3), C.coat, { w: 1.3, paw: true, foot: shade(C.coat.d, 0.6) });
      P.at(0, F.bob, () => {
        P.shape([[37, G - 22, 6.6, 7.6], [33, G - 15, 4.8, 5.6]], C.mane, { grain: 7 });                         // the mane: over the head and neck, down the chest
        for (const [x, y] of [[29, G - 26], [30, G - 13], [31, G - 10], [35, G - 9], [28, G - 20], [38, G - 28]]) P.poly([[x, y], [x - 3, y + 1], [x - 1, y + 2]], C.mane.d);   // shaggy locks at its edge
        P.shape([[40, G - 21, 3.4, 3.4]], C.face, { texture: false });                                    // the head
        P.poly([[41, G - 23], [47, G - 20], [47, G - 17], [41, G - 16]], C.face.b); P.row(G - 22, 42, 45, C.face.l);   // a broad muzzle
        P.rect(46, G - 20, 2, 2, '#3a2418'); P.row(G - 17, 43, 46, C.face.d);                               // nose, mouth
        P.shape([[38, G - 25, 1.4, 1.4]], C.face, { texture: false });                                      // the round ear in the mane
        P.eye(42, G - 22, F, '#3a2a12');
        if (F.hunting) { P.row(G - 17, 42, 46, '#3a1010'); P.px(43, G - 17, '#f4ecd6'); P.px(45, G - 17, '#f4ecd6'); }
      });
    },
  });
  PixelCreatures.register(lion(false));
  PixelCreatures.register(lion(true));
})();

(() => {
  const { tones, shade, light, mix, membrane } = PixelCreatures.util;

  /* ---- BAT: flutters above the ground ---- */
  PixelCreatures.register({
    id: 'bat', W: 36, H: 22, ground: 15, anchor: 18, shadow: [6, 2], tick: 70, ticks: 4,
    flying: F => 13 + (F.t % 2),
    palette: s => ({ body: tones(s.color || '#3a2f4a') }),
    paint(P, C, F) {
      const tipY = [1, 6, 11, 6][F.t], far = tones(shade(C.body.b, 0.75));
      membrane(P, [16, 9], [3, tipY], [14, 14], far);
      membrane(P, [20, 9], [33, tipY], [22, 14], C.body);
      P.shape([[18, 10, 3, 4]], C.body, { texture: false }); P.shape([[19, 6, 2.6, 2.4]], C.body, { texture: false });
      P.px(17, 3, C.body.b); P.px(17, 2, C.body.b); P.px(20, 3, C.body.b); P.px(20, 2, C.body.b);         // ears
      P.px(20, 6, F.hunting ? '#ff3030' : '#e84a4a'); P.px(21, 8, '#f0e6e6');                               // eye, a fang
    },
  });

  /* ---- BIRDS: chicken, duck, owl ---- */
  PixelCreatures.register({
    id: 'bird', W: 24, H: 26, ground: 24, anchor: 11, shadow: [6, 2],
    palette: s => ({ v: s.variant || 'chicken' }),
    paint(P, C, F) {
      const v = C.v, legC = '#e0a030', sw = F.swing;
      if (v === 'owl') {                                                                                   // upright, round-headed, big eyes, ear tufts
        const b = tones('#8a6f4d'), blink = !F.moving && F.i === 2;
        P.shape([[11, 16, 5, 6.5]], b); P.shape([[12, 17, 3, 4.5]], tones('#d9c7a3'), { texture: false });
        for (const [x, y] of [[11, 15], [13, 17], [11, 19]]) P.px(x, y, '#a88f6a');
        P.shape([[8, 16, 2, 5]], tones('#6e5639'), { texture: false });
        P.shape([[11, 8, 5, 4.5]], tones('#97795a'), { texture: false });
        P.px(7, 3, '#6e5639'); P.px(8, 4, '#6e5639'); P.px(15, 3, '#6e5639'); P.px(14, 4, '#6e5639');
        for (const x of [8, 12]) { P.rect(x, 7, 3, 3, '#f6e7b4'); if (blink) P.row(8, x, x + 2, '#6e5639'); else P.px(x + 1, 8, F.hunting ? '#ff3030' : '#2a1c14'); }
        P.px(11, 10, '#e0a030'); P.px(11, 11, '#c08020');
        P.rect(9, 23, 2, 1, legC); P.rect(12, 23, 2, 1, legC);
        return;
      }
      if (v === 'toucan') {                                                                                 // perched upright: black, a white bib and a huge orange bill
        const b = tones('#1e1e24'), hop = F.moving && F.i % 2 ? -1 : 0;
        P.line(10, 20 + hop, 10 + sw, 24, '#5a6ab0'); P.line(12, 20 + hop, 12 - sw, 24, '#5a6ab0');
        P.at(0, hop, () => {
          P.line(7, 18, 4, 23, b.d, 2);                                                                     // tail
          P.shape([[10, 15, 4.5, 6]], b); P.shape([[12, 13, 2.4, 2.6]], tones('#f6f0dc'), { texture: false });
          P.shape([[11, 8, 3.6, 3.4]], b, { texture: false });
          P.rect(14, 6, 6, 3, '#f28c1a'); P.rect(15, 8, 4, 1, '#e0402a'); P.px(20, 7, '#1a1a1a'); P.px(14, 6, '#4fb06a');   // the bill
          P.px(12, 7, F.hunting ? '#ff3030' : '#6ad0e0'); P.px(13, 7, '#1a1a1a');                             // eye
        });
        return;
      }
      const duck = v === 'duck', body = tones(duck ? '#8b6b3e' : '#f4f0e6'), wing = tones(duck ? '#6f5430' : '#e2dac7');
      const peck = !F.moving && F.i === 3, hop = F.moving && F.i % 2 ? -1 : 0;
      P.line(10, 20 + hop, 10 + sw, 24, legC); P.line(13, 20 + hop, 13 - sw, 24, legC); P.px(11 + sw, 24, legC); P.px(14 - sw, 24, legC);
      P.at(0, hop, () => {
        if (duck) P.rect(3, 15, 3, 2, wing.b);
        else { P.line(6, 15, 3, 9, '#e8e1cf', 2); P.line(5, 15, 4, 8, body.l); P.px(3, 8, body.d); }        // a chicken's tail feathers
        P.shape([[11, 16, 6.5, 4.5]], body); P.shape([[10, 16, 3.5, 2.2]], wing, { texture: false });
        const [hx, hy] = peck ? [17, 15] : [16, 10];
        if (duck) { P.shape([[hx, hy, 2.8, 2.6]], tones('#2f6b4b'), { texture: false }); P.row(hy + 3, hx - 2, hx + 1, '#ffffff'); P.rect(hx + 3, hy, 3, 2, '#f2c230'); }
        else {
          P.shape([[hx, hy, 2.6, 2.6]], body, { texture: false });
          P.px(hx - 1, hy - 3, '#d93a2f'); P.px(hx, hy - 4, '#d93a2f'); P.px(hx + 1, hy - 3, '#d93a2f'); P.px(hx, hy - 3, '#d93a2f');   // comb
          P.px(hx + 2, hy + 3, '#d93a2f'); P.px(hx + 2, hy + 2, '#d93a2f');                                       // wattle
          P.rect(hx + 3, hy, 2, 1, '#f0a830');
        }
        P.px(hx + 1, hy - 1, F.hunting ? '#ff3030' : '#241a14');
      });
    },
  });

  /* ---- SPIDER (and the Broodmother) ---- */
  PixelCreatures.register({
    id: 'spider', W: 50, H: 30, ground: 28, anchor: 23, shadow: [19, 5],
    palette: s => ({ body: tones(s.color || '#2b2233'), leg: '#1d1624', mark: mix(s.color || '#2b2233', '#b090e0', 0.45) }),
    paint(P, C, F) {
      const legs = (near) => {
        for (let i = 0; i < 4; i++) {
          if ((i % 2 === 0) !== near) continue;
          const w = F.moving ? ((i + F.i) % 2 ? 2 : -2) : (!F.moving && F.i === 1 && i === 0 ? -1 : 0), col = near ? C.leg : shade(C.leg, 1.6);
          P.line(25, 14, 31 + i * 4, 4 + i + w, col, 2); P.line(31 + i * 4, 4 + i + w, 34 + i * 4 + w, 28, col, near ? 2 : 1);      // forward legs
          P.line(21, 14, 15 - i * 4, 5 + i - w, col, 2); P.line(15 - i * 4, 5 + i - w, 11 - i * 4 - w, 28, col, near ? 2 : 1);      // backward legs
        }
      };
      legs(false);
      P.shape([[16, 14, 9, 7]], C.body, { texture: false });
      for (const [x, y] of [[14, 11], [15, 12], [16, 13], [15, 14], [14, 15], [17, 12], [17, 14]]) P.px(x, y, C.mark);   // a marking on the abdomen
      P.shape([[28, 15, 5, 4]], tones(shade(C.body.b, 1.2)), { texture: false });
      legs(true);
      const eye = F.hunting ? '#ff3030' : '#c24a4a';
      for (const [x, y] of [[30, 13], [31, 13], [32, 14], [30, 14]]) P.px(x, y, eye);
      P.px(32, 18, '#e8e0d0'); P.px(31, 19, '#e8e0d0'); if (F.hunting) { P.px(33, 19, '#e8e0d0'); P.px(32, 20, '#e8e0d0'); }   // fangs
    },
  });

  /* ---- CENTIPEDE (and the Queen): a wriggling row of plates ---- */
  PixelCreatures.register({
    id: 'centipede', W: 70, H: 26, ground: 24, anchor: 32, shadow: [28, 4], tick: F => (F.moving ? 90 : 240), ticks: 8,
    palette: s => ({ body: tones(s.color || '#8a3a2a') }),
    paint(P, C, F) {
      const N = 11, seg = i => [6 + i * 5, 15 - Math.round(Math.sin(F.t * Math.PI / 4 + i * 0.6) * 2) - (i === N - 1 ? 2 : 0)];
      for (let i = 0; i < N; i++) { const [x, y] = seg(i), w = ((i + F.t) % 2 ? 1 : -1); P.line(x, y + 2, x + w, 24, '#3a2420'); P.line(x, y - 2, x - w, y - 7, '#3a2420'); }
      for (let i = 0; i < N; i++) { const [x, y] = seg(i), last = i === N - 1; P.shape([[x, y, last ? 4.4 : 3.4, last ? 4 : 3.4]], i % 2 ? tones(shade(C.body.b, 0.82)) : C.body, { texture: false }); }
      const [hx, hy] = seg(N - 1), eye = F.hunting ? '#ff3030' : '#ffd24a';
      P.px(hx + 2, hy - 1, eye); P.px(hx + 2, hy + 1, eye);
      P.line(hx + 4, hy - 1, hx + 8, hy - 2, '#2a1a16'); P.line(hx + 8, hy - 2, hx + 9, hy + 1, '#2a1a16');                           // mandibles
      P.line(hx + 4, hy + 2, hx + 8, hy + 3, '#2a1a16'); P.line(hx + 8, hy + 3, hx + 9, hy + 1, '#2a1a16');
      P.line(hx + 2, hy - 4, hx + 8, hy - 9, '#3a2420'); P.line(hx + 3, hy - 3, hx + 10, hy - 6, '#3a2420');                          // antennae
    },
  });

  /* ---- DRAGON (whelp, young, dragon, elder, the bosses): one drawing, the data's colour and scale ----
   * A deep, scaled body with pale belly plates; an S-curved neck; a horned head with a brow ridge, a slit-pupilled eye and a jaw that opens
   * on its teeth; spikes from the neck to the tail; a curling tail with a spade; crouched legs with pale claws; great bat wings on arm and
   * finger bones. The wings beat when it moves or hunts and stir now and then at rest; smoke curls from its nose, fire when it hunts. */
  const bez = (p0, p1, p2, p3, n) => Array.from({ length: n + 1 }, (_, i) => { const t = i / n, u = 1 - t; return [u * u * u * p0[0] + 3 * u * u * t * p1[0] + 3 * u * t * t * p2[0] + t * t * t * p3[0], u * u * u * p0[1] + 3 * u * u * t * p1[1] + 3 * u * t * t * p2[1] + t * t * t * p3[1]]; });
  const DG = 62;                                                                                     // the ground row
  // the wing for each beat: elbow, wrist, and three finger tips, relative to the shoulder
  const DRAGON_WING = [
    { E: [3, -11], W: [-3, -22], T: [[5, -34], [-11, -31], [-23, -21]] },
    { E: [4, -8], W: [-1, -16], T: [[8, -27], [-8, -28], [-23, -16]] },
    { E: [5, -4], W: [1, -8], T: [[13, -14], [-4, -18], [-22, -8]] },
    { E: [5, 0], W: [3, 3], T: [[14, 9], [0, 11], [-17, 6]] },
  ];
  function dragonWing(P, C, root, f, far) {
    const S = DRAGON_WING[f], at = d => [root[0] + d[0], root[1] + d[1]], E = at(S.E), Wr = at(S.W), T = S.T.map(at), back = [root[0] - 13, root[1] + 3];
    const mem = far ? C.memFar : C.mem, bone = far ? shade(C.bone, 0.8) : C.bone, mid = (a, b) => { const m = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2]; return [m[0] + (Wr[0] - m[0]) * 0.22, m[1] + (Wr[1] - m[1]) * 0.22]; };
    P.poly([root, E, Wr, T[0], mid(T[0], T[1]), T[1], mid(T[1], T[2]), T[2], mid(T[2], back), back], mem.b);   // the membrane, scalloped between the fingers
    P.poly([Wr, T[1], mid(T[1], T[2]), T[2], back, root], mem.d);                                     // the far half a shade darker
    for (const t of T) P.line(Wr[0], Wr[1], t[0], t[1], bone);                                         // finger bones
    P.line(root[0], root[1], E[0], E[1], far ? C.body.d : C.body.b, 3); P.line(E[0], E[1], Wr[0], Wr[1], far ? C.body.d : C.body.b, 2);   // the arm
    P.px(Wr[0] + 1, Wr[1] - 1, C.claw); P.px(Wr[0] + 2, Wr[1] - 2, C.claw);                          // the wing's thumb claw
  }
  /** A tapering tube along points (neck, tail): lit along its top, a pale underside. */
  function tube(P, pts, w0, w1, C, belly) {
    P.shape(pts.map(([x, y], i) => { const r = (w0 + (w1 - w0) * i / (pts.length - 1)) / 2; return [x, y, r, r]; }), C.body, { texture: false, belly: belly ? C.belly.b : undefined });
  }
  function spikes(P, C, pts, every, h) {
    pts.forEach(([x, y], i) => { if (i % every || i === 0) return; const k = Math.max(1, Math.round(h * (1 - i / pts.length * 0.5))); for (let j = 0; j < k; j++) P.px(x - j * 0.4, y - j, j === k - 1 ? C.spikeTip : C.spike); P.px(x + 1, y, C.spike); });
  }
  function claws(P, C, x, y) { P.px(x + 1, y, C.claw); P.px(x + 3, y, C.claw); P.px(x + 4, y - 1, C.claw); }
  /** A leg: thigh (or shoulder) -> knee -> hock -> foot with claws, moved by the stride. */
  function dragonLeg(P, C, hip, hind, sw, lift, far) {
    const col = far ? C.far : C.body, s = sw * 3, knee = hind ? [hip[0] + 3 + s * 0.3, hip[1] + 6] : [hip[0] + 1 + s * 0.3, hip[1] + 6], hock = hind ? [hip[0] - 2 + s * 0.6, DG - 4 - lift] : [hip[0] + 1 + s * 0.7, DG - 2 - lift], foot = [hock[0] + (hind ? 2 : 1) + s * 0.3, DG - lift];
    P.line(hip[0], hip[1], knee[0], knee[1], col.b, hind ? 6 : 5); P.line(knee[0], knee[1], hock[0], hock[1], col.b, 4); P.line(hock[0], hock[1], foot[0], foot[1], col.d, 3);
    P.rect(foot[0] - 1, foot[1], 5, 1, col.d); claws(P, C, foot[0] - 1, foot[1]);
  }
  PixelCreatures.register({
    id: 'dragon', W: 84, H: 66, ground: DG, anchor: 36, shadow: [24, 5], tick: F => (F.hunting ? 120 : F.moving ? 170 : 330), ticks: 4,
    palette: s => {
      const col = s.color || '#4f9a5a';
      return { body: tones(col), far: tones(shade(col, 0.72)), belly: tones(mix(col, '#f3e2b0', 0.55)), mem: tones(mix(light(col, 0.12), '#d9a070', 0.18)), memFar: tones(shade(mix(col, '#d9a070', 0.15), 0.62)),
        bone: shade(col, 0.5), spike: shade(col, 0.55), spikeTip: mix(col, '#f0e0c0', 0.6), horn: tones('#e8dcc0'), claw: '#f0e6d0', eye: '#ffd24a' };
    },
    paint(P, C, F) {
      const sw = F.swing, wf = F.hunting || F.moving ? F.t : [1, 1, 1, 2][F.t], b = F.bob, root = [38, DG - 28];
      P.at(0, b, () => dragonWing(P, C, [root[0] - 4, root[1] - 2], wf, true));                       // far wing
      dragonLeg(P, C, [25, DG - 17], true, -sw, F.moving && F.i === 3 ? 2 : 0, true);                  // far legs
      dragonLeg(P, C, [45, DG - 16], false, sw, F.moving && F.i === 1 ? 2 : 0, true);
      const tail = bez([20, DG - 20], [7, DG - 17], [10, DG - 3], [1 + (F.moving ? 0 : [0, 1, 0, -1][F.i]), DG - 9], 22);
      const neck = bez([49, DG - 23], [58, DG - 27], [53, DG - 39], [61, DG - 44], 14);
      P.at(0, b, () => {
        tube(P, tail, 9, 2, C, true);                                                                     // the tail
        const [tx, ty] = tail[tail.length - 1]; P.poly([[tx, ty - 3], [tx - 3, ty], [tx, ty + 3], [tx + 2, ty]], C.spike);   // its spade
        P.shape([[35, DG - 21, 14, 8.5], [24, DG - 20, 8, 7.5], [46, DG - 22, 7, 8.5]], C.body, { texture: false, belly: C.belly.b });
        for (let y = DG - 26, r = 0; y < DG - 16; y += 3, r++) for (let x = 19 + (r % 2) * 3; x < 52; x += 6) { P.px(x, y, C.body.d); P.px(x + 1, y + 1, C.body.d); P.px(x + 2, y, C.body.d); P.px(x + 1, y - 1, C.body.l); }   // overlapping scales
        for (let x = 22; x < 50; x++) { P.px(x, DG - 14, C.belly.b); P.px(x, DG - 13, x % 3 ? C.belly.b : C.belly.d); P.px(x, DG - 12, C.belly.d); }   // belly plates
        tube(P, neck, 9, 6, C, true);
        neck.forEach(([x, y], i) => { if (i > 1 && i % 2 === 0) { P.px(x + 3, y + 1, C.belly.b); P.px(x + 3, y + 2, C.belly.d); } });   // throat plates
        spikes(P, C, [...tail].reverse().slice(0, 18), 3, 2);
        spikes(P, C, bez([22, DG - 28], [30, DG - 31], [42, DG - 31], [48, DG - 29], 10), 2, 3);
        spikes(P, C, neck.map(([x, y]) => [x - 3, y - 3]), 2, 3);
      });
      P.at(0, b, () => P.shape([[26, DG - 16, 6.5, 6]], C.body, { texture: false }));                // the haunch over the near hind leg
      dragonLeg(P, C, [27, DG - 14], true, sw, F.moving && F.i === 1 ? 2 : 0, false);                   // near legs
      dragonLeg(P, C, [47, DG - 14], false, -sw, F.moving && F.i === 3 ? 2 : 0, false);
      P.at(0, b, () => {
        const open = F.hunting ? 2 : 0, hx = 63, hy = DG - 46;
        P.shape([[hx + 5, hy + 4 + open, 5, 1.6]], C.belly, { texture: false });                       // the lower jaw
        if (open) { P.row(hy + 4, hx + 3, hx + 10, '#5a1010'); P.row(hy + 5, hx + 4, hx + 9, '#ff7a20'); for (let x = hx + 4; x <= hx + 10; x += 2) { P.px(x, hy + 3, '#ffffff'); P.px(x + 1, hy + 6, '#ffffff'); } }   // jaws open on the fire
        P.shape([[hx, hy, 5.5, 4.5], [hx + 6, hy + 1.5, 5, 2.6]], C.body, { texture: false });         // skull and snout
        P.row(hy - 3, hx - 2, hx + 3, C.body.d); P.row(hy - 4, hx - 1, hx + 2, C.body.d);                // brow ridge
        P.px(hx + 1, hy - 1, C.eye); P.px(hx + 2, hy - 1, F.hunting ? '#ff3a1a' : C.eye); P.px(hx + 2, hy - 2, '#1a1010');   // slit-pupilled eye
        P.px(hx + 10, hy, '#1a1010'); P.row(hy + 3, hx + 3, hx + 9, C.body.d);                           // nostril, mouth line
        if (!open) for (const x of [hx + 5, hx + 8]) P.px(x, hy + 3, '#ffffff');                       // fangs peeking out
        P.line(hx - 2, hy - 4, hx - 7, hy - 8, C.horn.b, 2); P.line(hx - 7, hy - 8, hx - 10, hy - 7, C.horn.d);   // horns sweeping back
        P.line(hx, hy - 4, hx - 4, hy - 9, C.horn.l); P.px(hx - 5, hy - 10, C.horn.l);
        P.line(hx - 4, hy + 3, hx - 7, hy + 5, C.spike);                                                // a spike at the jaw
        dragonWing(P, C, root, wf, false);                                                               // near wing
      });
    },
    live(ctx, C, F, anim, dot) {
      const f = Math.floor(anim.now / 70), mouth = [74, DG - 41 + F.bob];
      if (F.hunting && (anim.now % 1100) < 520) {                                                      // a long gout of fire
        for (let k = 0; k < 22; k++) { const half = Math.floor(k / 4.5) + (k > 4 && (k + f) % 3 === 0 ? 1 : 0); for (let j = -half; j <= half; j++) {
          if (Math.abs(j) === half && half > 0 && (k * 5 + j + f) % 3 === 0) continue;               // ragged edges, a solid core
          const heat = 1 - k / 26 - Math.abs(j) / (half + 1) * 0.45;
          dot(mouth[0] + k, mouth[1] + j + Math.round(Math.sin(k / 3 + f) * 0.6), heat > 0.72 ? '#fff6c0' : heat > 0.52 ? '#ffc400' : heat > 0.32 ? '#ff7a00' : '#e53935', k > 18 ? 0.7 : 0.95);
        } }
      } else if (!F.hunting) for (let i = 0; i < 3; i++) {                                             // smoke curling from the nose
        const t = ((anim.now / 1600) + i / 3) % 1;
        dot(mouth[0] - 1 + Math.sin(t * 6 + i) * 1.5 + t * 2, mouth[1] - 4 - t * 12, t < 0.5 ? '#9a9a9a' : '#c8c8c8', 0.55 * (1 - t));
      }
    },
  });

  /* ---- BEASTMAN: a horned, shaggy brute on two legs, with a club ---- */
  PixelCreatures.register({
    id: 'beastman', W: 38, H: 50, ground: 46, anchor: 16, shadow: [8, 3], tick: 160, ticks: 4,
    palette: s => ({ fur: tones(s.color || '#6b4a2a'), bone: '#e8dcc0', wood: '#7a5a34' }),
    paint(P, C, F) {
      const G = 46, sw = F.swing, dark = tones(shade(C.fur.b, 0.7));
      P.leg(13, G - 15, G, -sw * 2, F.moving && F.i === 3 ? 2 : 0, 3, dark, '#241812');
      P.at(0, F.bob, () => { P.line(11, G - 27, 7, G - 18, dark.b, 3); });                            // the back arm
      P.leg(17, G - 15, G, sw * 2, F.moving && F.i === 1 ? 2 : 0, 3, C.fur, '#241812');
      P.at(0, F.bob, () => {
        P.shape([[16, G - 22, 6.5, 8]], C.fur, { grain: 6 }); P.shape([[17, G - 24, 3.5, 4]], tones(light(C.fur.b, 0.2)), { texture: false });
        P.rect(10, G - 16, 13, 3, '#5a3a22'); for (let x = 10; x < 23; x += 2) P.px(x, G - 13, '#4a2e1a');   // loincloth
        P.shape([[17, G - 35, 5, 5], [21, G - 34, 2.6, 2]], C.fur, { texture: false });                    // head and snout
        P.px(23, G - 35, '#1a100c'); P.eye(19, G - 37, F, '#e8c24a');
        P.line(14, G - 39, 11, G - 43, C.bone, 2); P.line(11, G - 43, 12, G - 46, C.bone); P.line(19, G - 40, 21, G - 44, C.bone, 2); P.line(21, G - 44, 20, G - 47, C.bone);   // horns
        const hand = [23, G - 21], ends = F.hunting ? [[24, G - 44], [32, G - 38], [34, G - 26], [30, G - 40]] : [[27, G - 38]];   // the club: carried, or swung when it attacks
        const end = F.hunting ? ends[F.t] : ends[0];
        P.line(21, G - 28, hand[0], hand[1], C.fur.b, 3);
        P.line(hand[0], hand[1], end[0], end[1], C.wood, 2);
        P.shape([[end[0], end[1], 3, 3.5]], tones('#6a4a28'), { texture: false });
        P.px(end[0] - 1, end[1] - 1, '#8a6a40');
      });
    },
  });
})();

/* ---- THE JUNGLE: monkey, lemur, snake ---- */
(() => {
  const { tones, shade, light } = PixelCreatures.util;

  /* ---- MONKEY: knuckle-walks, a long curling tail, a pale face ---- */
  PixelCreatures.register({
    id: 'monkey', W: 32, H: 28, ground: 26, anchor: 15, shadow: [9, 3],
    palette: s => ({ fur: tones(s.color || '#7a5233'), face: tones('#e2c49a') }),
    paint(P, C, F) {
      const sw = F.swing, far = { b: shade(C.fur.b, 0.75), d: shade(C.fur.d, 0.75) }, curl = [0, 1, 0, -1][F.i];
      for (const [x, d] of [[10, -sw], [20, sw]]) P.leg(x, 17, 26, d * 2, 0, 2, far);
      P.at(0, F.bob, () => {
        P.line(8, 14, 3, 10, C.fur.b, 2); P.line(3, 10, 3 + curl, 4, C.fur.b, 2); P.line(3 + curl, 4, 6 + curl, 3, C.fur.b, 2);   // the tail
        P.shape([[15, 14, 7, 4.5], [20, 13, 3.6, 4]], C.fur);
      });
      for (const [x, d] of [[8, sw], [22, -sw]]) P.leg(x, 17, 26, d * 2, 0, 2, C.fur, shade(C.fur.d, 0.6));
      P.at(0, F.bob + (!F.moving && F.i === 3 ? -1 : 0), () => {
        P.shape([[24, 9, 4.2, 4]], C.fur, { texture: false });
        P.shape([[26, 10, 2.6, 2.6]], C.face, { texture: false }); P.px(28, 11, '#3a2418');                   // face, nose
        P.px(20, 8, C.face.d); P.px(20, 9, C.face.d);                                                        // ear
        P.eye(26, 9, F);
      });
    },
  });

  /* ---- LEMUR: grey, a black-and-white ringed tail held up in a curve, a masked face with orange eyes ---- */
  PixelCreatures.register({
    id: 'lemur', W: 30, H: 30, ground: 28, anchor: 14, shadow: [8, 2.5],
    palette: s => ({ fur: tones(s.color || '#9a9a9e'), face: '#f2f0ea', mask: '#2a2a30' }),
    paint(P, C, F) {
      const sw = F.swing, sway = [0, 1, 0, -1][F.i];
      for (const [x, d] of [[10, -sw], [18, sw]]) P.leg(x, 21, 28, d * 2, 0, 2, { b: shade(C.fur.b, 0.75), d: shade(C.fur.d, 0.75) });
      P.at(0, F.bob, () => {
        const tail = [[7, 18], [4, 14], [3, 9], [4 + sway, 5], [7 + sway, 2], [10 + sway, 1]];
        tail.forEach(([x, y], i) => { if (i) P.line(tail[i - 1][0], tail[i - 1][1], x, y, i % 2 ? '#1e1e22' : '#f2f0ea', 2); });   // the ringed tail
        P.shape([[13, 18, 6, 3.8]], C.fur);
      });
      for (const [x, d] of [[8, sw], [17, -sw]]) P.leg(x, 21, 28, d * 2, 0, 2, C.fur, shade(C.fur.d, 0.6));
      P.at(0, F.bob, () => {
        P.shape([[21, 14, 3.4, 3], [24, 15, 2, 1.6]], tones(C.face), { texture: false });                    // the pale, foxy face
        P.px(19, 11, C.mask); P.px(20, 10, C.mask);                                                          // ear
        P.px(22, 13, C.mask); P.px(23, 14, C.mask); P.px(26, 15, C.mask);                                    // the mask, the nose
        if (F.hunting) P.px(22, 14, '#ff3030'); else P.px(22, 14, '#f2a33a');                                // orange eye
      });
    },
  });

  /* ---- SNAKE: a long S that slithers (the curve travels down its body), a flicking tongue ---- */
  PixelCreatures.register({
    id: 'snake', W: 40, H: 14, ground: 12, anchor: 18, shadow: [14, 2], tick: F => (F.moving ? 110 : 280), ticks: 8,
    palette: s => ({ body: tones(s.color || '#4f8a2a'), belly: light(s.color || '#4f8a2a', 0.35), mark: shade(s.color || '#4f8a2a', 0.55) }),
    paint(P, C, F) {
      const N = 14, wave = F.moving || F.hunting ? 1 : 0.4, seg = i => [3 + i * 2.3, 9 - Math.round(Math.sin(F.t * Math.PI / 4 + i * 0.75) * 2 * wave) - (i === N - 1 && F.hunting ? 3 : 0)];
      for (let i = 0; i < N; i++) {
        const [x, y] = seg(i), r = 0.8 + 0.9 * Math.min(1, i / 5);                                           // thin at the tail, full from the middle on
        P.shape([[x, y, r, r]], C.body, { texture: false, belly: C.belly });
        if (i % 3 === 1) P.px(x, y - 1, C.mark);                                                            // the pattern on its back
      }
      const [hx, hy] = seg(N - 1);
      P.shape([[hx + 2, hy, 2.2, 1.8]], C.body, { texture: false });
      P.eye(hx + 2, hy - 1, F, '#f2d43a');
      if (F.t % 4 < 2 || F.hunting) { P.px(hx + 5, hy + 1, '#d93a2f'); P.px(hx + 6, hy + 1, '#d93a2f'); P.px(hx + 7, hy, '#d93a2f'); P.px(hx + 7, hy + 2, '#d93a2f'); }   // the tongue
    },
  });

  /* ---- SLIME: a glossy jelly blob that squashes and stretches as it oozes, with a shine, two eyes and a few bubbles inside ---- */
  PixelCreatures.register({
    id: 'slime', W: 30, H: 22, ground: 19, anchor: 15, shadow: [10, 2.2], tick: F => (F.moving ? 150 : 340), ticks: 4,
    palette: s => { const c = s.color || '#5fbf6a'; return { body: tones(c), deep: shade(c, 0.5), shine: light(c, 0.65), outline: shade(c, 0.32), crown: s.variant === 'king' }; },      // variant 'king': the Slime King wears a crown
    paint(P, C, F) {
      const phase = [0, 1, 0, -1][F.t], squash = F.moving || F.hunting ? phase * 1.6 : phase * 0.7;                  // wider and flatter, then taller and narrower
      const rx = 10 + squash, ry = 8 - squash * 0.9, cx = 15, base = 19;
      P.shape([[cx, base - ry + 1, rx, ry], [cx, base - 2, rx + 1.4, 2.4]], C.body, { texture: false, belly: C.deep, lit: 2 });   // the body, and a spreading puddle edge
      P.rect(cx - 6, base - ry * 1.5 + 1, 4, 1, C.shine); P.rect(cx - 7, base - ry * 1.5 + 2, 2, 2, C.shine); P.px(cx - 4, base - ry * 1.5 + 4, C.shine);   // the glossy shine
      P.px(cx + 5, base - 6, C.deep); P.px(cx + 6, base - 5, C.body[3]); P.px(cx - 2, base - 3, C.deep); P.px(cx + 3, base - 4, C.body[3]);        // bubbles inside
      P.eye(cx - 3, base - ry * 0.9 + 1, F, '#1a2a1c', true); P.eye(cx + 3, base - ry * 0.9 + 1, F, '#1a2a1c', true);
      if (F.hunting) P.row(base - ry * 0.9 + 4, cx - 2, cx + 2, '#1a2a1c');                                         // a snarl
      if (C.crown) { const ty = Math.round(base - ry * 2 + 2); P.rect(cx - 3, ty - 2, 7, 2, '#f2c94c'); for (const dx of [-3, 0, 3]) P.px(cx + dx, ty - 3, '#f2c94c'); P.px(cx, ty - 1, '#d93a2f'); }   // a little gold crown
    },
  });
})();
