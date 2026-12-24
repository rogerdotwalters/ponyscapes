'use strict';
/* SHARED - save games. The HOST's browser owns the world, so the host's own database holds two kinds of record:
 *
 *   WORLD      what the players changed: everything built, felled trees, picked bushes, dug treasure, the clock.
 *              (The land itself, its wild animals and its biomes come from the seed, so they are not stored.)
 *   CHARACTER  one per person who ever played in that world: pack, worn gear, skills, maps, pony book, ponies, where they stood.
 *
 * Everything that comes BACK from a database is treated as untrusted and re-validated: unknown items, absurd counts, NaNs, huge
 * lists and wrong types are dropped, never trusted, so a damaged or edited save cannot crash or cheat the session. */
/** Items that no longer exist (the old armour system) and what they were made from: a saved character gets the materials back instead of losing them. */
const LEGACY_ITEMS = Object.freeze({ hide_cap: ['hide', 2], hide_vest: ['hide', 3], hide_leggings: ['hide', 3], hide_boots: ['hide', 2], hide_gloves: ['hide', 2], wooden_shield: ['plank', 4], tool_belt: ['hide', 3], scabbard: ['hide', 2], sling: ['hide', 2] });

const SaveData = {
  VERSION: 1,
  /** A character's id: made once when the character begins and kept in every copy of its save (the host's and the friend's), so they can tell they mean the same one. */
  newCharacterId() { let id = ''; for (let i = 0; i < 20; i++) id += 'abcdefghijklmnopqrstuvwxyz0123456789'[Math.floor(Math.random() * 36)]; return id; },
  validCharacterId: id => typeof id === 'string' && /^[A-Za-z0-9_-]{8,40}$/.test(id),
  MAX_BUILT_TILES: 200000, MAX_STATE_ENTRIES: 200000, MAX_PETS: 5000, MAX_MAPS: 8,

  /* ---------------------------------- helpers ---------------------------------- */
  _num(v, lo, hi, fallback) { return typeof v === 'number' && Number.isFinite(v) ? Math.min(hi, Math.max(lo, v)) : fallback; },
  _int(v, lo, hi, fallback) { return typeof v === 'number' && Number.isFinite(v) ? Math.min(hi, Math.max(lo, Math.round(v))) : fallback; },
  /** The poster's saved coins: { variety: count } (an older save has just a list of the varieties pinned, one coin each). */
  _poster(raw) {
    const out = {}, add = (v, n) => { n = Math.min(PonyCoins.MAX_PINNED, Math.floor(+n) || 0); if (n > 0 && PonyCoins.ids.includes(v)) out[v] = n; };
    if (Array.isArray(raw)) raw.forEach(v => add(v, 1)); else if (raw !== null && typeof raw === 'object') for (const v of Object.keys(raw)) add(v, raw[v]);
    return out;
  },
  /** A pony's dress from a save: an outfit item that exists, or nothing. */
  /** A cutie mark from a save: 'blank' or a mark a job gives (ponyFlavour.js). */
  /** The player keys that gave a pony a party card (homeModules.js). */
  _cards: v => { const out = Array.isArray(v) ? v.filter(k => typeof k === 'string' && /^(seat:)?[A-Za-z0-9_-]{1,64}$/.test(k)).slice(0, 8) : []; return out.length ? out : undefined; },
  _mark: v => (typeof v === 'string' && (v === 'blank' || (typeof CutieMarks !== 'undefined' && CutieMarks.word[v])) ? v : undefined),
  _outfit: v => (typeof v === 'string' && typeof Wardrobe !== 'undefined' && ItemDefs[v] && Wardrobe.slotFor(v) === 'outfit' ? v : undefined),
  _plain: v => v !== null && typeof v === 'object' && !Array.isArray(v),
  /** The stall names of a world save (stableSystem.js): { roomGrid: { 'x,y': name } }, cleaned. */
  stallNameState(raw) {
    const out = {}, P = SaveData._plain;
    if (!P(raw)) return out;
    for (const [grid, names] of Object.entries(raw).slice(0, 200)) {
      if (!/^room:[0-9:]{1,24}$/.test(grid) || !P(names)) continue;
      const clean = {};
      for (const [key, n] of Object.entries(names).slice(0, 64)) { const name = /^\d{1,3},\d{1,3}$/.test(key) ? Stable.cleanName(n) : ''; if (name) clean[key] = name; }
      out[grid] = clean;
    }
    return out;
  },
  /** The stable care state of a world save (ponyCare.js): { roomGrid: { tanks, stalls } }, cleaned. */
  careState(raw) {
    const out = {}, P = SaveData._plain, N = SaveData._num, I = SaveData._int, C = CONFIG.sim.ponyCare, tank = t => (P(t) ? { size: I(t.size, 0, C.tank.supply.length - 1, 0), count: I(t.count, 0, C.tank.maxCount, 0) } : { size: 0, count: 0 });
    if (!P(raw)) return out;
    for (const [grid, room] of Object.entries(raw).slice(0, 200)) {
      if (!/^room:[0-9:]{1,24}$/.test(grid) || !P(room)) continue;
      const r = { cap: I(room.cap, 0, CONFIG.sim.ponyCap.cost.length - 1, 0), tanks: { water: tank(room.tanks && room.tanks.water), food: tank(room.tanks && room.tanks.food) }, stalls: {} };
      if (!r.tanks.water.count) r.tanks.water.size = 0; if (!r.tanks.food.count) r.tanks.food.size = 0;
      for (const [key, s] of Object.entries(P(room.stalls) ? room.stalls : {}).slice(0, 64)) {
        if (!/^\d{1,3},\d{1,3}$/.test(key) || !P(s)) continue;
        r.stalls[key] = { fl: I(s.fl, 0, C.foodBowl.size.length - 1, 0), wl: I(s.wl, 0, C.waterBowl.size.length - 1, 0), cl: I(s.cl, 0, C.comfort.cost.length - 1, 0), food: N(s.food, 0, 1e4, 0), water: N(s.water, 0, 1e4, 0), af: s.af === true, aw: s.aw === true };
      }
      out[grid] = r;
    }
    return out;
  },
  /** One plot of a field (farming.js). `legacy`: a half-tile plot of an older save (a crop in it was planted and covered). */
  _plot(f, legacy) {
    if (!SaveData._plain(f)) return Farming.newCell();
    const c = typeof f.c === 'string' && Crops.has(f.c) ? f.c : '', plot = { w: SaveData._int(f.w, -1, 2 ** 31, -1), c, d: c ? SaveData._int(f.d, 0, 999, 0) : 0 };
    if (c) { plot.h = 1; plot.v = legacy || f.v ? 1 : 0; if (f.dead) plot.dead = true; } else if (f.h) plot.h = 1;
    if (f.u && !c) plot.u = 1;
    return plot;
  },

  /** Somewhere a person can actually stand, near (x, y): their own spot if it is fine, else the closest free tile, else the village spawn. */
  safeSpot(server, x, y, slot) {
    const map = server.map, spawn = Village.spawns[slot] || Village.spawns[0];
    if (!Number.isFinite(x) || !Number.isFinite(y) || Math.abs(x) > 500000 || Math.abs(y) > 500000) return { x: spawn.x, y: spawn.y };   // (older saves kept caves and rooms far out in the overworld)
    map.ensureAround(x, y, 1);
    if (!isWaterTile(map.tile(Math.floor(x), Math.floor(y))) && !circleBlocked(map, x, y, CONFIG.sim.playerRadius)) return { x, y };
    const free = nearestFreeTile(map, Math.floor(x), Math.floor(y), 12);
    return free || { x: spawn.x, y: spawn.y };
  },

  /** Where someone in an instance stands when saved as a character: outside its door (a room) or its mouth (a cave); else where they are. */
  outsideSpot(server, p) {
    const grid = gridOf(p);
    if (!grid) return { x: p.x, y: p.y };
    const site = Grids.siteOf(grid);
    if (site) return BuildingSites.doorFront(site);
    return p.returnTo || Village.spawns[p.slot] || Village.spawns[0];
  },

  /* ---------------------------------- WORLD ---------------------------------- */
  exportWorld(server) {
    const m = server.map;
    return {
      v: SaveData.VERSION, seed: m.seed, tick: server.tick, clockHours: GameSettings.totalHours(server.tick),      // (the in-game time: how fast it runs may have changed since)
      built: JSON.parse(JSON.stringify(m.built)), floors: Object.assign({}, m.floors), treasureDug: Object.assign({}, m.treasureDug),
      treeStates: JSON.parse(JSON.stringify(m.treeStates)), forageStates: JSON.parse(JSON.stringify(m.forageStates)),
      stockpiles: Stockpiles.exportState(m),
      farm: JSON.parse(JSON.stringify(m.farm || {})), farmDay: server.farmDay,      // the fields, and the last day they grew (farming.js)
      weather: server.weather.exportState(),                                   // the sky (weather.js)
      interiors: server.interiors.exportState(),                               // whose home is which room
      quests: server.quests.exportState(),
      challenges: server.challenges.exportState(),                             // the daily spelling and counting puzzles done (challengeSystem.js)
      adventures: server.adventures.exportState(),                             // which pony adventures were done (adventureSystem.js)                                     // the world's quest log (questSystem.js)
      wants: server.wants.exportState(),                                       // bosses being appeased (lost cubs brought home)
      pets: server._exportOwnedPets(),                                         // every player's ponies and pets, by owner key (they wait in the world for them)
      drops: Object.values(server.drops).map(d => ({ item: d.item, count: d.count, x: d.x, y: d.y, grid: d.grid || undefined })),
      bossesDefeated: [...server.worldProgress.defeated], gates: Object.assign({}, server.worldProgress.manual), hostilesOff: !!server.settings.hostilesOff, difficulty: server.downed.mode,
      treeRespawns: server.trees.respawns.map(r => ({ tx: r.tx, ty: r.ty, atTick: r.atTick })),
      forageRegrows: server.forage.regrows.map(r => ({ tx: r.tx, ty: r.ty, atTick: r.atTick }))
    };
  },

  /** Validate a saved world. Returns a clean copy, or null if it is not a world at all. */
  sanitizeWorld(data) {
    if (!SaveData._plain(data) || data.v !== SaveData.VERSION || !Number.isInteger(data.seed)) return null;
    const out = { v: data.v, seed: data.seed, tick: SaveData._int(data.tick, 0, 2 ** 40, 0), clockHours: Number.isFinite(data.clockHours) && data.clockHours >= 0 ? data.clockHours : null, built: {}, floors: {}, treasureDug: {}, treeStates: {}, forageStates: {}, treeRespawns: [], forageRegrows: [], bossesDefeated: [], stockpiles: { piles: {}, levels: {}, rooms: {}, craftXp: {} }, farm: {}, farmDay: Number.isInteger(data.farmDay) && data.farmDay >= 0 ? data.farmDay : undefined, pets: [], drops: [], interiors: data.interiors && typeof data.interiors === 'object' ? JSON.parse(JSON.stringify(data.interiors)) : null, wants: data.wants && typeof data.wants === 'object' ? JSON.parse(JSON.stringify(data.wants)) : null, quests: QuestSystem.sanitize(data.quests), challenges: data.challenges && typeof data.challenges === 'object' ? JSON.parse(JSON.stringify(data.challenges)) : null, adventures: data.adventures && typeof data.adventures === 'object' ? { done: Object.assign({}, data.adventures.done || {}) } : null, weather: WeatherSystem.sanitize(data.weather) };
    const keyOk = k => /^-?\d+$/.test(k);
    let n = 0;
    for (const [k, tile] of Object.entries(SaveData._plain(data.built) ? data.built : {})) {
      if (!keyOk(k) || !SaveData._plain(tile) || ++n > SaveData.MAX_BUILT_TILES) continue;
      const clean = {};
      for (const slot of ['n', 'e', 's', 'w', 'c']) if (typeof tile[slot] === 'string' && StructureDefs[tile[slot]]) clean[slot] = tile[slot];
      if (Object.keys(clean).length) out.built[k] = clean;
    }
    n = 0;
    for (const [k, type] of Object.entries(SaveData._plain(data.floors) ? data.floors : {})) if (keyOk(k) && StructureDefs[type] && ++n <= SaveData.MAX_BUILT_TILES) out.floors[k] = type;
    n = 0;
    for (const k of Object.keys(SaveData._plain(data.treasureDug) ? data.treasureDug : {})) if (keyOk(k) && ++n <= SaveData.MAX_STATE_ENTRIES) out.treasureDug[k] = true;
    n = 0;
    for (const [k, s] of Object.entries(SaveData._plain(data.treeStates) ? data.treeStates : {})) {
      if (!keyOk(k) || !SaveData._plain(s) || ++n > SaveData.MAX_STATE_ENTRIES) continue;
      out.treeStates[k] = { hp: SaveData._int(s.hp, 0, TreeDef.maxHp, TreeDef.maxHp), alive: s.alive !== false };
    }
    n = 0;
    for (const [k, st] of Object.entries(SaveData._plain(data.forageStates) ? data.forageStates : {})) if (keyOk(k) && ++n <= SaveData.MAX_STATE_ENTRIES) out.forageStates[k] = SaveData._plain(st) && st.cut ? { ripe: false, cut: 1 } : { ripe: false };
    const queue = (list, into) => { if (!Array.isArray(list)) return; for (const r of list.slice(0, SaveData.MAX_STATE_ENTRIES)) if (SaveData._plain(r) && Number.isInteger(r.tx) && Number.isInteger(r.ty) && Number.isInteger(r.atTick)) into.push({ tx: r.tx, ty: r.ty, atTick: r.atTick }); };
    out.hostilesOff = data.hostilesOff === true;
    out.difficulty = Downed.mode(data.difficulty);
    if (Array.isArray(data.bossesDefeated)) out.bossesDefeated = [...new Set(data.bossesDefeated.filter(r => Number.isInteger(r) && r >= 0 && r < Zones.size))];
    out.gates = {};                                                                                // (gateways opened or shut by hand: zone index -> open)
    if (SaveData._plain(data.gates)) for (const [k, v] of Object.entries(data.gates)) if (/^\d{1,2}$/.test(k) && Number(k) > 0 && Number(k) < Zones.size && typeof v === 'boolean') out.gates[k] = v;
    queue(data.treeRespawns, out.treeRespawns); queue(data.forageRegrows, out.forageRegrows);
    const stock = SaveData._plain(data.stockpiles) ? data.stockpiles : {};                         // (older saves have none)
    for (const [k, pile] of Object.entries(SaveData._plain(stock.piles) ? stock.piles : {})) {
      const type = out.built[k] && out.built[k].c;
      if (!keyOk(k) || !Stockpiles.isStockpile(type) || !SaveData._plain(pile) || !SaveData._plain(pile.items)) continue;
      const items = {};
      for (const [item, n] of Object.entries(pile.items)) if (ItemDefs[item] && Stockpiles.takes(StructureDefs[type].stockpile, item)) items[item] = SaveData._int(n, 0, 1e6, 0);
      out.stockpiles.piles[k] = { items };
    }
    for (const [k, level] of Object.entries(SaveData._plain(stock.levels) ? stock.levels : {})) {
      const type = out.built[k] && out.built[k].c;
      if (keyOk(k) && Buildings.upgradeable(type)) out.stockpiles.levels[k] = SaveData._int(level, 1, BuildingUpgrades[type].length, 1);
    }
    for (const [k, tile] of Object.entries(out.built)) if (Stockpiles.isStockpile(tile.c) && !out.stockpiles.piles[k]) out.stockpiles.piles[k] = { items: {} };
    out.stockpiles.craftXp = typeof Levels !== 'undefined' ? Levels.sanitizeHall(stock.craftXp) : {};          // building levels (craftLevels.js)
    out.stockpiles.towns = {};                                                                        // towns (townSystem.js)
    for (const [k, q] of Object.entries(SaveData._plain(stock.towns) ? stock.towns : {}).slice(0, 64)) { const t = typeof Towns !== 'undefined' ? Towns.sanitize(k, q) : null; if (t) out.stockpiles.towns[k] = t; }
    out.stockpiles.projects = {};                                                                     // building projects (workSystem.js)
    for (const [k, q] of Object.entries(SaveData._plain(stock.projects) ? stock.projects : {}).slice(0, 12)) { const p = keyOk(k) && typeof Projects !== 'undefined' ? Projects.sanitize(q) : null; if (p && String(tileKey(p.tx, p.ty)) === k) out.stockpiles.projects[k] = p; }
    for (const [k, f] of Object.entries(SaveData._plain(data.farm) ? data.farm : {})) {                // the fields: plots on half-tile cells
      if (/^c-?\d{1,7},-?\d{1,7}$/.test(k) && SaveData._plain(f) && Number.isFinite(f.t)) { out.farm[k] = { t: Math.max(0, Math.round(f.t)) }; continue; }   // cut grass (grass.js)
      if (/^h-?\d{1,7},-?\d{1,7}$/.test(k) && SaveData._plain(f)) { out.farm[k] = { s: SaveData._int(f.s, 0, 2, 0), v: SaveData._int(f.v, 0, 7, 0) }; continue; }   // a planted hedge (hedges.js)
      if (/^g-?\d{1,7},-?\d{1,7}$/.test(k) && SaveData._plain(f) && typeof TreeSpecies !== 'undefined' && TreeSpecies.has(f.t)) {   // a planted sapling / grown tree (groves.js)
        out.farm[k] = { t: f.t, d: SaveData._int(f.d, 0, 999, 0) }; if (f.g) out.farm[k].g = 1; continue;
      }
      if (Object.keys(out.farm).length >= 20000 || !SaveData._plain(f)) continue;
      if (/^f-?\d{1,7},-?\d{1,7}$/.test(k)) {                                                                 // a field of 3 x 3 plots (farming.js)
        if (!Array.isArray(f.cells)) continue;
        out.farm[k] = { cells: Array.from({ length: 9 }, (_, i) => SaveData._plot(f.cells[i])), idle: SaveData._int(f.idle, 0, 99, 0) };
        continue;
      }
      if (/^-?\d{1,7},-?\d{1,7}$/.test(k)) {                                                                  // an older save's half-tile plot: it becomes a plot of the field on its tile
        const [cx, cy] = k.split(',').map(Number), fk = Farming.key(cx >> 1, cy >> 1), old = SaveData._plot(f, true);
        const field = out.farm[fk] || (out.farm[fk] = Farming.newField());
        field.cells[Farming.legacyIndex(cx, cy)] = old;
      }
    }
    for (const [k, n] of Object.entries(SaveData._plain(stock.rooms) ? stock.rooms : {})) if (/^room:[0-9:]{1,24}\|\d{1,3},\d{1,3}$/.test(k)) out.stockpiles.rooms[k] = SaveData._int(n, 0, 99999, 0);   // the bins in rooms
    for (const q of Array.isArray(data.pets) ? data.pets.slice(0, SaveData.MAX_PETS * 64) : []) {             // (older saves have none)
      const pet = SaveData._pet(q);
      if (!pet || typeof q.key !== 'string' || !/^[A-Za-z0-9_-]{1,64}$/.test(q.key)) continue;
      const grid = typeof q.grid === 'string' && Grids.valid(q.grid) ? q.grid : '';
      if (Math.abs(pet.x) > 500000 || Math.abs(pet.y) > 500000) { pet.x = Village.home.x0 - 1.5; pet.y = Village.home.y1 + 1.5; }   // (an older save's cave or room)
      const far = v => Math.abs(v) > 500000, hx = SaveData._num(q.hx, -1e7, 1e7, pet.x), hy = SaveData._num(q.hy, -1e7, 1e7, pet.y);
      const stall = SaveData._plain(q.stall) && typeof q.stall.k === 'string' && ((grid && /^room:[0-9:]{1,24}\|\d{1,3},\d{1,3}$/.test(q.stall.k)) || (!grid && q.stall.k === 'pasture')) ? { k: q.stall.k, x: SaveData._num(q.stall.x, -1e4, 1e4, pet.x), y: SaveData._num(q.stall.y, -1e4, 1e4, pet.y) } : undefined;
      out.pets.push(Object.assign(pet, { key: q.key, grid, stall, keeper: typeof q.keeper === 'string' && /^(pasture|farmstand|room:\d{1,4})$/.test(q.keeper) ? q.keeper : undefined, roam: q.roam === true && !grid && !stall, hx: far(hx) ? pet.x : hx, hy: far(hy) ? pet.y : hy }));
    }
    for (const d of Array.isArray(data.drops) ? data.drops.slice(0, CONFIG.sim.drops.max) : []) {
      if (SaveData._plain(d) && ItemDefs[d.item] && Number.isFinite(d.x) && Number.isFinite(d.y) && Math.abs(d.x) < 500000 && Math.abs(d.y) < 500000)
        out.drops.push({ item: d.item, count: SaveData._int(d.count, 1, 9999, 1), x: d.x, y: d.y, grid: typeof d.grid === 'string' && Grids.valid(d.grid) ? d.grid : '' });
    }
    return out;
  },
  /** One saved pet, cleaned (shared by the world save and the character save), or null. */
  _pet(q) {
    if (!SaveData._plain(q) || !AnimalDefs[q.type]) return null;
    const N = SaveData._num, I = SaveData._int;
    const look = Array.isArray(q.look) && q.look.length >= 4 && q.look.every(Number.isInteger) ? q.look.slice(0, PonyGenes.LEN).map(v => Math.max(0, v)) : null;   // [coat, mane, mark, name, variant, rarity, traitSeed, ...genome]
    const x = N(q.x, -1e7, 1e7, NaN), y = N(q.y, -1e7, 1e7, NaN);
    if (!Number.isFinite(x) || !Number.isFinite(y)) return null;
    return Object.assign({ type: q.type, morph: typeof Morphs !== 'undefined' && Morphs.valid(q.type, q.morph) ? q.morph : undefined, away: q.away === true || undefined, outfit: SaveData._outfit(q.outfit), bows: typeof CareGames !== 'undefined' ? CareGames.cleanBows(q.bows) : undefined, mk: SaveData._mark(q.mk), cards: SaveData._cards(q.cards), pro: typeof Levels !== 'undefined' ? Levels.sanitizePro(q.pro) : undefined, level: I(q.level, 1, CONFIG.sim.levels.max, 1), main: q.main === true || undefined, follow: q.follow === true || undefined, stay: q.stay === true || undefined, town: SaveData._plain(q.town) && typeof q.town.id === 'string' && /^[a-z0-9_]{1,24}$/.test(q.town.id) ? { id: q.town.id, house: typeof q.town.house === 'string' && /^\d{1,16}$/.test(q.town.house) ? q.town.house : '' } : undefined, work: SaveData._plain(q.work) && typeof WorkJobs !== 'undefined' && WorkJobs[q.work.job] && Number.isFinite(q.work.x) && Number.isFinite(q.work.y) ? { job: q.work.job, x: q.work.x, y: q.work.y } : undefined, xp: Number.isFinite(q.xp) ? N(q.xp, 0, 1e9, 0) : undefined, look, hpFraction: N(q.hpFraction, 0.05, 1, 1), x, y,
      ped: Pedigree.fromSave(q.ped) || undefined, born: Number.isFinite(q.born) ? Math.round(N(q.born, -1e6, 1e7, 0)) : undefined, belly: Number.isFinite(q.belly) ? N(q.belly, 0, 100, 80) : undefined, purse: q.purse > 0 ? Math.round(N(q.purse, 0, 1e12, 0)) : undefined, savings: q.savings > 0 ? Math.round(N(q.savings, 0, 1e12, 0)) : undefined, cook: q.cook > 0 ? Math.round(N(q.cook, 0, 1e6, 0)) : undefined, ranch: typeof Ranch !== 'undefined' ? Ranch.sanitize(q.ranch) : undefined, palsU: typeof Friends !== 'undefined' ? Friends.sanePals(q.palsU) : undefined, heartU: typeof q.heartU === 'string' && /^[a-z0-9]{1,20}$/i.test(q.heartU) ? q.heartU : undefined, heartD: Number.isFinite(q.heartD) ? Math.round(N(q.heartD, 0, 1e7, 0)) : undefined, wed: Number.isFinite(q.wed) && q.wed > 0 ? Math.round(N(q.wed, 1, 1e7, 1)) : undefined, spouseU: typeof q.spouseU === 'string' && /^[a-z0-9]{1,20}$/i.test(q.spouseU) ? q.spouseU : undefined, motherU: typeof q.motherU === 'string' && /^[a-z0-9]{1,20}$/i.test(q.motherU) ? q.motherU : undefined, fatherU: typeof q.fatherU === 'string' && /^[a-z0-9]{1,20}$/i.test(q.fatherU) ? q.fatherU : undefined, due: Number.isFinite(q.due) && q.due > 0 ? Math.round(N(q.due, 1, 1e7, 1)) : undefined, foalD: Number.isFinite(q.foalD) ? Math.round(N(q.foalD, -1e6, 1e7, 0)) : undefined, bday: Number.isFinite(q.bday) ? Math.round(N(q.bday, 0, 4000, 0)) : undefined, mile: typeof Friends !== 'undefined' ? Friends.saneMiles(q.mile) : undefined, foal: Number.isFinite(q.foal) && q.foal > 0 ? N(q.foal, 0, Stable.FOAL_SECONDS, 0) : undefined, breedRest: Number.isFinite(q.breedRest) && q.breedRest > 0 ? N(q.breedRest, 0, Stable.BREED_REST, 0) : undefined,
      care: Array.isArray(q.care) && q.care.length === 5 && q.care.every(Number.isFinite) ? [N(q.care[0], 0, 100, 100), N(q.care[1], 0, 100, 100), N(q.care[2], 0, 100, 70), N(q.care[3], 0, 1e5, 0), N(q.care[4], 0, 99, 0)] : undefined,
      friend: Array.isArray(q.friend) && q.friend.length === 2 && q.friend.every(Number.isFinite) ? q.friend : null }, SaveData._pack(q, look));
  },
  /** A pony's saved bags and pack, cleaned: { bags: [bag id | ''], pack: [slot] } (only pony bags, no more bags than it has slots for, and a pack
   *  exactly as big as those bags), or {} when it carries none. */
  _pack(q, look) {
    if (!Array.isArray(q.bags) || !q.bags.length) return {};
    const bags = q.bags.slice(0, Bags.ponyBagSlots({ look })).map(b => (typeof b === 'string' && Bags.isPonyBag(b) ? b : ''));
    if (!bags.some(Boolean)) return {};
    const size = Bags.packSize(bags), src = Array.isArray(q.pack) ? q.pack : [], pack = [];
    for (let i = 0; i < size; i++) {
      const s = src[i], def = SaveData._plain(s) && typeof s.id === 'string' ? ItemDefs[s.id] : null;
      pack.push(def ? { id: s.id, count: Math.min(SaveData._int(s.count, 1, 9999, 1), def.maxStack) } : null);
    }
    return { bags, pack };
  },
  /** Step 3 (the server is built): everybody's ponies, waiting for their owners, and the items lying on the ground. */
  applyOwned(server, world) {
    if (world.farmDay !== undefined) server.farmDay = world.farmDay;
    server._restoreOwnedPets(world.pets || []);
    for (const d of world.drops || []) server._dropOnGround(d.item, d.count, d.x, d.y, d.grid || '');
  },

  /** Step 1 (before any chunk exists): what players changed on the map itself. `world` must already be sanitized. */
  applyMapState(map, world) {
    const open = table => Object.fromEntries(Object.entries(table).filter(([key]) => !BuildingSites.at(keyTileX(key), keyTileY(key))));   // (an older save's walls where a building now stands)
    map.built = {}; BuildSystem.replaceAll(map, open(world.built));
    map.farm = Object.assign({}, world.farm || {});
    BuildSystem.replaceFloors(map, open(world.floors));
    map.treasureDug = Object.assign({}, world.treasureDug);
    map.treeStates = JSON.parse(JSON.stringify(world.treeStates));
    map.forageStates = JSON.parse(JSON.stringify(world.forageStates));
    Stockpiles.replaceAll(map, world.stockpiles);
  },
  /** Step 2 (after the systems exist): the clock and the regrow timers, so a felled tree comes back when it was due to. */
  applyTimers(server, world) {
    server.tick = world.tick;
    if (world.clockHours !== null && world.clockHours !== undefined) GameSettings.setClock(world.tick, world.clockHours);   // the time of day carries on where it was
    if (world.interiors) server.interiors.restore(world.interiors);
    if (world.wants) server.wants.restore(world.wants);
    if (world.quests) server.quests.restore(world.quests);
    if (world.adventures) server.adventures.restore(world.adventures);
    if (world.challenges) server.challenges.restore(world.challenges);
    if (world.weather) server.weather.restore(world.weather);
    server.trees.respawns = world.treeRespawns.map(r => Object.assign({}, r));
    server.forage.regrows = world.forageRegrows.map(r => Object.assign({}, r));
    server.downed.setMode(world.difficulty); server.settings.hostilesOff = !!world.hostilesOff; server.animals.hostilesOff = !!world.hostilesOff;
    server.worldProgress.restore(world.bossesDefeated || [], world.gates); server.settings.bearDefeated = server.worldProgress.isDefeated(0);                      // the guardians that are down, and the gateways that opened
    server.builtRev++; server.floorsRev++; server.stockRev++;
  },

  /* ---------------------------------- CHARACTER ---------------------------------- */
  exportCharacter(server, id) {
    const p = server.players[id], inventory = server.inventories[id];
    if (!p || !inventory) return null;
    const out = SaveData.outsideSpot(server, p), spot = SaveData.safeSpot(server, out.x, out.y, p.slot);     // (rowing a boat? put back on the shore; indoors? at the door)
    const pets = server.animals.allOwned().filter(a => a.owner === id && !a.trial).slice(0, SaveData.MAX_PETS)
      .map(a => Object.assign({ away: server.animals.away[a.id] ? true : undefined, type: a.type, level: a.level, xp: Number.isFinite(a.xp) ? a.xp : undefined, outfit: a.outfit || undefined, bows: a.bows || undefined, mk: a.mk || undefined, morph: a.morph || undefined, cards: a.cards && a.cards.length ? a.cards.slice(0, 8) : undefined, pro: a.pro || undefined, look: a.look ? a.look.slice() : null, ped: Array.isArray(a.ped) ? a.ped : undefined, hpFraction: a.maxHp ? a.hp / a.maxHp : 1, main: a.main || undefined, x: gridOf(a) ? spot.x + 1 : a.x, y: gridOf(a) ? spot.y : a.y, friend: Friendship.hasBond(a.friends[id]) ? Friendship.encode(a.friends[id]) : null }, server._exportPack(a)));
    const xp = server.progress.ensure(id);
    return {
      v: SaveData.VERSION, savedAt: Date.now(), cid: server.charIds[id],
      x: spot.x, y: spot.y, hp: p.hp, hunger: p.hunger, thirst: p.thirst, sel: p.sel, toolSlots: 1,
      inventory: inventory.toJSON(), coins: (inventory.coins || Coins.empty()).slice(), gear: Object.assign({}, p.gear), closet: Object.assign({}, server.closetOf ? server.closetOf(id) : {}),
      xp: { s: Object.assign({}, xp.s), a: Object.assign({}, xp.a) },
      maps: (server.treasureMaps[id] || []).map(m => Object.assign({ key: m.key, tx: m.tx, ty: m.ty }, m.kind === 'dungeon' ? { kind: 'dungeon', ring: m.ring } : {})),
      looted: !!p.looted, gifts: Array.isArray(p.gifts) && p.gifts.length ? p.gifts.slice(0, 30) : undefined, appearance: p.appearance ? p.appearance.slice() : null,
      book: { types: Object.keys(server.everTamed[id] || {}), variants: Object.keys(server.everVariants[id] || {}).map(Number), leashed: Object.assign({}, server.leashLog[id]) },
      poster: Object.assign({}, server.posterCoins[id]),
      pets, friends: server.friendship.exportFor(id)                      // hearts with the villagers (hearts with a pet travel with the pet)
    };
  },

  /** Validate a saved character. Returns a clean copy, or null if it is not a character. */
  sanitizeCharacter(data) {
    if (!SaveData._plain(data) || data.v !== SaveData.VERSION) return null;
    const N = SaveData._num, I = SaveData._int, S = CONFIG.sim;
    const out = { v: data.v, cid: SaveData.validCharacterId(data.cid) ? data.cid : '', x: N(data.x, -1e7, 1e7, NaN), y: N(data.y, -1e7, 1e7, NaN), hp: N(data.hp, 1, 100000, 1), hunger: N(data.hunger, 0, S.hunger.max, S.hunger.max), thirst: N(data.thirst, 0, S.thirst.max, S.thirst.max), sel: I(data.sel, 0, S.inventory.hotbarSlots - 1, 0), toolSlots: data.toolSlots === 1,
      appearance: CharacterLook.sanitize(data.appearance), inventory: [], coins: Array.isArray(data.coins) ? Coins.sanitize(data.coins) : I(data.coins, 0, 999999, 0), gear: { crown: 'crown_simple', lasso: 'leash' }, xp: { s: {}, a: {} }, maps: [], looted: !!data.looted, gifts: Array.isArray(data.gifts) ? data.gifts.filter(g => typeof g === 'string' && ItemDefs[g]).slice(0, 30) : [], book: { types: [], variants: [], leashed: {} }, pets: [] };
    const source = Array.isArray(data.inventory) ? data.inventory : [], refunds = [];
    const refund = (id, count) => { const old = LEGACY_ITEMS[id]; if (old) refunds.push({ id: old[0], count: old[1] * count }); else if (ItemDefs[id]) refunds.push({ id, count }); };
    const savedGear = SaveData._plain(data.gear) ? data.gear : {};
    out.oldBag = !Bags.isPlayerBag(savedGear.bag);                                                    // an older save, from before bags: its main pony gets a side pack
    for (const [slotName, item] of Object.entries(savedGear)) {
      if (typeof item !== 'string' || !item) continue;
      if ((WardrobeSlots.includes(slotName) || GearExtraSlots.includes(slotName)) && ItemDefs[item] && Wardrobe.slotFor(item) === slotName) out.gear[slotName] = item;
      else refund(item, 1);                                                                           // old armour, shield, belt, scabbard or a sword that was in the sword slot
    }
    const total = Bags.playerSize(out.gear);                                                          // the tool belt and the bag you wear
    for (let i = 0; i < Math.max(total, source.length); i++) {
      const slot = source[i], def = slot && typeof slot.id === 'string' ? ItemDefs[slot.id] : null, count = slot ? I(slot.count, 1, 9999, 1) : 0;
      if (i < total) { out.inventory.push(def ? { id: slot.id, count: Math.min(count, def.maxStack) } : null); if (!def && slot && typeof slot.id === 'string') refund(slot.id, Math.min(count, 99)); }
      else if (slot && typeof slot.id === 'string') refund(slot.id, Math.min(count, 999));          // (an older, bigger inventory: what does not fit goes to the pony: overflow)
    }
    out.closet = typeof Closet !== 'undefined' ? Closet.sanitize(data.closet) : {};                    // the wardrobe at home (closetSystem.js)
    out.overflow = [];
    for (const r of refunds.slice(0, 200)) {                                                           // put refunds into stacks / free slots; the rest is overflow
      const max = ItemDefs[r.id].maxStack; let left = r.count;
      for (const slot of out.inventory) if (left > 0 && slot && slot.id === r.id && slot.count < max) { const t = Math.min(max - slot.count, left); slot.count += t; left -= t; }
      for (let i = 0; i < out.inventory.length && left > 0; i++) if (!out.inventory[i]) { const t = Math.min(max, left); out.inventory[i] = { id: r.id, count: t }; left -= t; }
      if (left > 0) out.overflow.push({ id: r.id, count: left });
    }
    for (const kind of ['s', 'a']) {
      const defs = kind === 's' ? SkillDefs : AttributeDefs, src = SaveData._plain(data.xp) && SaveData._plain(data.xp[kind]) ? data.xp[kind] : {};
      for (const name of Object.keys(defs)) out.xp[kind][name] = N(src[name], 0, XP_TABLE[MAX_LEVEL] * 4, 0);
    }
    if (Array.isArray(data.maps)) for (const m of data.maps.slice(0, SaveData.MAX_MAPS)) if (SaveData._plain(m) && Number.isInteger(m.tx) && Number.isInteger(m.ty)) out.maps.push(m.kind === 'dungeon' && Number.isInteger(m.ring) && m.ring >= 0 && m.ring < Zones.size ? { key: 'cave' + m.ring, tx: m.tx, ty: m.ty, kind: 'dungeon', ring: m.ring } : { key: tileKey(m.tx, m.ty), tx: m.tx, ty: m.ty });
    if (SaveData._plain(data.book)) {
      for (const t of Array.isArray(data.book.types) ? data.book.types : []) if (AnimalDefs[t] && AnimalDefs[t].pony) out.book.types.push(t);
      if (SaveData._plain(data.book.leashed)) for (const t in data.book.leashed) if (AnimalDefs[t] && Number.isFinite(data.book.leashed[t])) out.book.leashed[t] = clamp(Math.floor(data.book.leashed[t]), 0, 1e6);
      for (const v of Array.isArray(data.book.variants) ? data.book.variants : []) if (Number.isInteger(v) && v >= 0 && v < PonyVariants.length) out.book.variants.push(v);
    }
    if (Array.isArray(data.pets)) for (const q of data.pets.slice(0, SaveData.MAX_PETS)) {
      if (!SaveData._plain(q) || !AnimalDefs[q.type] || !(AnimalDefs[q.type].pony || AnimalDefs[q.type].tameable)) continue;      // only things you can actually keep: a saved "pet" can never be a dragon
      const look = Array.isArray(q.look) && q.look.length >= 4 && q.look.every(Number.isInteger) ? q.look.slice(0, PonyGenes.LEN).map(v => Math.max(0, v)) : null;   // [coat, mane, mark, name, variant, rarity, traitSeed, ...genome]
      out.pets.push(Object.assign({ type: q.type, morph: typeof Morphs !== 'undefined' && Morphs.valid(q.type, q.morph) ? q.morph : undefined, away: q.away === true || undefined, outfit: SaveData._outfit(q.outfit), bows: typeof CareGames !== 'undefined' ? CareGames.cleanBows(q.bows) : undefined, mk: SaveData._mark(q.mk), cards: SaveData._cards(q.cards), pro: typeof Levels !== 'undefined' ? Levels.sanitizePro(q.pro) : undefined, main: q.main === true || undefined, level: I(q.level, 1, CONFIG.sim.levels.max, 1), xp: Number.isFinite(q.xp) ? N(q.xp, 0, 1e9, 0) : undefined, look, ped: Pedigree.fromSave(q.ped) || undefined, hpFraction: N(q.hpFraction, 0.05, 1, 1), x: N(q.x, -1e7, 1e7, NaN), y: N(q.y, -1e7, 1e7, NaN), friend: Friendship.decode(q.friend) }, SaveData._pack(q, look)));
    }
    out.friends = {};                                                                       // hearts with the villagers: { 'n_baker': [level, points] }
    if (SaveData._plain(data.friends)) for (const key of Object.keys(data.friends).slice(0, 40)) { const bond = Friendship.decode(data.friends[key]); if (/^n_[a-z_]+$/.test(key) && Npcs.has(key.slice(2)) && bond) out.friends[key] = bond; }
    return out;
  },

  /** Put a saved character into the seat `id` (which addPlayer has just created with a fresh starter pack). */
  importCharacter(server, id, data) {
    const c = SaveData.sanitizeCharacter(data), p = server.players[id];
    if (!c || !p) return false;
    if (c.cid) server.charIds[id] = c.cid;                                   // (an older save has none: it keeps the id it was just given and has one from its next save)
    server.inventories[id] = Inventory.fromJSON(c.inventory).openPurse(c.coins); server.inventoryRev[id]++;
    for (const k of Object.keys(p.gear)) delete p.gear[k];
    Object.assign(p.gear, c.gear);
    if (server.closetOf) { const cl = server.closetOf(id); for (const k of Object.keys(cl)) delete cl[k]; Object.assign(cl, c.closet); if (server._closetSeen) delete server._closetSeen[id]; }
    if (!c.toolSlots) Wardrobe.autoEquip(p.gear, server.inventories[id]);        // (an older save kept its tools in the belt: each goes into its tool slot)
    p.sel = c.sel; p.looted = c.looted; if (c.gifts && c.gifts.length) p.gifts = c.gifts.slice(); if (c.appearance) p.appearance = c.appearance;
    const ledger = server.progress.ensure(id); ledger.s = c.xp.s; ledger.a = c.xp.a; server.progress.rev[id] = (server.progress.rev[id] || 0) + 1;
    server._applyLevels(id, server.progress.levels(id));
    p.hp = Math.min(c.hp, p.maxHp); p.hunger = c.hunger; p.thirst = c.thirst;
    server.treasureMaps[id] = c.maps; server.treasureRev[id]++;
    server.posterCoins[id] = SaveData._poster(c.poster);
    server.leashLog[id] = Object.assign({}, c.book.leashed);
    server.everTamed[id] = Object.fromEntries(c.book.types.map(t => [t, true])); server.everVariants[id] = Object.fromEntries(c.book.variants.map(v => [v, true]));
    const spot = SaveData.safeSpot(server, c.x, c.y, p.slot);
    p.x = spot.x; p.y = spot.y; p.vx = p.vy = 0; p.ack = 0; server.map.ensureAround(p.x, p.y, SERVER_STREAM_RADIUS);
    const waiting = server.petsClaimed && server.petsClaimed[id];           // their ponies were already in the world, waiting for them (world save): the character's copies are older
    if (!waiting) { for (const a of Object.values(server.animals.animals)) if (a.owner === id) delete server.animals.animals[a.id]; for (const a of Object.values(server.animals.away)) if (a.owner === id) delete server.animals.away[a.id]; }      // the starter pony makes way for the real ones
    if (!waiting) for (const q of c.pets) {
      const at = SaveData.safeSpot(server, Number.isFinite(q.x) ? q.x : p.x + 1, Number.isFinite(q.y) ? q.y : p.y, p.slot);
      const pet = server.animals.release(q.type, at.x, at.y, id, undefined, { level: q.level, morph: q.morph || '', variant: q.look ? q.look[4] | 0 : 0 });
      if (q.look && AnimalDefs[q.type].pony) pet.look = q.look;
      if (q.ped) pet.ped = q.ped;
      pet.hp = Math.max(1, Math.round(pet.maxHp * q.hpFraction));
      if (q.friend) pet.friends[id] = q.friend;                                  // a pet remembers how fond of you it is
      if (Number.isFinite(q.xp)) pet.xp = q.xp;
      if (q.outfit) pet.outfit = q.outfit; if (q.bows) pet.bows = q.bows;
      if (q.mk) pet.mk = q.mk; if (q.cards && q.cards.length) pet.cards = q.cards.slice();
      if (q.pro) pet.pro = q.pro;
      if (q.main) pet.main = true;
      server._restorePack(pet, q);
      if (q.away && !q.main) server.animals.sendAway(pet.id);                  // (a known pony, away from the world)
    }
    server._ensureMainPony(id);
    const main = server._mainPonyOf(id);
    if (c.oldBag && main && !(main.bags || []).some(Boolean)) { server._ponyBags(main).bags[0] = CONFIG.sim.inventory.starterPonyBag; server._ponyBags(main); }   // (from before bags: a side pack for the main pony)
    server._stowOverflow(id, c.overflow);                                     // what the bag cannot hold: the main pony's pack, else the ground                                              // (an older save: its first pony becomes the main pony)
    server.friendship.restore(id, c.friends);
    server._updateCompanions();                                              // carry limit and pony buffs, straight away
    return true;
  }
};
