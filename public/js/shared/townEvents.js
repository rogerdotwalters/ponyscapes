'use strict';
/* SHARED - TOWN EVENTS: holidays on the calendar that every town with ponies of yours keeps, once a year each (the Apple Harvest Festival of the
 * Apple Kingdom is appleHarvest.js). An event runs like a party (partySystem.js: setup, then the event, then everyone goes home) but in the day,
 * EVENT_HOURS, with its own spot, decorations, things to do and prizes:
 *   🌱 Farm Day          (spring)  the ponies plant and weed round the town's fields, every field is watered, and a visitor gets seeds
 *   🐰 Bunny Catching Day (spring)  bunnies hop round the green: ponies and players run into them to catch them; the best catcher wins a ribbon
 *   🍦 Ice Cream Day      (summer)  an ice cream cart: the ponies queue for cones and eat them on the grass; a visitor gets a cone
 *   🏆 Game Day           (summer)  foot races, one after another: stand at the start line to race the ponies; the winner of each gets a ribbon
 *   🎣 Fishing Day        (autumn)  on the shore nearest the town: the ponies fish (their catch goes to the Granary), and so can you; most fish wins
 *   ⛸️ Ice Skating Day    (winter)  an ice rink on the green: the ponies skate round it in scarves and stop for cocoa; skate laps yourself:
 *                                   a coin a lap and a Blue Ribbon for the most
 *   🍕 Pizza Day          (autumn)  a pizza oven and a long table: everypony sits down to pizza (better with flour in the stockpiles)
 * Each holiday is held at one of its venues (partyVenues.js: the town square, the green, a meadow outside town, the shore), a different one some years.
 * The server keeps the event in this.parties under 'ev:<town>' (so a birthday party in the evening can share the day); the clients see it in
 * map.townInfo[town].event (townSystem.js) and draw it (renderer.js _eventItems), and the calendar shows the days (vitalsUI.js). */
const EVENT_HOURS = Object.freeze({ setup: 9, start: 10, end: 15 });
const EVENT_RULES = Object.freeze({
  bunnies: 6, catchR: 0.75, ponyCatch: 0.6, bunnyRun: 1.8, escape: 9, spawnEvery: 5, spook: 1.0, missRest: 3,   // Bunny Catching Day
  race: { line: 7, go: 22, done: 6, runners: 5, speed: [1.25, 1.75] },      // Game Day: seconds of each phase, ponies a race, their running speed
  fishBite: 0.035, fishNear: 14, shore: 12,    // Fishing Day: a pony's chance a second, how near you fish for it to count
  skate: { lead: 0.55, speed: [1.1, 1.5], rink: 0.72, skateFor: [35, 60], restFor: [12, 20], lapCoins: 20 },   // Ice Skating Day: how far ahead a skater aims (radians), its speed, the rink's share of the clearing
  coin: 'silver_coin', ribbon: 'ribbon_blue', prize: 3                        // what a catch / a win is worth
});
const Holidays = {
  LIST: Object.freeze([
    { id: 'farm_day', venues: ['field'], name: 'Farm Day', icon: '\u{1F331}', season: 0, at: 0.25, blurb: 'The ponies plant and weed the fields together. Come and get some seeds!' },
    { id: 'bunny_day', venues: ['field', 'green'], name: 'Bunny Catching Day', icon: '\u{1F430}', season: 0, at: 0.7, blurb: 'Bunnies on the green! Run into them to catch them: the best catcher wins a Blue Ribbon.' },
    { id: 'ice_cream_day', venues: ['square', 'green'], name: 'Ice Cream Day', icon: '\u{1F366}', season: 1, at: 0.3, blurb: 'An ice cream cart in town: a cone for everypony, and one for you!' },
    { id: 'game_day', venues: ['green', 'field'], name: 'Game Day', icon: '\u{1F3C6}', season: 1, at: 0.75, blurb: 'Races all day! Stand at the start line to race the ponies: every winner gets a Blue Ribbon.' },
    { id: 'fishing_day', venues: ['shore'], name: 'Fishing Day', icon: '\u{1F3A3}', season: 2, at: 0.3, blurb: 'Everypony fishes on the shore. Bring a rod: whoever catches the most wins a Blue Ribbon.' },
    { id: 'skating_day', venues: ['green', 'square'], name: 'Ice Skating Day', icon: '\u26F8\uFE0F', season: 3, at: 0.5, blurb: 'An ice rink on the green and hot cocoa for everypony. Skate round the rink: most laps wins a Blue Ribbon!' },
    { id: 'pizza_day', venues: ['square', 'green'], name: 'Pizza Day', icon: '\u{1F355}', season: 2, at: 0.65, blurb: 'A pizza oven and a long table: pizza for the whole town.' }
  ]),
  get: id => Holidays.LIST.find(e => e.id === id) || null,
  /** The day of its season (1-based) an event falls on, for a season this long. */
  dayOf: (ev, len) => Math.max(1, Math.min(len - 1, Math.round(ev.at * len))),
  /** Events on a day: [{ id, name, icon, blurb }] (the Apple Harvest Festival too, on the last day of autumn). */
  on(season, day, len) {
    const out = Holidays.LIST.filter(e => e.season === season && Holidays.dayOf(e, len) === day);
    if (season === 2 && day === len) out.push({ id: 'apple_harvest', name: 'Apple Harvest Festival', icon: '\u{1F34E}', blurb: 'In the Apple Kingdom, if its Apple Silo is full: golden apples for everyone who comes.' });
    return out;
  },
  /** { day: [events] } for a season. */
  season(season, len) { const out = {}; for (let d = 1; d <= len; d++) { const l = Holidays.on(season, d, len); if (l.length) out[d] = l; } return out; },
  LINES: Object.freeze({
    farm_day: ['Grow, little seeds!', 'Who has the watering can?', 'Weeds, begone!', 'Look how big this carrot is!', 'Happy Farm Day!', 'Dirt on my hooves again!'],
    bunny_day: ['Come back, bunny!', 'Got one!', 'So fluffy!', 'Over there!', 'They\'re so quick!', 'Hop, hop, hop!'],
    ice_cream_day: ['Brain freeze!', 'Strawberry is the best!', 'Two scoops, please!', 'It\'s melting!', 'Mmm, vanilla!', 'Happy Ice Cream Day!'],
    game_day: ['Go, go, go!', 'On your marks!', 'So close!', 'Woo-hoo!', 'Again! Again!', 'You can do it!'],
    fishing_day: ['Shh, you\'ll scare the fish!', 'I think I got a bite!', 'This one was THIS big!', 'Got one!', 'Patience...', 'A lovely day for fishing.'],
    skating_day: ['Wheee!', 'Look, I can spin!', 'Whoa, whoa... I\'m okay!', 'Hot cocoa, anyone?', 'My nose is so cold!', 'Happy Ice Skating Day!'],
    pizza_day: ['Pass the pizza!', 'Extra cheese, please!', 'Hot, hot, hot!', 'Best day ever!', 'Another slice?', 'Mamma mia!']
  })
};

Object.assign(GameServer.prototype, {
  /** In the morning (from _partyPlan): today's events in every town that has ponies of yours (Meadowbrook always). */
  _eventPlan(day) {
    const S = Seasons.at(this.tick), evs = Holidays.LIST.filter(e => e.season === S.index && Holidays.dayOf(e, S.length) === S.dayInSeason);
    if (!evs.length) return;
    for (const t of this._eventTowns()) this._eventStart(t.id, evs[0].id, day);
  },
  _eventTowns() {
    const towns = this._ensureTowns(), have = new Set(this._partyPonies().filter(a => a.town).map(a => a.town.id));
    return Object.values(towns).filter(t => have.has(t.id) || t.id === 'meadows');
  },
  /** Start an event in a town today (also how a test or the dev tools start one). Returns the event (P) or null. */
  _eventStart(townId, evId, day = Seasons.at(this.tick).day) {
    const t = this._ensureTowns()[townId], ev = Holidays.get(evId), key = 'ev:' + townId, parties = this._parties();
    if (!t || !ev || parties[key]) return parties[key] || null;
    let venue = evId === 'fishing_day' ? 'shore' : this._venuePick(evId, t, day + ':' + townId + ':' + evId, null, ev.venues || ['green']);
    let spot = venue === 'shore' ? this._eventShore(t) : this._venueSpot(t, venue);
    if (!spot && venue !== 'shore') { venue = 'green'; spot = this._venueSpot(t, venue); }
    if (!spot) { if (this._townNote) this._townNote(townId, `No ${ev.name} this year: there is no water near ${t.name}`); return null; }
    const P = parties[key] = { key, town: townId, event: evId, venue, x: +spot.x.toFixed(2), y: +spot.y.toFixed(2), r: spot.r, day, honorees: [], phase: 'planned', deco: 0, came: {}, score: {}, hours: EVENT_HOURS };
    if (spot.shore) P.shore = spot.shore;
    if (evId === 'pizza_day') P.bonus = this._eventTake(t, ['flour', 'wheat', 'tomato', 'cheese', 'milk'], 6) > 0;   // (the town's own flour makes a bigger pizza)
    if (evId === 'game_day') P.race = { ph: 'rest', t: 0, n: 0, lanes: [], wins: {} };
    for (const h of this.humanIds()) this._notice(h, `${ev.icon} It's ${ev.name} ${PartyVenues.where(venue)} of ${t.name}! From ${EVENT_HOURS.start}:00 to ${EVENT_HOURS.end}:00. ${ev.blurb}`);
    if (this._townNote) this._townNote(townId, `${ev.icon} ${ev.name}`);
    this._townsChanged();
    return P;
  },
  /** An event's spot: a clearing as wide as can be found within the town (an event wants more room than a party), else the party spot. */
  _eventSpot(t) {
    if (t.id === 'meadows' && typeof Village !== 'undefined' && Village.green) return { x: Village.green.x, y: Village.green.y, r: Village.green.r };   // Meadowbrook has its event green
    const reach = Math.min(30, (t.r || 30) - 4);
    for (const r of [14, 10, 7, 5, 4.2, 3.4]) for (let d = 0; d <= reach; d += 1) for (let i = 0; i < (d ? 24 : 1); i++) {
      const ang = i / 24 * Math.PI * 2, x = t.x + Math.cos(ang) * d, y = t.y + Math.sin(ang) * d;
      if (circleBlocked(this.map, x, y, r) || this.map.layers.rings.barrierAt(Math.floor(x), Math.floor(y))) continue;
      if (typeof Roads !== 'undefined' && Roads.at(this.map, Math.floor(x), Math.floor(y))) continue;       // (on the grass, not across a road)
      return { x, y, r };
    }
    return this._partySpot(t);
  },
  /** Fishing Day's spot: dry ground on the shore nearest the town, and up to EVENT_RULES.shore places along the water to fish from. */
  _eventShore(t) {
    const map = this.map, cx = Math.floor(t.x), cy = Math.floor(t.y), wet = (x, y) => isWaterTile(map.tile(x, y));
    const stand = (x, y) => !wet(x, y) && !navBlocked(map, x, y) && !map.layers.rings.barrierAt(x, y);
    let best = null;
    for (let r = 2; r <= 34 && !best; r++) for (let dy = -r; dy <= r && !best; dy++) for (let dx = -r; dx <= r && !best; dx++) {
      if (Math.max(Math.abs(dx), Math.abs(dy)) !== r) continue;
      const x = cx + dx, y = cy + dy;
      if (!stand(x, y) || ![[1, 0], [-1, 0], [0, 1], [0, -1]].some(([a, b]) => wet(x + a, y + b))) continue;
      let open = 0, built = 0;                                                                         // (room round it, and no house in the way of the view)
      for (let oy = -3; oy <= 3; oy++) for (let ox = -3; ox <= 3; ox++) { if (stand(x + ox, y + oy)) open++; const b = map.built[tileKey(x + ox, y + oy)]; if (b && b.c) built++; }
      const house = typeof BuildingSites !== 'undefined' && BuildingSites.list.some(q => x >= q.x0 - 3 && x <= q.x1 + 3 && y >= q.y0 - 3 && y <= q.y1 + 4);   // (the village's own houses)
      if (open >= 12 && !built && !house) best = [x, y];
    }
    if (!best) return null;
    const shore = [];
    for (let r = 0; r <= 7 && shore.length < EVENT_RULES.shore; r++) for (let dy = -r; dy <= r; dy++) for (let dx = -r; dx <= r; dx++) {
      if (Math.max(Math.abs(dx), Math.abs(dy)) !== r || shore.length >= EVENT_RULES.shore) continue;
      const x = best[0] + dx, y = best[1] + dy, w = [[1, 0], [-1, 0], [0, 1], [0, -1]].find(([a, b]) => wet(x + a, y + b));
      if (w && stand(x, y)) shore.push([x + 0.5, y + 0.5, w[0], w[1]]);
    }
    return { x: best[0] + 0.5, y: best[1] + 0.5, r: 3, shore };
  },
  /** Take up to n of these items from the town's stockpiles: how many it got. */
  _eventTake(t, items, n) {
    const supply = new StockSupply(this.map, Stockpiles.keysNear(this.map, t.x, t.y, Math.max(TOWN_RANGE, t.r)));
    let got = 0;
    for (const i of items) { const k = Math.min(n - got, supply.count(i)); if (k > 0) { supply.take(i, k); got += k; } }
    if (got) this.stockRev++;
    return got;
  },
  /** Put n of an item into the town's stockpiles that take it (Fishing Day's catch): how many went in. */
  _eventStock(t, item, n) {
    const piles = Stockpiles.keysNear(this.map, t.x, t.y, Math.max(TOWN_RANGE, t.r)).filter(k => Stockpiles.takes(Stockpiles.resourceAt(this.map, k), item));
    if (!piles.length) return 0;
    const left = new StockSupply(this.map, piles).put(item, n);
    this.stockRev++;
    return n - left;
  },
  _eventPlayersNear(P, r = PARTY.near) { return this.humanIds().map(h => [h, this.players[h]]).filter(([, p]) => p && !gridOf(p) && !(p.hp <= 0) && Math.hypot(p.x - P.x, p.y - P.y) < r); },

  /** The event changed phase (setup, the event itself). */
  _eventPhase(P) {
    const t = this._ensureTowns()[P.town], ev = Holidays.get(P.event);
    if (!t || !ev) return;
    if (P.phase === 'setup') for (const [h] of this._eventPlayersNear(P, 80)) this._notice(h, `The ponies of ${t.name} are getting ready for ${ev.name}`);
    if (P.phase !== 'party') return;
    for (const [h] of this._eventPlayersNear(P, 80)) this._notice(h, `${ev.icon} ${ev.name} has started in ${t.name}!`);
    if (P.event === 'farm_day') {                                                                    // every field of the town watered for today
      const today = this._today(); let n = 0;
      for (const [key, field] of Object.entries(this._farm ? this._farm() : {})) {
        const [fx, fy] = key.slice(1).split(',').map(Number);
        if (!(Math.hypot(fx + 0.5 - t.x, fy + 0.5 - t.y) <= t.r)) continue;
        for (const plot of field.cells || []) if (plot.w !== today) { plot.w = today; n++; }
      }
      if (n && this._farmChanged) this._farmChanged();
    }
  },

  /** Every second of the event (from _partyRun): what the ponies say, the event's own goings-on, gifts for a player who comes. */
  _eventRun(P, guests) {
    const rand = () => this._chatRand(), near = this._eventPlayersNear(P, PARTY.hear);
    if (near.length && guests.length && rand() < PARTY.talk) {
      const a = guests[Math.floor(rand() * guests.length)], lines = Holidays.LINES[P.event];
      this._ponySay(a, P.phase === 'setup' ? 'setup' : lines[Math.floor(rand() * lines.length)]);
    }
    if (P.phase !== 'party') return;
    const t = this._ensureTowns()[P.town];
    if (P.event === 'bunny_day') this._eventBunnies(P);
    if (P.event === 'game_day') this._eventRace(P, guests);
    if (P.event === 'skating_day') this._eventLaps(P, guests);
    if (P.event === 'fishing_day' && t) for (const a of guests) {
      if (a.act !== 'fish' || rand() > EVENT_RULES.fishBite) continue;
      P.score[a.id] = (P.score[a.id] || 0) + 1;
      this._eventStock(t, 'raw_fish', 1);
      if (near.length) { this._ponySay(a, 'Got one!', true); this.pendingEvents.push({ type: 'splash', x: a.x + (a.fx || 0), y: a.y + (a.fy || 0) }); }
      this._townsChanged();
    }
    for (const [h, p] of near) {
      if (P.came[h] || Math.hypot(p.x - P.x, p.y - P.y) > PARTY.near) continue;
      P.came[h] = true;
      this._eventGift(P, h);
    }
  },
  /** A player came along: what they get, and what to do. */
  _eventGift(P, h) {
    const inv = this.inventories[h], give = (item, n) => { if (inv && ItemDefs[item] && inv.add(item, n) < n) this.inventoryRev[h]++; };
    const S = Seasons.at(this.tick);
    switch (P.event) {
      case 'farm_day': {
        const crops = Crops.all().filter(c => c.seasons.includes(S.season.id)).slice(0, 2);
        for (const c of crops) give('seed_' + c.id, 3);
        this._notice(h, `\u{1F331} Happy Farm Day! Seeds for you: ${crops.map(c => '3 ' + (ItemDefs['seed_' + c.id] || { name: c.id }).name).join(' and ') || 'none in season'}`);
        break;
      }
      case 'ice_cream_day': give('ice_cream', 1); this._notice(h, '\u{1F366} An ice cream cone for you! Happy Ice Cream Day'); break;
      case 'pizza_day': give('pizza_slice', P.bonus ? 3 : 2); this._notice(h, `\u{1F355} Pull up a chair! ${P.bonus ? 3 : 2} slices of pizza for you${P.bonus ? ' (made with the town\'s own flour)' : ''}`); break;
      case 'bunny_day': this._notice(h, '\u{1F430} Bunnies on the green! Run into them to catch them. The best catcher wins a Blue Ribbon'); break;
      case 'game_day': this._notice(h, '\u{1F3C6} Stand by the start flag (the left one) when a race is called to race the ponies. Win and get a Blue Ribbon!'); break;
      case 'skating_day': give('hot_cocoa', 1); this._notice(h, '\u26F8\uFE0F A mug of hot cocoa for you! Skate round the rink (around its middle) to count laps: most laps by 15:00 wins a Blue Ribbon'); break;
      case 'fishing_day': give('cooked_fish', 1); this._notice(h, '\u{1F3A3} Fish here with your rod: every fish you catch by 15:00 counts. Most fish wins a Blue Ribbon!'); break;
    }
  },

  /* ---------------------------------------------------------------- Bunny Catching Day */
  /** Keep EVENT_RULES.bunnies bunnies hopping round the green; one that ran off is gone. */
  _eventBunnies(P) {
    const A = this.animals.animals, R = (P.r || 4) + EVENT_RULES.escape;
    P.bunnies = (P.bunnies || []).filter(id => { const b = A[id]; if (b && Math.hypot(b.x - P.x, b.y - P.y) > R) { this.animals.pickup(id); return false; } return !!b; });
    const first = !P.spawnT;
    while (P.bunnies.length < EVENT_RULES.bunnies && (first || (P.spawnT || 0) <= this.tick)) {               // (all at once at the start, then a new one every few seconds)
      P.spawnT = this.tick + secondsToTicks(EVENT_RULES.spawnEvery);
      const ang = this._chatRand() * Math.PI * 2, d = 1 + this._chatRand() * (P.r || 4), at = findLanding(this.map, P.x + Math.cos(ang) * d, P.y + Math.sin(ang) * d, 0.3);
      const id = this.animals.spawn('rabbit', at.x, at.y, undefined, { level: 1 }), b = A[id];
      if (!b) break;
      b.evBunny = P.key; b.home = { x: P.x, y: P.y };
      P.bunnies.push(id);
    }
  },
  /** Every tick (cheap: a few bunnies, a few runners): a player or a chasing pony that runs into a bunny catches it. */
  _eventTick() {
    const parties = this.parties;
    if (!parties) return;
    for (const P of Object.values(parties)) {
      if (!P.event || P.phase !== 'party') continue;
      if (P.event === 'bunny_day' && P.bunnies && P.bunnies.length) this._eventCatch(P);
      if (P.event === 'game_day' && P.race && P.race.ph === 'go') this._eventFinish(P);
    }
  },
  _eventCatch(P) {
    const A = this.animals.animals, players = this._eventPlayersNear(P, (P.r || 4) + EVENT_RULES.escape + 2);
    for (const id of P.bunnies.slice()) {
      const b = A[id];
      if (!b) continue;
      let by = null, name = '';
      for (const [h, p] of players) if (Math.hypot(p.x - b.x, p.y - b.y) < EVENT_RULES.catchR) { by = h; name = 'You'; break; }
      if (!by) for (const a of this._partyPonies()) {
        if (a.party !== P.key || a.evChase !== id) continue;
        const d = Math.hypot(a.x - b.x, a.y - b.y);
        if (d < EVENT_RULES.spook && b.state !== 'flee') this.animals.startle(id, a);                    // (a bunny hops off from a pony at its heels)
        if (d > EVENT_RULES.catchR) continue;
        if (this._chatRand() > EVENT_RULES.ponyCatch) { a.evChase = null; a.evRest = this.tick + secondsToTicks(EVENT_RULES.missRest); this._ponySay(a, 'Missed!'); this.animals.startle(id, a); continue; }   // (it slipped away this time)
        by = a.id; name = Stable.nameOf(a); this._ponySay(a, 'Got one!', true); break;
      }
      if (!by) continue;
      this.animals.pickup(id);
      P.bunnies.splice(P.bunnies.indexOf(id), 1);
      P.score[by] = (P.score[by] || 0) + 1;
      this.pendingEvents.push({ type: 'caughtBunny', x: b.x, y: b.y });
      if (this.players[by]) { this._notice(by, `\u{1F430} You caught a bunny! (${P.score[by]})`); this.pendingEvents.push({ type: 'gain', to: by, item: 'rabbit', count: 1 }); }
      this._townsChanged();
    }
  },

  /* ---------------------------------------------------------------- Game Day */
  /** The race track: lanes from the start (left) to the finish (right) across the party spot. */
  _eventTrack(P) {
    const half = Math.min(8, Math.max(2.5, (P.r || 4) - 0.6));
    return { x0: P.x - half, x1: P.x + half, y: P.y, lane: i => P.y - 1.2 + i * 0.6 };
  },
  /** Once a second: call a race, line up, Ready, Set, Go!, a winner, a rest. */
  _eventRace(P, guests) {
    const R = P.race, T = this._eventTrack(P), rules = EVENT_RULES.race;
    R.t++;
    if (R.ph === 'rest' && R.t >= rules.done) {                                                       // call the next race: a few ponies, and players at the start
      const free = guests.slice().sort(() => this._chatRand() - 0.5).slice(0, rules.runners);
      R.ph = 'line'; R.t = 0; R.n++; R.lanes = free.map(a => a.id); R.win = null; R.go = 0;
      for (const a of free) a.runF = rules.speed[0] + this._chatRand() * (rules.speed[1] - rules.speed[0]);
      const ref = guests.find(a => !R.lanes.includes(a.id)); if (ref) this._ponySay(ref, `Race ${R.n}! Runners to the start!`, true);
      for (const [h] of this._eventPlayersNear(P, PARTY.hear)) this._notice(h, `\u{1F3C1} Race ${R.n} is about to start: stand by the start flag to join!`);
    } else if (R.ph === 'line') {
      const ref = guests.find(a => !R.lanes.includes(a.id));
      const left = rules.line - R.t;
      if (ref && left <= 3 && left >= 1) this._ponySay(ref, ['Go!', 'Set...', 'Ready...'][left - 1] || 'Ready...', true);
      if (left <= 0) {
        R.ph = 'go'; R.t = 0; R.go = this.tick;
        R.players = this._eventPlayersNear(P, 40).filter(([, p]) => Math.hypot(p.x - T.x0, p.y - T.y) < 2.2).map(([h]) => h);   // (players at the start flag race too)
        if (ref) this._ponySay(ref, 'Go!', true);
      }
    } else if (R.ph === 'go' && R.t >= rules.go) { R.ph = 'rest'; R.t = 0; this._eventRaceDone(P, null); }
    else if (R.ph === 'done' && R.t >= rules.done) { R.ph = 'rest'; R.t = rules.done; }
    this._townsChanged();
  },
  /** Every tick of a race: the first across the finish line wins. */
  _eventFinish(P) {
    const R = P.race, T = this._eventTrack(P);
    for (const h of R.players || []) { const p = this.players[h]; if (p && p.x >= T.x1 && Math.abs(p.y - T.y) < 3) return this._eventRaceDone(P, h); }
    for (const id of R.lanes) { const a = this.animals.animals[id]; if (a && a.party === P.key && a.x >= T.x1 - 0.2) return this._eventRaceDone(P, id); }
  },
  _eventRaceDone(P, by) {
    const R = P.race;
    R.ph = by ? 'done' : 'rest'; R.t = 0; R.win = by;
    for (const id of R.lanes) { const a = this.animals.animals[id]; if (a) delete a.runF; }
    if (!by) return;
    R.wins[by] = (R.wins[by] || 0) + 1; P.score[by] = R.wins[by];
    const a = this.animals.animals[by], name = this.players[by] ? 'You' : a ? Stable.nameOf(a) : 'Somepony';
    if (a) this._ponySay(a, 'I won!', true);
    if (this.players[by]) {
      const inv = this.inventories[by];
      if (inv && ItemDefs[EVENT_RULES.ribbon] && inv.add(EVENT_RULES.ribbon, 1) === 0) this.inventoryRev[by]++;
      if (inv) { inv.add(EVENT_RULES.coin, EVENT_RULES.prize); this.inventoryRev[by]++; }
      this._notice(by, `\u{1F3C6} You won race ${R.n}! A Blue Ribbon and ${EVENT_RULES.prize} silver coins for you`);
    }
    for (const [h] of this._eventPlayersNear(P, PARTY.hear)) if (h !== by) this._notice(h, `\u{1F3C1} ${name} won race ${R.n}!`);
    this._townsChanged();
  },

  /* ---------------------------------------------------------------- Ice Skating Day */
  /** The rink: a circle of ice in the middle of the clearing. */
  _eventRink(P) { return { x: P.x, y: P.y, r: Math.max(1.8, (P.r || 4) * EVENT_RULES.skate.rink) }; },
  /** Once a second: laps round the rink's middle, for the ponies skating and for players on the ice (a whole turn round it is a lap). */
  _eventLaps(P, guests) {
    const K = this._eventRink(P), L = P.laps || (P.laps = {});
    const turn = (id, x, y) => {
      const d = Math.hypot(x - K.x, y - K.y);
      if (d > K.r + 0.9 || d < 0.4) { delete L[id]; return; }                                        // (off the ice, or standing in its middle: no lap)
      const ang = Math.atan2(y - K.y, x - K.x), q = L[id] || (L[id] = { a: ang, sum: 0 });
      let dA = ang - q.a; if (dA > Math.PI) dA -= 2 * Math.PI; if (dA < -Math.PI) dA += 2 * Math.PI;
      q.a = ang; q.sum += dA;
      if (Math.abs(q.sum) >= 2 * Math.PI) {                                                          // a lap, either way round
        q.sum -= Math.sign(q.sum) * 2 * Math.PI;
        P.score[id] = (P.score[id] || 0) + 1;
        if (this.players[id]) this._notice(id, `\u26F8\uFE0F Lap ${P.score[id]}!`);
        this._townsChanged();
      }
    };
    for (const a of guests) if (a.act === 'skate') turn(a.id, a.x, a.y);
    for (const [h, p] of this._eventPlayersNear(P, K.r + 2)) turn(h, p.x, p.y);
  },

  /* ---------------------------------------------------------------- Fishing Day: your own catch */
  /** A player caught a fish (FishingHandler): it counts for Fishing Day when they fish near it. */
  _eventFish(h) {
    const p = this.players[h];
    for (const P of Object.values(this.parties || {})) {
      if (P.event !== 'fishing_day' || P.phase !== 'party' || !p || Math.hypot(p.x - P.x, p.y - P.y) > EVENT_RULES.fishNear) continue;
      P.score[h] = (P.score[h] || 0) + 1;
      this._notice(h, `\u{1F3A3} That's ${P.score[h]} fish for the contest!`);
      this._townsChanged();
      return;
    }
  },

  /* ---------------------------------------------------------------- the end */
  /** Who did best (bunnies caught, races won, fish caught): [{ id, name, n, player }], best first. */
  _eventBoard(P) {
    return Object.entries(P.score || {}).map(([id, n]) => {
      const a = this.animals.animals[id], p = this.players[id];
      return { id, n, player: !!p, name: p ? (p.name || 'You') : a ? Stable.nameOf(a) : 'A pony' };
    }).filter(e => e.n > 0).sort((a, b) => b.n - a.n || (a.id < b.id ? -1 : 1));
  },
  /** The event is over: the bunnies go home, the winner is told, the prizes. */
  _eventEnd(P) {
    for (const id of P.bunnies || []) if (this.animals.animals[id]) this.animals.pickup(id);
    P.bunnies = [];
    const t = this._ensureTowns()[P.town], ev = Holidays.get(P.event);
    if (!t || !ev || P.phase !== 'party') return;
    const board = this._eventBoard(P), top = board[0], what = { bunny_day: 'bunnies caught', fishing_day: 'fish caught', game_day: 'races won', skating_day: 'laps skated' }[P.event];
    if (what && top) {
      if (this._townNote) this._townNote(t.id, `${ev.icon} ${ev.name}: ${top.name} did best with ${top.n} ${what}`);
      for (const [h] of this._eventPlayersNear(P, 80)) this._notice(h, `${ev.icon} ${ev.name} is over: ${top.id === h ? 'you' : top.name} did best with ${top.n} ${what}!`);
    } else for (const [h] of this._eventPlayersNear(P, 80)) this._notice(h, `${ev.icon} ${ev.name} is over. What a day!`);
    if (P.event === 'bunny_day' || P.event === 'fishing_day' || P.event === 'skating_day') for (const e of board) {   // a coin for every catch (or lap), and the ribbon for the best
      if (!e.player) continue;
      const inv = this.inventories[e.id];
      if (!inv) continue;
      inv.add(EVENT_RULES.coin, P.event === 'skating_day' ? Math.min(e.n, EVENT_RULES.skate.lapCoins) : e.n);
      if (e === top && ItemDefs[EVENT_RULES.ribbon]) inv.add(EVENT_RULES.ribbon, 1);
      this.inventoryRev[e.id]++;
      this._notice(e.id, `${ev.icon} ${e.n} silver coin${e.n === 1 ? '' : 's'} for your ${what}${e === top ? ', and the Blue Ribbon for doing best!' : ''}`);
    }
  },

  /** For the town's summary (townSystem.js): what the clients need to draw the event and list it. */
  _eventSummary(P) {
    const out = { id: P.event, x: P.x, y: P.y, r: P.r, phase: P.phase, deco: P.deco, venue: P.venue };
    if (P.bonus) out.bonus = 1;
    if (P.shore) out.shore = P.shore.map(s => [s[0], s[1], s[2], s[3]]);
    if (P.event === 'skating_day') out.rink = +this._eventRink(P).r.toFixed(2);
    if (P.race) out.race = { ph: P.race.ph, n: P.race.n, win: P.race.win ? (this.players[P.race.win] ? 'p:' + P.race.win : Stable.nameOf(this.animals.animals[P.race.win] || {})) : '' };
    out.board = this._eventBoard(P).slice(0, 5).map(e => [e.player ? 'p:' + e.id : e.name, e.n]);
    return out;
  },

  /** A guest pony at the event that a player can see (from _partyThink): where it goes and what it does. Returns true. */
  _eventThink(a, def, dt, P) {
    a.hurt = false;
    const rand = () => this._chatRand(), k = Birthdays._hash(a.id), R = Math.max(2, (P.r || 4) - 0.4);
    const ring = (f = 1) => { const ang = rand() * Math.PI * 2, d = (0.4 + rand() * 0.6) * R * f; return { x: P.x + Math.cos(ang) * d, y: P.y + Math.sin(ang) * d }; };
    const E = a.ev || (a.ev = { t: 0, x: P.x, y: P.y, st: '' });
    let goal = null, r = 0.25, act = '';
    switch (P.event) {
      case 'farm_day':                                                                                   // planting: from spot to spot round the green, digging at each
        if (E.t <= this.tick) { Object.assign(E, ring(), { t: this.tick + secondsToTicks(6 + rand() * 6) }); }
        goal = E; act = 'dig'; break;
      case 'ice_cream_day':                                                                              // to the cart for a cone, then off to eat it on the grass
        if (!E.st || (E.st === 'eat' && E.t <= this.tick)) { E.st = 'queue'; const ang = (k % 12) / 12 * Math.PI * 2; E.x = P.x + Math.cos(ang) * 1.1; E.y = P.y + Math.sin(ang) * 1.1; }
        goal = E; if (E.st === 'eat') act = 'cone';
        if (E.st === 'queue' && Math.hypot(a.x - E.x, a.y - E.y) < 1.1) { E.st = 'eat'; Object.assign(E, ring(1.2), { t: this.tick + secondsToTicks(30 + rand() * 30) }); a.belly = Math.min(100, (a.belly || 50) + 12); }
        break;
      case 'pizza_day': {                                                                                // a seat at the long table
        const seats = 10, i = k % seats, side = i % 2 ? 1 : -1, along = (Math.floor(i / 2) - 2) * 0.8;
        goal = { x: P.x + along + side * 0.3, y: P.y - along * 0.2 + side * 0.9 };
        act = 'pizza';                                                                                   // (once it is in its seat: below)
        break;
      }
      case 'bunny_day': {                                                                                // after the nearest bunny nobody else is chasing
        const A = this.animals.animals, chased = new Set(this._partyPonies().filter(o => o !== a && o.party === P.key && o.evChase).map(o => o.evChase));
        if ((!a.evChase || !A[a.evChase]) && !(a.evRest > this.tick)) {
          let best = null, bd = Infinity;
          for (const id of P.bunnies || []) { const b = A[id]; if (!b || chased.has(id)) continue; const d = Math.hypot(b.x - a.x, b.y - a.y); if (d < bd) { bd = d; best = id; } }
          a.evChase = best;
        }
        const b = a.evChase && A[a.evChase];
        if (b) { goal = { x: b.x, y: b.y }; r = 0; a.runF = EVENT_RULES.bunnyRun; }
        else { delete a.runF; if (E.t <= this.tick) Object.assign(E, ring(), { t: this.tick + secondsToTicks(4) }); goal = E; }
        break;
      }
      case 'game_day': {                                                                                 // racing in a lane, or cheering beside the track
        const Rc = P.race, T = this._eventTrack(P), lane = Rc ? Rc.lanes.indexOf(a.id) : -1;
        if (lane >= 0 && Rc.ph === 'line') { goal = { x: T.x0, y: T.lane(lane) }; r = 0.1; }
        else if (lane >= 0 && Rc.ph === 'go') { goal = { x: T.x1 + 1.5, y: T.lane(lane) }; r = 0; }
        else {
          if (!E.st) { E.st = 'cheer'; const side = k % 2 ? 1 : -1; E.x = P.x + ((k >> 3) % 7 - 3) * 0.7; E.y = P.y + side * (2.2 + (k >> 6) % 2 * 0.6); }
          goal = E;
          if (Math.hypot(a.x - E.x, a.y - E.y) < 0.5 && Rc && Rc.ph === 'go' && !(a.danceT > this.tick)) { a.dance = !a.dance; a.danceT = this.tick + secondsToTicks(2 + rand() * 3); }
          if (Rc && Rc.ph !== 'go' && a.dance) a.dance = false;
        }
        break;
      }
      case 'skating_day': {                                                                              // round and round the rink, with a cocoa break now and then
        const K = this._eventRink(P), Sk = EVENT_RULES.skate;
        if (!E.st || E.t <= this.tick) {
          const skate = E.st !== 'skate';
          E.st = skate ? 'skate' : 'rest'; E.t = this.tick + secondsToTicks(skate ? Sk.skateFor[0] + rand() * (Sk.skateFor[1] - Sk.skateFor[0]) : Sk.restFor[0] + rand() * (Sk.restFor[1] - Sk.restFor[0]));
          E.lane = K.r * (0.55 + (k % 5) * 0.09); E.dir = k % 3 ? 1 : -1;                               // (each skater its own ring, a few the other way round)
          if (!skate) { const ang = rand() * Math.PI * 2; E.x = K.x + Math.cos(ang) * (K.r + 1.1); E.y = K.y + Math.sin(ang) * (K.r + 1.1); a.belly = Math.min(100, (a.belly || 50) + 6); }
        }
        if (E.st === 'skate') {
          const ang = Math.atan2(a.y - K.y, a.x - K.x) + E.dir * Sk.lead;
          goal = { x: K.x + Math.cos(ang) * E.lane, y: K.y + Math.sin(ang) * E.lane }; r = 0;
          a.runF = a.runF || Sk.speed[0] + rand() * (Sk.speed[1] - Sk.speed[0]);
        } else { delete a.runF; goal = E; act = 'cocoa'; }
        break;
      }
      case 'fishing_day': {                                                                              // a place on the shore, facing the water
        const S = P.shore || [], i = S.length ? k % S.length : -1;
        if (i >= 0) { const s = S[i]; goal = { x: s[0], y: s[1] }; r = 0.05; a.fx = s[2]; a.fy = s[3]; }
        else goal = { x: P.x, y: P.y };
        act = 'fish';
        break;
      }
    }
    if (!goal) return true;
    const got = this._workWalk(a, def, goal.x, goal.y, r, dt);
    if (got !== false) {
      a.state = 'idle'; this.animals._steerAlong(a, 0, 0, 0);
      if (P.event === 'fishing_day' && a.fx !== undefined) a.facing = Math.atan2(a.fy, a.fx);
      else if (P.event !== 'bunny_day') a.facing = Math.atan2(P.y - a.y, P.x - a.x);
      if (got === null && goal === E) { E.x = a.x; E.y = a.y; }
    }
    let now = got !== false ? act : (P.event === 'ice_cream_day' && E.st === 'eat' ? 'cone' : '');
    if (P.event === 'skating_day' && E.st === 'skate') now = 'skate';                                 // (a skater glides along in its scarf)
    if (now === 'pizza' && !E.fed) { E.fed = 1; a.belly = Math.min(100, (a.belly || 50) + 18); }
    if (a.act !== now) { if (now) a.act = now; else delete a.act; }
    return true;
  }
});
