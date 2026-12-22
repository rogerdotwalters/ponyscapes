'use strict';
/* DATA - NPCs: the RULERS of the kingdoms (js/data/kingdoms.js), one in every land. Each stands on the royal square in front of their castle
 * (`kingdom`: npcHome asks layers/kingdoms.js where that is in this world). Their ponies are in js/data/ponies/villagers.js. */
(() => {
  const R = (id, name, role, kingdom, tastes, lines) => Npcs.register({
    id, name, role, pony: 'v_' + id, kingdom, home: { x: 0, y: 0 }, radius: 2.5, tastes,
    talk: [
      { min: 1, lines: lines.hello },
      { min: 3, lines: lines.friend },
      { min: 7, lines: ['You are always welcome in my kingdom, {friend}.', 'Follow the stone road and you can visit every kingdom in the land!'] },
      { min: 13, lines: ['I name you a Friend of the Kingdom, {friend}! Hooray!'] }
    ]
  });
  R('queen_morel', 'Queen Morel', 'Queen of Puffcap', 'puffcap', { loves: ['honey_cap', 'button_mushroom'], likes: ['bread', 'berry_tart'], dislikes: ['claw'] },
    { hello: ['Welcome to Puffcap Kingdom, little one!', 'Mind the toadstools. They are very squishy.'], friend: ['Count the red mushrooms with me: one, two, three!', 'The stone road goes all the way home to Meadowbrook.'] });
  R('king_acorn', 'King Acorn', 'King of Oakheart', 'oakheart', { loves: ['carrot_cake', 'apple_pie'], likes: ['apple', 'blackberry'], dislikes: ['fang'] },
    { hello: ['Hello, traveller! Welcome to Oakheart.', 'The oldest tree in the forest is older than me!'], friend: ['Roads go from here to four more kingdoms. Can you find them all?', 'An acorn grows into a mighty oak. Just like you!'] });
  R('princess_gumdrop', 'Princess Gumdrop', 'Princess of Sugarplum', 'sugarplum', { loves: ['cupcake', 'sugar_cookie'], likes: ['ice_cream', 'strawberry'], dislikes: ['raw_fish'] },
    { hello: ['Hi hi hi! Welcome to Sugarplum Kingdom!', 'Everything here is sweet, even the ponies!'], friend: ['Pink, blue, yellow! What is your favourite colour?', 'Let\'s share a cupcake. One for you, one for me!'] });
  R('queen_pearl', 'Queen Pearl', 'Queen of Seashell', 'seashell', { loves: ['cooked_fish', 'seaberry'], likes: ['blueberry', 'raw_fish'], dislikes: ['claw'] },
    { hello: ['Welcome to Seashell Kingdom, splash splash!', 'Listen to a shell and you can hear the water.'], friend: ['The road crosses the water on stones. Hop, hop, hop!', 'Fish swim in schools. Do you go to school?'] });
  R('king_sequoia', 'King Sequoia', 'King of Redwood', 'redwood', { loves: ['apple_cider', 'berry_tart'], likes: ['lingonberry', 'bread'], dislikes: ['fang'] },
    { hello: ['Welcome to Redwood Kingdom. Look up, up, UP!', 'My trees touch the clouds.'], friend: ['Big trees grow from tiny seeds. Big ponies too!', 'Stamp your hooves! The ground here is soft as moss.'] });
  R('queen_mango', 'Queen Mango', 'Queen of Jungleberry', 'jungleberry', { loves: ['raspberry', 'ice_cream'], likes: ['strawberry', 'cranberry'], dislikes: ['claw'] },
    { hello: ['Welcome to Jungleberry Kingdom!', 'Can you hear the birds? Tweet tweet!'], friend: ['Three roads leave my kingdom: to the crystals, the warm rocks and the clouds.', 'Butterflies love flowers. I love friends!'] });
  R('princess_opal', 'Princess Opal', 'Princess of Gemstone', 'gemstone', { loves: ['crystal_apple', 'hot_cocoa'], likes: ['cake_slice', 'blueberry_muffin'], dislikes: ['fang'] },
    { hello: ['Welcome to Gemstone Kingdom! Everything sparkles here.', 'Purple is my very favourite colour.'], friend: ['A crystal has lots of sides. Let\'s count them!', 'You shine brighter than any gem, {friend}.'] });
  R('king_cinder', 'King Cinder', 'King of Ember', 'ember', { loves: ['hot_cocoa', 'cooked_fish'], likes: ['bread', 'carrot_cake'], dislikes: ['ice_cream'] },
    { hello: ['Welcome to Ember Kingdom. Toasty, isn\'t it?', 'Don\'t worry. The rocks are warm, not hot.'], friend: ['Red, orange, yellow: those are the colours of fire!', 'Even a fire pony needs a cuddle sometimes.'] });
  R('princess_skylark', 'Princess Skylark', 'Princess of Cloudtop', 'cloudtop', { loves: ['cake_slice', 'sugar_cookie'], likes: ['feather', 'blueberry'], dislikes: ['claw'] },
    { hello: ['Welcome to Cloudtop Kingdom, way up high!', 'Can you name all the colours of the rainbow?'], friend: ['Red, orange, yellow, green, blue, purple! You did it!', 'The clouds here are as soft as pillows.'] });
})();
