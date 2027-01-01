/*
 * SHARED - town workshops (milestone 9): the Sawmill, the Bakery, the Cider Mill and the Workshop.
 *
 * A workshop is a building in a town. An Artisan pony (job 'craft') living in that town walks to a workshop with something to make,
 * works a few goes at its door, takes what the recipe uses from the town's stockpiles and puts what it makes back: into the stockpile
 * that takes it (planks to the Wood Stockpile, bread to the Granary), or, for things no stockpile holds (a fence, a shovel), onto the
 * town's shelf, where any player in town can take them from the Town window.
 *
 * Each town has a queue: t.crafts = [{ id, at (the workshop's key), recipe, n, done, keep, on }]. "Make 20" counts up and is struck off;
 * "keep 20" makes more whenever the town holds fewer. A workshop with nothing queued does its everyday job: the Sawmill keeps planks
 * in store, the Bakery bread, the Cider Mill cider. Saved with the town (townSystem.js Towns.sanitize).
 *
 * Mixed into GameServer; loads after workSystem.js, townOrders.js.
 */
'use strict';

const CRAFTS = Object.freeze({ max: 10, maxCount: 200, goes: 3, shelf: 200 });

/** What each workshop makes: { id: { name, use: {item: n}, make: {item: n}, goes } }, and what it does with nothing queued. */
const WORKSHOPS = {
  sawmill: { name: 'Sawmill', icon: '\u{1FA9A}', auto: ['planks', 60], recipes: {
    planks: { name: 'Planks', use: { log: 1 }, make: { plank: 3 } },
    fence:  { name: 'Wood Fence', use: { plank: 2 }, make: { wood_fence: 3 } },
    gate:   { name: 'Wood Gate', use: { plank: 2, rope: 1 }, make: { wood_gate: 1 }, lv: 2 },
    wall:   { name: 'Wood Wall', use: { plank: 2 }, make: { wood_wall: 1 } },
    floor:  { name: 'Wood Floor', use: { plank: 2 }, make: { wood_floor: 3 } },
    torch:  { name: 'Torches', use: { plank: 1, string: 1 }, make: { torch: 3 }, lv: 2 }
  } },
  bakery: { name: 'Bakery', icon: '\u{1F35E}', auto: ['bread', 20], recipes: {
    flour: { name: 'Flour', use: { wheat: 2 }, make: { flour: 2 } },
    bread: { name: 'Bread', use: { flour: 2 }, make: { bread: 2 }, from: 'flour' },
    pie:   { name: 'Apple Pie', use: { flour: 1, apple: 3 }, make: { apple_pie: 1 }, from: 'flour' },
    muffin:  { name: 'Blueberry Muffins', use: { flour: 1, blueberry: 2 }, make: { blueberry_muffin: 2 }, from: 'flour' },
    cupcake: { name: 'Cupcakes', use: { flour: 1, raspberry: 2, egg: 1 }, make: { cupcake: 3 }, from: 'flour', lv: 2 },
    cookie:  { name: 'Sugar Cookies', use: { flour: 1 }, make: { sugar_cookie: 3 }, from: 'flour' },
    haybread: { name: 'Haybread', use: { flour: 1, hay: 2 }, make: { hay_bread: 2 }, from: 'flour' },
    tart:    { name: 'Berry Tart', use: { flour: 1, blackberry: 3 }, make: { berry_tart: 1 }, from: 'flour', lv: 2 },
    cake:    { name: 'Carrot Cake', use: { flour: 2, carrot: 3, egg: 1 }, make: { carrot_cake: 1 }, from: 'flour', lv: 3 }
  } },
  cider_mill: { name: 'Cider Mill', icon: '\u{1F34E}', auto: ['cider', 12], recipes: {
    cider: { name: 'Apple Cider', use: { apple: 4 }, make: { apple_cider: 1 } }
  } },
  workshop: { name: 'Workshop', icon: '\u{1F6E0}', auto: null, recipes: {} }
};
/** The Workshop makes what a crafting table makes (not buildings: those are building projects). */
(function workshopRecipes() {
  for (const r of Object.values(RecipeDefs)) {
    if (r.station !== 'crafting_table' || !r.outputs || r.outputs.length !== 1 || StructureDefs[r.outputs[0].item] && StructureDefs[r.outputs[0].item].size) continue;
    if (Projects.types().includes(r.outputs[0].item)) continue;
    const use = {}; for (const i of r.ingredients) use[i.item] = (use[i.item] || 0) + i.count;
    WORKSHOPS.workshop.recipes[r.id.replace(/^make_/, '')] = { name: r.name, use, make: { [r.outputs[0].item]: r.outputs[0].count } };
  }
})();

const Workshops = {
  /** The workshops in a town: [{ key, type, tx, ty, w, h, doorX, doorY }]. */
  of(map, town) {
    const out = [];
    for (const s of Workshops.all(map)) if (Math.hypot(s.tx + s.w / 2 - town.x, s.ty + s.h / 2 - town.y) <= town.r) out.push(Object.assign({}, s));
    return out;
  },
  /** Every workshop on the map, kept until something is built or taken down (map.builtRev: buildSystem.js; like Towns.allHomes). */
  all(map) {
    const m = map._shops;
    if (m && m.built === map.built && m.rev === (map.builtRev || 0)) return m.list;
    const list = [];
    for (const key of Object.keys(map.built)) {
      const c = map.built[key].c, def = c && StructureDefs[c];
      if (!def || !def.workshop) continue;
      const tx = keyTileX(key), ty = keyTileY(key), [w, h] = def.size, d = doorOf(c, tx, ty);
      list.push({ key: String(key), type: baseType(c), tx, ty, w, h, doorX: d.x, doorY: d.y });
    }
    map._shops = { built: map.built, rev: map.builtRev || 0, list };
    return list;
  },
  /** A baked treat (anything a Bakery makes but flour): a town's ponies eat these first at lunch and are happier for it (townOrders.js _townMeals). */
  treat: item => item !== 'flour' && Object.values(WORKSHOPS.bakery.recipes).some(r => r.make[item]),
  recipe: (type, id) => (WORKSHOPS[type] && WORKSHOPS[type].recipes[id]) || null,
  /** A workshop's key in map.craftXp, its level, and whether a recipe is open at that level (finer recipes have `lv`: craftLevels.js). */
  hallKey: shop => 'w' + shop.key,
  level: (map, shop) => typeof Levels !== 'undefined' ? Levels.hall(map, 'w' + shop.key) : 1,
  open: (map, shop, r) => !r.lv || Workshops.level(map, shop) >= r.lv,
  /** Goes per batch: one fewer at levels 3 and 5. */
  goes: (map, shop) => Math.max(1, CRAFTS.goes - Math.floor((Workshops.level(map, shop) - 1) / 2)),
  /** What a recipe mostly makes (for "keep N"). */
  main: r => Object.keys(r.make)[0],
  /** A saved queue entry, cleaned (or null). */
  sanitize(q) {
    if (!q || typeof q !== 'object' || typeof q.at !== 'string' || !/^-?\d{1,16}$/.test(q.at) || typeof q.recipe !== 'string' || !/^[a-z0-9_]{1,40}$/.test(q.recipe)) return null;
    const n = Math.max(1, Math.min(CRAFTS.maxCount, Math.round(+q.n) || 0)), id = typeof q.id === 'string' && /^q\d{1,9}$/.test(q.id) ? q.id : 'q' + Math.floor(Math.random() * 1e8);
    return { id, at: q.at, recipe: q.recipe, n, done: Math.max(0, Math.min(n, Math.round(+q.done) || 0)), keep: !!q.keep, on: q.on !== false };
  },
  /** A saved shelf: { item: n }. */
  sanitizeShelf(s) {
    const out = {};
    if (s && typeof s === 'object') for (const [item, n] of Object.entries(s)) if (ItemDefs[item] && Number.isFinite(n) && n > 0) out[item] = Math.min(CRAFTS.shelf, Math.floor(n));
    return Object.keys(out).length ? out : null;
  }
};

Object.assign(GameServer.prototype, {
  /** How many of an item a town holds: its stockpiles and its shelf. */
  _craftHave(town, item) {
    const supply = new StockSupply(this.map, Stockpiles.keysNear(this.map, town.x, town.y, town.r));
    return supply.count(item) + ((town.shelf || {})[item] || 0);
  },
  /** Can the town's stockpiles pay for a recipe now? */
  _craftCan(town, r) {
    const supply = new StockSupply(this.map, Stockpiles.keysNear(this.map, town.x, town.y, town.r));
    return Object.entries(r.use).every(([item, n]) => supply.count(item) >= n);
  },
  /** What a workshop should make next: a queue entry (or its everyday job), or why not, in words. */
  _craftNext(town, shop) {
    const list = (town.crafts || []).filter(q => q.at === shop.key && q.on);
    const want = q => q.keep ? this._craftHave(town, Workshops.main(Workshops.recipe(shop.type, q.recipe))) < q.n : q.done < q.n;
    let lacking = null;
    for (const q of list) {
      const r = Workshops.recipe(shop.type, q.recipe);
      if (!r || !want(q)) continue;
      if (!Workshops.open(this.map, shop, r)) { lacking = lacking || `Needs a level ${r.lv} ${WORKSHOPS[shop.type].name} for ${r.name.toLowerCase()}`; continue; }
      if (this._craftCan(town, r)) return { q, r };
      if (r.from) { const pre = Workshops.recipe(shop.type, r.from); if (pre && this._craftCan(town, pre)) return { q: null, r: pre, for: q }; }   // (no flour: mill some first)
      lacking = lacking || r;
    }
    if (!list.length && WORKSHOPS[shop.type].auto) {
      const [id, keep] = WORKSHOPS[shop.type].auto, r = Workshops.recipe(shop.type, id);
      if (this._craftHave(town, Workshops.main(r)) < keep) {
        if (this._craftCan(town, r)) return { q: null, r };
        if (r.from) { const pre = Workshops.recipe(shop.type, r.from); if (pre && this._craftCan(town, pre)) return { q: null, r: pre }; }
        lacking = r;
      }
    }
    const names = r => Object.keys(r.use).map(i => (ItemDefs[i] || { name: i }).name.toLowerCase()).join(' and ');
    if (typeof lacking === 'string') return lacking;
    if (lacking) { const pre = lacking.from && Workshops.recipe(shop.type, lacking.from); return 'Needs ' + names(lacking) + (pre ? ' (or ' + names(pre) + ' to make it)' : '') + ' in the stockpiles'; }
    return list.length ? 'The queue is done' : WORKSHOPS[shop.type].auto ? 'Plenty in store' : 'Nothing queued';
  },
  /** For an Artisan (workSystem.js _workFindAs): the nearest workshop of its town with something to make. */
  _craftFind(a, free) {
    const town = a.town && this._ensureTowns()[a.town.id];
    if (!town) return 'Lives in no town: an Artisan works at its town\'s workshops';
    const shops = Workshops.of(this.map, town);
    if (!shops.length) return 'No workshop in town: build a Sawmill, Bakery, Cider Mill or Workshop';
    let best = null, bd = Infinity, why = null;
    for (const s of shops) {
      const k = 'w' + s.key;
      if (!free(k)) continue;
      const next = this._craftNext(town, s);
      if (typeof next === 'string') { why = why || `${WORKSHOPS[s.type].name}: ${next}`; continue; }
      const d = Math.hypot(s.doorX - a.x, s.doorY - a.y);
      if (d < bd) { bd = d; best = { k, x: s.doorX, y: s.doorY, r: 0.6, kind: 'workshop', shop: s.key, type: s.type, town: town.id }; }
    }
    return best || why || 'Every workshop has an Artisan';
  },
  /** A go at the workshop: after CRAFTS.goes (a talented pony: fewer), the recipe is made. Returns true when finished. */
  _craftDo(a, t, offscreen) {
    const w = a.work, town = this._ensureTowns()[t.town], shop = town && Workshops.of(this.map, town).find(s => s.key === t.shop);
    if (!shop) return true;
    const base = Workshops.goes(this.map, shop), goes = Makers.talented(a, t.type) ? Math.ceil(base / 2) : base;     // (a better workshop needs fewer goes: craftLevels.js)
    w.craft = (w.craft || 0) + (offscreen ? goes : 1);
    if (w.craft < goes) { if (!offscreen) this.pendingEvents.push({ type: 'chop', key: 'shop' + t.shop, x: t.x, y: t.y - 0.6 }); return false; }
    w.craft = 0;
    const next = this._craftNext(town, shop);
    if (typeof next === 'string') return true;
    const keys = Stockpiles.keysNear(this.map, town.x, town.y, town.r), supply = new StockSupply(this.map, keys);
    for (const [item, n] of Object.entries(next.r.use)) supply.take(item, n);
    const made = [], lv = Workshops.level(this.map, shop), extra = lv >= 4 && Math.random() < LEVELS.extra;   // (an Expert workshop sometimes makes one more batch)
    let count = 0;
    for (const [item, n0] of Object.entries(next.r.make)) {
      const n = extra && item === Workshops.main(next.r) ? n0 * 2 : n0;
      const fit = keys.filter(k => Stockpiles.takes(Stockpiles.resourceAt(this.map, k), item));
      let left = fit.length ? new StockSupply(this.map, fit).put(item, n) : n;
      if (left > 0) { const shelf = town.shelf || (town.shelf = {}); const room = Math.max(0, CRAFTS.shelf - (shelf[item] || 0)); shelf[item] = (shelf[item] || 0) + Math.min(room, left); left -= Math.min(room, left); }
      if (n - left > 0) { count += n - left; this._townDelivered(a, item, n - left); made.push(`${n - left} ${(ItemDefs[item] || { name: item }).name}`); }
    }
    if (next.q && !next.q.keep) {
      next.q.done = Math.min(next.q.n, next.q.done + next.r.make[Workshops.main(next.r)]);
      if (next.q.done >= next.q.n) { for (const h of this._tradeTold ? this._tradeTold(town) : this.humanIds()) this._notice(h, `\u2714 ${town.name}'s ${WORKSHOPS[shop.type].name} made ${next.q.n} ${next.r.name.toLowerCase()}`); this._townNote(town.id, `${WORKSHOPS[shop.type].name} finished ${next.q.n} ${next.r.name.toLowerCase()}`); }
    }
    this.stockRev++; this._townsChanged(); a.xp = (a.xp || 0) + 1;
    if (this._proGain) { this._proGain(a, 2); this._hallGain(Workshops.hallKey(shop), count * (1 + LEVELS.artisan * (Levels.pro(a, 'craft') - 1)), `${town.name}'s ${WORKSHOPS[shop.type].name}`); }   // (levels: craftLevels.js)
    if (!offscreen) { this.pendingEvents.push({ type: 'pick', prop: 'craft', key: 'shop' + t.shop, x: t.x, y: t.y }); if (made.length && Math.random() < 0.3) this._ponySay(a, `Fresh from the ${WORKSHOPS[shop.type].name.toLowerCase()}: ${made.join(', ')}!`); }
    return true;
  },

  /** The queue: { town, op: 'add' | 'remove' | 'toggle', at, recipe, n, keep, id }. Any player may. */
  _townCraft(id, cmd) {
    const town = cmd && this._ensureTowns()[cmd.town];
    if (!town) return;
    const list = town.crafts || (town.crafts = []);
    if (cmd.op === 'add') {
      const shop = Workshops.of(this.map, town).find(s => s.key === String(cmd.at)), r = shop && Workshops.recipe(shop.type, cmd.recipe);
      if (!r) return;
      if (!Workshops.open(this.map, shop, r)) { this._notice(id, `${r.name} needs a level ${r.lv} ${WORKSHOPS[shop.type].name}: it grows with everything made in it`); return; }
      if (list.length >= CRAFTS.max) { this._notice(id, `${town.name}'s workshops already have ${CRAFTS.max} things queued`); return; }
      this.craftSeq = (this.craftSeq || 0) + 1;
      const q = Workshops.sanitize({ id: 'q' + (Date.now() % 1e8 + this.craftSeq), at: shop.key, recipe: cmd.recipe, n: cmd.n, keep: cmd.keep });
      if (!q) return;
      list.push(q);
      this._notice(id, `${WORKSHOPS[shop.type].name}: ${q.keep ? 'keep ' + q.n + ' ' + r.name.toLowerCase() + ' in store' : 'make ' + q.n + ' ' + r.name.toLowerCase()}${this._craftArtisans(town) ? '' : ' (give a pony the Artisan job)'}`);
    } else {
      const i = list.findIndex(q => q.id === cmd.id);
      if (i < 0) return;
      if (cmd.op === 'remove') list.splice(i, 1);
      else if (cmd.op === 'toggle') list[i].on = !list[i].on;
      else return;
    }
    this._townsChanged();
  },
  _craftArtisans(town) { return Object.values(this.animals.animals).filter(a => a.owner && a.town && a.town.id === town.id && a.work && a.work.job === 'craft').length; },
  /** Take things off the town's shelf: { town, item, count }. Only standing in the town. */
  _townShelf(id, cmd) {
    const p = this.players[id], town = cmd && this._ensureTowns()[cmd.town], shelf = town && town.shelf;
    if (!p || !shelf || !shelf[cmd.item]) return;
    if (gridOf(p) || Math.hypot(p.x - town.x, p.y - town.y) > town.r) { this._notice(id, `Walk to ${town.name} to take it`); return; }
    const want = Math.max(1, Math.min(shelf[cmd.item], Math.round(+cmd.count) || 1));
    const left = this.inventories[id].add(cmd.item, want);
    const got = want - (left || 0);
    if (got <= 0) { this._notice(id, 'Your bag is full'); return; }
    shelf[cmd.item] -= got; if (!shelf[cmd.item]) delete shelf[cmd.item];
    this._notice(id, `Took ${got} ${(ItemDefs[cmd.item] || { name: cmd.item }).name}`);
    this._townsChanged();
  },
  /** Struck off: finished "make" entries (once a few seconds, from _orderTick's cadence). */
  _craftTidy() {
    for (const t of Object.values(this._ensureTowns())) if (t.crafts && t.crafts.some(q => !q.keep && q.done >= q.n)) { t.crafts = t.crafts.filter(q => q.keep || q.done < q.n); this._townsChanged(); }
  },
  /** For the town summary: its workshops with their recipes, what each is doing, the queue and the shelf. */
  _craftSummary(t) {
    const shops = Workshops.of(this.map, t).map(s => {
      const next = this._craftNext(t, s), W = WORKSHOPS[s.type];
      const xp = typeof Levels !== 'undefined' ? Levels.progress(Levels.hallXp(this.map, Workshops.hallKey(s)), LEVELS.hall) : null;
      return { key: s.key, type: s.type, name: W.name, icon: W.icon, now: typeof next === 'string' ? next : 'Making ' + next.r.name.toLowerCase(), lv: xp, goes: Workshops.goes(this.map, s), recipes: Object.entries(W.recipes).map(([id, r]) => ({ id, name: r.name, use: r.use, make: r.make, lv: r.lv || 1, open: Workshops.open(this.map, s, r) })) };
    });
    const crafts = (t.crafts || []).map(q => { const s = shops.find(x => x.key === q.at), r = s && Workshops.recipe(s.type, q.recipe); return { id: q.id, at: q.at, shop: s ? s.name : '?', name: r ? r.name : q.recipe, n: q.n, keep: q.keep, on: q.on, have: q.keep && r ? this._craftHave(t, Workshops.main(r)) : q.done }; });
    return { shops, crafts, shelf: t.shelf ? Object.assign({}, t.shelf) : null, artisans: this._craftArtisans(t) };
  }
});
