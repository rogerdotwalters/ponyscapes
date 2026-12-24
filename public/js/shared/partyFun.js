'use strict';
/* SHARED (server) - WHAT EVERYPONY DOES AT A PARTY (partySystem.js), and what a player can do there. Where things stand: PartyLayout (partyLayout.js).
 *   ACTIVITIES     every guest goes from one thing to the next, a little while each: dancing on the dance floor, sitting down at a table to eat
 *                  (cake, cupcakes, punch, cookies, pie... it holds what it eats), playing a game (ring toss, the piñata, the beanbag toss), or
 *                  going off with another guest to chat. A wedding couple stays under the arch.
 *   CONVERSATIONS  guests talk to each other about the party: the cake, the games, the food, the birthday pony, the place it is held (PonyTalk
 *                  party*, data/ponies/chatter.js); at a town event, about the day. Only while a player is near enough to hear.
 *   A PLAYER       stand at a game a moment to play it (a treat the first time you win), and help yourself at a table of food (once a party). */
const PARTY_FUN = { actFor: [12, 26], chat: 0.1, eventChat: 0.06, chatNear: 2.4, play: 2, reach: 1.15 };
const PARTY_FOOD_ACT = Object.freeze({ cupcakes: 'cupcake', muffins: 'cupcake', cake: 'cake', punch: 'punch', cookies: 'cookie', candy: 'cookie', pie: 'pie', sandwiches: 'sandwich', fruit: 'apple', salad: 'apple', icecream: 'cone' });
const PARTY_FOOD_ITEM = Object.freeze({ cupcakes: 'cupcake', muffins: 'blueberry_muffin', cake: 'cake_slice', punch: 'apple_cider', cookies: 'sugar_cookie', candy: 'sugar_cookie', pie: 'apple_pie', sandwiches: 'apple', fruit: 'apple', salad: 'apple', icecream: 'ice_cream' });

Object.assign(GameServer.prototype, {
  /** Is a player near enough to this party to hear it? */
  _partyHeard(P) { return this.humanIds().some(h => { const p = this.players[h]; return p && gridOf(p) === (P.grid || '') && Math.hypot(p.x - P.x, p.y - P.y) < PARTY.hear; }); },

  /** Once a second of a party: each guest that is done with what it was doing picks something new; two who went off to chat talk once they meet. */
  _partyActs(P, guests) {
    const L = PartyLayout.of(P), now = this.tick, rand = () => this._chatRand(), chairs = new Set(), games = {};
    const free = b => !b.pAct || b.pAct.until <= now, fixed = b => P.wedding && b.partyHonor;
    for (const a of guests) { const t = a.pAct; if (!t || t.until <= now) continue; if (t.k === 'eat') chairs.add(t.i); if (t.k === 'game') games[t.i] = (games[t.i] || 0) + 1; }
    for (const a of guests) {
      if (fixed(a) || !free(a) || a.party !== (P.key || P.town)) continue;
      const opts = [['dance', P.grid ? (P.music || 1) : 3]];                                           // (the Music Box: homeModules.js)
      const ch = L.chairs.map((c, i) => i).filter(i => !chairs.has(i));
      if (ch.length) opts.push(['eat', a.partyHonor ? 4 : 3]);
      const gs = P.festival ? [] : L.games.map((g, i) => i).filter(i => (games[i] || 0) < L.games[i].spots.length);
      if (gs.length) opts.push(['game', 2.5]);
      const pal = guests.find(b => b !== a && (free(b) || b.pAct.k === 'dance') && !fixed(b) && b.party === a.party);   // (a dancer can be called over too, so chats happen)
      if (pal) opts.push(['chat', 2]);
      const room = P.homeParty && this._homeRoomFor ? this._homeRoomFor(P, guests) : null;            // (off into the Sunroom or the Playroom built onto the home: homeModules.js)
      if (room) opts.push(['room', 2.5]);
      let r = rand() * opts.reduce((n, o) => n + o[1], 0), k = opts[0][0];
      for (const [id, w] of opts) { r -= w; if (r <= 0) { k = id; break; } }
      const until = now + secondsToTicks(PARTY_FUN.actFor[0] + rand() * (PARTY_FUN.actFor[1] - PARTY_FUN.actFor[0]));
      delete a.act; a.dance = false;
      if (k === 'room') { a.pAct = { k, room: room.room, i: room.i, until }; continue; }
      if (k === 'eat') { const i = ch[Math.floor(rand() * ch.length)]; chairs.add(i); a.pAct = { k, i, until }; }
      else if (k === 'game') { const i = gs[Math.floor(rand() * gs.length)], s = games[i] || 0; games[i] = s + 1; a.pAct = { k, i, s, until }; }
      else if (k === 'chat') {
        const ang = rand() * Math.PI * 2, d = rand() * (P.grid ? 0.8 : Math.min(5, P.r || 5) * 0.5);
        let x = P.x + Math.cos(ang) * d, y = P.y + Math.sin(ang) * d + (P.grid ? 0 : 0.8);
        if (P.grid) { x = Math.max(P.x - (P.w || 3) + 1, Math.min(P.x + (P.w || 3) - 1.9, x)); y = Math.max(P.y - (P.h || 2.5) + 1, Math.min(P.y + (P.h || 2.5) - 1.4, y)); }
        a.pAct = { k, x, y, pal: pal.id, until, lead: true };
        pal.pAct = { k, x: x + 0.85, y: y + 0.35, pal: a.id, until }; delete pal.act; pal.dance = false;
      } else { a.pAct = { k: 'dance', until }; a.dance = true; }
    }
    for (const a of guests) {                                                                          // two who went off to chat have met: they talk
      const t = a.pAct;
      if (!t || t.k !== 'chat' || !t.lead || t.talked || t.until <= now) continue;
      const b = this.animals.animals[t.pal];
      if (!b || !b.pAct || b.pAct.pal !== a.id) { t.until = now; continue; }
      if (Math.hypot(a.x - t.x, a.y - t.y) < 0.8 && Math.hypot(b.x - b.pAct.x, b.y - b.pAct.y) < 0.8) { t.talked = true; if (this._partyHeard(P)) this._chatConverse(a, b, this._partyTalk(P, a, b)); }
    }
  },

  /** A guest busy at the party (a.pAct): to its chair, its game, its friend or the dance floor, and once there it eats, plays, listens or dances. */
  _partyActThink(a, def, dt, P) {
    const t = a.pAct, L = PartyLayout.of(P);
    if (t.k === 'room') return this._homeRoomThink(a, def, dt, P);
    let x, y, face = null, act = null;
    if (t.k === 'eat') {
      const c = L.chairs[t.i]; if (!c) { t.until = this.tick; return false; }
      x = c.x; y = c.y; face = c.face;
      let tb = null, bd = Infinity; for (const f of L.food) { const d = Math.hypot(f.x - c.x, f.y - c.y); if (d < bd) { bd = d; tb = f; } }
      act = (tb && PARTY_FOOD_ACT[tb.food]) || 'cupcake';
    } else if (t.k === 'game') {
      const g = L.games[t.i]; if (!g) { t.until = this.tick; return false; }
      [x, y] = g.spots[t.s % g.spots.length]; face = Math.atan2(g.y - y, g.x - x); act = PARTY_GAMES[g.game].act;
    } else if (t.k === 'chat') {
      x = t.x; y = t.y; const b = this.animals.animals[t.pal]; face = b ? Math.atan2(b.y - y, b.x - x) : null;
    } else {
      const D = L.dance || { x: P.x, y: P.y, r: 2 }, h = Birthdays._hash(a.id), ang = (h % 360) * Math.PI / 180, r = D.r * (0.3 + ((h >> 9) % 100) / 140);
      x = D.x + Math.cos(ang) * r; y = D.y + Math.sin(ang) * r;
    }
    a.hurt = false;
    const got = this._workWalk(a, def, x, y, 0.1, dt);
    if (got === false) { if (a.act) delete a.act; return true; }
    a.state = 'idle'; this.animals._steerAlong(a, 0, 0, 0);
    if (face !== null) a.facing = face;
    if (act && a.act !== act) a.act = act;
    if (got === null) t.until = this.tick;                                                             // (it could not get there: something else, then)
    return true;
  },

  /** Now and then two guests standing near each other have a conversation about the party (or the town event). */
  _partyChat(P, guests) {
    if (guests.length < 2 || this._chatRand() > (P.event ? PARTY_FUN.eventChat : PARTY_FUN.chat) * (P.cozy || 1) || !this._partyHeard(P)) return null;
    const a = guests[Math.floor(this._chatRand() * guests.length)];
    if (a.chatQuietT > this.tick) return null;
    let b = null, bd = PARTY_FUN.chatNear;
    for (const g of guests) { if (g === a || g.chatQuietT > this.tick || !sameGrid(a, g)) continue; const d = Math.hypot(g.x - a.x, g.y - a.y); if (d < bd) { bd = d; b = g; } }
    if (!b) return null;
    const lines = this._partyTalk(P, a, b);
    return lines.length ? this._chatConverse(a, b, lines) : null;
  },
  /** What two guests say to each other at this party: every topic that fits (PonyTalk party*), weighed, nothing said lately; names filled in. */
  _partyTalk(P, a, b) {
    const T = typeof PonyTalk !== 'undefined' ? PonyTalk : {}, out = [], add = (list, w, x = '') => { if (list) for (const l of list) out.push({ l, w, x }); };
    const hon = P.honorees.map(i => this.animals.animals[i]).filter(Boolean), hn = Birthdays.names(hon.map(h => Stable.nameOf(h)));
    if (P.event) { const ev = typeof Holidays !== 'undefined' && Holidays.get(P.event); add(T.eventTalk && T.eventTalk[P.event], 3); add(T.holiday, 1, ev ? ev.name : ''); }
    else if (P.festival) add(T.festivalTalk, 3);
    else if (P.homeParty) { add(T.homeParty, 3, P.hostName || 'you'); add(T.partyFood, 1.5); add(T.partyGames, 1.5); add(T.partyFun, 1.5); }
    else {
      if (P.wedding) add(T.weddingTalk, 3, hn);
      else if (a.partyHonor) add(T.partyHonor, 3);
      else if (b.partyHonor) add(T.partyToHonor, 3);
      else add(T.partyGuest, 2.5, hn);
      add(T.partyFood, 1.5); add(T.partyGames, 1.5); add(T.partyFun, 1);
    }
    add(T['partyAt_' + (P.venue || 'square')], 2, P.hostName || hn);
    if (!out.length) return [];
    const recent = new Set(this.chatRecent || []), fresh = out.filter(c => !recent.has(c.l[0])), pool = fresh.length ? fresh : out;
    let r = this._chatRand() * pool.reduce((n, c) => n + c.w, 0), pick = pool[pool.length - 1];
    for (const c of pool) { r -= c.w; if (r <= 0) { pick = c; break; } }
    const fill = s => s.replace(/\{a\}/g, Stable.nameOf(a)).replace(/\{b\}/g, Stable.nameOf(b)).replace(/\{x\}/g, pick.x);
    return Object.assign(pick.l.map(fill), { tpl: pick.l[0] });
  },

  /** Players at the party: one standing at a game plays it (a treat the first time); one at a table of food helps themselves (once a party). */
  _partyPlay(P, near) {
    if (P.festival) return;
    const L = PartyLayout.of(P), played = P.played || (P.played = {});
    const give = (h, item) => { const inv = this.inventories[h]; if (!ItemDefs[item]) item = 'sugar_cookie'; if (inv && inv.add(item, 1) === 0) { this.inventoryRev[h]++; return ItemDefs[item].name; } return ''; };
    for (const [h, p] of near) {
      L.games.forEach((g, i) => {
        const k = h + ':g' + i;
        if (played[k] === true) return;
        const at = Math.hypot(p.x - g.x, p.y - g.y) < 1.4 || g.spots.some(([x, y]) => Math.hypot(p.x - x, p.y - y) < PARTY_FUN.reach);
        if (!at) { if (played[k]) played[k] = 0; return; }
        played[k] = (played[k] || 0) + 1;
        if (played[k] < PARTY_FUN.play) return;
        played[k] = true;
        const G = PARTY_GAMES[g.game], got = give(h, G.prize);
        this._notice(h, `${G.icon} ${G.win}${got ? ` You won a ${got}!` : ''}`);
        const fan = Object.values(this.animals.animals).find(a => a.party === (P.key || P.town) && sameGrid(a, p) && Math.hypot(a.x - p.x, a.y - p.y) < 4);
        if (fan) this._ponySay(fan, ['Great shot!', 'Wow, you\'re good at this!', 'Hooray!', 'My turn next!'][Math.floor(this._chatRand() * 4)], true);
      });
      if (!played[h + ':food']) {
        const t = L.food.find(f => Math.hypot(p.x - f.x, p.y - f.y) < 1.25);
        if (t) { played[h + ':food'] = true; const got = give(h, PARTY_FOOD_ITEM[t.food] || 'sugar_cookie'); if (got) this._notice(h, `\u{1F37D}\uFE0F You helped yourself to ${/^[AEIOU]/i.test(got) ? 'an' : 'a'} ${got}. Yum!`); }
      }
    }
  }
});
