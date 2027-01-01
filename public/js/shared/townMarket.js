'use strict';
/* SHARED (server) - THE MARKET (docs/AUTONOMOUS_TOWNS_ROADMAP.md, M4): town ponies BUY their food with the wages they earn (townBank.js), and the
 * money goes back into the town's treasury, so it can pay wages again.
 *  - Every food has a price in copper: MARKET.perHunger copper a point of hunger it fills (at least 1), times the town's PRICE FACTOR, which follows
 *    supply: plenty in the Granary (several days of food for everypony) makes food cheap, an emptying Granary makes it dear (MARKET.minFactor..maxFactor).
 *  - SHOPPING: after work (NEEDS.stockHour, townNeeds.js) every pony with a home buys food from the Granary into its home's pantry, up to its share
 *    (NEEDS.pantryPerBed). What its favourite dish still needs first (townKitchen.js), else its favourite food (one per pony, from its id), then whatever fills most for the money. It pays from its pocket, then
 *    from its savings if the town has a Bank, then (a married pony sharing a home) from its spouse's. A pony with no money buys nothing.
 *  - MEALS from the Granary (lunch, or any meal when the pantry is bare) are paid the same way; a pony that cannot pay is fed anyway (the town looks
 *    after its own) and the ledger counts it as `free`.
 *  - The ledger's `sales` (and `income`) count what the market took in; a dear day goes into the morning report. */
const MARKET = Object.freeze({ perHunger: 0.3, minFactor: 0.6, maxFactor: 2.5, daysOfFood: 3, dear: 1.5 });

const TownMarket = {
  /** The base price of a food, in copper (before the town's price factor). */
  base(item) { const h = typeof TownNeeds !== 'undefined' ? TownNeeds.hunger(item) : 0; return Math.max(1, Math.round(h * MARKET.perHunger)); },
  /** The price factor for `food` items in store and `ponies` to feed: 1 at MARKET.daysOfFood days of three meals each, cheaper with more, dearer with less. */
  factor(food, ponies) {
    if (!ponies) return 1;
    const days = food / (ponies * 3);
    return Math.max(MARKET.minFactor, Math.min(MARKET.maxFactor, (MARKET.daysOfFood + 0.5) / (days + 0.5)));
  },
  /** A pony's favourite food (the same every time), among `choices`. */
  favourite(id, choices) { if (!choices.length) return null; const s = typeof Life !== 'undefined' ? Life.seed(id + ':food') : 0; return choices.slice().sort()[s % choices.length]; }
};

if (typeof GameServer !== 'undefined') Object.assign(GameServer.prototype, {
  /** The price factor of a town now (from its Granary and its residents). */
  _marketFactor(t, granary = this._needsGranary(t)) {
    const food = granary.reduce((n, items) => n + Object.entries(items).filter(([i]) => TownNeeds.edible(i)).reduce((m, [, c]) => m + c, 0), 0);
    return TownMarket.factor(food, this._needsResidents(t).length);
  },
  _marketPrice(t, item, factor = this._marketFactor(t)) { return Math.max(1, Math.round(TownMarket.base(item) * factor)); },
  /** What a pony can spend: its pocket, and its savings when its town has a Bank. */
  _marketMoney(a, t) { return this._marketMates(a).reduce((n, x) => n + this._marketOwn(x, t), 0); },
  _marketOwn(a, t) { return (a.purse || 0) + (typeof TownBank !== 'undefined' && TownBank.bankOf(this.map, t, this._bankList()) ? a.savings || 0 : 0); },
  /** Who pays for a pony's food: itself, then its spouse if they share a home (a household's food budget: townFamily.js). */
  _marketMates(a) {
    const sp = a.spouse && this.animals.animals[a.spouse];
    return sp && sp.town && a.town && sp.town.house && sp.town.house === a.town.house ? [a, sp] : [a];
  },
  /** A pony pays `copper` to its town (pocket first, then savings): true when it could. */
  _marketPay(a, t, copper) {
    if (this._marketMoney(a, t) < copper) return false;
    let owe = copper;
    for (const x of this._marketMates(a)) {                                                            // (its own money first, then its spouse's)
      const part = Math.min(owe, this._marketOwn(x, t)), fromPocket = Math.min(x.purse || 0, part);
      x.purse = (x.purse || 0) - fromPocket; if (part > fromPocket) x.savings -= part - fromPocket;
      owe -= part;
      if (!owe) break;
    }
    if (this._treasuryIn) this._treasuryIn(t, copper);
    if (this._ledgerToday) this._ledgerToday(t).sales = (this._ledgerToday(t).sales || 0) + copper;
    return true;
  },
  /** A pony eats `item` from the Granary (townNeeds.js): it pays for it if it can, else the town feeds it for free. */
  _marketMeal(a, t, item) {
    if (this._marketPay(a, t, this._marketPrice(t, item))) return true;
    if (this._ledgerToday) this._ledgerToday(t).free = (this._ledgerToday(t).free || 0) + 1;
    return false;
  },

  /** After work: every pony with a home buys food for its home's pantry, up to its share, with its own money. Returns how many foods were bought. */
  _marketShop(t) {
    const granary = this._needsGranary(t), pantries = t.pantry || (t.pantry = {}), factor = this._marketFactor(t);
    const isTreat = i => typeof Workshops !== 'undefined' && Workshops.treat(i);
    const count = k => Object.values(pantries[k] || {}).reduce((n, c) => n + c, 0);
    const stock = () => { const s = {}; for (const items of granary) for (const [i, c] of Object.entries(items)) if (c > 0 && TownNeeds.edible(i) && !isTreat(i)) s[i] = (s[i] || 0) + c; return s; };
    const takeOne = item => { const from = granary.find(items => items[item] > 0); if (!from) return false; if (!--from[item]) delete from[item]; return true; };
    const byHome = {};
    for (const a of this._needsResidents(t)) if (a.town.house && Towns.home(this.map, a.town.house)) (byHome[a.town.house] = byHome[a.town.house] || []).push(a);
    let bought = 0;
    for (let round = 0; round < NEEDS.pantryPerBed; round++) {                                        // (a round at a time, so every home gets its turn while food lasts)
      for (const [key, ponies] of Object.entries(byHome)) for (const a of ponies) {
        if (count(key) >= ponies.length * NEEDS.pantryPerBed) continue;
        const have = stock(), choices = Object.keys(have);
        if (!choices.length) return this._marketDone(t, bought + (this._kitchenTreats ? this._kitchenTreats(t, granary, factor) : 0));
        const fav = (this._kitchenWant && this._kitchenWant(a, choices, pantries[key])) || TownMarket.favourite(a.id, choices), money = this._marketMoney(a, t);
        const value = i => TownNeeds.fill(i) / this._marketPrice(t, i, factor);
        const pick = (fav && this._marketPrice(t, fav, factor) <= money) ? fav : choices.filter(i => this._marketPrice(t, i, factor) <= money).sort((p, q) => value(q) - value(p))[0];
        if (!pick || !this._marketPay(a, t, this._marketPrice(t, pick, factor)) || !takeOne(pick)) continue;
        const p = pantries[key] || (pantries[key] = {}); p[pick] = (p[pick] || 0) + 1; bought++;
      }
    }
    if (this._kitchenTreats) bought += this._kitchenTreats(t, granary, factor);                     // (rest days: a treat for every home, townKitchen.js)
    return this._marketDone(t, bought);
  },
  _marketDone(t, bought) {
    if (bought) { this.stockRev++; this._townsChanged(); }
    const f = this._marketFactor(t);
    if (f >= MARKET.dear && this._townNote) this._townNote(t.id, `Food was dear at the market (prices x${f.toFixed(1)}): the Granary is running low`);
    return bought;
  },

  /** For the town summary: the price factor and the price of each food in store (cheapest first, a few). */
  _marketSummary(t) {
    const granary = this._needsGranary(t), factor = this._marketFactor(t, granary), seen = new Set();
    for (const items of granary) for (const [i, c] of Object.entries(items)) if (c > 0 && TownNeeds.edible(i)) seen.add(i);
    const prices = [...seen].map(i => [i, this._marketPrice(t, i, factor)]).sort((p, q) => p[1] - q[1]).slice(0, 6);
    return { factor: Math.round(factor * 100) / 100, prices };
  }
});
