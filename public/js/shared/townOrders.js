'use strict';
/* SHARED - what makes a town run itself (docs/PONY_TOWNS_DESIGN.md, milestone 6): standing orders and tasks, meals and mood, and the morning report.
 *
 *   ORDERS    town.orders = [{ id, kind, goods, count, done, on }] (saved with the town, at most ORDERS.max):
 *               kind 'keep'     "keep 40 food in store": while the town holds fewer, it wants more
 *               kind 'deliver'  "bring 50 wood": a one-off task, counted as the town's workers bring it in (done), then struck off
 *             An order not met puts its job first for the town's Helpers (workSystem.js _helperOrder), and IDLE town ponies (no job, not your main
 *             pony, not following you) volunteer as Helpers until every order is met (ORDERS.volunteers for each order not met).
 *   MEALS     at MEALS.hour every pony living in a town eats one food from its Granary. Fed ponies are happy; a pony that went without makes the town
 *             less happy (townSystem.js _townSummary uses the day's meals once there have been any). Never worse than that: it is a cosy game.
 *   MOOD      a town's happiness sets how fast its ponies work: x0.7 when miserable up to x1.3 when joyful (Mood.speed).
 *   REPORT    at REPORT.hour each town's day is summed up (what its workers brought in, meals, newcomers, raids) and every player is shown the
 *             Morning Report; the Town window keeps it until the next one. */
const ORDERS = Object.freeze({ max: 8, maxCount: 999, volunteers: 2 });
const MEALS = Object.freeze({ hour: 12 });
const REPORT = Object.freeze({ hour: 7 });
/** The goods an order can be about: how much of it a town holds, and the job that brings more. */
const TownGoods = Object.freeze({
  food:   Object.freeze({ id: 'food',   name: 'Food',   icon: '\u{1F955}', job: 'gather' }),
  apples: Object.freeze({ id: 'apples', name: 'Apples', icon: '\u{1F34E}', job: 'apples' }),
  wood:   Object.freeze({ id: 'wood',   name: 'Wood',   icon: '\u{1FAB5}', job: 'wood' }),
  stone:  Object.freeze({ id: 'stone',  name: 'Stone',  icon: '\u{1FAA8}', job: 'rocks' }),
  clay:   Object.freeze({ id: 'clay',   name: 'Clay',   icon: '\u{1F9F1}', job: 'rocks' })
});
const Mood = {
  /** How fast a town's ponies work, from its happiness (0-100). */
  speed: happy => 0.7 + 0.6 * Math.max(0, Math.min(100, Number.isFinite(happy) ? happy : 60)) / 100,
  /** Which goods an item counts as (an apple is food too). */
  goodsOf(item) {
    const d = ItemDefs[item]; if (!d) return [];
    if (ItemDB.isApple(item)) return ['apples', 'food'];
    const r = ItemDB.resource(item);
    if (r === 'produce') return d.food ? ['food'] : [];                    // (not seeds, not flour)
    return ['wood', 'stone', 'clay'].includes(r) ? [r] : [];
  },
  /** A saved order, cleaned (or null). */
  sanitizeOrder(o) {
    if (!o || typeof o !== 'object' || !TownGoods[o.goods] || !['keep', 'deliver'].includes(o.kind)) return null;
    const count = Math.max(1, Math.min(ORDERS.maxCount, Math.round(+o.count) || 0)), id = typeof o.id === 'string' && /^o\d{1,9}$/.test(o.id) ? o.id : 'o' + Math.floor(Math.random() * 1e8);
    return { id, kind: o.kind, goods: o.goods, count, done: Math.max(0, Math.min(count, Math.round(+o.done) || 0)), on: o.on !== false };
  }
};

Object.assign(GameServer.prototype, {
  /** How much of some goods a town holds in its stockpiles. */
  _townStock(town, goods) {
    let n = 0;
    for (const k of Stockpiles.keysNear(this.map, town.x, town.y, town.r)) for (const [item, c] of Object.entries((this.map.stockpiles[k] || {}).items || {})) if (Mood.goodsOf(item).includes(goods)) n += c;
    return n;
  },
  /** Is this order still wanting? */
  _orderOpen(town, o) { return o.on && (o.kind === 'deliver' ? o.done < o.count : this._townStock(town, o.goods) < o.count); },
  /** The town's day so far (for the morning report). */
  _townLog(townId) { const L = this.townLogs || (this.townLogs = {}); return L[townId] || (L[townId] = { made: {}, ate: 0, missed: 0, arrived: [], notes: [] }); },
  _townNote(townId, text) { const l = this._townLog(townId); if (l.notes.length < 6) l.notes.push(text); },

  /** Add, remove, switch on or off an order: { town, op: 'add' | 'remove' | 'toggle', kind, goods, count, id }. Any player may. */
  _townOrder(id, cmd) {
    const town = cmd && this._ensureTowns()[cmd.town];
    if (!town) return;
    const list = town.orders || (town.orders = []);
    if (cmd.op === 'add') {
      if (list.length >= ORDERS.max) { this._notice(id, `${town.name} already has ${ORDERS.max} orders: strike one off first`); return; }
      this.orderSeq = (this.orderSeq || 0) + 1;
      const o = Mood.sanitizeOrder({ id: 'o' + (Date.now() % 1e8 + this.orderSeq), kind: cmd.kind, goods: cmd.goods, count: cmd.count, done: 0 });
      if (!o) return;
      list.push(o);
      this._notice(id, o.kind === 'keep' ? `${town.name} will keep at least ${o.count} ${TownGoods[o.goods].name.toLowerCase()} in store` : `${town.name}'s ponies will bring in ${o.count} ${TownGoods[o.goods].name.toLowerCase()}`);
    } else {
      const i = list.findIndex(o => o.id === cmd.id);
      if (i < 0) return;
      if (cmd.op === 'remove') list.splice(i, 1);
      else if (cmd.op === 'toggle') list[i].on = !list[i].on;
      else return;
    }
    this._townsChanged();
  },

  /** A worker put things in a town's stockpiles (workSystem.js _workUnload): it counts for the day's report and for the town's tasks. */
  _townDelivered(a, item, n) {
    const town = a.town && this._ensureTowns()[a.town.id];
    if (!town || n <= 0) return;
    const log = this._townLog(town.id);
    for (const g of Mood.goodsOf(item)) {
      log.made[g] = (log.made[g] || 0) + n;
      for (const o of town.orders || []) {
        if (o.kind !== 'deliver' || o.goods !== g || !o.on || o.done >= o.count) continue;
        o.done = Math.min(o.count, o.done + n); this._townsChanged();
        if (o.done >= o.count) { for (const h of this.humanIds()) this._notice(h, `\u2714 ${town.name}: ${o.count} ${TownGoods[g].name.toLowerCase()} brought in. Task done!`); this._townNote(town.id, `Finished: bring in ${o.count} ${TownGoods[g].name.toLowerCase()}`); }
      }
    }
  },

  /** The jobs a town's open orders want first (workSystem.js: a Helper's order of work). */
  _orderJobs(town) {
    const out = [];
    for (const o of (town && town.orders) || []) if (this._orderOpen(town, o)) { const j = TownGoods[o.goods].job; if (!out.includes(j)) out.push(j); }
    return out;
  },

  /** Once a second: volunteers (every few seconds), finished tasks struck off, the midday meal, the morning report. */
  _orderTick() {
    if (this.tick % secondsToTicks(1)) return;
    const towns = this._ensureTowns(), S = Seasons.at(this.tick), hour = DayCycle.hourAt(this.tick);
    if (this.tick % secondsToTicks(5) === 0) for (const t of Object.values(towns)) {
      if (t.orders && t.orders.some(o => o.kind === 'deliver' && o.done >= o.count)) { t.orders = t.orders.filter(o => !(o.kind === 'deliver' && o.done >= o.count)); this._townsChanged(); }
      this._orderVolunteers(t);
    }
    if (this.tick % secondsToTicks(5) === 0 && this._craftTidy) this._craftTidy();                                   // finished workshop jobs struck off (workshopSystem.js)
    if (hour >= MEALS.hour && hour < MEALS.hour + 6 && this.mealDay !== S.day) { this.mealDay = S.day; this._townMeals(); }
    if (hour >= REPORT.hour && hour < REPORT.hour + 6 && this.reportDay !== S.day) { const first = this.reportDay === undefined; this.reportDay = S.day; if (!first) this._morningReport(S.day); else this.townLogs = {}; }
  },
  /** Idle ponies of a town step in as Helpers while one of its orders is not met, and go back to their day once every order is. */
  _orderVolunteers(town) {
    const open = (town.orders || []).filter(o => this._orderOpen(town, o)).length;
    const residents = Object.values(this.animals.animals).filter(a => a.owner && a.town && a.town.id === town.id && !a.captor && !a.stall && !a.main);
    const helping = residents.filter(a => a.work && a.work.volunteer);
    const onDuty = a => !this._lifeBlock || (this._lifeBlock(a) === 'work' && (!Number.isFinite(a.born) || Life.canWork(Life.stageOf(a, this.tick).id)));   // (only in work hours, only grown ponies: townLife.js)
    for (const a of helping) if (!onDuty(a)) { this._workRelease(a); delete a.work; this._petsMemo = null; }
    if (!open || this._workNight()) { for (const a of helping) { this._workRelease(a); delete a.work; this._petsMemo = null; } return; }
    const want = open * ORDERS.volunteers - helping.length;
    const idle = residents.filter(a => !a.work && !a.follow && !a.party && !a.trade && onDuty(a));
    for (const a of idle.slice(0, Math.max(0, want))) {
      a.work = { job: 'helper', x: a.x, y: a.y, st: 'Helping with an order', bag: {}, tgt: null, phase: 'seek', t: 0, volunteer: true };
      a.stay = false; a.roam = false; this._petsMemo = null;
      this._ponySay(a, 'job');
    }
  },
  /** Midday: every pony living in a town eats one food from its stockpiles (anything you eat, not seeds). */
  _townMeals() {
    const towns = this._ensureTowns();
    for (const t of Object.values(towns)) {
      const residents = Object.values(this.animals.animals).filter(a => a.owner && a.town && a.town.id === t.id);
      if (!residents.length) continue;
      const keys = Stockpiles.keysNear(this.map, t.x, t.y, t.r).filter(k => Stockpiles.resourceAt(this.map, k) === 'produce');
      let ate = 0, missed = 0, treats = 0;
      const isTreat = i => typeof Workshops !== 'undefined' && Workshops.treat(i);
      for (const a of residents) {
        let fed = false;
        let food = null, pile = null;                                                     // (a baked treat first, from any pile, then any food)
        for (const pass of [true, false]) { for (const k of keys) { const items = this.map.stockpiles[k].items; const f = Object.keys(items).find(i => items[i] > 0 && ItemDefs[i] && ItemDefs[i].food && (!pass || isTreat(i))); if (f) { food = f; pile = items; break; } } if (food) break; }
        if (food) { if (!--pile[food]) delete pile[food]; fed = true; if (isTreat(food)) treats++; }
        a.town.fed = fed; if (fed) ate++; else missed++;
      }
      this.stockRev++;
      const meals = this.townMeals || (this.townMeals = {}); meals[t.id] = { ate, missed, treats };
      const log = this._townLog(t.id); log.ate += ate; log.missed += missed;
      if (missed) this._raidTell(t, `${missed} ${missed === 1 ? 'pony' : 'ponies'} in ${t.name} went without lunch: the Granary is empty. Hungry ponies are unhappy and work slowly`);
    }
    this._townsChanged();
  },
  /** The morning: each town's yesterday, to every player and into the Town window. */
  _morningReport(day) {
    const towns = this._ensureTowns(), out = [], logs = this.townLogs || {};
    for (const t of Object.values(towns)) {
      const l = logs[t.id], info = (this.map.townInfo || {})[t.id];
      if (!l && !(info && info.residents)) continue;
      const L = l || { made: {}, ate: 0, missed: 0, arrived: [], notes: [] };
      const low = Object.values(TownGoods).filter(g => (t.orders || []).some(o => o.kind === 'keep' && o.goods === g.id && o.on && this._townStock(t, g.id) < o.count)).map(g => g.name);
      out.push({ town: t.id, name: t.name, made: L.made, ate: L.ate, missed: L.missed, arrived: L.arrived.slice(0, 6), notes: L.notes.slice(0, 6), low, happy: info ? info.happy : 0 });
    }
    this.townLogs = {};
    this.townReports = {}; for (const r of out) this.townReports[r.town] = r;
    this._townsChanged();
    if (out.length) for (const h of this.humanIds()) this.pendingEvents.push({ type: 'morningReport', to: h, day, towns: out });
  },
  /** For the town summary: its orders with how far along each is, today's meals, yesterday's report and its work speed. */
  _orderSummary(t, happy) {
    const orders = (t.orders || []).map(o => ({ id: o.id, kind: o.kind, goods: o.goods, count: o.count, on: o.on, have: o.kind === 'deliver' ? o.done : this._townStock(t, o.goods), open: this._orderOpen(t, o) }));
    return { orders, meals: (this.townMeals || {})[t.id] || null, report: (this.townReports || {})[t.id] || null, speed: +Mood.speed(happy).toFixed(2) };
  }
});
