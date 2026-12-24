'use strict';
/* TOOLS - the little players' helpers (client/ui): read-aloud's text cleaning, Twinkle's ideas (helperFriend.js) and the sticker book (stickers.js),
 * run in the headless game with a fake browser store. */
const fs = require('fs'), path = require('path');
const { run } = require('./headless')();
let fails = 0; const ok = (c, m) => { console.log((c ? 'ok   ' : 'FAIL ') + m); if (!c) fails++; };
run(`globalThis.localStorage = { getItem: k => globalThis.__st[k] ?? null, setItem: (k, v) => { globalThis.__st[k] = String(v); }, removeItem: k => { delete globalThis.__st[k]; } }; globalThis.__st = {};`);
for (const f of ['readAloud.js', 'helperFriend.js', 'stickers.js', 'careGamesUI.js']) run(fs.readFileSync(path.join(__dirname, '..', 'public', 'js', 'client', 'ui', f), 'utf8').replace(/^const (\w+) =/m, 'globalThis.$1 ='));

ok(run(`ReadAloud.clean('\\u{1F98E} Caught a <b>sandy</b> lizard!  \\u2728')`) === 'Caught a sandy lizard!', 'read-aloud leaves out emoji and markup');
const ideas = run(`HelperFriend.IDEAS.map(i => i.id)`);
ok(ideas.length >= 8 && ideas.includes('hug') && ideas.includes('barn'), 'Twinkle has her ideas: ' + ideas.join(', '));
ok(run(`HelperFriend.IDEAS.every(i => typeof i.say === 'string' && i.say.length < 110 && typeof i.can === 'function' && (i.done || i.arrive || i.finished))`), 'every idea is short to say, and has a way to be done');
const fakeGame = `({ myId: 'p1', local: { x: 10, y: 10 }, grid: '', npcs: { n1: { x: 12, y: 10 } }, inventory: { slots: [{ id: 'apple' }] }, latestAnimals: () => ({ a1: { id: 'a1', type: Object.keys(AnimalDefs).find(k => AnimalDefs[k].pony), owner: 'p1', x: 11, y: 10 } }) })`;
ok(run(`(() => { const g = ${fakeGame}, i = HelperFriend.IDEAS.find(x => x.id === 'hug'); return i.can(g) && i.done(g, { type: 'friend', to: 'p1', id: 'a1' }) && !i.done(g, { type: 'friend', to: 'p2', id: 'a1' }); })()`), 'hugging your pony finishes "hug" (and only for you)');
ok(run(`(() => { const g = ${fakeGame}, i = HelperFriend.IDEAS.find(x => x.id === 'hello'); return i.done(g, { type: 'friend', to: 'p1', id: 'n1' }) && !i.done(g, { type: 'friend', to: 'p1', id: 'a1' }); })()`), 'saying hello to a villager finishes "hello", not your own pony');

const pages = run(`[Stickers.list('animals').length, Stickers.list('colours').length, Stickers.list('did').length]`);
ok(pages[0] >= 20 && pages[1] >= 60 && pages[2] === ideas.length + 4, 'sticker pages: ' + pages.join(' / '));
ok(run(`Stickers.list('colours').filter(s => s.rare).length`) >= 20, 'the rare mutations are stickers too (with a gold edge)');
ok(run(`new Set(Stickers.all().map(s => s.id)).size === Stickers.all().length`), 'no sticker twice');
ok(run(`Stickers.award('animal_frog') === true && Stickers.award('animal_frog') === false && Stickers.has('animal_frog')`), 'a sticker is given once');
ok(run(`Stickers.award('animal_dragon') === false && Stickers.award('morph_sheep_nope') === false`), 'no stickers for things that are not in the book');
ok(run(`JSON.parse(globalThis.__st['ponyscapes.stickers']).animal_frog > 0`), 'the book is kept in the browser');
ok(run(`Stickers.list('colours').every(s => s.hint && s.hint.length > 10)`), 'every missing colour sticker has a hint to say');
ok(run(`CareGamesUI.GAMES.map(g => g.id).join()`) === run(`CareGames.GAMES.join()`), 'the care window has the same four games as the server');
ok(run(`CareGamesUI.GAMES.every(g => Stickers.list('did').some(s => s.id === 'care_' + g.id))`), 'every care game has its sticker');
ok(run(`HelperFriend.IDEAS.some(i => i.id === 'care' && i.done({ myId: 'p1' }, { type: 'ponyCared', to: 'p1' }))`), 'Twinkle can suggest looking after your pony');
console.log(fails ? `${fails} FAIL` : 'all ok');
process.exitCode = fails ? 1 : 0;
