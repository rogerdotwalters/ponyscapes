'use strict';
/* TOOLS - the daily challenges (data/challenges.js, shared/challengeSystem.js) and selling being off:  node tools/test-challenges.js
 * every day has four puzzles (spell, count, spell, add or next) made for a 4 year old, the same for everyone, new the next day; a right answer pays
 * coins once, all of them pay a bonus, a wrong one pays nothing; it all survives a save; players cannot sell things for coins. */
const assert = require('assert');
const { run } = require('./headless')();
let passed = 0;
const test = (name, fn) => { try { fn(); passed++; console.log('  ok   ' + name); } catch (e) { console.error('  FAIL ' + name + '\n       ' + (e.stack || e).split('\n').slice(0, 8).join('\n       ')); process.exitCode = 1; } };

run(`globalThis.S = new GameServer(5); globalThis.A = S.addPlayer(); globalThis.P = S.players[A]; globalThis.inv = S.inventories[A]; S.step();
  globalThis.gold = () => inv.count('gold_coin');`);

test('four puzzles a day, easy enough for a 4 year old, and the same for everyone', () => {
  const r = JSON.parse(run(`JSON.stringify((() => { const out = { kinds: [], bad: [] };
    for (let d = 0; d < 60; d++) { const L = Challenges.forDay(d, 1);
      out.kinds.push(L.map(c => c.kind).join(','));
      for (const c of L) {
        if (c.kind === 'spell' && (c.word.length !== 3 || c.tiles.length !== 4 || [...c.word].some(ch => !c.tiles.includes(ch)))) out.bad.push(c);
        if (c.kind === 'count' && (c.n < 1 || c.n > 10)) out.bad.push(c);
        if (c.kind === 'add' && (c.a + c.b > 6 || c.a < 1 || c.b < 1)) out.bad.push(c);
        if (c.options && (!c.options.includes(c.answer) || c.options.length !== 4 || c.options.some(n => n < 1))) out.bad.push(c);
      }
      if (L[0].word === L[2].word) out.bad.push('same word twice');
    }
    out.same = JSON.stringify(Challenges.forDay(7)) === JSON.stringify(Challenges.forDay(7));
    out.differ = JSON.stringify(Challenges.forDay(7)) !== JSON.stringify(Challenges.forDay(8));
    out.level2 = Challenges.forDay(3, 2).some(c => c.kind === 'spell' && c.word.length === 4) || Challenges.forDay(4, 2).some(c => c.kind === 'spell' && c.word.length === 4) || Challenges.forDay(5, 2).some(c => c.kind === 'spell' && c.word.length === 4);
    return out; })())`));
  assert.deepStrictEqual(r.bad, []);
  assert(r.kinds.every(k => /^spell,count,spell,(add|next),match$/.test(k)), r.kinds[0]);
  assert(r.same && r.differ, 'made from the day');
  assert(r.level2, 'level 2 brings four-letter words');
});

test('a right answer pays once, a wrong one nothing, all four pay a bonus', () => {
  const r = JSON.parse(run(`(() => { const st = S.challenges.stateFor(A), g0 = gold(), L = st.list;
    S.pendingEvents.length = 0;
    S.challenges.answer(A, 0, 'ZZZ'); const wrong = gold() - g0, ev0 = S.pendingEvents.find(e => e.type === 'chResult');
    S.challenges.answer(A, 0, L[0].answer.toLowerCase()); const one = gold() - g0;
    S.challenges.answer(A, 0, L[0].answer); const again = gold() - g0;
    for (const c of L.slice(1)) S.challenges.answer(A, c.k, c.answer);
    const all = gold() - g0, st2 = S.challenges.stateFor(A);
    return JSON.stringify({ wrong, okWrong: ev0.ok, one, again, all, done: st2.done, solved: st2.solved, R: Challenges.REWARD, B: Challenges.BONUS, snap: !!S.challenges.updateFor(A) }); })()`));
  assert.strictEqual(r.wrong, 0); assert.strictEqual(r.okWrong, false);
  assert.strictEqual(r.one, r.R); assert.strictEqual(r.again, r.R, 'once a day');
  assert.strictEqual(r.all, 5 * r.R + r.B);
  assert.deepStrictEqual(r.done, [true, true, true, true, true]); assert.strictEqual(r.solved, 5);
});

test('bonus rounds: fewer helpers, open once the puzzle is solved, pay once more', () => {
  const r = JSON.parse(run(`(() => { const T = new GameServer(5), B = T.addPlayer(); T.step(); const iv = T.inventories[B], g = () => iv.count('gold_coin');
    const L = T.challenges.list(B), X = T.challenges.bonusList(B), g0 = g();
    T.challenges.answer(B, 0, X[0].answer, true); const early = g() - g0;
    T.challenges.answer(B, 0, L[0].answer); const base = g() - g0;
    T.challenges.answer(B, 0, 'QQQ', true); const wrong = g() - g0;
    T.challenges.answer(B, 0, X[0].answer, true); const bonus = g() - g0;
    T.challenges.answer(B, 0, X[0].answer, true); const twice = g() - g0;
    let fewer = true, kinds = true;
    for (let d = 0; d < 40; d++) { const b = Challenges.bonusFor(d), a = Challenges.forDay(d);
      b.forEach((c, k) => { if (c.kind !== a[k].kind || !c.bonus) kinds = false;
        if (c.kind === 'spell' && (c.tiles.length !== c.word.length + 2 || c.word === a[k].word)) fewer = false;
        if (c.kind === 'next' && !(c.down && c.seq[0] > c.seq[1] && c.answer >= 1)) fewer = false;
        if (c.options && !c.options.includes(c.answer)) fewer = false; }); }
    return JSON.stringify({ early, base, wrong, bonus, twice, fewer, kinds, st: T.challenges.stateFor(B).bonusDone, R: Challenges.REWARD, BR: Challenges.BONUS_REWARD }); })()`));
  assert.strictEqual(r.early, 0, 'not before the puzzle'); assert.strictEqual(r.base, r.R); assert.strictEqual(r.wrong, r.R);
  assert.strictEqual(r.bonus, r.R + r.BR); assert.strictEqual(r.twice, r.bonus, 'once');
  assert(r.fewer && r.kinds); assert.deepStrictEqual(r.st, [true, false, false, false, false]);
});

test('a new day brings new puzzles, and it all survives a save', () => {
  const r = JSON.parse(run(`(() => { const world = SaveData.sanitizeWorld(JSON.parse(JSON.stringify(SaveData.exportWorld(S))));
    const T = new GameServer(5); SaveData.applyTimers(T, world);
    const kept = T.challenges.solved[A] === 5 && T.challenges.done[A] && T.challenges.done[A][3] === 1;
    const day = S.challenges.day; S.challenges.update(S.tick + 24 * 3600 * 30);
    const fresh = S.challenges.day !== day && S.challenges.stateFor(A).done.every(x => !x);
    return JSON.stringify({ kept, fresh }); })()`));
  assert(r.kept, 'restored'); assert(r.fresh, 'new day');
});

test('players cannot sell for coins (the General Store and the pony vendor)', () => {
  const r = JSON.parse(run(`(() => { inv.add('log', 3); const p0 = inv.purse; S._sell(A, 'log', 3);
    return JSON.stringify({ off: CONFIG.playerSelling === false, kept: inv.count('log') >= 3, purse: inv.purse === p0 }); })()`));
  assert(r.off && r.kept && r.purse);
});

test('coins are simple: one coin is a gold coin, small coins left over, prices in whole coins', () => {
  const r = JSON.parse(run(`JSON.stringify({ a: Coins.format(2500), b: Coins.format(130), c: Coins.format(40), d: Coins.format(0), e: Coins.format(100), k: Coins.kid(2537),
    whole: Object.keys(ItemDefs).every(id => Shops.coinPrice(Shops.price(id)) % 100 === 0), paper: Shops.coinPrice(Shops.price('wrapping_paper')) })`));
  assert.strictEqual(r.a, '25 coins'); assert.strictEqual(r.b, '1 coin and 3 small coins'); assert.strictEqual(r.c, '4 small coins');
  assert.strictEqual(r.d, 'no coins'); assert.strictEqual(r.e, '1 coin'); assert.deepStrictEqual(r.k, { coins: 25, small: 4 });
  assert(r.whole, 'every price is whole coins'); assert.strictEqual(r.paper, 100, 'a cheap thing costs 1 coin');
});

console.log(`${passed} passed`);
