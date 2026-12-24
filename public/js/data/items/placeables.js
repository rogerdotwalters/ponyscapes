'use strict';
/* DATA - placeable buildings. One line per entry. The ITEM you carry to build something. What it builds is in the structure table. */
const Placeables = new Registry('placeables', { required: ['name', 'maxStack'] });
Placeables.registerAll([
  { id: 'campfire', name: 'Campfire', maxStack: 5 },
  { id: 'tent', name: 'Tent', maxStack: 3, price: [['silver_coin', 5]] },        // put it down anywhere: anyone may camp beside it at bedtime (sleepSystem.js)
  { id: 'wood_fence', name: 'Wood Fence', maxStack: 40 },
  { id: 'wood_gate', name: 'Wood Gate', maxStack: 10 },
  { id: 'wood_wall', name: 'Wood Wall', maxStack: 20 },
  { id: 'wood_window', name: 'Wood Window', maxStack: 10 },
  { id: 'wood_door', name: 'Wood Door', maxStack: 10 },
  { id: 'wood_floor', name: 'Wood Floor', maxStack: 40 },
  { id: 'crafting_table', name: 'Crafting Table', maxStack: 5 },
  { id: 'stable', name: 'Pony Shelter', maxStack: 3 },
  { id: 'barn', name: 'Barn', maxStack: 2 },
  { id: 'stockpile_silo', name: 'Apple Silo', maxStack: 2 },                 // apples only (appleHarvest.js)
  { id: 'sawmill', name: 'Sawmill', maxStack: 2 },                         // town workshops: an Artisan pony works their queue (workshopSystem.js)
  { id: 'bakery', name: 'Bakery', maxStack: 2 },
  { id: 'cider_mill', name: 'Cider Mill', maxStack: 2 },
  { id: 'workshop', name: 'Workshop', maxStack: 2 },
  { id: 'bank', name: 'Bank', maxStack: 2 },
  { id: 'greenhouse', name: 'Greenhouse', maxStack: 4 },                    // fields near it grow all year (townFarm.js)                               // a town's bank: savings and interest (townBank.js)
  { id: 'pony_cottage', name: 'Pony Cottage', maxStack: 2 },              // homes for town ponies (townSystem.js)
  { id: 'family_house', name: 'Family House', maxStack: 2 },
  { id: 'friendship_banner', name: 'Friendship Banner', maxStack: 3 },     // founds a town
  { id: 'clay_furnace', name: 'Clay Furnace', maxStack: 5 },
  { id: 'stockpile_wood', name: 'Wood Stockpile', maxStack: 3 },          // town storage (stockpiles.js)
  { id: 'stockpile_stone', name: 'Stone Stockpile', maxStack: 3 },
  { id: 'stockpile_clay', name: 'Clay Stockpile', maxStack: 3 },
  { id: 'stockpile_food', name: 'Granary', maxStack: 3 },
  { id: 'stockpile_bat', name: 'Fruit Bat Trough', maxStack: 3 },          // apples only: keep it full or the fruit bats swarm (fruitBatSystem.js)                 // food and seeds
  { id: 'stockpile_craft', name: 'Craft Stockpile', maxStack: 3 }         // wool, string, dyes, dresses, balloons (the Balloon Maker and the Dressmaker)
]);
