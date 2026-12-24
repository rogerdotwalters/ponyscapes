'use strict';
/* CLIENT - THE STICKER BOOK: something to collect for little players (Menu > Stickers). Three pages:
 *   Animals   one sticker for every kind of animal you meet: walk up close to one (a couple of steps) and it is yours.
 *   Colours   one for every colour morph (data/creatures/morphs.js) of an animal that is YOURS: catch one wearing it, or breed one. The rare
 *             mutations (albino, golden, shadow, blue...) are stickers too, with a gold edge.
 *   I did it  one for each pony care game (careGamesUI.js) and each of Twinkle's ideas you have done (helperFriend.js).
 * A new sticker pops up at the bottom of the screen, with a sparkle, and is said out loud ("A sandy lizard sticker!"). Tap a sticker in the book
 * to hear its name, or a missing one to hear a hint. The book is kept in this browser ({ id: when }). Each animal sticker is the game's own pixel
 * creature, in its colour, cut out with a white edge; a missing one is a grey shape with a question mark. */
const Stickers = (() => {
  const KEY = 'ponyscapes.stickers';
  const ANIMALS = ['sheep', 'pig', 'goat', 'dog', 'cat', 'rabbit', 'chicken', 'duck', 'deer', 'fox', 'butterfly', 'lizard', 'gecko', 'chameleon', 'garden_snake', 'anole', 'skink',
    'crested_gecko', 'corn_snake', 'frog', 'newt', 'turtle', 'axolotl', 'gator', 'toucan', 'owl', 'lemur', 'monkey', 'bear_cub'];
  let got = {}, game = null, queue = [], popping = false, panel = null, page = 'animals';
  try { const v = JSON.parse(localStorage.getItem(KEY) || '{}'); if (v && typeof v === 'object') got = v; } catch (e) { got = {}; }
  const save = () => { try { localStorage.setItem(KEY, JSON.stringify(got)); } catch (e) { /* kept for this visit only */ } };
  const animals = () => ANIMALS.filter(t => typeof AnimalDefs !== 'undefined' && AnimalDefs[t]);
  const nameOf = t => AnimalDefs[t] ? AnimalDefs[t].name : t;
  const article = w => (/^[aeiou]/i.test(w) ? 'an ' : 'a ') + w;
  const ideas = () => (typeof HelperFriend !== 'undefined' ? HelperFriend.IDEAS : []);
  const IDEA_NAMES = { care: 'Pony care', hug: 'Pony hug', hello: 'Said hello', apple: 'Picked an apple', snack: 'Pony snack', barn: 'Barn visit', butterfly: 'Butterfly catcher', critters: 'Critter House', sheep: 'Sheep catcher', stand: 'Farm stand', home: 'Home sweet home' };

  /** Every sticker on a page: { id, name, hint, draw: { type, morph } | { emoji, bg }, rare } */
  function list(which) {
    if (which === 'animals') return animals().map(t => ({ id: 'animal_' + t, name: nameOf(t), hint: `Find ${article(nameOf(t).toLowerCase())} and walk up close to it!`, draw: { type: t } }));
    if (which === 'colours') {
      const out = [];
      if (typeof Morphs !== 'undefined') for (const [t, l] of Object.entries(Morphs.DATA)) for (const q of l) {
        const nm = Morphs.nameOf(t, q.id), where = q.biomes ? q.biomes.map(b => b.replace(/_/g, ' ')).join(' or ') : '';
        out.push({ id: `morph_${t}_${q.id}`, name: nm, rare: !!q.mutation, draw: { type: t, morph: q.id },
          hint: q.mutation ? `${article(nm.toLowerCase())} is very rare! Breed two ${nameOf(t).toLowerCase()}s and maybe one will be born.` : `Catch or breed ${article(nm.toLowerCase())}. Wild ones live in the ${where}.` });
      }
      return out;
    }
    const care = [['bath', '\u{1F6C1}', 'Bath time', 'Give your pony a bath!'], ['brush', '\u{1F487}', 'Brushing', 'Brush the tangles out of your pony\u2019s mane!'],
      ['snack', '\u{1F955}', 'Snack time', 'Give your pony the snacks it wants!'], ['bows', '\u{1F380}', 'Pretty bows', 'Put bows on your pony!']]
      .map(([id, e, name, hint]) => ({ id: 'care_' + id, name, hint: hint + ' Stand by your pony and press the Care button.', draw: { emoji: e } }));
    return care.concat(ideas().map(i => ({ id: 'idea_' + i.id, name: IDEA_NAMES[i.id] || i.id, hint: i.say, draw: { emoji: i.icon } })));
  }
  const all = () => ['animals', 'colours', 'did'].flatMap(list);

  /* ---- the art: a creature cut out with a white edge (drawn once, kept) ---- */
  const art = new Map();
  function creatureCanvas(type, morph, size) {
    const key = `${type}|${morph || ''}|${size}`;
    if (art.has(key)) return art.get(key);
    const def = AnimalDefs[type], spec = Object.assign({ kind: 'sheep' }, (def && def.sprite) || {});
    if (morph && typeof Morphs !== 'undefined') { const c = Morphs.colorOf(type, morph); if (c) spec.color = c; }
    delete spec.scale;
    const big = document.createElement('canvas'); big.width = big.height = 220;
    const g = big.getContext('2d', { willReadFrequently: true });
    let ok = false;
    try { if (typeof PixelCreatures !== 'undefined' && PixelCreatures.has(spec.kind)) { PixelCreatures.draw(g, spec, 110, 170, 1, { moving: false, phase: 0, now: 0, seed: 0 }); ok = true; } } catch (e) { ok = false; }
    const out = document.createElement('canvas'); out.width = out.height = size;
    const o = out.getContext('2d');
    if (!ok) { o.font = `${Math.round(size * 0.6)}px sans-serif`; o.textAlign = 'center'; o.textBaseline = 'middle'; o.fillText('\u{1F43E}', size / 2, size / 2); art.set(key, out); return out; }
    const px = g.getImageData(0, 0, 220, 220).data; let x0 = 220, y0 = 220, x1 = 0, y1 = 0;          // the creature's box (leaving out its faint shadow)
    for (let y = 0; y < 220; y++) for (let x = 0; x < 220; x++) if (px[(y * 220 + x) * 4 + 3] > 120) { if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
    if (x1 < x0) { art.set(key, out); return out; }
    const w = x1 - x0 + 1, h = y1 - y0 + 1, pad = size * 0.14, k = Math.min((size - 2 * pad) / w, (size - 2 * pad) / h), dw = w * k, dh = h * k, dx = (size - dw) / 2, dy = (size - dh) / 2;
    const cut = document.createElement('canvas'); cut.width = cut.height = size; const c = cut.getContext('2d'); c.imageSmoothingEnabled = false;
    c.drawImage(big, x0, y0, w, h, dx, dy, dw, dh);
    const edge = Math.max(2, Math.round(size / 24));                                                     // the white die-cut edge: the shape stamped around in white
    o.imageSmoothingEnabled = false;
    for (let a = 0; a < 16; a++) o.drawImage(cut, Math.round(Math.cos(a / 16 * 6.283) * edge), Math.round(Math.sin(a / 16 * 6.283) * edge));
    o.globalCompositeOperation = 'source-in'; o.fillStyle = '#ffffff'; o.fillRect(0, 0, size, size); o.globalCompositeOperation = 'source-over';
    o.drawImage(cut, 0, 0);
    art.set(key, out); return out;
  }
  /** A sticker as a canvas: earned in colour, or a grey shape with a "?" */
  function stickerCanvas(s, size, earned) {
    const out = document.createElement('canvas'); out.width = out.height = size;
    const o = out.getContext('2d');
    if (s.draw.emoji) {
      o.fillStyle = earned ? '#fff3c0' : '#e4dde8'; o.beginPath(); o.arc(size / 2, size / 2, size * 0.44, 0, 6.283); o.fill();
      o.lineWidth = size / 18; o.strokeStyle = earned ? '#ffb020' : '#c8c0d0'; o.stroke();
      o.font = `${Math.round(size * 0.5)}px sans-serif`; o.textAlign = 'center'; o.textBaseline = 'middle';
      if (!earned) o.globalAlpha = 0.25; o.fillText(s.draw.emoji, size / 2, size / 2 + size * 0.03); o.globalAlpha = 1;
    } else {
      o.drawImage(creatureCanvas(s.draw.type, s.draw.morph, size), 0, 0);
      if (!earned) { o.globalCompositeOperation = 'source-atop'; o.fillStyle = '#d4ccd8'; o.fillRect(0, 0, size, size); o.globalCompositeOperation = 'source-over'; }
    }
    if (!earned) { o.font = `900 ${Math.round(size * 0.36)}px sans-serif`; o.textAlign = 'center'; o.textBaseline = 'middle'; o.fillStyle = '#9a8aa8'; o.fillText('?', size / 2, size / 2); }
    return out;
  }

  const api = {
    list, all,
    has: id => !!got[id],
    get count() { return Object.keys(got).filter(id => all().some(s => s.id === id)).length; },
    /** Give a sticker (once). It pops up and is said out loud. */
    award(id) {
      if (got[id]) return false;
      const s = all().find(x => x.id === id);
      if (!s) return false;
      got[id] = Date.now(); save();
      queue.push(s); api._pop();
      if (panel && panel.style.display !== 'none') api._render();
      return true;
    },
    attach(g) {
      game = g;
      setInterval(() => api._look(), 1000);
      panel = document.createElement('div'); panel.id = 'stickerPanel'; panel.style.display = 'none';
      panel.addEventListener('click', e => {
        if (e.target.closest('.skClose')) { api.close(); return; }
        const tab = e.target.closest('[data-page]'); if (tab) { page = tab.dataset.page; api._render(); return; }
        const st = e.target.closest('[data-sticker]');
        if (st) { const s = all().find(x => x.id === st.dataset.sticker); if (s) ReadAloud.say(got[s.id] ? `${s.name}! ${s.rare ? 'A rare one!' : 'You found it!'}` : s.hint, { now: true, force: true }); st.classList.remove('wiggle'); void st.offsetWidth; st.classList.add('wiggle'); }
      });
      document.body.appendChild(panel);
    },
    get isOpen() { return !!panel && panel.style.display !== 'none'; },
    open() { if (!panel) return; panel.style.display = ''; api._render(); },
    close() { if (panel) panel.style.display = 'none'; },
    /** Once a second: animals right beside you are stickers, and so are the colours of your own animals. */
    _look() {
      if (!game || !game.local || !game.latestAnimals) return;
      const L = game.local, kinds = animals();
      for (const a of Object.values(game.latestAnimals())) {
        if (!a || a.away) continue;
        if (kinds.includes(a.type) && Math.hypot(a.x - L.x, a.y - L.y) < 2.6) api.award('animal_' + a.type);
        if (a.morph && a.owner === game.myId) api.award(`morph_${a.type}_${a.morph}`);
      }
    },
    /** A new sticker pops up above the tool bar, one at a time. */
    _pop() {
      if (popping || !queue.length || typeof document === 'undefined') return;
      popping = true;
      const s = queue.shift(), el = document.createElement('div'); el.className = 'stickerPop' + (s.rare ? ' rare' : '');
      el.innerHTML = '<div class="spBurst"></div><div class="spArt"></div><div class="spText"><small>New sticker!</small><b></b></div>';
      el.querySelector('.spArt').appendChild(stickerCanvas(s, 96, true)); el.querySelector('b').textContent = s.name;
      document.body.appendChild(el);
      ReadAloud.say(`${s.rare ? 'Wow! ' : ''}${article(s.name.toLowerCase())} sticker!`);
      setTimeout(() => el.classList.add('out'), 2600);
      setTimeout(() => { el.remove(); popping = false; api._pop(); }, 3100);
    },
    _render() {
      if (!panel) return;
      const pages = [['animals', '\u{1F43E} Animals'], ['colours', '\u{1F308} Colours'], ['did', '\u2B50 I did it']];
      const items = list(page), have = items.filter(s => got[s.id]).length;
      panel.innerHTML = `<div class="skHead"><span class="skTitle">\u{1F4D2} My Stickers</span><span class="skCount">${api.count} \u2B50</span><button class="skClose" aria-label="Close">\u2715</button></div>` +
        `<div class="skTabs">${pages.map(([id, n]) => `<button data-page="${id}" class="${id === page ? 'on' : ''}">${n}</button>`).join('')}</div>` +
        `<div class="skProgress"><i style="width:${items.length ? Math.round(have / items.length * 100) : 0}%"></i><span>${have} / ${items.length}</span></div>` +
        `<div class="skGrid">${items.map(s => `<button class="sk${got[s.id] ? ' got' : ''}${s.rare ? ' rare' : ''}" data-sticker="${s.id}"><span class="skArt"></span><span class="skName">${got[s.id] ? s.name.replace(/</g, '') : '?'}</span></button>`).join('')}</div>` +
        `<p class="skHint">Tap a sticker to hear it. Grey ones are still to find!</p>`;
      const cells = panel.querySelectorAll('.sk');
      items.forEach((s, i) => { const c = stickerCanvas(s, 72, !!got[s.id]); cells[i].querySelector('.skArt').appendChild(c); });
    }
  };
  return api;
})();
