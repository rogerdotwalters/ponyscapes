'use strict';
/* DATA - building: the CRITTER HOUSE, east of the village: TERRARIUMS for the butterflies, lizards and garden snakes you catch with a Bug Net, and a CARETAKER'S POST
 * for the pony that looks after them and breeds them (shared/animalBarns.js). */
BuildingDefs.register({ id: 'critter_house', name: 'Critter House', glyph: '\u{1F98B}', size: [5, 4], door: 2, interior: 'critter_house', instance: 'shared', barn: true,
  exterior: { wall: '#bcd9a0', side: '#9cbd80', roof: '#3f7a5a', trim: '#f4efe0', sign: '#fff6d8', infill: 'plaster', props: ['flowers', 'lantern'] } });
