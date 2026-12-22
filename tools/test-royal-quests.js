'use strict';
/* TOOLS - the rulers' quests in Node (no browser):  node tools/test-royal-quests.js
 * every ruler offers a royal errand for things that grow in their own land, then a royal letter for the next kingdom's ruler; the letters go
 * round all nine kingdoms; an errand and its letter play through with the ruler near, and the next ruler answers with their own line;
 * the quest arrow points at the right castle; all nine letters delivered, Queen Morel crowns you; it all survives a save. */
const assert = require('assert');
const { run } = require('./headless')();
let passed = 0;
const test = (name, fn) => { try { fn(); passed++; console.log('  ok   ' + name); } catch (e) { console.error('  FAIL ' + name + '\n       ' + (e.stack || e).split('\n').slice(0, 5).join('\n       ')); process.exitCode = 1; } };

run(`globalThis.S = new GameServer(1); globalThis.A = S.addPlayer(); globalThis.P = S.players[A]; S.step();
  globalThis.Q = S.quests; globalThis.inv = S.inventories[A];
  globalThis.goTo = id => { const n = S.npcs.npcs['n_' + id]; P.x = n.x + 1; P.y = n.y; return n; }; 0`);

test('every ruler has an errand for things from their own land, then a letter', () => {
  const o = JSON.parse(run(`JSON.stringify(Kingdoms.all().map(k => {
    const e = QuestDefs.get('royal_errand_' + k.ruler), l = QuestDefs.get('royal_letter_' + k.ruler);
    const biome = Biomes.get(Zones.get(k.zone).biome), grows = it => it === 'log' || (biome.berries || []).some(b => b[0] === it);
    return { id: k.id, errand: !!e && e.giver === k.ruler, local: !!e && e.steps.every(s => s.type === 'deliver' && grows(s.item) && !!ItemDB.get(s.item)), small: !!e && e.steps.every(s => s.count <= 8),
      letter: !!l && l.giver === k.ruler && l.requires[0] === e.id && l.steps[0].type === 'talk', to: l && l.steps[0].npc, rewards: [e, l].every(q => q && q.reward.items.every(([i]) => !!ItemDB.get(i))) };
  }))`));
  assert.strictEqual(o.length, 9);
  for (const k of o) { assert(k.errand && k.local && k.small, k.id + ' errand: ' + JSON.stringify(k)); assert(k.letter && k.rewards, k.id + ' letter'); }
  const rulers = run(`JSON.stringify(Kingdoms.all().map(k => k.ruler).sort())`);
  assert.strictEqual(JSON.stringify(o.map(k => k.to).sort()), rulers, 'the letters go to every ruler once: round all nine kingdoms');
});

test('an errand and its letter play through: bring the berries, carry the letter, and the next ruler answers', () => {
  const o = JSON.parse(run(`JSON.stringify((() => {
    const e = QuestDefs.get('royal_errand_queen_morel'), l = QuestDefs.get('royal_letter_queen_morel');
    const before = [QuestLog.status(Q.log, e), QuestLog.status(Q.log, l)];
    goTo('queen_morel'); Q.accept(A, e.id);
    inv.add('blueberry', 5); const coins0 = inv.count('gold_coin'); Q.deliver(A, e.id);
    const afterErrand = [QuestLog.status(Q.log, e), QuestLog.status(Q.log, l), inv.count('gold_coin') - coins0, inv.count('honey_cap')];
    Q.accept(A, l.id);
    const spot = Waypoints.questSpot({ worldMap: S.map, map: S.map, npcs: {} }, l, QuestLog.current(Q.log, l).step), castle = S.map.terrain.kingdoms.spot('oakheart', 'ruler');
    const acorn = goTo('king_acorn'); const said = [];
    S.npcs.speak = (n, text) => { said.push([n.type, text]); };
    Q.onTalk(A, acorn);
    return { before, afterErrand, arrow: Math.hypot(spot.x - castle.x, spot.y - castle.y), said, letter: QuestLog.status(Q.log, l), next: QuestLog.status(Q.log, QuestDefs.get('royal_errand_king_acorn')), saved: Q.exportState() };
  })())`));
  assert.deepStrictEqual(o.before, ['available', 'locked'], 'the letter waits for the errand: ' + o.before);
  assert.strictEqual(o.afterErrand[0], 'done'); assert.strictEqual(o.afterErrand[1], 'available', 'then the letter opens');
  assert(o.afterErrand[2] >= 20 && o.afterErrand[3] >= 2, 'coins and honey caps: ' + o.afterErrand);
  assert(o.arrow < 0.01, 'the quest arrow points at King Acorn\'s castle');
  assert(o.said.some(([who, t]) => who === 'king_acorn' && /letter from Queen Morel/.test(t)), 'King Acorn answers: ' + JSON.stringify(o.said));
  assert.strictEqual(o.letter, 'done'); assert.strictEqual(o.next, 'available', 'King Acorn\'s own errand is still there for you');
  assert(o.saved.done.royal_errand_queen_morel && o.saved.done.royal_letter_queen_morel, 'both kept in the save');
});

test('all nine letters delivered: Queen Morel crowns you with the Crown of Nine Kingdoms', () => {
  const o = JSON.parse(run(`JSON.stringify((() => {
    const c = QuestDefs.get('royal_crowning'), before = QuestLog.status(Q.log, c);
    for (const k of Kingdoms.all()) Q.log.done['royal_letter_' + k.ruler] = Q.log.done['royal_errand_' + k.ruler] = S.tick;
    const open = QuestLog.status(Q.log, c), morel = goTo('queen_morel'); Q.accept(A, c.id); Q.onTalk(A, morel);
    const crown = ItemDB.get('crown_kingdoms');
    return { before, open, after: QuestLog.status(Q.log, c), has: inv.count('crown_kingdoms'), slot: crown && crown.equip && crown.equip.slot, treasure: TREASURE_RARE.includes('crown_kingdoms') };
  })())`));
  assert.strictEqual(o.before, 'locked', 'not before the letters'); assert.strictEqual(o.open, 'available', 'open once all nine are delivered');
  assert.strictEqual(o.after, 'done'); assert.strictEqual(o.has, 1, 'the crown is in your bag');
  assert.strictEqual(o.slot, 'crown', 'and you can wear it'); assert(!o.treasure, 'it is only won this way, never found in a chest');
});

test('a reloaded world remembers the royal quests', () => {
  const o = JSON.parse(run(`JSON.stringify((() => { const st = Q.exportState(), S2 = new GameServer(1); S2.quests.restore(JSON.parse(JSON.stringify(st)));
    return ['royal_errand_queen_morel', 'royal_letter_queen_morel', 'royal_crowning'].map(id => QuestLog.status(S2.quests.log, QuestDefs.get(id))); })())`));
  assert.deepStrictEqual(o, ['done', 'done', 'done']);
});

console.log(`\n${passed} passed${process.exitCode ? ', some FAILED' : ''}`);
