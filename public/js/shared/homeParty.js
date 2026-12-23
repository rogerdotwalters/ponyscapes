'use strict';
/* SHARED (server half) - A PARTY YOU THROW AT HOME, whenever you like (the 🎉 button inside your home: client/ui/homePartyUI.js). Your ponies come
 * over (the ones you like best first, up to PartyVenues.HOME_GUESTS: the one at your side, ponies living in a town, ponies waiting about the place),
 * the room fills with the party (a table of food, chairs, the cake, a piñata, balloons: partyLayout.js) and it runs like any party
 * (partySystem.js, partyFun.js): they dance, eat, play and chat, and you can play the piñata and help yourself to the food. It lasts
 * HOME_PARTY.lasts hours of the day, or until you end it (the button again); then everypony walks back out of the door.
 * Not too late at night (HOME_PARTY.from - HOME_PARTY.until) and one party at a time in a home. The clients see it in map.homeParties. */
const HOME_PARTY = { lasts: 3, setup: 0.2, from: 7, until: 22 };

Object.assign(GameServer.prototype, {
  /** { stop }: throw a party in your home, or end the one you threw. */
  _homeParty(id, cmd = {}) {
    const p = this.players[id], parties = this._parties(), key = 'home:' + id;
    if (!p) return null;
    if (cmd.stop) { const P = parties[key]; if (P) { this._partyEnd(P); delete parties[key]; this._homePartySync(); } return null; }
    const H = this._venueHome(id);
    if (!H || gridOf(p) !== H.grid) { this._notice(id, '\u{1F3E0} Go inside your home to throw a party'); return null; }
    if (Object.values(parties).some(P => P.grid === H.grid)) { this._notice(id, '\u{1F389} There is already a party in your home!'); return null; }
    const hour = DayCycle.hourAt(this.tick);
    if (hour < HOME_PARTY.from || hour >= HOME_PARTY.until) { this._notice(id, '\u{1F319} It is too late for a party. Throw one in the morning!'); return null; }
    const invited = this._homeInvite(id, H.grid), mods = this._homeMods ? this._homeMods(id) : {}, key0 = this._homeKey ? this._homeKey(id) : id;
    if (!invited.length) { this._notice(id, '\u{1F984} Make friends with a pony first, or give a party card to a town pony!'); return null; }
    const carded = invited.filter(i => { const a = this.animals.animals[i]; return a.cards && a.cards.includes(key0) && (a.owner !== id || a.town); });
    for (const i of carded) { const a = this.animals.animals[i]; a.cards = a.cards.filter(k => k !== key0); if (!a.cards.length) delete a.cards; }   // (a card is used up: homeModules.js)
    const HM = typeof HomeModules !== 'undefined' ? HomeModules : null, music = HM ? HM.musicHours(mods) : 0;
    const near = this._partyNearestTown ? this._partyNearestTown({ x: H.out.x, y: H.out.y }) : null;
    const P = parties[key] = Object.assign({ key, town: near ? near.id : 'meadows', homeParty: true, day: Seasons.at(this.tick).day, honorees: [], phase: 'planned', deco: 0, came: { [id]: true }, played: {},
      host: id, hostName: p.name || '', invited, hours: { setup: hour, start: Math.min(HOME_PARTY.until, hour + HOME_PARTY.setup), end: Math.min(23.5, hour + HOME_PARTY.lasts + music) }, music: HM ? HM.danceWeight(mods) : 0, cozy: HM ? HM.chatBoost(mods) : 0, longTable: !!(HM && HM.has(mods, 'long_table')), carded },
      { venue: 'home', grid: H.grid, x: +H.x.toFixed(2), y: +H.y.toFixed(2), r: H.r, w: H.w, h: H.h, out: H.out });
    const names = invited.map(i => Stable.nameOf(this.animals.animals[i]));
    this._notice(id, `\u{1F389} You're throwing a party! ${Birthdays.names(names.slice(0, 3))}${names.length > 3 ? ` and ${names.length - 3} more` : ''} ${names.length === 1 ? 'is' : 'are'} coming over.`);
    this._homePartySync();
    return P;
  },
  /** Who comes: your ponies, best first (the one at your side, then the ones following you, then the fondest of you), not one at another party. */
  _homeInvite(id, grid) {
    const key = this._homeKey ? this._homeKey(id) : id, card = a => !!(a.cards && a.cards.includes(key)), cap = typeof HomeModules !== 'undefined' ? HomeModules.guests(this._homeMods(id)) : PartyVenues.HOME_GUESTS;
    const fond = a => (a.main ? 1000 : 0) + (card(a) ? 700 : 0) + (ponyFollows(a) ? 500 : 0) + ((a.friends && a.friends[id] && (a.friends[id].points || a.friends[id].xp || 0)) || 0);
    return this._partyPonies().filter(a => ((a.owner === id && !a.town) || card(a)) && !a.stall && !a.leashed && !a.party && !a.adv && (!gridOf(a) || gridOf(a) === grid))
      .sort((x, y) => fond(y) - fond(x) || (x.id < y.id ? -1 : 1)).slice(0, cap).map(a => a.id);
  },
  /** What the clients see of the home parties (map.homeParties, by room). */
  _homePartySync() {
    const out = {};
    for (const P of Object.values(this._parties())) if (P.homeParty) out[P.grid] = { x: P.x, y: P.y, r: P.r, w: P.w, h: P.h, venue: 'home', grid: P.grid, host: P.host, phase: P.phase, deco: P.deco, homeParty: 1, balloons: 0, end: P.hours.end, longTable: P.longTable ? 1 : 0 };
    const json = JSON.stringify(out);
    if (json !== this._homePartyJson) { this._homePartyJson = json; this.map.homeParties = Object.keys(out).length ? out : null; this.stockRev++; }
    if (this._homeModsSync && (this._homeModsDirty || this._homeModsJson === undefined)) this._homeModsSync();     // (home upgrades: homeModules.js)
  }
});
