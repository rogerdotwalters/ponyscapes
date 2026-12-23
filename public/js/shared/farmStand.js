'use strict';
/* SHARED - the FARM STAND (Village.farmStand: a little stand on the road beside the pasture). Selling to the shops is switched off in this game
 * (CONFIG.playerSelling), so the barn's goods are sold the farm way: you put them out on the stand, a pony of yours runs it, and the ponies of
 * the village buy from it while it is open (OPEN hours). Each sale puts its price in the stand's TILL, kept for whoever stocked that thing;
 * Collect empties your share into your purse.
 *   Walk up to the stand's front and press the interact key: the Farm Stand window (client/ui/barnUI.js FarmStandUI) shows the seller (choose one
 *   of your ponies, as a caretaker: it has a.keeper = 'farmstand' and stands behind the counter), the shelf, what in your bag it can sell (FarmStand.ITEMS)
 *   and your coins in the till.
 *   The server's state (server.stand: { keeper, shelf: [{ item, n, by }], till: { <player key>: copper }, t }) is saved with the interiors; the clients
 *   see map.farmStand (sent with the stockpiles). */
const FarmStand = {
  SITE: 'farmstand',
  ITEMS: ['milk', 'egg', 'wool', 'truffle', 'shed_skin', 'cheese', 'butter', 'berry_yogurt', 'milkshake', 'custard', 'cheese_toastie', 'cheese_omelette', 'truffle_cheese', 'cocoa_truffle'],
  SHELF_MAX: 60,                     // things on the shelf, all players together
  SALE_SECONDS: 40,                  // a pony comes by to buy something this often while it is open
  OPEN: [7, 19],                     // the hours it is open (a seller sleeps at night)
  REACH: 1.6,                        // how close to its middle the interact key reaches it (from the road behind or the grass in front)
  WINDOW_REACH: 6,                   // how far you may walk off before its window closes
  LINES: ['Fresh from the barn!', 'Thank you! Come again!', 'Cheese, lovely cheese!', 'Eggs, milk and more!', 'Enjoy it!', 'Lovely day for a treat!'],
  spot: () => (typeof Village !== 'undefined' ? Village.farmStand : null),
  /** Is p (outdoors) at the stand's front? -> distance or -1. */
  dist(map, p) {
    const S = FarmStand.spot();
    if (!S || !p || gridOf(p) || (map && map.kind === 'room')) return -1;
    return Math.hypot((p.x - S.mid.x) * 0.8, p.y - S.mid.y);
  },
  near(map, p, reach = FarmStand.REACH) { const d = FarmStand.dist(map, p); return d >= 0 && d <= reach; },
  /** What a pony pays for one, in copper: its shop price (whole), else twice what a shop would give, in silver coins. */
  priceOf(item) {
    const def = ItemDefs[item];
    if (!def) return 0;
    const own = Array.isArray(def.price) ? def.price.reduce((s, [c, n]) => s + (Coins.isCoin(c) ? n * Coins.value(c) : 0), 0) : 0;
    if (own > 0) return own;
    const silver = Coins.value('silver_coin');
    return Math.max(silver, Math.round(Shops.sellPrice(item) * 2 / silver) * silver);
  },
  isOpen(tick) { const h = ((GameSettings.totalHours(tick) % 24) + 24) % 24; return h >= FarmStand.OPEN[0] && h < FarmStand.OPEN[1]; }
};

function findFarmStand(map, p) {
  if (p.asleep) return null;
  const d = FarmStand.dist(map, p);
  return d >= 0 && d <= FarmStand.REACH ? { kind: 'farmStand', label: 'Farm Stand', dist: d, tx: FarmStand.spot().tx, ty: FarmStand.spot().ty } : null;
}
Interactions.extra.push(findFarmStand);
InteractionHandlers.farmStand = (server, id) => server._standMenu(id);

Object.assign(GameServer.prototype, {
  _standState() { return this.stand || (this.stand = { keeper: '', shelf: [], till: {}, t: 0 }); },
  _standKey(id) { return this.playerKeys[id] || 'seat:' + id; },
  /** Send a player the stand's window (`quiet`: only if it is open already). */
  _standMenu(id, quiet) {
    this._standSync();
    this.pendingEvents.push({ type: 'standMenu', to: id, quiet: !!quiet, ponies: this._keeperCandidates(id), key: this._standKey(id) });
  },
  /** The window: { act: 'stock' (item, n) | 'take' (item) | 'keeper' (animal) | 'unkeeper' | 'collect' }. */
  _standCmd(id, cmd) {
    const p = this.players[id], inv = this.inventories[id];
    if (!p || !inv || !cmd) return;
    if (!FarmStand.near(this.mapOf(p), p, FarmStand.WINDOW_REACH)) { this._notice(id, 'Walk up to the farm stand first'); return; }
    const S = this._standState(), me = this._standKey(id), item = typeof cmd.item === 'string' ? cmd.item : '';
    if (cmd.act === 'stock' && FarmStand.ITEMS.includes(item)) {
      const room = FarmStand.SHELF_MAX - S.shelf.reduce((n, e) => n + e.n, 0), n = Math.min(inv.count(item), room, Math.max(1, Math.min(99, Math.floor(+cmd.n) || 1)));
      if (room <= 0) this._notice(id, `The stand is full (${FarmStand.SHELF_MAX})`);
      else if (n > 0) {
        inv.remove(item, n); this.inventoryRev[id]++;
        const e = S.shelf.find(q => q.item === item && q.by === me);
        if (e) e.n += n; else S.shelf.push({ item, n, by: me });
      }
    } else if (cmd.act === 'take') {
      const e = S.shelf.find(q => q.item === item && q.by === me);
      if (e) { let k = 0; while (k < e.n && inv.canAdd(item, 1)) { inv.add(item, 1); k++; } e.n -= k; if (k) this.inventoryRev[id]++; else this._notice(id, 'Your bag is full'); }
      S.shelf = S.shelf.filter(q => q.n > 0);
    } else if (cmd.act === 'keeper' && typeof cmd.animal === 'string') this._standKeeper(id, this.animals.animals[cmd.animal]);
    else if (cmd.act === 'unkeeper') { const k = this.animals.animals[S.keeper]; if (k && (k.owner === id || id === this.hostId || !this.hostId)) this._standOff(k); }
    else if (cmd.act === 'collect') {
      const c = S.till[me] || 0;
      if (!c) this._notice(id, 'Nothing in the till yet');
      else if (inv.purse + c > Coins.MAX_TOTAL) this._notice(id, 'Your coin purse is full');
      else { Coins.add(inv._coins, 0, c); Coins.merge(inv._coins); delete S.till[me]; this.inventoryRev[id]++; this._notice(id, `You took ${Coins.format(c)} from the till`); }
    }
    this._standDirty = true; this._standMenu(id, true);
  },
  /** A pony of yours runs the stand: behind the counter, calling out to the ponies going by. */
  _standKeeper(id, a) {
    if (!a || a.owner !== id || !AnimalDefs[a.type].pony) return;
    const why = a.main ? 'is your main pony: pick another' : a.stall ? 'is in the stable: take it out first' : a.town ? 'lives in a town' : a.foal > 0 ? 'is too young' : a.keeper ? 'already has a job looking after animals' : a.party ? 'is at a party' : '';
    if (why) { this._notice(id, `${Stable.nameOf(a)} ${why}`); return; }
    const S = this._standState(), old = this.animals.animals[S.keeper];
    if (old) this._standOff(old);
    if (a.work) { this._workRelease(a); delete a.work; }
    if (this.animals.unleash && a.leashed) this.animals.unleash(a.id);
    const at = FarmStand.spot().back;
    Object.assign(a, { keeper: FarmStand.SITE, follow: false, stay: false, leashed: false, roam: false, x: at.x, y: at.y, vx: 0, vy: 0, home: { x: at.x, y: at.y }, state: 'idle', nav: null });
    delete a.grid;
    S.keeper = a.id; this._petsMemo = null; this._standDirty = true;
    this._notice(id, `${Stable.nameOf(a)} runs the farm stand now: the village ponies buy what you put out`);
    if (this._ponySay) this._ponySay(a, 'job', true);
  },
  _standOff(a) {
    const S = this._standState();
    if (S.keeper === a.id) S.keeper = '';
    delete a.keeper; a._kt = null;
    const f = FarmStand.spot().front; a.x = f.x + 0.8; a.y = f.y; a.home = { x: a.x, y: a.y }; a.state = 'idle'; a.vx = a.vy = 0;
    this._petsMemo = null; this._standDirty = true;
    if (a.owner) this._notice(a.owner, `${Stable.nameOf(a)} stopped running the farm stand`);
  },
  /** The seller: stands behind the counter facing the road, and now and then steps along it. (keeperThink) */
  _standThink(a, def, dt) {
    const S = this._standState();
    if (S.keeper !== a.id) { this._standOff(a); return; }
    const k = a._kt || (a._kt = { t: 0, at: null }), back = FarmStand.spot().back;
    if (k.t > 0) { k.t -= dt; a.state = 'idle'; this.animals._steerAlong(a, 0, 0, 0); a.facing = Math.PI / 2; return; }
    if (!k.at) k.at = { x: back.x - 0.7 + Math.random() * 1.4, y: back.y };
    const got = this._workWalk(a, def, k.at.x, k.at.y, 0.2, dt);
    if (got !== false) { k.at = null; k.t = 4 + Math.random() * 6; }
  },
  /** Once a second (from _barnTick): while it is open and has a seller, a village pony buys something now and then. */
  _standTick() {
    const S = this.stand;
    if (!S) return;
    const k = this.animals.animals[S.keeper];
    if (S.keeper && (!k || k.keeper !== FarmStand.SITE)) { S.keeper = ''; this._standDirty = true; }
    if (S.keeper && S.shelf.length && FarmStand.isOpen(this.tick) && ++S.t >= FarmStand.SALE_SECONDS) {
      S.t = 0;
      const total = S.shelf.reduce((n, e) => n + e.n, 0);
      let r = Math.floor(Math.random() * total), e = S.shelf[0];
      for (const q of S.shelf) { if (r < q.n) { e = q; break; } r -= q.n; }
      e.n--; S.shelf = S.shelf.filter(q => q.n > 0);
      const price = FarmStand.priceOf(e.item);
      S.till[e.by] = Math.min(Coins.MAX_TOTAL, (S.till[e.by] || 0) + price);
      S.sold = (S.sold || 0) + 1;
      if (this._ponySay && Math.random() < 0.6) this._ponySay(k, FarmStand.LINES[Math.floor(Math.random() * FarmStand.LINES.length)], true);
      const mid = FarmStand.spot().mid; this.pendingEvents.push({ type: 'standSale', x: mid.x, y: mid.y, item: e.item, price });   // (coins pop up from the counter: effects.js)
      this._standDirty = true;
    }
    if (this._standDirty) this._standSync();
  },
  /** What the clients see (map.farmStand): { keeper: { id, name, owner }, shelf: [{ item, n, by }], till: { <player key>: copper }, open, price: { item: copper } }. */
  _standSync() {
    const S = this._standState(), k = this.animals.animals[S.keeper];
    const out = { keeper: k ? { id: k.id, name: Stable.nameOf(k), owner: k.owner || '' } : null, shelf: S.shelf.map(e => ({ item: e.item, n: e.n, by: e.by })), till: Object.assign({}, S.till), open: FarmStand.isOpen(this.tick) };
    const json = JSON.stringify(out);
    if (json !== this._standJson) { this._standJson = json; this.map.farmStand = out; this.stockRev++; }
    this._standDirty = false;
  },
  _standExport() {
    const S = this.stand;
    return S && (S.shelf.length || Object.keys(S.till).length) ? { shelf: S.shelf.map(e => Object.assign({}, e)), till: Object.assign({}, S.till) } : undefined;
  },
  _standRestore(state) {
    if (!state || typeof state !== 'object') return;
    const S = this._standState();
    S.shelf = (Array.isArray(state.shelf) ? state.shelf : []).filter(e => e && FarmStand.ITEMS.includes(e.item) && Number.isInteger(e.n) && e.n > 0 && typeof e.by === 'string' && e.by.length < 80)
      .slice(0, 40).map(e => ({ item: e.item, n: Math.min(e.n, FarmStand.SHELF_MAX), by: e.by }));
    S.till = {};
    for (const [key, c] of Object.entries(state.till || {})) if (typeof key === 'string' && key.length < 80 && Number.isInteger(c) && c > 0) S.till[key] = Math.min(c, Coins.MAX_TOTAL);
    this._standDirty = true;
  },
  /** A seller restored from the save takes its place back. */
  _standAdopt(a) {
    const S = this._standState(), old = this.animals.animals[S.keeper];
    if (old && old !== a && old.keeper === FarmStand.SITE) { delete a.keeper; return; }
    S.keeper = a.id; const b = FarmStand.spot().back; a.x = b.x; a.y = b.y; delete a.grid; this._standDirty = true;
  }
});
