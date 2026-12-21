'use strict';
/* DATA - NPC: Sweetie Belle, a Cutie Mark Crusader: a young unicorn and a blank flank who loves to sing. She plays by the Apple Stand with Apple Bloom and Scootaloo (layers/appleKingdom.js). */
Npcs.register({
  id: 'sweetie_belle', name: 'Sweetie Belle', role: 'Cutie Mark Crusader', pony: 'sweetie_belle',
  home: { x: 0, y: 0 }, spot: 'sweetie_belle', radius: 2,
  tastes: { loves: ['cake_slice', 'balloon'], likes: ['apple', 'apple_pie', 'blueberry'], dislikes: ['claw', 'fang'] },
  talk: [
    { min: 1, lines: ['Cutie Mark Crusaders, singers, yay!', 'My big sister makes dresses. I make... a mess, mostly.'] },
    { min: 3, lines: ['Maybe my talent is cooking! Wait, why is there smoke?', 'Do you want to hear a song? It is a short one. Ish.'] },
    { min: 7, lines: ['You are the best, {friend}! Crusaders\' honour!'] },
    { min: 13, lines: ['When I get my cutie mark I am singing you a whole song about it, {friend}!'] }
  ]
});
