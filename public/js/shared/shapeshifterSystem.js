'use strict';
/* SERVER-SIDE - the weekly SHAPESHIFTER ATTACK on a town (built on the raids of raidSystem.js: the same defending ponies, bounty and end of raid).
 *
 *   PLANNED    every week (SHIFT.week days) one day and one town are picked: a town where ponies live (else Meadowbrook). The pick comes from the world's
 *              seed and the week, so it needs no saving.
 *   WARNED     on that day at SHIFT.warn o'clock every player is told where and when, and an arrow points to the town (the town summary's `shift`,
 *              shown as a quest waypoint: shared/waypoints.js). A reminder comes an hour before.
 *   ATTACK     at SHIFT.at o'clock. With a player within RAID.liveRange of the town, a band of Shapeshifters (data/creatures/shapeshifter.js) walks in
 *              from the edge of town disguised as stranger ponies. Each makes for one of the town's stockpiles, steals up to SHIFT.steal of what is
 *              there and walks off with it. A player who comes within SHIFT.unmask tiles, a guard pony within SHIFT.guardSees, or any blow unmasks one:
 *              it shows its true shape and fights (behaviour: shifter). Your ponies fight unmasked ones (raidSystem.js _raidDefend). A fallen one
 *              drops what it stole. When none is left, a notice says how it went; everyone near the town gets SHIFT.bounty coins a shapeshifter.
 *              They leave at dawn with whatever they hold.
 *   OUT OF SIGHT  nobody near: guards count double, other town ponies half; if they outnumber the band it is driven off, else it steals from the stockpiles. */
const SHIFT = Object.freeze({ week: 7, warn: 8, remind: 17, at: 18, dawn: 5, base: 3, perTier: 2, max: 10, steal: 4, unmask: 2.6, guardSees: 4, bounty: 6 });

Object.assign(GameServer.prototype, {
  _shiftState() { return this.shift || (this.shift = { done: {} }); },
  /** This week's attack: { week, day, town } (day = the day of the game, as Seasons.at(tick).day). */
  _shiftPlan(day) {
    const week = Math.floor(day / SHIFT.week), h = Birthdays._hash((this.map.seed | 0) + ':shift:' + week);
    const towns = this._ensureTowns(), lived = new Set(Object.values(this.animals.animals).filter(a => a.owner && a.town).map(a => a.town.id));
    const list = Object.keys(towns).filter(id => lived.has(id)).sort();
    const town = list.length ? list[h % list.length] : 'meadows';
    return { week, day: week * SHIFT.week + 1 + (h >>> 8) % (SHIFT.week - 1), town: towns[town] ? town : Object.keys(towns)[0] };   // (never the first day of a week: there is always a day's notice)
  },

  /** Once a second: the warning, the reminder, the attack, and the dawn. */
  _shiftTick() {
    if (this.tick % secondsToTicks(1)) return;
    const S = this._shiftState(), now = Seasons.at(this.tick).day, hour = DayCycle.hourAt(this.tick);
    if (this.animals.hostilesOff || this.raidsOff) { if (S.warned) { S.warned = null; this._townsChanged(); } return; }
    const plan = this._shiftPlan(now), key = plan.week + ':' + plan.town, town = this.map.towns[plan.town];
    if (!town) return;
    if (now === plan.day && hour >= SHIFT.warn && hour < SHIFT.at && !S.done[key + ':warn']) {
      S.done[key + ':warn'] = true; S.warned = { town: town.id, day: now, phase: 'warn' }; this._townsChanged();
      for (const id of this.humanIds()) this._notice(id, `\u26A0 Shapeshifters will attack ${town.name} tonight at ${SHIFT.at}:00! They look like stranger ponies: follow the arrow and unmask them`);
      this.pendingEvents.push({ type: 'shiftWarn', town: town.id, name: town.name, x: town.x, y: town.y, at: SHIFT.at });
    }
    if (now === plan.day && hour >= SHIFT.remind && hour < SHIFT.at && !S.done[key + ':remind']) {
      S.done[key + ':remind'] = true;
      for (const id of this.humanIds()) this._notice(id, `\u26A0 The shapeshifters reach ${town.name} within the hour!`);
    }
    if (now === plan.day && hour >= SHIFT.at && !S.done[key + ':attack']) {
      S.done[key + ':attack'] = true;
      const live = Object.values(this._raidState().live).some(r => r.town === town.id && r.kind === 'shift');
      if (!live) this._shiftStart(town);
    }
    const raids = Object.values(this._raidState().live).filter(r => r.kind === 'shift');
    if (S.warned && !raids.length && (now !== S.warned.day || hour >= SHIFT.at)) { S.warned = null; this._townsChanged(); }      // (over: the arrow goes)
    if (hour >= SHIFT.dawn && hour < SHIFT.warn) for (const r of raids) for (const id of r.bats) { const b = this.animals.animals[id]; if (b && b.raid) b.raid.phase = 'out'; }
  },

  /** A shapeshifter attack on `town` begins now (also the Debug / test entry point). Returns the raid. */
  _shiftStart(town) {
    const R = this._raidState(), info = (this.map.townInfo || {})[town.id], tier = info ? info.tier : 0;
    const n = Math.min(SHIFT.max, SHIFT.base + tier * SHIFT.perTier + Math.floor(this.rng() * 2));
    const watchers = this.humanIds().filter(id => { const p = this.players[id]; return p && !gridOf(p) && Math.hypot(p.x - town.x, p.y - town.y) < RAID.liveRange; });
    const raid = { id: 'r' + R.next++, kind: 'shift', town: town.id, name: town.name, n, bats: [], stolen: 0, slain: 0, helpers: {}, live: watchers.length > 0, start: this.tick };
    this._shiftState().warned = { town: town.id, day: Seasons.at(this.tick).day, phase: 'live' }; this._townsChanged();
    if (!raid.live) { this._shiftOffscreen(raid, town); return raid; }
    const a0 = this.rng() * Math.PI * 2;
    for (let i = 0; i < n; i++) {
      const ang = a0 + (i - n / 2) * 0.18, d = Math.min(town.r * 0.85, RAID.spawnDist);
      let x = town.x + Math.cos(ang) * d, y = town.y + Math.sin(ang) * d;
      const seer = this.players[watchers[0]];
      if (Math.hypot(x - seer.x, y - seer.y) > ANIMAL_ACTIVE_RADIUS - 8) { x = seer.x + Math.cos(ang) * RAID.near; y = seer.y + Math.sin(ang) * RAID.near; }
      this.map.ensureAround(x, y, 2);
      const b = this.animals.animals[this.animals.spawn('shapeshifter', x, y, undefined, { level: 4 + tier * 2 })];
      b.look = PonyLook.fromGene(Math.floor(this.rng() * 2147483647), PonyLook.variantOf(this.map.biome(Math.floor(x), Math.floor(y))), 'common');   // its disguise: a stranger pony
      b.raid = { id: raid.id, town: town.id, home: { x, y }, phase: 'in', loot: {}, tgt: null };
      raid.bats.push(b.id);
    }
    R.live[raid.id] = raid;
    for (const id of this.humanIds()) this._notice(id, `\u26A0 Shapeshifters are in ${town.name}, disguised as ponies! Walk up to the strangers to unmask them`);
    this.pendingEvents.push({ type: 'raid', kind: 'shift', town: town.id, name: town.name, x: town.x, y: town.y, n });
    return raid;
  },

  /** The town's stockpiles with something in them. */
  _shiftPiles(town) {
    return Stockpiles.keysNear(this.map, town.x, town.y, town.r).filter(k => { const items = (this.map.stockpiles[k] || {}).items || {}; return Object.values(items).some(c => c > 0); });
  },

  /** A live attack, every second (raidSystem.js _raidUpdate hands it here): targets, the ones that got away, and the end. */
  _shiftUpdate(raid) {
    const animals = this.animals.animals, town = this.map.towns[raid.town];
    let piles = null;
    for (const id of raid.bats) {
      const b = animals[id];
      if (!b || !b.raid) continue;
      const r = b.raid;
      const seen = this.humanIds().some(h => { const p = this.players[h]; return p && !gridOf(p) && Math.hypot(p.x - b.x, p.y - b.y) < ANIMAL_ACTIVE_RADIUS; });
      r.unseen = seen ? 0 : (r.unseen || 0) + RAID.every;
      if (r.gone || r.unseen >= RAID.lost * 3) { delete animals[id]; continue; }                // away with what it took (or off where nobody is)
      if (r.phase !== 'in' || r.tgt || !town) continue;
      piles = piles || this._shiftPiles(town);
      if (!piles.length) { r.phase = 'out'; continue; }
      const k = piles[Math.floor(this.rng() * piles.length)];
      r.tgt = { kind: 'pile', key: k, x: keyTileX(k) + 0.5, y: keyTileY(k) + 0.5 };
    }
    raid.bats = raid.bats.filter(id => animals[id]);
    if (raid.bats.length) return;
    delete this._raidState().live[raid.id];
    const ponies = Object.keys(raid.helpers).map(id => animals[id]).filter(Boolean);
    for (const a of ponies) this._ponyXp(a, 25 + 5 * raid.helpers[a.id]);
    const lost = raid.stolen ? `${raid.stolen} thing${raid.stolen === 1 ? ' was' : 's were'} stolen from the stockpiles` : 'nothing was stolen';
    const helped = ponies.length ? ` ${ponies.length} ${ponies.length === 1 ? 'pony' : 'ponies'} fought them and grew stronger.` : '';
    const coins = raid.slain * SHIFT.bounty;
    for (const id of this.humanIds()) {
      const p = this.players[id], here = town && p && !gridOf(p) && Math.hypot(p.x - town.x, p.y - town.y) < RAID.liveRange;
      if (here && coins && this.inventories[id]) { this.inventories[id].add('gold_coin', coins); this.inventoryRev[id]++; }
      if (id === this.humanIds()[0] && this._townNote) this._townNote(raid.town, `Shapeshifters attacked: ${raid.slain} of ${raid.n} unmasked and beaten, ${lost}`);
      this._notice(id, `The shapeshifters are gone from ${raid.name}: ${raid.slain} of ${raid.n} unmasked and beaten, ${lost}.${helped}` + (here && coins ? ` The town thanks you with ${coins} coins.` : ''));
    }
    this._shiftState().warned = null; this._townsChanged();
    this.pendingEvents.push({ type: 'raidOver', kind: 'shift', town: raid.town, name: raid.name, slain: raid.slain, stolen: raid.stolen });
  },

  /** Nobody near: settle it at once. */
  _shiftOffscreen(raid, town) {
    let guards = 0, others = 0;
    for (const a of Object.values(this.animals.animals)) if (a.owner && a.town && a.town.id === town.id) { if (a.work && a.work.job === 'guard') guards++; else others++; }
    const defence = guards * 2 + others * 0.5;
    this._shiftState().warned = null; this._townsChanged();
    if (defence >= raid.n) { raid.slain = raid.n; this._raidTell(town, `${town.name}'s ponies saw through ${raid.n} shapeshifters and drove them off`); return; }
    let want = Math.round((raid.n - defence) * SHIFT.steal);
    for (const k of this._shiftPiles(town)) {
      const items = this.map.stockpiles[k].items;
      for (const i of Object.keys(items)) { if (want <= 0) break; const t = Math.min(items[i], want); items[i] -= t; if (!items[i]) delete items[i]; want -= t; raid.stolen += t; }
    }
    if (raid.stolen) this.stockRev++;
    this._raidTell(town, raid.stolen ? `Shapeshifters crept into ${town.name} while you were away and stole ${raid.stolen} things from its stockpiles. Guard ponies (the Guard job) see through them` : `Shapeshifters crept into ${town.name} while you were away but found nothing to steal`);
  },

  /** A shapeshifter reached its stockpile: it takes up to SHIFT.steal of what is there and walks off. */
  _shiftSteal(b) {
    const r = b.raid, t = r && r.tgt, raid = r && this._raidState().live[r.id];
    if (!t) return;
    const items = ((this.map.stockpiles[t.key] || {}).items) || {};
    let got = 0;
    for (const i of Object.keys(items)) { if (got >= SHIFT.steal) break; const n = Math.min(items[i], SHIFT.steal - got); items[i] -= n; if (!items[i]) delete items[i]; r.loot[i] = (r.loot[i] || 0) + n; got += n; }
    if (got) { this.stockRev++; this.pendingEvents.push({ type: 'hit', x: t.x, y: t.y }); }
    if (raid) raid.stolen += got;
    r.tgt = null;
    if (got || !raid) r.phase = 'out';
  },

  /** Is a disguised shapeshifter found out? A player close by, or a guard pony a little farther. */
  _shiftSeen(b, humans) {
    for (const h of humans) if (h.hp > 0 && Math.hypot(h.x - b.x, h.y - b.y) < SHIFT.unmask) return true;
    for (const a of this._shiftGuards()) if (!a.inside && Math.hypot(a.x - b.x, a.y - b.y) < SHIFT.guardSees) return true;
    return false;
  },
  /** The guard ponies. Found once per animal update (every disguised shifter asks, every tick; nobody's job changes while the animals move),
   *  fresh when asked from anywhere else. */
  _shiftGuards() {
    const inUpdate = !!this.animals.active;
    if (inUpdate && this._guardsAt === this.tick && this._guards) return this._guards;
    const list = [];
    for (const a of Object.values(this.animals.animals)) if (a.owner && a.work && a.work.job === 'guard') list.push(a);
    if (inUpdate) { this._guardsAt = this.tick; this._guards = list; }
    return list;
  },
  /** Unmask one: its true shape shows, and it fights. */
  _shiftReveal(b) {
    if (!b.look) return;
    b.look = null; b.hurt = true;
    this.pendingEvents.push({ type: 'shiftReveal', id: b.id, x: b.x, y: b.y });
    const guard = Object.values(this.animals.animals).find(a => a.owner && a.work && a.work.job === 'guard' && Math.hypot(a.x - b.x, a.y - b.y) < SHIFT.guardSees + 1);
    if (guard && this._ponySay) this._ponySay(guard, 'That pony is a shapeshifter!', true);
  },

  /** For the town summary: the attack this town is warned of, or is under. */
  _shiftSummary(townId) {
    const w = this._shiftState().warned;
    return w && w.town === townId ? { phase: w.phase, at: SHIFT.at } : null;
  }
});
