'use strict';
/* SERVER-SIDE - ponies TALK: a short line in a speech bubble over a pony's head (the lines: data/ponies/chatter.js). Added to GameServer.
 *   - when something happens to one of yours: fed, petted, told to follow or stay, called back, made your main pony, moved into a town, given a job,
 *     gentled (the systems that do those call _ponySay)
 *   - now and then on its own, when a player is near: what it is doing (its job), how it feels (hungry), the time of day, a bat raid
 *   - and two ponies standing together sometimes chat: a short conversation (2 or 3 lines, in turn) about whatever fits: who they are to each
 *     other, the job the other one does, the weather, the season, the hour, the town's news (a wedding, a birthday, a raid, dear food) (_chatPick)
 *   - WHERE IT IS decides what fits (_chatPlace): indoors a pony talks about the room, the furniture beside it and the weather through the
 *     window (never the stars or a nice day); outside, rain, snow and storms have their own lines, no stars at night behind clouds, and
 *     the sunset, the seasons and small talk are for fair weather.
 * A line goes out as a 'ponySay' event { id, text }; the client shows it above that pony for a few seconds (renderer.js _drawBubble). */
const CHATTER = {
  every: 1,                     // seconds between looks round
  near: 14,                     // tiles: only ponies this close to a player talk on their own (nobody hears the rest)
  quiet: [18, 45],              // seconds a pony stays quiet after it spoke (random in this range)
  chance: 0.06,                 // per look, the chance a pony with something to say says it
  chatRange: 3,                 // tiles: two ponies this close may chat
  chatChance: 0.25,             // when a pony speaks on its own beside another, the chance it is a chat instead
  reply: 2.2,                   // seconds before the answer
  bubble: 4,                    // seconds a line stays up (client)
  recent: 16                    // conversations remembered, so the same one is not heard again soon
};

Object.assign(GameServer.prototype, {
  /** Chatter has its own dice, so talk never changes what the world's random numbers do (herds, loot, raids...). */
  _chatRand() { if (!this.chatRng) this.chatRng = mulberry32(0x5eed ^ (this.tick | 0)); return this.chatRng(); },
  /** One line from the pony (a key of PonyChatter, or the text itself). Quiet for a while after. Returns the text. */
  _ponySay(a, what, force = false) {
    if (!a || typeof PonyChatter === 'undefined') return '';
    const list = PonyChatter[what], text = Array.isArray(list) ? list[Math.floor(this._chatRand() * list.length)] : String(what || '');
    if (!text) return '';
    if (!force && a.chatQuietT > this.tick) return '';
    a.chatQuietT = this.tick + secondsToTicks(CHATTER.quiet[0] + this._chatRand() * (CHATTER.quiet[1] - CHATTER.quiet[0]));
    this.pendingEvents.push({ type: 'ponySay', id: a.id, text, x: +a.x.toFixed(2), y: +a.y.toFixed(2), grid: gridOf(a) || undefined });
    return text;
  },

  /** Every second: ponies near a player may speak up, or chat with a pony beside them; queued answers are said. */
  _ponyChatterTick() {
    if (typeof PonyChatter === 'undefined') return;
    const queue = this.chatQueue || (this.chatQueue = []);
    for (let i = queue.length - 1; i >= 0; i--) {
      if (queue[i].at > this.tick) continue;
      const q = queue.splice(i, 1)[0], b = this.animals.animals[q.id];
      if (b) this._ponySay(b, q.text, true);
    }
    if (this.tick % secondsToTicks(CHATTER.every) !== 0) return;
    const humans = this.humanIds().map(id => this.players[id]).filter(p => p && !(p.hp <= 0));
    if (!humans.length) return;
    const ponies = Object.values(this.animals.animals).filter(a => a.owner && a.look && AnimalDefs[a.type] && AnimalDefs[a.type].pony && !a.stall && !a.inside && !a.captor
      && humans.some(p => sameGrid(p, a) && Math.hypot(p.x - a.x, p.y - a.y) < CHATTER.near));
    const night = this._workNight ? this._workNight() : false, hour = GameSettings.totalHours(this.tick) % 24;
    for (const a of ponies) {
      if (a.chatQuietT > this.tick || this._chatRand() > CHATTER.chance) continue;
      const friend = ponies.find(b => b !== a && sameGrid(a, b) && !(b.chatQuietT > this.tick) && Math.hypot(a.x - b.x, a.y - b.y) < CHATTER.chatRange);
      if (friend && this._chatRand() < CHATTER.chatChance) { this._chatConverse(a, friend); continue; }   // a little chat between two ponies
      this._ponySay(a, this._ponyMood(a, night, hour));
    }
  },

  /** Two ponies talk: the lines of a conversation that fits (_chatPick), said in turn, a few seconds apart. Returns the lines. */
  _chatConverse(a, b, given = null) {                                                                  // (given: the lines to say, from a party: partyFun.js)
    const lines = given || this._chatPick(a, b), queue = this.chatQueue || (this.chatQueue = []);
    if (!lines.length) return [];
    this._ponySay(a, lines[0], true);
    lines.slice(1).forEach((text, i) => queue.push({ id: (i % 2 ? a : b).id, text, at: this.tick + secondsToTicks(CHATTER.reply * (i + 1)) }));
    for (const x of [a, b]) x.chatQuietT = this.tick + secondsToTicks(CHATTER.reply * lines.length + CHATTER.quiet[0]);
    if (!a.work && !b.work && !(a.pAct && a.pAct.k !== 'chat') && !(b.pAct && b.pAct.k !== 'chat')) { a.facing = Math.atan2(b.y - a.y, b.x - a.x); b.facing = Math.atan2(a.y - b.y, a.x - b.x); }   // (they turn to each other)
    const recent = this.chatRecent || (this.chatRecent = []);
    recent.push(lines.tpl || lines[0]); if (recent.length > CHATTER.recent) recent.shift();   // (by its template: the same talk with other names is still the same talk)
    return lines;
  },
  /** What two ponies would talk about now (PonyTalk, data/ponies/chatter.js): every topic that fits, the ones about them and their day weighed
   *  above small talk, nothing said lately. Returns the lines, names filled in. */
  _chatPick(a, b) {
    if (typeof PonyTalk === 'undefined') { const p = PonyChatter.chats[Math.floor(this._chatRand() * PonyChatter.chats.length)]; return p.slice(); }
    const na = Stable.nameOf(a), nb = Stable.nameOf(b), out = [], add = (list, w, x = '', y = '') => { if (list) for (const l of list) out.push({ l, w, x, y }); };
    const bond = (a.pals || {})[b.id] || 0, rel = a.spouse === b.id ? 'married' : a.heart === b.id ? 'sweet' : typeof Friends !== 'undefined' ? (Friends.level(bond) || {}).id : '';
    const isKid = (k, p) => k.mother === p.id || k.father === p.id, young = k => typeof Family !== 'undefined' && Family.young(k, this.tick);   // (a parent and its foal: townFoals.js)
    if (isKid(b, a) && young(b) && PonyTalk.parent) add(PonyTalk.parent, 4);
    else if (isKid(a, b) && young(a) && PonyTalk.kid) add(PonyTalk.kid, 4);
    if (rel === 'married' || rel === 'sweet') add(PonyTalk[rel], 3);
    else if (rel === 'best') add(PonyTalk.best, 2.5);
    else if (rel === 'friend') add(PonyTalk.friends, 2);
    else if (a.town && b.town && bond < 1) add(PonyTalk.meet, 3);
    const hour = DayCycle.hourAt(this.tick), S = Seasons.at(this.tick), P = this._chatPlace(a), wet = P.rain || P.snow, open = !P.inside && !wet;   // (open: outside in fair weather)
    const lateNight = hour >= 21 || hour < 6;
    if (hour >= 6 && hour < 9) add(PonyTalk.morning, 1.5);
    else if (hour >= 18 && hour < 21 && open) add(PonyTalk.evening, 1.5);                       // (a sunset only where it can be seen)
    else if (lateNight) add(P.inside ? PonyTalk.insideNight : wet ? PonyTalk.nightDark : PonyTalk.night, 1.5);
    if (P.inside) { add(P.snow ? PonyTalk.insideSnow : P.rain ? PonyTalk.insideRain : PonyTalk.inside, 2); }
    else if (P.snow) add(PonyTalk.snow, 2); else if (P.rain) add(PonyTalk.rain, 2);
    if (open) add(PonyTalk[S.season.id], 1);
    if ((a.belly !== undefined && a.belly < 35) || (a.hunger !== undefined && a.hunger < 30)) add(PonyTalk.hungry, 2.5);
    const job = b.work && (this._jobNow ? this._jobNow(b.work) : b.work.job);
    if (job && PonyTalk.job[job]) add(PonyTalk.job[job], 2);
    const t = a.town && this._ensureTowns()[a.town.id], info = t && (this.map.townInfo || {})[t.id];
    if (t) {
      const all = Object.values(this.animals.animals).filter(x => x.town && x.town.id === t.id && x !== a && x !== b);
      const eng = all.find(x => x.wed && x.heart && this.animals.animals[x.heart]);
      if (eng) add(PonyTalk.wedding, 3, Stable.nameOf(eng), Stable.nameOf(this.animals.animals[eng.heart]));
      const P = this.parties && this.parties[t.id];
      if (P && !P.wedding && !P.festival && P.honorees.length) { const h = this.animals.animals[P.honorees[0]]; if (h && h !== a && h !== b) add(PonyTalk.birthday, 3, Stable.nameOf(h)); }
      const E = this.parties && this.parties['ev:' + t.id], hol = E && typeof Holidays !== 'undefined' && Holidays.get(E.event);   // a town event today (townEvents.js)
      if (hol && PonyTalk.holiday) add(PonyTalk.holiday, 3, hol.name);
      const exp = all.find(x => x.due && this.animals.animals[x.spouse]);                              // (a foal on the way, a new foal: townFoals.js)
      if (exp && PonyTalk.expecting) add(PonyTalk.expecting, 2.5, Stable.nameOf(exp), Stable.nameOf(this.animals.animals[exp.spouse]));
      const baby = all.find(x => x.mother && typeof Life !== 'undefined' && Life.stageOf(x, this.tick).id === 'foal' && this.animals.animals[x.mother] && this.animals.animals[x.mother] !== a && this.animals.animals[x.mother] !== b);
      if (baby && PonyTalk.newfoal) add(PonyTalk.newfoal, 1.5, Stable.nameOf(this.animals.animals[baby.mother]));
      const cp = all.find(x => x.heart && !x.wed && this.animals.animals[x.heart]);
      if (cp) add(PonyTalk.couple, 1.2, Stable.nameOf(cp), Stable.nameOf(this.animals.animals[cp.heart]));
      if (info && info.market && info.market.factor >= 1.5) add(PonyTalk.dear, 2);
      if (this.raids && Object.values(this.raids.live || {}).some(r => r && r.town === t.id)) add(PonyTalk.raid, 3);
    }
    if (open) add(PonyChatter.chats, 0.6);                                                       // (small talk about nice days and races: outdoors, fair weather)
    const recent = new Set(this.chatRecent || []), fresh = out.filter(c => !recent.has(c.l[0])), pool = fresh.length ? fresh : out;
    let r = this._chatRand() * pool.reduce((n, c) => n + c.w, 0), pick = pool[pool.length - 1];
    for (const c of pool) { r -= c.w; if (r <= 0) { pick = c; break; } }
    const callB = typeof Family !== 'undefined' ? (isKid(a, b) ? Family.call(b) : Family.call(a)) : '';   // (what a young pony calls its parent: Mom or Dad)
    const fill = text => text.replace(/\{c\}/g, callB).replace(/\{a\}/g, na).replace(/\{b\}/g, nb).replace(/\{x\}/g, pick.x).replace(/\{y\}/g, pick.y);
    return Object.assign(pick.l.map(fill), { tpl: pick.l[0] });                                                                       // ({a} is always the pony who began, {b} the other)
  },

  /** What a pony would talk about right now (a key of PonyChatter). */
  _ponyMood(a, night, hour) {
    if (a.fighting) return 'raid';
    if (a.hunger !== undefined && a.hunger < 30) return 'hungry';
    if (a.work) { const j = (this._jobNow ? this._jobNow(a.work) : a.work.job); if (PonyChatter[j] && this._chatRand() < 0.7) return j; }
    const P = this._chatPlace(a), wet = P.rain || P.snow;
    if (P.inside) {                                                                          // indoors: the room, the things in it, the weather through the window
      const near = P.near && PonyChatter.near && PonyChatter.near[P.near];
      if (near && this._chatRand() < 0.55) return near[Math.floor(this._chatRand() * near.length)];
      return P.storm ? 'insideStorm' : P.snow ? 'insideSnow' : P.rain ? 'insideRain' : night ? 'insideNight' : 'inside';
    }
    if (P.storm) return 'storm';
    if (night) return wet ? 'nightDark' : 'night';                                           // (no stars behind the clouds)
    if (hour >= 6 && hour < 9 && this._chatRand() < 0.5) return wet ? 'morningWet' : 'morning';
    if (wet) return P.snow ? 'snow' : 'rain';                                                // (never "Nice day" in the rain)
    return 'idle';
  },
  /** Where a pony is, for what it says: { inside, rain, snow, storm, near } (near: the id of a piece of furniture beside it, indoors). */
  _chatPlace(a) {
    const g = typeof Grids !== 'undefined' && gridOf(a) ? Grids.parse(gridOf(a)) : null, w = (this.weather && this.weather.target) || {};
    const out = { inside: !!(a.inside || (g && g.kind !== 'roundup')), rain: (w.rain || 0) > 0.2, snow: (w.snow || 0) > 0.2, storm: (w.lightning || 0) > 0, near: '' };
    if (out.inside && gridOf(a) && this.grids) {
      const map = this.grids.of(a), L = map && map.plan && map.plan.layout;
      let best = 1.6;
      if (L && L.furniture) for (const f of L.furniture) {
        const dx = Math.max(f.x - a.x, 0, a.x - (f.x + (f.w || 1))), dy = Math.max(f.y - a.y, 0, a.y - (f.y + (f.h || 1))), d = Math.hypot(dx, dy);
        if (d < best && PonyChatter.near && PonyChatter.near[f.id]) { best = d; out.near = f.id; }
      }
    }
    return out;
  }
});
