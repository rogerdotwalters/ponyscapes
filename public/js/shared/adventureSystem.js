'use strict';
/* SHARED (server) - pony adventures (the stories are in data/adventures.js). Talk to a main character and pick "🗺️ Adventure!": they gather the
 * ponies the story needs, LEAD you there (out through the gateways and into another land when it is far), WAIT for you when you fall behind, and
 * do each part of the story with you: find shiny things (walk into them), shoo grumpy creatures (the ponies zap them; they never hurt you), use
 * something (the pony does it while you watch) and choose (you decide, they answer). Then everyone walks home and the reward is shared.
 *
 *   ONE adventure at a time in the whole world: they never overlap, and a pony is never in two stories at once. The pony who asked leads; the
 *   others follow behind in a line, on the leader's own footsteps. While a pony is on an adventure the village clock does not move them (no
 *   going to bed, no opening the shop). When it ends they walk home (or, with nobody about, are simply home).
 *   STORIES: each pony tells their story a chapter at a time (data/adventures.js); talk to them again after one to hear the next.
 *   Each day one main character whose story is not over is "keen" (a star over their head): the others are still happy to go.
 *   Saved: how many times each adventure was done. An adventure under way is not saved (the ponies just go home). */
const ADV = Object.freeze({
  lead: 2.3, follow: 3.6, gap: 1.3,            // tiles / second: the leader, a follower catching up; tiles between ponies in the line
  wait: 9, waitSay: 7,                          // the leader stops when you are this far behind (and calls you every few seconds)
  reach: 1.6, pick: 0.9, use: 5,                // close enough to: arrive / pick something up / watch something being used
  helpAfter: 12, zap: 1.0, zapRange: 3.2,       // seconds with nothing found before a pony helps; seconds between zaps; how close a pony zaps from
  pause: 2.2, act: 3.2,                         // seconds between steps, and to use a thing
  hop: 10, leg: 45,                             // a follower further than this is helped along; how far one path search reaches
});
const ADV_ZONES = Object.freeze({ meadows: 0, forest: 1, orchard: 2, mushroom: 3 });
const ADV_WAIT_LINES = ['This way!', 'Over here, friend!', 'Wait for us!', 'Come on, you can do it!', 'We are waiting for you!'];

class AdventureSystem {
  constructor(server) { this.s = server; this.cur = null; this.done = {}; this.leaving = []; this.rev = 1; this.sentRev = {}; this.gates = {}; this.today = null; }

  /* ---------------------------------------- starting and stopping ---------------------------------------- */
  /** Does this pony (an NPC's type) have an adventure, and can it start now? */
  offer(npcType) { return this.cur ? null : this.chapterFor(npcType); }
  /** The chapter a pony tells next: the first of their story not done yet, or (their story over) one of them again, at random. */
  chapterFor(npcType) {
    const next = Adventures.next(npcType, this.done); if (next) return next;
    const st = Adventures.story(npcType); return st.length ? st[Math.floor(Math.random() * st.length)] : null;
  }

  /** A player picked "Let's go!" in a pony's window. */
  start(pid, npcId) {
    const S = this.s, p = S.players[pid], n = S.npcs.npcs[npcId];
    if (!p || !n || !n.def) return false;
    const a = (S._visitQuest && S._visitQuest(n.id)) || this.chapterFor(n.def.id);   // (a visitor with a help quest for a town: visitors.js)
    if (!a) return false;
    if (this.cur) { S._notice(pid, `${this._npcName(this.cur.lead)} is already on an adventure. Join them!`); return false; }
    if (gridOf(p) !== (n.grid || '') || Math.hypot(p.x - n.x, p.y - n.y) > CONFIG.sim.friendship.reach + 3) return false;
    for (const s of a.steps) if (s.do === 'meet' && !S.npcs.npcs['n_' + s.who]) return false;          // (a pony the story needs is not in this world)
    this.leaving = this.leaving.filter(l => l.id !== n.id);
    this.cur = { id: a.id, def: a, owner: pid, lead: n.id, party: [n.id], i: -1, phase: 'pause', t: 0.6, trail: [], objs: [], foes: [], got: 0, need: 0, choice: -1, choices: [], lastGot: S.tick, waitT: 0, waiting: false, route: null, goal: null };
    this._grab(n);
    S.npcs.speak(n, 'Hooray! Let\u2019s go!');
    S.pendingEvents.push({ type: 'advStart', id: a.id, title: a.title, icon: a.icon, chapter: a.chapter });
    this._changed();
    return true;
  }

  /** The owner pressed Stop (or left the game): the ponies go home and nothing is given. */
  stop(pid, why) {
    const c = this.cur;
    if (!c || (pid && pid !== c.owner)) return;
    const lead = this.s.npcs.npcs[c.lead];
    if (lead && why !== 'gone') this.s.npcs.speak(lead, 'Maybe another day. Bye for now!');
    this._end();
  }

  _end() {
    const c = this.cur; if (!c) return;
    for (const id of c.foes) { const a = this.s.animals.animals[id]; if (a) delete this.s.animals.animals[id]; }
    if (this.s._visitRestore) this.s._visitRestore(c);                            // (a visitor gets their own home back first: visitors.js)
    for (const id of c.party) this._release(this.s.npcs.npcs[id]);
    this.cur = null;
    this._changed();
  }

  /** Take a pony out of their day: out of the house or shop if they are in one, standing still. */
  _grab(n) {
    const N = this.s.npcs;
    if (n.inside && n.houseSite) { const f = N._front(n.houseSite); n.x = f.x; n.y = f.y; }
    if (n.grid && n.workSite) { const f = N._front(n.workSite); n.x = f.x; n.y = f.y; }
    n.inside = false; n.grid = ''; n.walk = null; n.keeper = null; n.adv = true; n.state = 'idle'; n.vx = n.vy = 0; n.advPath = null;
  }

  /** Give a pony back to the village: they walk home first if they are far from it (and somebody can see them). */
  _release(n) {
    if (!n) return;
    n.advPath = null; n.vx = n.vy = 0; n.state = 'idle';
    if (Math.hypot(n.x - n.home.x, n.y - n.home.y) > 6 && this._seen(n)) { this.leaving.push({ id: n.id }); return; }
    this._free(n);
  }
  _free(n) {
    n.adv = false; n.advPath = null;
    const N = this.s.npcs;
    if (Math.hypot(n.x - n.home.x, n.y - n.home.y) > 6) N._settle(n, N._want(n, N._hour(this.s.tick)));      // (far from home and nobody looking: simply there)
    else { n.at = 'out'; n.walk = null; n.timer = 1 + Math.random() * 2; n.tx = n.x; n.ty = n.y; }
  }
  _seen(n) { return this.s._humans().some(h => !gridOf(h) && Math.hypot(h.x - n.x, h.y - n.y) < NPC_ACTIVE_RADIUS); }

  /* ---------------------------------------- the clock ---------------------------------------- */
  update(tick) {
    this._pickToday(tick);
    for (let k = this.leaving.length - 1; k >= 0; k--) {                        // ponies walking home after an adventure
      const n = this.s.npcs.npcs[this.leaving[k].id];
      if (!n || !this._seen(n) || this._walk(n, n.home.x, n.home.y, NPC_WALK * 1.2)) { this.leaving.splice(k, 1); if (n) this._free(n); }
    }
    const c = this.cur; if (!c) return;
    const S = this.s, owner = S.players[c.owner];
    if (!owner || !S.inventories[c.owner]) { this.stop(null, 'gone'); return; }
    const lead = S.npcs.npcs[c.lead];
    if (!lead) { this._end(); return; }
    for (const id of c.party) { const n = S.npcs.npcs[id]; if (n && n.sayT > 0 && (n.sayT -= TICK_DT) <= 0) { n.say = ''; n.sayT = 0; } }
    if (c.phase === 'pause') { this._standAll(owner); if ((c.t -= TICK_DT) <= 0) this._next(); return; }
    const step = c.def.steps[c.i];
    if (step) this['_run_' + step.do](c, step, lead, owner);
  }

  /** Each day one pony with an adventure not done yet is keen to go (a star over their head). */
  _pickToday(tick) {
    const day = DayCycle.dayAt(tick);
    if (this.today && this.today.day === day) return;
    const all = Adventures.givers().filter(g => this.s.npcs.npcs['n_' + g] && g !== 'spike'), fresh = all.filter(g => Adventures.next(g, this.done)), pool = fresh.length ? fresh : all;
    this.today = { day, giver: pool.length ? pool[(day * 7919) % pool.length] : '' };
    this._changed();
  }

  /** On to the next step (or, after the last, the end). */
  _next() {
    const c = this.cur, S = this.s;
    c.i++; c.phase = 'go'; c.got = 0; c.need = 0; c.objs = []; c.choice = -1; c.goal = null; c.route = null; c.t = 0; c.lastGot = S.tick; c.waitT = 0;
    for (const id of c.party) { const n = S.npcs.npcs[id]; if (n) n.advPath = null; }
    const step = c.def.steps[c.i];
    if (!step) { this._end(); return; }
    const by = step.by && step.do !== 'use' && step.do !== 'shoo' ? 'n_' + step.by : c.lead, speaker = S.npcs.npcs[by] || S.npcs.npcs[c.lead];
    if (step.say && speaker) S.npcs.speak(speaker, step.say);
    this['_begin_' + step.do](c, step);
    this._changed();
  }
  _stepDone(delay = ADV.pause) { const c = this.cur; c.phase = 'pause'; c.t = delay; c.waiting = false; this._changed(); }

  /* ---------------------------------------- the kinds of step ---------------------------------------- */
  _begin_meet(c, step) {
    const n = this.s.npcs.npcs['n_' + step.who], lead = this.s.npcs.npcs[c.lead];
    if (!n) return;
    this.leaving = this.leaving.filter(l => l.id !== n.id); this._grab(n);
    if (Math.hypot(n.x - lead.x, n.y - lead.y) > 40 && !this._seen(n)) {      // they live far away: they have come to meet us (and walk up from a little way off)
      const p = this._scatter(lead, 1, 9, 13)[0]; n.x = p.x; n.y = p.y;
    }
  }
  _run_meet(c, step, lead, owner) {
    const n = this.s.npcs.npcs['n_' + step.who];
    if (!n) { this._stepDone(0.2); return; }
    c.goal = { x: n.x, y: n.y };
    if (!this._travel(c, lead, owner, n.x, n.y)) { this._face(n, lead); return; }
    if (!c.party.includes(n.id)) c.party.push(n.id);
    this.s.npcs.speak(n, step.hi || 'Hello! I am coming too!');
    this.s.pendingEvents.push({ type: 'advJoin', x: n.x, y: n.y, name: n.name });
    this._stepDone();
  }

  _begin_go(c, step) { const spot = this._place(step.to, c); c.goal = spot; c.route = this._route(this.s.npcs.npcs[c.lead], spot); }
  _run_go(c, step, lead, owner) {
    const r = c.route; if (!r || !r.length) { this._stepDone(0.5); return; }
    const pt = r[0], last = r.length === 1;
    if (!last) { if (this._travel(c, lead, owner, pt.x, pt.y, true)) { r.shift(); lead.advPath = null; } return; }
    if (this._travel(c, lead, owner, pt.x, pt.y)) { c.spot = { x: lead.x, y: lead.y }; this._stepDone(); }
  }

  _begin_home(c) { const lead = this.s.npcs.npcs[c.lead]; c.goal = { x: lead.home.x, y: lead.home.y }; c.route = this._route(lead, c.goal); }
  _run_home(c, step, lead, owner) {
    const r = c.route; if (!r || !r.length) { this._finish(); return; }
    const pt = r[0], last = r.length === 1;
    if (!last) { if (this._travel(c, lead, owner, pt.x, pt.y, true)) { r.shift(); lead.advPath = null; } return; }
    if (this._travel(c, lead, owner, pt.x, pt.y)) this._finish();
  }

  _begin_find(c, step) {
    const lead = this.s.npcs.npcs[c.lead], n = this._count(step.count);
    c.need = n; c.objs = this._scatter(lead, n, 2.5, 7).map((p, k) => ({ k, x: p.x, y: p.y, look: step.look, done: false }));
    c.need = c.objs.length;
  }
  _run_find(c, step, lead, owner) {
    const S = this.s, left = c.objs.filter(o => !o.done), near = this._near(owner, lead, 20);
    for (const o of left) {                                                     // you walk into them
      const picker = S._humans().find(h => !gridOf(h) && Math.hypot(h.x - o.x, h.y - o.y) < ADV.pick);
      if (picker) this._take(c, step, o, null);
    }
    const rest = c.objs.filter(o => !o.done);
    if (!rest.length) { this._stepDone(); return; }
    if (near) {                                                                 // the leader shows the way: they stand by the one nearest you
      const t = rest.reduce((b, o) => !b || Math.hypot(o.x - owner.x, o.y - owner.y) < Math.hypot(b.x - owner.x, b.y - owner.y) ? o : b, null);
      c.goal = { x: t.x, y: t.y };
      const a = Math.atan2(lead.y - t.y, lead.x - t.x), sx = t.x + Math.cos(a) * 1.1, sy = t.y + Math.sin(a) * 1.1;
      if (this._walk(lead, sx, sy, ADV.lead)) { this._face(lead, t); if ((c.waitT -= TICK_DT) <= 0) { c.waitT = ADV.waitSay + 2; S.npcs.speak(lead, rest.length === 1 ? 'The last one is here!' : 'Here is one!'); } }
    } else this._callOwner(c, lead, owner);
    const helpers = c.party.filter(id => id !== c.lead);                       // stuck? a friend picks one up for you
    if ((S.tick - c.lastGot) * TICK_DT > ADV.helpAfter && rest.length > 1 && near) {
      const h = S.npcs.npcs[helpers.length ? helpers[(c.got) % helpers.length] : c.lead], t = rest.reduce((b, o) => !b || Math.hypot(o.x - h.x, o.y - h.y) < Math.hypot(b.x - h.x, b.y - h.y) ? o : b, null);
      if (h && t && h !== lead) { if (this._walk(h, t.x, t.y, ADV.follow * 0.8)) this._take(c, step, t, h); }
      else if (h && t) this._take(c, step, t, h);
      this._follow(c, owner, h ? [h.id] : []);
    } else this._follow(c, owner);
  }
  _take(c, step, o, pony) {
    const S = this.s;
    o.done = true; c.got++; c.lastGot = S.tick;
    const lines = step.got || [], say = lines[(c.got - 1) % Math.max(1, lines.length)] || 'Found one!';
    const who = pony || S.npcs.npcs[c.party[(c.got - 1) % c.party.length]];
    if (who) S.npcs.speak(who, pony ? 'I found one!' : say);
    S.pendingEvents.push({ type: 'advPop', x: o.x, y: o.y, look: o.look, got: c.got, need: c.need });
    this._changed();
  }

  _begin_shoo(c, step) {
    const S = this.s, lead = S.npcs.npcs[c.lead], type = AnimalDefs[step.foe] ? step.foe : 'slime', n = this._count(step.count);
    c.foes = this._scatter(lead, n, 4, 7).map(p => { const id = S.animals.spawn(type, p.x, p.y, undefined, { level: 1 }); S.animals.animals[id].adv = true; return id; });
    c.need = c.foes.length; c.got = 0; c.foePos = {};
  }
  _run_shoo(c, step, lead, owner) {
    const S = this.s, alive = c.foes.filter(id => S.animals.animals[id]), pos = c.foePos || (c.foePos = {});
    for (const id of c.foes) {                                                  // each one shooed counts out loud: 1, 2, 3 (where it was)
      const a = S.animals.animals[id];
      if (a) pos[id] = { x: a.x, y: a.y };
      else if (pos[id]) { c.got++; S.pendingEvents.push({ type: 'advPop', x: pos[id].x, y: pos[id].y, look: '', got: c.got, need: c.need, foe: true }); delete pos[id]; this._changed(); }
    }
    if (alive.length !== c.need - c.got) { c.got = c.need - alive.length; this._changed(); }
    if (!alive.length) { c.foes = []; S.npcs.speak(S.npcs.npcs['n_' + (step.by || '')] || lead, 'Hooray! They ran away!'); this._stepDone(); return; }
    const near = this._near(owner, lead, 22);
    if (!near) { this._callOwner(c, lead, owner); this._follow(c, owner); return; }
    for (const id of c.party) {                                                 // every pony zaps the nearest one
      const n = S.npcs.npcs[id]; if (!n) continue;
      const live = c.foes.map(a => S.animals.animals[a]).filter(Boolean); if (!live.length) break;
      const f = live.reduce((b, a) => !b || Math.hypot(a.x - n.x, a.y - n.y) < Math.hypot(b.x - n.x, b.y - n.y) ? a : b, null);
      c.goal = { x: f.x, y: f.y };
      const d = Math.hypot(f.x - n.x, f.y - n.y);
      if (d > ADV.zapRange) { n.zapT = Math.min(n.zapT || 0, ADV.zap * 0.5); this._walk(n, f.x, f.y, ADV.lead + 0.4, true); continue; }
      n.state = 'idle'; n.vx = n.vy = 0; this._face(n, f);
      if ((n.zapT = (n.zapT || 0) - TICK_DT) > 0) continue;
      n.zapT = ADV.zap + Math.random() * 0.5;
      S.pendingEvents.push({ type: 'advZap', x: n.x, y: n.y, tx: f.x, ty: f.y });
      const res = S.animals.damage(f.id, Math.max(1, Math.ceil(f.maxHp / 2)));
      S.pendingEvents.push({ type: 'hit', x: f.x, y: f.y, by: id });
      if (res.killed) { S.pendingEvents.push({ type: 'kill', x: f.x, y: f.y, animal: f.type, by: id }); if (Math.random() < 0.5) S.npcs.speak(n, 'Shoo!'); }
    }
  }

  _begin_use(c, step) {
    const lead = this.s.npcs.npcs[c.lead], p = this._scatter(lead, 1, 2, 3)[0];
    c.objs = [{ k: 0, x: p.x, y: p.y, look: step.look, done: false }]; c.need = 1; c.useT = -1;
  }
  _run_use(c, step, lead, owner) {
    const S = this.s, o = c.objs[0], by = S.npcs.npcs['n_' + (step.by || '')] || lead;
    c.goal = { x: o.x, y: o.y };
    const a = Math.atan2(by.y - o.y, by.x - o.x), sx = o.x + Math.cos(a) * 1.0, sy = o.y + Math.sin(a) * 1.0;
    const there = this._walk(by, sx, sy, ADV.lead);
    if (by !== lead) this._walk(lead, o.x - Math.cos(a) * 1.6, o.y - Math.sin(a) * 1.6, ADV.lead, true);   // (the leader goes over too, so you follow them there)
    this._follow(c, owner, [by.id]);
    if (!there) return;
    this._face(by, o);
    const watching = !gridOf(owner) && Math.hypot(owner.x - o.x, owner.y - o.y) < ADV.use;
    if (c.useT < 0) {
      if (!watching) { c.waiting = true; if ((c.waitT -= TICK_DT) <= 0) { c.waitT = ADV.waitSay; S.npcs.speak(by, 'Come and watch!'); this._changed(); } return; }
      c.useT = ADV.act; c.waiting = false; S.npcs.speak(by, step.act || 'Ta-da!'); this._changed();
      S.pendingEvents.push({ type: 'advUse', x: o.x, y: o.y, look: o.look });
      return;
    }
    if ((c.useT -= TICK_DT) <= 0) { o.done = true; c.got = 1; S.pendingEvents.push({ type: 'advPop', x: o.x, y: o.y, look: o.look, got: 1, need: 1, big: true }); this._stepDone(); }
  }

  _begin_choose() {}
  _run_choose(c, step, lead, owner) {
    this._standAll(owner);
    if (c.choice >= 0) return;
    if (!this._near(owner, lead, ADV.wait + 3)) this._callOwner(c, lead, owner);
  }
  /** The owner picked an answer. */
  choose(pid, k) {
    const c = this.cur, S = this.s;
    if (!c || pid !== c.owner || c.phase !== 'go') return;
    const step = c.def.steps[c.i];
    if (!step || step.do !== 'choose' || c.choice >= 0 || !Number.isInteger(k) || !step.options[k]) return;
    const o = step.options[k], by = S.npcs.npcs['n_' + (o.by || '')] || S.npcs.npcs[c.lead];
    c.choice = k; c.choices.push(k);
    if (by) S.npcs.speak(by, o.say);
    if (o.gift && ItemDefs[o.gift[0]]) { const inv = S.inventories[pid], left = inv.add(o.gift[0], o.gift[1]); if (left > 0) S._stowOverflow(pid, [{ id: o.gift[0], count: left }]); S.inventoryRev[pid]++; S.pendingEvents.push({ type: 'gain', to: pid, item: o.gift[0], count: o.gift[1] }); }
    S.pendingEvents.push({ type: 'advChoice', x: by ? by.x : 0, y: by ? by.y : 0 });
    this._stepDone(ADV.pause + 1.2);
  }

  /** Home again: everyone close by shares the reward. */
  _finish() {
    const c = this.cur, S = this.s, a = c.def, r = a.reward || {}, lead = S.npcs.npcs[c.lead];
    this.done[a.id] = (this.done[a.id] || 0) + 1;
    const again = !a.help && this.done[a.id] > 1, coins = again ? Math.ceil((r.coins || 0) / 2) : (r.coins || 0);
    const near = S.humanIds().filter(id => { const p = S.players[id]; return p && (id === c.owner || (!gridOf(p) && lead && Math.hypot(p.x - lead.x, p.y - lead.y) < 18)); });
    for (const id of near) {
      const inv = S.inventories[id]; if (!inv) continue;
      if (coins) inv.add('gold_coin', coins);
      if (!again) { const left = inv.add('pony_crystal', 1); if (left > 0) S._stowOverflow(id, [{ id: 'pony_crystal', count: left }]); }   // (every new chapter: a Pony Crystal for the castle, castleWork.js)
      if (!again) for (const [item, n] of r.items || []) { if (!ItemDefs[item]) continue; const left = inv.add(item, n); if (left > 0) S._stowOverflow(id, [{ id: item, count: left }]); }
      S.inventoryRev[id]++;
      for (const pid of c.party) { const n = S.npcs.npcs[pid]; if (n && r.friendship) S.friendship.reward(id, n, pid === c.lead ? r.friendship : Math.ceil(r.friendship / 2)); }
      S.pendingEvents.push({ type: 'advDone', to: id, id: a.id, title: a.title, icon: a.icon, coins, items: again ? [] : [...(r.items || []), ['pony_crystal', 1]], x: lead ? lead.x : 0, y: lead ? lead.y : 0 });
      S._notice(id, a.help ? `${a.icon} You did it: ${a.title}!` : `${a.icon} Chapter ${a.chapter} done: ${a.title}!`);
      if (!a.help && !again && !Adventures.next(a.giver, this.done)) { S.pendingEvents.push({ type: 'advStory', to: id, giver: a.giver, title: Adventures.storyTitle(a.giver) }); S._notice(id, `\u{1F4D6} You finished ${lead ? lead.name : 'their'}\u2019s story: ${Adventures.storyTitle(a.giver)}!`); }
    }
    if (lead) S.npcs.speak(lead, a.thanks || 'Thank you, friend!');
    this._end();
  }

  /* ---------------------------------------- walking ---------------------------------------- */
  /** The leader heads for (x, y), the others following; everyone waits while the owner is far behind. True when the leader has arrived (and the owner is with them). */
  _travel(c, lead, owner, x, y, through) {
    const far = !this._near(owner, lead, ADV.wait);
    if (far) { this._callOwner(c, lead, owner); this._follow(c, owner); return false; }
    if (c.waiting) { c.waiting = false; this._changed(); }
    const d = Math.hypot(owner.x - lead.x, owner.y - lead.y), pace = d < 3.5 ? ADV.lead + 0.5 : d < 6 ? ADV.lead - 0.3 : ADV.lead - 0.9;   // (your pace: quick while you keep up, slower while you lag)
    const there = this._walk(lead, x, y, pace, through);
    this._follow(c, owner);
    return there && (through || this._near(owner, lead, ADV.wait));
  }
  _near(owner, n, r) { return !gridOf(owner) && Math.hypot(owner.x - n.x, owner.y - n.y) < r; }
  _callOwner(c, lead, owner) {
    lead.state = 'idle'; lead.vx = lead.vy = 0;
    if (!gridOf(owner)) this._face(lead, owner);
    if (!c.waiting) { c.waiting = true; c.waitT = 0.5; this._changed(); }
    if ((c.waitT -= TICK_DT) <= 0) { c.waitT = ADV.waitSay; this.s.npcs.speak(lead, ADV_WAIT_LINES[Math.floor(Math.random() * ADV_WAIT_LINES.length)]); }
  }
  _face(n, t) { n.facing = Math.atan2(t.y - n.y, t.x - n.x); }
  _standAll(owner) {
    const c = this.cur;
    for (const id of c.party) { const n = this.s.npcs.npcs[id]; if (!n) continue; n.state = 'idle'; n.vx = n.vy = 0; if (!gridOf(owner) && Math.hypot(owner.x - n.x, owner.y - n.y) < 12) this._face(n, owner); }
    this._follow(c, owner, [c.lead], true);
  }

  /** The followers walk in a line on the leader's footsteps (`skip`: ponies busy with something else). */
  _follow(c, owner, skip = [], gently = false) {
    const S = this.s, lead = S.npcs.npcs[c.lead], tr = c.trail;
    if (!tr.length || Math.hypot(tr[tr.length - 1].x - lead.x, tr[tr.length - 1].y - lead.y) > 0.35) { tr.push({ x: lead.x, y: lead.y }); if (tr.length > 80) tr.shift(); }
    let k = 0;
    for (const id of c.party) {
      if (id === c.lead) continue;
      k++;
      if (skip.includes(id)) continue;
      const n = S.npcs.npcs[id]; if (!n) continue;
      const back = Math.round(k * ADV.gap / 0.35), t = tr[Math.max(0, tr.length - 1 - back)] || lead;
      const d = Math.hypot(t.x - n.x, t.y - n.y);
      if (d > ADV.hop && !this._seen(n)) { n.x = t.x; n.y = t.y; continue; }
      if (d > ADV.hop * 2.5) { const p = findLanding(S.map, t.x, t.y, 0.25); n.x = p.x; n.y = p.y; continue; }       // (lost far behind: helped along)
      if (d < 0.6 || (gently && d < 1.4)) { if (n.state === 'walk') { n.state = 'idle'; n.vx = n.vy = 0; } if (!gridOf(owner) && Math.hypot(owner.x - n.x, owner.y - n.y) < 8) this._face(n, owner); continue; }
      this._step(n, t.x, t.y, Math.min(ADV.follow, 1.2 + d * 1.1));
    }
  }

  /** One tick towards (x, y) along a found path (looked for again when it runs out or the target moves). True once there. */
  _walk(n, x, y, speed, loose) {
    const d = Math.hypot(x - n.x, y - n.y);
    if (d < (loose ? ADV.reach * 1.5 : ADV.reach * 0.6)) { n.state = 'idle'; n.vx = n.vy = 0; n.advPath = null; return true; }
    let w = n.advPath;
    if (!w || Math.hypot(w.to.x - x, w.to.y - y) > 2 || w.i >= w.pts.length) w = n.advPath = { to: { x, y }, pts: this._path(n, x, y), i: 0, best: Infinity, stuck: 0 };
    let t = w.pts[w.i];
    while (t && Math.hypot(t.x - n.x, t.y - n.y) < 0.3 && w.i < w.pts.length - 1) { w.i++; w.best = Infinity; t = w.pts[w.i]; }
    if (!t) { n.advPath = null; return false; }
    const dt = Math.hypot(t.x - n.x, t.y - n.y);
    if (dt < 0.3) { w.i++; return false; }
    this._step(n, t.x, t.y, speed);
    if (dt < w.best - 0.02) { w.best = dt; w.stuck = 0; } else if ((w.stuck += TICK_DT) > 1.2) { n.x = t.x; n.y = t.y; w.stuck = 0; w.best = Infinity; }     // jammed: helped to the next point
    return false;
  }
  _step(n, x, y, speed) {
    const dx = x - n.x, dy = y - n.y, d = Math.hypot(dx, dy) || 1, v = speed * GameSettings.speed();
    const [ux, uy] = isoNormalize(dx / d, dy / d), m = Math.min(v * TICK_DT, d);
    n.vx = ux * v; n.vy = uy * v; n.x += ux * m; n.y += uy * m;
    resolveCollisions(this.s.map, n, 0.25);
    n.facing = Math.atan2(dy, dx); n.state = 'walk';
  }
  /** A path towards (x, y), at most one search long (a far target: the part of the way that fits, then another search). */
  _path(n, x, y) {
    const m = this.s.map, d = Math.hypot(x - n.x, y - n.y);
    let gx = x, gy = y;
    if (d > ADV.leg) { gx = n.x + (x - n.x) / d * ADV.leg; gy = n.y + (y - n.y) / d * ADV.leg; const l = findLanding(m, gx, gy, 0.3); gx = l.x; gy = l.y; }
    const steps = Math.ceil(Math.min(d, ADV.leg) / 8);
    for (let i = 0; i <= steps; i++) m.ensureAround(n.x + (gx - n.x) * i / steps, n.y + (gy - n.y) * i / steps, 2);
    const pts = findPath(m, n.x, n.y, gx, gy);
    return pts && pts.length ? pts.map(p => ({ x: p.x, y: p.y })) : [{ x: gx, y: gy }];
  }

  /* ---------------------------------------- places ---------------------------------------- */
  /** Where a `go` step leads: a fresh spot in a land, the village, or where a pony lives. */
  _place(to, c) {
    const S = this.s, Z = S.map.layers.zones, o = CONFIG.sim.levels.origin;
    const npc = S.npcs.npcs['n_' + to];
    if (npc) return findLanding(S.map, npc.home.x, npc.home.y, 0.3);
    if (to === 'village') return findLanding(S.map, o.x, o.y, 0.3);
    let zone = ADV_ZONES[to] !== undefined ? ADV_ZONES[to] : 0;
    if (!this._reachable(zone)) zone = 0;
    const ctr = Z.centreOf(zone);
    for (let tries = 0; tries < 40; tries++) {
      const a = Math.random() * Math.PI * 2;
      let r = ctr.r * (0.2 + Math.random() * 0.4);
      if (zone === 0) r = 32 + Math.random() * 24;                             // (the meadow: out past the village's houses)
      const x = (zone === 0 ? o.x : ctr.x) + Math.cos(a) * r, y = (zone === 0 ? o.y : ctr.y) + Math.sin(a) * r;
      S.map.ensureAround(x, y, 3);
      if (Z.at(x, y).index !== zone || Z.kindAt(Math.floor(x), Math.floor(y)) !== ZONE_KIND.LAND || Z.wallDistance(Math.floor(x), Math.floor(y)) < 6) continue;
      if (circleBlocked(S.map, x, y, 0.4) || this._roomy(x, y) < 0.6) continue;
      return { x, y };
    }
    return findLanding(S.map, ctr.x, ctr.y, 0.3);
  }
  /** How open the ground round a spot is (0..1): room to put things down. */
  _roomy(x, y) {
    let free = 0, all = 0;
    for (let dy = -4; dy <= 4; dy += 2) for (let dx = -4; dx <= 4; dx += 2) { all++; if (!circleBlocked(this.s.map, x + dx, y + dy, 0.3)) free++; }
    return free / all;
  }
  _reachable(zone) {
    const Z = this.s.map.layers.zones, nodes = Z.layout();
    for (let n = nodes[zone]; n && n.parent; n = n.parent) if (!Z.isUnlocked(n.def.index)) return false;
    return true;
  }
  /** `n` free spots round a pony, `r0`..`r1` tiles away (spread round them). */
  _scatter(n, count, r0, r1) {
    const m = this.s.map, out = [], base = Math.random() * Math.PI * 2;
    for (let k = 0; k < count; k++) {
      let spot = null;
      for (let t = 0; t < 14 && !spot; t++) {
        const a = base + (k + Math.random() * 0.6) / count * Math.PI * 2, r = r0 + Math.random() * (r1 - r0), x = n.x + Math.cos(a) * r, y = n.y + Math.sin(a) * r;
        m.ensureAround(x, y, 1);
        if (circleBlocked(m, x, y, 0.35) || m.layers.rings.barrierAt(Math.floor(x), Math.floor(y))) continue;
        if (out.some(p => Math.hypot(p.x - x, p.y - y) < 1.4)) continue;
        if (!findPath(m, n.x, n.y, x, y)) continue;                             // (somewhere you can walk to)
        spot = { x, y };
      }
      out.push(spot || findLanding(m, n.x + Math.cos(base + k) * r0, n.y + Math.sin(base + k) * r0, 0.35));
    }
    return out;
  }
  _count(c) { return Array.isArray(c) ? c[0] + Math.floor(Math.random() * (c[1] - c[0] + 1)) : (c || 3); }

  /** The way from a pony to a spot as a list of points: out through each gateway and in through the next (zones are walled, gateways the only doors). */
  _route(n, to) {
    const Z = this.s.map.layers.zones, nodes = Z.layout(), za = Z.at(n.x, n.y).index, zb = Z.at(to.x, to.y).index;
    if (za === zb) return [to];
    const up = z => { const out = []; for (let x = nodes[z]; x; x = x.parent) out.push(x.def.index); return out; };
    const ua = up(za), ub = up(zb), common = ua.find(z => ub.includes(z));
    const pts = [];
    for (const z of ua.slice(0, ua.indexOf(common))) { const g = this._gate(z); if (g) pts.push(g.inner, g.outer); }        // out of each land on the way up
    for (const z of ub.slice(0, ub.indexOf(common)).reverse()) { const g = this._gate(z); if (g) pts.push(g.outer, g.inner); } // in through each on the way down
    pts.push(to);
    return pts;
  }
  /** A land's gateway (to its parent): a spot just outside it and one just inside. Found once by looking along the line between the two middles. */
  _gate(zone) {
    if (this.gates[zone] !== undefined) return this.gates[zone];
    const S = this.s, Z = S.map.layers.zones, node = Z.layout()[zone];
    if (!node || !node.parent) return (this.gates[zone] = null);
    const a = node.parent, b = node, L = Math.hypot(b.x - a.x, b.y - a.y), ux = (b.x - a.x) / L, uy = (b.y - a.y) / L;
    let sx = 0, sy = 0, k = 0;
    for (let s = 0; s <= L; s += 1) {
      const cx = Math.floor(a.x + ux * s), cy = Math.floor(a.y + uy * s);
      for (let dy = -4; dy <= 4; dy++) for (let dx = -4; dx <= 4; dx++) {
        const tx = cx + dx, ty = cy + dy;
        if (Z.kindAt(tx, ty) === ZONE_KIND.GATE && Z._chunk(tx, ty).gate[((ty & 15) << 4) | (tx & 15)] === zone) { sx += tx + 0.5; sy += ty + 0.5; k++; }
      }
    }
    if (!k) return (this.gates[zone] = null);
    const gx = sx / k, gy = sy / k, off = CONFIG.world.wallWidth + 4;
    S.map.ensureAround(gx, gy, off + 3);
    const land = (x, y) => findLanding(S.map, x, y, 0.3);
    return (this.gates[zone] = { x: gx, y: gy, outer: land(gx - ux * off, gy - uy * off), inner: land(gx + ux * off, gy + uy * off) });
  }

  _npcName(id) { const n = this.s.npcs.npcs[id]; return n ? n.name : 'Somepony'; }

  /* ---------------------------------------- what the clients see ---------------------------------------- */
  _changed() { this.rev++; }
  /** The adventure as the clients draw it (the card, the things lying about, the arrow), or null when none runs. */
  stateFor() {
    const c = this.cur, base = { done: this.done, today: this.today ? this.today.giver : '', spike: !!(this.s._spikeHere && this.s._spikeHere()), visit: this.s._visitState ? this.s._visitState() : null };   // (visit: a main character who came to find you, visitors.js)   // (spike: he is out visiting, spikeVisits.js)
    if (!c) return Object.assign(base, { on: false });
    const step = c.def.steps[c.i] || null;
    return Object.assign(base, {
      on: true, id: c.id, title: c.def.title, icon: c.def.icon, giver: c.def.giver, chapter: c.def.chapter, of: c.def.help ? 1 : Adventures.story(c.def.giver).length, story: c.def.help ? c.def.title : Adventures.storyTitle(c.def.giver), help: !!c.def.help, owner: c.owner, lead: c.lead, party: c.party.slice(), n: Math.max(0, c.i), steps: c.def.steps.length,
      step: step ? { do: step.do, who: step.who || '', by: step.by || '', look: step.look || '', foe: step.foe || '', to: step.to || '', q: step.q || '', options: step.do === 'choose' ? step.options.map(o => o.label) : null } : null,
      pause: c.phase === 'pause', got: c.got, need: c.need, choice: c.choice, waiting: !!c.waiting,
      objs: c.objs.map(o => ({ x: +o.x.toFixed(2), y: +o.y.toFixed(2), look: o.look, done: o.done })), goal: c.goal ? { x: +c.goal.x.toFixed(1), y: +c.goal.y.toFixed(1) } : null,
    });
  }
  updateFor(id) { if (this.sentRev[id] === this.rev) return null; this.sentRev[id] = this.rev; return this.stateFor(); }
  forget(id) { delete this.sentRev[id]; if (this.cur && this.cur.owner === id) this.stop(null, 'gone'); }

  /* ---------------------------------------- saving ---------------------------------------- */
  exportState() { return { done: Object.assign({}, this.done) }; }
  restore(saved) {
    this.done = {};
    if (saved && saved.done && typeof saved.done === 'object') for (const k in saved.done) if (Adventures.get(k) && Number.isInteger(saved.done[k]) && saved.done[k] > 0) this.done[k] = saved.done[k];
    this._changed();
  }
}
