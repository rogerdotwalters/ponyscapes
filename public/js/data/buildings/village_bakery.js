'use strict';
/* DATA - building: Meadowbrook's Bakery, beside Bramble's cottage. Bramble the baker works here (her data's `works`) from early morning: the counter sells
 * bread, muffins, cupcakes, cookies, haybread, tarts, pies and carrot cake (shopSystem.js `shop`). A town of your own bakes the same at a Bakery workshop (workshopSystem.js). */
BuildingDefs.register({ id: 'village_bakery', name: 'Bakery', glyph: '\u{1F35E}', size: [5, 4], door: 2, interior: 'village_bakery', instance: 'shared', hours: [6, 15], keeper: 'counter',
  shop: ['bread', 'blueberry_muffin', 'cupcake', 'sugar_cookie', 'hay_bread', 'berry_tart', 'apple_pie', 'carrot_cake'],
  exterior: { wall: '#f4dcb0', side: '#d9bf8c', roof: '#b0562e', trim: '#6a4a2e', sign: '#fff0c8', infill: 'plaster', props: ['flowers', 'barrels', 'lantern'] } });
