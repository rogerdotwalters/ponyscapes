'use strict';
/* SHARED (server) - SPIKE COMES TO VISIT. Spike the baby dragon (data/npcs/spike.js) lives nowhere you can walk to. Now and then (the first time a few
 * minutes into play, then every ten minutes or so) he comes to find a player who is out in the world: he walks up from a little way off, says hello
 * ("Hi! I'm Spike! Can you help me?") and waits by them with a star over his head. Talk to him for his adventure (data/adventures.js: "Spike's Big
 * Day", three parts, then again at random). Nobody talks to him for a few minutes and he waves bye and walks off; after an adventure he stays a
 * moment, then goes. While he is away he is hidden (npcSystem.js skips him), and no story star is put on him.
 * Nothing here is saved: each time the world starts he will come again. */
const SPIKE = Object.freeze({ first: [150, 300], every: [480, 900], stay: 240, after: 45, near: 1.8, from: 7, leaveWalk: 8 });
Object.assign(GameServer.prototype, {
  _spikeNpc() { return this.npcs && this.npcs.npcs.n_spike || null; },
  _spikeRand(a, b) { return a + this.rng() * (b - a); },
  /** Called every tick (gameServer.js). */
  _spikeTick() {
    const n = this._spikeNpc(); if (!n) return;
    const S = this.spike || (this.spike = { t: this._spikeRand(SPIKE.first[0], SPIKE.first[1]), visit: null });
    if (!S.visit) { if (!n.away) this._spikeHide(n); return; }                     // (when he comes is up to visitors.js: one visitor at a time, needs first)
    const V = S.visit;
    if (n.adv) { V.stay = SPIKE.after; return; }                                  // on his adventure: adventureSystem.js moves him
    if (V.leaving) { if (!n.walk || (V.leaving -= TICK_DT) <= 0) this._spikeGone(); return; }
    const by = this.players[V.by];
    if (!by || gridOf(by)) { this._spikeGone(); return; }                       // (they left, or went indoors: he slips away)
    if (Math.hypot(by.x - n.home.x, by.y - n.home.y) > 5 && !n.walk) {           // they wandered off: he trots after them
      const spot = this._spikeSpotBy(by, SPIKE.near); n.home = { x: spot.x, y: spot.y }; n.walk = { to: 'out', pts: [{ x: n.x, y: n.y }, spot], i: 0, stuck: 0, best: Infinity }; n.state = 'walk';
    }
    if ((V.stay -= TICK_DT) <= 0) this._spikeLeave(n);
  },
  /** He comes to a player out in the world (not asleep, not indoors, not on a boat): from a little way off, walking up to them. */
  _spikeCome(forId) {
    const n = this._spikeNpc(), S = this.spike; if (!n || !S) return false;
    const ids = (forId ? [forId] : this.humanIds()).filter(id => { const p = this.players[id]; return p && !gridOf(p) && !p.asleep && !p.boat && !(p.down > 0); });
    if (!ids.length || (this.adventures && this.adventures.cur) || (this.visits && this.visits.cur)) { S.t = 30; return false; }                // (nobody out, or an adventure is on: try again soon)
    const id = ids[Math.floor(this.rng() * ids.length)], p = this.players[id];
    const home = this._spikeSpotBy(p, SPIKE.near), start = this._spikeSpotBy(p, SPIKE.from);
    Object.assign(n, { away: false, inside: false, grid: '', at: 'out', x: start.x, y: start.y, home: { x: home.x, y: home.y }, state: 'walk', keeper: null });
    n.walk = { to: 'out', pts: [{ x: start.x, y: start.y }, { x: home.x, y: home.y }], i: 0, stuck: 0, best: Infinity };
    S.visit = { by: id, stay: SPIKE.stay, leaving: 0 };
    this.npcs.speak(n, 'Hi! I\u2019m Spike! Can you help me?');
    this._notice(id, '\u{1F409} Spike the baby dragon came to find you! He needs your help. Tap him!');
    if (this.adventures) this.adventures._changed();
    return true;
  },
  /** A free spot about `r` tiles from a player, on a side that is open ground. */
  _spikeSpotBy(p, r) {
    const a0 = this.rng() * Math.PI * 2;
    for (let k = 0; k < 8; k++) {
      const a = a0 + k * Math.PI / 4, x = p.x + Math.cos(a) * r, y = p.y + Math.sin(a) * r;
      this.map.ensureAround(x, y, 1);
      if (!circleBlocked(this.map, x, y, 0.3)) return { x, y };
    }
    return findLanding(this.map, p.x + 1, p.y, 0.3);
  },
  _spikeLeave(n) {
    const V = this.spike.visit; if (!V || V.leaving) return;
    this.npcs.speak(n, 'Bye bye! See you soon!');
    const a = this.rng() * Math.PI * 2, to = { x: n.x + Math.cos(a) * SPIKE.leaveWalk, y: n.y + Math.sin(a) * SPIKE.leaveWalk };
    n.walk = { to: 'out', pts: [{ x: n.x, y: n.y }, to], i: 0, stuck: 0, best: Infinity }; n.home = to; n.state = 'walk';
    V.leaving = 8;
  },
  _spikeGone() {
    const n = this._spikeNpc(), S = this.spike; if (!S) return;
    S.visit = null; S.t = this._spikeRand(SPIKE.every[0], SPIKE.every[1]);
    if (n) this._spikeHide(n);
    if (this.adventures) this.adventures._changed();
  },
  _spikeHide(n) { Object.assign(n, { away: true, walk: null, say: '', sayT: 0, vx: 0, vy: 0, state: 'idle' }); },
  /** Is Spike out visiting right now (for the client's star over him)? */
  _spikeHere() { return !!(this.spike && this.spike.visit && !this.spike.visit.leaving); }
});
