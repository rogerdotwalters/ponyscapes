'use strict';
/* SHARED - PARTY CARDS, HOME UPGRADES, EXPANSIONS and ADD-ONS (the 🏠 Home panel inside your home: client/ui/homePartyUI.js).
 *   Party cards   make a Party Invitation at home from a sheet of Wrapping Paper (more with the Card Desk). Give it to a pony that lives in a town
 *                 (yours or anybody's: tap it with the card in hand, or drag the card onto it). It keeps the card (a.cards: the player keys that
 *                 asked it, saved with the pony) and comes to the next party you throw at home; then the card is used up. Your own ponies that
 *                 do not live in a town come without one.
 *   Upgrades      (kind 'upgrade') things in your room that help your parties, each built from materials (and a few gold coins) in your bag and
 *                 then UPGRADED, up to level 3: every level costs more and does more (and looks grander: client/render/homeModulesArt.js).
 *                   Card Desk      2, 3, 4 cards from every sheet of paper
 *                   Long Table     4, 6, 8 more guests
 *                   Music Box      more dancing; parties last 1, 2, 2 hours longer
 *                   Kitchen        cake slices for every party (2, 3, 4), then cupcakes, then an apple pie too
 *                   Cozy Rug       guests chat more and are fonder of you after (+10, +15, +20)
 *                   Flower Boxes   every guest brings you a little present (better ones at 2, two each at 3)
 *   Expansions    (kind 'room') a new room beside your home (content/homeWings.js), through a door in its wall: the Sunroom (pick from its plants
 *                 once a day) and the Playroom (Memory and Connect Four tables).
 *   Add-ons       (kind 'outside') things outside your front door that everybody walking by sees: Lanterns (they light up at night), a Front Garden
 *                 (pick berries once a day) and a Mailbox (a letter with a little present every day).
 *                 What a home has, { id: level }, is kept by its owner's player key (interiors.modules, saved with the homes) and sent to the clients
 *                 (map.homeMods: { <room grid>: mods, 'out:<site>': mods }; HomeModules.live holds the latest, for the interactions on both sides). */
const homeCost = (...pairs) => pairs;
const HOME_MODULES = [
  { id: 'card_desk', kind: 'upgrade', name: 'Card Desk', icon: '\u2709\uFE0F', levels: [
    { cost: homeCost(['plank', 6], ['string', 2]), perk: 'Make 2 party cards from every sheet of Wrapping Paper' },
    { cost: homeCost(['plank', 10], ['dye_pink', 1], ['ribbon_blue', 1]), perk: '3 party cards from every sheet' },
    { cost: homeCost(['plank', 14], ['feather', 2], ['gold_coin', 5]), perk: '4 party cards from every sheet' }] },
  { id: 'long_table', kind: 'upgrade', name: 'Long Table', icon: '\u{1FA91}', levels: [
    { cost: homeCost(['plank', 12], ['linen', 2]), perk: '4 more guests can come to your parties' },
    { cost: homeCost(['plank', 20], ['linen', 3]), perk: '6 more guests can come' },
    { cost: homeCost(['plank', 30], ['linen', 4], ['dye_white', 1]), perk: '8 more guests can come' }] },
  { id: 'music_box', kind: 'upgrade', name: 'Music Box', icon: '\u{1F3B5}', levels: [
    { cost: homeCost(['plank', 4], ['string', 2], ['gold_coin', 3]), perk: 'More dancing, and your parties last an hour longer' },
    { cost: homeCost(['plank', 8], ['string', 4], ['gold_coin', 6]), perk: 'Even more dancing, and parties last 2 hours longer' },
    { cost: homeCost(['plank', 12], ['string', 6], ['gold_coin', 10]), perk: 'Everybody dances!' }] },
  { id: 'kitchen', kind: 'upgrade', name: 'Kitchen', icon: '\u{1F373}', levels: [
    { cost: homeCost(['brick', 8], ['plank', 4], ['rope', 1]), perk: 'Bake a cake for every party: 2 slices for you' },
    { cost: homeCost(['brick', 16], ['plank', 8], ['flour', 2]), perk: '3 cake slices and 2 cupcakes every party' },
    { cost: homeCost(['brick', 24], ['clay', 6], ['gold_coin', 8]), perk: '4 cake slices, 2 cupcakes and an apple pie' }] },
  { id: 'cozy_rug', kind: 'upgrade', name: 'Cozy Rug', icon: '\u{1F9F6}', levels: [
    { cost: homeCost(['wool', 6], ['dye_pink', 1]), perk: 'Guests chat more and like you more after a party' },
    { cost: homeCost(['wool', 12], ['dye_purple', 1]), perk: 'Guests chat even more and like you more' },
    { cost: homeCost(['wool', 20], ['dye_yellow', 1], ['dye_blue', 1]), perk: 'Cushions for everybody: the most chatting and friendship' }] },
  { id: 'flower_boxes', kind: 'upgrade', name: 'Flower Boxes', icon: '\u{1F337}', levels: [
    { cost: homeCost(['clay', 4], ['dye_green', 1], ['dye_yellow', 1]), perk: 'Every guest brings you a little present' },
    { cost: homeCost(['clay', 8], ['dye_red', 1], ['dye_purple', 1]), perk: 'Nicer presents' },
    { cost: homeCost(['clay', 14], ['gold_coin', 5]), perk: 'Every guest brings you 2 presents' }] },
  { id: 'sunroom', kind: 'room', name: 'Sunroom', icon: '\u{1F33B}', levels: [
    { cost: homeCost(['plank', 30], ['clay', 10], ['linen', 2]), perk: 'A bright new room full of plants: pick from them once a day' }] },
  { id: 'playroom', kind: 'room', name: 'Playroom', icon: '\u{1F3B2}', levels: [
    { cost: homeCost(['plank', 34], ['wool', 6], ['gold_coin', 10]), perk: 'A new room with Memory and Connect Four tables' }] },
  { id: 'lanterns', kind: 'outside', name: 'Porch Lanterns', icon: '\u{1F3EE}', levels: [
    { cost: homeCost(['plank', 4], ['string', 2], ['torch', 2]), perk: 'Lanterns by your front door that glow at night' }] },
  { id: 'garden', kind: 'outside', name: 'Front Garden', icon: '\u{1F33C}', levels: [
    { cost: homeCost(['plank', 6], ['clay', 4], ['dye_green', 1]), perk: 'Flowers and berry bushes: pick berries once a day' }] },
  { id: 'mailbox', kind: 'outside', name: 'Mailbox', icon: '\u{1F4EE}', levels: [
    { cost: homeCost(['plank', 6], ['brick', 4], ['dye_red', 1]), perk: 'A letter with a little present every day' }] },
];
const CARDS = { item: 'party_card', paper: 'wrapping_paper', max: 8, gifts: ['apple', 'sugar_cookie', 'feather', 'cupcake'], nicer: ['cupcake', 'balloon', 'ribbon_blue', 'golden_apple', 'wrapping_paper'] };
/** What the daily pickings give: the Sunroom's plants, the Front Garden, the Mailbox. */
const HOME_DAILY = {
  sunroom: { n: 3, items: ['raspberry', 'blueberry', 'apple', 'pink_apple', 'honey_cap'], icon: '\u{1F33B}', said: 'You picked from the Sunroom plants' },
  garden: { n: 2, items: ['raspberry', 'blackberry', 'blueberry', 'cranberry'], icon: '\u{1F33C}', said: 'You picked berries in your garden' },
  mailbox: { n: 1, items: ['wrapping_paper', 'sugar_cookie', 'balloon', 'feather', 'gold_coin', 'wrapping_paper'], icon: '\u{1F48C}', said: 'A letter in your mailbox! It came with' },
};

const HomeModules = {
  LIST: HOME_MODULES,
  DAILY: HOME_DAILY,
  /** The latest map.homeMods (server: set when it changes; client: when it arrives), for the interactions. */
  live: null,
  get: id => HOME_MODULES.find(m => m.id === id) || null,
  /** The level of `id` in a home's mods ({ id: level }; an old save's [ids] counts as level 1). 0: not built. */
  level(mods, id) { if (Array.isArray(mods)) return mods.includes(id) ? 1 : 0; const n = mods && mods[id]; return Number.isInteger(n) && n > 0 ? n : 0; },
  has: (mods, id) => HomeModules.level(mods, id) > 0,
  /** The highest level a module goes to. */
  max: M => M.levels.length,
  /** Turn whatever was saved ({ id: level } or [ids]) into a safe { id: level } (null when empty). */
  clean(v) {
    const out = {};
    if (Array.isArray(v)) { for (const id of v) if (HomeModules.get(id)) out[id] = 1; }
    else if (v && typeof v === 'object') for (const [id, n] of Object.entries(v)) { const M = HomeModules.get(id); if (M && Number.isInteger(n) && n > 0) out[id] = Math.min(n, M.levels.length); }
    return Object.keys(out).length ? out : null;
  },
  /** How many guests a party at home can have. */
  guests: mods => PartyVenues.HOME_GUESTS + [0, 4, 6, 8][HomeModules.level(mods, 'long_table')],
  cardsPerSheet: mods => 1 + HomeModules.level(mods, 'card_desk'),
  musicHours: mods => [0, 1, 2, 2][HomeModules.level(mods, 'music_box')],
  /** How keen the guests are to dance (partyFun.js: 1 with no Music Box). */
  danceWeight: mods => [1, 3, 4, 6][HomeModules.level(mods, 'music_box')],
  /** How much more the guests chat (partyFun.js), and how much fonder they are after. */
  chatBoost: mods => [0, 2, 2.5, 3][HomeModules.level(mods, 'cozy_rug')],
  fondAfter: mods => [0, 10, 15, 20][HomeModules.level(mods, 'cozy_rug')],
  /** What the kitchen bakes for a party: [[item, n]]. */
  baking(mods) { const k = HomeModules.level(mods, 'kitchen'); return k ? [['cake_slice', k + 1]].concat(k >= 2 ? [['cupcake', 2]] : [], k >= 3 ? [['apple_pie', 1]] : []) : []; },
  /** How many presents each guest brings, and from which list. */
  presents(mods) { const k = HomeModules.level(mods, 'flower_boxes'); return { each: k >= 3 ? 2 : k ? 1 : 0, from: k >= 2 ? CARDS.gifts.concat(CARDS.nicer) : CARDS.gifts }; },

  /** The bounds of a room's free floor: { x0, y0, x1, y1 } or null. */
  _bounds(L) {
    if (!L || !L.w || !L.solid) return null;
    const M = typeof HomeWings !== 'undefined' ? HomeWings.main() : { x0: 0, y0: 0, x1: L.w - 1, y1: L.h - 1 };     // (the house itself: not the rooms built onto it)
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    for (let y = Math.max(0, M.y0); y <= Math.min(L.h - 1, M.y1); y++) for (let x = Math.max(0, M.x0); x <= Math.min(L.w - 1, M.x1); x++) if (!L.solid[y * L.w + x] && !(L.walls && L.walls[y * L.w + x])) { x0 = Math.min(x0, x); y0 = Math.min(y0, y); x1 = Math.max(x1, x); y1 = Math.max(y1, y); }
    return x1 >= x0 ? { x0, y0, x1, y1 } : null;
  },
  /** Where each upgrade stands in a room (layout: w, h, solid, walls, exit): along the back walls, on free floor, clear of the doors. { id: { x, y } } */
  spots(L) {
    const B = HomeModules._bounds(L);
    if (!B) return {};
    const { x0, y0, x1, y1 } = B, free = (x, y) => x >= 0 && y >= 0 && x < L.w && y < L.h && !L.solid[y * L.w + x] && !(L.walls && L.walls[y * L.w + x]);
    const used = new Set(typeof HomeWings !== 'undefined' ? HomeWings.KEYS.flatMap(k => HomeWings.ROOMS[k].doors.map(([dx, dy]) => (dx > x1 ? dx - 1 : dx) + ',' + (dy > y1 ? dy - 1 : dy))) : []);   // (never in front of a doorway to a built-on room...)
    if (L.exit) used.add(L.exit[0] + ',' + Math.min(L.exit[1], y1));                                           // (...or the front door)
    const near = (tx, ty) => {                                                                                  // the free tile nearest (tx, ty), not taken yet
      let best = null, bd = Infinity;
      for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) { const d = Math.hypot(x - tx, y - ty); if (free(x, y) && !used.has(x + ',' + y) && d < bd) { bd = d; best = [x, y]; } }
      if (best) used.add(best.join(','));
      return best;
    };
    const out = {}, put = (id, tx, ty, dx = 0.5, dy = 0.5, extra) => { const t = near(tx, ty); if (t) out[id] = Object.assign({ x: t[0] + dx, y: t[1] + dy }, extra); return t; };
    // Each in a corner or along a back wall, a tile clear of the house's own furniture and of each other (they are drawn bigger than a tile)
    put('music_box', x1, y0 + 3, 0.5, 0.3);                                                 // by the right wall, clear of the poster and the wardrobe on the back wall
    put('card_desk', x0, y0 + 3, 0.42, 0.5);                                                // along the left wall, a tile past the bed
    put('kitchen', x0, y1, 0.42, 0.5);                                                      // the front corner (its counter stands behind the stove)
    const f = put('flower_boxes', x0 + 1, y1, 1, 0.55, { along: 'x' });                     // along the front wall, by the window side of the door
    if (f) used.add((f[0] + 1) + ',' + f[1]);
    put('long_table', x1, y0 + 4, 0.45, 0.75);                                              // folded up by the right wall until a party
    out.cozy_rug = { x: (x0 + x1 + 1) / 2, y: (y0 + y1 + 1) / 2 + 0.2, flat: true };       // a round rug in the middle
    return out;
  },
  /** Where the add-ons stand outside a home site: { lanterns: [{ x, y }, { x, y }], garden: { x, y, along }, mailbox: { x, y } }, `along` the wall ('x' or 'y'). */
  outside(site) {
    if (!site) return {};
    const east = site.facing === 'e', w = east ? site.h : site.w, door = east ? site.doorY - site.y0 : site.doorX - site.x0;
    const at = (u, v) => (east ? { x: site.x1 + 1 + v, y: site.y0 + u } : { x: site.x0 + u, y: site.y1 + 1 + v });
    const gardenU = door + 2.1 <= w - 0.6 ? door + 2.1 : Math.max(0.9, door - 1.1), mailU = door >= 1 ? -0.15 : w + 0.15;
    return { lanterns: [at(door - 0.08, 0.12), at(door + 1.08, 0.12)], garden: Object.assign(at(gardenU, 0.55), { along: east ? 'y' : 'x' }), mailbox: at(mailU, 0.95) };                                    // (the mailbox out on the lawn, clear of the house's woodpile)
  },
  /** The mods of the home at a grid, from what was sent (HomeModules.live). */
  of: grid => (HomeModules.live && HomeModules.live[grid]) || null,
};

/** Pure (client + server): picking from the Sunroom's plants, and the garden and mailbox outside your own home. */
function findHomeModuleInteraction(map, p) {
  if (p.asleep || p.down > 0) return null;
  const grid = map.grid || '', REACH = 1.3;
  if (map.kind === 'room') {
    const site = Grids.siteOf(grid);
    if (!site || !site.def.home || typeof HomeWings === 'undefined' || HomeWings.roomAt(p.x, p.y) !== 'sunroom') return null;
    const [hit] = HomeCrafts.near(map, p, def => def.id === 'potted_plant');
    return hit ? { kind: 'home_pick', label: 'Pick from the plants', dist: hit.dist, what: 'sunroom' } : null;
  }
  if (grid || !(p.home >= 0)) return null;
  const mods = HomeModules.of('out:' + p.home), at = mods && HomeModules.outside(BuildingSites.list[p.home]);
  let best = null;
  for (const what of ['garden', 'mailbox']) {
    const d = at && HomeModules.has(mods, what) ? Math.hypot(p.x - at[what].x, p.y - at[what].y) : Infinity;
    if (d <= REACH + (what === 'garden' ? 0.4 : 0) && (!best || d < best.dist)) best = { kind: 'home_pick', label: what === 'garden' ? 'Pick berries' : 'Check the mail', dist: d, what };
  }
  return best;
}
Interactions.extra.push(findHomeModuleInteraction);
InteractionHandlers.home_pick = (server, id, p, action) => server._homePick(id, p, action.what);

Object.assign(GameServer.prototype, {
  /** A player's key (homes and cards are kept by it). */
  _homeKey(id) { return this.playerKeys[id] || 'seat:' + id; },
  /** What is built at this player's home: { id: level }. */
  _homeMods(id) { const m = this.interiors && this.interiors.modules; return (m && m[this._homeKey(id)]) || {}; },
  /** In your own home (the house or one of its expansions)? (else a notice, and false) */
  _atHome(id, what) {
    const p = this.players[id], H = p && this._venueHome(id);
    if (H && gridOf(p) === H.grid) return H;
    this._notice(id, `\u{1F3E0} Go inside your home to ${what}`);
    return null;
  },
  /** { module }: build a home upgrade, expansion or add-on, or take it up a level, from what is in your bag. */
  _homeBuild(id, cmd = {}) {
    const p = this.players[id], inv = this.inventories[id], M = HomeModules.get(cmd.module);
    if (!p || !inv || !M || !this._atHome(id, 'build it')) return false;
    const key = this._homeKey(id), all = this.interiors.modules || (this.interiors.modules = {});
    if (Array.isArray(all[key]) || !all[key]) all[key] = HomeModules.clean(all[key]) || {};
    const mods = all[key], now = HomeModules.level(mods, M.id);
    if (now >= M.levels.length) { this._notice(id, M.levels.length > 1 ? `Your ${M.name} is as grand as it gets!` : `Your home already has the ${M.name}`); return false; }
    const L = M.levels[now], short = L.cost.filter(([item, n]) => !inv.has(item, n));
    if (short.length) { this._notice(id, `The ${M.name}${M.levels.length > 1 ? ' (level ' + (now + 1) + ')' : ''} needs ${short.map(([item, n]) => `${n} ${ItemDefs[item].name}`).join(', ')}`); return false; }
    for (const [item, n] of L.cost) inv.remove(item, n);
    mods[M.id] = now + 1;
    this.inventoryRev[id]++; this._homeModsDirty = true; this._homeModsSync();     // (a room built on: the home grows at once)
    this._notice(id, now ? `${M.icon} ${M.name} is now level ${now + 1}! ${L.perk}.` : `${M.icon} ${M.name} built! ${L.perk}.`);
    this.pendingEvents.push({ type: 'homeBuilt', to: id, module: M.id, level: now + 1 });
    return true;
  },
  /** The day number, for the things you may pick once a day. */
  _homeDay() { return Math.floor(GameSettings.totalHours(this.tick) / 24); },
  /** Pick from the Sunroom's plants or the Front Garden, or take the day's letter from the Mailbox (once a day each). */
  _homePick(id, p, what) {
    const D = HOME_DAILY[what], inv = this.inventories[id];
    if (!D || !inv || !p) return [];
    const key = this._homeKey(id), site = this.interiors.homeOf(key), mods = this._homeMods(id);
    if (site < 0 || !HomeModules.has(mods, what)) return [];
    if (what === 'sunroom' ? gridOf(p) !== this.interiors.gridFor(id, BuildingSites.list[site]) || HomeWings.roomAt(p.x, p.y) !== 'sunroom' : gridOf(p) || p.home !== site) return [];
    const daily = this.interiors.daily || (this.interiors.daily = {}), mine = daily[key] || (daily[key] = {}), day = this._homeDay();
    if (mine[what] === day) { this._notice(id, what === 'mailbox' ? '\u{1F4EA} No more mail today. Come back tomorrow!' : `${D.icon} Nothing more to pick today. Come back tomorrow!`); return []; }
    const got = {};
    for (let i = 0; i < D.n; i++) { const item = D.items[Birthdays._hash(key + ':' + what + ':' + day + ':' + i) % D.items.length], n = item === 'gold_coin' ? 3 : 1; if (inv.add(item, n) === 0) got[item] = (got[item] || 0) + n; }
    if (!Object.keys(got).length) { this._notice(id, 'Your bag is full'); return []; }
    mine[what] = day;
    this.inventoryRev[id]++;
    const list = Object.entries(got).map(([g, n]) => `${n} ${ItemDefs[g].name}`);
    this._notice(id, `${D.icon} ${D.said}: ${list.join(', ')}!`);
    return Object.keys(got);
  },
  /** Make party cards at home: a sheet of Wrapping Paper each time (more with the Card Desk). */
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
    const say = (icon, text, got) => { const list = Object.entries(got).map(([g, n]) => `${n} ${ItemDefs[g].name}${n > 1 && !/s$| of /.test(ItemDefs[g].name) ? 's' : ''}`); if (list.length) this._notice(P.host, `${icon} ${text}: ${list.join(', ')}`); };
    if (when === 'start') {
      const baked = {};
      for (const [item, n] of HomeModules.baking(mods)) if (inv.add(item, n) === 0) baked[item] = n;
      say('\u{1F373}', 'The kitchen baked for your party', baked);
      const pr = HomeModules.presents(mods);
      if (pr.each && guests.length) {
        const got = {};
        guests.forEach(a => { for (let k = 0; k < pr.each; k++) { const g = pr.from[Birthdays._hash(a.id + ':' + P.hours.setup + ':' + k) % pr.from.length]; if (inv.add(g, 1) === 0) got[g] = (got[g] || 0) + 1; } });
        say('\u{1F337}', 'Your guests brought presents', got);
      }
      this.inventoryRev[P.host]++;
    }
    if (when === 'end') { const fond = HomeModules.fondAfter(mods); if (fond) for (const a of guests) this.friendship.reward(P.host, a, fond); }
  },
  /** A built-on room of this home party's host that a guest could go off to (with a spot free), or null. */
  _homeRoomFor(P, guests) {
    const mods = this._homeMods(P.host), open = HomeWings.KEYS.filter(k => HomeModules.has(mods, k) && guests.filter(b => b.pAct && b.pAct.k === 'room' && b.pAct.room === k && b.pAct.until > this.tick).length < HomeWings.ROOMS[k].spots.length - 1);
    if (!open.length) return null;
    const room = open[Math.floor(this._chatRand() * open.length)], taken = new Set(guests.filter(b => b.pAct && b.pAct.k === 'room' && b.pAct.room === room && b.pAct.until > this.tick).map(b => b.pAct.i));
    const free = HomeWings.ROOMS[room].spots.map((q, i) => i).filter(i => !taken.has(i));
    return { room, i: free[Math.floor(this._chatRand() * free.length)] };
  },
  /** A party guest gone off into the Sunroom or the Playroom: to its spot in there (smelling the flowers, playing at the tables, a cup of punch), and it
   *  says something about it if somebody is in there to hear. */
  _homeRoomThink(a, def, dt, P) {
    const t = a.pAct, q = HomeWings.spots(t.room)[t.i];
    if (!q) { t.until = this.tick; return false; }
    const [x, y, fx, fy, act] = q, got = this._workWalk(a, def, x, y, 0.15, dt);
    if (got === false) { if (a.act) delete a.act; return true; }
    a.state = 'idle'; this.animals._steerAlong(a, 0, 0, 0);
    if (got === null) { t.until = this.tick; return true; }
    a.facing = Math.atan2(fy - a.y, fx - a.x);
    if (act) { if (a.act !== act) a.act = act; } else if (a.act) delete a.act;
    if (!t.said) {
      t.said = true;
      if (this._chatRand() < 0.35 && this.humanIds().some(h => { const pl = this.players[h]; return pl && gridOf(pl) === P.grid && HomeWings.roomAt(pl.x, pl.y) === t.room; })) { const L = HomeWings.TALK[t.room]; this._ponySay(a, L[Birthdays._hash(a.id + ':' + this.tick) % L.length], true); }
    }
    return true;
  },
  /** What the clients see of every home (map.homeMods: its room, its expansions and 'out:<site>' for what stands outside), when it changed. */
  _homeModsSync() {
    const all = (this.interiors && this.interiors.modules) || {}, out = {}, paintAll = (this.interiors && this.interiors.paint) || {}, paint = {};
    for (const [site, o] of Object.entries(this.interiors ? this.interiors.owners : {})) {
      const pn = this.interiors.homes[o.key], pk = paintAll[o.key];                              // (what is painted in each home: homeCrafts.js PAINTING)
      if (pk && pn !== undefined && Object.keys(pk).length) { const room = Grids.room(Number(site), pn), c = {}; for (const [spot, dye] of Object.entries(pk)) if (ItemDefs[dye]) c[spot] = ItemDefs[dye].color; paint[room] = c; }
      const mods = HomeModules.clean(all[o.key]), n = this.interiors.homes[o.key];
      if (!mods || n === undefined) continue;
      const room = Grids.room(Number(site), n);
      out[room] = mods;
      if (HOME_MODULES.some(M => M.kind === 'outside' && mods[M.id])) out['out:' + site] = mods;
    }
    const pj = JSON.stringify(paint);
    if (pj !== this._homePaintJson) { this._homePaintJson = pj; this.map.homePaint = Object.keys(paint).length ? paint : null; this.stockRev++; }
    const json = JSON.stringify(out);
    if (json !== this._homeModsJson) {
      this._homeModsJson = json; this.map.homeMods = Object.keys(out).length ? out : null; HomeModules.live = this.map.homeMods; this.stockRev++;
      for (const gid of this.grids.ids()) { const w = this.grids.worlds.get(gid), site = Grids.siteOf(gid); if (w && w.plan && site && site.def.home && w.plan.layout !== Grids.plan(gid).layout) this.grids.drop(gid); }   // (a room built on: the home is rebuilt bigger, everybody inside stays where they stand)
    }
    this._homeModsDirty = false;
  },
});
