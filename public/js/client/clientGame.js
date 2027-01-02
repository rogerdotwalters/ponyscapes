'use strict';
/* CLIENT game state: prediction, reconciliation, interpolation, inventory mirror, building cursor, event relay.
 * It never draws and never touches the DOM. */
const CLIENT_STREAM_RADIUS = 2, CLIENT_KEEP_RADIUS = 4, CHUNKS_PER_FRAME = 2;     // chunks around the player (CLIENT_KEEP_RADIUS: never dropped)
const STREAM_MS = 2, FRAME_WORK_MS = 3.5;                  // a frame makes new chunks for at most 2 ms, and chunks plus ground painting take about 3.5 ms in all
const EXTRAPOLATE_TICKS = 3, EXTRAPOLATE_MAX_STEP = 4;   // a late snapshot: keep moving things along their last movement for at most 3 ticks (0.1 s), never across a jump bigger than 4 tiles
// Land you have seen stays built until the cap is passed (then the least recently seen goes): ~12 KB a chunk, so about 15 MB, or 6 on a small phone.
const CLIENT_MAX_CHUNKS = (typeof navigator !== 'undefined' && navigator.deviceMemory && navigator.deviceMemory <= 4) ? 500 : 1200;

class ClientGame {
  constructor(net) {
    this.net = net;
    this.events = new EventBus();                      // 'inventoryChanged', 'selectedSlotChanged', 'builtChanged', 'chop', 'fell', 'gain', 'built', 'notice', ...
    this.ponySays = {};                                // what each pony is saying right now: id -> { text, until } (ponyChatter.js; drawn as a bubble by renderer.js)
    this.events.on('ponySay', e => this.showPonySay(e.id, e.text));
    this.events.on('inventoryChanged', () => { if (this.hand >= 0 && !this.inventory.itemIdAt(this.hand)) { this.hand = -1; this.events.emit('selectedSlotChanged', this.selectedSlot); this._refreshBuildTarget(); } });      // (what you held is gone: used up, dropped, moved)
    this.map = null; this.myId = null;                   // map: the grid we stand on (the overworld, or a room / cave instance)
    this.worldMap = null; this.grids = null; this.grid = '';   // worldMap: the overworld, always kept (its buildings, trees and stockpiles keep updating)
    this.local = null; this.prevLocal = null;          // predicted local player (current / previous tick)
    this.localBoat = null;                             // predicted copy of the boat we are rowing
    this.correction = { x: 0, y: 0 };                  // visual error offset that decays after a correction
    this.pending = [];                                 // inputs sent but not yet acknowledged
    this.seq = 0; this.snapshots = []; this.remoteTick = 0; this.serverTick = 0;
    this.lastAck = 0; this.lastError = 0; this.hasSnapshot = false; this.welcomeBoats = {}; this.welcomeAnimals = {};
    this.npcs = {}; this.npcView = {}; this.friends = {}; this.beingTypes = {};                    // the villagers (and where they are drawn), and your hearts: { beingId: [level, points] }
    this.weather = null;                               // the sky the server sent: { t: type, rain, wind, lightning, snow, dir } (weather.js)
    this.clockTick = 0;                                // smooth tick counter for the time of day
    this.inventory = new Inventory(); this.selectedSlot = 0; this.hand = -1;         // selectedSlot: the tool slot in hand (0-4: lasso, hoe, sword, rod, axe); hand: a Bag slot taken in hand instead (-1: none)
    this.bar = ClientGame.loadBar();                   // the ITEM BAR: ten slots, any item in any of them (itemBar.js); kept in this browser
    this.challenges = null;                           // today's spelling and counting puzzles (challengeSystem.js)
    this.adventure = { on: false, done: {}, today: '' };   // the pony adventure under way and the stories told so far (adventureSystem.js)
    this.questLog = QuestLog.empty();                  // the host world's quests (questSystem.js)
    this.memory = null;                                // the Memory game you sit at (memoryGame.js stateFor), else null
    this.connect4 = null;                              // the Connect Four game you sit at (connectFour.js stateFor), else null
    this.roundup = null;                               // the Round-Up scoreboard and clock while you are in an arena (roundupSystem.js stateFor), else null
    this.chest = null;                                 // the chest you have open (homeCrafts.js)
    this.pack = null;                                  // the pack of the pony you ride or stand next to: { id, name, bags, riding, inventory } (packSystem.js)
    this.localSwingT = 0;                              // cosmetic swing so our own tool feels instant
    this.closet = {};                                                                  // the wardrobe at home: { itemId: count } (closetSystem.js)
    this.pets = []; this.book = []; this.varieties = []; this.questMarks = [];   // questMarks: lost young you have tracked (map)
                       // the Pony Book: your tamed animals and which pony kinds you have kept
    this.buildTarget = null;                           // { tx, ty, side, structure, valid, reason } while holding a placeable item
    this.buildCursor = null;                           // { tx, ty } while a finger / mouse aims; null = tile in front of the player
    this.buildRotation = 0;                            // R: next candidate side (connecting sides come first)
    this.lastBuildTile = '';                           // rotation resets when the aimed tile changes
    this.isHost = false;
    this.progress = { s: {}, a: {} };                  // skill / attribute XP (private; the levels are on the player)
    this.treasureMaps = []; this.mapIndex = 0;         // [{ key, tx, ty }]: where your treasure maps lead
    this.trade = null;                                 // the server's view of our trade window (null = no trade)
    this.gearKey = '';
    this.actionWasDown = false; this.interactQueued = false; this.interactPick = ''; this.powerQueued = 0;
    this.streamFrames = 0;
  }

  onWelcome(welcome) {
    this.myId = welcome.id;
    if (welcome.admin) GameSettings.applyWire(welcome.admin, true);     // the host's speed, clock and trees: before the land is built, so it matches the server's
    if (welcome.versions) BuildingVersions.apply(welcome.versions);
    if (welcome.castle) { CastleWork.apply(welcome.castle); this._castleSeen = JSON.stringify(welcome.castle); }
    if (welcome.siteMoves) { BuildingSites.applyMoves(welcome.siteMoves); this._siteMovesSeen = JSON.stringify(welcome.siteMoves); }           // (village buildings a grown town moved: before the ground is made)        // which buildings are restored: before any room is built (we may join standing inside one)
    this.worldMap = new World(welcome.mapSeed);              // same seed as the server -> identical terrain, never sent
    this.grids = new GridSet(welcome.mapSeed, this.worldMap);
    this.grid = gridOf(welcome.player); this.map = this.grids.get(this.grid);     // (we may join standing inside a room)
    this._applyRings(welcome.rings);                          // which rings are open decides where the barriers are
    this.local = clonePlayer(welcome.player); this.prevLocal = clonePlayer(welcome.player);
    this.serverTick = welcome.tick; this.clockTick = welcome.tick; this.welcomeBoats = welcome.boats || {}; this.welcomeDrops = welcome.drops || {}; this.welcomeAnimals = welcome.animals || {}; this.npcs = welcome.npcs || {}; this.npcView = {}; this.friends = welcome.friends || {};
    if (welcome.inventory) this.inventory = Inventory.fromJSON(welcome.inventory, this.local.carryStacks);
    this.inventory.setCoins(welcome.coins);                                                            // (an array of counts, copper first: coins.js)
    this._applyQuestLog(welcome.questLog);
    if (welcome.pack !== undefined && welcome.pack !== null) this._applyPack(welcome.pack);
    this.isHost = !!welcome.host;
    this.settings = welcome.settings || { hostilesOff: false, testPony: false, difficulty: CONFIG.sim.difficulty.default };            // the host's testing aids (Settings); only the host is ever told
    if (welcome.progress) this.progress = welcome.progress;
    if (welcome.treasure) this.treasureMaps = welcome.treasure;
    if (welcome.built) BuildSystem.replaceAll(this.worldMap, welcome.built);
    if (welcome.floors) BuildSystem.replaceFloors(this.worldMap, welcome.floors);
    if (welcome.farm) { this.worldMap.farm = welcome.farm; }
    if (welcome.weather) this.weather = welcome.weather;
    if (welcome.stockpiles) Stockpiles.replaceAll(this.worldMap, welcome.stockpiles);
    applyTreeStates(this.worldMap, welcome.trees || {});
    applyForageStates(this.worldMap, welcome.forage || {});
    this.map.ensureAround(this.local.x, this.local.y, CLIENT_STREAM_RADIUS);
    this._refreshBuildTarget();
  }

  nextSeq() { return ++this.seq; }

  /** Load chunks round the player and over the screen (`view`: the camera's world-pixel bounds) and forget the ones left far behind. The chunk
   *  you stand in and its neighbours are made at once (your own movement collides with them); the rest are a QUEUE worked through for at most
   *  STREAM_MS a frame, the ones on screen first, nearest the spot you are heading for first. Nothing else on the client makes a chunk while
   *  drawing (the ground, grass and props wait for theirs), so outrunning the queue only leaves plain ground at the screen's edge for a moment. */
  streamWorld(view) {
    const m = this.map, L = this.local, P = this.prevLocal || L, t0 = performance.now();
    m.ensureAround(L.x, L.y, 1);
    if (!view || typeof TILE_HALF_W === 'undefined') m.ensureAround(L.x, L.y, CLIENT_STREAM_RADIUS, CHUNKS_PER_FRAME);
    else {
      const k = Math.min(1, 16 / (Math.hypot(L.x - P.x, L.y - P.y) * 15 || 1)), ax = L.x + (L.x - P.x) * 15 * k, ay = L.y + (L.y - P.y) * 15 * k;   // half a second ahead (at most a chunk)
      const list = [], ccx = Math.floor(L.x) >> CHUNK_SHIFT, ccy = Math.floor(L.y) >> CHUNK_SHIFT, R = CLIENT_STREAM_RADIUS, S = CHUNK_SIZE, near = (cx, cy) => Math.hypot(cx * S + S / 2 - ax, cy * S + S / 2 - ay);
      const G = TerrainRenderer.REACH;                                                 // (a ground block on screen looks this far past it: terrainRenderer.js)
      m.eachChunkOnScreen(view.minX - G * TILE_HALF_W, view.maxX + G * TILE_HALF_W, view.minY - G * TILE_HALF_H, view.maxY + G * TILE_HALF_H, TILE_HALF_W, TILE_HALF_H, (cx, cy) => { list.push([cx, cy, near(cx, cy)]); });   // the chunks the screen shows or needs
      for (let cy = ccy - R; cy <= ccy + R; cy++) for (let cx = ccx - R; cx <= ccx + R; cx++) list.push([cx, cy, 1e4 + near(cx, cy)]);   // then the ring round you (off screen)
      m.ensureList(list, STREAM_MS);
    }
    this.streamMs = performance.now() - t0;                                           // (the ground's painting gets what is left of the frame's budget: renderer.js)
    if (++this.streamFrames % 120 === 0) m.trim([L], CLIENT_KEEP_RADIUS, CLIENT_MAX_CHUNKS);
  }
  get riding() { return !!(this.local && (this.local.boat || this.local.mount)); }      // in a boat or on a pony: no tools, no building

  /* ---- toolbar / inventory / crafting (called by the UI) ---- */
  /** What the character is holding: an item taken in hand from the Bag, else the tool in the selected tool slot. */
  heldItemId() { return Wardrobe.heldFor(this.gear, this.selectedSlot, this.hand, this.inventory); }
  get gear() { return (this.local && this.local.gear) || createWardrobe(); }
  /** Pick a slot of the item bar (0-9: keys 1-9, 0): its tool, or a stack of its item from the Bag, goes in your hand. */
  selectSlot(index) {
    if (!(index >= 0 && index < ItemBar.SLOTS)) return;
    const entry = this.bar[index], r = ItemBar.resolve(entry, this.gear, this.inventory);
    if (!r) { if (entry && !entry.startsWith('tool:')) this.events.emit('notice', { to: this.myId, text: `No ${ItemDefs[entry] ? ItemDefs[entry].name : entry} in your bag` }); return; }
    if (r.sel !== undefined) this.selectTool(r.sel); else this.holdFromBag(r.hand);
  }
  /** One of the five tool slots in hand (whatever was taken from the Bag goes back). */
  selectTool(index) {
    if (!(index >= 0 && index < CONFIG.sim.inventory.hotbarSlots) || (index === this.selectedSlot && this.hand < 0)) return;
    this.selectedSlot = index; this.hand = -1;                                    // (choosing a tool puts whatever was in hand back)
    this.events.emit('selectedSlotChanged', index);
    this._refreshBuildTarget();
  }
  /** Put away what you took from the Bag: the selected tool is in hand again. */
  putAway() { if (this.hand < 0) return; this.hand = -1; this.events.emit('selectedSlotChanged', this.selectedSlot); this._refreshBuildTarget(); }
  /** The item bar slot lit for what you hold (-1: what you hold is not on the bar). */
  barIndex() { return ItemBar.litIndex(this.bar, this.selectedSlot, this.hand, this.inventory); }
  /** Change the item bar: put an item (its id, or a tool: its tool slot) into slot i, swap two slots, or empty one. Saved in this browser. */
  barPut(i, itemId) { this._setBar(ItemBar.put(this.bar, i, ItemBar.entryFor(itemId))); }
  barSwap(a, b) { this._setBar(ItemBar.swap(this.bar, a, b)); }
  barClear(i) { this._setBar(ItemBar.put(this.bar, i, '')); }
  _setBar(list) {
    this.bar = list;
    try { if (typeof localStorage !== 'undefined') localStorage.setItem(ItemBar.STORAGE_KEY, JSON.stringify(list)); } catch (e) { /* (private browsing: it lasts this visit) */ }
    this.events.emit('itemBarChanged');
  }
  static loadBar() {
    try { return ItemBar.sanitize(typeof localStorage !== 'undefined' ? JSON.parse(localStorage.getItem(ItemBar.STORAGE_KEY) || 'null') : null); } catch (e) { return ItemBar.defaults(); }
  }
  /** Food from the Bag (its slot) for one of your ponies: dragged onto it, or from the item bar. The server checks the reach. */
  wrapGift(slot) { this.net.sendCommand({ type: 'wrapGift', slot }); }
  /** Throw a party at home, or end it (homeParty.js). */
  homeParty(stop = false) { this.net.sendCommand({ type: 'homeParty', stop: !!stop }); }
  /** Build a home upgrade; make a party card (homeModules.js). */
  homeBuild(module) { this.net.sendCommand({ type: 'homeBuild', module }); }
  makeCard() { this.net.sendCommand({ type: 'makeCard' }); }
  stand(cmd) { this.net.sendCommand(Object.assign({}, cmd, { type: 'stand' })); }          // the Farm Stand's window (farmStand.js)
  ponyBows(animal, bows) { this.net.sendCommand({ type: 'ponyBows', animal, bows }); }     // the bows one of your ponies wears (careGames.js)
  careGame(animal, game) { this.net.sendCommand({ type: 'careGame', animal, game }); }     // a pony care game finished (careGames.js)
  barn(cmd) { this.net.sendCommand(Object.assign({}, cmd, { type: 'barn' })); }            // the Barn, the Pasture and the Critter House window (animalBarns.js)
  feedPonyFrom(animalId, slot) { this.net.sendCommand({ type: 'feedPony', animal: animalId, slot }); }
  /** Take an item out of the Bag into your hand (seeds, food, building pieces, the shovel...): the next tool you select puts it away. */
  holdFromBag(index) {
    if (!this.inventory.itemIdAt(index)) return;
    this.hand = index;
    this.events.emit('selectedSlotChanged', this.selectedSlot);
    this._refreshBuildTarget();
  }
  /** The mouse wheel, the D-pad: the next item bar slot that has something to hold. */
  cycleSlot(direction) {
    const from = this.barIndex(), next = ItemBar.step(this.bar, from < 0 ? (direction > 0 ? -1 : 0) : from, direction > 0 ? 1 : -1, this.gear, this.inventory);
    if (next >= 0 && next !== from) this.selectSlot(next);
  }
  moveSlot(from, to) { this.net.sendCommand({ type: 'moveSlot', from, to }); }   // server decides; we wait for the update
  /** Drop `count` from a pack slot onto the ground in front of you (anyone can pick it up), or destroy it for good. */
  /** X / the Drop button: one of what is in your hand (all: the whole stack) goes on the ground in front of you. */
  dropHeld(all = false) {
    const s = this.hand >= 0 ? this.inventory.getSlot(this.hand) : null;                  // (only what you took from the Bag: the tools stay on you)
    if (!s) { this.events.emit('notice', { to: this.myId, text: 'Nothing in your hand to drop' }); return; }
    this.dropItem(this.hand, all ? s.count : 1);
  }
  dropItem(slot, count, pack = false, chest = false, at = null) { this.net.sendCommand(Object.assign({ type: 'drop', slot, count, pack: !!pack, chest: !!chest }, at && Number.isFinite(at.x) && Number.isFinite(at.y) ? { x: at.x, y: at.y } : {})); }   // (at: a spot in the world it was dragged to)
  destroyItem(slot, count, pack = false, chest = false) { this.net.sendCommand({ type: 'destroy', slot, count, pack: !!pack, chest: !!chest }); }
  /** Move a stack between your bag and your pony's pack: { pack: bool, i } each end (to.i -1: wherever it fits). */
  chestStoreAll() { this.net.sendCommand({ type: 'chestStoreAll' }); }
  packMove(from, to) { this.net.sendCommand({ type: 'packMove', from: { pack: !!from.pack, chest: !!from.chest, i: from.i }, to: { pack: !!to.pack, chest: !!to.chest, i: to.i } }); }
  /** Take the bag in this bag slot off the pony (into your bag). */
  ponyBagOff(index) { this.net.sendCommand({ type: 'ponyBagOff', index }); }
  /** At a shop counter: buy one of this item. */
  /** The world's quest log, as the server wrote it ({ done: { id: tick }, active: { id: [step, progress] } }). */
  _applyQuestLog(wire) {
    const log = QuestLog.empty();
    if (wire) { Object.assign(log.done, wire.done || {}); for (const id in wire.active || {}) log.active[id] = { step: wire.active[id][0], progress: wire.active[id][1] }; }
    this.questLog = log; this.events.emit('questsChanged');
  }
  c4Drop(col) { this.net.sendCommand({ type: 'c4Drop', col }); }
  c4Leave() { this.net.sendCommand({ type: 'c4Leave' }); }
  c4Ai() { this.net.sendCommand({ type: 'c4Ai' }); }
  c4Again() { this.net.sendCommand({ type: 'c4Again' }); }
  memFlip(i) { this.net.sendCommand({ type: 'memFlip', i }); }
  memLeave() { this.net.sendCommand({ type: 'memLeave' }); }
  memAlone() { this.net.sendCommand({ type: 'memAlone' }); }
  memAgain() { this.net.sendCommand({ type: 'memAgain' }); }
  roundupJoin(yes) { this.net.sendCommand({ type: 'roundupJoin', yes: !!yes }); }
  questAccept(quest) { this.net.sendCommand({ type: 'questAccept', quest }); }
  questDeliver(quest) { this.net.sendCommand({ type: 'questDeliver', quest }); }
  puzzleSolve(node, moves) { this.net.sendCommand({ type: 'puzzleSolve', node, moves }); }
  /** Put coins of one kind on the ground (item: 'silver_coin' ...), in front of you or (the coin bag) at the world spot x, y. */
  dropCoins(item, count, x, y) { this.net.sendCommand(Number.isFinite(x) && Number.isFinite(y) ? { type: 'dropCoins', item, count, x, y } : { type: 'dropCoins', item, count }); }
  /** The coin bag's exchange: break a coin into the kind below, or merge everything up. */
  posterCoin(item) { this.net.sendCommand({ type: 'posterCoin', item }); }                          // press a pony coin onto the Coin Poster (shared/ponyPoster.js)
  coinChange(mode, item) { this.net.sendCommand({ type: 'coinChange', mode, item }); }
  /** Buy at the shop counter. `pay`: the coins you put on the counter, a count of each kind (coins.js); the shop gives change. */
  /** One job on one plot of a field (the garden window): op = till | dig | water | plant | cover | clear | harvest. The server checks it all (farming.js). */
  fieldOp(op, tx, ty, i, item) { this.net.sendCommand({ type: 'field', op, tx, ty, i, item }); }
  castleRestore() { this.net.sendCommand({ type: 'castleRestore' }); }          // a Pony Crystal mends the castle room you are in (castleWork.js)
  castleBuild(i) { this.net.sendCommand({ type: 'castleBuild', i }); }
  townPlanMove(key, tx, ty, plan, town) { this.net.sendCommand({ type: 'planMove', key, tx, ty, plan: !!plan, town }); }   // the Town Plan window (townPlan.js)
  fieldAt(tx, ty) { return Farming.fieldAt(this.map, tx, ty); }
  /** The Apple button: give one apple (of this kind) to your pony (appleSystem.js). */
  useApple(item) { this.net.sendCommand({ type: 'apple', item }); }
  sell(item, count) { this.net.sendCommand({ type: 'sell', item, count }); }
  buy(item, pay) { this.net.sendCommand({ type: 'buy', item, pay }); }
  /** Check out a whole cart at the shop counter: lines is [[item, count]...], paid once with the coins on the counter. */
  checkout(lines, pay) { this.net.sendCommand({ type: 'buy', cart: lines, pay }); }
  _applyPack(wire) {
    this.pack = wire ? { id: wire.id, name: wire.name, bags: wire.bags, riding: !!wire.riding, main: !!wire.main, inventory: Inventory.fromJSON(wire.slots || [], null) } : null;
    this.events.emit('packChanged');
  }
  /** The chest you have open (homeCrafts.js): { key, name, inventory } or null. */
  _applyChest(wire) {
    this.chest = wire ? { key: wire.key, name: wire.name, inventory: Inventory.fromJSON(wire.slots || [], null) } : null;
    this.events.emit('chestChanged');
  }
  /** L: throw the lasso in the lasso slot (whatever is in your hand). */
  throwLasso() {
    const lasso = this.local && this.local.gear && this.local.gear.lasso;
    if (!lasso) { this.events.emit('notice', { to: this.myId, text: 'Your lasso slot is empty: put a lasso in it (Gear)' }); return; }
    this.lassoQueued = true;
  }
  /** A tap / click on an animal: feed it what you hold (act 'feed') or pet it. The server checks the reach. */
  animalAct(animalId, act) { this.net.sendCommand({ type: 'animalAct', animal: animalId, act }); }
  /** A tap / click on a villager: say hello (act 'talk') or give them what you hold (act 'gift'). */
  talkTo(npcId, act = 'talk') { this.net.sendCommand({ type: 'talkTo', npc: npcId, act }); }
  craft(recipeId) { this.net.sendCommand({ type: 'craft', recipe: recipeId }); }

  /* ---- wardrobe, emotes, trading (all decided by the server) ---- */
  equip(inventoryIndex) { this.net.sendCommand({ type: 'equip', from: inventoryIndex }); }
  unequip(slot) { this.net.sendCommand({ type: 'unequip', slot }); }
  /* the wardrobe at home (closetSystem.js) */
  closetWear(item) { this.net.sendCommand({ type: 'closetWear', item }); }
  closetOff(slot) { this.net.sendCommand({ type: 'closetOff', slot }); }
  closetDress(item, animal) { this.net.sendCommand({ type: 'closetDress', item, animal }); }
  closetWrap(item) { this.net.sendCommand({ type: 'closetWrap', item }); }
  restyle(part, v) { this.net.sendCommand({ type: 'restyle', part, v }); }
  emote(id) { this.net.sendCommand({ type: 'emote', id }); }
  /** Id of the nearest other player within trading range, or null. */
  nearestTrader() {
    const latest = this.snapshots[this.snapshots.length - 1], me = this.local;
    let best = null, bd = CONFIG.sim.tradeRange;
    if (latest) for (const id in latest.players) {
      if (id === this.myId) continue;
      const d = Math.hypot(latest.players[id].x - me.x, latest.players[id].y - me.y);
      if (d <= bd) { bd = d; best = id; }
    }
    return best;
  }
  requestTrade(target) { this.net.sendCommand({ type: 'tradeRequest', target }); }
  acceptTrade() { this.net.sendCommand({ type: 'tradeAccept' }); }
  cancelTrade() { this.net.sendCommand({ type: 'tradeCancel' }); }
  offerTrade(item, count) { this.net.sendCommand({ type: 'tradeOffer', item, count }); }
  confirmTrade(value) { this.net.sendCommand({ type: 'tradeConfirm', value }); }
  nearbyStations() { return this.local ? BuildSystem.stationsNear(this.map, this.local) : new Set(); }
  /** The stockpiles the stations you stand at can pull from (a StockSupply). */
  nearbySupply() { return this.local ? Stockpiles.supplyFor(this.map, this.local) : new StockSupply(this.map, []); }

  /* ---- the town: stockpiles and upgrades (decided by the server) ---- */
  takeFromStockpile(tx, ty, item, count) { this.net.sendCommand({ type: 'stockTake', tx, ty, item, count }); }
  upgradeBuilding(tx, ty) { this.net.sendCommand({ type: 'upgrade', tx, ty }); }

  /* ---- a pony's rarity abilities: H / K, or the power button (fires the first one that is ready). Flight is useAbility (B). ---- */
  requestPonyPower(index) {
    const L = this.local;
    if (!L || !L.mount) { this.events.emit('notice', { to: this.myId, text: 'Ride a pony to use its abilities' }); return; }
    if (index === 0) { const ready = (L.abilities || []).findIndex((a, i) => !(L.abilityCd[i] > 0)); index = ready >= 0 ? ready : 0; }
    else index -= 1;
    this.powerQueued = index + 1;
  }
  /** What the ridden pony can do: [{ ability, cooldown }] (empty when not riding). */
  abilityState() { const L = this.local; return L && L.mount ? (L.abilities || []).map((id, i) => ({ ability: abilityDef(id), cooldown: L.abilityCd[i] || 0 })).filter(a => a.ability) : []; }

  /** Host only: change how hunger / thirst work for one player slot ('p2'...). Either mode may be omitted. */
  /** Host only: easy / medium / hard (what happens when health runs out in a dungeon). */
  setDifficulty(mode) { this.net.sendCommand({ type: 'setDifficulty', mode }); }
  setVitalModes(target, hungerMode, thirstMode) { this.net.sendCommand({ type: 'setVitals', target, hunger: hungerMode, thirst: thirstMode }); }
  latestAnimals() { const last = this.snapshots[this.snapshots.length - 1]; return (last && last.animals) || this.welcomeAnimals || {}; }
  latestPlayers() { const last = this.snapshots[this.snapshots.length - 1]; return last ? last.players : {}; }

  /* ---- boats ---- */
  /** The interact press. `pick`: which of the things in reach is meant (Interactions.keyOf: the controller's selection); '' lets the server take the nearest. */
  requestInteract(pick = '') { this.interactQueued = true; this.interactPick = pick; }
  latestDrops() { const last = this.snapshots[this.snapshots.length - 1]; return (last && last.drops) || this.welcomeDrops || {}; }
  latestBoats() { const last = this.snapshots[this.snapshots.length - 1]; return (last && last.boats) || this.welcomeBoats; }
  /** What the interact button would do right now: 'Exit' | 'Pick' | 'Board' | 'Drink' | 'Fill' | null (nearest wins). */
  /** Everything the interact press could do from here, as Interactions.list gives it (the controller steps through these: targetSelector.js). */
  interactCandidates() {
    const L = this.local;
    if (!L) return [];
    if (L.boat) return [{ kind: 'exit', label: 'Exit', dist: 0 }];
    if (Downed.isDown(L)) return [];
    const ally = Downed.findAlly(this.latestPlayers(), L, this.myId);
    return (ally ? [ally] : []).concat(Interactions.list(this.map, this.latestBoats(), L, this.heldItemId(), this.latestAnimals(), this.myId, this.npcs, this.latestDrops()));
  }
  interactHint(skip = []) { const a = this.interactAction(skip); return a ? a.label : null; }
  /** The same, as { kind, label }: the controller decides from the kind which button it belongs to (gamepadActions.js). */
  interactAction(skip = []) {
    if (!this.local) return null;
    if (this.local.boat) return { kind: 'exit', label: 'Exit' };
    if (Downed.isDown(this.local)) return null;                                       // on your knees: only snacks
    const ally = Downed.findAlly(this.latestPlayers(), this.local, this.myId);          // a teammate down beside you
    if (ally) return { kind: 'revive', label: ally.label };
    const action = Interactions.find(this.map, this.latestBoats(), this.local, this.heldItemId(), this.latestAnimals(), this.myId, this.npcs, this.latestDrops());
    return action && !skip.includes(action.kind) ? action : null;
  }
  /** The stall button: the nearest stall within reach ({ name, fx, fy }), else null. It opens that stall's menu. */
  stallHint() {
    const L = this.local; if (!L || L.mount || L.boat || L.asleep || Downed.isDown(L)) return null;
    const [hit] = Stable.stallsNear(this.map, L);
    return hit ? { name: Stable.stallName(this.map, hit.f), fx: hit.f.x, fy: hit.f.y } : null;
  }
  openStall() { const h = this.stallHint(); if (h) this.net.sendCommand({ type: 'openStall', fx: h.fx, fy: h.fy }); }

  /* ---- letting go: its OWN button, never the action button. A caught wild pony asks first. ---- */
  /** The animal the Let go / Untie button would act on right now (or null). */
  releaseTarget() { return this.local ? findRelease(this.local, this.latestAnimals(), this.myId) : null; }
  /** The second thumb button: Let go / Untie, or - on a pony with something else to do nearby - Dismount (Z). */
  releaseHint() { const t = this.releaseTarget(); return t ? t.label : null; }
  /** Your bond with an animal or villager: { level, into } or null if you have not made friends. */
  friendOf(id) { const e = this.friends[id]; return e ? { level: e[0], into: e[1] } : null; }

  /** The pony we are riding, as last seen (its kind decides what it can do). */
  mountedPony() {
    const id = this.local && this.local.mount; if (!id) return null;
    const last = this.snapshots[this.snapshots.length - 1];
    return (last && last.animals && last.animals[id]) || this.welcomeAnimals[id] || null;
  }
  /** The ability button: null when there is nothing to press, else { label, ready, flying }. */
  abilityHint() {
    const L = this.local, pony = this.mountedPony();
    if (!L || L.boat || Downed.isDown(L)) return null;
    if (pony ? !PonyAbilityRules.has(pony.type, 'fly') : !PlayerFlight.canFly(L)) return null;       // (a pegasus player has wings of its own)
    if (gridOf(L)) return null;                                                                 // (no room to fly indoors)
    if (L.flying) return { label: `Land ${Math.ceil(L.flyT)}s`, ready: true, flying: true };
    if (L.flyCd > 0) return { label: `Fly ${Math.ceil(L.flyCd)}s`, ready: false, flying: false };
    return { label: 'Fly', ready: true, flying: false };
  }
  /** Riding one of your own ponies that is not your main pony: offer to make it the one that follows you everywhere. */
  mainPonyHint() {
    const L = this.local, pony = this.mountedPony();
    return !!(L && !L.boat && pony && pony.owner === this.myId && !pony.main && AnimalDefs[pony.type] && AnimalDefs[pony.type].pony);
  }
  makeMainPony() { if (this.mainPonyHint()) this.net.sendCommand({ type: 'mainPony' }); }
  useAbility(id = 'fly') { if (this.abilityHint()) this.net.sendCommand({ type: 'ability', id }); }
  /** Host only: a testing aid (a flying test pony, hostile mobs off). */
  /** Host: the Admin page's live values (globalSpeed, dayShare, gameHoursPerRealHour). */
  setAdmin(values) { this.net.sendCommand({ type: 'admin', values }); }
  /** Host testing aid: jump the clock to an hour (0-24) of the current day, for everyone. */
  /** Host only: set the weather now (a type id from Weather.TYPES), or 'auto' to let the season's table choose again. */
  debugTeleport(to) { this.net.sendCommand({ type: 'debugTeleport', to }); }
  debugGate(zone, open) { this.net.sendCommand({ type: 'debugGate', zone, open }); }
  /** Host only: spawn `count` ponies of a kind (a pony kind id, or 'random') and, optionally, a variety id, round you, each with a random look. */
  clearPonies() { this.net.sendCommand({ type: 'clearPonies' }); }                                      // dev: remove every pony in the game
  devLasso(item) { this.net.sendCommand({ type: 'devLasso', item }); }                                  // dev: put any lasso in the lasso slot
  spawnPonies(kind, count, variety = '') { this.net.sendCommand({ type: 'spawnPony', kind, count, variety }); }
  ponyCall(animal) { this.net.sendCommand({ type: 'ponyCall', animal }); }                     // a known pony, away: it comes back to you
  makeMainPonyOf(animal) { this.net.sendCommand({ type: 'mainPony', animal }); }                // this pony of yours becomes your main pony
  ponyCmd(animal, mode) { this.net.sendCommand({ type: 'ponyCmd', animal, mode }); }
  ponyJob(animal, job) { this.net.sendCommand({ type: 'ponyJob', animal, job: job || '' }); }                  // a job for one of your ponies (workSystem.js)
  townCmd(type, args) { this.net.sendCommand(Object.assign({}, args, { type })); }                                   // townBuild / townDeliver / townCancel
  spawnLegend(id) { this.net.sendCommand({ type: 'spawnLegend', id }); }
  setWeather(id) { this.net.sendCommand({ type: 'weather', id }); }
  setTimeOfDay(hour) { this.net.sendCommand({ type: 'admin', values: {}, hour }); }
  setSetting(key, value) { this.net.sendCommand({ type: 'setting', key, value: !!value }); }
  requestDismount() { this.net.sendCommand({ type: 'dismount' }); }
  /* ---- ponies: Ride and Leash have their own buttons (and keys) ---- */
  /** The Ride button's label when a pony of yours stands ready, else null. */
  rideHint() { const L = this.local; if (!L || L.boat || Downed.isDown(L)) return null; if (L.mount) return 'Dismount'; const r = findRide(L, this.latestAnimals(), this.myId); return r ? 'Ride' : null; }   // (in the saddle the same button reads Dismount)
  requestRide(animalId) { if (this.rideHint()) this.net.sendCommand({ type: 'ride', animal: animalId }); else this.events.emit('notice', { to: this.myId, text: 'No pony of yours is close enough to ride' }); }
  /** Z: get off the pony you ride, else get on the one beside you. */
  toggleRide(animalId) { if (this.local && this.local.mount) this.requestDismount(); else if (CONFIG.sim.ride.allowed) this.requestRide(animalId); }   // (no riding: you are a pony)
  /** The Leash button shows when a loose pony of yours is within reach. */
  leashHint() { const L = this.local; return CONFIG.sim.ponyLeash && L && !L.mount && !L.boat && Stable.leashTarget(this.latestAnimals(), L, this.myId, null) ? 'Leash' : null; }
  leashPony(animalId) { if (this.local && !this.local.mount) this.net.sendCommand({ type: 'leashPony', animal: animalId }); }
  /** A line over a pony's head for a few seconds. */
  showPonySay(id, text) { if (typeof id === 'string' && text) this.ponySays[id] = { text: String(text).slice(0, 80), until: performance.now() + (CHATTER.bubble + Math.min(3, text.length / 20)) * 1000 }; }
  /** What this pony is saying now, or ''. */
  ponySayOf(id) { const s = this.ponySays[id]; if (!s) return ''; if (performance.now() > s.until) { delete this.ponySays[id]; return ''; } return s.text; }
  /** The pony of yours nearest to you within `range` tiles (its pet record), or null. */
  nearestOwnPony(range = 4) {
    const L = this.local; if (!L) return null;
    let best = null, bd = range;
    for (const p of this.pets) { if (p.gentling || p.stalled || p.away) continue; const d = Math.hypot(p.x - L.x, p.y - L.y); if (d <= bd) { bd = d; best = p; } }
    return best;
  }
  /** Do you own a pony (the Apple button is for them)? */
  hasPony() { return this.pets.some(p => !p.gentling); }
  /** A choice in the stable's menu. */
  lineage(animal) { this.net.sendCommand({ type: 'lineage', animal }); }                                 // a pony's family tree (stableSystem.js)
  /** The Pony Book data (kinds, varieties, poster coins) is only sent while a window that shows it is open. */
  bookView(window, on) { const w = this.bookWindows || (this.bookWindows = new Set()), was = w.size > 0; on ? w.add(window) : w.delete(window); if ((w.size > 0) !== was) this.net.sendCommand({ type: 'bookView', on: w.size > 0 }); }
  herdGenetics() { this.net.sendCommand({ type: 'herdGenetics' }); }                                    // the herd's diversity
  stallPick(cmd) { this.net.sendCommand(Object.assign({ type: 'stallPick' }, cmd)); }
  vendorPick(cmd) { this.net.sendCommand(Object.assign({ type: 'vendorPick' }, cmd)); }                  // the pony vendor's menu (ponyTrade.js)
  stableAccess(cmd) { this.net.sendCommand(Object.assign({ type: 'stableAccess' }, cmd)); }                // the host sets who may do what in the stable (stableSystem.js)
  deskPick(cmd) { this.net.sendCommand(Object.assign({ type: 'deskPick' }, cmd)); }                    // the stable desk's menu (ponyCare.js)
  _animalName(animal) { return animal.look ? PonyLook.describe(animal.look).name : AnimalDefs[animal.type].name; }
  /** Pressed the Let go button / U. Untying an animal you already own is safe; letting go of a catch opens the confirmation. */
  requestRelease(target = this.releaseTarget()) {
    if (!target) { if (this.local && this.local.mount) this.requestDismount(); return; }
    if (target.losesCatch) this.events.emit('confirmRelease', { id: target.animal.id, name: this._animalName(target.animal), need: AnimalDefs[target.animal.type].tameApples });
    else this.net.sendCommand({ type: 'release', animal: target.animal.id });
  }
  /** The Pony Book's per-animal button: the same rules, from anywhere. */
  requestReleasePet(petId) {
    const pet = this.pets.find(p => p.id === petId);
    if (!pet) return;
    if (pet.gentling) this.events.emit('confirmRelease', { id: pet.id, name: this._animalName(pet), need: pet.gentling.need });
    else this.net.sendCommand({ type: 'release', animal: pet.id });
  }
  /** The player said yes in the dialog. */
  confirmRelease(animalId) { this.net.sendCommand({ type: 'release', animal: animalId, confirm: true }); }
  /** Is this still a catch of mine (so the dialog should stay open)? */
  isMyCatch(animalId) { const a = this.latestAnimals()[animalId]; return !!a && a.captor === this.myId; }

  /** What a player is called: their chosen name, else "P2". */
  /** The other people on our grid, from the newest snapshot: [{ id, x, y, color, name }] (nobody who is somewhere else: a snapshot only holds our own grid). */
  otherPlayers() {
    const last = this.snapshots[this.snapshots.length - 1], out = [];
    if (last && last.players) for (const id in last.players) { const p = last.players[id]; if (id !== this.myId && p && true) out.push({ id, x: p.x, y: p.y, color: p.color || CONFIG.sim.slotColors[p.slot] || '#fff', name: p.name || '', look: p.appearance }); }
    return out;
  }
  playerName(id) { const last = this.snapshots[this.snapshots.length - 1], p = last && last.players && last.players[id]; return (p && p.name) || 'P' + (id.slice(1) | 0); }

  /** Hour of day (0..24) for the lighting and the clock. */
  hour() { return DayCycle.hourAt(this.clockTick); }

  /* ---- a building blueprint being placed (townUI.js "Plan", blueprintUI.js): moved with the arrows, turned, then built ---- */
  /** Start placing a new blueprint of `type` at a clear spot near you (or `at` { tx, ty, facing }); or edit a laid one (`key`). */
  planStart(type, at = null, key = null) {
    const me = this.local; if (!me || this.grid) return;
    let spot = at;
    if (!spot) {
      const cx = Math.floor(me.x), cy = Math.floor(me.y);
      search: for (let r = 2; r <= 8; r++) for (let dy = -r; dy <= r; dy++) for (let dx = -r; dx <= r; dx++) {
        if (Math.max(Math.abs(dx), Math.abs(dy)) !== r) continue;
        if (BuildSystem.canPlace(this.map, cx + dx, cy + dy, 'c', [me], null, type).ok && !Projects.overlaps(this.map, type, cx + dx, cy + dy)) { spot = { tx: cx + dx, ty: cy + dy }; break search; }
      }
      spot = spot || { tx: cx + 2, ty: cy + 2 };
    }
    this.blueprint = { type: baseType(type), tx: spot.tx, ty: spot.ty, facing: spot.facing || 's', key };
    this.events.emit('blueprint', this.blueprint);
  }
  /** Edit a laid blueprint (one nothing has been brought to yet). */
  planEdit(key) {
    const p = (this.map.projects || {})[key]; if (!p) return;
    if (Object.values(p.have || {}).some(n => n > 0) || p.work > 0) { this.events.emit('notice', { to: this.myId, text: 'The builders have started on it: it can no longer be moved' }); return; }
    this.planStart(p.type, { tx: p.tx, ty: p.ty, facing: StructureDefs[p.type].facing || 's' }, key);
  }
  /** The type as it is turned now. */
  planType() { const b = this.blueprint; return b ? turnedType(b.type, b.facing) : null; }
  /** Move by whole tiles (dx, dy in world tiles). */
  planMove(dx, dy) { const b = this.blueprint; if (!b) return; b.tx += dx; b.ty += dy; this.events.emit('blueprint', b); }
  /** Turn it (its door to the other front face). Buildings without a turned twin cannot turn. */
  planTurn() {
    const b = this.blueprint; if (!b) return;
    if (!StructureDefs[b.type + '_e']) { this.events.emit('notice', { to: this.myId, text: `A ${StructureDefs[b.type].name.toLowerCase()} cannot be turned` }); return; }
    const [w0, h0] = StructureDefs[this.planType()].size;
    b.facing = b.facing === 'e' ? 's' : 'e';
    const [w1, h1] = StructureDefs[this.planType()].size;
    b.tx += Math.floor((w0 - w1) / 2); b.ty += Math.floor((h0 - h1) / 2);                                   // (it turns about its middle)
    this.events.emit('blueprint', b);
  }
  /** Can it go where it is? { ok, reason }. */
  planCheck() {
    const b = this.blueprint, me = this.local; if (!b || !me) return { ok: false, reason: '' };
    const type = this.planType(), size = StructureDefs[type].size || [1, 1];
    if (Math.hypot(b.tx + size[0] / 2 - me.x, b.ty + size[1] / 2 - me.y) > 12) return { ok: false, reason: 'Walk closer to where it should go' };
    const check = BuildSystem.canPlace(this.map, b.tx, b.ty, 'c', [me], null, type);
    if (!check.ok) return check;
    const others = Object.assign({}, this.map.projects || {}); if (b.key) delete others[b.key];
    if (Projects.overlaps({ projects: others }, type, b.tx, b.ty)) return { ok: false, reason: 'Another project is in the way' };
    const need = StructureDefs[type].tier || 0, town = need && Towns.at(this.map, b.tx + 0.5, b.ty + 0.5), info = town && (this.map.townInfo || {})[town.id];
    if (need && (!info || info.tier < need)) return { ok: false, reason: `Needs a town that is a ${TownTiers[need].name} (${TownTiers[need].residents} ponies living there)` };
    return { ok: true, reason: '' };
  }
  /** Build: lay the blueprint (or move the laid one) and stop placing. */
  planBuild() {
    const b = this.blueprint; if (!b) return false;
    const check = this.planCheck();
    if (!check.ok) { this.events.emit('notice', { to: this.myId, text: check.reason }); return false; }
    if (b.key) this.townCmd('townMovePlan', { key: b.key, tx: b.tx, ty: b.ty, facing: b.facing });
    else this.townCmd('townBuild', { structure: b.type, tx: b.tx, ty: b.ty, facing: b.facing });
    this.blueprint = null; this.events.emit('blueprint', null);
    return true;
  }
  planCancel() { this.blueprint = null; this.events.emit('blueprint', null); }

  /* ---- building: ghost preview, aiming, committing ---- */
  holdingPlaceable() { return !this.riding && !!ItemDB.getPlaceable(this.heldItemId()); }
  setBuildCursor(tx, ty) { this.buildCursor = { tx, ty }; this._refreshBuildTarget(); }
  rotateBuild() { this.buildRotation = (this.buildRotation + 1) % 4; this._refreshBuildTarget(); }

  /** Place at the current target (if valid), then drop the cursor. Invalid targets explain themselves. */
  commitBuild() {
    const target = this.buildTarget;
    this.buildCursor = null;
    if (target && target.valid) this.net.sendCommand({ type: 'place', tx: target.tx, ty: target.ty, side: target.side, slot: this.hand });
    else if (target) this.events.emit('notice', { to: this.myId, text: target.reason });
    this._refreshBuildTarget();
  }
  cancelBuild() { this.buildCursor = null; this._refreshBuildTarget(); }

  _refreshBuildTarget() {
    const placeable = this.local && !this.grid && this.holdingPlaceable() ? ItemDB.getPlaceable(this.heldItemId()) : null;     // (only the overworld is built on)
    if (!placeable || (!CONFIG.sim.construction && StructureDefs[placeable.structure].layer !== 'station')) { this.buildTarget = null; return; }   // (walls and floors are switched off)
    let tx, ty, dx, dy;
    if (this.buildCursor) {                                     // aimed with a finger / mouse: face the builder
      ({ tx, ty } = this.buildCursor); dx = tx + 0.5 - this.local.x; dy = ty + 0.5 - this.local.y;
    } else {                                                    // keyboard / Use button: the tile in front
      ({ tx, ty } = BuildSystem.targetTile(this.local));
      const a = snapAngle8(this.local.facing); dx = Math.cos(a); dy = Math.sin(a);
    }
    const tileId = tx + ',' + ty;
    if (tileId !== this.lastBuildTile) { this.lastBuildTile = tileId; this.buildRotation = 0; }   // a new tile starts from the best (connecting) side

    const layer = StructureDefs[placeable.structure].layer;
    let slot = layer === 'floor' ? 'f' : 'c';
    if (layer === 'wall') {                                     // walls snap to existing walls; windows / doors go into one
      const insertHost = StructureDefs[placeable.structure].insert;
      const options = insertHost ? BuildSystem.insertOptions(this.map, tx, ty, dx, dy, insertHost) : BuildSystem.sideOptions(this.map, tx, ty, dx, dy);
      slot = options[this.buildRotation % options.length];
    }
    const check = BuildSystem.canPlace(this.map, tx, ty, slot, this._playerPositions(), this.local, placeable.structure);
    this.buildTarget = { tx, ty, side: slot, slot, layer, structure: placeable.structure, valid: check.ok, reason: check.reason };
  }

  _playerPositions() {
    const positions = [this.local], latest = this.snapshots[this.snapshots.length - 1];
    if (latest) for (const id in latest.players) if (id !== this.myId) positions.push(latest.players[id]);
    return positions;
  }

  /* ---- fixed tick: predict locally, then send the same input to the server ---- */
  predict(rawInput) {
    const input = sanitizeInput(Object.assign({}, rawInput, { slot: this.selectedSlot, hand: this.hand, interact: this.interactQueued, pick: this.interactQueued ? this.interactPick : '', power: this.powerQueued, lasso: this.lassoQueued || !!rawInput.lasso }));
    this.interactQueued = false; this.interactPick = ''; this.powerQueued = 0; this.lassoQueued = false;
    this.prevLocal = clonePlayer(this.local);
    this._stepLocal(this.local, this.localBoat, input);
    this._tickCosmeticSwing(input);
    this._handleUseButton(input);
    this.pending.push(input);
    if (this.pending.length > 180) this.pending.shift();
    this.correction.x *= 0.85; this.correction.y *= 0.85;
    this.net.sendInput(input);
  }

  _stepLocal(player, boat, input) {
    if (player.boat && boat) stepRider(player, boat, input, TICK_DT, this.map);
    else stepPlayer(player, input, TICK_DT, this.map);
  }

  /** The Use button / E key places the wall in front of the player on its rising edge (finger aiming goes through commitBuild). */
  _handleUseButton(input) {
    const pressed = input.action && !this.actionWasDown;
    this.actionWasDown = input.action;
    this._refreshBuildTarget();
    if (pressed && this.buildTarget && !this.buildCursor) this.commitBuild();
  }

  _tickCosmeticSwing(input) {                          // mirrors ToolSystem's timing; the server decides real hits
    const lasso = input.lasso && this.local && !this.local.boat && this.local.gear && this.local.gear.lasso;
    if (this.lassoTicks > 0) this.lassoTicks--;
    if (lasso && this.localSwingT <= 0) { this.lassoTicks = Math.ceil(ItemDB.getTool(lasso).swingTime / TICK_DT) + 1; this.lassoHeld = lasso; }
    const tool = this.local && this.local.boat ? null : ItemDB.getTool(this._swingItem());       // (a boat has no tools; a pony does)
    this.localSwingT = tool ? Math.max(0, this.localSwingT - TICK_DT) : 0;
    if (tool && (input.action || lasso) && this.localSwingT <= 0) this.localSwingT = tool.swingTime;
  }
  /** What our hand shows: the thrown lasso for the length of the throw, else the selected item. */
  _swingItem() { return this.lassoTicks > 0 ? this.lassoHeld : this.heldItemId();
  }

  /* ---- snapshots ---- */
  /** A guardian fell (or we just arrived): open the rings the server says are open. */
  _applyRings(rings) {
    if (!rings) return;
    this.worldMap.layers.rings.setUnlocked(rings.unlocked);
    this.defeated = rings.defeated || [];
    this.events.emit('ringsChanged', rings);
  }

  onSnapshot(snapshot) {
    this.serverTick = snapshot.tick;
    this.roundup = snapshot.roundup || null; this.connect4 = snapshot.connect4 || null; this.memory = snapshot.memory || null;
    if (snapshot.npcs) this.npcs = snapshot.npcs;                                  // (a remote player is only sent them when one moves or speaks)
    if (snapshot.friends) { this.friends = snapshot.friends; this.events.emit('friendsChanged', this.friends); }
    for (const id in snapshot.animals || {}) this.beingTypes[id] = snapshot.animals[id].type;          // remember what each animal is, so the Journal can list your friends when they are far away
    if (snapshot.rings) this._applyRings(snapshot.rings);
    if (snapshot.versions) { BuildingVersions.apply(snapshot.versions); this.events.emit('versionsChanged', snapshot.versions); }
    if (snapshot.castle && JSON.stringify(snapshot.castle) !== this._castleSeen) {          // a castle room was mended or furnished (castleWork.js): its rooms are made again
      this._castleSeen = JSON.stringify(snapshot.castle); CastleWork.apply(snapshot.castle);
      for (const gid of this.grids.ids()) { const site = Grids.siteOf(gid), w = this.grids.worlds.get(gid); if (site && site.id === 'castle' && w) { w.regenerate(0, 0, Interiors.MAX, Interiors.MAX); if (typeof TerrainRenderer !== 'undefined' && TerrainRenderer.reset) TerrainRenderer.reset(w); } }
      this.events.emit('castleChanged');
    }
    if (snapshot.siteMoves && JSON.stringify(snapshot.siteMoves) !== this._siteMovesSeen) {   // (compared with what WE last saw: in a solo game the server already moved the shared sites)
      this._siteMovesSeen = JSON.stringify(snapshot.siteMoves); BuildingSites.applyMoves(snapshot.siteMoves);               // a village building moved (townPlan.js): make the ground round the village again
      Village.reset(); const A = Village.area; this.worldMap.regenerate(A.x0 - 24, A.y0 - 24, A.x1 + 24, A.y1 + 24);
      if (typeof TerrainRenderer !== 'undefined' && TerrainRenderer.reset) TerrainRenderer.reset(this.worldMap);
      this.events.emit('sitesMoved'); this.events.emit('builtChanged');
    }   // a building was restored (the server walked anyone inside out)
    if (snapshot.settings) { this.settings = snapshot.settings; this.events.emit('settingsChanged', this.settings); }
    if (snapshot.admin) { GameSettings.applyWire(snapshot.admin, false); this.events.emit('adminChanged'); }
    if (snapshot.weather) { this.weather = snapshot.weather; this.events.emit('weatherChanged', this.weather); }
    if (snapshot.pets) { this.pets = snapshot.pets; this.events.emit('petsChanged'); }
    if (snapshot.quests) this.questMarks = snapshot.quests;                       // lost young you have tracked: shown on the map
    if (snapshot.book) this.book = snapshot.book;
    if (snapshot.varieties) { this.varieties = snapshot.varieties; this.events.emit('varietiesChanged'); }
    this._followGrid(snapshot);                                                  // through a door / into a cave: switch to that grid first
    this._bufferForInterpolation(snapshot);
    this._reconcile(snapshot);
    if (!snapshot.treesSame) applyTreeStates(this.worldMap, snapshot.trees || {});                         // (the overworld's: kept up to date even while we are indoors)
    if (!snapshot.forageSame) applyForageStates(this.worldMap, snapshot.forage || {});                   // (a remote player's unchanged lists are flagged: nothing to apply)
    if (snapshot.built) { BuildSystem.replaceAll(this.worldMap, snapshot.built); this.events.emit('builtChanged'); }
    if (snapshot.floors) BuildSystem.replaceFloors(this.worldMap, snapshot.floors);
    if (snapshot.stallNames && this.map) this.map.stallNames = snapshot.stallNames;                 // what the stalls here are called (stableSystem.js)
    if (snapshot.gates && this.map && this.map.openGates) {                       // the stable's gates (stableSystem.js): the open ones of the room we are in
      const want = new Set(snapshot.gates);
      for (const key of [...this.map.openGates]) if (!want.has(key)) { const [x, y] = key.split(',').map(Number); this.map.setGate(x, y, false); }
      for (const key of want) if (!this.map.openGates.has(key)) { const [x, y] = key.split(',').map(Number); this.map.setGate(x, y, true); }
    }
    if (snapshot.farm) { this.worldMap.farm = snapshot.farm; Groves.sync(this.worldMap); Hedges.sync(this.worldMap); }      // (a sapling that has grown stands as a tree)                          // the fields (farming.js)
    if (snapshot.stockpiles) { Stockpiles.replaceAll(this.worldMap, snapshot.stockpiles); this.events.emit('stockpilesChanged'); }
    if (snapshot.stockpiles && this.grid && this.map.plan && this.map.kind === 'room' && Grids.plan(this.grid) && this.map.plan.layout !== Grids.plan(this.grid).layout) {   // a room was built onto the home we stand in: rebuild it bigger (homeModules.js)
      this.grids.drop(this.grid); this.map = this.grids.get(this.grid); if (this.local) this.map.ensureAround(this.local.x, this.local.y, CLIENT_STREAM_RADIUS);
      this.events.emit('gridChanged', { from: this.grid, to: this.grid, kind: this.map.kind });
    }
    if (snapshot.inventory) { const coins = this.inventory.coins; this.inventory = Inventory.fromJSON(snapshot.inventory, this.local.carryStacks); this.inventory.setCoins(coins); this.events.emit('inventoryChanged'); }
    if (snapshot.questLog) this._applyQuestLog(snapshot.questLog);
    if (snapshot.challenges) { this.challenges = snapshot.challenges; this.events.emit('challengesChanged'); }
    if (snapshot.adventure) { this.adventure = snapshot.adventure; this.events.emit('adventureChanged'); }        // the pony adventure under way (adventureSystem.js)
    if (Array.isArray(snapshot.coins)) { this.inventory.setCoins(snapshot.coins); this.events.emit('inventoryChanged'); }
    else if (this.inventory.carryStacks !== this.local.carryStacks) { this.inventory.carryStacks = this.local.carryStacks; this.events.emit('inventoryChanged'); }
    if (snapshot.closet) { this.closet = snapshot.closet; this.events.emit('closetChanged'); }
    if (snapshot.pack !== undefined) this._applyPack(snapshot.pack);
    if (snapshot.chest !== undefined) this._applyChest(snapshot.chest);
    if (snapshot.progress) { this.progress = snapshot.progress; this.events.emit('progressChanged'); }
    if (snapshot.treasure) { this.treasureMaps = snapshot.treasure; this.mapIndex = Math.min(this.mapIndex, Math.max(0, this.treasureMaps.length - 1)); this.events.emit('treasureChanged'); }
    if (snapshot.trade) { this.trade = snapshot.trade.state; this.events.emit('tradeChanged'); }
    const gearKey = JSON.stringify(this.local.gear) + this.local.hp.toFixed(0);
    if (gearKey !== this.gearKey) { this.gearKey = gearKey; this.events.emit('gearChanged'); }
    this._refreshBuildTarget();
    for (const e of snapshot.events || []) this.events.emit(e.type, e);
  }

  /** The server moved us to another grid: stand on that grid's World from now on. Everything around us (people, animals, items) arrives with
   *  the snapshot, which only ever holds our own grid, so the interpolation buffer starts afresh. */
  _followGrid(snapshot) {
    const mine = snapshot.players && snapshot.players[this.myId];
    if (!mine || gridOf(mine) === this.grid) return;
    const from = this.grid;
    this.grid = gridOf(mine); this.map = this.grids.get(this.grid);
    if (from) this.grids.drop(from);                                            // (an instance we left is rebuilt from its plan if we come back)
    this.snapshots = []; this.hasSnapshot = false; this.pending = []; this.lastBuildTile = null;
    this.local = clonePlayer(mine); this.prevLocal = clonePlayer(mine); this.correction.x = this.correction.y = 0;
    this.map.ensureAround(this.local.x, this.local.y, CLIENT_STREAM_RADIUS);
    this.events.emit('gridChanged', { from, to: this.grid, kind: this.map.kind });
  }
  /** Where we are on the overworld map: our position, or (indoors) the door of the building / the mouth of the cave we are in. */
  outsidePosition() {
    if (!this.grid) return { x: this.local.x, y: this.local.y };
    const site = Grids.siteOf(this.grid), g = Grids.parse(this.grid);
    if (site) return BuildingSites.doorFront(site);
    if (g && g.kind === 'roundup') return { x: Village.roundup.gate.x, y: Village.roundup.gate.y };
    const cave = g && g.kind === 'cave' ? this.worldMap.layers.dungeons.site(g.ring) : g && g.kind === 'dungeon' ? this.worldMap.terrain.caveSites.caves().find(c => c.index === g.dungeon) : null;
    return cave ? { x: cave.x, y: cave.y } : { x: this.local.x, y: this.local.y };
  }

  _bufferForInterpolation(snapshot) {
    this.snapshots.push(snapshot); if (this.snapshots.length > 24) this.snapshots.shift();
    const target = snapshot.tick - CONFIG.net.interpDelayTicks;
    if (!this.hasSnapshot || Math.abs(target - this.remoteTick) > 6) this.remoteTick = target;
    else this.remoteTick += (target - this.remoteTick) * 0.15;       // gently track the server clock
    this.hasSnapshot = true;
  }

  /** Rewind to the authoritative state, replay unacknowledged inputs, hide any small error. */
  _reconcile(snapshot) {
    const mine = snapshot.players[this.myId];
    if (!mine) return;
    this.lastAck = mine.ack;
    while (this.pending.length && this.pending[0].seq <= mine.ack) this.pending.shift();

    const replayed = clonePlayer(mine);
    const boat = mine.boat && snapshot.boats && snapshot.boats[mine.boat] ? cloneBoat(snapshot.boats[mine.boat]) : null;
    if (!boat) replayed.boat = '';                      // boat unknown: treat as walking
    for (const input of this.pending) this._stepLocal(replayed, boat, input);

    const dx = replayed.x - this.local.x, dy = replayed.y - this.local.y, error = Math.hypot(dx, dy);
    this.lastError = error;
    if (error > CONFIG.net.snapDistance) { this.correction.x = this.correction.y = 0; this.prevLocal = clonePlayer(replayed); }
    else { this.prevLocal.x += dx; this.prevLocal.y += dy; this.correction.x -= dx; this.correction.y -= dy; }
    this.local = replayed; this.localBoat = boat;
  }

  advanceRemoteClock(frameMs) {
    this.clockTick += frameMs / TICK_MS;                                       // smooth between snapshots, pulled back if it drifts
    if (Math.abs(this.clockTick - this.serverTick) > 6) this.clockTick = this.serverTick;
    if (!this.snapshots.length) return;
    this.remoteTick = Math.min(this.remoteTick + frameMs / TICK_MS, this.snapshots[this.snapshots.length - 1].tick + EXTRAPOLATE_TICKS);     // (a little past the newest snapshot: see _addInterpolated)
  }

  /** The state the renderer draws: { tick, players, boats } in the same shape the server uses. */
  getRenderState(alpha) {
    const players = {}, boats = {}, animals = {}, L = this.local, P = this.prevLocal;
    const me = players[this.myId] = { ...L };                                        // (a spread copy, then the moved fields: quicker than Object.assign with a second object)
    me.x = lerp(P.x, L.x, alpha) + this.correction.x; me.y = lerp(P.y, L.y, alpha) + this.correction.y;
    me.facing = lerpAngle(P.facing, L.facing, alpha);
    me.held = this._swingItem(); me.swingT = this.localSwingT;
    this._addInterpolated(players, boats, animals);
    if (L.boat && this.localBoat) {                    // the boat we row is drawn exactly under us
      boats[L.boat] = Object.assign({}, this.localBoat, { x: me.x, y: me.y, facing: me.facing, occupant: this.myId });
    }
    if (L.mount && animals[L.mount]) {                  // the pony we ride is drawn exactly under us
      animals[L.mount] = Object.assign({}, animals[L.mount], { x: me.x, y: me.y, facing: me.facing, vx: me.vx, vy: me.vy, rider: this.myId });
    }
    for (const id in players) players[id].lift = PonyAbilityRules.lift(players[id]);          // how high a flying pair is drawn (0 on the ground .. 1)
    for (const id in animals) { const a = animals[id], rider = a.rider && players[a.rider]; if (rider && rider.lift > 0) animals[id] = Object.assign({}, a, { lift: rider.lift, flying: true }); }
    const npcs = {};                                                                  // villagers glide to where the server says they are
    for (const id in this.npcs) {
      const n = this.npcs[id], v = this.npcView[id] || (this.npcView[id] = { x: n.x, y: n.y }), dx = n.x - v.x, dy = n.y - v.y, k = dx * dx + dy * dy > 9 ? 1 : 0.35;   // (more than 3 tiles off: jump)
      v.x += (n.x - v.x) * k; v.y += (n.y - v.y) * k;
      if (v.n === n && v.out.x === v.x && v.out.y === v.y) { npcs[id] = v.out; continue; }   // (one standing still: last frame's copy, the same in every field)
      const o = npcs[id] = { ...n }; o.x = v.x; o.y = v.y; v.n = n; v.out = o;
    }
    return { tick: this.serverTick, players, boats, animals, npcs, drops: this.latestDrops() };
  }

  _addInterpolated(players, boats, animals) {
    const buf = this.snapshots;
    if (!buf.length) { Object.assign(boats, this.welcomeBoats); Object.assign(animals, this.welcomeAnimals); return; }
    const rt = this.remoteTick;
    let a = buf[0], b = buf[buf.length - 1];
    for (const s of buf) if (s.tick <= rt) a = s;
    for (let i = buf.length - 1; i >= 0; i--) if (buf[i].tick >= rt) b = buf[i];
    let t = b.tick === a.tick ? 0 : clamp((rt - a.tick) / (b.tick - a.tick), 0, 1);
    const late = rt > b.tick && buf.length > 1;                                    // the next snapshot is overdue: carry on along the last movement instead of freezing
    if (late) { a = buf[buf.length - 2]; b = buf[buf.length - 1]; t = b.tick === a.tick ? 1 : clamp((rt - a.tick) / (b.tick - a.tick), 1, 1 + EXTRAPOLATE_TICKS / (b.tick - a.tick)); }
    const blend = (from, to) => {
      if (late && Math.hypot(to.x - from.x, to.y - from.y) > EXTRAPOLATE_MAX_STEP) return { ...to };        // (a teleport / door is not a movement to continue)
      const o = { ...to }; o.x = lerp(from.x, to.x, t); o.y = lerp(from.y, to.y, t); o.facing = late ? to.facing : lerpAngle(from.facing, to.facing, t); return o;   // (a spread copy: the quick way to copy in V8)
    };
    const was = this._stillMemo || new Map(), still = this._stillMemo = new Map();   // animals standing still: the same copy every frame until a snapshot moves them
    for (const id in b.players) if (id !== this.myId) players[id] = blend(a.players[id] || b.players[id], b.players[id]);
    for (const id in b.boats || {}) boats[id] = blend((a.boats && a.boats[id]) || b.boats[id], b.boats[id]);
    for (const id in b.animals || {}) {
      const to = b.animals[id]; if (to.far) continue;                                  // (a far one, off every screen, is only a place: not blended or drawn)
      const from = (a.animals && a.animals[id]) || to;
      if (from.x !== to.x || from.y !== to.y || (!late && from.facing !== to.facing)) { animals[id] = blend(from, to); continue; }
      const m = was.get(id);                                                           // (standing still: the blend does not depend on the time, so it is made once)
      animals[id] = m && m.to === to && m.from === from && m.late === late ? m.out : blend(from, to);
      still.set(id, m && m.out === animals[id] ? m : { to, from, late, out: animals[id] });
    }
  }
}
