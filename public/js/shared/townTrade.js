/*
 * SHARED - towns that look after themselves (milestone 8): trade routes and cottages a town plans on its own.
 *
 *   Trade routes   a town (from Hamlet up) sends goods to another town every morning: "20 apples from the Apple Kingdom to
 *                  Meadowbrook". At TRADE.hour one of its ponies takes them from the town's stockpiles (never below what a Keep
 *                  order wants kept there: townOrders.js), walks them over (or, nobody watching, arrives after the time the walk
 *                  takes), puts them in the other town's stockpiles and walks home. Saved on the town: t.routes.
 *   Growing        a town with ponies camping (no bed) and a Builder pony of its own plans a Pony Cottage by itself, on a free spot
 *                  inside the town, unless it already has a home being built. Switch it off per town (t.grow === false).
 *
 * Mixed into GameServer; loads after townOrders.js (TownGoods, Mood) and workSystem.js (Projects).
 */
'use strict';

const TRADE = Object.freeze({ max: 3, maxCount: 60, tier: 1, hour: 8, speed: 2.4, give: 1.6 });
const GROW = Object.freeze({ every: 1, from: 7, to: 17, margin: 1 });

const TradeRoutes = {
  /** A saved route, cleaned (or null). */
  sanitize(r) {
    if (!r || typeof r !== 'object' || !TownGoods[r.goods] || typeof r.to !== 'string' || !/^[A-Za-z0-9_]{1,40}$/.test(r.to)) return null;
    const id = typeof r.id === 'string' && /^r\d{1,9}$/.test(r.id) ? r.id : 'r' + Math.floor(Math.random() * 1e8);
    return { id, to: r.to, goods: r.goods, count: Math.max(1, Math.min(TRADE.maxCount, Math.round(+r.count) || 0)), on: r.on !== false };
  }
};

Object.assign(GameServer.prototype, {
  /* ------------------------------------------------ trade routes ------------------------------------------------ */
  /** { town, op: 'add' | 'remove' | 'toggle' | 'grow', to, goods, count, id }. */
  _townRoute(id, cmd) {
    const towns = this._ensureTowns(), town = cmd && towns[cmd.town];
    if (!town) return;
    if (cmd.op === 'grow') { town.grow = town.grow === false; this._notice(id, town.grow ? `${town.name}'s ponies will plan their own cottages when some have no bed` : `${town.name}'s ponies will leave the building plans to you`); this._townsChanged(); return; }
    const list = town.routes || (town.routes = []);
    if (cmd.op === 'add') {
      const info = (this.map.townInfo || {})[town.id];
      if (!info || info.tier < TRADE.tier) { this._notice(id, `${town.name} needs to be a ${TownTiers[TRADE.tier].name} (${TownTiers[TRADE.tier].residents} ponies living there) to send goods`); return; }
      if (!towns[cmd.to] || cmd.to === town.id) { this._notice(id, 'Pick another town to send to'); return; }
      if (list.length >= TRADE.max) { this._notice(id, `${town.name} already has ${TRADE.max} trade routes`); return; }
      this.routeSeq = (this.routeSeq || 0) + 1;
      const r = TradeRoutes.sanitize({ id: 'r' + (Date.now() % 1e8 + this.routeSeq), to: cmd.to, goods: cmd.goods, count: cmd.count });
      if (!r) return;
      list.push(r);
      this._notice(id, `Every morning at ${TRADE.hour}:00 a pony from ${town.name} will take ${r.count} ${TownGoods[r.goods].name.toLowerCase()} to ${towns[r.to].name}`);
    } else {
      const i = list.findIndex(r => r.id === cmd.id);
      if (i < 0) return;
      if (cmd.op === 'remove') list.splice(i, 1);
      else if (cmd.op === 'toggle') list[i].on = !list[i].on;
      else return;
    }
    this._townsChanged();
  },
  /** How much a town can spare of some goods: what it holds less what its Keep orders want kept. */
  _tradeSpare(town, goods) {
    const keep = Math.max(0, ...(town.orders || []).filter(o => o.on && o.kind === 'keep' && o.goods === goods).map(o => o.count));
    return Math.max(0, this._townStock(town, goods) - keep);
  },
  /** Take up to n of the goods out of a town's stockpiles: { item: count }. */
  _tradeTake(town, goods, n) {
    const bag = {};
    for (const k of Stockpiles.keysNear(this.map, town.x, town.y, town.r)) {
      const items = (this.map.stockpiles[k] || {}).items || {};
      for (const item of Object.keys(items)) {
        if (n <= 0) break;
        if (!Mood.goodsOf(item).includes(goods)) continue;
        const take = Math.min(n, items[item]);
        items[item] -= take; if (!items[item]) delete items[item];
        bag[item] = (bag[item] || 0) + take; n -= take;
      }
    }
    this.stockRev++;
    return bag;
  },
  /** Put a bag into a town's stockpiles; what does not fit is returned. */
  _tradePut(town, bag) {
    const keys = Stockpiles.keysNear(this.map, town.x, town.y, town.r), left = {};
    for (const [item, n] of Object.entries(bag)) {
      const fit = keys.filter(k => Stockpiles.takes(Stockpiles.resourceAt(this.map, k), item));
      const rest = fit.length ? new StockSupply(this.map, fit).put(item, n) : n;
      if (rest > 0) left[item] = rest;
    }
    this.stockRev++;
    return left;
  },
  /** The pony that hauls for a town: a resident that is free (not your main pony, not at a party), idle ones first. */
  _tradeHauler(town) {
    const list = Object.values(this.animals.animals).filter(a => a.owner && a.town && a.town.id === town.id && !a.trade && !a.main && !a.stall && !a.party && !a.captor && !a.follow && !gridOf(a));
    list.sort((a, b) => (a.work ? (a.work.volunteer ? 1 : 2) : 0) - (b.work ? (b.work.volunteer ? 1 : 2) : 0));
    return list[0] || null;
  },
  /** Morning: every route that can, sets out. */
  _tradeSetOut() {
    const towns = this._ensureTowns();
    for (const t of Object.values(towns)) for (const r of t.routes || []) {
      const to = towns[r.to];
      if (!r.on || !to) continue;
      const n = Math.min(r.count, this._tradeSpare(t, r.goods));
      if (n < 1) { this._townNote(t.id, `Nothing to send to ${to.name}: no spare ${TownGoods[r.goods].name.toLowerCase()}`); continue; }
      const a = this._tradeHauler(t);
      if (!a) { this._townNote(t.id, `No free pony to take ${TownGoods[r.goods].name.toLowerCase()} to ${to.name}`); continue; }
      const bag = this._tradeTake(t, r.goods, n), d = Math.hypot(to.x - a.x, to.y - a.y);
      if (a.work) this._workRelease(a);
      a.trade = { route: r.id, from: t.id, to: to.id, goods: r.goods, n, bag, phase: 'out', hx: a.x, hy: a.y, eta: this.tick + secondsToTicks(d / TRADE.speed * TRADE.give) };
      a.stay = false; a.roam = false; this._petsMemo = null;
      this._ponySay(a, `Off to ${to.name} with ${n} ${TownGoods[r.goods].name.toLowerCase()}!`, true);
      this._townsChanged();
    }
  },
  /** The goods arrive (walked in, or the time is up). */
  _tradeArrive(a) {
    const T = a.trade, towns = this._ensureTowns(), from = towns[T.from], to = towns[T.to];
    if (!to) { this._tradeHome(a, T.bag); return; }
    const left = this._tradePut(to, T.bag), got = T.n - Object.values(left).reduce((s, n) => s + n, 0), name = Stable.nameOf(a), g = TownGoods[T.goods].name.toLowerCase();
    if (got > 0) {
      this._townNote(to.id, `${name} brought ${got} ${g} from ${from ? from.name : 'another town'}`);
      if (from) this._townNote(from.id, `${name} took ${got} ${g} to ${to.name}`);
      const log = this._townLog(to.id); log.made[T.goods] = (log.made[T.goods] || 0) + got;
      for (const h of this._tradeTold(from, to)) this._notice(h, `\u{1F69A} ${name} brought ${got} ${g} from ${from ? from.name : 'another town'} to ${to.name}`);
    }
    if (got < T.n) this._townNote(to.id, `No room for ${T.n - got} ${g} from ${from ? from.name : 'another town'}: they went back`);
    T.bag = left; T.phase = 'back';
    const d = from ? Math.hypot(from.x - to.x, from.y - to.y) : 0;
    T.eta = this.tick + secondsToTicks(d / TRADE.speed * TRADE.give);
    this._ponySay(a, got > 0 ? 'Delivered! Back home now.' : 'No room for it here...', true);
    this._townsChanged();
  },
  /** Home again: what is left goes back in the stockpiles, and back to its job. */
  _tradeHome(a, bag) {
    const T = a.trade, from = this._ensureTowns()[T.from];
    if (from && bag && Object.keys(bag).length) this._tradePut(from, bag);
    delete a.trade; this._petsMemo = null;
    if (a.work) { a.work.phase = 'seek'; a.work.t = 0.5; }
    this._townsChanged();
  },
  /** The players to tell: owners of ponies in either town. */
  _tradeTold(...towns) {
    const ids = new Set(), set = new Set(towns.filter(Boolean).map(t => t.id));
    for (const a of Object.values(this.animals.animals)) if (a.owner && a.town && set.has(a.town.id)) ids.add(a.owner);
    return [...ids].filter(id => this.players[id]);
  },
  /** One tick of a hauler a player can see (animalSystem.js _thinkPet). Returns true when it handled the pony. */
  _tradeThink(a, def, dt) {
    const T = a.trade, towns = this._ensureTowns();
    T.seen = this.tick;
    const goal = T.phase === 'out' ? towns[T.to] : { x: T.hx, y: T.hy };
    if (!goal) { this._tradeHome(a, T.bag); return true; }
    const late = this.tick > T.eta + secondsToTicks(60);
    const got = late ? null : this._workWalk(a, def, goal.x, goal.y, T.phase === 'out' ? 3 : 1.5, dt);
    if (got === false) return true;
    if (got === null) { a.x = goal.x; a.y = goal.y + (T.phase === 'out' ? 2 : 0); }   // (it cannot find the way: it gets there anyway, round the long way)
    if (T.phase === 'out') this._tradeArrive(a); else this._tradeHome(a, T.bag);
    return true;
  },
  /** Once a second: haulers nobody can see arrive when their time is up; the morning departures; towns planning cottages. */
  _tradeTick() {
    if (this.tick % secondsToTicks(1)) return;
    const S = Seasons.at(this.tick), hour = DayCycle.hourAt(this.tick), towns = this._ensureTowns();
    if (hour >= TRADE.hour && hour < TRADE.hour + 4 && this.tradeDay !== S.day) { this.tradeDay = S.day; this._tradeSetOut(); }
    for (const a of Object.values(this.animals.animals)) {
      const T = a.trade;
      if (!T || this.tick - (T.seen || 0) < secondsToTicks(2) || this.tick < T.eta) continue;
      if (T.phase === 'out') { const to = towns[T.to]; if (to) { a.x = to.x; a.y = to.y + 2; } this._tradeArrive(a); }
      else { a.x = T.hx; a.y = T.hy; this._tradeHome(a, T.bag); }
    }
    if (this.tick % secondsToTicks(30) === 0 && hour >= GROW.from && hour < GROW.to) for (const t of Object.values(towns)) this._townGrow(t);
  },
  /** For the town summary: its routes and who is on the road. */
  _tradeSummary(t) {
    const towns = this._ensureTowns();
    const routes = (t.routes || []).map(r => ({ id: r.id, to: r.to, toName: (towns[r.to] || {}).name || '?', goods: r.goods, count: r.count, on: r.on }));
    const road = Object.values(this.animals.animals).filter(a => a.trade && a.trade.from === t.id).map(a => ({ name: Stable.nameOf(a), goods: a.trade.goods, n: a.trade.n, to: (towns[a.trade.to] || {}).name || '?', back: a.trade.phase === 'back' }));
    return { routes, road, grow: t.grow !== false, growing: this._townGrowing(t) };
  },

  /* ------------------------------------------------ towns planning their own cottages ------------------------------------------------ */
  /** A home of this town that is being built, if any. */
  _townGrowing(t) {
    for (const p of Object.values(this.map.projects || {})) if (Towns.isHome(p.type) && Math.hypot(p.tx + 1 - t.x, p.ty + 1 - t.y) <= t.r) return StructureDefs[p.type].name;
    return null;
  },
  /** Ponies camping and a Builder of its own: the town plans a Pony Cottage on a free spot. */
  _townGrow(t) {
    if (t.grow === false) return false;
    const info = (this.map.townInfo || {})[t.id];
    if (!info || info.residents <= info.beds || this._townGrowing(t)) return false;
    if (Object.keys(this.map.projects || {}).length >= 12) return false;
    const builder = Object.values(this.animals.animals).some(a => a.owner && a.town && a.town.id === t.id && a.work && a.work.job === 'build');
    if (!builder) return false;
    const spot = this._townSpot(t, 'pony_cottage');
    if (!spot) return false;
    (this.map.projects || (this.map.projects = {}))[tileKey(spot[0], spot[1])] = Projects.create('pony_cottage', spot[0], spot[1]);
    this.stockRev++;
    this.pendingEvents.push({ type: 'built', tx: spot[0], ty: spot[1], side: 'c' });
    this._townNote(t.id, 'Planned a new Pony Cottage for the ponies with no bed');
    for (const h of this._tradeTold(t)) this._notice(h, `\u{1F3E0} ${t.name}'s ponies planned a new Pony Cottage: their builder will fetch the wood and stone from the stockpiles`);
    this._townsChanged();
    return true;
  },
  /** A free spot in a town for a building: it could stand there, with a tile of room round it (doors and paths stay open), nearest the middle first. */
  _townSpot(t, type, margin = GROW.margin) {
    const size = StructureDefs[type].size || [1, 1], cx = Math.floor(t.x), cy = Math.floor(t.y), R = Math.floor(t.r) - Math.max(size[0], size[1]) - 1;
    const clear = (tx, ty) => {
      for (let y = ty - margin; y < ty + size[1] + margin; y++) for (let x = tx - margin; x < tx + size[0] + margin; x++) {
        const b = this.map.built[tileKey(x, y)];
        if ((b && Object.keys(b).length) || this.map.isSolid(x, y) || isWaterTile(this.map.tile(x, y)) || (this.map.stockpiles && this.map.stockpiles[tileKey(x, y)])) return false;
      }
      return true;
    };
    for (let d = 3; d <= R; d++) for (let i = 0; i < d * 8; i++) {
      const ang = (i / (d * 8)) * Math.PI * 2, tx = cx + Math.round(Math.cos(ang) * d), ty = cy + Math.round(Math.sin(ang) * d);
      if (!clear(tx, ty) || Projects.overlaps(this.map, type, tx, ty)) continue;
      if (!BuildSystem.canPlace(this.map, tx, ty, 'c', [], null, type).ok) continue;
      return [tx, ty];
    }
    return null;
  }
});
