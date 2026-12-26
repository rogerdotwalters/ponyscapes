'use strict';
/* CLIENT - the Shop window: opens at a shop counter (the General Store's: shopSystem.js). What is for sale and what it costs, as the COINS the shop asks
 * for ("x2" beside the coin's picture, the same coin you have in your coin bag). Press Buy and the coin bag opens beside the window, just as it always looks,
 * and the counter shows a faded picture of each coin the price takes (the real kinds, as on the price tag), so a small child can match and drag them; a
 * picture lights up when its coin is dropped, and a bar fills. Only a coin that matches a waiting picture goes down (any other goes back in the bag).
 * When every picture is lit the shop takes the coins and hands over the goods. Click a slot to take a coin back. It closes when you walk away from the
 * counter. The server decides (shopSystem.js). */
class ShopUI {
  constructor({ panel, body, closeButton, game, requestOpen, coinBag }) {
    this.panel = panel; this.body = body; this.game = game; this.coinBag = coinBag; this.items = []; this.site = -1; this.since = 0;
    this.cart = new Map();                                                               // the cart: item id -> how many (nothing is paid until you check out)
    this.tab = 'buy';                                                                    // 'buy' or 'sell' (the General Store buys everything but coins)
    this.paying = null;                                                                  // { item, ask (coins the shop asks for), copper, offered, sent }
    closeButton.addEventListener('click', () => this.close());
    body.addEventListener('click', e => {
      const t = e.target.closest('button[data-tab]'); if (t) { this.tab = t.dataset.tab; this.refresh(); return; }
      const s = e.target.closest('button[data-sell]'); if (s) { this.game.sell(s.dataset.sell, s.dataset.count === 'all' ? 9999 : 1); return; }
      const add = e.target.closest('button[data-add]'); if (add && !add.disabled) { this._cartAdd(add.dataset.add, 1); return; }
      const inc = e.target.closest('button[data-inc]'); if (inc) { this._cartAdd(inc.dataset.inc, Number(inc.dataset.by)); return; }
      if (e.target.closest('button[data-clear]')) { this.cart.clear(); this.refresh(); return; }
      if (e.target.closest('button[data-checkout]') && !e.target.closest('button[data-checkout]').disabled) { this._checkout(); return; }
      if (e.target.closest('button[data-cancel]')) { this._stopPaying(); this.refresh(); return; }
      const chip = e.target.closest('[data-take]'); if (chip && this.paying && !this.paying.sent) this.coinBag.unoffer(Number(chip.dataset.take));
    });
    game.events.on('shop', e => { this.items = e.items || []; this.locked = e.locked || {}; this.site = e.site; this.name = e.name || 'Shop'; requestOpen(); });
    game.events.on('sold', e => {                                                              // the coins it earned pop up, as coin pictures
      if (e.to !== undefined && e.to !== game.myId) return;
      const pop = document.createElement('div'); pop.className = 'sellPop';
      pop.innerHTML = `<img alt="" src="${ItemIcons.url(e.item)}"> \u27A1\uFE0F ${ShopUI.askChips(e.copper)}`;
      document.body.appendChild(pop); setTimeout(() => pop.remove(), 1400);
    });
    game.events.on('bought', () => { if (this.paying) { this.cart.clear(); this._stopPaying(); this.refresh(); } });
    for (const ev of ['inventoryChanged', 'packChanged', 'gearChanged']) game.events.on(ev, () => this.isOpen && !this.paying && this.refresh());
  }
  get isOpen() { return !this.panel.hidden; }
  open() { this.panel.hidden = false; this._stopPaying(); this.refresh(); }
  close() { this.panel.hidden = true; this._stopPaying(); }
  /** Walked away from the counter: close. */
  tick(frameMs) {
    if (!this.isOpen || (this.since += frameMs) < 300) return;
    this.since = 0;
    if (!Shops.counterNear(this.game.map, this.game.local)) this.close();
  }
  _have(item) { const g = this.game; return g.inventory.count(item) + (g.pack ? g.pack.inventory.count(item) : 0); }
  static what(id, gear) {
    const bag = ItemDB.getBag(id);
    if (!bag) return '';
    if (bag.for === 'player') return `A bag for you: ${bag.slots} slots (yours has ${Bags.slots((gear && gear.bag) || CONFIG.sim.inventory.starterBag)})`;
    return `A pony bag: ${bag.slots} pack slots (ponies wear two or more)`;
  }

  /** A price as the real coins it takes, biggest first: "[gold] x2 [silver] x3" (the same coins as in the coin bag, so a small child can match and drag them). */
  static askChips(copper, offered = null) {
    const need = Coins.fromTotal(copper), met = offered && Coins.total(offered) >= copper, out = [];
    for (let t = Coins.N - 1; t >= 0; t--) if (need[t]) out.push(`<span class="coinChip kid${met ? ' met' : ''}" title="${need[t]} ${Coins.TIERS[t].name} coin${need[t] === 1 ? '' : 's'}"><img alt="${Coins.TIERS[t].name}" src="${ItemIcons.url(Coins.TIERS[t].id)}"><b style="color:${need[t] <= 10 ? Numbers.color(need[t]) : '#b8860b'}">x${need[t]}</b></span>`);
    return `<span class="coinChips">${out.join('')}</span>`;
  }
  /** What is on the shelf for you right now: a tool you have (or just bought) is gone, seeds only in season (Shops.forSale). */
  _shelf() { const g = this.game, who = { tick: g.clockTick, inv: g.inventory, gear: g.gear }; return this.items.filter(id => Shops.inSeason(id, who.tick) && !(Shops.oneOnly(id) && Shops.owns(id, who.inv, who.gear))); }
  _cartAdd(id, by) {
    const n = Math.max(0, Math.min(Shops.oneOnly(id) ? 1 : 99, (this.cart.get(id) || 0) + by));
    if (n) this.cart.set(id, n); else this.cart.delete(id);
    this.refresh();
  }
  /** The cart as [[item, count]...], without anything the counter no longer sells. */
  _lines() { const shelf = this._shelf(); return [...this.cart].filter(([id]) => shelf.includes(id)); }
  /** What the cart costs: { copper, others: [[item, n]...] } (the same sums the server makes). */
  _total(lines = this._lines()) { return { copper: Shops.cartCoinPrice(lines), others: Shops.cartOthers(lines) }; }
  _canPay(lines = this._lines()) {
    const { copper, others } = this._total(lines);
    return lines.length > 0 && (this.game.inventory.purse || 0) >= copper && others.every(([item, n]) => this._have(item) >= n);
  }

  /* ---- checking out: put the coins for the whole cart on the counter ---- */
  _checkout() {
    const lines = this._lines(), { copper } = this._total(lines), g = this.game;
    if (!this._canPay(lines)) return;
    if (copper <= 0) { g.checkout(lines, Coins.empty()); return; }                      // (nothing to pay in coins: the server takes whatever else it asks for)
    this.paying = { cart: lines, copper, offered: Coins.empty(), sent: false };
    this.panel.classList.add('paying');
    this.refresh();
    const zone = this.body.querySelector('#shopCounter');
    const need = Coins.fromTotal(copper);
    if (typeof ReadAloud !== 'undefined') ReadAloud.hint('Find the same coins in your bag and drag each one onto its picture.');
    this.coinBag.startPay({                                                              // only the coins on the counter's pictures go on it (match the coin!)
      zone, onOffer: offered => this._offered(offered),
      slotAt: () => -1,
      accepts: t => !!this.paying && this.paying.offered[t] < need[t],
      onReject: t => this._reject(t),
      onOver: () => {}
    });
  }
  _stopPaying() { if (this.paying) { this.paying = null; this.coinBag.endPay(); } this.panel.classList.remove('paying'); }
  _offered(offered) {
    const pay = this.paying; if (!pay || pay.sent) return;
    pay.offered = offered;
    if (Coins.total(offered) >= pay.copper) {                                           // enough on the counter: the shop takes it
      pay.sent = true; this.game.checkout(pay.cart, offered); this.coinBag.commitOffer();
      this._drawPay();
      setTimeout(() => { if (this.paying === pay) { pay.sent = false; this._drawPay(); } }, 1800);   // (if the shop refused, the coins come back to the bag and you can try again)
      return;
    }
    this._drawPay();
  }
  /** A coin that matches no picture still waiting on the counter: it goes back in the bag, and the counter says so. */
  _reject(t) {
    const pay = this.paying; if (!pay) return;
    const need = Coins.fromTotal(pay.copper);
    pay.note = need[t] ? `That is all the ${Coins.TIERS[t].name} coins!` : 'Find a coin that matches a picture!';
    if (typeof ReadAloud !== 'undefined') ReadAloud.hint(pay.note); clearTimeout(pay.noteTimer); pay.noteTimer = setTimeout(() => { if (this.paying === pay) { pay.note = ''; this._drawPay(); } }, 2500);
    this._drawPay();
  }
  /** The counter: a faded picture of every coin the price takes (the real kinds, biggest first), lit up as you drop that kind on it (tap a lit one to take
   *  it back): only a coin that matches a waiting picture goes down. And how far it all goes toward the price. */
  _drawPay() {
    const pay = this.paying, zone = this.body.querySelector('#shopCounter'); if (!pay || !zone) return;
    const got = Coins.total(pay.offered), part = Math.min(1, got / (pay.copper || 1)), need = Coins.fromTotal(pay.copper), cells = [];
    const pic = (t, cls, take) => `<span class="payGhost ${cls}"${take ? ` data-take="${t}" title="Take it back"` : ''}><img alt="${Coins.TIERS[t].name}" src="${ItemIcons.url(Coins.TIERS[t].id)}"></span>`;
    for (let t = Coins.N - 1; t >= 0; t--) for (let i = 0; i < need[t]; i++) cells.push(pic(t, i < pay.offered[t] ? 'lit' : '', i < pay.offered[t]));
    zone.innerHTML = pay.sent ? '<span class="paying">Paying...</span>' : cells.join('');
    const bar = this.body.querySelector('#payBar'); if (bar) { bar.style.setProperty('--p', (part * 100).toFixed(1) + '%'); bar.classList.toggle('full', part >= 1); }
    const sum = this.body.querySelector('#paySum'); if (sum) sum.innerHTML = `<img alt="" src="${ItemIcons.url('gold_coin')}"> ${Coins.format(got, true)} / ${Coins.format(pay.copper, true)}`;
    const note = this.body.querySelector('#shopPaid'); note.classList.toggle('warn', !!pay.note);
    note.textContent = pay.sent ? '' : pay.note || 'Drag each coin from your bag onto its picture';
  }

  refresh() {
    const g = this.game, site = BuildingSites.list[this.site], purse = InventoryUI.coinHtml(g.inventory.coins);
    if (this.paying) {                                                                  // the counter: what the shop asks for, and where the coins go
      const cart = this.paying.cart, [id] = cart[0], count = cart.reduce((sum, [, n]) => sum + n, 0), title = cart.length === 1 && cart[0][1] === 1 ? ItemDefs[id].name : `Your cart (${count} items)`;
      this.body.innerHTML = `<div class="payTitle"><img alt="" src="${ItemIcons.url(id)}"><span>${title}</span><small>${this.name || (site ? site.def.name : 'Shop')}</small></div>` +
        `<div class="shopPay"><div class="askLine"><span>Put down:</span><span class="paySum" id="paySum"></span></div><div class="payBar" id="payBar"><i></i></div><div id="shopCounter"></div><div class="paidRow" id="shopPaid"></div>` +
        `<div class="gempty">Find the same coins in your coin bag and drag each one onto its picture.</div><div class="payBtns"><button class="tbig alt" data-cancel>Cancel</button></div></div>`;
      this._drawPay(); return;
    }
    if (this.tab === 'sell' && !Shops.buysAt(site)) this.tab = 'buy';
    const tabs = !Shops.buysAt(site) ? '' : `<div class="shopTabs"><button data-tab="buy" class="${this.tab === 'buy' ? 'on' : ''}">\u{1F6CD}\uFE0F Buy</button><button data-tab="sell" class="${this.tab === 'sell' ? 'on' : ''}">\u{1F4B0} Sell</button></div>`;
    if (this.tab === 'sell') { this._drawSell(site, purse, tabs); return; }
    const rows = this._shelf().map(id => {
      const def = ItemDefs[id], price = Shops.price(id), copper = Shops.coinPrice(price), others = price.filter(([item]) => !Coins.isCoin(item)), inCart = this.cart.get(id) || 0;
      const cost = (copper ? ShopUI.askChips(copper) : '') + others.map(([item, n]) => `<span class="need${this._have(item) < n ? ' missing' : ''}">x${n}<img alt="" src="${ItemIcons.url(item)}"></span>`).join(' ');
      return `<div class="recipe"><div class="out"><img alt="" src="${ItemIcons.url(id)}">${inCart ? `<span class="qty">${inCart}</span>` : ''}</div><div class="info"><div class="name">${NameArt.word(def.name)}</div><small class="gwho">${ShopUI.what(id, g.gear)}</small><div class="needs">${cost}</div></div><button class="shopbuy" data-add="${id}" title="Add to the cart">\u2795</button></div>`;
    });
    this.body.innerHTML = `<div class="shophead">\u{1F3EA} ${ShopUI.shortName(this.name || (site ? site.def.name : 'Shop'))} <span class="shopPurse">${purse}</span></div>` + tabs + this._cartHtml() + (rows.join('') || '<div class="gnone">Nothing for sale.</div>') + Object.entries(this.locked || {}).filter(([, ids]) => ids.length).map(([lv, ids]) => `<div class="gnone shoplock">\u{1F512} Level ${lv}: ${ids.map(id => `<img alt="" title="${(ItemDefs[id] || { name: id }).name}" src="${ItemIcons.url(id)}">`).join('')}</div>`).join('');
  }

  /** "General Store · Level 2 (Novice)" -> "General Store ⭐2". */
  static shortName(t) { const m = /^(.*?) · Level (\d+)/.exec(t || ''); return m ? `${m[1]} <span class="shoplv">\u2B50${m[2]}</span>` : t; }
  /** The cart box: each line with - / + buttons, the total, and Checkout (the only place you pay). */
  _cartHtml() {
    const lines = this._lines();
    if (!lines.length) return '<div class="shopCart empty">\u{1F6D2} Tap \u2795 to pick things</div>';
    const { copper, others } = this._total(lines), ok = this._canPay(lines);
    const list = lines.map(([id, n]) => `<div class="cartLine"><img alt="" src="${ItemIcons.url(id)}"><span class="cartName">${NameArt.word(ItemDefs[id].name)}</span><button class="cartBtn" data-inc="${id}" data-by="-1" title="One fewer">-</button><b class="cartQty" style="color:${Numbers.color(n)}">${n}</b><button class="cartBtn" data-inc="${id}" data-by="1" title="One more">+</button></div>`).join('');
    const cost = (copper ? ShopUI.askChips(copper) : '') + others.map(([item, n]) => `<span class="need${this._have(item) < n ? ' missing' : ''}">x${n}<img alt="" src="${ItemIcons.url(item)}"></span>`).join(' ');
    return `<div class="shopCart"><div class="cartHead">\u{1F6D2} Cart</div>${list}<div class="cartTotal">${cost}</div>` +
      `<div class="cartBtns"><button class="shopbuy" data-checkout${ok ? '' : ' disabled'}>\u2705 Buy it!</button><button class="shopbuy alt" data-clear>\u{1F5D1}\uFE0F</button></div>${ok ? '' : '<small class="cartWarn">\u{1FA99} Not enough coins</small>'}</div>`;
  }

  /** The Sell tab, made for a small child: a big picture of each thing in the bag the shop buys, how many you have on it, and the coins it
   *  earns as coin pictures under it. Tap a picture: one is sold (it pops). A small "all" button sells the whole pile. Tools, lassos and
   *  bags are never here (Shops.sellable). */
  _drawSell(site, purse, tabs) {
    const have = {};
    for (const s of this.game.inventory.slots) if (s && Shops.sellable(s.id)) have[s.id] = (have[s.id] || 0) + s.count;
    const lv = typeof LEVELS !== 'undefined' ? 1 + LEVELS.sell * (Shops.level(site, this.game.worldMap) - 1) : 1;
    const tiles = Object.entries(have).sort((a, b) => ItemDefs[a[0]].name.localeCompare(ItemDefs[b[0]].name)).map(([id, n]) => {
      const each = Math.round(Shops.sellPrice(id) * lv);
      return `<div class="sellTile"><button class="sellPic" data-sell="${id}" data-count="1" title="Sell one ${ItemDefs[id].name}"><img alt="" src="${ItemIcons.url(id)}"><span class="sellN">${n}</span></button>` +
        `<div class="sellGet">${ShopUI.askChips(each)}</div>${n > 1 ? `<button class="sellAll" data-sell="${id}" data-count="all" title="Sell all ${n}">all ${n}</button>` : ''}</div>`;
    });
    if (!this._sellHint) { this._sellHint = true; if (typeof ReadAloud !== 'undefined') ReadAloud.hint('Tap a picture to sell it for coins!'); }
    this.body.innerHTML = `<div class="shophead">\u{1F3EA} ${ShopUI.shortName(this.name || (site ? site.def.name : 'Shop'))} <span class="shopPurse">${purse}</span></div>` + tabs +
      (tiles.length ? `<div class="sellHelp">\u{1F446} Tap a picture to sell it</div><div class="sellGrid">${tiles.join('')}</div>` : '<div class="gnone">\u{1F392} Nothing to sell. Bring flowers, fruit and treasures!</div>');
  }
}
