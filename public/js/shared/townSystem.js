'use strict';
/* SHARED - towns and homes (see docs/PONY_TOWNS_DESIGN.md, section 3).
 *
 *   TOWNS     map.towns[id] = { id, name, x, y, r, founder }. The starting village is 'meadows'; a Friendship Banner founds another one round it
 *             (not within FOUND_GAP tiles of a town already there). A town's homes are the Pony Cottages and Family Houses inside its radius.
 *   RESIDENTS one of your ponies can live in a town: a.town = { id, house } (house: the tile key of its home, or '' when it camps without a bed).
 *             It sleeps in its home at night (it goes inside and is not drawn), and by day it potters about its home or does its job.
 *             A pony that camps works more slowly (CAMP_SLOW).
 *   TIERS     by how many ponies live there: Camp, Hamlet (4), Village (10), Town (20), Kingdom (40). Some buildings need a tier (StructureDefs .tier).
 *   MOOD      happiness 0-100: beds for everyone, food in the town's Granary, a few homes. Shown in the Town window.
 * The server keeps map.townInfo, a summary the clients are sent with the stockpiles (stockRev), and saves map.towns with them. */
const TOWN_RADIUS = 30, FOUND_GAP = 40, CAMP_SLOW = 1.4;
const TownTiers = Object.freeze([
  Object.freeze({ name: 'Camp', residents: 0 }), Object.freeze({ name: 'Hamlet', residents: 4 }), Object.freeze({ name: 'Village', residents: 10 }),
  Object.freeze({ name: 'Town', residents: 20 }), Object.freeze({ name: 'Kingdom', residents: 40 })
]);
const TOWN_NAMES = ['Clover Hollow', 'Bramble Brook', 'Sugarleaf', 'Daisy Dell', 'Willowmere', 'Thistledown', 'Honeyfield', 'Starfall Glen', 'Maple Rise', 'Bluebell Crossing', 'Cinnamon Vale', 'Hazelwick'];

const Towns = {
  isHome: type => !!(type && StructureDefs[type] && StructureDefs[type].beds),
  tierOf(residents) { let t = 0; TownTiers.forEach((d, i) => { if (residents >= d.residents) t = i; }); return t; },
  /** The town whose land (x, y) is on, or null: the nearest centre within its radius. */
  at(map, x, y) {
    let best = null, bestD = Infinity;
    for (const t of Object.values(map.towns || {})) { const d = Math.hypot(t.x - x, t.y - y); if (d <= t.r && d < bestD) { best = t; bestD = d; } }
    return best;
  },
  /** Every home of a town: [{ key, type, tx, ty, w, h, beds, doorX, doorY }]. */
  homesOf(map, town) {
    const out = [];
    for (const h of Towns.allHomes(map)) if (Math.hypot(h.tx + h.w / 2 - town.x, h.ty + h.h / 2 - town.y) <= town.r) out.push(Object.assign({}, h));
    return out;
  },
  /** Every home on the map: a walk over every built tile, so kept until something is built or taken down (map.builtRev: buildSystem.js). */
  allHomes(map) {
    const c = map._homes;
    if (c && c.built === map.built && c.rev === (map.builtRev || 0)) return c.list;
    const list = [];
    for (const key of Object.keys(map.built)) {
      const c = map.built[key].c, def = c && StructureDefs[c];
      if (!def || !def.beds) continue;
      const tx = keyTileX(key), ty = keyTileY(key), [w, h] = def.size, d = doorOf(c, tx, ty);
      list.push({ key: String(key), type: baseType(c), tx, ty, w, h, beds: def.beds, doorX: d.x, doorY: d.y });
    }
    map._homes = { built: map.built, rev: map.builtRev || 0, list };
    return list;
  },
  /** A home by its key: { key, type, tx, ty, ..., doorX, doorY } or null. */
  home(map, key) {
    const t = key && map.built[key], c = t && t.c, def = c && StructureDefs[c];
    if (!def || !def.beds) return null;
    const tx = keyTileX(+key), ty = keyTileY(+key), [w, h] = def.size;
    const d = doorOf(c, tx, ty);
    return { key: String(key), type: baseType(c), tx, ty, w, h, beds: def.beds, doorX: d.x, doorY: d.y };
  },
  /** A saved town, cleaned (or null). */
  sanitize(id, q) {
    if (!q || typeof q !== 'object' || !/^[a-z0-9_]{1,24}$/.test(id) || !Number.isFinite(q.x) || !Number.isFinite(q.y)) return null;
    const name = typeof q.name === 'string' ? q.name.replace(/[^\w '\-]/g, '').slice(0, 32) : '';
    const out = { id, name: name || 'Town', x: q.x, y: q.y, r: Number.isFinite(q.r) ? Math.max(10, Math.min(60, q.r)) : TOWN_RADIUS, founder: typeof q.founder === 'string' ? q.founder.slice(0, 32) : null };
    if (Array.isArray(q.orders) && typeof Mood !== 'undefined') { const o = q.orders.slice(0, ORDERS.max).map(Mood.sanitizeOrder).filter(Boolean); if (o.length) out.orders = o; }   // (its standing orders and tasks: townOrders.js)
    if (Array.isArray(q.routes) && typeof TradeRoutes !== 'undefined') { const r = q.routes.slice(0, TRADE.max).map(TradeRoutes.sanitize).filter(Boolean); if (r.length) out.routes = r; }   // (trade routes: townTrade.js)
    if (q.grow === false) out.grow = false;
    if (Array.isArray(q.crafts) && typeof Workshops !== 'undefined') { const c = q.crafts.slice(0, CRAFTS.max).map(Workshops.sanitize).filter(Boolean); if (c.length) out.crafts = c; const s = Workshops.sanitizeShelf(q.shelf); if (s) out.shelf = s; }   // (workshop queues and shelf: workshopSystem.js)
    else if (q.shelf && typeof Workshops !== 'undefined') { const s = Workshops.sanitizeShelf(q.shelf); if (s) out.shelf = s; }
    if (Number.isFinite(q.treasury)) out.treasury = Math.max(0, Math.min(1e12, Math.round(q.treasury)));       // (its treasury and ledger: townBank.js)
    if (q.ledger && typeof TownBank !== 'undefined') { const l = TownBank.sanitizeLedger(q.ledger); if (l) out.ledger = l; }
    if (q.farmPlan && typeof TownFarm !== 'undefined') { const f = TownFarm.sanitize(q.farmPlan); if (f) out.farmPlan = f; }   // (what each field grows: townFarm.js)
    if (q.pantry && typeof TownNeeds !== 'undefined') { const p = TownNeeds.sanitizePantry(q.pantry); if (p) out.pantry = p; }   // (each home's pantry: townNeeds.js)
    return out;
  }
};

/** Meadowbrook's town yard: where its stockpiles stand, in a row on open grass away from the buildings (one free tile between them). */
const TOWN_YARD = Object.freeze({ old: Object.freeze([12, 27, 21, 33]), margin: 2, gap: 2, reach: 34 });
const TownYard = {
  /** `n` spots for stockpiles: the open grass nearest the town's middle with room for a row of them and a clear border. Or null. */
  find(map, t, n) {
    const W = n * TOWN_YARD.gap + 1, H = 3, M = TOWN_YARD.margin;
    const nearSite = (x, y) => typeof BuildingSites !== 'undefined' && BuildingSites.list.some(s => x >= s.x0 - M && x <= s.x1 + M && y >= s.y0 - M && y <= s.y1 + M);
    const ok = (x, y) => map.tile(x, y) === TILE.GRASS && !(typeof Village !== 'undefined' && Village.onGreen(x, y, 3)) && PileSpots.clear(map, x, y) && !nearSite(x, y) && !(map.stockpiles && map.stockpiles[tileKey(x, y)]);
    let best = null, bestD = Infinity;
    for (let y0 = Math.floor(t.y) - TOWN_YARD.reach; y0 <= t.y + TOWN_YARD.reach; y0++) for (let x0 = Math.floor(t.x) - TOWN_YARD.reach; x0 <= t.x + TOWN_YARD.reach; x0++) {
      const d = Math.hypot(x0 + W / 2 - t.x, y0 + H / 2 - t.y);
      if (d >= bestD || d > t.r - 4) continue;
      let good = true;
      for (let y = y0; y < y0 + H && good; y++) for (let x = x0; x < x0 + W && good; x++) if (!ok(x, y)) good = false;
      if (good) { best = [x0, y0]; bestD = d; }
    }
    return best ? Array.from({ length: n }, (_, i) => [best[0] + 1 + i * TOWN_YARD.gap, best[1] + 1]) : null;
  }
};

/** Where a stockpile can go without walling a pony out: a clear tile that keeps an open side for itself and for every stockpile beside it. */
const PileSpots = {
  SIDES: [[1, 0], [-1, 0], [0, 1], [0, -1]],
  clear(map, tx, ty) { const b = map.built[tileKey(tx, ty)]; return !isWaterTile(map.tile(tx, ty)) && !map.objAt(tx, ty) && !map.propAt(tx, ty) && !(b && Object.keys(b).length) && !map.isSolid(tx, ty); },
  openSides(map, tx, ty) { return PileSpots.SIDES.filter(([dx, dy]) => PileSpots.clear(map, tx + dx, ty + dy)).length; },
  /** Would a stockpile at (tx, ty) still leave itself and its neighbours an open side? */
  fair(map, tx, ty) {
    if (!PileSpots.clear(map, tx, ty) || PileSpots.openSides(map, tx, ty) < 1) return false;
    return PileSpots.SIDES.every(([dx, dy]) => !map.stockpiles || !map.stockpiles[tileKey(tx + dx, ty + dy)] || PileSpots.openSides(map, tx + dx, ty + dy) > 1);
  },
  near(map, cx, cy, far = 4) {
    for (let d = 1; d <= far; d++) for (let dy = -d; dy <= d; dy++) for (let dx = -d; dx <= d; dx++) if (Math.max(Math.abs(dx), Math.abs(dy)) === d && PileSpots.fair(map, cx + dx, cy + dy)) return [cx + dx, cy + dy];
    return null;
  },
};

Object.assign(GameServer.prototype, {
  /** The starting village is always a town. */
  _ensureTowns() {
    const map = this.map;
    if (!map.towns) map.towns = {};
    if (!map.towns.meadows) { const A = Village.area; map.towns.meadows = { id: 'meadows', name: 'Meadowbrook', x: (A.x0 + A.x1) / 2, y: (A.y0 + A.y1) / 2, r: 40, founder: null }; }
    if (!map.towns.apple_kingdom && map.terrain && map.terrain.apple) this._ensureAppleKingdom();
    if (map.terrain && map.terrain.kingdoms) for (const k of map.terrain.kingdoms.list) if (!map.towns[k.def.id]) this._ensureKingdom(k);
    if (!this.craftPilesChecked) { this.craftPilesChecked = true; this._ensureCraftPiles(); this._spreadMeadowYard(); if (map.towns.apple_kingdom) this._ensureBatTrough(false); }
    return map.towns;
  },
  /** The Apple Kingdom (layers/appleKingdom.js): a town from the start, its buildings put up once. It starts run-down: the barn and two cottages are
   *  repair projects with half their materials already there (the town's own: they cannot be called off), for builder ponies to finish. */
  _ensureAppleKingdom() {
    const map = this.map, L = map.terrain.apple, c = L.spot('centre');
    map.towns.apple_kingdom = { id: 'apple_kingdom', name: 'Apple Kingdom', x: c.x, y: c.y, r: TOWN_RADIUS, founder: null };
    const free = b => footprintOf(b.type, b.tx, b.ty).every(([x, y]) => { const t = map.built[tileKey(x, y)]; return !t || !Object.keys(t).length; });
    for (const b of L.plan) {
      if (!StructureDefs[b.type] || !free(b)) continue;                                        // (an old world where somebody built here first)
      if (b.repair) {
        const proj = Projects.create(b.type, b.tx, b.ty);
        for (const [item, n] of Object.entries(proj.need)) proj.have[item] = Math.floor(n / 2);
        proj.fixed = true; proj.repair = true;
        (map.projects || (map.projects = {}))[tileKey(b.tx, b.ty)] = proj;
        continue;
      }
      BuildSystem.place(map, b.tx, b.ty, b.type, 'c');
      if (StructureDefs[b.type].stockpile) Stockpiles.ensure(map, b.tx, b.ty);
    }
    this._ensureBatTrough(true);
    const g = Stockpiles.list(map).find(q => q.resource === 'produce' && L.inside(q.tx, q.ty));
    if (g) for (const [item, n] of Object.entries({ apple: 30, green_apple: 10, seed_carrot: 6 })) if (ItemDefs[item]) map.stockpiles[g.key].items[item] = (map.stockpiles[g.key].items[item] || 0) + n;
    this.builtRev = (this.builtRev || 0) + 1; this.stockRev = (this.stockRev || 0) + 1; this.townsDirty = true;
  },
  /** A kingdom (layers/kingdoms.js): a town from the start, its castle, cottages and stockpiles put up once (where nobody has built first). */
  _ensureKingdom(k) {
    const map = this.map, c = k.spot('centre');
    map.towns[k.def.id] = { id: k.def.id, name: k.def.name, x: c.x, y: c.y, r: TOWN_RADIUS, founder: null, kingdom: true };
    const free = b => footprintOf(b.type, b.tx, b.ty).every(([x, y]) => { const t = map.built[tileKey(x, y)]; return !t || !Object.keys(t).length; });
    const START = { stockpile_food: { apple: 12, bread: 6 }, stockpile_wood: { log: 20, plank: 20 }, stockpile_craft: { wool: 6, string: 6 } };
    for (const b of k.plan) {
      if (!StructureDefs[b.type] || !free(b)) continue;
      BuildSystem.place(map, b.tx, b.ty, b.type, 'c');
      if (StructureDefs[b.type].stockpile) {
        Stockpiles.ensure(map, b.tx, b.ty);
        for (const [item, n] of Object.entries(START[b.type] || {})) if (ItemDefs[item]) map.stockpiles[tileKey(b.tx, b.ty)].items[item] = n;
      }
    }
    this.builtRev = (this.builtRev || 0) + 1; this.stockRev = (this.stockRev || 0) + 1; this.townsDirty = true;
  },
  /** The Apple Kingdom's Fruit Bat Trough (an older world gets one too), full of apples to start with. */
  _ensureBatTrough(fresh) {
    const map = this.map, L = map.terrain && map.terrain.apple;
    if (!L) return;
    let k = Stockpiles.list(map).find(q => q.resource === 'bat' && L.inside(q.tx, q.ty));
    if (!k) {
      const b = L.plan.find(q => q.type === 'stockpile_bat'), spot = b && PileSpots.fair(map, b.tx, b.ty) ? [b.tx, b.ty] : b && PileSpots.near(map, b.tx, b.ty);
      if (!spot) return;
      BuildSystem.place(map, spot[0], spot[1], 'stockpile_bat', 'c'); Stockpiles.ensure(map, spot[0], spot[1]);
      k = { key: tileKey(spot[0], spot[1]) };
      this.builtRev = (this.builtRev || 0) + 1;
    } else if (!fresh) return;
    map.stockpiles[k.key].items.apple = Math.max(map.stockpiles[k.key].items.apple || 0, Stockpiles.capacity(map, k.key));
    this.stockRev = (this.stockRev || 0) + 1;
  },
  /** Every starting town has a Craft Stockpile for its Balloon Maker and Dressmaker (an older world gets one beside its Granary). */
  _ensureCraftPiles() {
    const map = this.map;
    for (const t of Object.values(map.towns)) {
      if (t.id !== 'meadows' && t.id !== 'apple_kingdom') continue;
      const keys = Stockpiles.keysNear(map, t.x, t.y, t.r);
      if (keys.some(k => Stockpiles.resourceAt(map, k) === 'craft')) continue;
      const g = keys.find(k => Stockpiles.resourceAt(map, k) === 'produce');
      if (g === undefined) continue;
      const spot = PileSpots.near(map, keyTileX(g), keyTileY(g));
      if (!spot) continue;
      BuildSystem.place(map, spot[0], spot[1], 'stockpile_craft', 'c'); Stockpiles.ensure(map, spot[0], spot[1]);
      const k = tileKey(spot[0], spot[1]);
      for (const [item, n] of Object.entries({ wool: 12, string: 10, dye_pink: 2, dye_blue: 2, dye_yellow: 2 })) map.stockpiles[k].items[item] = n;
      this.builtRev = (this.builtRev || 0) + 1; this.stockRev = (this.stockRev || 0) + 1;
    }
    this._unboxCraftPiles();
  },
  /** Meadowbrook's starting stockpiles were crammed into the small yard of the player's home, wall to wall. They move (with what they hold and
   *  their upgrades) to the TOWN YARD: an open stretch of grass in town, in a row with a free tile between each, so ponies reach every one. */
  _spreadMeadowYard() {
    const map = this.map, t = map.towns && map.towns.meadows;
    if (!t || !map.stockpiles) return 0;
    const OLD = TOWN_YARD.old, inOld = k => { const x = keyTileX(k), y = keyTileY(k); return x >= OLD[0] && x <= OLD[2] && y >= OLD[1] && y <= OLD[3]; };
    const ORDER = ['produce', 'wood', 'stone', 'clay', 'craft'], rank = k => { const i = ORDER.indexOf(Stockpiles.resourceAt(map, k)); return i < 0 ? 9 : i; };
    const piles = Object.keys(map.stockpiles).map(Number).filter(k => inOld(k) && map.built[k] && map.built[k].c).sort((p, q) => rank(p) - rank(q));
    if (piles.length < 2) return 0;
    const spots = TownYard.find(map, t, piles.length);
    if (!spots) return 0;
    piles.forEach((k, i) => {
      const type = map.built[k].c, items = Object.assign({}, map.stockpiles[k].items), level = map.buildingLevels && map.buildingLevels[k];
      BuildSystem.remove(map, keyTileX(k), keyTileY(k), 'c'); Stockpiles.forget(map, keyTileX(k), keyTileY(k));
      const [x, y] = spots[i]; BuildSystem.place(map, x, y, type, 'c'); Stockpiles.ensure(map, x, y);
      const nk = tileKey(x, y); Object.assign(map.stockpiles[nk].items, items); if (level) map.buildingLevels[nk] = level;
    });
    this.builtRev = (this.builtRev || 0) + 1; this.stockRev = (this.stockRev || 0) + 1;
    return piles.length;
  },
  /** A Craft Stockpile that walls another stockpile in (no open side for a pony to fetch from) moves, with what it holds, to a spot nearby that walls nothing in. */
  _unboxCraftPiles() {
    const map = this.map;
    for (const k of Object.keys(map.stockpiles || {})) {
      const tx = keyTileX(k), ty = keyTileY(k);
      if (PileSpots.openSides(map, tx, ty) > 0) continue;
      for (const [dx, dy] of PileSpots.SIDES) {
        const nk = tileKey(tx + dx, ty + dy);
        if (!map.stockpiles[nk] || Stockpiles.resourceAt(map, nk) !== 'craft') continue;
        const items = Object.assign({}, map.stockpiles[nk].items), nx = tx + dx, ny = ty + dy;
        BuildSystem.remove(map, nx, ny, 'c');
        delete map.stockpiles[nk];
        const spot = PileSpots.near(map, nx, ny);
        if (spot) { BuildSystem.place(map, spot[0], spot[1], 'stockpile_craft', 'c'); Stockpiles.ensure(map, spot[0], spot[1]); Object.assign(map.stockpiles[tileKey(spot[0], spot[1])].items, items); }
        this.builtRev = (this.builtRev || 0) + 1; this.stockRev = (this.stockRev || 0) + 1;
        break;
      }
    }
  },
  /** Something was built (from the bag or a project): a banner founds a town. */
  _townOnBuilt(type, tx, ty, by) {
    if (!StructureDefs[type] || !StructureDefs[type].founds) { if (Towns.isHome(type)) this._townsChanged(); return; }
    const towns = this._ensureTowns(), x = tx + 0.5, y = ty + 0.5;
    const near = Object.values(towns).find(t => Math.hypot(t.x - x, t.y - y) < FOUND_GAP);
    if (near) { if (by) this._notice(by, `Too close to ${near.name}: a new town needs ${FOUND_GAP} tiles of its own`); this._townsChanged(); return; }
    const used = new Set(Object.values(towns).map(t => t.name)), name = TOWN_NAMES.find(n => !used.has(n)) || 'New Town ' + Object.keys(towns).length;
    const id = 't' + tx + '_' + ty;
    towns[id.replace(/-/g, 'm')] = { id: id.replace(/-/g, 'm'), name, x, y, r: TOWN_RADIUS, founder: by ? (this.players[by] && this.players[by].name) || null : null };
    for (const h of this.humanIds()) this._notice(h, `${name} was founded! Build Pony Cottages there and move ponies in (Town window)`);
    this._townsChanged();
  },
  /** Recompute the summary the clients see (and save the change with the stockpiles). */
  _townsChanged() { this.townsDirty = true; this.stockRev++; },
  /** Only this town changed (a wage, say): its summary is remade next tick, the others keep theirs (townsDirty remakes them all). */
  _townDirty(id) { (this._townStale || (this._townStale = new Set())).add(id); },
  /** Every town's pony residents: { townId: [animal] } (only these towns, when `ids` is given). */
  _townResidents(ids) {
    const residents = {}, all = this.animals.animals;
    for (const k in all) { const a = all[k]; if (a.town && a.owner && (!ids || ids.has(a.town.id))) (residents[a.town.id] = residents[a.town.id] || []).push(a); }
    return residents;
  },
  _townSummary() {
    const towns = this._ensureTowns(), out = {}, residents = this._townResidents();
    for (const t of Object.values(towns)) out[t.id] = this._townPart(t, residents[t.id] || []);
    this._townArrive(out);
    return out;
  },
  /** How often new ponies come to each town (arrivalSystem.js): it needs every town's summary, so it is worked out again whenever one changes. */
  _townArrive(out) { if (this._arrivalOdds) { const k = this._kingdomHealth(out); for (const t of Object.values(out)) { t.arrive = this._arrivalOdds(t, k); t.kingdom = k; } } },
  /** One town's summary (without arrive and kingdom): `list` is its residents. */
  _townPart(t, list) {
    const map = this.map, out = {};
    {
      const homes = Towns.homesOf(map, t), hh = typeof Households !== 'undefined' ? Households.of(this, t) : undefined;
      const inHome = {}; for (const a of list) if (a.town.house) (inHome[a.town.house] = inHome[a.town.house] || []).push(a.id);
      const beds = homes.reduce((n, h) => n + h.beds, 0), bedded = list.filter(a => a.town.house).length;
      const granary = Stockpiles.keysNear(map, t.x, t.y, t.r).filter(k => Stockpiles.resourceAt(map, k) === 'produce');
      const food = granary.reduce((n, k) => n + Object.entries(map.stockpiles[k].items).filter(([i]) => !ItemDefs[i].seed).reduce((m, [, c]) => m + c, 0), 0);
      const meal = this.townMeals && this.townMeals[t.id], jobs = list.filter(a => a.work).length;     // (after the first midday meal, what the ponies ate counts, not what is in store: townOrders.js)
      const fed = meal && meal.ate + meal.missed ? 15 * meal.ate / (meal.ate + meal.missed) - (meal.missed ? 10 : 0) : (food > 0 ? 15 : granary.length ? 0 : -10);
      const treat = meal && meal.treats && meal.ate + meal.missed ? Math.round(8 * meal.treats / (meal.ate + meal.missed)) : 0;   // (baked treats at lunch: up to +8, workshopSystem.js Workshops.treat)
      const busy = list.length >= 3 ? (jobs >= list.length * 0.5 ? 5 : -5) : 0;                         // (ponies like having something to do)
      const fedList = list.filter(a => a.belly !== undefined), hungry = fedList.filter(a => a.belly < (typeof NEEDS !== 'undefined' ? NEEDS.hungry : 35)).length;
      const hunger = fedList.length ? -Math.round(12 * hungry / fedList.length) : 0;                    // (hungry ponies are unhappy: townNeeds.js)
      const today = Seasons.at(this.tick).day, unpaidN = list.filter(a => a.unpaidDay === today).length;
      const unpaid = list.length ? -Math.round(8 * unpaidN / list.length) : 0;                          // (and so are ponies working unpaid: townBank.js)
      const din = this.townDinners && this.townDinners[t.id], dinN = din ? din.ate + din.missed : 0;
      const homeCooked = dinN ? Math.round((6 * din.cooked + 3 * din.loved + 3 * din.desserts) / dinN) : 0;   // (home-cooked dinners, favourite dishes and treats: up to +12, townKitchen.js)
      const cheer = this.townCheer && this.townCheer[t.id] > this.tick ? VISIT.cheer : 0;              // (a show put on for them: visitors.js)
      const happy = Math.round(Math.max(0, Math.min(100, 40 + cheer + (list.length ? 35 * bedded / list.length : 35) + fed + treat + homeCooked + busy + hunger + unpaid + Math.min(10, homes.length * 2))));
      const tier = Towns.tierOf(list.length), next = TownTiers[tier + 1];
      out[t.id] = { id: t.id, name: t.name, x: t.x, y: t.y, r: t.r, residents: list.length, beds, bedded, food, happy, hungry, belly: fedList.length ? Math.round(fedList.reduce((n, a) => n + a.belly, 0) / fedList.length) : null, tier, tierName: TownTiers[tier].name, next: next ? { name: next.name, residents: next.residents } : null,
        homes: homes.map(h => ({ key: h.key, type: h.type, tx: h.tx, ty: h.ty, beds: h.beds, who: inHome[h.key] || [], family: this._wedFamily ? this._wedFamily(t, h.key, hh) : '', pantry: this._needsPantry ? this._needsPantry(t, h.key) : 0 })) };
      const P = this.parties && this.parties[t.id];                                              // a birthday party today (partySystem.js): the clients draw its decorations
      if (P) out[t.id].party = { x: P.x, y: P.y, r: P.r, venue: P.venue, grid: P.grid || undefined, w: P.w, h: P.h, host: P.host, balloons: P.balloons || 0, phase: P.phase, deco: P.deco, festival: !!P.festival, wedding: !!P.wedding, cake: P.cake || undefined, who: P.honorees.map(i => this.animals.animals[i]).filter(Boolean).map(a => Stable.nameOf(a)) };
      const E = this.parties && this.parties['ev:' + t.id];                                      // a town event today (townEvents.js)
      if (E && this._eventSummary) out[t.id].event = this._eventSummary(E);
      if (this._orderSummary) Object.assign(out[t.id], this._orderSummary(t, happy));
      if (this._bankSummary) out[t.id].money = this._bankSummary(t, list);
      if (din) out[t.id].dinner = { ate: din.ate, cooked: din.cooked, loved: din.loved, desserts: din.desserts, dishes: Object.entries(din.dishes || {}).sort((p, q) => q[1] - p[1]).slice(0, 4) };   // (townKitchen.js)
      if (this._friendsSummary) out[t.id].friends = this._friendsSummary(t);
      if (this._foalSummary) out[t.id].families = this._foalSummary(t);                                        // families with foals, and foals on the way (townFoals.js)
      if (this._wedSummary) out[t.id].weddings = this._wedSummary(t);                                          // married and engaged couples (townFamily.js)                                    // friendships and sweethearts (townFriends.js)
      if (this._ranchSummary) out[t.id].ranch = this._ranchSummary(t);                                          // pastures and livestock (townRanch.js)
      if (this._farmSummary) out[t.id].farm = this._farmSummary(t);                                              // the fields' plan (townFarm.js)
      if (this._marketSummary) out[t.id].market = this._marketSummary(t);                                      // food prices (townMarket.js)                                     // the treasury, the bank, wages (townBank.js)
      if (this._tradeSummary) Object.assign(out[t.id], this._tradeSummary(t));
      if (this._craftSummary) Object.assign(out[t.id], this._craftSummary(t));
      if (this._wagonSummary) Object.assign(out[t.id], this._wagonSummary(t));                                // the merchant's wagon, if it is here (merchantSystem.js)                                // workshops, their queue, the shelf (workshopSystem.js)                                // trade routes, haulers on the road, planning cottages (townTrade.js)                        // orders, meals, yesterday's report, work speed (townOrders.js)
      if (this._harvestSummary) Object.assign(out[t.id], this._harvestSummary(t));                          // the Apple Silo and the Harvest Festival (appleHarvest.js)
      const sh = this._shiftSummary && this._shiftSummary(t.id); if (sh) out[t.id].shift = sh;                   // a shapeshifter attack warned of or under way (shapeshifterSystem.js)
      if (t.id === 'apple_kingdom' && this._batSummary) { const bats = this._batSummary(); if (bats) out[t.id].bats = bats; }       // the Fruit Bat Trough and a hungry night (fruitBatSystem.js)
    }
    return out[t.id];
  },
  /** Called every tick: all of the summary is remade when something changed (townsDirty), one town when only it did (_townDirty),
   * and every few seconds each town in turn, one a tick (for the Granary's food: remaking all of them at once was a hitch of 10-50 ms). */
  _townTick() {
    const P = secondsToTicks(5), k = this.tick % P;
    if (k === 0) { this._townCheckHomes(); this._townSleepers(); }
    const towns = this._ensureTowns(), ids = Object.keys(towns), parts = this._townParts;
    if (!this.map.townInfo || !parts || ids.length !== Object.keys(parts).length || ids.some(id => !parts[id])) this.townsDirty = true;   // (a town founded or gone: all of them)
    if (this.townsDirty) {
      this.townsDirty = false; this._townStale = null;
      const info = this._townSummary(), p = {}, jsons = {}, old = this._townJsons || {};
      let changed = !this.map.townInfo || Object.keys(old).length !== Object.keys(info).length;
      for (const id in info) { const q = p[id] = Object.assign({}, info[id]); delete q.arrive; delete q.kingdom; if ((jsons[id] = JSON.stringify(q)) !== old[id]) changed = true; }
      this._townParts = p; this._townJsons = jsons;
      return this._townPublish(info, true, changed);
    }
    const todo = this._townStale || new Set(), urgent = todo.size > 0, round = k < ids.length;   // (a town's own change goes out at once; the turn-by-turn refresh when the round ends)
    if (round) todo.add(ids[k]);
    if (!todo.size) return;
    this._townStale = null;
    const residents = this._townResidents(todo);
    let changed = false;
    for (const id of todo) {
      if (!towns[id]) continue;
      const q = this._townPart(towns[id], residents[id] || []), json = JSON.stringify(q);
      parts[id] = q; if (json !== this._townJsons[id]) { this._townJsons[id] = json; changed = true; }
    }
    const info = {}; for (const id of ids) info[id] = Object.assign({}, parts[id]);
    this._townArrive(info);
    this._townPublish(info, urgent || (round && k === ids.length - 1), changed);
  },
  /** The new summary for the server now, and for the clients (stockRev) when it changed and `send`. */
  _townPublish(info, send, changed = true) {
    const arrive = JSON.stringify(Object.values(info).map(t => [t.arrive, t.kingdom]));
    if (arrive !== this._townArriveJson) { this._townArriveJson = arrive; changed = true; }
    if (changed) { this.map.townInfo = info; this._townWait = true; }
    if (send && this._townWait) { this._townWait = false; this.stockRev++; }
  },

  /** Move one of your ponies into a town (and a home there), or out of it: { animal, town ('' leaves), house ('' = any free bed, '-' = camp) }. */
  _townJoin(id, cmd) {
    const away = cmd && typeof cmd.animal === 'string' && cmd.town ? this.animals.away[cmd.animal] : null;
    if (away && away.owner === id && this._ensureTowns()[cmd.town]) { const t = this._ensureTowns()[cmd.town]; this.animals.callBack(away.id, t.x, t.y, ''); away.awayBack = true; }   // a known pony, away: it comes back into the world in that town
    const gone = cmd && typeof cmd.animal === 'string' && !cmd.town ? this.animals.away[cmd.animal] : null;
    if (gone && gone.owner === id && gone.town) { delete gone.town; this._notice(id, `${Stable.nameOf(gone)} left town`); this._townsChanged(); this._petsMemo = null; return; }   // (a known pony, away, moves out too)
    const a = cmd && typeof cmd.animal === 'string' ? this.animals.animals[cmd.animal] : null;
    if (!a || a.owner !== id || !AnimalDefs[a.type].pony || a.captor || a.trial) return;
    const name = Stable.nameOf(a), towns = this._ensureTowns();
    if (!cmd.town) { if (a.town) { delete a.town; delete a.inside; this._notice(id, `${name} left town`); } this._townsChanged(); this._petsMemo = null; return; }
    const town = towns[cmd.town];
    if (!town) return;
    if (a.main) { this._notice(id, `${name} is your main pony and goes where you go`); return; }
    if (a.stall) { this._notice(id, `${name} is in the stable: take it out first`); return; }
    const homes = Towns.homesOf(this.map, town), used = {};
    for (const b of Object.values(this.animals.animals)) if (b !== a && b.town && b.town.house) used[b.town.house] = (used[b.town.house] || 0) + 1;
    let house = '';
    if (cmd.house && cmd.house !== '-') { const h = homes.find(q => q.key === String(cmd.house)); if (!h) return; if ((used[h.key] || 0) >= h.beds) { this._notice(id, 'That home is full'); return; } house = h.key; }
    else if (cmd.house !== '-') { const h = homes.find(q => (used[q.key] || 0) < q.beds); if (h) house = h.key; }
    a.town = { id: town.id, house };
    a.follow = false; a.stay = false; a.leashed = false; a.roam = false; delete a.inside;
    const h = house && Towns.home(this.map, house);
    if (h) a.home = { x: h.doorX, y: h.doorY };
    else if (!a.work) a.home = { x: town.x, y: town.y };
    if (a.awayBack || (!a.work && Math.hypot(a.x - a.home.x, a.y - a.home.y) > 60)) { a.x = a.home.x; a.y = a.home.y; a.vx = a.vy = 0; delete a.grid; }
    delete a.awayBack;      // (moved to a far town: it travels there)
    if (!cmd.quiet) this._notice(id, `${name} lives in ${town.name} now` + (h ? ` (${StructureDefs[h.type].name})` : ': it has no bed yet and camps (build a Pony Cottage)'));
    if (!cmd.quiet) this._ponySay(a, 'town', true);
    this._townsChanged(); this._petsMemo = null;
  },
  /** Town ponies nobody can see and with no job: in bed at night, out of the door in the morning. */
  _townSleepers() {
    const night = this._workNight();
    for (const a of Object.values(this.animals.animals)) {
      if (!a.town || a.work || !a.owner || this.tick - (a.town.seen || 0) < secondsToTicks(3)) continue;
      const h = a.town.house && Towns.home(this.map, a.town.house);
      if (night && h && !a.inside) { a.inside = h.key; a.x = h.doorX; a.y = h.doorY; }
      else if (!night && a.inside) { delete a.inside; if (h) { a.x = h.doorX; a.y = h.doorY; } }
    }
  },
  /** A resident's home is gone (taken down): it camps until it gets another. */
  _townCheckHomes() {
    for (const a of Object.values(this.animals.animals)) if (a.town && a.town.house && !Towns.home(this.map, a.town.house)) { a.town.house = ''; delete a.inside; this.townsDirty = true; }
  },

  /** A town pony that a player can see (AnimalSystem._thinkPet): bed at night, its job (or a potter round home) by day. Returns true when it did something. */
  _townThink(a, def, dt) {
    a.town.seen = this.tick;
    const night = this._workNight(), h = a.town.house && Towns.home(this.map, a.town.house);
    if (a.inside) {
      if (night && h && !(a.work && a.work.job === 'guard')) { a.state = 'idle'; a.vx = a.vy = 0; return true; }
      delete a.inside; if (h) { a.x = h.doorX; a.y = h.doorY; } a.vx = a.vy = 0; a.state = 'idle';
    }
    if (night && h && !(a.work && a.work.job === 'guard')) {                             // bedtime: home, and in through the door (a guard keeps watch)
      if (a.work) { this._workRelease(a); this._workSay(a, 'Going home to bed'); }
      const got = this._workWalk(a, def, h.doorX, h.doorY, 0.4, dt);
      if (got !== false) { a.inside = h.key; a.state = 'idle'; this.animals._steerAlong(a, 0, 0, 0); if (a.work) this._workSay(a, 'Asleep at home'); }
      return true;
    }
    if (this._lifeThink && this._lifeThink(a, def, dt)) return true;                    // meals, school, free time: its daily schedule (townLife.js)
    return false;
  }
});
