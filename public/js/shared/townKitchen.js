'use strict';
/* SHARED (server) - HOME COOKING (docs/AUTONOMOUS_TOWNS_ROADMAP.md, M5): every home has a KITCHEN (a Pony Cottage a small one, a Family House a
 * bigger one: StructureDefs[c].kitchen), and at DINNER a town pony cooks from its home's pantry (townNeeds.js) before it eats anything raw.
 *  - A DISH (KITCHEN_DISHES) takes a few ingredients from the pantry: an item, or a kind of food (veg, fruit, mushroom). It fills more than the
 *    same food eaten raw (KITCHEN.bonus, more in a bigger kitchen and from a better cook), and the town is happier for home-cooked dinners.
 *    With no dish to make, raw meat, fish or an egg is cooked the way a campfire cooks it (COOK_RECIPES, recipeDefs.js) and eaten.
 *  - COOKING SKILL: a grown pony learns from each dinner it cooks (`a.cook`, saved with it), up the same five levels as a profession
 *    (craftLevels.js). Each level makes its dishes fill a little more.
 *  - FAVOURITE DISH: one per pony, the same every time (from its look). It cooks it when it can (and loves it: the town is happier), and at the
 *    market it buys what the dish still needs before anything else (townMarket.js _marketShop).
 *  - TREATS: on rest days (Saturday and Sunday) every family buys one treat for after dinner (a Bakery treat or Cider Mill cider, from the
 *    Granary, paid for like any food). A treat in the pantry is eaten as dessert.
 * How the last dinner went is `this.townDinners[town] = { ate, cooked, loved, desserts, dishes: { name: n } }` (the Town window, happiness). */
const KITCHEN = Object.freeze({ bonus: 1.3, perKitchen: 0.1, perLevel: 0.05, xp: Object.freeze([0, 10, 30, 70, 150]), loved: 2, treatsPerHome: 1 });

/** Home dishes, best first: `use` names items or kinds of food (Kitchen.kind). */
const KITCHEN_DISHES = Object.freeze([
  { id: 'harvest_stew', name: 'Harvest Stew', use: { veg: 3 } },
  { id: 'pumpkin_soup', name: 'Pumpkin Soup', use: { pumpkin: 1, veg: 1 } },
  { id: 'corn_chowder', name: 'Corn Chowder', use: { corn: 1, veg: 1 } },
  { id: 'baked_potatoes', name: 'Baked Potatoes', use: { potato: 2 } },
  { id: 'mushroom_soup', name: 'Mushroom Soup', use: { mushroom: 2 } },
  { id: 'apple_crumble', name: 'Apple Crumble', use: { apple: 2, wheat: 1 } },
  { id: 'omelette', name: 'Omelette', use: { egg: 2 } },
  { id: 'veggie_stew', name: 'Veggie Stew', use: { veg: 2 } },
  { id: 'fruit_salad', name: 'Fruit Salad', use: { fruit: 2 } },
  { id: 'milk_porridge', name: 'Milk Porridge', use: { wheat: 1, milk: 1 } },
  { id: 'porridge', name: 'Porridge', use: { wheat: 2 } }
].map(d => Object.freeze(d)));

const Kitchen = {
  VEG: Object.freeze(['turnip', 'potato', 'carrot', 'pumpkin', 'corn', 'tomato']),
  /** The kind of a food, for dishes: veg, fruit (apples and berries), mushroom, apple (any apple), or null. */
  kind(i) {
    const d = typeof Foods !== 'undefined' && Foods.get ? Foods.get(i) : null, cat = d && d.category;
    if (Kitchen.VEG.includes(i)) return 'veg';
    if (cat === 'mushroom') return 'mushroom';
    if (/apple$/.test(i)) return 'apple';
    if (cat === 'berry' || i === 'strawberry' || i === 'banana') return 'fruit';
    return null;
  },
  /** Does `item` count as `want` (an item id or a kind)? Apples are fruit too. */
  fits(item, want) { if (item === want) return true; const k = Kitchen.kind(item); return k === want || (want === 'fruit' && k === 'apple'); },
  /** A treat for after dinner (a Bakery treat, or cider). */
  treat: i => i === 'apple_cider' || (typeof Workshops !== 'undefined' && Workshops.treat(i)),
  /** A pony's favourite dish (the same every time: from its look and its id). */
  favourite(a) { const s = typeof Life !== 'undefined' ? Life.seed((Array.isArray(a.look) ? a.look.join(',') : '') + ':' + a.id + ':dish') : 0; return KITCHEN_DISHES[s % KITCHEN_DISHES.length]; },
  dish: id => KITCHEN_DISHES.find(d => d.id === id) || null,
  /** The ingredients a dish would take from `pantry` ({ item: n }), or null if it cannot be made. Plentiful items first. */
  plan(dish, pantry) {
    const left = Object.assign({}, pantry), take = {};
    for (const [want, n] of Object.entries(dish.use)) {
      for (let k = 0; k < n; k++) {
        const item = Object.keys(left).filter(i => left[i] > 0 && Kitchen.fits(i, want)).sort((p, q) => left[q] - left[p] || (p < q ? -1 : 1))[0];
        if (!item) return null;
        left[item]--; take[item] = (take[item] || 0) + 1;
      }
    }
    return take;
  },
  /** What a dish still needs, given `pantry`: [want, ...] (item ids or kinds), one entry per missing piece. */
  missing(dish, pantry) {
    const left = Object.assign({}, pantry), out = [];
    for (const [want, n] of Object.entries(dish.use)) for (let k = 0; k < n; k++) {
      const item = Object.keys(left).find(i => left[i] > 0 && Kitchen.fits(i, want));
      if (item) left[item]--; else out.push(want);
    }
    return out;
  },
  /** How much a dish fills: its ingredients raw, times the kitchen bonus (bigger kitchens and better cooks: more). */
  fill(take, kitchen = 1, level = 1) {
    const raw = Object.entries(take).reduce((n, [i, c]) => n + TownNeeds.fill(i) * c, 0);
    return Math.min(NEEDS.max, raw * (KITCHEN.bonus + KITCHEN.perKitchen * (Math.max(1, kitchen) - 1) + KITCHEN.perLevel * (Math.max(1, level) - 1)));
  },
  level: a => (typeof Levels !== 'undefined' ? Levels.of(a.cook || 0, KITCHEN.xp) : 1),
  /** A raw food a campfire would cook, and what it cooks into (from COOK_RECIPES). */
  roast(i) { const d = typeof Foods !== 'undefined' && Foods.get ? Foods.get(i) : null; return d && d.cooksInto && ItemDefs[d.cooksInto] ? d.cooksInto : null; }
};

if (typeof GameServer !== 'undefined') Object.assign(GameServer.prototype, {
  /** A home's kitchen size (1 for a cottage). */
  _kitchenOf(key) { const h = Towns.home(this.map, key), def = h && StructureDefs[h.type]; return (def && def.kitchen) || 1; },

  /** Dinner at home: the pony cooks a dish (its favourite if it can) from the pantry and eats it. Returns { dish, loved } or null. */
  _kitchenDinner(a, t, pantry) {
    if (!pantry) return null;
    const fav = Kitchen.favourite(a), lv = Kitchen.level(a), kitchen = this._kitchenOf(a.town.house);
    let dish = null, take = Kitchen.plan(fav, pantry);
    if (take) dish = fav;
    else for (const d of KITCHEN_DISHES) { take = Kitchen.plan(d, pantry); if (take) { dish = d; break; } }
    let fill, name;
    if (dish) { fill = Kitchen.fill(take, kitchen, lv); name = dish.name; }
    else {                                                                                          // (no dish: roast what a campfire would)
      const raw = Object.keys(pantry).find(i => pantry[i] > 0 && Kitchen.roast(i));
      if (!raw) return null;
      const into = Kitchen.roast(raw); take = { [raw]: 1 }; fill = TownNeeds.fill(into); name = ItemDefs[into].name;
    }
    for (const [i, c] of Object.entries(take)) { pantry[i] -= c; if (pantry[i] <= 0) delete pantry[i]; }
    a.belly = Math.min(NEEDS.max, a.belly + fill);
    const loved = dish === fav;
    if (typeof Life === 'undefined' || Life.canWork(Life.stageOf(a, this.tick).id)) this._kitchenLearn(a, loved ? KITCHEN.loved : 1);   // (only grown ponies cook and learn)
    return { dish: name, loved };
  },

  /** Cooking experience: a level-up is told to the owner. */
  _kitchenLearn(a, n) {
    const before = Kitchen.level(a);
    a.cook = (a.cook || 0) + n;
    const after = Kitchen.level(a);
    if (after > before && a.owner) {
      const word = Levels.name(after), name = Stable.nameOf(a);
      this._notice(a.owner, `\u{1F373} ${name} is now ${/^[AEIOU]/.test(word) ? 'an' : 'a'} ${word} cook: its dinners fill ${Math.round(KITCHEN.perLevel * (after - 1) * 100)}% more`);
      if (this._ponySay) this._ponySay(a, `My cooking is getting better!`, true);
    }
    this._petsMemo = null;
  },

  /** After dinner: a treat from the pantry, if there is one. True when the pony had dessert. */
  _kitchenDessert(a, pantry) {
    const i = pantry && Object.keys(pantry).find(k => pantry[k] > 0 && Kitchen.treat(k));
    if (!i) return false;
    if (!--pantry[i]) delete pantry[i];
    a.belly = Math.min(NEEDS.max, a.belly + TownNeeds.fill(i));
    return true;
  },

  /** At the market: what the pony wants first for its favourite dish (an item among `choices`), or null. */
  _kitchenWant(a, choices, pantry) {
    const need = Kitchen.missing(Kitchen.favourite(a), pantry || {});
    for (const want of need) { const i = choices.filter(c => Kitchen.fits(c, want)).sort()[0]; if (i) return i; }
    return null;
  },

  /** Rest-day shopping: every home buys a treat for after dinner (the pony with the most money pays). Returns how many were bought. */
  _kitchenTreats(t, granary, factor) {
    const day = Math.floor(GameSettings.totalHours(this.tick) / 24);
    if (typeof Life === 'undefined' || !Life.restDay(day)) return 0;
    const pantries = t.pantry || (t.pantry = {}), byHome = {};
    for (const a of this._needsResidents(t)) if (a.town.house && Towns.home(this.map, a.town.house)) (byHome[a.town.house] = byHome[a.town.house] || []).push(a);
    let bought = 0;
    for (const [key, ponies] of Object.entries(byHome)) {
      const pantry = pantries[key] || {}, have = Object.keys(pantry).filter(i => Kitchen.treat(i)).reduce((n, i) => n + pantry[i], 0);
      for (let k = have; k < KITCHEN.treatsPerHome; k++) {
        const items = granary.find(g => Object.keys(g).some(i => g[i] > 0 && Kitchen.treat(i) && TownNeeds.edible(i)));
        if (!items) return bought;
        const treat = Object.keys(items).find(i => items[i] > 0 && Kitchen.treat(i) && TownNeeds.edible(i)), price = this._marketPrice(t, treat, factor);
        const payer = ponies.slice().sort((p, q) => this._marketMoney(q, t) - this._marketMoney(p, t))[0];
        if (!payer || !this._marketPay(payer, t, price)) break;
        if (!--items[treat]) delete items[treat];
        const p = pantries[key] || (pantries[key] = {}); p[treat] = (p[treat] || 0) + 1; bought++;
      }
    }
    return bought;
  },

  /** For the Town window's pony card: cooking level and favourite dish. */
  _kitchenSummary(a) {
    if (!a.town) return undefined;
    const p = Levels.progress(a.cook || 0, KITCHEN.xp);
    return { lv: p.lv, name: p.name, xp: p.xp, next: p.next, fav: Kitchen.favourite(a).name };
  }
});
