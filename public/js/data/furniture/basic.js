'use strict';
/* DATA - the first batch of furniture: home, workshop, store and veterinary pieces. */
FurnitureDefs.registerAll([
  { id: 'bed', name: 'Bed', size: [1, 2], solid: true, unique: true, height: 16, style: 'bed', colors: { frame: '#7a5233', blanket: '#5b7fb5', pillow: '#f3eee2' } },
  { id: 'table', name: 'Table', size: [2, 1], solid: true, height: 22, style: 'table', colors: { top: '#a8763f', leg: '#6d4c2f' } },
  { id: 'chair', name: 'Chair', size: [1, 1], solid: false, height: 14, style: 'chair', colors: { seat: '#a8763f', back: '#8a5f33' } },
  { id: 'bookshelf', name: 'Bookshelf', size: [1, 1], solid: true, height: 58, style: 'shelf', colors: { wood: '#6d4c2f', goods: ['#9e3b3b', '#3e5f93', '#5c8a4a', '#d9b45a'] } },
  { id: 'dresser', name: 'Dresser', size: [1, 1], solid: true, height: 34, style: 'cabinet', colors: { wood: '#8a5f33', front: '#a8763f', knob: '#d9b45a' } },
  { id: 'rug', name: 'Round Rug', size: [2, 2], solid: false, height: 0, style: 'rug', colors: { main: '#a54848', edge: '#e2c874' } },
  { id: 'fireplace', name: 'Fireplace', size: [2, 1], solid: true, height: 46, style: 'fireplace', light: 3, colors: { stone: '#9a948a', dark: '#3a3530', fire: '#ff9a2a' } },
  { id: 'potted_plant', name: 'Potted Plant', size: [1, 1], solid: true, height: 30, style: 'plant', colors: { pot: '#b8734a', leaf: '#5e9c4a' } },
  { id: 'lamp', name: 'Standing Lamp', size: [1, 1], solid: false, height: 44, style: 'lamp', light: 2.5, colors: { pole: '#4a3a2a', shade: '#f2d99a' } },
  { id: 'counter', name: 'Shop Counter', size: [3, 1], solid: true, shop: true, height: 26, style: 'counter', colors: { top: '#c49a62', front: '#8a5f33', trim: '#5b3e24' } },
  { id: 'goods_shelf', name: 'Goods Shelf', size: [2, 1], solid: true, height: 50, style: 'shelf', colors: { wood: '#8a5f33', goods: ['#e2c874', '#b8734a', '#e9e4d6', '#9e3b3b', '#5c8a4a'] } },
  /* Meadowbrook's Bakery (data/buildings/village_bakery.js): a brick oven (drawn like the fireplace) and open racks of loaves (pixelDecor.js `rack`) */
  { id: 'bread_oven', name: 'Bread Oven', size: [2, 1], solid: true, height: 46, style: 'fireplace', light: 3, colors: { stone: '#b0603e', dark: '#3a2418', fire: '#ffb04a' } },
  { id: 'bread_rack', name: 'Bread Rack', size: [2, 1], solid: true, height: 50, style: 'rack', colors: { wood: '#7a5233', goods: ['#c98a3e', '#e8c27a', '#8a6ad8', '#ff9ccc', '#d9a45a'] } },
  { id: 'crate', name: 'Crate', size: [1, 1], solid: true, height: 20, style: 'crate', colors: { wood: '#b58a55', band: '#7a5233' } },
  { id: 'workbench', name: 'Workbench', size: [2, 1], solid: true, height: 24, style: 'workbench', colors: { top: '#c49a62', leg: '#6d4c2f', tool: '#9aa0a8' } },
  { id: 'lumber_rack', name: 'Lumber Rack', size: [2, 1], solid: true, height: 36, style: 'lumber', colors: { frame: '#6d4c2f', plank: '#d4a873' } },
  { id: 'exam_table', name: 'Exam Table', size: [2, 1], solid: true, height: 22, style: 'table', colors: { top: '#dfe8e6', leg: '#8a9a98', pad: '#7fb3b0' } },
  { id: 'medicine_cabinet', name: 'Medicine Cabinet', size: [1, 1], solid: true, height: 50, style: 'cabinet', colors: { wood: '#d6dcd8', front: '#eef2ef', knob: '#c0392b', cross: '#c0392b' } },
  { id: 'hay_bale', name: 'Hay Bale', size: [1, 1], solid: true, height: 18, style: 'hay', colors: { hay: '#e0c46c', band: '#a8873a' } },
  /* ---- the starting home: a wardrobe (opens your Wardrobe), a worn chest (25 slots, js/shared/homeCrafts.js) and a small torn carpet ---- */
  { id: 'wardrobe', name: 'Wardrobe', size: [2, 1], solid: true, height: 62, style: 'wardrobe', wardrobe: true, colors: { wood: '#6d4c2f', front: '#8a5f33', trim: '#4a3322', knob: '#d9b45a' } },
  { id: 'worn_chest', name: 'Worn Chest', size: [1, 1], solid: true, height: 20, style: 'chest', container: { slots: 25 }, colors: { wood: '#7a5233', lid: '#8c6340', band: '#5a5a62', lock: '#d9b45a' } },
  { id: 'torn_rug', name: 'Small Torn Carpet', size: [2, 1], solid: false, height: 0, style: 'torn_rug', colors: { main: '#8a3f3f', edge: '#c9a65a', dark: '#5e2a2a' } },
  /* ---- home crafts (js/shared/homeCrafts.js): station = a crafting station you stand at; press = squeeze dye out of what you hold; store = a bin for one item ---- */
  { id: 'loom', name: 'Loom', size: [2, 1], solid: true, height: 44, style: 'loom', station: 'loom', colors: { wood: '#8a5f33', light: '#b8875a', warp: '#efe8d6', cloth: '#d9cfb4' } },
  { id: 'dye_press', name: 'Dye Press', size: [1, 1], solid: true, height: 34, style: 'press', press: true, colors: { wood: '#7a5233', light: '#a8763f', iron: '#5a5a66', tub: '#6d4c2f' } },
  /* ---- the stable (data/buildings/pony_stable.js, shared/stableSystem.js): a stall holds one pony; walk up and press the interact key ---- */
  { id: 'stall', name: 'Stall', size: [4, 4], solid: false, stall: true, height: 24, style: 'stall', colors: { wood: '#8a5f33', post: '#6d4c2f', hay: '#e0c46c' } },
  /* the stable desk (shared/ponyCare.js): the bank for your pony coins and the office where tanks and stalls are bought */
  { id: 'stable_desk', name: 'Stable Desk', size: [2, 1], solid: true, height: 26, style: 'counter', desk: true, container: { slots: 20, only: 'ponyCoins' }, colors: { top: '#d9b45a', front: '#6d4c2f', trim: '#3a281a' } },
  /* the lasso dealer's counter in the stable (the stable's `shop` list: shared/shopSystem.js) */
  { id: 'lasso_dealer', name: 'Lasso Dealer', size: [3, 1], solid: true, shop: true, height: 28, style: 'counter', colors: { top: '#c49a62', front: '#2f6f8a', trim: '#e2c874' } },
  /* the pony vendor (shared/ponyTrade.js): buys and sells ponies for gold */
  { id: 'pony_vendor', name: 'Pony Vendor', size: [3, 1], solid: true, height: 28, style: 'counter', vendor: true, colors: { top: '#c49a62', front: '#7a2a2a', trim: '#e2c874' } },
  /* a gate in the front wall of a stall (it blocks while shut; the stall menu opens and closes it: js/shared/stableSystem.js) */
  { id: 'stall_gate', name: 'Stall Gate', size: [1, 1], solid: true, gate: true, height: 22, style: 'stall_gate', colors: { wood: '#a8763f', post: '#6d4c2f' } },
  /* ---- the Barn and the Critter House (shared/animalBarns.js): PENS hold animals (`pen`: the kinds it takes and how many); the caretaker pony feeds them and breeds
   *  a pair. A pen's front is a row of rails (solid: the pen's own sides are low and drawn with it). The caretaker's post is where you choose the caretaker. ---- */
  { id: 'kennel', name: 'Kennel', size: [4, 4], solid: false, pen: { kinds: ['dog'], cap: 4 }, height: 20, style: 'pen', look: 'kennel', colors: { wood: '#9a6a3a', post: '#6d4c2f', floor: '#d9bd78', roof: '#b0562e' } },
  { id: 'sheep_pen', name: 'Sheep Pen', size: [5, 4], solid: false, pen: { kinds: ['sheep', 'goat'], cap: 5 }, height: 20, style: 'pen', look: 'sheep', colors: { wood: '#a8763f', post: '#6d4c2f', floor: '#e0c46c', roof: '#8a3f2f' } },
  { id: 'pig_pen', name: 'Pig Pen', size: [4, 4], solid: false, pen: { kinds: ['pig'], cap: 4 }, height: 20, style: 'pen', look: 'pig', colors: { wood: '#8a5f33', post: '#5a3f2a', floor: '#a07850', roof: '#6b4a3a' } },
  { id: 'terrarium', name: 'Terrarium', size: [3, 3], solid: false, pen: { habitat: 'terrarium', cap: 6, one: true }, height: 30, style: 'terrarium', colors: { wood: '#6d4c2f', sand: '#e6cf94', glass: '#cfe8f0', leaf: '#4f9a3a' } },
  /* tanks: water with a little island, for the critters whose `habitat` is { tank: size } (a creature needs a tank at least its size: 1 small, 2 medium, 3 large) */
  { id: 'tank_small', name: 'Small Tank', size: [2, 2], solid: false, pen: { habitat: 'tank', size: 1, cap: 3, one: true }, height: 22, style: 'tank', colors: { wood: '#5a4a3a', water: '#5aaed0', sand: '#e6cf94', glass: '#cfe8f0', leaf: '#4f9a3a' } },
  { id: 'tank_medium', name: 'Medium Tank', size: [3, 2], solid: false, pen: { habitat: 'tank', size: 2, cap: 4, one: true }, height: 24, style: 'tank', colors: { wood: '#5a4a3a', water: '#4a9ec8', sand: '#e6cf94', glass: '#cfe8f0', leaf: '#4f9a3a' } },
  { id: 'tank_large', name: 'Large Tank', size: [4, 3], solid: false, pen: { habitat: 'tank', size: 3, cap: 4, one: true }, height: 26, style: 'tank', colors: { wood: '#5a4a3a', water: '#3d8eb8', sand: '#d9c088', glass: '#cfe8f0', leaf: '#4f9a3a' } },
  /* a Terrarium Rack: a shelf unit with six little closed terrariums (two on each of three shelves), one critter in each (animalBarns.js: `rack`, they stay on their shelf) */
  { id: 'terrarium_rack', name: 'Terrarium Rack', size: [2, 1], solid: true, pen: { habitat: 'closed', cap: 6, one: true, rack: true }, height: 54, style: 'rack', colors: { wood: '#6d4c2f', glass: '#d6ecf2', soil: '#5a4030', moss: '#5aa84a', lid: '#3a3a3a' } },
  { id: 'chicken_coop', name: 'Chicken Coop', size: [3, 3], solid: false, pen: { kinds: ['chicken', 'duck'], cap: 6 }, height: 20, style: 'pen', look: 'coop', colors: { wood: '#b07a3a', post: '#6d4c2f', floor: '#d9c48a', roof: '#c0503a' } },
  { id: 'dairy_churn', name: 'Dairy Churn', size: [2, 1], solid: true, height: 30, style: 'dairy', station: 'dairy', colors: { wood: '#a8763f', hoop: '#6d6a66', top: '#d9b45a', cheese: '#f2c94c' } },
  { id: 'pen_rail', name: 'Pen Rail', size: [1, 1], solid: true, height: 18, style: 'pen_rail', colors: { wood: '#a8763f', post: '#6d4c2f' } },
  { id: 'glass_rail', name: 'Terrarium Glass', size: [1, 1], solid: true, height: 14, style: 'glass_rail', colors: { wood: '#6d4c2f', glass: '#cfe8f0' } },
  { id: 'keeper_post', name: "Caretaker's Post", size: [2, 1], solid: true, height: 26, style: 'counter', keeper: true, colors: { top: '#d9b45a', front: '#5a7a3a', trim: '#3a281a' } },
  /* ---- the Coin Poster (shared/ponyPoster.js): hangs on a wall; open it and press the pony coins you have found onto it, one per pony variety ---- */
  { id: 'coin_poster', name: 'Coin Poster', size: [2, 1], solid: false, height: 52, style: 'poster', poster: true, colors: { frame: '#6d4c2f', paper: '#e8d9b0', ink: '#7a5a2a' } },
  { id: 'wool_bin', name: 'Wool Bin', size: [2, 1], solid: true, height: 20, style: 'bin', store: { item: 'wool', capacity: 500 }, colors: { wood: '#9a6a3c', band: '#5b3e24', fill: '#f2efe6' } }
]);
