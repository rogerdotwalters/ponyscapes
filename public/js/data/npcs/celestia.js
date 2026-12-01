'use strict';
/* DATA - NPC: Princess Celestia. A pony villager: `pony` names her legendary kind (data/ponies/legends.js), so she is drawn as the white alicorn with the sun mark and
 * not as a person; she talks, can be given gifts and befriended like everyone else. No house: she keeps to the town square in the day and stays out all night, too. */
Npcs.register({
  id: 'celestia', name: 'Princess Celestia', role: 'Ruler of the Day', look: [1, 0, 0, 0, 0, 0], gear: {}, pony: 'celestia',
  home: { x: 19.5, y: 25.5 }, radius: 2.2,
  tastes: { loves: ['golden_apple', 'crystal_apple'], likes: ['apple', 'blueberry', 'raspberry'], dislikes: ['claw'] },
  talk: [
    { min: 1, lines: ['Good day, little one. The village looks lovely in the sun.', 'I raise the sun each morning. Somebody has to.'] },
    { min: 3, lines: ['You walk the Wilds with a kind heart. I have noticed.', 'Cake is a perfectly good reason to visit a princess.'] },
    { min: 7, lines: ['The rings of this realm are older than my crown, {friend}.', 'Be brave, but not careless. The Wilds forgive little.'] },
    { min: 13, lines: ['You remind me of a student I once had, {friend}. Bright, and always asking.', 'Whenever the day feels long, remember that it ends in a sunset.'] }
  ]
});
