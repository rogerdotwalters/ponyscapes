'use strict';
/* TOOLS - a busy-town benchmark of the server step:  node tools/bench-town.js [seconds]   (SECS=600 for ten game minutes)
 * Meadowbrook with six family houses and 20 working town ponies, the player standing in town. Prints the step time (mean, p50, p99, worst, in ms;
 * a tick has 1000 / tickRate ms) and the crowd AI's counters (fieldBuilds: Dijkstra fields made, the costly part of steering). For a CPU profile:
 * node --cpu-prof tools/bench-town.js. */
const { run } = require('./headless')();
const SECS = +process.argv[2] || +process.env.SECS || 180;
run(`globalThis.S = new GameServer(777); globalThis.A = S.addPlayer(); globalThis.P = S.players[A];
  GameSettings.setClock(S.tick, 10 * 24 + 9);
  globalThis.MB = S._ensureTowns().meadows; P.x = MB.x; P.y = MB.y + 3;
  const spotNear = (x, y, type, from = 3) => { x = Math.floor(x); y = Math.floor(y);
    for (let r = from; r < 40; r++) for (let dx = -r; dx <= r; dx++) for (let dy = -r; dy <= r; dy++) if ((Math.abs(dx) === r || Math.abs(dy) === r) && BuildSystem.canPlace(S.map, x + dx, y + dy, 'c', [], null, type).ok && !Projects.overlaps(S.map, type, x + dx, y + dy)) return [x + dx, y + dy];
    return null; };
  const homes = []; for (let i = 0; i < 6; i++) { const at = spotNear(MB.x, MB.y, 'family_house', 6 + i * 3); if (!at) break; BuildSystem.place(S.map, at[0], at[1], 'family_house', 'c'); S.builtRev++; S._townOnBuilt('family_house', at[0], at[1], A); homes.push(String(tileKey(at[0], at[1]))); }
  const jobs = ['wood', 'gather', 'farm', 'helper', 'ranch', 'build', 'cook', 'guard'].filter(j => WorkJobs[j]);
  for (let i = 0; i < 20; i++) { const a = S.animals.release('pony_earth', MB.x + (i % 5), MB.y + 2 + (i / 5 | 0), A, undefined, { level: 3 }); a.leashed = false; a.main = false;
    S._townJoin(A, { animal: a.id, town: 'meadows', house: homes[i % homes.length], quiet: true }); a.born = Life.today(S.tick) - 600; S._ponyJob(A, { animal: a.id, job: jobs[i % jobs.length] }); }
  globalThis.HOMES = homes.length; 0`);
console.log('homes', run('HOMES'), 'animals', run('Object.keys(S.animals.animals).length'));
const t0 = process.hrtime.bigint();
const out = run(`(() => { const steps = ${SECS} * CONFIG.sim.tickRate, times = []; let worst = 0;
  for (let i = 0; i < steps; i++) { const t = performance.now(); S.step(); const d = performance.now() - t; times.push(d); if (d > worst) worst = d; }
  times.sort((a, b) => a - b); return { steps, mean: times.reduce((s, x) => s + x, 0) / steps, p50: times[steps >> 1], p99: times[Math.floor(steps * 0.99)], worst, rate: CONFIG.sim.tickRate }; })()`);
console.log(JSON.stringify(out), 'wall s', Number(process.hrtime.bigint() - t0) / 1e9);
console.log(run(`JSON.stringify({ stats: S.animals.crowd ? S.animals.crowd.stats : null, fields: S.animals.crowd ? [...S.animals.crowd.fields.keys()] : null })`));
