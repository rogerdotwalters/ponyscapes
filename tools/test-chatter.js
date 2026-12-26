'use strict';
/* TOOLS - what ponies say fits where they are (shared/ponyChatter.js, data/ponies/chatter.js):  node tools/test-chatter.js
 * indoors: no stars, no "nice day", the rain on the roof, the furniture beside them; outside: rain and snow lines, no stars behind clouds,
 * fair-weather small talk only in fair weather. */
const assert = require('assert');
const { run } = require('./headless')();
let passed = 0;
const test = (name, fn) => { try { fn(); passed++; console.log('  ok   ' + name); } catch (e) { console.error('  FAIL ' + name + '\n       ' + (e.stack || e).split('\n').slice(0, 8).join('\n       ')); process.exitCode = 1; } };

run(`globalThis.S = new GameServer(4242); globalThis.A = S.addPlayer(); globalThis.P = S.players[A];
  globalThis.mk = () => { const a = S.animals.release('pony_earth', P.x + 1, P.y, A, undefined, { level: 1 }); a.leashed = false; a.main = false; return a; };
  globalThis.PA = mk(); globalThis.PB = mk();
  globalThis.sky = t => { S.weather._set(t); S.weather.target = Weather.layersOf(t); };
  globalThis.moods = (a, night, hour, n = 300) => { const o = new Set(); for (let i = 0; i < n; i++) o.add(S._ponyMood(a, night, hour)); return [...o]; };
  globalThis.talks = (n = 200) => { const o = new Set(); for (let i = 0; i < n; i++) { S.chatRecent = []; o.add(S._chatPick(PA, PB).join(' / ')); } return [...o]; };
  globalThis.indoors = () => { for (const a of [PA, PB]) { a.grid = 'room:0'; } };
  globalThis.outdoors = () => { for (const a of [PA, PB]) delete a.grid; };
  0`);

const STARS = /star/i, NICE = /nice day|lovely day|sunset|splash in the lake|race you/i;

test('outside on a clear night ponies may talk of stars; in the rain they never do', () => {
  const out = JSON.parse(run(`(() => { outdoors(); sky('clear'); const clear = moods(PA, true, 23).map(k => PonyChatter[k] || [k]).flat();
    sky('rain'); const rain = moods(PA, true, 23).map(k => PonyChatter[k] || [k]).flat(); const rainTalk = (DayCycle.hourAt = (() => 23), talks());
    return JSON.stringify({ clear, rain, rainTalk }); })()`));
  assert(out.clear.some(l => STARS.test(l)), 'stars on a clear night');
  assert(!out.rain.some(l => /Look at all the stars|moon is so bright/.test(l)), out.rain.join(' | '));
  assert(!out.rainTalk.some(t => /Too many stars/.test(t)), out.rainTalk.join('\n'));
});

test('indoors in the rain: rain on the roof, never stars or a nice day', () => {
  const out = JSON.parse(run(`(() => { indoors(); sky('rain'); const lines = moods(PA, true, 23).concat(moods(PA, false, 12)).map(k => PonyChatter[k] || [k]).flat(); const t = talks();
    outdoors(); return JSON.stringify({ lines, t }); })()`));
  assert(out.lines.some(l => /rain|roof|inside/i.test(l)), out.lines.join(' | '));
  for (const l of out.lines.concat(out.t)) assert(!STARS.test(l) && !NICE.test(l), 'not indoors: ' + l);
});

test('outside in the rain there is no "nice day" small talk', () => {
  const out = JSON.parse(run(`(() => { outdoors(); sky('rain'); const lines = moods(PA, false, 13).map(k => PonyChatter[k] || [k]).flat(); return JSON.stringify(lines); })()`));
  for (const l of out) assert(!NICE.test(l), l);
});

test('a pony beside a piece of furniture talks about it', () => {
  const out = JSON.parse(run(`(() => { sky('clear'); const map = { plan: { layout: { furniture: [{ id: 'fireplace', x: 3, y: 3, w: 2, h: 1 }] } } };
    const keep = S.grids.of; S.grids.of = () => map; PA.grid = 'room:0'; PA.x = 4; PA.y = 4.3;
    const place = S._chatPlace(PA), lines = moods(PA, false, 12);
    S.grids.of = keep; delete PA.grid; return JSON.stringify({ place, lines }); })()`));
  assert.strictEqual(out.place.near, 'fireplace', JSON.stringify(out.place));
  assert(out.place.inside);
  assert(out.lines.some(l => /fire|warm|crackle/i.test(l)), out.lines.join(' | '));
});

console.log(passed + ' passed');
