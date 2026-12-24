'use strict';
/* DATA - NPC: Spike, the baby dragon. He does not live anywhere you can walk to: now and then he comes to find you, wherever you are out in the world,
 * with a little adventure he needs help with (shared/spikeVisits.js; his story is in data/adventures.js). Drawn as a dragon, not a pony (render/dragonSprite.js). */
Npcs.register({
  id: 'spike', name: 'Spike', role: 'Baby Dragon', pony: 'spike', dragon: true,
  home: { x: 30.5, y: 30.5 }, radius: 1.6,
  tastes: { loves: ['crystal_apple', 'golden_apple'], likes: ['cupcake', 'apple_pie', 'cake_slice'], dislikes: ['hay'] },
  talk: [
    { min: 1, lines: ['Hi! I\u2019m Spike! I\u2019m a dragon. A small one. For now!', 'Do you have any gems? Just asking. No reason.'] },
    { min: 3, lines: ['You are really good at helping. Like, REALLY good.', 'I came all this way to find you. Dragons are fast walkers.'] },
    { min: 7, lines: ['You\u2019re my friend, {friend}! A dragon never forgets a friend.'] },
    { min: 13, lines: ['Best friends! Want a gem? ...I ate it. Sorry. Next one is yours!'] }
  ]
});
