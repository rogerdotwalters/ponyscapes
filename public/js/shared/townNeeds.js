'use strict';
/* SHARED (server) - TOWN NEEDS (docs/AUTONOMOUS_TOWNS_ROADMAP.md, M2): every town pony has a belly (0-100, `a.belly`, saved with it) that empties
 * through the day (more slowly asleep) and three meals to fill it: breakfast, lunch and dinner, when the town's schedule says (townLife.js).
 *  - Breakfast and dinner are eaten at home, from the home's PANTRY first (`town.pantry[houseKey]`, saved with the town), then from the Granary.
 *    Lunch is eaten out: the Granary first (a baked treat if there is one: workshopSystem.js), then the pantry. A pony with no home eats from the Granary.
 *  - At the end of the working day (17:00) each home's pantry is stocked from the Granary, up to NEEDS.pantryPerBed foods a bed: the ponies BUY
 *    supper and breakfast at the market and bring it home (townMarket.js; _needsStock is the free version, without the market).
 *  - Dinner is COOKED at home first (a dish from the pantry fills more), then a treat for afters, if there is one (townKitchen.js).
 *  - One food fills `max(NEEDS.fillMin, its hunger x NEEDS.fillPerHunger)`, up to NEEDS.fillMax; a pony still hungry after one eats a second.
 *  - Below NEEDS.hungry a pony works slower (_needsPace) and the town is less happy; at NEEDS.starving it stops working and looks for food every hour.
 * The last meal of each town is `this.townMeals[town] = { ate, missed, treats, meal }` (the Town window, happiness: townSystem.js). */
const NEEDS = Object.freeze({ max: 100, start: 80, drainPerHour: 4, sleepDrainPerHour: 2, hungry: 35, starving: 5, fillPerHunger: 2.5, fillMin: 20, fillMax: 60, seconds: 70,
  pantryPerBed: 3, stockHour: 17, hungrySpeed: 0.75, meals: Object.freeze(['breakfast', 'lunch', 'dinner']) });

const TownNeeds = {
  /** How much one food fills a belly. */
  fill(item) { const h = TownNeeds.hunger(item); return h > 0 ? Math.max(NEEDS.fillMin, Math.min(NEEDS.fillMax, h * NEEDS.fillPerHunger)) : 0; },
  /** A food's hunger value (ItemDefs[i].food = { hunger, thirst }). */
  hunger: i => { const d = ItemDefs[i], f = d && d.food; return f ? (typeof f === 'object' ? f.hunger || 0 : d.hunger || 0) : 0; },
  edible: i => !!(ItemDefs[i] && ItemDefs[i].food && !ItemDefs[i].seed && TownNeeds.hunger(i) > 0),
  /** Words for how full a pony is. */
  word: b => (b === undefined ? '' : b <= NEEDS.starving ? 'Starving' : b < NEEDS.hungry ? 'Hungry' : b < 70 ? 'Peckish' : 'Well fed'),
  /** A saved pantry: { item: count } of foods, at most 99 of each, at most 24 kinds. */
  sanitizePantry(q) {
    if (!q || typeof q !== 'object') return null;
    const out = {};
    for (const [k, items] of Object.entries(q).slice(0, 200)) {
      if (!/^\d{1,16}$/.test(k) || !items || typeof items !== 'object') continue;
      const p = {};
      for (const [i, n] of Object.entries(items).slice(0, 24)) if (TownNeeds.edible(i) && Number.isFinite(n) && n >= 1) p[i] = Math.min(99, Math.floor(n));
      if (Object.keys(p).length) out[k] = p;
    }
    return Object.keys(out).length ? out : null;
  }
};

if (typeof GameServer !== 'undefined') Object.assign(GameServer.prototype, {
  _needsResidents(t) { const out = [], all = this.animals.all(); for (let i = 0; i < all.length; i++) { const a = all[i]; if (a.owner && a.town && a.town.id === t.id && AnimalDefs[a.type] && AnimalDefs[a.type].pony) out.push(a); } return out; },
  /** Every town's residents at once: { townId: [pony] } (one walk over the animals instead of one per town). */
  _needsResidentsByTown() {
    const out = {}, all = this.animals.all();
    for (let i = 0; i < all.length; i++) { const a = all[i]; if (a.owner && a.town && AnimalDefs[a.type] && AnimalDefs[a.type].pony) (out[a.town.id] || (out[a.town.id] = [])).push(a); }
    return out;
  },
  _needsGranary(t) { return Stockpiles.keysNear(this.map, t.x, t.y, t.r).filter(k => Stockpiles.resourceAt(this.map, k) === 'produce').map(k => this.map.stockpiles[k].items); },

  /** Once a second: bellies empty with the game clock; a town sits down to each meal as its block starts; pantries are stocked after work; a starving pony forages. */
  _needsTick() {
    if (this.tick % secondsToTicks(1)) return;
    const hours = GameSettings.totalHours(this.tick), last = this._needsHours === undefined ? hours : this._needsHours;
    const dh = Math.max(0, Math.min(24, hours - last)); this._needsHours = hours;     // (a skipped night drains at most a day; the clock turned back drains nothing)
    const day = Math.floor(hours / 24), hour = hours - day * 24, towns = this._ensureTowns(), byTown = this._needsResidentsByTown();
    for (const t of Object.values(towns)) {
      const list = byTown[t.id];
      if (!list) continue;
      for (const a of list) {
        if (a.belly === undefined) a.belly = NEEDS.start;
        const asleep = !!a.inside || (this._lifeBlock && this._lifeBlock(a) === 'sleep');
        a.belly = Math.max(0, a.belly - dh * (asleep ? NEEDS.sleepDrainPerHour : NEEDS.drainPerHour));
      }
      const block = typeof Life !== 'undefined' ? Life.blockAt('adult', hour, day) : (hour >= 12 && hour < 13 ? 'lunch' : '');   // (meals are at the same hours for every age)
      if (NEEDS.meals.includes(block)) { const key = day + ':' + block; if ((t.mealKey || '') !== key) { t.mealKey = key; this._townMeal(t, block, list); } }
      if (hour >= NEEDS.stockHour && hour < 20 && t.stockDay !== day) { t.stockDay = day; if (this._marketShop) this._marketShop(t); else this._needsStock(t); }   // (the ponies buy it at the market: townMarket.js)
      for (const a of list) if (a.belly <= NEEDS.starving && !a.inside && (a.foraged || -1e9) < hours - 1) { a.foraged = hours; this._needsEat(a, t, 'snack'); }
    }
  },

  /** One pony eats a meal: from the pantry or the Granary (in the meal's order), a second food if it is still hungry. Returns { ate, treat }. */
  _needsEat(a, t, meal) {
    if (a.belly === undefined) a.belly = NEEDS.start;
    const home = a.town.house, pantries = t.pantry || (t.pantry = {}), pantry = home && Towns.home(this.map, home) ? (pantries[home] || (pantries[home] = {})) : null;
    const granary = this._needsGranary(t), isTreat = i => typeof Workshops !== 'undefined' && Workshops.treat(i);
    const sources = meal === 'lunch' ? granary.concat(pantry ? [pantry] : []) : (pantry ? [pantry] : []).concat(granary);
    let ate = 0, treat = false, cooked = null, dessert = false;
    if (this._foalShare && this._foalShare(a, meal)) { a.town.fed = true; return { ate: 1, treat: false, cooked: null, dessert: false, family: true }; }   // (a young pony shares the family pot: townFoals.js)
    if (meal === 'dinner' && pantry && this._kitchenDinner) {                            // (dinner is cooked at home, then a treat for afters: townKitchen.js)
      const b0 = a.belly;
      cooked = this._kitchenDinner(a, t, pantry); if (cooked) { ate++; if (this._foalCooked) this._foalCooked(a, a.belly - b0); }
      dessert = this._kitchenDessert(a, pantry); if (dessert) { ate++; treat = true; }
    }
    for (let n = 0; n < 2 && ((n === 0 && !ate) || a.belly < NEEDS.hungry + 5); n++) {
      let food = null, from = null;
      for (const pass of meal === 'lunch' ? [true, false] : [false]) {                  // (at lunch, a baked treat from anywhere first)
        for (const items of sources) { const f = Object.keys(items).find(i => items[i] > 0 && TownNeeds.edible(i) && (!pass || isTreat(i))); if (f) { food = f; from = items; break; } }
        if (food) break;
      }
      if (!food) break;
      if (from !== pantry && this._marketMeal) this._marketMeal(a, t, food);            // (food from the Granary is paid for, or given: townMarket.js)
      if (!--from[food]) delete from[food];
      a.belly = Math.min(NEEDS.max, a.belly + TownNeeds.fill(food)); ate++;
      if (isTreat(food)) treat = true;
      if (meal === 'snack') break;
    }
    if (pantry && !Object.keys(pantry).length) delete pantries[home];
    if (ate) { this.stockRev++; a.town.fed = true; } else if (meal !== 'snack') a.town.fed = false;
    return { ate, treat, cooked, dessert };
  },

  /** A town sits down to a meal: every resident eats; the town remembers how it went (and says so when ponies went without). */
  _townMeal(t, meal, list = this._needsResidents(t)) {
    if (typeof Family !== 'undefined') list = list.slice().sort((p, q) => Family.young(p, this.tick) - Family.young(q, this.tick));   // (grown ponies first: the cook, then the young ones at the family table)
    let ate = 0, missed = 0, treats = 0, cooked = 0, loved = 0, desserts = 0; const dishes = {};
    for (const a of list) {
      const r = this._needsEat(a, t, meal); if (r.ate) ate++; else missed++; if (r.treat) treats++;
      if (r.cooked) { cooked++; dishes[r.cooked.dish] = (dishes[r.cooked.dish] || 0) + 1; if (r.cooked.loved) loved++; }
      if (r.dessert) desserts++;
    }
    const meals = this.townMeals || (this.townMeals = {}); meals[t.id] = { ate, missed, treats, meal };
    if (meal === 'dinner') (this.townDinners || (this.townDinners = {}))[t.id] = { ate, missed, cooked, loved, desserts, dishes };   // (home cooking: townKitchen.js)
    const log = this._townLog(t.id); log.ate += ate; log.missed += missed;
    if (missed && this._raidTell) {
      const day = Seasons.at(this.tick).day;
      if (t.hungryDay !== day) { t.hungryDay = day; this._raidTell(t, `${missed} ${missed === 1 ? 'pony' : 'ponies'} in ${t.name} went without ${meal}: the Granary and their pantries are empty. Hungry ponies are unhappy and work slowly`); }
    }
    this._townsChanged();
  },

  /** After work: every home's pantry is stocked from the Granary, up to its share (pantryPerBed a bed), fairly: one food a home at a time. */
  _needsStock(t) {
    const homes = Towns.homesOf(this.map, t), granary = this._needsGranary(t), pantries = t.pantry || (t.pantry = {});
    const lived = new Set(this._needsResidents(t).map(a => a.town.house).filter(Boolean));
    const want = homes.filter(h => lived.has(h.key)).map(h => ({ h, cap: h.beds * NEEDS.pantryPerBed }));
    const count = k => Object.values(pantries[k] || {}).reduce((n, c) => n + c, 0);
    let moved = 0;
    for (let round = 0; round < 99; round++) {
      let any = false;
      for (const { h, cap } of want) {
        if (count(h.key) >= cap) continue;
        const from = granary.find(items => Object.keys(items).some(i => items[i] > 0 && TownNeeds.edible(i) && !(typeof Workshops !== 'undefined' && Workshops.treat(i))));   // (treats stay in the Granary, for lunch)
        if (!from) return this._needsStocked(moved);
        const food = Object.keys(from).find(i => from[i] > 0 && TownNeeds.edible(i) && !(typeof Workshops !== 'undefined' && Workshops.treat(i)));
        if (!--from[food]) delete from[food];
        const p = pantries[h.key] || (pantries[h.key] = {}); p[food] = (p[food] || 0) + 1; moved++; any = true;
      }
      if (!any) break;
    }
    return this._needsStocked(moved);
  },
  _needsStocked(moved) { if (moved) { this.stockRev++; this._townsChanged(); } return moved; },

  /** Work pace with an empty belly: a hungry pony works slower. */
  _needsPace(a) { return a.town && a.belly !== undefined && a.belly < NEEDS.hungry ? NEEDS.hungrySpeed : 1; },
  /** Food in a home's pantry (for the Town window). */
  _needsPantry(t, key) { return Object.values((t.pantry || {})[key] || {}).reduce((n, c) => n + c, 0); }
});
