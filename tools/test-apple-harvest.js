'use strict';
/* TOOLS - the Apple Kingdom's harvest (appleHarvest.js):  node tools/test-apple-harvest.js
 * the Apple Silo, the Cider Mill and the Apple Stand are in the kingdom (an older world gets them too); the silo takes only apples and Apple Pickers
 * fill it after the bats' trough; the stand is a shop outdoors; the Apple family lives there; on the last day of autumn a full silo throws the
 * Apple Harvest Festival, which gives a player who comes golden apples, pie and coins and eats half the silo; an empty one does not. */
const assert = require('assert');
const { run } = require('./headless')();
let passed = 0;
const test = (name, fn) => { try { fn(); passed++; console.log('  ok   ' + name); } catch (e) { console.error('  FAIL ' + name + '\n       ' + (e.stack || e).split('\n').slice(0, 5).join('\n       ')); process.exitCode = 1; } };

run(`globalThis.S = new GameServer(777); globalThis.A = S.addPlayer(); globalThis.P = S.players[A];
  GameSettings.setClock(S.tick, 10); S.step();
  globalThis.L = S.map.terrain.apple; globalThis.AK = S.map.towns.apple_kingdom;
  S.map.ensureAround(L.spot('centre').x, L.spot('centre').y, 3);
  globalThis.find = type => Object.keys(S.map.built).filter(k => S.map.built[k].c === type && L.inside(keyTileX(k), keyTileY(k)));
  globalThis.at = (dayOfYear, hour) => { const T = secondsToTicks(1); S.tick = Math.ceil((S.tick + 1) / T) * T; const S0 = Seasons.at(S.tick), y0 = S0.day - S0.day % (S0.length * 4); GameSettings.setClock(S.tick, (y0 + dayOfYear) * 24 + hour); };
  globalThis.fillSilo = n => { const k = S._siloApples().keys[0]; S.map.stockpiles[k].items = { apple: n }; };
`);

test('the silo, the cider mill and the stand stand in the Apple Kingdom; an older world gets them', () => {
  const out = run(`(() => {
    const fresh = ['stockpile_silo', 'cider_mill', 'apple_stand'].map(t => find(t).length);
    for (const t of ['stockpile_silo', 'apple_stand']) for (const k of find(t)) { delete S.map.built[k]; delete S.map.stockpiles[k]; }
    S.appleExtras = false; S._harvestTick(); at(5, 10); S._harvestTick();
    return { fresh, again: ['stockpile_silo', 'apple_stand'].map(t => find(t).length), pile: !!S.map.stockpiles[find('stockpile_silo')[0]] };
  })()`);
  assert.strictEqual(JSON.stringify(out.fresh), '[1,1,1]', JSON.stringify(out));
  assert.strictEqual(JSON.stringify(out.again), '[1,1]'); assert(out.pile);
});

test('the silo takes only apples; it is filled after the bat trough', () => {
  const out = run(`[Stockpiles.takes('silo', 'apple'), Stockpiles.takes('silo', 'golden_apple'), Stockpiles.takes('silo', 'carrot'), Stockpiles.capacity(S.map, find('stockpile_silo')[0])]`);
  assert.strictEqual(JSON.stringify(out), '[true,true,false,300]');
});

test('the Apple Stand is a shop outdoors that sells apples, pie and cider', () => {
  const out = run(`(() => {
    const k = find('apple_stand')[0]; P.x = keyTileX(k) + 0.5; P.y = keyTileY(k) + 1.6;
    const near = Shops.counterNear(S.map, P), from = S.pendingEvents.length;
    InteractionHandlers.shop(S, A, P, { site: 'stand' });
    const ev = S.pendingEvents.slice(from).find(e => e.type === 'shop');
    return { site: near && near.site.index, name: ev && ev.name, items: ev ? ev.items.map(i => i.id || i.item || i) : [] };
  })()`);
  assert.strictEqual(out.site, 'stand'); assert.strictEqual(out.name, 'Apple Stand');
  assert(out.items.length >= 5, JSON.stringify(out.items));
});

test('the Apple family lives in the kingdom', () => {
  const out = run(`['big_mac', 'granny_smith', 'apple_bloom'].map(id => [!!PonyKinds.get('pony_' + id), !!Npcs.get(id)])`);
  assert.strictEqual(JSON.stringify(out), '[[true,true],[true,true],[true,true]]');
});

test('a full silo on the last day of autumn throws the Harvest Festival: gifts for a player who comes, half the silo eaten', () => {
  const out = run(`(() => {
    const len = Seasons.at(S.tick).length;
    at(len * 2, 9); S.harvestDay = -1; const from0 = S.pendingEvents.length; fillSilo(10); S._harvestTick();
    const told = S.pendingEvents.slice(from0).filter(e => e.type === 'notice').map(e => e.text);
    at(len * 3 - 1, 9); S.harvestDay = -1; fillSilo(200); S._harvestTick();
    const P0 = S.parties && S.parties.apple_kingdom, sum = S._townSummary ? null : null;
    at(len * 3 - 1, PARTY.start + 0.5); S._partyTick();
    P.x = P0.x; P.y = P0.y; const inv = S.inventories[A], g0 = inv.count('golden_apple'), from = S.pendingEvents.length; S._partyRun(P0);
    const g1 = inv.count('golden_apple'), pie = inv.count('apple_pie');
    at(len * 3 - 1, PARTY.end + 0.5); S._partyTick();
    return { told, festival: !!(P0 && P0.festival), gold: g1 - g0, pie, left: S._siloApples().have, over: !(S.parties || {}).apple_kingdom };
  })()`);
  assert(out.told.some(t => /Autumn/.test(t)), out.told.join(' | '));
  assert(out.festival); assert.strictEqual(out.gold, 3); assert(out.pie >= 1);
  assert.strictEqual(out.left, 100); assert(out.over);
});

test('an empty silo means no festival this year', () => {
  const out = run(`(() => { const len = Seasons.at(S.tick).length; delete S.parties.apple_kingdom; at(len * 3 - 1 + len * 4, 9); S.harvestDay = -1; fillSilo(20); const from = S.pendingEvents.length; S._harvestTick();
    return { party: !!(S.parties || {}).apple_kingdom, said: S.pendingEvents.slice(from).filter(e => e.type === 'notice').map(e => e.text) }; })()`);
  assert(!out.party); assert(out.said.some(t => /no Harvest Festival/.test(t)), out.said.join(' | '));
});

console.log(`\n${passed} passed`);
