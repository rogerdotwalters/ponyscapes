'use strict';
/* SHARED - crafting recipes as data.
 *   station : crafting must happen NEAR this built station (null = by hand)
 *   tools   : items you must carry but that are NOT used up (a knife, a stone hammer, a brick form ...)
 * Progression: stone -> knife / stone hammer -> hunt -> hide -> rope -> CRAFTING TABLE -> everything else -> bricks -> CLAY FURNACE. */
const makeRecipe = (id, name, ingredients, outputs, extra = {}) =>
  Object.freeze(Object.assign({ id, name, station: null, tools: [], ingredients, outputs }, extra));
const ing = (item, count) => ({ item, count });

const BASE_RECIPES = ({
  /* ---- by hand ---- */
  make_planks:        makeRecipe('make_planks', 'Planks', [ing('log', 1)], [ing('plank', 2)]),
  make_knife_wood:    makeRecipe('make_knife_wood', 'Knife (wood handle)', [ing('stone', 1), ing('plank', 1)], [ing('knife', 1)]),
  make_knife_antler:  makeRecipe('make_knife_antler', 'Knife (antler handle)', [ing('stone', 1), ing('antler', 1)], [ing('knife', 1)]),
  make_stone_hammer:  makeRecipe('make_stone_hammer', 'Stone Hammer', [ing('stone', 2), ing('plank', 1)], [ing('stone_hammer', 1)]),
  make_rope_hide:     makeRecipe('make_rope_hide', 'Rope (from hide)', [ing('hide', 1)], [ing('rope', 2)], { tools: ['knife'] }),
  make_rope_wool:     makeRecipe('make_rope_wool', 'Rope (from wool)', [ing('wool', 3)], [ing('rope', 1)]),
  /* ---- at the Barn's Dairy Churn (station 'dairy'): what the animals give, made into kind food (no meat), and treats for the animals (animalBarns.js) ---- */
  make_cheese:        makeRecipe('make_cheese', 'Cheese', [ing('milk', 3)], [ing('cheese', 1)], { station: 'dairy' }),
  make_butter:        makeRecipe('make_butter', 'Butter', [ing('milk', 2)], [ing('butter', 1)], { station: 'dairy' }),
  make_yogurt:        makeRecipe('make_yogurt', 'Berry Yogurt', [ing('milk', 1), ing('blueberry', 2)], [ing('berry_yogurt', 1)], { station: 'dairy' }),
  make_milkshake:     makeRecipe('make_milkshake', 'Raspberry Milkshake', [ing('milk', 2), ing('raspberry', 2)], [ing('milkshake', 1)], { station: 'dairy' }),
  make_custard:       makeRecipe('make_custard', 'Custard Pudding (x2)', [ing('milk', 1), ing('egg', 2)], [ing('custard', 2)], { station: 'dairy' }),
  make_toastie:       makeRecipe('make_toastie', 'Cheese Toastie (x2)', [ing('bread', 1), ing('cheese', 1)], [ing('cheese_toastie', 2)], { station: 'dairy' }),
  make_omelette:      makeRecipe('make_omelette', 'Cheese Omelette', [ing('egg', 2), ing('cheese', 1)], [ing('cheese_omelette', 1)], { station: 'dairy' }),
  make_truffle_cheese: makeRecipe('make_truffle_cheese', 'Truffle Cheese', [ing('cheese', 1), ing('truffle', 1)], [ing('truffle_cheese', 1)], { station: 'dairy' }),
  make_cocoa_truffle: makeRecipe('make_cocoa_truffle', 'Chocolate Truffles (x3)', [ing('cocoa_pod', 2), ing('butter', 1)], [ing('cocoa_truffle', 3)], { station: 'dairy' }),
  make_dog_biscuit:   makeRecipe('make_dog_biscuit', 'Dog Biscuits (x3)', [ing('flour', 1), ing('butter', 1)], [ing('dog_biscuit', 3)], { station: 'dairy' }),
  make_veggie_mash:   makeRecipe('make_veggie_mash', 'Veggie Mash (x2)', [ing('carrot', 1), ing('apple', 1)], [ing('veggie_mash', 2)], { station: 'dairy' }),
  make_clover_cake:   makeRecipe('make_clover_cake', 'Clover Cake (x2)', [ing('hay', 2), ing('apple', 1)], [ing('clover_cake', 2)], { station: 'dairy' }),
  make_chicken_scratch: makeRecipe('make_chicken_scratch', 'Corn Scratch (x3)', [ing('corn', 1), ing('wheat', 1)], [ing('chicken_scratch', 3)], { station: 'dairy' }),
  make_flower_nectar: makeRecipe('make_flower_nectar', 'Flower Nectar (x2)', [ing('raspberry', 1), ing('jug_water', 1)], [ing('flower_nectar', 2), ing('jug', 1)], { station: 'dairy' }),
  make_critter_chow:  makeRecipe('make_critter_chow', 'Critter Chow (x2)', [ing('button_mushroom', 1), ing('blueberry', 1)], [ing('critter_chow', 2)], { station: 'dairy' }),
  make_pond_pellets:  makeRecipe('make_pond_pellets', 'Pond Pellets (x3)', [ing('raw_fish', 1), ing('flour', 1)], [ing('pond_pellets', 3)], { station: 'dairy' }),
  weave_linen:        makeRecipe('weave_linen', 'Linen (weave on a loom)', [ing('string', 3)], [ing('linen', 1)], { station: 'loom' }),
  make_wrapping_paper: makeRecipe('make_wrapping_paper', 'Wrapping Paper (x3)', [ing('string', 1), ing('dye_pink', 1)], [ing('wrapping_paper', 3)]),
  make_rope_string:   makeRecipe('make_rope_string', 'Rope (from string)', [ing('string', 3)], [ing('rope', 1)]),
  make_torch:         makeRecipe('make_torch', 'Torches (x2)', [ing('plank', 1), ing('string', 1)], [ing('torch', 2)]),
  make_campfire:      makeRecipe('make_campfire', 'Campfire', [ing('log', 3), ing('stone', 4)], [ing('campfire', 1)]),
  make_tent:          makeRecipe('make_tent', 'Tent', [ing('wool', 4), ing('plank', 2), ing('string', 2)], [ing('tent', 1)]),
  make_leash:         makeRecipe('make_leash', 'Old Rope Lasso', [ing('rope', 2)], [ing('leash', 1)]),
  make_brush:         makeRecipe('make_brush', 'Wooden Brush', [ing('plank', 1), ing('string', 2)], [ing('brush', 1)]),
  make_jug:           makeRecipe('make_jug', 'Wooden Jug', [ing('plank', 3)], [ing('jug', 1)]),
  make_crafting_table: makeRecipe('make_crafting_table', 'Crafting Table', [ing('plank', 6), ing('rope', 2)], [ing('crafting_table', 1)], { tools: ['stone_hammer', 'knife'] }),
  make_brick:         makeRecipe('make_brick', 'Bricks', [ing('clay', 2)], [ing('brick', 2)], { tools: ['brick_form'] }),

  /* ---- at the crafting table ---- */
  make_wood_fence:    makeRecipe('make_wood_fence', 'Wood Fence (x2)', [ing('plank', 2)], [ing('wood_fence', 2)], { station: 'crafting_table' }),
  make_wood_gate:     makeRecipe('make_wood_gate', 'Wood Gate', [ing('plank', 2), ing('rope', 1)], [ing('wood_gate', 1)], { station: 'crafting_table' }),
  make_shovel:        makeRecipe('make_shovel', 'Shovel', [ing('plank', 2), ing('stone', 2), ing('rope', 1)], [ing('shovel', 1)], { station: 'crafting_table', tools: ['knife'] }),
  make_wood_wall:     makeRecipe('make_wood_wall', 'Wood Wall', [ing('plank', 2)], [ing('wood_wall', 1)], { station: 'crafting_table' }),
  make_wood_floor:    makeRecipe('make_wood_floor', 'Wood Floor', [ing('plank', 2)], [ing('wood_floor', 2)], { station: 'crafting_table' }),
  make_wood_window:   makeRecipe('make_wood_window', 'Wood Window', [ing('plank', 3)], [ing('wood_window', 1)], { station: 'crafting_table' }),
  make_wood_door:     makeRecipe('make_wood_door', 'Wood Door', [ing('plank', 4), ing('rope', 1)], [ing('wood_door', 1)], { station: 'crafting_table' }),
  make_bow:           makeRecipe('make_bow', 'Bow', [ing('plank', 3), ing('rope', 2)], [ing('bow', 1)], { station: 'crafting_table', tools: ['knife'] }),
  make_arrows:        makeRecipe('make_arrows', 'Arrows (x4)', [ing('plank', 1), ing('stone', 1)], [ing('arrow', 4)], { station: 'crafting_table', tools: ['knife'] }),
  make_spear:         makeRecipe('make_spear', 'Spear', [ing('plank', 2), ing('stone', 1), ing('rope', 1)], [ing('spear', 1)], { station: 'crafting_table', tools: ['knife'] }),
  make_fishing_rod:   makeRecipe('make_fishing_rod', 'Fishing Rod', [ing('plank', 2), ing('rope', 2)], [ing('fishing_rod', 1)], { station: 'crafting_table', tools: ['knife'] }),
  make_brick_form:    makeRecipe('make_brick_form', 'Brick Form', [ing('plank', 4), ing('rope', 1)], [ing('brick_form', 1)], { station: 'crafting_table', tools: ['knife'] }),
  make_stable:        makeRecipe('make_stable', 'Pony Shelter', [ing('plank', 12), ing('rope', 3), ing('string', 4)], [ing('stable', 1)], { station: 'crafting_table', tools: ['stone_hammer', 'knife'] }),
  make_barn:          makeRecipe('make_barn', 'Barn', [ing('plank', 24), ing('rope', 6), ing('string', 6), ing('stone', 8)], [ing('barn', 1)], { station: 'crafting_table', tools: ['stone_hammer', 'knife'] }),
  make_pony_cottage:  makeRecipe('make_pony_cottage', 'Pony Cottage', [ing('plank', 40), ing('stone', 10)], [ing('pony_cottage', 1)], { station: 'crafting_table', tools: ['stone_hammer'] }),
  make_family_house:  makeRecipe('make_family_house', 'Family House', [ing('plank', 80), ing('stone', 30), ing('brick', 10)], [ing('family_house', 1)], { station: 'crafting_table', tools: ['stone_hammer'] }),
  make_sawmill:       makeRecipe('make_sawmill', 'Sawmill', [ing('plank', 30), ing('stone', 10), ing('rope', 4)], [ing('sawmill', 1)], { station: 'crafting_table', tools: ['stone_hammer'] }),
  make_greenhouse:    makeRecipe('make_greenhouse', 'Greenhouse', [ing('plank', 18), ing('stone', 10), ing('string', 6)], [ing('greenhouse', 1)], { station: 'crafting_table', tools: ['stone_hammer'] }),
  make_bank:          makeRecipe('make_bank', 'Bank', [ing('plank', 20), ing('stone', 36), ing('brick', 16)], [ing('bank', 1)], { station: 'crafting_table', tools: ['stone_hammer'] }),
  make_bakery:        makeRecipe('make_bakery', 'Bakery', [ing('plank', 26), ing('stone', 14), ing('brick', 8)], [ing('bakery', 1)], { station: 'crafting_table', tools: ['stone_hammer'] }),
  make_cider_mill:    makeRecipe('make_cider_mill', 'Cider Mill', [ing('plank', 32), ing('stone', 8), ing('rope', 4)], [ing('cider_mill', 1)], { station: 'crafting_table', tools: ['stone_hammer'] }),
  make_workshop:      makeRecipe('make_workshop', 'Workshop', [ing('plank', 34), ing('stone', 8), ing('rope', 4)], [ing('workshop', 1)], { station: 'crafting_table', tools: ['stone_hammer'] }),
  make_friendship_banner: makeRecipe('make_friendship_banner', 'Friendship Banner', [ing('plank', 12), ing('string', 4), ing('apple', 5)], [ing('friendship_banner', 1)], { station: 'crafting_table' }),
  make_clay_furnace:  makeRecipe('make_clay_furnace', 'Clay Furnace', [ing('brick', 8)], [ing('clay_furnace', 1)], { station: 'crafting_table' }),
  make_stockpile_wood:  makeRecipe('make_stockpile_wood', 'Wood Stockpile', [ing('plank', 10), ing('rope', 2)], [ing('stockpile_wood', 1)], { station: 'crafting_table', tools: ['stone_hammer'] }),
  make_stockpile_stone: makeRecipe('make_stockpile_stone', 'Stone Stockpile', [ing('plank', 8), ing('stone', 6), ing('rope', 1)], [ing('stockpile_stone', 1)], { station: 'crafting_table', tools: ['stone_hammer'] }),
  make_stockpile_silo:  makeRecipe('make_stockpile_silo', 'Apple Silo', [ing('plank', 20), ing('stone', 16), ing('rope', 2)], [ing('stockpile_silo', 1)], { station: 'crafting_table', tools: ['stone_hammer'] }),
  make_stockpile_bat:   makeRecipe('make_stockpile_bat', 'Fruit Bat Trough', [ing('plank', 8), ing('rope', 1)], [ing('stockpile_bat', 1)], { station: 'crafting_table' }),
  make_stockpile_food:  makeRecipe('make_stockpile_food', 'Granary', [ing('plank', 10), ing('rope', 2)], [ing('stockpile_food', 1)], { station: 'crafting_table', tools: ['stone_hammer'] }),
  make_stockpile_craft: makeRecipe('make_stockpile_craft', 'Craft Stockpile', [ing('plank', 8), ing('wool', 2), ing('rope', 1)], [ing('stockpile_craft', 1)], { station: 'crafting_table', tools: ['stone_hammer'] }),
  make_stockpile_clay:  makeRecipe('make_stockpile_clay', 'Clay Stockpile', [ing('plank', 8), ing('clay', 4), ing('rope', 1)], [ing('stockpile_clay', 1)], { station: 'crafting_table', tools: ['stone_hammer'] }),

  /* ---- weapons: at the crafting table ---- */
  make_wooden_sword:  makeRecipe('make_wooden_sword', 'Wooden Sword', [ing('plank', 3), ing('string', 1)], [ing('wooden_sword', 1)], { station: 'crafting_table', tools: ['knife'] }),
  make_stone_sword:   makeRecipe('make_stone_sword', 'Stone Sword', [ing('stone', 2), ing('plank', 2), ing('rope', 1)], [ing('stone_sword', 1)], { station: 'crafting_table', tools: ['knife'] }),

  /* ---- at the clay furnace or a campfire (a plank is the fuel) ---- */
});

/** Construction is switched off (CONFIG.sim.construction): no walls, floors, doors, windows or fences to craft. Stations still are. */
const CONSTRUCTION_RECIPES = ['make_wood_fence', 'make_wood_gate', 'make_wood_wall', 'make_wood_floor', 'make_wood_window', 'make_wood_door'];
if (!CONFIG.sim.construction) for (const id of CONSTRUCTION_RECIPES) delete BASE_RECIPES[id];

/** Cooking recipes are GENERATED from the food table: a raw food that names what it cooks into (and a recipe id) gets one. */
/** Wardrobe recipes are GENERATED from the wardrobe table: an item with a `craft` list gets "make_<id>" at the crafting table. */
/** ...and so is every other item with a `craft` list (your own items from the content editor included): "make_<id>" at the crafting table. */
const WARDROBE_RECIPES = Object.fromEntries(Object.values(ItemDefs).filter(w => Array.isArray(w.craft) && w.craft.length && !BASE_RECIPES['make_' + w.id]).map(w =>
  ['make_' + w.id, makeRecipe('make_' + w.id, w.name, w.craft.filter(([item]) => ItemDefs[item]).map(([item, n]) => ing(item, n)), [ing(w.id, 1)], { station: 'crafting_table', tools: w.equip || w.bag ? ['knife'] : [] })]));
const COOK_STATIONS = ['clay_furnace', 'campfire'];
const COOK_RECIPES = Object.fromEntries(Foods.where(f => f.cooksInto && f.recipe).map(f =>
  [f.recipe.id, makeRecipe(f.recipe.id, f.recipe.name, [ing(f.id, 1), ing('plank', 1)], [ing(f.cooksInto, 1)], { station: COOK_STATIONS })]));
const RecipeDefs = Object.freeze(Object.assign({}, BASE_RECIPES, COOK_RECIPES, WARDROBE_RECIPES));

/** Display names of the stations. */
const StationNames = Object.freeze({ crafting_table: 'Crafting Table', clay_furnace: 'Clay Furnace', campfire: 'Campfire', stable: 'Pony Shelter', barn: 'Barn' });
/** A recipe's station can be one id or a list of alternatives. */
const stationList = recipe => (Array.isArray(recipe.station) ? recipe.station : recipe.station ? [recipe.station] : []);
