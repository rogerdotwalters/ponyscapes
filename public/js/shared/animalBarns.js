'use strict';
/* SHARED - ANIMAL KEEPING: the BARN (data/buildings/village_barn.js) with a Kennel, a Sheep Pen and a Pig Pen; the fenced PASTURE beside it (village.js `pasture`); and the
 * CRITTER HOUSE (data/buildings/critter_house.js) with its terrariums. Each of the three is a SITE with one CARETAKER slot.
 *
 *   You GATHER and DELIVER:  lasso a dog, a sheep, a goat or a pig and lead it in on the rope, then press the interact key beside a pen (or at the pasture's gate):
 *                            it goes in. Catch a butterfly, a lizard or a garden snake with the Bug Net (tool kind 'net': it goes into a jar in your bag), hold the
 *                            jar beside a terrarium and press the key: it is let go inside. A pen takes only its own kinds (furniture `pen`), up to its `cap`;
 *                            a terrarium holds one kind of critter at a time.
 *   The CARETAKER does the rest: choose one of your ponies at the site's Caretaker's Post (the pasture's: at its gate). It moves in, walks round the pens feeding
 *                            the animals, and every pen (and the pasture) with two grown animals of one kind, room to spare and a caretaker, has young: the
 *                            breeding bar fills over BREED seconds and a baby is born in the pen, its mother's owner's. Sheep give wool and goats milk into the
 *                            site's BIN (Collect, in the site's window). Without a caretaker nothing is fed, and nothing breeds or is made.
 *   The site's window (BarnUI) lists the pens and who is in them (Take out: a farm animal comes out on your rope, a critter back into its jar), the caretaker, and the bin.
 *
 * An animal in a pen is kept like a stalled pony: `a.stall` is its pen's key (stableSystem.js Stable.key: room grid and tile; the pasture's is 'pasture'), and it keeps to the
 * pen's box. A caretaker pony has `a.keeper` = its site's key (a room grid, or 'pasture'). The sites' state (server.barns: { <site>: { keeper, bin, breed: { <pen>: s }, make } })
 * is saved with the interiors; the clients see a summary in map.barns.
 * HABITATS: a terrarium or a tank (furniture `pen: { habitat, size }`) takes every critter whose `habitat` fits (Barns.kindsOf). TREATS (Barns.TREATS) fed at a pen make
 * it happy for TREAT_SECONDS: twice as fast at babies and the bin (server.barns[site].fed). */
const Barns = {
  REACH: 2.4,                                                // how close to a pen (tiles, from its edge) the key reaches it
  GATE_REACH: 2.2,                                           // ... to the pasture's gate
  POST_REACH: 2.2,                                           // ... to a Caretaker's Post
  BREED: { butterfly: 90, lizard: 120, garden_snake: 120, gecko: 120, chameleon: 150, anole: 110, skink: 120, crested_gecko: 140, corn_snake: 160, frog: 100, newt: 110, turtle: 200, axolotl: 160, gator: 240, chicken: 120, duck: 140 },  // seconds a pair takes to have young (with a caretaker)
  BREED_DEFAULT: 160,
  GROW_SECONDS: 300,                                         // how long the young stay small (as a foal: Stable.FOAL_SECONDS)
  PRODUCE: { sheep: { item: 'wool', every: 180 }, goat: { item: 'milk', every: 180 }, pig: { item: 'truffle', every: 300 }, chicken: { item: 'egg', every: 150 }, duck: { item: 'egg', every: 200 },
    lizard: { item: 'shed_skin', every: 400 }, gecko: { item: 'shed_skin', every: 400 }, chameleon: { item: 'shed_skin', every: 400 }, garden_snake: { item: 'shed_skin', every: 360 }, anole: { item: 'shed_skin', every: 420 }, skink: { item: 'shed_skin', every: 420 }, crested_gecko: { item: 'shed_skin', every: 420 }, corn_snake: { item: 'shed_skin', every: 360 } },   // what each animal gives into the bin, every so many seconds
  /** The treat each kind loves (data/items/materials.js `treat`): fed at its pen, the pen is happy for TREAT_SECONDS: babies and the bin come twice as fast. */
  TREATS: { dog: 'dog_biscuit', pig: 'veggie_mash', sheep: 'clover_cake', goat: 'clover_cake', chicken: 'chicken_scratch', duck: 'chicken_scratch', butterfly: 'flower_nectar',
    lizard: 'critter_chow', gecko: 'critter_chow', chameleon: 'critter_chow', garden_snake: 'critter_chow', anole: 'critter_chow', skink: 'critter_chow', crested_gecko: 'critter_chow', corn_snake: 'critter_chow', frog: 'pond_pellets', newt: 'pond_pellets', turtle: 'pond_pellets', axolotl: 'pond_pellets', gator: 'pond_pellets' },
  TREAT_SECONDS: 600,
  TANKS: ['', 'small', 'medium', 'large'],
  BIN_MAX: 40,
  YOUNG: { dog: 'puppy', pig: 'piglet', sheep: 'lamb', goat: 'kid', chicken: 'chick', duck: 'duckling', butterfly: 'young', lizard: 'hatchling', garden_snake: 'hatchling', gecko: 'hatchling',
    chameleon: 'hatchling', anole: 'hatchling', skink: 'hatchling', crested_gecko: 'hatchling', corn_snake: 'hatchling', frog: 'tadpole', newt: 'eft', turtle: 'hatchling', axolotl: 'young', gator: 'hatchling' },   // what the young are called (their name tag)
  PASTURE: 'pasture',
  PASTURE_KINDS: ['sheep', 'goat', 'pig', 'dog'],
  PASTURE_CAP: 10,
  /** The box an animal in the pasture keeps to. */
  pastureBox() { const P = Village.pasture; return { x0: P.x0, y0: P.y0, x1: P.x1, y1: P.y1 }; },
  /** Where you stand to use the pasture's gate (just outside it). */
  gateFront() { const g = Village.pasture.gate; return { x: g.tx + 0.5, y: g.ty + 1.35 }; },
  boxOfKey: key => (key === Barns.PASTURE ? Barns.pastureBox() : null),
  /** The barn-like building this room is (a site with `barn`), or null. */
  siteOfMap: map => (map && map.kind === 'room' && map.plan && map.plan.site && map.plan.site.def.barn ? map.plan.site : null),
  /** Every pen in a room's layout: [{ f, def }]. */
  pens(map) {
    const L = Barns.siteOfMap(map) && map.plan.layout;
    return L ? L.furniture.map(f => ({ f, def: FurnitureDefs.get(f.id) })).filter(e => e.def && e.def.pen) : [];
  },
  /** A pen's furniture from its key (a room pen), or null. */
  pieceOfKey(key) {
    const k = Stable.parseKey(key), plan = k && Grids.plan(k.grid);
    return plan && plan.layout ? plan.layout.furniture.find(f => f.x === k.x && f.y === k.y && (FurnitureDefs.get(f.id) || {}).pen) || null : null;
  },
  /** A creature's home: 'terrarium', { tank: size }, or null (a farm animal, or not kept at all). */
  habitatOf(type) { const h = (AnimalDefs[type] || {}).habitat; return h === 'terrarium' || h === 'closed' ? h : h && h.tank ? { tank: h.tank } : null; },
  /** A Terrarium Rack's six little boxes: [col, shelf] for slot 0..5 (two on each shelf, bottom shelf first). */
  RACK_SLOTS: [[0, 0], [1, 0], [0, 1], [1, 1], [0, 2], [1, 2]],
  /** Is this pen key a rack (its critters sit in their own little box, one each)? */
  isRack(key) { const f = key && key !== Barns.PASTURE && Barns.pieceOfKey(key), def = f && FurnitureDefs.get(f.id); return !!(def && def.pen && def.pen.rack); },
  /** Who a pen takes: its `kinds`, or (a terrarium or a tank, `habitat`) every critter that lives in one like it (cached per piece of furniture). */
  kindsOf(def) {
    if (!def || !def.pen) return [];
    if (def.pen.kinds) return def.pen.kinds;
    const C = Barns._kinds || (Barns._kinds = {});
    return C[def.id] || (C[def.id] = Object.keys(AnimalDefs).filter(t => { const h = Barns.habitatOf(t); return h && (def.pen.habitat === 'terrarium' || def.pen.habitat === 'closed' ? h === def.pen.habitat : def.pen.habitat === 'tank' && h.tank && h.tank <= (def.pen.size || 1)); }));
  },
  /** The rules of a pen key: { kinds, cap, one, name, habitat, size }. */
  rulesOf(key) {
    if (key === Barns.PASTURE) return { kinds: Barns.PASTURE_KINDS, cap: Barns.PASTURE_CAP, one: false, name: 'Pasture' };
    const f = Barns.pieceOfKey(key), def = f && FurnitureDefs.get(f.id);
    return def ? { kinds: Barns.kindsOf(def), cap: def.pen.cap, one: !!def.pen.one, name: def.name, habitat: def.pen.habitat || '', size: def.pen.size || 0 } : null;
  },
  /** Why a critter will not live here, in words (its habitat against the pen's), or '' if it is the habitat that fits. */
  habitatWhy(rules, type) {
    const h = Barns.habitatOf(type), name = ((AnimalDefs[type] || {}).name || 'animal').toLowerCase(), many = name.endsWith('s') ? name : name + 's';
    if (!h || !rules.habitat) return '';
    const Many = many[0].toUpperCase() + many.slice(1);
    if (h === 'closed' && rules.habitat !== 'closed') return `${Many} need a little closed terrarium: let it go on a Terrarium Rack`;
    if (h === 'terrarium' && rules.habitat === 'closed') return `${Many} need more room: let it go in a big terrarium`;
    if (h.tank && rules.habitat === 'closed') return `${Many} need water: let it go in a ${Barns.TANKS[h.tank]} tank${h.tank < 3 ? ' or bigger' : ''}`;
    if (h === 'terrarium' && rules.habitat === 'tank') return `${many[0].toUpperCase() + many.slice(1)} live in a dry terrarium, not in water`;
    if (h.tank && rules.habitat === 'terrarium') return `${many[0].toUpperCase() + many.slice(1)} need water: let it go in a ${Barns.TANKS[h.tank]} tank${h.tank < 3 ? ' or bigger' : ''}`;
    if (h.tank && h.tank > rules.size) return `This tank is too small: a ${name} needs a ${Barns.TANKS[h.tank]} tank${h.tank < 3 ? ' or bigger' : ''}`;
    return '';
  },
  /** The site a pen belongs to: its room grid, or 'pasture'. */
  siteOfPen: key => (key === Barns.PASTURE ? Barns.PASTURE : (Stable.parseKey(key) || {}).grid || ''),
  /** The pen keys of a site. */
  penKeysOf(site) {
    if (site === Barns.PASTURE) return [Barns.PASTURE];
    const plan = Grids.plan(site);
    return plan && plan.layout ? plan.layout.furniture.filter(f => (FurnitureDefs.get(f.id) || {}).pen).map(f => Stable.key(site, f)) : [];
  },
  siteName(site) { if (site === Barns.PASTURE) return 'Pasture'; const s = Grids.siteOf(site); return s ? s.def.name : 'Barn'; },
  /** Is this a site key we know? (a barn room's grid, or the pasture) */
  isSite(site) { if (site === Barns.PASTURE) return true; const s = typeof site === 'string' && /^room:\d{1,4}$/.test(site) && Grids.siteOf(site); return !!(s && s.def.barn); },
  /** The pens within reach of p in this room, nearest first. */
  pensNear(map, p) { return Barns.pens(map).map(e => Object.assign(e, { dist: Stable.rectDist(e.f, p) })).filter(e => e.dist <= Barns.REACH).sort((a, b) => a.dist - b.dist); },
  postNear(map, p) {
    const L = Barns.siteOfMap(map) && map.plan.layout;
    const f = L && L.furniture.find(g => (FurnitureDefs.get(g.id) || {}).keeper);
    return f && Stable.rectDist(f, p) <= Barns.POST_REACH ? { f, dist: Stable.rectDist(f, p) } : null;
  },
  /** Can this animal go into a pen with these rules, given who is in it now? Returns '' or why not. */
  refuse(rules, a, inside) {
    const name = (AnimalDefs[a.type] || {}).name || 'animal';
    if (!rules.kinds.includes(a.type)) return Barns.habitatWhy(rules, a.type) || `A ${name.toLowerCase()} does not go in the ${rules.name.toLowerCase()}`;
    if (inside.length >= rules.cap) return `The ${rules.name.toLowerCase()} is full (${rules.cap})`;
    if (rules.one && inside.length && inside.some(o => o.type !== a.type)) return `This ${rules.name.toLowerCase()} has ${AnimalDefs[inside[0].type].name.toLowerCase()}s in it: try another`;
    return '';
  },
  /** Animals that could be delivered by this player here: leashed animals of theirs on this grid, or the critter in the jar they hold. */
  deliverables(p, heldItemId, animals, selfId) {
    const held = heldItemId && ItemDefs[heldItemId] && ItemDefs[heldItemId].jar ? ItemDefs[heldItemId].creature : '';
    const led = Object.values(animals).filter(a => a.owner === selfId && a.leashed && !a.stall && !(AnimalDefs[a.type] || {}).pony && sameGrid(a, p));
    return { held, led };
  }
};

/* ---------------------------------------- the interact key ---------------------------------------- */
function findBarnSpot(map, p, heldItemId, animals = {}, selfId = p.id) {
  if (p.asleep) return null;
  const out = [];
  if (Barns.siteOfMap(map)) {
    const near = Barns.pensNear(map, p), post = Barns.postNear(map, p), d = Barns.deliverables(p, heldItemId, animals, selfId);
    const takes = e => { const k = Barns.kindsOf(e.def); return (d.held && k.includes(d.held)) || d.led.some(a => k.includes(a.type)); };
    const hit = near.find(takes) || near[0];                                                                // (the pen that takes what you bring, else the nearest)
    if (post && (!hit || (post.dist < hit.dist && !takes(hit)))) return { kind: 'barnPost', label: "Caretaker's Post", dist: post.dist, fx: post.f.x, fy: post.f.y };
    if (!hit) return null;
    const name = hit.def.name, kinds = Barns.kindsOf(hit.def), ld = d.led.find(a => kinds.includes(a.type));
    const treat = heldItemId && ItemDefs[heldItemId] && ItemDefs[heldItemId].treat ? ItemDefs[heldItemId].name.toLowerCase() : '';
    const put = d.held ? (kinds.includes(d.held) ? `Let the ${AnimalDefs[d.held].name.toLowerCase()} go in` : 'Let it go in') : ld ? `Put the ${AnimalDefs[ld.type].name.toLowerCase()} in` : treat ? `Give the ${treat}` : '';
    return { kind: 'pen', label: put ? `${name}: ${put}` : name, dist: hit.dist, fx: hit.f.x, fy: hit.f.y };
  }
  if (gridOf(p) || map.kind === 'room' || typeof Village === 'undefined' || !Village.pasture) return null;
  const g = Barns.gateFront(), dist = Math.hypot(g.x - p.x, g.y - p.y);
  if (dist > Barns.GATE_REACH) return null;
  const d = Barns.deliverables(p, heldItemId, animals, selfId), a = d.led.find(o => Barns.PASTURE_KINDS.includes(o.type));
  return { kind: 'pasture', label: a ? `Pasture: put the ${AnimalDefs[a.type].name.toLowerCase()} in` : 'Pasture', dist, tx: Village.pasture.gate.tx, ty: Village.pasture.gate.ty };
}
Interactions.extra.push(findBarnSpot);
InteractionHandlers.pen = (server, id, p, action) => server._penUse(id, p, Stable.key(gridOf(p), { x: action.fx, y: action.fy }));
InteractionHandlers.pasture = (server, id, p) => server._penUse(id, p, Barns.PASTURE);
InteractionHandlers.barnPost = (server, id, p) => server._barnMenu(id, gridOf(p));

/* ---------------------------------------- the Bug Net (tool kind 'net') ---------------------------------------- */
class NetHandler {
  constructor(deps) { Object.assign(this, deps); }
  find(p, tool) {
    let best = null;
    for (const a of Object.values(this.animals.animals)) {
      const def = AnimalDefs[a.type];
      if (!def || !def.net || a.owner || a.stall || a.game || !sameGrid(a, p)) continue;
      const d = Math.hypot(a.x - p.x, a.y - p.y);
      if (d <= tool.reach + def.radius && (!best || d < best.d)) best = { a, d };
    }
    if (!best) { this.emit({ type: 'notice', to: p.id, text: 'Swing the net right beside a butterfly, a lizard or a garden snake' }); return null; }
    return { ref: best.a.id, x: best.a.x, y: best.a.y };
  }
  isValid(p, target, tool) { const a = this.animals.animals[target.ref]; return !!a && !a.owner && Math.hypot(a.x - p.x, a.y - p.y) <= tool.reach + 0.8; }
  apply(id, target) {
    const a = this.animals.animals[target.ref], inv = this.getInventory(id), item = Morphs.itemOf(a.type, a.morph, true);
    if (!item) return;
    if (!inv.canAdd(item, 1)) { this.emit({ type: 'notice', to: id, text: 'Your bag is full' }); return; }
    const x = a.x, y = a.y;
    this.animals.pickup(a.id);
    inv.add(item, 1); this.markInventoryChanged(id);
    this.award(id, 'animal_friendship', 4);
    this.emit({ type: 'netted', to: id, x, y, animal: a.type });
    const what = Morphs.nameOf(a.type, a.morph).toLowerCase();
    this.emit({ type: 'notice', to: id, text: `Caught ${/^[aeiou]/.test(what) ? 'an' : 'a'} ${what}! Take it to the Critter House` });
  }
}

/* ---------------------------------------- the server ---------------------------------------- */
Object.assign(GameServer.prototype, {
  _barnState(site) { const B = this.barns || (this.barns = {}); return B[site] || (B[site] = { keeper: '', bin: {}, breed: {}, make: {} }); },
  /** The animals in a pen. */
  _penAnimals(key) { return Object.values(this.animals.animals).filter(a => a.stall === key); },
  /** Interact at a pen (or the pasture's gate): deliver what you bring, else open the site's window. */
  _penUse(id, p, key) {
    const rules = Barns.rulesOf(key), site = Barns.siteOfPen(key), inv = this.inventories[id];
    if (!rules) return;
    const inside = this._penAnimals(key), held = ItemDefs[p.held] && ItemDefs[p.held].jar ? ItemDefs[p.held].creature : '';
    if (held && (rules.kinds.includes(held) || (rules.habitat && Barns.habitatOf(held)))) {                // a critter in a jar: let it go inside (or say why it would not live here)
      const why = Barns.refuse(rules, { type: held }, inside);
      if (why) { this._notice(id, why); return; }
      if (!inv || inv.count(p.held) < 1) return;
      inv.remove(p.held, 1); this.inventoryRev[id]++;
      const f = Barns.pieceOfKey(key), grid = Barns.siteOfPen(key);
      const a = this.animals.release(held, f.x + f.w / 2, f.y + f.h / 2, id, undefined, { level: 1, grid, morph: ItemDefs[p.held].morph || '' });
      this._penIn(a, key);
      this._notice(id, `The ${Morphs.nameOf(held, a.morph).toLowerCase()} is in the ${rules.name.toLowerCase()}`);
      this._barnDirty = true; this._barnMenu(id, site, true);
      return;
    }
    if (ItemDefs[p.held] && ItemDefs[p.held].treat) { this._penTreat(id, p, key, inside); return; }      // a treat: the animals in here have a feast
    const led = Object.values(this.animals.animals).filter(a => a.owner === id && a.leashed && !a.stall && !AnimalDefs[a.type].pony && sameGrid(a, p) && rules.kinds.includes(a.type));
    if (led.length) {
      let n = 0, why = '';
      for (const a of led) { why = Barns.refuse(rules, a, inside); if (why) break; this._penIn(a, key); inside.push(a); n++; }
      if (n) this._notice(id, (n === 1 ? `The ${AnimalDefs[led[0].type].name.toLowerCase()} is in the ${rules.name.toLowerCase()}` : `${n} animals are in the ${rules.name.toLowerCase()}`) + (why ? `. ${why}` : ''));
      else if (why) this._notice(id, why);
      this._barnDirty = true; this._barnMenu(id, site, true);
      return;
    }
    this._barnMenu(id, site);
  },
  /** Give a treat at a pen: if its animals love it, the pen is happy for Barns.TREAT_SECONDS (with a caretaker, twice as fast at everything). */
  _penTreat(id, p, key, inside) {
    const item = p.held, inv = this.inventories[id], name = ItemDefs[item].name.toLowerCase(), S = this._barnState(Barns.siteOfPen(key));
    if (!inside.length) { this._notice(id, 'Nobody is in here to eat it yet'); return; }
    const fans = inside.filter(a => Barns.TREATS[a.type] === item);
    if (!fans.length) {
      const want = Barns.TREATS[inside[0].type];
      this._notice(id, `The ${AnimalDefs[inside[0].type].name.toLowerCase()}s do not want ${name}${want ? `: they love ${ItemDefs[want].name.toLowerCase()}` : ''}`);
      return;
    }
    if (!inv || inv.count(item) < 1) return;
    inv.remove(item, 1); this.inventoryRev[id]++;
    const fed = S.fed || (S.fed = {});
    fed[key] = Barns.TREAT_SECONDS;
    this._notice(id, `Yum! The ${AnimalDefs[fans[0].type].name.toLowerCase()}s love the ${name}` + (S.keeper ? '. They are extra happy for a while' : '. (A caretaker makes the most of it)'));
    this._barnDirty = true; this._barnMenu(id, Barns.siteOfPen(key), true);
  },
  /** Put an animal into a pen: it keeps to the pen's box from now on. */
  _penIn(a, key) {
    let box = Stable.boxOfKey(key);
    if (!box) return;
    const r = (AnimalDefs[a.type] || {}).radius || 0.3;
    let x = box.x0 + r + Math.random() * Math.max(0.01, box.x1 - box.x0 - 2 * r), y = box.y0 + r + Math.random() * Math.max(0.01, box.y1 - box.y0 - 2 * r);
    delete a.perch;
    if (Barns.isRack(key)) {                                                                            // a rack: its own little box on a shelf, and it stays in it
      const used = new Set(this._penAnimals(key).filter(o => o !== a).map(o => o.perch));
      const i = Math.max(0, Barns.RACK_SLOTS.findIndex((q, k) => !used.has(k + 1)));
      const f = Barns.pieceOfKey(key), [col] = Barns.RACK_SLOTS[i];
      a.perch = i + 1; x = f.x + col + 0.5; y = f.y + 0.5; box = { x0: x, y0: y, x1: x, y1: y };
    }
    if (this.animals.unleash && a.leashed) this.animals.unleash(a.id);
    Object.assign(a, { stall: key, stallAt: { x, y }, stallBox: box, x, y, vx: 0, vy: 0, leashed: false, follow: false, stay: false, roam: false, home: { x, y }, state: 'idle' });
    if (key === Barns.PASTURE) delete a.grid;
    delete a.ranch;
    this._petsMemo = null;
  },
  /** Take an animal out of its pen: a farm animal comes out on your rope, a critter goes back into its jar. */
  _penOut(id, a) {
    const p = this.players[id];
    if (!p || !a || !a.stall || a.owner !== id) return;
    const jar = Morphs.itemOf(a.type, a.morph, true), inv = this.inventories[id];
    if (jar) {
      if (!inv.canAdd(jar, 1)) { this._notice(id, 'Your bag is full'); return; }
      this.animals.pickup(a.id); inv.add(jar, 1); this.inventoryRev[id]++;
      this._notice(id, `The ${Morphs.nameOf(a.type, a.morph).toLowerCase()} is back in its jar`);
    } else {
      delete a.stall; delete a.stallAt; delete a.stallBox; delete a.perch;
      if (gridOf(p)) a.grid = gridOf(p); else delete a.grid;
      a.x = p.x + Math.cos(p.facing || 0) * 0.8; a.y = p.y + Math.sin(p.facing || 0) * 0.8; a.vx = a.vy = 0;
      a.leashed = true; a.home = { x: a.x, y: a.y }; a.state = 'idle';
      this._notice(id, `The ${AnimalDefs[a.type].name.toLowerCase()} comes out on your rope`);
    }
    this._petsMemo = null; this._barnDirty = true;
  },
  /** Ponies of yours that could be a caretaker. */
  _keeperCandidates(id) {
    return Object.values(this.animals.animals).filter(a => a.owner === id && AnimalDefs[a.type].pony && !a.main && !a.stall && !a.town && !a.keeper && !a.captor && !a.trial && !(a.foal > 0) && !a.party)
      .map(a => ({ id: a.id, name: Stable.nameOf(a), job: a.work ? WorkJobs[a.work.job].name : '' })).slice(0, 30);
  },
  /** Send a player the site's window. `quiet`: only if it is open already (after something changed). */
  _barnMenu(id, site, quiet) {
    if (!Barns.isSite(site)) return;
    this._barnSync();
    this.pendingEvents.push({ type: 'barnMenu', to: id, site, quiet: !!quiet, name: Barns.siteName(site), ponies: this._keeperCandidates(id) });
  },
  /** The site's window: { site, act: 'keeper' (animal) | 'unkeeper' | 'out' (animal) | 'collect' }. */
  _barnCmd(id, cmd) {
    const p = this.players[id], site = cmd && cmd.site;
    if (!p || !Barns.isSite(site)) return;
    const near = site === Barns.PASTURE ? !gridOf(p) && Math.hypot(Barns.gateFront().x - p.x, Barns.gateFront().y - p.y) < 6 : gridOf(p) === site;
    if (!near) { this._notice(id, site === Barns.PASTURE ? 'Go to the pasture gate first' : `Go into the ${Barns.siteName(site)} first`); return; }
    const S = this._barnState(site), A = typeof cmd.animal === 'string' ? this.animals.animals[cmd.animal] : null;
    if (cmd.act === 'keeper' && A) this._keeperSet(id, site, A);
    else if (cmd.act === 'unkeeper') { const k = this.animals.animals[S.keeper]; if (k && (k.owner === id || id === this.hostId || !this.hostId)) this._keeperOff(k); }
    else if (cmd.act === 'out' && A && Barns.siteOfPen(A.stall || '') === site) this._penOut(id, A);
    else if (cmd.act === 'collect') {
      const inv = this.inventories[id]; let got = 0;
      for (const [item, n] of Object.entries(S.bin)) { let k = 0; while (k < n && inv.canAdd(item, 1)) { inv.add(item, 1); k++; } got += k; if (k >= n) delete S.bin[item]; else S.bin[item] = n - k; }
      if (got) { this.inventoryRev[id]++; this._notice(id, `You collected ${got} from the bin`); } else this._notice(id, Object.keys(S.bin).length ? 'Your bag is full' : 'The bin is empty');
    }
    this._barnDirty = true; this._barnMenu(id, site, true);
  },
  /** Make a pony of yours the site's caretaker: it moves in and looks after the animals. */
  _keeperSet(id, site, a) {
    if (a.owner !== id || !AnimalDefs[a.type].pony) return;
    const why = a.main ? 'is your main pony: pick another' : a.stall ? 'is in the stable: take it out first' : a.town ? 'lives in a town' : a.foal > 0 ? 'is too young' : a.keeper ? 'already looks after animals' : a.party ? 'is at a party' : '';
    if (why) { this._notice(id, `${Stable.nameOf(a)} ${why}`); return; }
    const S = this._barnState(site), old = this.animals.animals[S.keeper];
    if (old) this._keeperOff(old);
    if (a.work) { this._workRelease(a); delete a.work; }
    if (this.animals.unleash && a.leashed) this.animals.unleash(a.id);
    const at = this._keeperHome(site);
    a.keeper = site; a.follow = false; a.stay = false; a.leashed = false; a.roam = false;
    if (site === Barns.PASTURE) delete a.grid; else a.grid = site;
    a.x = at.x; a.y = at.y; a.vx = a.vy = 0; a.home = { x: at.x, y: at.y }; a.state = 'idle'; a.nav = null;
    S.keeper = a.id; this._petsMemo = null; this._barnDirty = true;
    this._notice(id, `${Stable.nameOf(a)} is the ${Barns.siteName(site)}'s caretaker now: it feeds the animals and looks after the young`);
    if (this._ponySay) this._ponySay(a, 'job', true);
  },
  _keeperOff(a) {
    if (a.keeper === 'farmstand' && this._standOff) { this._standOff(a); return; }
    const site = a.keeper, S = site && this._barnState(site);
    if (S && S.keeper === a.id) S.keeper = '';
    delete a.keeper; a._kt = null;
    if (site && site !== Barns.PASTURE) {                                                                  // out of the door, beside it
      const s = Grids.siteOf(site); delete a.grid;
      if (s) { const f = BuildingSites.doorFront(s); a.x = f.x + 0.6; a.y = f.y + 0.4; }
    }
    a.home = { x: a.x, y: a.y }; a.state = 'idle'; a.vx = a.vy = 0;
    this._petsMemo = null; this._barnDirty = true;
    if (a.owner) this._notice(a.owner, `${Stable.nameOf(a)} stopped being a caretaker`);
  },
  /** Where a caretaker stands when it has nothing to do: beside the post, or inside the pasture's gate. */
  _keeperHome(site) {
    if (site === Barns.PASTURE) { const g = Village.pasture.gate; return { x: g.tx + 0.5, y: g.ty - 0.9 }; }
    const plan = Grids.plan(site), f = plan && plan.layout && plan.layout.furniture.find(g => (FurnitureDefs.get(g.id) || {}).keeper);
    return f ? { x: f.x + f.w / 2, y: f.y + f.h + 0.7 } : { x: plan.layout.exit[0] + 0.5, y: plan.layout.exit[1] - 1.5 };
  },
  /** A caretaker that a player can see: walks from pen to pen, stops to feed each, back to its post. (animalSystem._thinkPet) */
  keeperThink(a, def, dt) {
    a.hurt = false;
    if (a.keeper === 'farmstand' && this._standThink) { this._standThink(a, def, dt); return; }      // (the farm stand's seller: farmStand.js)
    const site = a.keeper, S = (this.barns || {})[site];
    if (!S || S.keeper !== a.id) { this._keeperOff(a); return; }
    const k = a._kt || (a._kt = { i: 0, t: 0, at: null });
    if (k.t > 0) { k.t -= dt; a.state = 'idle'; this.animals._steerAlong(a, 0, 0, 0); return; }
    if (!k.at) {
      const pens = Barns.penKeysOf(site).filter(key => this._penAnimals(key).length), stops = pens.map(key => {
        if (key === Barns.PASTURE) { const b = Barns.pastureBox(); return { x: b.x0 + 0.8 + Math.random() * (b.x1 - b.x0 - 1.6), y: b.y0 + 0.8 + Math.random() * (b.y1 - b.y0 - 1.6) }; }
        const f = Barns.pieceOfKey(key); return { x: f.x + f.w / 2, y: f.y + f.h + 0.55 };
      });
      stops.push(this._keeperHome(site));
      k.at = stops[k.i % stops.length]; k.i++;
    }
    const got = this._workWalk(a, def, k.at.x, k.at.y, 0.25, dt);
    if (got !== false) { k.at = null; k.t = 2.5 + Math.random() * 2; a.facing = -Math.PI / 2; }
  },
  /** Once a second: every site with a caretaker feeds its animals, breeds its pairs and fills its bin. */
  _barnTick() {
    if (this.tick % secondsToTicks(1)) return;
    const B = this.barns || {};
    for (const site of Object.keys(B)) {
      const S = B[site], keeper = this.animals.animals[S.keeper];
      if (S.keeper && (!keeper || keeper.keeper !== site)) { S.keeper = ''; this._barnDirty = true; }
      if (!S.keeper) continue;
      for (const key of Barns.penKeysOf(site)) {
        const inside = this._penAnimals(key), rules = Barns.rulesOf(key), fed = S.fed && S.fed[key] > 0, step = fed ? 2 : 1;
        if (inside.some(a => !a.perch) && Barns.isRack(key)) for (const a of inside) if (!a.perch) this._penIn(a, key);   // (back from a save: each into its own little box)
        if (fed && --S.fed[key] <= 0) { delete S.fed[key]; this._barnDirty = true; }
        for (const a of inside) {
          if (a.foal > 0) a.foal = Math.max(0, a.foal - 1);                                                // the young grow up
          const P = Barns.PRODUCE[a.type];
          if (P && !(a.foal > 0)) {
            const m = S.make[a.id] = (S.make[a.id] || 0) + step;
            if (m >= P.every) { S.make[a.id] = 0; if (Object.values(S.bin).reduce((n, c) => n + c, 0) < Barns.BIN_MAX) { S.bin[P.item] = (S.bin[P.item] || 0) + 1; this._barnDirty = true; } }
          }
        }
        const pair = this._penPair(inside, rules);
        if (!pair) { if (S.breed[key]) { delete S.breed[key]; this._barnDirty = true; } continue; }
        const need = Barns.BREED[pair.type] || Barns.BREED_DEFAULT, t = (S.breed[key] || 0) + step;
        if ((Math.floor(t * 10 / need)) !== Math.floor((t - step) * 10 / need)) this._barnDirty = true;
        if (t < need) { S.breed[key] = t; continue; }
        delete S.breed[key];
        this._penBirth(key, pair);
      }
    }
    S_MAKE_GC(B, this.animals.animals);
    if (this._barnDirty) this._barnSync();
    if (this._standTick) this._standTick();                                                                // (the farm stand sells, farmStand.js)
  },
  /** Any two grown animals of one kind, with room for a baby: { type, mum, dad } (the two parents) or null. */
  _penPair(inside, rules) {
    if (!rules || inside.length >= rules.cap) return null;
    for (const type of new Set(inside.map(a => a.type))) {
      const grown = inside.filter(a => a.type === type && !(a.foal > 0));
      if (grown.length >= 2) return { type, mum: grown[0], dad: grown[1] };
    }
    return null;
  },
  _penBirth(key, pair) {
    const mum = pair.mum, box = Stable.boxOfKey(key);
    if (!box) return;
    const look = Morphs.child(mum.type, mum.morph || '', (pair.dad && pair.dad.morph) || '', this.rng ? () => this.rng() : Math.random);   // its colour: one parent's, or now and then a mutation (morphs.js)
    const kid = this.animals.release(mum.type, mum.x, mum.y, mum.owner, undefined, { level: 1, morph: look.morph, grid: key === Barns.PASTURE ? '' : Barns.siteOfPen(key) });
    this._penIn(kid, key);
    kid.foal = Barns.GROW_SECONDS;
    if (mum.owner) {
      if (this._remember) this._remember(mum.owner, kid);
      const what = Morphs.nameOf(kid.type, kid.morph).toLowerCase(), where = Barns.rulesOf(key).name.toLowerCase();
      this._notice(mum.owner, look.mutated ? `A rare ${what} was born in the ${where}! A mutation!` : `A baby ${what} was born in the ${where}!`);
    }
    this.pendingEvents.push({ type: 'born', x: kid.x, y: kid.y, grid: gridOf(kid), animal: kid.type, morph: kid.morph || '', mutated: look.mutated || undefined });
    this._barnDirty = true;
  },
  /** What the clients see of every site (map.barns): { <site>: { name, keeper: { id, name, owner }, bin, pens: [{ key, name, kinds, cap, n, breed (0-100), animals: [{ id, type, morph, young, owner }] }] } }. */
  _barnSync() {
    const out = {}, sites = new Set(Object.keys(this.barns || {}));
    for (const a of Object.values(this.animals.animals)) if (a.stall && Barns.rulesOf(a.stall) && (a.stall === Barns.PASTURE || Barns.pieceOfKey(a.stall))) sites.add(Barns.siteOfPen(a.stall));
    for (const site of sites) {
      if (!Barns.isSite(site)) continue;
      const S = this._barnState(site), k = this.animals.animals[S.keeper];
      const pens = Barns.penKeysOf(site).map(key => {
        const r = Barns.rulesOf(key), inside = this._penAnimals(key), pair = S.breed[key] ? this._penPair(inside, r) : null;
        const want = inside.length ? Barns.TREATS[inside[0].type] || '' : '';
        return { key, name: r.name, kinds: r.kinds, cap: r.cap, n: inside.length, habitat: r.habitat || '', size: r.size || 0, treat: want, fed: S.fed && S.fed[key] > 0 ? Math.ceil(S.fed[key] / 60) : 0, breed: pair ? Math.floor(S.breed[key] * 10 / (Barns.BREED[pair.type] || Barns.BREED_DEFAULT)) * 10 : 0,
          animals: inside.slice(0, 12).map(a => ({ id: a.id, type: a.type, morph: a.morph || '', young: a.foal > 0 ? 1 : 0, owner: a.owner || '' })) };
      });
      out[site] = { name: Barns.siteName(site), keeper: k ? { id: k.id, name: Stable.nameOf(k), owner: k.owner || '' } : null, bin: Object.assign({}, S.bin), pens };
    }
    const json = JSON.stringify(out);
    if (json !== this._barnJson) { this._barnJson = json; this.map.barns = Object.keys(out).length ? out : null; this.stockRev++; }
    this._barnDirty = false;
  },
  /** For the save (with the interiors): the sites' caretakers, bins and breeding. */
  _barnExport() {
    const out = {};
    for (const [site, S] of Object.entries(this.barns || {})) if (Barns.isSite(site)) out[site] = { bin: Object.assign({}, S.bin), breed: Object.assign({}, S.breed), fed: Object.assign({}, S.fed || {}) };
    return Object.keys(out).length ? out : undefined;
  },
  _barnRestore(state) {
    if (!state || typeof state !== 'object') return;
    for (const [site, s] of Object.entries(state)) {
      if (!Barns.isSite(site) || !s || typeof s !== 'object') continue;
      const S = this._barnState(site);
      for (const [item, n] of Object.entries(s.bin || {})) if (ItemDefs[item] && Number.isInteger(n) && n > 0) S.bin[item] = Math.min(n, Barns.BIN_MAX);
      for (const [key, t] of Object.entries(s.breed || {})) if (typeof key === 'string' && key.length < 60 && Number.isFinite(t) && t >= 0) S.breed[key] = Math.min(t, 1000);
      for (const [key, t] of Object.entries(s.fed || {})) if (typeof key === 'string' && key.length < 60 && Number.isFinite(t) && t > 0) (S.fed || (S.fed = {}))[key] = Math.min(Math.round(t), Barns.TREAT_SECONDS);
    }
    this._barnDirty = true;
  },
  /** A caretaker pony restored from the save takes its slot back. */
  _barnAdopt(a) {
    if (a.keeper === 'farmstand' && this._standAdopt) { this._standAdopt(a); return; }
    if (!a.keeper || !Barns.isSite(a.keeper)) { delete a.keeper; return; }
    const S = this._barnState(a.keeper), old = this.animals.animals[S.keeper];
    if (old && old !== a && old.keeper === a.keeper) { delete a.keeper; return; }
    S.keeper = a.id; this._barnDirty = true;
  }
});
/** Forget the production counters of animals that are gone (cheap: only when the counters outnumber the animals). */
function S_MAKE_GC(B, animals) {
  for (const S of Object.values(B)) { const ids = Object.keys(S.make); if (ids.length > 50) for (const id of ids) if (!animals[id] || !animals[id].stall) delete S.make[id]; }
}
