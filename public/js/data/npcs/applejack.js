'use strict';
/* DATA - NPC: Applejack. The farm boss of the Apple Kingdom (layers/appleKingdom.js): drawn as her legendary kind (data/ponies/legends.js), she works the
 * road outside the Apple Farmhouse all day and gives the Apple Kingdom's quests (data/quests/applebuck_season.js, barn_raising.js). Her `spot` puts her
 * wherever the town landed on this world; `home` is only a stand-in. */
Npcs.register({
  id: 'applejack', name: 'Applejack', role: 'Apple Farmer', pony: 'applejack',
  home: { x: 0, y: 0 }, spot: 'applejack', radius: 3,
  tastes: { loves: ['golden_apple', 'russet_apple'], likes: ['apple', 'green_apple', 'carrot'], dislikes: ['claw', 'fang'] },
  talk: [
    { min: 1, lines: ['Howdy, sugarcube! Welcome to the Apple Kingdom.', 'These trees won\'t buck themselves, ya know.', 'Watch out for them fruit bats after dark. Varmints!'] },
    { min: 3, lines: ['The old barn\'s seen better days. Nothin\' a few strong hooves can\'t fix.', 'Granny says an apple a day keeps the Wilds at bay.'] },
    { min: 7, lines: ['You\'re a hard worker, {friend}. Ah respect that.', 'Every apple in that Granary\'s one the bats didn\'t get.'] },
    { min: 13, lines: ['You\'re family now, {friend}. Apple family.', 'Ah never go back on a promise, and Ah promise you\'ll always have a home here.'] }
  ]
});
