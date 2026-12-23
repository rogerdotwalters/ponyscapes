'use strict';
/* DATA - biome: candy */
Biomes.register({ id: 'candy', levels: [9, 14], treeTint: 'rgba(255,140,190,.6)', name: 'Candy Lands', rarity: 'rare', mapColor: '#f7a8cc', ponyVariant: 'candy', effect: 'sprinkles',
  cliff: { base: '#e0a7c2', moss: '#ff7eb6', mossLight: '#ffb3d6', grass: ['#f6b6d2', '#f9c3dc', '#f0a9c8'] },
  water: { deep: ['#c93a78', '#d24582', '#bf326f'], shallow: ['#f07aaa', '#f585b2', '#ea6fa2'] },                 // (syrup: a deep raspberry, so it never reads as the pink grass)
  ground: { grass: ['#f6b6d2', '#f9c3dc', '#f0a9c8'], dirt: ['#d9a07c', '#e2aa86', '#d09972'] },
  bush: 0.06, stone: 0.004, flax: 0.01, berries: [['raspberry', 6], ['cranberry', 4]], appleTrees: 0.2, treeBoost: 0 });
