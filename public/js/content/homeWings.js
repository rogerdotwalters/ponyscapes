'use strict';
/* CONTENT - the extra rooms a home can be given (HOME EXPANSIONS: shared/homeModules.js). A home's own room is 'room:<site>:<n>' (n = its owner's home
 * number); an expansion is a room of its own beside it, 'room:<site>:<n + BASE * (k + 1)>' (k = its place in KEYS), reached through a door that is drawn in
 * the home when it is built (client/render/homeModulesArt.js). Its doormat leads back into the house.
 *   sunroom    bright and full of plants: pick from them once a day
 *   playroom   a Memory table and a Connect Four table to play at, and a toy box
 * Loaded after the furniture and before interiorSpace.js (which merges PONYSCAPES_GENERATED_INTERIORS). */
const HomeWings = (() => {
  const BASE = 10000, KEYS = ['sunroom', 'playroom'];
  const LAYOUTS = {
    home_sunroom: {
      name: 'Sunroom',
      tiles: ['PQQPQQPP', 'QttttttP', 'QttttttP', 'PttttttP', 'QttttttP', 'PttttttP', 'PPPmPPPP'],
      furniture: [['potted_plant', 1, 1], ['potted_plant', 3, 1], ['potted_plant', 5, 1], ['potted_plant', 1, 4], ['lamp', 6, 1], ['rug', 3, 3], ['table', 5, 4], ['chair', 5, 5], ['chair', 6, 3]]
        .map(([id, x, y]) => ({ id, x, y, rot: 0 })),
      exit: [3, 6],
    },
    home_playroom: {
      name: 'Playroom',
      tiles: ['PPQPPQPP', 'PbbbbbbP', 'QbbbbbbP', 'PbbbbbbP', 'PbbbbbbP', 'PbbbbbbP', 'PPPmPPPP'],
      furniture: [['bookshelf', 1, 1], ['bookshelf', 2, 1], ['crate', 6, 1], ['memory_table', 1, 3], ['connect4_table', 5, 2], ['potted_plant', 6, 5], ['lamp', 4, 1]]
        .map(([id, x, y]) => ({ id, x, y, rot: 0 })),
      exit: [3, 6],
    },
  };
  globalThis.PONYSCAPES_GENERATED_INTERIORS = Object.assign(globalThis.PONYSCAPES_GENERATED_INTERIORS || {}, LAYOUTS);
  return {
    BASE, KEYS,
    /** The layout id of a home expansion. */
    layoutOf: key => 'home_' + key,
    /** The grid of expansion `key` of the home whose room is `mainGrid` (null if that is not a home room). */
    grid(mainGrid, key) { const g = Grids.parse(mainGrid), k = KEYS.indexOf(key); return g && g.kind === 'room' && g.n !== undefined && g.n < BASE && k >= 0 ? Grids.room(g.site, g.n + BASE * (k + 1)) : null; },
    /** Which expansion a grid is ('' for anything else). */
    keyOf(grid) { const g = Grids.parse(grid); return g && g.kind === 'room' && g.n >= BASE ? KEYS[Math.floor(g.n / BASE) - 1] || '' : ''; },
    /** The house room an expansion belongs to (the grid itself for anything else). */
    main(grid) { const g = Grids.parse(grid); return g && g.kind === 'room' && g.n >= BASE ? Grids.room(g.site, g.n % BASE) : grid; },
  };
})();
