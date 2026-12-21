'use strict';
/* DATA - NPC: baker */
Npcs.register({
  id: 'baker', name: 'Bramble', role: 'Baker', pony: 'v_baker',
  home: { x: 26.5, y: 19.5 }, radius: 3, works: 'village_bakery',
  tastes: { loves: ['egg'], likes: ['apple', 'raspberry', 'blueberry', 'carrot', 'hay'], dislikes: ['raw_fish'] },
  talk: [
    { min: 1, lines: ['Fresh bread, if you have coin. Otherwise, good morning!', 'Mind the flour on the floor, traveller.', 'The Bakery opens at six. Muffins go first, so be quick!'] },
    { min: 3, lines: ['Ah, {friend}, I saved you the heel of the loaf.', 'Nothing beats a warm oven on a cold morning.'] },
    { min: 7, lines: ['You know, I never tell anyone my secret: it is the eggs.', 'Come by at dawn and I will teach you to knead.'] },
    { min: 13, lines: ['You are the best friend this old kitchen ever had.', 'Take whatever you like from the cooling rack, I mean it.'] }
  ]
});
