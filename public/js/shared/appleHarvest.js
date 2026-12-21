/*
 * SHARED - the Apple Kingdom's harvest (milestone 7): the Apple Silo, the Cider Mill, the Apple Stand and the Apple Harvest Festival.
 *
 *   The Silo       a stockpile for apples only ('silo': stockpiles.js). Apple Pickers fill the Fruit Bat Trough first, then the silo.
 *   The Stand      a stall by the cross road (fixed: nobody takes it down) that sells apples, golden apples, Granny's pie, bread and cider:
 *                  press Interact beside it (a shop outdoors, like the Travelling Merchant's wagon: shopSystem.js Shops.counterNear).
 *   The Festival   on the last day of autumn, if the silo holds FESTIVAL.need apples, the Apple Kingdom throws the Apple Harvest Festival:
 *                  a party (partySystem.js, `festival: true`) from PARTY.setup to PARTY.end that every pony of yours nearby comes to. A player who
 *                  comes gets golden apples, a pie and coins; the feast eats half the silo. Autumn's first day tells everyone how many apples it needs.
 *
 * Older worlds get the new buildings the first time they load (if the ground is free). Mixed into GameServer; loads after partySystem.js.
 */
'use strict';

const FESTIVAL = Object.freeze({ need: 150, golden: 3, coins: 5, feast: 0.5 });
const APPLE_STAND = Object.freeze({ items: ['apple', 'green_apple', 'golden_apple', 'apple_pie', 'bread', 'apple_cider'], reach: 1.5 });

const AppleStand = {
  /** An Apple Stand within reach of p (client and server: map.built is on both). */
  near(map, p) {
    if (!map || map.kind === 'room' || !map.built) return null;
    let best = null;
    for (let ty = Math.floor(p.y) - 2; ty <= Math.floor(p.y) + 2; ty++) for (let tx = Math.floor(p.x) - 2; tx <= Math.floor(p.x) + 2; tx++) {
      const b = map.built[tileKey(tx, ty)];
      if (!b || b.c !== 'apple_stand') continue;
      const d = Math.max(0, Math.hypot(p.x - tx - 0.5, p.y - ty - 0.5) - 0.6);
      if (d <= APPLE_STAND.reach && (!best || d < best.dist)) best = { site: { index: 'stand', def: { name: 'Apple Stand', shop: APPLE_STAND.items } }, dist: d };
    }
    return best;
  }
};

Object.assign(GameServer.prototype, {
  /** Once per load: an Apple Kingdom that has no silo, cider mill or stand gets them (if the ground is free). */
  _ensureAppleExtras() {
    const map = this.map, L = map.terrain && map.terrain.apple;
    if (!L || !map.towns || !map.towns.apple_kingdom) return;
    let placed = false;
    for (const b of L.plan.filter(q => q.extra)) {
      const have = Object.keys(map.built).some(k => map.built[k].c === b.type && L.inside(keyTileX(k), keyTileY(k)));
      if (have) continue;
      const free = !!StructureDefs[b.type] && footprintOf(b.type, b.tx, b.ty).every(([x, y]) => { const t = map.built[tileKey(x, y)]; return !t || !Object.keys(t).length; });
      if (!free) continue;
      BuildSystem.place(map, b.tx, b.ty, b.type, 'c');
      if (StructureDefs[b.type].stockpile) Stockpiles.ensure(map, b.tx, b.ty);
      placed = true;
    }
    if (placed) { this.builtRev = (this.builtRev || 0) + 1; this.stockRev = (this.stockRev || 0) + 1; this.townsDirty = true; }
  },
  /** Apples in the Apple Kingdom's silos. */
  _siloApples() {
    const t = (this.map.towns || {}).apple_kingdom;
    if (!t) return { have: 0, keys: [] };
    const keys = Stockpiles.keysNear(this.map, t.x, t.y, t.r).filter(k => Stockpiles.resourceAt(this.map, k) === 'silo');
    return { have: keys.reduce((n, k) => n + Stockpiles.total(this.map.stockpiles[k]), 0), keys };
  },
  /** The festival's day this year: the last day of autumn (absolute day number). */
  _festivalDay() { const S = Seasons.at(this.tick), yearStart = S.day - (S.day % (S.length * 4)); return yearStart + S.length * 3 - 1; },
  /** Once a second: the extras once, autumn's reminder, and the festival in the morning of its day. */
  _harvestTick() {
    if (this.tick % secondsToTicks(1)) return;
    if (!this.appleExtras) { this.appleExtras = true; this._ensureAppleExtras(); }
    const S = Seasons.at(this.tick), hour = DayCycle.hourAt(this.tick), fday = this._festivalDay();
    if (hour < 8 || hour >= PARTY.end || this.harvestDay === S.day) return;
    this.harvestDay = S.day;
    const silo = this._siloApples(), AK = (this.map.towns || {}).apple_kingdom;
    if (!AK) return;
    if (S.season.id === 'autumn' && S.dayInSeason === 1) for (const h of this.humanIds()) this._notice(h, `\u{1F342} Autumn! Fill the Apple Silo in the Apple Kingdom with ${FESTIVAL.need} apples by the last day of autumn for the Apple Harvest Festival (${silo.have}/${FESTIVAL.need})`);
    if (S.day !== fday) return;
    if (silo.have < FESTIVAL.need) { for (const h of this.humanIds()) this._notice(h, `\u{1F342} The Apple Silo holds only ${silo.have} of ${FESTIVAL.need} apples: no Harvest Festival this year. Next autumn!`); return; }
    this._festivalStart(S.day);
  },
  /** The Apple Harvest Festival: a party in the Apple Kingdom for everyone. */
  _festivalStart(day = Seasons.at(this.tick).day) {
    const parties = this._parties();
    const old = parties.apple_kingdom;
    if (old && old.festival) return old;
    if (old) delete parties.apple_kingdom;                                                      // (a birthday there today: the birthday ponies are the festival's guests of honour)
    const t = this._ensureTowns().apple_kingdom;
    if (!t) return null;
    const spot = this._partySpot(t);
    const P = parties.apple_kingdom = { town: 'apple_kingdom', x: +spot.x.toFixed(2), y: +spot.y.toFixed(2), r: spot.r, day, honorees: old ? old.honorees : [], phase: old ? old.phase : 'planned', deco: old ? old.deco : 0, came: old ? old.came : {}, balloons: old ? old.balloons : undefined, festival: true };
    for (const h of this.humanIds()) this._notice(h, `\u{1F34E} The Apple Silo is full: the Apple Harvest Festival is today in the Apple Kingdom from ${PARTY.start}:00! Bring your ponies: there are golden apples for everyone who comes`);
    if (this._townNote) this._townNote('apple_kingdom', 'The Apple Harvest Festival');
    this._townsChanged();
    return P;
  },
  /** A player came to the festival: golden apples, a pie and coins. */
  _festivalGift(h) {
    const inv = this.inventories[h];
    if (!inv) return;
    for (const [item, n] of [['golden_apple', FESTIVAL.golden], ['apple_pie', 1]]) if (ItemDefs[item]) inv.add(item, n);
    inv.add('gold_coin', FESTIVAL.coins);
    this.inventoryRev[h]++;
    this._notice(h, `\u{1F34E} Welcome to the Apple Harvest Festival! ${FESTIVAL.golden} golden apples, a slice of Granny's pie and ${FESTIVAL.coins} gold coins for you`);
  },
  /** The festival is over: the feast ate half the silo. */
  _festivalEnd() {
    const silo = this._siloApples();
    let eat = Math.floor(silo.have * FESTIVAL.feast);
    for (const k of silo.keys) {
      const items = this.map.stockpiles[k].items;
      for (const i of Object.keys(items)) { if (eat <= 0) break; const n = Math.min(eat, items[i]); items[i] -= n; eat -= n; if (!items[i]) delete items[i]; }
    }
    this.stockRev++;
    for (const h of this.humanIds()) this._notice(h, '\u{1F34E} The Apple Harvest Festival is over. What a harvest! See you next autumn');
  },
  /** For the Apple Kingdom's summary: the silo and the festival. */
  _harvestSummary(t) {
    if (t.id !== 'apple_kingdom') return {};
    const S = Seasons.at(this.tick), fday = this._festivalDay(), silo = this._siloApples();
    return { harvest: { have: silo.have, need: FESTIVAL.need, day: S.length, today: S.day === fday, past: S.day > fday } };
  }
});
