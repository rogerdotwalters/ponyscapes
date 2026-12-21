'use strict';
/* DATA - NPC: Starlight Glimmer, a unicorn who teaches friendship. She runs Meadowbrook's Friendship School on the green: ponies of Meadowbrook find their cutie marks sooner (ponyFlavour.js). */
Npcs.register({
  id: 'starlight_glimmer', name: 'Starlight Glimmer', role: 'Friendship Teacher', pony: 'starlight_glimmer',
  home: { x: 30.5, y: 17.5 }, radius: 2.4,
  tastes: { loves: ['crystal_apple', 'cake_slice'], likes: ['apple', 'blueberry', 'bread'], dislikes: ['claw', 'fang'] },
  talk: [
    { min: 1, lines: ['Welcome to the Friendship School! Well, the Friendship Green. We are working on the school part.', 'Ponies who work side by side learn a lot about each other.', 'A blank flank is just a talent that has not found its pony yet.'] },
    { min: 3, lines: ['Meadowbrook ponies find their cutie marks a little sooner. I like to think that is my doing.', 'I once tried to make every pony the same. Trust me: it was a terrible idea.'] },
    { min: 7, lines: ['You are a natural at this friendship thing, {friend}.', 'Want a lesson? Rule one: listen more than you talk.'] },
    { min: 13, lines: ['Thank you for being my friend, {friend}. That is the best lesson there is.'] }
  ]
});
