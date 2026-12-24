'use strict';
/* DATA - pony adventures (run by shared/adventureSystem.js). Every main character has one: talk to them and pick "🗺️ Adventure!". They gather the
 * ponies the story needs, lead you there (through the gateways into another land when it is far), wait for you when you fall behind, and do the
 * story together with you. Only ONE adventure runs at a time in the world, so they never get in each other's way.
 *
 * STORIES: each main character tells a story in chapters. Finishing a chapter opens the next one (talk to them again); a finished story can be
 * played again, a chapter at random, for a smaller reward.
 * An adventure (a chapter): { id, giver, chapter, icon, title, ask (what they say when you talk to them), steps, thanks, reward: { coins, items, friendship } }
 * A step: { do, say, by } - `say` is spoken as the step starts, by `by` (a pony of the party) or else the giver. The kinds of step:
 *   meet    { who }                       walk over to another pony; they join (their `hi` line)
 *   go      { to }                        lead the party to a place: 'meadows' | 'orchard' | 'mushroom' | 'forest' (a fresh spot in that land),
 *                                         'village', or a pony's id (where they live)
 *   find    { look, count: [min, max], got }  shiny things lie about: walk into them to pick them up (the ponies help when you are stuck)
 *   shoo    { foe, count: [min, max] }    grumpy creatures turn up; the ponies zap them with magic (you can help). They never hurt you.
 *   use     { look, act, by }             something to use: come close and the pony (`by`) does it (`act`: what they say as it happens)
 *   choose  { q, options: [{ label, say, by, gift: [item, n] }] }   you decide. Each answer gets its own reply (and maybe a little gift)
 *   home    {}                            everyone walks back home; the giver thanks you and the reward is shared out
 * Words are kept short and kind: young players read them. */
const Adventures = (() => {
  const list = [];
  const STORIES = {                     // every main character's own story (their chapters below, `chapter: 1, 2, 3`)
    celestia: 'The Sun\u2019s Song', luna: 'The Dream Keeper', cheerilee: 'Teacher\u2019s Big Year', trixie: 'The Great and Powerful Comeback',
    starlight_glimmer: 'Friendship Lessons', zecora: 'Secrets of the Forest', derpy: 'Special Delivery', applejack: 'The Apple Family Farm',
    apple_bloom: 'The Cutie Mark Quest', big_mac: 'The Quiet Giant', granny_smith: 'Granny\u2019s Tales', scootaloo: 'Wings of Courage', sweetie_belle: 'Sweetie\u2019s Song', spike: 'Spike\u2019s Big Day',
  };
  return {
    register(a) { list.push(Object.freeze(a)); },
    all() { return list; },
    get(id) { return list.find(a => a.id === id) || null; },
    /** A pony's story: their chapters in order. */
    story(npcType) { return list.filter(a => a.giver === npcType).sort((a, b) => a.chapter - b.chapter); },
    storyTitle(npcType) { return STORIES[npcType] || ''; },
    givers() { return Object.keys(STORIES); },
    /** The chapter this pony tells next (`done`: { id: times }), or null once their story is over. */
    next(npcType, done) { return Adventures.story(npcType).find(a => !(done && done[a.id])) || null; },
    /** How far into their story you are: { done, total }. */
    progress(npcType, done) { const st = Adventures.story(npcType); return { done: st.filter(a => done && done[a.id]).length, total: st.length }; },
    ofGiver(npcType) { return list.find(a => a.giver === npcType) || null; },
  };
})();

Adventures.register({
  id: 'sunstones', giver: 'celestia', chapter: 1, icon: '\u2600\uFE0F', title: 'The Lost Sunstones',
  ask: 'Some of my sunstones fell out of the sky! My sister Luna and I need a brave helper. Will you come?',
  steps: [
    { do: 'meet', who: 'luna', say: 'First, let us find Luna.', hi: 'Sunstones? I am coming too, sister!' },
    { do: 'go', to: 'mushroom', say: 'They fell in the Mushroom Kingdom. Follow me!' },
    { do: 'find', look: 'sunstone', count: [4, 5], say: 'Look how they sparkle! Can you pick them up?', got: ['One!', 'So warm!', 'Another one!', 'You are fast!'] },
    { do: 'shoo', foe: 'slime', count: [2, 3], by: 'luna', say: 'Slimes want the stones! Shoo, slimes, shoo!' },
    { do: 'use', look: 'pedestal', by: 'celestia', say: 'Let us put them on this old stone.', act: 'Up you go, little suns!' },
    { do: 'choose', q: 'Luna would love one sunstone for a night light. Can she keep one?', options: [
      { label: '\u{1F49B} Yes, Luna!', by: 'luna', say: 'Thank you! I will never be scared of the dark.' },
      { label: '\u2600\uFE0F All for the sun', by: 'celestia', say: 'The morning will shine extra bright!' }] },
    { do: 'home', say: 'What a day! Let us go home.' },
  ],
  thanks: 'You found every one. The sky thanks you, and so do I!',
  reward: { coins: 50, items: [['golden_apple', 1]], friendship: 10 },
});

Adventures.register({
  id: 'night_lanterns', giver: 'luna', chapter: 1, icon: '\u{1F319}', title: 'Light the Night Lanterns',
  ask: 'The night lanterns in the meadow went out, and the little ones cannot see the stars. Will you help me light them?',
  steps: [
    { do: 'meet', who: 'starlight_glimmer', say: 'Starlight knows a lantern spell. Let us ask her.', hi: 'A lantern spell? I love that one!' },
    { do: 'go', to: 'meadows', say: 'The lanterns are out in the meadow. This way!' },
    { do: 'use', look: 'lantern', by: 'starlight_glimmer', say: 'Here is the first one.', act: 'Glow, little lantern!' },
    { do: 'find', look: 'firefly', count: [4, 6], say: 'Fireflies! Catch them so they can sleep in the lanterns.', got: ['Got one!', 'Blink blink!', 'So tiny!', 'Hello, firefly!'] },
    { do: 'shoo', foe: 'bat', count: [2, 3], say: 'Silly bats keep blowing the lanterns out! Shoo!' },
    { do: 'choose', q: 'A new star is twinkling! What should we call it?', options: [
      { label: '\u2B50 Sparkle', say: 'Sparkle! A perfect name.' },
      { label: '\u{1F984} Pony Star', by: 'starlight_glimmer', say: 'Pony Star! I love it.' },
      { label: '\u{1F319} Sleepy', say: 'Sleepy Star. It looks very cozy.' }] },
    { do: 'home', say: 'The night is bright again. Let us go home.' },
  ],
  thanks: 'Now every little pony can see the stars. Thank you, friend.',
  reward: { coins: 45, items: [['hot_cocoa', 2]], friendship: 10 },
});

Adventures.register({
  id: 'field_trip', giver: 'cheerilee', chapter: 1, icon: '\u{1F343}', title: 'The Class Field Trip',
  ask: 'My class is going on a field trip to the Orchard! I need one more grown-up helper. Will you come?',
  steps: [
    { do: 'meet', who: 'apple_bloom', say: 'Apple Bloom is waiting for us.', hi: 'Field trip! Yay!' },
    { do: 'meet', who: 'scootaloo', say: 'Now Scootaloo.', hi: 'I will be first there!' },
    { do: 'meet', who: 'sweetie_belle', say: 'And Sweetie Belle!', hi: 'Wait for me!' },
    { do: 'go', to: 'orchard', say: 'Everypony stay together. Off we go!' },
    { do: 'find', look: 'leaf', count: [5, 6], say: 'Can you find pretty leaves for our class book?', got: ['A red one!', 'A yellow one!', 'Ooh, spotty!', 'So big!', 'A tiny one!'] },
    { do: 'choose', q: 'Which leaf is the prettiest?', options: [
      { label: '\u{1F341} The red one', by: 'apple_bloom', say: 'Red like an apple! Good pick!' },
      { label: '\u{1F49B} The yellow one', by: 'sweetie_belle', say: 'Yellow like sunshine!' },
      { label: '\u{1F49A} All of them!', by: 'scootaloo', say: 'All of them! That is the best answer!' }] },
    { do: 'home', say: 'Time to go back to school. Line up, everypony!' },
  ],
  thanks: 'Our class book will be the best ever. Gold star for you!',
  reward: { coins: 40, items: [['sugar_cookie', 3]], friendship: 8 },
});

Adventures.register({
  id: 'trixie_hat', giver: 'trixie', chapter: 1, icon: '\u{1F3A9}', title: 'The Great and Powerful Hat',
  ask: 'The wind took the Great and Powerful Trixie\u2019s hat and cape! Trixie needs an assistant. That is you!',
  steps: [
    { do: 'meet', who: 'starlight_glimmer', say: 'Starlight will help. She is my best friend. Do not tell her.', hi: 'I heard that, Trixie!' },
    { do: 'go', to: 'mushroom', say: 'The wind blew toward the mushrooms. Follow Trixie!' },
    { do: 'find', look: 'star', count: [3, 3], say: 'My hat, my cape and my wand! Find them!', got: ['The hat!', 'The cape!', 'The magic wand!'] },
    { do: 'shoo', foe: 'slime', count: [2, 3], by: 'starlight_glimmer', say: 'Those slimes were wearing your cape! Shoo!' },
    { do: 'use', look: 'stage', by: 'trixie', say: 'A stage! Trixie must do a show.', act: 'Behold! Ta-daaa!' },
    { do: 'choose', q: 'How do you cheer for Trixie\u2019s show?', options: [
      { label: '\u{1F44F} Clap clap!', by: 'trixie', say: 'Thank you, thank you! Trixie is great!' },
      { label: '\u{1F338} Throw flowers', by: 'trixie', say: 'Flowers! For Trixie? Oh my!' }] },
    { do: 'home', say: 'The Great and Powerful Trixie is going home!' },
  ],
  thanks: 'You were a great and powerful assistant. Almost as great as Trixie!',
  reward: { coins: 50, items: [['cupcake', 2]], friendship: 10 },
});

Adventures.register({
  id: 'bouncy_apples', giver: 'starlight_glimmer', chapter: 1, icon: '\u2728', title: 'The Bouncy Apple Spell',
  ask: 'Oops! My spell went wrong and turned the Orchard\u2019s apples into bouncy slimes. Can you help fix it?',
  steps: [
    { do: 'meet', who: 'derpy', say: 'Derpy saw it happen from the sky. Let us get her.', hi: 'I saw bouncing apples! Wheee!' },
    { do: 'go', to: 'orchard', say: 'To the Orchard. Quick!' },
    { do: 'shoo', foe: 'slime', count: [3, 4], say: 'There they are! I will zap them back. Help me!' },
    { do: 'find', look: 'apple', count: [4, 6], say: 'They turned back into apples! Pick them up.', got: ['An apple!', 'Crunchy!', 'Not bouncy now!', 'Yum!'] },
    { do: 'choose', q: 'Derpy wants to try one more bouncy apple. Should we?', options: [
      { label: '\u{1F60A} Just one!', by: 'derpy', say: 'Boing! Boing! Hee hee!' },
      { label: '\u{1F34E} No more spells', by: 'starlight_glimmer', say: 'You are right. No more spells today.' }] },
    { do: 'home', say: 'Phew. Let us go home before anything else bounces.' },
  ],
  thanks: 'Thank you for fixing my mess. That is what friends do!',
  reward: { coins: 45, items: [['apple', 6]], friendship: 10 },
});

Adventures.register({
  id: 'zecora_potion', giver: 'zecora', chapter: 1, icon: '\u{1F9EA}', title: 'Zecora\u2019s Glow Potion',
  ask: 'A potion that glows so bright needs mushrooms that shine at night. Will you help me find them, friend of mine?',
  steps: [
    { do: 'meet', who: 'apple_bloom', say: 'Apple Bloom wants to learn my brew. She shall come, and so will you.', hi: 'I get to make a potion? Yes!' },
    { do: 'go', to: 'mushroom', say: 'To the land where mushrooms grow. Follow me, I know the way to go.' },
    { do: 'find', look: 'mushroom', count: [4, 5], say: 'The glowing ones, please pick with care. I see one here, and one right there!', got: ['A glowing one!', 'So bright!', 'Into the bag!', 'Shiny!'] },
    { do: 'shoo', foe: 'slime', count: [2, 2], by: 'apple_bloom', say: 'Slimes! Go away! These are for the potion!' },
    { do: 'use', look: 'cauldron', by: 'zecora', say: 'Now we stir the pot just so.', act: 'Bubble, bubble, watch it glow!' },
    { do: 'choose', q: 'What colour should the potion be?', options: [
      { label: '\u{1F49C} Purple', by: 'zecora', say: 'Purple like the evening sky!' },
      { label: '\u{1F499} Blue', by: 'apple_bloom', say: 'Blue! Like the sea!' },
      { label: '\u{1F496} Pink', by: 'zecora', say: 'Pink as candy, sweet and bright!' }] },
    { do: 'home', say: 'Our work is done, the potion made. Now home we go, before light fades.' },
  ],
  thanks: 'You helped my brew come true. A gift of thanks I give to you!',
  reward: { coins: 50, items: [['honey_cap', 3]], friendship: 10 },
});

Adventures.register({
  id: 'runaway_mail', giver: 'derpy', chapter: 1, icon: '\u2709\uFE0F', title: 'The Runaway Mail',
  ask: 'Oopsie! I sneezed and all my letters flew away! Will you help me find them?',
  steps: [
    { do: 'meet', who: 'scootaloo', say: 'Scootaloo is super fast. Let us ask her!', hi: 'Letter hunt? Count me in!' },
    { do: 'go', to: 'meadows', say: 'They blew over the meadow. Follow me!' },
    { do: 'find', look: 'letter', count: [5, 6], say: 'Letters everywhere! Grab them!', got: ['A letter!', 'For Cheerilee!', 'For Trixie!', 'A big one!', 'A pink one!'] },
    { do: 'meet', who: 'cheerilee', say: 'This one is for Cheerilee. Let us take it to her!', hi: 'A letter for me? How lovely, thank you!' },
    { do: 'choose', q: 'One letter has no name on it. What should we do?', options: [
      { label: '\u{1F4EE} Keep looking', by: 'derpy', say: 'I will find who it belongs to. Promise!' },
      { label: '\u{1F48C} Open it', by: 'scootaloo', say: 'It says "You are a great friend"! It is for YOU!', gift: ['ribbon_blue', 1] }] },
    { do: 'home', say: 'All done! Let us fly home. Well, walk home.' },
  ],
  thanks: 'Every letter found! You are the best mail helper ever!',
  reward: { coins: 40, items: [['blueberry_muffin', 3]], friendship: 10 },
});

Adventures.register({
  id: 'apple_thieves', giver: 'applejack', chapter: 1, icon: '\u{1F34E}', title: 'The Apple Thieves',
  ask: 'Somepony has been sneakin\u2019 apples from our trees! Big Mac and I are gonna catch \u2019em. You comin\u2019?',
  steps: [
    { do: 'meet', who: 'big_mac', say: 'Big Mac! We got thieves to catch!', hi: 'Eeyup.' },
    { do: 'go', to: 'orchard', say: 'Their tracks go this way. Follow me, partner!' },
    { do: 'shoo', foe: 'bat', count: [3, 4], say: 'Fruit bats! I knew it! Shoo, ya rascals!' },
    { do: 'find', look: 'apple', count: [5, 6], say: 'They dropped our apples! Pick \u2019em up!', got: ['Got one!', 'Not even bitten!', 'A good one!', 'Shiny!', 'Yeehaw!'] },
    { do: 'choose', q: 'The bats look hungry and sad. Should we share some apples with them?', options: [
      { label: '\u{1F49B} Share some', by: 'big_mac', say: 'Eeyup. Sharin\u2019 is good.' },
      { label: '\u{1F6AB} Not today', by: 'applejack', say: 'Fair enough. They oughta ask first!' }] },
    { do: 'home', say: 'Let\u2019s get these apples home!' },
  ],
  thanks: 'Our apples are safe thanks to you. You\u2019re a real Apple, partner!',
  reward: { coins: 50, items: [['apple_pie', 1]], friendship: 10 },
});

Adventures.register({
  id: 'crusader_treasure', giver: 'apple_bloom', chapter: 1, icon: '\u{1F5FA}\uFE0F', title: 'The Crusaders\u2019 Treasure',
  ask: 'We found an old treasure map! The Cutie Mark Crusaders need you. Will you be a Crusader today?',
  steps: [
    { do: 'meet', who: 'sweetie_belle', say: 'Sweetie Belle has the map!', hi: 'Treasure! Let\u2019s go!' },
    { do: 'meet', who: 'scootaloo', say: 'Now Scootaloo!', hi: 'Cutie Mark Crusaders, treasure hunters! Yay!' },
    { do: 'go', to: 'meadows', say: 'The map says the meadow. This way!' },
    { do: 'find', look: 'map', count: [3, 3], say: 'The map is torn! Find the other pieces!', got: ['A piece!', 'Another piece!', 'The last piece!'] },
    { do: 'use', look: 'dig', by: 'apple_bloom', say: 'X marks the spot! Right here!', act: 'Dig, dig, dig... TREASURE!' },
    { do: 'choose', q: 'What should the Crusaders do with the treasure?', options: [
      { label: '\u{1F91D} Share it all', by: 'sweetie_belle', say: 'Sharing! Best treasure ever!' },
      { label: '\u{1F3E0} For our clubhouse', by: 'scootaloo', say: 'A new clubhouse flag! Awesome!', gift: ['feather', 2] }] },
    { do: 'home', say: 'Crusaders, home we go!' },
  ],
  thanks: 'You\u2019re a real Cutie Mark Crusader now! Thanks for helpin\u2019!',
  reward: { coins: 55, items: [['cake_slice', 2]], friendship: 10 },
});

Adventures.register({
  id: 'lost_lambs', giver: 'big_mac', chapter: 1, icon: '\u{1F411}', title: 'The Wandering Lambs',
  ask: 'Eeyup... the lambs got out. Granny says go find \u2019em. Help?',
  steps: [
    { do: 'meet', who: 'sweetie_belle', say: 'Sweetie Belle sings to lambs. They like it.', hi: 'La la la! Here, little lambs!' },
    { do: 'go', to: 'meadows', say: 'Meadow.' },
    { do: 'find', look: 'lamb', count: [4, 5], say: 'There. Lambs. Walk up gentle.', got: ['Baa!', 'So soft!', 'Baa baa!', 'Hello, lamby!'] },
    { do: 'shoo', foe: 'slime', count: [2, 2], by: 'sweetie_belle', say: 'Slimes are scaring the lambs! Go away!' },
    { do: 'choose', q: 'The littlest lamb needs a name. What is it?', options: [
      { label: '\u2601\uFE0F Cloud', by: 'big_mac', say: 'Eeyup. Cloud.' },
      { label: '\u{1F370} Cupcake', by: 'sweetie_belle', say: 'Cupcake! Aww!' }] },
    { do: 'home', say: 'Home now.' },
  ],
  thanks: 'Thank ya kindly. Lambs are safe. Eeyup.',
  reward: { coins: 45, items: [['carrot_cake', 1]], friendship: 10 },
});

Adventures.register({
  id: 'granny_recipe', giver: 'granny_smith', chapter: 1, icon: '\u{1F967}', title: 'Granny\u2019s Secret Pie',
  ask: 'My secret pie needs special things, and my old legs are slow. Will you fetch \u2019em with me, sugarcube?',
  steps: [
    { do: 'meet', who: 'applejack', say: 'Applejack carries the basket. Always has.', hi: 'Granny\u2019s secret pie? I\u2019ll carry anythin\u2019!' },
    { do: 'go', to: 'orchard', say: 'First, golden apples from the old trees.' },
    { do: 'find', look: 'golden', count: [3, 3], say: 'Only the shiny golden ones, mind!', got: ['A golden one!', 'Shiny!', 'That\u2019s enough!'] },
    { do: 'go', to: 'meadows', say: 'Now berries from the meadow. Keep up, young\u2019un!' },
    { do: 'find', look: 'berry', count: [3, 4], say: 'Pick the plumpest berries.', got: ['Plump!', 'Juicy!', 'A big one!', 'Perfect!'] },
    { do: 'choose', q: 'Granny whispers the secret... add a pinch of what?', options: [
      { label: '\u{1F36F} Honey', by: 'granny_smith', say: 'Honey! You guessed it, smart one!' },
      { label: '\u{1F49B} Love', by: 'applejack', say: 'Love. That\u2019s always the real secret.' }] },
    { do: 'home', say: 'Back to the kitchen! Pie time!' },
  ],
  thanks: 'Best pie I ever made, and I made a lot of pies! Here, take a slice.',
  reward: { coins: 40, items: [['apple_pie', 2]], friendship: 10 },
});

Adventures.register({
  id: 'stunt_course', giver: 'scootaloo', chapter: 1, icon: '\u{1F6F4}', title: 'Scootaloo\u2019s Stunt Show',
  ask: 'I\u2019m doing my biggest scooter stunt ever! But my flags blew away. Help me set up?',
  steps: [
    { do: 'meet', who: 'derpy', say: 'Derpy can watch from the sky. She\u2019s the judge!', hi: 'I will judge! I love stunts!' },
    { do: 'go', to: 'meadows', say: 'The big hill is this way!' },
    { do: 'find', look: 'flag', count: [4, 4], say: 'Find my four flags!', got: ['Red flag!', 'Blue flag!', 'Green flag!', 'Gold flag!'] },
    { do: 'use', look: 'ramp', by: 'scootaloo', say: 'Here\u2019s the ramp. Watch this!', act: 'Three, two, one... WHOOOSH!' },
    { do: 'choose', q: 'How many stars does Scootaloo get?', options: [
      { label: '\u2B50\u2B50\u2B50 Three!', by: 'derpy', say: 'Three stars! The best!' },
      { label: '\u{1F31F} A million!', by: 'scootaloo', say: 'A MILLION? That\u2019s the most stars ever!' }] },
    { do: 'home', say: 'That was awesome! Let\u2019s go home!' },
  ],
  thanks: 'Best stunt show ever! You\u2019re my number one fan!',
  reward: { coins: 40, items: [['sugar_cookie', 3]], friendship: 10 },
});

Adventures.register({
  id: 'mushroom_song', giver: 'sweetie_belle', chapter: 1, icon: '\u{1F3B5}', title: 'A Song for the Mushrooms',
  ask: 'The mushrooms in the Mushroom Kingdom stopped singing! I want to sing them a song. Will you come?',
  steps: [
    { do: 'meet', who: 'trixie', say: 'Trixie knows all about shows!', hi: 'A show? The Great and Powerful Trixie will help!' },
    { do: 'go', to: 'mushroom', say: 'To the Mushroom Kingdom!' },
    { do: 'find', look: 'bell', count: [3, 4], say: 'The singing bells are lost. Find them!', got: ['Ding!', 'Dong!', 'Ting-a-ling!', 'Ding dong!'] },
    { do: 'shoo', foe: 'slime', count: [2, 3], by: 'trixie', say: 'Grumpy slimes do not like music. Trixie says shoo!' },
    { do: 'choose', q: 'What kind of song should Sweetie Belle sing?', options: [
      { label: '\u{1F3A4} Loud and happy', by: 'sweetie_belle', say: 'LA LA LAAA! The mushrooms are dancing!' },
      { label: '\u{1F319} Soft and sleepy', by: 'sweetie_belle', say: 'La la... shh. Listen, they hum along!' }] },
    { do: 'use', look: 'stage', by: 'sweetie_belle', say: 'Up on the big mushroom!', act: '\u266A La la la la laaa! \u266A' },
    { do: 'home', say: 'The mushrooms sing again! Let\u2019s go home.' },
  ],
  thanks: 'You helped me sing my best song ever. Thank you!',
  reward: { coins: 45, items: [['berry_tart', 2]], friendship: 10 },
});

/* ======================================== chapters 2 and 3 ======================================== */

// ---- Celestia: The Sun's Song ----
Adventures.register({
  id: 'sleepy_sun', giver: 'celestia', chapter: 2, icon: '\u{1F33B}', title: 'The Sleepy Sun',
  ask: 'The sun feels sleepy and pale. Granny Smith knows about the old sunflowers that wake it up. Will you help me again?',
  steps: [
    { do: 'meet', who: 'granny_smith', say: 'Granny Smith remembers the old ways. Let us find her.', hi: 'Sunflowers? Why, I planted those when I was a filly!' },
    { do: 'go', to: 'orchard', by: 'granny_smith', say: 'They grow in the Orchard. Follow us, slowly now!' },
    { do: 'find', look: 'sunflower', count: [4, 5], say: 'There! The tall yellow ones. Pick them gently.', got: ['So tall!', 'So yellow!', 'Hello, flower!', 'That smells nice!', 'One more!'] },
    { do: 'use', look: 'sundial', by: 'celestia', say: 'An old sundial! Put the flowers round it.', act: 'Wake up, little sun!' },
    { do: 'choose', q: 'The sun is shining bright! What should we say to it?', options: [
      { label: '\u2600\uFE0F Good morning, sun!', by: 'celestia', say: 'The sun says good morning to you too!' },
      { label: '\u{1F33B} Thank you, sun!', by: 'granny_smith', say: 'Manners! I like this one.' }] },
    { do: 'home', say: 'The sun is awake again. Let us go home.' },
  ],
  thanks: 'The sun is happy and warm again, thanks to you!',
  reward: { coins: 55, items: [['apple_cider', 2]], friendship: 10 },
});
Adventures.register({
  id: 'day_and_night', giver: 'celestia', chapter: 3, icon: '\u{1F31E}', title: 'Day and Night Together',
  ask: 'For the first time ever, Luna and I want a party where day and night meet. Will you be our special guest?',
  steps: [
    { do: 'meet', who: 'luna', say: 'My sister must be there, of course.', hi: 'A party for day AND night? I have waited so long!' },
    { do: 'meet', who: 'cheerilee', say: 'Cheerilee will bring her class.', hi: 'My students will love it!' },
    { do: 'go', to: 'meadows', say: 'The party will be on the big hill.' },
    { do: 'shoo', foe: 'bat', count: [2, 3], by: 'luna', say: 'The grumpy bats think it is bedtime. Shoo, bats!' },
    { do: 'find', look: 'star', count: [4, 5], say: 'Little stars fell down to watch. Pick them up!', got: ['A star!', 'Twinkle!', 'So bright!', 'Hello, star!', 'Shiny!'] },
    { do: 'use', look: 'lantern', by: 'luna', say: 'Now the big lantern, half sun and half moon.', act: 'Day and night, shine together!' },
    { do: 'choose', q: 'Who should light the last star?', options: [
      { label: '\u2600\uFE0F Celestia', by: 'celestia', say: 'Thank you! Shine bright, little star!' },
      { label: '\u{1F319} Luna', by: 'luna', say: 'Me? Oh, thank you, friend!' },
      { label: '\u{1F49B} Both together', by: 'cheerilee', say: 'Both together! The best idea!' }] },
    { do: 'home', say: 'The best party ever. Let us walk home together.' },
  ],
  thanks: 'Day and night are friends, and so are we. You finished my story!',
  reward: { coins: 80, items: [['crown_star', 1]], friendship: 14 },
});

// ---- Luna: The Dream Keeper ----
Adventures.register({
  id: 'lost_dreams', giver: 'luna', chapter: 2, icon: '\u{1F4AD}', title: 'The Lost Dreams',
  ask: 'Sweetie Belle has bad dreams. Her happy dreams floated away to the Mushroom Kingdom! Will you help me catch them?',
  steps: [
    { do: 'meet', who: 'sweetie_belle', say: 'Let us tell Sweetie Belle.', hi: 'You can find my happy dreams? Really?' },
    { do: 'go', to: 'mushroom', say: 'The dreams floated to the mushrooms. Follow me!' },
    { do: 'find', look: 'dream', count: [4, 5], say: 'Dream bubbles! Pop into them to catch them.', got: ['A dream about cake!', 'A dream about flying!', 'A dream about friends!', 'A silly dream!', 'A sparkly dream!'] },
    { do: 'shoo', foe: 'slime', count: [2, 3], say: 'Those are nightmare slimes! Shoo them away!' },
    { do: 'choose', q: 'Which dream should Sweetie Belle have tonight?', options: [
      { label: '\u{1F370} The cake dream', by: 'sweetie_belle', say: 'Cake! Yummy dreams!' },
      { label: '\u{1F984} The flying dream', by: 'sweetie_belle', say: 'I can fly in my dream? Wheee!' }] },
    { do: 'home', say: 'Time for sweet dreams. Let us go home.' },
  ],
  thanks: 'No more bad dreams for Sweetie Belle. You are a dream keeper too!',
  reward: { coins: 55, items: [['hot_cocoa', 2]], friendship: 10 },
});
Adventures.register({
  id: 'moon_garden', giver: 'luna', chapter: 3, icon: '\u{1F33A}', title: 'The Moon Garden',
  ask: 'I want to plant a garden that blooms only at night, for everypony. Zecora has the moon seeds. Will you help me plant it?',
  steps: [
    { do: 'meet', who: 'zecora', say: 'First, to Zecora.', hi: 'Seeds that glow beneath the moon? I will help, and we will plant them soon!' },
    { do: 'go', to: 'meadows', by: 'zecora', say: 'The seeds blew over the meadow, I fear. Let us look for them over here!' },
    { do: 'find', look: 'seed', count: [4, 5], say: 'Glowing seeds! Can you see them?', got: ['A seed!', 'It glows!', 'So tiny!', 'One more!', 'Got it!'] },
    { do: 'use', look: 'garden', by: 'luna', say: 'Now we plant them all here.', act: 'Grow, moon flowers, grow!' },
    { do: 'choose', q: 'What colour should the moon flowers glow?', options: [
      { label: '\u{1F499} Blue', by: 'luna', say: 'Blue like my night sky!' },
      { label: '\u{1F49C} Purple', by: 'zecora', say: 'Purple bright, a lovely sight!' },
      { label: '\u{1F308} Every colour', by: 'luna', say: 'A rainbow garden! Wonderful!' }] },
    { do: 'home', say: 'Our garden will glow every night. Let us go home.' },
  ],
  thanks: 'Now everypony can enjoy the night. You finished my story, dear friend!',
  reward: { coins: 80, items: [['tiara_pearl', 1]], friendship: 14 },
});

// ---- Cheerilee: Teacher's Big Year ----
Adventures.register({
  id: 'science_fair', giver: 'cheerilee', chapter: 2, icon: '\u{1F52C}', title: 'The Science Fair',
  ask: 'It is science fair day! Apple Bloom wants to make a crystal volcano. Can you help us find crystals?',
  steps: [
    { do: 'meet', who: 'apple_bloom', say: 'Apple Bloom is so excited.', hi: 'A volcano! It\u2019s gonna be the best!' },
    { do: 'go', to: 'mushroom', say: 'Shiny crystals grow near the big mushrooms.' },
    { do: 'find', look: 'crystal', count: [4, 4], say: 'Look for the shiny crystals!', got: ['A pink one!', 'A blue one!', 'A purple one!', 'A green one!'] },
    { do: 'use', look: 'volcano', by: 'apple_bloom', say: 'Now we build the volcano!', act: 'Three, two, one... FIZZ BOOM!' },
    { do: 'choose', q: 'What prize should Apple Bloom get?', options: [
      { label: '\u{1F947} Gold medal', by: 'cheerilee', say: 'A gold medal for Apple Bloom!' },
      { label: '\u{1F31F} Best Fizz Ever', by: 'apple_bloom', say: 'Best Fizz Ever! That\u2019s even better!' }] },
    { do: 'home', say: 'Science is fun! Back to school, everypony.' },
  ],
  thanks: 'You helped make the best science fair ever!',
  reward: { coins: 50, items: [['cupcake', 2]], friendship: 10 },
});
Adventures.register({
  id: 'graduation', giver: 'cheerilee', chapter: 3, icon: '\u{1F393}', title: 'Graduation Day',
  ask: 'My students are growing up! Princess Celestia will hand out the stars at graduation. Will you help me get ready?',
  steps: [
    { do: 'meet', who: 'celestia', say: 'Let us invite Princess Celestia.', hi: 'I would be honoured to come!' },
    { do: 'meet', who: 'scootaloo', say: 'Scootaloo is helping too.', hi: 'I get to help? Cool!' },
    { do: 'go', to: 'meadows', say: 'The party is in the meadow.' },
    { do: 'find', look: 'star', count: [5, 5], say: 'The gold stars blew away! Find all five.', got: ['One!', 'Two!', 'Three!', 'Four!', 'Five! All here!'] },
    { do: 'use', look: 'stage', by: 'celestia', say: 'Now, the stars for every student.', act: 'A gold star for each of you!' },
    { do: 'choose', q: 'Cheerilee has one star left. Who gets it?', options: [
      { label: '\u{1F34E} Cheerilee!', by: 'celestia', say: 'Yes! The best teacher gets a star too!' },
      { label: '\u{1F64B} Me!', by: 'scootaloo', say: 'You helped the most. You earned it!', gift: ['ribbon_blue', 1] }] },
    { do: 'home', say: 'What a big year! Let us go home.' },
  ],
  thanks: 'You are the best helper a teacher could ask for. You finished my story!',
  reward: { coins: 75, items: [['cake_slice', 3]], friendship: 14 },
});

// ---- Trixie: The Great and Powerful Comeback ----
Adventures.register({
  id: 'runaway_rabbit', giver: 'trixie', chapter: 2, icon: '\u{1F407}', title: 'The Runaway Rabbit',
  ask: 'Trixie\u2019s show rabbit hopped away! Derpy saw it from the sky. Will you help Trixie find it?',
  steps: [
    { do: 'meet', who: 'derpy', say: 'Derpy saw where it went!', hi: 'It hopped to the Orchard! Hop hop!' },
    { do: 'go', to: 'orchard', say: 'To the Orchard! Trixie leads the way!' },
    { do: 'find', look: 'carrot', count: [4, 5], say: 'Rabbits love carrots. Gather some to make a trail!', got: ['A carrot!', 'Crunch!', 'Orange!', 'Yum!', 'One more!'] },
    { do: 'use', look: 'hat', by: 'trixie', say: 'Now, the magic hat!', act: 'Abra-ca-carrot! The rabbit hops in!' },
    { do: 'choose', q: 'The rabbit needs a name. What is it?', options: [
      { label: '\u{1F955} Carrot', by: 'trixie', say: 'Carrot! The Great and Powerful Carrot!' },
      { label: '\u2728 Sparkles', by: 'derpy', say: 'Sparkles! I love it!' }] },
    { do: 'home', say: 'Trixie and her rabbit are going home!' },
  ],
  thanks: 'Trixie thanks you. Even the rabbit thanks you!',
  reward: { coins: 55, items: [['carrot', 6]], friendship: 10 },
});
Adventures.register({
  id: 'biggest_show', giver: 'trixie', chapter: 3, icon: '\u{1F3AA}', title: 'The Biggest Show Ever',
  ask: 'Trixie will do the biggest show ever, and everypony is invited! Will you be Trixie\u2019s star helper?',
  steps: [
    { do: 'meet', who: 'starlight_glimmer', say: 'Starlight must see this.', hi: 'Your biggest show? I would not miss it!' },
    { do: 'meet', who: 'celestia', say: 'And a princess, of course!', hi: 'I love a good show!' },
    { do: 'go', to: 'meadows', say: 'The stage will be in the meadow.' },
    { do: 'find', look: 'balloon', count: [4, 5], say: 'The show balloons floated off! Catch them!', got: ['A red one!', 'A blue one!', 'A pink one!', 'A gold one!', 'Got it!'] },
    { do: 'use', look: 'stage', by: 'trixie', say: 'Places, everypony!', act: 'Behold! Fireworks! Ta-daaa!' },
    { do: 'choose', q: 'Trixie asks: was the show great and powerful?', options: [
      { label: '\u{1F44F} The best show ever!', by: 'trixie', say: 'Trixie knew it! Thank you, thank you!' },
      { label: '\u{1F49B} You were kind, too', by: 'starlight_glimmer', say: 'Kind AND great. That is the real magic.' }] },
    { do: 'home', say: 'The Great and Powerful Trixie bows. Home we go!' },
  ],
  thanks: 'Trixie could not have done it without you. You finished Trixie\u2019s story!',
  reward: { coins: 80, items: [['cape_star', 1]], friendship: 14 },
});

// ---- Starlight Glimmer: Friendship Lessons ----
Adventures.register({
  id: 'friendship_map', giver: 'starlight_glimmer', chapter: 2, icon: '\u{1F5FA}\uFE0F', title: 'The Friendship Map',
  ask: 'My magic friendship map broke into pieces! Trixie says she can help. Will you come too?',
  steps: [
    { do: 'meet', who: 'trixie', say: 'Let us get Trixie.', hi: 'The Great and Powerful Trixie will find every piece!' },
    { do: 'go', to: 'mushroom', say: 'The pieces flew to the Mushroom Kingdom.' },
    { do: 'shoo', foe: 'slime', count: [2, 3], by: 'trixie', say: 'Slimes are sitting on the pieces! Shoo!' },
    { do: 'find', look: 'shard', count: [4, 4], say: 'Now find the map pieces.', got: ['A piece!', 'Another!', 'It glows!', 'The last piece!'] },
    { do: 'use', look: 'maptable', by: 'starlight_glimmer', say: 'Let us put it back together.', act: 'Friendship map, come back!' },
    { do: 'choose', q: 'The map shows a friend who needs help. Who?', options: [
      { label: '\u{1F34E} Applejack', by: 'starlight_glimmer', say: 'We will visit her soon!' },
      { label: '\u{1F319} Luna', by: 'trixie', say: 'A princess needs Trixie? Of course!' }] },
    { do: 'home', say: 'The map works again. Let us go home.' },
  ],
  thanks: 'Thank you for helping me fix my map, and for being my friend.',
  reward: { coins: 55, items: [['berry_tart', 2]], friendship: 10 },
});
Adventures.register({
  id: 'friendship_lesson', giver: 'starlight_glimmer', chapter: 3, icon: '\u{1F49E}', title: 'Starlight\u2019s Lesson',
  ask: 'Scootaloo and Sweetie Belle had a fight. Will you help me teach them a friendship lesson?',
  steps: [
    { do: 'meet', who: 'scootaloo', say: 'First Scootaloo.', hi: 'Hmph. I\u2019m not talking to Sweetie Belle.' },
    { do: 'meet', who: 'sweetie_belle', say: 'Now Sweetie Belle.', hi: 'Hmph. I\u2019m not talking to Scootaloo.' },
    { do: 'go', to: 'meadows', say: 'Let us go to the meadow, all together.' },
    { do: 'find', look: 'flower', count: [4, 4], say: 'Let us pick flowers. Everypony helps!', got: ['A pretty one!', 'For you!', 'Share it!', 'Together!'] },
    { do: 'shoo', foe: 'slime', count: [2, 2], by: 'scootaloo', say: 'Slimes! Sweetie Belle, let\u2019s shoo them together!' },
    { do: 'choose', q: 'What should Scootaloo and Sweetie Belle say?', options: [
      { label: '\u{1F49B} Sorry', by: 'sweetie_belle', say: 'I\u2019m sorry. Friends?' },
      { label: '\u{1F917} Hug!', by: 'scootaloo', say: 'Okay, okay. Hug! Best friends!' }] },
    { do: 'home', say: 'Friends again! Lesson learned. Let us go home.' },
  ],
  thanks: 'You helped them be friends again. You finished my story!',
  reward: { coins: 75, items: [['dress_star', 1]], friendship: 14 },
});

// ---- Zecora: Secrets of the Forest ----
Adventures.register({
  id: 'sick_tree', giver: 'zecora', chapter: 2, icon: '\u{1F333}', title: 'The Sick Old Tree',
  ask: 'The oldest apple tree is sick, it is true. Applejack is worried, and I am too. Will you help?',
  steps: [
    { do: 'meet', who: 'applejack', say: 'To Applejack, who loves that tree.', hi: 'You can help our old tree? Thank you kindly!' },
    { do: 'go', to: 'meadows', say: 'Healing herbs in the meadow grow. Follow me, I know where to go.' },
    { do: 'find', look: 'herb', count: [4, 4], say: 'The green ones with leaves of three, pick them please, for the tree.', got: ['An herb!', 'Smells fresh!', 'A green one!', 'The last one!'] },
    { do: 'go', to: 'orchard', by: 'applejack', say: 'Now, to the Orchard!' },
    { do: 'use', look: 'tree', by: 'zecora', say: 'Now the potion on the roots we pour.', act: 'Grow strong, old tree, forevermore!' },
    { do: 'choose', q: 'The tree is happy! What should we do?', options: [
      { label: '\u{1F917} Hug the tree', by: 'applejack', say: 'Aw, I love you, old tree!' },
      { label: '\u{1F34E} Pick an apple', by: 'zecora', say: 'A gift of thanks it gives to you!', gift: ['golden_apple', 1] }] },
    { do: 'home', say: 'The tree is well, our work is done. Let us go home, everyone.' },
  ],
  thanks: 'The tree will grow for years to come, thanks to you, my clever one.',
  reward: { coins: 55, items: [['apple', 6]], friendship: 10 },
});
Adventures.register({
  id: 'mask_festival', giver: 'zecora', chapter: 3, icon: '\u{1F3AD}', title: 'The Mask Festival',
  ask: 'In my homeland we dance with masks so bright. I want a festival here tonight! Will you help me?',
  steps: [
    { do: 'meet', who: 'luna', say: 'Princess Luna loves the night.', hi: 'A night festival? How wonderful!' },
    { do: 'meet', who: 'apple_bloom', say: 'And Apple Bloom, my helper bright.', hi: 'Masks! Can I wear one?' },
    { do: 'go', to: 'mushroom', say: 'The masks I hid where mushrooms grow.' },
    { do: 'find', look: 'mask', count: [4, 4], say: 'Find the masks, one, two, three, four!', got: ['A happy mask!', 'A silly mask!', 'A sparkly mask!', 'A moon mask!'] },
    { do: 'use', look: 'drum', by: 'zecora', say: 'Now the drum, and now we dance!', act: 'Boom, boom, boom! Everypony dance!' },
    { do: 'choose', q: 'Which mask will you wear?', options: [
      { label: '\u{1F60A} The happy mask', by: 'apple_bloom', say: 'You look so happy!' },
      { label: '\u{1F319} The moon mask', by: 'luna', say: 'Just like me!' }] },
    { do: 'home', say: 'The festival was full of fun. Now let us go home, everyone.' },
  ],
  thanks: 'My story ends, but friendship stays. Thank you, friend, for all our days!',
  reward: { coins: 80, items: [['lasso_flower', 1]], friendship: 14 },
});

// ---- Derpy: Special Delivery ----
Adventures.register({
  id: 'muffin_mixup', giver: 'derpy', chapter: 2, icon: '\u{1F9C1}', title: 'The Muffin Mix-up',
  ask: 'I was taking muffins to the baker, and I dropped them all over the Orchard. Oops! Help me?',
  steps: [
    { do: 'meet', who: 'baker', say: 'Let us tell the baker first.', hi: 'My muffins! Oh dear. I will come too.' },
    { do: 'go', to: 'orchard', say: 'This way! I think...' },
    { do: 'find', look: 'muffin', count: [5, 6], say: 'Muffins! Pick them up!', got: ['A muffin!', 'Still warm!', 'Blueberry!', 'Yum!', 'Not squished!', 'One more!'] },
    { do: 'shoo', foe: 'bat', count: [2, 2], say: 'Bats want our muffins! Shoo!' },
    { do: 'use', look: 'basket', by: 'baker', say: 'Into the basket they go.', act: 'All safe and sound!' },
    { do: 'choose', q: 'There is one extra muffin. Who gets it?', options: [
      { label: '\u{1F9C1} Derpy!', by: 'derpy', say: 'For me? Muffins are my favourite!' },
      { label: '\u{1F60B} Me!', by: 'baker', say: 'Of course! Here you go.', gift: ['blueberry_muffin', 1] }] },
    { do: 'home', say: 'Muffins delivered! Let us go home.' },
  ],
  thanks: 'You saved the muffins! You are a muffin hero!',
  reward: { coins: 50, items: [['blueberry_muffin', 3]], friendship: 10 },
});
Adventures.register({
  id: 'derpy_big_day', giver: 'derpy', chapter: 3, icon: '\u{1F3C5}', title: 'Derpy\u2019s Big Day',
  ask: 'Princess Celestia says I am Best Mail Pony! There is a party, but I lost my medal already. Help?',
  steps: [
    { do: 'meet', who: 'celestia', say: 'Let us tell Princess Celestia.', hi: 'Do not worry, Derpy. We will find it.' },
    { do: 'go', to: 'meadows', say: 'I flew over the meadow. It fell there!' },
    { do: 'find', look: 'letter', count: [4, 4], say: 'Thank-you letters from everypony fell out too! Find them.', got: ['From Cheerilee!', 'From Trixie!', 'From Luna!', 'From the baker!'] },
    { do: 'use', look: 'medal', by: 'celestia', say: 'And here is the medal! Derpy, come here.', act: 'For the best mail pony ever!' },
    { do: 'choose', q: 'Derpy wants to say something. What?', options: [
      { label: '\u{1F4EE} I love my job!', by: 'derpy', say: 'I love delivering mail to all of you!' },
      { label: '\u{1F49B} Thank you, friends!', by: 'derpy', say: 'I could not do it without my friends!' }] },
    { do: 'home', say: 'Best day ever! Let us go home.' },
  ],
  thanks: 'You made my big day perfect. You finished my story! Wheee!',
  reward: { coins: 75, items: [['lasso_star', 1]], friendship: 14 },
});

// ---- Applejack: The Apple Family Farm ----
Adventures.register({
  id: 'big_storm', giver: 'applejack', chapter: 2, icon: '\u26C8\uFE0F', title: 'After the Big Storm',
  ask: 'A big storm knocked our fences down, and the planks blew all over. Big Mac and I could use a hoof!',
  steps: [
    { do: 'meet', who: 'big_mac', say: 'Big Mac, bring the hammer!', hi: 'Eeyup.' },
    { do: 'go', to: 'orchard', say: 'The planks blew into the trees.' },
    { do: 'find', look: 'plank', count: [5, 5], say: 'Gather up the planks!', got: ['One plank!', 'Two!', 'Three!', 'Four!', 'Five!'] },
    { do: 'use', look: 'fence', by: 'big_mac', say: 'Big Mac, fix that fence!', act: 'Bang, bang, bang! All fixed.' },
    { do: 'choose', q: 'What colour should we paint the fence?', options: [
      { label: '\u2764\uFE0F Red like apples', by: 'applejack', say: 'Red! Like a big ol\u2019 apple!' },
      { label: '\u{1F90D} White and clean', by: 'big_mac', say: 'Eeyup. White.' }] },
    { do: 'home', say: 'Good work, partner. Let\u2019s head home.' },
  ],
  thanks: 'Our farm\u2019s safe again. You\u2019re family now!',
  reward: { coins: 55, items: [['apple_pie', 1]], friendship: 10 },
});
Adventures.register({
  id: 'family_reunion', giver: 'applejack', chapter: 3, icon: '\u{1F468}\u200D\u{1F469}\u200D\u{1F467}', title: 'The Apple Family Reunion',
  ask: 'It\u2019s the Apple Family Reunion, and you\u2019re invited! Help me set up the biggest picnic ever?',
  steps: [
    { do: 'meet', who: 'granny_smith', say: 'Granny first. She\u2019s the guest of honour.', hi: 'A reunion! Oh, I do love a reunion!' },
    { do: 'meet', who: 'apple_bloom', say: 'Now my little sister.', hi: 'Picnic! I\u2019ll help!' },
    { do: 'go', to: 'meadows', say: 'The picnic is in the big meadow.' },
    { do: 'find', look: 'apple', count: [5, 6], say: 'Every apple counts! Gather them for the pies.', got: ['An apple!', 'A big one!', 'A shiny one!', 'For the pie!', 'Yum!', 'One more!'] },
    { do: 'use', look: 'table', by: 'granny_smith', say: 'Set the table, sugarcube!', act: 'Pies for everypony!' },
    { do: 'choose', q: 'Granny asks: will you be part of the Apple family?', options: [
      { label: '\u{1F34E} Yes!', by: 'applejack', say: 'Welcome to the family, cousin!' },
      { label: '\u{1F917} Always!', by: 'granny_smith', say: 'Then you get the first slice!', gift: ['apple_pie', 1] }] },
    { do: 'home', say: 'Best reunion yet. Let\u2019s head home.' },
  ],
  thanks: 'You\u2019re an honorary Apple now. You finished my story, partner!',
  reward: { coins: 80, items: [['golden_apple', 2]], friendship: 14 },
});

// ---- Apple Bloom: The Cutie Mark Quest ----
Adventures.register({
  id: 'crusader_potion', giver: 'apple_bloom', chapter: 2, icon: '\u2697\uFE0F', title: 'Crusaders, Potion Makers!',
  ask: 'Maybe my special talent is potions! Zecora said she\u2019d teach me. Will you come?',
  steps: [
    { do: 'go', to: 'zecora', say: 'To Zecora\u2019s hut!' },
    { do: 'meet', who: 'zecora', say: 'Hi, Zecora!', hi: 'A potion you wish to make, young one? Then let our lesson be begun!' },
    { do: 'find', look: 'berry', count: [4, 4], say: 'We need berries for the potion!', got: ['A red one!', 'A blue one!', 'A big one!', 'Got \u2019em all!'] },
    { do: 'use', look: 'cauldron', by: 'apple_bloom', say: 'Now I stir it!', act: 'Stir, stir, stir... POOF! Purple smoke!' },
    { do: 'choose', q: 'Did Apple Bloom get her cutie mark?', options: [
      { label: '\u{1F50D} Let\u2019s look!', by: 'apple_bloom', say: 'Aw, not yet. But that was fun!' },
      { label: '\u{1F49B} Keep trying!', by: 'zecora', say: 'Your talent will come, wait and see. Keep trying, little one, and you will be free!' }] },
    { do: 'home', say: 'Thanks, Zecora! Let\u2019s go home.' },
  ],
  thanks: 'No cutie mark yet, but I learned a lot. Thanks for comin\u2019!',
  reward: { coins: 55, items: [['honey_cap', 2]], friendship: 10 },
});
Adventures.register({
  id: 'cutie_mark', giver: 'apple_bloom', chapter: 3, icon: '\u{1F31F}', title: 'Apple Bloom\u2019s Cutie Mark',
  ask: 'I wanna build a big sign for our clubhouse, all by myself! Will you and Applejack help me find the stuff?',
  steps: [
    { do: 'meet', who: 'applejack', say: 'Applejack!', hi: 'Buildin\u2019 a sign? I\u2019m proud of ya, sis!' },
    { do: 'meet', who: 'scootaloo', say: 'Scootaloo too!', hi: 'A clubhouse sign? Awesome!' },
    { do: 'go', to: 'orchard', say: 'The best wood is in the Orchard.' },
    { do: 'find', look: 'plank', count: [4, 4], say: 'Find nice planks!', got: ['A good one!', 'Smooth!', 'Strong!', 'Perfect!'] },
    { do: 'use', look: 'sign', by: 'apple_bloom', say: 'I can do this. I know I can!', act: 'Hammer, saw, paint... DONE! And look!' },
    { do: 'choose', q: 'Apple Bloom\u2019s flank is glowing! What do you say?', options: [
      { label: '\u{1F389} You got it!', by: 'apple_bloom', say: 'MY CUTIE MARK! I\u2019m good at buildin\u2019 and fixin\u2019!' },
      { label: '\u{1F49B} I knew you could!', by: 'applejack', say: 'That\u2019s my sister!' }] },
    { do: 'home', say: 'I gotta show Granny! Let\u2019s go home!' },
  ],
  thanks: 'I got my cutie mark, and you were there! You finished my story!',
  reward: { coins: 80, items: [['dress_flower', 1]], friendship: 14 },
});

// ---- Big McIntosh: The Quiet Giant ----
Adventures.register({
  id: 'big_mac_song', giver: 'big_mac', chapter: 2, icon: '\u{1F3B6}', title: 'Big Mac\u2019s Song',
  ask: '...I wanna sing. In the choir. Sweetie Belle can help. You too?',
  steps: [
    { do: 'meet', who: 'sweetie_belle', say: 'Sweetie Belle.', hi: 'You want to SING? Yay! I\u2019ll teach you!' },
    { do: 'go', to: 'meadows', say: 'Meadow. Quiet there.' },
    { do: 'find', look: 'bell', count: [4, 4], say: 'Find the music bells! We need them to practise.', got: ['Ding!', 'Dong!', 'Ting!', 'Ding dong!'] },
    { do: 'use', look: 'stage', by: 'big_mac', say: 'Here goes.', act: '\u266A Eeee-yuuuup! \u266A' },
    { do: 'choose', q: 'Big Mac sang so deep and low! What do you say?', options: [
      { label: '\u{1F44F} Beautiful!', by: 'big_mac', say: '...Thank ya.' },
      { label: '\u{1F3A4} Sing again!', by: 'sweetie_belle', say: 'Encore! Encore!' }] },
    { do: 'home', say: 'Home.' },
  ],
  thanks: 'Thank ya. Felt good to sing.',
  reward: { coins: 50, items: [['carrot_cake', 1]], friendship: 10 },
});
Adventures.register({
  id: 'heavy_rock', giver: 'big_mac', chapter: 3, icon: '\u{1FAA8}', title: 'The Giant Rock',
  ask: 'Big rock on the road. Ponies can\u2019t get by. Need help. And friends.',
  steps: [
    { do: 'meet', who: 'applejack', say: 'Applejack.', hi: 'A rock on the road? Let\u2019s move it together!' },
    { do: 'meet', who: 'derpy', say: 'Derpy.', hi: 'I can push from the sky!' },
    { do: 'go', to: 'orchard', say: 'Orchard road.' },
    { do: 'shoo', foe: 'slime', count: [2, 3], by: 'applejack', say: 'Slimes are hidin\u2019 under the rock! Shoo!' },
    { do: 'find', look: 'rock', count: [4, 4], say: 'Little rocks first. Move \u2019em.', got: ['Heavy!', 'Moved!', 'Another!', 'Done!'] },
    { do: 'use', look: 'boulder', by: 'big_mac', say: 'Now the big one. Together.', act: 'Heave... HO! It rolls away!' },
    { do: 'choose', q: 'Big Mac is smiling! What do you say?', options: [
      { label: '\u{1F4AA} You\u2019re strong!', by: 'big_mac', say: 'Couldn\u2019t do it alone.' },
      { label: '\u{1F91D} Teamwork!', by: 'applejack', say: 'That\u2019s what family\u2019s for!' }] },
    { do: 'home', say: 'Home. Eeyup.' },
  ],
  thanks: 'You finished my story. Means a lot. Eeyup.',
  reward: { coins: 75, items: [['apple_cider', 3]], friendship: 14 },
});

// ---- Granny Smith: Granny's Tales ----
Adventures.register({
  id: 'zap_apples', giver: 'granny_smith', chapter: 2, icon: '\u26A1', title: 'The Zap Apple Tale',
  ask: 'When I was little, there were magic zap apples in the Orchard. Apple Bloom wants to see one. Shall we look?',
  steps: [
    { do: 'meet', who: 'apple_bloom', say: 'Fetch Apple Bloom, would ya?', hi: 'Magic apples?! Let\u2019s go!' },
    { do: 'go', to: 'orchard', say: 'The old trees, deep in the Orchard.' },
    { do: 'find', look: 'golden', count: [3, 4], say: 'Look for apples that sparkle like lightning!', got: ['Zap!', 'It tickles!', 'So shiny!', 'Zappy!'] },
    { do: 'shoo', foe: 'bat', count: [2, 2], by: 'apple_bloom', say: 'Bats love zap apples too! Shoo!' },
    { do: 'choose', q: 'What should we make with the zap apples?', options: [
      { label: '\u{1F36F} Zap apple jam', by: 'granny_smith', say: 'Jam! Just like my mama made!' },
      { label: '\u{1F967} Zap apple pie', by: 'apple_bloom', say: 'A zappy pie! Yum!' }] },
    { do: 'home', say: 'Back home before my knees complain.' },
  ],
  thanks: 'Just like the old days. Thank ya, dearie.',
  reward: { coins: 50, items: [['golden_apple', 1]], friendship: 10 },
});
Adventures.register({
  id: 'granny_old_friend', giver: 'granny_smith', chapter: 3, icon: '\u{1FAD6}', title: 'Granny\u2019s Old Friend',
  ask: 'Did you know Princess Celestia and I were friends when I was a filly? I\u2019d love to have tea with her again. Help an old mare?',
  steps: [
    { do: 'meet', who: 'applejack', say: 'Applejack will walk with me.', hi: 'Tea with the princess? Granny, you never said!' },
    { do: 'go', to: 'celestia', by: 'applejack', say: 'To the princess, nice and slow.' },
    { do: 'meet', who: 'celestia', say: 'There she is!', hi: 'Granny Smith! It has been so long, my old friend!' },
    { do: 'find', look: 'flower', count: [4, 4], say: 'Flowers for the tea table. Pick some pretty ones!', got: ['Pretty!', 'Smells sweet!', 'A pink one!', 'Lovely!'] },
    { do: 'use', look: 'table', by: 'celestia', say: 'Let us sit down.', act: 'Tea for old friends, and new ones.' },
    { do: 'choose', q: 'Which story should Granny tell?', options: [
      { label: '\u{1F34E} The first apple tree', by: 'granny_smith', say: 'I planted the very first one, you know!' },
      { label: '\u2600\uFE0F Meeting Celestia', by: 'celestia', say: 'She shared her apple with me. I never forgot.' }] },
    { do: 'home', say: 'What a lovely day. Home now.' },
  ],
  thanks: 'Old friends are the best kind. And now you\u2019re one too. You finished my story!',
  reward: { coins: 75, items: [['apple_pie', 2], ['hot_cocoa', 2]], friendship: 14 },
});

// ---- Scootaloo: Wings of Courage ----
Adventures.register({
  id: 'first_flight', giver: 'scootaloo', chapter: 2, icon: '\u{1FAB6}', title: 'Scootaloo\u2019s First Flight',
  ask: 'I wanna fly! Derpy said she\u2019d give me a lesson. Come watch?',
  steps: [
    { do: 'meet', who: 'derpy', say: 'Derpy! Lesson time!', hi: 'Flying lesson! Flap flap!' },
    { do: 'go', to: 'meadows', say: 'The windy hill!' },
    { do: 'find', look: 'feather', count: [4, 4], say: 'Find lucky feathers! Derpy says they help.', got: ['Lucky!', 'Soft!', 'So light!', 'Got them all!'] },
    { do: 'use', look: 'ramp', by: 'scootaloo', say: 'Okay. Flap, flap, flap...', act: 'I\u2019m... I\u2019m hovering! A little bit!' },
    { do: 'choose', q: 'Scootaloo flew a tiny bit! What do you say?', options: [
      { label: '\u{1F389} You flew!', by: 'scootaloo', say: 'I DID! I really did!' },
      { label: '\u{1F4AA} Keep practising!', by: 'derpy', say: 'Every day a little higher!' }] },
    { do: 'home', say: 'Best lesson ever! Let\u2019s go home.' },
  ],
  thanks: 'I flew! Well, a little. You saw it! Thanks!',
  reward: { coins: 50, items: [['feather', 3]], friendship: 10 },
});
Adventures.register({
  id: 'brave_scootaloo', giver: 'scootaloo', chapter: 3, icon: '\u{1F525}', title: 'Brave Scootaloo',
  ask: 'Don\u2019t tell anypony... I\u2019m scared of the dark. Princess Luna said she\u2019d help me. Will you come too?',
  steps: [
    { do: 'meet', who: 'luna', say: 'Princess Luna!', hi: 'Being scared is all right. Let us be brave together.' },
    { do: 'go', to: 'mushroom', by: 'luna', say: 'The Mushroom Kingdom glows at night. Come.' },
    { do: 'find', look: 'firefly', count: [4, 5], say: 'Catch fireflies for a little light.', got: ['A light!', 'Blink!', 'Not so dark now!', 'Glowy!', 'I\u2019m brave!'] },
    { do: 'shoo', foe: 'slime', count: [2, 2], by: 'scootaloo', say: 'I\u2019m not scared of you! Shoo!' },
    { do: 'use', look: 'campfire', by: 'luna', say: 'A campfire, and a story.', act: 'Once upon a time, a brave little pony...' },
    { do: 'choose', q: 'Is Scootaloo still scared of the dark?', options: [
      { label: '\u2B50 Not anymore!', by: 'scootaloo', say: 'Nope! The dark is full of stars!' },
      { label: '\u{1F49B} A little, but brave', by: 'luna', say: 'That is what brave means.' }] },
    { do: 'home', say: 'Let\u2019s go home. I\u2019m not scared!' },
  ],
  thanks: 'I was brave! You finished my story. You\u2019re the coolest!',
  reward: { coins: 75, items: [['lasso_candy', 1]], friendship: 14 },
});

// ---- Sweetie Belle: Sweetie's Song ----
Adventures.register({
  id: 'costume_show', giver: 'sweetie_belle', chapter: 2, icon: '\u{1F380}', title: 'The Costume Show',
  ask: 'I want to make costumes for our play! Starlight knows sewing magic. Will you help find the ribbons?',
  steps: [
    { do: 'meet', who: 'starlight_glimmer', say: 'Starlight!', hi: 'Sewing magic? I can do that!' },
    { do: 'go', to: 'orchard', say: 'The ribbons blew into the Orchard!' },
    { do: 'find', look: 'ribbon', count: [4, 5], say: 'Find the ribbons!', got: ['Pink!', 'Purple!', 'Sparkly!', 'Blue!', 'Gold!'] },
    { do: 'use', look: 'sewing', by: 'starlight_glimmer', say: 'Now the magic needle.', act: 'Stitch, stitch, sparkle!' },
    { do: 'choose', q: 'What costume should Sweetie Belle wear?', options: [
      { label: '\u{1F451} A princess', by: 'sweetie_belle', say: 'Princess Sweetie Belle! La la!' },
      { label: '\u{1F409} A dragon', by: 'sweetie_belle', say: 'ROAR! A cute dragon!' }] },
    { do: 'home', say: 'Costumes done! Let\u2019s go home.' },
  ],
  thanks: 'The costumes are perfect! Thank you!',
  reward: { coins: 50, items: [['berry_tart', 2]], friendship: 10 },
});
Adventures.register({
  id: 'sweetie_concert', giver: 'sweetie_belle', chapter: 3, icon: '\u{1F3A4}', title: 'Sweetie Belle\u2019s Concert',
  ask: 'I\u2019m giving my very own concert! Big Mac and Cheerilee are coming. Will you help me get ready?',
  steps: [
    { do: 'meet', who: 'big_mac', say: 'Big Mac sings with me!', hi: 'Eeyup. Ready.' },
    { do: 'meet', who: 'cheerilee', say: 'Cheerilee brings the class!', hi: 'We will cheer the loudest!' },
    { do: 'go', to: 'meadows', say: 'The concert is in the meadow!' },
    { do: 'find', look: 'balloon', count: [4, 4], say: 'Catch the concert balloons!', got: ['Pop!', 'Up!', 'So pretty!', 'All here!'] },
    { do: 'use', look: 'stage', by: 'sweetie_belle', say: 'Here I go...', act: '\u266A La la la, friends forever! \u266A' },
    { do: 'choose', q: 'Everypony is clapping! What do you do?', options: [
      { label: '\u{1F44F} Clap and cheer!', by: 'cheerilee', say: 'Bravo, Sweetie Belle!' },
      { label: '\u{1F3A4} Sing along!', by: 'big_mac', say: 'Eee-yup! \u266A' }] },
    { do: 'home', say: 'My best day ever! Let\u2019s go home!' },
  ],
  thanks: 'My very own concert! You finished my story! I love you, friend!',
  reward: { coins: 75, items: [['dress_flower', 1]], friendship: 14 },
});

/* What the things lying about look like (an emoji, drawn glowing on the ground) and what they are called on the adventure card.
 * A thing to USE has a second picture for once it is used. */
Adventures.LOOKS = Object.freeze({
  sunstone: ['\u{1F31F}', 'sunstones', '#ffd24a'], firefly: ['\u2728', 'fireflies', '#fff27a'], leaf: ['\u{1F341}', 'leaves', '#ff9b4a'], star: ['\u2B50', 'stars', '#ffe36a'],
  apple: ['\u{1F34E}', 'apples', '#ff6a5a'], mushroom: ['\u{1F344}', 'glowing mushrooms', '#c9a0ff'], letter: ['\u2709\uFE0F', 'letters', '#bfe4ff'], map: ['\u{1F4DC}', 'map pieces', '#f2d08a'],
  lamb: ['\u{1F411}', 'lambs', '#ffffff'], golden: ['\u{1F34F}', 'golden apples', '#ffd24a'], berry: ['\u{1F353}', 'berries', '#ff7aa8'], flag: ['\u{1F6A9}', 'flags', '#ff7a7a'],
  bell: ['\u{1F514}', 'bells', '#ffd24a'], sunflower: ['\u{1F33B}', 'sunflowers', '#ffd24a'], dream: ['\u{1F4AD}', 'dream bubbles', '#b8f0ff'], seed: ['\u{1F331}', 'moon seeds', '#9affc8'],
  crystal: ['\u{1F48E}', 'crystals', '#8fe6ff'], carrot: ['\u{1F955}', 'carrots', '#ffa04a'], balloon: ['\u{1F388}', 'balloons', '#ff8ab4'], shard: ['\u{1F537}', 'map pieces', '#8fb8ff'],
  flower: ['\u{1F337}', 'flowers', '#ff9ad5'], herb: ['\u{1F33F}', 'herbs', '#8affa0'], mask: ['\u{1F3AD}', 'masks', '#ffb0ff'], muffin: ['\u{1F9C1}', 'muffins', '#ffc48a'],
  plank: ['\u{1FAB5}', 'planks', '#d9a066'], rock: ['\u{1FAA8}', 'rocks', '#c8c8c8'], feather: ['\u{1FAB6}', 'feathers', '#ffffff'], ribbon: ['\u{1F380}', 'ribbons', '#ff8ad0'],
  // things to use: [picture, name, glow, picture once used]
  pedestal: ['\u{1F5FF}', 'the old stone', '#ffd24a', '\u2600\uFE0F'], lantern: ['\u{1F3EE}', 'the lantern', '#ffcf6a', '\u{1F4A1}'], stage: ['\u{1F3AA}', 'the stage', '#ff9ad5', '\u{1F389}'],
  cauldron: ['\u{1FAD5}', 'the cauldron', '#a0ff9a', '\u{1F9EA}'], dig: ['\u274C', 'the X', '#ffd24a', '\u{1F48E}'], ramp: ['\u{1F6DD}', 'the ramp', '#8fe6ff', '\u{1F3C6}'],
  sundial: ['\u{1F552}', 'the sundial', '#ffd24a', '\u{1F31E}'], garden: ['\u{1FAB4}', 'the garden', '#9affc8', '\u{1F33A}'], volcano: ['\u{1F30B}', 'the volcano', '#ff9a6a', '\u{1F386}'],
  hat: ['\u{1F3A9}', 'the magic hat', '#c9a0ff', '\u{1F407}'], maptable: ['\u{1F5FA}\uFE0F', 'the map table', '#8fb8ff', '\u2728'], tree: ['\u{1F333}', 'the old tree', '#8affa0', '\u{1F34E}'],
  drum: ['\u{1FA98}', 'the drum', '#ffb06a', '\u{1F483}'], basket: ['\u{1F9FA}', 'the basket', '#ffc48a', '\u{1F9C1}'], medal: ['\u{1F3C5}', 'the medal', '#ffd24a', '\u{1F3C5}'],
  fence: ['\u{1F6A7}', 'the fence', '#d9a066', '\u2705'], table: ['\u{1F9FA}', 'the picnic table', '#ffc48a', '\u{1F967}'], sign: ['\u{1FAA7}', 'the sign', '#d9a066', '\u{1F31F}'],
  boulder: ['\u{1FAA8}', 'the giant rock', '#c8c8c8', '\u{1F4A8}'], campfire: ['\u{1FAB5}', 'the campfire', '#ffa04a', '\u{1F525}'], sewing: ['\u{1F9F5}', 'the sewing box', '#ff8ad0', '\u{1F457}'],
});

/* Spike's story: he comes to find YOU (shared/spikeVisits.js), so his adventures start wherever you are and end there. */
Adventures.register({
  id: 'spike_gems', giver: 'spike', chapter: 1, icon: '\u{1F48E}', title: 'The Gem Snack Hunt',
  ask: 'Hi! I\u2019m Spike! I\u2019m so hungry. Dragons eat gems! Can you help me find some?',
  steps: [
    { do: 'meet', who: 'apple_bloom', say: 'Apple Bloom knows where the gems are! Let\u2019s ask her.', hi: 'Gems? Ah know a spot! Come on, y\u2019all!' },
    { do: 'go', to: 'meadows', say: 'Gems like to hide in the meadows. Let\u2019s go!' },
    { do: 'find', look: 'crystal', count: [4, 5], say: 'Shiny gems! Walk into them to pick them up!', got: ['A red gem!', 'A blue gem!', 'A green gem!', 'A purple one! My favourite!', 'Sparkly!'] },
    { do: 'shoo', foe: 'bat', count: [2, 3], by: 'apple_bloom', say: 'Bats! They want Spike\u2019s gems! Shoo, bats, shoo!' },
    { do: 'choose', q: 'Spike has lots of gems now. What should he do?', options: [
      { label: '\u{1F60B} Eat one!', by: 'spike', say: 'Crunch crunch! Yum! Tastes like sparkles!' },
      { label: '\u{1F381} Share one', by: 'spike', say: 'Sharing is the best! Here, this one is for you!', gift: ['crystal_apple', 1] }] },
    { do: 'home', say: 'My tummy is happy. Thank you!' },
  ],
  thanks: 'You are the best gem finder ever! Come find me again! I mean, I\u2019ll find you!',
  reward: { coins: 40, items: [['sugar_cookie', 2]], friendship: 10 },
});

Adventures.register({
  id: 'spike_letter', giver: 'spike', chapter: 2, icon: '\u2709\uFE0F', title: 'The Windy Letter',
  ask: 'Oh no! I was writing a letter to Princess Celestia and the wind blew it away! Help me find the pages?',
  steps: [
    { do: 'find', look: 'letter', count: [3, 3], say: 'The pages flew everywhere! Find all three!', got: ['Page one!', 'Page two!', 'Page three! All done!'] },
    { do: 'meet', who: 'celestia', say: 'Now we give it to Princess Celestia. Follow me!', hi: 'A letter for me? How lovely, Spike!' },
    { do: 'choose', q: 'How should Spike sign the letter?', options: [
      { label: '\u2764\uFE0F With a heart', by: 'celestia', say: 'A heart! That is the nicest way to sign a letter.' },
      { label: '\u{1F525} With a puff of fire', by: 'spike', say: 'Fwoosh! A little green flame. It smells like toast!' }] },
    { do: 'home', say: 'Letter delivered! Let\u2019s go back.' },
  ],
  thanks: 'Princess Celestia loved it! I could never have done it without you.',
  reward: { coins: 50, items: [['cupcake', 2]], friendship: 10 },
});

Adventures.register({
  id: 'spike_cake', giver: 'spike', chapter: 3, icon: '\u{1F382}', title: 'A Surprise Cake',
  ask: 'Shh! It is a secret! I want to make a surprise cake for my friends. Will you help me bake it?',
  steps: [
    { do: 'meet', who: 'granny_smith', say: 'Granny Smith is the best baker. She will help us!', hi: 'A surprise cake? Well, ain\u2019t that sweet. Count me in, sugarcube.' },
    { do: 'go', to: 'orchard', say: 'A cake needs berries and apples. To the orchard!' },
    { do: 'find', look: 'berry', count: [3, 4], say: 'Pick the berries! The round, juicy ones!', got: ['A berry!', 'Another berry!', 'So juicy!', 'That\u2019s plenty!'] },
    { do: 'find', look: 'apple', count: [2, 3], say: 'Now some apples! Nice and red!', got: ['An apple!', 'Another apple!', 'Crunchy!'] },
    { do: 'use', look: 'table', by: 'granny_smith', say: 'A table! Time to mix and bake!', act: 'Mix, mix, stir... and Spike bakes it with a tiny puff of dragon fire!' },
    { do: 'choose', q: 'What goes on top of the cake?', options: [
      { label: '\u{1F353} Berries', by: 'spike', say: 'Berries on top! It looks so yummy!' },
      { label: '\u{1F48E} Gems', by: 'spike', say: 'Gems! Wait... ponies don\u2019t eat gems. Sprinkles instead!' }] },
    { do: 'home', say: 'Let\u2019s go and surprise everyone!' },
  ],
  thanks: 'SURPRISE! Everyone loved the cake. You are a super baker, friend!',
  reward: { coins: 60, items: [['cake_slice', 2]], friendship: 12 },
});
