'use strict';
/* TOOLS - storage (Storage in shared/inventory.js, homeCrafts.js): a chest at home never fills up, merges and sorts itself, keeps a spare row,
 * and "Put all away" empties your bag and pockets into it, all but your tools, clothes and bags and what you hold. Bags are bigger. */
const { run } = require('./headless')();
let fails = 0; const ok = (c, m) => { console.log((c ? 'ok   ' : 'FAIL ') + m); if (!c) fails++; };

const t = JSON.parse(run(`(() => {
  const c = new Inventory(25);
  c.slots[3] = { id: 'stone', count: 5 }; c.slots[9] = { id: 'apple', count: 4 }; c.slots[20] = { id: 'stone', count: 7 }; c.slots[0] = { id: 'axe', count: 1 };
  Storage.tidy(c);
  const order = c.slots.filter(Boolean).map(s => s.id + ':' + s.count);
  const left = c.add('plank', 10000), grown = c.size; Storage.tidy(c);
  return JSON.stringify({ order, size: c.size, gaps: c.slots.findIndex(s => !s) === c.used, left, grown, endless: c.endless, can: c.canAdd('stone', 99999), spare: c.size - c.used, row: c.size % 5 });
})()`));
ok(t.order.join() === 'axe:1,apple:4,stone:12', 'merged and sorted (tools, then food, then materials): ' + t.order);
ok(t.gaps, 'no gaps: the stacks come first, the empty slots after');
ok(t.left === 0 && t.grown > 25 && t.endless && t.can, 'it never fills up: 10000 planks all went in (' + t.grown + ' slots)');
ok(t.spare >= 5 && t.row === 0, `always a spare row to put something down (${t.spare} free), in whole rows of five`);

run(`globalThis.S = new GameServer(11); globalThis.A = S.addPlayer(); globalThis.P = S.players[A]; globalThis.INV = S.inventories[A];
  globalThis.CH = new Inventory(25); S._chestOf = () => CH;`);
const sizes = JSON.parse(run(`JSON.stringify({ me: INV.size, start: Bags.playerSize(null), side: Bags.slots('starter_side_pack'), sat: Bags.slots('satchel'), exp: Bags.slots('explorer_pack') })`));
ok(sizes.start === 65 && sizes.side === 20 && sizes.sat === 80 && sizes.exp === 100, 'bigger bags: 5 pockets + 60, side pack 20, satchel 80, explorer 100: ' + JSON.stringify(sizes));
run(`for (let i = 0; i < INV.size; i++) INV.slots[i] = null;
  INV.slots[1] = { id: 'wool', count: 2 }; INV.slots[6] = { id: 'apple', count: 3 }; INV.slots[7] = { id: 'stone', count: 9 }; INV.slots[8] = { id: 'axe', count: 1 }; INV.slots[9] = { id: 'plank', count: 4 }; INV.slots[10] = { id: 'satchel', count: 1 };
  P.hand = 9; S._chestStoreAll(A, INV);`);
const after = JSON.parse(run(`JSON.stringify({ chest: CH.slots.filter(Boolean).map(s => s.id), bag: INV.slots.filter(Boolean).map(s => s.id) })`));
ok(after.chest.join() === 'apple,stone,wool', 'put all away: the apples, stones and the wool from a pocket went into the chest, sorted: ' + after.chest);
ok(after.bag.includes('axe') && after.bag.includes('satchel') && after.bag.includes('plank'), 'the axe, the bag and what you hold (the planks) stay with you: ' + after.bag);
run(`S.pendingEvents.length = 0; S._chestStoreAll(A, INV);`);
ok(run(`S.pendingEvents.some(e => e.type === 'notice' && /Nothing to put away/.test(e.text))`), 'nothing left to put away says so');
const big = run(`(() => { const st = { chests: { 'room:1:0|2,2': Array.from({ length: 60 }, (_, i) => ({ id: 'stone', count: 1 + i })) } }; const I = S.interiors; I.restore(Object.assign(I.exportState(), st)); return I.chests['room:1:0|2,2'].used; })()`);
ok(big === 60, 'a big chest comes back from a save whole (60 stacks): ' + big);
const coin = JSON.parse(run(`(() => {
  INV.setCoins(Coins.empty()); INV._coins[0] = 2000;                                       // 2000 copper coins, nothing else
  const before = INV.purse; S._dropCoins(A, 'gold_coin', 1);
  const after = INV.purse, still = INV.count('gold_coin') > 0;
  INV.purse = 50; S._dropCoins(A, 'gold_coin', 1);
  return JSON.stringify({ before, after, still, poor: INV.purse });
})()`));
ok(coin.after === coin.before - 100 && coin.still, 'a gold coin can be taken out of 2000 copper: its worth (100) comes out of all the money, and there is still a gold coin: ' + JSON.stringify(coin));
ok(coin.poor === 50, 'with less than a gold coin\'s worth, no gold coin comes out');
const drop = JSON.parse(run(`(() => {
  const P = S.players[A], seen = []; const was = S._dropOnGround; S._dropOnGround = (item, n, x, y) => seen.push({ item, n, d: Math.hypot(x - P.x, y - P.y), near: Math.hypot(x - (P.x + 1), y - P.y) });
  INV.slots[7] = { id: 'apple', count: 3 };
  S._handleDrop(A, INV, { slot: 7, count: 1, x: P.x + 1, y: P.y });
  S._handleDrop(A, INV, { slot: 7, count: 1, x: P.x + 40, y: P.y });
  S._dropOnGround = was;
  return JSON.stringify({ seen, left: INV.slots[7] && INV.slots[7].count });
})()`));
ok(drop.seen[0] && drop.seen[0].near < 0.01 && drop.seen[0].n === 1, 'an apple dragged out of the Bag onto the ground lands where it was let go: ' + JSON.stringify(drop.seen[0]));
ok(drop.seen[1] && Math.abs(drop.seen[1].d - 3) < 0.01 && drop.left === 1, 'one dragged far away lands at arm\'s length (3 tiles), one at a time');
console.log(fails ? `${fails} FAIL` : 'all ok'); process.exitCode = fails ? 1 : 0;
