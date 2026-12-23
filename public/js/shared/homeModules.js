'use strict';
/* SHARED - PARTY CARDS and HOME UPGRADES (the 🏠 Home panel inside your home: client/ui/homePartyUI.js).
 *   Party cards   make a Party Invitation at home from a sheet of Wrapping Paper (2 with the Card Desk). Give it to a pony that lives in a town
 *                 (yours or anybody's: tap it with the card in hand, or drag the card onto it). It keeps the card (a.cards: the player keys that
 *                 asked it, saved with the pony) and comes to the next party you throw at home; then the card is used up. Your own ponies that
 *                 do not live in a town come without one.
 *   Upgrades      HOME_MODULES: each is built once, in your home, from materials (and a few gold coins) in your bag. It stands in the room
 *                 (client/render/homeModulesArt.js) and does something for your parties:
 *                   Card Desk      2 cards from every sheet of paper
 *                   Long Table     4 more guests (10)
 *                   Music Box      more dancing, and parties last an hour longer
 *                   Kitchen        a cake baked for every party: 2 slices for you
 *                   Cozy Rug       guests chat more and are fonder of you after
 *                   Flower Boxes   every guest brings you a little present
 *                 What a home has is kept by its owner's player key (interiors.modules, saved with the homes) and sent to the clients by room
 *                 (map.homeMods: { grid: [ids] }). */
const HOME_MODULES = [
  { id: 'card_desk', name: 'Card Desk', icon: '\u2709\uFE0F', cost: [['plank', 6], ['string', 2]], perk: 'Make 2 party cards from every sheet of Wrapping Paper' },
  { id: 'long_table', name: 'Long Table', icon: '\u{1FA91}', cost: [['plank', 12], ['linen', 2]], perk: '4 more guests can come to your parties' },
  { id: 'music_box', name: 'Music Box', icon: '\u{1F3B5}', cost: [['plank', 4], ['string', 2], ['gold_coin', 3]], perk: 'More dancing, and your parties last an hour longer' },
  { id: 'kitchen', name: 'Kitchen', icon: '\u{1F373}', cost: [['brick', 8], ['plank', 4], ['rope', 1]], perk: 'Bake a cake for every party: 2 slices for you' },
  { id: 'cozy_rug', name: 'Cozy Rug', icon: '\u{1F9F6}', cost: [['wool', 6], ['dye_pink', 1]], perk: 'Guests chat more and like you more after a party' },
  { id: 'flower_boxes', name: 'Flower Boxes', icon: '\u{1F337}', cost: [['clay', 4], ['dye_green', 1], ['dye_yellow', 1]], perk: 'Every guest brings you a little present' },
];
const CARDS = { item: 'party_card', paper: 'wrapping_paper', max: 8, gifts: ['apple', 'sugar_cookie', 'feather', 'cupcake'] };

const HomeModules = {
  LIST: HOME_MODULES,
  get: id => HOME_MODULES.find(m => m.id === id) || null,
  /** Does this list of built ids have it? */
  has: (mods, id) => Array.isArray(mods) && mods.includes(id),
  /** How many guests a party at home can have. */
  guests: mods => PartyVenues.HOME_GUESTS + (HomeModules.has(mods, 'long_table') ? 4 : 0),
  cardsPerSheet: mods => (HomeModules.has(mods, 'card_desk') ? 2 : 1),
  /** Where each upgrade stands in a room (layout: w, h, solid, walls, exit): along the back walls, on free floor. { id: { x, y } } */
  spots(L) {
    if (!L || !L.w || !L.solid) return {};
    const free = (x, y) => x >= 0 && y >= 0 && x < L.w && y < L.h && !L.solid[y * L.w + x] && !(L.walls && L.walls[y * L.w + x]);
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    for (let y = 0; y < L.h; y++) for (let x = 0; x < L.w; x++) if (free(x, y)) { x0 = Math.min(x0, x); y0 = Math.min(y0, y); x1 = Math.max(x1, x); y1 = Math.max(y1, y); }
    if (!(x1 >= x0)) return {};
    const used = new Set(), near = (tx, ty) => {                                            // the free tile nearest (tx, ty), not taken yet
      let best = null, bd = Infinity;
      for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) { const d = Math.hypot(x - tx, y - ty); if (free(x, y) && !used.has(x + ',' + y) && d < bd) { bd = d; best = [x, y]; } }
      if (best) used.add(best.join(','));
      return best;
    };
    const cx = (x0 + x1 + 1) / 2, cy = (y0 + y1 + 1) / 2, out = {};
    const put = (id, tx, ty, dx = 0.5, dy = 0.5) => { const t = near(tx, ty); if (t) out[id] = { x: t[0] + dx, y: t[1] + dy }; };
    put('music_box', Math.floor(cx) - 1, y0, 0.5, 0.4);                                     // against the back wall (top right)
    put('card_desk', x0, Math.floor(cy) - 1, 0.42, 0.5);                                    // against the other back wall (top left)
    put('kitchen', x0, Math.floor(cy) + 1, 0.42, 0.5);                                      // (and the kitchen beside it, where nothing tall stands in front)
    put('flower_boxes', x0, y1, 0.36, 0.5);
    put('long_table', x1, Math.floor(cy) + 1, 0.55, 0.5);                                  // (folded up by the front wall until a party)
    out.cozy_rug = { x: cx, y: cy + 0.4, flat: true };                                       // (a big round rug on the floor in the middle)
    return out;
  },
};

Object.assign(GameServer.prototype, {
  /** A player's key (homes and cards are kept by it). */
  _homeKey(id) { return this.playerKeys[id] || 'seat:' + id; },
  /** The upgrades built in this player's home: [ids]. */
  _homeMods(id) { const m = this.interiors && this.interiors.modules; return (m && m[this._homeKey(id)]) || []; },
  /** In your own home? (else a notice, and false) */
  _atHome(id, what) {
    const p = this.players[id], H = p && this._venueHome(id);
    if (H && gridOf(p) === H.grid) return H;
    this._notice(id, `\u{1F3E0} Go inside your home to ${what}`);
    return null;
  },
  /** { module }: build an upgrade in your home, from what is in your bag. */
  _homeBuild(id, cmd = {}) {
    const p = this.players[id], inv = this.inventories[id], M = HomeModules.get(cmd.module);
    if (!p || !inv || !M || !this._atHome(id, 'build it')) return false;
    const key = this._homeKey(id), all = this.interiors.modules || (this.interiors.modules = {}), mods = all[key] || (all[key] = []);
    if (mods.includes(M.id)) { this._notice(id, `Your home already has the ${M.name}`); return false; }
    const short = M.cost.filter(([item, n]) => !inv.has(item, n));
    if (short.length) { this._notice(id, `The ${M.name} needs ${short.map(([item, n]) => `${n} ${ItemDefs[item].name}`).join(', ')}`); return false; }
    for (const [item, n] of M.cost) inv.remove(item, n);
    mods.push(M.id);
    this.inventoryRev[id]++; this._homeModsDirty = true;
    this._notice(id, `${M.icon} ${M.name} built! ${M.perk}.`);
    this.pendingEvents.push({ type: 'homeBuilt', to: id, module: M.id });
    return true;
  },
  /** Make party cards at home: a sheet of Wrapping Paper each time (2 cards with the Card Desk). */
  _makeCard(id) {
    const inv = this.inventories[id];
    if (!inv || !this._atHome(id, 'make party cards')) return 0;
    if (!inv.has(CARDS.paper, 1)) { this._notice(id, 'You need Wrapping Paper to make a card: the General Store sells it'); return 0; }
    const n = HomeModules.cardsPerSheet(this._homeMods(id));
    inv.remove(CARDS.paper, 1);
    if (inv.add(CARDS.item, n) > 0) { inv.remove(CARDS.item, n); inv.add(CARDS.paper, 1); this._notice(id, 'Your bag is full'); return 0; }
    this.inventoryRev[id]++;
    this._notice(id, `\u{1F48C} You made ${n === 1 ? 'a party card' : n + ' party cards'}! Give one to a pony that lives in a town to invite it.`);
    return n;
  },
  /** Give a party card to a pony (tap it with the card, or drag the card onto it): it comes to your next party at home. */
  _giveCard(id, a) {
    const inv = this.inventories[id];
    if (!inv || !a || !a.look || !AnimalDefs[a.type].pony || a.captor || a.trial) { this._notice(id, 'Party cards are for ponies'); return false; }
    const name = Stable.nameOf(a), key = this._homeKey(id);
    if (a.owner === id && !a.town) { this._notice(id, `${name} always comes to your parties: no card needed!`); return false; }
    if ((a.cards || []).includes(key)) { this._notice(id, `${name} already has your card`); return false; }
    if (!inv.remove(CARDS.item, 1)) return false;
    (a.cards || (a.cards = [])).push(key);
    if (a.cards.length > CARDS.max) a.cards.shift();
    this.friendship.reward(id, a, 5);
    this.inventoryRev[id]++; this._petsMemo = null;
    this._ponySay(a, ['A party invitation? I\'ll be there!', 'Ooh, a party card! I love parties!', 'For me? I can\'t wait!'][Birthdays._hash(a.id + key) % 3], true);
    this._notice(id, `\u{1F48C} ${name} is invited! It comes to the next party you throw at home.`);
    this.pendingEvents.push({ type: 'animalReact', to: id, id: a.id, x: a.x, y: a.y, mood: 'feed' });
    return true;
  },
  /** The perks of a home's upgrades, when its party starts and ends (homeParty.js). */
  _homeModsParty(P, when) {
    const mods = this._homeMods(P.host), inv = this.inventories[P.host], guests = (P.invited || []).map(i => this.animals.animals[i]).filter(Boolean);
    if (!inv) return;
    if (when === 'start') {
      if (HomeModules.has(mods, 'kitchen') && inv.add('cake_slice', 2) === 0) this._notice(P.host, '\u{1F373} The kitchen baked a cake: 2 slices for you!');
      if (HomeModules.has(mods, 'flower_boxes') && guests.length) {
        const got = {};
        guests.forEach((a, i) => { const g = CARDS.gifts[Birthdays._hash(a.id + ':' + P.hours.setup) % CARDS.gifts.length]; if (inv.add(g, 1) === 0) got[g] = (got[g] || 0) + 1; });
        const list = Object.entries(got).map(([g, n]) => `${n} ${ItemDefs[g].name}${n > 1 && !/s$/.test(ItemDefs[g].name) ? 's' : ''}`);
        if (list.length) this._notice(P.host, `\u{1F337} Your guests brought presents: ${list.join(', ')}`);
      }
      this.inventoryRev[P.host]++;
    }
    if (when === 'end' && HomeModules.has(mods, 'cozy_rug')) for (const a of guests) this.friendship.reward(P.host, a, 10);
  },
  /** What the clients see of every home's upgrades (map.homeMods, by room), when it changed. */
  _homeModsSync() {
    const all = (this.interiors && this.interiors.modules) || {}, out = {};
    for (const [site, o] of Object.entries(this.interiors ? this.interiors.owners : {})) {
      const mods = all[o.key], n = this.interiors.homes[o.key];
      if (mods && mods.length && n !== undefined) out[Grids.room(Number(site), n)] = mods.slice();
    }
    const json = JSON.stringify(out);
    if (json !== this._homeModsJson) { this._homeModsJson = json; this.map.homeMods = Object.keys(out).length ? out : null; this.stockRev++; }
    this._homeModsDirty = false;
  },
});
