'use strict';
/* SERVER-SIDE authoritative world. No timers, no sockets: whoever hosts it (LocalAdapter now,
 * a Durable Object later) calls step() at tickRate and ships takeSnapshot() / *UpdateFor(). */
/** Which skill a forageable trains. */
const ForageSkill = { bush: 'foraging', flax: 'foraging', apple_tree: 'foraging', bottle: 'foraging', stone: 'digging', clay: 'digging', mound: 'digging' };
const SERVER_STREAM_RADIUS = 2, SERVER_KEEP_RADIUS = 6, BOAT_SYNC_RADIUS = 90;     // chunks / chunks / tiles
const SERVER_MAX_CHUNKS = 1500;                                                       // chunks a grid keeps before the least recently seen are forgotten
const SERVER_CHUNKS_PER_TICK = 2;                                                    // new chunks (beyond the nearest 3 x 3) made per player per tick

/** The server's event list. Each event remembers the grid it happened on (GameServer.eventGrid at the time), so a puff of dust in a cave is only
 *  shown to the people in that cave. Events with no position, or addressed to one player, go wherever they are meant to. */
class GridEvents extends Array {
  static get [Symbol.species]() { return Array; }
  static of(server) { const list = new GridEvents(); list.server = server; return list; }
  push(...events) {
    const grid = this.server ? this.server.eventGrid : '';
    if (grid) for (const e of events) if (e && typeof e === 'object' && e.grid === undefined) e.grid = grid;
    return super.push(...events);
  }
}

class GameServer {
  /** @param {number} seed  @param {{world?: object}} [options] world: a sanitized saved world (SaveData.sanitizeWorld) to continue instead of starting fresh */
  constructor(seed, options = {}) {
    GameSettings.startHost();                                                // the Admin page's values (this browser's, else js/content/gameSettings.js): before any land is made
    this.map = new World(seed);                                              // THE OVERWORLD grid ('')
    this.grids = new GridSet(seed, this.map);                                // ...and every instance (rooms, caves: js/shared/grids.js), built when first entered
    this.eventGrid = '';                                                     // which grid the events pushed now happened on
    if (options.world) SaveData.applyMapState(this.map, options.world);      // before any chunk exists, so props are generated already felled / picked
    this.map.onChunkGenerated = chunk => this._onChunkGenerated(chunk);
    this.tick = 0;
    this.rng = mulberry32(seed ^ 0x9e3779b9);
    this.players = {}; this.inputQueues = {};
    this.inventories = {}; this.coinsSent = {}; this.inventoryRev = {}; this.inventorySentRev = {}; this.packSent = {}; this.packCheck = {};
    this.builtRev = 1; this.builtSentRev = {}; this.floorsRev = 1; this.floorsSentRev = {};
    this.stockRev = 1; this.stockSentRev = {}; this.carryNoticeAt = {};
    this.charIds = {};                                   // seat id -> that character's id (SaveData: how a host and a friend know they mean the same character)
    this.playerKeys = {}; this.keyTokens = {}; this.tokenKeys = {}; this.tokenSeq = 0; this.petsClaimed = {};   // who owns what across seats (serverOwned.js): seat id -> player key, key <-> away token
    this.drops = {}; this.nextDropId = 1; this.dropsRev = 1; this.later = [];            // (later: things that happen a moment from now, such as a felled tree breaking into logs)                            // items lying on the ground      // the town's stockpiles + building levels (stockpiles.js), and when each player was last told they carry too much
    this.progress = new Progression({ emit: e => this.pendingEvents.push(e), onLevels: (id, lv) => this._applyLevels(id, lv) });
    this.progressSent = {};                                // id -> { value }: which XP revision the client has
    this.treasureMaps = {}; this.treasureRev = {}; this.treasureSent = {}; this.rideAcc = {};
    this.hostId = null; this.vitalSettings = {};          // the host (first human) sets hunger / thirst modes per player slot
    this.boats = {};
    this.pendingEvents = GridEvents.of(this);
    this.trees = new TreeSystem(this.map, this.rng, () => this.tick);
    this.forage = new ForageSystem(this.map, this.rng, () => this.tick);
    this.vitals = new VitalsSystem({ emit: e => this.pendingEvents.push(e), markInventoryChanged: id => { this.inventoryRev[id]++; } });
    this.lightCache = [];                                  // campfires + held torches: gathered when first asked for in a tick (null: not yet this tick)
    this.animals = new AnimalSystem({ map: this.map, mapOf: a => this.mapOf(a), rng: this.rng, getTick: () => this.tick, emit: e => this._emitFrom(this.animals.active, e),
      damagePlayer: (id, amount) => this._damagePlayer(id, amount), getLights: () => this.lightCache || (this.lightCache = LightSources.collect(this.map, Object.values(this.players), this.animals.animals, LightSources.isDark(this.tick))), onKilled: (a, def) => { this.dungeons.onKilled(a, def); this._raidKilled(a); } });
    this.animals.onRopeSnapped = (ownerId, animal) => { this._notice(ownerId, 'The rope snapped! The pony bolted'); this.pendingEvents.push({ type: 'letGo', to: ownerId, x: animal.x, y: animal.y }); };
    this.animals.onSettled = (ownerId, animal) => this._settled(ownerId, animal);
    this.animals.workThink = (a, def, dt) => this._workThink(a, def, dt);
    this.animals.keeperThink = (a, def, dt) => this.keeperThink(a, def, dt);              // a caretaker pony at the barn, the pasture or the critter house (animalBarns.js)
    this.animals.bestFriends = a => this._bestFriends ? this._bestFriends(a) : [];
    this.animals.familyOf = a => (this._foalFamily ? this._foalFamily(a) : undefined);              // parents, foals, a foal on the way (townFoals.js)
    this.animals.friendsOf = a => (this._friendsOf ? this._friendsOf(a) : undefined);              // sweetheart, friends, calendar milestones (townFriends.js)
    this.animals.tradeThink = (a, def, dt) => this._tradeThink ? this._tradeThink(a, def, dt) : false;
    this.animals.defendThink = (a, def, dt) => this._raidDefend(a, def, dt);                     // ponies fighting off a bat raid (raidSystem.js)
    this.animals.raidSteal = a => (a.raid && this.raids && (this.raids.live[a.raid.id] || {}).kind === 'shift' ? this._shiftSteal(a) : this._raidSteal(a));
    this.animals.shiftSeen = (a, humans) => this._shiftSeen(a, humans);        // the weekly shapeshifter attack (shapeshifterSystem.js)
    this.animals.shiftReveal = a => this._shiftReveal(a);
    this.animals.townThink = (a, def, dt) => this._townThink(a, def, dt);
    this.animals.lifeOf = a => (this._lifeSummary ? this._lifeSummary(a) : undefined);
    this.animals.partyThink = (a, def, dt) => this._partyThink(a, def, dt);                       // guests at a birthday party (partySystem.js)                         // town ponies (townSystem.js)                         // ponies with jobs (workSystem.js)                  // (a caught pony's taming bar is full: it becomes a pet)
    this.npcs = new NpcSystem({ map: this.map, rng: this.rng, server: this });                                    // the villagers (placed once the server is fully built, below)
    this.friendship = new FriendshipSystem(this);                                                   // the heart meter, for people and animals alike
    Object.assign(InteractionHandlers, {
      talk: (srv, id, p, act) => srv.friendship.act(id, srv.npcs.npcs[act.npc.id], 'talk'),
      gift: (srv, id, p, act) => srv.friendship.act(id, srv.npcs.npcs[act.npc.id], 'gift', p.held),
      pet:  (srv, id, p, act) => srv.friendship.act(id, srv.animals.animals[act.animal.id], 'pet'),
      hi:   (srv, id, p, act) => srv.friendship.act(id, srv.animals.animals[act.animal.id], 'talk'),     // say hi to a wild pony
      treat: (srv, id, p, act) => srv._treat(id, p, act)
    });
    this.trade = new TradeSystem({ players: this.players, inventories: this.inventories, rng: this.rng,
      emit: e => this.pendingEvents.push(e), markInventoryChanged: id => { this.inventoryRev[id]++; }, notice: (id, text) => this._notice(id, text) });
    this.everTamed = {};                                   // ownerId -> { animalType: true }: the Pony Book remembers every kind you have kept
    this.worldProgress = new WorldProgress(this.map.layers.rings);                       // which guardians are down; which rings are open
    this.dungeons = new DungeonSystem(this); this.ringsSentRev = {};
    this.interiors = new InteriorSystem(this);                               // rooms inside buildings (interiorSystem.js)
    this.memory = new MemorySystem(this);                                    // the Memory game at the Pony Inn (memoryGame.js)
    this.connect4 = new ConnectFourSystem(this);                              // Connect Four at the Pony Inn (connectFour.js)
    this.roundup = new RoundupSystem(this);                                  // the Round-Up minigame at the old fence (roundupSystem.js)
    this.downed = new DownedSystem(this);                                    // going down in a dungeon instead of waking in the village (downed.js)
    this.castleSlimes = new CastleSlimes(this);                              // the ruined castle's slimes (castleSlimes.js)
    this.bots = new BotSystem(this);                                         // the test bot (botSystem.js)
    this.sleep = new SleepSystem(this);                                      // bedtime, the forced sleep and skipping the night (sleepSystem.js)
    this.nightEvents = new NightEvents(this);                                // moon ponies, only after dark (nightEvents.js)
    this.skyEvents = new SkyEvents(this);                                    // sky ponies: water in the rain, lightning in storms, sun at noon, stars at midnight (skyEvents.js)
    this.wildPonies = new WildPonies(this);                                  // ponies come and go with the mornings (wildPonies.js)
    this.challenges = new ChallengeSystem(this);                             // the daily spelling and counting puzzles (challengeSystem.js)
    this.adventures = new AdventureSystem(this);                             // pony adventures with the main characters (adventureSystem.js)
    this.quests = new QuestSystem(this);                                     // the world's quests and puzzle nodes (questSystem.js)
    this.wants = new WantSystem(this);                                       // what creatures ask for, and the bosses you can appease (wantSystem.js)
    this.weather = new WeatherSystem(this);                                 // the sky (weather.js): rain waters the fields, lightning strikes
    this.settings = { hostilesOff: false, testPony: false, ponyCare: false, botPlayer: false, bearDefeated: false, castleRestored: false, difficulty: CONFIG.sim.difficulty.default }; this.settingsRev = 1; this.settingsSentRev = {}; this.adminRev = 1; this.adminSentRev = {}; this.testPonyId = '';      // the host's testing aids
    this.leashLog = {};                                    // ownerId -> { animalType: times you have put a rope on one }: kept for quests (saved with the character)
    this.breeding = {};                                    // stall key -> { owner, ids: [two ponies], t }: a pair breeding in a stall (stableSystem.js)
    this.posterCoins = {};                                 // ownerId -> { varietyId: how many }: the pony coins pinned on the Coin Poster at home (ponyPoster.js)
    this.everVariants = {};                                // ownerId -> { variantIndex: true }: ...and every biome variety
    this.populatedChunks = new Set();                      // chunks whose animal group has been spawned (killed ones are replaced by respawns, not by regeneration)
    this.tools = new ToolSystem({ handlers: this._createToolHandlers(), heldFor: (id, p, inventory, input) => this._heldFor(id, p, inventory, input),
      onImpact: (id, p) => { if (p.mount) this._ponyXp(this.animals.animals[p.mount], CONFIG.sim.ponyLeveling.taskXp); } });   // work done from the saddle trains the pony
    if (options.world) SaveData.applyTimers(this, options.world);                // the clock and regrow timers: the home and paddock are already in the saved map
    if (options.world) SaveData.applyOwned(this, options.world);                 // everybody's ponies (waiting for their owners) and the items on the ground
    else if (CONFIG.sim.testKit) { this._buildStarterHome(); this._buildStarterStockpiles(); this._spawnTutorialPony(); }
    this.npcs.populate();                                  // the villagers move in
  }

  /** The World an entity (player, animal, item on the ground) is on: the overworld or its instance. */
  mapOf(entity) { return this.grids.of(entity); }
  /** An event that happened where `who` is (its grid), e.g. an animal biting. */
  _emitFrom(who, e) { if (who && who.grid && e.grid === undefined) e.grid = who.grid; this.pendingEvents.push(e); }
  /** Move someone to another grid (through a door, into a cave, back out): their mount and any pet on their rope come along. */
  _moveToGrid(id, p, grid, x, y) {
    const map = this.grids.get(grid);
    grid = map.grid;                                                         // (an unknown grid id means the overworld)
    map.ensureAround(x, y, SERVER_STREAM_RADIUS);
    p.grid = grid; p.x = x; p.y = y; p.vx = p.vy = 0;
    if (p.flying) { p.flying = false; p.flyT = 0; }
    const mount = p.mount && this.animals.animals[p.mount];
    if (mount) { mount.grid = grid; mount.x = x; mount.y = y; mount.vx = mount.vy = 0; }
    for (const a of this.animals.all()) {                  // a pet on a rope comes too, and so does your main pony
      if ((a.leashed && (a.owner === id || a.captor === id) || ponyFollows(a) && a.owner === id) && a.id !== p.mount && !a.stall) { a.grid = grid; a.x = x - 0.8; a.y = y + 0.4; a.vx = a.vy = 0; a.home = { x: a.x, y: a.y }; }
    }
    this.eventGrid = grid;
    if (this.castleSlimes) this.castleSlimes.enter(grid);                    // (the ruined castle fills with slimes the first time a room is entered)
  }

  /** Three stockpiles in the home's yard, already holding some of what the testing kit used to put in your pack. */
  _buildStarterStockpiles() {
    const spots = [[18, 30], [18, 31], [18, 32], [19, 30], [17, 33], [13, 30], [13, 31], [13, 32]];   // (the row above is the town square)
    const free = ([tx, ty]) => !isWaterTile(this.map.tile(tx, ty)) && !this.map.objAt(tx, ty) && !this.map.propAt(tx, ty) && !this.map.built[tileKey(tx, ty)];
    for (const [type, items] of [['stockpile_wood', { log: 30, plank: 40 }], ['stockpile_stone', { stone: 20 }], ['stockpile_clay', { clay: 10 }], ['stockpile_food', this._starterSeeds({ apple: 12 })], ['stockpile_craft', { wool: 12, string: 10, dye_pink: 2, dye_blue: 2, dye_yellow: 2 }]]) {
      const spot = spots.find(s => free(s) && PileSpots.fair(this.map, s[0], s[1])) || PileSpots.near(this.map, 18, 31, 6);   // (each keeps an open side for the ponies who fetch from it)
      if (!spot) return;
      BuildSystem.place(this.map, spot[0], spot[1], type, 'c');
      Stockpiles.ensure(this.map, spot[0], spot[1]);
      Object.assign(this.map.stockpiles[tileKey(spot[0], spot[1])].items, items);
    }
    this.builtRev++; this.stockRev++;
  }

  /** A few seeds of one crop for every season, so a farmer pony always has something to plant. */
  _starterSeeds(out) {
    for (const season of Seasons.LIST) { const c = Crops.all().find(q => q.seasons.includes(season.id)); if (c) out['seed_' + c.id] = (out['seed_' + c.id] || 0) + 6; }
    return out;
  }

  /** The testing version starts with an open-air crafting table in the yard of the player home (the home itself is a building you walk into). */
  _buildStarterHome() {
    const W = Village.workshop;
    BuildSystem.place(this.map, W.x, W.y, 'crafting_table', 'c');
    this.builtRev++;
  }

  /** A shy wild earth pony grazing just east of the stable, to practise on. */
  _spawnTutorialPony() {
    const P = Village.paddock;
    for (const [dx, dy] of [[6, 2], [6, 0], [7, 3], [5, 4], [8, 1], [6, 5]]) {
      const tx = P.x1 + dx, ty = P.y0 + dy;
      if (this.map.tile(tx, ty) === TILE.GRASS && !this.map.navBlocked(tx, ty)) { this.tutorialPony = this.animals.spawn('pony_earth', tx + 0.5, ty + 0.5, 424242, { level: 1, variant: 0 }); return; }
    }
  }

  /** Every player of the testing version owns one tamed earth pony, free to roam near the home and rideable. */
  _giveStarterPony(id) {
    const p = this.players[id], spawn = Village.spawns[p.slot];
    const pony = this.animals.release('pony_earth', spawn.x - 2.2, spawn.y + 0.6, id, 7000 + p.slot * 13, { level: 1, variant: 0, rarity: 'rare' });   // rare: its ability can be tried at once (ride it, press H)
    pony.starter = true;                                                     // (it makes way if this player's own ponies are waiting in the world)
    pony.main = true;                                                        // ...and it is their main pony: it follows them about
    this._ponyBags(pony).bags[0] = CONFIG.sim.inventory.starterPonyBag;      // ...wearing the Starter Side Pack (20 slots): the rest of the test kit is in it
    this._ponyBags(pony);
    if (CONFIG.sim.testKit) TestKitPony.forEach(([item, count]) => pony.pack.add(item, count));
    this._remember(id, pony);
    return pony;
  }

  /** A new chunk may carry a boat (shoreline) and a herd of animals; both are created once and then live on as entities. */
  _onChunkGenerated(chunk) {
    if (chunk.boatSpot) {
      const id = 'b' + chunk.cx + '_' + chunk.cy;
      if (!this.boats[id]) this.boats[id] = createBoat(id, chunk.boatSpot);
    }
    const key = chunkKey(chunk.cx, chunk.cy);
    if (chunk.animals.length && !this.populatedChunks.has(key)) {
      this.populatedChunks.add(key);
      if (chunk.animalNode) this.animals.addNode('n' + key, chunk.animalNode, chunk.animals);                  // the animals move in at their home (a burrow, a den...)
      else for (const a of chunk.animals) this.animals.spawn(a.type, a.x, a.y, a.gene, { variant: a.variant, level: a.level });
    }
  }

  _createToolHandlers() {
    const deps = {
      map: this.map, trees: this.trees,
      getInventory: id => this.inventories[id],
      emit: event => this.pendingEvents.push(event),
      markInventoryChanged: id => { this.inventoryRev[id]++; },
      markBuiltChanged: layer => { if (layer === 'floors') this.floorsRev++; else this.builtRev++; },
      markStockChanged: () => { this.stockRev++; },
      getPlayer: id => this.players[id], rng: this.rng, animals: this.animals,
      award: (id, skill, xp) => this.progress.award(id, skill, xp), caught: id => { if (this._eventFish) this._eventFish(id); },
      pickUp: (id, found) => this._pickUp(id, found), digTreasure: (id, site) => this._digTreasure(id, site),
      mapSitesOf: id => this.treasureMaps[id],
      dropOnGround: (item, count, x, y, grid) => this._dropOnGround(item, count, x, y, grid),
      tick: () => this.tick, forage: this.forage,
      cutBush: (id, found) => this._cutBush(id, found), trimHedge: (id, found) => this._trimHedge(id, found), digHedge: (id, found) => this._digHedge(id, found),
      till: (id, cx, cy) => this._till(id, cx, cy), water: (id, cx, cy) => this._water(id, cx, cy),
      roundup: () => this.roundup, ponyRoom: id => ({ have: this._ponyCount(id), max: this._ponyCapOf(id) }),
      later: (seconds, fn) => this.later.push({ at: this.tick + Math.max(1, Math.round(seconds / TICK_DT)), fn }), groom: (id, a, item) => this._groom(id, a, item)
    };
    const hunt = new HuntHandler(deps), grass = new GrassCutHandler(Object.assign({}, deps, { cutGrass: (id, tiles) => this._cutGrass(id, tiles) }));
    this.toolDeps = deps;                                                     // (pony abilities strike animals the way weapons do)
    deps.onTamed = (ownerId, animal) => this._remember(ownerId, animal);
    deps.onLeashed = (ownerId, animal) => this._logLeash(ownerId, animal);
    return { brush: new GroomHandler(deps), leash: new LeashHandler(deps), net: new NetHandler(deps), axe: new TreeHarvestHandler(deps), hammer: new DemolishHandler(deps), knife: withGrass(hunt, grass), spear: hunt, sword: withGrass(new HuntHandler(deps, { sweep: true }), grass), sickle: grass, bow: new BowHandler(deps), rod: new FishingHandler(deps), shovel: withHedgeDig(new ShovelHandler(deps), new HedgeDigHandler(deps)), hedge: new HedgeCutterHandler(deps), shears: withGrass(new ShearHandler(deps), grass), hoe: new HoeHandler(deps), water: new WaterHandler(deps) };
  }

  /* ---- membership ---- */
  addPlayer() {
    const slot = this._freeSlot();
    if (slot >= CONFIG.sim.maxPlayers) return null;
    const id = 'p' + (slot + 1);
    this.players[id] = createPlayer(slot, Village.spawns[slot]);
    Object.assign(this.players[id], this.vitalSettings[id] || {});
    if (!this.hostId) this.hostId = id;
    this.map.ensureAround(this.players[id].x, this.players[id].y, SERVER_STREAM_RADIUS);
    this.inventories[id] = createStarterInventory();
    Wardrobe.autoEquip(this.players[id].gear, this.inventories[id]);            // the starter tools go into their tool slots
    this.progress.ensure(id); this.progressSent[id] = { value: -1 }; this.treasureMaps[id] = []; this.treasureRev[id] = 1; this.treasureSent[id] = 0;
    this.players[id].lv = this.progress.levels(id); this.players[id].maxHp = Skills.maxHp(this.players[id].lv); this.players[id].hp = this.players[id].maxHp;
    if (CONFIG.sim.testKit) this._giveStarterPony(id);
    this.inventoryRev[id] = 1; this.inventorySentRev[id] = 0; this.builtSentRev[id] = 0; this.floorsSentRev[id] = 0; this.stockSentRev[id] = 0;
    this._updateCompanions();
    this.inputQueues[id] = [];
    this.charIds[id] = SaveData.newCharacterId();
    this.players[id].home = this.interiors.claimHome('seat:' + id);      // (a keyed player gives this seat home back and takes their own: joinHuman)
    return id;
  }
  removePlayer(id) {
    this._dismount(id, this.players[id]);
    this._parkPets(id);                                                  // their ponies stay in the world, waiting for them (serverOwned.js)
    this.friendship.forget(id); this.quests.forget(id); this.adventures.forget(id); this.challenges.forget(id); this.roundup.forget(id); this.connect4.forget(id); this.memory.forget(id);                                          // the next person to sit here must not inherit these friendships
    this.trade.cancel(id, 'Trade cancelled: player left');
    this.interiors.leave_(id); this.interiors.releaseSeat(id); delete this.playerKeys[id]; delete this.petsClaimed[id]; delete this.charIds[id];
    const boat = this.boats[this.players[id] && this.players[id].boat];
    if (boat) boat.occupant = '';
    [this.players, this.inputQueues, this.inventories, this.coinsSent, this.inventoryRev, this.inventorySentRev, this.packSent, this.packCheck, this.builtSentRev, this.floorsSentRev, this.stockSentRev, this.carryNoticeAt, this.progressSent, this.treasureMaps, this.treasureRev, this.treasureSent, this.rideAcc]
      .forEach(t => delete t[id]);
    if (this.closets) delete this.closets[id]; if (this.closetSent) delete this.closetSent[id]; if (this._closetSeen) delete this._closetSeen[id];
    delete this.ringsSentRev[id]; delete this.settingsSentRev[id]; delete this.interiors.versionsSent[id];
    delete this.progress.data[id]; delete this.progress.rev[id]; delete this.everTamed[id]; delete this.everVariants[id]; delete this.posterCoins[id]; delete this.leashLog[id];   // (else the next person to sit here would inherit this one's skills and Pony Book)
  }
  /** Everyone playing: their ids, in seat order. */
  humanIds() { return Object.keys(this.inputQueues).sort(); }

  /** A person joins. Returns the new player id, or null if four people already sit here.
   *  `character` is a saved character (SaveData) to restore; without one they get a fresh starter pack. */
  /** `key` is the person's player key (their identity across sessions): their ponies left in the world come back to them. */
  joinHuman(character, name = '', appearance = null, key = '') {
    if (this._freeSlot() >= CONFIG.sim.maxPlayers) return null;
    const id = this.addPlayer();
    if (!id) return null;
    this.players[id].name = name;
    if (key) { this.interiors.releaseSeat(id); this.playerKeys[id] = key; this.players[id].home = this.interiors.claimHome(key, name); this.petsClaimed[id] = this._claimPets(id, key); }
    if (character) SaveData.importCharacter(this, id, character);
    const look = CharacterLook.sanitize(appearance);                    // what they chose on the character screen wins over what was saved
    if (look) { this.players[id].appearance = look; this.fitWardrobe(id); }
    this._syncHostHome();
    return id;
  }
  /** Everyone is told which home is the host's (p.hostHome, -1 = none): any player may visit it (interiorSystem.js). */
  _syncHostHome() { const h = this.players[this.hostId], site = h && h.home >= 0 ? h.home : -1; for (const id in this.players) this.players[id].hostHome = site; }
  /** A person leaves: their seat is free again. */
  leaveHuman(id) {
    this.removePlayer(id);
  }

  _freeSlot() {
    const used = Object.values(this.players).map(p => p.slot);
    let slot = 0; while (used.includes(slot)) slot++;
    return slot;
  }

  /* ---- messages from clients ---- */
  receiveInput(id, input) {
    const queue = this.inputQueues[id];
    if (!queue) return;
    queue.push(sanitizeInput(input));
    if (queue.length > CONFIG.sim.maxInputsPerTick * 4) queue.shift();
  }

  receiveCommand(id, cmd) {
    const inventory = this.inventories[id];
    if (!inventory || !cmd) return;
    switch (cmd.type) {
      case 'setting': if (id === this.hostId) this.applySetting(cmd.key, !!cmd.value); break;           // host-only testing aids
      case 'admin':
        if (id === this.hostId && cmd.values) { GameSettings.setLive(cmd.values, this.tick); this.adminRev++; }
        if (id === this.hostId && Number.isFinite(cmd.hour)) {                                  // jump to a time of day (testing): the same day, a new hour
          GameSettings.setClock(this.tick, Math.floor(GameSettings.totalHours(this.tick) / 24) * 24 + Math.min(23.99, Math.max(0, cmd.hour))); this.adminRev++;
        }
        break;   // the Admin page: speed, day split, time (sent to everyone)
      case 'debugTeleport': if (id === this.hostId && typeof cmd.to === 'string') this.dungeons.debugTeleport(id, this.players[id], cmd.to); break;      // the host's teleport (Dev settings)
      case 'debugGate': if (id === this.hostId && Number.isInteger(cmd.zone)) { this.worldProgress.setGate(cmd.zone, !!cmd.open); this._notice(id, `${(this.map.layers.zones.def(cmd.zone) || {}).name || 'Zone'}: gateway ${cmd.open ? 'open' : 'shut'}`); } break;       // the host's gateway switch (Dev settings)
      case 'clearPonies': if (id === this.hostId) this._devClearPonies(); break;                                                              // the host's "clear all ponies" button (Dev settings)
      case 'spawnLegend': if (id === this.hostId) this._devSpawnLegend(cmd.id); break;                                                          // the host's legendary ponies (Dev settings)
      case 'spawnPony': if (id === this.hostId) this._devSpawnPonies(cmd.kind, cmd.count, cmd.variety); break;                                // the host's pony spawner (Dev settings)
      case 'devLasso': if (id === this.hostId) this._devLasso(id, cmd.item); break;                                                           // the host's lasso picker (Dev settings)
      case 'weather': if (id === this.hostId && typeof cmd.id === 'string') { this.weather.force(cmd.id); } break;           // the host's weather control (Dev settings)
      case 'bookView': (this.bookViewers || (this.bookViewers = {}))[id] = !!cmd.on; if (this.bookCache) delete this.bookCache[id]; break;       // the Pony Book / poster window opened or closed: its data is sent only while open
      case 'ability': this._useAbility(id, cmd.id); break;
      case 'ride': if (CONFIG.sim.ride.allowed) this._rideNearest(id, cmd.animal); break;                                                              // the Ride button (its own button, interaction.js findRide)
      case 'leashPony': this._leashPony(id, cmd.animal); break;                                                           // the Leash button: your own pony onto a leash (stableSystem.js)
      case 'vendorPick': this._vendorPick(id, cmd); break;                                                    // the pony vendor's menu (ponyTrade.js)
      case 'openStall': this._openStall(id, cmd); break;                                                      // the stall button: open that stall's menu (stableSystem.js)
      case 'stableAccess': this._setStableAccess(id, cmd); if (this.players[id]) { const p = this.players[id], hit = this._deskNear(p, cmd.fx, cmd.fy); if (hit) this._useDesk(id, p, { fx: cmd.fx, fy: cmd.fy }); } break;      // the host's stable access list (stableSystem.js)
      case 'deskPick': this._deskPick(id, cmd); break;                                                        // a button in the stable desk's menu (careGames.js)
      case 'lineage': if (typeof cmd.animal === 'string') this._lineage(id, cmd.animal); break;                  // a pony's family tree and genes (stableSystem.js)
      case 'herdGenetics': this._herdGenetics(id); break;                                                      // the herd's diversity (stableSystem.js)
      case 'stallPick': if (typeof cmd.animal === 'string') this._stallPick(id, cmd); break;                  // a choice in the stable's menu
      case 'dismount': if (this.players[id].mount) this._dismount(id, this.players[id]); break;
      case 'ponyCmd': this._ponyCmd(id, cmd); break;
      case 'ponyCall': this._ponyCall(id, cmd); break;                                                     // a known pony (away) comes back to you (serverOwned.js)
      case 'wrapGift': this._wrapGift(id, cmd); break;
      case 'homeParty': if (this._homeParty) this._homeParty(id, cmd || {}); break;
      case 'homeBuild': if (this._homeBuild && typeof cmd.module === 'string') this._homeBuild(id, cmd); break;    // build a home upgrade (homeModules.js)
      case 'makeCard': if (this._makeCard) this._makeCard(id); break;
      case 'stand': if (this._standCmd) this._standCmd(id, cmd); break;                                                  // the Farm Stand's window (farmStand.js)
      case 'barn': if (this._barnCmd) this._barnCmd(id, cmd); break;                                        // the Barn, the Pasture and the Critter House (animalBarns.js)                                       // make a party card at home                       // throw (or end) a party at home (homeParty.js)                                                   // wrap a present at home (giftSystem.js)
      case 'townRoute': if (this._townRoute) this._townRoute(id, cmd); break;                             // trade routes, a town planning its own cottages (townTrade.js)
      case 'townCraft': if (this._townCraft) this._townCraft(id, cmd); break;                             // workshop queues (workshopSystem.js)
      case 'townShelf': if (this._townShelf) this._townShelf(id, cmd); break;
      case 'townOrder': if (this._townOrder) this._townOrder(id, cmd); break;                             // a town's standing orders and tasks (townOrders.js)                                                   // wrap a present at home (giftSystem.js)
      case 'ponyJob': this._ponyJob(id, cmd); break;                                                       // a job for one of your ponies (workSystem.js)
      case 'townBuild': this._townBuild(id, cmd); break;                                                   // a building project: lay a blueprint,
      case 'townDeliver': this._townDeliver(id, cmd); break;                                               // hand it what you carry,
      case 'townCancel': this._townCancel(id, cmd); break;
      case 'townMovePlan': this._townMovePlan(id, cmd); break;                                             // move or turn a blueprint nothing has been brought to yet                                                 // call it off
      case 'townBank': if (this._townBank) this._townBank(id, cmd); break;
      case 'townRanch': if (this._townRanch) this._townRanch(id, cmd); break;                               // the town buys livestock for its pasture (townRanch.js)                                 // a player's deposit to / withdrawal from a town's treasury (townBank.js)
      case 'townJoin': this._townJoin(id, cmd); break;                                                     // a pony moves into a town / a home (townSystem.js)                                                       // follow / stay, for one of your ponies (the Pony Book, a tap on the pony)
      case 'mainPony': this._makeMainPony(id, cmd); break;                                                       // riding one of your ponies: it becomes the one that follows you                // the dedicated way off a pony (Z)
      case 'c4Drop': this.connect4.drop(id, cmd.col); break;                                                 // Connect Four (connectFour.js): a coin into a column,
      case 'c4Leave': this.connect4.leave(id); break;                                                         // stand up,
      case 'c4Ai': this.connect4.playAi(id); break;                                                           // play the computer,
      case 'c4Again': this.connect4.again(id); break;
      case 'memFlip': this.memory.flip(id, cmd.i); break;                                                    // Memory (memoryGame.js): turn a card over,
      case 'memLeave': this.memory.leave(id); break;                                                         // stand up,
      case 'memAlone': this.memory.playAlone(id); break;                                                     // play alone,
      case 'memAgain': this.memory.again(id); break;                                                         // and another game                                                         // and another game
      case 'roundupJoin': this.roundup.answer(id, !!cmd.yes); break;                                        // yes / no to a Round-Up invitation (roundupSystem.js)
      case 'advStart': if (typeof cmd.npc === 'string') this.adventures.start(id, cmd.npc); break;          // "Let's go!" in a main character's window (adventureSystem.js)
      case 'advChoose': this.adventures.choose(id, cmd.k); break;                                            // an answer on the adventure card
      case 'advStop': this.adventures.stop(id); break;
      case 'chAnswer': this.challenges.answer(id, cmd.k, cmd.answer, !!cmd.bonus); break;                                 // an answer to a daily puzzle (challengeSystem.js)
      case 'questAccept': if (typeof cmd.quest === 'string') this.quests.accept(id, cmd.quest); break;       // at a villager's dialogue window (questSystem.js)
      case 'questDeliver': if (typeof cmd.quest === 'string') this.quests.deliver(id, cmd.quest); break;
      case 'puzzleSolve': if (typeof cmd.node === 'string') this.quests.solve(id, cmd.node, cmd.moves); break;   // the client played a puzzle: replay its moves
      case 'dropCoins': this._dropCoins(id, cmd.item, cmd.count, cmd.x, cmd.y); break;                                              // coins out of the purse onto the ground (serverOwned.js)
      case 'posterCoin': this._posterCoin(id, cmd.item); break;                                            // press a pony coin from the bag onto the Coin Poster (ponyPoster.js)
      case 'coinChange': this._coinChange(id, cmd.mode, cmd.item); break;                                      // break a coin into smaller ones / merge them all up (the coin bag)
      case 'field': this._fieldOp(id, cmd); break;
      case 'castleRestore': this._castleRestore(id); break;                                                  // a Pony Crystal mends a castle room (castleWork.js)
      case 'castleBuild': this._castleBuild(id, cmd); break;
      case 'planMove': this._planMove(id, cmd); break;                                                       // the Town Plan window moved a building (townPlan.js)                                                          // one job on one plot of a field, from the garden window (farming.js)
      case 'moveSlot': this._handleMoveSlot(id, inventory, cmd); break;
      case 'equip': this._handleEquip(id, inventory, cmd.from); break;
      case 'chestStoreAll': this._chestStoreAll(id, inventory); break;                                      // put everything away in the open chest (homeCrafts.js)
      case 'packMove': this._packMove(id, inventory, cmd); break;                                           // between your bag and your pony's pack (packSystem.js)
      case 'ponyBagOn': this._ponyBagOn(id, inventory, cmd.from); break;
      case 'ponyBagOff': this._ponyBagOff(id, inventory, cmd.index); break;
      case 'buy': if (Array.isArray(cmd.cart)) this._buy(id, cmd.cart, cmd.pay); else if (typeof cmd.item === 'string') this._buy(id, [[cmd.item, 1]], cmd.pay); break;
      case 'apple': if (typeof cmd.item === 'string') this._giveApple(id, cmd.item); break;                           // the Apple button (appleSystem.js)
      case 'sell': if (typeof cmd.item === 'string') this._sell(id, cmd.item, cmd.count); break;                        // at a shop counter (shopSystem.js)                          // at a shop counter (shopSystem.js)
      case 'unequip': this._handleUnequip(id, inventory, cmd.slot); break;
      case 'emote': this._handleEmote(id, cmd.id); break;
      case 'release': this._handleRelease(id, cmd); break;
      case 'talkTo': this._talkTo(id, cmd.npc, cmd.act === 'gift' ? 'gift' : 'talk'); break;                                                       // a click / tap on a villager (tapActions.js)
      case 'ponyBows': if (this._ponyBows) this._ponyBows(id, cmd); break;                                         // the bows it wears (careGames.js)
      case 'careGame': if (this._careGame) this._careGame(id, cmd); break;                                            // a care game with your pony finished (careGames.js)
      case 'undressPony': this._undressPony(id, cmd); break;
      case 'closetWear': this._closetWear(id, cmd); break;                                                          // the wardrobe at home (closetSystem.js)
      case 'closetOff': this._closetOff(id, cmd); break;
      case 'closetDress': this._closetDress(id, cmd); break;
      case 'closetWrap': this._closetWrap(id, cmd); break;
      case 'restyle': this._restyle(id, cmd); break;                                                        // (tapActions.js)
      case 'feedPony': this._feedPonyItem(id, cmd.animal, Number.isInteger(cmd.slot) ? cmd.slot : -1); break;     // food dragged from the bag onto a pony (tapActions.js)
      case 'animalAct': this._animalAct(id, cmd.animal, cmd.act === 'feed' ? 'feed' : 'pet'); break;       // ...and on an animal
      case 'tradeRequest': this.trade.request(id, cmd.target); break;
      case 'tradeAccept': this.trade.accept(id); break;
      case 'tradeCancel': this.trade.cancel(id); break;
      case 'tradeOffer': this.trade.offer(id, cmd.item, cmd.count); break;
      case 'tradeConfirm': this.trade.confirm(id, cmd.value); break;
      case 'craft': this._craftWithLasso(id, inventory, cmd); break;
      case 'place': this._handlePlace(id, inventory, cmd); break;
      case 'setVitals': this._handleSetVitals(id, cmd); break;
      case 'setDifficulty': if (id === this.hostId) this.downed.setMode(cmd.mode); break;                 // host only: easy / medium / hard
      case 'stockTake': this._handleStockTake(id, inventory, cmd); break;
      case 'upgrade': this._handleUpgrade(id, inventory, cmd); break;
      case 'drop': case 'destroy': {
        const from = cmd.pack ? this._packPonyOf(id) : null, chest = cmd.chest ? this._chestOf(id) : null;
        if ((cmd.pack && !from) || (cmd.chest && !chest)) break;
        const source = chest || (from ? from.pack : inventory);
        if (cmd.type === 'drop') this._handleDrop(id, source, cmd); else this._handleDestroy(id, source, cmd);
        break;
      }
    }
  }

  _handleCraft(id, inventory, cmd) {
    const p = this.players[id], map = this.mapOf(p), supply = Stockpiles.supplyFor(map, p);      // the crafting table pulls from (and stores into) the stockpiles linked to it
    const result = CraftingSystem.craft(inventory, cmd.recipe, BuildSystem.stationsNear(map, p), supply);
    if (!result.ok) { this._notice(id, result.reason); return; }
    this.inventoryRev[id]++;
    if (result.usedSupply) this.stockRev++;
    this.progress.award(id, 'crafting', RecipeDefs[cmd.recipe].station ? 14 : 8);
    result.outputs.forEach(o => this.pendingEvents.push({ type: 'gain', to: id, item: o.item, count: o.count }));
  }

  /** Build the item in a hotbar slot: a wall piece on a tile side, a floor on a tile, or a station that fills the tile. */
  _handlePlace(id, inventory, cmd) {
    const player = this.players[id];
    if (player.boat) return;                                       // no building from a boat
    if (gridOf(player)) { this._notice(id, 'You cannot build in here'); return; }       // (only the overworld is built on, for now)
    const slotIndex = Number.isInteger(cmd.slot) ? clamp(cmd.slot, 0, inventory.size - 1) : player.hand;       // (a building piece is taken in hand from the Bag)
    const itemId = inventory.itemIdAt(slotIndex), placeable = ItemDB.getPlaceable(itemId);
    if (!placeable || !Number.isInteger(cmd.tx) || !Number.isInteger(cmd.ty)) return;
    if (!CONFIG.sim.construction && StructureDefs[placeable.structure].layer !== 'station') { this._notice(id, 'Building walls, floors and fences is switched off'); return; }
    if (StructureDefs[placeable.structure].layer === 'wall' && !SIDES.includes(cmd.side)) return;
    const slot = slotFor(placeable.structure, cmd.side);

    const check = BuildSystem.canPlace(this.map, cmd.tx, cmd.ty, slot, Object.values(this.players), player, placeable.structure);
    if (!check.ok) { this._notice(id, check.reason); return; }

    const replaced = StructureDefs[placeable.structure].insert ? builtAt(this.map, cmd.tx, cmd.ty, slot) : null;   // a window / door takes the wall's place
    if (replaced && !inventory.canAdd(StructureDefs[replaced].refundItemId, 1) && inventory.count(itemId) !== 1) { this._notice(id, 'Inventory full'); return; }
    inventory.remove(itemId, 1);
    if (replaced) inventory.add(StructureDefs[replaced].refundItemId, 1);                                       // ...and the wall item comes back
    BuildSystem.place(this.map, cmd.tx, cmd.ty, placeable.structure, slot);
    if (StructureDefs[placeable.structure].stockpile) { Stockpiles.ensure(this.map, cmd.tx, cmd.ty); this.stockRev++; }
    this.inventoryRev[id]++;
    if (slot === 'f') this.floorsRev++; else this.builtRev++;
    this.progress.award(id, 'building', 12);
    this.pendingEvents.push({ type: 'built', tx: cmd.tx, ty: cmd.ty, side: slot, by: id });
    if (slot === 'c') this._townOnBuilt(placeable.structure, cmd.tx, cmd.ty, id);                // a banner founds a town; a home adds beds (townSystem.js)
  }

  /** Host only: set how hunger / thirst behave for a player slot (p1..p4). */
  _handleSetVitals(id, cmd) {
    const modes = CONFIG.sim.vitalModes, target = cmd.target;
    if (id !== this.hostId || !/^p[1-9]$/.test(target || '')) return;
    const settings = this.vitalSettings[target] || (this.vitalSettings[target] = { hungerMode: 'normal', thirstMode: 'normal' });
    if (modes[cmd.hunger]) settings.hungerMode = cmd.hunger;
    if (modes[cmd.thirst]) settings.thirstMode = cmd.thirst;
    if (this.players[target]) Object.assign(this.players[target], settings);
  }

  /* ---- the town: stockpiles and building upgrades ---- */
  /** Deliver everything of the stockpile's resource you carry. */
  _deposit(id, pile) {
    const inventory = this.inventories[id], resource = Stockpiles.resourceAt(this.map, pile.key);
    if (!resource) return;
    const result = Stockpiles.deposit(this.map, pile.key, inventory), name = ResourceTypes[resource].name.toLowerCase();
    if (!result.count) { this._notice(id, result.full ? (resource === 'bat' ? 'The trough is full: the fruit bats will eat well tonight' : 'This stockpile is full: upgrade it in the Town window (T)') : `You carry no ${name} to deliver`); return; }
    this.inventoryRev[id]++; this.stockRev++;
    this.progress.award(id, 'building', Math.min(20, 2 + Math.ceil(result.count / 10)));
    this.pendingEvents.push({ type: 'deposit', to: id, x: pile.tx + 0.5, y: pile.ty + 0.5, moved: result.moved, full: result.full });
  }

  /** Take an item out of a stockpile you are standing at. */
  _handleStockTake(id, inventory, cmd) {
    if (!Number.isInteger(cmd.tx) || !Number.isInteger(cmd.ty) || typeof cmd.item !== 'string' || !ItemDefs[cmd.item]) return;
    const key = tileKey(cmd.tx, cmd.ty), p = this.players[id];
    if (gridOf(p) || !this.map.stockpiles[key]) return;
    if (Math.hypot(cmd.tx + 0.5 - p.x, cmd.ty + 0.5 - p.y) > STATION_RANGE + 0.5) { this._notice(id, 'Walk up to the stockpile to take things out'); return; }
    inventory.limitHit = null;
    const taken = Stockpiles.withdraw(this.map, key, inventory, cmd.item, clamp(cmd.count | 0, 1, 999));
    if (!taken) { this._notice(id, inventory.limitHit ? this._carryText(id, inventory.limitHit) : 'No room in your pack'); inventory.limitHit = null; return; }
    this.inventoryRev[id]++; this.stockRev++;
    this.pendingEvents.push({ type: 'gain', to: id, item: cmd.item, count: taken });
  }

  /** Level up a building, paying from the stockpiles round it (then your pack). */
  _handleUpgrade(id, inventory, cmd) {
    if (!Number.isInteger(cmd.tx) || !Number.isInteger(cmd.ty)) return;
    const result = Buildings.upgrade(this.map, tileKey(cmd.tx, cmd.ty), inventory);
    if (!result.ok) { this._notice(id, result.reason); return; }
    this.inventoryRev[id]++; this.stockRev++;
    this.progress.award(id, 'building', 40 * result.level);
    this.pendingEvents.push({ type: 'upgraded', tx: cmd.tx, ty: cmd.ty, name: result.name, level: result.level, by: id });
  }

  _carryText(id, resource) {
    const name = ResourceTypes[resource] ? ResourceTypes[resource].name.toLowerCase() : resource, n = this.players[id].carryStacks;
    return `You can carry only ${n} stack${n === 1 ? '' : 's'} of ${name}: deliver it to a ${name} stockpile (Constitution and ponies with you let you carry more)`;
  }

  /** A player was turned away for carrying too much: say why (now and then, not every tick). */
  _carryNotices() {
    for (const id in this.inputQueues) {
      const inventory = this.inventories[id];
      if (!inventory || !inventory.limitHit) continue;
      const resource = inventory.limitHit; inventory.limitHit = null;
      if (this.tick - (this.carryNoticeAt[id] || -1e9) < secondsToTicks(CONFIG.sim.carry.noticeSeconds)) continue;
      this.carryNoticeAt[id] = this.tick;
      this._notice(id, this._carryText(id, resource));
    }
  }

  /* ---- ponies with you: buffs, carrying, abilities ---- */
  /** Who has which ponies with them (ridden or on a leash), what their buffs add up to (their own ponies' buffs, plus the
   *  affectsOthers buffs of anyone's pony within range), how much they may carry, and which abilities the pony they ride has. */
  _updateCompanions() {
    const withOwner = this.animals.all().filter(a => a.look && a.owner && this.players[a.owner] && (a.rider === a.owner || a.leashed));
    for (const id in this.players) {
      const p = this.players[id], buffs = noBuffs();
      let companions = 0, abilities = [];
      for (const a of withOwner) {
        const traits = PonyRarity.of(a.look, a.type), mine = a.owner === id;
        if (mine) companions++;
        for (const b of traits.buffs) if (mine || (b.affectsOthers && sameGrid(a, p) && Math.hypot(a.x - p.x, a.y - p.y) <= b.range)) buffs[b.type] += b.value;
        if (mine && a.rider === id) abilities = traits.abilities.filter(ab => !ab.passive).map(ab => ab.id).concat(PonySkills.unlocked(a.look, a.type, a.level)).slice(0, 4);     // its rarity abilities, then the skills its level has unlocked (ponySkills.js)
      }
      p.buffs = buffs; p.companions = companions; p.abilities = abilities;
      p.carryStacks = Carry.stacksFor(p);
      if (this.inventories[id]) this.inventories[id].carryStacks = p.carryStacks;
      const maxHp = Skills.maxHp(p.lv) + buffs.health;
      if (maxHp !== p.maxHp) { if (maxHp > p.maxHp && p.hp > 0) p.hp += maxHp - p.maxHp; p.maxHp = maxHp; p.hp = Math.min(p.hp, p.maxHp); }
    }
  }

  /** H / K (or the ability button) while riding: fire the pony's first / second rarity ability. (Flight is separate: B, _useAbility.) */
  _useRarityAbility(id, p, index) {
    if (!p.mount) return;
    const ability = abilityDef(p.abilities[index]);
    if (!ability) { this._notice(id, index ? 'Your pony has no power in that slot' : 'Your pony has no powers yet (rare ponies have one; a pony learns skills as it levels up: Pony Book)'); return; }
    if (p.abilityCd[index] > 0) return;
    p.abilityCd = p.abilityCd.slice(); p.abilityCd[index] = ability.cooldown;
    const mount = this.animals.animals[p.mount], hybrid = /^hybrid_/.test(ability.id) && mount && mount.look ? PonyQuality.of(mount).powerScale : 1;      // (a hybrid's power follows how well bred it is: ponyQuality.js)
    const scale = (SkillAbilityDefs[ability.id] ? PonySkills.scale(p.mountLevel) : 1) * hybrid;                         // (a skill grows with its pony's level)
    const hits = [];                                                                                                   // who each effect reached, so the clients can show it (client/render/powerFx.js)
    for (const effect of ability.effectDefs) this._applyEffect(id, p, effect, scale, hits);
    this.pendingEvents.push({ type: 'ability', ability: ability.id, x: p.x, y: p.y, facing: p.facing, by: id, hits: hits.slice(0, 14) });
  }

  _applyEffect(id, p, effect, scale = 1, hits = []) {
    if (effect.kind === 'heal') {                                                                          // heal you (and, for 'allies', every player on your grid within the radius)
      for (const q of Object.values(this.players)) {
        if (q.down > 0 || q.hp <= 0 || !sameGrid(q, p) || !(q === p || (effect.target === 'allies' && effect.covers(p, p.facing, q.x, q.y)))) continue;
        const before = q.hp; q.hp = Math.min(q.maxHp, q.hp + Math.round(effect.value * scale));
        if (q.hp > before) this.pendingEvents.push({ type: 'healed', to: q.id, amount: Math.round(q.hp - before), x: q.x, y: q.y });
        hits.push({ x: +q.x.toFixed(1), y: +q.y.toFixed(1), kind: 'heal', fx: effect.id });
      }
      return;
    }
    if (effect.kind === 'gift') {                                                                          // put something in your bag (what does not fit falls at your feet)
      const count = Math.max(1, Math.round(effect.value * scale)), left = this.inventories[id].add(effect.item, count);
      if (left) this._dropOnGround(effect.item, left, p.x, p.y, gridOf(p));
      this.inventoryRev[id]++; this.pendingEvents.push({ type: 'gain', to: id, item: effect.item, count: count - left });
      return;
    }
    if (effect.shape === 'self') { if (effect.kind === 'speed') { p.dashT = effect.duration; p.dashBoost = effect.value; } return; }
    for (const aid of Object.keys(this.animals.animals)) {
      const a = this.animals.animals[aid], def = a && AnimalDefs[a.type];
      if (!a || a.owner || a.captor || a.rider || def.protected || !sameGrid(a, p)) continue;            // never pets, never ponies; only on your grid
      if ((effect.target === 'hostile' && !def.hostile) || !effect.covers(p, p.facing, a.x, a.y)) continue;
      hits.push({ id: aid, x: +a.x.toFixed(1), y: +a.y.toFixed(1), kind: effect.kind, fx: effect.id });
      if (effect.kind === 'damage') strikeAnimal(this.toolDeps, id, aid, effect.value * scale);
      else if (effect.kind === 'slow') { a.slowT = effect.duration; a.slowF = Math.max(0.1, 1 - Math.min(90, effect.value * scale) / 100); }
      else if (effect.kind === 'scare') this.animals.startle(aid, p);
    }
  }

  /** Open / close the door the player is standing at. */
  _toggleDoor(found) {
    const next = StructureDefs[found.type].toggles;
    setBuiltSide(this.map, found.tx, found.ty, found.slot, next);
    this.builtRev++;
    this.pendingEvents.push({ type: 'door', tx: found.tx, ty: found.ty, side: found.slot, open: next === 'wood_door_open' });
  }

  /** Levels changed: publish them on the player, and grow maximum health with Constitution. */
  _applyLevels(id, lv) {
    const p = this.players[id];
    if (!p) return;
    const before = p.maxHp;
    p.lv = lv; p.maxHp = Skills.maxHp(lv) + ((p.buffs && p.buffs.health) || 0);
    if (p.maxHp > before) p.hp += p.maxHp - before;
  }

  /* ---- equipment ---- */
  _handleMoveSlot(id, inventory, cmd) {
    if (inventory.move(cmd.from, cmd.to)) this.inventoryRev[id]++;
  }

  /** Put on the crown, outfit or cape in inventory slot `from`; whatever was in that slot goes back where the item came from. */
  _handleEquip(id, inventory, from) {
    const p = this.players[id], gear = p.gear;
    if (!Number.isInteger(from) || from < 0 || from >= inventory.size) return;
    const item = inventory.itemIdAt(from), slot = item && Wardrobe.slotFor(item);          // (a lasso goes into the lasso slot, an axe into the axe slot...)
    if (Bags.isPonyBag(item)) { this._ponyBagOn(id, inventory, from); return; }             // a pony bag: onto the pony you can reach
    if (slot === 'bag') { this._equipBag(id, inventory, from); return; }                     // a bigger bag: everything moves into it (packSystem.js)
    if (!slot) { if (item) this._notice(id, 'You cannot wear that'); return; }
    if (!Wardrobe.fits(item, p.appearance)) { this._notice(id, `That is ${Wardrobe.forWhom(item)}`); return; }
    const previous = gear[slot];
    inventory.slots[from].count -= 1;
    if (inventory.slots[from].count <= 0) inventory.slots[from] = previous ? { id: previous, count: 1 } : null;
    else if (previous) inventory.add(previous, 1);
    gear[slot] = item;
    this.inventoryRev[id]++;
    this.pendingEvents.push({ type: 'equip', to: id, item });
  }

  _handleUnequip(id, inventory, slot) {
    const gear = this.players[id].gear, item = gear[slot];
    if (slot === 'bag') { if (item) this._notice(id, 'You always carry a bag: wear a bigger one to swap it'); return; }
    if (!item || !(WardrobeSlots.includes(slot) || Wardrobe.isToolSlot(slot))) return;
    if (WardrobeSlots.includes(slot)) { this._closetOff(id, { slot }); return; }                // (clothes go to the wardrobe at home: closetSystem.js)
    if (inventory.add(item, 1) > 0) { this._notice(id, 'Inventory full'); return; }
    gear[slot] = '';
    this.inventoryRev[id]++;
  }

  /** After a person's look changes (their character screen choice): anything they now cannot wear goes back in the bag. */
  fitWardrobe(id) {
    const p = this.players[id], inventory = this.inventories[id];
    if (!p || !inventory) return;
    for (const slot of WardrobeSlots) { const item = p.gear[slot]; if (item && !Wardrobe.fits(item, p.appearance)) this._closetOff(id, { slot }); }        // (into the wardrobe at home: closetSystem.js)
  }

  _heldFor(id, p, inventory, input) {
    p.sel = input.slot;
    p.hand = Number.isInteger(input.hand) && input.hand >= 0 && inventory.itemIdAt(input.hand) ? input.hand : -1;      // an item taken in hand from the Bag (seeds, food, building pieces, the shovel...)
    if (p.lassoSwing && p.gear.lasso) return p.gear.lasso;             // throwing the lasso from its own slot (L)
    return Wardrobe.heldFor(p.gear, p.sel, p.hand, inventory);
  }

  /* ---- health ---- */
  _damagePlayer(id, amount) {
    const p = this.players[id];
    if (!p || p.hp <= 0 || p.graceT > 0) return;                                  // (down, or just back on your feet: nothing hurts you)
    const taken = Math.max(1, Math.round(amount * (1 - Wardrobe.damageReduction(p.gear))));
    p.hp = Math.max(0, p.hp - taken); p.hurtT = 0.4;
    this.pendingEvents.push({ type: 'hurt', to: id, amount: taken, hp: p.hp });
    if (p.hp <= 0 && !this.downed.goDown(id)) this._knockOut(id);                 // in a dungeon you drop to your knees (downed.js); anywhere else you wake in the village
  }

  /** Knocked out: back to the village with half health. Nothing is lost. */
  _knockOut(id) {
    const p = this.players[id], boat = this.boats[p.boat];
    if (boat) { boat.occupant = ''; p.boat = ''; }
    this._dismount(id, p);
    p.flying = false; p.flyT = 0; p.flyCd = 0;
    const spawn = Village.spawns[p.slot];
    p.grid = ''; p.x = spawn.x; p.y = spawn.y; p.vx = p.vy = 0;                // (back in the overworld, wherever it happened)
    p.hp = p.maxHp * CONFIG.sim.health.respawnFraction;
    p.hunger = Math.max(p.hunger, 40); p.thirst = Math.max(p.thirst, 40);
    this.map.ensureAround(p.x, p.y, SERVER_STREAM_RADIUS);
    this.pendingEvents.push({ type: 'died', to: id });
  }

  /* ---- chest, emotes ---- */
  _openChest(id, p) {
    const inventory = this.inventories[id];
    if (p.looted) { this._notice(id, 'You already emptied this chest'); return; }
    const trial = inventory.clone();
    if (!StarterLoot.every(l => trial.add(l.item, l.count) === 0)) { this._notice(id, 'Make room in your pack first'); return; }
    for (const l of StarterLoot) { inventory.add(l.item, l.count); this.pendingEvents.push({ type: 'gain', to: id, item: l.item, count: l.count }); }
    p.looted = true; this.inventoryRev[id]++;
    this.pendingEvents.push({ type: 'loot', to: id });
  }

  _handleEmote(id, emote) {
    if (!isEmote(emote)) return;
    const p = this.players[id]; p.emote = emote; p.emoteT = CONFIG.sim.emoteSeconds;
  }

  /** Per-tick upkeep for everyone: timers, slow health regeneration, torches burning down. */
  _tickPlayer(id, p) {
    const S = CONFIG.sim;
    p.hurtT = Math.max(0, p.hurtT - TICK_DT); p.emoteT = Math.max(0, p.emoteT - TICK_DT);
    if (p.abilityCd.some(t => t > 0)) p.abilityCd = p.abilityCd.map(t => Math.max(0, t - TICK_DT));
    this.dungeons.tickHints(id, p);
    this.downed.tick(id, p);
    if (p.regenT > 0) { p.regenT = Math.max(0, p.regenT - TICK_DT); if (p.hp > 0 && p.hp < p.maxHp) p.hp = Math.min(p.maxHp, p.hp + p.regenRate * TICK_DT); if (p.regenT === 0) p.regenRate = 0; }     // an apple's regeneration
    if (p.emoteT === 0) p.emote = '';
    if (p.hp > 0 && p.hp < p.maxHp && p.hunger > 0 && p.thirst > 0) p.hp = Math.min(p.maxHp, p.hp + S.health.regenPerSecond * TICK_DT);
    if (p.held === 'torch' && LightSources.isDark(this.tick)) {
      p.torchT += TICK_DT;
      if (p.torchT >= S.light.torchSeconds) {
        p.torchT = 0; this.inventories[id].remove('torch', 1); this.inventoryRev[id]++;
        this._notice(id, 'Your torch burned out');
      }
    }
  }

  _notice(id, text) { this.pendingEvents.push({ type: 'notice', to: id, text }); }

  /* ---- simulation ---- */
  step() {
    this.tick++;
    this._farmDays();                                                                 // a new day: crops grow (farming.js)
    this._workTick();                                                                 // ponies working where nobody can see them (workSystem.js)
    this._townTick();
    if (this._lifeTick) this._lifeTick();                                              // ages and daily schedules of town ponies (townLife.js)
    if (this._needsTick) this._needsTick();
    if (this._bankTick) this._bankTick();
    if (this._farmTick) this._farmTick();
    if (this._ranchTick) this._ranchTick();                                            // pastures: produce, young, surplus (townRanch.js)                                              // the fields' plan and seeds (townFarm.js)                                              // the bank: evening deposits, morning interest (townBank.js)                                            // bellies, the three meals, pantries (townNeeds.js)
    this._raidTick();
    if (this._shiftTick) this._shiftTick();                                            // the weekly shapeshifter attack (shapeshifterSystem.js)
    this._ponyChatterTick();
    if (this._orderTick) this._orderTick();
    if (this._tradeTick) this._tradeTick();
    if (this._flavourTick) this._flavourTick();
    if (this._wagonTick) this._wagonTick();                                            // the Travelling Merchant's weekly wagon (merchantSystem.js)                                        // cutie marks earned at work, friendship pairs (ponyFlavour.js)                                            // trade routes, towns planning their own cottages (townTrade.js)                                            // town orders, meals, the morning report (townOrders.js)
    if (this._harvestTick) this._harvestTick();                                        // the Apple Silo, the stand and the Harvest Festival (appleHarvest.js)
    if (this._arrivalTick) this._arrivalTick();                                        // new ponies come to healthy towns (arrivalSystem.js)
    if (this._partyTick) this._partyTick();
    if (this._eventTick) this._eventTick();                                           // (town events: bunnies caught, races finished: townEvents.js)
    if (this._pathsTick) this._pathsTick();                                            // paths from the towns' doors to their roads (townPaths.js)                                            // pony birthday parties (partySystem.js)                                                          // ponies talk: speech bubbles (ponyChatter.js)                                                                 // random town events: bat raids (raidSystem.js)                                                                 // the towns' summary for the Town window (townSystem.js)
    this.weather.update();                                                            // rain, wind, lightning (weather.js)
    if (this.later.length) { const due = this.later.filter(l => l.at <= this.tick); if (due.length) { this.later = this.later.filter(l => l.at > this.tick); due.forEach(l => l.fn()); } }
    this.bots.update();                                                               // (the test bot writes its input first)
    for (const id in this.inputQueues) {
      const queue = this.inputQueues[id];
      // Each input is applied exactly once with a fixed dt, so client prediction matches bit-for-bit.
      this.eventGrid = gridOf(this.players[id]);                                       // (what they do is shown on their grid)
      for (let n = 0; n < CONFIG.sim.maxInputsPerTick && queue.length; n++) this._applyInput(id, queue.shift());
    }
    this.eventGrid = '';
    for (const id in this.boats) {                                                   // drifting boats glide to a stop, then sleep
      const boat = this.boats[id];
      if (!boat.occupant && (boat.vx !== 0 || boat.vy !== 0)) stepBoat(boat, NO_INPUT, TICK_DT, this.map);
    }
    this._closetSweep();
    if (this._puffFetchTick) this._puffFetchTick();                                  // Puff flies off to find what your pony needs (puffFetch.js)                                                              // clothes that landed in a bag go to the wardrobe at home (closetSystem.js)
    for (const id in this.players) this.vitals.drain(this.players[id], TICK_DT);      // hunger / thirst drain for everyone
    this.lightCache = null;                                                           // (only the night creatures ask for the lights: most ticks none does, and the walk over every building and pony is skipped)
    if (this.tick % 10 === 0) this._updateCompanions();
    this._carryNotices();
    for (const id in this.players) this._tickPlayer(id, this.players[id]);
    this.trade.update();
    this.dungeons.update();                                                           // the Slime Warren's waves (dungeonSystem.js)
    this.connect4.update(this.tick);
    this.memory.update(this.tick);                                                    // ...and from a Memory table (memoryGame.js)                                                  // people who walk away from a Connect Four table stand up (connectFour.js)
    this._syncHostHome();
    this.roundup.update();                                                            // the Round-Up arenas: sheep, ropes, rivals, the clock (roundupSystem.js)
    this.trees.update(this.tick);
    this.forage.update(this.tick);
    this.sleep.update(this.tick);
    this.animals.update(this.tick, this._humans()); this.wildPonies.update(this.tick); this.nightEvents.update(this.tick); this.skyEvents.update(this.tick); this._breedTick(TICK_DT); if (this._barnTick) this._barnTick(); this._gateTick(); this._careTick(TICK_DT);
    this.npcs.update(this.tick, this._humans()); this.friendship.update(this.tick); this.wants.update(this.tick); this.quests.update(this.tick); this.challenges.update(this.tick); this.adventures.update(this.tick); this._spikeTick(); this._visitTick();
    if (this.tick % 4 === 0) this._gatherCoins();                                     // coins on the ground jump into purses nearby
    if (this.tick % 15 === 0) { this._keepMainPoniesClose(); this._ponyAwayTick(15 * TICK_DT); }      // (the villagers live in the overworld)
    this._streamWorld();
  }

  /** Keep the chunks around every player generated; forget the least recently seen chunks once there are too many (walls / tree states are kept on the World). */
  _humans() { return Object.keys(this.inputQueues).map(id => this.players[id]); }

  _streamWorld() {
    const humans = this._humans();
    const last = this._streamAt || (this._streamAt = new Map());
    for (const p of humans) {                                                          // the chunk you stand in and its neighbours at once (walls, water); the
      const map = this.mapOf(p), was = last.get(p.id) || p;                           // rest of the ring a couple of chunks a tick, nearest first, so
      map.ensureAround(p.x, p.y, 1); const made = map.ensureAround(p.x, p.y, SERVER_STREAM_RADIUS, SERVER_CHUNKS_PER_TICK);   // crossing a chunk edge never stalls a tick
      const dx = p.x - was.x, dy = p.y - was.y, k = Math.min(30, 24 / (Math.hypot(dx, dy) || 1e9));   // and whatever budget is left goes a second ahead
      if (made < SERVER_CHUNKS_PER_TICK && (dx || dy) && k > 1) map.ensureAround(p.x + dx * k, p.y + dy * k, 1, SERVER_CHUNKS_PER_TICK - made);   // of where you are going (at most 1.5 chunks), so a fast ride never waits on the 3 x 3
      last.set(p.id, { x: p.x, y: p.y });
    }
    if (this.tick % 150 !== 0) return;
    const everyone = Object.values(this.players);
    for (const id of this.grids.ids()) {                                               // each grid keeps what its own people are near; an empty instance is forgotten
      const here = everyone.filter(p => gridOf(p) === id);
      if (id && !here.length) this.grids.drop(id); else this.grids.get(id).trim(here, SERVER_KEEP_RADIUS, SERVER_MAX_CHUNKS);
    }
  }

  _applyInput(id, input) {
    const p = this.players[id], inventory = this.inventories[id];
    if (p.flyCd > 0) p.flyCd = Math.max(0, +(p.flyCd - TICK_DT).toFixed(4));                  // the wings rest between flights
    if (p.down > 0) { stepPlayer(p, input, TICK_DT, this.mapOf(p)); this.downed.input(id, p, inventory, input); return; }   // (on your knees: you can only eat a snack; stepPlayer keeps the input acknowledged)
    if (p.asleep) { stepPlayer(p, input, TICK_DT, this.mapOf(p)); if (input.interact) this.sleep.useBed(id, p); return; }   // (asleep: nothing but getting up; stepPlayer keeps the input acknowledged)
    if (p.boat) this._row(id, p, inventory, input);
    else if (p.mount) this._ride(id, p, inventory, input);
    else {
      if (p.flying) { p.flyT = Math.max(0, +(p.flyT - TICK_DT).toFixed(4)); if (p.flyT <= 0 || gridOf(p)) this._land(id, p, false); }   // a pegasus on its own wings
      stepPlayer(p, input, TICK_DT, this.mapOf(p));
      this.tools.update(id, p, inventory, this._lassoInput(id, p, input), TICK_DT); this._lassoDone(p);
      this.vitals.consumeHeld(id, p, inventory, input, TICK_DT);
      this._useCarriedAnimal(id, p, inventory, input, TICK_DT);
      this._useItem(id, p, inventory, input);
    }
    if (input.interact) { p.pick = input.pick || ''; this._interact(id, p); }
    if (input.power) this._useRarityAbility(id, p, input.power - 1);
  }

  _row(id, p, inventory, input) {
    const boat = this.boats[p.boat];
    if (!boat) { p.boat = ''; return; }
    stepRider(p, boat, input, TICK_DT, this.map);
    p.held = this._heldFor(id, p, inventory, input);
    p.swingT = 0; p.swingHit = false;
  }

  /** The interact key: get off whatever we are on (boat or pony), otherwise do the NEAREST of pick up / ride / board / drink / fill. */
  _interact(id, p) {
    if (p.flying) return;                                                                          // nothing to pick, open or enter from the air: land first
    if (this.downed.lift(id, p)) return;                                                           // a teammate on their knees beside you: pick them up
    if (this.roundup.mash(id, p)) return;                                                          // in a Round-Up tug of war every press is a pull (roundupSystem.js)
    const map = this.mapOf(p), outside = !gridOf(p);
    if (!p.boat) { const cave = findCaveInteraction(map, p); if (cave) { InteractionHandlers[cave.kind](this, id, p, cave); return; } }   // a cave mouth wins, even from a pony's back
    if (p.boat) {
      const boat = this.boats[p.boat], spot = BoatSystem.findLanding(this.map, boat);
      if (spot) BoatSystem.leave(p, boat, spot); else this._notice(id, 'No shore nearby');
      return;
    }
    const action = Interactions.choose(Interactions.list(map, outside ? this.boats : {}, p, p.held, this.animals.animals, id, this.npcs.visible(), this.drops), p.pick);   // (the one the player selected, else the nearest; boats are in the overworld; a villager is on their own grid: a shopkeeper in the shop's room)
    if (!action) return;
    if (action.kind === 'dismount') this._dismount(id, p);
    else if (action.kind === 'pick') this._pickUp(id, action.forage);
    else if (action.kind === 'loot') this._openChest(id, p);
    else if (action.kind === 'door') this._toggleDoor(action.door);
    else if (action.kind === 'board') BoatSystem.board(id, p, action.boat);
    else if (action.kind === 'ride' && CONFIG.sim.ride.allowed) this._mount(id, p, action.animal);
    else if (action.kind === 'feed') this._feedPony(id, action.animal);
    else if (action.kind === 'pickup') this._carryAnimal(id, action.animal);
    else if (action.kind === 'fill') this.vitals.fillJug(id, this.inventories[id]);
    else if (action.kind === 'stockpile') this._deposit(id, action.pile);
    else if (action.kind === 'pickDrop') this._pickUpDrop(id, action.drop);
    else if (InteractionHandlers[action.kind]) InteractionHandlers[action.kind](this, id, p, action);          // caves, and anything added later
    else this.vitals.drinkFromSource(id, p, action.water);
  }

  /** The separate Let go / Untie button. Letting go of a CAUGHT wild pony loses it, so the server insists on an explicit confirmation
   *  (the client asks first); untying a pet you already own is safe (it stays yours). `cmd.animal` lets the Pony Book name the animal. */
  _handleRelease(id, cmd) {
    const p = this.players[id];
    if (!p) return;
    let target = null;
    if (typeof cmd.animal === 'string') {
      const a = this.animals.animals[cmd.animal];
      if (a && (a.captor === id || (a.owner === id && a.leashed))) target = { animal: a, losesCatch: a.captor === id };
    } else target = findRelease(p, this.animals.animals, id);
    if (!target) return;
    if (target.losesCatch && cmd.confirm !== true) { this._notice(id, 'Not let go: confirm first'); return; }
    this._untie(id, target.animal);
  }

  /** Take the lasso off a pet: it stays where it is (near its new home). A caught wild pony bolts instead. */
  _untie(id, animal) {
    const wasCaught = animal.captor === id;
    if (wasCaught) this.animals.releaseWild(animal.id); else this.animals.unleash(animal.id);
    this._returnLasso(id, animal);                                        // (only an animal caught in an older save still holds a lasso)
    this.pendingEvents.push({ type: wasCaught ? 'letGo' : 'untied', to: id, x: animal.x, y: animal.y });
  }

  /** Feed a pony you have caught, ANYWHERE: it takes the fruit its kind and level ask for (or a more exotic one). Each fruit buys a few seconds on the
   *  calm bar; when the bar is full it settles in as your pet (animals.onSettled -> _settled). */
  _feedPony(id, animal) {
    const p = this.players[id], inventory = this.inventories[id], def = AnimalDefs[animal.type], want = AnimalLevels.tameFruit(def, animal.level);
    if (!ItemDB.isApple(p.held) || !inventory.has(p.held, 1)) { this._notice(id, `Hold a ${ItemDefs[want.item].name} to feed it`); return; }
    if (AnimalLevels.fruitRank(p.held) < AnimalLevels.fruitRank(want.item)) { this._notice(id, `A ${def.name} wants a ${ItemDefs[want.item].name} or better, not a ${ItemDefs[p.held].name}`); return; }
    if ((animal.trust || 0) >= (animal.applesNeed || want.count)) { this._notice(id, 'It has had all it needs: wait for the bar to fill'); return; }
    inventory.remove(p.held, 1); this.inventoryRev[id]++;
    const result = this.animals.feed(animal.id, id, Buildings.appleDiscountAt(this.mapOf(animal), animal.x, animal.y));
    this.progress.award(id, 'horsemanship', 12);
    this.pendingEvents.push({ type: 'fed', to: id, x: animal.x, y: animal.y, have: result.have, need: result.need, id: animal.id });
  }

  /** BEFRIENDING A WILD PONY: wild ponies do not run from you (behaviors/timid.js). Pet one, say hi, give it a snack or a gift: each fills its
   *  hearts (friendshipSystem.js). Once its first three hearts are full it comes with you, as yours, just like a pony gentled on the lasso. */
  _wildBefriended(pid, a) {
    const def = a && AnimalDefs[a.type];
    if (!def || !def.pony || a.owner || a.captor || a.town || a.stall || !a.bond) return false;
    const b = a.bond(pid);
    if (!(b.level >= 2 || b.into >= Friendship.levelCost(b.level))) return false;
    a.captor = pid; this.animals._settle(a);                                                              // (-> _settled: yours, it follows you)
    this._notice(pid, `\u{1F496} ${Stable.nameOf(a)} loves you and wants to come with you!`);
    return true;
  }

  /** The taming bar filled up: the pony is yours. */
  _settled(id, animal) {
    this._remember(id, animal);
    this._returnLasso(id, animal);                                                                        // (older saves only)
    animal.xp = PonyXp.xpFor(animal.level);                                                               // from now on it grows with you
    this.progress.award(id, 'horsemanship', 80);
    this.pendingEvents.push({ type: 'tamed', to: id, x: animal.x, y: animal.y, animal: animal.type, id: animal.id, grid: gridOf(animal) });
    this._ponySay(animal, 'settled', true);
  }

  /** A small animal (a rabbit) is simply picked up. */
  _carryAnimal(id, animal) {
    const type = animal.type, item = Morphs.itemOf(type, animal.morph), inventory = this.inventories[id], w = Wants.of(type), name = AnimalDefs[type].name.toLowerCase();
    if (animal.delivered) { this._notice(id, `The ${name} is home with its mother`); return; }
    if (w && w.unlocks === 'pickup' && !animal.fed) { this._notice(id, `The ${name} squirms away: it wants ${ItemDefs[w.items[0]].name.toLowerCase()} first`); return; }   // (a lost cub: feed it a fish)
    const wild = !animal.owner && !Wants.isQuestCreature(type) && AnimalLevels.tooWild(animal, this.players[id].lv);   // (your own pet, or a lost cub, always comes)
    if (wild) { this._notice(id, wild); return; }
    if (!item || !inventory.canAdd(item, 1)) { this._notice(id, 'Inventory full'); return; }
    this.animals.pickup(animal.id);
    inventory.add(item, 1); this.inventoryRev[id]++;
    this.pendingEvents.push({ type: 'carried', to: id, x: animal.x, y: animal.y, animal: type });
    if (Wants.isQuestCreature(type)) this._notice(id, `You carry the ${AnimalDefs[type].name.toLowerCase()}. Hold it in your hand (toolbar) in the cave: its mother will not attack you, and F gives it back to her`);
  }

  /** Holding a carried animal and pressing Use sets it down next to you as your pet. */
  _useCarriedAnimal(id, p, inventory, input, dt) {
    const def = ItemDB.get(p.held);
    if (!input.action || !def || !def.creature || p.eatT > 0) return;
    const x = p.x + Math.cos(p.facing) * 0.7, y = p.y + Math.sin(p.facing) * 0.7;
    inventory.remove(p.held, 1); this.inventoryRev[id]++;
    p.eatT = 0.8;
    if (Wants.isQuestCreature(def.creature)) {                                   // a lost cub is set down as it was (fed, still lost), never kept as a pet
      const cub = this.animals.animals[this.animals.spawn(def.creature, x, y, undefined, { grid: gridOf(p), level: 1 })];
      cub.fed = true; cub.quest = true; this.wants.refresh(cub);
      this.pendingEvents.push({ type: 'released', to: id, x, y, animal: def.creature });
      return;
    }
    const pet = this.animals.release(def.creature, x, y, id, undefined, { grid: gridOf(p), morph: def.morph || '' });
    this.pendingEvents.push({ type: 'released', to: id, x: pet.x, y: pet.y, animal: def.creature });
  }

  /** Every rope put on an animal is counted per kind (future quests ask for it); what is on a rope right now is `leashedNow`. */
  _logLeash(ownerId, animal) { const log = this.leashLog[ownerId] = this.leashLog[ownerId] || {}; log[animal.type] = (log[animal.type] || 0) + 1; }
  /** The animals on a rope for this player right now: [{ id, type, level }]. */
  leashedNow(ownerId) { return this.animals.all().filter(a => (a.owner === ownerId && a.leashed) || a.captor === ownerId).map(a => ({ id: a.id, type: a.type, level: a.level })); }

  /** The Pony Book remembers every kind (and every biome variety) of pony you have ever kept. */
  _remember(ownerId, animal) {
    (this.everTamed[ownerId] = this.everTamed[ownerId] || {})[animal.type] = true;
    if (AnimalDefs[animal.type].pony) (this.everVariants[ownerId] = this.everVariants[ownerId] || {})[(animal.look && animal.look[4]) | 0] = true;
  }

  /** The Pony Book: what you have ever kept, and what you keep now. */
  petsFor(id) { return this.animals.petsOf(id, this.tick); }
  /** Every biome variety of pony: { index, id, name, biome, seen, owned }. */
  varietiesFor(id) {
    const kept = this.everVariants[id] || {}, now = {};
    for (const pet of this.animals.petsOf(id, this.tick)) if (!pet.gentling && pet.look) { const v = pet.look[4] | 0; now[v] = (now[v] || 0) + 1; }
    const placed = this.posterCoins[id] || {};
    return PonyVariants.map((v, i) => ({ coin: !!placed[v.id], coins: placed[v.id] | 0, index: i, id: v.id, name: v.name, biome: v.biome, when: (SkyPonyTable.get(v.id) || {}).when || (v.legend ? 'Legendary: the host can call them from Dev settings' : '') || (Hybrids.isHybrid(v.id) ? (kept[i] ? 'Bred: ' + (HybridTable.get(v.id).parents.map(q => (PonyVariantTable.get(q) || {}).name).join(' x ') || 'two hybrids') : 'Bred from two ponies') : ''), theme: v.theme || '', legacy: !!v.legacy, seen: !!kept[i], owned: now[i] || 0 }))
      .filter(v => !PonyVariants[v.index].villager && (!v.legacy || v.seen || v.owned));  // retired varieties only show if you already have one; villagers' looks never (data/ponies/villagers.js)
  }
  bookFor(id) {
    const kept = this.everTamed[id] || {}, now = {};
    for (const pet of this.animals.petsOf(id, this.tick)) now[pet.type] = (now[pet.type] || 0) + 1;
    return Object.keys(AnimalDefs).filter(t => AnimalDefs[t].pony).map(t => ({ type: t, seen: !!kept[t], owned: now[t] || 0 }));
  }

  /** Berries, apples, stones, clay, flax, a bottle: whatever the forageable gives. Skill decides the bonus. */
  _pickUp(id, found) {
    const inventory = this.inventories[id], p = this.players[id], kind = forageKind(found.prop), item = found.prop.drop;
    const skill = ForageSkill[kind] || 'foraging';
    const wanted = this.forage.rollYield(found.prop) + (this.rng() < Skills.bonusYieldChance(p.lv, skill) + luckChance(p) ? 1 : 0);
    const gained = wanted - inventory.add(item, wanted);
    if (gained === 0) { if (!inventory.limitHit) this._notice(id, 'Inventory full'); return; }      // (a full carry limit explains itself)
    this.forage.pick(found.tx, found.ty, found.prop);
    this.inventoryRev[id]++;
    this.progress.award(id, skill, 9 * gained);
    this.pendingEvents.push({ type: 'pick', prop: kind, key: tileKey(found.tx, found.ty), x: found.prop.x, y: found.prop.y, by: id });
    this.pendingEvents.push({ type: 'gain', to: id, item, count: gained });
  }

  /* ---- riding ---- */
  /** The Ride button: get on the nearest loose pony of yours. */
  _rideNearest(id, animalId) {
    const p = this.players[id];
    if (!p || p.down > 0 || p.hp <= 0 || p.asleep || p.mount || p.boat || p.flying) return;
    const pool = typeof animalId === 'string' && this.animals.animals[animalId] ? { [animalId]: this.animals.animals[animalId] } : this.animals.animals;       // (the controller names the pony it selected)
    const found = findRide(p, pool, id);
    if (found) this._mount(id, p, found.animal); else this._notice(id, 'No pony of yours is close enough to ride (a pony in a stall must be taken out first)');
  }
  _mount(id, p, animal) {
    const need = AnimalLevels.rideLevel(animal.type, animal.owner === id ? 1 : animal.level), have = Skills._s(p.lv, 'horsemanship');   // (your own pony never outgrows you as it levels up)
    if (have < need && !animal.trial) { this._notice(id, `A level ${animal.level} ${AnimalDefs[animal.type].name} needs Horsemanship ${need} to ride (you have ${have})`); return; }
    p.mountLevel = animal.level; p.mountType = animal.type;              // its speed: PonySpeed (kind's base speed x the level curve)
    animal.rider = id; animal.leashed = false; animal.state = 'idle'; animal.vx = animal.vy = 0;
    p.mount = animal.id; p.x = animal.x; p.y = animal.y; p.vx = p.vy = 0; p.swingT = 0; p.swingHit = false;
    this.progress.award(id, 'horsemanship', 15);
    this.pendingEvents.push({ type: 'mounted', to: id, animal: animal.id, x: animal.x, y: animal.y });
  }

  /** Get off: the pony stays here as your free pet and you step down beside it. */
  _dismount(id, p) {
    if (p && p.flying) this._land(id, p, true);
    const a = p && this.animals.animals[p.mount];
    if (p && p.mount) p.mount = '';
    if (!a) return;
    a.rider = ''; a.home = { x: a.x, y: a.y }; a.state = 'idle'; a.vx = a.vy = 0;
    const side = p.facing + Math.PI / 2, spot = { x: a.x + Math.cos(side) * 0.9, y: a.y + Math.sin(side) * 0.9 };
    if (!circleBlocked(this.mapOf(p), spot.x, spot.y, CONFIG.sim.playerRadius)) { p.x = spot.x; p.y = spot.y; }
    p.vx = p.vy = 0;
  }

  /** On a pony: you steer it (stepPlayer uses the ride speeds), it follows your position, and riding trains Horsemanship. */
  _ride(id, p, inventory, input) {
    const a = this.animals.animals[p.mount];
    if (!a) { p.mount = ''; p.flying = false; return; }
    if (p.flying) { p.flyT = Math.max(0, +(p.flyT - TICK_DT).toFixed(4)); if (p.flyT <= 0) this._land(id, p, false); }
    stepPlayer(p, input, TICK_DT, this.mapOf(p));
    this.tools.update(id, p, inventory, this._lassoInput(id, p, input), TICK_DT); this._lassoDone(p);   // everything works from the saddle: lasso, spear, sword, bow, rod, knife, axe...
    if (a.owner === id) this._rideXp(p, a);                             // your own pony grows with the miles
    a.x = p.x; a.y = p.y; a.vx = p.vx; a.vy = p.vy; a.facing = p.facing; a.state = Math.hypot(p.vx, p.vy) > 0.2 ? 'ride' : 'idle';
    this.vitals.consumeHeld(id, p, inventory, input, TICK_DT);
    if (a.state === 'ride') {                                      // a little Horsemanship XP for every few seconds in the saddle
      this.rideAcc[id] = (this.rideAcc[id] || 0) + TICK_DT * 2;
      if (this.rideAcc[id] >= 4) { this.rideAcc[id] = 0; this.progress.award(id, 'horsemanship', 6); }
    }
  }

  /* ---- the host's testing aids (Settings) ---- */
  applySetting(key, value) {
    if (key === 'hostilesOff') { this.settings.hostilesOff = value; this.animals.hostilesOff = value; }
    else if (key === 'testPony') { this.settings.testPony = value; this._setTestPony(value); }
    else if (key === 'ponyCare') this.settings.ponyCare = !!value;                         // food, water, happiness and running away (careGames.js)
    else if (key === 'botPlayer') this.settings.botPlayer = this.bots.set(value);
    else if (key === 'bearDefeated') this._setBearDefeated(value);
    else if (key === 'castleRestored') this.interiors.setRestored('castle', !!value);        // (a testing aid: the village restores the castle for everyone, or lets it fall to ruin again)
    else return;
    this.settingsRev++;
  }

  /** Act 1 testing aid: the Cave Bear counts as defeated (the Slime Warren's rubble clears, and so does the way to the next zone) or alive again. */
  _setBearDefeated(on) {
    const ring = 0, lair = Grids.cave(ring);
    if (on) {
      for (const [id, a] of Object.entries(this.animals.animals)) if (a.type === 'boss_cave_bear' && gridOf(a) === lair) delete this.animals.animals[id];     // (the bear leaves the lair)
      delete this.dungeons.bosses[ring];
      this.dungeons.conquer(ring, 'Cave Bear', false);
    } else this.worldProgress.undefeatBoss(ring);
    this.settings.bearDefeated = this.worldProgress.isDefeated(ring);
  }

  /** Dev: `count` ponies appear round the host, theirs, each with a fully RANDOM look (every gene drawn at random, PonyGenes.randomize). `kind` is a pony kind id, or anything else for a random kind
   *  (any kind, the sky and moon ones included; their varieties come with them, the others get a random variety unless `variety` names one: a variety id such as 'frost'). */
  _devSpawnPonies(kind, count, variety) {
    const host = this.players[this.hostId];
    if (!host) return;
    const room = this._ponyCapOf(this.hostId) - this._ponyCount(this.hostId);
    if (room <= 0) { this._notice(this.hostId, `You already keep ${this._ponyCapOf(this.hostId)} ponies: let some go first`); return; }
    const kinds = Object.keys(AnimalDefs).filter(k => AnimalDefs[k].pony), n = Math.min(clamp(Math.round(+count) || 1, 1, 12), room), map = this.mapOf(host);
    const varieties = PonyVariants.map((v, i) => i).filter(i => !PonyVariants[i].legacy && !PonyVariants[i].villager && !SkyPonies.kindOfVariant(i)), names = [];
    for (let i = 0; i < n; i++) {
      const type = kinds.includes(kind) ? kind : kinds[Math.floor(this.rng() * kinds.length)];
      const bound = PonyVariants.findIndex((v, j) => SkyPonies.kindOfVariant(j) === type), chosen = PonyVariants.findIndex(v => v.id === variety), variant = bound >= 0 ? bound : chosen >= 0 && !PonyVariants[chosen].legacy && !PonyVariants[chosen].villager ? chosen : varieties[Math.floor(this.rng() * varieties.length)];
      const angle = (i / n) * Math.PI * 2 + this.rng(), spot = findLanding(map, host.x + Math.cos(angle) * 2.2, host.y + Math.sin(angle) * 2.2, CONFIG.sim.ride.radius);
      const pet = this.animals.release(type, spot.x, spot.y, this.hostId, undefined, { level: AnimalDefs[type].levelBase, variant, grid: gridOf(host) });
      pet.look = PonyGenes.randomize(this.rng, pet.look); pet.leashed = false;
      this._remember(this.hostId, pet); names.push(PonyLook.describe(pet.look).name);
    }
    this._notice(this.hostId, `Spawned ${n} pon${n === 1 ? 'y' : 'ies'}: ${names.join(', ')}`);
  }

  /** Dev: a legendary pony (data/ponies/legends.js) steps out beside the host, theirs, with the one look that character always has. */
  _devSpawnLegend(legend) {
    const host = this.players[this.hostId], look = typeof legend === 'string' && Hybrids.isLegend(legend) ? Hybrids.legendLook(legend) : null;
    if (!host || !look) return;
    if (this._ponyCount(this.hostId) >= this._ponyCapOf(this.hostId)) { this._notice(this.hostId, `You already keep ${this._ponyCapOf(this.hostId)} ponies: let one go first`); return; }
    const kind = HybridTable.get(legend).kind, map = this.mapOf(host), angle = this.rng() * Math.PI * 2, spot = findLanding(map, host.x + Math.cos(angle) * 2.2, host.y + Math.sin(angle) * 2.2, CONFIG.sim.ride.radius);
    const pet = this.animals.release(kind, spot.x, spot.y, this.hostId, undefined, { level: AnimalDefs[kind].levelBase, variant: look[4], grid: gridOf(host) });
    pet.look = look; pet.leashed = false;
    this._remember(this.hostId, pet);
    this.pendingEvents.push({ type: 'legend', x: spot.x, y: spot.y, grid: gridOf(host), id: legend });
    this._notice(this.hostId, `${PonyLook.describe(look).name} has arrived!`);
  }

  /** Dev: put any lasso in the host's lasso slot (the one that was there goes to the bag, if it fits). */
  _devLasso(id, item) {
    const p = this.players[id], inventory = this.inventories[id];
    if (!p || !ItemDB.getLasso(item)) return;
    const old = p.gear.lasso;
    if (old === item) return;
    if (old) inventory.add(old, 1);
    p.gear.lasso = item; this.inventoryRev[id]++;
    this.pendingEvents.push({ type: 'equip', to: id, item });
    this._notice(id, `Dev: the ${ItemDefs[item].name} is in your lasso slot`);
  }

  /** Dev: every pony in the game goes away, wild ones and everyone's own (stalled, leashed, ridden, foals), and any breeding in a stall stops. Riders are set down first. The wild herds come back with the mornings. */
  _devClearPonies() {
    const all = this.animals.animals; let n = 0;
    for (const id of Object.keys(all)) {
      const a = all[id]; if (!AnimalDefs[a.type].pony) continue;
      const rider = a.rider && this.players[a.rider];
      if (rider && rider.mount) this._dismount(a.rider, rider);
      delete all[id]; n++;
    }
    for (const id of Object.keys(this.animals.away)) { delete this.animals.away[id]; n++; }       // (the known ponies, away from the world, too)
    this.breeding = {};
    if (this.hostId && this.players[this.hostId]) this._notice(this.hostId, n ? `Cleared ${n} pon${n === 1 ? 'y' : 'ies'} from the game` : 'There were no ponies to clear');
  }

  /** On: a level 12 pegasus appears beside the host, theirs to ride with no Horsemanship needed. Off: it goes away (and the host is set down first). */
  _setTestPony(on) {
    const host = this.players[this.hostId];
    if (!host) return;
    const existing = this.animals.animals[this.testPonyId];
    if (on && !existing) {
      const spot = findLanding(this.mapOf(host), host.x + 1.6, host.y, CONFIG.sim.ride.radius);
      const pet = this.animals.release('pony_pegasus', spot.x, spot.y, this.hostId, this.rng() * 1000 | 0, { level: 12, grid: gridOf(host) });
      pet.trial = true; pet.leashed = false; this.testPonyId = pet.id;
      this._notice(this.hostId, 'Your test pegasus is here: ride it, then press B (or the Fly button)');
    } else if (!on && existing) {
      if (host.mount === existing.id) this._dismount(this.hostId, host);
      delete this.animals.animals[existing.id]; this.testPonyId = '';
    }
  }

  /** The Admin page's live values and the clock, for EVERY player (their movement and clock must match the server's); only when they changed. */
  adminUpdateFor(id) {
    if (this.adminSentRev[id] === this.adminRev) return null;
    this.adminSentRev[id] = this.adminRev;
    return GameSettings.wire();
  }

  /** What the host's Settings panel shows; sent only to the host, and only when it changed (else null). */
  settingsUpdateFor(id) {
    if (id !== this.hostId || this.settingsSentRev[id] === this.settingsRev) return null;
    this.settingsSentRev[id] = this.settingsRev;
    return Object.assign({}, this.settings);
  }

  /* ---- pony abilities ---- */
  /** A button press for a pony ability. Flight: takes off; pressed again in the air, it lands early. */
  _useAbility(id, abilityId) {
    const p = this.players[id];
    if (!p || p.hp <= 0 || abilityId !== 'fly') return;
    if (p.boat || p.down > 0 || p.asleep) return;
    const a = this.animals.animals[p.mount], self = !a;                                     // no mount: YOU are the pony (a pegasus has wings of its own)
    if (self && !CharacterLook.hasWings(p.appearance)) { this._notice(id, 'Only a pegasus can fly'); return; }
    if (a && !PonyAbilityRules.has(a.type, 'fly')) { this._notice(id, `${AnimalDefs[a.type].name}s cannot fly`); return; }
    if (gridOf(p)) { this._notice(id, 'There is no room to fly in here'); return; }
    if (p.flying) { this._land(id, p, true); return; }
    if (p.flyCd > 0) { this._notice(id, `${self ? 'Your' : 'Its'} wings are resting (${Math.ceil(p.flyCd)}s)`); return; }
    p.flyLevel = self ? PlayerFlight.level(p) : a.level;                                    // a pegasus player flies longer as Horsemanship grows
    p.flyDur = p.flyT = PonyAbilityRules.flightDuration(p.flyLevel, Wardrobe.power(p.gear)); p.flying = true;
    if (self) this.progress.award(id, 'horsemanship', 3);
    this.pendingEvents.push({ type: 'fly', x: p.x, y: p.y, by: id });
  }

  /** Come down: where the flight ends, or at the nearest place a pony can stand if that is water, a tree or a house. Starts the cooldown. */
  _land(id, p, early) {
    if (!p.flying) return;
    const a = this.animals.animals[p.mount], used = Math.max(0, p.flyDur - p.flyT);
    p.flying = false; p.flyT = 0;
    const spot = findLanding(this.mapOf(p), p.x, p.y, a ? CONFIG.sim.ride.radius : CONFIG.sim.playerRadius);     // (never down in the water, a tree or a house)
    p.x = spot.x; p.y = spot.y; p.vx = p.vy = 0;
    if (a) { a.x = spot.x; a.y = spot.y; a.vx = a.vy = 0; }
    p.flyCd = +(PonyAbilityRules.flightCooldown(a ? a.level : (p.flyLevel || 1), Wardrobe.power(p.gear)) * (early ? Math.max(0.25, Math.min(1, used / Math.max(0.01, p.flyDur))) : 1)).toFixed(2);
    p.flyDur = 0;
    this.pendingEvents.push({ type: 'landed', x: p.x, y: p.y, by: id });
  }

  /* ---- treasure ---- */
  /** Using a message in a bottle opens it; using a treasure map reads it and adds it to your journal. */
  _useItem(id, p, inventory, input) {
    const use = ItemDB.getUse(p.held);
    if (!input.action || !use || p.eatT > 0) return;
    p.eatT = 0.8;
    if (use.opens || use.opensAny) {
      let found = use.opens;
      if (use.opensAny) { let roll = this.rng() * use.opensAny.reduce((n, [, w]) => n + w, 0); found = use.opensAny[0][0]; for (const [item, w] of use.opensAny) { if ((roll -= w) < 0) { found = item; break; } } }   // a map, or a scroll
      if (!inventory.canAdd(found, 1) && inventory.count(p.held) !== 1) { this._notice(id, 'Inventory full'); return; }
      inventory.remove(p.held, 1); inventory.add(found, 1); this.inventoryRev[id]++;
      this.progress.award(id, 'digging', 15);
      this.pendingEvents.push({ type: 'opened', to: id }); this.pendingEvents.push({ type: 'gain', to: id, item: found, count: 1 });
    } else if (use.reveals) this._revealMap(id, p, inventory);
    else if (use.revealsCave) this._revealCave(id, p, inventory);
  }

  /** A cave scroll shows where the cave of the ring you are STANDING in is hidden (and goes on your map). */
  _revealCave(id, p, inventory) {
    const rings = this.map.layers.rings, ring = rings.at(p.x, p.y).index, maps = this.treasureMaps[id];
    if (gridOf(p)) { this._notice(id, 'The scroll only works under the open sky'); return; }
    if (this.worldProgress.isDefeated(ring)) { this._notice(id, 'The scroll crumbles: the lair of this area has already been cleared'); return; }
    if (maps.some(m => m.kind === 'dungeon' && m.ring === ring)) { this._notice(id, 'You already know where the cave in this area is'); return; }
    if (maps.length >= TREASURE.maxMaps) { this._notice(id, 'Your journal is full of maps: dig up a treasure first'); return; }
    const site = this.map.layers.dungeons.site(ring);
    if (!site) { this._notice(id, 'There is no cave in this area'); return; }
    inventory.remove(p.held, 1); this.inventoryRev[id]++;
    maps.push({ key: 'cave' + ring, tx: Math.floor(site.x), ty: Math.floor(site.y), kind: 'dungeon', ring }); this.treasureRev[id]++;
    this.pendingEvents.push({ type: 'mapAdded', to: id, tx: Math.floor(site.x), ty: Math.floor(site.y), kind: 'dungeon', ringName: rings.def(ring).name });
  }

  _revealMap(id, p, inventory) {
    const maps = this.treasureMaps[id];
    if (gridOf(p)) { this._notice(id, 'Read it under the open sky'); return; }
    if (maps.length >= TREASURE.maxMaps) { this._notice(id, 'Your journal is full of maps: dig up a treasure first'); return; }
    const site = TreasureSites.findFor(this.map, p.x, p.y, new Set(maps.map(m => m.key)));
    if (!site) { this._notice(id, 'The map is blank: no treasure is left to find nearby'); return; }
    inventory.remove(p.held, 1); this.inventoryRev[id]++;
    maps.push({ key: site.key, tx: site.tx, ty: site.ty }); this.treasureRev[id]++;
    this.progress.award(id, 'digging', 20);
    this.pendingEvents.push({ type: 'mapAdded', to: id, tx: site.tx, ty: site.ty });
  }

  /** The shovel found it: loot goes into the pack, the site is gone for everybody, and the map is used up. */
  _digTreasure(id, site) {
    if (this.map.treasureDug[site.key]) return;
    const inventory = this.inventories[id], loot = TreasureSites.rollLoot(this.rng);
    this.map.treasureDug[site.key] = true;
    let lost = false;
    for (const l of loot) {
      const gained = l.count - inventory.add(l.item, l.count);
      if (gained < l.count) lost = true;
      if (gained > 0) this.pendingEvents.push({ type: 'gain', to: id, item: l.item, count: gained });
    }
    this.inventoryRev[id]++;
    for (const other in this.treasureMaps) {                       // everybody's map to this spot is used up
      const before = this.treasureMaps[other].length;
      this.treasureMaps[other] = this.treasureMaps[other].filter(m => m.key !== site.key);
      if (this.treasureMaps[other].length !== before) this.treasureRev[other]++;
    }
    this.progress.award(id, 'digging', 160);
    this.pendingEvents.push({ type: 'treasure', to: id, x: site.tx + 0.5, y: site.ty + 0.5, loot });
    if (lost) this._notice(id, 'Inventory full: some of the treasure was lost');
  }

  /* ---- outgoing ---- */
  /** Broadcast part of a snapshot: { tick, players, trees, events }. Events are drained. */
  takeSnapshot() {
    const players = {};
    for (const id in this.players) players[id] = clonePlayer(this.players[id]);
    const snapshot = { tick: this.tick, players, boats: this.boatStates(), trees: collectTreeStates(this.map), forage: collectForageStates(this.map), animals: this.animals.states(this._humans(), true), npcs: Object.assign(this.npcs.states(), this.roundup.rivalStates()), drops: this.dropStates(), events: this.pendingEvents };
    this.pendingEvents = GridEvents.of(this);
    return snapshot;
  }
  /** Boats near a human player (the rest are not worth sending). */
  boatStates() {
    const out = {}, humans = this._humans().filter(p => !gridOf(p)), n = humans.length;   // (boats are in the overworld)
    if (!n) return out;
    for (const id in this.boats) {
      const b = this.boats[id];
      for (let i = 0; i < n; i++) { const dx = humans[i].x - b.x, dy = humans[i].y - b.y; if (Math.abs(dx) < BOAT_SYNC_RADIUS && Math.abs(dy) < BOAT_SYNC_RADIUS && Math.hypot(dx, dy) < BOAT_SYNC_RADIUS) { out[id] = cloneBoat(b); break; } }   // (no closure per boat: there is one per coast chunk ever made; most are far off on both axes)
    }
    return out;
  }
  /** Private: the player's inventory, only when it changed since last sent (else null). */
  inventoryUpdateFor(id) {
    if (this.inventorySentRev[id] === this.inventoryRev[id]) return null;
    this.inventorySentRev[id] = this.inventoryRev[id];
    return this.inventories[id].toJSON();
  }
  /** Private: the coins in the player's purse, only when the number changed since last sent (else null). */
  coinsUpdateFor(id) {
    const coins = this.inventories[id].coins || Coins.empty(), key = coins.join();                  // (an array of counts, copper first: coins.js)
    if (this.coinsSent[id] === key) return null;
    this.coinsSent[id] = key;
    return coins.slice();
  }
  /** Which rings are open and which guardians are down, only when that changed since last sent (else null). */
  ringsUpdateFor(id) {
    if (this.ringsSentRev[id] === this.worldProgress.rev) return null;
    this.ringsSentRev[id] = this.worldProgress.rev;
    return this.worldProgress.toWire();
  }
  /** Skill / attribute XP for the Journal, only when it changed (else null). */
  progressUpdateFor(id) { return this.progress.updateFor(id, this.progressSent[id]); }
  /** The player's treasure maps (where the X is), only when they changed (else null). */
  treasureUpdateFor(id) {
    if (this.treasureSent[id] === this.treasureRev[id]) return null;
    this.treasureSent[id] = this.treasureRev[id];
    return this.treasureMaps[id].map(m => Object.assign({}, m));
  }
  /** The player's trade window state, only when it changed (else null). */
  tradeUpdateFor(id) { return this.trade.updateFor(id); }
  /** Floors, only when one was built / removed since last sent (else null). */
  floorsUpdateFor(id) {
    if (this.floorsSentRev[id] === this.floorsRev) return null;
    this.floorsSentRev[id] = this.floorsRev;
    return Object.assign({}, this.map.floors);
  }
  /** Shared: the town's stockpiles and building levels, only when they changed (else null). */
  stockpilesUpdateFor(id) {
    if (this.stockSentRev[id] === this.stockRev) return null;
    this.stockSentRev[id] = this.stockRev;
    return Stockpiles.exportState(this.map);
  }
  /** Shared: all built structures, only when something was built / demolished since last sent (else null). */
  builtUpdateFor(id) {
    if (this.builtSentRev[id] === this.builtRev) return null;
    this.builtSentRev[id] = this.builtRev;
    return JSON.parse(JSON.stringify(this.map.built));
  }
}
