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
  { id: 'bear_cub', name: 'Bear Cub (carried)', maxStack: 3, rarity: 'rare', kind: 'creature', creature: 'bear_cub' },                    // a lost cub: take it home to its mother in the cave
  { id: 'dungeon_scroll', name: 'Cave Scroll', maxStack: 5, kind: 'treasure', use: { revealsCave: true } }
]);
