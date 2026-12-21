'use strict';
/* DATA - quest: Applebuck Season. Applejack can't harvest the Apple Kingdom on her own: move three of your ponies into the town (the Town window's Ponies
 * tab: pick the Apple Kingdom as their home). An "event" step that counts the ponies living there (questSystem.js _checkEvents, event 'town'). */
QuestDefs.register({
  id: 'applebuck_season', giver: 'applejack', title: 'Applebuck Season',
  offer: 'Shucks, there\'s more apples on these trees than one pony can buck in a month of Sundays. Could ya spare some help? Send three of your ponies to live here in the Apple Kingdom: there\'s a cottage ready and room to camp.',
  progress: 'Three ponies living in the Apple Kingdom, sugarcube. Open the Town window, Ponies tab, and pick the Apple Kingdom as their home.',
  done: 'Well, I\'ll be! Now that\'s what Ah call a harvest crew. Here, have some of the good apples, {friend}.',
  steps: [
    { type: 'event', event: 'town', town: 'apple_kingdom', count: 3, what: 'ponies living there', text: 'Move 3 of your ponies into the Apple Kingdom (Town window, Ponies tab)' }
  ],
  reward: { coins: 40, items: [['golden_apple', 3], ['russet_apple', 2]], friendship: 10, xp: ['animal_friendship', 50] }
});
