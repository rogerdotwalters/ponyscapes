'use strict';
/* DATA - special items. One line per entry. Quest items and oddities that do not fit another table. Written out in full. */
const SpecialItems = new Registry('special items', { required: ['name', 'maxStack'] });
SpecialItems.registerAll([
  { id: 'hedge_bush', name: 'Hedge Bush', maxStack: 20, kind: 'hedge', hedge: true, color: '#3f7d3a' },       // cut from a berry bush with a hedge cutter; planted with the interact key (hedges.js)
  { id: 'jug', name: 'Wooden Jug', maxStack: 5, kind: 'jug', price: [['gold_coin', 2]] },
  { id: 'message_bottle', name: 'Message in a Bottle', maxStack: 5, kind: 'treasure', use: { opensAny: [['treasure_map', 3], ['dungeon_scroll', 2]] } },
  { id: 'treasure_map', name: 'Treasure Map', maxStack: 5, kind: 'treasure', use: { reveals: true } },
  { id: 'brick_form', name: 'Brick Form', maxStack: 1, kind: 'tool-item' },
  { id: 'torch', name: 'Torch', maxStack: 10, kind: 'light', price: [['gold_coin', 1]] },
  { id: 'captured_rabbit', name: 'Rabbit (carried)', maxStack: 4, kind: 'creature', creature: 'rabbit' },
  { id: 'captured_cat', name: 'Cat (carried)', maxStack: 4, kind: 'creature', creature: 'cat' },
  { id: 'captured_chicken', name: 'Chicken (carried)', maxStack: 4, kind: 'creature', creature: 'chicken' },
  { id: 'captured_duck', name: 'Duck (carried)', maxStack: 4, kind: 'creature', creature: 'duck' },
  { id: 'captured_lemur', name: 'Lemur (carried)', maxStack: 4, kind: 'creature', creature: 'lemur' },
  { id: 'captured_toucan', name: 'Toucan (carried)', maxStack: 4, kind: 'creature', creature: 'toucan' },
  { id: 'jar_butterfly', name: 'Butterfly (in a jar)', maxStack: 6, kind: 'creature', creature: 'butterfly', jar: true },        // caught with the Bug Net: let it go into a terrarium (animalBarns.js), or set it free
  { id: 'jar_lizard', name: 'Lizard (in a jar)', maxStack: 6, kind: 'creature', creature: 'lizard', jar: true },
  { id: 'jar_garden_snake', name: 'Garden Snake (in a jar)', maxStack: 6, kind: 'creature', creature: 'garden_snake', jar: true },
  { id: 'jar_gecko', name: 'Gecko (in a jar)', maxStack: 6, kind: 'creature', creature: 'gecko', jar: true },
  { id: 'jar_chameleon', name: 'Chameleon (in a jar)', maxStack: 6, kind: 'creature', creature: 'chameleon', jar: true },
  { id: 'jar_anole', name: 'Anole (in a jar)', maxStack: 6, kind: 'creature', creature: 'anole', jar: true },               // the closed-terrarium reptiles: let them go on a Terrarium Rack
  { id: 'jar_skink', name: 'Blue-tailed Skink (in a jar)', maxStack: 6, kind: 'creature', creature: 'skink', jar: true },
  { id: 'jar_crested_gecko', name: 'Crested Gecko (in a jar)', maxStack: 6, kind: 'creature', creature: 'crested_gecko', jar: true },
  { id: 'jar_corn_snake', name: 'Corn Snake (in a jar)', maxStack: 6, kind: 'creature', creature: 'corn_snake', jar: true },
  { id: 'jar_frog', name: 'Frog (in a bucket)', maxStack: 6, kind: 'creature', creature: 'frog', jar: true },                    // tank dwellers go in a bucket of water: let them go into a tank
  { id: 'jar_newt', name: 'Newt (in a bucket)', maxStack: 6, kind: 'creature', creature: 'newt', jar: true },
  { id: 'jar_turtle', name: 'Turtle (in a bucket)', maxStack: 6, kind: 'creature', creature: 'turtle', jar: true },
  { id: 'jar_axolotl', name: 'Axolotl (in a bucket)', maxStack: 6, kind: 'creature', creature: 'axolotl', jar: true },
  { id: 'jar_gator', name: 'Baby Gator (in a bucket)', maxStack: 6, kind: 'creature', creature: 'gator', jar: true },
  { id: 'bear_cub', name: 'Bear Cub (carried)', maxStack: 3, rarity: 'rare', kind: 'creature', creature: 'bear_cub' },                    // a lost cub: take it home to its mother in the cave
  { id: 'dungeon_scroll', name: 'Cave Scroll', maxStack: 5, kind: 'treasure', use: { revealsCave: true } }
]);
