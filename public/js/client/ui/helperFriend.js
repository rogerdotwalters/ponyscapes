'use strict';
/* CLIENT - THE HELPER FRIEND: Puff, a baby dragon girl (lilac scales, a pink bow, little pink wings) who flies beside your pony and always has an idea of something fun to do next, for
 * players too small to read a quest log (the game is for 4 to 6 year olds first).
 *   - An idea is one simple thing (IDEAS below): hug your pony, look after it (careGamesUI.js), say hello to a villager, pick an apple, give your pony a snack, catch a butterfly or
 *     a sheep, visit the barn, the critter house, the farm stand or your house. Puff says it out loud (readAloud.js) and shows it on a small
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

  /** Bedtime (sleepSystem.js) and you are awake: where to sleep. In your home, your bed; outside, the nearest tent (anyone may camp by one), else your front door. */
  const bedtime = g => typeof Sleep !== 'undefined' && g.hour && Sleep.isBedtime(g.hour()) && g.local && !g.local.asleep;
  function bedWay(g) {
    if (!bedtime(g)) return null;
    if (g.map && g.map.kind === 'room') { const b = Sleep.bedOf(g.map); return b ? { x: b.cx, y: b.cy } : null; }
    const L = g.local, built = (g.map && g.map.built) || {}; let best = null, bd = 30;
    for (const k in built) { const d0 = StructureDefs[built[k].c]; if (!d0 || !d0.camp) continue; const x = keyTileX(k) + 0.5, y = keyTileY(k) + 0.5, d = Math.hypot(x - L.x, y - L.y); if (d < bd) { bd = d; best = { x, y }; } }
    return best || chestWay(g);
  }

  /** The ideas. can: is it possible now; target: where to point (or null); done: does this game event finish it (or arrive: being there does). */
  const IDEAS = [
    { id: 'full', icon: '\u{1F392}', urgent: true, say: 'Your bag is full! Let\u2019s take your things home to your chest.',
      can: bagFull, target: chestWay, finished: g => !bagFull(g) },
    { id: 'sleep', icon: '\u{1F319}', urgent: true, say: 'It\u2019s getting dark! Time for bed. Go home to your bed, or put up your tent and camp with your friends.',
      can: g => bedtime(g) && (!g.grid || Sleep.bedOf(g.map)), target: bedWay, finished: g => !!(g.local && g.local.asleep) },
    { id: 'torch', icon: '\u{1F526}', urgent: true,
      get say() { return game && game.inventory && game.inventory.count('torch') ? 'It\u2019s dark! Take a torch out of your bag, so your pony can see far.' : 'It\u2019s dark! A torch lights the way. Make torches from a plank and a string at a crafting table.'; },
      can: g => !g.grid && g.local && !g.local.asleep && g.local.held !== 'torch' && typeof LightSources !== 'undefined' && DayCycle.daylight(g.hour()) < CONFIG.sim.light.darkBelow,
      finished: g => !!(g.local && g.local.held === 'torch') || DayCycle.daylight(g.hour()) >= CONFIG.sim.light.darkBelow },
    { id: 'visitor', icon: '\u{1F31F}', urgent: true,                               // a main character came to find you (visitors.js): go and talk to them
      get say() { const v = game && game.adventure && game.adventure.visit, d = v && Npcs.get(v.who), who = d ? d.name.replace(/^Princess /, '') : 'A friend';
        return v && v.help ? `${who} came to find you! ${v.help.town} needs help. Walk up and tap ${who}!` : `${who} came to find you! Walk up and tap them for an adventure!`; },
      can: g => !g.grid && !!(g.adventure && !g.adventure.on && g.adventure.visit), target: g => { const v = g.adventure.visit; return Object.values(g.npcs || {}).find(n => n.type === v.who) || null; },
      finished: g => !(g.adventure && !g.adventure.on && g.adventure.visit) },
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

  /* Puff's pixels (16 x 15, facing right). o outline, P lilac, L light lilac, D dark lilac, B mint tummy, H horn, R bow, r bow shine, W wing, w wing light,
   * c cheek, n nostril, t tail spade; the eyes go on top (4 rows down). */
  const DRAGON = Object.freeze({
    pal: { o: '#3a2348', P: '#b98ce8', L: '#d9bdf7', D: '#8a5cc0', B: '#bff2d8', H: '#fff0c8', R: '#ff5c9a', r: '#ffc0da', W: '#ff8fc8', w: '#ffd0e8', c: '#ff9cc4', n: '#5a3570', t: '#ff7ab8', e: '#2a1530', s: '#ffffff' },
    body: [
      '.......oRRoRRo..',
      '......oRrRRrRo.o',
      '.....oooRRRoooHo',
      '.....oLLLLLLLoHo',
      '....oLPPPPPPPPo.',
      '....oPPPPPPPPPPo',
      '....oPPPPPPPPPPo',
      '....oPcPPPPPPPno',
      '.....oPPPPPPPPo.',
      '....oPPBBBBPPo..',
      '...oPPBBBBBBPo..',
      'oo.oDPBBBBBPDo..',
      'tto.oDPBBBPDo...',
      '.ttooPPoooPPo...',
      '..oo.ooo.ooo....'
    ],
    eyes: ['.........es.....', '.........ee.....'],
    happyEyes: ['................', '........e.e.....'],
    blink: ['.........PP.....', '.........ee.....'],
    // dragon wings (not fairy wings): a bony strut (D) along the top and fingers down from it, pink webbing (W, w) between, a scalloped edge
    wingDown: ['', '', '', '', 'oooooo..', 'DDDDDDoo', 'oWwDWwDo', '.oWwDwDo', '..oWoWDo', '...o.oo.'],
    wingUp: ['o.......', 'Do......', 'DDo.....', 'DWDoo...', 'DWwDWoo.', 'DWwDwWDo', 'oWwDwWDo', '.oWoWWDo', '..o.oWDo', '.....oo.']
  });
  let game = null, shownFor = null, shownUntil = 0, st = load(), cur = null, nextAt = 0, celebrateUntil = 0, card = null, fairy = null, friends = {}, lastIdea = '', remindAt = 0, fx = null, trip = null;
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
      card.innerHTML = '<span class="hfFairySlot"></span><span class="hfIcon"></span><span class="hfText"></span><button type="button" class="hfAgain" aria-label="Say it again">\u{1F50A}</button><button type="button" class="hfNext" aria-label="Another idea">\u{1F500}</button><button type="button" class="hfClose" aria-label="Not now">\u2715</button><span class="hfStars"></span>';
      card.querySelector('.hfFairySlot').replaceWith(api._portrait());
      document.body.appendChild(card);
      card.querySelector('.hfAgain').addEventListener('click', e => { e.stopPropagation(); if (cur) ReadAloud.say(cur.say, { now: true, hint: true }); });
      card.querySelector('.hfNext').addEventListener('click', e => { e.stopPropagation(); api.pick(true); });
      card.querySelector('.hfClose').addEventListener('click', e => { e.stopPropagation(); api.hush(); });
      addEventListener('keydown', e => { if (e.key === 'Escape' && !card.hidden) api.hush(); });
      card.addEventListener('click', () => { if (cur) ReadAloud.say(cur.say, { now: true, hint: true }); });
      const watch = ['animalReact', 'friend', 'gain', 'apple', 'enteredBuilding', 'netted', 'caught', 'tamed', 'ponyCared'];
      for (const type of watch) g.events.on(type, e => api.event(Object.assign({ type }, e)));
      g.events.on('puffFetch', e => api._fetch(e));                                     // she flies off to find something your pony needs (puffFetch.js)
      setInterval(() => api.tick(), 400);
    },
    /** "Not now": the card goes away and Puff waits a minute and a half before her next idea. */
    hush() { cur = null; celebrateUntil = 0; nextAt = performance.now() + 90000; if (typeof ReadAloud !== 'undefined' && ReadAloud.stop) ReadAloud.stop(); api._card(); if (card) card.hidden = true; },
    /** Is a quest (an adventure) on for us? Then Puff is quiet: no idea, no card, no arrow, nothing said, until it is over. */
    quiet() { return Quiet.quest(game); },                                                // (any quest: quiet.js)
    /** A new idea: the next one not yet done (the first time round), else any but the last; skip: the child asked for another. */
    pick(skip) {
      if (!game || !api.on || api.quiet()) return;
      const possible = IDEAS.filter(i => { try { return i.can(game) && (!skip || !cur || i.id !== cur.id); } catch (e) { return false; } });
      if (!possible.length) { cur = null; nextAt = performance.now() + 8000; api._card(); return; }
      const urgent = possible.find(i => i.urgent);
      if (urgent) { cur = urgent; lastIdea = cur.id; remindAt = performance.now() + 45000; ReadAloud.say(cur.say, { now: true, hint: true }); api._card(); return; }
      const fresh = possible.filter(i => !st.done.includes(i.id));
      const pool = fresh.length ? fresh.slice(0, 1) : possible.filter(i => i.id !== lastIdea);
      cur = (pool.length ? pool : possible)[Math.floor(Math.random() * (pool.length ? pool.length : possible.length))];
      lastIdea = cur.id; remindAt = performance.now() + 75000;
      ReadAloud.say(cur.say, { now: true, hint: true });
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
      { const c = card.querySelector('canvas.hfDragon'), k = game.local ? api._colorOf(game.local.appearance) : 0; if (c && +c.dataset.k !== k) api._paintPortrait(c, k); }   // (her picture in your colour)
      if (api.quiet()) { if (cur) { cur = null; api._card(); } card.hidden = true; nextAt = t + 20000; return; }   // (a quest is on: Puff waits until 20 s after it ends)
      if (celebrateUntil < t && bagFull(game) && (!cur || cur.id !== 'full')) api.pick();                // (a full bag comes first)
      if (cur && cur.finished && celebrateUntil < t && cur.finished(game)) { api._yay(); return; }
      if (cur && cur.arrive && celebrateUntil < t) {
        const p = api._target(); if (p && Math.hypot(p.x - game.local.x, p.y - game.local.y) < cur.arrive) api._yay();
      }
      if (cur && celebrateUntil < t) { let can = true; try { can = cur.can(game); } catch (e) { can = false; } if (!can && !cur.target(game)) { cur = null; nextAt = t + 3000; } }
      if (!cur && t >= nextAt && celebrateUntil < t) api.pick();
      if (cur && t > remindAt) { remindAt = t + 75000; shownUntil = t + 8000; ReadAloud.say(cur.say, { hint: true }); }   // (her card peeks out again with each reminder)
      const busy = Quiet.window();                                                          // (a window is open: Puff waits)
      if (cur && cur !== shownFor) { shownFor = cur; shownUntil = t + 12000; }              // an idea shows for a few seconds, then her card tucks away (the arrow still points)
      card.hidden = busy || (!cur && celebrateUntil < t) || (cur && celebrateUntil < t && t > shownUntil);
    },
    _target() { if (!cur || !game || !cur.target) return null; try { const p = cur.target(game); return p && Number.isFinite(p.x) ? p : null; } catch (e) { return null; } },
    _yay() {
      const t = performance.now(), L = game.local;
      st.stars++; st.count[cur.id] = (st.count[cur.id] || 0) + 1; if (!st.done.includes(cur.id)) st.done.push(cur.id); save(st);
      celebrateUntil = t + 3500; nextAt = t + 45000;                                       // (a good long rest before the next idea)
      if (fx) { fx._burst(L.x, L.y, 26, ['#ffe066', '#ffffff', '#ff9ad5', '#9ad8ff'], 30); fx._floatAt(L.x, L.y - 0.4, '\u2B50 Yay!', 'count', 'You did it!'); }
      ReadAloud.say(['Hooray! You did it!', 'Yay! Well done!', 'You are amazing!', 'Great job!'][st.stars % 4], { now: true, hint: true });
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
    /** Puff herself, and the way to the idea (in world pixels: called from Effects.drawStrokes). */
    draw(ctx, dt, effects) {
      fx = effects;
      if (!game || !api.on || !game.local) return;
      const L = game.local, now = performance.now(), P = typeof PixelDecor !== 'undefined' ? PixelDecor.ART : 1.5;
      const hx = isoX(L.x, L.y) - 74, hy = isoY(L.x, L.y) - 104;
      if (!fairy || Math.hypot(hx - fairy.x, hy - fairy.y) > 600) fairy = { x: hx, y: hy };
      const k = Math.min(1, dt * 3); fairy.x += (hx - fairy.x) * k; fairy.y += (hy - fairy.y) * k;
      let fx0 = fairy.x + Math.sin(now / 700) * 6, fy0 = fairy.y + Math.sin(now / 260) * 3;
      if (trip) {                                                                          // off to find something (puffFetch.js): up and away, then back with it
        const off = !trip.back ? Math.min(1, (now - trip.go) / 2200) : Math.max(0, 1 - (now - trip.back) / 1800), e = off * off * (3 - 2 * off);
        const cam = typeof ponyscapes !== 'undefined' && ponyscapes.renderer && ponyscapes.renderer.camera, right = cam ? cam.x + cam.w / 2 : fairy.x + 500, top = cam ? cam.y - cam.h / 2 : fairy.y - 400;   // (the screen's top right corner, in world pixels)
        const dx = Math.max(300, right + 160 - fairy.x), dy = Math.max(300, fairy.y - top + 160);             // she flies all the way off the screen, and back in from there
        fx0 += e * dx + Math.sin(e * Math.PI) * 60; fy0 -= e * dy;
        if (trip.back && now - trip.back > 5200) trip = null;
        else if (!trip.back && now - trip.go > 20000) trip = null;                       // (never came back: a lost event)
      }
      const away = !!(trip && !trip.back && now - trip.go > 2300);                       // (off the screen by then: no need to draw her)
      const target = api.quiet() ? null : api._target(), happy = celebrateUntil > now;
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
      if (trip && trip.back && now - trip.back > 600) api._carry(ctx, fx0 + 26, fy0 + 6, trip, now);                     // (beside her, so the idea card never hides it)
      if (trip && now - (trip.back || trip.go) < 3200) api._bubble(ctx, fx0 + (trip.back ? 96 : 70), fy0 - 4, trip.back ? trip.found : trip.going);
      if (!away) api._drawFairy(ctx, fx0, fy0, now, P, happy, 3 * 1.25 * 52 / 64, true, api._pal(api._colorOf(L.appearance)));
      // every other player has their own Puff too (in multiplayer each device thinks up its own ideas, so theirs is drawn without the arrow)
      const others = game.otherPlayers ? game.otherPlayers() : [], seen = {};
      for (const o of others) {
        seen[o.id] = 1;
        const ox = isoX(o.x, o.y) - 74, oy = isoY(o.x, o.y) - 104, f = friends[o.id] || (friends[o.id] = { x: ox, y: oy });
        if (Math.hypot(ox - f.x, oy - f.y) > 600) { f.x = ox; f.y = oy; }                  // (they jumped far: she pops along)
        f.x += (ox - f.x) * k; f.y += (oy - f.y) * k;
        const ph = o.id.length * 977 + (o.id.charCodeAt(o.id.length - 1) || 0) * 131;     // (each Puff bobs and flaps a little out of step)
        api._drawFairy(ctx, f.x + Math.sin((now + ph) / 700) * 6, f.y + Math.sin((now + ph) / 260) * 3, now + ph, P, false, 3 * 1.25 * 52 / 64, true, api._pal(api._colorOf(o.look)));
      }
      for (const id in friends) if (!seen[id]) delete friends[id];
    },
    /** Where the arrow's top goes over a thing at (tx, ty): above its head, and above any name tag drawn over it this frame. */
    _overTags(tx, ty, P) {
      let top = ty - 64;
      const tags = typeof SpriteCache !== 'undefined' && SpriteCache.tags || [];
      for (const t of tags) if (Math.abs(t.x - tx) < t.w / 2 + 6 && t.top < ty && t.top > ty - 110) top = Math.min(top, t.top - 12 * P - 2);
      return top;
    },
    /** Puff, a baby dragon girl in chunky pixels: lilac scales, a mint tummy, a pink bow between her little horns, pink wings that flap, a curly tail,
     *  and (when she is happy) a puff of sparkly pink smoke. `q` is one of her pixels, in canvas pixels. */
    /** Puff's palette in colour `k` (CharacterPalette.puffColors: scales, tummy, wings); 0 is her own lilac. */
    _pal(k) {
      const C = typeof CharacterPalette !== 'undefined' && CharacterPalette.puffColors, c = C && C[k | 0];
      if (!c || !(k | 0)) return DRAGON.pal;
      const cache = api._palCache || (api._palCache = {}); if (cache[k]) return cache[k];
      const rgb = h => [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16)), hx = a => '#' + a.map(v => Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, '0')).join('');
      const lt = (h, f) => hx(rgb(h).map(v => v + (255 - v) * f)), dk = (h, f) => hx(rgb(h).map(v => v * f));
      return (cache[k] = Object.assign({}, DRAGON.pal, { P: c[0], L: lt(c[0], 0.4), D: dk(c[0], 0.75), c: lt(c[2], 0.2), n: dk(c[0], 0.5), o: dk(c[0], 0.32), B: c[1], W: c[2], w: lt(c[2], 0.5) }));
    },
    /** The colour a look picks for Puff (its last slot). */
    _colorOf(look) { return Array.isArray(look) && Number.isInteger(look[19]) ? look[19] : 0; },
    _drawFairy(ctx, x, y, now, P, happy, q = 2 * P, glow = true, pal = DRAGON.pal) {
      const ox = Math.round(x / q) * q - 8 * q, oy = Math.round(y / q) * q - 8 * q;
      if (typeof ctx.anchorAt === 'function') ctx.anchorAt(ox, oy);                          // (the Pixi backend: she is the same picture wherever she flies)
      const paint = (rows, dy = 0, dx = 0) => rows.forEach((row, r) => { for (let c = 0; c < row.length; c++) { const col = pal[row[c]]; if (col) { ctx.fillStyle = col; ctx.fillRect(ox + (c + dx) * q, oy + (r + dy) * q, q, q); } } });
      if (glow) { ctx.globalAlpha = 0.22; ctx.fillStyle = '#ffd6f0'; ctx.beginPath(); ctx.arc(ox + 8 * q, oy + 8 * q, 10 * q, 0, 6.283); ctx.fill(); ctx.globalAlpha = 1; }
      const flap = Math.sin(now / (happy ? 55 : 110)) > 0, blink = !happy && (now % 3600) < 140;
      if (typeof DragonArt !== 'undefined') {                                                 // painted as the ponies are, at their pixel size (dragonArt.js)
        const art = DragonArt.puff({ flap, face: happy ? 'happy' : blink ? 'blink' : 'open' }, { scales: pal.P, tummy: pal.B, wings: pal.W }), s = q / 3;
        const was = ctx.imageSmoothingEnabled; ctx.imageSmoothingEnabled = false;
        ctx.drawImage(art.canvas, Math.round(ox + 8 * q - art.cx * s), Math.round(oy + 8 * q - art.cy * s), art.canvas.width * s, art.canvas.height * s); ctx.imageSmoothingEnabled = was;
      } else {
        paint(flap ? DRAGON.wingUp : DRAGON.wingDown, 0, -3);                                         // (the wings stick out past her back)
        paint(DRAGON.body);
        paint(happy ? DRAGON.happyEyes : DRAGON.eyes, 4);
        if (blink) paint(DRAGON.blink, 4);
      }
      const t = (now % 2400) / 2400;                                                                                     // a little puff from her nose now and then (always, when happy)
      if (happy || t < 0.3) {
        const k = happy ? (now % 700) / 700 : t / 0.3, a = 1 - k;
        ctx.globalAlpha = a * 0.9;
        for (let n = 0; n < 3; n++) { const px = ox + (16 + k * 5 + n * 1.6) * q, py = oy + (6 - k * 4 - n * 1.3) * q, w = (1 + n % 2) * q; ctx.fillStyle = n === 1 ? '#ffffff' : '#ffb8e0'; ctx.fillRect(Math.round(px / q) * q, Math.round(py / q) * q, w, w); }
        ctx.globalAlpha = 1;
      }
      if (happy) { const tw = (Math.sin(now / 120) + 1) / 2; ctx.fillStyle = tw > 0.5 ? '#fff6a0' : '#ffffff'; ctx.fillRect(ox + 1 * q, oy + 1 * q, q, 3 * q); ctx.fillRect(ox, oy + 2 * q, 3 * q, q); }
    },
    /** A fetch trip (puffFetch.js): { phase: 'go' | 'back', item, count }. */
    _fetch(e) {
      if (!e || !e.item || !ItemDefs[e.item]) return;
      const now = performance.now(), name = ItemDefs[e.item].name.toLowerCase(), a = /^[aeiou]/.test(name) ? 'an' : 'a';
      if (e.phase === 'go') {
        trip = { item: e.item, go: now, back: 0, going: `I\u2019ll find you ${a} ${name}!` };
        ReadAloud.say(`Wait here! I\u2019ll go and find you ${a} ${name}!`, { now: true, hint: true });
      } else if (e.phase === 'back') {
        if (!trip) trip = { item: e.item, go: now - 8000 };
        trip.back = now; trip.count = e.count || 1;
        trip.found = trip.count > 1 ? `${trip.count} for you!` : 'For you!';
        celebrateUntil = now + 2600;
        ReadAloud.say(`Look what I found! ${trip.count > 1 ? trip.count + ' ' + (name.endsWith('s') ? name : name + 's') : (a + ' ' + name)} for you!`, { now: true, hint: true });
      }
    },
    /** What she brought, held up over her head. */
    _carry(ctx, x, y, t, now) {
      const icons = api._icons || (api._icons = {});
      let img = icons[t.item]; if (!img) { img = icons[t.item] = new Image(); img.src = ItemIcons.url(t.item); }
      if (!img.complete) return;
      const s = 26, bob = Math.sin(now / 200) * 2, was = ctx.imageSmoothingEnabled; ctx.imageSmoothingEnabled = false;
      ctx.globalAlpha = 0.35; ctx.fillStyle = '#fff6c0'; ctx.beginPath(); ctx.arc(x, y + bob, s * 0.75, 0, 6.283); ctx.fill(); ctx.globalAlpha = 1;
      ctx.drawImage(img, Math.round(x - s / 2), Math.round(y - s / 2 + bob), s, s); ctx.imageSmoothingEnabled = was;
    },
    /** A little speech bubble over her. */
    _bubble(ctx, x, y, text) {
      if (!text) return;
      ctx.save(); ctx.font = '800 11px system-ui, sans-serif'; const w = Math.ceil(ctx.measureText(text).width) + 14, h = 18, bx = Math.round(x - w / 2), by = Math.round(y - h);
      ctx.fillStyle = '#fff'; ctx.strokeStyle = '#c9a0f0'; ctx.lineWidth = 2; ctx.beginPath(); if (ctx.roundRect) ctx.roundRect(bx, by, w, h, 8); else ctx.rect(bx, by, w, h); ctx.fill(); ctx.stroke();
      ctx.fillStyle = '#5a3a6a'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText(text, x, by + h / 2 + 0.5); ctx.restore();
    },
    /** Her picture on the card (a small canvas, painted once). */
    _portrait() {
      const c = document.createElement('canvas'), q = 3; c.width = c.height = 20 * q; c.className = 'hfFairy hfDragon';
      api._paintPortrait(c, 0); return c;
    },
    _paintPortrait(c, k) {
      const q = 3, g = c.getContext('2d'); g.clearRect(0, 0, c.width, c.height); g.imageSmoothingEnabled = false; api._drawFairy(g, 10 * q, 10 * q, 1000, 1, false, q, false, api._pal(k)); c.dataset.k = k;
    }
  };
  return api;
})();
