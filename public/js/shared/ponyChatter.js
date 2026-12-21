'use strict';
/* SERVER-SIDE - ponies TALK: a short line in a speech bubble over a pony's head (the lines: data/ponies/chatter.js). Added to GameServer.
 *   - when something happens to one of yours: fed, petted, told to follow or stay, called back, made your main pony, moved into a town, given a job,
 *     gentled (the systems that do those call _ponySay)
 *   - now and then on its own, when a player is near: what it is doing (its job), how it feels (hungry), the time of day, a bat raid
 *   - and two ponies standing together sometimes chat: one says something, the other answers a moment later
 * A line goes out as a 'ponySay' event { id, text }; the client shows it above that pony for a few seconds (renderer.js _drawBubble). */
const CHATTER = {
  every: 1,                     // seconds between looks round
  near: 14,                     // tiles: only ponies this close to a player talk on their own (nobody hears the rest)
  quiet: [18, 45],              // seconds a pony stays quiet after it spoke (random in this range)
  chance: 0.06,                 // per look, the chance a pony with something to say says it
  chatRange: 3,                 // tiles: two ponies this close may chat
  chatChance: 0.25,             // when a pony speaks on its own beside another, the chance it is a chat instead
  reply: 2.2,                   // seconds before the answer
  bubble: 4                     // seconds a line stays up (client)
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
      if (friend && this._chatRand() < CHATTER.chatChance) {                                             // a little chat between two ponies
        const pair = PonyChatter.chats[Math.floor(this._chatRand() * PonyChatter.chats.length)];
        this._ponySay(a, pair[0], true);
        friend.chatQuietT = this.tick + secondsToTicks(CHATTER.reply + 1);
        queue.push({ id: friend.id, text: pair[1], at: this.tick + secondsToTicks(CHATTER.reply) });
        continue;
      }
      this._ponySay(a, this._ponyMood(a, night, hour));
    }
  },

  /** What a pony would talk about right now (a key of PonyChatter). */
  _ponyMood(a, night, hour) {
    if (a.fighting) return 'raid';
    if (a.hunger !== undefined && a.hunger < 30) return 'hungry';
    if (a.work) { const j = (this._jobNow ? this._jobNow(a.work) : a.work.job); if (PonyChatter[j] && this._chatRand() < 0.7) return j; }
    if (night) return 'night';
    if (hour >= 6 && hour < 9 && this._chatRand() < 0.5) return 'morning';
    return 'idle';
  }
});
