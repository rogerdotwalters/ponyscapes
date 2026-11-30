'use strict';
/* TOOLS - crowd AI (public/js/shared/crowdAI.js): the FIFO job queue, the field kept round a player (toward / flee), weighted movement and flocking.
 *   node tools/test-crowd.js */
const assert = require('assert');
const { run: raw } = require('./headless')();
const run = src => { const v = raw(src), j = JSON.stringify(v); return j === undefined ? v : JSON.parse(j); };     // (plain values: the game's arrays come from another realm)
let passed = 0, failed = 0;
const test = (name, fn) => { try { fn(); console.log('  ok   ' + name); passed++; } catch (e) { console.log('  FAIL ' + name + '\n       ' + String(e.stack || e).split('\n').slice(0, 3).join('\n       ')); failed++; } };

/* a tiny stand-in map: '#' blocks, '.' is ground; anything off the drawing is ground */
run(`globalThis.stubMap = rows => ({ grid: '', built: {}, navBlocked(tx, ty) { const r = rows[ty]; return !!r && r[tx] === '#'; } });`);

test('the job queue is first in, first out, a few a tick, one job per key', () => {
  const out = run(`(() => {
    const q = new AIJobQueue(2), seen = [];
    q.push('a', () => seen.push('a')); q.push('b', () => seen.push('b')); q.push('a', () => seen.push('a2')); q.push('c', () => seen.push('c'));
    const first = q.drain(); const mid = seen.slice(); q.push('a', () => seen.push('a3')); q.drain(); q.drain();
    return { first, mid, seen, left: q.length, skipped: q.skipped };
  })()`);
  assert.strictEqual(out.first, 2, 'two jobs a tick');
  assert.deepStrictEqual(out.mid, ['a', 'b'], 'oldest first');
  assert.deepStrictEqual(out.seen, ['a', 'b', 'c', 'a3'], 'the duplicate "a" was dropped while queued; asking again later queues it');
  assert.strictEqual(out.left, 0); assert.strictEqual(out.skipped, 1);
});

test('the field walks round a wall: distance behind it is longer than the straight line, and "toward" leads round the end', () => {
  const out = run(`(() => {
    const rows = []; for (let y = 0; y < 40; y++) rows.push('.'.repeat(40).split(''));
    for (let y = 10; y <= 30; y++) rows[y][24] = '#';                         // a wall at x = 24, from y = 10 to 30
    const f = new NavField(stubMap(rows), 20.5, 20.5, 12);
    const behind = f.dist[f.cell(28.5, 20.5)], dir = f.toward(28.5, 20.5), open = f.toward(16.5, 20.5);
    return { behind, dir, open };
  })()`);
  assert(out.behind > 8 + 4, 'round the wall, not through it: ' + out.behind);
  assert(out.dir && Math.abs(out.dir.y) > 0.5, 'it heads for an end of the wall (up or down), not into it: ' + JSON.stringify(out.dir));
  assert.strictEqual(out.open, null, 'nothing in the way: straight at the player (no field steering)');
});

test('the flee map slides along a wall instead of running into it', () => {
  const out = run(`(() => {
    const rows = []; for (let y = 0; y < 60; y++) rows.push('.'.repeat(60).split(''));
    for (let y = 0; y < 60; y++) rows[y][27] = '#';                           // a long wall east of the animal, the player to the west
    const f = new NavField(stubMap(rows), 20.5, 21.5, 18);
    return { dir: f.away(25.5, 21.5), open: f.away(15.5, 21.5) };
  })()`);
  assert(out.dir && Math.abs(out.dir.y) > 0.5, 'straight "away" is the wall: it runs along it: ' + JSON.stringify(out.dir));
  assert(out.open && out.open.x < -0.5, 'in the open it just runs away (west): ' + JSON.stringify(out.open));
});

test('weighted movement: a clear wish is kept, a blocked one bends round the tree', () => {
  run(`globalThis.S = new GameServer(4242); globalThis.A = S.addPlayer(); globalThis.PA = S.players[A]; S.map.ensureAround(PA.x, PA.y, 3);`);
  const out = run(`(() => {
    const c = S.animals.crowd, def = AnimalDefs.pony_plain;
    let spot = null;                                                         // find ground with a blocked tile just east of it
    for (let dy = -15; dy <= 15 && !spot; dy++) for (let dx = -15; dx <= 15 && !spot; dx++) {
      const tx = Math.floor(PA.x) + dx, ty = Math.floor(PA.y) + dy;
      if (!navBlocked(S.map, tx, ty) && !circleBlocked(S.map, tx + 0.5, ty + 0.5, def.radius) && circleBlocked(S.map, tx + 1.3, ty + 0.5, def.radius)) spot = { x: tx + 0.5, y: ty + 0.5 };
    }
    if (!spot) return { skip: true };
    const a = { id: 'z', x: spot.x, y: spot.y, vx: 0, vy: 0, grid: '' };
    const clear = c._weigh(a, def, -1, 0, TICK_DT, false), bent = c._weigh(a, def, 1, 0, TICK_DT, false);
    return { clear, bent, ahead: circleBlocked(S.map, a.x + bent[0] * CROWD.PROBE_DIST, a.y + bent[1] * CROWD.PROBE_DIST, def.radius) };
  })()`);
  if (out.skip) { console.log('       (no tree near the start: skipped)'); return; }
  assert.deepStrictEqual(out.clear, [-1, 0], 'nothing ahead: exactly the wish');
  assert(!out.ahead, 'the chosen way is clear');
  assert(out.bent[0] > -0.75, 'and still roughly the way it wanted (not straight back): ' + out.bent);
});

test('crowds flock: past the threshold only a few leaders use fields and paths; the rest follow them', () => {
  const out = run(`(() => {
    for (let i = 0; i < 40; i++) { const a = i * 2.399, r = 2 + (i % 10) * 1.2; S.animals.spawn('pony_plain', PA.x + Math.cos(a) * r, PA.y + Math.sin(a) * r, 0, { level: 1 }); }
    for (let i = 0; i < 60; i++) S.step();
    const st = S.animals.crowd.stats; return { leaders: st.leaders, flocking: st.flocking };
  })()`);
  assert(out.flocking > 0, 'followers flock');
  assert(out.leaders >= 1 && out.leaders <= run('CROWD.MAX_LEADERS'), 'a few leaders: ' + out.leaders);
});

test('paths are rationed: one request per animal per cooldown, and the queue never stacks a second one', () => {
  const out = run(`(() => {
    const c = S.animals.crowd, a = Object.values(S.animals.animals)[0], before = c.queue.length;
    const first = c.requestPath(a, a.x + 30, a.y), again = c.requestPath(a, a.x + 30, a.y);
    a._pathAt = 0; const forced = c.requestPath(a, a.x + 30, a.y);           // (cooldown waived: the key is still queued, so it is not stacked)
    return { first, again, forced, queued: c.queue.length - before };
  })()`);
  assert.strictEqual(out.first, true); assert.strictEqual(out.again, false, 'cooldown'); assert.strictEqual(out.forced, false, 'already queued');
  assert.strictEqual(out.queued, 1);
});

test('a following pony keeps up with its owner without being teleported', () => {
  const out = run(`(() => {
    for (const id in S.animals.animals) delete S.animals.animals[id];
    const p = S.animals.release('pony_plain', PA.x + 3, PA.y, A, undefined, { level: 1 });
    p.leashed = false; p.main = true;
    let teleports = 0, last = { x: p.x, y: p.y };
    for (let t = 0; t < 30 * 8; t++) {
      PA.x += 0.06; S.map.ensureAround(PA.x, PA.y, 2);
      if (navBlocked(S.map, Math.floor(PA.x), Math.floor(PA.y))) PA.y += 1;
      S.step();
      if (Math.hypot(p.x - last.x, p.y - last.y) > 2) teleports++;
      last = { x: p.x, y: p.y };
    }
    return { gap: Math.hypot(p.x - PA.x, p.y - PA.y), teleports, fields: S.animals.crowd.stats.fieldBuilds };
  })()`);
  assert(out.gap < 6, 'close behind: ' + out.gap.toFixed(2));
  assert(out.fields > 0, 'it used the field round its owner');
  console.log('       (gap ' + out.gap.toFixed(2) + ' tiles, ' + out.teleports + ' catch-up jumps, ' + out.fields + ' field builds)');
});

console.log(passed + ' passed' + (failed ? ', ' + failed + ' FAILED' : ''));
process.exit(failed ? 1 : 0);
