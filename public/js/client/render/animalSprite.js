'use strict';
/* CLIENT - creatures. Each is drawn facing one of four screen directions (SpriteRegistry.dirOf): up, down, left, right.
 *   - If you gave the creature images (editor.html), those are drawn.
 *   - Otherwise the procedural artwork (CreatureSprites, from the creature's data): a profile mirrored for left / right. The UP and DOWN views
 *     are boilerplate for now (_drawUp / _drawDown reuse the profile) until they are drawn, either as images or here.
 * (sx, sy) is the animal's footprint. Legs swing and rabbits hop with the animal's speed. */
/** How a shapeshifter looks unmasked (drawn by the pony sprite: mlpPony.js `shifter`): a mottled dusk-violet coat, a spiky mane of violet and sickly green, a jagged horn. */
const SHIFTER_LOOK = Object.freeze({ key: 'shapeshifter', coat: '#3a2f52', mane: ['#4a2e72', '#6cdc94'], style: 'spiky', sex: 'm', horn: true, hornColor: '#5aa878', eye: '#8dffb0', shifter: true, noMark: true });
class AnimalSprite {
  /** How a worn outfit is drawn on a pony (mlpPony.js): { style, color, trim }, or null. A dress with no colour of its own takes one from the pony. */
  static dressOf(itemId, look) {
    const l = itemId && ItemDefs[itemId] && ItemDefs[itemId].look;
    if (!l || !l.style) return null;
    const own = (look && (look.markColor || (look.manes && look.manes[0]) || look.mane)) || '#f6a6c8';
    return { style: l.style, color: l.color || (typeof own === 'string' ? own : '#f6a6c8'), trim: l.trim || '#ffffff' };
  }
  constructor(g) { this.g = g; this.state = {}; this.looks = new LruCache(400); this.specs = new WeakMap(); }

  /** A pony's drawn look (PonyLook.describe), worked out once per set of numbers rather than once per frame. */
  _look(numbers, mk) {
    const k = (numbers ? numbers.join() : '') + (mk ? '|' + mk : '');
    let look = this.looks.get(k);
    if (!look) { look = PonyLook.describe(numbers); if (mk) look = Object.assign({}, look, { mark: mk }); this.looks.set(k, look); }      // (an earned cutie mark, or a blank flank: ponyFlavour.js)
    return look;
  }
  /** A creature's sprite spec (its data's sprite, defaulting to a sheep), made once per creature type and colour (a morph's colour: morphs.js). */
  _spec(def, morph) {
    const key = morph ? def.id + '|' + morph : def, map = morph ? (this.morphSpecs || (this.morphSpecs = new Map())) : this.specs;
    let spec = map.get(key);
    if (!spec) {
      spec = Object.assign({ kind: 'sheep' }, def.sprite || {});
      const c = morph && typeof Morphs !== 'undefined' ? Morphs.colorOf(def.id, morph) : null;
      if (c) spec.color = c;
      map.set(key, spec);
    }
    return spec;
  }

  /** @param {{near:boolean, ref:number}} [view] how close the local player is, and their own level for colouring a threat
   *  @param {{procedural?:boolean}} [opts] procedural: ignore images (the editor's previews of the built-in art) */
  draw(animal, id, sx, sy, now, view, opts = {}) {
    const ctx = this.g.ctx;
    const st = this.state[id] || (this.state[id] = { phase: 0, last: now, flip: 1, id });
    const speed = isoLength(animal.vx || 0, animal.vy || 0);                  // legs follow how fast it looks like it is moving
    st.phase += speed * Math.min(0.1, (now - st.last) / 1000) * 7; st.last = now;
    const [ux] = IsoProjection.worldDeltaToScreen(Math.cos(animal.facing), Math.sin(animal.facing));
    if (Math.abs(ux) > 8) st.flip = ux > 0 ? 1 : -1;                         // keep the last side when facing straight up / down the screen
    const dir = SpriteRegistry.dirOf(animal.facing), seed = id.charCodeAt(id.length - 1);
    const def = AnimalDefs[animal.type], scale = (def.sprite && def.sprite.scale) || 1;

    const disguised = !!(def.shifter && animal.look);                                     // a shapeshifter in disguise: drawn as the stranger pony it pretends to be
    const drawn = !disguised && !opts.procedural && SpriteRegistry.drawCreature(ctx, animal.type, animal.look, dir, sx, sy, speed > 0.2, now);
    if (def.shifter && !disguised && !opts.procedural && typeof MlpPony !== 'undefined') {       // a shapeshifter unmasked: its true shape, in the ponies' own style
      const r = PixelPony.drawPlayer(ctx, SHIFTER_LOOK, dir, sx, sy, { moving: speed > 0.2, phase: st.phase, now, seed: seed * 0.13, scale: 1.08 });
      this._shifterSmoke(sx, sy, r, dir, now, seed, animal.state === 'chase');
    }
    else if (disguised) {
      this._drawPixelPony(animal, st, dir, sx, sy, speed, now, seed);
      const flick = Math.sin(now / 900 + seed * 1.7);                                     // ...but now and then its outline ripples: a tell for a sharp eye
      if (flick > 0.93) { ctx.save(); ctx.globalAlpha = (flick - 0.93) * 6; this.g.ellipse(sx, sy - 26, 24, 22, '#6a3a9a'); ctx.restore(); }
    }
    else if (!drawn && PixelPony.covers(animal.type)) this._drawPixelPony(animal, st, dir, sx, sy, speed, now, seed);
    else if (!drawn && PixelCreatures.has((def.sprite && def.sprite.kind) || 'sheep')) {                // the retro pixel-art creatures (pixelCreatures.js)
      const spec = this._spec(def, animal.morph);
      PixelCreatures.draw(ctx, spec, sx, sy, st.flip, { moving: speed > 0.2, phase: st.phase, now, seed: (seed % 7) * 0.13, st, hunting: animal.state === 'chase',
        extra: spec.kind === 'deer' && seed % 2 === 0 ? 'stag' : animal.shorn ? 'shorn' : '' });
    }
    else if (!drawn) { ctx.save(); ctx.translate(sx, sy); this._drawFacing(dir, animal, st, speed, now, seed); ctx.restore(); }
    const tagY = drawn ? drawn.h + 10 : def.pony || disguised ? 64 : def.shifter ? 78 : 40 * Math.max(1, scale);
    if (!animal.rider && !(view && view.noTag) && ((animal.owner || animal.captor) || (view && view.near))) this._nameTag(animal, sx, sy, view, tagY, st);   // your pets carry their name; every animal shows its level up close
    const enemy = !disguised && !animal.owner && !animal.captor && (def.hostile || def.boss), bar = enemy && view && (view.near || (def.boss && view.wantNear));
    if (bar) this._hpBar(animal, def, sx, sy - tagY - 13);                                  // an enemy's health, above its name
    const hearts = !animal.rider && view && (view.friend || view.invite);
    if (hearts) HeartMeter.draw(ctx, sx, sy - tagY - 16, view.friend || null, now);        // your hearts with it (or three faint empty ones, inviting you to make friends)
    if (animal.want && view && view.wantNear) WantBubble.draw(ctx, sx, sy - tagY - (hearts ? 30 : 10) - (bar ? 10 : 0), animal.want, animal.wantN, now, view.holding === animal.want || (Wants.of(animal.type) || { items: [] }).items.includes(view.holding));   // what it is asking for
  }

  /** Violet smoke curling off an unmasked shapeshifter, and the glow of its eyes. */
  _shifterSmoke(sx, sy, r, dir, now, seed, angry) {
    const ctx = this.g.ctx, s = r.h / (MlpPony.GROUND_ROW - 1), side = dir === 'left' || dir === 'right', m = dir === 'left' ? -1 : 1;
    ctx.save();
    for (let i = 0; i < 6; i++) {
      const t = ((now / 1600 + i / 6 + seed) % 1), x = sx + (i - 2.5) * 5 + Math.sin(t * 7 + i) * 4, y = sy - r.h * 0.55 - t * 30;
      ctx.globalAlpha = 0.4 * (1 - t); ctx.fillStyle = i % 2 ? '#6a3a9a' : '#3b2a5a';
      ctx.beginPath(); ctx.arc(x, y, 2 + 5 * (1 - t), 0, Math.PI * 2); ctx.fill();
    }
    if (dir !== 'up') {
      const pulse = 0.5 + 0.5 * Math.sin(now / 220 + seed), ex = side ? [sx + m * (85 * 0.6154 - 32) * s] : [sx - 9.5 * 0.6154 * s, sx + 9.5 * 0.6154 * s], ey = r.top + 20.2 * s;   // (the eyes' place in the 64 x 64 sprite: mlpPony.js)
      ctx.globalAlpha = (angry ? 0.45 : 0.28) * (0.6 + 0.4 * pulse); ctx.fillStyle = '#8dffb0';
      for (const x of ex) { ctx.beginPath(); ctx.arc(x, ey, 5 + 2 * pulse, 0, Math.PI * 2); ctx.fill(); }
    }
    ctx.restore();
  }

  /** The animal's look, kept on its state while its numbers and mark stay the same (a snapshot brings new arrays of the same numbers: compared, not joined into a key). */
  _lookOf(animal, st) {
    const a = animal.look, b = st.lookNums, mk = animal.mk;
    if (st.look && st.lookMk === mk && (a === b || (a && b && a.length === b.length && a.every((v, i) => v === b[i])))) { st.lookNums = a; return st.look; }
    st.lookNums = a; st.lookMk = mk; return (st.look = this._look(a, mk));
  }
  /** What it wears (dressOf), kept on its state while the item and look stay the same: then it is the same object every frame, which pixelPony.js keys its pictures by. */
  _dressOf(animal, st, look) {
    if (st.wearId !== animal.wear || st.wearLook !== look) { st.wearId = animal.wear; st.wearLook = look; st.dress = AnimalSprite.dressOf(animal.wear, look); }
    return st.dress;
  }
  /** The retro pixel-art pony (pixelPony.js): its kind's wings and horn, its biome's effects, and a soft glow / magic aura behind it. */
  _drawPixelPony(animal, st, dir, sx, sy, speed, now, seed) {
    const ctx = this.g.ctx, def = AnimalDefs[animal.type], look = this._lookOf(animal, st);
    if ((look.glow || def.mystical) && PixelPony.flat(ctx)) {                                     // the Pixi backend: the glow and the aura are pictures baked once per colour and breathing step, each put down with one drawImage
      if (look.glow) { PixelPony.put(ctx, this._haloOf('g', look.aura, Math.round(Math.sin(now / 650) * 16)), 82, 66, 37, 55, sx, sy); if (def.mystical) ctx.cut(); }   // (recorded as paths, a crowd of magical ponies cost ~1 ms a frame on a phone)
      if (def.mystical) PixelPony.put(ctx, this._haloOf('a', look.aura, Math.round(Math.sin(now / 500) * 8)), 62, 50, 31, 47, sx, sy);
      ctx.cut();
    } else if (look.glow || def.mystical) {                                                       // (only a glowing or magical pony needs the shifted origin)
      ctx.save(); ctx.translate(sx, sy);
      if (look.glow) { ctx.save(); this._glow(look.aura, now); ctx.restore(); if (def.mystical && typeof ctx.cut === 'function') ctx.cut(); }   // (in the colour of its mane; the Pixi backend: a picture apart from the aura, which breathes at another pace)
      if (def.mystical) this.g.ellipse(0, -22, 30, 24, this._rgba(look.aura, 0.10 + 0.04 * Math.round(Math.sin(now / 500) * 8) / 8));   // (the breathing in 17 steps: the Pixi backend then finds each step's picture again)
      ctx.restore();
      if (typeof ctx.cut === 'function') ctx.cut();                              // (the Pixi backend: the pulsing glow is a picture of its own)
    }
    if (look.trail) {                                                           // it lays a rainbow behind it (rainbowTrail.js): from the tail, which is at the back of its side view
      const tail = dir === 'right' ? -26 : dir === 'left' ? 26 : 0;
      RainbowTrail.note(st.id, sx + tail, sy - 26, now, speed > 0.2, look.trail, animal.x + animal.y);
    }
    let moving = speed > 0.2, phase = st.phase;
    if (animal.dance) {                                                         // dancing at a party (partySystem.js): a bouncy prance that turns this way and that
      const t = now / 1000 + seed * 0.7;
      sy -= Math.abs(Math.sin(t * 5.2)) * 5; dir = ['right', 'down', 'left', 'down'][Math.floor(t * 1.3) % 4]; moving = true; phase = t * 9;
    }
    const behind = animal.act && dir === 'up';                                  // (seen from behind, what it holds is drawn first)
    if (behind && typeof EventSprites !== 'undefined') EventSprites.prop(ctx, animal.act, dir, sx, sy, now, look, animal.facing);
    const drawn = PixelPony.draw(ctx, look, dir, sx, sy, { moving, phase, now, seed: seed * 0.13, lift: animal.lift, flying: !!animal.flying, dress: this._dressOf(animal, st, look),
      kind: { wings: !!def.wings, horn: !!def.horn, mystical: !!def.mystical } });
    if (animal.bows && typeof CareGamesUI !== 'undefined') CareGamesUI.drawWorldBows(ctx, animal, dir, sx, sy + (drawn && drawn.bob || 0));   // the bows from the care games (careGamesUI.js)
    if (animal.act && !behind && typeof EventSprites !== 'undefined') EventSprites.prop(ctx, animal.act, dir, sx, sy, now, look, animal.facing);   // a cone, pizza, a rod, a trowel at a town event
  }

  /** The procedural artwork for one screen direction. */
  _drawFacing(dir, animal, st, speed, now, seed) {
    if (dir === 'up') return this._drawUp(animal, st, speed, now, seed);
    if (dir === 'down') return this._drawDown(animal, st, speed, now, seed);
    return this._drawSide(animal, st, speed, now, seed);
  }
  /** BOILERPLATE - the back view (walking away, up the screen). Until it is drawn, the profile stands in for it. */
  _drawUp(animal, st, speed, now, seed) { this._drawSide(animal, st, speed, now, seed); }
  /** BOILERPLATE - the front view (walking towards the camera, down the screen). Until it is drawn, the profile stands in for it. */
  _drawDown(animal, st, speed, now, seed) { this._drawSide(animal, st, speed, now, seed); }

  /** The profile, drawn facing right and mirrored when the animal faces left. What to draw comes from the creature's DATA (its `sprite`). */
  _drawSide(animal, st, speed, now, seed) {
    const ctx = this.g.ctx, def = AnimalDefs[animal.type], spec = def.sprite || {}, scale = spec.scale || 1;
    const impl = CreatureSprites.get(spec.kind || (def.pony ? 'pony' : 'sheep')) || CreatureSprites.get('sheep');
    if (!impl) return;                                                    // (the smooth drawings load a moment after the game starts: Loader)
    ctx.save(); ctx.scale(st.flip * scale, scale);
    impl.draw(this, { animal, def, sprite: spec, phase: st.phase, speed, now, seed, hunting: animal.state === 'chase' });
    ctx.restore();
  }

  /** An enemy's health bar: dark, with a fill that goes green, yellow, red as it loses health. */
  _hpBar(animal, def, cx, cy) {
    const ctx = this.g.ctx, max = AnimalLevels.maxHp(def, animal.level), frac = clamp(animal.hp / max, 0, 1), w = def.boss || (def.sprite && def.sprite.scale >= 2) ? 56 : 34, h = 5, x = Math.round(cx - w / 2), y = Math.round(cy - h / 2);
    ctx.fillStyle = 'rgba(10,18,28,.85)'; ctx.fillRect(x - 1, y - 1, w + 2, h + 2);
    ctx.fillStyle = 'rgba(255,255,255,.12)'; ctx.fillRect(x, y, w, h);
    ctx.fillStyle = frac > 0.6 ? '#5fd068' : frac > 0.3 ? '#f2c230' : '#ff5a4f'; ctx.fillRect(x, y, Math.max(1, Math.round(w * frac)), h);
    ctx.fillStyle = 'rgba(255,255,255,.28)'; ctx.fillRect(x, y, Math.max(1, Math.round(w * frac)), 1);
  }

  /** The level marker beside a name (AnimalLevels.marker): one or two triangles (up = stronger than you, down = weaker), a diamond for even, a skull for far beyond you. Drawn into `c` at (x, y), 12 px wide. */
  static drawMarker(c, m, x, y) {
    c.save(); c.translate(x, y); c.lineJoin = 'round';
    if (m.kind === 'skull') {
      c.fillStyle = m.color; c.beginPath(); c.arc(6, 5.2, 4.8, 0, Math.PI * 2); c.fill(); c.fillRect(3.4, 8, 5.2, 3.6);
      c.fillStyle = '#10202f'; c.beginPath(); c.arc(4.2, 5.2, 1.3, 0, Math.PI * 2); c.arc(7.8, 5.2, 1.3, 0, Math.PI * 2); c.fill(); c.fillRect(5.4, 7.2, 1.2, 1.4); c.fillRect(4.6, 9.4, 0.8, 2); c.fillRect(6.6, 9.4, 0.8, 2);
    } else if (m.kind === 'even') {
      c.fillStyle = m.color; c.beginPath(); c.moveTo(6, 1.5); c.lineTo(10.5, 6); c.lineTo(6, 10.5); c.lineTo(1.5, 6); c.closePath(); c.fill();
    } else {
      const up = m.kind === 'up'; c.fillStyle = m.color; c.strokeStyle = 'rgba(10,18,28,.7)'; c.lineWidth = 1;
      for (let i = 0; i < m.count; i++) {
        const top = m.count === 2 ? (up ? 0.5 + (1 - i) * 5 : 0.5 + i * 5) : 3, a = up ? [6, top, 10.5, top + 4.8, 1.5, top + 4.8] : [1.5, top, 10.5, top, 6, top + 4.8];
        c.beginPath(); c.moveTo(a[0], a[1]); c.lineTo(a[2], a[3]); c.lineTo(a[4], a[5]); c.closePath(); c.stroke(); c.fill();
      }
    }
    c.restore();
  }

  /** Name (for your own animals) and a coloured LEVEL badge: green = easy for you, yellow = even, orange = hard, red = deadly. A wild pony shows its rarity. */
  _nameTag(animal, sx, sy, view, height, st) {
    const def = AnimalDefs[animal.type], lv = animal.level || 1, ref = view ? view.ref : 1, look = def.pony ? this._lookOf(animal, st) : null, foal = animal.foal > 0;
    let m = st.tag;                                                                                   // (what the tag says and looks like, worked out again only when something on it changes)
    if (!m || m.type !== animal.type || m.lv !== lv || m.ref !== ref || m.seen !== !!view || m.look !== look || m.foal !== foal || m.owner !== animal.owner || m.captor !== animal.captor || m.main !== animal.main || m.leashed !== animal.leashed || SpriteCache.widths.get(m.wk) !== m.tw0)
      m = st.tag = this._tagOf(animal, def, lv, ref, look, foal, view);
    const y = sy - height + SpriteCache.liftTag(sx, sy - height - 7, m.width, 14);
    PixelPony.stamp(this.g.ctx, m, m.width, 14, m.width / 2, 7, sx, y);                              // (the tag is painted once, then stamped: on the Pixi backend, a sprite of it)
  }
  _tagOf(animal, def, lv, ref, look, foal, view) {
    const mine = !!(animal.owner || animal.captor), rarity = look ? look.rarity : rarityOf(def.rarity);
    let label = '';
    const boss = def.boss ? '\u2605 ' : '';
    if (mine) label = animal.captor ? '\u2022 ' + look.name + ' ' + PonyLook.sexInfo(look.sex).symbol + ' (wild)' : (animal.main ? '\u2605 ' : animal.leashed ? '\u2665 ' : '') + (look ? look.name + ' ' + PonyLook.sexInfo(look.sex).symbol : def.name);
    else label = boss + (rarity.order ? rarity.name + ' ' : '') + (look ? `${look.variantName} ${def.name} ${PonyLook.sexInfo(look.sex).symbol}` : def.name);
    if (def.shifter && animal.look) label = 'Stranger Pony';                                  // (a disguised shapeshifter: it does not give itself away)
    if (foal) label += typeof Barns !== 'undefined' && Barns.YOUNG[animal.type] ? ` (${Barns.YOUNG[animal.type]})` : typeof RANCH !== 'undefined' && RANCH.kinds[animal.type] ? ` (${RANCH.kinds[animal.type].young.toLowerCase()})` : ' (foal)';   // (young livestock: a chick, lamb or kid, townRanch.js)
    const tamed = def.pony && !!animal.owner && !animal.captor, tm = tamed ? 13 : 0;                              // a tamed pony wears a little heart badge on its tag
    const threat = AnimalLevels.threat(lv, ref), color = { easy: '#8be28b', even: '#ffe08a', hard: '#ffab6b', deadly: '#ff6b6b' }[threat];
    const marker = !mine && (def.hostile || def.boss) && view ? AnimalLevels.marker(lv, view.ref) : null, mw = marker ? 15 : 0;          // enemies: how its level compares with yours
    const font = 'bold 11px Nunito, "Trebuchet MS", sans-serif', badge = 'Lv ' + lv, bw = SpriteCache.textWidth(font, badge) + 8, tw0 = SpriteCache.textWidth(font, label), tw = tw0 + 8, width = tm + mw + tw + bw + 4;
    const textColor = rarity.order ? rarity.color : '#ffd6e8';
    return {
      type: animal.type, lv, ref, seen: !!view, look, foal, owner: animal.owner, captor: animal.captor, main: animal.main, leashed: animal.leashed, wk: font + '|' + label, tw0, width,
      key: `a|${tamed ? 'T' : ''}|${label}|${badge}|${color}|${textColor}|${marker ? marker.kind + marker.count : ''}`,
      paint: g2 => {
        const c = g2.ctx, x0 = -width / 2;
        c.font = font; c.textAlign = 'left'; c.textBaseline = 'middle';
        g2.roundRect(x0, -7, width, 14, 6); c.fillStyle = 'rgba(10,18,28,.62)'; c.fill();
        if (tamed) { c.fillStyle = '#1d120a'; c.fillRect(x0 + 2, -5, 9, 10); c.fillStyle = '#ffd36a'; c.fillRect(x0 + 3, -4, 7, 8); c.fillStyle = '#d6336c'; for (const [hx, hy, hw] of [[4, -3, 2], [7, -3, 2], [4, -2, 5], [4, -1, 5], [5, 0, 3], [6, 1, 1]]) c.fillRect(x0 + hx, hy, hw, 1); }    // (a gold token with a red heart)
        if (marker) AnimalSprite.drawMarker(c, marker, x0 + tm + 2, -6);
        g2.roundRect(x0 + tm + mw + tw + 2, -6, bw, 12, 5); c.fillStyle = color; c.fill();
        c.fillStyle = textColor; c.fillText(label, x0 + tm + mw + 4, 0);
        c.fillStyle = '#10202f'; c.fillText(badge, x0 + tm + mw + tw + 6, 0);
      },
    };
  }

  /** A pony in profile: round head with a big shiny eye, flowing striped mane and tail, a cutie mark on the flank, wings for
   *  pegasi, a horn for unicorns (alicorns have both). Mystical ones sit in a soft glow with drifting sparkles. */
  _pony(animal, phase, speed, now) {
    const g = this.g, ctx = g.ctx, def = AnimalDefs[animal.type], look = PonyLook.describe(animal.look);
    const moving = speed > 0.2, stride = moving ? Math.sin(phase) * 4.5 : 0, bob = moving ? Math.abs(Math.sin(phase)) * 1.3 : Math.sin(now / 700) * 0.5;
    const coat = look.coat, shadeDark = g.shade(coat, 0.8), shadeLight = g.shade(coat, 1.14), manes = look.mane;
    const sway = Math.sin(now / 380) * 2;
    const flying = !!animal.flying, wingScale = flying ? 1.45 : 1;                       // in the air the wings spread wide and beat
    const flapFar = flying ? Math.sin(now / 85) : moving ? Math.sin(now / 70) : Math.sin(now / 500) * 0.35, flapNear = flying ? Math.sin(now / 85 + 0.7) : moving ? Math.sin(now / 70 + 1) : Math.sin(now / 500) * 0.35;

    if (look.glow) this._glow(look.glow, now);                                  // biome ponies shimmer in their own colour
    if (def.mystical) {                                                         // aura + drifting sparkles
      g.ellipse(0, -20, 30, 24, `rgba(255,240,255,${0.10 + 0.04 * Math.sin(now / 500)})`);
      for (let i = 0; i < 4; i++) {
        const a = now / 800 + i * 1.6, x = Math.cos(a) * 25, y = -22 + Math.sin(a * 1.3) * 18, r = 2 + Math.abs(Math.sin(now / 300 + i)) * 1.8;
        this._sparkle(x, y, r, manes[i % manes.length]);
      }
    }
    if (!animal.lift) g.ellipse(1, 3, 20, 7, 'rgba(0,0,0,.24)');                     // (a flying pony's shadow is drawn on the ground by the renderer)

    if (def.wings) this._wing(-1, -26 - bob, shadeDark, manes, flapFar, 0.8 * wingScale);   // far wing
    if (look.accessory === 'flames') this._flames(now, bob, sway);                                  // an ember pony's mane and tail are fire (drawn under the body)

    // tail
    ctx.lineCap = 'round';
    manes.forEach((c, i) => {
      ctx.strokeStyle = c; ctx.lineWidth = 5 - i;
      ctx.beginPath(); ctx.moveTo(-14, -23 - bob); ctx.bezierCurveTo(-24, -27, -28 + i * 2 + sway, -14, -24 + i * 3 + sway * 1.5, -3 + i * 2); ctx.stroke();
    });
    // legs: far pair darker, near pair lighter, dark hooves
    const leg = (x, swing, c) => { ctx.strokeStyle = c; ctx.lineWidth = 4.2; ctx.beginPath(); ctx.moveTo(x, -16 - bob); ctx.lineTo(x + swing, -3); ctx.stroke(); g.ellipse(x + swing, -2, 2.8, 2, '#5a4a52'); };
    leg(6, -stride, shadeDark); leg(-9, stride, shadeDark);
    g.ellipse(0, -20 - bob, 16, 8.5, coat); g.ellipse(2, -16 - bob, 11, 4.2, shadeLight);          // body + belly
    leg(10, stride, coat); leg(-13, -stride, coat);
    this._cutieMark(look.mark, -5, -20 - bob, manes[0]);
    this._bodyAccessory(look.accessory, now, bob, moving, coat);

    // neck, head
    g.polygon([8, -24 - bob, 15, -24 - bob, 23, -34 - bob, 15, -38 - bob], coat);
    manes.forEach((c, i) => {                                                                       // mane down the neck
      ctx.strokeStyle = c; ctx.lineWidth = 5 - i;
      ctx.beginPath(); ctx.moveTo(14 - i * 1.2, -41 - bob); ctx.bezierCurveTo(7 + sway * 0.5, -36, 5 - i, -29, 9 - i * 2, -22 - bob); ctx.stroke();
    });
    g.ellipse(20, -33 - bob, 9, 8, coat);                                                           // head
    g.ellipse(27, -30 - bob, 4.6, 3.6, shadeLight); g.ellipse(29.5, -30.5 - bob, 0.9, 0.9, shadeDark);   // muzzle + nostril
    ctx.strokeStyle = shadeDark; ctx.lineWidth = 1; ctx.beginPath(); ctx.moveTo(27, -27.5 - bob); ctx.quadraticCurveTo(29, -27, 30, -28.5 - bob); ctx.stroke();
    g.ellipse(21.5, -34 - bob, 3.8, 4.6, '#ffffff'); g.ellipse(22.3, -33.6 - bob, 2.8, 3.6, manes[0]);   // big eye
    g.ellipse(22.6, -33.4 - bob, 1.5, 2.3, '#2a1830'); g.ellipse(21.6, -35 - bob, 1.1, 1.1, '#ffffff');
    ctx.strokeStyle = '#2a1830'; ctx.lineWidth = 1.2; ctx.beginPath(); ctx.moveTo(19, -37 - bob); ctx.lineTo(18, -39.5 - bob); ctx.stroke();   // lash
    g.ellipse(24.5, -29.5 - bob, 2, 1.2, 'rgba(255,120,150,.35)');                                  // blush
    g.polygon([14, -39 - bob, 16.5, -47 - bob, 20.5, -40 - bob], coat);                             // ear
    g.polygon([15.5, -40 - bob, 16.8, -45 - bob, 18.5, -41 - bob], 'rgba(240,150,170,.6)');
    manes.forEach((c, i) => {                                                                       // forelock
      ctx.strokeStyle = c; ctx.lineWidth = 4 - i * 0.8;
      ctx.beginPath(); ctx.moveTo(15 + i, -41 - bob); ctx.quadraticCurveTo(20, -43, 25 - i, -36 - bob); ctx.stroke();
    });
    ctx.lineCap = 'butt';

    if (def.horn) this._horn(21, -40 - bob, now, look.accessory === 'crystals');
    this._headAccessory(look.accessory, now, bob);
    if (def.wings) this._wing(1, -26 - bob, shadeLight, manes, flapNear, 1 * wingScale);        // near wing
  }

  _wing(side, y, color, manes, flap, scale) {
    const g = this.g, ctx = g.ctx;
    ctx.save(); ctx.translate(side * 3, y); ctx.scale(scale, scale); ctx.rotate(-0.35 + flap * 0.55);
    g.polygon([0, 0, -6, -16, -18, -24, -27, -19, -20, -13, -24, -8, -15, -5, -9, -1], color);
    ctx.strokeStyle = manes[0]; ctx.lineWidth = 1.4; ctx.beginPath();
    ctx.moveTo(-9, -8); ctx.lineTo(-23, -18); ctx.moveTo(-8, -4); ctx.lineTo(-20, -9); ctx.moveTo(-5, -12); ctx.lineTo(-17, -22); ctx.stroke();
    ctx.restore();
  }

  _horn(x, y, now, crystal) {
    const g = this.g, ctx = g.ctx;
    g.polygon([x - 2.4, y, x + 2.6, y - 0.5, x + 7, y - 14], crystal ? '#bff3ff' : '#f6d56f');       // a crystal pony's horn is a gem
    ctx.strokeStyle = 'rgba(180,130,30,.6)'; ctx.lineWidth = 1; ctx.beginPath();
    for (let i = 1; i < 4; i++) { ctx.moveTo(x - 2 + i * 1.1, y - i * 3.2); ctx.lineTo(x + 3 + i * 0.9, y - i * 3.6 - 0.8); }
    ctx.stroke();
    this._sparkle(x + 7, y - 16, 2.5 + Math.abs(Math.sin(now / 250)) * 2, '#fff2a8');
  }

  /** The painter of a glow ('g': _glow at breathing step j of -16..16) or a mystical aura ('a': the ellipse at step j of -8..8) in a colour, centred on the
   *  hooves, as PixelPony.put wants it: { key, paint }, made once. The paint is the live drawing's own, so the picture is the same. */
  _haloOf(kind, color, j) {
    const m = this.halos || (this.halos = new Map()), k = kind + color; let row = m.get(k);
    if (!row) { if (m.size > 400) m.clear(); row = []; m.set(k, row); }
    return row[j + 16] || (row[j + 16] = kind === 'g'
      ? { key: 'halo|g|' + color + '|' + j, paint: g => { const c = g.ctx, pulse = 0.5 + 0.5 * j / 16, grad = c.createRadialGradient(4, -22, 4, 4, -22, 40); grad.addColorStop(0, this._rgba(color, 0.30 + 0.12 * pulse)); grad.addColorStop(1, this._rgba(color, 0)); c.fillStyle = grad; c.beginPath(); c.ellipse(4, -22, 40, 32, 0, 0, Math.PI * 2); c.fill(); } }
      : { key: 'halo|a|' + color + '|' + j, paint: g => g.ellipse(0, -22, 30, 24, this._rgba(color, 0.10 + 0.04 * j / 8)) });
  }
  /** A soft coloured glow all round the pony. */
  _glow(color, now) {
    const ctx = this.g.ctx, pulse = 0.5 + 0.5 * Math.round(Math.sin(now / 650) * 16) / 16;   // (in 33 steps, too small to see: the Pixi backend then finds each step's picture again instead of painting a new one every frame)
    const grad = ctx.createRadialGradient(4, -22, 4, 4, -22, 40); grad.addColorStop(0, this._rgba(color, 0.30 + 0.12 * pulse)); grad.addColorStop(1, this._rgba(color, 0));
    ctx.fillStyle = grad; ctx.beginPath(); ctx.ellipse(4, -22, 40, 32, 0, 0, Math.PI * 2); ctx.fill();
  }
  _rgba(hex, a) {
    const m = this.rgbas || (this.rgbas = new Map()); let row = m.get(hex); if (!row) { if (m.size > 300) m.clear(); row = new Map(); m.set(hex, row); }   // (made once per colour and opacity: the glows ask every frame)
    let c = row.get(a); if (c === undefined) { const n = parseInt(hex.slice(1), 16); c = `rgba(${n >> 16},${(n >> 8) & 255},${n & 255},${a})`; if (row.size < 200) row.set(a, c); }
    return c;
  }

  /** Ember ponies: a mane and tail of licking flames. */
  _flames(now, bob, sway) {
    const g = this.g, ctx = g.ctx, flick = i => Math.sin(now / 90 + i * 1.7);
    const flame = (x, y, h, w, i) => {                                                    // one flame: orange body, yellow core
      const lean = flick(i) * 2.2 + sway * 0.4;
      for (const [k, col] of [[1, '#ff6a00'], [0.62, '#ffb300'], [0.3, '#fff3a0']]) {
        ctx.fillStyle = col; ctx.globalAlpha = 0.92; ctx.beginPath(); ctx.moveTo(x - w * k, y);
        ctx.quadraticCurveTo(x - w * k * 0.7, y - h * k * 0.55, x + lean * k, y - h * k); ctx.quadraticCurveTo(x + w * k * 0.7, y - h * k * 0.5, x + w * k, y); ctx.closePath(); ctx.fill();
      }
      ctx.globalAlpha = 1;
    };
    for (let i = 0; i < 5; i++) flame(-15 - i * 2.4 + sway * 0.2, -22 + i * 4.2 - bob, 11 + (i % 2) * 4, 3.2, i);        // tail
    for (let i = 0; i < 4; i++) flame(12 - i * 1.5, -30 - i * 1.2 - bob, 10 + (i % 2) * 4, 3, i + 5);                    // neck mane
    for (let i = 0; i < 3; i++) { const t = ((now / 700) + i / 3) % 1; this.g.ellipse(-18 + Math.sin(i * 2 + now / 400) * 5, -26 - t * 26, 1.3, 1.3, `rgba(255,${160 + i * 30},60,${(1 - t).toFixed(2)})`); }   // rising embers
  }

  /** Effects drawn over the body: gem shards, stars, leaves, bubbles, dust, frost. */
  _bodyAccessory(kind, now, bob, moving, coat) {
    if (!kind) return;
    const g = this.g, ctx = g.ctx;
    if (kind === 'crystals') {
      [[-9, -28, '#8ef0ff'], [-2, -29.5, '#c7a8ff'], [5, -28.5, '#8ef0ff'], [-14, -22, '#bff3ff']].forEach(([x, y, c], i) => {
        const tw = 0.7 + 0.3 * Math.sin(now / 300 + i * 2); ctx.globalAlpha = 0.9;
        g.polygon([x - 2.2, y - bob + 2, x, y - bob - 6 * tw, x + 2.2, y - bob + 2], c); g.polygon([x, y - bob - 6 * tw, x + 2.2, y - bob + 2, x + 0.4, y - bob + 2], 'rgba(255,255,255,.55)'); ctx.globalAlpha = 1;
      });
      this._sparkle(-22, -8, 1.6 + Math.abs(Math.sin(now / 280)) * 1.4, '#e0f9ff');
    } else if (kind === 'stars') {
      for (let i = 0; i < 8; i++) { const a = 0.35 + 0.65 * Math.abs(Math.sin(now / 520 + i * 1.3)); ctx.globalAlpha = a; this.g.ellipse(-12 + (i * 5.3) % 24, -26 + ((i * 7) % 11) - bob, 1 + (i % 3) * 0.45, 1 + (i % 3) * 0.45, '#ffffff'); }
      ctx.globalAlpha = 1; this._sparkle(-4 + Math.sin(now / 700) * 6, -33 - bob, 1.6 + Math.abs(Math.sin(now / 340)), '#fff5b0');
    } else if (kind === 'leaves') {
      g.ellipse(-2, -27.5 - bob, 8, 2.6, 'rgba(60,110,55,.85)'); g.ellipse(2, -28.5 - bob, 4, 1.6, 'rgba(110,160,80,.9)');           // moss on the back
      [[-8, -29], [3, -30], [11, -33]].forEach(([x, y], i) => { ctx.save(); ctx.translate(x, y - bob); ctx.rotate(-0.6 + i * 0.5 + Math.sin(now / 600 + i) * 0.1); g.ellipse(0, -3, 1.9, 4.4, i % 2 ? '#5fae4e' : '#3f8a3c'); ctx.restore(); });
    } else if (kind === 'bubbles') {
      for (let i = 0; i < 4; i++) { const t = ((now / 1800) + i * 0.25) % 1; ctx.strokeStyle = `rgba(210,250,255,${(0.8 * (1 - t)).toFixed(2)})`; ctx.lineWidth = 1; ctx.beginPath(); ctx.arc(-10 + i * 7 + Math.sin(now / 500 + i) * 2, -14 - t * 26, 1.8 + (i % 2) * 1.2, 0, Math.PI * 2); ctx.stroke(); }
    } else if (kind === 'dust' && moving) {
      for (let i = 0; i < 4; i++) { const t = ((now / 500) + i * 0.25) % 1; this.g.ellipse(-16 - t * 14, -4 - t * 5, 2.4 + t * 3, 1.6 + t * 2, `rgba(225,195,140,${(0.55 * (1 - t)).toFixed(2)})`); }
    } else if (kind === 'frost') {
      for (let i = 0; i < 4; i++) { const t = ((now / 2200) + i * 0.25) % 1; ctx.globalAlpha = 1 - t; this.g.ellipse(-14 + i * 9 + Math.sin(now / 600 + i) * 2, -40 + t * 36, 1.2, 1.2, '#ffffff'); }
      ctx.globalAlpha = 1; this._sparkle(-22, -5 - bob, 1.3 + Math.abs(Math.sin(now / 300)) * 1.2, '#e6f4ff'); this._sparkle(8, -30 - bob, 1.1 + Math.abs(Math.sin(now / 410)), '#ffffff');
    }
  }

  /** Effects drawn on the head: the Blossom pony's flower crown. */
  _headAccessory(kind, now, bob) {
    if (kind !== 'crown') return;
    const g = this.g, ctx = g.ctx, cols = ['#ff7eb6', '#ffffff', '#ffd54f', '#ff9ec7', '#ffffff'];
    [[13.5, -40.5], [16.8, -43.6], [20.6, -43.4], [24, -40.4], [10, -36]].forEach(([x, y, ], i) => {
      for (let k = 0; k < 5; k++) { const a = k * Math.PI * 0.4 + now / 3000; g.ellipse(x + Math.cos(a) * 2, y - bob + Math.sin(a) * 2, 1.5, 1.5, cols[i % cols.length]); }
      g.ellipse(x, y - bob, 1.2, 1.2, '#f9a825');
    });
    for (let i = 0; i < 2; i++) { const t = ((now / 2400) + i * 0.5) % 1; ctx.globalAlpha = 1 - t; g.ellipse(14 + i * 9 + Math.sin(now / 500 + i * 3) * 3, -42 - bob + t * 40, 1.8, 1, '#ffb3d1'); }     // drifting petals
    ctx.globalAlpha = 1;
  }

  /** The symbol on a pony's flank. */
  _sparkle(x, y, r, color) {
    const ctx = this.g.ctx;
    ctx.fillStyle = color; ctx.globalAlpha = 0.85; ctx.beginPath();
    ctx.moveTo(x, y - r * 2); ctx.lineTo(x + r * 0.5, y - r * 0.5); ctx.lineTo(x + r * 2, y); ctx.lineTo(x + r * 0.5, y + r * 0.5);
    ctx.lineTo(x, y + r * 2); ctx.lineTo(x - r * 0.5, y + r * 0.5); ctx.lineTo(x - r * 2, y); ctx.lineTo(x - r * 0.5, y - r * 0.5); ctx.closePath(); ctx.fill();
    ctx.globalAlpha = 1;
  }

  /** The symbol on a pony's flank. */
  _cutieMark(kind, x, y, color) {
    const g = this.g, ctx = g.ctx;
    ctx.fillStyle = color; ctx.strokeStyle = color; ctx.lineWidth = 1.4;
    ctx.beginPath();
    switch (kind) {
      case 'star': for (let i = 0; i < 10; i++) { const a = -Math.PI / 2 + i * Math.PI / 5, r = i % 2 ? 2 : 4.4; ctx.lineTo(x + Math.cos(a) * r, y + Math.sin(a) * r); } ctx.closePath(); ctx.fill(); break;
      case 'heart': ctx.moveTo(x, y + 4); ctx.bezierCurveTo(x - 6, y - 1, x - 3, y - 5, x, y - 2); ctx.bezierCurveTo(x + 3, y - 5, x + 6, y - 1, x, y + 4); ctx.fill(); break;
      case 'flower': for (let i = 0; i < 5; i++) { const a = i * Math.PI * 0.4; ctx.moveTo(x + Math.cos(a) * 3.2 + 1.8, y + Math.sin(a) * 3.2); ctx.arc(x + Math.cos(a) * 3.2, y + Math.sin(a) * 3.2, 1.8, 0, Math.PI * 2); } ctx.fill(); g.ellipse(x, y, 1.4, 1.4, '#fff3b0'); break;
      case 'moon': ctx.arc(x, y, 4, 0.5, Math.PI * 2 - 0.5); ctx.arc(x + 1.8, y, 3.2, Math.PI * 2 - 0.9, 0.9, true); ctx.fill(); break;
      case 'cloud': ctx.arc(x - 2.4, y + 1, 2.2, 0, Math.PI * 2); ctx.arc(x + 0.4, y - 0.8, 2.8, 0, Math.PI * 2); ctx.arc(x + 3, y + 1, 2.2, 0, Math.PI * 2); ctx.fill(); break;
      case 'apple': ctx.arc(x, y + 1, 3.6, 0, Math.PI * 2); ctx.fill(); ctx.strokeStyle = '#3f7a3a'; ctx.beginPath(); ctx.moveTo(x, y - 2); ctx.lineTo(x + 1.5, y - 4.5); ctx.stroke(); break;
      case 'leaf': ctx.moveTo(x - 4, y + 3); ctx.quadraticCurveTo(x - 3, y - 4, x + 4, y - 4); ctx.quadraticCurveTo(x + 3, y + 3, x - 4, y + 3); ctx.fill(); ctx.strokeStyle = 'rgba(255,255,255,.55)'; ctx.beginPath(); ctx.moveTo(x - 3, y + 2); ctx.lineTo(x + 2, y - 2.5); ctx.stroke(); break;
      case 'sun': ctx.arc(x, y, 2.4, 0, Math.PI * 2); ctx.fill(); ctx.beginPath(); for (let i = 0; i < 8; i++) { const a = i * Math.PI / 4; ctx.moveTo(x + Math.cos(a) * 3.4, y + Math.sin(a) * 3.4); ctx.lineTo(x + Math.cos(a) * 5, y + Math.sin(a) * 5); } ctx.stroke(); break;
      case 'flame': ctx.moveTo(x, y - 5); ctx.bezierCurveTo(x + 4, y - 1, x + 4.5, y + 3, x, y + 4.5); ctx.bezierCurveTo(x - 4.5, y + 3, x - 3, y - 1, x, y - 5); ctx.fill(); ctx.fillStyle = 'rgba(255,255,255,.55)'; ctx.beginPath(); ctx.ellipse(x, y + 2, 1.3, 2, 0, 0, Math.PI * 2); ctx.fill(); break;
      case 'sparkle': for (let i = 0; i < 10; i++) { const a = -Math.PI / 2 + i * Math.PI / 5, r = i % 2 ? 1.7 : 3.6; ctx.lineTo(x - 1 + Math.cos(a) * r, y + 1 + Math.sin(a) * r); } ctx.fill(); ctx.beginPath(); for (const [dx, dy] of [[3.6, -3.6], [4.2, 1.2], [-4.4, -3], [1.6, 4.6]]) { ctx.moveTo(x + dx - 1.1, y + dy); ctx.lineTo(x + dx, y + dy - 1.1); ctx.lineTo(x + dx + 1.1, y + dy); ctx.lineTo(x + dx, y + dy + 1.1); } ctx.fill(); break;
      case 'bolt': ctx.arc(x - 1, y - 2.2, 2.6, 0, Math.PI * 2); ctx.arc(x + 2.4, y - 1.6, 2.2, 0, Math.PI * 2); ctx.fill(); ctx.beginPath(); ctx.fillStyle = '#ffe94d'; ctx.moveTo(x + 1.6, y - 1.4); ctx.lineTo(x - 2.4, y + 1.2); ctx.lineTo(x - 0.2, y + 1.4); ctx.lineTo(x - 1.8, y + 5); ctx.lineTo(x + 3, y + 0.6); ctx.lineTo(x + 0.8, y + 0.4); ctx.closePath(); ctx.fill(); break;
      case 'gems': for (const [dx, dy, s] of [[0, -2.4, 2.8], [-3, 2, 2.2], [3, 2, 2.2]]) { ctx.moveTo(x + dx - s, y + dy - s * 0.25); ctx.lineTo(x + dx - s * 0.5, y + dy - s); ctx.lineTo(x + dx + s * 0.5, y + dy - s); ctx.lineTo(x + dx + s, y + dy - s * 0.25); ctx.lineTo(x + dx, y + dy + s); ctx.closePath(); } ctx.fill(); ctx.strokeStyle = 'rgba(255,255,255,.75)'; ctx.lineWidth = 0.7; ctx.stroke(); break;
      case 'balloons': for (const [dx, dy, col] of [[-2.6, -1.8, color], [2.6, -1.8, '#ffe14a'], [0, 0.8, '#6ad7ff']]) { ctx.beginPath(); ctx.fillStyle = col; ctx.ellipse(x + dx, y + dy, 2.5, 3, 0, 0, Math.PI * 2); ctx.fill(); ctx.beginPath(); ctx.strokeStyle = 'rgba(60,40,50,.8)'; ctx.lineWidth = 0.6; ctx.moveTo(x + dx, y + dy + 3); ctx.lineTo(x, y + 5); ctx.stroke(); } break;
      case 'butterflies': for (const [dx, dy, s] of [[0, -2.8, 1.5], [-3.4, 2, 1.2], [3.4, 2, 1.2]]) { ctx.moveTo(x + dx, y + dy); ctx.ellipse(x + dx - s * 1.1, y + dy - s * 0.6, s * 1.3, s * 1, -0.5, 0, Math.PI * 2); ctx.moveTo(x + dx, y + dy); ctx.ellipse(x + dx + s * 1.1, y + dy - s * 0.6, s * 1.3, s * 1, 0.5, 0, Math.PI * 2); ctx.moveTo(x + dx, y + dy); ctx.ellipse(x + dx - s * 0.7, y + dy + s * 0.8, s * 0.9, s * 0.7, 0.5, 0, Math.PI * 2); ctx.moveTo(x + dx, y + dy); ctx.ellipse(x + dx + s * 0.7, y + dy + s * 0.8, s * 0.9, s * 0.7, -0.5, 0, Math.PI * 2); } ctx.fill(); break;
      case 'apples': for (const [dx, dy] of [[0, -2.2], [-3, 2], [3, 2]]) { ctx.beginPath(); ctx.fillStyle = color; ctx.arc(x + dx, y + dy + 0.6, 2.7, 0, Math.PI * 2); ctx.fill(); ctx.beginPath(); ctx.strokeStyle = '#3f7a3a'; ctx.lineWidth = 0.9; ctx.moveTo(x + dx, y + dy - 1.8); ctx.lineTo(x + dx + 1, y + dy - 3.6); ctx.stroke(); } break;
      case 'snow': for (let i = 0; i < 3; i++) { const a = i * Math.PI / 3; ctx.moveTo(x + Math.cos(a) * 4.4, y + Math.sin(a) * 4.4); ctx.lineTo(x - Math.cos(a) * 4.4, y - Math.sin(a) * 4.4); } ctx.stroke(); break;
      case 'gem': ctx.moveTo(x - 4, y - 1); ctx.lineTo(x - 2, y - 4); ctx.lineTo(x + 2, y - 4); ctx.lineTo(x + 4, y - 1); ctx.lineTo(x, y + 4.5); ctx.closePath(); ctx.fill(); ctx.strokeStyle = 'rgba(255,255,255,.7)'; ctx.beginPath(); ctx.moveTo(x - 4, y - 1); ctx.lineTo(x + 4, y - 1); ctx.moveTo(x - 2, y - 4); ctx.lineTo(x, y + 4.5); ctx.moveTo(x + 2, y - 4); ctx.lineTo(x, y + 4.5); ctx.stroke(); break;
      case 'drop': ctx.moveTo(x, y - 4.5); ctx.bezierCurveTo(x + 4.5, y + 1, x + 3, y + 4.5, x, y + 4.5); ctx.bezierCurveTo(x - 3, y + 4.5, x - 4.5, y + 1, x, y - 4.5); ctx.fill(); break;
      default: ctx.arc(x - 1.8, y + 2.4, 1.9, 0, Math.PI * 2); ctx.fill(); ctx.beginPath(); ctx.moveTo(x - 0.2, y + 2.2); ctx.lineTo(x - 0.2, y - 4.5); ctx.lineTo(x + 3, y - 3); ctx.stroke();   // a music note
    }
  }

}

/** A world facing angle that shows each screen direction (for portraits and the editor's previews). */
const FACING_FOR_DIR = Object.freeze({ right: Math.PI / 4 - Math.PI / 2, left: Math.PI * 3 / 4, up: -Math.PI * 3 / 4, down: Math.PI / 4 });

/** Draws one animal into a small canvas (the Pony Book portraits, the editor). `dir` picks the screen direction. */
function renderAnimalPortrait(canvas, type, look, dir = 'right', opts = {}) {
  const ctx = canvas.getContext('2d'), sprite = new AnimalSprite(new Gfx(ctx));
  ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.clearRect(0, 0, canvas.width, canvas.height);
  const scale = canvas.height / 70;
  ctx.setTransform(scale, 0, 0, scale, canvas.width / 2 - 2 * scale, canvas.height - 6 * scale);
  const facing = dir === 'right' ? 0 : FACING_FOR_DIR[dir];
  if (dir === 'up' || dir === 'down') sprite.state.portrait = { phase: 0, last: 1234, flip: 1 };          // (front / back views stand in as the profile facing right)
  sprite.draw({ type, look, facing, vx: 0, vy: 0, owner: '', state: 'idle' }, 'portrait', 0, 0, 1234, null, opts);
  ctx.setTransform(1, 0, 0, 1, 0, 0);
}
