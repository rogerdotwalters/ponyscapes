'use strict';
/* SHARED - pony birthdays and birthday parties.
 *   BIRTHDAYS  every pony has one: a day of the year (Birthdays.of). It comes from the pony's look, which is fixed for life, so it never changes and
 *              needs no saving (a foal born in town has the day it was born: a.bday, townFoals.js). Shown in the Town window, and a 🎂 on the day.
 *   PARTIES    on the birthday of one of your ponies, the ponies of its town (a pony with no town: the nearest town) throw it a party:
 *                PARTY.setup  the guests gather at the party spot and put up the decorations: bunting, balloons (more if the town's Balloon Maker made some), a cake table
 *                PARTY.start  the party: guests put on party outfits (a pony with a dress of its own wears that), dance, chat and wish the birthday
 *                             pony a happy birthday. A player who comes along gets a slice of cake, and the birthday pony is extra fond of them.
 *                PARTY.end    everyone tidies up and goes back to what it was doing
 *              The guests: the town's ponies, the birthday pony, and your other ponies near the party spot (one following you comes only while you are there).
 * The server keeps this.parties; the clients see each town's party in map.townInfo (townSystem.js _townSummary) and draw the decorations (renderer.js). */
const PARTY = { setup: 15, start: 16, end: 19, ring: [2.4, 4.4], near: 12, hear: 40, danceFor: [6, 16], restFor: [4, 10], talk: 0.35, wish: 0.4 };
const FESTIVAL_LINES = Object.freeze(['What a harvest!', 'Best apples in Equestria!', 'Have some pie!', 'Eeyup.', 'Cider for everypony!', 'Happy harvest!']);
const PARTY_WEAR = Object.freeze(['dress_party', 'dress_flower', 'dress_tutu', 'dress_sun', 'garb_suit', 'dress_ball', 'dress_gala', 'garb_tunic']);

const Birthdays = {
  _hash(s) { let h = 2166136261; for (const c of String(s)) { h ^= c.charCodeAt(0); h = Math.imul(h, 16777619) >>> 0; } return h; },
  _len: () => Math.max(1, GameSettings.values.seasonDays | 0 || 20),
  /** The day of the year (0-based) a pony was born on. */
  dayOf(a) { if (a && Number.isFinite(a.bday)) return a.bday % (Birthdays._len() * 4); return Birthdays._hash(a && Array.isArray(a.look) ? a.look.join(',') : (a && a.id) || '') % (Birthdays._len() * 4); },
  /** { season (0-3), day (1-based), name: 'Spring 12', today (when a tick is given) }. */
  of(a, tick) {
    const len = Birthdays._len(), d = Birthdays.dayOf(a), s = Math.floor(d / len);
    const out = { season: s, day: d % len + 1, name: Seasons.LIST[s].name + ' ' + (d % len + 1) };
    if (Number.isFinite(tick)) out.today = Birthdays.isToday(a, tick);
    return out;
  },
  /** Is it this pony's birthday on the day of `tick`? */
  isToday(a, tick) { const S = Seasons.at(tick); return Birthdays.dayOf(a) === S.day % (S.length * 4); },
  /** 'Breezy', 'Breezy and Pip', 'Breezy, Pip and Sunny'. */
  names: list => (list.length <= 1 ? list[0] || '' : list.slice(0, -1).join(', ') + ' and ' + list[list.length - 1])
};

Object.assign(GameServer.prototype, {
  _parties() { return this.parties || (this.parties = {}); },
  _partyPonies() { return Object.values(this.animals.animals).filter(a => a.owner && Array.isArray(a.look) && AnimalDefs[a.type] && AnimalDefs[a.type].pony && !a.captor && !a.trial); },

  /** Once a second: plan the day's parties in the morning, run the ones under way, tidy up the ones that are over. */
  _partyTick() {
    if (this.tick % secondsToTicks(1)) return;
    const S = Seasons.at(this.tick), hour = DayCycle.hourAt(this.tick), parties = this._parties();
    if (this.partyDay !== S.day && hour >= 6 && hour < PARTY.end) { this.partyDay = S.day; this._partyPlan(S.day); }
    for (const id of Object.keys(parties)) {
      const P = parties[id];
      const T = P.hours || PARTY;                                                                         // (a town event keeps its own hours: townEvents.js)
      if (P.day !== S.day || hour >= T.end || hour < 6) { this._partyEnd(P); delete parties[id]; this._townsChanged(); continue; }
      const phase = hour >= T.start ? 'party' : hour >= T.setup ? 'setup' : 'planned';
      if (phase !== P.phase) { P.phase = phase; if (phase !== 'planned' && P.balloons === undefined) P.balloons = this._partyBalloons(P); this._partyPhase(P); this._townsChanged(); }
      const deco = phase === 'party' ? 1 : phase === 'setup' ? Math.floor(4 * (hour - T.setup) / (T.start - T.setup)) / 4 : 0;
      if (deco !== P.deco) { P.deco = deco; this._townsChanged(); }
      if (phase !== 'planned') this._partyRun(P);
    }
  },

  /** In the morning: a party in each town where one of your ponies has its birthday today (several birthday ponies share one). */
  _partyPlan(day) {
    if (this._wedPlan) this._wedPlan(day);                                                             // (weddings first: townFamily.js)
    if (this._foalPlan) this._foalPlan(day);                                                           // (foals born and on the way: townFoals.js)
    if (this._eventPlan) this._eventPlan(day);                                                         // (the day's town events: townEvents.js)
    const towns = this._ensureTowns(), byTown = {};
    for (const a of this._partyPonies()) {
      if (!Birthdays.isToday(a, this.tick)) continue;
      const t = (a.town && towns[a.town.id]) || this._partyNearestTown(a);
      if (t) (byTown[t.id] = byTown[t.id] || []).push(a.id);
    }
    for (const [tid, ids] of Object.entries(byTown)) this._partyStart(tid, ids, day);
  },
  /** Throw a party in a town for these ponies (also how a test or the dev tools start one). */
  _partyStart(townId, ponyIds, day = Seasons.at(this.tick).day, opts = {}) {
    const t = this._ensureTowns()[townId];
    if (!t || this._parties()[townId]) return null;
    const spot = this._partySpot(t);
    const P = this._parties()[townId] = { town: townId, x: +spot.x.toFixed(2), y: +spot.y.toFixed(2), r: spot.r, day, honorees: ponyIds.slice(), phase: 'planned', deco: 0, came: {} };
    if (opts.wedding) P.wedding = true;
    const names = ponyIds.map(i => this.animals.animals[i]).filter(Boolean).map(a => Stable.nameOf(a));
    if (P.wedding) { for (const o of new Set(ponyIds.map(i => (this.animals.animals[i] || {}).owner))) if (this.players[o]) this._notice(o, `\u{1F492} It's ${Birthdays.names(names)}'s wedding day! The ponies of ${t.name} gather at ${PARTY.start}:00`); this._townsChanged(); return P; }
    for (const o of new Set(ponyIds.map(i => (this.animals.animals[i] || {}).owner))) if (this.players[o]) this._notice(o, `\u{1F382} It's ${Birthdays.names(names)}'s birthday! The ponies of ${t.name} are throwing a party at ${PARTY.start}:00`);
    this._townsChanged();
    return P;
  },
  /** The party spot: the most open ground near the town's centre (a clear circle as wide as can be found, 5 tiles down to 2, best with open ground in front): { x, y, r }. */
  _partySpot(t) {
    for (const front of [true, false]) for (const r of [5, 4.2, 3.4, 2.6, 2]) for (let d = 0; d <= 16; d += 1) for (let i = 0; i < (d ? 16 : 1); i++) {
      const ang = i / 16 * Math.PI * 2, x = t.x + Math.cos(ang) * d, y = t.y + Math.sin(ang) * d;
      if (circleBlocked(this.map, x, y, r) || this.map.layers.rings.barrierAt(Math.floor(x), Math.floor(y))) continue;
      if (front && circleBlocked(this.map, x + r * 0.9, y + r * 0.9, r)) continue;              // (first try: nothing tall just in front of it, down the screen, to hide the party)
      return { x, y, r };
    }
    const s = findLanding(this.map, t.x, t.y, 1.2); return { x: s.x, y: s.y, r: 1.5 };
  },
  /** The party puts up the town's balloons (a Balloon Maker's work, from the Craft Stockpile): up to 6 more, two to a bunch. */
  _partyBalloons(P) {
    const t = this._ensureTowns()[P.town];
    if (!t) return 0;
    const piles = Stockpiles.keysNear(this.map, t.x, t.y, Math.max(TOWN_RANGE, t.r)).filter(k => Stockpiles.resourceAt(this.map, k) === 'craft');
    const supply = new StockSupply(this.map, piles), n = Math.min(6, supply.count('balloon'));
    if (n) { supply.take('balloon', n); this.stockRev++; }
    return n;
  },
  _partyNearestTown(a) {
    let best = null, bestD = Infinity;
    for (const t of Object.values(this._ensureTowns())) { const d = Math.hypot(t.x - a.x, t.y - a.y); if (d < bestD) { best = t; bestD = d; } }
    return best;
  },
  /** Who comes: the birthday ponies, the town's ponies, and your other ponies near the party spot (one that follows you, only while you are there too). */
  _partyGuests(P) {
    const out = [];
    for (const a of this._partyPonies()) {
      if (a.stall || a.leashed || gridOf(a)) continue;
      const hon = P.honorees.includes(a.id), res = a.town && a.town.id === P.town, d = Math.hypot(a.x - P.x, a.y - P.y);
      let come = hon || res;
      if (!come && d < PARTY.near) { const o = this.players[a.owner]; come = !ponyFollows(a) || (o && !gridOf(o) && Math.hypot(o.x - P.x, o.y - P.y) < PARTY.near + 8); }
      if (come) out.push(a);
    }
    return out;
  },
  _partyPhase(P) {
    if (P.event) { if (this._eventPhase) this._eventPhase(P); return; }
    const t = this._ensureTowns()[P.town], names = Birthdays.names(P.honorees.map(i => this.animals.animals[i]).filter(Boolean).map(a => Stable.nameOf(a)));
    if (!t) return;
    if (P.festival) {                                                                                     // the Apple Harvest Festival (appleHarvest.js): for everyone
      const ft = P.phase === 'setup' ? 'The Apple family is setting up the Apple Harvest Festival' : P.phase === 'party' ? '\u{1F34E} The Apple Harvest Festival has started in the Apple Kingdom!' : '';
      if (ft) for (const h of this.humanIds()) this._notice(h, ft);
      return;
    }
    if (P.wedding && P.phase === 'party' && this._wedVows) this._wedVows(P);                          // (the vows: townFamily.js)
    const text = P.wedding ? (P.phase === 'setup' ? `The ponies of ${t.name} are getting ready for ${names}'s wedding` : P.phase === 'party' ? `\u{1F492} ${names} are getting married in ${t.name}!` : '')
      : P.phase === 'setup' ? `The ponies of ${t.name} are setting up ${names}'s birthday party` : P.phase === 'party' ? `\u{1F389} ${names}'s birthday party has started in ${t.name}!` : '';
    if (!text) return;
    for (const h of this.humanIds()) { const p = this.players[h]; if (p && (Math.hypot(p.x - P.x, p.y - P.y) < 80 || P.honorees.some(i => (this.animals.animals[i] || {}).owner === h))) this._notice(h, text); }
  },

  /** Every second of a party: who is a guest, what they wear, who dances, who says what, and a slice of cake for a player who comes. */
  _partyRun(P) {
    const guests = this._partyGuests(P), ids = new Set(guests.map(a => a.id)), rand = () => this._chatRand();
    const key = P.key || P.town;
    for (const a of this._partyPonies()) if (a.party === key && !ids.has(a.id)) this._partyLeave(a);
    guests.forEach((a, i) => {
      if (a.party && a.party !== key && P.event) return;                                                // (already at a birthday party: it stays there)
      if (a.party !== key) { a.party = key; a.partySlot = null; delete a.inside; if (a.work) this._workRelease(a); }
      a.partyHonor = P.honorees.includes(a.id);
      if (P.phase !== 'party' || P.event) return;
      if (P.wedding && a.partyHonor && this._wedWear) a.wedWear = this._wedWear(a);
      if (!a.outfit && !a.partyWear) a.partyWear = PARTY_WEAR[Birthdays._hash(a.id) % PARTY_WEAR.length];
      if (!(a.danceT > this.tick)) { a.dance = !a.dance && rand() < 0.8; a.danceT = this.tick + secondsToTicks(a.dance ? PARTY.danceFor[0] + rand() * (PARTY.danceFor[1] - PARTY.danceFor[0]) : PARTY.restFor[0] + rand() * (PARTY.restFor[1] - PARTY.restFor[0])); }
    });
    if (P.event) { if (this._eventRun) this._eventRun(P, guests.filter(a => a.party === key)); return; }
    const near = this.humanIds().map(h => [h, this.players[h]]).filter(([, p]) => p && !gridOf(p) && Math.hypot(p.x - P.x, p.y - P.y) < PARTY.hear);
    if (!near.length || (!guests.length && !P.festival)) return;
    if (guests.length && rand() < PARTY.talk) {                                                                          // someone says something
      const a = guests[Math.floor(rand() * guests.length)], hon = guests.filter(g => g.partyHonor);
      const line = P.wedding && this._wedLine ? this._wedLine(P, a, rand) : P.festival && P.phase !== 'setup' && rand() < 0.5 ? FESTIVAL_LINES[Math.floor(rand() * FESTIVAL_LINES.length)] : P.phase === 'setup' ? 'setup' : a.partyHonor ? 'birthday' : hon.length && rand() < PARTY.wish ? `Happy birthday, ${Stable.nameOf(hon[Math.floor(rand() * hon.length)])}!` : a.dance ? 'dance' : 'party';
      this._ponySay(a, line);
    }
    if (P.phase !== 'party') return;
    for (const [h, p] of near) {                                                                          // you came to the party: a slice of cake, and the birthday pony is glad
      if (P.came[h] || Math.hypot(p.x - P.x, p.y - P.y) > PARTY.near) continue;
      P.came[h] = true;
      if (P.festival) { this._festivalGift(h); continue; }
      if (P.wedding) {
        const inv = this.inventories[h];
        if (inv && ItemDefs.cake_slice && inv.add('cake_slice', 1) === 0) this.inventoryRev[h]++;
        for (const a of guests) if (a.partyHonor) this.friendship.act(h, a, 'pet');
        const hon = guests.find(a => a.partyHonor); if (hon) this._ponySay(hon, 'Thank you for coming to our wedding!', true);
        this._notice(h, `You came to the wedding! Have a slice of ${P.cake && ItemDefs[P.cake] ? ItemDefs[P.cake].name.toLowerCase() : 'wedding cake'} \u{1F370}`);
        continue;
      }
      const inv = this.inventories[h];
      if (inv && ItemDefs.cake_slice && inv.add('cake_slice', 1) === 0) this.inventoryRev[h]++;
      for (const a of guests) if (a.partyHonor) { this.friendship.act(h, a, 'pet'); this._ponySay(a, `You came! Thank you!`, true); }
      this._notice(h, 'You joined the birthday party! Have a slice of cake \u{1F370}');
    }
  },
  _partyLeave(a) { delete a.party; delete a.partySlot; delete a.partyWear; delete a.wedWear; delete a.dance; delete a.danceT; delete a.partyHonor; delete a.act; delete a.ev; delete a.evChase; delete a.runF; delete a.fx; delete a.fy; if (!a.work && !a.town) a.home = { x: a.x, y: a.y }; },
  _partyEnd(P) {
    for (const a of this._partyPonies()) if (a.party === (P.key || P.town)) this._partyLeave(a);
    if (P.event) { if (this._eventEnd) this._eventEnd(P); return; }
    if (P.festival && P.phase === 'party' && this._festivalEnd) this._festivalEnd();
    const t = this._ensureTowns()[P.town];
    if (P.wedding && !P.married && this._wedVows && P.phase !== 'planned') this._wedVows(P);            // (a wedding cut short still ends in vows)
    if (t && !P.festival && !P.wedding) for (const o of new Set(P.honorees.map(i => (this.animals.animals[i] || {}).owner))) if (this.players[o] && P.phase === 'party') this._notice(o, `The party in ${t.name} is over. What a day!`);
  },

  /** A guest pony that a player can see (AnimalSystem._thinkPet): to its place round the cake (the birthday pony beside it), and it stays there. */
  _partyThink(a, def, dt) {
    const P = this._parties()[a.party];
    if (!P || P.phase === 'planned') return false;
    if (P.event && P.phase === 'party' && this._eventThink) return this._eventThink(a, def, dt, P);   // (what it does at a town event: townEvents.js)
    a.hurt = false;
    if (!a.partySlot) {
      const k = Birthdays._hash(a.id), ang = (k % 360) * Math.PI / 180, size = Math.min(1, (P.r || 5) / 5), r = (PARTY.ring[0] + ((k >> 9) % 100) / 100 * (PARTY.ring[1] - PARTY.ring[0])) * size;
      const side = P.wedding ? (P.honorees.indexOf(a.id) ? -0.35 : 0.35) : 0;                          // (the couple side by side under the arch)
      a.partySlot = a.partyHonor ? { x: P.x + 0.95 + side, y: P.y + 0.95 - side, t: 0 } : { x: P.x + Math.cos(ang) * r, y: P.y + Math.sin(ang) * r, t: 0 };
    }
    const S = a.partySlot;
    if (P.phase === 'setup' && !a.partyHonor && S.t <= this.tick) {                                // putting up the decorations: from post to post round the spot
      const ang = this._chatRand() * Math.PI * 2, r = (3.6 + this._chatRand() * 1.2) * Math.min(1, (P.r || 5) / 5);
      S.x = P.x + Math.cos(ang) * r; S.y = P.y + Math.sin(ang) * r; S.t = this.tick + secondsToTicks(5 + this._chatRand() * 6);
    }
    const got = this._workWalk(a, def, S.x, S.y, 0.25, dt);
    if (got !== false) { a.state = 'idle'; this.animals._steerAlong(a, 0, 0, 0); a.facing = Math.atan2(P.y - a.y, P.x - a.x); if (got === null) { S.x = a.x; S.y = a.y; } }
    return true;
  }
});
