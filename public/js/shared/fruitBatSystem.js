'use strict';
/* SERVER-SIDE - the Apple Kingdom's fruit bats. They roost in the Fruit Bat Trees in the kingdom's south-east corner (layers/appleKingdom.js), and the
 * kingdom keeps the peace with them: the FRUIT BAT TROUGH beside the trees (a stockpile that takes only apples) must be FULL when the dark comes.
 *
 *   AFTERNOON  from BATS.warn o'clock, players with ponies in the kingdom (or near it) are told once if the trough is not full.
 *   DUSK       the first dark moment of the night, the bats come down to the trough and eat every apple in it.
 *              Full:     they are content; no bat raid on the kingdom that night.
 *              Not full: they SWARM, all night long: they boil round their trees, and wave after wave (up to BATS.waves) raids the kingdom: the first
 *                        goes for the Granary, the ones after it strip the apple trees of the orchard (raidSystem.js does the raiding).
 *   KEEPING IT FULL  carry apples to it (the interact key delivers every apple you carry), or give a pony the Apple Picker job in the kingdom:
 *              pickers fill the trough before the Granary (workSystem.js _workPilesFor).
 *
 * The state (this.bats) is not saved: a world that opens at night just starts a fresh night. What the clients need (the trough's fill, a hungry night)
 * goes out with the kingdom's town info (townSystem.js _townSummary: info.bats). */
const BATS = Object.freeze({ warn: 15, waves: 3, waveGap: [25, 50], strip: 4 });    // strip: orchard trees stripped per missing bat when nobody is there to see

const FruitBats = {
  /** The kingdom's trough: { key, apples, cap } or null. */
  trough(map) {
    const L = map.terrain && map.terrain.apple;
    if (!L || !map.stockpiles) return null;
    for (const key of Object.keys(map.stockpiles)) {
      if (Stockpiles.resourceAt(map, key) !== 'bat' || !L.inside(keyTileX(key), keyTileY(key), 4)) continue;
      const items = map.stockpiles[key].items, apples = Object.keys(items).reduce((n, i) => n + (ItemDB.isApple(i) ? items[i] : 0), 0);
      return { key, apples, cap: Stockpiles.capacity(map, key) };
    }
    return null;
  },
};

Object.assign(GameServer.prototype, {
  _batState() { return this.bats || (this.bats = { night: null, warned: null, hungry: false, waves: 0, nextWave: 0 }); },
  /** Every RAID.every seconds, from _raidTick: the warning, the feast at dusk, and the waves of a hungry night. */
  _batTick(dark) {
    const town = this.map.towns && this.map.towns.apple_kingdom, T = town && FruitBats.trough(this.map);
    if (!T) return;
    const B = this._batState(), night = this._raidNight(), R = this._raidState();
    if (!dark) {
      if (B.hungry) { B.hungry = false; this._townsChanged(); }
      const hour = DayCycle.hourAt(this.tick);
      if (hour >= BATS.warn && B.warned !== night + 1 && T.apples < T.cap && !this.raidsOff && !this.animals.hostilesOff) {      // (the coming night is night + 1)
        B.warned = night + 1;
        this._batTell(town, `\u{1F987} The Fruit Bat Trough in the Apple Kingdom has ${T.apples}/${T.cap} apples. Fill it before dark, or the fruit bats will swarm the orchard all night!`);
      }
      return;
    }
    if (this.raidsOff || this.animals.hostilesOff) return;
    if (B.night !== night) {                                                                      // dusk: the bats come down to eat
      B.night = night;
      const full = T.apples >= T.cap, items = this.map.stockpiles[T.key].items;
      for (const i of Object.keys(items)) if (ItemDB.isApple(i)) delete items[i];
      this.stockRev++;
      R.rolled.apple_kingdom = night; delete R.pending.apple_kingdom;                                   // (the trough decides the kingdom's night: no random raid besides)
      B.hungry = !full; B.waves = 0; B.nextWave = this.tick + secondsToTicks(4);
      this._batTell(town, full ? `\u{1F987} The fruit bats feasted at the trough and leave the Apple Kingdom in peace tonight. Fill it again for tomorrow!`
        : `\u{1F987} The Fruit Bat Trough was not full: the fruit bats are swarming the Apple Kingdom! They will raid it all night and strip the orchard.`);
      this.pendingEvents.push({ type: 'batNight', hungry: B.hungry, x: town.x, y: town.y });
      this._townsChanged();
    }
    if (!B.hungry || B.waves >= BATS.waves || this.tick < B.nextWave) return;
    if (Object.values(R.live).some(r => r.town === 'apple_kingdom')) return;                         // (one wave at a time: the next comes after this one is over)
    B.waves++;
    const raid = this._raidStart(town, { orchard: B.waves > 1, wave: B.waves });
    const gap = BATS.waveGap[0] + this.rng() * (BATS.waveGap[1] - BATS.waveGap[0]);
    B.nextWave = this.tick + secondsToTicks(gap);
    return raid;
  },
  /** Tell the players who care: those with ponies living in the kingdom, and those near it. */
  _batTell(town, text) {
    const owners = new Set(Object.values(this.animals.animals).filter(a => a.owner && a.town && a.town.id === town.id).map(a => a.owner));
    for (const id of this.humanIds()) { const p = this.players[id]; if (owners.has(id) || (p && !gridOf(p) && Math.hypot(p.x - town.x, p.y - town.y) < 80)) this._notice(id, text); }
  },
  /** What the clients see of the bats (the kingdom's town info). */
  _batSummary() {
    const T = FruitBats.trough(this.map);
    if (!T) return null;
    const B = this._batState(), L = this.map.terrain.apple, s = L.spot('bats');
    return { key: T.key, apples: T.apples, cap: T.cap, hungry: !!B.hungry, wave: B.waves, x: s.x, y: s.y };
  },
});
