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
      /** A shader over a box of art space, at full resolution: fn(x, y, sx, sy) gets the art position of each real pixel (and its canvas
       *  position, for dithering) and returns a colour, or nothing to leave it. For smooth, glossy things (slimes). */
      field(x0, y0, x1, y1, fn) {
        for (let sy = Math.floor((y0 + oy) * m); sy < Math.ceil((y1 + oy) * m); sy++) for (let sx = Math.floor((x0 + ox) * m); sx < Math.ceil((x1 + ox) * m); sx++) {
          const c = fn((sx + 0.5) / m - ox, (sy + 0.5) / m - oy, sx, sy); if (c) dot(sx, sy, c);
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
    const F = { i, moving, swing: moving ? SWING[i] : 0, bob: moving ? BOB[i] : (i === 2 ? -1 : 0), hunting: !!anim.hunting, t: 0, v: variant || '', extra: anim.extra || '', now: anim.now, seed: anim.seed || 0, st: anim.st || null };
    if (kind.tick) F.t = Math.floor(anim.now / (typeof kind.tick === 'function' ? kind.tick(F) : kind.tick)) % (kind.ticks || 4);
    return F;
  }

  /**
   * Registers a creature: { id, W, H, ground (the row the feet stand on), anchor (the column over the footprint), shadow [rx, ry] in art pixels,
   * tick (ms per time-frame, optional), ticks, palette(sprite, variant) -> colours, paint(P, C, F, ctx), and under(P, C, F) (optional: fine parts,
   * thin legs and feelers, painted BEHIND the outlined picture with no outline of their own, so a one-pixel leg stays one pixel) }.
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
      if (k.under) { c2.globalCompositeOperation = 'destination-over'; k.under(painter(c2, m), C, F); c2.globalCompositeOperation = 'source-over'; }   // (fine parts behind it, with no outline)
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

  /* ---- RABBIT: a big haunch, the back rising to the shoulders, a short neck, long ears laid back, a big dark eye, a white scut. It hops:
   *  crouched, pushing off (stretched out), in the air, landing on its fore paws. Standing, it pricks its ears and nibbles. ---- */
  PixelCreatures.register({
    id: 'rabbit', W: 28, H: 22, ground: 20, anchor: 12, shadow: [8, 2.5],
    palette: s => { const c = s.color || '#a98d6c'; return { coat: tones(c), belly: light(c, 0.5), ear: '#d99a96', outline: shade(c, 0.32) }; },
    paint(P, C, F) {
      const G = 20, i = F.moving ? F.i : -1, hop = [0, 2, 4, 1][i] || 0, st = [0, 3, 2, 0][i] || 0, tilt = [0, -1, 0, 1][i] || 0;
      const perk = !F.moving && F.i === 1 ? 2 : 0, nib = !F.moving && F.i === 3 ? 1 : 0, fx = 16 + st, hx = 19 + st;
      const far = { b: shade(C.coat.b, 0.72), d: shade(C.coat.d, 0.72), l: shade(C.coat.l, 0.8) };
      const foot = (dx, t) => {                                                                          // the long hind foot: flat under the haunch, or kicked out behind
        if (!st) { P.poly([[6 + dx, 16], [13 + dx, 18], [13 + dx, G], [5 + dx, G]], t.d); P.row(18, 8 + dx, 12 + dx, t.b); }
        else P.limb([[9 + dx, 15], [6 + dx, 18], [5 + dx - st * 1.6, G - 0.5]], [3.4, 2.2, 1.8], t, { c: t.d, w: 3, h: 1, toe: 0 });
      };
      const front = (dx, t) => {
        const end = i === 2 ? [fx + 4, G - 1] : i === 1 ? [fx - 1, G + 1] : [fx + 1.5, G + (i === 3 ? 1 : 0)];
        P.limb([[fx + dx, 15 + tilt], [fx + dx + (end[0] - fx) * 0.5, 17.5], [end[0] + dx, end[1]]], [2.6, 2, 1.8], t, { c: t.d, w: 2, h: 1, toe: 1 });
      };
      P.at(0, -hop, () => {
        foot(1, far); front(1.5, far);
        P.poly([[hx - 1, 8 + tilt], [hx - 4 + perk, 0 + tilt], [hx - 2 + perk, -0.5 + tilt], [hx + 1, 7 + tilt]], far.b);   // the far ear
        P.shape([[8, 14, 5.6, 5], [12.5 + st * 0.5, 13.2, 5.2, 4], [fx, 14.5, 3.4, 3.4]], C.coat);                         // haunch, back, chest
        P.rect(9 + st * 0.5, 18, 6, 1, C.belly);                                                                              // (the pale belly)
        P.shape([[2.5 - st * 0.3, 12.5, 1.8, 1.8]], tones('#f3efe6'), { texture: false });                                   // the white scut
        foot(0, C.coat); front(0, C.coat);
        P.at(0, tilt + nib, () => {
          P.shape([[hx - 2, 12, 2.4, 3]], C.coat, { texture: false });                                                       // the neck
          P.shape([[hx, 10, 3.2, 2.8], [hx + 2.4, 11, 2, 2]], C.coat, { texture: false });                                   // the head and muzzle
          P.rect(hx + 1, 12, 3, 1, C.belly);                                                                                   // (pale cheek and chin)
          P.poly([[hx - 2, 8], [hx - 6.5 + perk * 1.5, 1 - perk * 0.5], [hx - 4.5 + perk * 1.5, 0 - perk * 0.5], [hx, 7]], C.coat.b);   // the near ear, laid back
          P.line(hx - 2, 6, hx - 5 + perk * 1.2, 2, C.ear); P.line(hx - 6 + perk * 1.5, 1, hx - 4 + perk * 1.5, 0, C.coat.l);
          P.eye(hx, 9, F, '#1a110c', true);
          P.px(hx + 4, 10, '#c97f7f'); P.px(hx + 3, 12, C.coat.d);                                                           // the nose, the mouth
        });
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
  /* ---- PIG (the barnyard: animalBarns.js): a round pink barrel of a body on short legs, a flat snout disc, a floppy ear and a curly tail ---- */
  PixelCreatures.register({
    id: 'pig', W: 34, H: 24, ground: 22, anchor: 16, shadow: [11, 3],
    palette: s => { const c = s.color || '#f2aab4'; return { coat: tones(c), snout: light(c, 0.18), nose: shade(c, 0.5), outline: shade(c, 0.4) }; },
    paint(P, C, F) {
      const G = 22, legs = tones(shade(C.coat.b, 0.86));
      fourLegs(P, F, { G, fx: 22, ftop: 16, hx: 10, htop: 15, t: legs, o: { w: 0.85 } }, () => P.at(0, F.moving ? F.bob : 0, () => {
        P.shape([[11, 13, 6, 5.4], [17, 12.5, 6.5, 6], [22, 13.2, 5, 5.2]], C.coat);                     // the round body
        P.px(5, 11, C.coat.d); P.px(4, 10, C.coat.d); P.px(4, 9, C.coat.d); P.px(5, 8, C.coat.d); P.px(6, 9, C.coat.d);   // the curly tail
        P.row(17, 12, 20, C.coat.l);
      }));
      P.at(0, F.moving ? F.bob : 0, () => {
        P.shape([[26, 12, 4.4, 4.2]], C.coat, { texture: false });                                          // the head
        P.rect(29, 10.5, 3, 4, C.snout); P.px(31, 11.5, C.nose); P.px(31, 13, C.nose);                      // the snout disc and its nostrils
        P.poly([[24, 9], [27, 5], [28.5, 9.5]], C.coat.d);                                                   // the ear, flopping forward
        P.eye(27, 11, F);
        if (!F.moving && F.i === 2) P.px(29, 15, C.nose);                                                    // a snuffle
      });
    },
  });

  /* ---- BUTTERFLY, seen from above: a slim dark body with feelers between two pairs of big bright wings, spotted and edged in dark.
   *  In the air the wings beat fast (they fold up to a sliver and open again) and it bobs up and down unevenly as it flits; when it stops it
   *  glides down to land, and there its wings open and close slowly. ---- */
  const bflyLift = F => {                                                                              // how high it flies: art pixels above the ground
    const s = F.seed * 40, n = F.now / 1000;
    const want = F.moving ? 11 + 3.2 * Math.sin(n * 2.3 + s) + 1.6 * Math.sin(n * 5.1 + s * 1.7) + 0.8 * Math.sin(n * 11 + s) : 0;
    const st = F.st; if (!st) return want;
    const dt = Math.min(0.1, Math.max(0, (F.now - (st.bflyT || F.now)) / 1000)); st.bflyT = F.now;
    st.bflyLift = st.bflyLift === undefined ? want : st.bflyLift + (want - st.bflyLift) * Math.min(1, dt * (F.moving ? 6 : 2.2));   // (lifts off quickly, glides down to land)
    return Math.max(0, st.bflyLift);
  };
  PixelCreatures.register({
    id: 'butterfly', W: 22, H: 20, ground: 18, anchor: 11, shadow: [3, 1.2], tick: F => F.moving ? 55 : 520, ticks: 4,
    flying: bflyLift,
    palette: s => { const c = s.color || '#f29a2e'; return { wing: tones(c), edge: '#2a1c14', spot: '#fff8e8', body: '#2a2220', outline: '#2a1c14' }; },
    paint(P, C, F) {
      const open = F.moving ? [1, 0.6, 0.18, 0.6][F.t] : [1, 0.85, 0.65, 0.85][F.t];                     // how far the wings are spread this frame (1 wide open)
      const cx = 11, half = (pts, c) => { P.poly(pts.map(([x, y]) => [cx + x * open, y]), c); P.poly(pts.map(([x, y]) => [cx - x * open, y]), c); };
      half([[0.5, 9], [9, 3], [10.5, 5], [9.5, 9.5], [1, 11]], C.wing.b);                                // the forewings
      half([[0.5, 11], [7.5, 11], [8, 15], [5, 17], [1, 14]], C.wing.d);                                 // the hind wings
      half([[9, 3], [10.5, 5], [9.5, 9.5], [8.6, 8.8], [9.4, 5]], C.edge);                               // dark wing tips
      if (open > 0.5) for (const [x, y] of [[9.4, 5], [9, 7.2], [5, 7], [5.5, 14.5]]) { P.px(Math.round(cx + x * open), y, C.spot); P.px(Math.round(cx - x * open) - 1, y, C.spot); }   // white spots
      P.rect(cx - 0.5, 7, 1.4, 9, C.body);                                                               // the body
      P.line(cx, 7, cx - 2, 4, C.body); P.line(cx + 1, 7, cx + 3, 4, C.body);                            // the feelers
    },
  });
  /* ---- LIZARD: low on splayed legs, a long tail tapering behind, a wedge of a head, a speckled back; the legs scurry in pairs.
   *  Its `variant`s: gecko (big eyes, dotted), chameleon (a curled tail and a crest), newt (smooth, a spotted belly), axolotl (frilly gills, a smile)
   *  and gator (a long snout and a ridged back; drawn bigger with the sprite's scale) ---- */
  PixelCreatures.register({
    id: 'lizard', W: 34, H: 16, ground: 14, anchor: 15, shadow: [9, 1.6],
    palette: s => { const c = s.color || '#5aa84a'; return { v: s.variant || '', body: tones(c), belly: light(c, 0.4), mark: shade(c, 0.55), outline: shade(c, 0.35) }; },
    paint(P, C, F) {
      const G = 14, sw = F.moving ? F.swing : 0, legs = shade(C.body.b, 0.75), v = C.v, b = F.moving ? F.bob : 0;
      for (const [x, d] of [[13, sw], [21, -sw]]) { P.line(x, 11, x - 2 + d * 2, G, legs); P.px(x - 3 + d * 2, G, legs); }   // the far legs
      if (v === 'chameleon') { P.line(13, 11, 9, 11, C.body.d); P.px(8, 10, C.body.d); P.px(7, 9, C.body.d); P.px(7, 8, C.body.d); P.px(8, 7, C.body.d); P.px(9, 8, C.body.d); }   // the tail, curled up
      else P.poly([[v === 'gator' ? 0 : 1, 11 + b], [8, 10.2], [13, 9.6], [13, 12.4], [8, 12]], C.body.d);   // the tail
      P.shape([[17, 11, 5.5, v === 'chameleon' ? 3.2 : 2.4]], C.body, { texture: false, belly: C.belly });   // the body
      if (v === 'gator') {
        P.poly([[21, 9.4], [26, 9.6], [33, 10.6], [33, 12.4], [21, 12.6]], C.body.b); P.line(22, 9.4, 26, 9.6, C.body.l);   // the long snout
        P.line(26, 11.6, 33, 11.6, C.mark); P.px(28, 11, '#fff8e8'); P.px(31, 11, '#fff8e8');                // the smile and two little teeth
        for (const x of [6, 9, 12, 15, 18]) P.px(x, x < 13 ? 9 : 8.4, C.mark);                              // the ridges
      } else {
        P.poly([[21, 9.2], [26, 9.4], [29, 11], [26, 12.6], [21, 12.6]], C.body.b); P.line(22, 9.2, 26, 9.4, C.body.l);   // the head
        if (v === 'chameleon') { P.poly([[20, 9], [23, 6.5], [25, 9]], C.body.d); for (const x of [13, 16, 19]) P.px(x, 7.6, C.mark); }   // the crest
        else if (v === 'gecko') { for (const [x, y] of [[11, 10], [14, 9.4], [17, 9.4], [20, 9.6], [15, 11], [18, 11]]) P.px(x, y, C.mark); }
        else if (v === 'newt') { for (const x of [14, 17, 20]) P.px(x, 12.8, '#2a1c14'); }
        else if (v === 'anole') { P.shape([[22, 13.4, 1.8, 1.3]], tones('#ff6a8a'), { texture: false }); P.line(13, 10, 20, 9.6, C.body.l); }   // the pink throat fan, a light stripe
        else if (v === 'skink') { P.poly([[1, 11.4], [8, 10.6], [8, 11.8], [1, 12]], '#3a6ad8'); P.line(12, 10, 21, 9.6, '#e8d08a'); P.line(12, 11.4, 21, 11.2, shade('#e8d08a', 0.8)); }   // the blue tail, gold stripes
        else if (v === 'crested') { for (const x of [13, 15, 17, 19, 21, 23]) P.px(x, x > 20 ? 8.4 : 8.8, '#f2c94c'); P.px(25, 9, '#f2c94c'); P.px(26, 9.2, '#f2c94c'); }   // the eyelash crests
        else if (v === 'axolotl') {
          for (const [x, y] of [[21, 7], [22, 6], [23, 7], [21, 13.5], [22, 14.5]]) P.px(x, y, '#e8576a');   // the frilly gills
          P.line(21, 8, 23, 7, '#e8576a'); P.px(27, 11.8, shade(C.body.b, 0.6));
        } else for (const x of [12, 15, 18, 21]) P.px(x, 9.5, C.mark);
      }
      P.eye(v === 'gator' ? 25 : 25, 10.5, F);
      if (v === 'gecko' || v === 'crested') P.px(24, 10, '#141414');
      for (const [x, d] of [[15, -sw], [23, sw]]) { P.line(x, 12, x + 1 + d * 2, G, C.body.d); P.px(x + 2 + d * 2, G, C.body.d); }   // the near legs
    },
  });

  /* ---- FROG: a squat body with big back legs folded beside it, a wide mouth and two eyes on top; it hops when it moves ---- */
  PixelCreatures.register({
    id: 'frog', W: 22, H: 18, ground: 16, anchor: 11, shadow: [6, 1.6],
    palette: s => { const c = s.color || '#5ab04a'; return { body: tones(c), belly: light(c, 0.45), mark: shade(c, 0.6), outline: shade(c, 0.35) }; },
    paint(P, C, F) {
      const hop = F.moving ? [0, -2, -3, -1][F.i % 4] : 0;
      P.at(0, hop, () => {
        P.shape([[9, 13, 3, 2.2]], C.body, { texture: false });                                            // the folded back leg
        P.shape([[12, 11.5, 5, 3.6]], C.body, { texture: false, belly: C.belly });                         // the body
        P.shape([[16, 9.5, 3.4, 2.8]], C.body, { texture: false });                                       // the head
        P.px(15, 7, C.body.l); P.px(18, 7, C.body.l); P.eye(15, 7.5, F); P.eye(18, 7.5, F);                // the eyes on top
        P.line(16, 11, 19, 10.6, C.mark);                                                                   // the mouth
        P.line(15, 14, 17, 15, C.body.d); P.px(18, 15, C.body.d); P.line(7, 14.5, 9, 15, C.body.d);        // the feet
        for (const [x, y] of [[10, 10], [12, 9.4], [9, 12]]) P.px(x, y, C.mark);
      });
    },
  });

  /* ---- TURTLE: a high domed shell with a ring pattern, a little head and stubby legs poking out ---- */
  PixelCreatures.register({
    id: 'turtle', W: 26, H: 16, ground: 14, anchor: 13, shadow: [8, 1.8],
    palette: s => { const c = s.color || '#5f8a3a'; return { shell: tones(c), rim: shade(c, 0.7), skin: tones('#9ab86a'), mark: light(c, 0.3), outline: shade(c, 0.35) }; },
    paint(P, C, F) {
      const sw = F.moving ? F.swing : 0, b = F.moving && F.i % 2 ? -0.5 : 0;
      for (const [x, d] of [[8, sw], [16, -sw]]) P.rect(x + d, 12, 2, 2, C.skin.d);                       // the legs
      P.at(0, b, () => {
        P.shape([[21, 10.5, 2.4, 2]], C.skin, { texture: false }); P.eye(22, 10, F);                        // the head
        P.shape([[12.5, 9.5, 7, 4.4]], C.shell, { texture: false });                                        // the shell
        P.row(12, 5.5, 19.5, C.rim);                                                                          // its rim
        for (const [x, y] of [[10, 8], [13, 7], [16, 8], [12, 10], [15, 10]]) { P.px(x, y, C.mark); P.px(x + 1, y, C.shell.d); }   // the plates
      });
      P.px(5, 12, C.skin.d);                                                                                // the tail
      for (const [x, d] of [[10, -sw], [18, sw]]) P.rect(x + d, 12.5, 2, 1.5, C.skin.b);
    },
  });
})();

(() => {
  const { tones, shade, light, mix, membrane } = PixelCreatures.util;
  const lifted = (F, n) => (F.moving && F.i === n ? 1 : 0), darker = t => ({ b: shade(t.b, 0.72), d: shade(t.d, 0.7), l: shade(t.l || t.b, 0.78) });

  /* ---- BAT: flutters above the ground ---- */
  PixelCreatures.register({
    id: 'bat', W: 36, H: 22, ground: 15, anchor: 18, shadow: [6, 2], tick: 70, ticks: 4,
    flying: F => 13 + (F.t % 2),
    palette: s => ({ body: tones(s.color || '#3a2f4a'), outline: shade(s.color || '#3a2f4a', 0.4) }),
    paint(P, C, F) {
      const tipY = [1, 6, 11, 6][F.t], far = tones(shade(C.body.b, 0.75));
      membrane(P, [16, 9], [3, tipY], [14, 14], far);
      membrane(P, [20, 9], [33, tipY], [22, 14], C.body);
      P.shape([[18, 10, 3, 4]], C.body, { texture: false }); P.shape([[19, 6, 2.6, 2.4]], C.body, { texture: false });
      P.px(17, 3, C.body.b); P.px(17, 2, C.body.b); P.px(20, 3, C.body.b); P.px(20, 2, C.body.b);         // ears
      P.px(20, 6, F.hunting ? '#ff3030' : '#e84a4a'); P.px(21, 8, '#f0e6e6');                               // eye, a fang
    },
  });

  /* ---- BIRDS: chicken, duck (a mallard), owl, toucan. Real birds: a body carried at an angle, a breast, folded wings with their
   *  feather tips, a tail, a neck that bobs as they walk, scaly legs with toes. ---- */
  PixelCreatures.register({
    id: 'bird', W: 26, H: 26, ground: 24, anchor: 12, shadow: [6, 2],
    palette: s => { const v = s.variant || 'chicken'; return { v, col: s.color, outline: v === 'toucan' ? '#0c0c10' : v === 'owl' ? '#3a2a1a' : v === 'duck' ? '#2a241c' : '#6a5a48' }; },
    paint(P, C, F) {
      const v = C.v, G = 24, walk = F.moving, up = n => (walk && F.i === n ? 2 : 0), peck = !F.moving && F.i === 3, bob = walk && F.i % 2 ? -1 : 0;
      const leg = (x, top, d, u, c) => {                                                                 // a scaly shank and three toes (one behind)
        P.line(x, top, x + d, G - u, c); P.line(x + 1, top, x + 1 + d, G - u, shade(c, 0.78));
        P.row(G - u, x + d - 1, x + d + 3, c); P.px(x + d - 2, G - u, shade(c, 0.78));
      };
      if (v === 'owl') {                                                                                 // upright, facing you: a facial disc, big eyes, ear tufts
        const b = tones(C.col || '#8a6a48'), chest = tones('#cdb38a'), face = tones('#e0cba6'), rim = '#5a412a', blink = !F.moving && F.i === 2, hop = walk && F.i % 2 ? -1 : 0;
        P.at(0, hop, () => {
          P.poly([[10, 21], [14, 21], [13, 24], [11, 24]], b.d);                                       // the tail
          P.shape([[12, 16.5, 5.8, 6.2]], b);
          P.shape([[12, 17.5, 3.6, 4.6]], chest, { texture: false });
          for (const [x, y] of [[11, 15], [13, 16], [12, 18], [10, 19], [14, 19], [12, 21]]) { P.px(x, y, '#8a6a48'); P.px(x, y + 1, '#a8885e'); }   // streaks
          for (const s of [-1, 1]) {                                                                       // the folded wings, barred
            P.shape([[12 + s * 5, 17, 2.2, 5.4]], tones(shade(b.b, 0.85)), { texture: false });
            for (let y = 14; y < 22; y += 2) P.px(12 + s * 5, y, '#d6be98');
          }
          P.shape([[12, 9, 5.4, 4.6]], b);                                                                // the head
          P.poly([[7.5, 7], [6.5, 2], [9.5, 5.5]], b.d); P.poly([[16.5, 7], [17.5, 2], [14.5, 5.5]], b.d);  // ear tufts
          P.shape([[9.6, 9.5, 2.6, 2.6], [14.4, 9.5, 2.6, 2.6]], face, { texture: false });                 // the facial disc
          P.line(7, 8, 7, 11, rim); P.line(17, 8, 17, 11, rim); P.row(6, 9, 15, rim);
          for (const x of [9, 14]) {
            if (blink) P.row(9, x - 1, x + 1, b.d);
            else { P.rect(x - 1, 8, 3, 3, F.hunting ? '#ff3a2a' : '#f2a02a'); P.rect(x, 9, 1, 1, '#120c08'); P.px(x - 1, 8, '#fff2c0'); }
          }
          P.px(12, 10, '#d8b040'); P.px(12, 11, '#9a7420');                                               // the hooked beak
          for (const x of [9, 13]) { P.row(G, x, x + 2, '#c8a038'); P.px(x, G, '#2a1a10'); P.px(x + 2, G, '#2a1a10'); }   // talons
        });
        return;
      }
      if (v === 'toucan') {                                                                              // black, a yellow bib, a red vent, and that bill
        const b = tones('#1e1e26'), hop = walk && F.i % 2 ? -1 : 0;
        leg(9, 19, F.swing, up(1), '#5a6ab0'); leg(12, 19, -F.swing, up(3), '#6a7ac0');
        P.at(0, hop, () => {
          P.poly([[7, 18], [3, 25], [5.5, 25], [10, 19]], b.d);                                       // the long tail
          P.shape([[10, 14, 4.4, 5.4], [9, 18, 3.6, 3.2]], b);
          P.shape([[13, 12, 2.4, 3]], tones('#f4dc6a'), { texture: false });                            // the bib
          P.row(21, 8, 10, '#d03030');                                                                    // red under the tail
          P.line(7, 12, 11, 17, b.l);                                                                     // (the folded wing's edge)
          P.shape([[12.5, 8, 3.2, 3]], b, { texture: false });
          P.poly([[15, 5.5], [19, 5], [22.5, 6.2], [24, 8.2], [22, 9.5], [15, 10]], '#f28c1a');         // the bill: a curved upper mandible...
          P.line(15, 5.5, 22, 6, '#ffc060'); P.line(16, 8.5, 23, 8.5, '#2a1a10');                         // (its ridge, the gape)
          P.px(23, 8, '#d03020'); P.px(22, 9, '#d03020'); P.line(15, 6, 15, 10, '#1a1a1a');             // the red tip, the black base
          P.rect(13, 7, 2, 2, '#5ad0d0'); P.px(14, 7, F.hunting ? '#ff3030' : '#141418');                 // the blue eye skin
        });
        return;
      }
      if (v === 'duck') {                                                                                // a mallard drake: green head, white collar, chestnut breast, grey body
        const c = C.col, grey = tones(c || '#b6b0a2'), chest = tones(c ? shade(c, 0.86) : '#704030'), head = tones(c ? shade(c, 0.93) : '#24704a'), back = tones(c ? shade(c, 0.78) : '#6a5844');   // (a coloured duck, morphs.js: all one colour)
        leg(10, 20, F.swing, up(1), '#e88a28'); leg(13, 20, -F.swing, up(3), '#f09a38');
        P.at(0, bob, () => {
          P.shape([[11, 17, 7.6, 3.8], [5.5, 16, 3, 2.8]], grey);
          P.shape([[5, 15.5, 2, 2]], tones('#1e1e22'), { texture: false }); P.px(5, 13, '#1e1e22'); P.px(6, 12, '#1e1e22');   // the black rump, the curl
          P.row(16, 2, 3, '#f0ede6');                                                                     // (white tail)
          P.shape([[16.5, 16.5, 3.2, 3.4]], chest, { texture: false });
          P.shape([[10.5, 14.6, 5.6, 1.8]], back, { texture: false });                                     // the folded wing along the back
          P.row(15, 7, 9, '#3a5ad0'); P.row(16, 7, 9, '#f0ede6');                                         // (the blue speculum)
          P.at(peck ? 3 : 0, peck ? 6 : 0, () => {
            P.shape([[18, 13, 1.8, 2.6]], head, { texture: false }); P.row(15, 17, 19, '#f0ede6');       // the neck, the white collar
            P.shape([[18.5, 10, 2.8, 2.5]], head);
            P.poly([[20.5, 9.8], [24, 10.4], [24, 12], [20.5, 11.8]], '#e8c030'); P.px(24, 11, '#3a3a30'); // the flat bill, its nail
            P.px(19, 9, F.hunting ? '#ff3030' : '#141210');
          });
        });
        return;
      }
      const body = tones(C.col || '#f2ede2'), wing = tones(shade(C.col || '#f2ede2', 0.9)), red = '#d8342a';   // a hen
      leg(10, 19, F.swing, up(1), '#e6b030'); leg(13, 19, -F.swing, up(3), '#f0c040');
      P.at(0, bob, () => {
        P.poly([[7, 14], [3, 8], [3, 4], [5, 3], [7, 6], [9, 8], [11, 11]], body.b); P.line(4, 5, 7, 12, body.d); P.line(6, 4, 9, 9, body.d); P.line(4, 4, 4, 8, body.l);   // the tail, a fan of feathers held up
        P.shape([[11, 15, 6.2, 5], [15.5, 13.5, 3.6, 4.2], [7, 13, 3, 3]], body);                        // rump, body, the full breast
        P.shape([[10, 15, 4.6, 2.8]], wing, { texture: false });                                          // the folded wing...
        P.line(8, 13, 14, 14, wing.l); P.row(17, 6, 9, wing.d); P.px(6, 16, wing.d);                     // (coverts, the primaries' tips)
        P.at(peck ? 3 : 0, peck ? 7 : 0, () => {
          P.shape([[15.5, 10.5, 2.8, 3.4]], body, { texture: false });                                    // the neck hackles
          P.shape([[17, 7.5, 2.6, 2.4]], body, { texture: false });
          P.rect(15, 5, 4, 1, red); P.px(15, 4, red); P.px(16.5, 3, red); P.px(16.5, 4, red); P.px(18, 4, red);   // the comb
          P.rect(18, 9, 1, 2, red); P.px(19, 10, shade(red, 0.8));                                         // the wattle
          P.poly([[18.6, 6.6], [21.4, 7.5], [18.6, 8.6]], '#e8a530'); P.px(19, 8, '#b07820');              // the beak
          P.px(17, 7, F.hunting ? '#ff3030' : '#2a1a10'); P.px(16, 8, '#f0e2c8');                         // eye, earlobe
        });
      });
    },
  });

  /* ---- SPIDER (and the Broodmother): a hairy wolf-spider / tarantula. A big raised abdomen with a chevron pattern and spinnerets, a narrow
   *  waist, a cephalothorax with a lighter carapace and a cluster of eyes, fangs (chelicerae) and pedipalps at the front, and eight jointed legs:
   *  each rises from the body to a knee high above it, then comes down to the ground, banded at the joints. It walks with the alternating
   *  tetrapod gait (four legs step while the other four hold), and rears its front legs when it hunts. The far legs are fine lines behind it. ---- */
  const SPIDER_KNEE = [[11, 5], [19, 2], [33, 2], [41, 5]], SPIDER_FOOT = [[1, 30], [11, 30], [42, 30], [51, 30]];
  function spiderLeg(P, C, F, i, near) {
    const group = (i + (near ? 0 : 1)) % 2, up = F.moving && F.i === (group ? 1 : 3) ? 2 : 0, sw = (F.moving ? F.swing : 0) * (group ? 2 : -2);
    const dx = near ? 0 : 3, dy = near ? 0 : -1, hunt = F.hunting && i === 3;
    const base = [25 + i * 1.6 + dx, 17 + dy], knee = hunt ? [37 + dx, 1] : [SPIDER_KNEE[i][0] + dx + sw * 0.3, SPIDER_KNEE[i][1] + dy - up], foot = hunt ? [45 + dx, 6] : [SPIDER_FOOT[i][0] + dx + sw, SPIDER_FOOT[i][1] - up - (near ? 0 : 1)];
    const mid = [knee[0] + (foot[0] - knee[0]) * 0.55 + (i < 2 ? -1 : 1), knee[1] + (foot[1] - knee[1]) * 0.55];
    if (near) {
      P.limb([base, knee, mid, foot], [2, 1.6, 1.2, 0.8], C.leg, null);
      for (const j of [knee, mid]) P.px(j[0], j[1], C.band);                                             // (pale bands at the joints)
    } else {
      const c = shade(C.leg.b, 0.8);
      P.line(base[0], base[1], knee[0], knee[1], c); P.line(knee[0], knee[1], mid[0], mid[1], c); P.line(mid[0], mid[1], foot[0], foot[1], c);
      P.px(knee[0], knee[1], shade(C.band, 0.7));
    }
  }
  PixelCreatures.register({
    id: 'spider', W: 54, H: 32, ground: 30, anchor: 24, shadow: [19, 5],
    palette: s => { const c = s.color || '#4a3a30'; return { body: tones(c), leg: tones(shade(c, 0.85)), band: light(c, 0.3), mark: mix(c, '#e8d8b8', 0.45), carapace: tones(light(c, 0.12)), outline: shade(c, 0.4) }; },
    paint(P, C, F) {
      const rear = F.hunting ? 1 : 0;
      P.shape([[13, 17, 8.5, 6.5], [8, 18, 4, 4]], C.body, { grain: 5 });                                       // the abdomen
      for (let k = 0; k < 4; k++) { const x = 18 - k * 3; P.px(x, 13, C.mark); P.px(x - 1, 14, C.mark); P.px(x + 1, 14, C.mark); }   // a chevron pattern down its back
      P.px(4, 20, C.body.d); P.px(3, 21, C.body.d);                                                                // the spinnerets
      P.shape([[22, 18, 2, 2]], C.body, { texture: false });                                                       // the waist
      P.shape([[28, 17 - rear, 5.6, 4]], C.carapace, { grain: 6 });                                                // the cephalothorax
      P.line(25, 15 - rear, 31, 14 - rear, C.carapace.l);                                                          // (a pale stripe on the carapace)
      const eye = F.hunting ? '#ff3030' : '#1a1010', glint = F.hunting ? '#ffb0a0' : '#e8e0d8';
      P.rect(31, 14 - rear, 2, 2, eye); P.px(31, 14 - rear, glint); P.px(33, 16 - rear, eye); P.px(30, 13 - rear, eye); P.px(32, 13 - rear, eye);   // the eye cluster
      P.limb([[32, 19 - rear], [36, 21 - rear], [37, 25 - rear]], [1.6, 1.3, 1], C.leg, null);                    // a pedipalp
      P.shape([[34, 19 - rear, 1.6, 2.2]], tones(shade(C.body.b, 0.7)), { texture: false });                      // the chelicerae...
      P.px(34, 22 - rear, '#e8e0d0'); P.px(35, 22 - rear, '#e8e0d0'); if (F.hunting) { P.px(35, 23 - rear, '#e8e0d0'); P.px(33, 23 - rear, '#e8e0d0'); }   // ...and the fangs
      for (let i = 0; i < 4; i++) spiderLeg(P, C, F, i, true);
    },
    under(P, C, F) { for (let i = 0; i < 4; i++) spiderLeg(P, C, F, i, false); },
  });

  /* ---- CENTIPEDE (and the Queen): a long, flat body of armoured plates (each lit along its front ridge, dark at its back edge), a pair of
   *  thin pale legs on every plate stepping in a wave down the body, long trailing hind legs, a flat head with long jointed antennae and the
   *  curved venom claws (forcipules) under it. The legs and antennae are fine lines behind the body. ---- */
  const CENTI_N = 14;
  const centiSeg = (F, i) => [10 + i * 3.9, 16 - Math.sin(F.t * Math.PI / 4 + i * 0.55) * 1.2 * (F.moving || F.hunting ? 1 : 0.25) - (i === CENTI_N - 1 && F.hunting ? 2 : 0)];
  const centiStep = (F, i) => Math.sin(F.t * Math.PI / 4 * (F.moving ? 2 : 0.5) - i * 0.9);
  PixelCreatures.register({
    id: 'centipede', W: 72, H: 26, ground: 24, anchor: 33, shadow: [28, 4], tick: F => (F.moving ? 90 : 240), ticks: 8,
    palette: s => { const c = s.color || '#8a3a2a'; return { body: tones(c), plate: tones(shade(c, 0.86)), leg: mix(c, '#f0c060', 0.6), claw: '#2a1410', outline: shade(c, 0.3) }; },
    paint(P, C, F) {
      for (let i = 0; i < CENTI_N; i++) {                                                                         // the plates, back to front
        const [x, y] = centiSeg(F, i), r = i === 0 ? 2.2 : 2.7, h = i < 2 ? 2 : 2.5, t = i % 2 ? C.plate : C.body;
        P.shape([[x, y, r, h]], t, { texture: false });
        P.line(x - r + 1, y - h + 0.5, x - r + 1, y + h - 1, t.d);                                                 // (the dark back edge of each plate)
        P.px(x + 0.5, y - h + 0.5, t.l);
      }
      const [hx, hy] = centiSeg(F, CENTI_N - 1);
      P.shape([[hx + 3, hy, 3.2, 2.4]], C.body, { texture: false });                                             // the flat head
      P.px(hx + 4, hy - 1, F.hunting ? '#ff3030' : '#1a0c08');
      P.limb([[hx + 4, hy + 2], [hx + 7, hy + 3 + (F.hunting ? 1 : 0)], [hx + 8, hy + 1]], [1.6, 1.2, 0.8], tones(C.claw), null);   // the venom claws
    },
    under(P, C, F) {
      const G = 24;
      for (const near of [true, false]) for (let i = 0; i < CENTI_N - 1; i++) {                                  // a pair of legs on every plate, stepping in a wave
        const [x, y] = centiSeg(F, i), s = centiStep(F, i + (near ? 0 : 0.5)), c = near ? C.leg : shade(C.leg, 0.7), up = F.moving && s > 0.6 ? 1 : 0, o = near ? 0 : 1.5;
        const knee = [x + 2 + o + s * 0.6, y + 4 - (near ? 0 : 1)];
        P.line(x + o, y + 1, knee[0], knee[1], c); P.line(knee[0], knee[1], x - 0.5 + o + s * 1.8, G - up - (near ? 0 : 1), c);
      }
      const [rx, ry] = centiSeg(F, 0);                                                                             // the long trailing hind legs
      P.line(rx - 2, ry, rx - 6, ry + 1, C.leg); P.line(rx - 6, ry + 1, rx - 10, ry + 4 + centiStep(F, 0), C.leg);
      P.line(rx - 2, ry + 1, rx - 5, ry + 3, shade(C.leg, 0.7)); P.line(rx - 5, ry + 3, rx - 9, ry + 6, shade(C.leg, 0.7));
      const [hx, hy] = centiSeg(F, CENTI_N - 1), wave = Math.round(Math.sin(F.t * Math.PI / 2) * 0.8);          // the antennae, feeling the air
      P.line(hx + 5, hy - 2, hx + 9, hy - 6 + wave, C.leg); P.line(hx + 9, hy - 6 + wave, hx + 14, hy - 7 - wave, C.leg);
      P.line(hx + 4, hy - 2, hx + 7, hy - 7 - wave, shade(C.leg, 0.7)); P.line(hx + 7, hy - 7 - wave, hx + 11, hy - 10 + wave, shade(C.leg, 0.7));
    },
  });

  /* ---- DRAGON (whelp, young, dragon, elder, the bosses): one drawing, the data's colour and scale ----
   * Drawn from its anatomy: a deep chest and a heavy haunch over four jointed, muscled legs (the hind legs bend forward at the knee and back
   * at the hock, every foot ends in pale claws); a long S-curved neck with pale throat plates; a long head with a heavy brow over a
   * slit-pupilled eye, a tapering snout, a lower jaw that opens on its teeth, swept-back horns and a frill of spikes at the cheek; a row of
   * spined plates from the head to the tail; a curling tail with a spade; and great wings on an arm and three finger bones, the membrane
   * darkest by the bones and paler toward its scalloped edge. The wings beat when it moves or hunts and stir now and then at rest; smoke
   * curls from its nose, fire when it hunts. */
  const bez = (p0, p1, p2, p3, n) => Array.from({ length: n + 1 }, (_, i) => { const t = i / n, u = 1 - t; return [u * u * u * p0[0] + 3 * u * u * t * p1[0] + 3 * u * t * t * p2[0] + t * t * t * p3[0], u * u * u * p0[1] + 3 * u * u * t * p1[1] + 3 * u * t * t * p2[1] + t * t * t * p3[1]]; });
  const DG = 62;                                                                                     // the ground row
  // the wing for each beat: elbow, wrist, and three finger tips, relative to the shoulder
  const DRAGON_WING = [
    { E: [4, -11], W: [-3, -21], T: [[7, -31], [-11, -29], [-26, -19]] },
    { E: [5, -9], W: [-1, -17], T: [[10, -27], [-8, -27], [-25, -15]] },
    { E: [6, -5], W: [1, -10], T: [[15, -16], [-4, -20], [-24, -9]] },
    { E: [6, -1], W: [2, 1], T: [[15, 6], [0, 9], [-18, 5]] },
  ];
  function dragonWing(P, C, root, f, far) {
    const S = DRAGON_WING[f], at = d => [root[0] + d[0], root[1] + d[1]], E = at(S.E), Wr = at(S.W), T = S.T.map(at), back = [root[0] - 14, root[1] + 4];
    const mem = far ? C.memFar : C.mem, bone = far ? shade(C.bone, 0.8) : C.bone, arm = far ? C.far : C.body;
    const sag = (a, b) => { const m = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2]; return [m[0] + (Wr[0] - m[0]) * 0.24, m[1] + (Wr[1] - m[1]) * 0.24]; };   // (the edge sags in between the fingers)
    const toward = (p, k) => [Wr[0] + (p[0] - Wr[0]) * k, Wr[1] + (p[1] - Wr[1]) * k];
    const panels = [[T[0], sag(T[0], T[1]), T[1]], [T[1], sag(T[1], T[2]), T[2]], [T[2], sag(T[2], back), back, root, E]];
    panels.forEach((pts, k) => {
      P.poly([Wr, ...pts], mem.b);                                                                       // each panel of membrane...
      P.poly([Wr, ...pts.map(p => toward(p, 0.6))], mem.d);                                             // ...darker toward the wrist,
      for (let q = 0; q < pts.length - 1 && q < 2; q++) P.line(pts[q][0], pts[q][1], pts[q + 1][0], pts[q + 1][1], mem.l);   // ...the light through its thin edge
    });
    for (const t of T) P.limb([Wr, t], [2, 1], { b: bone, d: shade(bone, 0.8) }, null);                // the finger bones
    P.limb([root, E, Wr], [5, 3.4, 2.4], arm, null);                                                    // the arm
    P.px(Wr[0] + 1, Wr[1] - 1, C.claw); P.px(Wr[0] + 2, Wr[1] - 2, C.claw);                          // the thumb claw
  }
  /** A tapering tube along points (neck, tail): lit along its top, a pale underside. */
  function tube(P, pts, w0, w1, C, belly, col = C.body) {
    P.shape(pts.map(([x, y], i) => { const r = (w0 + (w1 - w0) * i / (pts.length - 1)) / 2; return [x, y, r, r]; }), col, { grain: 997, belly: belly ? C.belly.b : undefined });
  }
  /** Spined plates along a curve: little triangles leaning back, their tips pale. */
  function spines(P, C, pts, every, h0, h1) {
    pts.forEach(([x, y], i) => {
      if (i % every) return;
      const h = h0 + (h1 - h0) * i / (pts.length - 1);
      P.poly([[x - h * 0.5, y + 0.5], [x - h * 0.7, y - h], [x + h * 0.5, y + 0.5]], C.spike);
      P.px(x - h * 0.7, y - h + 0.5, C.spikeTip);
    });
  }
  /** A leg with its joints: hind (hip, a forward knee, a high hock, the foot) or front (shoulder, elbow, wrist, the foot); claws at the toes. */
  function dragonLeg(P, C, hip, hind, sw, lift, far) {
    const t = far ? C.far : C.body, s = sw * 2.5, y = DG - lift * 2;
    const j = hind ? [hip, [hip[0] + 6 + s * 0.4, DG - 11 - lift], [hip[0] - 1 + s * 0.8, DG - 5 - lift], [hip[0] + 2 + s, y]] : [hip, [hip[0] - 3 + s * 0.3, DG - 10 - lift], [hip[0] + 1 + s * 0.8, DG - 3 - lift], [hip[0] + 2 + s, y]];
    P.limb(j, hind ? [10, 7, 4, 3.6] : [8, 5.4, 4, 3.6], t, { c: t.d, w: 5, h: 1, toe: 1 });
    const [fx, fy] = j[3]; for (const dx of [0, 2, 4]) P.px(fx - 1 + dx, fy, C.claw);                 // the claws
  }
  PixelCreatures.register({
    id: 'dragon', W: 84, H: 66, ground: DG, anchor: 36, shadow: [24, 5], tick: F => (F.hunting ? 120 : F.moving ? 170 : 330), ticks: 4,
    palette: s => {
      const col = s.color || '#4f9a5a';
      return { body: tones(col), far: tones(shade(col, 0.72)), belly: tones(mix(col, '#f3e2b0', 0.55)), mem: tones(mix(shade(col, 0.78), '#e0a070', 0.12)), memFar: tones(shade(mix(col, '#e0a070', 0.1), 0.55)),
        bone: shade(col, 0.55), spike: shade(col, 0.6), spikeTip: mix(col, '#f0e0c0', 0.6), horn: tones('#e8dcc0'), claw: '#f0e6d0', eye: '#ffd24a', outline: shade(col, 0.3) };
    },
    paint(P, C, F) {
      const sw = F.swing, wf = F.hunting || F.moving ? F.t : [1, 1, 1, 2][F.t], b = F.bob, root = [40, DG - 29];
      P.at(0, b, () => dragonWing(P, C, [root[0] - 4, root[1] - 2], wf, true));                       // the far wing
      dragonLeg(P, C, [24, DG - 19], true, -sw, F.moving && F.i === 3 ? 1 : 0, true);                  // the far legs
      dragonLeg(P, C, [47, DG - 18], false, sw, F.moving && F.i === 1 ? 1 : 0, true);
      const tail = bez([19, DG - 22], [6, DG - 19], [9, DG - 4], [0 + (F.moving ? 0 : [0, 1, 0, -1][F.i]), DG - 9], 24);
      const neck = bez([50, DG - 24], [60, DG - 27], [52, DG - 40], [62, DG - 45], 16);
      P.at(0, b, () => {
        spines(P, C, tail.slice(0, 18).map(([x, y], i) => [x, y - (9 - i * 0.3) / 2]), 3, 3.5, 1.5);  // the tail's spines
        tube(P, tail, 10, 2, C, true);                                                                  // the tail
        const [tx, ty] = tail[tail.length - 1]; P.poly([[tx + 1, ty - 3.5], [tx - 3.5, ty], [tx + 1, ty + 3.5], [tx + 2.5, ty]], C.spike);   // its spade
        spines(P, C, bez([20, DG - 29], [30, DG - 32], [42, DG - 32], [49, DG - 30], 10), 2, 3, 4.5);   // the back's spines
        P.shape([[25, DG - 21, 9, 8.5], [35, DG - 22, 9, 6.6], [46, DG - 22, 7.5, 8.6]], C.body, { grain: 997, belly: C.belly.b });   // haunch, barrel, deep chest
        for (let r = 0; r < 3; r++) for (let x = 20 + (r % 2) * 2; x < 52; x += 4) {                      // rows of scales along the flank
          const y = DG - 25 + r * 3; P.px(x, y, C.body.d); P.px(x + 1, y + 1, C.body.d); P.px(x + 2, y, C.body.d);
        }
        for (let x = 24; x < 50; x += 3) P.px(x, DG - 14, C.belly.d);                                   // (the joins of the belly plates)
        spines(P, C, neck.map(([x, y]) => [x - 2.5, y - 3]), 2, 4, 2.5);                                 // the neck's spines
        tube(P, neck, 10, 6, C, true);                                                                  // the neck
        neck.forEach(([x, y], i) => { if (i > 1 && i % 2 === 0) { P.px(x + 3, y + 1, C.belly.b); P.px(x + 3.5, y + 2, C.belly.d); } });   // throat plates
      });
      P.at(0, b, () => P.shape([[26, DG - 17, 7.5, 6.5]], C.body, { grain: 997 }));                       // the haunch over the near hind leg
      dragonLeg(P, C, [26, DG - 17], true, sw, F.moving && F.i === 1 ? 1 : 0, false);                   // the near legs
      dragonLeg(P, C, [48, DG - 16], false, -sw, F.moving && F.i === 3 ? 1 : 0, false);
      P.at(0, b, () => {
        const open = F.hunting ? 3 : 0, hx = 63, hy = DG - 46;
        P.limb([[hx - 1, hy - 3], [hx - 6, hy - 5], [hx - 11, hy - 5], [hx - 14, hy - 3]], [3, 2.2, 1.4, 0.8], C.horn, null);   // the horn, swept back
        P.poly([[hx + 1, hy + 2], [hx + 11, hy + 3 + open], [hx + 10.5, hy + 4.5 + open], [hx + 1, hy + 5]], C.belly.b);   // the lower jaw
        if (open) { P.poly([[hx + 3, hy + 3], [hx + 11, hy + 2.5], [hx + 10.5, hy + 3.5 + open], [hx + 3, hy + 4]], '#5a1010'); for (let x = hx + 4; x <= hx + 10; x += 2) { P.px(x, hy + 3, '#ffffff'); P.px(x + 1, hy + 3 + open, '#ffffff'); } }   // the jaws open on the fire
        P.shape([[hx, hy, 4.8, 4]], C.body, { texture: false });                                          // the skull
        P.poly([[hx + 1, hy - 3.5], [hx + 10, hy - 1.5], [hx + 12, hy + 0.5], [hx + 11.5, hy + 2.5], [hx + 2, hy + 3]], C.body.b);   // the long snout
        P.line(hx + 1, hy - 3.5, hx + 10, hy - 1.5, C.body.l);                                           // (lit along the top)
        P.row(hy + 2, hx + 2, hx + 11, C.body.d);                                                         // the line of the mouth
        if (!open) for (const x of [hx + 5, hx + 8]) P.px(x, hy + 3, '#ffffff');                       // fangs peeking out
        P.limb([[hx - 2, hy - 3.5], [hx + 2, hy - 4], [hx + 5, hy - 3]], [2.2, 2, 1.2], { b: C.body.d, d: shade(C.body.d, 0.8) }, null);   // the heavy brow
        P.px(hx + 2, hy - 2, C.eye); P.px(hx + 3, hy - 2, F.hunting ? '#ff3a1a' : C.eye); P.px(hx + 3, hy - 1, '#1a1010');   // the slit-pupilled eye
        P.px(hx + 10, hy - 1, '#1a1010');                                                                 // the nostril
        for (const [x, y] of [[hx - 4, hy + 3], [hx - 3, hy + 5]]) P.poly([[x + 2, y - 1], [x - 2, y], [x + 2, y + 1]], C.spike);   // the cheek frill
        dragonWing(P, C, root, wf, false);                                                               // the near wing
      });
    },
    live(ctx, C, F, anim, dot) {
      const f = Math.floor(anim.now / 70), mouth = [75, DG - 43 + F.bob];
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

  /* ---- BEASTMAN: a horned brute on two goat legs (the knee forward, the hock back, a cloven hoof), a heavy hunched chest and shoulders,
   *  a bull's head jutting forward, a shaggy mane, and a club ---- */
  PixelCreatures.register({
    id: 'beastman', W: 40, H: 52, ground: 48, anchor: 17, shadow: [8, 3], tick: 160, ticks: 4,
    palette: s => { const c = s.color || '#6b4a2a'; return { fur: tones(c), mane: tones(shade(c, 0.7)), bone: tones('#e8dcc0'), wood: tones('#7a5a34'), outline: shade(c, 0.3) }; },
    paint(P, C, F) {
      const G = 48, sw = F.swing, far = { b: shade(C.fur.b, 0.7), d: shade(C.fur.d, 0.7), l: shade(C.fur.l, 0.75) };
      const leg = (x, d, u, t) => P.limb([[x, G - 18], [x + 3.5 + d * 0.6, G - 11 - u], [x - 0.5 + d * 1.4, G - 5 - u * 2], [x + 1 + d * 2, G - u * 2]], [6, 4.4, 2.8, 2.6], t, { c: '#241812', w: 3, h: 2, toe: 0 });
      leg(14, -sw, lifted(F, 3), far);
      P.at(0, F.bob, () => P.limb([[13, G - 30], [9, G - 23], [10, G - 16]], [4.4, 3.4, 3], far, { c: far.d, w: 3, h: 2, toe: 0 }));   // the back arm
      leg(17, sw, lifted(F, 1), C.fur);
      P.at(0, F.bob, () => {
        P.shape([[17, G - 19, 5.5, 4]], C.fur);                                                                       // the hips
        P.shape([[17, G - 26, 6.6, 6.4], [21, G - 29, 4.4, 4]], C.fur, { grain: 7 });                                // the barrel chest, hunched forward
        P.shape([[21.5, G - 26, 3, 3.6]], tones(light(C.fur.b, 0.18)), { texture: false });                          // (the chest)
        P.rect(11, G - 19, 13, 3, '#5a3a22'); for (let x = 11; x < 24; x += 2) P.px(x, G - 16, '#4a2e1a');           // the loincloth
        P.shape([[15, G - 33, 4.6, 3.6], [19, G - 34, 3, 3]], C.mane, { grain: 5 });                                  // the shaggy mane over the shoulders
        P.shape([[22, G - 36, 3.6, 3.6]], C.fur, { texture: false });                                                 // the head, jutting forward...
        P.poly([[24, G - 37], [28.5, G - 35.5], [28.5, G - 32.5], [24, G - 32]], C.fur.b);                           // ...and the broad snout
        P.rect(25, G - 33, 4, 1, C.fur.d); P.px(28, G - 35, '#1a100c'); P.px(28.5, G - 33.5, light(C.fur.b, 0.25));   // mouth, nostril, (lit muzzle)
        P.row(G - 39, 21, 24, C.fur.d); P.eye(23, G - 38, F, '#e8c24a');                                               // brow, eye
        P.limb([[19, G - 39], [15, G - 41], [14, G - 45], [17, G - 47]], [2.6, 2.2, 1.6, 1], C.bone, null);          // the far horn, back...
        P.limb([[22, G - 39], [24, G - 42], [27, G - 43], [28, G - 45]], [2.6, 2, 1.4, 1], C.bone, null);            // ...and the near horn, curving forward
        P.poly([[19, G - 37], [16, G - 37], [18, G - 35]], C.fur.d);                                                    // the ear
        const hand = [24, G - 21], ends = F.hunting ? [[25, G - 48], [34, G - 42], [36, G - 27], [31, G - 44]] : [[31, G - 11]];   // the club: hanging at its side, or swung when it attacks
        const end = F.hunting ? ends[F.t] : ends[0];
        P.line(hand[0], hand[1], end[0], end[1], C.wood.b, 2);
        P.shape([[end[0], end[1], 3, 3.5]], C.wood, { texture: false });
        P.px(end[0] - 1, end[1] - 1, C.wood.l); P.px(end[0] + 1, end[1] + 1, '#d8cfc0');
        P.limb([[21, G - 30], [24, G - 25], [hand[0], hand[1]]], [4.6, 3.6, 3], C.fur, { c: C.fur.d, w: 3, h: 2, toe: 0 });   // the near arm, gripping it
      });
    },
  });
})();

/* ---- THE JUNGLE: monkey, lemur, snake ---- */
(() => {
  const { tones, shade, light, mix } = PixelCreatures.util;

  const lifted = (F, n) => (F.moving && F.i === n ? 1 : 0), darker = t => ({ b: shade(t.b, 0.72), d: shade(t.d, 0.7), l: shade(t.l, 0.78) });

  /* ---- MONKEY: walks on all fours with long arms (the shoulders sit higher than the hips), flat hands and long feet, a round head with
   *  a flat, pale face, a heavy brow, a muzzle, a round ear, and a long tail that curls ---- */
  PixelCreatures.register({
    id: 'monkey', W: 34, H: 28, ground: 26, anchor: 16, shadow: [9, 3],
    palette: s => { const c = s.color || '#7a5233'; return { fur: tones(c), face: tones('#d9b48a'), hand: shade(c, 0.55), outline: shade(c, 0.3) }; },
    paint(P, C, F) {
      const G = 26, sw = F.swing, curl = [0, 1, 0, -1][F.i], look = !F.moving && F.i === 3 ? -1 : 0;
      const arm = (x, d, u, t) => P.limb([[x, 12], [x + 0.6 + d * 0.4, 18.5], [x + d * 1.6, G - u * 2]], [3.6, 2.6, 2.2], t, { c: C.hand, w: 3, h: 1, toe: 0 });
      const leg = (x, d, u, t) => P.limb([[x, 14], [x + 3 + d * 0.5, 19], [x + 0.5 + d * 1.5, G - 1.5 - u * 2], [x + 2 + d * 1.5, G - u * 2]], [4.6, 3, 2.2, 2], t, { c: C.hand, w: 3, h: 1, toe: 1 });
      arm(21, -sw, lifted(F, 1), darker(C.fur)); leg(9, sw, lifted(F, 3), darker(C.fur));
      P.at(0, F.bob, () => {
        const tail = [[8, 13], [5, 11], [3.5, 7], [4.5 + curl, 3], [7.5 + curl, 2], [9 + curl, 4]];
        tail.forEach(([x, y], k) => { if (k) P.line(tail[k - 1][0], tail[k - 1][1], x, y, k > 3 ? C.fur.d : C.fur.b, k > 3 ? 1.5 : 2); });
        P.shape([[11, 14, 4.2, 3.4], [16.5, 12.8, 5.2, 3.6], [21.5, 12.2, 3.6, 4]], C.fur);              // hips, back, the deep shoulders
        P.rect(13, 16, 7, 1, C.fur.l);                                                                     // (a lighter belly)
      });
      leg(10, -sw, lifted(F, 1), C.fur); arm(22, sw, lifted(F, 3), C.fur);
      P.at(look, F.bob, () => {
        P.shape([[26, 8.5, 3.8, 3.6]], C.fur, { texture: false });                                        // the head
        P.shape([[27.6, 9.6, 2.5, 2.6]], C.face, { texture: false });                                     // the flat face
        P.shape([[29.5, 11, 1.8, 1.6]], tones(light(C.face.b, 0.2)), { texture: false });                 // the muzzle
        P.row(7, 26, 29, C.fur.d);                                                                         // the brow
        P.eye(28, 8, F); P.px(31, 10, '#3a2418'); P.row(12, 29, 30, C.face.d);                           // eye, nostril, mouth
        P.shape([[23.6, 9, 1.4, 1.6]], C.face, { texture: false }); P.px(23.6, 9, C.face.d);             // the round ear
      });
    },
  });

  /* ---- LEMUR (ring-tailed): long hind legs (the rump sits high), a grey back and white underside, a pale foxy face with a black
   *  mask and nose, pointed ears, orange eyes, and the long ringed tail held up in a question mark ---- */
  PixelCreatures.register({
    id: 'lemur', W: 32, H: 30, ground: 28, anchor: 15, shadow: [8, 2.5],
    palette: s => { const c = s.color || '#9a9a9e'; return { fur: tones(c), face: tones('#f2f0ea'), mask: '#26262c', outline: shade(c, 0.3) }; },
    paint(P, C, F) {
      const G = 28, sw = F.swing, sway = [0, 1, 0, -1][F.i], paw = { c: '#2e2e34', w: 2, h: 1, toe: 1 };
      const front = (x, d, u, t) => P.limb([[x, 20], [x + 0.3 + d * 0.5, 24], [x + d * 1.5, G - u * 2]], [2.8, 2, 1.8], t, paw);
      const hind = (x, d, u, t) => P.limb([[x, 18], [x + 3 + d * 0.5, 22], [x + 0.5 + d * 1.5, G - 1.5 - u * 2], [x + 2 + d * 1.5, G - u * 2]], [4.2, 2.8, 2, 1.8], t, paw);
      front(19, -sw, lifted(F, 1), darker(C.fur)); hind(9, sw, lifted(F, 3), darker(C.fur));
      P.at(0, F.bob, () => {
        const pts = [[8, 18], [5, 15.5], [3.2, 11.5], [3, 7.5], [4.5 + sway * 0.5, 3.5], [7.5 + sway, 1.5], [10.5 + sway, 1.5]];   // the ringed tail
        let d = 0;
        for (let k = 1; k < pts.length; k++) {
          const [x0, y0] = pts[k - 1], [x1, y1] = pts[k], n = Math.ceil(Math.hypot(x1 - x0, y1 - y0) * 2);
          for (let s = 0; s < n; s++) { const x = x0 + (x1 - x0) * s / n, y = y0 + (y1 - y0) * s / n; d += 0.5; P.rect(Math.round(x - 1), Math.round(y - 1), 2.4, 2.4, Math.floor(d / 2.2) % 2 ? '#f2f0ea' : '#1e1e24'); }
        }
        P.shape([[11, 18.4, 4, 3.2], [15.5, 19, 4.6, 3], [19.5, 20, 3, 3.2]], C.fur);                       // rump (high), back, chest
        P.rect(13, 21, 7, 1, '#e8e6e0');                                                                     // (the white underside)
      });
      hind(10, -sw, lifted(F, 1), C.fur); front(20, sw, lifted(F, 3), C.fur);
      P.at(0, F.bob, () => {
        P.shape([[22.5, 17.5, 2.6, 3]], C.fur, { texture: false });                                       // the neck
        P.shape([[24, 15.5, 2.8, 2.5]], C.face, { texture: false });                                      // the head
        P.poly([[25, 14.5], [29, 15.8], [29, 17.4], [25, 18]], C.face.b);                                 // the long muzzle
        P.px(29, 16, C.mask); P.px(29, 17, C.mask);                                                          // the black nose
        P.poly([[24, 14], [26.5, 15], [25, 17.5], [23.5, 16]], C.mask);                                    // the mask around the eye
        P.px(25, 15, F.hunting ? '#ff3030' : '#f2a33a');                                                     // the orange eye
        P.poly([[21.5, 15], [21.5, 11.5], [23.5, 14]], C.fur.d); P.px(22, 13, C.face.b);                   // the pointed ear
      });
    },
  });

  /* ---- SNAKE: a long S that slithers (the curve travels down its body): a thick body tapering to the tail, a pale belly, dark saddles
   *  down its back, a wedge-shaped head wider than the neck, an eye behind a dark stripe, a flicking tongue ---- */
  PixelCreatures.register({
    id: 'snake', W: 42, H: 14, ground: 12, anchor: 18, shadow: [14, 2], tick: F => (F.moving ? 110 : 280), ticks: 8,
    palette: s => { const c = s.color || '#4f8a2a'; return { body: tones(c), belly: light(c, 0.45), mark: shade(c, 0.5), outline: shade(c, 0.3) }; },
    paint(P, C, F) {
      const N = 14, wave = F.moving || F.hunting ? 1 : 0.4, seg = i => [3 + i * 2.3, 9 - Math.round(Math.sin(F.t * Math.PI / 4 + i * 0.75) * 2 * wave) - (i === N - 1 && F.hunting ? 3 : 0)];
      for (let i = 0; i < N; i++) {
        const [x, y] = seg(i), r = 0.7 + 1.1 * Math.min(1, i / 6);                                          // thin at the tail, full from the middle on
        P.shape([[x, y, r + 0.4, r]], C.body, { texture: false, belly: C.belly });
      }
      for (let i = 2; i < N - 1; i += 2) { const [x, y] = seg(i); P.rect(x - 0.5, y - 1.5, 2, 1, C.mark); P.px(x, y - 1, C.mark); }   // the saddles
      const [hx, hy] = seg(N - 1);
      P.poly([[hx, hy - 2], [hx + 3.5, hy - 2], [hx + 5.5, hy - 0.5], [hx + 5, hy + 1.2], [hx, hy + 2]], C.body.b);   // the wedge-shaped head
      P.line(hx, hy - 2, hx + 3.5, hy - 2, C.body.l); P.row(Math.round(hy + 1), hx + 1, hx + 4, C.belly);
      P.line(hx + 1, hy - 1, hx + 4, hy - 0.5, C.mark); P.eye(hx + 3, hy - 1, F, '#f2d43a'); P.px(hx + 3.5, hy - 1, '#141414');
      if (F.t % 4 < 2 || F.hunting) { P.px(hx + 6, hy + 0.5, '#d93a2f'); P.px(hx + 7, hy + 0.5, '#d93a2f'); P.px(hx + 8, hy - 0.5, '#d93a2f'); P.px(hx + 8, hy + 1.5, '#d93a2f'); }   // the tongue
    },
  });

  /* ---- SLIME: a translucent jelly dome, shaded as a lit sphere (light from the upper left): a dark heart deep inside, light glowing
   *  through its lower rim, a hard specular shine, bubbles drifting up, a puddle lip that spreads as it squashes and stretches.
   *  The Slime King (variant 'king') wears a jewelled gold crown and has gold coins swallowed in its heart. ---- */
  const BAYER = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5];
  PixelCreatures.register({
    id: 'slime', W: 32, H: 26, ground: 23, anchor: 16, shadow: [10, 2.2], tick: F => (F.moving ? 150 : 340), ticks: 4,
    palette: s => {
      const c = s.color || '#5fbf6a';
      return { ramp: [shade(c, 0.42), shade(c, 0.62), shade(c, 0.82), c, light(c, 0.28), light(c, 0.55)], core: shade(c, 0.34), shine: light(c, 0.85),
        bubble: light(c, 0.42), eye: shade(c, 0.16), outline: shade(c, 0.3), king: s.variant === 'king' };
    },
    paint(P, C, F) {
      const phase = [0, 1, 0, -1][F.t], squash = F.moving || F.hunting ? phase * 1.5 : phase * 0.6;
      const cx = 16, G = 23, rx = 10.2 + squash, ry = 9.2 - squash * 1.1, cy = G - 2, R = C.ramp;
      const kx = cx + 1.5, ky = cy - ry * 0.08, krx = rx * 0.4, kry = ry * 0.3;                           // the heart
      P.field(cx - rx - 3, cy - ry - 1, cx + rx + 3, G + 1, (x, y, sx, sy) => {
        let nx = (x - cx) / rx, ny = (y - cy) / ry, lip = false;
        if (y > cy) { const w = rx + (y - cy) * 0.9; if (y > G + 0.5 || Math.abs(x - cx) > w - Math.max(0, y - G + 0.6) * 2) return; nx = (x - cx) / w; ny = 0.55; lip = true; }
        else if (nx * nx + ny * ny > 1) return;
        const nz = lip ? 0.35 : Math.sqrt(Math.max(0, 1 - nx * nx - ny * ny));
        let v = Math.max(0, -0.55 * nx - 0.62 * ny + 0.56 * nz) * 0.9 + 0.08;                           // diffuse light
        v += (1 - nz) * Math.max(0, Math.min(1, (ny + 0.1) * 1.4)) * 0.5;                              // light through the lower rim
        const kd = ((x - kx) / krx) ** 2 + ((y - ky) / kry) ** 2;
        if (kd < 1) v -= 0.28 * (1 - kd * 0.6);                                                        // the dark heart, seen through the jelly
        const sp = -0.37 * nx - 0.44 * ny + 0.82 * nz;
        if (!lip && sp > 0.975) return C.shine;                                                        // the specular shine
        const lv = v * 5 + (BAYER[(sy & 3) * 4 + (sx & 3)] / 16 - 0.5) * (lip ? 0 : 0.45);
        return R[Math.max(0, Math.min(R.length - 2, Math.round(lv)))];
      });
      const ring = (bx, by, r) => P.field(bx - r - 1, by - r - 1, bx + r + 1, by + r + 1, (x, y) => {
        const d = Math.hypot(x - bx, y - by); if (d > r) return;
        return d > r - 0.75 ? C.bubble : (x < bx - r * 0.2 && y < by - r * 0.2) ? C.shine : null;
      });
      const rise = F.t * 0.8;
      ring(cx + 7, cy - 2.5 - rise, 1.2); ring(cx - 5, cy - 1 - ((rise + 1.6) % 3.2), 0.9); ring(cx - 1, cy - ry * 0.75 - rise * 0.3, 0.7);   // bubbles drifting up
      if (C.king) for (const [gx, gy] of [[kx - 2, ky + 1], [kx + 2, ky + 0.5]]) {                // swallowed gold coins
        P.rect(gx - 1, gy, 3, 1, mix('#c99a2e', R[1], 0.45)); P.px(gx - 1, gy, mix('#f2d36a', R[2], 0.4));
      }
      P.line(cx - rx * 0.62, cy - ry * 0.35, cx - rx * 0.48, cy - ry * 0.62, C.shine);                  // a glint along the shine's edge
      const ey = Math.round(cy - ry * 0.42), ex = [Math.round(cx - 1), Math.round(cx + 4)];
      for (const x of ex) {
        if (F.hunting) { P.rect(x, ey, 2, 2, '#ff3a2a'); P.px(x, ey, '#ffd0c0'); P.line(x - 1, ey - 2, x + 2, ey - 1, C.eye); continue; }
        P.rect(x, ey - 1, 2, 3, C.eye); P.px(x, ey - 1, '#ffffff'); P.px(x + 1, ey + 1, R[3]);
      }
      if (F.hunting) { P.rect(ex[0] + 1, ey + 3, 4, 2, C.eye); P.px(ex[0] + 1, ey + 3, '#f4f0e0'); P.px(ex[0] + 4, ey + 3, '#f4f0e0'); }   // a snarl with two fangs
      else { P.px(ex[0] + 2, ey + 3, C.eye); P.px(ex[0] + 3, ey + 3, C.eye); }
      if (C.king) {                                                                                     // the crown, sunk a little into the jelly
        const top = Math.round(cy - ry), x0 = cx - 5, gold = ['#8a5a14', '#c99a2e', '#f2c94c', '#ffeaa0'];
        P.rect(x0, top - 2, 11, 3, gold[2]); P.row(top, x0, x0 + 10, gold[1]); P.row(top - 2, x0, x0 + 10, gold[3]);
        for (const [px, h] of [[0, 3], [5, 5], [10, 3]]) {
          P.poly([[x0 + px - 1.5, top - 2], [x0 + px, top - 2 - h], [x0 + px + 1.5, top - 2]], gold[2]);
          P.px(x0 + px, top - 2 - h, gold[3]); P.px(x0 + px + 1, top - 3, gold[1]);
        }
        P.rect(x0 + 4, top - 3, 3, 3, '#c0283a'); P.px(x0 + 4, top - 3, '#ff8a8a'); P.px(x0 + 6, top - 1, '#7a1020');   // the ruby
        P.px(x0 + 1, top - 1, '#3a7ad9'); P.px(x0 + 9, top - 1, '#3a7ad9'); P.px(x0 + 10, top + 1, gold[0]); P.px(x0, top + 1, gold[0]);
      }
    },
  });
})();
