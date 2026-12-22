'use strict';
/* DATA - the KINGDOMS: one pony kingdom in every land of the world that has no town yet (the Meadows have Meadowbrook, the Orchard the Apple
 * Kingdom). Each is a little royal town near the middle of its land: a castle flying the kingdom's banner, a paved royal square with a well,
 * pony cottages, a Granary, a Wood Stockpile and a Craft Stockpile, and a ruler who lives in front of the castle (js/data/npcs/rulers.js).
 * Where each one goes is worked out from the world seed (layers/kingdoms.js), and stone roads join them all (layers/highways.js).
 *
 *   id        the kingdom's id: its town id in map.towns, its ruler's `kingdom`
 *   zone      the land it is in (js/data/zones/)          name / icon   as shown on the map and the signs
 *   banner    the colour of the castle's banners           stone / wall / roof   the castle's own colours
 *   ruler     the ruler's NPC id                            blurb         one line for the map
 *
 * The plan (KINGDOM_PLAN) is the same for every kingdom, in tiles from the plot's north-west corner. */
const KINGDOM_PLAN = Object.freeze({
  W: 30, H: 24, MARGIN: 3, WALL_GAP: 5,
  square: Object.freeze({ x0: 9, y0: 10, x1: 20, y1: 17 }),                   // the royal square (paving)
  roads: Object.freeze({ cross: [13, 14], south: [14, 15], gate: [14, 15] }),   // the road across the plot (rows), the road south from the square (columns), and up to the castle door
  plan: Object.freeze([
    { type: 'palace', x: 11, y: 1 },                                          // the castle: 8 x 7, its door on the south face (x 14)
    { type: 'pony_cottage', x: 2, y: 5 }, { type: 'pony_cottage', x: 25, y: 5 },
    { type: 'pony_cottage', x: 2, y: 17 }, { type: 'pony_cottage', x: 25, y: 17 },
    { type: 'stockpile_food', x: 9, y: 20 }, { type: 'stockpile_wood', x: 11, y: 20 }, { type: 'stockpile_craft', x: 18, y: 20 }
  ]),
  spots: Object.freeze({ centre: [15, 13.5], ruler: [15, 9.2], gate: [15, 23.5], west: [0.5, 13.5], east: [29.5, 13.5], well: [17.5, 11.5] })
});

const Kingdoms = new Registry('kingdoms', { required: ['zone', 'name', 'icon', 'banner', 'ruler'] });
[
  { id: 'puffcap', zone: 'mushroom', name: 'Puffcap Kingdom', icon: '\u{1F344}', banner: '#d8433a', stone: '#b8aa98', wall: '#efe2cc', roof: '#c0392b', ruler: 'queen_morel', blurb: 'Queen Morel\'s kingdom of the toadstools' },
  { id: 'oakheart', zone: 'forest', name: 'Oakheart Kingdom', icon: '\u{1F333}', banner: '#3f8a3a', stone: '#9a9584', wall: '#cfc6ae', roof: '#4a6b2a', ruler: 'king_acorn', blurb: 'King Acorn\'s kingdom in the old woods' },
  { id: 'sugarplum', zone: 'candy', name: 'Sugarplum Kingdom', icon: '\u{1F36D}', banner: '#ff6fb5', stone: '#e8c8d8', wall: '#fff0f6', roof: '#ff8ac6', ruler: 'princess_gumdrop', blurb: 'Princess Gumdrop\'s kingdom of sweets' },
  { id: 'seashell', zone: 'water', name: 'Seashell Kingdom', icon: '\u{1F41A}', banner: '#2f8fe0', stone: '#a8c2cc', wall: '#e8f6ff', roof: '#3aa8c8', ruler: 'queen_pearl', blurb: 'Queen Pearl\'s kingdom by the lakes' },
  { id: 'redwood', zone: 'giant_forest', name: 'Redwood Kingdom', icon: '\u{1F332}', banner: '#8a3a24', stone: '#9a8a7a', wall: '#c8a888', roof: '#6a3a24', ruler: 'king_sequoia', blurb: 'King Sequoia\'s kingdom under the giant trees' },
  { id: 'jungleberry', zone: 'jungle', name: 'Jungleberry Kingdom', icon: '\u{1F33A}', banner: '#f28c28', stone: '#a49a7a', wall: '#e8dcb0', roof: '#2f9a5a', ruler: 'queen_mango', blurb: 'Queen Mango\'s kingdom in the jungle' },
  { id: 'gemstone', zone: 'crystal', name: 'Gemstone Kingdom', icon: '\u{1F48E}', banner: '#8a5ad6', stone: '#b4a8d0', wall: '#ece6ff', roof: '#8a5ad6', ruler: 'princess_opal', blurb: 'Princess Opal\'s kingdom of crystals' },
  { id: 'ember', zone: 'lava', name: 'Ember Kingdom', icon: '\u{1F525}', banner: '#e8501a', stone: '#6a5e5a', wall: '#9a8a84', roof: '#4a3a3a', ruler: 'king_cinder', blurb: 'King Cinder\'s kingdom on the warm rocks' },
  { id: 'cloudtop', zone: 'rainbow', name: 'Cloudtop Kingdom', icon: '\u{1F308}', banner: '#4ab8e8', stone: '#d8dcec', wall: '#ffffff', roof: '#ff9ad2', ruler: 'princess_skylark', blurb: 'Princess Skylark\'s kingdom in the clouds' }
].forEach(k => Kingdoms.register(Object.freeze(k)));
