'use strict';
/* SERVER-SIDE - random events in the towns. The first one is the BAT RAID:
 *
 *   ROLLED     once a night for every town that has food in its Granary or ripe apples on its trees (TownEvents.bat_raid.chance), at a random moment in
 *              the first hours of the dark.
 *   LIVE       if a player is within RAID.liveRange tiles of the town, a swarm of Vampire Fruit Bats (data/creatures/bat.js: fruit_bat) flies in from
 *              the dark. Each one makes for the town's Granary (else a ripe apple tree), steals a few apples and flies off with them. They bite whoever
 *              stands in their way, run from torches and campfires, and drop what they carried when they fall. The raid ends when no bat is left: a
 *              notice says how many were driven off and how many apples were lost. Ponies that helped get experience.
 *   DEFENDING  your ponies fight back (AnimalSystem._thinkPet -> _raidDefend): any free pony of yours charges a raiding bat within RAID.defendRange
 *              tiles of it, and a pony with the GUARD job (workSystem.js) keeps watch at its post all night and charges any bat within RAID.guardRange.
 *              A pony bitten below RAID.retreat of its health backs off. Ponies are never killed by bats.
 *   OUT OF SIGHT  nobody near the town: it is settled at once. Guards count double, other ponies living there half; if they outnumber the bats the
 *              raid is driven off, else the bats get away with some of the Granary's apples.
 *
 * `this.raids` is not saved: a raid in flight when the world closes is simply over. */
const RAID = Object.freeze({
  every: 1, delay: 3 * 3600 / 72,                                // seconds between updates; the raid comes within ~3 game hours of dusk (game seconds)
  liveRange: 45, spawnDist: 26, near: 18, lost: 10,                 // ... spawned `near` a watcher when the town's edge is too far; a bat nobody is near for `lost` s is gone
  batsBase: 3, batsMax: 10, steal: 3,
  defendRange: 6, guardRange: 12, retreat: 0.3, hit: [2, 0.6],    // pony damage: base + per level
  bounty: 3                                                      // coins for each bat driven down, to every player near the town at the end
});
const TownEvents = Object.freeze({
  bat_raid: Object.freeze({ id: 'bat_raid', name: 'Bat Raid', icon: '\u{1F987}', chance: 0.25 })
});

Object.assign(GameServer.prototype, {
  _raidState() { return this.raids || (this.raids = { rolled: {}, pending: {}, live: {}, next: 1 }); },
  _raidNight() { return Math.floor((GameSettings.totalHours(this.tick) - 12) / 24); },
  /** Food a raid could go for: { piles: [keys with food], trees: [{ tx, ty }] }. */
  _raidFood(town) {
    const map = this.map, piles = [], trees = [];
    for (const k of Stockpiles.keysNear(map, town.x, town.y, town.r)) {
      if (Stockpiles.resourceAt(map, k) !== 'produce') continue;
      const items = (map.stockpiles[k] || {}).items || {};
      if (Object.keys(items).some(i => items[i] > 0 && ItemDB.isApple(i))) piles.push(k);
    }
    const L = map.terrain && map.terrain.apple;
    if (L && town.id === 'apple_kingdom') {                                                       // (the orchard's rows)
      const r = L.rect;
      for (let ty = r.y0; ty <= r.y1; ty++) for (let tx = r.x0; tx <= r.x1; tx++) { const p = L.propAt(tx, ty); if (p && p.t === 'tree') { const live = map.peekPropAt ? map.peekPropAt(tx, ty) : null; if (!live || live.ripe) trees.push({ tx, ty }); } }
    }
    return { piles, trees };
  },

  /** Every tick: the nightly rolls, raids starting, and the live ones checked. */
  _raidTick() {
    if (this.tick % secondsToTicks(RAID.every)) return;
    const R = this._raidState(), dark = LightSources.isDark(this.tick);
    for (const raid of Object.values(R.live)) this._raidUpdate(raid, dark);
    if (this._batTick) this._batTick(dark);                                                       // the Apple Kingdom's fruit bats and their trough (fruitBatSystem.js)
    if (!dark || this.animals.hostilesOff || this.raidsOff) { R.pending = {}; return; }
    const night = this._raidNight();
    for (const town of Object.values(this._ensureTowns())) {
      if (R.rolled[town.id] === night) continue;
      R.rolled[town.id] = night;
      const food = this._raidFood(town);
      if ((food.piles.length || food.trees.length) && this.rng() < TownEvents.bat_raid.chance) R.pending[town.id] = this.tick + Math.floor(this.rng() * secondsToTicks(RAID.delay));
    }
    for (const [id, at] of Object.entries(R.pending)) if (this.tick >= at) { delete R.pending[id]; if (this.map.towns[id] && !Object.values(R.live).some(r => r.town === id)) this._raidStart(this.map.towns[id]); }
  },

  /** A raid on `town` begins now (also the Debug / test entry point). Returns the raid. */
  _raidStart(town, opts = {}) {
    const R = this._raidState(), info = (this.map.townInfo || {})[town.id], tier = info ? info.tier : 0;
    const n = Math.min(RAID.batsMax, RAID.batsBase + tier * 2 + Math.floor(this.rng() * 2) + (opts.wave ? 2 : 0));       // (a hungry swarm is bigger: fruitBatSystem.js)
    const watchers = this.humanIds().filter(id => { const p = this.players[id]; return p && !gridOf(p) && Math.hypot(p.x - town.x, p.y - town.y) < RAID.liveRange; });
    const raid = { id: 'r' + R.next++, town: town.id, name: town.name, n, bats: [], stolen: 0, slain: 0, helpers: {}, live: watchers.length > 0, start: this.tick, orchard: !!opts.orchard, wave: opts.wave || 0 };
    if (!raid.live) { this._raidOffscreen(raid, town); return raid; }
    const seer = this.players[watchers[0]], a0 = this.rng() * Math.PI * 2;                     // out of the dark beyond the town, but where animals still think (ANIMAL_ACTIVE_RADIUS of a player)
    let from = { x: town.x + Math.cos(a0) * RAID.spawnDist, y: town.y + Math.sin(a0) * RAID.spawnDist };
    if (Math.hypot(from.x - seer.x, from.y - seer.y) > ANIMAL_ACTIVE_RADIUS - 8) from = { x: seer.x + Math.cos(a0) * RAID.near, y: seer.y + Math.sin(a0) * RAID.near };
    this.map.ensureAround(from.x, from.y, 2);
    from = findLanding(this.map, from.x, from.y, 0.4);                                         // (open ground: a home point inside a building can never be reached, and the raid would never end)
    for (let i = 0; i < n; i++) {
      const b = this.animals.animals[this.animals.spawn('fruit_bat', from.x + (this.rng() - 0.5) * 4, from.y + (this.rng() - 0.5) * 4, undefined, { level: 3 + tier * 2 })];
      b.raid = { id: raid.id, town: town.id, home: { x: from.x, y: from.y }, phase: 'in', loot: {}, tgt: null };
      raid.bats.push(b.id);
    }
    R.live[raid.id] = raid;
    for (const id of this.humanIds()) this._notice(id, raid.orchard ? `\u{1F987} Another swarm of fruit bats is stripping the ${town.name}'s apple trees!` : `\u{1F987} Vampire fruit bats are raiding ${town.name}! Defend the Granary!`);
    this.pendingEvents.push({ type: 'raid', town: town.id, name: town.name, x: town.x, y: town.y, n });
    return raid;
  },

  /** A live raid, every second: targets for the bats that need one, the ones that got away, and the end. */
  _raidUpdate(raid, dark) {
    if (raid.kind === 'shift') return this._shiftUpdate(raid);                              // (a shapeshifter attack: shapeshifterSystem.js)
    const animals = this.animals.animals, town = this.map.towns[raid.town];
    let food = null;
    for (const id of raid.bats) {
      const b = animals[id];
      if (!b || !b.raid) continue;
      const r = b.raid;
      if (!dark && r.phase === 'in') { r.phase = 'out'; r.tgt = null; }                          // the dawn: they all go home
      const seen = this.humanIds().some(h => { const p = this.players[h]; return p && !gridOf(p) && Math.hypot(p.x - b.x, p.y - b.y) < ANIMAL_ACTIVE_RADIUS; });
      r.unseen = seen ? 0 : (r.unseen || 0) + RAID.every;
      if (r.gone || r.unseen >= RAID.lost || (r.phase === 'out' && Math.hypot(b.x - r.home.x, b.y - r.home.y) < 1.5)) { delete animals[id]; continue; }   // away with what it carried (or off in the dark where nobody is)
      if (r.phase !== 'in' || r.tgt || !town) continue;
      food = food || this._raidFood(town);
      const pile = food.piles.length ? { kind: 'pile', key: food.piles[Math.floor(this.rng() * food.piles.length)] } : null, tree = food.trees.length ? Object.assign({ kind: 'tree' }, food.trees[Math.floor(this.rng() * food.trees.length)]) : null;
      const pick = raid.orchard ? tree || pile : pile || tree;                                       // (a later wave of a hungry night goes for the orchard: fruitBatSystem.js)
      if (!pick) { r.phase = 'out'; continue; }
      const tx = pick.kind === 'pile' ? keyTileX(pick.key) : pick.tx, ty = pick.kind === 'pile' ? keyTileY(pick.key) : pick.ty;
      r.tgt = Object.assign(pick, { x: tx + 0.5, y: ty + 0.5 });
    }
    raid.bats = raid.bats.filter(id => animals[id]);
    if (raid.bats.length) return;
    delete this._raidState().live[raid.id];
    const ponies = Object.keys(raid.helpers).map(id => animals[id]).filter(Boolean);
    for (const a of ponies) this._ponyXp(a, 15 + 5 * raid.helpers[a.id]);
    const lost = raid.stolen ? `${raid.stolen} apple${raid.stolen === 1 ? ' was' : 's were'} stolen` : 'not one apple was lost';
    const helped = ponies.length ? ` ${ponies.length} ${ponies.length === 1 ? 'pony' : 'ponies'} fought them off and grew stronger.` : '';
    const coins = raid.slain * RAID.bounty;
    for (const id of this.humanIds()) {
      const p = this.players[id], here = town && p && !gridOf(p) && Math.hypot(p.x - town.x, p.y - town.y) < RAID.liveRange;
      if (here && coins && this.inventories[id]) { this.inventories[id].add('gold_coin', coins); this.inventoryRev[id]++; }          // a bounty for everyone who stood by the town
      if (id === this.humanIds()[0] && this._townNote) this._townNote(raid.town, `Bats raided at night: ${raid.slain} of ${raid.n} driven down, ${lost}`);
      this._notice(id, `The bats are gone from ${raid.name}: ${raid.slain} of ${raid.n} driven down, ${lost}.${helped}` + (here && coins ? ` The town thanks you with ${coins} coins.` : ''));
    }
    this.pendingEvents.push({ type: 'raidOver', town: raid.town, name: raid.name, slain: raid.slain, stolen: raid.stolen });
  },

  /** Nobody near: settle it at once. */
  _raidOffscreen(raid, town) {
    let guards = 0, others = 0;
    if (raid.wave) raid.helpers = raid.helpers || {};
    for (const a of Object.values(this.animals.animals)) if (a.owner && a.town && a.town.id === town.id) { if (a.work && a.work.job === 'guard') guards++; else others++; }
    const defence = guards * 2 + others * 0.5;
    if (defence >= raid.n) { raid.slain = raid.n; this._raidTell(town, `${town.name}'s ponies drove off a raid of ${raid.n} fruit bats in the night`); return; }
    const food = this._raidFood(town);
    if (raid.orchard && food.trees.length) {                                                       // a hungry swarm strips the orchard's trees
      let strip = Math.round((raid.n - defence) * BATS.strip);
      for (const t of food.trees) { if (strip <= 0) break; const prop = this.map.propAt(t.tx, t.ty); if (!prop || !prop.ripe || !prop.forage) continue; setForageState(this.map, t.tx, t.ty, false); strip--; raid.stolen += 2; }
      this._raidTell(town, `Hungry fruit bats stripped ${raid.stolen / 2} of ${town.name}'s apple trees in the night. Keep the Fruit Bat Trough full!`);
      return;
    }
    let want = Math.round((raid.n - defence) * RAID.steal);
    for (const k of food.piles) {
      const items = this.map.stockpiles[k].items;
      for (const i of Object.keys(items)) { if (!ItemDB.isApple(i) || want <= 0) continue; const t = Math.min(items[i], want); items[i] -= t; if (!items[i]) delete items[i]; want -= t; raid.stolen += t; }
    }
    if (raid.stolen) this.stockRev++;
    this._raidTell(town, raid.stolen ? `Fruit bats raided ${town.name} in the night and stole ${raid.stolen} apples. Guard ponies (the Guard job) keep them away` : `Fruit bats raided ${town.name} in the night but found nothing to steal`);
  },
  _raidTell(town, text) {
    if (this._townNote && !/went without lunch/.test(text)) this._townNote(town.id, text);         // (the morning report: townOrders.js)
    const owners = new Set(Object.values(this.animals.animals).filter(a => a.owner && a.town && a.town.id === town.id).map(a => a.owner));
    for (const id of this.humanIds()) if (owners.has(id) || town.id === 'meadows') this._notice(id, text);
  },

  /** A raiding bat reached its target (AnimalSystem: the raider behaviour): it takes what it can carry and turns for home. */
  _raidSteal(b) {
    const r = b.raid, t = r && r.tgt, raid = r && this._raidState().live[r.id];
    if (!t) return;
    let got = 0;
    if (t.kind === 'pile') {
      const items = ((this.map.stockpiles[t.key] || {}).items) || {};
      for (const i of Object.keys(items)) { if (!ItemDB.isApple(i) || got >= RAID.steal) continue; const n = Math.min(items[i], RAID.steal - got); items[i] -= n; if (!items[i]) delete items[i]; r.loot[i] = (r.loot[i] || 0) + n; got += n; }
      if (got) this.stockRev++;
    } else {
      const prop = this.map.propAt(t.tx, t.ty);
      if (prop && prop.ripe && prop.forage) { setForageState(this.map, t.tx, t.ty, false); const i = prop.drop || 'apple'; r.loot[i] = (r.loot[i] || 0) + 2; got = 2; }
    }
    if (raid) raid.stolen += got;
    if (got) this.pendingEvents.push({ type: 'hit', x: t.x, y: t.y });
    r.tgt = null;
    if (got || !raid) r.phase = 'out';                                                    // (nothing there any more: it picks another target)
  },

  /** One of your ponies, every tick it thinks: a raiding bat close by? Charge it. Returns true when it is fighting. */
  _raidDefend(a, def, dt) {
    const R = this.raids;
    if (!R || !Object.keys(R.live).length || a.inside || a.stall || gridOf(a)) return false;
    if (a.hp < a.maxHp * RAID.retreat) { if (a.fighting) { a.fighting = null; this._workSay && a.work && this._workSay(a, 'Hurt: backing off'); } return false; }
    const guard = a.work && a.work.job === 'guard', range = guard ? RAID.guardRange : RAID.defendRange, from = guard ? a.work : a;
    let foe = a.fighting && this.animals.animals[a.fighting];
    if (!foe || !foe.raid || Math.hypot(foe.x - from.x, foe.y - from.y) > range + 4) {
      foe = null; let best = range;
      for (const raid of Object.values(R.live)) for (const id of raid.bats) {
        const b = this.animals.animals[id]; if (!b || b.look) continue;                      // (a disguised shapeshifter: nobody has seen through it yet)
        const d = Math.hypot(b.x - from.x, b.y - from.y);
        if (d < best) { best = d; foe = b; }
      }
    }
    if (!foe) { a.fighting = null; return false; }
    a.fighting = foe.id; foe.raid.foe = a.id; a.hurt = false;
    if (a.work) this._workSay(a, 'Fighting off the bats!');
    const d = Math.hypot(foe.x - a.x, foe.y - a.y);
    if (d > 1.5) { this.animals._steerAlong(a, foe.x - a.x, foe.y - a.y, (def.followSpeed || def.wanderSpeed * 3) * 1.1); a.state = 'follow'; return true; }   // (animals lean apart: a buck reaches a little way)
    this.animals._steerAlong(a, 0, 0, 0); a.state = 'idle'; a.facing = Math.atan2(foe.y - a.y, foe.x - a.x);
    a.buckT = (a.buckT || 0) - dt;
    if (a.buckT > 0) return true;
    a.buckT = 0.9;
    const raid = R.live[foe.raid.id], dmg = RAID.hit[0] + RAID.hit[1] * (a.level || 1);
    this.pendingEvents.push({ type: 'hit', x: foe.x, y: foe.y });
    if (raid) raid.helpers[a.id] = (raid.helpers[a.id] || 0) + 1;
    const res = this.animals.damage(foe.id, dmg);
    if (this._proGain && a.work && a.work.job === 'guard') this._proGain(a, res.killed ? 5 : 1);
    if (res.killed) { a.fighting = null; for (const drop of res.drops) this._dropOnGround(drop.item, drop.count, foe.x, foe.y, ''); }
    return true;
  },
  /** A bat is down (any way: a player's blow, a pony's buck): it counts for its raid. */
  _raidKilled(a) {
    const raid = a.raid && this.raids && this.raids.live[a.raid.id];
    if (!raid) return;
    raid.slain++;
    raid.stolen = Math.max(0, raid.stolen - Object.values(a.raid.loot || {}).reduce((n, c) => n + c, 0));    // (what it carried falls to the ground: not lost)
  }
});
