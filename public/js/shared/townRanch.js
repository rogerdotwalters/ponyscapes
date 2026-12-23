'use strict';
/* SHARED (server) - LIVESTOCK AND RANCHING (docs/AUTONOMOUS_TOWNS_ROADMAP.md, M7).
 *  - A PASTURE is a fenced-in area (closed off by fences, walls, shut gates, water or buildings: the same rule as penSystem.js) in a town, with
 *    livestock in it. LIVESTOCK is your hens, sheep and goats (RANCH.kinds) standing loose in a pasture: not following you, not on a lead. Tame
 *    them (or carry hens) and shut them in, or buy them for the town from the Town window (paid from the treasury).
 *    Each animal takes RANCH.kinds[k].space tiles: a pasture holds as many as its area allows. Livestock of a town is `a.ranch = { town,
 *    home: [tx, ty] (a tile of its pasture), fed (the day it was last fed), made, carry, grown, ready: { item: n } }`, saved with it.
 *  - FOOD: an animal is fed for the day by a Rancher, from the town's stockpiles (RANCH.feed: hay first, then grain and vegetables), or
 *    it grazes for itself in a roomy pasture (RANCH.graze tiles of grass for each tile it needs).
 *  - PRODUCE: every morning each grown animal that was fed yesterday makes its produce (a hen an egg, a sheep wool every other day, a goat
 *    milk). It waits on the animal (at most RANCH.maxReady) until a Rancher collects it into the stockpiles. In winter only animals with
 *    shelter (a Barn or a stable beside the pasture) make anything.
 *  - YOUNG: two grown, fed animals of a kind (a male and a female) in a pasture with room breed: after RANCH.kinds[k].gestation days a
 *    young one is born. It is small and makes nothing until it has grown (RANCH.kinds[k].grow days).
 *  - SURPLUS: a pasture fuller than it can hold sells its extra animals to the market (into the treasury, the ledger's `livestock`;
 *    animals the town buys are its `animals`).
 *  - The RANCHER job (workSystem.js) feeds the animals, collects eggs, wool and milk, and herds strays back into their pasture. */
const RANCH = Object.freeze({
  kinds: Object.freeze({
    chicken: Object.freeze({ name: 'Hen', young: 'Chick', item: 'egg', n: [1, 1], every: 1, space: 2, gestation: 3, grow: 4, price: 25, buy: 40 }),
    sheep: Object.freeze({ name: 'Sheep', young: 'Lamb', item: 'wool', n: [1, 3], every: 2, space: 5, gestation: 5, grow: 6, price: 60, buy: 90 }),
    goat: Object.freeze({ name: 'Goat', young: 'Kid', item: 'milk', n: [1, 1], every: 1, space: 5, gestation: 5, grow: 6, price: 60, buy: 90 })
  }),
  feed: Object.freeze(['hay', 'wheat', 'corn', 'carrot', 'turnip', 'potato', 'pumpkin', 'apple', 'green_apple', 'crab_apple']),
  graze: 3, maxReady: 4, herdHour: 18, penLimit: 200, shelterReach: 3, dayHour: 6, reserve: 50
});

const Ranch = {
  isLivestock: a => !!a && !!RANCH.kinds[a.type],
  kind: a => RANCH.kinds[a.type] || null,
  /** Male or female (the same every time, from its id). */
  sex: a => (typeof Life !== 'undefined' ? Life.seed(a.id + ':sex') : a.id.length) % 2 ? 'f' : 'm',
  young: (a, day) => !!(a.ranch && a.ranch.grown > day),
  /** The tiles of the closed-in area round (x, y): { enclosed, tiles: [[tx, ty]], id } (id: its smallest tile key), or { enclosed: false }. */
  region(map, x, y, limit = RANCH.penLimit) {
    const sx = Math.floor(x), sy = Math.floor(y), seen = new Set([tileKey(sx, sy)]), qx = [sx], qy = [sy];
    for (let head = 0; head < qx.length; head++) {
      if (qx.length > limit) return { enclosed: false };
      const tx = qx[head], ty = qy[head];
      for (let k = 0; k < 4; k++) {
        const dx = PEN_DX[k], dy = PEN_DY[k], nx = tx + dx, ny = ty + dy, key = tileKey(nx, ny), built = map.built[key];
        if (seen.has(key) || edgeBlocked(map, tx, ty, dx, dy) || map.isSolid(nx, ny) || (built && built.c)) continue;
        seen.add(key); qx.push(nx); qy.push(ny);
      }
    }
    const tiles = qx.map((x0, i) => [x0, qy[i]]);
    return { enclosed: true, tiles, id: Math.min(...tiles.map(([a, b]) => tileKey(a, b))) };
  },
  /** A saved `a.ranch`, cleaned (or undefined). */
  sanitize(q) {
    if (!q || typeof q !== 'object' || typeof q.town !== 'string' || !/^[a-z0-9_]{1,24}$/.test(q.town)) return undefined;
    const I = v => (Number.isFinite(v) ? Math.round(Math.max(-1e7, Math.min(1e7, v))) : undefined), out = { town: q.town };
    if (Array.isArray(q.home) && q.home.length === 2 && q.home.every(Number.isFinite)) out.home = q.home.map(v => Math.round(v));
    for (const k of ['fed', 'made', 'carry', 'grown']) if (I(q[k]) !== undefined) out[k] = I(q[k]);
    if (q.ready && typeof q.ready === 'object') { const r = {}; for (const [i, n] of Object.entries(q.ready).slice(0, 4)) if (Object.values(RANCH.kinds).some(k => k.item === i) && n > 0) r[i] = Math.min(RANCH.maxReady, Math.round(n)); if (Object.keys(r).length) out.ready = r; }
    return out;
  }
};

if (typeof GameServer !== 'undefined') Object.assign(GameServer.prototype, {
  _ranchDay() { return Math.floor(GameSettings.totalHours(this.tick) / 24); },
  /** The livestock that could belong to a town: yours, loose, on the overworld, in its radius. */
  _ranchLoose(t) {
    return Object.values(this.animals.animals).filter(a => Ranch.isLivestock(a) && a.owner && !a.stall && !a.keeper && !a.grid && !a.leashed && !a.captor && !a.follow && !a.main && !a.rider
      && Math.hypot(a.x - t.x, a.y - t.y) <= t.r);
  },
  /** A town's pastures and strays (worked out at most once a game hour): { pens: [{ id, area, tiles, animals, units, shelter }], strays }. */
  _ranchPens(t, fresh) {
    const hour = Math.floor(GameSettings.totalHours(this.tick)), cache = this._ranchCache || (this._ranchCache = {}), c = cache[t.id];
    if (!fresh && c && c.hour === hour) return c;
    const pens = {}, byTile = new Map(), strays = [];
    for (const a of this._ranchLoose(t)) {
      const k = tileKey(Math.floor(a.x), Math.floor(a.y));
      let reg = byTile.get(k);
      if (reg === undefined) { reg = Ranch.region(this.map, a.x, a.y); if (reg.enclosed) for (const [x, y] of reg.tiles) byTile.set(tileKey(x, y), reg); else byTile.set(k, reg); }
      if (!reg.enclosed) { if (a.ranch && a.ranch.town === t.id) strays.push(a); continue; }
      const pen = pens[reg.id] || (pens[reg.id] = { id: reg.id, area: reg.tiles.length, tiles: reg.tiles, animals: [], units: 0 });
      pen.animals.push(a); pen.units += Ranch.kind(a).space;
      const r = a.ranch || (a.ranch = {});
      if (r.town !== t.id) { r.town = t.id; r.fed = undefined; }
      r.home = [Math.floor(a.x), Math.floor(a.y)];
    }
    // strays of this town elsewhere in the world (wandered off past the town's edge)
    for (const a of Object.values(this.animals.animals)) if (Ranch.isLivestock(a) && a.ranch && a.ranch.town === t.id && !a.grid && !a.leashed && !a.follow && Math.hypot(a.x - t.x, a.y - t.y) > t.r) strays.push(a);
    const list = Object.values(pens);
    for (const p of list) p.shelter = this._ranchShelter(p);
    return (cache[t.id] = { hour, pens: list, strays });
  },
  /** A Barn or a stable beside the pasture keeps its animals sheltered (in winter they still make produce). */
  _ranchShelter(pen) {
    const step = Math.max(1, Math.floor(pen.tiles.length / 24));
    for (let i = 0; i < pen.tiles.length; i += step) { const [x, y] = pen.tiles[i]; if (Shelter.stableNear(this.map, x + 0.5, y + 0.5, RANCH.shelterReach)) return true; }
    return false;
  },
  /** Does this pasture have the grass to feed its animals by itself? */
  _ranchGrazes: pen => pen.area >= pen.units * RANCH.graze,

  /** Once a second: each morning (RANCH.dayHour) every town's pastures have their day (produce, young, breeding, surplus); young are sized. */
  _ranchTick() {
    if (this.tick % secondsToTicks(1)) return;
    const hours = GameSettings.totalHours(this.tick), day = Math.floor(hours / 24);
    for (const t of Object.values(this._ensureTowns())) {
      if (hours - day * 24 >= RANCH.dayHour && t.ranchDay !== day) { t.ranchDay = day; this._ranchNewDay(t, day); }
    }
    if (this.tick % secondsToTicks(30) === 0) for (const a of Object.values(this.animals.animals)) {            // (young livestock are drawn small: the foal size)
      if (!Ranch.isLivestock(a) || !a.ranch || !a.ranch.grown) continue;
      const k = Ranch.kind(a), left = (a.ranch.grown - hours / 24) / k.grow;
      a.foal = left > 0 ? Math.max(1, Stable.FOAL_SECONDS * Math.min(1, left)) : 0;
    }
  },

  /** A town's pastures start a new day. */
  _ranchNewDay(t, day) {
    const { pens } = this._ranchPens(t, true), winter = Seasons.at(this.tick).season.id === 'winter';
    let born = 0, sold = 0, made = 0;
    for (const pen of pens) {
      const grazes = this._ranchGrazes(pen);
      for (const a of pen.animals.slice()) {
        const r = a.ranch, k = Ranch.kind(a), fed = grazes || r.fed === day - 1 || r.fed === day;
        if (r.grown && r.grown <= day) { delete r.grown; a.foal = 0; this._townNote && this._townNote(t.id, `A young ${k.name.toLowerCase()} in ${t.name} has grown up`); }
        if (r.carry !== undefined && r.carry <= day) { delete r.carry; if (this._ranchBirth(t, pen, a, day)) born++; }
        if (Ranch.young(a, day) || !fed || (winter && !pen.shelter)) continue;
        if (day - (r.made === undefined ? -99 : r.made) < k.every) continue;
        const n = k.n[0] + Math.floor(this.rng() * (k.n[1] - k.n[0] + 1)), ready = r.ready || (r.ready = {});
        ready[k.item] = Math.min(RANCH.maxReady, (ready[k.item] || 0) + n); r.made = day; made++;
      }
      // breeding: one pair of each kind a day, while the pasture has room
      for (const type of Object.keys(RANCH.kinds)) {
        const k = RANCH.kinds[type], adults = pen.animals.filter(a => a.type === type && !Ranch.young(a, day) && (grazes || a.ranch.fed >= day - 1));
        const mum = adults.find(a => Ranch.sex(a) === 'f' && a.ranch.carry === undefined);
        if (!mum || !adults.some(a => Ranch.sex(a) === 'm')) continue;
        const coming = pen.animals.filter(a => a.ranch.carry !== undefined).reduce((n, a) => n + Ranch.kind(a).space, 0);
        if (pen.units + coming + k.space > pen.area) continue;
        mum.ranch.carry = day + k.gestation;
      }
      sold += this._ranchSurplus(t, pen, day);
    }
    if (born || sold || made) { this._petsMemo = null; this.stockRev++; this._townsChanged(); }
    return { born, sold, made };
  },

  /** A young one is born beside its mother (owned by her owner). */
  _ranchBirth(t, pen, mum, day) {
    const k = Ranch.kind(mum);
    if (pen.units + k.space > pen.area) return false;                                                   // (no room: nothing comes of it)
    const kid = this.animals.release(mum.type, mum.x + 0.3, mum.y + 0.2, mum.owner, undefined, { level: 1 });
    kid.leashed = false; kid.follow = false;
    kid.ranch = { town: t.id, home: mum.ranch.home ? mum.ranch.home.slice() : [Math.floor(mum.x), Math.floor(mum.y)], grown: day + k.grow, fed: mum.ranch.fed };
    kid.foal = Stable.FOAL_SECONDS;
    pen.animals.push(kid); pen.units += k.space;
    if (this._townNote) this._townNote(t.id, `A ${k.young.toLowerCase()} was born in ${t.name}'s pasture`);
    if (mum.owner && this._notice) this._notice(mum.owner, `\u{1F423} A ${k.young.toLowerCase()} was born in ${t.name}'s pasture!`);
    return true;
  },

  /** A pasture holding more than it can sells its extra animals (grown ones of the commonest kind, keeping a pair). Returns how many. */
  _ranchSurplus(t, pen, day) {
    let sold = 0;
    while (pen.units > pen.area) {
      const count = {}; for (const a of pen.animals) count[a.type] = (count[a.type] || 0) + 1;
      const type = Object.keys(count).sort((p, q) => count[q] - count[p])[0];
      const pick = pen.animals.filter(a => a.type === type && a.ranch.carry === undefined).sort((p, q) => (Ranch.young(p, day) - Ranch.young(q, day)) || (Ranch.sex(p) === 'm' ? -1 : 1))[0];
      if (!pick) break;
      const k = Ranch.kind(pick), price = Math.round(k.price * (Ranch.young(pick, day) ? 0.5 : 1));
      this.animals.pickup(pick.id);
      pen.animals.splice(pen.animals.indexOf(pick), 1); pen.units -= k.space;
      if (this._treasuryIn) this._treasuryIn(t, price);
      if (this._ledgerToday) { const row = this._ledgerToday(t); row.livestock = (row.livestock || 0) + price; }
      if (this._townNote) this._townNote(t.id, `The pasture was too full: a ${k.name.toLowerCase()} was sold at the market for ${typeof TownBank !== 'undefined' ? TownBank.money(price) : price + 'c'}`);
      sold++;
    }
    return sold;
  },

  /* ---- the Rancher (workSystem.js asks for its next job here) ---- */
  /** The next thing for a Rancher: herd a stray home, collect produce, feed a hungry animal. A target or a reason in words. */
  _ranchFind(a, S, free) {
    const t = S.town;
    if (!t) return 'A Rancher works in a town';
    const { pens, strays } = this._ranchPens(t), day = this._ranchDay(), night = GameSettings.totalHours(this.tick) % 24 >= RANCH.herdHour;
    if (!pens.length && !strays.length) return 'No pasture: fence in some hens, sheep or goats';
    const piles = Stockpiles.keysNear(this.map, S.x, S.y, S.range), supply = new StockSupply(this.map, piles), feed = RANCH.feed.find(i => supply.count(i) > 0);
    let best = null, bestD = Infinity;
    const consider = (b, op, rank) => { const k = 'r' + b.id; if (!free(k)) return; const d = rank * 100 + Math.hypot(b.x - a.x, b.y - a.y); if (d < bestD) { bestD = d; best = { k, x: b.x, y: b.y, r: 0.7, kind: 'ranch', op, animal: b.id }; } };
    for (const b of strays) if (b.ranch.home) consider(b, 'herd', night ? 0 : 3);
    for (const pen of pens) {
      const grazes = this._ranchGrazes(pen);
      for (const b of pen.animals) {
        const ready = b.ranch.ready && Object.keys(b.ranch.ready).find(i => b.ranch.ready[i] > 0 && this._workPilesFor(S, i).length);
        if (ready) consider(b, 'collect', 1);
        else if (!grazes && feed && b.ranch.fed !== day) consider(b, 'feed', 2);
      }
    }
    if (best) return best;
    return pens.some(p => !this._ranchGrazes(p)) && !feed ? 'No feed in store: hay, grain or vegetables' : 'The animals are fed and the produce is in';
  },
  /** The Rancher's work at an animal: returns true when done. */
  _ranchDo(a, t, offscreen) {
    const b = this.animals.animals[t.animal], w = a.work;
    if (!b || !b.ranch) return true;
    if (t.op === 'collect') {
      const ready = b.ranch.ready || {};
      for (const [i, n] of Object.entries(ready)) if (n > 0) w.bag[i] = (w.bag[i] || 0) + n;
      if (ready.wool && AnimalDefs[b.type].shear) b.shornUntil = this.tick + secondsToTicks(AnimalDefs[b.type].shear.regrowSeconds || 240);   // (a sheep is shorn)
      delete b.ranch.ready;
    } else if (t.op === 'feed') {
      const S = this._workSite(a), supply = new StockSupply(this.map, Stockpiles.keysNear(this.map, S.x, S.y, S.range));
      const item = RANCH.feed.find(i => supply.count(i) > 0);
      if (!item || !supply.take(item, 1)) return true;
      b.ranch.fed = this._ranchDay(); this.stockRev++;
    } else if (t.op === 'herd') {
      const [hx, hy] = b.ranch.home || [];
      if (!Number.isFinite(hx)) return true;
      b.x = hx + 0.5; b.y = hy + 0.5; b.vx = b.vy = 0; b.home = { x: b.x, y: b.y }; b.state = 'idle';
      if (this._ranchCache) delete this._ranchCache[(this._workSite(a).town || {}).id];
    }
    if (!offscreen) this.pendingEvents.push({ type: 'animalReact', to: a.owner, id: b.id, x: b.x, y: b.y, mood: 'pet' });
    if (this._proGain) this._proGain(a, 1);
    return true;
  },

  /** The Town window's Buy button: the town buys a young-ish grown animal for its pasture, from the treasury. */
  _townRanch(id, cmd) {
    const t = cmd && this._ensureTowns()[cmd.town], k = cmd && RANCH.kinds[cmd.kind];
    if (!t || !k || cmd.op !== 'buy') return;
    const { pens } = this._ranchPens(t, true), pen = pens.filter(p => p.units + k.space <= p.area).sort((p, q) => (q.area - q.units) - (p.area - p.units))[0];
    if (!pen) { this._notice(id, `${t.name} has no pasture with room for a ${k.name.toLowerCase()}: fence in a field round some livestock`); return; }
    if (this._treasury(t) < k.buy + RANCH.reserve) { this._notice(id, `${t.name}'s treasury cannot pay ${TownBank.money(k.buy)} for a ${k.name.toLowerCase()}`); return; }
    const [x, y] = pen.tiles[Math.floor(this.rng() * pen.tiles.length)];
    const b = this.animals.release(cmd.kind, x + 0.5, y + 0.5, id, undefined, { level: 1 });
    b.leashed = false; b.follow = false; b.ranch = { town: t.id, home: [x, y], fed: this._ranchDay() };
    t.treasury -= k.buy;
    const row = this._ledgerToday(t); row.animals = (row.animals || 0) + k.buy;
    if (this._ranchCache) delete this._ranchCache[t.id];
    this._notice(id, `${t.name} bought a ${k.name.toLowerCase()} for ${TownBank.money(k.buy)}: it is in the pasture`);
    this._petsMemo = null; this._townsChanged();
  },

  /** For the Town window: pastures, animals of each kind, young, produce waiting, strays. */
  _ranchSummary(t) {
    const { pens, strays } = this._ranchPens(t), day = this._ranchDay(), kinds = {};
    for (const pen of pens) for (const a of pen.animals) {
      const k = kinds[a.type] || (kinds[a.type] = { n: 0, young: 0, carrying: 0, ready: 0, hungry: 0 });
      k.n++; if (Ranch.young(a, day)) k.young++; if (a.ranch.carry !== undefined) k.carrying++;
      k.ready += Object.values(a.ranch.ready || {}).reduce((s, n) => s + n, 0);
      if (!this._ranchGrazes(pen) && a.ranch.fed !== day) k.hungry++;
    }
    return { pens: pens.length, area: pens.reduce((n, p) => n + p.area, 0), units: pens.reduce((n, p) => n + p.units, 0), sheltered: pens.filter(p => p.shelter).length,
      grazing: pens.filter(p => this._ranchGrazes(p)).length, kinds, strays: strays.length, ranchers: this._needsResidents(t).filter(a => a.work && a.work.job === 'ranch').length };
  }
});
