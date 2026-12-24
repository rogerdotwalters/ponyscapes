'use strict';
/* TOOLS - checks the wardrobe at home (closetSystem.js) in Node:  node tools/test-closet.js
 * clothes that land in the bag hop into the closet; you wear and take off from it; your ponies are dressed from it and undressed into it;
 * a dress is wrapped from it at home; you restyle your mane and Puff's colour there; the closet is saved with you. */
const assert = require('assert');
const { run } = require('./headless')();
let passed = 0;
const test = (name, fn) => { try { fn(); passed++; console.log('  ok   ' + name); } catch (e) { console.error('  FAIL ' + name + '\n       ' + (e.stack || e).split('\n').slice(0, 4).join('\n       ')); } };

run(`globalThis.S = new GameServer(31); globalThis.A = S.addPlayer(); globalThis.P = S.players[A]; globalThis.INV = S.inventories[A];
  P.appearance = CharacterLook.sanitize(CharacterLook.defaultFor(1)); S.step();
  globalThis.cmd = c => { S.inputQueues[A].length = 0; S._handleCommand ? S._handleCommand(A, c) : S.command(A, c); };`);

test('clothes that land in the bag go to the wardrobe at home, with a note; tools stay', () => {
  const r = run(`(() => { S.pendingEvents.length = 0; INV.add('dress_sun', 1); INV.add('cape_red' in ItemDefs ? 'cape_red' : 'crown_simple', 1); INV.add('rope', 2); S.inventoryRev[A]++; S.step();
    return { closet: Object.assign({}, S.closetOf(A)), bag: INV.count('dress_sun'), rope: INV.count('rope'), note: S.pendingEvents.some(e => e.type === 'notice' && /wardrobe/.test(e.text || e.msg || '')) || S.pendingEvents.some(e => e.type === 'closetGot') }; })()`);
  assert.strictEqual(r.closet.dress_sun, 1); assert.strictEqual(r.bag, 0, 'not in the bag'); assert.strictEqual(r.rope, 2, 'rope stays'); assert(r.note);
});
test('wear from the closet, and what you take off goes back in', () => {
  const r = run(`(() => { S._closetWear(A, { item: 'dress_sun' }); const worn = P.gear.outfit, left = S.closetOf(A).dress_sun || 0;
    S._handleUnequip(A, INV, 'outfit'); return { worn, left, after: P.gear.outfit, back: S.closetOf(A).dress_sun, bag: INV.count('dress_sun') }; })()`);
  assert.strictEqual(r.worn, 'dress_sun'); assert.strictEqual(r.left, 0); assert.strictEqual(r.after, ''); assert.strictEqual(r.back, 1); assert.strictEqual(r.bag, 0);
});
test('dress one of your ponies from the closet; undressing puts it back in the closet', () => {
  const r = run(`(() => { const id = S.animals.spawn('pony_plain', P.x + 1, P.y, 0, { level: 1 }), a = S.animals.animals[id]; a.owner = A;
    S._closetDress(A, { item: 'dress_sun', animal: id }); const on = a.outfit, left = S.closetOf(A).dress_sun || 0;
    S._undressPony(A, { animal: id }); return { on, left, off: a.outfit, back: S.closetOf(A).dress_sun }; })()`);
  assert.strictEqual(r.on, 'dress_sun'); assert.strictEqual(r.left, 0); assert(!r.off); assert.strictEqual(r.back, 1);
});
test('restyle your mane and Puff at the wardrobe; nothing else changes', () => {
  const r = run(`(() => { const before = P.appearance.slice(); S._restyle(A, { part: 'mane', v: 5 }); S._restyle(A, { part: 'puff', v: 3 }); S._restyle(A, { part: 'kind', v: 1 }); S._restyle(A, { part: 'mane', v: 99 });
    return { before, after: P.appearance.slice() }; })()`);
  const o = run('CharacterLook.PONY');
  assert.strictEqual(r.after[o + 7], 5); assert.strictEqual(r.after[o + 8], 3);
  r.after.forEach((v, i) => { if (i !== o + 7 && i !== o + 8) assert.strictEqual(v, r.before[i], 'slot ' + i); });
});
test('the closet is saved with you and comes back', () => {
  const r = run(`(() => { const data = JSON.parse(JSON.stringify(SaveData.exportCharacter(S, A))); const S2 = new GameServer(31), B = S2.addPlayer(); SaveData.importCharacter(S2, B, data);
    data.closet.rope = 5; data.closet.dress_sun = 'x'; return { back: Object.assign({}, S2.closetOf(B)), clean: SaveData.sanitizeCharacter(data).closet }; })()`);
  assert.strictEqual(r.back.dress_sun, 1); assert(!('rope' in r.clean) && !('dress_sun' in r.clean), 'junk is dropped');
});
test('wrap a dress from the closet at home with paper', () => {
  const r = run(`(() => { const site = BuildingSites.list.find(b => b.def.instance === 'player'); S.interiors.enter(A, P, site.index); INV.add('wrapping_paper', 1); S.inventoryRev[A]++; S.step();
    S._closetWrap(A, { item: 'dress_sun' }); return { gift: INV.count('wrapped_gift'), left: S.closetOf(A).dress_sun || 0, gifts: (P.gifts || []).slice() }; })()`);
  assert.strictEqual(r.gift, 1); assert.strictEqual(r.left, 0); assert.strictEqual(r.gifts[r.gifts.length - 1], 'dress_sun');
});
console.log(passed + ' passed');
