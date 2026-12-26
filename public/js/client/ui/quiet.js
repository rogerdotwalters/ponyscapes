'use strict';
/* CLIENT - QUIET: one place that says when the screen should stay calm. While a quest is on (an adventure, a main character who came to find you,
 * Spike's visit, or a villager's quest you took), Puff's idea card, the Care button, the morning report, far-away notices and pony chatter all wait.
 * While a window is open, the little pop-ups wait too. */
const Quiet = {
  /** Is a quest on for us? */
  quest(game) {
    if (!game) return false;
    const a = game.adventure;
    if (a && (a.on || a.visit || a.spike)) return true;
    const log = game.questLog;
    return !!(log && log.active && Object.keys(log.active).length);
  },
  /** Is a window open (any panel, the lobby, a dialogue)? */
  window() {
    return [...document.querySelectorAll('[id$="Panel"]:not([hidden]), #lobby:not([hidden]), #dialogue:not([hidden]), #chWin:not([hidden])')]
      .some(el => el.getClientRects().length && el.getBoundingClientRect().width > 40 && getComputedStyle(el).display !== 'none');   // (offsetParent is null for fixed windows: measure instead)
  },
  /** Town bookkeeping that happens far away: not worth a pop-up. */
  dull: /A new pony came to|moved into a free bed|camps; build|treasury|wage|profession|Lv ?\d|XP\b|\bstall\b/i,
  /** Should this notice float up over your pony? Not town bookkeeping, not something far off, and during a quest only what happens right by you. */
  notice(game, e) {
    if (!e || !e.text || Quiet.dull.test(e.text)) return false;
    const L = game && game.local, far = Number.isFinite(e.x) && L ? Math.hypot(e.x - L.x, e.y - L.y) : (Number.isFinite(e.x) ? 99 : -1);
    if (far > 14) return false;
    if (Quiet.quest(game) && far < 0 && !/quest|adventure|\u2B50|found|got/i.test(e.text)) return false;   // (no place given: a general message; during a quest only the quest's own)
    return true;
  }
};
