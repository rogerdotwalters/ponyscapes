'use strict';
/* SHARED - PONY CARE: the little games you play with one of your own ponies (client/ui/careGamesUI.js): a bath, a brush, a snack and bows.
 * Games played one straight after another (within the 'care' cooldown) still get the happy line and the event, but no more hearts or XP.
 * When one is finished the client sends { type: 'careGame', animal, game }; here the pony grows fonder of you (friendship act 'care', with its own
 * short cooldown), gains grooming XP, says something happy, and a 'ponyCared' event goes back (hearts and the pony's sparkle on screen).
 * The games cost nothing and the snack's food is pretend, so nothing is taken from your bag. */
const CareGames = Object.freeze({
  GAMES: Object.freeze(['bath', 'brush', 'snack', 'bows']),
  REACH: 4.5,                                                                      // tiles: the pony must be close by
  /** The bows a pony wears (the Bows game): up to 6 of [x, y, colour, kind], x / y in the pony's own sprite pixels from its feet, facing right. */
  COLORS: Object.freeze(['#ff5fa2', '#ff4d4d', '#ffe14d', '#5fd16a', '#4dafff', '#a46bff']),
  KINDS: Object.freeze(['bow', 'star', 'flower']),
  MAX_BOWS: 6,
  cleanBows(v) {
    if (!Array.isArray(v)) return undefined;
    const out = [];
    for (const b of v.slice(0, 6)) if (Array.isArray(b) && b.length === 4 && b.every(Number.isFinite)) out.push([Math.max(-70, Math.min(70, Math.round(b[0]))), Math.max(-100, Math.min(10, Math.round(b[1]))), Math.max(0, Math.min(5, b[2] | 0)), Math.max(0, Math.min(2, b[3] | 0))]);
    return out.length ? out : undefined;
  },
  LINES: Object.freeze({
    bath: ['So clean and sparkly!', 'Bubbles! I love bubbles!', 'I feel so fresh!'],
    brush: ['My mane is so soft now!', 'That tickles! Thank you!', 'Look how shiny I am!'],
    snack: ['Yum yum yum!', 'That was delicious!', 'My tummy is happy!'],
    bows: ['Do I look pretty?', 'I love my bows!', 'I feel like a princess!']
  })
});

Object.assign(GameServer.prototype, {
  _careGame(id, cmd) {
    const p = this.players[id], a = cmd && typeof cmd.animal === 'string' ? this.animals.animals[cmd.animal] : null, game = cmd && cmd.game;
    if (!p || !a || a.owner !== id || !AnimalDefs[a.type].pony || !CareGames.GAMES.includes(game) || !sameGrid(a, p)) return;
    if (Math.hypot(a.x - p.x, a.y - p.y) > CareGames.REACH) return;
    const cooling = a.cool && this.tick < (a.cool[id + ':care'] || 0);              // (games played back to back: still a happy pony, just no extra hearts)
    if (!cooling) { const result = this.friendship.act(id, a, 'care'); if (result && !result.cooling) this._ponyXp(a, CONFIG.sim.ponyLeveling.groomXp); }
    const lines = CareGames.LINES[game];
    this._ponySay(a, lines[Math.floor(this._chatRand() * lines.length)], true);
    this.pendingEvents.push({ type: 'ponyCared', to: id, id: a.id, game, x: a.x, y: a.y });
  },
  /** The bows on one of your ponies changed in the Bows game: { animal, bows } (no reward: that comes when the game is finished). */
  _ponyBows(id, cmd) {
    const p = this.players[id], a = cmd && typeof cmd.animal === 'string' ? this.animals.animals[cmd.animal] : null;
    if (!p || !a || a.owner !== id || !AnimalDefs[a.type].pony || !sameGrid(a, p) || Math.hypot(a.x - p.x, a.y - p.y) > CareGames.REACH) return;
    const bows = CareGames.cleanBows(cmd.bows);
    if (bows) a.bows = bows; else delete a.bows;
    this._petsMemo = null;
  }
});
