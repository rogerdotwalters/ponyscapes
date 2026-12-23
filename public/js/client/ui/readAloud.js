'use strict';
/* CLIENT - READ ALOUD, for players who cannot read yet (the game is for 4 to 6 year olds first). A friendly voice (the browser's own speech, nothing
 * is sent anywhere) says:
 *   - every message to you (a notice: "Caught a sandy lizard!"),
 *   - what a villager answers when you talk to them, and what your own ponies say to you,
 *   - the helper friend's ideas (helperFriend.js),
 *   - any text in a window you press and hold (a long press: half a second), or tap with the speaker button.
 * Settings > Read to me turns it off (kept in this browser). Emoji and symbols are left out of what is said, a message is not said twice in a row
 * within a few seconds, and only the newest few wait their turn. */
const ReadAloud = (() => {
  const KEY = 'ponyscapes.readAloud', SPEED_KEY = 'ponyscapes.readAloudSlow';
  const ok = typeof window !== 'undefined' && 'speechSynthesis' in window && typeof SpeechSynthesisUtterance !== 'undefined';
  let voice = null, last = '', lastAt = 0, queue = 0;
  const load = k => { try { return localStorage.getItem(k); } catch (e) { return null; } };
  const save = (k, v) => { try { localStorage.setItem(k, v); } catch (e) { /* this browser keeps nothing */ } };
  /** A warm, clear English voice if the browser has one. */
  function pickVoice() {
    if (!ok) return null;
    const all = speechSynthesis.getVoices().filter(v => /^en/i.test(v.lang));
    const like = [/samantha/i, /karen/i, /moira/i, /tessa/i, /google uk english female/i, /google us english/i, /female/i, /zira/i, /aria/i, /jenny/i];
    for (const re of like) { const v = all.find(x => re.test(x.name)); if (v) return v; }
    return all[0] || null;
  }
  if (ok) { voice = pickVoice(); speechSynthesis.onvoiceschanged = () => { voice = pickVoice(); }; }
  /** The words of a text without emoji, symbols, or markup ("\u2728 Rare! \u2728" -> "Rare!"). */
  function clean(text) {
    return String(text || '').replace(/<[^>]*>/g, ' ')
      .replace(/[\u{1F000}-\u{1FAFF}\u{2600}-\u{27BF}\u{2B00}-\u{2BFF}\u{FE0F}\u{200D}\u{2190}-\u{21FF}\u{25A0}-\u{25FF}]/gu, ' ')
      .replace(/[_*#|~^]+/g, ' ').replace(/\s+/g, ' ').trim();
  }
  const api = {
    supported: ok,
    get on() { return load(KEY) !== '0'; },
    set on(v) { save(KEY, v ? '1' : '0'); if (!v) api.stop(); },
    get slow() { return load(SPEED_KEY) === '1'; },
    set slow(v) { save(SPEED_KEY, v ? '1' : '0'); },
    clean,
    /** Say something. opts.now: stop what is being said first (a press-and-hold); opts.force: even with Read to me off (the speaker button). */
    say(text, opts = {}) {
      if (!ok || (!api.on && !opts.force)) return false;
      const words = clean(text).slice(0, 300);
      if (!words || !/[a-z0-9]/i.test(words)) return false;
      const t = performance.now();
      if (words === last && t - lastAt < 4000 && !opts.now) return false;            // (the same message twice in a row is said once)
      last = words; lastAt = t;
      if (opts.now) { speechSynthesis.cancel(); queue = 0; }
      if (queue >= 3) { speechSynthesis.cancel(); queue = 0; }                        // (never a long backlog: the newest is what matters)
      const u = new SpeechSynthesisUtterance(words);
      if (voice) u.voice = voice;
      u.lang = (voice && voice.lang) || 'en-GB'; u.rate = api.slow ? 0.75 : 0.95; u.pitch = 1.15; u.volume = 1;
      queue++; u.onend = u.onerror = () => { queue = Math.max(0, queue - 1); };
      try { speechSynthesis.speak(u); } catch (e) { queue = 0; return false; }
      return true;
    },
    stop() { if (ok) { speechSynthesis.cancel(); queue = 0; } },
    /** Wire the game up: notices, villagers' answers, your ponies' words, and press-and-hold on any window text. */
    attach(game) {
      const near = e => !Number.isFinite(e.x) || !game.local || Math.hypot(e.x - game.local.x, e.y - game.local.y) < 14;
      const dull = /A new pony came to|moved into a free bed|camps; build|treasury|wage|profession|Lv ?\d|XP\b|\bstall\b/i;   // (town bookkeeping far away: shown, not read out)
      game.events.on('notice', e => { if (e && e.to === game.myId && e.text && near(e) && !dull.test(e.text)) api.say(e.text); });
      game.events.on('ponySay', e => {                                                  // your own pony talking to you
        const a = e && game.latestAnimals && game.latestAnimals()[e.id];
        if (a && a.owner === game.myId && e.text) api.say(e.text);
      });
      let asked = null;                                                                 // the villager you just spoke to: their answer is read out
      const talk = game.talkTo && game.talkTo.bind(game);
      if (talk) game.talkTo = (npcId, ...rest) => { asked = { id: npcId, at: performance.now(), said: api._npcSay(game, npcId) }; return talk(npcId, ...rest); };
      setInterval(() => {
        if (!asked) return;
        if (performance.now() - asked.at > 4000) { asked = null; return; }
        const now = api._npcSay(game, asked.id);
        if (now && now !== asked.said) { api.say(now); asked = null; }
      }, 200);
    },
    _npcSay(game, id) { const n = game.npcs && (typeof game.npcs === 'function' ? game.npcs() : game.npcs)[id]; return n && n.say ? String(n.say) : ''; },
    /** Press and hold on any text in a window (half a second, without moving): it is read out. */
    _holdToHear(root) {
      let timer = null, start = null;
      const target = el => el && el.closest && el.closest('.panel, [id$="Panel"], #menuPanel, .lobbyCard, #toasts, .tip, button, label');
      const textOf = el => {
        const t = el.closest('p, li, h1, h2, h3, h4, button, label, .gtitle, .bnWho, .tmsg, .menunote, span, b, div');
        return (t && t.innerText) || el.innerText || '';
      };
      root.addEventListener('pointerdown', e => {
        if (!target(e.target)) return;
        start = { x: e.clientX, y: e.clientY, el: e.target };
        clearTimeout(timer);
        timer = setTimeout(() => { if (start) { const text = textOf(start.el); if (text && api.say(text, { now: true, force: true })) api._flash(start.el); } }, 550);
      }, true);
      const cancel = e => { if (start && (!e || e.type !== 'pointermove' || Math.hypot(e.clientX - start.x, e.clientY - start.y) > 12)) { clearTimeout(timer); start = null; } };
      root.addEventListener('pointerup', cancel, true); root.addEventListener('pointercancel', cancel, true); root.addEventListener('pointermove', cancel, true);
    },
    /** A little glow on what is being read, so the child sees which words they hear. */
    _flash(el) {
      const t = el.closest('p, li, h1, h2, h3, button, label, span, b, div') || el;
      t.classList.add('readingAloud'); setTimeout(() => t.classList.remove('readingAloud'), 1600);
    }
  };
  if (typeof document !== 'undefined') {                                                // press-and-hold works everywhere, the title screen too
    const go = () => api._holdToHear(document.body);
    if (document.body) go(); else document.addEventListener('DOMContentLoaded', go);
  }
  return api;
})();
