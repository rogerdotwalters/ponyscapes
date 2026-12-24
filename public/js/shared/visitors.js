'use strict';
/* SHARED (server) - MAIN CHARACTERS COME TO FIND YOU. Now and then a main character walks up to a player who is out in the world, says hello and
 * waits by them with a star over their head; talk to them for an adventure. Only ONE visitor at a time in the whole world (Spike counts:
 * spikeVisits.js), never during an adventure, and never on top of another pony.
 *   NEEDS FIRST. Before any fun visit, the towns and kingdoms are checked (the nearest town to the player first). A town in need sends somepony
 *   with a HELP quest, made for that town and that need:
 *     granary   its Granary is nearly empty, or its ponies are hungry   -> Granny Smith: gather berries and apples, then fill the Granary
 *     apples    its Granary has hardly any apples                      -> Applejack: shake the old tree for a hidden stash of apples, bring them in
 *     build     a building project there is waiting for materials      -> Big Mac: gather planks and rocks, bring them to the building site
 *     wood      its Wood Stockpile is nearly empty                     -> Zecora: gather planks in the forest, stock the pile
 *     stone     its Stone Stockpile is nearly empty                    -> Starlight Glimmer: gather rocks, stock the pile
 *     sad       its ponies are unhappy                                 -> Cheerilee: pick flowers and put on a show; the town is cheerful for a day
 *   (somepony else, if that one is not in this world). Needs come round sooner than fun visits; the same need in the same town waits a while
 *   before it is asked again. With nothing needed, Spike comes, or another main character with the next part of their story.
 *   A visitor stays a few minutes; nobody talks to them and they say bye and go home. Their adventure starts and ends where they found you.
 * Nothing here is saved. */
const VISIT = Object.freeze({
  first: [120, 240], needEvery: [180, 300], funEvery: [420, 780], stay: 240, near: 1.8, from: 7, walk: 2.3, again: 900,
  givers: Object.freeze({ granary: ['granny_smith', 'big_mac', 'applejack'], apples: ['applejack', 'apple_bloom', 'big_mac'], build: ['big_mac', 'applejack', 'starlight_glimmer'],
    wood: ['zecora', 'big_mac', 'applejack'], stone: ['starlight_glimmer', 'scootaloo', 'big_mac'], sad: ['cheerilee', 'sweetie_belle', 'apple_bloom'] }),
  low: Object.freeze({ wood: 20, stone: 15 }), sad: 45, cheerDays: 1, cheer: 12,
});

Object.assign(GameServer.prototype, {
  _visitRand(r) { return r[0] + this.rng() * (r[1] - r[0]); },
  /** Called every tick (gameServer.js), after Spike's own tick. */
  _visitTick() {
    const V = this.visits || (this.visits = { t: this._visitRand(VISIT.first), cur: null, asked: {} });
    if (V.cur) { this._visitStep(V.cur); return; }
    if (this._spikeHere() || (this.spike && this.spike.visit) || this.adventures.cur) return;   // (one visitor at a time; never during an adventure)
    if ((V.t -= TICK_DT) > 0) return;
    const came = this._visitCome();
    V.t = came === 'need' ? this._visitRand(VISIT.needEvery) : came ? this._visitRand(VISIT.funEvery) : 30;
  },

  /* ---------------------------------------- who comes ---------------------------------------- */
  /** Somepony comes to a player out in the world: a town's need first, else Spike or a main character with their story. 'need' | 'fun' | ''. */
  _visitCome(forId, opts = {}) {
    const ids = (forId ? [forId] : this.humanIds()).filter(id => { const p = this.players[id]; return p && !gridOf(p) && !p.asleep && !p.boat && !(p.down > 0); });
    if (!ids.length || this.adventures.cur || (this.visits && this.visits.cur) || (this.spike && this.spike.visit)) return '';
    const pid = ids[Math.floor(this.rng() * ids.length)], p = this.players[pid];
    const need = opts.fun ? null : this._visitNeed(p);
    if (need) {
      const n = VISIT.givers[need.kind].map(g => this.npcs.npcs['n_' + g]).find(n => n && !n.adv && !n.away);
      if (n) { this.visits.asked[need.key] = this.tick; return this._visitBring(n, pid, this._helpQuest(need, n)) ? 'need' : ''; }
    }
    if (opts.need) return '';
    const fun = Adventures.givers().filter(g => g !== 'spike' && Adventures.story(g).length).map(g => this.npcs.npcs['n_' + g]).filter(n => n && !n.adv && !n.away);
    if (this._spikeNpc() && (this.rng() < 0.4 || !fun.length)) return this._spikeCome(pid) ? 'fun' : '';
    if (!fun.length) return '';
    const keen = fun.filter(n => Adventures.next(n.def.id, this.adventures.done)), pool = keen.length ? keen : fun;
    return this._visitBring(pool[Math.floor(this.rng() * pool.length)], pid, null) ? 'fun' : '';
  },

  /** What a town needs most, the town nearest the player first: { kind, key, town, ... } or null. */
  _visitNeed(p) {
    const towns = Object.values(this._ensureTowns ? this._ensureTowns() : this.map.towns || {}).sort((a, b) => Math.hypot(a.x - p.x, a.y - p.y) - Math.hypot(b.x - p.x, b.y - p.y));
    const asked = (this.visits && this.visits.asked) || {}, fresh = k => !asked[k] || (this.tick - asked[k]) * TICK_DT > VISIT.again;
    for (const t of towns) {
      const piles = Stockpiles.keysNear(this.map, t.x, t.y, t.r).filter(k => Stockpiles.resourceAt(this.map, k) === 'produce');
      const ponies = this._needsResidents ? this._needsResidents(t) : [], hungry = ponies.filter(a => a.belly !== undefined && a.belly < NEEDS.hungry).length;
      if (piles.length) {
        let food = 0, apples = 0;
        for (const k of piles) for (const [i, c] of Object.entries(this.map.stockpiles[k].items)) { if (!TownNeeds.edible(i)) continue; food += c; if (ItemDefs[i].apple || /apple$/.test(i)) apples += c; }
        if ((food < Math.max(12, ponies.length * 3) || hungry) && fresh(t.id + ':granary')) return { kind: 'granary', key: t.id + ':granary', town: t, pile: piles[0], food, want: Math.max(24, ponies.length * 6) - food };
        if (apples < Math.max(6, ponies.length * 2) && fresh(t.id + ':apples')) return { kind: 'apples', key: t.id + ':apples', town: t, pile: piles[0], want: Math.max(12, ponies.length * 4) - apples };
      }
      for (const [key, pr] of Object.entries(this.map.projects || {})) {
        const s = StructureDefs[pr.type] && StructureDefs[pr.type].size || [1, 1], x = pr.tx + s[0] / 2, y = pr.ty + s[1] / 2;
        if (Math.hypot(x - t.x, y - t.y) > t.r || !Object.keys(Projects.missing(pr)).length || !fresh(t.id + ':build:' + key)) continue;
        return { kind: 'build', key: t.id + ':build:' + key, town: t, project: key, name: StructureDefs[pr.type].name };
      }
      for (const res of ['wood', 'stone']) {                                                   // the wood and stone piles
        const ks = Stockpiles.keysNear(this.map, t.x, t.y, t.r).filter(k => Stockpiles.resourceAt(this.map, k) === res); if (!ks.length) continue;
        const have = ks.reduce((n, k) => n + Object.values(this.map.stockpiles[k].items).reduce((m, c) => m + c, 0), 0);
        if (have < VISIT.low[res] && fresh(t.id + ':' + res)) return { kind: res, key: t.id + ':' + res, town: t, pile: ks[0], want: VISIT.low[res] * 2 - have };
      }
      if (ponies.length && fresh(t.id + ':sad') && !this._visitCheered(t)) {                     // sad ponies
        const sum = this._townSummary ? (this._townSummary()[t.id] || {}) : {};
        if (sum.happy !== undefined && sum.happy < VISIT.sad) return { kind: 'sad', key: t.id + ':sad', town: t };
      }
    }
    return null;
  },

  /** A help quest for one town's need, told by pony `n` (an adventure made on the spot: adventureSystem.js runs it; never saved). */
  _helpQuest(need, n) {
    const t = need.town, town = t.name, by = n.def.id;
    const base = { giver: by, chapter: 1, help: true, town: t.id, reward: { coins: 45, items: [['cupcake', 1]], friendship: 8 } };
    if (need.kind === 'granary') {
      const want = Math.max(12, Math.min(60, need.want)), berries = Math.ceil(want / 2), apples = want - berries;
      return Object.assign(base, { id: 'help_granary', icon: '\u{1F33E}', title: `Fill ${town}\u2019s Granary`,
        ask: `Oh my! The Granary in ${town} is nearly empty, and the ponies there are getting hungry. Will you help me gather food for them?`,
        steps: [
          { do: 'go', to: 'meadows', say: 'Berries grow out in the meadows. Follow me!' },
          { do: 'find', look: 'berry', count: [4, 5], say: 'Pick the berries! Walk into them!', got: ['A berry!', 'Juicy!', 'Another one!', 'So many!', 'Lovely!'] },
          { do: 'find', look: 'apple', count: [3, 4], say: 'And some apples too!', got: ['An apple!', 'Crunchy!', 'Nice and red!', 'Got it!'] },
          { do: 'stock', pile: need.pile, items: [['blueberry', berries], ['apple', apples]], say: `Now let\u2019s carry it all to ${town}!`, done: `The Granary is full again! Nopony in ${town} will be hungry now.` },
          { do: 'end' }],
        thanks: `Thank you, sugarcube! ${town} has plenty to eat now.` });
    }
    if (need.kind === 'apples') {
      const want = Math.max(10, Math.min(50, need.want));
      return Object.assign(base, { id: 'help_apples', icon: '\u{1F34E}', title: `A Stash of Apples for ${town}`,
        ask: `${town} has run out of apples! But I know a secret: there\u2019s a hidden stash of apples in the orchard. Will you help me find it?`,
        steps: [
          { do: 'go', to: 'orchard', say: 'To the orchard! Follow me!' },
          { do: 'use', look: 'tree', by, say: 'This old tree! The stash is up in its branches!', act: 'Buck! Shake, shake... the hidden stash comes tumbling down!' },
          { do: 'find', look: 'apple', count: [5, 6], say: 'Apples everywhere! Pick them all up!', got: ['One!', 'Two!', 'Shiny!', 'So red!', 'Yum!', 'All of them!'] },
          { do: 'stock', pile: need.pile, items: [['apple', want]], say: `Let\u2019s bring the apples to ${town}!`, done: `Apples for everypony in ${town}!` },
          { do: 'end' }],
        thanks: `Yeehaw! ${town} has apples again, thanks to you!` });
    }
    if (need.kind === 'wood' || need.kind === 'stone') {
      const wood = need.kind === 'wood', want = Math.max(10, Math.min(60, need.want));
      return Object.assign(base, { id: 'help_' + need.kind, icon: wood ? '\u{1FAB5}' : '\u{1FAA8}', title: wood ? `Wood for ${town}` : `Stones for ${town}`,
        ask: wood ? `The builders of ${town} have no wood left. The forest shares its wood with friends who ask. Will you come?` : `${town} has run out of stone! I know where the good rocks are. Help me carry them?`,
        steps: [
          { do: 'go', to: wood ? 'forest' : 'meadows', say: wood ? 'To the forest! Follow me.' : 'The rocks are out in the meadows. This way!' },
          { do: 'find', look: wood ? 'plank' : 'rock', count: [5, 6], say: wood ? 'Fallen wood! Pick it up!' : 'Pick up the rocks!', got: ['One!', 'Strong!', 'Another!', 'Good one!', 'Nearly there!', 'All done!'] },
          { do: 'stock', pile: need.pile, items: wood ? [['plank', Math.ceil(want / 2)], ['log', Math.floor(want / 2)]] : [['stone', want]], say: `Let\u2019s bring it all to ${town}!`, done: wood ? `A big pile of wood! The builders of ${town} can build again.` : `Lots of stone for ${town}!` },
          { do: 'end' }],
        thanks: wood ? `Thank you, friend. The town will grow strong.` : `Wonderful work! ${town} thanks you.` });
    }
    if (need.kind === 'sad') {
      return Object.assign(base, { id: 'help_sad', icon: '\u{1F490}', title: `Cheer Up ${town}`,
        ask: `The ponies of ${town} are feeling sad. Let\u2019s pick flowers and put on a show to cheer them up! Will you help?`,
        steps: [
          { do: 'go', to: 'meadows', say: 'Flowers grow in the meadows. Let\u2019s go!' },
          { do: 'find', look: 'flower', count: [4, 5], say: 'Pick the prettiest flowers!', got: ['A tulip!', 'So pretty!', 'Smells nice!', 'A pink one!', 'Perfect!'] },
          { do: 'use', look: 'stage', by, say: 'Here is a stage. Time for the show!', act: 'La la la! Everypony is clapping and smiling!' },
          { do: 'cheer', town: t.id, say: `Let\u2019s give the flowers to the ponies of ${town}!`, done: `Look at all the happy faces in ${town}!` },
          { do: 'end' }],
        thanks: `You made a whole town smile. That is the best thing a pony can do!` });
    }
    const pr = this.map.projects[need.project], miss = Projects.missing(pr), wood = ['plank', 'log', 'rope'].some(i => miss[i]);
    return Object.assign(base, { id: 'help_build', icon: '\u{1F528}', title: `Finish the ${need.name}`,
      ask: `The ${need.name} in ${town} can\u2019t be finished. The builders ran out of supplies! Will you help me get them?`,
      steps: [
        { do: 'go', to: wood ? 'forest' : 'meadows', say: wood ? 'We need wood. To the forest!' : 'We need rocks. Follow me!' },
        { do: 'find', look: wood ? 'plank' : 'rock', count: [4, 5], say: wood ? 'Pick up the planks!' : 'Pick up the rocks!', got: ['One!', 'Strong!', 'Another!', 'Heavy!', 'That\u2019s plenty!'] },
        { do: 'find', look: wood ? 'rock' : 'plank', count: [2, 3], say: 'A few more supplies!', got: ['Got it!', 'Nice!', 'Done!'] },
        { do: 'supply', project: need.project, say: `Now we carry it all to the ${need.name}!`, done: `Eeyup. Everything the builders need. They can finish the ${need.name} now!` },
        { do: 'end' }],
      thanks: `Eeyup. Thank you, friend. ${town} will be proud.` });
  },

  /* ---------------------------------------- a visit ---------------------------------------- */
  /** Pony `n` comes to player `pid` (with a help quest, or null for their own story). */
  _visitBring(n, pid, quest) {
    const p = this.players[pid]; if (!n || !p) return false;
    const spot = this._visitSpot(p, VISIT.near), start = this._visitSpot(p, VISIT.from);
    this.adventures.leaving = this.adventures.leaving.filter(l => l.id !== n.id);
    this.adventures._grab(n);                                                     // (out of their day: the village clock leaves them be)
    if (Math.hypot(n.x - p.x, n.y - p.y) > 14 || !this.adventures._seen(n)) { n.x = start.x; n.y = start.y; }     // (from far away: they walk up from a little way off)
    this.visits.cur = { id: n.id, by: pid, quest, home0: { x: n.home.x, y: n.home.y }, spot, stay: VISIT.stay, said: false };
    n.home = { x: spot.x, y: spot.y };
    this.npcs.speak(n, quest ? `Oh! There you are! ${this._visitTownName(quest)} needs your help!` : 'Hi there! Want to go on an adventure with me?');
    this._notice(pid, quest ? `${quest.icon} ${n.name} came to find you: ${this._visitTownName(quest)} needs help! Tap ${n.name}!` : `\u{1F5FA}\uFE0F ${n.name} came to find you! Tap them for an adventure.`);
    this.adventures._changed();
    return true;
  },
  /** Is this town cheerful from a show (a 'sad' help quest) right now? */
  _visitCheered(t) { const c = this.townCheer && this.townCheer[t.id]; return !!c && c > this.tick; },
  _visitTownName(q) { const t = (this.map.towns || {})[q.town]; return t ? t.name : 'A town'; },
  _visitStep(V) {
    const n = this.npcs.npcs[V.id];
    if (!n) { this.visits.cur = null; this.adventures._changed(); return; }
    const c = this.adventures.cur;
    if (c && c.lead === n.id) { V.started = true; return; }                       // their adventure is on (adventureSystem.js moves them)
    if (V.started) { this._visitEnd(); return; }                                  // (it is over: _visitRestore has sent them home)
    if (n.sayT > 0 && (n.sayT -= TICK_DT) <= 0) { n.say = ''; n.sayT = 0; }
    const by = this.players[V.by];
    if (!by || gridOf(by) || (V.stay -= TICK_DT) <= 0) { this.npcs.speak(n, 'Bye bye! See you soon!'); this._visitEnd(); return; }
    if (Math.hypot(by.x - V.spot.x, by.y - V.spot.y) > 5) { V.spot = this._visitSpot(by, VISIT.near); n.home = { x: V.spot.x, y: V.spot.y }; }   // (they wandered off: trot after them)
    if (this.adventures._walk(n, V.spot.x, V.spot.y, VISIT.walk)) { n.state = 'idle'; n.vx = n.vy = 0; this.adventures._face(n, by); }
  },
  /** The visit is over: home again (walking, if somepony can see). */
  _visitEnd() {
    const V = this.visits && this.visits.cur; if (!V) return;
    this.visits.cur = null;
    const n = this.npcs.npcs[V.id];
    if (n && n.adv && !(this.adventures.cur && this.adventures.cur.party.includes(n.id))) { n.home = V.home0; this.adventures._release(n); }
    else if (n) n.home = V.home0;
    this.adventures._changed();
  },
  /** An adventure is ending (adventureSystem.js _end): a visitor in it gets their own home back before they are sent off. */
  _visitRestore(c) {
    const V = this.visits && this.visits.cur; if (!V || !c.party.includes(V.id)) return;
    const n = this.npcs.npcs[V.id]; if (n) n.home = V.home0;
    V.started = true;
  },
  /** The help quest of the pony visiting, for adventureSystem.js start() (null when they bring their own story). */
  _visitQuest(npcId) { const V = this.visits && this.visits.cur; return V && V.id === npcId ? V.quest : null; },
  /** A free spot about `r` tiles from a player, on open ground and not on top of another pony. */
  _visitSpot(p, r) {
    const a0 = this.rng() * Math.PI * 2, npcs = Object.values(this.npcs.npcs).filter(n => !n.away && !n.grid);
    for (let k = 0; k < 12; k++) {
      const a = a0 + k * Math.PI / 6, x = p.x + Math.cos(a) * r, y = p.y + Math.sin(a) * r;
      this.map.ensureAround(x, y, 1);
      if (circleBlocked(this.map, x, y, 0.3) || npcs.some(n => Math.hypot(n.x - x, n.y - y) < 1.2)) continue;
      return { x, y };
    }
    return findLanding(this.map, p.x + 1, p.y, 0.3);
  },
  /** Who is visiting, for the clients (a star over them; their help quest in their window). */
  _visitState() {
    const V = this.visits && this.visits.cur; if (!V || V.started) return null;
    const n = this.npcs.npcs[V.id]; if (!n) return null;
    const q = V.quest;
    return { who: n.def.id, help: q ? { id: q.id, icon: q.icon, title: q.title, ask: q.ask, town: this._visitTownName(q) } : null };
  }
});

/* ---- the two help steps, added to the adventures (adventureSystem.js): carry things to a Granary, or to a building site ---- */
Object.assign(AdventureSystem.prototype, {
  _begin_stock(c, step) { const k = step.pile, pt = { x: keyTileX(k) + 0.5, y: keyTileY(k) + 1.6 }; c.goal = findLanding(this.s.map, pt.x, pt.y, 0.3); c.route = this._route(this.s.npcs.npcs[c.lead], c.goal); },
  _run_stock(c, step, lead, owner) {
    if (!this._carry(c, lead, owner)) return;
    const S = this.s, pile = S.map.stockpiles[step.pile];
    if (pile) {
      const cap = Stockpiles.capacity(S.map, step.pile) || Infinity;
      for (const [item, n] of step.items) { if (!ItemDefs[item]) continue; const room = Math.max(0, cap - Object.values(pile.items).reduce((m, v) => m + v, 0)), put = Math.min(n, room); if (put > 0) pile.items[item] = (pile.items[item] || 0) + put; }
      S.stockRev++; if (S._townsChanged) S._townsChanged();
    }
    S.pendingEvents.push({ type: 'advJoin', x: lead.x, y: lead.y, name: '' });
    S.npcs.speak(lead, step.done || 'All done!');
    this._stepDone();
  },
  _begin_supply(c, step) {
    const p = (this.s.map.projects || {})[step.project]; if (!p) { c.goal = null; c.route = []; return; }
    const s = StructureDefs[p.type].size || [1, 1];
    c.goal = findLanding(this.s.map, p.tx + s[0] / 2, p.ty + s[1] + 0.8, 0.3); c.route = this._route(this.s.npcs.npcs[c.lead], c.goal);
  },
  _run_supply(c, step, lead, owner) {
    if (c.route && c.route.length && !this._carry(c, lead, owner)) return;
    const S = this.s, p = (S.map.projects || {})[step.project];
    if (p) { for (const [item, n] of Object.entries(Projects.missing(p))) p.have[item] = (p.have[item] || 0) + n; S.stockRev++; if (S._projectCheck) S._projectCheck(step.project); }
    S.npcs.speak(lead, p ? step.done : 'Oh! Somepony already finished it. Hooray!');
    this._stepDone();
  },
  /** Lead the party along the route to c.goal. True on arrival. */
  _carry(c, lead, owner) {
    const r = c.route; if (!r || !r.length) return true;
    const pt = r[0], last = r.length === 1;
    if (!last) { if (this._travel(c, lead, owner, pt.x, pt.y, true)) { r.shift(); lead.advPath = null; } return false; }
    return this._travel(c, lead, owner, pt.x, pt.y);
  },
  _begin_cheer() {},
  _run_cheer(c, step, lead) {                                                                   // the town is cheerful for a day (townSystem.js adds it to how happy it is)
    const S = this.s; (S.townCheer || (S.townCheer = {}))[step.town] = S.tick + Math.round(VISIT.cheerDays * CONFIG.sim.time.dayLengthSeconds * CONFIG.sim.tickRate);
    if (S._townsChanged) S._townsChanged();
    S.npcs.speak(lead, step.done || 'Hooray!'); S.pendingEvents.push({ type: 'advJoin', x: lead.x, y: lead.y, name: '' });
    this._stepDone();
  },
  _begin_end() {},
  _run_end() { this._finish(); }
});
