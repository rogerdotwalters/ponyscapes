'use strict';
/* SHARED + SERVER-SIDE - birthday presents. Wrap something from your bag in Wrapping Paper (the General Store sells it; or string and pink dye at the
 * crafting table), but only INSIDE YOUR HOME, then give the Wrapped Gift to one of your ponies (drag it onto the pony, or tap it with the gift in hand).
 *   on its birthday   a big rush of friendship, and it says what it found inside
 *   any other day     still welcome, worth less
 * What was wrapped: a dress or a suit is put on at once (what it wore before comes back to you); food is eaten; anything else the pony keeps.
 * The things you wrapped wait in order (p.gifts, saved with you), so the first gift you give holds the first thing you wrapped. */
const GIFTS = { paper: 'wrapping_paper', gift: 'wrapped_gift', birthday: 60, other: 20, max: 30 };

const Gifts = {
  /** Can this item be wrapped? (not paper, not a present, not a coin) */
  wrappable: id => !!ItemDefs[id] && id !== GIFTS.paper && id !== GIFTS.gift && !(typeof Coins !== 'undefined' && Coins.isCoin(id)),
  /** Is this map the inside of a player home? (the rooms of the building whose instance is 'player') */
  isHome: map => !!(map && map.kind === 'room' && map.plan && map.plan.site && map.plan.site.def && map.plan.site.def.instance === 'player'),
};

Object.assign(GameServer.prototype, {
  /** Wrap one of the item in this bag slot: { slot }. Only in your home, with a sheet of Wrapping Paper. */
  _wrapGift(id, cmd) {
    const p = this.players[id], inventory = this.inventories[id];
    if (!p || !inventory || !cmd || !Number.isInteger(cmd.slot) || cmd.slot < 0 || cmd.slot >= inventory.size) return;
    if (!Gifts.isHome(this.mapOf(p))) { this._notice(id, 'Wrap presents at home: go inside your house'); return; }
    const item = inventory.itemIdAt(cmd.slot);
    if (!item || !Gifts.wrappable(item)) { this._notice(id, 'That cannot be wrapped'); return; }
    if (!inventory.has(GIFTS.paper, 1)) { this._notice(id, 'You need Wrapping Paper (the General Store sells it)'); return; }
    const gifts = p.gifts || (p.gifts = []);
    if (gifts.length >= GIFTS.max) { this._notice(id, 'You have plenty of presents already'); return; }
    if (!inventory.remove(item, 1)) return;
    inventory.remove(GIFTS.paper, 1);
    if (inventory.add(GIFTS.gift, 1) > 0) { inventory.add(item, 1); inventory.add(GIFTS.paper, 1); this._notice(id, 'Your bag is full'); return; }
    gifts.push(item);
    this.inventoryRev[id]++;
    this._notice(id, `You wrapped the ${ItemDefs[item].name}: give it to a pony on its birthday`);
    this.pendingEvents.push({ type: 'giftWrapped', to: id, item });
  },
  /** Give a Wrapped Gift from your bag to one of your ponies (feedPony with a present: tapActions.js). */
  _giveGift(id, a) {
    const p = this.players[id], inventory = this.inventories[id];
    if (!p || !inventory || !a || a.owner !== id || !AnimalDefs[a.type].pony) { this._notice(id, 'Presents are for your own ponies'); return; }
    if (!inventory.remove(GIFTS.gift, 1)) return;
    const inner = (p.gifts || []).shift() || null, name = Stable.nameOf(a), birthday = typeof Birthdays !== 'undefined' && Birthdays.isToday(a, this.tick);
    const what = inner && ItemDefs[inner] ? ItemDefs[inner].name : 'something lovely';
    if (inner && Wardrobe.slotFor(inner) === 'outfit') {                                  // a dress: on it goes (the old one comes back to you, or falls at your hooves)
      const old = a.outfit; a.outfit = inner;
      if (old && inventory.add(old, 1) > 0 && this._dropItem) this._dropItem(old, 1, p.x, p.y, p.grid);
    }
    (a.presents || (a.presents = [])).push(inner || '');
    if (a.presents.length > 12) a.presents.shift();
    this.friendship.reward(id, a, birthday ? GIFTS.birthday : GIFTS.other);
    if (a.work && this._proGain) this._proGain(a, birthday ? LEVELS.birthday : LEVELS.gift);     // (a present cheers a working pony on: craftLevels.js)
    this._ponySay(a, birthday ? `A birthday present?! A ${what}! Thank you!` : `A present? A ${what}! You're the best!`, true);
    this._notice(id, birthday ? `${name} loves the birthday present: a ${what}!` : `${name} opens the present: a ${what}`);
    this.inventoryRev[id]++; this._petsMemo = null;
    this.pendingEvents.push({ type: 'animalReact', to: id, id: a.id, x: a.x, y: a.y, mood: 'feed' });
    this.pendingEvents.push({ type: 'giftGiven', to: id, animal: a.id, item: inner || '', birthday });
  },
});
