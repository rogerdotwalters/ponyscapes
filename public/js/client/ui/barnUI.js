'use strict';
/* CLIENT - the window of the Barn, the Pasture and the Critter House (shared/animalBarns.js). The server sends 'barnMenu' when you press the interact key at a pen, at the
 * pasture's gate or at a Caretaker's Post (with the ponies of yours that could be the caretaker); what is in the pens comes with the stockpiles (map.barns) and the
 * window follows it while it is open:
 *   Caretaker   who looks after the animals (Send home), or the ponies you can choose
 *   Pens        each pen, who is in it (Take out: yours only), and the breeding bar while a baby is on the way
 *   Bin         the wool and milk the caretaker collected (Collect) */
class BarnUI {
  constructor({ game }) {
    this.game = game; this.site = ''; this.ponies = []; this.sig = ''; this.t = 0; this.name = '';
    const panel = this.panel = document.createElement('div');
    panel.id = 'barnPanel'; panel.style.display = 'none';
    panel.addEventListener('click', e => {
      if (e.target.closest('.bnClose')) { this.close(); return; }
      const b = e.target.closest('button[data-act]');
      if (!b || b.disabled) return;
      this.game.barn({ site: this.site, act: b.dataset.act, animal: b.dataset.id || undefined });
      this.t = 0;
    });
    document.body.appendChild(panel);
  }
  get isOpen() { return this.panel.style.display !== 'none'; }
  close() { this.panel.style.display = 'none'; this.site = ''; this.sig = ''; }
  /** @param {{site, name, ponies:[{id,name,job}], quiet}} e */
  show(e) {
    if (e.quiet && (!this.isOpen || this.site !== e.site)) return;
    this.site = e.site; this.name = e.name; this.ponies = e.ponies || []; this.sig = '';
    this.panel.style.display = '';
    this.render();
  }
  tick(ms) {
    if (!this.isOpen || (this.t -= ms) > 0) return;
    this.t = 350;
    const g = this.game, here = this.site === 'pasture' ? !g.grid && g.local && Math.hypot(g.local.x - Barns.gateFront().x, g.local.y - Barns.gateFront().y) < 6 : g.grid === this.site;
    if (!here) { this.close(); return; }
    this.render();
  }
  render() {
    const g = this.game, world = g.worldMap || g.map, info = (world.barns || {})[this.site] || { name: this.name, keeper: null, bin: {}, pens: [] }, me = g.myId;
    const sig = JSON.stringify([info, this.ponies]);
    if (sig === this.sig) return;
    this.sig = sig;
    const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
    const EMOJI = { dog: '\u{1F415}', sheep: '\u{1F411}', goat: '\u{1F410}', pig: '\u{1F416}', chicken: '\u{1F414}', duck: '\u{1F986}', butterfly: '\u{1F98B}', lizard: '\u{1F98E}', garden_snake: '\u{1F40D}',
      gecko: '\u{1F98E}', chameleon: '\u{1F98E}', frog: '\u{1F438}', newt: '\u{1F98E}', turtle: '\u{1F422}', axolotl: '\u{1F98E}', gator: '\u{1F40A}' };
    const animalName = t => (AnimalDefs[t] ? AnimalDefs[t].name : t);
    const icon = id => (typeof ItemIcons !== 'undefined' && ItemIcons.url ? `<img src="${ItemIcons.url(id)}" alt="">` : '');
    const head = this.site === 'pasture' ? '\u{1F33E}' : info.pens.some(p => p.kinds.includes('butterfly')) ? '\u{1F98B}' : '\u{1F416}';
    const k = info.keeper;
    let keeper;
    if (k) keeper = `<div class="bnKeeper"><span class="bnPony">\u{1F434}</span><div><b>${esc(k.name)}</b><p>looks after the animals: feeds them and helps the babies come.</p></div>` +
      (k.owner === me ? '<button data-act="unkeeper" class="bnSoft">Send home</button>' : '') + '</div>';
    else keeper = '<p class="bnWarn">No caretaker yet: nobody feeds the animals, and no babies come.</p>' +
      (this.ponies.length ? '<div class="bnPick">' + this.ponies.map(p => `<button data-act="keeper" data-id="${esc(p.id)}">\u{1F434} ${esc(p.name)}${p.job ? ` <small>(${esc(p.job)})</small>` : ''}</button>`).join('') + '</div>'
        : '<p class="bnHint">Bring one of your ponies along (not your main pony) to choose it here.</p>');
    const morphDot = a => { const q = Morphs.get(a.type, a.morph); return q ? `<span class="bnMorph${q.mutation ? ' rare' : ''}" style="background:${q.color}" title="${q.mutation ? 'A rare mutation' : 'A colour from ' + esc(q.biomes.join(', ').replace(/_/g, ' '))}"></span>` : '<span class="bnMorph none"></span>'; };
    const pens = info.pens.map(p => {
      const kinds = p.kinds.map(t => `<span title="${esc(animalName(t))}">${EMOJI[t] || '\u{1F43E}'}</span>`).join('');
      const list = p.animals.length ? p.animals.map(a => `<div class="bnAnimal${a.young ? ' young' : ''}"><span class="bnEmoji">${EMOJI[a.type] || '\u{1F43E}'}</span>${morphDot(a)}` +
        `<span class="bnWho">${esc(Morphs.nameOf(a.type, a.morph))}${a.young ? ' <i>baby</i>' : ''}</span>${a.owner === me ? `<button data-act="out" data-id="${esc(a.id)}" class="bnSoft">Take out</button>` : ''}</div>`).join('')
        : `<p class="bnHint">Empty. ${p.kinds.some(t => AnimalDefs[t] && AnimalDefs[t].net) ? 'Catch one with a Bug Net and bring the jar here.' : 'Lasso one and lead it here on the rope.'}</p>`;
      const home = p.habitat === 'tank' ? `<p class="bnHint">\u{1F4A7} Water and an island${p.size < 3 ? `: for ${p.kinds.map(t => animalName(t).toLowerCase() + 's').join(', ')}` : ': even a gator fits'}</p>` : p.habitat === 'terrarium' ? '<p class="bnHint">\u{1F335} Dry, warm and sandy</p>' : '';
      const treat = p.treat && ItemDefs[p.treat] ? (p.fed ? `<div class="bnFed">\u{1F60B} Happy! (${p.fed} min) twice as fast</div>` : `<p class="bnHint">Treat: ${icon(p.treat)} ${esc(ItemDefs[p.treat].name)} makes them extra happy</p>`) : '';
      const bar = p.breed > 0 ? `<div class="bnBreed"><span>\u{1F495} A baby is on the way</span><i><u style="width:${Math.min(100, p.breed)}%"></u></i></div>` : '';
      return `<div class="bnSec"><div class="bnSecHead">${esc(p.name)} <span class="bnKinds">${kinds}</span><span class="bnCount">${p.n}/${p.cap}</span></div>${p.n ? '' : home}${treat}${bar}${list}</div>`;
    }).join('');
    const bin = Object.entries(info.bin || {}).filter(([, n]) => n > 0);
    const binHtml = bin.length ? `<div class="bnSec"><div class="bnSecHead">\u{1F9FA} Bin</div><div class="bnBin">${bin.map(([i, n]) => `<span class="bnItem">${icon(i)}${n} ${esc((ItemDefs[i] || {}).name || i)}</span>`).join('')}</div><button data-act="collect">Collect</button></div>` : '';
    this.panel.innerHTML = `<div class="bnHead">${head} ${esc(info.name || this.name)}<button class="bnClose" title="Close">\u2715</button></div>` +
      `<div class="bnSec"><div class="bnSecHead">\u{1F9F9} Caretaker</div>${keeper}</div>${pens}${binHtml}`;
  }
}

/* CLIENT - the FARM STAND's window (shared/farmStand.js). The server sends 'standMenu' when you press the interact key at the stand's front; the stand itself comes with the
 * stockpiles (map.farmStand) and the window follows it while it is open:
 *   Seller      the pony of yours that runs the stand (Send home), or the ponies you can choose; without one nothing sells
 *   For sale    what is on the stand (yours: Take back)
 *   Put out     the farm goods in your bag (FarmStand.ITEMS), with what a pony pays for each: +1 / All
 *   Till        what your goods have earned so far (Collect) */
class FarmStandUI {
  constructor({ game }) {
    this.game = game; this.ponies = []; this.key = ''; this.sig = ''; this.t = 0;
    const panel = this.panel = document.createElement('div');
    panel.id = 'standPanel'; panel.className = 'barnLike'; panel.style.display = 'none';
    panel.addEventListener('click', e => {
      if (e.target.closest('.bnClose')) { this.close(); return; }
      const b = e.target.closest('button[data-act]');
      if (!b || b.disabled) return;
      this.game.stand({ act: b.dataset.act, animal: b.dataset.id || undefined, item: b.dataset.item || undefined, n: b.dataset.n ? +b.dataset.n : undefined });
      this.t = 0;
    });
    document.body.appendChild(panel);
  }
  get isOpen() { return this.panel.style.display !== 'none'; }
  close() { this.panel.style.display = 'none'; this.sig = ''; }
  show(e) {
    if (e.quiet && !this.isOpen) return;
    this.ponies = e.ponies || []; this.key = e.key || ''; this.sig = '';
    this.panel.style.display = '';
    this.render();
  }
  tick(ms) {
    if (!this.isOpen || (this.t -= ms) > 0) return;
    this.t = 350;
    const g = this.game;
    if (g.grid || !g.local || !FarmStand.near(g.map, g.local, FarmStand.WINDOW_REACH)) { this.close(); return; }
    this.render();
  }
  render() {
    const g = this.game, world = g.worldMap || g.map, info = world.farmStand || { keeper: null, shelf: [], till: {}, open: true }, me = g.myId, inv = g.inventory;
    const bag = FarmStand.ITEMS.map(id => [id, inv ? inv.count(id) : 0]).filter(([, n]) => n > 0);
    const sig = JSON.stringify([info, this.ponies, bag]);
    if (sig === this.sig) return;
    this.sig = sig;
    const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
    const icon = id => (typeof ItemIcons !== 'undefined' && ItemIcons.url ? `<img src="${ItemIcons.url(id)}" alt="">` : '');
    const name = id => esc((ItemDefs[id] || {}).name || id), money = c => esc(Coins.format(c));
    const k = info.keeper;
    let seller;
    if (k) seller = `<div class="bnKeeper"><span class="bnPony">\u{1F434}</span><div><b>${esc(k.name)}</b><p>${info.open ? 'sells to the ponies going by.' : 'is closed for the night: back in the morning.'}</p></div>` +
      (k.owner === me ? '<button data-act="unkeeper" class="bnSoft">Send home</button>' : '') + '</div>';
    else seller = '<p class="bnWarn">Nobody is selling yet: choose a pony to run the stand.</p>' +
      (this.ponies.length ? '<div class="bnPick">' + this.ponies.map(p => `<button data-act="keeper" data-id="${esc(p.id)}">\u{1F434} ${esc(p.name)}</button>`).join('') + '</div>'
        : '<p class="bnHint">Bring one of your ponies along (not your main pony) to choose it here.</p>');
    const shelf = info.shelf.length ? '<div class="bnBin">' + info.shelf.map(e => `<span class="bnItem">${icon(e.item)}${e.n} ${name(e.item)}${e.by === this.key ? ` <button data-act="take" data-item="${esc(e.item)}" class="bnSoft">Take back</button>` : ''}</span>`).join('') + '</div>'
      : '<p class="bnHint">Nothing on the stand yet.</p>';
    const put = bag.length ? bag.map(([id, n]) => `<div class="bnAnimal"><span class="bnEmoji">${icon(id)}</span><span class="bnWho">${n} ${name(id)} <i class="bnPrice">${money(FarmStand.priceOf(id))} each</i></span>` +
      `<button data-act="stock" data-item="${esc(id)}" data-n="1" class="bnSoft">+1</button><button data-act="stock" data-item="${esc(id)}" data-n="99">All</button></div>`).join('')
      : '<p class="bnHint">No farm goods in your bag. Collect them from the barn\u2019s bins, or make cheese and treats at the Dairy Churn.</p>';
    const till = (info.till || {})[this.key] || 0;
    this.panel.innerHTML = `<div class="bnHead">\u{1F9FA} Farm Stand<button class="bnClose" title="Close">\u2715</button></div>` +
      `<div class="bnSec"><div class="bnSecHead">\u{1F434} Seller</div>${seller}</div>` +
      `<div class="bnSec"><div class="bnSecHead">\u{1F9C0} For sale</div>${shelf}</div>` +
      `<div class="bnSec"><div class="bnSecHead">\u{1F45C} Put out</div>${put}</div>` +
      `<div class="bnSec"><div class="bnSecHead">\u{1FA99} Till</div>${till ? `<p class="bnTill">${money(till)}</p><button data-act="collect">Collect</button>` : '<p class="bnHint">Nothing sold yet.</p>'}</div>`;
  }
}
