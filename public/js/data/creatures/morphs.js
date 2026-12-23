'use strict';
/* DATA - colour VARIANTS (morphs) of the barn animals and the netted critters, and how they are bred.
 *   Natural morphs belong to biomes: a wild animal that spawns in one of a morph's biomes is that colour WILD_CHANCE of the time (a sandy lizard by
 *   the beach, a pink sheep in the candy lands, an ember skink by the fire...). Mutations are never wild: a baby has MUTATION_CHANCE of being one
 *   (albino, shadow, golden, blue...), and once you have one you can breed more.
 *   Breeding (animalBarns.js) needs any two grown animals of a kind: the baby takes the colour of one parent or the other, or now and then mutates.
 * An animal's morph is a.morph (its id here; '' or missing: the usual colour). It is sent to the clients (animalSystem states: `morph`), saved with
 * owned pets, and a critter in a jar keeps it: every morph of a netted critter has its own jar item (jar_<critter>_<morph>, made here from the plain jar; a carried chicken or duck likewise). */
const Morphs = (() => {
  const ALBINO = { id: 'albino', name: 'Albino', color: '#f4ece0', mutation: true };
  const SHADOW = { id: 'shadow', name: 'Shadow', color: '#34363c', mutation: true };
  const GOLDEN = { id: 'golden', name: 'Golden', color: '#e8bf3a', mutation: true };
  const BLUE = { id: 'blue', name: 'Blue', color: '#5a8ad8', mutation: true };
  const m = (id, name, color, biomes) => ({ id, name, color, biomes });
  /** By creature: its natural morphs (with their biomes) and its mutations. */
  const DATA = {
    sheep: [m('black', 'Black', '#45403c', ['forest', 'giant_forest']), m('brown', 'Brown', '#a07e5c', ['clay', 'mushroom']), m('pink', 'Pink', '#f4bccb', ['candy', 'rainbow']), GOLDEN, BLUE],
    pig: [m('black', 'Black', '#4a4246', ['forest', 'giant_forest']), m('ginger', 'Ginger', '#d98a50', ['clay', 'fire']), m('spotty', 'Mossy', '#a8b48a', ['mushroom']), GOLDEN, SHADOW],
    goat: [m('brown', 'Brown', '#8e6c4c', ['forest']), m('black', 'Black', '#3e3a38', ['mushroom', 'giant_forest']), m('snowy', 'Snowy', '#f8f6f2', ['ice']), GOLDEN, Object.assign({}, BLUE, { color: '#9aa8c4' })],
    dog: [m('black', 'Black', '#36302c', ['forest', 'giant_forest']), m('cream', 'Cream', '#e8d6aa', ['beach', 'ice']), m('red', 'Red', '#b8582c', ['clay', 'fire']), GOLDEN, Object.assign({}, SHADOW, { id: 'silver', name: 'Silver', color: '#b4b8c0' })],
    chicken: [m('brown', 'Brown', '#a8704a', ['forest', 'clay']), m('black', 'Black', '#3a3634', ['mushroom', 'giant_forest']), GOLDEN, BLUE],
    duck: [m('white', 'White', '#f4f0e4', ['beach', 'water']), m('black', 'Black', '#3c3c42', ['forest', 'mushroom']), GOLDEN, BLUE],
    butterfly: [m('blue', 'Blue', '#4a8ad8', ['water', 'beach']), m('pink', 'Pink', '#f28ab8', ['candy', 'rainbow']), m('violet', 'Violet', '#9a6ad0', ['magic', 'crystal']), Object.assign({}, ALBINO, { id: 'white', name: 'White' }), GOLDEN],
    lizard: [m('sandy', 'Sandy', '#c9a86a', ['beach', 'clay']), m('ember', 'Ember', '#c45a2c', ['fire']), m('frost', 'Frost', '#9ab8cc', ['ice']), ALBINO, SHADOW],
    gecko: [m('tangerine', 'Tangerine', '#e8863a', ['fire', 'clay']), m('snow', 'Snow', '#dfe4e8', ['ice']), ALBINO, BLUE],
    chameleon: [m('turquoise', 'Turquoise', '#3ab0a8', ['water', 'beach']), m('red', 'Red', '#d0503a', ['fire']), m('violet', 'Violet', '#8a5ac0', ['magic', 'crystal']), ALBINO, GOLDEN],
    garden_snake: [m('brown', 'Brown', '#6a4a2a', ['forest', 'giant_forest']), m('sandy', 'Sandy', '#b89a6a', ['beach', 'clay']), ALBINO, BLUE],
    anole: [m('brown', 'Brown', '#8a6a40', ['forest', 'giant_forest']), m('blue', 'Blue', '#3a8ac8', ['water', 'crystal']), ALBINO, SHADOW],
    skink: [m('ember', 'Ember', '#c0603a', ['fire']), m('olive', 'Olive', '#6a7a3a', ['jungle', 'mushroom']), ALBINO, GOLDEN],
    crested_gecko: [m('red', 'Red', '#c0482a', ['fire']), m('lemon', 'Lemon', '#e8d050', ['apple', 'candy']), m('olive', 'Olive', '#6a7a3a', ['forest']), ALBINO, SHADOW],
    corn_snake: [m('amber', 'Amber', '#d9a03a', ['clay']), m('lavender', 'Lavender', '#a890c0', ['magic', 'crystal']), Object.assign({}, ALBINO, { color: '#f4e4dc' }), SHADOW],
    frog: [m('blue', 'Blue', '#3a7ad8', ['water', 'crystal']), m('red', 'Red', '#d8402a', ['fire']), m('yellow', 'Yellow', '#e8c83a', ['apple', 'candy']), ALBINO, GOLDEN],
    newt: [m('green', 'Green', '#6a9a4a', ['forest']), m('blue', 'Blue', '#4a7ab8', ['ice', 'water']), ALBINO, SHADOW],
    turtle: [m('sandy', 'Sandy', '#a8905a', ['beach']), m('mossy', 'Mossy', '#3a5a2a', ['forest', 'giant_forest']), ALBINO, GOLDEN],
    axolotl: [m('wild', 'Wild', '#6a6a4a', ['forest', 'water']), m('copper', 'Copper', '#c08060', ['clay']), Object.assign({}, GOLDEN, { mutation: false, biomes: ['apple'] }), Object.assign({}, BLUE, { color: '#8ab0e0' }), SHADOW],
    gator: [m('swamp', 'Swamp', '#3a4a2a', ['mushroom']), m('sandy', 'Sandy', '#8a8a5a', ['beach']), ALBINO, GOLDEN]
  };
  const WILD_CHANCE = 0.6, MUTATION_CHANCE = 0.06;
  const list = type => DATA[type] || [];
  const get = (type, id) => (id ? list(type).find(q => q.id === id) || null : null);
  const valid = (type, id) => !!get(type, id);
  /** "Albino Lizard" (or the plain name). */
  const nameOf = (type, id) => { const q = get(type, id), def = AnimalDefs[type]; return (q ? q.name + ' ' : '') + (def ? def.name : type); };
  /** The sprite colour of a morph (null: the usual one). */
  const colorOf = (type, id) => { const q = get(type, id); return q ? q.color : null; };
  /** A wild one spawning in `biome`: its morph id, or ''. */
  function wild(type, biome, rng = Math.random) {
    const here = list(type).filter(q => !q.mutation && q.biomes && q.biomes.includes(biome));
    if (!here.length || rng() >= WILD_CHANCE) return '';
    return here[Math.floor(rng() * here.length)].id;
  }
  /** A baby of parents with morphs a and b: { morph, mutated }. */
  function child(type, a, b, rng = Math.random) {
    const muts = list(type).filter(q => q.mutation);
    if (muts.length && rng() < MUTATION_CHANCE) return { morph: muts[Math.floor(rng() * muts.length)].id, mutated: true };
    const pick = rng() < 0.5 ? a : b;
    return { morph: valid(type, pick) ? pick : '', mutated: false };
  }
  /** The item that holds an animal of this morph: its jar (jar true) or its carried item, plain for the usual colour; null if it has none. */
  function itemOf(type, id, jar) {
    const plain = Object.keys(ItemDefs).find(k => ItemDefs[k].creature === type && !ItemDefs[k].morph && (jar === undefined || !!ItemDefs[k].jar === jar));
    if (!plain) return null;
    return id && ItemDefs[plain + '_' + id] ? plain + '_' + id : plain;
  }
  /** A deterministic 0..1 random stream from a seed (spawning does not take from the world's random numbers). */
  function seeded(seed) { let t = seed >>> 0; return () => { t = (t + 0x6D2B79F5) >>> 0; let r = Math.imul(t ^ (t >>> 15), 1 | t); r ^= r + Math.imul(r ^ (r >>> 7), 61 | r); return ((r ^ (r >>> 14)) >>> 0) / 4294967296; }; }
  /* an item for every morph of every critter kept in a jar or carried: "Albino Gecko (in a jar)", "Golden Chicken (carried)" (registered with the special items, before ItemDefs is built) */
  for (const base of SpecialItems.all().filter(d => d.creature && !d.morph)) {
    const c = Creatures.get(base.creature), plain = c ? c.name : base.creature;
    for (const q of list(base.creature)) SpecialItems.register(Object.assign({}, base, { id: base.id + '_' + q.id, name: base.name.replace(plain, q.name + ' ' + plain), morph: q.id, baseJar: base.id, color: q.color }));
  }
  return { DATA, WILD_CHANCE, MUTATION_CHANCE, list, get, valid, nameOf, colorOf, wild, child, itemOf, seeded };
})();
