'use strict';
/* DATA - building: the village BARN, south of your home, with the fenced PASTURE beside it. Inside are a KENNEL, a SHEEP PEN and a PIG PEN (furniture with `pen`)
 * and the CARETAKER'S POST: choose one of your ponies there and it looks after every animal you bring, feeds them and breeds each pair (shared/animalBarns.js).
 * Everybody shares the one barn; every animal in it stays its owner's. */
BuildingDefs.register({ id: 'village_barn', name: 'Barn', glyph: '\u{1F416}', size: [6, 4], door: 3, interior: 'village_barn', instance: 'shared', barn: true,
  exterior: { wall: '#b5432f', side: '#93341f', roof: '#5e3a2a', trim: '#f2ead8', stone: '#8d8a83', sign: '#f2e6cf', infill: 'planks', chimney: false, dormer: false, props: ['hay', 'barrels', 'lantern'] } });
