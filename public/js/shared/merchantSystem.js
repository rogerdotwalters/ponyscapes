/*
 * SHARED - the Travelling Merchant (milestone 10): once a week a merchant's wagon sets up in one of the towns for two days and sells
 * things the General Store does not: rare lassos, big saddlebags, ball gowns, rare seeds. A different town, a different stock each week.
 *
 *   The wagon is a station in map.built ('merchant_wagon', drawn by structureSprites.js, never demolished by players) and the town's
 *   summary carries map.townInfo[t].wagon = { x, y, tx, ty, items, until } so that client and server both find the counter
 *   (shopSystem.js Shops.counterNear) and the Map shows a waypoint (waypoints.js).
 *
 * Mixed into GameServer; loads after townTrade.js (_townSpot) and shopSystem.js.
 */
'use strict';

const WAGON = Object.freeze({ week: 7, firstDay: 2, days: 2, from: 9, to: 19, items: 6, reach: 1.6,
  stock: ['lasso_water', 'lasso_jungle', 'lasso_fire', 'lasso_cloud', 'lasso_crystal', 'lasso_ponytail', 'lasso_lightning', 'lasso_sun', 'lasso_harmony', 'lasso_rainbow',
    'gilded_sword', 'explorer_pack', 'great_saddlebags', 'dress_gala', 'dress_ball', 'garb_doublet', 'seed_pumpkin', 'seed_strawberry'] });

const Wagon = {
  /** This week's visit: { week, town (index into the sorted town ids), start, end (absolute hours), items }. */
  plan(seed, week, townIds) {
    let h = (seed * 2654435761 + week * 40503 + 17) >>> 0;
    const next = () => (h = (Math.imul(h ^ (h >>> 15), 2246822507) + 0x6d2b79f5) >>> 0) / 4294967296;
    const pool = WAGON.stock.filter(id => typeof ItemDefs !== 'undefined' && ItemDefs[id]), items = [];
    while (items.length < Math.min(WAGON.items, pool.length)) { const i = pool[Math.floor(next() * pool.length)]; if (!items.includes(i)) items.push(i); }
    const day0 = week * WAGON.week + WAGON.firstDay;
    return { week, town: townIds.length ? townIds[Math.floor(next() * townIds.length)] : null, start: day0 * 24 + WAGON.from, end: (day0 + WAGON.days - 1) * 24 + WAGON.to, items };
  },
  /** The wagon whose counter is within reach of p on this map, or null: { site, dist } like a shop counter. */
  near(map, p) {
    if (!map || map.kind === 'room' || !map.townInfo) return null;
    let best = null;
    for (const t of Object.values(map.townInfo)) {
      const w = t && t.wagon;
      if (!w) continue;
      const d = Math.hypot(p.x - w.x, p.y - w.y) - 0.7;
      if (d <= WAGON.reach && (!best || d < best.dist)) best = { site: { index: 'wagon', def: { name: "Travelling Merchant's Wagon", shop: w.items } }, dist: Math.max(0, d) };
    }
    return best;
  }
};

Object.assign(GameServer.prototype, {
  /** Absolute game hours now. */
  _wagonHour() { return Seasons.at(this.tick).day * 24 + DayCycle.hourAt(this.tick); },
  /** Towns the wagon may visit: those where somebody's ponies live (or Meadowbrook). */
  _wagonTowns() {
    const towns = this._ensureTowns(), lived = new Set();
    for (const a of Object.values(this.animals.animals)) if (a.owner && a.town && towns[a.town.id]) lived.add(a.town.id);
    const ids = [...lived].sort();
    return ids.length ? ids : Object.keys(towns).filter(id => id === 'meadows' || !towns.meadows).slice(0, 1);
  },
  /** Once a second: the wagon arrives, and leaves. */
  _wagonTick() {
    if (this.tick % secondsToTicks(1)) return;
    const now = this._wagonHour(), day = Seasons.at(this.tick).day, week = Math.floor(day / WAGON.week);
    if (!this.wagonPlan || this.wagonPlan.week !== week) this.wagonPlan = Wagon.plan(this.map.seed | 0, week, this._wagonTowns());
    const P = this.wagonPlan, live = now >= P.start && now < P.end && P.town && this._ensureTowns()[P.town];
    if (live && !this.wagon) this._wagonArrive(P);
    else if (!live && this.wagon) this._wagonLeave();
    else if (!this.wagon && !this.wagonSwept) { this.wagonSwept = true; this._wagonSweep(); }        // (a wagon left standing in a save)
  },
  _wagonArrive(P) {
    const town = this._ensureTowns()[P.town], spot = this._townSpot(town, 'merchant_wagon', 2) || this._townSpot(town, 'merchant_wagon');    // (open ground round it, where it can)
    if (!spot) return;
    this._wagonSweep();
    BuildSystem.place(this.map, spot[0], spot[1], 'merchant_wagon', 'c'); this.builtRev++;
    this.wagon = { town: town.id, tx: spot[0], ty: spot[1], x: spot[0] + 0.5, y: spot[1] + 0.5, items: P.items.slice(), until: P.end };
    const days = WAGON.days === 2 ? 'today and tomorrow' : 'for a few days', trixie = this._trixieTo(this.wagon.x + 1.6, this.wagon.y + 0.9);
    for (const h of this.humanIds()) this._notice(h, `\u{1F3AA} ${trixie ? 'The Great and Powerful Trixie brings the' : 'The'} Travelling Merchant's wagon to ${town.name} ${days}, until ${WAGON.to}:00: rare lassos, saddlebags, gowns and seeds!`);
    if (this._townNote) this._townNote(town.id, 'The Travelling Merchant set up a wagon');
    this._townsChanged();
  },
  _wagonLeave() {
    const w = this.wagon, town = this._ensureTowns()[w.town];
    BuildSystem.remove(this.map, w.tx, w.ty, 'c'); this.builtRev++;
    this.wagon = null; this._trixieTo(null);
    for (const h of this.humanIds()) this._notice(h, `\u{1F3AA} The Travelling Merchant packed up and left ${town ? town.name : 'town'}. Back next week, somewhere else!`);
    this._townsChanged();
  },
  /** Trixie (data/npcs/trixie.js) travels with the wagon: she stands beside it while it is in a town (x, y), and goes back to her own spot after (null). */
  _trixieTo(x, y) {
    const n = this.npcs && this.npcs.npcs.n_trixie;
    if (!n) return false;
    if (!n.homeAt) n.homeAt = { x: n.home.x, y: n.home.y };
    const at = x === null ? n.homeAt : findLanding(this.map, x, y, 0.3);
    n.home = { x: at.x, y: at.y };
    if (this.npcs.routes.trixie) this.npcs.routes.trixie.R = { x: at.x, y: at.y };
    if (x === null) delete n.homeAt;
    if (!n.inside) { n.x = n.tx = at.x; n.y = n.ty = at.y; n.walk = null; n.state = 'idle'; n.timer = 1; n.grid = ''; }
    return true;
  },
  /** Take down any wagon that is not the one here now. */
  _wagonSweep() {
    for (const key of Object.keys(this.map.built)) {
      if (this.map.built[key].c !== 'merchant_wagon') continue;
      const tx = keyTileX(key), ty = keyTileY(key);
      if (this.wagon && this.wagon.tx === tx && this.wagon.ty === ty) continue;
      BuildSystem.remove(this.map, tx, ty, 'c'); this.builtRev++;
    }
  },
  /** For the town summary. */
  _wagonSummary(t) {
    const w = this.wagon;
    return w && w.town === t.id ? { wagon: { x: w.x, y: w.y, tx: w.tx, ty: w.ty, items: w.items, until: w.until % 24 } } : {};
  }
});
