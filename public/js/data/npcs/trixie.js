'use strict';
/* DATA - NPC: Trixie, the Great and Powerful showmare. She travels with the Travelling Merchant's wagon (merchantSystem.js): the week it is in a town, she stands beside it; otherwise she performs on Meadowbrook's square. */
Npcs.register({
  id: 'trixie', name: 'Trixie', role: 'Travelling Showmare', pony: 'trixie',
  home: { x: 36.5, y: 24.5 }, radius: 2,
  tastes: { loves: ['golden_apple', 'crystal_apple'], likes: ['cake_slice', 'apple_pie', 'balloon'], dislikes: ['hay', 'fang'] },
  talk: [
    { min: 1, lines: ['Behold! The Great and Powerful Trixie!', 'The wagon? Of course Trixie travels with it. Where else would greatness go?'] },
    { min: 3, lines: ['Trixie\'s wagon visits a different town each week. Rare lassos! Ball gowns! Amazement!', 'Trixie does not do encores. Usually.'] },
    { min: 7, lines: ['You are almost as great as Trixie, {friend}. Almost.'] },
    { min: 13, lines: ['The Great and Powerful Trixie is glad to call you a friend, {friend}. Do not tell anypony.'] }
  ]
});
