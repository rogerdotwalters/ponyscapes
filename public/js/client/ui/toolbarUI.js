'use strict';
/* CLIENT - the ITEM BAR (itemBar.js): ten slots, keys 1-9 and 0 (the mouse wheel, the D-pad), the one in hand lit. ANY item can go in any slot:
 * drag it there from the Bag (or pick it in the Bag and tap a slot). It starts with the five tools (lasso, hoe, sword, rod, axe).
 *   tap / click a slot     take it in hand (a tool, or a stack of that item from the Bag; a slot whose item has run out is greyed)
 *   drag a slot            onto another slot: swap them; onto one of your ponies with food in it: feed the pony; anywhere else: empty the slot
 *                          (the item itself never leaves your Bag)
 * Something taken in hand from the Bag that is not on the bar shows in a slot of its own beside it; a tap there puts it away. */
const TOOL_SLOT_NAMES = { lasso: 'Lasso', hoe: 'Hoe', sword: 'Sword', rod: 'Rod', axe: 'Axe' };

/** What the action button (touch) and the trigger (controller) does with the item in hand: "Chop", "Cast", "Attack"... */
const TOOL_VERBS = { axe: 'Chop', hoe: 'Till', rod: 'Cast', leash: 'Lasso', sword: 'Attack', knife: 'Attack', spear: 'Attack', bow: 'Shoot', shovel: 'Dig', trowel: 'Dig', water: 'Water', sickle: 'Cut', shears: 'Shear', brush: 'Brush', hammer: 'Hit' };
function toolVerb(itemId) {
  const tool = ItemDB.getTool(itemId), def = itemId && ItemDefs[itemId];
  if (tool) return TOOL_VERBS[tool.kind] || 'Use';
  if (!def) return 'Use';
  return ItemDB.getPlaceable(itemId) ? 'Place' : def.seed ? 'Plant' : ItemDB.getFood(itemId) || ItemDB.getDrink(itemId) ? 'Use' : 'Use';
}

class ToolbarUI {
  constructor({ root, game }) {
    this.game = game; this.slotElements = [];
    for (let i = 0; i < ItemBar.SLOTS; i++) {
      const el = SlotView.create(i, String((i + 1) % 10));
      el.dataset.bar = i; this._bind(el, i);
      root.appendChild(el); this.slotElements.push(el);
    }
    this.handEl = SlotView.create(-1, '');                         // the Bag item in hand (when it is not on the bar)
    this.handEl.classList.add('handSlot'); this.handEl.hidden = true;
    SlotView.onPress(this.handEl, () => game.putAway());          // (a press puts it away)
    root.appendChild(this.handEl);
    for (const ev of ['inventoryChanged', 'selectedSlotChanged', 'gearChanged', 'itemBarChanged']) game.events.on(ev, () => this.refresh());
    this.refresh();
  }

  _bind(el, i) {
    el.addEventListener('pointerdown', e => {
      e.preventDefault(); e.stopPropagation();
      if (e.pointerType === 'mouse' && e.button !== 0) return;
      const g = this.game, view = ItemBar.view(g.bar[i], g.gear, g.inventory);
      DragItem.begin(e, {
        icon: view && view.id ? view.id : '', count: view ? view.count : 0, canDrag: !!(view && view.id),
        onTap: () => this._tap(i),
        onMove: (x, y) => this._hover(x, y),
        onDrop: (x, y) => { this._hover(-1, -1); this._dropped(i, x, y); },
        onCancel: () => this._hover(-1, -1)
      });
    });
  }
  /** A tap: with a stack picked in the Bag, it goes into this slot; otherwise the slot goes in your hand. */
  _tap(i) {
    const g = this.game, picked = g.pickedBagItem && g.pickedBagItem();
    if (picked) { g.barPut(i, picked); g.events.emit('bagPickUsed'); return; }
    g.selectSlot(i);
  }
  _hover(x, y) {
    const t = x < 0 ? -1 : DragItem.barAt(x, y);
    this.slotElements.forEach((el, k) => el.classList.toggle('dropover', k === t));
  }
  /** A slot let go of somewhere: another slot (swap), one of your ponies (food: fed), the bar itself (nothing), anywhere else (the slot empties). */
  _dropped(i, x, y) {
    const g = this.game, t = DragItem.barAt(x, y);
    if (t >= 0) { if (t !== i) g.barSwap(i, t); return; }
    if (DragItem.overWorld(x, y)) {
      const pony = g.ponyAt && g.ponyAt(x, y), entry = g.bar[i];
      if (pony) {
        const r = ItemBar.resolve(entry, g.gear, g.inventory);
        if (r && r.hand >= 0) g.feedPonyFrom(pony.id, r.hand);
        else g.events.emit('notice', { to: g.myId, text: 'Drag food onto a pony to feed it' });
        return;
      }
    }
    const el = document.elementFromPoint(x, y);
    if (el && el.closest('#tbRow, #toolbar')) return;                                    // (let go on the bar's frame: nothing changes)
    g.barClear(i);
  }

  refresh() {
    const g = this.game, inHand = g.hand >= 0 ? g.inventory.getSlot(g.hand) : null, lit = g.barIndex();
    this.slotElements.forEach((el, i) => {
      const entry = g.bar[i], view = ItemBar.view(entry, g.gear, g.inventory);
      SlotView.fill(el, view && view.id ? { id: view.id, count: view.tool ? 1 : Math.max(1, view.count) } : null);
      const qty = el.querySelector('.qty');
      if (view && view.tool && !view.id) { qty.textContent = TOOL_SLOT_NAMES[view.tool]; el.title = `${TOOL_SLOT_NAMES[view.tool]} slot: empty (Menu > Gear)`; }
      else if (!view) el.title = 'Empty: drag anything here from your Bag';
      else if (!view.tool && !view.have) { qty.textContent = '0'; el.title = (ItemDefs[view.id] ? ItemDefs[view.id].name : view.id) + ': none left in your bag'; }
      el.classList.toggle('selected', i === lit);
      el.classList.toggle('empty', !view || !view.id);
      el.classList.toggle('missing', !!view && !view.tool && !view.have);
    });
    const loose = !!inHand && lit < 0;
    this.handEl.hidden = !loose;
    if (loose) { SlotView.fill(this.handEl, inHand); this.handEl.classList.add('selected'); this.handEl.title = (ItemDefs[inHand.id] ? ItemDefs[inHand.id].name : inHand.id) + ' (in hand: tap to put it away; drag it from the Bag onto the bar to keep it there)'; }
  }
}
