'use strict';
/* SHARED - the WARDROBE AT HOME: every crown, dress, suit and cape you own lives here, not in your bag. Whatever way clothes reach you (bought at
 * the store, made at a table, a quest's reward, treasure, a dress a pony gave back), the moment they land in your bag they hop into your closet,
 * and a note says so. What you take off goes there too, and so does what your ponies take off.
 * At the wardrobe in your home (homeCrafts.js opens the Wardrobe window, closetUI.js) you can:
 *   wear    put on a crown, an outfit or a cape from the closet (what you wore goes back in)
 *   dress   put an outfit on one of your ponies (what it wore goes back in)
 *   wrap    wrap one up as a present (with a sheet of Wrapping Paper: giftSystem.js)
 *   restyle change your mane style, mane colour, streak, and Puff's colour (the rest of your look stays as you made it)
 * closets[id] = { itemId: count }, saved with your character (saveData.js) and sent to you when it changes (snapshotBuilder.js). */
const Closet = {
  MAX_KINDS: 200, MAX_EACH: 99,
  /** Is this something you wear (a crown, an outfit or a cape)? Tools, lassos and bags stay in the bag. */
  isClothes: id => !!(id && ItemDefs[id] && ItemDefs[id].equip && WardrobeSlots.includes(ItemDefs[id].equip.slot)),
  /** The parts of your look you may change at the wardrobe: which slot of the look, and how many choices it has. */
  STYLE: Object.freeze({ mane: CharacterLook.PONY + 7, maneColor: CharacterLook.PONY + 2, streak: CharacterLook.PONY + 3, puff: CharacterLook.PONY + 8 }),
  /** A clean closet from a save. */
  sanitize(data) {
    const out = {};
    if (!data || typeof data !== 'object' || Array.isArray(data)) return out;
    for (const id of Object.keys(data).slice(0, Closet.MAX_KINDS)) { const n = data[id]; if (Closet.isClothes(id) && Number.isInteger(n) && n > 0) out[id] = Math.min(n, Closet.MAX_EACH); }
    return out;
  },
  /** How many things are in a closet. */
  total: c => Object.values(c || {}).reduce((a, b) => a + b, 0)
};

Object.assign(GameServer.prototype, {
  closetOf(id) { const all = this.closets || (this.closets = {}); return all[id] || (all[id] = {}); },
  _closetPut(id, item, n = 1) { const c = this.closetOf(id); c[item] = Math.min(Closet.MAX_EACH, (c[item] || 0) + n); },
  _closetTake(id, item) { const c = this.closetOf(id); if (!(c[item] > 0)) return false; if (--c[item] <= 0) delete c[item]; return true; },
  /** Private: your closet, only when it changed since last sent (else null). */
  closetUpdateFor(id) {
    const c = this.closetOf(id), key = JSON.stringify(c), sent = this.closetSent || (this.closetSent = {});
    if (sent[id] === key) return null;
    sent[id] = key; return Object.assign({}, c);
  },
  /** Clothes that landed in a bag hop into the closet. Checked whenever a bag changed (each tick, from GameServer.step). */
  _closetSweep() {
    const seen = this._closetSeen || (this._closetSeen = {});
    for (const id in this.inputQueues) {
      const inventory = this.inventories[id], rev = this.inventoryRev[id];
      if (!inventory || seen[id] === rev) continue;
      const first = seen[id] === undefined; seen[id] = rev;
      const moved = [];
      for (let i = 0; i < inventory.size; i++) {
        const s = inventory.slots[i];
        if (!s || !Closet.isClothes(s.id)) continue;
        this._closetPut(id, s.id, s.count); moved.push(s.id); inventory.slots[i] = null;
      }
      if (!moved.length) continue;
      this.inventoryRev[id]++; seen[id] = this.inventoryRev[id];
      if (!first) this._notice(id, `\u{1F457} ${moved.length === 1 ? 'The ' + ItemDefs[moved[0]].name : 'Your new clothes'} went to your wardrobe at home`);
      this.pendingEvents.push({ type: 'closetGot', to: id, items: moved });
    }
  },
  /** Put on something from the closet: { item }. What you wore in that slot goes back in. */
  _closetWear(id, cmd) {
    const p = this.players[id], item = cmd && cmd.item;
    if (!p || !Closet.isClothes(item) || !(this.closetOf(id)[item] > 0)) return;
    if (!Wardrobe.fits(item, p.appearance)) { this._notice(id, `That is ${Wardrobe.forWhom(item)}`); return; }
    const slot = ItemDefs[item].equip.slot, old = p.gear[slot];
    this._closetTake(id, item); if (old) this._closetPut(id, old);
    p.gear[slot] = item;
    this.pendingEvents.push({ type: 'equip', to: id, item });
  },
  /** Take off what you wear in a slot: { slot }. It goes into the closet. */
  _closetOff(id, cmd) {
    const p = this.players[id], slot = cmd && cmd.slot;
    if (!p || !WardrobeSlots.includes(slot) || !p.gear[slot]) return;
    this._closetPut(id, p.gear[slot]); p.gear[slot] = '';
  },
  /** Put an outfit from the closet on one of your ponies: { item, animal }. What it wore goes back in. */
  _closetDress(id, cmd) {
    const a = cmd && typeof cmd.animal === 'string' ? this.animals.animals[cmd.animal] : null, item = cmd && cmd.item;
    if (!a || a.owner !== id || !AnimalDefs[a.type].pony || !Closet.isClothes(item) || ItemDefs[item].equip.slot !== 'outfit' || !(this.closetOf(id)[item] > 0)) return;
    const old = a.outfit; this._closetTake(id, item); if (old) this._closetPut(id, old);
    a.outfit = item; this.animals._petsMemo = null;
    this._notice(id, `${Stable.nameOf(a)} is wearing the ${ItemDefs[item].name}`);
    this._ponySay(a, 'dressed', true);
    this.pendingEvents.push({ type: 'animalReact', to: id, id: a.id, x: a.x, y: a.y, mood: 'feed' });
  },
  /** Wrap something from the closet as a present: { item }. At home, with a sheet of Wrapping Paper (giftSystem.js). */
  _closetWrap(id, cmd) {
    const p = this.players[id], inventory = this.inventories[id], item = cmd && cmd.item;
    if (!p || !inventory || !Closet.isClothes(item) || !(this.closetOf(id)[item] > 0)) return;
    if (!Gifts.isHome(this.mapOf(p))) { this._notice(id, 'Wrap presents at home: go inside your house'); return; }
    if (!inventory.has(GIFTS.paper, 1)) { this._notice(id, 'You need Wrapping Paper (the General Store sells it)'); return; }
    const gifts = p.gifts || (p.gifts = []);
    if (gifts.length >= GIFTS.max) { this._notice(id, 'You have plenty of presents already'); return; }
    inventory.remove(GIFTS.paper, 1);
    if (inventory.add(GIFTS.gift, 1) > 0) { inventory.add(GIFTS.paper, 1); this._notice(id, 'Your bag is full'); return; }
    this._closetTake(id, item); gifts.push(item);
    this.inventoryRev[id]++;
    this._notice(id, `You wrapped the ${ItemDefs[item].name}: give it to a pony on its birthday`);
    this.pendingEvents.push({ type: 'giftWrapped', to: id, item });
  },
  /** Change one part of your look at the wardrobe: { part: 'mane' | 'maneColor' | 'streak' | 'puff', v }. */
  _restyle(id, cmd) {
    const p = this.players[id], at = cmd && Closet.STYLE[cmd.part], v = cmd && cmd.v;
    if (!p || at === undefined || !Number.isInteger(v) || v < 0 || v >= CharacterLook.SIZES[at]) return;
    const look = (CharacterLook.sanitize(p.appearance) || CharacterLook.defaultFor(p.slot)).slice();
    look[at] = v; p.appearance = look;
    this.pendingEvents.push({ type: 'restyled', to: id, look: look.slice() });
  }
});
