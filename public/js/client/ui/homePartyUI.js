'use strict';
/* CLIENT - the buttons inside your own home: 🎉 PARTY (throw a party: your ponies and the town ponies you gave a card come over: shared/homeParty.js;
 * while your party is on it reads "End party"; while somebody's birthday party is on in the room, it hides) and 🏠 HOME, the Home panel:
 *   Party cards   how many you have, and a button to make one from Wrapping Paper (shared/homeModules.js)
 *   Upgrades      the home's modules: what each does, what it costs (what you have of it: green when enough) and a Build button. */
class HomePartyUI {
  constructor({ game }) {
    this.game = game; this.t = 0; this.state = ''; this.open = false; this.sig = '';
    const wrap = this.wrap = document.createElement('div');
    wrap.id = 'homeBtns'; wrap.style.display = 'none';
    const b = this.btn = document.createElement('button');
    b.id = 'homePartyBtn'; b.type = 'button';
    b.addEventListener('click', () => { if (this.state === 'throw') this.game.homeParty(false); else if (this.state === 'end') this.game.homeParty(true); this.t = 0; });
    const h = this.homeBtn = document.createElement('button');
    h.id = 'homeMenuBtn'; h.type = 'button'; h.innerHTML = '\u{1F3E0} <span>Home</span>'; h.title = 'Party cards and home upgrades';
    h.addEventListener('click', () => this.toggle());
    wrap.append(h, b); document.body.appendChild(wrap);
    const panel = this.panel = document.createElement('div');
    panel.id = 'homePanel'; panel.style.display = 'none';
    panel.addEventListener('click', e => {
      if (e.target.closest('.hpClose')) { this.toggle(false); return; }
      if (e.target.closest('[data-card]')) { this.game.makeCard(); this.t = 0; return; }
      const m = e.target.closest('[data-build]'); if (m && !m.disabled) { this.game.homeBuild(m.dataset.build); this.t = 0; }
    });
    document.body.appendChild(panel);
  }
  toggle(on = !this.open) { this.open = on; this.panel.style.display = on ? '' : 'none'; this.sig = ''; this.t = 0; }
  tick(ms) {
    if ((this.t -= ms) > 0) return;
    this.t = 300;
    const g = this.game, map = g.map, grid = g.grid || '', world = g.worldMap || map;
    const home = typeof Gifts !== 'undefined' && Gifts.isHome(map) && grid;
    const mine = home && (world.homeParties || {})[grid], other = home && Object.values(world.townInfo || {}).some(t => t.party && t.party.grid === grid);
    const state = !home ? '' : mine ? (mine.host === g.myId ? 'end' : '') : other ? '' : 'throw';
    this.wrap.style.display = home ? '' : 'none';
    if (!home && this.open) this.toggle(false);
    if (state !== this.state) {
      this.state = state;
      this.btn.style.display = state ? '' : 'none';
      this.btn.className = state === 'end' ? 'hpEnd' : '';
      this.btn.innerHTML = state === 'end' ? '\u{1F3C1} <span>End party</span>' : '\u{1F389} <span>Party!</span>';
      this.btn.title = state === 'end' ? 'End the party: your guests go home' : 'Throw a party: your ponies come over!';
    }
    if (this.open) this._render(world.homeMods && world.homeMods[grid] || []);
  }
  _render(mods) {
    const inv = this.game.inventory; if (!inv) return;
    const have = id => inv.count(id), cards = have(CARDS.item), paper = have(CARDS.paper), per = HomeModules.cardsPerSheet(mods);
    const sig = JSON.stringify([mods, cards, paper, HOME_MODULES.map(M => M.cost.map(([i]) => have(i)))]);
    if (sig === this.sig) return;
    this.sig = sig;
    const icon = id => (typeof ItemIcons !== 'undefined' && ItemIcons.url ? `<img src="${ItemIcons.url(id)}" alt="">` : '');
    const ups = HOME_MODULES.map(M => {
      const built = mods.includes(M.id), ok = M.cost.every(([i, n]) => have(i) >= n);
      const cost = M.cost.map(([i, n]) => `<span class="hpCost ${have(i) >= n ? 'ok' : 'no'}" title="${ItemDefs[i].name}">${icon(i)}${Math.min(have(i), n)}/${n} <i>${ItemDefs[i].name}</i></span>`).join('');
      return `<div class="hpMod${built ? ' built' : ''}"><div class="hpModIcon">${M.icon}</div><div class="hpModBody"><b>${M.name}</b><p>${M.perk}</p>${built ? '' : `<div class="hpCosts">${cost}</div>`}</div>`
        + (built ? '<div class="hpBuilt">\u2705 Built</div>' : `<button data-build="${M.id}"${ok ? '' : ' disabled'}>Build</button>`) + '</div>';
    }).join('');
    this.panel.innerHTML = `<div class="hpHead">\u{1F3E0} My Home<button class="hpClose" title="Close">\u2715</button></div>
      <div class="hpSec"><div class="hpSecHead">\u{1F48C} Party cards <span class="hpCount">${cards}</span></div>
        <p>Give a card to a pony that lives in a town (hold the card and tap the pony). It comes to your next party!</p>
        <div class="hpCardRow"><button data-card="1"${paper ? '' : ' disabled'}>Make ${per === 1 ? 'a card' : per + ' cards'}</button><span class="hpCost ${paper ? 'ok' : 'no'}">${icon(CARDS.paper)}${paper} Wrapping Paper</span></div>
        ${paper ? '' : '<p class="hpHint">The General Store sells Wrapping Paper.</p>'}</div>
      <div class="hpSec"><div class="hpSecHead">\u{1F528} Upgrades <span class="hpCount">${mods.length}/${HOME_MODULES.length}</span></div>${ups}</div>`;
  }
}
