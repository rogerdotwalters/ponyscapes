'use strict';
/* TOOLS - pony care games (shared/careGames.js): a finished care game makes your own pony fonder of you, gives it XP and a happy line; only your own pony,
 * only close by, only the known games, with a short cooldown. */
const { run } = require('./headless')();
let fails = 0; const ok = (c, m) => { console.log((c ? 'ok   ' : 'FAIL ') + m); if (!c) fails++; };
run(`globalThis.S = new GameServer(11); globalThis.A = S.addPlayer(); globalThis.B = S.addPlayer(); globalThis.P = S.players[A];
  globalThis.PONY = S.animals.release('pony_earth', P.x + 1, P.y, A, undefined, { level: 1 }); PONY.leashed = false;
  globalThis.bond = () => PONY.bond(A).level * 1000 + PONY.bond(A).into;
  globalThis.care = (who, game, id = PONY.id) => { S.pendingEvents.length = 0; S._careGame(who, { animal: id, game }); return S.pendingEvents.slice(); };`);
const b0 = run('bond()'), xp0 = run('PONY.xp || 0');
const ev = run(`care(A, 'bath')`);
ok(ev.some(e => e.type === 'ponyCared' && e.game === 'bath' && e.to === run('A')), 'a bath sends ponyCared back');
ok(ev.some(e => e.type === 'ponySay'), 'the pony says something happy');
ok(run('bond()') > b0, 'the pony is fonder of you');
ok(run('(PONY.xp || 0)') > xp0 || run('PONY.level') > 1, 'the pony gains XP');
const b1 = run('bond()'); const ev2 = run(`care(A, 'brush')`);
ok(ev2.some(e => e.type === 'ponyCared') && !ev2.some(e => e.type === 'notice') && run('bond()') === b1, 'straight after: still a happy pony, but no extra hearts (and no "had enough")');
run(`S.tick += secondsToTicks(9)`);
ok(run(`care(A, 'brush')`).some(e => e.type === 'ponyCared'), 'a little later another game counts');
run(`S.tick += secondsToTicks(9)`);
ok(!run(`care(B, 'snack')`).some(e => e.type === 'ponyCared'), "not someone else's pony");
ok(!run(`care(A, 'rocket')`).some(e => e.type === 'ponyCared'), 'only the known games');
run(`PONY.x = P.x + 12`);
ok(!run(`care(A, 'bows')`).some(e => e.type === 'ponyCared'), 'not from far away');
run(`PONY.x = P.x + 1`);
ok(run(`care(A, 'bows')`).some(e => e.type === 'ponyCared'), 'close again: bows count');
console.log(fails ? `${fails} FAIL` : 'all ok'); process.exitCode = fails ? 1 : 0;
