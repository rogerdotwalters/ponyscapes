'use strict';
/* CLIENT - THE HELPER FRIEND: Twinkle, a little pixel fairy who flies beside your pony and always has an idea of something fun to do next, for
 * players too small to read a quest log (the game is for 4 to 6 year olds first).
 *   - An idea is one simple thing (IDEAS below): hug your pony, look after it (careGamesUI.js), say hello to a villager, pick an apple, give your pony a snack, catch a butterfly or
 *     a sheep, visit the barn, the critter house, the farm stand or your house. Twinkle says it out loud (readAloud.js) and shows it on a small
 *     card at the top of the screen (tap it to hear it again, or the arrow button for another idea).
 *   - Where it can, she points the way: sparkle dots from your pony towards it, and a bouncing arrow over it once it is on the screen.
 *   - When you do it (the game's own events: 'friend', 'gain', 'netted', 'caught', 'enteredBuilding'... or simply arriving), a burst of stars, "Yay!",
 *     and a star for you. A new idea comes a few seconds later. The first time round she goes through the ideas in order, then picks at random.
 *   - A FULL BAG comes first, whatever she was on: "Your bag is full! Let's take your things home to your chest", with the way to your house and,
 *     once inside, to the chest (an arrow over it). Done when the bag has room again ("Put all away" at the chest: homeCrafts.js).
 * Everything here is on your own screen only; the stars and the ideas done are kept in this browser (Stickers.js shows them). Options > For me >
 * Helper friend turns her off. */
const HelperFriend = (() => {
  const KEY = 'ponyscapes.helper', ON_KEY = 'ponyscapes.helperOn';
  const load = () => { try { const v = JSON.parse(localStorage.getItem(KEY) || '{}'); return { done: Array.isArray(v.done) ? v.done.filter(x => typeof x === 'string').slice(0, 200) : [], stars: Number.isFinite(v.stars) ? Math.max(0, Math.floor(v.stars)) : 0, count: v.count && typeof v.count === 'object' ? v.count : {} }; } catch (e) { return { done: [], stars: 0, count: {} }; } };
  const save = st => { try { localStorage.setItem(KEY, JSON.stringify(st)); } catch (e) { /* this browser keeps nothing */ } };
  const mine = game => Object.values(game.latestAnimals ? game.latestAnimals() : {});
  const near = (game, list) => { const L = game.local; let best = null, bd = Infinity; for (const a of list) { const d = Math.hypot(a.x - L.x, a.y - L.y); if (d < bd) { bd = d; best = a; } } return best; };
  const overworld = game => !game.grid;
  const has = (game, test) => { try { return game.inventory.slots.some(s => s && test(s.id)); } catch (e) { return false; } };
  /** The nearest ripe apple tree within 18 tiles (looked up at most every two seconds). */
  let treeMemo = null;
  function appleTree(game) {
    const L = game.local, t = performance.now();
    if (treeMemo && t - treeMemo.at < 2000) return treeMemo.tree;
    let best = null, bd = Infinity;
    const map = game.map, R = 18, cx = Math.floor(L.x), cy = Math.floor(L.y);
    if (map && map.peekPropAt) for (let dy = -R; dy <= R; dy++) for (let dx = -R; dx <= R; dx++) {
      const p = map.peekPropAt(cx + dx, cy + dy);
      if (p && p.t === 'tree' && p.alive && p.forage === 'apple_tree' && p.ripe !== false) { const d = dx * dx + dy * dy; if (d < bd) { bd = d; best = { x: p.x, y: p.y }; } }
    }
    treeMemo = { at: t, tree: best };
    return best;
  }
  const door = id => { const s = typeof BuildingSites !== 'undefined' && BuildingSites.list.find(q => q.id === id); return s ? { x: s.frontX + 0.5, y: s.frontY + 0.3 } : null; };
  const isPony = a => AnimalDefs[a.type] && AnimalDefs[a.type].pony;
  /** Is the bag full (every bag slot taken, the pockets aside)? */
  const bagFull = g => { try { const s = g.inventory.slots; let free = 0; for (let i = Bags.BELT; i < s.length; i++) if (!s[i]) free++; return s.length > Bags.BELT && free === 0; } catch (e) { return false; } };
  /** Where to take a full bag: inside a room, its chest; outside, your house's front door. */
  function chestWay(g) {
    if (g.map && g.map.kind === 'room') {
      const f = g.map.plan && g.map.plan.layout && g.map.plan.layout.furniture.find(q => { const d = FurnitureDefs.get(q.id); return d && d.container && !d.desk; });
      return f ? { x: f.x + f.w / 2, y: f.y + f.h / 2 } : null;
    }
    return typeof Village !== 'undefined' ? { x: (Village.home.x0 + Village.home.x1) / 2 + 0.5, y: Village.home.y1 + 1.4 } : null;
  }

  /** The ideas. can: is it possible now; target: where to point (or null); done: does this game event finish it (or arrive: being there does). */
  const IDEAS = [
    { id: 'full', icon: '\u{1F392}', urgent: true, say: 'Your bag is full! Let\u2019s take your things home to your chest.',
      can: bagFull, target: chestWay, finished: g => !bagFull(g) },
    { id: 'hug', icon: '\u{1F496}', say: 'Let\u2019s give your pony a hug! Walk up to your pony and tap it.',
      can: g => mine(g).some(a => a.owner === g.myId && isPony(a)), target: g => near(g, mine(g).filter(a => a.owner === g.myId && isPony(a))),
      done: (g, e) => (e.type === 'animalReact' && e.to === g.myId) || (e.type === 'friend' && e.to === g.myId && (g.latestAnimals()[e.id] || {}).owner === g.myId) },
    { id: 'hello', icon: '\u{1F44B}', say: 'Say hello to a pony in the village! Walk up to them and tap them.',
      can: g => overworld(g) && Object.keys(g.npcs || {}).length > 0, target: g => near(g, Object.values(g.npcs || {})),
      done: (g, e) => e.type === 'friend' && e.to === g.myId && !!(g.npcs || {})[e.id] },
    { id: 'apple', icon: '\u{1F34E}', say: 'Pick a yummy apple from a tree! Walk to the tree and tap it.',
      can: g => overworld(g) && !!appleTree(g), target: appleTree,
      done: (g, e) => e.type === 'gain' && e.to === g.myId && ItemDB.isApple(e.item) },
    { id: 'snack', icon: '\u{1F955}', say: 'Your pony is hungry! Hold an apple and tap your pony to give it a snack.',
      can: g => has(g, ItemDB.isApple) && mine(g).some(a => a.owner === g.myId && isPony(a)), target: g => near(g, mine(g).filter(a => a.owner === g.myId && isPony(a))),
      done: (g, e) => (e.type === 'apple' && e.to === g.myId) || (e.type === 'animalReact' && e.to === g.myId && e.mood === 'feed') },
    { id: 'care', icon: '\u{1F496}', say: 'Your pony wants some love! Stand next to your pony and press the Care button.',
      can: g => typeof CareGamesUI !== 'undefined' && mine(g).some(a => a.owner === g.myId && isPony(a)), target: g => near(g, mine(g).filter(a => a.owner === g.myId && isPony(a))),
      done: (g, e) => e.type === 'ponyCared' && e.to === g.myId },
    { id: 'barn', icon: '\u{1F437}', say: 'Let\u2019s visit the barn and meet the animals!',
      can: overworld, target: () => door('village_barn'), done: (g, e) => e.type === 'enteredBuilding' && e.to === g.myId && e.building === 'village_barn' },
    { id: 'butterfly', icon: '\u{1F98B}', say: 'Catch a butterfly! Hold your bug net and swing it right beside a butterfly.',
      can: g => has(g, id => id === 'bug_net') && mine(g).some(a => a.type === 'butterfly' && !a.owner), target: g => near(g, mine(g).filter(a => a.type === 'butterfly' && !a.owner)),
      done: (g, e) => e.type === 'netted' && e.to === g.myId },
    { id: 'critters', icon: '\u{1F98E}', say: 'Visit the Critter House to see the lizards and frogs!',
      can: overworld, target: () => door('critter_house'), done: (g, e) => e.type === 'enteredBuilding' && e.to === g.myId && e.building === 'critter_house' },
    { id: 'sheep', icon: '\u{1F411}', say: 'Catch a sheep with your lasso! Hold the lasso and throw it at a sheep.',
      can: g => mine(g).some(a => a.type === 'sheep' && !a.owner), target: g => near(g, mine(g).filter(a => a.type === 'sheep' && !a.owner)),
      done: (g, e) => (e.type === 'caught' || e.type === 'tamed') && e.to === g.myId },
    { id: 'stand', icon: '\u{1F9FA}', say: 'Go and see the farm stand by the road. It sells eggs and milk!',
      can: g => overworld(g) && typeof FarmStand !== 'undefined', target: () => FarmStand.spot().front, arrive: 1.8 },
    { id: 'home', icon: '\u{1F3E0}', say: 'Let\u2019s go to your house!',
      can: g => overworld(g) && typeof Village !== 'undefined', target: () => ({ x: (Village.home.x0 + Village.home.x1) / 2 + 0.5, y: Village.home.y1 + 1.4 }), arrive: 2.2 }
  ];

  let game = null, st = load(), cur = null, nextAt = 0, celebrateUntil = 0, card = null, fairy = null, lastIdea = '', remindAt = 0, fx = null;
  const api = {
    IDEAS,
    get on() { try { return localStorage.getItem(ON_KEY) !== '0'; } catch (e) { return true; } },
    set on(v) { try { localStorage.setItem(ON_KEY, v ? '1' : '0'); } catch (e) { /* kept for this visit only */ } if (!v) { cur = null; api._card(); } else nextAt = performance.now() + 1500; },
    get stars() { return st.stars; },
    get done() { return st.done.slice(); },
    get current() { return cur && cur.id; },
    attach(g) {
      game = g; nextAt = performance.now() + 6000;
      card = document.createElement('div'); card.id = 'helperCard'; card.hidden = true;
      card.innerHTML = '<span class="hfFairy">\u{1F9DA}</span><span class="hfIcon"></span><span class="hfText"></span><button type="button" class="hfAgain" aria-label="Say it again">\u{1F50A}</button><button type="button" class="hfNext" aria-label="Another idea">\u{1F500}</button><span class="hfStars"></span>';
      document.body.appendChild(card);
      card.querySelector('.hfAgain').addEventListener('click', e => { e.stopPropagation(); if (cur) ReadAloud.say(cur.say, { now: true, force: true }); });
      card.querySelector('.hfNext').addEventListener('click', e => { e.stopPropagation(); api.pick(true); });
      card.addEventListener('click', () => { if (cur) ReadAloud.say(cur.say, { now: true, force: true }); });
      const watch = ['animalReact', 'friend', 'gain', 'apple', 'enteredBuilding', 'netted', 'caught', 'tamed', 'ponyCared'];
      for (const type of watch) g.events.on(type, e => api.event(Object.assign({ type }, e)));
      setInterval(() => api.tick(), 400);
    },
    /** A new idea: the next one not yet done (the first time round), else any but the last; skip: the child asked for another. */
    pick(skip) {
      if (!game || !api.on) return;
      const possible = IDEAS.filter(i => { try { return i.can(game) && (!skip || !cur || i.id !== cur.id); } catch (e) { return false; } });
      if (!possible.length) { cur = null; nextAt = performance.now() + 8000; api._card(); return; }
      const urgent = possible.find(i => i.urgent);
      if (urgent) { cur = urgent; lastIdea = cur.id; remindAt = performance.now() + 45000; ReadAloud.say(cur.say, { now: true }); api._card(); return; }
      const fresh = possible.filter(i => !st.done.includes(i.id));
      const pool = fresh.length ? fresh.slice(0, 1) : possible.filter(i => i.id !== lastIdea);
      cur = (pool.length ? pool : possible)[Math.floor(Math.random() * (pool.length ? pool.length : possible.length))];
      lastIdea = cur.id; remindAt = performance.now() + 75000;
      ReadAloud.say(cur.say, { now: true });
      api._card();
    },
    /** A game event: does it finish the idea? */
    event(e) {
      if (!cur || !game || celebrateUntil > performance.now()) return;
      let ok = false; try { ok = !!(cur.done && cur.done(game, e)); } catch (err) { ok = false; }
      if (ok) api._yay();
    },
    tick() {
      if (!game || !card) return;
      const t = performance.now();
      if (!api.on) { if (!card.hidden) card.hidden = true; return; }
      if (celebrateUntil < t && bagFull(game) && (!cur || cur.id !== 'full')) api.pick();                // (a full bag comes first)
      if (cur && cur.finished && celebrateUntil < t && cur.finished(game)) { api._yay(); return; }
      if (cur && cur.arrive && celebrateUntil < t) {
        const p = api._target(); if (p && Math.hypot(p.x - game.local.x, p.y - game.local.y) < cur.arrive) api._yay();
      }
      if (cur && celebrateUntil < t) { let can = true; try { can = cur.can(game); } catch (e) { can = false; } if (!can && !cur.target(game)) { cur = null; nextAt = t + 3000; } }
      if (!cur && t >= nextAt && celebrateUntil < t) api.pick();
      if (cur && t > remindAt) { remindAt = t + 75000; ReadAloud.say(cur.say); }
      const busy = [...document.querySelectorAll('[id$="Panel"]:not([hidden]), #lobby:not([hidden])')].some(el => el.offsetParent !== null && el.getBoundingClientRect().width > 40);   // (a window is open: Twinkle waits)
      card.hidden = busy || (!cur && celebrateUntil < t);
    },
    _target() { if (!cur || !game || !cur.target) return null; try { const p = cur.target(game); return p && Number.isFinite(p.x) ? p : null; } catch (e) { return null; } },
    _yay() {
      const t = performance.now(), L = game.local;
      st.stars++; st.count[cur.id] = (st.count[cur.id] || 0) + 1; if (!st.done.includes(cur.id)) st.done.push(cur.id); save(st);
      celebrateUntil = t + 3500; nextAt = t + 7000;
      if (fx) { fx._burst(L.x, L.y, 26, ['#ffe066', '#ffffff', '#ff9ad5', '#9ad8ff'], 30); fx._floatAt(L.x, L.y - 0.4, '\u2B50 Yay!', 'count', 'You did it!'); }
      ReadAloud.say(['Hooray! You did it!', 'Yay! Well done!', 'You are amazing!', 'Great job!'][st.stars % 4], { now: true });
      if (typeof Stickers !== 'undefined') Stickers.award('idea_' + cur.id);
      const done = cur; cur = null; api._card(done);
    },
    _card(done) {
      if (!card) return;
      card.classList.toggle('yay', !!done);
      card.querySelector('.hfIcon').textContent = done ? '\u2B50' : cur ? cur.icon : '';
      card.querySelector('.hfText').textContent = done ? 'Yay! You did it!' : cur ? cur.say : '';
      card.querySelector('.hfStars').textContent = '\u2B50 ' + st.stars;
      card.querySelector('.hfNext').hidden = card.querySelector('.hfAgain').hidden = !!done;
      card.hidden = !cur && !done;
    },
    /** Twinkle herself, and the way to the idea (in world pixels: called from Effects.drawStrokes). */
    draw(ctx, dt, effects) {
      fx = effects;
      if (!game || !api.on || !game.local) return;
      const L = game.local, now = performance.now(), P = typeof PixelDecor !== 'undefined' ? PixelDecor.ART : 1.5;
      const hx = isoX(L.x, L.y) - 58, hy = isoY(L.x, L.y) - 92;
      if (!fairy) fairy = { x: hx, y: hy };
      const k = Math.min(1, dt * 3); fairy.x += (hx - fairy.x) * k; fairy.y += (hy - fairy.y) * k;
      const fx0 = fairy.x + Math.sin(now / 700) * 6, fy0 = fairy.y + Math.sin(now / 260) * 3;
      const target = api._target(), happy = celebrateUntil > now;
      if (target && !happy) {                                                              // the way: sparkle dots towards it, and an arrow over it
        const tx = isoX(target.x, target.y), ty = isoY(target.x, target.y), px = isoX(L.x, L.y), py = isoY(L.x, L.y) - 10;
        const d = Math.hypot(tx - px, ty - py);
        if (d > 40) for (let i = 1; i <= 6; i++) {
          const s = (i * 30 + (now / 20) % 30) / d; if (s > 0.92) break;
          const x = px + (tx - px) * s, y = py + (ty - py) * s, a = 0.9 - i * 0.12;
          ctx.globalAlpha = Math.max(0.15, a); ctx.fillStyle = i % 2 ? '#fff6a0' : '#ffffff';
          const ox = Math.round(x / P) * P, oy = Math.round(y / P) * P; ctx.fillRect(ox - P, oy, 3 * P, P); ctx.fillRect(ox, oy - P, P, 3 * P);
        }
        ctx.globalAlpha = 1;
        const bob = Math.abs(Math.sin(now / 260)) * 10, ax = Math.round(tx / P) * P, ay = Math.round((api._overTags(tx, ty, P) - bob) / P) * P;
        const rows = [[-3, 3], [-3, 3], [-3, 3], [-6, 6], [-5, 5], [-4, 4], [-3, 3], [-2, 2], [-1, 1], [0, 0]];       // a fat pixel arrow pointing down
        rows.forEach(([a, b], r) => { ctx.fillStyle = '#5a3a1a'; ctx.fillRect(ax + (a - 1) * P, ay + r * P, (b - a + 3) * P, P); });
        rows.forEach(([a, b], r) => { ctx.fillStyle = r < 3 ? '#ffd84a' : '#ffb020'; ctx.fillRect(ax + a * P, ay + r * P, (b - a + 1) * P, P); });
        ctx.fillStyle = '#5a3a1a'; ctx.fillRect(ax - 4 * P, ay - P, 9 * P, P); ctx.fillRect(ax - P, ay + 10 * P, 3 * P, P);
        ctx.fillStyle = '#fff6c0'; ctx.fillRect(ax - 2 * P, ay + P, P, 2 * P);
      }
      api._drawFairy(ctx, fx0, fy0, now, P, happy);
    },
    /** Where the arrow's top goes over a thing at (tx, ty): above its head, and above any name tag drawn over it this frame. */
    _overTags(tx, ty, P) {
      let top = ty - 64;
      const tags = typeof SpriteCache !== 'undefined' && SpriteCache.tags || [];
      for (const t of tags) if (Math.abs(t.x - tx) < t.w / 2 + 6 && t.top < ty && t.top > ty - 110) top = Math.min(top, t.top - 12 * P - 2);
      return top;
    },
    /** A tiny fairy in chunky pixels: a pink dress, a round face, yellow hair, wings that flap, a glow, and a sparkle on her wand. */
    _drawFairy(ctx, x, y, now, P, happy) {
      const q = 2 * P, ox = Math.round(x / q) * q, oy = Math.round(y / q) * q, px = (cx, cy, w, h, c) => { ctx.fillStyle = c; ctx.fillRect(ox + cx * q, oy + cy * q, w * q, h * q); };
      const flap = Math.sin(now / (happy ? 50 : 90)) > 0;
      ctx.globalAlpha = 0.28; ctx.fillStyle = '#fff8c0'; ctx.beginPath(); ctx.arc(ox + q, oy + 2 * q, 9 * q, 0, 6.283); ctx.fill(); ctx.globalAlpha = 1;   // her glow
      ctx.globalAlpha = 0.85;                                                                                           // wings
      if (flap) { px(-6, -3, 4, 3, '#bfe8ff'); px(4, -3, 4, 3, '#bfe8ff'); px(-5, 0, 3, 2, '#d8f2ff'); px(4, 0, 3, 2, '#d8f2ff'); }
      else { px(-5, -1, 4, 2, '#bfe8ff'); px(3, -1, 4, 2, '#bfe8ff'); px(-4, 1, 3, 2, '#d8f2ff'); px(3, 1, 3, 2, '#d8f2ff'); }
      ctx.globalAlpha = 1;
      px(-2, -6, 5, 1, '#5a3a1a'); px(-3, -5, 7, 4, '#5a3a1a');                                                       // outline of the head
      px(-2, -5, 5, 3, '#ffe0c8'); px(-2, -6, 5, 1, '#ffd84a'); px(-3, -5, 1, 2, '#ffd84a'); px(3, -5, 1, 2, '#ffd84a');   // face, hair
      px(-1, -4, 1, 1, '#2a1a10'); px(1, -4, 1, 1, '#2a1a10'); px(0, -3, 1, 1, happy ? '#e0506a' : '#f0a0a0');        // eyes, smile
      px(-2, -1, 5, 1, '#5a3a1a'); px(-3, 0, 7, 3, '#5a3a1a'); px(-2, -1, 5, 1, '#ff8fc8'); px(-2, 0, 5, 2, '#ff8fc8'); px(-1, 2, 3, 1, '#ffb8dc');   // the dress
      px(-1, 3, 1, 1, '#ffe0c8'); px(1, 3, 1, 1, '#ffe0c8');                                                           // feet
      px(4, -1, 1, 4, '#c98a3a');                                                                                       // the wand
      const tw = (Math.sin(now / 150) + 1) / 2;
      px(4, -3, 1, 1, '#fff'); if (tw > 0.4) { px(3, -2, 3, 1, '#ffe066'); px(4, -4, 1, 3, '#ffe066'); px(4, -2, 1, 1, '#fff'); }
    }
  };
  return api;
})();
