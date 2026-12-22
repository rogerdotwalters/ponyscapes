'use strict';
/* DATA - quests: the RULERS' quests (js/data/npcs/rulers.js), two for each kingdom (js/data/kingdoms.js), kept together in one file.
 *   a ROYAL ERRAND  bring the ruler a few things that grow in their own land (each land's berries: js/data/biomes/)
 *   a ROYAL LETTER  then carry their letter along the stone roads to the next kingdom's ruler (a "talk" step). The letters go round all nine
 *                   kingdoms in a loop, so following them walks every road (layers/highways.js).
 *   THE ROYAL CROWNING  once all nine letters are delivered, Queen Morel crowns you with the Crown of Nine Kingdoms (js/data/items/wardrobe.js). */
(() => {
  const LOOP = ['queen_morel', 'king_acorn', 'princess_gumdrop', 'queen_pearl', 'king_sequoia', 'queen_mango', 'princess_opal', 'king_cinder', 'princess_skylark'];
  const ERRANDS = {
    queen_morel:      { title: 'Berries for Toadstool Tea', items: [['blueberry', 5]], offer: 'I make the best toadstool tea in the land, but I have run out of blueberries! Can you find me 5?', progress: 'Blueberries grow on little bushes between the mushrooms.', done: 'Mmm! Blue tea for everyone. Thank you, {friend}!', reward: [['honey_cap', 2]] },
    king_acorn:       { title: 'Logs for the Royal Fire', items: [['log', 6]], offer: 'Brr! The castle is chilly. Could you chop 6 logs for the royal fireplace?', progress: 'Use your axe on a tree. Six logs, please!', done: 'Crackle, crackle! Now we are all warm and cosy.', reward: [['carrot_cake', 1]] },
    princess_gumdrop: { title: 'Raspberries for Jam', items: [['raspberry', 5]], offer: 'I want to make pink jam! I need 5 raspberries. Will you help me pick them?', progress: 'Raspberries are red and grow on bushes here. Count to five!', done: 'Pink jam! Yummy yummy! You are the best, {friend}!', reward: [['cupcake', 2]] },
    queen_pearl:      { title: 'Cranberries by the Water', items: [['cranberry', 5]], offer: 'The fish and I want a cranberry party. Can you bring me 5 cranberries?', progress: 'Cranberries grow close to the water. Look for little red berries.', done: 'Splish splash, party time! Thank you, {friend}.', reward: [['cooked_fish', 2]] },
    king_sequoia:     { title: 'A Bridge of Logs', items: [['log', 8]], offer: 'The little ponies need a bridge over the stream. Can you bring me 8 logs?', progress: 'Giant trees give big logs. Eight of them, please.', done: 'A fine bridge! Now everyone can cross. Hooray!', reward: [['apple_cider', 1]] },
    queen_mango:      { title: 'Blackberries for the Birds', items: [['blackberry', 4]], offer: 'The jungle birds are hungry. Could you find 4 blackberries for them?', progress: 'Blackberries are dark purple. Four, please!', done: 'Tweet tweet! The birds say thank you, and so do I.', reward: [['ice_cream', 1]] },
    princess_opal:    { title: 'Lingonberries that Sparkle', items: [['lingonberry', 5]], offer: 'Lingonberries shine like little red gems. Can you find me 5?', progress: 'Look for red berries between the crystals.', done: 'They sparkle! Just like you, {friend}.', reward: [['hot_cocoa', 1]] },
    king_cinder:      { title: 'Juniper for the Warm Rocks', items: [['juniper', 5]], offer: 'Juniper berries make the castle smell lovely. Can you bring me 5?', progress: 'Juniper grows on the warm rocks. Blue berries, five of them!', done: 'Ahh, what a lovely smell. Thank you, {friend}!', reward: [['cooked_fish', 1]] },
    princess_skylark: { title: 'A Rainbow of Berries', items: [['raspberry', 1], ['blueberry', 1], ['blackberry', 1], ['cranberry', 1]], offer: 'I want to make a rainbow pie! I need one of each berry: a raspberry, a blueberry, a blackberry and a cranberry.', progress: 'One of each colour! Red, blue, purple and red again.', done: 'A rainbow pie! It is so pretty. Thank you, {friend}!', reward: [['cake_slice', 2]] }
  };
  const plural = (w, n) => n === 1 || /s$/.test(w) ? w : /[^aeiou]y$/.test(w) ? w.slice(0, -1) + 'ies' : w + 's';
  const name = id => (Npcs.get(id) || { name: id }).name, kingdom = id => (Kingdoms.all().find(k => k.ruler === id) || { name: 'their kingdom' }).name;
  LOOP.forEach((id, i) => {
    const e = ERRANDS[id], to = LOOP[(i + 1) % LOOP.length];
    QuestDefs.register({
      id: 'royal_errand_' + id, giver: id, title: e.title, offer: e.offer, progress: e.progress, done: e.done,
      steps: e.items.map(([item, count]) => ({ type: 'deliver', item, count, text: `Bring ${name(id)} ${count} ${plural((ItemDB.get(item) || { name: item }).name.toLowerCase(), count)}` })),
      reward: { coins: 20, items: e.reward, friendship: 6, xp: ['foraging', 20] }
    });
    QuestDefs.register({
      id: 'royal_letter_' + id, giver: id, requires: ['royal_errand_' + id], title: 'A Letter for ' + name(to),
      offer: `Will you take my letter to ${name(to)} in ${kingdom(to)}? Follow the stone road and you will find the way.`,
      progress: `${name(to)} lives in ${kingdom(to)}. Follow the stone road!`,
      done: `You took my letter all the way to ${name(to)}! Thank you, {friend}.`,
      steps: [{ type: 'talk', npc: to, say: `A letter from ${name(id)}? How lovely! Thank you for walking all this way, {friend}.`, text: `Take the letter to ${name(to)} in ${kingdom(to)}` }],
      reward: { coins: 30, items: [['sugar_cookie', 2]], friendship: 8, xp: ['friendship', 20] }
    });
  });
  QuestDefs.register({
    id: 'royal_crowning', giver: 'queen_morel', requires: LOOP.map(id => 'royal_letter_' + id), title: 'The Royal Crowning',
    offer: 'Every king, queen and princess got a letter from you, {friend}! We all want to say thank you. Talk to me again, and you shall be crowned!',
    progress: 'Come close, {friend}. The crowning is about to begin!',
    done: 'All nine kingdoms thank you, {friend}! Wear your crown with pride.',
    steps: [{ type: 'talk', npc: 'queen_morel', say: 'Hooray! I crown you a Friend of the Nine Kingdoms!', text: 'Talk to Queen Morel to be crowned' }],
    reward: { coins: 100, items: [['crown_kingdoms', 1]], friendship: 12, xp: ['friendship', 60] }
  });
})();
