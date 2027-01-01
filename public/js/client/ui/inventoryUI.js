'use strict';
/* CLIENT - the bag panel. Two sections (three beside an open chest: the worn chest in your home, homeCrafts.js, shown first), rows of five.
 * A chest never fills up and tidies itself (Storage, inventory.js); "Put all away" empties your bag into it, all but your tools and clothes:
 *   Inventory   ONE grid: your tool belt (slots 1-5, the hotbar: keys 1-5) followed by the slots of the bag you wear (the Starter Backpack: 60).
 *               It grows or shrinks by itself when you wear another bag (buy a bigger one at the General Store or craft one; "Wear" swaps it)
 *   Pony pack   the bags strapped onto the pony you ride or stand next to (the Starter Side Pack: 20), and its bag slots
 * Tap a stack, then tap a destination slot (in any section) to move / merge / swap it. With a mouse you can also DRAG a stack onto a slot (or onto
 * a pony bag slot). The row below acts on the stack you picked: Wear a
 * bag / put a pony bag on, send it To the pony / To your bag, drop it on the ground (anyone can pick it up again with the interact key) or
 * destroy it (tap Destroy twice: it is gone for good).
 * Riding one of your ponies, its section has the button that makes it your MAIN pony (the one that follows you everywhere). It lives here
 * rather than on the screen so it is never hit by accident. */
class InventoryUI {
  /** "12 twelve Apples": the number big in its colour, its word, the name with a big round capital (numbers.js, nameArt.js). */
  static countLabel(name, count) {
    const num = count > 1 ? `<b class="nbig" style="color:${Numbers.color(count)}">${count}</b> ` : '';
    return `<span class="cntLabel">${num}${NameArt.word(name)}${count > 1 ? ` <span class="nword">${Numbers.word(count)}</span>` : ''}</span>`;
  }
  /** The purse, made simple: the number of coins (gold coins) big, with its word, and the small coins left over as ten dots that fill up:
   *  ten small coins make one more coin (Coins.kid). */
  static coinHtml(coins) {
    const { coins: n, small } = Coins.kid(coins || Coins.empty());
    const word = n <= 99 ? ` <span class="nword">${Numbers.word(n)}</span>` : '';
    const dots = small ? `<span class="coinSmall" title="${small} small coin${small === 1 ? '' : 's'}: ten make one more coin">${Array.from({ length: 10 }, (_, i) => `<i class="${i < small ? 'on' : ''}"></i>`).join('')}</span>` : '';
    return `<span class="coinKid"><img alt="" src="${ItemIcons.url('gold_coin')}"><b class="nbig">${n.toLocaleString()}</b>${word}</span>${dots}`;
  }

  constructor({ panel, body, closeButton, game, actions }) {
    this.panel = panel; this.body = body; this.game = game; this.picked = null; this.actions = actions || null; this.destroyArmed = false;
    this.shape = ''; this.slotEls = { me: [], pack: [], chest: [] };
    closeButton.addEventListener('pointerdown', e => { e.preventDefault(); this.close(); });
    if (this.actions) {
      const press = (el, fn) => el.addEventListener('pointerdown', e => { e.preventDefault(); if (!el.disabled) fn(); });
      press(this.actions.use, () => this._use());
      if (this.actions.hold) press(this.actions.hold, () => this._hold());
      press(this.actions.drop1, () => this._drop(1));
      press(this.actions.dropAll, () => this._drop(Infinity));
      press(this.actions.destroy, () => this._destroy());
    }
    body.addEventListener('pointerdown', e => {
      const b = e.target.closest('button[data-bag],#invMainPony');
      const pouch = e.target.closest('button[data-pouch]');
      const opener = e.target.closest('button[data-open]');
      if (opener) { e.preventDefault(); game.events.emit(opener.dataset.open); return; }
      if (pouch) { e.preventDefault(); this.pouch = this.pouch === pouch.dataset.pouch ? 'all' : pouch.dataset.pouch; this.refresh(); return; }
      if (!b) { if (e.target.closest('#invPutAway')) { e.preventDefault(); game.chestStoreAll(); } else if (e.target.closest('#invDropCoins')) { e.preventDefault(); game.events.emit('openCoins'); } else if (e.target.closest('#invPonyCoins')) { e.preventDefault(); game.events.emit('openPonyCoins'); } return; }
      e.preventDefault();
      if (b.id === 'invMainPony') game.makeMainPony(); else this._onBagSlot(Number(b.dataset.bag));
    });
    for (const ev of ['inventoryChanged', 'selectedSlotChanged', 'packChanged', 'chestChanged', 'gearChanged']) game.events.on(ev, () => this.refresh());
    game.pickedBagItem = () => { const s = this.isOpen && this.picked && this.picked.sec === 'me' ? this._picked() : null; return s ? s.id : null; };   // (a stack picked here, then a tap on the item bar: it goes there)
    game.events.on('bagPickUsed', () => { this.picked = null; this.destroyArmed = false; this.refresh(); });
    this._initScrollHandle();
    this._initTrash();
    this.refresh();
  }

  /** The bin beside the Bag (outside the window): drag a stack onto it and it asks "Throw away?" with Yes / Keep, right there. The stack is
   *  only destroyed if the same thing is still in that slot when Yes is pressed. */
  _initTrash() {
    const t = this.trash = document.createElement('div');
    t.id = 'invTrash'; t.hidden = true;
    t.innerHTML = '<div class="tCan">\u{1F5D1}\uFE0F</div><div class="tLabel">Drag here to throw away</div>'
      + '<div class="tAsk" hidden><img alt=""><div class="tQ"></div><div class="tBtns"><button class="tYes">\u{1F5D1}\uFE0F Yes</button><button class="tNo">Keep</button></div></div>';
    document.body.appendChild(t);
    this.trashAsk = null;
    t.addEventListener('pointerdown', e => {
      const b = e.target.closest('button'); if (!b) return; e.preventDefault(); e.stopPropagation();
      if (b.classList.contains('tYes')) this._trashGo(); else this._trashAsk(null);
    });
    const sync = () => this._syncTrash();
    new MutationObserver(sync).observe(this.panel, { attributes: true, attributeFilter: ['hidden', 'style', 'class'] });
    window.addEventListener('resize', sync);
  }
  /** Shown while the Bag is open, while a stack from it is being dragged, or while it is asking. Placed beside the window where there is room. */
  _syncTrash() {
    const t = this.trash; if (!t) return;
    const show = this.isOpen || !!this.bagDrag || !!this.trashAsk;
    t.hidden = !show; if (!show) return;
    if (!this.isOpen) return;                                                            // (the Bag shut mid-drag: the bin stays where it was)
    const r = this.panel.getBoundingClientRect(), W = t.offsetWidth || 86, H = t.offsetHeight || 96, gap = 10, vw = innerWidth, vh = innerHeight;
    let x, y = Math.max(8, Math.min(vh - H - 8, r.top + r.height / 2 - H / 2));
    if (vw - r.right >= W + gap + 4) x = r.right + gap;
    else if (r.left >= W + gap + 4) x = r.left - gap - W;
    else if (Math.max(vw - r.right, r.left) >= 60) x = vw - r.right >= r.left ? vw - W - 4 : 4;              // (a little room: hug the screen edge, over the window's rim if need be)
    else { x = Math.max(8, r.right - W - 8); y = Math.min(vh - H - 8, r.bottom + gap); if (y + H > vh - 4) y = Math.max(8, r.top - H - gap); }   // (no room at the sides: below or above it)
    t.style.left = Math.round(x) + 'px'; t.style.top = Math.round(y) + 'px';
  }
  /** Is a screen point on (or very near) the bin? */
  _overTrash(x, y, near = 0) {
    const t = this.trash; if (!t || t.hidden) return false;
    const r = t.getBoundingClientRect();
    return x >= r.left - near && x <= r.right + near && y >= r.top - near && y <= r.bottom + near;
  }
  /** Ask about throwing this stack away (or stop asking: null). */
  _trashAsk(what) {
    this.trashAsk = what; const t = this.trash, ask = t.querySelector('.tAsk');
    ask.hidden = !what; t.classList.toggle('asking', !!what);
    if (what) {
      const def = ItemDefs[what.id], name = def ? def.name : what.id;
      ask.querySelector('img').src = ItemIcons.url(what.id);
      ask.querySelector('.tQ').textContent = `Throw away ${name}${what.count > 1 ? ' \u00D7' + what.count : ''}?`;
    }
    this._syncTrash();
  }
  _trashGo() {
    const w = this.trashAsk; this._trashAsk(null); if (!w) return;
    const s = this._slot(w.here);
    if (!s || s.id !== w.id) { this.game.events.emit('notice', { to: this.game.myId, text: 'That moved, so nothing was thrown away' }); return; }
    this.game.destroyItem(w.here.i, s.count, w.here.sec === 'pack', w.here.sec === 'chest');
    if (typeof Sfx !== 'undefined' && Sfx.bag) Sfx.bag(false);
  }

  /** A scroll handle drawn by the game: phones (Android Chrome especially) fade or hide the native scrollbar and ignore its styling, so this stays
   *  on screen while the bag is open, shows where you are, and can be dragged (or the track tapped) to move. The native bar is hidden in the CSS. */
  _initScrollHandle() {
    const body = this.body, track = document.createElement('div'), thumb = document.createElement('div');
    track.id = 'invScroll'; thumb.id = 'invScrollThumb'; track.appendChild(thumb); this.panel.appendChild(track);
    this.scrollTrack = track; this.scrollThumb = thumb;
    const range = () => { const th = thumb.offsetHeight, room = Math.max(1, track.clientHeight - th), max = Math.max(1, body.scrollHeight - body.clientHeight); return { room, max }; };
    let grab = null;
    thumb.addEventListener('pointerdown', e => { e.preventDefault(); e.stopPropagation(); thumb.setPointerCapture(e.pointerId); grab = { y: e.clientY, top: body.scrollTop }; thumb.classList.add('drag'); });
    thumb.addEventListener('pointermove', e => { if (!grab) return; const r = range(); body.scrollTop = grab.top + (e.clientY - grab.y) * r.max / r.room; });
    const end = () => { grab = null; thumb.classList.remove('drag'); };
    thumb.addEventListener('pointerup', end); thumb.addEventListener('pointercancel', end);
    track.addEventListener('pointerdown', e => { if (e.target !== track) return; e.preventDefault(); const r = range(), box = track.getBoundingClientRect(); body.scrollTop = (e.clientY - box.top - thumb.offsetHeight / 2) * r.max / r.room; });
    body.addEventListener('scroll', () => this._syncScrollHandle(), { passive: true });
    window.addEventListener('resize', () => this._syncScrollHandle());
    if (window.ResizeObserver) new ResizeObserver(() => this._syncScrollHandle()).observe(body);
  }
  /** Place the handle beside the body and size / position its thumb for how much there is to scroll. */
  _syncScrollHandle() {
    const body = this.body, track = this.scrollTrack, thumb = this.scrollThumb;
    if (!track || this.panel.hidden) return;
    const over = body.scrollHeight - body.clientHeight;
    track.style.display = over > 1 ? '' : 'none';
    if (over <= 1) return;
    track.style.top = body.offsetTop + 'px'; track.style.height = body.clientHeight + 'px';
    const th = Math.max(56, Math.round(body.clientHeight * body.clientHeight / body.scrollHeight));
    thumb.style.height = th + 'px';
    thumb.style.transform = `translateY(${Math.round(body.scrollTop / over * (body.clientHeight - th))}px)`;
  }

  get isOpen() { return !this.panel.hidden; }
  toggle() { this.isOpen ? this.close() : this.open(); }
  open() { const was = this.isOpen; this.panel.hidden = false; this.refresh(); this._syncScrollHandle(); if (!was) Sfx.bag(true); }                       // (the bag rustles open and shut; panels.closeAll() also calls close() on a closed bag: silent)
  close() { const was = this.isOpen; this.panel.hidden = true; this.picked = null; if (this.trashAsk && !this.bagDrag) this._trashAsk(null); this.refresh(); if (was) Sfx.bag(false); }

  _inv(sec) { return sec === 'chest' ? (this.game.chest ? this.game.chest.inventory : null) : sec === 'pack' ? (this.game.pack ? this.game.pack.inventory : null) : this.game.inventory; }
  _slot(ref) { const inv = ref && this._inv(ref.sec); return inv ? inv.getSlot(ref.i) : null; }
  /** A section ref as the server wants it. */
  static wire(ref) { return { pack: ref.sec === 'pack', chest: ref.sec === 'chest', i: ref.i }; }
  _picked() { return this._slot(this.picked); }

  _onSlotPressed(sec, i) {
    const here = { sec, i };
    if (!this.picked) { if (this._slot(here)) this.picked = here; }               // pick up
    else {
      const from = this.picked;
      if (from.sec !== sec || from.i !== i) {
        if (from.sec === 'me' && sec === 'me') this.game.moveSlot(from.i, i);
        else this.game.packMove(InventoryUI.wire(from), InventoryUI.wire(here));
      }
      this.picked = null;                                                           // put down (or cancel on the same slot)
    }
    this.destroyArmed = false;
    this.refresh();
  }
  /** A pony bag slot: with a pony bag picked from your bag, strap it on; a bag already there: take it off (it goes into your bag). */
  _onBagSlot(index) {
    const s = this._picked(), pack = this.game.pack;
    if (!pack) return;
    if (s && this.picked.sec === 'me' && Bags.isPonyBag(s.id) && !pack.bags[index]) { this.game.equip(this.picked.i); this.picked = null; }
    else if (pack.bags[index]) this.game.ponyBagOff(index);
    this.refresh();
  }
  /** The blue button: what makes sense for the picked stack. */
  _useAction() {
    const s = this._picked(), from = this.picked, g = this.game;
    if (!s) return null;
    const me = from.sec === 'me';
    if (me && Bags.isPlayerBag(s.id)) return { label: 'Wear bag', run: () => g.equip(from.i) };
    if (me && Bags.isPonyBag(s.id) && g.pack && g.pack.bags.includes('')) return { label: 'Put on pony', run: () => g.equip(from.i) };
    if (me && Wardrobe.slotFor(s.id) && !Bags.isPonyBag(s.id)) return { label: Wardrobe.isToolSlot(Wardrobe.slotFor(s.id)) ? 'Equip' : 'Wear', run: () => g.equip(from.i) };      // a tool goes into its tool slot, clothes onto you
    if (me && g.chest) return { label: 'To chest', run: () => g.packMove(InventoryUI.wire(from), { chest: true, i: -1 }) };
    if (me && g.pack && g.pack.inventory.size) return { label: 'To pony', run: () => g.packMove(InventoryUI.wire(from), { pack: true, i: -1 }) };
    if (!me) return { label: 'To my bag', run: () => g.packMove(InventoryUI.wire(from), { pack: false, i: -1 }) };
    return null;
  }
  /** Take it in hand (seeds, food, a building piece, the shovel...): the tool bar's selection is put aside until you choose a tool again. */
  _holdAction() {
    const s = this._picked(), from = this.picked;
    if (!s || from.sec !== 'me' || Bags.isPlayerBag(s.id) || Bags.isPonyBag(s.id)) return null;
    return { label: 'Hold', run: () => { this.game.holdFromBag(from.i); this.game.events.emit('closePanels'); } };
  }
  _hold() { const a = this._holdAction(); if (!a) return; a.run(); this.picked = null; this.destroyArmed = false; this.refresh(); }
  _use() { const a = this._useAction(); if (!a) return; a.run(); this.picked = null; this.destroyArmed = false; this.refresh(); }
  _drop(count) {
    const s = this._picked();
    if (!s) return;
    this.game.dropItem(this.picked.i, Math.min(count, s.count), this.picked.sec === 'pack', this.picked.sec === 'chest');
    if (count >= s.count) this.picked = null;
    this.destroyArmed = false; this.refresh();
  }
  _destroy() {
    const s = this._picked();
    if (!s) return;
    if (!this.destroyArmed) { this.destroyArmed = true; this.refresh(); return; }   // first tap asks, the second does it
    this.game.destroyItem(this.picked.i, s.count, this.picked.sec === 'pack', this.picked.sec === 'chest');
    this.picked = null; this.destroyArmed = false; this.refresh();
  }

  /** Tap to pick, tap to put down. Or drag a stack (a mouse: just drag; a finger: rest on it a moment, then drag): onto another slot to move it,
   *  onto the item bar to keep it there, onto one of your ponies (out in the world, behind the see-through Bag) to feed it. */
  _bindSlot(el, sec, i) {
    el.dataset.sec = sec; el.dataset.i = i;
    el.addEventListener('pointerdown', e => {
      e.stopPropagation();
      if (e.pointerType === 'mouse') { if (e.button !== 0) return; e.preventDefault(); }
      this._beginDrag(e, sec, i);
    });
  }
  _beginDrag(e, sec, i) {
    const here = { sec, i }, slot = this._slot(here);
    const clear = () => { for (const t of document.querySelectorAll('.dropover')) t.classList.remove('dropover'); };
    DragItem.begin(e, {
      icon: slot ? slot.id : '', count: slot ? slot.count : 0, canDrag: !!slot, longPress: 280,
      onTap: () => this._onSlotPressed(sec, i),
      onStart: () => { this.picked = here; this.destroyArmed = false; this.bagDrag = here; this._trashAsk(null); this.refresh(); this.panel.classList.add('dragging'); },
      onMove: (x, y) => {
        clear(); const over = this._targetAt(x, y) || this._barTarget(x, y); if (over) over.classList.add('dropover');
        const bin = this._overTrash(x, y, 6); this.trash.classList.toggle('over', bin);
        if (!over && !this._overTrash(x, y, 90) && this.isOpen && !this.panel.contains(document.elementFromPoint(x, y)) && DragItem.overWorld(x, y)) { this.closedByDrag = true; this.close(); }   // dragged out of the bag: it shuts, so there is room to reach a pony
      },
      onCancel: () => { clear(); this.bagDrag = null; this.trash.classList.remove('over'); this.panel.classList.remove('dragging'); this.picked = null; this.refresh(); this._syncTrash(); },
      onDrop: (x, y) => {
        clear(); this.panel.classList.remove('dragging'); this.bagDrag = null; this.trash.classList.remove('over');
        const target = this._targetAt(x, y), bar = DragItem.barAt(x, y), s = this._slot(here);
        if (s && this._overTrash(x, y, 6)) { this.picked = null; this.refresh(); this._trashAsk({ here, id: s.id, count: s.count }); return; }   // onto the bin: it asks first
        this._syncTrash();
        if (target && target.dataset.bag !== undefined) this._onBagSlot(Number(target.dataset.bag));
        else if (target) { const ts = target.dataset.sec; if (ts !== sec || Number(target.dataset.i) !== i) { this.picked = here; this._onSlotPressed(ts, Number(target.dataset.i)); return; } }
        else if (bar >= 0 && s) this.game.barPut(bar, s.id);                                              // onto the item bar: it stays there (the stack stays in the Bag)
        else if (s && DragItem.overWorld(x, y)) {                                                         // out into the world: onto a pony to give it, anywhere else to put one down there
          const pony = this.game.ponyAt && this.game.ponyAt(x, y);
          if (pony && sec === 'me') this.game.feedPonyFrom(pony.id, i);
          else if (pony) this.game.events.emit('notice', { to: this.game.myId, text: 'Move it into your own bag first' });
          else { const w = this.game.worldAt ? this.game.worldAt(x, y) : null; this.game.dropItem(i, 1, sec === 'pack', sec === 'chest', w); }
        }
        this.picked = null; this.refresh();
      }
    });
  }
  _barTarget(x, y) { const k = DragItem.barAt(x, y); return k >= 0 ? document.querySelector(`.slot[data-bar="${k}"]`) : null; }
  /** The slot (or pony bag slot) under a screen point, inside this panel. */
  _targetAt(x, y) {
    const el = document.elementFromPoint(x, y), t = el && el.closest('.slot[data-sec],button.invbag[data-bag]');
    return t && this.body.contains(t) ? t : null;
  }

  /** The pouches at the top of the Bag: tap one and only its things show (tap again for everything). Coins and pony coins have bags of their own (the buttons below). */
  static get POUCHES() {
    const TOYS = new Set(['balloon', 'bow', 'ribbon_blue', 'wrapped_gift', 'party_card', 'rainbow']);
    const apple = id => ItemDB.isApple(id), def = id => ItemDefs[id] || {};
    return [
      { id: 'apples', icon: '\u{1F34E}', name: 'Apples', has: id => apple(id) },
      { id: 'food', icon: '\u{1F955}', name: 'Food', has: id => !apple(id) && !!def(id).food },
      { id: 'toys', icon: '\u{1F381}', name: 'Toys', has: id => TOYS.has(id) || /^ribbon_|^bow_|^dress_/.test(id) }
    ];
  }

  /** Riding another pony of yours (or getting off): the Make main pony button comes and goes. */
  refreshPony() { this.refresh(); }

  /** Rebuild the sections when their shape changed (a new bag, another pony in reach), else just refill the slots. */
  _build() {
    const g = this.game, inv = g.inventory, belt = Bags.BELT, pack = g.pack, bag = g.gear.bag, chest = g.chest;
    const canMain = !!(pack && pack.riding && g.mainPonyHint && g.mainPonyHint());
    const shape = JSON.stringify([inv.size, bag, chest ? [chest.key, chest.inventory.size] : null, pack ? [pack.id, pack.name, pack.bags, pack.inventory.size, pack.riding, pack.main, canMain] : null]);
    if (shape === this.shape) return;
    this.shape = shape;
    const bagName = bag && ItemDefs[bag] ? ItemDefs[bag].name : 'No bag';
    const pouches = InventoryUI.POUCHES.map(q => `<button class="invpouch" data-pouch="${q.id}" tabindex="-1" title="${q.name}"><span>${q.icon}</span>${q.name}</button>`).join('')
      + `<button class="invpouch" data-open="openCoins" tabindex="-1" title="Your coin bag"><span><img alt="" src="${ItemIcons.url('gold_coin')}"></span>Coins</button><button class="invpouch" data-open="openPonyCoins" tabindex="-1" title="Your pony coin bag"><span>\u{2B50}</span>Pony coins</button>`;   // (the two coin bags open their own sacks)
    const html = [`<div class="invpouches">${pouches}</div><div class="invpurse"><img alt="" src="${ItemIcons.url('gold_coin')}"><b>Coins</b><span id="invCoins">0</span></div>`,
      '<div class="invgrid" data-sec="all">'];
    if (chest) html.push(`<div class="invsec chestsec"><span>\u{1F4E6} ${chest.name}</span><button id="invPutAway" tabindex="-1" title="Put everything from your bag and pockets into the chest (not your tools, clothes or what you hold)">\u{1F4E5} Put all away</button><small>never full \u00B7 tidies itself</small></div>`, '<!--chest-->');   // (the chest first: no scrolling past your bag to reach it)
    html.push(`<div class="invsec"><span>${bagName}</span><small>${belt} pockets + ${inv.size - belt} bag slots</small></div>`, '<!--me-->');
    if (pack) {                                                                                  // the pony's pack is part of the same grid: its slots follow yours, tinted
      const star = pack.main ? ' <span title="Your main pony: it follows you everywhere">&#x2605;</span>' : '';
      const mainBtn = canMain ? '<button id="invMainPony" tabindex="-1" title="Make it the pony that follows you everywhere">&#x2605; Make main</button>' : '';
      const packLook = this.game.animals && this.game.animals[pack.id] && this.game.animals[pack.id].look;
      html.push(`<div class="invsec pony"><span>${pack.riding ? 'Riding' : 'Beside you'}: ${packLook ? NameArt.htmlLook(pack.name, packLook) : NameArt.word(pack.name)}${star}</span>${mainBtn}<small>${pack.inventory.size} pack slots</small></div>`);
      html.push(`<div class="invbags">${pack.bags.map((b, k) => b
        ? `<button class="invbag filled" data-bag="${k}" tabindex="-1" title="Take the ${ItemDefs[b].name} off (into your bag)"><img alt="" src="${ItemIcons.url(b)}">${ItemDefs[b].name} &#x2715;</button>`
        : `<button class="invbag" data-bag="${k}" tabindex="-1" title="An empty bag slot: pick a pony bag from your bag, then tap here">empty bag slot</button>`).join('')}</div>`);
      html.push(pack.inventory.size ? '<!--pack-->' : '<div class="invnote">No bags on this pony yet: buy saddlebags at the General Store.</div>');
    } else html.push('<div class="invnote">Stand next to one of your ponies to open its pack.</div>');
    html.push('</div>');
    this.body.innerHTML = html.join('');
    this.slotEls = { me: [], pack: [], chest: [] };
    const fill = (marker, sec, n, list, num) => {                                               // swap a marker comment for n slots, all in the one grid
      const node = [...this.body.querySelector('.invgrid').childNodes].find(c => c.nodeType === 8 && c.data === marker);
      if (!node) return;
      for (let i = 0; i < n; i++) {
        const el = SlotView.create(i, num ? num(i) : '');
        if (num && i < belt) el.classList.add('belt');
        if (sec === 'pack') el.classList.add('ponyslot');
        this._bindSlot(el, sec, i);
        node.parentNode.insertBefore(el, node); list.push(el);
      }
      node.remove();
    };
    fill('me', 'me', inv.size, this.slotEls.me, i => (i < belt ? i + 1 : ''));
    if (chest) fill('chest', 'chest', chest.inventory.size, this.slotEls.chest);
    if (pack && pack.inventory.size) fill('pack', 'pack', pack.inventory.size, this.slotEls.pack);
  }

  refresh() {
    if (this.picked && !this._picked()) this.picked = null;
    this._build();
    const P = this.picked, coinEl = this.body.querySelector('#invCoins'), dropCoins = this.body.querySelector('#invDropCoins');
    if (coinEl) { const html = InventoryUI.coinHtml(this.game.inventory.coins); if (coinEl.dataset.h !== html) { coinEl.dataset.h = html; coinEl.innerHTML = html; } }
    if (dropCoins) dropCoins.disabled = !(this.game.inventory.purse > 0);
    this.slotEls.me.forEach((el, i) => {
      SlotView.fill(el, this.game.inventory.getSlot(i));
      el.classList.toggle('selected', i === this.game.hand);                                  // (the slot of the Bag item in hand)
      el.classList.toggle('picked', !!P && P.sec === 'me' && P.i === i);
    });
    this.slotEls.pack.forEach((el, i) => { SlotView.fill(el, this.game.pack.inventory.getSlot(i)); el.classList.toggle('picked', !!P && P.sec === 'pack' && P.i === i); });
    this.slotEls.chest.forEach((el, i) => { SlotView.fill(el, this.game.chest.inventory.getSlot(i)); el.classList.toggle('picked', !!P && P.sec === 'chest' && P.i === i); });
    const q = InventoryUI.POUCHES.find(x => x.id === this.pouch), sources = { me: this.game.inventory, pack: this.game.pack && this.game.pack.inventory, chest: this.game.chest && this.game.chest.inventory };
    for (const sec of ['me', 'pack', 'chest']) this.slotEls[sec].forEach((el, i) => { const it = q && sources[sec] && sources[sec].getSlot(i); el.classList.toggle('pouchOut', !!q && !(it && q.has(it.id))); });   // a pouch: only its things show
    for (const b of this.body.querySelectorAll('button[data-pouch]')) b.classList.toggle('on', b.dataset.pouch === this.pouch);
    this.body.classList.toggle('inPouch', !!q);
    const s = this._picked(), ponyBag = s && P.sec === 'me' && Bags.isPonyBag(s.id);
    for (const b of this.body.querySelectorAll('.invbag')) b.classList.toggle('target', !!ponyBag && !b.classList.contains('filled'));
    this._syncScrollHandle();
    if (!this.actions) return;
    const A = this.actions, def = s && ItemDefs[s.id], use = this._useAction();
    A.label.innerHTML = s ? InventoryUI.countLabel(def ? def.name : s.id, s.count) + (P.sec === 'pack' ? ' <small>(pony pack)</small>' : P.sec === 'chest' ? ' <small>(chest)</small>' : '') : '\u{1F446} Tap an item';
    A.use.hidden = !use; if (use) A.use.textContent = use.label;
    if (A.hold) A.hold.hidden = !this._holdAction();
    A.drop1.disabled = A.destroy.disabled = !s; A.dropAll.disabled = !s || s.count < 2;
    A.destroy.textContent = this.destroyArmed ? '\u{1F5D1}\uFE0F Sure?' : '\u{1F5D1}\uFE0F Bin';
    A.destroy.classList.toggle('armed', this.destroyArmed);
  }
}
