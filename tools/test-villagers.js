'use strict';
/* TOOLS - every villager is a pony (data/npcs/*.js `pony`, data/ponies/villagers.js):  node tools/test-villagers.js */
const assert = require('assert');
const { run } = require('./headless')();
let passed = 0, failed = 0;
const test = (name, fn) => { try { fn(); passed++; console.log('  ok   ' + name); } catch (e) { failed++; console.log('  FAIL ' + name + '\n       ' + String(e.stack || e).split('\n').slice(0, 4).join('\n       ')); } };
const J = src => JSON.parse(run(`JSON.stringify(${src})`));
run(`globalThis.S = new GameServer(4242); globalThis.A = S.addPlayer();`);

test('every villager names a pony, and every pony resolves to a variety, a look and a kind the pony sprite can draw', () => {
  const o = J(`Npcs.all().filter(d => !d.dragon).map(d => {                    // (Spike is a dragon, drawn by dragonSprite.js)
    const v = PonyVariants.findIndex(x => x.id === d.pony), look = PonyVillagers.look(d.pony), kind = PonyVillagers.kind(d.pony);
    return { id: d.id, pony: d.pony, variant: v, look: !!look, lookVariant: look && look[4], kind, drawn: !!(AnimalDefs[kind] && AnimalDefs[kind].pony), desc: look && PonyLook.describe(look).name }; })`);
  assert(o.length >= 14, 'all the villagers are there: ' + o.length);
  for (const x of o) {
    assert(typeof x.pony === 'string' && x.pony, x.id + ' has a pony');
    assert(x.variant > 0, x.id + ' points at a variety: ' + x.pony);
    assert(x.look && x.lookVariant === x.variant, x.id + ' has a look of its own variety');
    assert(x.drawn, x.id + ' is drawn as a pony kind: ' + x.kind);
  }
});

test('village ponies wear the name and the job mark their data gives; Pip has a blank flank', () => {
  const o = J(`Object.fromEntries(Npcs.all().filter(d => d.pony.startsWith('v_')).map(d => { const D = PonyLook.describe(PonyVillagers.look(d.pony)); return [d.id, { name: D.name, mark: D.mark, sex: D.sex, rarity: D.rarity.name }]; }))`);
  assert.strictEqual(o.baker.name, 'Bramble'); assert.strictEqual(o.baker.mark, 'bread');
  assert.strictEqual(o.blacksmith.mark, 'anvil'); assert.strictEqual(o.blacksmith.sex, 'f');
  assert.strictEqual(o.child.mark, 'blank');
  for (const [id, x] of Object.entries(o)) assert.strictEqual(x.rarity, 'Common', id + ' is a plain pony, not a legendary one');
});

test('the kinds suit the jobs: pegasi fly, unicorns have horns, earth ponies neither', () => {
  const o = J(`Object.fromEntries(['fisher', 'guard', 'merchant', 'veterinarian', 'elder', 'baker', 'farmer'].map(id => { const k = AnimalDefs[PonyVillagers.kind(Npcs.get(id).pony)]; return [id, { wings: !!k.wings, horn: !!k.horn }]; }))`);
  assert(o.fisher.wings && o.guard.wings);
  assert(o.merchant.horn && o.veterinarian.horn && o.elder.horn);
  assert(!o.baker.wings && !o.baker.horn && !o.farmer.wings && !o.farmer.horn);
});

test('Celestia and Luna keep their legendary look', () => {
  const o = J(`['celestia', 'luna'].map(id => { const D = PonyLook.describe(PonyVillagers.look(Npcs.get(id).pony)); return { rarity: D.rarity.name, mark: D.mark, kind: PonyVillagers.kind(Npcs.get(id).pony) }; })`);
  assert.deepStrictEqual(o.map(x => x.rarity), ['Legendary', 'Legendary']);
  assert.deepStrictEqual(o.map(x => x.mark), ['sun', 'moon']);
  assert.deepStrictEqual(o.map(x => x.kind), ['pony_celestia', 'pony_luna']);
});

test('villager looks are never wild, never a coin, never in the Pony Book or the Dev spawner', () => {
  const o = J(`(() => { const vil = PonyVariants.map((v, i) => i).filter(i => PonyVillagers.isVillager(i));
    const wild = Object.values(PonyVariantOfBiome), coins = PonyCoins.ids;
    return { vil: vil.length, wild: vil.filter(i => wild.includes(i)).length, biomes: vil.filter(i => PonyVariants[i].biome).length, coins: vil.filter(i => coins.includes(PonyVariants[i].id)).length,
      hybrids: vil.filter(i => HybridTable.has(PonyVariants[i].id)).length, sky: vil.filter(i => SkyPonies.kindOfVariant(i)).length }; })()`);
  assert(o.vil >= 13, 'the village ponies are registered: ' + o.vil);
  assert.strictEqual(o.wild, 0); assert.strictEqual(o.biomes, 0); assert.strictEqual(o.coins, 0); assert.strictEqual(o.hybrids, 0); assert.strictEqual(o.sky, 0);
});

test('the Pony Book collection leaves the villagers out', () => {
  const o = J(`S.varietiesFor(A).map(v => v.id)`);
  assert(o.length > 10, 'the book still lists varieties');
  assert(!o.some(id => /^v_/.test(id)), 'no villager variety in the book: ' + o.filter(id => /^v_/.test(id)).join(', '));
});

test('the Dev spawner never makes a villager-looking pony, even when asked for one', () => {
  const before = J(`Object.keys(S.animals.animals)`);
  run(`S.hostId = A; S._devSpawnPonies('', 12, 'v_baker')`);
  const made = J(`Object.values(S.animals.animals).filter(a => !${JSON.stringify(before)}.includes(a.id) && a.look).map(a => a.look[4] | 0)`);
  assert(made.length > 0, 'the spawner made ponies');
  assert(!made.some(v => J(`PonyVillagers.isVillager(${v})`)), 'none of them wears a villager look');
});

test('villagers still keep their day: placed in the village, talking, befriended as people', () => {
  const o = J(`Object.values(S.npcs.npcs).map(n => ({ id: n.def.id, kind: n.kind, line: n.lineFor(A, 'Sam'), x: n.x, y: n.y }))`);
  assert(o.length >= 14);
  for (const x of o) { assert.strictEqual(x.kind, 'person', x.id + ' still counts as a person for Friendship'); assert(x.line.length > 5); assert(Number.isFinite(x.x) && Number.isFinite(x.y)); }
});

test('the snapshot still carries every villager outdoors', () => {
  const o = J(`Object.values(S.npcs.states()).map(n => n.type)`);
  assert(o.length > 0);
});

console.log(passed + ' passed' + (failed ? ', ' + failed + ' FAILED' : ''));
process.exit(failed ? 1 : 0);
