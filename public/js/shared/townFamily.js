'use strict';
/* SHARED - WEDDINGS AND HOUSEHOLDS (docs/AUTONOMOUS_TOWNS_ROADMAP.md, M9).
 *  - PROPOSAL: sweethearts (townFriends.js) who have courted for WED.court days and whose bond has reached WED.bond may get engaged on a date
 *    (WED.propose a date hour). The wedding is set WED.ahead days later (a.wed: its day number, on both). It goes on the calendar, the owners and
 *    the town hear of it, and the town's Bakery is asked for a cake (a queue order at the best Bakery recipe its level allows: WED.cakes).
 *  - THE WEDDING: on the day the town throws a party (partySystem.js, with P.wedding): an arch, white and pink bunting, the couple in the middle in
 *    their wedding clothes, the guests round them. At PARTY.start they say their vows and are MARRIED (a.spouse, both ways; a.heart is dropped).
 *    The cake comes out of the stockpiles (the Bakery's, if it was made) and a player who comes gets a slice. A wedding day missed (the game was
 *    closed, or the town was busy with another party) is not lost: the couple marries quietly the next morning.
 *  - HOMES: newlyweds move in together: into a Family House nopony else lives in if the town has one; else the town plans one (an automatic
 *    building order, like a town planning its own cottages: townTrade.js), and they move in once it is built. Until then they share whichever
 *    of their homes has room.
 *  - HOUSEHOLDS: everypony under one roof is a household (Households.of, worked out from homes and marriages, never saved on its own). A
 *    household already shares its home's pantry (townNeeds.js); a married pair also shares a food budget: at the market a pony that cannot pay
 *    alone pays with its spouse's money (townMarket.js _marketMoney / _marketPay).
 *  - SAVES: a.spouse, a.wed and a.heartD (the day they became sweethearts) are saved with the bonds (townFriends.js _friendsSave), the spouse by
 *    pedigree id. */
const WED = Object.freeze({
  bond: 26,                // bond (out of FRIENDS.max) for sweethearts to get engaged
  court: 4,                // days as sweethearts first
  propose: 0.35,           // the chance an hour of a date ends in a proposal, once they are ready
  ahead: 3,                // days from the proposal to the wedding
  home: 'family_house',    // the home a married couple wants
  cakes: Object.freeze(['cake', 'tart', 'cupcake', 'pie']),                                  // Bakery recipes for the wedding cake, best first
  cakeItems: Object.freeze(['carrot_cake', 'berry_tart', 'cupcake', 'apple_pie']),          // what comes out of the stockpiles for the cake, best first
  wear: Object.freeze({ f: 'dress_wedding', m: 'garb_suit' }),
  vows: Object.freeze(['I do!', 'I do. Forever!']),
  cheers: Object.freeze(['Congratulations!', 'You two look wonderful!', 'Kiss! Kiss!', 'What a beautiful wedding!', 'Hooray for the newlyweds!']),
  setup: Object.freeze(['Hang the white ribbons there!', 'More flowers on the arch!', 'Is the cake here yet?'])
});

const Households = {
  /** A day number as a calendar date: { s, y, d, name: 'Spring 12' }. */
  dateOf(day) {
    const len = Math.max(1, GameSettings.values.seasonDays | 0 || 20), s = Math.floor(day / len) % 4;
    return { s, y: Math.floor(day / (len * 4)) + 1, d: day % len + 1, name: Seasons.LIST[s].name + ' ' + (day % len + 1) };
  },
  /** The households of a town: [{ home: key, members: [pony], couple: [a, b] or null }], from who lives in which home. */
  of(server, t) {
    const byHome = {};
    for (const a of Object.values(server.animals.animals)) if (a.owner && a.town && a.town.id === t.id && a.town.house) (byHome[a.town.house] = byHome[a.town.house] || []).push(a);
    return Object.entries(byHome).map(([home, members]) => {
      const a = members.find(x => x.spouse && members.some(y => y.id === x.spouse));
      return { home, members, couple: a ? [a, server.animals.animals[a.spouse]] : null };
    });
  }
};

if (typeof GameServer !== 'undefined') Object.assign(GameServer.prototype, {
  /** Are these sweethearts ready to marry? */
  _wedReady(a, b) {
    if (!a || !b || a.heart !== b.id || b.heart !== a.id || a.wed || b.wed || a.spouse || b.spouse) return false;
    const day = Seasons.at(this.tick).day;
    for (const x of [a, b]) if (!Number.isFinite(x.heartD)) x.heartD = day;                   // (sweethearts from before weddings: they court from today)
    return ((a.pals || {})[b.id] || 0) >= WED.bond && day - Math.max(a.heartD, b.heartD) >= WED.court;
  },
  /** An hour of a date (townFriends.js _friendsHour): perhaps a proposal. Returns true if they got engaged. */
  _wedPropose(a, b) {
    if (!this._wedReady(a, b) || this._rand() >= WED.propose) return false;
    const day = Seasons.at(this.tick).day + WED.ahead, when = Households.dateOf(day), t = this._ensureTowns()[a.town.id];
    a.wed = b.wed = day;
    this._friendsMilestone(a, b, 'engaged');
    const na = Stable.nameOf(a), nb = Stable.nameOf(b);
    for (const id of new Set([a.owner, b.owner])) if (id && this.players[id]) this._notice(id, `\u{1F48D} ${na} and ${nb} are engaged! The wedding is on ${when.name}${t ? ' in ' + t.name : ''}`);
    if (t && this._townNote) this._townNote(t.id, `${na} and ${nb} got engaged: the wedding is on ${when.name}`);
    if (t) this._wedCake(t, na, nb);
    this._townsChanged();
    return true;
  },
  /** Ask the town's Bakery for the wedding cake: the best cake its level allows, if the queue has room. */
  _wedCake(t, na, nb) {
    if (typeof Workshops === 'undefined') return null;
    const shop = Workshops.of(this.map, t).find(s => s.type === 'bakery');
    if (!shop) return null;
    const id = WED.cakes.find(r => { const rec = Workshops.recipe('bakery', r); return rec && Workshops.open(this.map, shop, rec); });
    const list = t.crafts || (t.crafts = []);
    if (!id || list.length >= CRAFTS.max) return null;
    this.craftSeq = (this.craftSeq || 0) + 1;
    const q = Workshops.sanitize({ id: 'q' + (this.tick % 1e7 + this.craftSeq), at: shop.key, recipe: id, n: 1 });
    if (!q) return null;
    list.push(q);
    if (this._townNote) this._townNote(t.id, `The Bakery is making ${Workshops.recipe('bakery', id).name.toLowerCase()} for ${na} and ${nb}'s wedding`);
    return q;
  },

  /** Each morning (partySystem.js _partyPlan, before the birthdays): today's weddings, overdue ones, and couples still waiting for a home. */
  _wedPlan(day) {
    const done = new Set();
    for (const a of Object.values(this.animals.animals)) {
      if (!a.wed || done.has(a.id)) continue;
      const b = this.animals.animals[a.heart];
      if (!b || b.heart !== a.id || b.wed !== a.wed || !a.town || !b.town || a.town.id !== b.town.id) { delete a.wed; continue; }
      done.add(a.id); done.add(b.id);
      if (a.wed < day) { this._wedMarry(a, b, true); continue; }                                    // (the day was missed: a quiet wedding)
      if (a.wed !== day) continue;
      const P = this._partyStart(a.town.id, [a.id, b.id], day, { wedding: true });
      if (!P) { a.wed = b.wed = day + 1; const t = this._ensureTowns()[a.town.id]; if (t && this._townNote) this._townNote(t.id, `${Stable.nameOf(a)} and ${Stable.nameOf(b)}'s wedding moved to tomorrow`); }
    }
    this._wedHomes();
  },
  /** The vows: they are married. `quiet`: no party (a missed day). */
  _wedMarry(a, b, quiet = false) {
    if (!a || !b || a.spouse || b.spouse) return false;
    for (const [x, y] of [[a, b], [b, a]]) { x.spouse = y.id; delete x.heart; delete x.wed; delete x.heartD; }
    this._friendsMilestone(a, b, 'married');
    const na = Stable.nameOf(a), nb = Stable.nameOf(b), t = a.town && this._ensureTowns()[a.town.id];
    for (const id of new Set([a.owner, b.owner])) if (id && this.players[id]) this._notice(id, `\u{1F48D} ${na} and ${nb} are married!` + (quiet ? ' (a quiet wedding at the town hall)' : ''));
    if (t && this._townNote) this._townNote(t.id, `${na} and ${nb} got married`);
    this._wedHome(a, b);
    this._petsMemo = null; this._townsChanged();
    return true;
  },

  /** A home of this town by key, and who lives where: { homes, used: { key: n }, who: { key: [pony] } }. */
  _wedOccupancy(t) {
    const homes = Towns.homesOf(this.map, t), used = {}, who = {};
    for (const x of Object.values(this.animals.animals)) if (x.town && x.town.house) { used[x.town.house] = (used[x.town.house] || 0) + 1; (who[x.town.house] = who[x.town.house] || []).push(x); }
    return { homes, used, who };
  },
  _wedMoveTo(a, h) {
    a.town.house = h.key; delete a.inside;
    a.home = { x: h.doorX, y: h.doorY };
  },
  /** Does this couple have a Family House of its own (nopony else but their family in it)? */
  _wedSettled(a, b, occ) {
    if (!a.town.house || a.town.house !== b.town.house) return false;
    const h = occ.homes.find(q => q.key === a.town.house);
    return !!h && h.type === WED.home && (occ.who[h.key] || []).every(x => x === a || x === b || x.mother === a.id || x.father === a.id || x.mother === b.id || x.father === b.id);
  },
  /** Newlyweds move in together: a free Family House, else whichever of their homes has room (and the town plans a Family House). */
  _wedHome(a, b) {
    const t = a.town && this._ensureTowns()[a.town.id];
    if (!t || !b.town || b.town.id !== t.id) return false;
    const occ = this._wedOccupancy(t);
    if (this._wedSettled(a, b, occ)) return true;
    const free = occ.homes.find(h => h.type === WED.home && (occ.who[h.key] || []).every(x => x === a || x === b));
    const na = Stable.nameOf(a), nb = Stable.nameOf(b);
    if (free) {
      this._wedMoveTo(a, free); this._wedMoveTo(b, free);
      for (const id of new Set([a.owner, b.owner])) if (id && this.players[id]) this._notice(id, `\u{1F3E1} ${na} and ${nb} moved into a Family House in ${t.name}`);
      this._townsChanged();
      return true;
    }
    if (a.town.house !== b.town.house || !a.town.house) {                                       // (until then: together in whichever home has a bed)
      const room = (x, y) => { const h = x.town.house && occ.homes.find(q => q.key === x.town.house); return h && (occ.used[h.key] || 0) - (y.town.house === h.key ? 1 : 0) < h.beds ? h : null; };
      const h = room(a, b) || room(b, a);
      if (h) { this._wedMoveTo(a, h); this._wedMoveTo(b, h); }
    }
    this._wedPlanHouse(t, na, nb);
    return false;
  },
  /** Every morning: couples without a Family House of their own move into one that has come free (or been built). */
  _wedHomes() {
    const seen = new Set();
    for (const a of Object.values(this.animals.animals)) {
      if (!a.spouse || !a.town || seen.has(a.id)) continue;
      const b = this.animals.animals[a.spouse];
      if (!b) { if (!(this.animals.away && this.animals.away[a.spouse])) delete a.spouse; continue; }   // (a spouse gone for good: sold or let go)
      seen.add(a.id); seen.add(b.id);
      if (b.town && b.town.id === a.town.id) this._wedHome(a, b);
    }
  },
  /** The town plans a Family House for a couple (if it plans its own homes, has a Builder, and is not building a home already). */
  _wedPlanHouse(t, na, nb) {
    if (t.grow === false || !Projects.types().includes(WED.home)) return false;
    if (this._townGrowing && this._townGrowing(t)) return false;
    if (Object.keys(this.map.projects || {}).length >= 12) return false;
    if (!Object.values(this.animals.animals).some(x => x.owner && x.town && x.town.id === t.id && x.work && x.work.job === 'build')) return false;
    const spot = this._townSpot && this._townSpot(t, WED.home);
    if (!spot) return false;
    (this.map.projects || (this.map.projects = {}))[tileKey(spot[0], spot[1])] = Projects.create(WED.home, spot[0], spot[1]);
    this.stockRev++;
    this.pendingEvents.push({ type: 'built', tx: spot[0], ty: spot[1], side: 'c' });
    if (this._townNote) this._townNote(t.id, `Planned a Family House for ${na} and ${nb}`);
    for (const h of (this._tradeTold ? this._tradeTold(t) : [])) this._notice(h, `\u{1F3E1} ${t.name}'s ponies planned a Family House for the newlyweds ${na} and ${nb}`);
    this._townsChanged();
    return true;
  },

  /* ------------------------------------------------ the wedding party (partySystem.js calls these) ------------------------------------------------ */
  /** The vows at PARTY.start, the cake out of the stockpiles. */
  _wedVows(P) {
    if (P.married) return;
    P.married = true;
    const [a, b] = P.honorees.map(i => this.animals.animals[i]);
    if (!a || !b) return;
    const t = this._ensureTowns()[P.town];
    if (t) {
      const supply = new StockSupply(this.map, Stockpiles.keysNear(this.map, t.x, t.y, t.r)), item = WED.cakeItems.find(i => supply.count(i) > 0);
      if (item) { supply.take(item, 1); this.stockRev++; P.cake = item; }
    }
    this._ponySay(a, WED.vows[0], true);
    if (this.chatQueue) this.chatQueue.push({ id: b.id, text: WED.vows[1], at: this.tick + secondsToTicks(CHATTER.reply) }); else this._ponySay(b, WED.vows[1], true);
    this._wedMarry(a, b);
  },
  /** What a wedding guest says. */
  _wedLine(P, a, rand) {
    if (P.phase === 'setup') return a.partyHonor ? 'I\'m so nervous!' : WED.setup[Math.floor(rand() * WED.setup.length)];
    if (a.partyHonor) { const o = this.animals.animals[P.honorees.find(i => i !== a.id)]; return o ? `I love you, ${Stable.nameOf(o)}!` : 'What a day!'; }
    const names = P.honorees.map(i => this.animals.animals[i]).filter(Boolean).map(x => Stable.nameOf(x));
    return rand() < 0.4 && names.length === 2 ? `Congratulations, ${names[0]} and ${names[1]}!` : WED.cheers[Math.floor(rand() * WED.cheers.length)];
  },
  /** The couple's wedding clothes: a gown for the bride, a suit for the groom. */
  _wedWear(a) { return a.look ? WED.wear[PonyLook.sexOf(a.look)] || WED.wear.m : WED.wear.m; },

  /* ------------------------------------------------ for the Town window and the calendar ------------------------------------------------ */
  /** { married: [{ a, b }], engaged: [{ a, b, on }] } of a town's ponies. */
  _wedSummary(t) {
    const married = [], engaged = [], seen = new Set();
    for (const a of Object.values(this.animals.animals)) {
      if (!a.town || a.town.id !== t.id || seen.has(a.id)) continue;
      const b = this.animals.animals[a.spouse || (a.wed && a.heart)];
      if (!b) continue;
      seen.add(a.id); seen.add(b.id);
      if (a.spouse) married.push({ a: Stable.nameOf(a), b: Stable.nameOf(b) });
      else engaged.push({ a: Stable.nameOf(a), b: Stable.nameOf(b), on: Households.dateOf(a.wed).name });
    }
    return { married, engaged };
  },
  /** The family living in a home, for the Town window: 'Sonnet & Fizz', or ''. */
  _wedFamily(t, key, hh = Households.of(this, t)) {                                          // (hh: the town's households, when the caller has them: townSystem.js asks for every home)
    const h = hh.find(q => q.home === key);
    return h && h.couple ? h.couple.map(x => Stable.nameOf(x)).join(' & ') : '';
  }
});
