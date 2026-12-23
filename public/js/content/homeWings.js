'use strict';
/* CONTENT - the rooms a home can be EXTENDED with (HOME EXPANSIONS: shared/homeModules.js). They are built onto the house itself, in the same room
 * grid ('room:<site>:<n>'): the home's layout grows, with wide doorways knocked through the walls, so you (and your party guests) just walk in.
 *   sunroom    on the right of the house: bright, tiled, full of plants (pick from them once a day), a little table for tea
 *   playroom   in front of the house, beside the door: a Memory table and a Connect Four table to play at, bookshelves
 * The house is the 'player_home' layout (content/interiors.js); each mix of rooms is its own layout, 'player_home__sunroom', 'player_home__playroom' and
 * 'player_home__sunroom_playroom', made here from it. Grids.plan picks the one that fits what the owner built (HomeModules.live). Loaded after the
 * furniture and before interiorSpace.js (which merges PONYSCAPES_GENERATED_INTERIORS). */
const HomeWings = (() => {
  const KEYS = ['sunroom', 'playroom'], BASE_ID = 'player_home';
  const base = (globalThis.PONYSCAPES_INTERIORS || {})[BASE_ID];
  const rows = base ? base.tiles.map(r => r.split('')) : [], H = rows.length, W = H ? Math.max(...rows.map(r => r.length)) : 0, EX = base && base.exit ? base.exit[0] : W >> 1;
  /** Where each room stands, in the house's own tiles: its outer corner (walls included), size, and the doorways into it. */
  const ROOMS = {
    sunroom: { x: W - 1, y: 0, w: 8, h: H, floor: 't', wall: 'P', win: 'Q', doors: [[W - 1, 2], [W - 1, 3]],
      furniture: [['lamp', 1, 1], ['potted_plant', 2, 1], ['potted_plant', 4, 1], ['potted_plant', 6, 1], ['potted_plant', 1, 6], ['rug', 2, 2], ['table', 4, 4], ['chair', 3, 4], ['chair', 6, 4]],
      spots: [[2.5, 2.4, 2.5, 1.5, 'flower'], [4.5, 2.4, 4.5, 1.5, 'flower'], [6.5, 2.4, 6.5, 1.5, 'flower'], [2.4, 6.5, 1.5, 6.5, 'flower'], [4.5, 5.5, 4.5, 4.5, 'punch'], [5.5, 5.5, 5.5, 4.5, 'cupcake'], [2.6, 3.6, 3.4, 3.4, ''], [3.5, 2.6, 2.6, 3.4, '']] },
    playroom: { x: EX + 1, y: H - 1, w: 10, h: 8, floor: 'b', wall: 'P', win: 'Q', doors: [[EX + 2, H - 1], [EX + 3, H - 1]],
      furniture: [['lamp', 1, 3], ['bookshelf', 1, 4], ['bookshelf', 1, 5], ['potted_plant', 8, 1], ['memory_table', 3, 2], ['connect4_table', 6, 4]],   // (a tile of floor round every table, nothing tall along the house's low front wall)
      spots: [[2.5, 2.6, 3.5, 2.8, 'card'], [3.5, 1.5, 3.6, 2.5, 'card'], [5.4, 2.8, 4.6, 3, 'card'], [3.6, 4.5, 3.8, 3.6, 'card'], [5.5, 5, 6.5, 5, 'card'], [6.5, 6.5, 6.6, 5.6, 'card'], [8.4, 4.6, 7.5, 4.8, 'card'], [2.5, 6, 1.5, 5.5, '']] },
  };
  /** Where you can walk between the Sunroom and the Playroom when the home has both. */
  const LINK = [[W + 1, H - 1], [W + 2, H - 1]];
  /** What guests say in there. */
  const TALK = {
    sunroom: ['These flowers smell lovely!', 'It is so sunny in here!', 'I love your plants!', 'Look, a new bud!', 'This is the cosiest room!'],
    playroom: ['Your turn!', 'I found a pair!', 'Four in a row! I win!', 'Best two out of three?', 'Hmm, where was that card...'],
  };
  const idFor = keys => (keys.length ? BASE_ID + '__' + keys.join('_') : BASE_ID);

  /** The house with these rooms built on. */
  function compose(keys) {
    const w = Math.max(W, ...keys.map(k => ROOMS[k].x + ROOMS[k].w)), h = Math.max(H, ...keys.map(k => ROOMS[k].y + ROOMS[k].h));
    const g = Array.from({ length: h }, (_, y) => Array.from({ length: w }, (_, x) => (rows[y] && rows[y][x]) || '.'));
    const furniture = base.furniture.map(f => Object.assign({}, f));
    for (const k of keys) {
      const R = ROOMS[k];
      for (let y = R.y; y < R.y + R.h; y++) for (let x = R.x; x < R.x + R.w; x++) {
        const edge = x === R.x || y === R.y || x === R.x + R.w - 1 || y === R.y + R.h - 1;
        if (!edge) g[y][x] = R.floor;
        else if (g[y][x] === '.') g[y][x] = (y === R.y && x > R.x && x < R.x + R.w - 1 && (x - R.x) % 3 === 1) || (x === R.x && y > R.y && y < R.y + R.h - 1 && (y - R.y) % 3 === 1) ? R.win : R.wall;   // (windows in its back walls)
      }
      for (const [x, y] of R.doors) g[y][x] = R.floor;                                          // (a wide doorway knocked through)
      for (const [id, x, y] of R.furniture) furniture.push({ id, x: R.x + x, y: R.y + y, rot: 0 });
    }
    if (keys.length === 2) for (const [x, y] of LINK) g[y][x] = ROOMS.playroom.floor;
    return { name: base.name, tiles: g.map(r => r.join('')), furniture, exit: base.exit.slice() };
  }
  const LAYOUTS = {};
  if (base) for (const keys of [['sunroom'], ['playroom'], ['sunroom', 'playroom']]) LAYOUTS[idFor(keys)] = compose(keys);
  globalThis.PONYSCAPES_GENERATED_INTERIORS = Object.assign(globalThis.PONYSCAPES_GENERATED_INTERIORS || {}, LAYOUTS);

  return {
    KEYS, ROOMS, TALK,
    /** The layout a home is built from, with the rooms its owner has (mods: { id: level }). */
    layoutFor(interior, mods) {
      if (interior !== BASE_ID || !mods || typeof HomeModules === 'undefined') return interior;
      return idFor(KEYS.filter(k => HomeModules.has(mods, k)));
    },
    /** The house's own floor, without the rooms built on: { x0, y0, x1, y1 } (tiles). */
    main: () => ({ x0: 1, y0: 1, x1: W - 2, y1: H - 2 }),
    /** The floor of a built-on room: { x0, y0, x1, y1 }. */
    area: key => { const R = ROOMS[key]; return R && { x0: R.x + 1, y0: R.y + 1, x1: R.x + R.w - 2, y1: R.y + R.h - 2 }; },
    /** Which room a point stands in ('' for the house itself). */
    roomAt(x, y) { for (const k of KEYS) { const A = HomeWings.area(k); if (x >= A.x0 && x < A.x1 + 1 && y >= A.y0 && y < A.y1 + 1) return k; } return ''; },
    /** Where party guests go in a room: [x, y, look at x, look at y, what it does (an act drawn by client/render/eventSprites.js)], in the house's tiles. */
    spots: key => ROOMS[key].spots.map(([x, y, fx, fy, act]) => [ROOMS[key].x + x, ROOMS[key].y + y, ROOMS[key].x + fx, ROOMS[key].y + fy, act]),
  };
})();
