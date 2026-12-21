'use strict';
/* DATA - NPC: Derpy, Meadowbrook's mail pony: a pegasus who loves muffins (Bramble's Bakery sells them) and tries very hard. */
Npcs.register({
  id: 'derpy', name: 'Derpy', role: 'Mail Pony', pony: 'derpy',
  home: { x: 16.5, y: 8.5 }, radius: 3,
  tastes: { loves: ['blueberry_muffin', 'bread'], likes: ['cake_slice', 'apple', 'feather'], dislikes: ['claw'] },
  talk: [
    { min: 1, lines: ['Mail for you! Oh wait, no. That one is for the bakery.', 'I just don\'t know what went wrong!'] },
    { min: 3, lines: ['Do you have any muffins? The Bakery has the best blueberry ones!', 'I fly the mail between the towns. Mostly the right towns.'] },
    { min: 7, lines: ['You always say hi, {friend}. That makes my whole day!'] },
    { min: 13, lines: ['Here, {friend}: a letter. It just says you are a great friend. I wrote it myself!'] }
  ]
});
