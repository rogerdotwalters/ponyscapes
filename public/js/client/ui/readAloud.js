'use strict';
/* CLIENT - READ ALOUD, for players who cannot read yet (the game is for 4 to 6 year olds first). A friendly voice (the browser's own speech, nothing
 * is sent anywhere) says:
 *   - every message to you (a notice: "Caught a sandy lizard!"),
 *   - what a villager answers when you talk to them, and what your own ponies say to you,
 *   - the helper friend's ideas (helperFriend.js),
 *   - any text in a window you press and hold (a long press: half a second), or tap with the speaker button.
 * Settings > Read to me turns it off (kept in this browser). Emoji and symbols are left out of what is said, a message is not said twice in a row
 * within a few seconds, and only the newest few wait their turn.
 * HINTS (ReadAloud.hint, or say with opts.hint) are always said, with the same natural voice: every hint in the game goes through it (the care games,
 * Puff's ideas and finds, the shop counter, the garden, the memory game, the Round-Up, the blueprint, getting up when you are down). VOICE below switches everything else off in one place (then
 * press-and-hold does nothing and the speaker buttons and "Read to me" switches are hidden).
 * LESS ROBOTIC: the browser's best voice is chosen by score (the natural, neural, enhanced and premium voices first: Edge's "Natural" voices,
 * Apple's Enhanced and Premium ones, Google's), it speaks at a natural pitch and pace, and a long text is said a sentence at a time, which gives
 * real pauses between sentences (and keeps Chrome from cutting a long one off). Better voices can be added on the device: on an iPad, Settings >
 * Accessibility > Spoken Content > Voices (download an Enhanced or Premium voice such as Ava or Serena); on Windows, Edge's Natural voices. */
const ReadAloud = (() => {
  const KEY = 'ponyscapes.readAloud', SPEED_KEY = 'ponyscapes.readAloudSlow';
  const HINTY = /\b(full|need|needs|cannot|can't|can not|try|first|find|put|take|drag|tap|go to|walk|bring|no room|too|not enough)\b/i;   // (a notice that tells you what to do)
  const VOICE = true;                                                                   // (false: only hints are said)
  const ok = typeof window !== 'undefined' && 'speechSynthesis' in window && typeof SpeechSynthesisUtterance !== 'undefined';
  let voice = null, last = '', lastAt = 0, queue = 0;
  const load = k => { try { return localStorage.getItem(k); } catch (e) { return null; } };
  const save = (k, v) => { try { localStorage.setItem(k, v); } catch (e) { /* this browser keeps nothing */ } };
  /** The warmest, most natural English voice the browser has: the score favours the neural / enhanced / premium voices, then known friendly
   *  ones, then voices for the player's own English, and steers clear of the old robotic ones (eSpeak, the novelty Mac voices). */
  const GOOD = [[/natural|neural/i, 60], [/premium/i, 55], [/enhanced/i, 50], [/\b(ava|zoe|serena|kate|allison|susan|jenny|aria|sonia|libby|emma|michelle|ana)\b/i, 30],
    [/google (uk english female|us english)/i, 28], [/samantha|karen|moira|tessa|fiona|victoria/i, 22], [/female/i, 8]];
  const BAD = /espeak|zarvox|trinoids|whisper|bells|boing|bubbles|cellos|bad news|good news|organ|jester|superstar|albert|fred|junior|ralph|hysterical|deranged|pipe|wobble/i;
  function score(v) {
    let s = BAD.test(v.name) ? -100 : 0;
    for (const [re, n] of GOOD) if (re.test(v.name)) s += n;
    const mine = (typeof navigator !== 'undefined' && navigator.language) || 'en-GB';
    if (v.lang && v.lang.toLowerCase() === mine.toLowerCase()) s += 6; else if (/^en-(gb|us|au|ie)/i.test(v.lang)) s += 3;
    if (v.localService === false) s += 4;                                                // (online voices are usually the neural ones)
    return s;
  }
  function pickVoice() {
    if (!ok) return null;
    const all = speechSynthesis.getVoices().filter(v => /^en/i.test(v.lang));
    return all.slice().sort((a, b) => score(b) - score(a))[0] || null;
  }
  if (ok) { voice = pickVoice(); speechSynthesis.onvoiceschanged = () => { voice = pickVoice(); }; }
  /** The words of a text without emoji, symbols, or markup ("\u2728 Rare! \u2728" -> "Rare!"). */
  function clean(text) {
    return String(text || '').replace(/<[^>]*>/g, ' ')
      .replace(/[\u{1F000}-\u{1FAFF}\u{2600}-\u{27BF}\u{2B00}-\u{2BFF}\u{FE0F}\u{200D}\u{2190}-\u{21FF}\u{25A0}-\u{25FF}]/gu, ' ')
      .replace(/[_*#|~^]+/g, ' ').replace(/\s+/g, ' ').trim();
  }
  const api = {
    supported: ok && VOICE,
    hints: ok,                                                                            // (hints are said even while the voice is off)
    get on() { return load(KEY) !== '0'; },
    set on(v) { save(KEY, v ? '1' : '0'); if (!v) api.stop(); },
    get slow() { return load(SPEED_KEY) === '1'; },
    set slow(v) { save(SPEED_KEY, v ? '1' : '0'); },
    clean,
    /** A hint: said now, even with Read to me off; the same hint is not said again within a few seconds. */
    hint(text) {
      const w = clean(text || ''), t = performance.now();
      if (!w || (w === api._lastHint && t - api._lastHintAt < 5000)) return false;
      api._lastHint = w; api._lastHintAt = t;
      return api.say(text, { now: true, hint: true });
    },
    _lastHint: '', _lastHintAt: 0,
    /** Say something. opts.now: stop what is being said first (a press-and-hold); opts.force: even with Read to me off (the speaker button);
     *  opts.hint: a care game hint, said even while the voice is off for everything else. */
    say(text, opts = {}) {
      if (!ok || (!VOICE && !opts.hint) || (!api.on && !opts.force && !opts.hint)) return false;
      const words = clean(text).slice(0, 300);
      if (!words || !/[a-z0-9]/i.test(words)) return false;
      const t = performance.now();
      if (words === last && t - lastAt < 4000 && !opts.now) return false;            // (the same message twice in a row is said once)
      last = words; lastAt = t;
      if (opts.now) { speechSynthesis.cancel(); queue = 0; }
      if (queue >= 3) { speechSynthesis.cancel(); queue = 0; }                        // (never a long backlog: the newest is what matters)
      const parts = words.match(/[^.!?]+[.!?]*/g) || [words];                           // (a sentence at a time: real pauses between them)
      try { for (const p of parts) { const t = p.trim(); if (!t) continue; const u = api._utter(t); queue++; u.onend = u.onerror = () => { queue = Math.max(0, queue - 1); }; speechSynthesis.speak(u); } }
      catch (e) { queue = 0; return false; }
      return true;
    },
    /** One sentence, in the chosen voice, at a natural pitch and pace (a question goes up a touch, an exclamation is a little brighter). */
    _utter(t) {
      const u = new SpeechSynthesisUtterance(t);
      if (voice) u.voice = voice;
      const natural = voice && /natural|neural|premium|enhanced/i.test(voice.name);
      u.lang = (voice && voice.lang) || 'en-GB'; u.rate = (api.slow ? 0.78 : 0.94) * (natural ? 1 : 0.97); u.volume = 1;
      u.pitch = natural ? 1 : /\?$/.test(t) ? 1.12 : /!$/.test(t) ? 1.08 : 1.04;           // (a high pitch is what makes the plain voices sound robotic)
      return u;
    },
    stop() { if (ok) { speechSynthesis.cancel(); queue = 0; } },
    /** Wire the game up: notices, villagers' answers, your ponies' words, and press-and-hold on any window text. */
    attach(game) {
      const near = e => !Number.isFinite(e.x) || !game.local || Math.hypot(e.x - game.local.x, e.y - game.local.y) < 14;
      const dull = /A new pony came to|moved into a free bed|camps; build|treasury|wage|profession|Lv ?\d|XP\b|\bstall\b/i;   // (town bookkeeping far away: shown, not read out)
      game.events.on('notice', e => { if (e && e.to === game.myId && e.text && near(e) && !dull.test(e.text)) { if (HINTY.test(e.text)) api.hint(e.text); else api.say(e.text); } });   // (a notice that tells you what to do is a hint: always said)
      game.events.on('ponySay', e => {                                                  // your own pony talking to you
        const a = e && game.latestAnimals && game.latestAnimals()[e.id];
        if (a && a.owner === game.myId && e.text && !(game.adventure && game.adventure.on)) api.say(e.text);     // (not during a quest: the quest's own words come first)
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
  if (ok && VOICE && typeof document !== 'undefined') {                                                // press-and-hold works everywhere, the title screen too
    const go = () => api._holdToHear(document.body);
    if (document.body) go(); else document.addEventListener('DOMContentLoaded', go);
  }
  return api;
})();
