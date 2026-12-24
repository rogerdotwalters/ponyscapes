'use strict';
/* SHARED - TOWN LIFE (docs/AUTONOMOUS_TOWNS_ROADMAP.md, M1): every town pony has an age in calendar years and a daily schedule.
 *  - A pony's birth day is `a.born` (an absolute game day, saved with it). A pony that comes to live in a town without one gets an adult age
 *    from its id (4 to 12 years); a foal still growing up in the stable is born today.
 *  - Life stages by age: foal (0-1), child (1-4: goes to school), adult (4-16: works), elder (16+: retired). A year is 4 seasons (80 days as built).
 *  - The week is 7 days (day 0 of the world is a Monday: vitalsUI.js); Saturday and Sunday are rest days. The day is cut into blocks (Life.blockAt): sleep, breakfast, work / school / play, lunch,
 *    free time, dinner. A town pony works only in its work block (a guard keeps its own watch): otherwise it goes home to eat, to school, or to the
 *    town square for its free time. Seen ponies walk there (_lifeThink, called from townSystem.js _townThink); off-screen ones just say so. */
const Life = (() => {
  const STAGES = Object.freeze([
    Object.freeze({ id: 'foal', from: 0, name: 'Foal' }),
    Object.freeze({ id: 'child', from: 1, name: 'Young pony' }),
    Object.freeze({ id: 'adult', from: 4, name: 'Adult' }),
    Object.freeze({ id: 'elder', from: 16, name: 'Elder' })
  ]);
  const WEEK = 7, REST_DAYS = 2, ADULT_AGES = [4, 12];
  /** Blocks of the day by stage: [from hour, block]; each lasts until the next. Work days and rest days. */
  const PLAN = {
    adult: [[0, 'sleep'], [6.5, 'breakfast'], [8, 'work'], [12, 'lunch'], [13, 'work'], [17, 'free'], [20, 'dinner'], [21, 'sleep']],
    child: [[0, 'sleep'], [6.5, 'breakfast'], [8, 'school'], [12, 'lunch'], [13, 'school'], [14, 'play'], [20, 'dinner'], [21, 'sleep']],
    foal: [[0, 'sleep'], [6.5, 'breakfast'], [8, 'play'], [12, 'lunch'], [13, 'play'], [20, 'dinner'], [21, 'sleep']],
    elder: [[0, 'sleep'], [6.5, 'breakfast'], [8, 'free'], [12, 'lunch'], [13, 'free'], [20, 'dinner'], [21, 'sleep']]
  };
  const LABEL = { sleep: 'Asleep at home', breakfast: 'Breakfast at home', lunch: 'Lunch break', dinner: 'Dinner at home', work: 'At work', school: 'At school', play: 'Playing in the square', free: 'Free time in the square', hungry: 'Too hungry to work: looking for food' };
  const yearDays = () => Seasons.at(0).length * 4;
  const today = tick => Seasons.at(tick).day;
  /** A number from a pony's id, the same every time. */
  const seed = id => { let h = 2166136261; for (const ch of String(id)) { h ^= ch.charCodeAt(0); h = Math.imul(h, 16777619); } return h >>> 0; };
  function ageYears(a, tick) { return a && Number.isFinite(a.born) ? Math.max(0, (today(tick) - a.born) / yearDays()) : null; }
  function stageOfAge(years) { let s = STAGES[2]; if (years === null) return s; for (const q of STAGES) if (years >= q.from) s = q; return s; }
  const stageOf = (a, tick) => stageOfAge(ageYears(a, tick));
  /** Day of the week, 0-6, for a game day number; rest days are the last two. */
  const weekday = day => ((day % WEEK) + WEEK) % WEEK;
  const restDay = day => weekday(day) >= WEEK - REST_DAYS;
  /** The block of the day for a stage at an hour (0-24) on a day: on a rest day, work and school are free time and play. */
  function blockAt(stage, hour, day) {
    const plan = PLAN[stage] || PLAN.adult;
    let b = plan[0][1];
    for (const [h, id] of plan) if (hour >= h) b = id;
    if (restDay(day)) b = b === 'work' ? 'free' : b === 'school' ? 'play' : b;
    return b;
  }
  /** A birth day for a grown pony that never had one: 4 to 12 years ago (from its id). */
  const adultBorn = (id, tick) => { const s = seed(id), years = ADULT_AGES[0] + (s % 1000) / 1000 * (ADULT_AGES[1] - ADULT_AGES[0]); return today(tick) - Math.round(years * yearDays()); };
  return { STAGES, PLAN, LABEL, WEEK, yearDays, today, ageYears, stageOf, stageOfAge, weekday, restDay, blockAt, adultBorn, seed, label: b => LABEL[b] || b, canWork: stage => stage === 'adult' };
})();

if (typeof GameServer !== 'undefined') Object.assign(GameServer.prototype, {
  /** Every 5 seconds: town ponies get a birth day, and a pony that reaches a new stage of life is announced (a child or elder stops working). */
  _lifeTick() {
    if (this.tick % secondsToTicks(5)) return;
    for (const a of Object.values(this.animals.animals)) {
      if (!a.owner || !a.look || !AnimalDefs[a.type] || !AnimalDefs[a.type].pony) continue;
      if (!Number.isFinite(a.born)) { if (!a.town) continue; a.born = a.foal > 0 ? Life.today(this.tick) : Life.adultBorn(a.id, this.tick); }
      const stage = Life.stageOf(a, this.tick).id;
      if (a.lifeStage && a.lifeStage !== stage) this._lifeGrew(a, stage);
      a.lifeStage = stage;
      const size = typeof Family !== 'undefined' && a.town ? Family.size(Life.ageYears(a, this.tick)) : 1;   // (a young pony is drawn smaller: townFoals.js)
      if (size < 1) a.young = Math.round(size * 100) / 100; else delete a.young;
      if (a.town && a.work && !Life.canWork(stage) && !a.work.volunteer) { this._workRelease(a); delete a.work; this._petsMemo = null; }
    }
  },
  _lifeGrew(a, stage) {
    const name = Stable.nameOf(a), what = { child: 'is old enough for school', adult: 'is all grown up and ready to work', elder: 'has retired: an elder of the town now' }[stage];
    if (what && this.players[a.owner]) this._notice(a.owner, `${name} ${what}`);
    this._petsMemo = null; this.townsDirty = true;
  },
  /** The block of the day for a pony right now ('work' for a pony not in a town: it keeps the old all-day hours). */
  _lifeBlock(a) {
    if (!a.town) return 'work';
    const h = DayCycle.hourAt(this.tick), day = Seasons.at(this.tick).day;
    return Life.blockAt(Life.stageOf(a, this.tick).id, h, day);
  },
  /** A town pony that should not be working now (not a guard, not on a volunteer order's errand, not mid-haul): its block, else ''. Sleep is left
   *  to the bedtime code (townSystem.js / workSystem.js). */
  _lifeOff(a) {
    if (!a.town || (a.work && (a.work.job === 'guard' || a.work.phase === 'haul'))) return '';
    const fb = this._foalBlock ? this._foalBlock(a) : '';                                             // (the school run: townFoals.js)
    if (fb) return fb;
    const b = this._lifeBlock(a);
    if (b === 'work' && typeof NEEDS !== 'undefined' && a.belly !== undefined && a.belly <= NEEDS.starving) return 'hungry';   // (starving: it stops work to find food, townNeeds.js)
    return b === 'work' || b === 'sleep' ? '' : b;
  },
  /** Where a block takes a pony: home (its door) for meals, the town square for free time and play, the schoolyard for school. */
  _lifeSpot(a, b) {
    const t = this._ensureTowns()[a.town.id];
    if (!t) return null;
    const fam = this._foalSpot && this._foalSpot(a, b);                                                 // (a foal by its mother, the school run: townFoals.js)
    if (fam) return fam;
    const h = a.town.house && Towns.home(this.map, a.town.house);
    if ((b === 'breakfast' || b === 'lunch' || b === 'dinner') && h) return { x: h.doorX, y: h.doorY, r: 1.5 };
    if (b === 'school') return { x: t.x + 3, y: t.y - 3, r: 2.5 };
    if (this._lifeShopping(a, b)) {                                                                     // (the first hour after work: off to the market, townMarket.js)
      const k = Stockpiles.keysNear(this.map, t.x, t.y, t.r).find(q => Stockpiles.resourceAt(this.map, q) === 'produce');
      if (k) return { x: keyTileX(k) + 0.5, y: keyTileY(k) + 1.6, r: 1.6 };
    }
    if (b === 'free' && this._friendsDate) { const d = this._friendsDate(a); if (d) return d.spot; }   // (sweethearts on a date: townFriends.js)
    if ((b === 'free' || b === 'play') && this._friendsHang) { const g = this._friendsHang(a, b); if (g) return g; }   // (friends free at the same time hang out together: townFriends.js)
    return this._lifeSquareSpot(a, t);
  },
  /** A pony's own spot in the town square for now (a new one every 25 seconds). */
  _lifeSquareSpot(a, t) {
    const s = Life.seed(a.id + ':' + Math.floor(this.tick / secondsToTicks(25))), ang = (s % 628) / 100, d = 1.5 + (s >> 10) % 5;   // (a new spot in the square now and then)
    const Q = t.id === 'meadows' && typeof Village !== 'undefined' && Village.square;
    if (Q) return { x: Q.x0 + 1 + (s % 997) / 997 * (Q.x1 - Q.x0 - 1), y: Q.y0 + 1 + ((s >> 10) % 991) / 991 * (Q.y1 - Q.y0 - 1), r: 1 };   // (Meadowbrook's big square: anywhere on it)
    return { x: t.x + Math.cos(ang) * d, y: t.y + Math.sin(ang) * d, r: 1 };
  },
  /** Is a pony out shopping now? (A grown pony with a home, in the first hour of its free time on a market day.) */
  _lifeShopping(a, b = this._lifeBlock(a)) {
    if (b !== 'free' || !a.town.house || typeof MARKET === 'undefined') return false;
    const h = DayCycle.hourAt(this.tick);
    return h >= NEEDS.stockHour && h < NEEDS.stockHour + 1 && Life.stageOf(a, this.tick).id === 'adult';
  },
  /** A seen town pony outside its work hours: walks to where its block is spent and idles there. Returns true when it took over. */
  _lifeThink(a, def, dt) {
    const b = this._lifeOff(a);
    if (!b) return false;
    if (a.work) { this._workRelease(a); a.work.tgt = null; a.work.phase = 'seek'; this._workSay(a, b === 'schoolrun' && this._foalLabel ? this._foalLabel(a, b) : this._lifeShopping(a, b) ? 'Shopping at the market' : (b === 'free' && this._friendsDateLabel && this._friendsDateLabel(a)) || (this._friendsHangLabel && this._friendsHangLabel(a, b)) || Life.label(b)); }
    const at = this._lifeSpot(a, b);
    if (!at) return false;
    const got = this._workWalk(a, def, at.x, at.y, at.r, dt);
    if (got !== false) { a.state = 'idle'; this.animals._steerAlong(a, 0, 0, 0); const f = at.mom || at.face; if (f) a.facing = Math.atan2(f.y - a.y, f.x - a.x); }   // (towards its mother, or the middle of its friends' circle)
    if (b === 'schoolrun' && got !== false && this._foalBye && Life.stageOf(a, this.tick).id === 'adult') this._foalBye(a);
    return true;
  },
  /** What the Town window shows about a pony's life: age (years, one decimal), stage, what it is doing. */
  _lifeSummary(a) {
    const years = Life.ageYears(a, this.tick);
    if (years === null) return undefined;
    const stage = Life.stageOf(a, this.tick), b = this._lifeBlock(a);
    const off = this._lifeOff(a);
    return { age: Math.floor(years * 10) / 10, stage: stage.id, stageName: stage.name, act: off === 'hungry' ? Life.label(off) : off === 'schoolrun' && this._foalLabel ? this._foalLabel(a, off) : stage.id === 'foal' && b !== 'sleep' && this._foalSpot && this._foalSpot(a, b) ? `With ${Family.call(this._foalSpot(a, b).mom)}` : this._lifeShopping(a, b) ? 'Shopping at the market' : b === 'free' && this._friendsDateLabel && this._friendsDateLabel(a) ? this._friendsDateLabel(a) : this._friendsHangLabel && this._friendsHangLabel(a, b) ? this._friendsHangLabel(a, b) : b === 'work' && !a.work ? '' : b === 'dinner' && stage.id === 'adult' && a.town && a.town.house ? 'Cooking dinner at home' : Life.label(b), belly: a.belly === undefined ? undefined : Math.round(a.belly), purse: Math.round(a.purse || 0), savings: Math.round(a.savings || 0), cook: this._kitchenSummary ? this._kitchenSummary(a) : undefined };
  }
});
