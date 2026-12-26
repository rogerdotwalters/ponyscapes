'use strict';
/* SHARED - shops. A building whose data has `shop: [item ids]` sells those items at its shop counter (any furniture with `shop: true`, like the
 * Shop Counter). Walk up to the counter and press the interact key: the Shop window lists what is for sale and what it costs (each item's
 * `price` in its data table, in gold coins). Buying is decided by the server: it takes the coins from your bag (and then from the pack of
 * the pony beside you) and puts what you bought in your bag (or that pack). The General Store sells bags (data/items/bags.js). */
const SHOP_REACH = 1.4;
const Shops = {
  /** What a building site sells: [item ids] that exist and have a price. */
  stock(site, map) {
    const list = site && site.def && Array.isArray(site.def.shop) ? site.def.shop.slice() : [], lv = Shops.level(site, map);
    if (site && site.def && site.def.more) for (const [need, more] of Object.entries(site.def.more)) if (lv >= +need && Array.isArray(more)) for (const id of more) if (!list.includes(id)) list.push(id);   // (a better shop sells more: craftLevels.js)
    return list.filter(id => ItemDefs[id] && Array.isArray(ItemDefs[id].price) && ItemDefs[id].price.length); },
  /** Does this shop buy from you (the Sell tab)? Every shop does when CONFIG.shopSelling is on; else only one marked `buys`, with playerSelling. */
  buysAt(site) { return !!(site && site.def) && (CONFIG.shopSelling || (CONFIG.playerSelling && !!site.def.buys)); },
  /** Can this item be sold at a shop? Not coins, not your tools, lassos or bags (a young player would sell their lasso by accident). */
  sellable(id) { return !!ItemDefs[id] && !Coins.isCoin(id) && !Shops.oneOnly(id) && Shops.sellPrice(id) > 0; },
  /** A ONE-OF item: a tool, a lasso, a bag (anything that stacks to 1). You own at most one of each kind (a Silk Lasso and a Gold Lasso, yes;
   *  two Silk Lassos, no), so a shop does not offer one you have, and a cart holds one. */
  oneOnly(id) { const d = ItemDefs[id]; return !!d && !!(d.tool || d.lasso || d.bag || d.maxStack === 1); },
  /** Do you have it already: in the bag, or worn/held (gear)? */
  owns(id, inv, gear) { return !!(inv && inv.count(id) > 0) || !!(gear && Object.values(gear).some(v => v === id || (Array.isArray(v) && v.includes(id)))); },
  /** Seeds sell only in their season (crops.js `seasons`); anything else always. No tick: no check. */
  inSeason(id, tick) { const d = ItemDefs[id]; return !d || !d.seed || !Number.isFinite(tick) || typeof Farming === 'undefined' || Farming.inSeason(d.seed, Seasons.at(tick).index); },
  /** What a shop offers YOU now: its stock, less seeds out of season and one-of items you own. `who`: { tick, inv, gear }. */
  forSale(site, map, who = {}) { return Shops.stock(site, map).filter(id => Shops.inSeason(id, who.tick) && !(Shops.oneOnly(id) && Shops.owns(id, who.inv, who.gear))); },
  /** A village shop's level (1 for the wagon, the stand, or without the world map). */
  level: (site, map) => typeof Levels !== 'undefined' && map ? Levels.hall(map, Levels.shopKey(site)) : 1,
  /** What a shop locks away until it grows: { level: [item ids] }. */
  locked(site, map) {
    const lv = Shops.level(site, map), out = {};
    if (site && site.def && site.def.more) for (const [need, more] of Object.entries(site.def.more)) if (lv < +need) out[need] = more.filter(id => ItemDefs[id] && Array.isArray(ItemDefs[id].price) && ItemDefs[id].price.length);
    return out;
  },
  /** The name a shop shows: its level too, once it has one. */
  title(site, map) {
    const name = site && site.def ? site.def.name : 'Shop', key = typeof Levels !== 'undefined' ? Levels.shopKey(site) : null;
    return key && map ? `${name} · Level ${Shops.level(site, map)} (${Levels.name(Shops.level(site, map))})` : name;
  },
  /** An item's price: [[item, count]...]. */
  price: id => (ItemDefs[id] && ItemDefs[id].price) || [],
  /** What a price asks for in coins, in COPPER (the coin entries of the price, any kind of coin, added up). */
  /** In copper, rounded UP to whole coins (gold, 100 copper): a young player only ever sees and pays whole coins. */
  coinPrice: price => { const c = price.reduce((sum, [item, n]) => sum + (Coins.isCoin(item) ? n * Coins.value(item) : 0), 0), u = Coins.value('gold_coin'); return c > 0 ? Math.ceil(c / u) * u : 0; },
  /** A cart from the client, cleaned: [[item id, count]...] of things this shop sells (whole counts of 1 to 99, at most 24 kinds, repeats merged). */
  cleanCart(lines, site, map, who) {
    const stock = who ? Shops.forSale(site, map, who) : Shops.stock(site, map), merged = new Map();
    for (const l of Array.isArray(lines) ? lines.slice(0, 48) : []) {
      const item = Array.isArray(l) ? l[0] : null, n = Math.floor(+(Array.isArray(l) ? l[1] : 0));
      if (typeof item !== 'string' || !stock.includes(item) || !(n >= 1)) continue;
      merged.set(item, Math.min(Shops.oneOnly(item) ? 1 : 99, (merged.get(item) || 0) + Math.min(99, n)));
    }
    return [...merged].slice(0, 24);
  },
  /** What a cart asks for in coins, in COPPER. */
  cartCoinPrice: cart => cart.reduce((sum, [item, n]) => sum + Shops.coinPrice(Shops.price(item)) * n, 0),
  /** What a cart asks for besides coins: [[item, count]...]. */
  cartOthers(cart) {
    const out = new Map();
    for (const [item, n] of cart) for (const [need, k] of Shops.price(item)) if (!Coins.isCoin(need)) out.set(need, (out.get(need) || 0) + k * n);
    return [...out];
  },
  /** What the shop pays for ONE of an item, in COPPER (0 = it buys nothing: coins). Every other item sells. In order: the item's own `sell` (copper, in its data); 40% of what the
   *  shop charges for it; 60% of what its ingredients sell for; food by what it fills (2 copper a point); a tool or weapon by its damage; else by rarity. At least 1. */
  sellPrice(id, depth = 0) {
    const def = ItemDefs[id];
    if (!def || Coins.isCoin(id) || depth > 4) return 0;
    if (Shops._sell[id] !== undefined) return Shops._sell[id];
    const own = Number.isFinite(+def.sell) ? Math.max(0, Math.round(+def.sell)) : null, buy = Shops.coinPrice(Shops.price(id));
    let v;
    if (own !== null) v = own;
    else if (buy > 0) v = buy * 0.4;
    else if (Array.isArray(def.craft) && def.craft.length) v = 0.6 * def.craft.reduce((sum, [item, n]) => sum + Shops.sellPrice(item, depth + 1) * (+n || 1), 0);
    else if (def.food) v = ((+def.food.hunger || 0) + (+def.food.thirst || 0)) * 2;
    else if (def.tool) v = 60 + 40 * (+def.tool.damage || 0);
    else v = Shops.RARITY_SELL[def.rarity] || Shops.RARITY_SELL.common;
    v = own === 0 ? 0 : Math.max(1, Math.round(v));
    if (depth === 0) Shops._sell[id] = v;
    return v;
  },
  RARITY_SELL: { common: 20, uncommon: 60, rare: 200, epic: 600, legendary: 2000 },                       // copper, for something with no price, recipe, food value or tool
  _sell: {},
  /** Pure (client + server): a shop counter within reach of p in this room? { site, dist } or null. */
  counterNear(map, p) {
    const wagon = typeof Wagon !== 'undefined' ? Wagon.near(map, p) : null;                          // the Travelling Merchant's wagon, outdoors (merchantSystem.js)
    if (wagon) return wagon;
    const stand = typeof AppleStand !== 'undefined' ? AppleStand.near(map, p) : null;                 // the Apple Stand (appleHarvest.js)
    if (stand) return stand;
    if (!map || map.kind !== 'room' || !map.plan || !map.plan.layout) return null;
    const site = Grids.siteOf(map.grid);
    if (!Shops.stock(site).length) return null;
    let best = null;
    for (const f of map.plan.layout.furniture) {
      const def = FurnitureDefs.get(f.id);
      if (!def || !def.shop) continue;
      const dx = Math.max(f.x - p.x, 0, p.x - (f.x + f.w)), dy = Math.max(f.y - p.y, 0, p.y - (f.y + f.h)), d = Math.hypot(dx, dy);
      if (d <= SHOP_REACH && (!best || d < best.dist)) best = { site, dist: d };
    }
    return best;
  }
};

function findShopInteraction(map, p) {
  const near = Shops.counterNear(map, p);
  return near ? { kind: 'shop', label: near.site.index === 'wagon' ? 'Wagon' : near.site.index === 'stand' ? 'Apple Stand' : 'Shop', dist: near.dist, site: near.site.index } : null;
}
Interactions.extra.push(findShopInteraction);
InteractionHandlers.shop = (server, id, p, action) => {
  const site = typeof action.site === 'string' ? (Shops.counterNear(server.mapOf(p), p) || {}).site : BuildingSites.list[action.site];
  server.pendingEvents.push({ type: 'shop', to: id, site: action.site, name: Shops.title(site, server.map), items: Shops.forSale(site, server.map, { tick: server.tick, inv: server.inventories[id], gear: p.gear }), locked: Shops.locked(site, server.map) });
};

/** Server side: buying and selling. Added to GameServer. */
Object.assign(GameServer.prototype, {
  /** Sell `count` of an item from the bag at a shop counter (the General Store buys EVERYTHING but coins). The coins go straight into the purse. */
  _sell(id, itemId, count) {
    const p = this.players[id], inventory = this.inventories[id], near = p && Shops.counterNear(this.mapOf(p), p);
    if (!near) { this._notice(id, 'Walk up to the shop counter to sell'); return; }
    if (!Shops.buysAt(near.site)) return;                                                  // (selling is switched off: config.js)
    if (!Shops.sellable(itemId)) { this._notice(id, 'The shop does not buy that'); return; }
    const each = Math.round(Shops.sellPrice(itemId) * (1 + (typeof LEVELS !== 'undefined' ? LEVELS.sell * (Shops.level(near.site, this.map) - 1) : 0)));   // (a better General Store pays more)
    if (!each) { this._notice(id, 'The shop does not buy that'); return; }
    const n = Math.min(inventory.count(itemId), Math.max(1, Math.floor(+count) || 1));
    if (n < 1) return;
    const total = each * n;
    if (inventory.purse + total > Coins.MAX_TOTAL) { this._notice(id, 'Your coin purse is full'); return; }
    inventory.remove(itemId, n);
    Coins.add(inventory._coins, 0, total); Coins.merge(inventory._coins);                                    // (copper in; the purse merges up)
    this.inventoryRev[id]++;
    this.pendingEvents.push({ type: 'sold', to: id, item: itemId, count: n, copper: total, x: p.x, y: p.y });
    this._notice(id, `Sold ${n} ${ItemDefs[itemId].name} for ${Coins.format(total)}`);
  },

  /** `lines`: the cart, [[item id, count]...] (one item with a count of 1 is a plain purchase). `pay`: the coins the player put on the counter (an array of counts, copper
   *  first). The coin part of the total is taken from THEM (the shop gives change when a bigger coin was needed); anything else a price asks for comes out of the bag
   *  (and the pack beside you) as before. Everything in the cart is bought at once or nothing is. */
  _buy(id, lines, pay) {
    if (typeof lines === 'string') lines = [[lines, 1]];
    const p = this.players[id], inventory = this.inventories[id], near = p && Shops.counterNear(this.mapOf(p), p);
    if (!near) { this._notice(id, 'Walk up to the shop counter to buy'); return; }
    const cart = Shops.cleanCart(lines, near.site, this.map, { tick: this.tick, inv: inventory, gear: p.gear });
    if (!cart.length) { if (Array.isArray(lines) && lines.some(l => Array.isArray(l) && Shops.oneOnly(l[0]) && Shops.owns(l[0], inventory, p.gear))) this._notice(id, 'You have one of those already!'); return; }
    const pony = this._packPonyOf(id), pack = pony ? pony.pack : null, coinPrice = Shops.cartCoinPrice(cart), others = Shops.cartOthers(cart);
    const have = item => inventory.count(item) + (pack ? pack.count(item) : 0);
    const short = others.find(([item, n]) => have(item) < n);
    if (short) { this._notice(id, `You need ${short[1]} ${ItemDefs[short[0]].name.toLowerCase()}s for your cart (you have ${have(short[0])})`); return; }
    const paid = Coins.sanitize(pay), paidTotal = Coins.total(paid);
    if (coinPrice > 0) {
      if (inventory.coins === null || inventory.purse < paidTotal) { this._notice(id, 'Put coins from your bag on the counter'); return; }   // (coins are kinds, not counts: any coin you can afford can go on the counter, coinBagUI.js)
      if (paidTotal < coinPrice) { this._notice(id, `The counter needs ${Coins.format(coinPrice)}: you put down ${Coins.format(paid)}`); return; }
    }
    const trialInv = inventory.clone(), trialPack = pack ? pack.clone() : null;                // pay, then see whether it all fits
    for (const [item, n] of others) { const fromBag = Math.min(trialInv.count(item), n); trialInv.remove(item, fromBag); if (n > fromBag) trialPack.remove(item, n - fromBag); }
    if (coinPrice > 0) {
      trialInv.purse = trialInv.purse - coinPrice;                                                // the coins on the counter go to the shop, and the change comes back
    }
    for (const [itemId, n] of cart) {
      let left = trialInv.add(itemId, n);
      if (left && trialPack) left = trialPack.add(itemId, left);
      if (left) { this._notice(id, `No room in your bag for the ${ItemDefs[itemId].name}`); return; }
    }
    inventory.adopt(trialInv); if (pack) pack.slots = trialPack.slots;
    this.inventoryRev[id]++;
    if (this._shopGain) this._shopGain(id, near.site, coinPrice);                              // (the shop grows with what you buy: craftLevels.js)
    if (this._bankShopSale) this._bankShopSale(near.site, coinPrice);                         // (and its town's treasury takes a share: townBank.js)                              // (the shop grows with what you buy: craftLevels.js)
    for (const [itemId] of cart) this.pendingEvents.push({ type: 'bought', to: id, item: itemId, x: p.x, y: p.y });
    const [first] = cart[0], what = cart.length === 1 && cart[0][1] === 1 ? `the ${ItemDefs[first].name}` : cart.map(([item, n]) => `${n} ${ItemDefs[item].name}`).join(', ');
    this._notice(id, `You bought ${what}` + (coinPrice > paidTotal ? '' : paidTotal > coinPrice ? ` (change: ${Coins.format(paidTotal - coinPrice)})` : '') + (cart.length === 1 && Bags.isPlayerBag(first) ? ': wear it from your bag (Wear bag) or Gear' : cart.length === 1 && Bags.isPonyBag(first) ? ': put it on your pony from your bag (Put on pony)' : ''));
  }
});
