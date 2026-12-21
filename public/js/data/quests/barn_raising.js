'use strict';
/* DATA - quest: Raise the Barn. The Big Red Barn starts as a repair project (townSystem.js _ensureAppleKingdom); give a pony the Builder job in the
 * Apple Kingdom, bring the planks and rope it still lacks, and the step ends when it stands (questSystem.js _checkEvents, event 'built'). */
QuestDefs.register({
  id: 'barn_raising', giver: 'applejack', requires: ['applebuck_season'], title: 'Raise the Barn',
  offer: 'That old barn\'s more holes than walls. Granny says we need it standin\' before the fruit bats move in for good. Give one of your ponies the Builder job here and bring what it still needs. The Town window\'s Build tab says what\'s missin\'.',
  progress: 'The Big Red Barn needs fixin\'. A builder pony here, and the planks and rope from the stockpiles or your bag.',
  done: 'Would ya look at that! The Big Red Barn, good as new. Your ponies can bed down in there any time.',
  steps: [
    { type: 'event', event: 'built', structure: 'barn', town: 'apple_kingdom', text: 'Repair the Big Red Barn (a Builder pony in the Apple Kingdom)' }
  ],
  reward: { coins: 60, items: [['plank', 20], ['apple', 10]], friendship: 12, xp: ['building', 60] }
});
