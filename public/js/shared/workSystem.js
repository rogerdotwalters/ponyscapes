'use strict';
/* SHARED - pony jobs and the town's building projects.
 *
 *   JOBS      one of your ponies is given a job where it stands (the Town window, or a tap on the pony): that spot is its WORK SITE.
 *               wood    fells trees round the site, hauls the logs to a wood stockpile
 *               gather  picks berries, apples, stones and clay, hauls them to the stockpile for each (food goes to a Granary)
 *               farm    looks after the fields round the site: harvests into the Granary, waters, clears, loosens, digs, plants seeds
 *                       taken from the Granary (only what grows this season) and covers them
 *               build   carries what a building project needs from the stockpiles to it (sawing planks from logs, twisting rope from string, baking bricks from clay when there are none), then builds it
 *             A worker sleeps at night (21:00 - 6:30) at its site. Out of every player's sight it is not walked about: it does one piece of
 *             work every WORK_OFFSCREEN seconds instead, so a town keeps going while you are away.
 *   PROJECTS  a blueprint laid on the ground (the Town window's Build tab): map.projects[tileKey] = { type, tx, ty, need, have, work, workNeed }.
 *             `need` is the building's recipe; it is filled by builder ponies (from the stockpiles near it) or by you (Deliver), then built.
 *             When done it becomes a real building, as if placed from your bag. Projects travel with the stockpiles (stockRev, the save).
 *
 * State on a pony: a.work = { job, x, y, st (what it is doing, in words), bag: { item: n }, tgt, phase, t }. */
const WORK_RADIUS = 14, TOWN_WORK_RADIUS = 26, WORK_BAD_SECONDS = 45, WORK_BAG = 6, WORK_OFFSCREEN = 15, WORK_ACT = 1.4, WORK_SPEED = 1.7;
const WorkJobs = Object.freeze({
  wood:   Object.freeze({ id: 'wood',   name: 'Woodcutter', icon: '\u{1FA93}', verb: 'Chopping wood' }),
  gather: Object.freeze({ id: 'gather', name: 'Gatherer',   icon: '\u{1F9FA}', verb: 'Gathering' }),
  apples: Object.freeze({ id: 'apples', name: 'Apple Picker', icon: '\u{1F34E}', verb: 'Picking apples' }),             // only apple trees (the orchards too): into the Granary
  rocks:  Object.freeze({ id: 'rocks',  name: 'Rock Gatherer', icon: '\u{1FAA8}', verb: 'Gathering rocks' }),           // only stones and clay: into the stone and clay stockpiles
  farm:   Object.freeze({ id: 'farm',   name: 'Farmer',     icon: '\u{1F955}', verb: 'Farming' }),
  build:  Object.freeze({ id: 'build',  name: 'Builder',    icon: '\u{1F528}', verb: 'Building' }),
  guard:  Object.freeze({ id: 'guard',  name: 'Guard',      icon: '\u{1F6E1}\uFE0F', verb: 'On watch' }),               // keeps watch at its post all night and charges raiding bats (raidSystem.js)
  helper: Object.freeze({ id: 'helper', name: 'Helper',     icon: '\u{1F9ED}', verb: 'Helping out' }),                   // does whatever the town needs most (_helperOrder): building, the fields, then food or wood
  balloons: Object.freeze({ id: 'balloons', name: 'Balloon Maker', icon: '\u{1F388}', verb: 'Making balloons' }),        // string and dye from the Craft Stockpile into balloons (a party puts them up: partySystem.js)
  sew:    Object.freeze({ id: 'sew',    name: 'Dressmaker', icon: '\u{1F9F5}', verb: 'Sewing a dress' }),
  weather: Object.freeze({ id: 'weather', name: 'Weather Pony', icon: '\u{1F327}\uFE0F', verb: 'Bringing rain', wings: true }),     // pegasi only: rain clouds over the town's fields (ponyFlavour.js)
  ranch:  Object.freeze({ id: 'ranch',  name: 'Rancher',    icon: '\u{1F411}', verb: 'Tending the animals' }),               // feeds the town's livestock, collects eggs, wool and milk, herds strays home (townRanch.js)
  craft:  Object.freeze({ id: 'craft',  name: 'Artisan',    icon: '\u{1F6E0}\uFE0F', verb: 'Working at the workshop' })     // works the town's Sawmill, Bakery, Cider Mill and Workshop queues (workshopSystem.js)                    // wool, string and a dye from the Craft Stockpile into a dress                    // does whatever the town needs most (_helperOrder): building, the fields, then food or wood
});
const GATHER_KINDS = ['bush', 'stone', 'clay', 'apple_tree'];
/** What each gathering job picks: a Gatherer anything ripe, an Apple Picker apples, a Rock Gatherer stones and clay. */
const GATHER_BY = { gather: GATHER_KINDS, apples: ['apple_tree'], rocks: ['stone', 'clay'] };
/** What a Builder makes itself at the stockpiles when a project lacks it and the piles hold none: { what it needs, how many, how many it makes }. */
const BUILD_MAKES = { plank: ['log', 1, 2], rope: ['string', 3, 1], brick: ['clay', 2, 2] };
const MAKER_GOES = 4;                                                       // goes at the workbench for one batch of balloons or one dress
/** What the town's makers make from the Craft Stockpile (plan: { use: [[item, n]...], make, n }, or why not, in words). */
const Makers = {
  /** The cutie marks of the ponies born for a maker's job: balloons for a Balloon Maker, gems or a sparkle for a Dressmaker. */
  TALENT: { balloons: ['balloons', 'sprinkles', 'note'], sew: ['gems', 'sparkle', 'flower'] },
  talented(a, job) {
    const marks = Makers.TALENT[job] || [], own = typeof PonyVariantTable !== 'undefined' && a.type && PonyVariantTable.get(a.type.replace(/^pony_/, ''));   // (a legend: its kind's own mark)
    if (own && own.legend) return marks.includes(own.marks[0]);
    if (a.mk) return marks.includes(a.mk);                                     // (an earned cutie mark, or a blank flank: ponyFlavour.js)
    try { return marks.includes(PonyLook.describe(a.look).mark); } catch (e) { return false; }
  },
  BALLOONS_ENOUGH: 40, DRESSES_ENOUGH: 8,
  DYE_DRESS: Object.freeze({ dye_pink: 'dress_tutu', dye_blue: 'dress_party', dye_green: 'dress_flower', dye_purple: 'dress_gala', dye_black: 'garb_suit', dye_red: 'dress_ball', dye_yellow: 'dress_sun' }),
  plan(job, supply) {
    if (job === 'balloons') {
      if (supply.count('balloon') >= Makers.BALLOONS_ENOUGH) return 'Plenty of balloons';
      if (supply.count('string') < 1) return 'Needs string in the Craft Stockpile';
      const dye = Object.keys(ItemDefs).find(i => ItemDefs[i].dye && supply.count(i) > 0);
      return dye ? { use: [['string', 1], [dye, 1]], make: 'balloon', n: 5 } : { use: [['string', 1]], make: 'balloon', n: 2 };     // (a dye makes a bigger, brighter batch)
    }
    const dresses = Object.keys(ItemDefs).filter(i => ItemDefs[i].equip && ItemDefs[i].equip.slot === 'outfit').reduce((n, i) => n + supply.count(i), 0);
    if (dresses >= Makers.DRESSES_ENOUGH) return 'The town has plenty of dresses';
    if (supply.count('wool') < 3 || supply.count('string') < 2) return 'Needs wool and string in the Craft Stockpile';
    const dye = Object.keys(Makers.DYE_DRESS).find(d => supply.count(d) > 0 && (Makers.DYE_DRESS[d] !== 'dress_gala' || supply.count('wool') >= 6));
    const make = dye ? Makers.DYE_DRESS[dye] : 'dress_sun', wool = make === 'dress_gala' || make === 'dress_ball' ? 6 : 3;
    return { use: [['wool', wool], ['string', 2]].concat(dye ? [[dye, 1]] : []), make, n: 1 };
  }
};

const Projects = {
  /** Buildings a project can be: stations with a recipe (a barn, a stable, a stockpile, a crafting table...). */
  types() {
    return Object.keys(StructureDefs).filter(t => StructureDefs[t].layer === 'station' && RecipeDefs['make_' + t] && RecipeDefs['make_' + t].ingredients && RecipeDefs['make_' + t].ingredients.length);
  },
  needOf(type) { const out = {}; for (const i of RecipeDefs['make_' + baseType(type)].ingredients) out[i.item] = (out[i.item] || 0) + i.count; return out; },
  workNeedOf(need) { return Math.max(8, Math.round(Object.values(need).reduce((n, c) => n + c, 0) * 0.6)); },
  create(type, tx, ty) { const need = Projects.needOf(type); return { type, tx, ty, need, have: {}, work: 0, workNeed: Projects.workNeedOf(need) }; },
  /** What it still lacks: { item: n }. */
  missing(p) { const out = {}; for (const [item, n] of Object.entries(p.need)) { const m = n - (p.have[item] || 0); if (m > 0) out[item] = m; } return out; },
  stocked: p => !Object.keys(Projects.missing(p)).length,
  done: p => Projects.stocked(p) && p.work >= p.workNeed,
  /** 0..1 overall: half for the goods, half for the work. */
  progress(p) {
    const total = Object.values(p.need).reduce((n, c) => n + c, 0) || 1, got = Object.entries(p.need).reduce((n, [i, c]) => n + Math.min(c, p.have[i] || 0), 0);
    return 0.5 * got / total + 0.5 * Math.min(1, p.work / p.workNeed);
  },
  /** Tiles it covers. */
  tiles(p) { const s = StructureDefs[p.type].size || [1, 1], out = []; for (let y = 0; y < s[1]; y++) for (let x = 0; x < s[0]; x++) out.push([p.tx + x, p.ty + y]); return out; },
  overlaps(map, type, tx, ty) {
    const mine = new Set(Projects.tiles({ type, tx, ty }).map(([x, y]) => x + ',' + y));
    return Object.values(map.projects || {}).some(p => Projects.tiles(p).some(([x, y]) => mine.has(x + ',' + y)));
  },
  list(map, from = null) {
    return Object.entries(map.projects || {}).map(([key, p]) => Object.assign({ key, name: StructureDefs[p.type].name, missing: Projects.missing(p), progress: Projects.progress(p), dist: from ? Math.hypot(p.tx + 0.5 - from.x, p.ty + 0.5 - from.y) : 0 }, p))
      .sort((a, b) => a.dist - b.dist);
  },
  /** A saved project, cleaned (or null). */
  sanitize(q) {
    if (!q || typeof q !== 'object' || !Number.isInteger(q.tx) || !Number.isInteger(q.ty) || !StructureDefs[q.type] || !Projects.types().includes(baseType(q.type))) return null;   // (a turned blueprint too)
    const p = Projects.create(q.type, q.tx, q.ty);
    for (const item of Object.keys(p.need)) if (q.have && Number.isFinite(q.have[item])) p.have[item] = Math.max(0, Math.min(p.need[item], Math.round(q.have[item])));
    p.work = Number.isFinite(q.work) ? Math.max(0, Math.min(p.workNeed, q.work)) : 0;
    if (q.fixed) p.fixed = true;                                                              // (the Apple Kingdom's repairs: townSystem.js)
    if (q.repair) p.repair = true;
    return p;
  }
};

Object.assign(GameServer.prototype, {
  /* ------------------------------------------------ jobs ------------------------------------------------ */
  /** Give one of your ponies a job (or none: cmd.job ''): { animal, job }. Its work site is where it stands. */
  _ponyJob(id, cmd) {
    const a = cmd && typeof cmd.animal === 'string' ? this.animals.animals[cmd.animal] : null;
    if (!a || a.owner !== id || !AnimalDefs[a.type].pony || a.captor || a.trial) return;
    const name = Stable.nameOf(a);
    if (!cmd.job) { if (a.work) { this._workRelease(a); delete a.work; a.home = { x: a.x, y: a.y }; a.state = 'idle'; this._notice(id, `${name} stopped working`); } this._petsMemo = null; return; }
    const job = WorkJobs[cmd.job];
    if (!job) return;
    const stage = typeof Life !== 'undefined' && Number.isFinite(a.born) ? Life.stageOf(a, this.tick) : null;
    if (stage && !Life.canWork(stage.id)) { this._notice(id, stage.id === 'elder' ? `${name} has retired and does not work any more` : `${name} is too young to work`); return; }
    if (job.wings && !AnimalDefs[a.type].wings) { this._notice(id, `Only a pegasus can be a ${job.name}`); return; }
    if (a.stall) { this._notice(id, `${name} is in the stable: take it out first`); return; }
    if (gridOf(a)) { this._notice(id, `${name} can only work outdoors`); return; }
    if (a.main) { this._notice(id, `${name} is your main pony and goes where you go: pick another pony to work`); return; }
    this._workRelease(a);
    a.work = { job: job.id, x: a.x, y: a.y, st: 'Looking for work', bag: {}, tgt: null, phase: 'seek', t: 0 };
    a.follow = false; a.stay = false; a.leashed = false; a.roam = false;
    const town = a.town && job.id !== 'guard' && this._ensureTowns()[a.town.id];
    this._notice(id, `${name} is a ${job.name.toLowerCase()} now: ` + (town ? `it works all over ${town.name}` : job.id === 'guard' ? 'it keeps watch here' : 'it works round this spot (move it into a town to work all over the town)'));
    this._ponySay(a, 'job', true);
    this._petsMemo = null;
  },
  _workRes() { return this.workRes || (this.workRes = {}); },
  /** Seconds for one piece of work: slower camping without a bed, faster or slower with the town's happiness (townOrders.js Mood.speed). */
  _workPace(a) {
    const info = a.town && this.map.townInfo && this.map.townInfo[a.town.id], speed = info && typeof Mood !== 'undefined' ? Mood.speed(info.happy) : 1;
    return WORK_ACT * (a.town && !a.town.house ? CAMP_SLOW : 1) / speed / (this._flavourSpeed ? this._flavourSpeed(a) : 1) / (typeof Levels !== 'undefined' && a.work ? Levels.speed(a, a.work.job) : 1) / (this._needsPace ? this._needsPace(a) : 1);   // (and a hungry pony is slow: townNeeds.js)   // (a cutie mark that suits the job, a best friend at work: ponyFlavour.js)
  },
  _workRelease(a) { const w = a.work; if (w && w.tgt && this._workRes()[w.tgt.k] === a.id) delete this._workRes()[w.tgt.k]; if (w) w.tgt = null; },
  _workSay(a, st) { if (a.work.st !== st) { a.work.st = st; this._petsMemo = null; } },
  _workNight() { const h = DayCycle.hourAt(this.tick); return h >= 21 || h < 6.5; },
  /** Where a pony works: { x, y, r, range }. A town pony works all over its town (the job goes where the town is); any other pony (and a guard, at its
   *  post) round the spot where it got the job. `range`: how far its stockpiles may be. */
  _workSite(a) {
    const w = a.work, t = a.town && w.job !== 'guard' && this._ensureTowns()[a.town.id];
    if (t) return { x: t.x, y: t.y, r: Math.min(TOWN_WORK_RADIUS, t.r), range: Math.max(TOWN_RANGE, t.r), town: t };
    return { x: w.x, y: w.y, r: WORK_RADIUS, range: TOWN_RANGE, town: null };
  },
  /** The job a pony is doing this moment (a Helper picks one each time it looks for work). */
  _jobNow: w => ((w.job === 'helper' || w.job === 'farm') && w.cur) || w.job,                 // (a Farmer with nothing to grow helps out: townFarm.js)
  /** Stockpiles serving a work site that can take this item: keys, nearest first. */
  _workPilesFor(w, item) {
    const map = this.map, bat = k => ({ bat: 0, silo: 1 })[Stockpiles.resourceAt(map, k)] ?? 2;         // (apples go to a Fruit Bat Trough first: keep it full and the bats stay away)
    return Stockpiles.keysNear(map, w.x, w.y, w.range || TOWN_RANGE).filter(k => Stockpiles.takes(Stockpiles.resourceAt(map, k), item) && Stockpiles.capacity(map, k) > Stockpiles.total(map.stockpiles[k]))
      .sort((p, q) => (bat(p) - bat(q)) || Math.hypot(keyTileX(p) - w.x, keyTileY(p) - w.y) - Math.hypot(keyTileX(q) - w.x, keyTileY(q) - w.y));
  },
  _bagCount: w => Object.values(w.bag).reduce((n, c) => n + c, 0),

  /** Find the next thing to do at the site: { k, x, y, kind, ... } or a reason in words. A Helper tries the jobs in the order the town needs them. */
  _workFind(a) {
    const w = a.work, S = this._workSite(a);
    if (w.bad) for (const k in w.bad) if (w.bad[k] <= this.tick) delete w.bad[k];
    if (w.job === 'farm') {                                                                          // (winter with no Greenhouse: a town Farmer does what a Helper would, townFarm.js)
      const t = this._workFindAs(a, 'farm', S);
      if (typeof t !== 'string' || !S.town || !this._farmIdle || !this._farmIdle(S.town)) { w.cur = ''; return t; }
      for (const job of this._helperOrder(S).filter(j => j !== 'farm')) { const o = this._workFindAs(a, job, S); if (typeof o !== 'string') { w.cur = job; return o; } }
      w.cur = ''; return 'Nothing grows in winter: build a Greenhouse';
    }
    if (w.job !== 'helper') return this._workFindAs(a, w.job, S);
    for (const job of this._helperOrder(S)) { const t = this._workFindAs(a, job, S); if (typeof t !== 'string') { w.cur = job; return t; } }
    w.cur = ''; return 'Nothing needs doing right now';
  },
  /** What a Helper does first: building when a project can go on, then the fields, then whichever of food and wood the town has less of in store. */
  _helperOrder(S) {
    const stored = r => Stockpiles.keysNear(this.map, S.x, S.y, S.range).filter(k => Stockpiles.resourceAt(this.map, k) === r).reduce((n, k) => n + Stockpiles.total(this.map.stockpiles[k]), 0);
    const first = this._orderJobs && S.town ? this._orderJobs(S.town) : [];                    // (what the town's orders still want comes first: townOrders.js)
    return first.concat(['build', 'farm'].concat(stored('produce') <= stored('wood') ? ['gather', 'wood'] : ['wood', 'gather']).filter(j => !first.includes(j)));
  },
  _workFindAs(a, job, S) {
    const w = a.work, res = this._workRes(), map = this.map, R = S.r, cx = Math.floor(S.x), cy = Math.floor(S.y);
    const free = k => (!res[k] || res[k] === a.id || !this.animals.animals[res[k]]) && !(w.bad && w.bad[k] > this.tick);     // (not taken by another pony, and not a place it could not reach just now)
    let best = null, bestD = Infinity;
    const consider = (t, d) => { if (d < bestD && free(t.k)) { best = t; bestD = d; } };
    const home = (x, y) => S.town ? Math.hypot(x - S.x, y - S.y) * 0.4 : 0;                   // (a gatherer favours what grows near the town and its stockpiles: shorter hauls)
    if (job === 'guard') return LightSources.isDark(this.tick) ? 'On watch for bats' : 'Standing guard';
    if (job === 'craft') return this._craftFind ? this._craftFind(a, free) : 'Idle';
    if (job === 'ranch') return this._ranchFind ? this._ranchFind(a, S, free) : 'Idle';                    // (townRanch.js)
    if (job === 'weather') return this._weatherFind ? this._weatherFind(a, S, free) : 'Idle';                 // (ponyFlavour.js)                       // (workshopSystem.js)
    if (job === 'balloons' || job === 'sew') {                                                       // a maker works at the Craft Stockpile: what can it make from what is there?
      const piles = Stockpiles.keysNear(map, S.x, S.y, S.range).filter(k => Stockpiles.resourceAt(map, k) === 'craft');
      if (!piles.length) return 'No Craft Stockpile nearby';
      const supply = new StockSupply(map, piles), plan = Makers.plan(job, supply);
      if (typeof plan === 'string') return plan;
      const k = piles.find(q => Stockpiles.capacity(map, q) > Stockpiles.total(map.stockpiles[q]));
      if (k === undefined) return 'The Craft Stockpile is full';
      return { k: 'c' + k + ':' + a.id, ...this._pileStand(k, a), kind: 'craft', pile: k, piles, make: job };
    }
    if (job === 'wood' || GATHER_BY[job]) {
      for (const RR of [R, Math.min(40, Math.round(R * 1.6))]) {                                        // (nothing left near the town: look farther out before giving up)
      if (best) break;
      for (let ty = cy - RR; ty <= cy + RR; ty++) for (let tx = cx - RR; tx <= cx + RR; tx++) {
        const q = (tx - cx) ** 2 + (ty - cy) ** 2;
        if (q > RR * RR || (RR !== R && q <= R * R)) continue;
        const prop = map.propAt(tx, ty);
        if (!prop) continue;
        const d = Math.hypot(prop.x - a.x, prop.y - a.y) + home(prop.x, prop.y);
        if (job === 'wood') { if (prop.t === 'tree' && prop.alive && !prop.forage) consider({ k: 't' + tx + ',' + ty, x: prop.x, y: prop.y, r: prop.r || 0.4, tx, ty, kind: 'tree' }, d); }
        else {
          const kind = ForageDefs[forageKind(prop)] ? forageKind(prop) : '';
          if (!GATHER_BY[job].includes(kind) || !prop.ripe || !prop.drop || !this._workPilesFor(S, prop.drop).length) continue;
          consider({ k: 'g' + tx + ',' + ty, x: prop.x, y: prop.y, r: 0.4, tx, ty, kind }, d);
        }
      }
      }
      return best || (job === 'wood' ? 'No trees nearby' : job === 'apples' ? 'No ripe apples nearby' : job === 'rocks' ? 'No rocks nearby' : 'Nothing ripe nearby');
    }
    if (job === 'farm') {
      const today = this._today(), season = Seasons.at(this.tick).index, gKeys = Stockpiles.keysNear(map, S.x, S.y, S.range).filter(k => Stockpiles.resourceAt(map, k) === 'produce');
      const granary = gKeys.length ? new StockSupply(map, gKeys) : null, room = this._workPilesFor(S, 'apple').length > 0;
      const seed = granary && Object.keys(ItemDefs).find(i => ItemDefs[i].seed && granary.count(i) > 0 && Farming.inSeason(ItemDefs[i].seed, season));
      const anySeed = granary && Object.keys(ItemDefs).find(i => ItemDefs[i].seed && granary.count(i) > 0);
      const glass = typeof TownFarm !== 'undefined' ? TownFarm.greenhouses(map) : [];               // (fields under glass grow anything, any season: townFarm.js)
      const RANK = { harvest: 0, water: 1, cover: 2, plant: 3, clear: 4, dig: 5, till: 6 };
      for (const [key, field] of Object.entries(map.farm || {})) {
        if (!Farming.isKey(key)) continue;
        const [tx, ty] = key.slice(1).split(',').map(Number);
        if (Math.hypot(tx + 0.5 - S.x, ty + 0.5 - S.y) > R) continue;
        const under = glass.length && TownFarm.sheltered(glass, tx, ty);
        const fseed = (S.town && this._farmSeedFor && this._farmSeedFor(S.town, key, granary)) || (under ? anySeed : seed);   // (the town's plan for this field first)
        field.cells.forEach((plot, i) => {
          let op = '';
          if (plot.c && Farming.ripe(plot)) op = room ? 'harvest' : '';
          else if (plot.c && plot.dead) op = 'clear';
          else if (plot.c && plot.w !== today) op = 'water';
          else if (plot.c && !plot.v) op = 'cover';
          else if (!plot.c && plot.h) op = fseed ? 'plant' : '';
          else if (!plot.c && plot.u) op = fseed ? 'till' : '';
          else if (!plot.c) op = fseed ? 'dig' : '';
          if (!op) return;
          const x = tx + (i % 3 + 0.5) / 3, y = ty + (Math.floor(i / 3) + 0.5) / 3;
          consider({ k: 'f' + tx + ',' + ty + ':' + i, x, y, r: 0.2, tx, ty, i, op, seed: fseed, kind: 'plot' }, RANK[op] * 100 + Math.hypot(x - a.x, y - a.y));
        });
      }
      return best || (Object.keys(map.farm || {}).some(k => Farming.isKey(k)) ? (granary ? 'The fields are tended' : 'No Granary nearby') : 'No fields nearby: till some soil');
    }
    if (job === 'build') {
      for (const [key, p] of Object.entries(map.projects || {})) {
        if (Math.hypot(p.tx + 0.5 - S.x, p.ty + 0.5 - S.y) > R + 4) continue;
        const piles = Stockpiles.keysNear(map, p.tx + 0.5, p.ty + 0.5, S.town ? S.range + 4 : TOWN_RANGE), supply = new StockSupply(map, piles), lack = Projects.missing(p);
        const item = Object.keys(lack).find(i => supply.count(i) > 0);
        const size = StructureDefs[p.type].size || [1, 1], px = p.tx + size[0] / 2, py = p.ty + size[1] / 2;
        if (item) { const from = piles.find(k => (map.stockpiles[k].items[item] || 0) > 0); consider({ k: 'p' + key + ':' + item, ...this._pileStand(from, a), project: key, item, pile: from, px, py, pr: Math.max(size[0], size[1]) / 2 + 0.3, kind: 'fetch' }, Math.hypot(px - a.x, py - a.y)); }
        else if (!Projects.stocked(p)) {                                      // none of it in store: make some from what is (logs into planks, string into rope, clay into bricks)
          const make = Object.keys(lack).find(i => BUILD_MAKES[i] && supply.count(BUILD_MAKES[i][0]) >= BUILD_MAKES[i][1]);
          if (make) { const raw = BUILD_MAKES[make][0], from = piles.find(k => (map.stockpiles[k].items[raw] || 0) >= BUILD_MAKES[make][1]); consider({ k: 'm' + key + ':' + make, ...this._pileStand(from, a), project: key, item: make, pile: from, piles, kind: 'make' }, Math.hypot(px - a.x, py - a.y) + 1); }
        }
        else if (Projects.stocked(p)) consider({ k: 'b' + key, x: px, y: py, r: Math.max(size[0], size[1]) / 2 + 0.3, project: key, kind: 'build', shared: true }, Math.hypot(px - a.x, py - a.y));
      }
      if (best && best.shared) delete res[best.k];                           // (several builders may build the same thing)
      return best || (Object.keys(map.projects || {}).length ? 'Waiting for materials' : 'No building projects nearby');
    }
    return 'Idle';
  },

  /** The work itself, done at the target: returns true when this target is finished. `offscreen` does it all at once. */
  _workDo(a, t, offscreen) {
    const w = a.work, map = this.map;
    if (t.kind === 'tree') {
      const tree = treeAt(map, t.tx, t.ty);
      if (!tree || !tree.alive) return true;
      const { felled } = this.trees.damage(t.tx, t.ty, offscreen ? tree.hp : 1);
      if (!offscreen) this.pendingEvents.push({ type: 'chop', key: tileKey(t.tx, t.ty), x: tree.x, y: tree.y });
      if (felled) { w.bag.log = (w.bag.log || 0) + this.trees.rollLogCount(); if (!offscreen) this.pendingEvents.push({ type: 'fell', key: tileKey(t.tx, t.ty), x: tree.x, y: tree.y, side: tree.x > a.x ? 1 : -1 }); }
      return felled;
    }
    if (t.kind === 'apple_tree' || GATHER_KINDS.includes(t.kind)) {
      const prop = forageAt(map, t.tx, t.ty);
      if (!prop || !prop.ripe) return true;
      w.bag[prop.drop] = (w.bag[prop.drop] || 0) + this.forage.rollYield(prop);
      this.forage.pick(t.tx, t.ty, prop);
      if (!offscreen) this.pendingEvents.push({ type: 'pick', prop: t.kind, key: tileKey(t.tx, t.ty), x: prop.x, y: prop.y });
      return true;
    }
    if (t.kind === 'plot') {
      const field = Farming.fieldAt(map, t.tx, t.ty), plot = field && field.cells[t.i], today = this._today();
      if (!plot) return true;
      const ev = type => { if (!offscreen) this.pendingEvents.push({ type, x: t.x, y: t.y }); };
      if (t.op === 'harvest' && Farming.ripe(plot)) {
        const crop = Crops.get(plot.c), item = crop.produce || crop.id, [lo, hi] = crop.yield || [1, 1];
        w.bag[item] = (w.bag[item] || 0) + lo + Math.floor(this.rng() * (hi - lo + 1));
        const S0 = this._workSite(a);
        if (this.rng() < 0.35 || (S0.town && this._farmKeepSeed && this._farmKeepSeed(S0.town, crop.id))) w.bag['seed_' + crop.id] = (w.bag['seed_' + crop.id] || 0) + 1;
        if (crop.regrow) plot.d = Math.max(0, Farming.growDays(plot.c) - crop.regrow); else { plot.c = ''; plot.d = 0; plot.v = 0; plot.h = 0; plot.u = 1; }
        if (!offscreen) this.pendingEvents.push({ type: 'harvested', x: t.x, y: t.y, color: crop.colors.crop });
      } else if (t.op === 'water' && plot.c && plot.w !== today) { plot.w = today; field.idle = 0; ev('watered'); }
      else if (t.op === 'clear' && plot.dead) { plot.c = ''; plot.d = 0; plot.dead = false; plot.v = 0; plot.h = 0; plot.u = 1; ev('till'); }
      else if (t.op === 'cover' && plot.c && !plot.v) { plot.v = 1; ev('planted'); }
      else if (t.op === 'till' && !plot.c && plot.u) { plot.u = 0; ev('till'); }
      else if (t.op === 'dig' && !plot.c && !plot.u && !plot.h) { plot.h = 1; ev('till'); }
      else if (t.op === 'plant' && !plot.c && plot.h) {
        const S = this._workSite(a), supply = new StockSupply(map, Stockpiles.keysNear(map, S.x, S.y, S.range));
        if (supply.take(t.seed, 1)) { plot.c = ItemDefs[t.seed].seed; plot.d = 0; plot.dead = false; plot.v = 0; field.idle = 0; this.stockRev++; ev('planted'); }
      }
      this._farmChanged();
      return true;
    }
    if (t.kind === 'workshop') return this._craftDo(a, t, offscreen);
    if (t.kind === 'rain') return this._weatherDo(a, t, offscreen);
    if (t.kind === 'ranch') return this._ranchDo(a, t, offscreen);                                    // a Rancher at an animal (townRanch.js)                                    // a Weather pony's rain cloud (ponyFlavour.js)                                // an Artisan at a workshop (workshopSystem.js)
    if (t.kind === 'craft') {                                                                        // a few goes at the workbench, then it is made (all at once out of sight)
      const goes = Makers.talented(a, t.make) ? MAKER_GOES / 2 : MAKER_GOES;                       // (a pony born for it, by its cutie mark, works twice as fast)
      w.craft = (w.craft || 0) + (offscreen ? goes : 1);
      if (w.craft < goes) { if (!offscreen) this.pendingEvents.push({ type: 'chop', key: 'craft' + t.pile, x: t.x, y: t.y }); return false; }
      w.craft = 0;
      const supply = new StockSupply(map, t.piles), plan = Makers.plan(t.make, supply);
      if (typeof plan === 'string') return true;
      for (const [item, n] of plan.use) supply.take(item, n);
      supply.put(plan.make, plan.n);
      this.stockRev++; a.xp = (a.xp || 0) + 1; if (this._proGain) this._proGain(a, 2);          // (a profession level: craftLevels.js)
      if (!offscreen) this.pendingEvents.push({ type: 'pick', prop: 'craft', key: 'craft' + t.pile, x: t.x, y: t.y });
      return true;
    }
    const p = (map.projects || {})[t.project];
    if (!p) return true;
    if (t.kind === 'fetch') {                                                  // (at the stockpile: load up, then carry it to the project)
      const lack = Projects.missing(p)[t.item] || 0, pile = map.stockpiles[t.pile], n = Math.min(lack, (pile && pile.items[t.item]) || 0, 10);
      if (n > 0) { pile.items[t.item] -= n; if (pile.items[t.item] <= 0) delete pile.items[t.item]; w.bag[t.item] = (w.bag[t.item] || 0) + n; w.carryTo = t.project; this.stockRev++; }
      return true;
    }
    if (t.kind === 'make') {                                                   // a few goes, then a batch: up to 5 lots, never more than the project lacks
      w.craft = (w.craft || 0) + (offscreen ? MAKER_GOES : 1);
      if (w.craft < MAKER_GOES) { if (!offscreen) this.pendingEvents.push({ type: 'chop', key: 'make' + t.pile, x: t.x, y: t.y }); return false; }
      w.craft = 0;
      const [raw, per, out] = BUILD_MAKES[t.item], supply = new StockSupply(map, t.piles), lack = Projects.missing(p)[t.item] || 0;
      const lots = Math.min(5, Math.ceil(lack / out), Math.floor(supply.count(raw) / per));
      if (lots > 0) { supply.take(raw, lots * per); const left = supply.put(t.item, lots * out); if (left) w.bag[t.item] = (w.bag[t.item] || 0) + left; this.stockRev++; }
      return true;
    }
    if (t.kind === 'build') { p.work = Math.min(p.workNeed, p.work + (offscreen ? 4 : 1)); this.stockRev++; if (this._proGain) this._proGain(a, offscreen ? 4 : 1); if (!offscreen) this.pendingEvents.push({ type: 'chop', key: 'proj' + t.project, x: t.x, y: t.y }); this._projectCheck(t.project); return Projects.done(p) || !(t.project in map.projects); }
    return true;
  },
  /** Empty the bag: into the stockpiles near the site (or a project being supplied). Returns what would not fit. */
  _workUnload(a) {
    const w = a.work, map = this.map;
    if (w.carryTo && map.projects && map.projects[w.carryTo]) {
      const p = map.projects[w.carryTo];
      for (const [item, n] of Object.entries(w.bag)) { const lack = Projects.missing(p)[item] || 0, t = Math.min(lack, n); if (t) { p.have[item] = (p.have[item] || 0) + t; w.bag[item] -= t; } }
      this.stockRev++;
    }
    w.carryTo = null;
    for (const [item, n] of Object.entries(w.bag)) {
      if (n <= 0) { delete w.bag[item]; continue; }
      const left = new StockSupply(map, this._workPilesFor(this._workSite(a), item)).put(item, n);
      if (left < n) { this.stockRev++; if (this._townDelivered) this._townDelivered(a, item, n - left); if (this._proGain) this._proGain(a, n - left); }     // (the day's report and the town's tasks: townOrders.js)
      if (left) w.bag[item] = left; else delete w.bag[item];
    }
    return this._bagCount(w);
  },
  /** With a part-full bag: is the next job so much farther than the stockpile that it should unload first? */
  _workHaulFirst(a, t) {
    const at = this._workDropPoint(a);
    if (!at || !t || typeof t !== 'object') return false;
    const toJob = Math.hypot(t.x - a.x, t.y - a.y), toPile = Math.hypot(at.x - a.x, at.y - a.y), pileToJob = Math.hypot(t.x - at.x, t.y - at.y);
    return toPile + pileToJob < toJob + 4 || toJob > 12;                                             // (the pile is on the way, or the next job is a long walk off)
  },
  /** Where to carry the bag: the project being supplied, else the stockpile for the first item. */
  _workDropPoint(a) {
    const w = a.work;
    if (w.carryTo && this.map.projects && this.map.projects[w.carryTo]) { const p = this.map.projects[w.carryTo], s = StructureDefs[p.type].size || [1, 1]; return { x: p.tx + s[0] / 2, y: p.ty + s[1] / 2, r: Math.max(s[0], s[1]) / 2 + 0.3 }; }
    const S = this._workSite(a);
    for (const item of Object.keys(w.bag)) { const k = this._workPilesFor(S, item)[0]; if (k) return this._pileStand(k, a); }
    return null;
  },

  /** Walk toward (x, y): true once within `r`. */
  /** Where a pony stands to use a stockpile: beside it on its nearest open side (a pile walled in on some sides is only reached from the others). */
  _pileStand(k, a) {
    const tx = keyTileX(k), ty = keyTileY(k), map = this.map;
    let best = null, bd = Infinity;
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const x = tx + dx + 0.5, y = ty + dy + 0.5, b = map.built[tileKey(tx + dx, ty + dy)];
      if (map.isSolid(tx + dx, ty + dy) || isWaterTile(map.tile(tx + dx, ty + dy)) || (b && Object.keys(b).length) || circleBlocked(map, x, y, 0.3)) continue;
      const d = Math.hypot(x - a.x, y - a.y);
      if (d < bd) { bd = d; best = { x: tx + 0.5 + dx * 0.75, y: ty + 0.5 + dy * 0.75, r: 0.35 }; }
    }
    return best || { x: tx + 0.5, y: ty + 0.5, r: 1.0 };
  },
  _workWalk(a, def, x, y, r, dt) {
    const dx = x - a.x, dy = y - a.y, d = Math.hypot(dx, dy);
    if (d <= r + (def.radius || 0.4) + 0.25) { this.animals._steerAlong(a, 0, 0, 0); a.facing = Math.atan2(dy, dx); a.stuckT = 0; return true; }
    const moving = Math.hypot(a.vx, a.vy) > 0.3;
    a.stuckT = moving ? 0 : (a.stuckT || 0) + dt;
    const W = a.work || (a._walk || (a._walk = {}));                          // (a town pony going home has no job)
    const goal = x.toFixed(1) + ',' + y.toFixed(1);                             // (getting no closer counts as stuck too: sliding round a wall of stockpiles, say)
    if (W.goal !== goal || d < W.best - 0.4) { if (W.goal !== goal) W.stuck = 0; W.goal = goal; W.best = d; W.bestT = 0; } else W.bestT = (W.bestT || 0) + dt;
    if (W.bestT > 3) { W.bestT = 0; W.best = d; a.nav = null; a.stuckT = 1; }
    if (!a.nav && d > 3 && (W.losAt || 0) <= this.tick) {                                             // (a wall or a house between it and the goal: ask for a way round now, not once it is stuck)
      W.losAt = this.tick + secondsToTicks(1);
      if (!lineClear(this.animals.mapOf(a), a.x, a.y, x, y, Math.min(0.3, def.radius || 0.3))) this.animals.crowd.requestPath(a, x, y);
    }
    if (a.stuckT > 0.8 && !a.nav) { this.animals.crowd.requestPath(a, x, y); a.stuckT = 0; W.stuck = (W.stuck || 0) + 1; }
    if (W.stuck > 6) { W.stuck = 0; return null; }                  // (cannot get there: give it up)
    a.state = 'wander'; this.animals._steerAlong(a, dx, dy, def.wanderSpeed * WORK_SPEED * (a.runF || 1));   // (runF: racing or chasing bunnies at a town event)
    return false;
  },

  /** One tick of a working pony that a player can see (called by AnimalSystem._thinkPet). */
  _workThink(a, def, dt) {
    const w = a.work;
    w.seen = this.tick; a.hurt = false;
    const job = WorkJobs[this._jobNow(w)] || WorkJobs[w.job];
    if (this._workNight() && w.job !== 'guard') {                              // bedtime: home to the site and sleep (a guard keeps watch all night)
      this._workRelease(a);
      if (this._workWalk(a, def, w.x, w.y, 1, dt) !== false) { a.state = 'idle'; this._workSay(a, 'Sleeping'); }
      else this._workSay(a, 'Going to bed');
      return;
    }
    if (w.phase === 'haul') {
      let at = w.dropT > this.tick ? w.drop : null;                                                    // (looked up once a second, not every tick: every stockpile is weighed)
      if (!at) { at = this._workDropPoint(a); w.drop = at; w.dropT = this.tick + secondsToTicks(1); }
      if (!at) { this._workSay(a, 'No stockpile with room nearby'); w.bag = {}; w.carryTo = null; w.phase = 'seek'; return; }
      const got = this._workWalk(a, def, at.x, at.y, at.r, dt);
      this._workSay(a, w.carryTo ? 'Carrying materials' : 'Hauling to the stockpile');
      if (got === null) { w.phase = 'seek'; return; }
      if (got) { w.dropT = 0; if (this._workUnload(a) && !this._workDropPoint(a)) w.bag = {}; if (!this._bagCount(w)) w.phase = 'seek'; }
      return;
    }
    if (w.phase === 'seek' || !w.tgt) {
      w.t -= dt;
      if (w.t > 0) { this.animals._steerAlong(a, 0, 0, 0); a.state = 'idle'; return; }
      if (this._bagCount(w) >= WORK_BAG || (this._bagCount(w) && (w.carryTo || this._jobNow(w) === 'farm' || this._jobNow(w) === 'ranch'))) { w.phase = 'haul'; w.dropT = 0; return; }
      const t = this._workFind(a);
      if (this._bagCount(w) && (typeof t === 'string' || this._workHaulFirst(a, t))) { w.phase = 'haul'; w.dropT = 0; return; }   // (nothing near to add to the bag, or the stockpile is on the way: unload first)
      if (typeof t === 'string') {                                              // nothing to do: wait a bit near the site
        this._workSay(a, t); w.t = 3;
        const rest = a.town && a.home && w.job !== 'guard' ? a.home : w;            // (a town pony with nothing to do waits by its home)
        if (Math.hypot(rest.x - a.x, rest.y - a.y) > 3) this._workWalk(a, def, rest.x, rest.y, 2, dt);
        else { a.state = 'idle'; this.animals._steerAlong(a, 0, 0, 0); }
        return;
      }
      this._workRelease(a); w.tgt = t; this._workRes()[t.k] = a.id; w.phase = 'go'; w.stuck = 0;
    }
    const t = w.tgt;
    if (w.phase === 'go') {
      const got = this._workWalk(a, def, t.x, t.y, t.r, dt);
      this._workSay(a, t.kind === 'fetch' ? 'Fetching ' + (ItemDefs[t.item] || {}).name : t.kind === 'plot' ? 'Off to the field' : t.kind === 'ranch' ? { herd: 'Herding a stray home', collect: 'Collecting produce', feed: 'Feeding the animals' }[t.op] : job.verb);
      if (got === null) { (w.bad || (w.bad = {}))[t.k] = this.tick + secondsToTicks(WORK_BAD_SECONDS); this._workRelease(a); w.phase = 'seek'; w.t = 0.5; return; }   // (it cannot get there: try something else for a while)
      if (got) { w.phase = 'act'; w.t = this._workPace(a); }
      return;
    }
    if (w.phase === 'act') {
      a.state = 'idle'; this.animals._steerAlong(a, 0, 0, 0); a.facing = Math.atan2(t.y - a.y, t.x - a.x);
      this._workSay(a, t.kind === 'plot' ? { harvest: 'Harvesting', water: 'Watering', clear: 'Clearing a plot', cover: 'Covering seeds', till: 'Loosening soil', dig: 'Digging', plant: 'Planting' }[t.op] : t.kind === 'build' ? 'Building ' + StructureDefs[(this.map.projects[t.project] || { type: 'barn' }).type].name : job.verb);
      w.t -= dt;
      if (w.t > 0) return;
      w.t = this._workPace(a);                                                   // (a pony with no bed is tired: townSystem.js; a happy town works faster: townOrders.js)
      const finished = this._workDo(a, t, false);
      if (!finished) return;
      this._workRelease(a); w.phase = 'seek'; w.t = 0.3;
      if (this._bagCount(w) >= WORK_BAG || w.carryTo || (this._bagCount(w) && (this._jobNow(w) === 'farm' || this._jobNow(w) === 'ranch'))) w.phase = 'haul'; w.dropT = 0;
      a.xp = (a.xp || 0) + 1;
    }
  },

  /** Workers nobody can see: one piece of work every WORK_OFFSCREEN seconds, delivered at once. */
  _workTick() {
    if (this.tick % secondsToTicks(1)) return;
    const every = secondsToTicks(WORK_OFFSCREEN);
    for (const a of Object.values(this.animals.animals)) {
      const w = a.work;
      if (!w || !a.owner || a.stall || a.rider || a.leashed || a.party || a.trade) continue;
      if (this.tick - (w.seen || 0) < secondsToTicks(2)) continue;            // (it is being walked about: _workThink)
      if (this.tick - (w.cycle || 0) < every * this._workPace(a) / WORK_ACT) continue;
      w.cycle = this.tick;
      if (this._workNight() && w.job !== 'guard') { this._workSay(a, 'Sleeping'); if (a.town && a.town.house && Towns.home(this.map, a.town.house)) a.inside = a.town.house; continue; }
      if (a.inside) { const h = Towns.home(this.map, a.inside); delete a.inside; if (h) { a.x = h.doorX; a.y = h.doorY; } }
      const off = this._lifeOff && this._lifeOff(a);
      if (off) { this._workRelease(a); this._workSay(a, Life.label(off)); continue; }                  // (out of its work hours: townLife.js)
      this._workRelease(a);
      const t = this._workFind(a), S = this._workSite(a);
      if (typeof t === 'string') { this._workSay(a, t); continue; }
      if (t.kind === 'fetch') { this._workDo(a, t, true); this._workUnload(a); }
      else { this._workDo(a, t, true); this._workUnload(a); }
      if (this._bagCount(w) && !this._workDropPoint(a)) w.bag = {};
      a.x = clamp(t.x, S.x - S.r, S.x + S.r); a.y = clamp(t.y + 0.8, S.y - S.r, S.y + S.r);   // (it is found where it last worked)
      this._workSay(a, WorkJobs[this._jobNow(w)].verb);
    }
  },

  /* ------------------------------------------------ projects ------------------------------------------------ */
  /** Lay a blueprint: { structure, tx, ty, facing ('s' or 'e': which face its door is on) }. Any player may, on the overworld, where the building could stand. */
  _townBuild(id, cmd) {
    const p = this.players[id];
    if (!p || !cmd || gridOf(p) || !Projects.types().includes(cmd.structure) || !Number.isInteger(cmd.tx) || !Number.isInteger(cmd.ty)) return;
    cmd = Object.assign({}, cmd, { structure: turnedType(cmd.structure, cmd.facing) });
    if (Math.hypot(cmd.tx + 0.5 - p.x, cmd.ty + 0.5 - p.y) > 12) { this._notice(id, 'Walk closer to where it should go'); return; }
    if (Object.keys(this.map.projects || {}).length >= 12) { this._notice(id, 'Finish some building projects first'); return; }
    const check = BuildSystem.canPlace(this.map, cmd.tx, cmd.ty, 'c', [], null, cmd.structure);
    if (!check.ok) { this._notice(id, check.reason); return; }
    if (Projects.overlaps(this.map, cmd.structure, cmd.tx, cmd.ty)) { this._notice(id, 'Another project is in the way'); return; }
    const need = StructureDefs[cmd.structure].tier || 0, town = Towns.at(this.map, cmd.tx + 0.5, cmd.ty + 0.5), info = town && (this.map.townInfo || {})[town.id];
    if (need && (!info || info.tier < need)) { this._notice(id, `A ${StructureDefs[cmd.structure].name} needs a town that is a ${TownTiers[need].name} (${TownTiers[need].residents} ponies living there)`); return; }
    (this.map.projects || (this.map.projects = {}))[tileKey(cmd.tx, cmd.ty)] = Object.assign(Projects.create(cmd.structure, cmd.tx, cmd.ty), { by: id });
    this.stockRev++;
    this._notice(id, `${StructureDefs[cmd.structure].name} planned: builder ponies will fetch what it needs from the stockpiles`);
    this.pendingEvents.push({ type: 'built', tx: cmd.tx, ty: cmd.ty, side: 'c', by: id });
  },
  /** Move or turn a blueprint: { key, tx, ty, facing }. Only while nothing has been brought to it or built on it. */
  _townMovePlan(id, cmd) {
    const p = this.players[id], proj = cmd && (this.map.projects || {})[cmd.key];
    if (!p || !proj || !Number.isInteger(cmd.tx) || !Number.isInteger(cmd.ty)) return;
    if (proj.fixed) { this._notice(id, `The ${StructureDefs[proj.type].name} is the town's own: it stays where it is`); return; }
    if (Object.values(proj.have || {}).some(n => n > 0) || proj.work > 0) { this._notice(id, 'The builders have started on it: it can no longer be moved'); return; }
    const type = turnedType(proj.type, cmd.facing || (StructureDefs[proj.type].facing || 's'));
    if (Math.hypot(cmd.tx + 0.5 - p.x, cmd.ty + 0.5 - p.y) > 14) { this._notice(id, 'Walk closer to where it should go'); return; }
    const was = this.map.projects[cmd.key]; delete this.map.projects[cmd.key];                       // (it is not in its own way)
    const check = BuildSystem.canPlace(this.map, cmd.tx, cmd.ty, 'c', [], null, type), clash = Projects.overlaps(this.map, type, cmd.tx, cmd.ty);
    if (!check.ok || clash) { this.map.projects[cmd.key] = was; this._notice(id, check.ok ? 'Another project is in the way' : check.reason); return; }
    this.map.projects[tileKey(cmd.tx, cmd.ty)] = Object.assign(was, { type, tx: cmd.tx, ty: cmd.ty });
    this.stockRev++;
    this.pendingEvents.push({ type: 'built', tx: cmd.tx, ty: cmd.ty, side: 'c', by: id });
  },
  /** Hand over what you carry that a project still needs: { key }. */
  _townDeliver(id, cmd) {
    const p = this.players[id], inventory = this.inventories[id], proj = cmd && (this.map.projects || {})[cmd.key];
    if (!p || !inventory || !proj) return;
    if (Math.hypot(proj.tx + 0.5 - p.x, proj.ty + 0.5 - p.y) > 6) { this._notice(id, 'Walk up to the building site'); return; }
    let gave = 0;
    for (const [item, n] of Object.entries(Projects.missing(proj))) { const t = Math.min(n, inventory.count(item)); if (t > 0) { inventory.remove(item, t); proj.have[item] = (proj.have[item] || 0) + t; gave += t; } }
    if (!gave) { this._notice(id, 'You carry nothing this building needs'); return; }
    this.inventoryRev[id]++; this.stockRev++;
    this._notice(id, `Delivered ${gave} item${gave === 1 ? '' : 's'}`);
    this._projectCheck(cmd.key);
  },
  /** Call off a project: what was delivered goes back to the stockpiles round it (the rest is dropped there). */
  _townCancel(id, cmd) {
    const proj = cmd && (this.map.projects || {})[cmd.key];
    if (!proj || !this.players[id]) return;
    if (proj.fixed) { this._notice(id, `The ${StructureDefs[proj.type].name} is the town's own: it can only be repaired`); return; }
    const town = Towns.at(this.map, proj.tx + 0.5, proj.ty + 0.5), supply = new StockSupply(this.map, Stockpiles.keysNear(this.map, proj.tx + 0.5, proj.ty + 0.5, town ? Math.max(TOWN_RANGE, town.r) : TOWN_RANGE));
    for (const [item, n] of Object.entries(proj.have)) { const left = supply.put(item, n); if (left) this._dropOnGround(item, left, proj.tx + 0.5, proj.ty + 0.5, ''); }
    delete this.map.projects[cmd.key];
    this.stockRev++;
    this._notice(id, `${StructureDefs[proj.type].name} called off: its materials went back to the stockpiles`);
  },
  /** A project with everything and all its work done becomes a real building (when nothing stands in the way). */
  _projectCheck(key) {
    const proj = (this.map.projects || {})[key];
    if (!proj || !Projects.done(proj)) return;
    const check = BuildSystem.canPlace(this.map, proj.tx, proj.ty, 'c', Object.values(this.players), null, proj.type);
    if (!check.ok) return;
    delete this.map.projects[key];
    BuildSystem.place(this.map, proj.tx, proj.ty, proj.type, 'c');
    if (StructureDefs[proj.type].stockpile) Stockpiles.ensure(this.map, proj.tx, proj.ty);
    this.builtRev++; this.stockRev++;
    this.pendingEvents.push({ type: 'built', tx: proj.tx, ty: proj.ty, side: 'c' });
    for (const id of this.humanIds()) this._notice(id, `${StructureDefs[proj.type].name} built!`);
    const bt = Towns.at(this.map, proj.tx, proj.ty); if (bt && this._townNote) this._townNote(bt.id, `${StructureDefs[proj.type].name} built`);
    this._townOnBuilt(proj.type, proj.tx, proj.ty, proj.by || null);
  }
});
