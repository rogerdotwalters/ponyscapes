'use strict';
/* DATA - NPC: Scootaloo, a Cutie Mark Crusader: a young pegasus and a blank flank who rides a scooter. She plays by the Apple Stand with Apple Bloom and Sweetie Belle (layers/appleKingdom.js). */
Npcs.register({
  id: 'scootaloo', name: 'Scootaloo', role: 'Cutie Mark Crusader', pony: 'scootaloo',
  home: { x: 0, y: 0 }, spot: 'scootaloo', radius: 2.4,
  tastes: { loves: ['apple_cider', 'golden_apple'], likes: ['apple', 'carrot', 'feather'], dislikes: ['claw'] },
  talk: [
    { min: 1, lines: ['Cutie Mark Crusaders, scooter riders, yay!', 'Did you see that jump? Totally awesome, right?'] },
    { min: 3, lines: ['Rainbow Dash is the coolest. Ever. Just saying.', 'My wings are still small. They will grow. They will!'] },
    { min: 7, lines: ['You are pretty cool, {friend}. Like, really cool.'] },
    { min: 13, lines: ['You are my hero, {friend}. Well, second hero. Rainbow Dash is first. Sorry!'] }
  ]
});
