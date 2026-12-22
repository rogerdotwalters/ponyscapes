'use strict';
/* DATA - VILLAGER ponies: the looks of the village's ponies (Bramble the baker, Hilda the smith ...). Every villager in js/data/npcs/ names one with `pony: 'v_<id>'`
 * and is drawn as that pony (renderer.js _drawPonyVillager). A villager variety is ONE fixed look: one coat, one mane, one cutie mark that fits the job,
 * and a kind to draw (earth pony, pegasus or unicorn: the existing kinds in kinds.js, so no new animal kinds are made).
 *
 * They are NOT collectable: `villager: true` keeps them out of the wild, out of breeding, out of the pony coins, the Pony Book and the Dev spawn lists
 * (`biome: null` keeps them out of the wild; `PonyVillagers.isVillager` is what the lists check). They are added at the END of the variety table, after the
 * legends, so saved ponies keep their numbers (this file loads after legends.js).
 *
 *   V(id, name, kind, sex, coat, mane, mark)     kind: 'earth' | 'pegasus' | 'unicorn'   sex: 'm' | 'f'   mark: a cutie mark drawn by pixelPony.js (MARKS), 'blank' for none */
(() => {
  const KINDS = { earth: 'pony_earth', pegasus: 'pony_pegasus', unicorn: 'pony_unicorn' };
  function V(id, name, kind, sex, coat, mane, mark) {
    if (!KINDS[kind]) throw new Error(`villager pony ${id}: unknown kind ${kind}`);
    PonyVariantTable.register({ id: 'v_' + id, name, biome: null, accessory: null, glow: null, coats: [coat], manes: [mane], marks: [mark], names: [name],
      villager: { kind: KINDS[kind], sex } });
  }

  V('baker',        'Bramble',       'earth',   'm', '#f1dca4', ['#7a4a2a', '#a8703f'],            'bread');
  V('blacksmith',   'Hilda',         'earth',   'f', '#8e96a3', ['#c0392b', '#f0703a'],            'anvil');
  V('carpenter',    'Hazel',         'earth',   'f', '#d8b07c', ['#8d5524', '#c9884a'],            'saw');
  V('farmer',       'Tobias',        'earth',   'm', '#f0d77e', ['#6b4a2a', '#94683c'],            'wheat');
  V('fisher',       'Marin',         'pegasus', 'f', '#b4c3cc', ['#178f8f', '#5fd0c8'],            'fish');
  V('guard',        'Captain Rowan', 'pegasus', 'm', '#c7ccd6', ['#1f2f6b', '#3c5aa8'],            'shield');
  V('merchant',     'Ozzy',          'unicorn', 'm', '#f2cf6a', ['#6d214f', '#a8508a'],            'coin');
  V('veterinarian', 'Dr. Fern',      'unicorn', 'm', '#eaf6ee', ['#2e8b57', '#7fd09a'],            'medic');
  V('elder',        'Elder Wren',    'unicorn', 'f', '#b9b4bf', ['#f4f4f8', '#cfd2dc'],            'hourglass');
  V('child',        'Pip',           'earth',   'm', '#ffd2b0', ['#f2803a', '#ffb070'],            'blank');
  V('innkeeper',    'Hattie',        'earth',   'f', '#efb2bd', ['#fff0d0', '#f2d59a'],            'mug');
  V('shepherd',     'Marnie',        'earth',   'f', '#f4ecd8', ['#9a7fd0', '#c9b6f0'],            'crook');
  V('rival',        'Rival Rancher', 'earth',   'm', '#a8714a', ['#2c2c36', '#5a5a66'],            'horseshoe');   // the Round-Up's rival (roundupSystem.js): not in the village
  /* the rulers of the kingdoms (js/data/kingdoms.js, js/data/npcs/rulers.js): added last, so every pony saved before them keeps its number */
  V('queen_morel',      'Queen Morel',      'unicorn', 'f', '#f3e2c7', ['#c0392b', '#f28c8c'], 'flower');
  V('king_acorn',       'King Acorn',       'earth',   'm', '#b0844e', ['#4a6b2a', '#7fa64a'], 'leaf');
  V('princess_gumdrop', 'Princess Gumdrop', 'pegasus', 'f', '#ffd1e8', ['#7ad0ff', '#ff9ad2'], 'swirl');
  V('queen_pearl',      'Queen Pearl',      'unicorn', 'f', '#e8f6ff', ['#3aa8c8', '#9fe6f0'], 'drop');
  V('king_sequoia',     'King Sequoia',     'earth',   'm', '#9a5a3a', ['#2f5a2a', '#5a8a3a'], 'leaf');
  V('queen_mango',      'Queen Mango',      'pegasus', 'f', '#ffcf6a', ['#2f9a5a', '#f26a3a'], 'butterflies');
  V('princess_opal',    'Princess Opal',    'unicorn', 'f', '#e6e0ff', ['#8a5ad6', '#c6a8ff'], 'gem');
  V('king_cinder',      'King Cinder',      'pegasus', 'm', '#5a4a4a', ['#f26a1a', '#ffc23a'], 'flame');
  V('princess_skylark', 'Princess Skylark', 'pegasus', 'f', '#ffffff', ['#ff7ab8', '#7ad0ff'], 'cloud');
})();

/** Questions about villager ponies (used by the renderer and the lists that must leave them out). */
const PonyVillagers = Object.freeze({
  /** Is this variety record (or variety index) a villager's? */
  isVillager: v => { const V = typeof v === 'number' ? PonyVariantTable.all()[v] : v; return !!(V && V.villager); },
  /** The look a pony villager is drawn with: its variety's one coat, mane and mark, classic genes, and the sex its data names. Legends (Celestia,
   *  Luna, the show's characters) keep their legendary look. `id` is the variety id a villager's data names in `pony`. Null if there is no such variety. */
  look(id) {
    const all = PonyVariantTable.all(), v = all.findIndex(x => x.id === id), V = all[v];
    if (!V) return null;
    if (V.legend && typeof Hybrids !== 'undefined') return Hybrids.legendLook(id);
    const seed = ((V.villager && V.villager.sex === 'f') ? 128 : 0) | 1;                                 // (bit 7 of the trait seed is the sex: PonyLook.sexOf)
    const look = [0, 0, 0, 0, v, 0, seed];
    for (let i = 0; i < PonyGenes.LOCI.length; i++) look.push(0);
    return look;
  },
  /** The animal kind a pony villager is drawn as ('pony_earth' ...; a legend has a kind of its own: 'pony_<id>'). */
  kind(id) { const V = PonyVariantTable.get(id); return V && V.villager ? V.villager.kind : 'pony_' + id; }
});
