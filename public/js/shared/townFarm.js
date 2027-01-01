'use strict';
/* SHARED (server) - FARMING AUTONOMY (docs/AUTONOMOUS_TOWNS_ROADMAP.md, M6): a town's Farmers plan their fields.
 *  - THE PLAN: every morning (FARM.planHour) each town decides what each of its fields grows, from the crops in season (crops.js) that can still
 *    ripen before the season ends. Each crop's score is what the town is SHORT of: food for every resident (FARM.perPony of each), wheat
 *    for a Bakery, flax for a Dressmaker, and what the ponies' favourite dishes need (townKitchen.js), less what the Granary holds already.
 *    Fields are shared out so that one crop does not take them all, and a field ROTATES: it is unlikely to grow the same crop as last season.
 *    `town.farmPlan = { day, season, plan: { fieldKey: crop }, last: { fieldKey: crop } }`, saved with the town.
 *  - SEEDS: the plan's seeds come from the Granary. What is missing is BOUGHT with the town's treasury (townBank.js), FARM.seedCopper copper a
 *    seed for each gold coin of the crop's seed price, keeping FARM.reserve copper for wages, and only when a Farmer or Helper lives there. The ledger counts it as `seeds`.
 *    At harvest a Farmer always keeps a seed back while the Granary has fewer than FARM.keep of that crop's seeds (workSystem.js).
 *  - WINTER: nothing grows outside, so Farmers do other work (whatever a Helper would do), unless the town has a GREENHOUSE: the fields
 *    within FARM.glassReach tiles of one grow any crop in any season (farming.js), and the Farmers tend those. */
const FARM = Object.freeze({ planHour: 6, perPony: 3, bakery: 2, flax: 4, dish: 2, rotation: 0.4, seedCopper: 10, reserve: 50, keep: 4, glassReach: 5,
  fieldsBase: 2, fieldsPer: 2, fieldsMax: 8, fieldNear: 7, fieldFar: 18, gift: 9 });
/*  - FIELDS OF ITS OWN: a town with a Farmer (or Helper) lays out fields when it has too few (FARM.fieldsBase + FARM.fieldsPer for each Farmer,
 *    up to FARM.fieldsMax), on open grass or dirt FARM.fieldNear..FARM.fieldFar tiles from the town's middle, in pairs side by side. So Farmers
 *    always have somewhere to work, even in a new game.
 *  - A SEED GIFT: a town too poor to buy the plan's seeds gets up to FARM.gift of each from the market once a season, so its fields never stand empty. */

const TownFarm = {
  /** The Greenhouses on a map: [{ x, y }] (their middles). */
  greenhouses(map) {
    const m = map._glass;
    if (m && m.built === map.built && m.rev === (map.builtRev || 0)) return m.list;            // (kept until something is built or taken down: map.builtRev, buildSystem.js)
    const out = [];
    for (const key of Object.keys(map.built || {})) {
      const c = map.built[key].c, def = c && StructureDefs[c];
      if (!def || !def.greenhouse) continue;
      const [w, h] = def.size || [1, 1]; out.push({ x: keyTileX(key) + w / 2, y: keyTileY(key) + h / 2 });
    }
    if (map.built) map._glass = { built: map.built, rev: map.builtRev || 0, list: out };
    return out;
  },
  /** Is the field on tile (tx, ty) under glass (near a Greenhouse in `list`)? */
  sheltered: (list, tx, ty) => list.some(g => Math.hypot(tx + 0.5 - g.x, ty + 0.5 - g.y) <= FARM.glassReach),
  /** Can `cropId` be planted now and ripen? Under glass, always; outside, in its season with time left (or it grows next season too). */
  fits(cropId, date, glass) {
    if (glass) return true;
    const c = Crops.get(cropId);
    if (!c || !Farming.inSeason(cropId, date.index)) return false;
    return Farming.inSeason(cropId, (date.index + 1) % 4) || date.length - date.dayInSeason + 1 >= Farming.growDays(cropId);
  },
  /** What a crop gives at harvest. */
  item: cropId => { const c = Crops.get(cropId); return c ? c.produce || c.id : null; },
  /** A small tie-break: how much food a crop gives a day of growing. */
  value(cropId) { const c = Crops.get(cropId), [lo, hi] = (c && c.yield) || [1, 1]; return c ? (c.hunger || 4) * (lo + hi) / 2 / Math.max(1, Farming.growDays(cropId)) : 0; },
  /** A saved plan, cleaned (or null). */
  sanitize(q) {
    if (!q || typeof q !== 'object') return null;
    const map = m => { const out = {}; if (m && typeof m === 'object') for (const [k, c] of Object.entries(m).slice(0, 400)) if (/^f-?\d{1,7},-?\d{1,7}$/.test(k) && typeof c === 'string' && Crops.get(c)) out[k] = c; return out; };
    return { day: Number.isFinite(q.day) ? Math.round(q.day) : -1, season: Number.isFinite(q.season) ? Math.round(q.season) : -1, plan: map(q.plan), last: map(q.last) };
  }
};

if (typeof GameServer !== 'undefined') Object.assign(GameServer.prototype, {
  /** The fields a town's Farmers work: [{ key, tx, ty, field }]. */
  _farmFields(t) {
    const R = Math.min(typeof TOWN_WORK_RADIUS !== 'undefined' ? TOWN_WORK_RADIUS : t.r, t.r), out = [];
    for (const [key, field] of Object.entries(this.map.farm || {})) {
      if (!Farming.isKey(key)) continue;
      const [tx, ty] = Farming.tileOf(key);
      if (Math.hypot(tx + 0.5 - t.x, ty + 0.5 - t.y) <= R) out.push({ key, tx, ty, field });
    }
    return out.sort((p, q) => (p.key < q.key ? -1 : 1));
  },
  _farmGranary(t) { const keys = Stockpiles.keysNear(this.map, t.x, t.y, Math.max(TOWN_RANGE, t.r)).filter(k => Stockpiles.resourceAt(this.map, k) === 'produce'); return keys.length ? new StockSupply(this.map, keys) : null; },

  /** How much the town wants of each crop (0..1, plus a little for food value): what it is short of. */
  _farmDemand(t) {
    const list = this._needsResidents ? this._needsResidents(t) : [], n = Math.max(1, list.length), granary = this._farmGranary(t);
    const bakery = typeof Workshops !== 'undefined' && Workshops.of(this.map, t).some(s => s.type === 'bakery');
    const sewing = list.some(a => a.work && a.work.job === 'sew');
    const out = {};
    for (const c of Crops.all()) {
      const item = TownFarm.item(c.id);
      let want = TownNeeds.edible(item) ? n * FARM.perPony : 0;
      if (c.id === 'wheat' && bakery) want += n * FARM.bakery;
      if (c.id === 'flax' && sewing) want += FARM.flax;
      if (typeof Kitchen !== 'undefined') for (const a of list) for (const w of Object.keys(Kitchen.favourite(a).use)) if (Kitchen.fits(item, w)) want += FARM.dish;
      const have = granary ? granary.count(item) : 0;
      out[c.id] = (want > 0 ? Math.max(0, want - have) / want : 0) + TownFarm.value(c.id) / 100;
    }
    return out;
  },

  /** Plan the town's fields for today (and rotate when the season turns). Returns the plan { fieldKey: crop }. */
  _farmPlan(t) {
    const date = Seasons.at(this.tick), seasonKey = date.year * 4 + date.index, old = t.farmPlan || { plan: {}, last: {} };
    const last = old.season === seasonKey ? old.last || {} : Object.assign({}, old.last, old.plan);   // (a new season: this season's crops become "last")
    const fields = this._farmFields(t), glass = TownFarm.greenhouses(this.map), score = this._farmDemand(t), used = {}, plan = {};
    for (const f of fields) {
      const under = TownFarm.sheltered(glass, f.tx, f.ty);
      let best = null, bestScore = -1;
      for (const id of Object.keys(score)) {
        if (!TownFarm.fits(id, date, under)) continue;
        const s = score[id] / (1 + (used[id] || 0)) * (last[f.key] === id ? FARM.rotation : 1);
        if (s > bestScore) { best = id; bestScore = s; }
      }
      if (best) { plan[f.key] = best; used[best] = (used[best] || 0) + 1; }
    }
    t.farmPlan = { day: date.day, season: seasonKey, plan, last };
    return plan;
  },
  /** Today's plan (made if it is stale). */
  _farmPlanOf(t) { const p = t && t.farmPlan; return p && p.day === Seasons.at(this.tick).day ? p.plan : t ? this._farmPlan(t) : null; },

  /** Buy the seeds the plan needs and the Granary lacks, from the treasury. Returns how many seeds were bought. */
  _farmSeeds(t, plan = this._farmPlanOf(t)) {
    const granary = this._farmGranary(t);
    if (!granary || !plan || typeof TownBank === 'undefined') return 0;
    if (!this._needsResidents(t).some(a => a.work && (a.work.job === 'farm' || a.work.job === 'helper'))) return 0;   // (no one to sow them: nothing bought)
    const need = {};
    for (const f of this._farmFields(t)) { const c = plan[f.key]; if (c) need[c] = (need[c] || 0) + f.field.cells.filter(p => !p.c).length; }
    let bought = 0, spent = 0;
    for (const [c, n] of Object.entries(need)) {
      const seed = 'seed_' + c, price = FARM.seedCopper * ((Crops.get(c).seedPrice) || 1);
      let buy = Math.max(0, n - granary.count(seed));
      buy = Math.min(buy, Math.floor(Math.max(0, this._treasury(t) - FARM.reserve) / price));
      if (buy <= 0) continue;
      const put = granary.put(seed, buy), got = typeof put === 'number' ? Math.min(buy, buy - put) : buy;   // (what would not fit stays unbought)
      if (got <= 0) continue;
      t.treasury -= got * price; spent += got * price; bought += got;
    }
    if (spent) { const row = this._ledgerToday(t); row.seeds = (row.seeds || 0) + spent; this.stockRev++; this._townsChanged(); }
    const season = Seasons.at(this.tick), sk = season.year + ':' + season.index;
    if (t.seedGift !== sk) {                                                                    // too poor to buy: a gift of seeds from the market, once a season
      let gave = 0;
      for (const [c, n] of Object.entries(need)) { const seed = 'seed_' + c, lack = Math.min(FARM.gift, n) - granary.count(seed); if (lack > 0) { const put = granary.put(seed, lack); gave += typeof put === 'number' ? lack - put : lack; } }
      if (gave) { t.seedGift = sk; bought += gave; this.stockRev++; this._townsChanged(); }
    }
    return bought;
  },

  /** Lay out new fields for a town that has Farmers and too few fields (see FIELDS OF ITS OWN above). Returns how many were made. */
  _farmLayout(t) {
    const farmers = this._needsResidents(t).filter(a => a.work && (a.work.job === 'farm' || a.work.job === 'helper')).length;
    if (!farmers) return 0;
    const want = Math.min(FARM.fieldsMax, FARM.fieldsBase + FARM.fieldsPer * farmers), have = this._farmFields(t).length;
    if (have >= want) return 0;
    const farm = this._farm(), ok = (x, y) => !farm[Farming.key(x, y)] && Farming.tillable(this.map, x * 2, y * 2) && !(this.map.projects && Object.values(this.map.projects).some(p => Projects.tiles(p).some(([px, py]) => px === x && py === y)));
    const cx = Math.floor(t.x), cy = Math.floor(t.y);
    let made = 0;
    for (let r = FARM.fieldNear; r <= FARM.fieldFar && have + made < want; r++) {
      for (let dx = -r; dx <= r && have + made < want; dx++) for (const dy of [-r, r]) {
        for (const [x, y] of [[cx + dx, cy + dy], [cy + dy - cy + cx, cy + dx]]) {                     // (round the ring: its top and bottom rows, then its sides)
          if (have + made >= want || !ok(x, y) || !ok(x + 1, y)) continue;
          farm[Farming.key(x, y)] = Farming.newField(); made++;
          if (have + made < want) { farm[Farming.key(x + 1, y)] = Farming.newField(); made++; }
        }
      }
    }
    if (made) { this._farmChanged(); this._townsChanged(); }
    return made;
  },

  /** Once a second: each town plans its fields once a day (from FARM.planHour) and buys its seeds. */
  _farmTick() {
    if (this.tick % secondsToTicks(1)) return;
    const date = Seasons.at(this.tick), hour = GameSettings.totalHours(this.tick) % 24;
    if (hour < FARM.planHour) return;
    for (const t of Object.values(this._ensureTowns())) {
      if (t.farmPlan && t.farmPlan.day === date.day) continue;
      this._farmLayout(t);
      if (!this._farmFields(t).length) { if (t.farmPlan) t.farmPlan.day = date.day; continue; }
      this._farmPlan(t); this._farmSeeds(t);
    }
  },

  /** The seed a town Farmer plants in a field: the plan's, if the Granary has it (else null: the caller falls back). */
  _farmSeedFor(town, key, granary) {
    const plan = this._farmPlanOf(town), c = plan && plan[key];
    return c && granary && granary.count('seed_' + c) > 0 ? 'seed_' + c : null;
  },
  /** At harvest: does the town need this crop's seed kept back (fewer than FARM.keep in its Granary)? */
  _farmKeepSeed(town, cropId) { const g = town && this._farmGranary(town); return !!g && g.count('seed_' + cropId) < FARM.keep; },
  /** Nothing grows outside now (winter), and the town has no field under glass: its Farmers go and help. */
  _farmIdle(town, fields) {
    const date = Seasons.at(this.tick);
    if (Crops.all().some(c => Farming.inSeason(c.id, date.index))) return false;
    const glass = TownFarm.greenhouses(this.map);
    return !(fields || this._farmFields(town)).some(f => TownFarm.sheltered(glass, f.tx, f.ty));
  },

  /** For the Town window: the fields' plan, greenhouses, and whether it is too cold to farm. */
  _farmSummary(t) {
    const fields = this._farmFields(t), plan = (t.farmPlan && t.farmPlan.plan) || {}, count = {};
    for (const f of fields) if (plan[f.key]) count[plan[f.key]] = (count[plan[f.key]] || 0) + 1;
    const glass = TownFarm.greenhouses(this.map), date = Seasons.at(this.tick);
    return { fields: fields.length, crops: Object.entries(count).sort((p, q) => q[1] - p[1]).map(([c, n]) => [Crops.get(c).name, n]),
      under: fields.filter(f => TownFarm.sheltered(glass, f.tx, f.ty)).length, idle: this._farmIdle(t, fields), season: date.season.name };
  }
});
