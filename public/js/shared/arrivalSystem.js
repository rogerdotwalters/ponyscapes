'use strict';
/* SHARED - new ponies arrive in the towns by themselves (wild ponies cannot be lassoed any more: CONFIG.sim.ponyLasso).
 *   HEALTH   each town's health is its happiness (beds for everyone, food in the Granary, homes: townSystem.js), averaged with the whole kingdom's
 *            (every town that has ponies). A sad kingdom brings nobody; a thriving one brings ponies often, and rarer kinds.
 *   ROLL     once an hour by day (CONFIG.sim.arrivals.from..to) every town rolls: perDay[band] / the hours of the day. A town takes a newcomer only with a
 *            free bed (or while it is tiny: fewer than `campers` residents), so building homes is how a town grows.
 *   KINDS    a healthier town draws finer kinds, and a bigger one (its tier caps the health counted for this: Arrivals.tierCap).
 *   ARRIVAL  the pony walks in from the edge of town, moves into a free bed and is yours (the player with most ponies in that town; else the host).
 * The Town window shows each town's health and how often ponies come (townInfo[id].arrive). */
const Arrivals = {
  cfg: () => CONFIG.sim.arrivals,
  /** The health band 0..n of a health 0-100. */
  band(health) { let b = 0; Arrivals.cfg().bands.forEach((h, i) => { if (health >= h) b = i + 1; }); return b; },
  /** How many ponies a day a town of this health can expect. */
  perDay(health) { const p = Arrivals.cfg().perDay; return p[Math.min(p.length - 1, Arrivals.band(health))] || 0; },
  /** The kinds a town of this health can draw. */
  kinds(health) { return Arrivals.cfg().kinds.filter(([h, k]) => health >= h && AnimalDefs[k]).map(([, k]) => k); },
  /** The best health a town of this tier counts for the kinds it draws: a Camp brings plain and earth ponies, a Hamlet Pegasi too, a Village Unicorns ... */
  tierCap: tier => 60 + 10 * (tier | 0),
  /** 'Thriving', 'Happy', ... for the Town window. */
  word(health) { return ['Struggling', 'Getting by', 'Happy', 'Thriving', 'Flourishing'][Arrivals.band(health)]; }
};

Object.assign(GameServer.prototype, {
  /** The kingdom's health: the mean happiness of the towns that have ponies (every town while none has). */
  _kingdomHealth(info = this.map.townInfo || {}) {
    const all = Object.values(info), lived = all.filter(t => t.residents > 0), list = lived.length ? lived : all;
    return list.length ? Math.round(list.reduce((n, t) => n + (t.happy || 0), 0) / list.length) : 0;
  },
  /** One town's health (0-100) and whether it has room for a newcomer. */
  _arrivalOdds(t, kingdom = this._kingdomHealth()) {
    const C = Arrivals.cfg(), health = Math.round(((t.happy || 0) + kingdom) / 2);
    const room = t.beds > t.bedded || t.residents < C.campers;
    return { health, word: Arrivals.word(health), perDay: room ? Arrivals.perDay(health) : 0, room };
  },
  /** Who a newcomer to this town belongs to: the player with most ponies living there, else the host (null with nobody playing). */
  _arrivalOwner(townId) {
    const humans = this.humanIds().filter(h => this.players[h]), count = {};
    if (!humans.length) return null;
    for (const a of Object.values(this.animals.animals)) if (a.town && a.town.id === townId && humans.includes(a.owner)) count[a.owner] = (count[a.owner] || 0) + 1;
    const best = Object.keys(count).sort((x, y) => count[y] - count[x])[0];
    return best || (humans.includes(this.hostId) ? this.hostId : humans[0]);
  },

  /** Once a second: on the hour, by day, every town may get a newcomer. */
  _arrivalTick() {
    if (CONFIG.sim.ponyLasso || this.tick % secondsToTicks(1)) return;
    const C = Arrivals.cfg(), hour = DayCycle.hourAt(this.tick), slot = Seasons.at(this.tick).day * 24 + Math.floor(hour);
    if (this.arrivalSlot === undefined) { this.arrivalSlot = slot; return; }        // (not on the first second: a loaded game does not roll at once)
    if (slot === this.arrivalSlot) return;
    this.arrivalSlot = slot;
    if (hour < C.from || hour >= C.to) return;
    const info = this.map.townInfo || {}, kingdom = this._kingdomHealth(info);
    for (const t of Object.values(info)) {
      const odds = this._arrivalOdds(t, kingdom);
      if (odds.perDay > 0 && this.rng() < odds.perDay / (C.to - C.from)) this._arrive(t.id, odds.health);
    }
  },

  /** A new pony walks into a town (also how a test or the dev tools bring one). Returns it, or null. */
  _arrive(townId, health) {
    const town = this._ensureTowns()[townId], owner = this._arrivalOwner(townId);
    if (!town || !owner) return null;
    const ti = (this.map.townInfo || {})[townId];
    if (health === undefined) health = ti ? this._arrivalOdds(ti).health : 60;
    health = Math.min(health, Arrivals.tierCap(ti ? ti.tier : 0));                    // (finer kinds only come to bigger towns)
    const C = Arrivals.cfg(), kinds = Arrivals.kinds(health);
    let kind = kinds[Math.floor(this.rng() * kinds.length)] || 'pony_plain', rarity;
    if (health >= C.rare.from && this.rng() < C.rare.chance) { const r = C.rare.kinds.filter(k => AnimalDefs[k]); if (r.length) kind = r[Math.floor(this.rng() * r.length)]; }
    else if (health >= 85 && this.rng() < 0.25) rarity = 'rare';                        // (a flourishing kingdom draws finer ponies)
    const at = this._arrivalSpot(town);
    const a = this.animals.release(kind, at.x, at.y, owner, undefined, { level: 1, rarity });
    a.arrived = this.tick; a.follow = false; a.stay = false;
    a.xp = PonyXp.xpFor(a.level);
    this._remember(owner, a);
    const coin = PonyCoins.itemOf((PonyVariants[(a.look && a.look[4]) | 0] || PonyVariants[0]).id) || PonyCoins.itemOf('meadow'), inv = this.inventories[owner];   // a newcomer brings the collector coin of its variety
    if (coin && inv) { if (inv.add(coin, 1) > 0) this._dropOnGround(coin, 1, a.x, a.y, ''); this.inventoryRev[owner]++; }
    this._townJoin(owner, { animal: a.id, town: town.id, house: '', quiet: true });
    const name = Stable.nameOf(a), bed = a.town && a.town.house;
    this._notice(owner, `\u{1F434} A new pony came to ${town.name}: ${name} the ${AnimalDefs[kind].name}` + (bed ? ` moved into a free bed` : ' (no bed: it camps; build a Pony Cottage)'));
    this.pendingEvents.push({ type: 'arrived', to: owner, id: a.id, town: town.id, x: a.x, y: a.y, animal: kind });
    this._ponySay(a, 'arrive', true);
    if (this._townLog) this._townLog(town.id).arrived.push(name);
    if (typeof MARKS !== 'undefined' && Math.random() < MARKS.blank && !AnimalDefs[a.type].mystical) a.mk = 'blank';      // a blank flank: it finds its talent by working (ponyFlavour.js)                       // (the morning report: townOrders.js)
    return a;
  },
  /** Where a newcomer appears: a walkable tile on the edge of town (the centre if none). */
  _arrivalSpot(town) {
    for (let i = 0; i < 24; i++) {
      const ang = this.rng() * Math.PI * 2, d = town.r * (0.75 + this.rng() * 0.2), x = town.x + Math.cos(ang) * d, y = town.y + Math.sin(ang) * d;
      const tx = Math.floor(x), ty = Math.floor(y);
      if (!isWaterTile(this.map.tile(tx, ty)) && !this.map.isSolid(tx, ty)) return { x: tx + 0.5, y: ty + 0.5 };
    }
    return { x: town.x, y: town.y };
  }
});
