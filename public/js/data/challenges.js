'use strict';
/* DATA - the daily challenges: little spelling and counting puzzles for young players (about 4 years old), new every game day, each paying coins
 * (challengeSystem.js checks the answers and pays; challengeUI.js draws them).
 *   spell  a picture and its word: put the letter tiles in order (the letters are shown faintly in the boxes to match, for a beginner)
 *   count  "How many?": count the pictures, tap the number
 *   add    pictures plus pictures: how many in all?
 *   next   what number comes next? (1, 2, 3, ...)
 *   match  a big capital letter: tap its small letter (A -> a), each letter in its alphabet colour so the right one matches
 * Every day has the same puzzles for every player (made from the day number), in a fixed order: spell, count, spell, add / next, match.
 * BONUS ROUNDS: once a puzzle is solved, a new one of the same kind comes with fewer helpers, for Challenges.BONUS_REWARD more coins: no faint
 *   letters in the boxes and two extra letter tiles; no tap-to-count numbers; no numbers under the pictures; no number words on the buttons;
 *   the number line counts DOWN; and the letter match goes small to BIG, all letters one colour, against look-alikes (b d p q).
 * LEVEL 1 (the start): three-letter words, counting to 10, sums to 6. After 30 puzzles solved, LEVEL 2 mixes in four-letter words and sums to 10. */
const Challenges = (() => {
  const WORDS1 = [['CAT', '\u{1F431}'], ['DOG', '\u{1F436}'], ['PIG', '\u{1F437}'], ['COW', '\u{1F42E}'], ['HEN', '\u{1F414}'], ['FOX', '\u{1F98A}'], ['BEE', '\u{1F41D}'],
    ['BUG', '\u{1F41B}'], ['BAT', '\u{1F987}'], ['ANT', '\u{1F41C}'], ['OWL', '\u{1F989}'], ['SUN', '\u2600\uFE0F'], ['HAT', '\u{1F3A9}'], ['BUS', '\u{1F68C}'],
    ['CAR', '\u{1F697}'], ['BED', '\u{1F6CF}\uFE0F'], ['CUP', '\u2615'], ['EGG', '\u{1F95A}'], ['KEY', '\u{1F511}'], ['BOX', '\u{1F4E6}'], ['PIE', '\u{1F967}'],
    ['BOW', '\u{1F380}'], ['MAP', '\u{1F5FA}\uFE0F'], ['NUT', '\u{1F95C}'], ['ZOO', '\u{1F992}'], ['WEB', '\u{1F578}\uFE0F'], ['JAM', '\u{1F353}'], ['TOP', '\u{1F51D}']];
  const WORDS2 = [['PONY', '\u{1F434}'], ['STAR', '\u2B50'], ['MOON', '\u{1F319}'], ['CAKE', '\u{1F382}'], ['FISH', '\u{1F41F}'], ['FROG', '\u{1F438}'], ['DUCK', '\u{1F986}'],
    ['TREE', '\u{1F333}'], ['BOAT', '\u26F5'], ['BALL', '\u26BD'], ['BEAR', '\u{1F43B}'], ['BIRD', '\u{1F426}'], ['RAIN', '\u{1F327}\uFE0F'], ['MILK', '\u{1F95B}'], ['SHOE', '\u{1F45F}']];
  const THINGS = [['\u{1F34E}', 'apples'], ['\u{1F353}', 'strawberries'], ['\u2B50', 'stars'], ['\u{1F41F}', 'fish'], ['\u{1F338}', 'flowers'], ['\u{1F98B}', 'butterflies'],
    ['\u{1F344}', 'mushrooms'], ['\u{1F9C1}', 'cupcakes'], ['\u{1F388}', 'balloons'], ['\u{1F430}', 'bunnies'], ['\u{1F955}', 'carrots'], ['\u{1F49C}', 'hearts']];
  const EXTRA = 'ABDEGHMNOPRSTU';                               // (an extra letter tile, not in the word, to think about)
  const rng = seed => () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; };
  const pick = (r, list) => list[Math.floor(r() * list.length)];
  /** Number buttons: the answer and three near numbers, 1 or more, in order. */
  function choices(r, ans, max) {
    const set = new Set([ans]);
    for (let d = 1; set.size < 4 && d < 20; d++) { if (r() < 0.5) { if (ans - d >= 1) set.add(ans - d); if (set.size < 4 && ans + d <= max + 2) set.add(ans + d); } else { if (ans + d <= max + 2) set.add(ans + d); if (set.size < 4 && ans - d >= 1) set.add(ans - d); } }
    return [...set].sort((a, b) => a - b);
  }
  function spell(r, level, avoid, bonus) {
    const pool = level >= 2 && r() < 0.5 ? WORDS2 : WORDS1;
    let w; for (let t = 0; t < 8; t++) { w = pick(r, pool); if (w[0] !== avoid) break; }
    const extra = [...EXTRA].filter(ch => !w[0].includes(ch));
    const tiles = [...w[0], pick(r, extra)];
    if (bonus) tiles.push(pick(r, extra.filter(ch => !tiles.includes(ch))));
    for (let i = tiles.length - 1; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [tiles[i], tiles[j]] = [tiles[j], tiles[i]]; }
    return { kind: 'spell', word: w[0], pic: w[1], tiles, ask: 'Spell the word!', answer: w[0] };
  }
  function count(r) {
    const n = 1 + Math.floor(r() * 10), t = pick(r, THINGS);
    return { kind: 'count', pic: t[0], n, ask: `How many ${t[1]}?`, options: choices(r, n, 10), answer: n };
  }
  function add(r, level) {
    const top = level >= 2 ? 10 : 6, sum = 2 + Math.floor(r() * (top - 1)), a = 1 + Math.floor(r() * (sum - 1)), t = pick(r, THINGS);
    return { kind: 'add', pic: t[0], a, b: sum - a, ask: `How many ${t[1]} in all?`, options: choices(r, sum, top), answer: sum };
  }
  function next(r, bonus) {
    if (bonus) { const top = 5 + Math.floor(r() * 6), seq = [top, top - 1, top - 2]; return { kind: 'next', seq, down: true, ask: 'Count down! What comes next?', options: choices(r, top - 3, 10), answer: top - 3 }; }
    const start = 1 + Math.floor(r() * 7), seq = [start, start + 1, start + 2];
    return { kind: 'next', seq, ask: 'What number comes next?', options: choices(r, start + 3, 10), answer: start + 3 };
  }
  const LOOK = { b: 'dpq', d: 'bpq', p: 'qbd', q: 'pbd', m: 'nw', n: 'mu', u: 'nv', w: 'mv', i: 'jl', l: 'it', c: 'eo', e: 'ca', h: 'nk', f: 'tl' };
  const ALPHA = 'ABCDEFGHIJKLMNOPRSTUW';
  /** Match a capital with its small letter (bonus: a small letter with its capital, against look-alikes). The answer is the exact letter. */
  function match(r, bonus) {
    const L = pick(r, ALPHA), low = L.toLowerCase(), set = new Set([bonus ? L : low]);
    const near = bonus && LOOK[low] ? [...LOOK[low]] : [];
    while (set.size < 4) { const c = near.length ? near.shift() : pick(r, ALPHA).toLowerCase(); set.add(bonus ? c.toUpperCase() : c); }
    const options = [...set]; for (let i = options.length - 1; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [options[i], options[j]] = [options[j], options[i]]; }
    return bonus ? { kind: 'match', show: low, ask: `Find the BIG letter for ${low}!`, options, answer: L, plain: true }
      : { kind: 'match', show: L, ask: `Find the little letter for ${L}!`, options, answer: low };
  }
  return {
    REWARD: 5,                                                  // coins for each puzzle
    BONUS: 10,                                                  // and these for doing all of the day's puzzles
    BONUS_REWARD: 5,                                            // a bonus round (fewer helpers), after its puzzle is solved
    LEVEL2_AT: 30,                                              // puzzles solved before the harder words and sums come in
    WORDS1, WORDS2, THINGS,
    levelFor(solved) { return (solved | 0) >= Challenges.LEVEL2_AT ? 2 : 1; },
    /** The puzzles of a game day: [{ k, kind, ask, answer, ... }] (the same for everyone at that level). */
    forDay(day, level = 1) {
      const r = rng(((day | 0) + 1) * 7919 + level * 104729);
      for (let i = 0; i < 3; i++) r();
      const a = spell(r, level), b = count(r), c = spell(r, level, a.word), d = (day | 0) % 2 ? next(r) : add(r, level), e = match(r);
      return [a, b, c, d, e].map((ch, k) => Object.assign(ch, { k }));
    },
    /** The bonus rounds of a game day: one per puzzle, the same kind, new numbers and words, with fewer helpers (bonus: true). */
    bonusFor(day, level = 1) {
      const base = Challenges.forDay(day, level), r = rng(((day | 0) + 1) * 15485863 + level * 7907);
      for (let i = 0; i < 3; i++) r();
      return base.map((ch, k) => {
        let b;
        if (ch.kind === 'spell') { for (let t = 0; t < 6; t++) { b = spell(r, level, ch.word, true); if (!base.some(x => x.word === b.word)) break; } }
        else if (ch.kind === 'count') { for (let t = 0; t < 6; t++) { b = count(r); if (b.n !== ch.n) break; } }
        else if (ch.kind === 'add') b = add(r, level);
        else if (ch.kind === 'match') b = match(r, true);
        else b = next(r, true);
        return Object.assign(b, { k, bonus: true });
      });
    },
    /** Is this the answer to puzzle `ch`? (a word for spelling, a number for the others) */
    check(ch, answer) { return !!ch && (ch.kind === 'spell' ? String(answer || '').toUpperCase() === ch.answer : ch.kind === 'match' ? String(answer) === ch.answer : Number(answer) === ch.answer); },
  };
})();
