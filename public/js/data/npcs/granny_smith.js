'use strict';
/* DATA - NPC: Granny Smith, who founded the Apple Kingdom. She sits outside the Apple Farmhouse (layers/appleKingdom.js) and remembers every Harvest Festival there ever was. */
Npcs.register({
  id: 'granny_smith', name: 'Granny Smith', role: 'Apple Elder', pony: 'granny_smith',
  home: { x: 0, y: 0 }, spot: 'granny_smith', radius: 2,
  tastes: { loves: ['apple_pie', 'golden_apple'], likes: ['apple', 'apple_cider', 'bread'], dislikes: ['claw', 'fang'] },
  talk: [
    { min: 1, lines: ['Eh? Speak up, young\'un!', 'Back in my day the apples were THIS big!', 'Fill that silo before the end of autumn and we\'ll have ourselves a Harvest Festival!'] },
    { min: 3, lines: ['The Cider Mill\'s pressin\' again. Smells like autumn.', 'A pie a day, that\'s my secret.'] },
    { min: 7, lines: ['You remind me of me when I was a filly, {friend}.', 'The Apple Stand sells my pies. Tell \'em Granny sent ya.'] },
    { min: 13, lines: ['You\'ve got Apple family spirit, {friend}. Don\'t you ever lose it.'] }
  ]
});
