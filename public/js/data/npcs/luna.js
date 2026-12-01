'use strict';
/* DATA - NPC: Princess Luna. A pony villager (see celestia.js): the deep blue alicorn with the moon mark and a mane of stars. No house: she is out in the square after dark as much as by day. */
Npcs.register({
  id: 'luna', name: 'Princess Luna', role: 'Keeper of the Night', look: [1, 0, 0, 0, 0, 0], gear: {}, pony: 'luna',
  home: { x: 24.5, y: 28.5 }, radius: 2.5,
  tastes: { loves: ['crystal_apple', 'golden_apple'], likes: ['blueberry', 'apple', 'lingonberry'], dislikes: ['rope'] },
  talk: [
    { min: 1, lines: ['Greetings, traveller. Hast thou seen the stars tonight?', 'I raise the moon each evening. It is a quiet craft.'] },
    { min: 3, lines: ['Do not fear the dark in the Wilds. Fear only what hides in it.', 'Carry a torch, and the night will lend thee its calm.'] },
    { min: 7, lines: ['Dreams are a gentle country, {friend}. I keep its gates.', 'My sister thinks I stay up too late. She is right, but I shall not say so.'] },
    { min: 13, lines: ['Thou art a true friend, {friend}. The night is brighter for thee.', 'Come, sit with me a while. The stars have waited all day to meet thee.'] }
  ]
});
