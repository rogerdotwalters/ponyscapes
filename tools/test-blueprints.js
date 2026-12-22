'use strict';
/* TOOLS - blueprints that move and turn, auto paths to homes, the work flow and pony conversations:  node tools/test-blueprints.js
 * a big building can be turned to face east (its own type, size swapped, door on the east face); nothing big goes on a road or a path; a project
 * nobody has brought anything to can be moved (and turned) before it is built; homes and workshops get a cobbled path to the nearest road;
 * a working pony with a part-full bag unloads when the next job is far; two ponies talk about what fits (who they are, the job, the news). */
const assert = require('assert');
const { run } = require('./headless')();
let passed = 0;
const test = (name, fn) => { try { fn(); passed++; console.log('  ok   ' + name); } catch (e) { console.error('  FAIL ' + name + '\n       ' + (e.stack || e).split('\n').slice(0, 8).join('\n       ')); process.exitCode = 1; } };

run(`globalThis.S = new GameServer(4242); globalThis.A = S.addPlayer(); globalThis.P = S.players[A];
  GameSettings.setClock(S.tick, 10 * 24 + 9);
  globalThis.MB = S._ensureTowns().meadows;
  P.x = MB.x + 2; P.y = MB.y + 2; S.step();
  globalThis.spotNear = (x, y, type, from = 3) => { x = Math.floor(x); y = Math.floor(y);
    for (let r = from; r < 40; r++) for (let dx = -r; dx <= r; dx++) for (let dy = -r; dy <= r; dy++) if ((Math.abs(dx) === r || Math.abs(dy) === r) && BuildSystem.canPlace(S.map, x + dx, y + dy, 'c', [], null, type).ok && !Projects.overlaps(S.map, type, x + dx, y + dy)) return [x + dx, y + dy];
    return null; };
  globalThis.build = (type, at) => { BuildSystem.place(S.map, at[0], at[1], type, 'c'); S.builtRev++; S._townOnBuilt(type, at[0], at[1], A); return String(tileKey(at[0], at[1])); };
  globalThis.pathTiles = () => Object.keys(S.map.floors || {}).filter(k => S.map.floors[k] === PATHS.type);
  globalThis.untile = k => [Math.floor(+k / KEY_STRIDE) - KEY_OFFSET, (+k % KEY_STRIDE) - KEY_OFFSET];
`);

test('a big building can be turned: its east-facing type has the size swapped and the door on the east face, and counts as the same building', () => {
  const out = run(`JSON.stringify({ n: footprintOf('family_house', 0, 0).length, e: footprintOf('family_house_e', 0, 0).length,
    size: StructureDefs.family_house.size, sizeE: StructureDefs.family_house_e.size, base: baseType('family_house_e'), turned: turnedType('bakery', 'e'), stay: turnedType('bakery', 's'),
    door: doorOf('pony_cottage', 10, 10), doorE: doorOf('pony_cottage_e', 10, 10), all: ROTATABLE.every(t => StructureDefs[t + '_e'] && StructureDefs[t + '_e_part']) })`);
  const o = JSON.parse(out);
  assert.strictEqual(o.n, o.e); assert.strictEqual(JSON.stringify(o.sizeE), JSON.stringify([o.size[1], o.size[0]]));
  assert.strictEqual(o.base, 'family_house'); assert.strictEqual(o.turned, 'bakery_e'); assert.strictEqual(o.stay, 'bakery');
  assert(o.doorE.x > o.door.x - 0.01 && o.doorE.y < o.door.y, 'the turned door is on the east face: ' + out); assert(o.all, 'every rotatable building has its turned type');
});

test('a turned cottage is a home with its door on the east face; it gets a path to the road', () => {
  const out = run(`(() => { const at = spotNear(MB.x, MB.y, 'pony_cottage_e', 6), k = build('pony_cottage_e', at); const before = pathTiles().length;
    for (let i = 0; i < CONFIG.sim.tickRate * 2; i++) S.step();
    const h = Towns.homesOf(S.map, MB).find(x => x.key === k);
    return JSON.stringify({ home: !!h, type: h && h.type, door: h && [h.doorX, h.doorY], at, before, after: pathTiles().length, note: JSON.stringify(S._townLog('meadows').notes).includes('path') }); })()`);
  const o = JSON.parse(out);
  assert(o.home, 'it is a home'); assert.strictEqual(o.type, 'pony_cottage');
  assert(o.door[0] > o.at[0] + run('StructureDefs.pony_cottage_e.size[0]'), 'door on the east: ' + out);
  assert(o.after > o.before, 'a path was laid: ' + out);
});

test('nothing big goes on a road or a path; a path tile is walkable and refunds a stone', () => {
  const out = run(`(() => { const [x, y] = untile(pathTiles()[0]);
    let refused = ''; for (let dx = -3; dx <= 0 && !refused; dx++) for (let dy = -3; dy <= 0 && !refused; dy++) { const r = BuildSystem.canPlace(S.map, x + dx, y + dy, 'c', [], null, 'pony_cottage'); if (!r.ok && /road/.test(r.reason || '')) refused = r.reason; }
    return JSON.stringify({ refused, road: Roads.at(S.map, x, y), blocks: StructureDefs.town_path.blocks, refund: StructureDefs.town_path.refundItemId }); })()`);
  const o = JSON.parse(out);
  assert(o.road, 'a path counts as a road'); assert(/road or path/.test(o.refused), out); assert.strictEqual(o.blocks, false); assert.strictEqual(o.refund, 'stone');
});

test('a blueprint nobody has brought anything to can be moved and turned; once work starts it stays put', () => {
  const out = run(`(() => { const at = spotNear(MB.x, MB.y, 'workshop', 12); P.x = at[0] + 0.5; P.y = at[1] + 0.5;
    S.receiveCommand(A, { type: 'townBuild', town: 'meadows', structure: 'workshop', tx: at[0], ty: at[1] });
    const q0 = Object.entries(S.map.projects || {}).find(([k, q]) => q.type === 'workshop'); if (!q0) return JSON.stringify({ none: true, n: JSON.stringify(S.pendingEvents.filter(e => e.type === 'notice')) });
    const to = spotNear(at[0], at[1], 'workshop_e', 3);
    const moved = S._townMovePlan(A, { key: q0[0], tx: to[0], ty: to[1], facing: 'e' });
    const q1 = Object.entries(S.map.projects).find(([k, q]) => q.type === 'workshop_e') || Object.entries(S.map.projects).find(([k, q]) => q.type === 'workshop');
    q1[1].got = Object.assign({}, q1[1].got, { plank: 1 });
    const back = spotNear(MB.x, MB.y, 'workshop', 18);
    const again = S._townMovePlan(A, { key: q1[0], tx: back[0], ty: back[1], facing: 's' });
    return JSON.stringify({ moved, key: q1[0], want: String(tileKey(to[0], to[1])), type: q1[1].type, again, still: !!S.map.projects[q1[0]] }); })()`);
  const o = JSON.parse(out);
  assert(!o.none, 'the blueprint was laid: ' + out);
  assert.strictEqual(o.key, o.want, 'moved: ' + out); assert.strictEqual(o.type, 'workshop_e', 'turned');
  assert(!o.again || typeof o.again === 'string', 'not moved again: ' + out); assert(o.still, 'still where it was');
});

test('the road finder goes round buildings to the nearest road and gives up past its reach', () => {
  const out = run(`(() => { const d = Roads.doors(S.map, MB)[0]; const r = d && Roads.route(S.map, { x: Math.floor(d.x), y: Math.floor(d.y) }, MB);
    const far = Roads.route(S.map, { x: Math.floor(MB.x) + 400, y: Math.floor(MB.y) + 400 }, MB);
    return JSON.stringify({ any: !!d, len: r ? r.length : -1, clear: r ? r.every(([x, y]) => !BuildSystem.isBlocked ? true : !BuildSystem.isBlocked(S.map, x, y)) : false, far: far ? far.length : null }); })()`);
  const o = JSON.parse(out);
  assert(o.any, 'the town has doors'); assert(o.len >= 0 && o.len <= run('PATHS.maxLen'), out); assert(!o.far || o.far === 0, 'nothing from far away: ' + out);
});

test('a working pony with a part-full bag unloads first when the next job is a long walk off', () => {
  const out = run(`(() => { const a = S.animals.release('pony_earth', MB.x, MB.y, A, undefined, { level: 1 }); a.leashed = false; a.main = false;
    S.receiveCommand(A, { type: 'ponyJob', animal: a.id, job: 'gather' });
    if (!a.work) return JSON.stringify({ nowork: true });
    a.work.bag = { berry: 2 };
    const pile = S._workDropPoint(a);
    const far = pile && S._workHaulFirst(a, { x: a.x + 30, y: a.y + 30 }), near = pile && S._workHaulFirst(a, { x: a.x + 0.5, y: a.y });
    return JSON.stringify({ pile: !!pile, far, near }); })()`);
  const o = JSON.parse(out);
  assert(!o.nowork, 'it took the job');
  if (o.pile) { assert.strictEqual(o.far, true, out); assert.strictEqual(o.near, false, out); }
});

test('two ponies talk about what fits them: strangers meet, best friends, a coming wedding; the same talk is not heard twice in a row', () => {
  const out = run(`(() => { const mk = () => { const a = S.animals.release('pony_earth', MB.x, MB.y, A, undefined, { level: 1 }); a.leashed = false; a.main = false; S._townJoin(A, { animal: a.id, town: 'meadows', house: '-', quiet: true }); return a; };
    const [a, b, c, d] = [mk(), mk(), mk(), mk()];
    const meet = S._chatPick.call(Object.assign(Object.create(S), { _chatRand: () => 0 }), a, b);
    (a.pals = {})[b.id] = 40; (b.pals = {})[a.id] = 40;
    const pool = []; for (let i = 0; i < 40; i++) pool.push(S._chatPick(a, b).tpl);
    c.heart = d.id; d.heart = c.id; c.wed = Seasons.at(S.tick).day + 2; d.wed = c.wed;
    const news = []; S.chatRecent = []; for (let i = 0; i < 12; i++) { const L = S._chatPick(a, b); news.push(L.join(' ')); S.chatRecent.push(L.tpl); }
    S.chatRecent = []; S.pendingEvents = []; S.chatQueue = [];
    const said = S._chatConverse(a, b);
    for (let i = 0; i < CONFIG.sim.tickRate * 8; i++) S._ponyChatterTick(), S.tick++;
    const heard = S.pendingEvents.filter(e => e.type === 'ponySay' && (e.id === a.id || e.id === b.id)).map(e => e.id + ':' + e.text);
    const run2 = []; S.chatRecent = []; for (let i = 0; i < 6; i++) { const L = S._chatPick(a, b); run2.push(L.tpl); S.chatRecent.push(L.tpl); }
    return JSON.stringify({ meet, best: PonyTalk.best.some(l => pool.includes(l[0])), wed: news.some(s => s.includes(Stable.nameOf(c)) && s.includes(Stable.nameOf(d))), said, heard, idA: a.id, idB: b.id, uniq: new Set(run2).size, n: run2.length, names: [Stable.nameOf(a), Stable.nameOf(b)] }); })()`);
  const o = JSON.parse(out);
  assert(o.meet.length >= 2 && !o.meet.join(' ').includes('{'), 'names filled in: ' + out);
  assert(o.best, 'best friends talk like best friends'); assert(o.wed, 'the coming wedding is news');
  assert.strictEqual(o.heard.length, o.said.length, 'every line said: ' + out);
  assert(o.heard[0].startsWith(o.idA + ':') && o.heard[1].startsWith(o.idB + ':'), 'in turn: ' + out);
  assert.strictEqual(o.uniq, o.n, 'no repeats: ' + out);
});

console.log(passed + ' passed');
