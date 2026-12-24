'use strict';
/* CLIENT - the WARDROBE window, opened at the wardrobe in your home (closetSystem.js keeps the closet on the server). Three big tabs for little players:
 *   Clothes  what you wear (tap to take it off) and everything in your closet (tap to put it on; the pony button dresses one of your ponies, the
 *            present button wraps it, at home with Wrapping Paper)
 *   Hair     mane style, mane colour and streak
 *   Puff     the colour of Puff, your helper dragon
 * Your pony turns slowly in the picture at the top so you can see how you look. A new look is kept for next time (the character screen's save). */
const ClosetUI = (() => {
  let game = null, panel = null, tab = 'clothes', dressing = '', html = '', raf = 0;
  const E = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const SLOT_ICON = { crown: '\u{1F451}', outfit: '\u{1F457}', cape: '\u{1F9E3}' };
  const look = () => (game && game.local && CharacterLook.sanitize(game.local.appearance)) || CharacterLook.defaultFor(0);
  const myPonies = () => (game.pets || []).filter(p => !p.away && !p.gentling && AnimalDefs[p.type] && AnimalDefs[p.type].pony);
  const say = t => { if (typeof ReadAloud !== 'undefined') ReadAloud.say(t, { now: true, force: true }); };

  function clothesHtml() {
    const gear = game.gear || {}, closet = game.closet || {}, L = look(), home = typeof Gifts !== 'undefined' && Gifts.isHome(game.map), paper = game.inventory && game.inventory.count('wrapping_paper') > 0;
    const worn = WardrobeSlots.map(s => {
      const it = gear[s];
      return `<button class="clWorn${it ? ' on' : ''}" ${it ? `data-off="${s}"` : 'disabled'} aria-label="${it ? 'Take off ' + E(ItemDefs[it].name) : 'No ' + s}">` +
        (it ? `<img alt="" src="${ItemIcons.url(it)}"><b>\u2715</b>` : `<span>${SLOT_ICON[s]}</span>`) + '</button>';
    }).join('');
    const ids = Object.keys(closet).filter(id => ItemDefs[id]).sort((a, b) => ItemDefs[a].equip.slot.localeCompare(ItemDefs[b].equip.slot) || ItemDefs[a].name.localeCompare(ItemDefs[b].name));
    const ponies = myPonies();
    const cards = ids.map(id => {
      const fits = Wardrobe.fits(id, L), outfit = ItemDefs[id].equip.slot === 'outfit';
      return `<div class="clCard${fits ? '' : ' no'}${dressing === id ? ' pick' : ''}"><button class="clWear" data-wear="${id}" aria-label="Wear the ${E(ItemDefs[id].name)}">` +
        `<img alt="" src="${ItemIcons.url(id)}">${closet[id] > 1 ? `<i>\u00d7${closet[id]}</i>` : ''}<span>${E(ItemDefs[id].name)}</span></button>` +
        `<div class="clMini">${outfit && ponies.length ? `<button data-dress="${id}" aria-label="Dress a pony">\u{1F434}</button>` : ''}${home && paper ? `<button data-wrap="${id}" aria-label="Wrap it as a present">\u{1F381}</button>` : ''}</div></div>`;
    }).join('');
    const pick = dressing && closet[dressing] ? `<div class="clPick"><div class="clPickHead">\u{1F434} Who wears the ${E(ItemDefs[dressing].name)}?</div><div class="clPonies">` +
      ponies.map(p => `<button data-pony="${E(p.id)}"><canvas width="92" height="80" data-type="${E(p.type)}" data-i="${E(p.id)}"></canvas><span>${E(typeof SeasonUI !== 'undefined' && SeasonUI.petName ? SeasonUI.petName(p) : AnimalDefs[p.type].name)}</span></button>`).join('') +
      `</div></div>` : '';
    return `<div class="clRow">${worn}</div>${pick}` +
      (cards ? `<div class="clGrid">${cards}</div>` : `<p class="clEmpty">\u{1F457} Your wardrobe is empty. Buy clothes at the General Store, make them, or find them on adventures: they all come here.</p>`);
  }

  function chips(part, n, names, art) {
    const at = Closet.STYLE[part], cur = look()[at];
    let out = '';
    for (let i = 0; i < n; i++) out += `<button class="clChip${cur === i ? ' on' : ''}" data-part="${part}" data-v="${i}" aria-label="${E(names[i])}">${art(i)}</button>`;
    return out;
  }

  function hairHtml() {
    const P = CharacterPalette;
    return `<div class="clHead">\u2702\uFE0F Mane style</div><div class="clChips styles">${chips('mane', P.maneStyles.length, P.maneStyleNames, i => `<canvas width="72" height="88" data-style="${i}"></canvas><span>${E(P.maneStyleNames[i])}</span>`)}</div>` +
      `<div class="clHead">\u{1F3A8} Mane colour</div><div class="clChips">${chips('maneColor', P.hairColors.length, P.hairColorNames, i => `<i style="background:${P.hairColors[i]}"></i>`)}</div>` +
      `<div class="clHead">\u2728 Streak</div><div class="clChips">${chips('streak', P.hairColors.length + 1, ['No streak'].concat(P.hairColorNames), i => i ? `<i style="background:${P.hairColors[i - 1]}"></i>` : '<i class="none">\u2715</i>')}</div>`;
  }

  function puffHtml() {
    const P = CharacterPalette;
    return `<div class="clHead">\u{1F409} Puff's colour</div><div class="clChips puffs">${chips('puff', P.puffColors.length, P.puffColorNames, i => `<canvas width="64" height="64" data-puff="${i}"></canvas><span>${E(P.puffColorNames[i])}</span>`)}</div>`;
  }

  function render(force) {
    if (!api.isOpen) return;
    const body = tab === 'hair' ? hairHtml() : tab === 'puff' ? puffHtml() : clothesHtml();
    const next = `<div class="clTop"><canvas id="closetPreview" width="120" height="152"></canvas><div class="clTitle">\u{1F457} Wardrobe<small>${Closet.total(game.closet)} things</small></div><button class="clClose" aria-label="Close">\u2715</button></div>` +
      `<div class="clTabs">${[['clothes', '\u{1F457} Clothes'], ['hair', '\u{1F487} Hair'], ['puff', '\u{1F409} Puff']].map(([k, t]) => `<button data-tab="${k}" class="${tab === k ? 'on' : ''}">${t}</button>`).join('')}</div>` +
      `<div class="clBody">${body}</div>`;
    if (!force && next === html) return;
    const scroll = panel.querySelector('.clBody'), top = scroll ? scroll.scrollTop : 0;
    html = next; panel.innerHTML = next;
    const nb = panel.querySelector('.clBody'); if (nb) nb.scrollTop = top;
    const L = look();
    panel.querySelectorAll('canvas[data-style]').forEach(c => { const l = L.slice(); l[Closet.STYLE.mane] = +c.dataset.style; renderCharacterPortrait(c, l, Math.PI / 4, 0, game.gear); });
    panel.querySelectorAll('canvas[data-puff]').forEach(c => { if (typeof HelperFriend !== 'undefined' && HelperFriend._paintPortrait) HelperFriend._paintPortrait(c, +c.dataset.puff); });
    panel.querySelectorAll('canvas[data-type]').forEach(c => { const p = myPonies().find(q => q.id === c.dataset.i); if (p && typeof renderAnimalPortrait === 'function') renderAnimalPortrait(c, p.type, p.look); });
  }

  function frame() {
    raf = 0; if (!api.isOpen) return;
    const c = panel.querySelector('#closetPreview'), now = performance.now();
    if (c) renderCharacterPortrait(c, look(), Math.PI / 4 + Math.sin(now / 1100) * 1.9, now, game.gear);
    raf = requestAnimationFrame(frame);
  }

  function onClick(e) {
    const t = e.target.closest('button'); if (!t) return;
    if (t.classList.contains('clClose')) { api.close(); return; }
    if (t.dataset.tab) { tab = t.dataset.tab; dressing = ''; render(true); return; }
    if (t.dataset.off) { game.closetOff(t.dataset.off); return; }
    if (t.dataset.wear) {
      const id = t.dataset.wear;
      if (!Wardrobe.fits(id, look())) { say(`That is ${Wardrobe.forWhom(id)}.`); return; }
      game.closetWear(id); say(ItemDefs[id].name + '!'); return;
    }
    if (t.dataset.dress) { dressing = dressing === t.dataset.dress ? '' : t.dataset.dress; render(true); return; }
    if (t.dataset.pony && dressing) { game.closetDress(dressing, t.dataset.pony); dressing = ''; render(true); return; }
    if (t.dataset.wrap) { game.closetWrap(t.dataset.wrap); return; }
    if (t.dataset.part) { game.restyle(t.dataset.part, +t.dataset.v); return; }
  }

  const api = {
    attach(g) {
      game = g;
      panel = document.createElement('div'); panel.id = 'closetPanel'; panel.style.display = 'none';
      panel.addEventListener('click', onClick);
      document.body.appendChild(panel);
      for (const ev of ['closetChanged', 'inventoryChanged', 'gearChanged']) g.events.on(ev, () => render());
      g.events.on('restyled', e => {
        if (e && Array.isArray(e.look)) try { localStorage.setItem('ponyscapes.character', JSON.stringify(e.look)); } catch (err) { /* private mode */ }   // (kept for next time: lobbyUI.js)
        setTimeout(() => render(true), 120);                                                                                                            // (once the snapshot brings the new look)
      });
      document.addEventListener('keydown', e => { if (e.key === 'Escape' && api.isOpen) api.close(); });
      setInterval(() => render(), 700);                                                                            // (what you wear and your ponies come with the snapshot)
    },
    get isOpen() { return !!panel && panel.style.display !== 'none'; },
    open() { if (!panel) return; panel.style.display = ''; dressing = ''; render(true); if (!raf) raf = requestAnimationFrame(frame); },
    close() { if (panel) panel.style.display = 'none'; dressing = ''; }
  };
  return api;
})();
