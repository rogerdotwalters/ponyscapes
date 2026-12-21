'use strict';
/* SHARED (the client uses it; kept here so it can be tested without a browser) - the ITEM BAR: ten slots along the bottom of the screen
 * (keys 1-9 and 0, the mouse wheel, the D-pad). ANY item can sit in any slot: a tool, food, seeds, a building piece, a potion...
 *   An entry is 'tool:<slot>' for one of the five tool slots (equipment.js: what is in it, so a better axe simply takes over) or an item id (the
 *   bar points at that kind of item in your Bag and shows how many you have; picking it takes one stack of it in hand). '' is an empty slot.
 *   The bar only ever POINTS at things: the items stay in your Bag and your tool slots. The server still just hears "this tool slot" or "this
 *   Bag slot in hand" (playerMovement.js sanitizeInput), so nothing about it needs trusting. */
const ITEM_BAR_SLOTS = 10;

const ItemBar = {
  SLOTS: ITEM_BAR_SLOTS,
  STORAGE_KEY: 'ponyscapes.itemBar.v1',
  /** A new player's bar: the five tools, then five empty slots. */
  defaults: () => ToolSlots.map(n => 'tool:' + n).concat(new Array(ITEM_BAR_SLOTS - ToolSlots.length).fill('')),
  /** Is this a valid entry? */
  valid: v => v === '' || (typeof v === 'string' && (v.startsWith('tool:') ? ToolSlots.includes(v.slice(5)) : !!ItemDefs[v])),
  /** A saved bar, cleaned (anything odd is an empty slot; nothing saved: the defaults). */
  sanitize(list) {
    if (!Array.isArray(list)) return ItemBar.defaults();
    const out = new Array(ITEM_BAR_SLOTS).fill(''), seen = new Set();
    for (let i = 0; i < ITEM_BAR_SLOTS; i++) { const v = list[i]; if (v && ItemBar.valid(v) && !seen.has(v)) { out[i] = v; seen.add(v); } }
    return out;
  },
  /** The entry an item makes: a tool that belongs in a tool slot points at that slot ('tool:axe'), anything else is its own id. */
  entryFor(itemId) {
    const slot = itemId && Wardrobe.slotFor(itemId);
    return slot && Wardrobe.isToolSlot(slot) && ItemDB.getTool(itemId) || slot === 'lasso' ? 'tool:' + slot : itemId || '';
  },
  /** `entry` into slot i (it leaves any other slot it was in: a thing is on the bar once). A new list. */
  put(list, i, entry) {
    const out = list.slice();
    if (!(i >= 0 && i < ITEM_BAR_SLOTS) || !ItemBar.valid(entry)) return out;
    if (entry) for (let k = 0; k < out.length; k++) if (out[k] === entry) out[k] = '';
    out[i] = entry;
    return out;
  },
  /** Swap two slots. A new list. */
  swap(list, a, b) { const out = list.slice(); if (a >= 0 && b >= 0 && a < ITEM_BAR_SLOTS && b < ITEM_BAR_SLOTS) [out[a], out[b]] = [out[b], out[a]]; return out; },
  /** What a slot shows: { id, count, tool, have } (tool: the tool slot's name, else null; have: false when there is none of it right now), or null for an empty slot. */
  view(entry, gear, inventory) {
    if (!entry) return null;
    if (entry.startsWith('tool:')) { const slot = entry.slice(5), id = (gear && gear[slot]) || ''; return { id, count: 1, tool: slot, have: !!id }; }
    const count = inventory.count(entry);
    return { id: entry, count, tool: null, have: count > 0 };
  },
  /** What picking the slot puts in your hand: { sel } (a tool slot, 0-4) or { hand } (a Bag slot), or null when there is nothing to hold. */
  resolve(entry, gear, inventory) {
    if (!entry) return null;
    if (entry.startsWith('tool:')) { const i = ToolSlots.indexOf(entry.slice(5)); return i >= 0 ? { sel: i } : null; }
    for (let i = 0; i < inventory.size; i++) if (inventory.itemIdAt(i) === entry) return { hand: i };
    return null;
  },
  /** The slot lit for what you hold now (sel: the tool slot, hand: the Bag slot in hand or -1), or -1 when what you hold is not on the bar. */
  litIndex(list, sel, hand, inventory) {
    if (hand >= 0) { const id = inventory.itemIdAt(hand); return id ? list.indexOf(id) : -1; }
    return list.indexOf('tool:' + ToolSlots[sel | 0]);
  },
  /** The next slot from `from` in direction `dir` (+1 / -1) that has something to hold, or -1. */
  step(list, from, dir, gear, inventory) {
    for (let k = 1; k <= ITEM_BAR_SLOTS; k++) {
      const i = ((from + dir * k) % ITEM_BAR_SLOTS + ITEM_BAR_SLOTS) % ITEM_BAR_SLOTS;
      if (ItemBar.resolve(list[i], gear, inventory)) return i;
    }
    return -1;
  }
};
