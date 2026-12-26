'use strict';
/* DATA - materials. One line per entry. Plain stackable ingredients: add a material = add a line. */
const Materials = new Registry('materials', { required: ['name', 'maxStack'] });
Materials.registerAll([
  { id: 'log', name: 'Log', maxStack: 20, resource: 'wood' },
  { id: 'plank', name: 'Plank', maxStack: 40, resource: 'wood' },
  { id: 'stone', name: 'Stone', maxStack: 20, resource: 'stone' },
  { id: 'pony_crystal', name: 'Pony Crystal', maxStack: 99, rarity: 'epic', color: '#f59ad8' },                              // quests give them; each one mends a room of the castle (castleWork.js)
  { id: 'hide', name: 'Hide', maxStack: 20 },
  { id: 'wool', name: 'Wool', maxStack: 20 },
  { id: 'bone', name: 'Bone', maxStack: 20 },                                                                                                   // dogs love them (hunted animals drop them)
  { id: 'antler', name: 'Antler', maxStack: 10, rarity: 'uncommon', spawns: [{ biome: 'forest', rate: 1.5 }, { biome: 'jungle', rate: 1 }] },   // shed antlers lie about in the woods
  { id: 'gold_coin', name: 'Gold Coin', maxStack: 999, rarity: 'rare', spawns: [{ biome: 'beach', rate: 0.6 }] },                              // the odd coin washed up long ago
  { id: 'copper_coin', name: 'Copper Coin', maxStack: 999 },                                                                                      // the coin system (shared/coins.js): these live in the purse, and lie on the ground as piles
  { id: 'silver_coin', name: 'Silver Coin', maxStack: 999, rarity: 'uncommon' },
  { id: 'platinum_coin', name: 'Platinum Coin', maxStack: 999, rarity: 'rare' },
  { id: 'titanium_coin', name: 'Titanium Coin', maxStack: 999, rarity: 'rare' },
  { id: 'ruby_coin', name: 'Ruby Coin', maxStack: 999, rarity: 'epic' },
  { id: 'sapphire_coin', name: 'Sapphire Coin', maxStack: 999, rarity: 'epic' },
  { id: 'emerald_coin', name: 'Emerald Coin', maxStack: 999, rarity: 'epic' },
  { id: 'amethyst_coin', name: 'Amethyst Coin', maxStack: 999, rarity: 'legendary' },
  { id: 'diamond_coin', name: 'Diamond Coin', maxStack: 999, rarity: 'legendary' },
  { id: 'coffee_beans', name: 'Coffee Beans', maxStack: 40, color: '#6b3e22', spawns: [{ biome: 'jungle', rate: 3 }] },                         // jungle pickings
  { id: 'bamboo', name: 'Bamboo', maxStack: 20, color: '#9cc25a', spawns: [{ biome: 'jungle', rate: 5 }] },
  { id: 'hay', name: 'Hay', maxStack: 50, color: '#d9b45a' },                                                                                // cut grass, dried (grass.js)
  { id: 'rope', name: 'Rope', maxStack: 30 },
  { id: 'goo', name: 'Slime Goo', maxStack: 30, color: '#7fd37a', sell: 12 },                                                                          // what slimes leave behind (the Slime Warren)
  { id: 'clay', name: 'Clay', maxStack: 20, resource: 'clay' },
  { id: 'brick', name: 'Brick', maxStack: 40, resource: 'stone' },
  { id: 'flour', name: 'Flour', maxStack: 40, resource: 'produce', color: '#f3ead2' },                    // wheat milled at a Bakery (workshopSystem.js); kept in the Granary
  { id: 'arrow', name: 'Arrow', maxStack: 30 },
  { id: 'string', name: 'String', maxStack: 40 },
  { id: 'ribbon_blue', name: 'Blue Ribbon', maxStack: 99, color: '#3a7bd5' },                                                         // a prize at a town event (townEvents.js): a keepsake
  { id: 'balloon', name: 'Balloon', maxStack: 30, color: '#ff6fa8' },
  /* ---- animal treats (made at the Barn's Dairy Churn): hold one by a pen and press the key, and that pen's animals are happy for a while: with a caretaker, babies and wool, milk and eggs come twice as fast (animalBarns.js Barns.TREATS) ---- */
  { id: 'dog_biscuit', name: 'Dog Biscuit', maxStack: 20, color: '#c98a3e', treat: true },
  { id: 'veggie_mash', name: 'Veggie Mash', maxStack: 20, color: '#e8873a', treat: true },
  { id: 'clover_cake', name: 'Clover Cake', maxStack: 20, color: '#8ac24a', treat: true },
  { id: 'chicken_scratch', name: 'Corn Scratch', maxStack: 20, color: '#f2c94c', treat: true },
  { id: 'flower_nectar', name: 'Flower Nectar', maxStack: 20, color: '#ff8fc8', treat: true },
  { id: 'critter_chow', name: 'Critter Chow', maxStack: 20, color: '#a8763f', treat: true },
  { id: 'pond_pellets', name: 'Pond Pellets', maxStack: 20, color: '#5a9ab0', treat: true },
  { id: 'shed_skin', name: 'Shed Skin', maxStack: 20, color: '#e6dcc0', price: [['silver_coin', 3]] },                                    // lizards and snakes leave their old skin behind (the caretaker's bin)
  { id: 'wrapping_paper', name: 'Wrapping Paper', maxStack: 20, color: '#ff8fc8', price: [['silver_coin', 2]] },          // wrap a present at home (giftSystem.js): sold at the General Store
  { id: 'party_card', name: 'Party Invitation', maxStack: 20, color: '#ff8fc8' },                       // made at home from Wrapping Paper: give it to a town pony to invite it to your party (homeModules.js)
  { id: 'wrapped_gift', name: 'Wrapped Gift', maxStack: 10, color: '#e5483a' },                       // a present: give it to one of your ponies, best on its birthday (giftSystem.js)                 // made by a Balloon Maker pony from string and dye (workSystem.js); a party puts them up
  { id: 'linen', name: 'Linen', maxStack: 20, color: '#efe8d6' },                // woven from string on a loom (in your home)
  /* ---- dyes: squeezed out of anything at a dye press (in your home); each thing gives the dye of its colour (js/shared/homeCrafts.js) ---- */
  { id: 'dye_red', name: 'Red Dye', maxStack: 20, dye: true, color: '#c62828', price: [['silver_coin', 30]] },
  { id: 'dye_orange', name: 'Orange Dye', maxStack: 20, dye: true, color: '#ef7d1a', price: [['silver_coin', 30]] },
  { id: 'dye_yellow', name: 'Yellow Dye', maxStack: 20, dye: true, color: '#f2c230', price: [['silver_coin', 30]] },
  { id: 'dye_green', name: 'Green Dye', maxStack: 20, dye: true, color: '#3f9a3c', price: [['silver_coin', 30]] },
  { id: 'dye_blue', name: 'Blue Dye', maxStack: 20, dye: true, color: '#2f6fd1', price: [['silver_coin', 30]] },
  { id: 'dye_purple', name: 'Purple Dye', maxStack: 20, dye: true, color: '#7b45c4', price: [['silver_coin', 30]] },
  { id: 'dye_pink', name: 'Pink Dye', maxStack: 20, dye: true, color: '#ec6fa8', price: [['silver_coin', 30]] },
  { id: 'dye_brown', name: 'Brown Dye', maxStack: 20, dye: true, color: '#7a5233', price: [['silver_coin', 30]] },
  { id: 'dye_white', name: 'White Dye', maxStack: 20, dye: true, color: '#f2efe6', price: [['silver_coin', 30]] },
  { id: 'dye_black', name: 'Black Dye', maxStack: 20, dye: true, color: '#2a2a33', price: [['silver_coin', 30]] },
  { id: 'dragon_scale', name: 'Dragon Scale', maxStack: 20, rarity: 'epic' },
  { id: 'claw', name: 'Claw', maxStack: 20 },
  { id: 'fang', name: 'Fang', maxStack: 20 },
  { id: 'feather', name: 'Feather', maxStack: 30 },
  { id: 'chitin', name: 'Chitin Plate', maxStack: 20 }
]);
