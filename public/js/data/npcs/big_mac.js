'use strict';
/* DATA - NPC: Big McIntosh, Applejack's big brother. He hauls and bucks by the Big Red Barn in the Apple Kingdom (layers/appleKingdom.js) and has few words. */
Npcs.register({
  id: 'big_mac', name: 'Big McIntosh', role: 'Apple Farmer', pony: 'big_mac',
  home: { x: 0, y: 0 }, spot: 'big_mac', radius: 3,
  tastes: { loves: ['green_apple', 'apple_pie'], likes: ['apple', 'carrot', 'bread'], dislikes: ['claw', 'fang'] },
  talk: [
    { min: 1, lines: ['Eeyup.', 'Nope.', 'Mm-hmm.'] },
    { min: 3, lines: ['Barn needs fixin\'. Eeyup.', 'Silo\'s fillin\' up nice for the festival.'] },
    { min: 7, lines: ['You work hard, {friend}. Eeyup.', 'Granny\'s pie\'s the best in the land.'] },
    { min: 13, lines: ['You\'re family, {friend}. Eeyup.'] }
  ]
});
