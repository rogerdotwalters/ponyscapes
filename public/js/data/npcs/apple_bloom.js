'use strict';
/* DATA - NPC: Apple Bloom, Applejack's little sister, a blank flank looking for her talent. She minds the Apple Stand in the Apple Kingdom (layers/appleKingdom.js). */
Npcs.register({
  id: 'apple_bloom', name: 'Apple Bloom', role: 'Cutie Mark Crusader', pony: 'apple_bloom',
  home: { x: 0, y: 0 }, spot: 'apple_bloom', radius: 2,
  tastes: { loves: ['apple_cider', 'cake_slice'], likes: ['apple', 'green_apple', 'balloon'], dislikes: ['claw', 'fang'] },
  talk: [
    { min: 1, lines: ['Want some apples? Fresh from the orchard!', 'Ah still don\'t have mah cutie mark...', 'Cutie Mark Crusaders, apple sellers, yay!'] },
    { min: 3, lines: ['Ponies who work find their talent. Ah\'m gonna work real hard!', 'Have ya seen a blank flank find its mark? It sparkles!'] },
    { min: 7, lines: ['You\'re a real friend, {friend}!', 'Maybe mah talent is sellin\' apples? Nah...'] },
    { min: 13, lines: ['When Ah get mah cutie mark, you\'ll be the first to know, {friend}!'] }
  ]
});
