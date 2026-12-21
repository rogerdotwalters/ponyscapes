'use strict';
/* DATA - NPC: Zecora, the zebra potion maker. She lives at the edge of the wilds south-west of Meadowbrook and speaks in rhyme. Drawn with zebra stripes (mlpPony.js). */
Npcs.register({
  id: 'zecora', name: 'Zecora', role: 'Potion Maker', pony: 'zecora',
  home: { x: -9.5, y: 44.5 }, radius: 2.6,
  tastes: { loves: ['button_mushroom', 'crystal_apple'], likes: ['blueberry', 'carrot', 'hay'], dislikes: ['cake_slice'] },
  talk: [
    { min: 1, lines: ['Welcome, friend, to the edge of the wild; my brews are strong, but my manner is mild.', 'A mushroom here, a berry there: a potion made with care.'] },
    { min: 3, lines: ['The wilds are deep and the night is long; keep your friends close and your lantern strong.', 'Do not fear the zebra\'s stripes; I am kinder than the tales and types.'] },
    { min: 7, lines: ['You come back often, {friend}, it is true; my door is always open to you.'] },
    { min: 13, lines: ['A friend like you, {friend}, is rare and dear; the forest is brighter when you are near.'] }
  ]
});
