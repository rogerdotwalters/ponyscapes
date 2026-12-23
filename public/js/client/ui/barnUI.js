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
    const pens = info.pens.map(p => {
      const kinds = p.kinds.map(t => `<span title="${esc(animalName(t))}">${EMOJI[t] || '\u{1F43E}'}</span>`).join('');
      const list = p.animals.length ? p.animals.map(a => `<div class="bnAnimal${a.young ? ' young' : ''}"><span class="bnEmoji">${EMOJI[a.type] || '\u{1F43E}'}</span><span class="bnSex ${a.sex}">${a.sex === 'f' ? '\u2640' : '\u2642'}</span>` +
        `<span class="bnWho">${esc(animalName(a.type))}${a.young ? ' <i>baby</i>' : ''}</span>${a.owner === me ? `<button data-act="out" data-id="${esc(a.id)}" class="bnSoft">Take out</button>` : ''}</div>`).join('')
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
