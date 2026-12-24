'use strict';
/* SHARED - how a player looks. A character is a prince or a princess with a hair style and five colours, stored as six small integers
 * (indices into the palettes below), so it costs almost nothing to save, send to friends, or keep in the host's database.
 *   appearance = [ body, hairStyle, hairColor, skin, shirt, trim, pants, eyes, shoes, shirtStyle, pantsStyle ]
 * (an older look with only the first six numbers is still valid: the rest take their defaults.)
 * Players are PONIES: slots 11-18 are the pony (kind, coat, mane, mane streak, eyes, cutie mark, its colour, mane style); body 0 is a stallion, 1 a mare. */
const CharacterPalette = Object.freeze({
  bodies:     Object.freeze(['Prince', 'Princess']),
  // Each body has its OWN six hair styles. The look stores just the index (0-5); the body decides which style that is.
  hairKinds:      Object.freeze({ prince: Object.freeze(['short', 'quiff', 'spiky', 'medium', 'manbun', 'afro', 'buzz', 'mohawk']), princess: Object.freeze(['bob', 'long', 'ponytail', 'braid', 'curly', 'bun', 'pixie', 'pigtails']) }),
  hairStyleNames: Object.freeze({ prince: Object.freeze(['Side part', 'Quiff', 'Spiky', 'Shoulder-length', 'Man bun', 'Afro', 'Buzz cut', 'Mohawk']), princess: Object.freeze(['Bob', 'Long', 'Ponytail', 'Braid', 'Curly', 'Top knot', 'Pixie cut', 'Pigtails']) }),
  hairStyles: Object.freeze(['Bob', 'Long', 'Ponytail', 'Braid', 'Curly', 'Bun']),      // (the princess list, kept for older callers)
  hairColors: Object.freeze(['#2b2321', '#5a3a22', '#8a4b24', '#a23d1f', '#e3c068', '#efe6c8', '#c0392b', '#b9bcc4', '#3b6fd1', '#e86aa6', '#e8832e', '#3fb872', '#8a5be0', '#2fb8c9', '#1b1b2a', '#c9a27a']),
  skins:      Object.freeze(['#f6d9bf', '#f0c9a0', '#e2a97e', '#c98b5b', '#a56b3f', '#7a4a2a', '#fbe8da', '#553220']),
  outfits:    Object.freeze(['#2f5fc0', '#c0392b', '#2e9b5a', '#7b4fc4', '#d9a82b', '#1f9aa5', '#e0709a', '#e8e8ee', '#e0762e', '#2a3260', '#8fd36a', '#f4d03f', '#8a5a3b', '#5aa9e6', '#a8324f', '#4a4a55', '#f2a6c4', '#2c7a5b']),
  trims:      Object.freeze(['#f2c14e', '#d4d8e0', '#ffffff', '#c0392b', '#3b6fd1', '#3fb872', '#9b6be0', '#2a2a33', '#e0762e', '#1f9aa5', '#e0709a', '#8a5a3b']),
  pants:      Object.freeze(['#2a3260', '#3b3542', '#5a3a22', '#8a6a3c', '#2e5b3a', '#6b2a2a', '#4a4a55', '#1a1a1f', '#2f5fc0', '#7b4fc4', '#d9d2bd', '#c0392b', '#e0709a', '#1f9aa5']),
  eyes:       Object.freeze(['#2a1a12', '#5a3a22', '#8a6a3c', '#3b6fd1', '#4aa3df', '#2e9b5a', '#7a8f8a', '#7b4fc4', '#c0392b', '#d9a82b']),
  shoes:      Object.freeze(['#6b4428', '#2a1a12', '#1a1a1f', '#c0392b', '#3b6fd1', '#e8e8ee', '#d9a82b', '#2e9b5a', '#e0709a', '#7b4fc4']),
  shirtStyles: Object.freeze(['Plain', 'Striped', 'Vest']),
  pantsStyles: Object.freeze({ prince: Object.freeze(['Plain', 'Side stripe', 'Cuffed']), princess: Object.freeze(['Plain', 'Hem band', 'Polka dots']) }),
  hairColorNames: Object.freeze(['Black', 'Brown', 'Chestnut', 'Auburn', 'Blond', 'Platinum', 'Red', 'Silver', 'Blue', 'Pink', 'Ginger', 'Green', 'Violet', 'Teal', 'Midnight', 'Sandy']),
  skinNames:      Object.freeze(['Fair', 'Light', 'Tan', 'Brown', 'Deep', 'Ebony', 'Porcelain', 'Espresso']),
  outfitNames:    Object.freeze(['Royal blue', 'Crimson', 'Emerald', 'Violet', 'Gold', 'Teal', 'Rose', 'White', 'Orange', 'Midnight', 'Lime', 'Yellow', 'Brown', 'Sky blue', 'Wine', 'Charcoal', 'Blush', 'Forest']),
  trimNames:      Object.freeze(['Gold', 'Silver', 'White', 'Crimson', 'Royal blue', 'Emerald', 'Violet', 'Black', 'Orange', 'Teal', 'Rose', 'Brown']),
  pantsNames:     Object.freeze(['Navy', 'Charcoal', 'Brown', 'Tan', 'Forest', 'Maroon', 'Slate', 'Black', 'Blue', 'Purple', 'Cream', 'Red', 'Pink', 'Teal']),
  eyeNames:       Object.freeze(['Dark brown', 'Brown', 'Hazel', 'Blue', 'Sky blue', 'Green', 'Grey', 'Violet', 'Red', 'Amber']),
  shoeNames:      Object.freeze(['Brown', 'Dark brown', 'Black', 'Red', 'Blue', 'White', 'Gold', 'Green', 'Pink', 'Purple']),
  // ---- the player as a pony (slots 11-18 of the look) ----
  ponyKinds:      Object.freeze(['Earth pony', 'Pegasus', 'Unicorn']),
  ponyCoats:      Object.freeze(['#f7f2ea', '#f6d7e6', '#fbe39a', '#cfe7f7', '#d7c7f2', '#c9efd2', '#f2b97c', '#e8a05a', '#c48a5a', '#8a5a3c', '#a9b1bd', '#5a6273', '#2e3448', '#b4dc78', '#86c8ea', '#e88aa8']),
  ponyCoatNames:  Object.freeze(['Snow', 'Blossom', 'Butter', 'Sky', 'Lilac', 'Mint', 'Peach', 'Amber', 'Tan', 'Cocoa', 'Silver', 'Slate', 'Midnight', 'Lime', 'Blue', 'Rose']),
  ponyEyes:       Object.freeze(['#3d6fd0', '#6a3fb0', '#3d8a3a', '#c2186b', '#3fa7e0', '#8a4b24', '#d9a82b', '#2fb8a0', '#c0392b', '#5a5f6a', '#e86aa6', '#1f3a8a']),
  ponyEyeNames:   Object.freeze(['Blue', 'Violet', 'Green', 'Magenta', 'Sky', 'Brown', 'Amber', 'Teal', 'Red', 'Grey', 'Pink', 'Navy']),
  markShapes:     Object.freeze(['star', 'heart', 'flower', 'moon', 'cloud', 'apple', 'drop', 'note', 'snow', 'flame', 'sun', 'gem', 'leaf', 'wheat', 'fish', 'coin', 'horseshoe', 'sparkle']),
  markNames:      Object.freeze(['Star', 'Heart', 'Flower', 'Moon', 'Cloud', 'Apple', 'Raindrop', 'Music note', 'Snowflake', 'Flame', 'Sun', 'Gem', 'Leaf', 'Wheat', 'Fish', 'Coin', 'Horseshoe', 'Sparkle']),
  markColors:     Object.freeze(['#e8388f', '#f2c230', '#3a8af2', '#9a4ae0', '#e8403a', '#3fb872', '#ff8a1c', '#2fb8c9', '#ffffff', '#1b1b2a', '#8a4b24', '#f08cc0']),
  markColorNames: Object.freeze(['Magenta', 'Gold', 'Blue', 'Purple', 'Red', 'Green', 'Orange', 'Teal', 'White', 'Black', 'Brown', 'Pink']),
  maneStyles:     Object.freeze(['straight', 'curly', 'swoop', 'spiky', 'mohawk', 'buzz', 'slick', 'shaggy']),     // (the last four: the stallion styles, any pony may wear them)
  maneStyleNames: Object.freeze(['Straight', 'Curly', 'Swoop', 'Spiky', 'Mohawk', 'Buzz cut', 'Slicked back', 'Shaggy']),
  // Puff the helper dragon's colours (helperFriend.js): [scales, tummy, wings]; everyone sees your Puff in your colour
  puffColors:     Object.freeze([['#b98ce8', '#bff2d8', '#ff8fc8'], ['#7fd8a8', '#fff0c8', '#ffa8cc'], ['#7ab8f0', '#fff3c0', '#ffc94a'], ['#f08cb8', '#fff0c8', '#b98ce8'],
                                 ['#f5c84a', '#fff6d8', '#ff8f6a'], ['#f5a878', '#fff0c8', '#6fd0c8'], ['#e0505a', '#ffd890', '#ffb040'], ['#4a4e8a', '#c8d0ff', '#9a7af0']]),
  puffColorNames: Object.freeze(['Lilac', 'Mint', 'Sky', 'Rose', 'Sunny', 'Peach', 'Ruby', 'Midnight'])
});

const CharacterLook = {
  PRINCE: 0, PRINCESS: 1,
  /** How many choices each of the six slots has. */
  SIZES: Object.freeze([2, 8, 16, 8, 18, 12, 14, 10, 10, 3, 3, 3, 16, 16, 17, 12, 18, 12, 8, 8]),       // (the last: Puff's colour)
  PONY: 11,                                                                    // the first pony slot: kind, coat, mane, streak (0 none), eyes, mark, mark colour, mane style
  /** A different-looking default for each seat (?solo=1 uses these). */
  defaultFor(slot) { return [[0, 0, 1, 1, 0, 0, 0, 0, 0, 0, 0], [1, 1, 4, 0, 3, 1, 9, 3, 3, 0, 0], [0, 2, 2, 3, 2, 0, 4, 5, 1, 1, 1], [1, 5, 6, 2, 1, 2, 1, 1, 8, 2, 2]][((slot | 0) % 4 + 4) % 4].slice(); },
  /** A clean copy of an untrusted appearance, or null if it is not one. */
  sanitize(a) {
    if (!Array.isArray(a) || a.length < 6) return null;
    const out = [], N = CharacterLook.SIZES.length;
    for (let i = 0; i < 6; i++) { const v = a[i]; if (!Number.isInteger(v) || v < 0 || v >= CharacterLook.SIZES[i]) return null; out.push(v); }
    const pony = CharacterLook.ponyDefaults(out.concat(a.slice(6, 11)));
    for (let i = 6; i < N; i++) { const v = a[i]; out.push(Number.isInteger(v) && v >= 0 && v < CharacterLook.SIZES[i] ? v : i >= CharacterLook.PONY ? pony[i - CharacterLook.PONY] : 0); }      // (an older look has no pants, eyes, shoes or styles: the first of each; no pony slots: some from its colours)
    return out;
  },
  /** Pony slots for a look made before players were ponies: worked out from its hair, skin and eye colours, so old characters keep some variety. */
  ponyDefaults(l) {
    const h = ((l[2] | 0) * 7 + (l[3] | 0) * 13 + (l[4] | 0) * 5 + (l[1] | 0) * 3) >>> 0;
    return [h % 3, ((l[3] | 0) * 2 + (l[4] | 0)) % 16, (l[2] | 0) % 16, 0, ((l[7] | 0) * 5 + 1) % 12, h % 18, (l[5] | 0) % 12, (l[1] | 0) % 4, 0];
  },
  random(rng = Math.random) { return CharacterLook.SIZES.map(n => Math.floor(rng() * n)); },
  describe(a) {
    const P = CharacterPalette, l = CharacterLook.sanitize(a) || CharacterLook.defaultFor(0);
    return { princess: l[0] === 1, body: P.bodies[l[0]], hairStyle: l[1], hairKind: P.hairKinds[l[0] === 1 ? 'princess' : 'prince'][l[1]], hairName: P.hairStyleNames[l[0] === 1 ? 'princess' : 'prince'][l[1]], hair: P.hairColors[l[2]], skin: P.skins[l[3]], outfit: P.outfits[l[4]], trim: P.trims[l[5]], pants: P.pants[l[6]], eye: P.eyes[l[7]], shoe: P.shoes[l[8]], shirtStyle: l[9], pantsStyle: l[10], pony: CharacterLook.ponyOf(l) };
  },
  /** Does this look have wings (a pegasus)? Then the player can fly (gameServer.js _useAbility). */
  hasWings(a) { const l = CharacterLook.sanitize(a); return !!l && l[CharacterLook.PONY] === 1; },
  /** The look as a pony: what the pony sprite needs (pixelPony.js drawPlayer). */
  ponyOf(l) {
    const P = CharacterPalette, o = CharacterLook.PONY, mane = P.hairColors[l[o + 2]];
    return { kind: l[o], wings: l[o] === 1, horn: l[o] === 2, coat: P.ponyCoats[l[o + 1]], mane: l[o + 3] ? [mane, P.hairColors[l[o + 3] - 1]] : [mane], eye: P.ponyEyes[l[o + 4]],
      mark: P.markShapes[l[o + 5]], markColor: P.markColors[l[o + 6]], style: P.maneStyles[l[o + 7]], sex: l[0] === 1 ? 'f' : 'm', key: l.slice(0, 1).concat(l.slice(o, o + 8)).join('.') };
  }
};
