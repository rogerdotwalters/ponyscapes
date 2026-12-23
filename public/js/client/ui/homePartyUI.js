'use strict';
/* CLIENT - the 🎉 PARTY button. It shows only inside your own home: tap it to throw a party (your ponies come over: shared/homeParty.js). While your
 * party is on it reads "End party"; while someone else's party is on in the room (a birthday at home), it hides. */
class HomePartyUI {
  constructor({ game }) {
    this.game = game; this.t = 0; this.state = '';
    const b = this.btn = document.createElement('button');
    b.id = 'homePartyBtn'; b.type = 'button'; b.style.display = 'none';
    b.addEventListener('click', () => { if (this.state === 'throw') this.game.homeParty(false); else if (this.state === 'end') this.game.homeParty(true); this.t = 0; });
    document.body.appendChild(b);
  }
  tick(ms) {
    if ((this.t -= ms) > 0) return;
    this.t = 300;
    const g = this.game, map = g.map, grid = g.grid || '', world = g.worldMap || map;
    const home = typeof Gifts !== 'undefined' && Gifts.isHome(map) && grid;
    const mine = home && (world.homeParties || {})[grid], other = home && Object.values(world.townInfo || {}).some(t => t.party && t.party.grid === grid);
    const state = !home ? '' : mine ? (mine.host === g.myId ? 'end' : '') : other ? '' : 'throw';
    if (state === this.state) return;
    this.state = state;
    this.btn.style.display = state ? '' : 'none';
    this.btn.className = state === 'end' ? 'hpEnd' : '';
    this.btn.innerHTML = state === 'end' ? '\u{1F3C1} <span>End party</span>' : '\u{1F389} <span>Party!</span>';
    this.btn.title = state === 'end' ? 'End the party: your guests go home' : 'Throw a party: your ponies come over!';
  }
}
