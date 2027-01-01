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
  /** Is a window open (any panel, the lobby, a dialogue)? Called a few times a second, so the list of windows is found once (and again only when a
   *  new one is added to the page), and one shut by its inline style is passed over without a measure (a measure makes the browser lay out the page). */
  window() {
    const list = Quiet._windows();
    for (const el of list) {
      if (el.hidden || el.style.display === 'none') continue;
      if (el.getClientRects().length && el.getBoundingClientRect().width > 40 && getComputedStyle(el).display !== 'none') return true;   // (offsetParent is null for fixed windows: measure instead)
    }
    return false;
  },
  _windows() {
    if (Quiet._list && !Quiet._stale) return Quiet._list;
    const sel = '[id$="Panel"], #lobby, #dialogue, #chWin';
    if (!Quiet._watch && typeof MutationObserver !== 'undefined') {                      // (a window made later, or given its id later: look again)
      const hit = n => n.nodeType === 1 && (n.matches(sel) || (n.firstElementChild && n.querySelector(sel)));
      Quiet._watch = new MutationObserver(recs => { if (Quiet._stale) return; for (const r of recs) if (r.type === 'attributes' ? hit(r.target) : [...r.addedNodes].some(hit)) { Quiet._stale = true; return; } });
      Quiet._watch.observe(document.documentElement, { childList: true, subtree: true, attributes: true, attributeFilter: ['id'] });
    }
    Quiet._stale = !Quiet._watch;                                                       // (no observer: look every time)
    return (Quiet._list = [...document.querySelectorAll(sel)]);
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
