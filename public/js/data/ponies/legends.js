'use strict';
/* DATA - LEGENDARY ponies: named characters (a fan tribute to a certain famous pastel pony show). Each one is a single variety (one coat, one mane, one cutie mark, one name), its own kind of pony,
 * always legendary, never wild and never bred: you meet them through the host's Dev settings (Spawn legendary ponies). They are registered like the hybrids (so they get a power of their own, a
 * skill tree, a collector coin and a Pony Book entry) with `legend: true`, and are added at the END of the variety table so saved ponies keep their numbers (this file loads after hybrids.js).
 *   epithet / quote   the lines their Pony Book card shows         card   the card's look (css custom properties, see .pcard.legend in style.css)
 *   flags             w: wings, h: horn                              trail  1 short, 2 rainbow, 3 grand rainbow trail */
(() => {
const effect = ([kind, value = 0, radius = 0, shape = 'circle', target = 'hostile', duration = 0]) => ({ kind, value, radius, shape, target, duration });
const dmg = (v, r, shape = 'circle') => ['damage', v, r, shape, 'hostile'], heal = (v, r) => ['heal', v, r, 'circle', 'allies'], scare = (r, shape = 'circle') => ['scare', 0, r, shape, 'wild'];
const slow = (v, r, d = 3) => ['slow', v, r, 'circle', 'wild', d], speed = (v, d) => ['speed', v, 0, 'self', 'self', d];

/** L(id, name, kindName, flags, coat, mane, mark, accessory, glow, seed, trail, card, power) */
function L(id, name, kindName, flags, coat, mane, mark, accessory, glow, seed, trail, card, power) {
  const [pn, pd, cd, glyph, color, ...fx] = power, wings = flags.includes('w'), horn = flags.includes('h');
  PonyVariantTable.register({ id, name, biome: null, accessory, glow, coats: [coat], manes: [mane], marks: [mark], names: [name], hybrid: true, legend: true, seed, trail, card });
  PonyKinds.register({ id: 'pony_' + id, name: kindName, rarity: 'legendary', baseSpeed: wings ? 6.4 : 5.9, lassoTier: 4, ring: 0, weight: 0, group: [1, 1], levelBase: 24, tameApples: 6, tameTier: 4,
    mystical: true, ...(wings ? { wings: true, abilities: ['fly'] } : {}), ...(horn ? { horn: true } : {}), fleeSpeed: 5.2, followSpeed: 4.2 });
  HybridTable.register({ id, kind: 'pony_' + id, variant: id, name, parents: [], chance: 0, rarity: 'legendary', legend: true, power: { id: 'hybrid_' + id, name: pn, description: pd, cooldown: cd, glyph, color, effects: fx.map(effect) } });
  PonySkillTrees.register({ id, skills: [{ id: 'hybrid_' + id, label: pn, level: 1, ability: 'hybrid_' + id }] });
}

L('twilight_sparkle', 'Twilight Sparkle', 'Alicorn', 'wh', '#b58bdc', ['#27286e', '#d23a9c', '#8f4fd0'], 'sparkle', 'stars', '#c9a2ff', 9101, 0,
  { epithet: 'Element of Magic', quote: 'Friendship is the greatest magic of all.', color: '#c9a2ff', color2: '#ff6fd0', glyph: '✨', font: "'Cinzel Decorative'" },
  ['Friendship Magic', 'A blaze of purple magic hurts hostile creatures and heals friends beside you', 12, '✨', '#c9a2ff', dmg(18, 5.2), heal(26, 4.8)]);
L('rainbow_dash', 'Rainbow Dash', 'Pegasus', 'w', '#8fd3f6', ['#e8403a', '#f6923a', '#f9e24a', '#58c85a', '#3f8ff0', '#9a58d0'], 'bolt', 'rainbow', '#9fe3ff', 9102, 2,
  { epithet: 'Element of Loyalty', quote: 'Twenty percent cooler.', color: '#7fd8ff', color2: '#ff8a4c', glyph: '⚡', font: "'Bungee'" },
  ['Sonic Rainboom', 'A rainbow burst: you streak away at tremendous speed and the wild animals bolt', 14, '\u{1F308}', '#ff9a3c', speed(130, 4), scare(5)]);
L('rarity', 'Rarity', 'Unicorn', 'h', '#f4f0f8', ['#4a2f98', '#7049c8'], 'gems', 'crystals', '#e8d8ff', 9103, 0,
  { epithet: 'Element of Generosity', quote: 'Darling, everything is better with a little sparkle.', color: '#e6d4ff', color2: '#7fe0ff', glyph: '\u{1F48E}', font: "'Great Vibes'" },
  ['Dazzling Gems', 'Showers of gems heal you and your friends and dazzle the wild animals into a crawl', 13, '\u{1F48E}', '#e6d4ff', heal(34, 4.8), slow(75, 4.8, 4)]);
L('pinkie_pie', 'Pinkie Pie', 'Earth Pony', '', '#f8a6cb', ['#e8388f', '#ff7ab6'], 'balloons', 'sprinkles', '#ffb3dc', 9104, 0,
  { epithet: 'Element of Laughter', quote: 'Smile, smile, smile!', color: '#ff8fc8', color2: '#ffe14a', glyph: '\u{1F388}', font: "'Pacifico'" },
  ['Party Cannon', 'A surprise party: confetti scares the wild animals away and a rush of joy heals everyone beside you', 12, '\u{1F389}', '#ff8fc8', scare(5.4), heal(32, 5.2)]);
L('fluttershy', 'Fluttershy', 'Pegasus', 'w', '#fbe48e', ['#f2a0c3', '#fbc8dd'], 'butterflies', 'leaves', '#ffd3e6', 9105, 0,
  { epithet: 'Element of Kindness', quote: 'A little kindness makes the whole meadow bloom.', color: '#ffe08a', color2: '#ff9ec7', glyph: '\u{1F98B}', font: "'Parisienne'" },
  ['Gentle Calm', 'A soft, steady stare calms the wild animals round you to a crawl and heals you and friends beside you', 13, '\u{1F98B}', '#ffb3d2', slow(90, 5.6, 5), heal(26, 4.6)]);
L('applejack', 'Applejack', 'Earth Pony', '', '#f8b45c', ['#f1d65e', '#fff0a0'], 'apples', 'leaves', '#ffc66b', 9106, 0,
  { epithet: 'Element of Honesty', quote: 'Ah never go back on a promise, sugarcube.', color: '#ffb74d', color2: '#e5483a', glyph: '\u{1F34E}', font: "'Rye'" },
  ['Apple Buck', 'A mighty two-hoofed buck hurts hostile creatures ahead and sends the wild ones running', 9, '\u{1F34E}', '#ff7043', dmg(24, 4.8, 'cone'), scare(4.8, 'cone')]);
L('celestia', 'Princess Celestia', 'Alicorn', 'wh', '#fbf6ff', ['#6fe0d0', '#ff9ccf', '#a98cf5'], 'sun', 'rays', '#ffe9a8', 9107, 3,
  { epithet: 'Ruler of the Day', quote: 'The sun rises for everyone, little one.', color: '#ffe9a8', color2: '#ff9ccf', glyph: '\u2600', font: "'Cinzel Decorative'" },
  ['Dawn Beam', 'A golden beam hurts hostile creatures ahead and warms you and your friends back to health', 12, '\u2600', '#ffd36b', dmg(26, 5.6, 'cone'), heal(30, 5)]);
L('luna', 'Princess Luna', 'Alicorn', 'wh', '#3a4aa6', ['#58d6e8', '#8f9bff', '#2b3a9a'], 'moon', 'stars', '#9fb4ff', 9108, 2,
  { epithet: 'Keeper of the Night', quote: 'Even the darkest night is full of stars.', color: '#9fb4ff', color2: '#58d6e8', glyph: '\u263E', font: "'Cinzel Decorative'" },
  ['Moonlit Calm', 'Cool moonlight slows the wild animals round you to a crawl and heals you and your friends', 12, '\u263E', '#9fb4ff', slow(80, 5.6, 5), heal(28, 5)]);
/* the rest of the Apple family, who live in the Apple Kingdom (data/npcs/big_mac.js, granny_smith.js, apple_bloom.js) */
L('big_mac', 'Big McIntosh', 'Earth Pony', '', '#c8402f', ['#f2b445', '#e39a32'], 'apple', 'leaves', '#ff8a6b', 9109, 0,
  { epithet: 'Strong and Steady', quote: 'Eeyup.', color: '#ff7a5c', color2: '#7cc142', glyph: '\u{1F34F}', font: "'Rye'" },
  ['Mighty Pull', 'Big Mac digs in and bucks: a huge cone of force hurts hostile creatures and sends the wild ones running', 10, '\u{1F34F}', '#ff7a5c', dmg(28, 5.2, 'cone'), scare(5.2, 'cone')]);
L('granny_smith', 'Granny Smith', 'Earth Pony', '', '#a9cf8a', ['#f2efe4', '#d9d4c4'], 'pie', 'leaves', '#d8f0b8', 9110, 0,
  { epithet: 'Founder of the Apple Kingdom', quote: 'Back in my day, we bucked apples uphill both ways!', color: '#b7e08f', color2: '#f2c94c', glyph: '\u{1F967}', font: "'Rye'" },
  ['Zap Apple Jam', 'A spoonful of Granny\'s famous jam heals you and your friends and puts a spring in your step', 13, '\u{1F967}', '#b7e08f', heal(36, 5), speed(40, 4)]);
L('apple_bloom', 'Apple Bloom', 'Earth Pony', '', '#f6e59a', ['#e0384c', '#f05a6a'], 'blank', 'leaves', '#ffd0d6', 9111, 0,
  { epithet: 'Cutie Mark Crusader', quote: 'Cutie Mark Crusaders, farmers, yay!', color: '#ff8a9a', color2: '#f6e59a', glyph: '\u{1F380}', font: "'Pacifico'" },
  ['Crusader Charge', 'A fearless dash: you race off and the wild animals scatter', 12, '\u{1F380}', '#ff8a9a', speed(90, 4), scare(4.6)]);
/* more friends from the show (milestone 2): Meadowbrook's teachers, mail pony and showmare, Zecora at the edge of the wilds, and the other two Crusaders
 * in the Apple Kingdom (data/npcs/*.js). Zecora is a zebra: her coat is drawn with stripes (mlpPony.js `stripes`, pixelPony.js MLP_STRIPES). */
L('starlight_glimmer', 'Starlight Glimmer', 'Unicorn', 'h', '#e2b4ec', ['#7a3fa0', '#45b6c6', '#9a5ac0'], 'equal', 'stars', '#e4b8ff', 9112, 1,
  { epithet: 'Headmare of Friendship', quote: 'Friendship takes practice. So does everything worth doing.', color: '#e4b8ff', color2: '#45b6c6', glyph: '\u2696', font: "'Cinzel Decorative'" },
  ['Equal Sign', 'Starlight levels the field: hostile creatures round you are hurt and slowed to a crawl', 12, '\u2696', '#c79aff', dmg(16, 5), slow(70, 5, 4)]);
L('zecora', 'Zecora', 'Zebra', '', '#cfcfcf', ['#2a2a2a', '#e8e8e8'], 'swirl', 'leaves', '#b8f0d8', 9113, 0,
  { epithet: 'Potion Maker of the Wilds', quote: 'A potion brewed with care and time will set your troubles right in rhyme.', color: '#9ee0c0', color2: '#f2c94c', glyph: '\u2697', font: "'Rye'" },
  ['Brewing Cauldron', 'A bubbling brew: a healing mist spreads round you and your friends, and the wild animals keep their distance', 13, '\u2697', '#7ed8a8', heal(34, 5.2), scare(4.4)]);
L('trixie', 'Trixie', 'Unicorn', 'h', '#7fb4ea', ['#eef4fa', '#c8daea'], 'wand', 'stars', '#b8d8ff', 9114, 1,
  { epithet: 'The Great and Powerful', quote: 'Behold the Great and Powerful Trixie!', color: '#9ec8ff', color2: '#c060c0', glyph: '\u{1F387}', font: "'Bungee'" },
  ['Great and Powerful', 'Fireworks and a puff of smoke: the wild animals run for it and you slip away at speed', 11, '\u{1F387}', '#9ec8ff', scare(5.6), speed(70, 3)]);
L('derpy', 'Derpy', 'Pegasus', 'w', '#b9bdc9', ['#f2e27a', '#e2cc56'], 'bubbles', 'leaves', '#fff3a8', 9115, 0,
  { epithet: 'Mail Pony', quote: 'I just don\'t know what went wrong!', color: '#fff0a0', color2: '#9fb0d0', glyph: '\u2709', font: "'Pacifico'" },
  ['Special Delivery', 'Derpy zooms off with the mail: you rush ahead and a parcel lands on a hostile creature in front', 11, '\u2709', '#f2e27a', speed(100, 4), dmg(16, 4.2, 'cone')]);
L('cheerilee', 'Cheerilee', 'Earth Pony', '', '#c86e9e', ['#8a2a5c', '#f2a6cc'], 'daisies', 'leaves', '#ffc0e0', 9116, 0,
  { epithet: 'Schoolteacher', quote: 'Every pony has something to learn, and something to teach.', color: '#ff9ccc', color2: '#ffe14a', glyph: '\u{1F33C}', font: "'Pacifico'" },
  ['Lesson Time', 'A cheerful lesson: you and your friends feel better and the wild animals sit still to listen', 13, '\u{1F33C}', '#ff9ccc', heal(28, 5), slow(60, 5, 4)]);
L('sweetie_belle', 'Sweetie Belle', 'Unicorn', 'h', '#f6f4f8', ['#c27ac8', '#f2a8dc'], 'blank', 'leaves', '#f8d0f0', 9117, 0,
  { epithet: 'Cutie Mark Crusader', quote: 'Cutie Mark Crusaders, singers, yay!', color: '#e8a8f0', color2: '#ffffff', glyph: '\u{1F3B5}', font: "'Pacifico'" },
  ['Big Voice', 'A surprisingly loud song: the wild animals scatter and hostile creatures ahead are hurt', 12, '\u{1F3B5}', '#e8a8f0', scare(5), dmg(14, 4.4, 'cone')]);
L('scootaloo', 'Scootaloo', 'Pegasus', 'w', '#f4a64e', ['#b44aa2', '#d070c4'], 'blank', 'leaves', '#ffc890', 9118, 1,
  { epithet: 'Cutie Mark Crusader', quote: 'Cutie Mark Crusaders, scooter riders, yay!', color: '#ffb060', color2: '#c060c0', glyph: '\u{1F6F4}', font: "'Bungee'" },
  ['Scooter Dash', 'Scootaloo buzzes off on her scooter: you race away and the wild animals scatter', 11, '\u{1F6F4}', '#ffb060', speed(110, 4), scare(4.4)]);
})();
