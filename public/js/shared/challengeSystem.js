'use strict';
/* SHARED (server) - the daily challenges (data/challenges.js): each game day brings new spelling and counting puzzles; a right answer pays
 * Challenges.REWARD coins (once a day per puzzle and per player), and doing all of them pays Challenges.BONUS more. A wrong answer costs nothing:
 * try again. Once a puzzle is solved its BONUS ROUND opens (the same kind, fewer helpers) and pays Challenges.BONUS_REWARD more. How many puzzles each player has solved in all is kept (it sets the level) and saved. */
class ChallengeSystem {
  constructor(server) { this.s = server; this.day = -1; this.done = {}; this.bonus = {}; this.solved = {}; this.rev = 1; this.sentRev = {}; }

  update(tick) {
    const day = DayCycle.dayAt(tick);
    if (day !== this.day) { this.day = day; this.done = {}; this.bonus = {}; this.rev++; }        // a new day: new puzzles for everyone
  }
  list(id) { return Challenges.forDay(this.day, Challenges.levelFor(this.solved[id])); }
  bonusList(id) { return Challenges.bonusFor(this.day, Challenges.levelFor(this.solved[id])); }

  /** A player's answer to puzzle k: right pays coins (the first time today), and says so either way (event 'chResult'). */
  answer(id, k, answer, bonus) {
    if (bonus) { this._bonus(id, k, answer); return; }
    const S = this.s, inv = S.inventories[id], list = this.list(id), ch = list[k | 0];
    if (!inv || !ch || this.day < 0) return;
    const mine = this.done[id] || (this.done[id] = {}), ok = Challenges.check(ch, answer);
    let coins = 0, all = false;
    if (ok && !mine[ch.k]) {
      mine[ch.k] = 1; coins = Challenges.REWARD; this.solved[id] = (this.solved[id] | 0) + 1;
      if (list.every(c => mine[c.k])) { all = true; coins += Challenges.BONUS; }
      inv.add('gold_coin', coins); S.inventoryRev[id]++;
      this.rev++;
    }
    S.pendingEvents.push({ type: 'chResult', to: id, k: ch.k, ok, coins, all });
  }

  /** A bonus round's answer: only once its puzzle is solved; pays once a day. */
  _bonus(id, k, answer) {
    const S = this.s, inv = S.inventories[id], ch = this.bonusList(id)[k | 0], mine = this.done[id] || {}, got = this.bonus[id] || (this.bonus[id] = {});
    if (!inv || !ch || this.day < 0 || !mine[ch.k]) return;
    const ok = Challenges.check(ch, answer); let coins = 0;
    if (ok && !got[ch.k]) { got[ch.k] = 1; coins = Challenges.BONUS_REWARD; inv.add('gold_coin', coins); S.inventoryRev[id]++; this.rev++; }
    S.pendingEvents.push({ type: 'chResult', to: id, k: ch.k, ok, coins, all: false, bonus: true });
  }

  stateFor(id) { const mine = this.done[id] || {}; return { day: this.day, level: Challenges.levelFor(this.solved[id]), solved: this.solved[id] | 0, list: this.list(id), done: this.list(id).map(c => !!mine[c.k]), reward: Challenges.REWARD, bonus: Challenges.BONUS,
    bonusList: this.bonusList(id), bonusDone: this.bonusList(id).map(c => !!(this.bonus[id] && this.bonus[id][c.k])), bonusReward: Challenges.BONUS_REWARD }; }
  updateFor(id) { const key = this.rev + ':' + this.day; if (this.sentRev[id] === key) return null; this.sentRev[id] = key; return this.stateFor(id); }
  forget(id) { delete this.sentRev[id]; }

  exportState() { return { day: this.day, done: JSON.parse(JSON.stringify(this.done)), bonus: JSON.parse(JSON.stringify(this.bonus)), solved: Object.assign({}, this.solved) }; }
  restore(saved) {
    this.done = {}; this.bonus = {}; this.solved = {};
    if (!saved || typeof saved !== 'object') return;
    if (Number.isInteger(saved.day)) this.day = saved.day;
    if (saved.solved && typeof saved.solved === 'object') for (const id in saved.solved) { const n = saved.solved[id]; if (Number.isInteger(n) && n > 0) this.solved[id] = Math.min(n, 1e6); }
    if (saved.done && typeof saved.done === 'object') for (const id in saved.done) { const d = saved.done[id]; if (d && typeof d === 'object') { this.done[id] = {}; for (const k of [0, 1, 2, 3, 4, 5, 6, 7]) if (d[k]) this.done[id][k] = 1; } }
    if (saved.bonus && typeof saved.bonus === 'object') for (const id in saved.bonus) { const d = saved.bonus[id]; if (d && typeof d === 'object') { this.bonus[id] = {}; for (const k of [0, 1, 2, 3, 4, 5, 6, 7]) if (d[k]) this.bonus[id][k] = 1; } }
    this.rev++;
  }
}
