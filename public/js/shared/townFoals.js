'use strict';
/* SHARED - FOALS AND FAMILY LIFE (docs/AUTONOMOUS_TOWNS_ROADMAP.md, M10).
 *  - EXPECTING: every morning, a married mare and stallion (townFamily.js) who are grown up, live under one roof with a bed free in it, and whose
 *    town has food to spare (FOAL.food foods a resident in its Granary and pantries), may find out they are EXPECTING (FOAL.chance a day: about
 *    once a season). The foal is due FOAL.expect days later (`a.due` on the mother): it goes on the calendar (🍼) and the owners hear of it.
 *    A couple has at most FOAL.max foals at home, and waits FOAL.gap days after one before the next.
 *  - BIRTH: on the morning it is due the foal is born at home. Its looks come from both parents (stableSystem.js `_foalLook`: genes, colours,
 *    hybrids) and so does its kind (`_foalKind`); its family tree from both (`Pedigree.foalNode`). It belongs to its mother's owner, lives in its
 *    parents' home (`a.mother`, `a.father`), and its BIRTHDAY is the day it was born (`a.bday`, Birthdays.dayOf). It grows up by calendar years
 *    (townLife.js): a foal for its first year, then a young pony who goes to school, grown up at 4.
 *  - FAMILY LIFE: a foal stays by its mother (else its father) all day while she is in town, and plays round her. On school days a parent walks
 *    the young ones to school (FOAL.walk hours): they go together and say goodbye at the schoolyard. At dinner the family eats together: a parent
 *    cooks, and the young ones share the family pot (they take nothing from the pantry for it).
 *  - SAVES: a.mother / a.father by pedigree id, a.due, a.foalD (the day of the last foal) and a.bday (townFriends.js _friendsSave). */
const FOAL = Object.freeze({
  chance: 0.07,            // a morning, for a couple that could have a foal
  expect: 3,               // days from the news to the birth
  gap: 20,                 // days between two foals of a couple
  max: 3,                  // foals (young ponies) at home at once
  food: 2,                 // foods a resident the town must have (Granary and pantries)
  walk: [7.4, 8.15],       // the school run (hours)
  follow: 1.3,             // how near a foal keeps to its mother
  share: 0.85,             // how much of the cooked dish a young pony gets at a family dinner (of a grown pony's helping)
  hello: Object.freeze(['Welcome to the world, little {x}!', 'Look at those tiny hooves!', 'Hello, {x}. We love you already.']),
  bye: Object.freeze([['Have a good day at school, {x}!', 'Bye, {p}!'], ['Learn lots, {x}!', 'I will, {p}!'], ['Be good, {x}!', 'Bye-bye, {p}!']])
});

const Family = {
  /** 'Mom' or 'Dad', by a parent's sex. */
  call: a => (a && a.look && PonyLook.sexOf(a.look) === 'f' ? 'Mom' : 'Dad'),
  young: (a, tick) => typeof Life !== 'undefined' && ['foal', 'child'].includes(Life.stageOf(a, tick).id),
  /** How big a young pony is drawn (1 = grown), from its age in years. */
  size(years) { return years === null || years >= 4 ? 1 : years < 1 ? 0.58 + years * 0.08 : 0.66 + (years - 1) / 3 * 0.32; }
};

if (typeof GameServer !== 'undefined') Object.assign(GameServer.prototype, {
  _foalParent(a, which) { const id = a && a[which]; return id ? this.animals.animals[id] || null : null; },
  /** A pony's children still living with it (young ponies in its home). */
  _foalKids(a) {
    if (!a || !a.town) return [];
    return Object.values(this.animals.animals).filter(x => (x.mother === a.id || x.father === a.id) && x.town && x.town.id === a.town.id && Family.young(x, this.tick));
  },
  /** Could this couple have a foal now? '' if so, else why not. */
  _foalCan(m, f, day) {
    if (!m || !f || m.spouse !== f.id || f.spouse !== m.id) return 'not married';
    if (!m.town || !f.town || m.town.id !== f.town.id || !m.town.house || m.town.house !== f.town.house) return 'not living together';
    if (PonyLook.sexOf(m.look) !== 'f' || PonyLook.sexOf(f.look) !== 'm') return 'a mare and a stallion';
    if ([m, f].some(x => Life.stageOf(x, this.tick).id !== 'adult')) return 'not grown up';
    if (m.due) return 'already expecting';
    if (Number.isFinite(m.foalD) && day - m.foalD < FOAL.gap) return 'a foal not long ago';
    if (this._foalKids(m).length >= FOAL.max) return 'enough foals';
    const t = this._ensureTowns()[m.town.id], h = Towns.home(this.map, m.town.house);
    if (!t || !h) return 'no home';
    const occ = this._wedOccupancy(t);
    if ((occ.used[h.key] || 0) >= h.beds) return 'no bed free';
    const residents = this._needsResidents(t).length;
    const foods = this._needsGranary(t).reduce((n, items) => n + Object.keys(items).reduce((m, i) => m + (TownNeeds.edible(i) ? items[i] : 0), 0), 0) + Object.keys(t.pantry || {}).reduce((n, k) => n + this._needsPantry(t, k), 0);
    if (foods < (residents + 1) * FOAL.food) return 'not enough food';
    return '';
  },
  /** Each morning (partySystem.js _partyPlan): foals that are due are born; couples may find out they are expecting. */
  _foalPlan(day) {
    for (const m of Object.values(this.animals.animals)) {
      if (!m.due || !m.town) continue;
      const f = this.animals.animals[m.spouse];
      if (m.due > day) continue;
      if (!f || f.spouse !== m.id) { delete m.due; continue; }
      this._foalBirth(m, f, day);
    }
    for (const m of Object.values(this.animals.animals)) {
      if (!m.spouse || !m.town || !m.look || PonyLook.sexOf(m.look) !== 'f') continue;
      const f = this.animals.animals[m.spouse];
      if (this._foalCan(m, f, day) || this._rand() >= FOAL.chance) continue;
      this._foalExpect(m, f, day);
    }
  },
  _foalExpect(m, f, day) {
    m.due = day + FOAL.expect;
    const when = Households.dateOf(m.due), na = Stable.nameOf(m), nb = Stable.nameOf(f), t = this._ensureTowns()[m.town.id];
    for (const id of new Set([m.owner, f.owner])) if (id && this.players[id]) this._notice(id, `\u{1F37C} ${na} and ${nb} are expecting a foal! Due on ${when.name}`);
    if (t && this._townNote) this._townNote(t.id, `${na} and ${nb} are expecting a foal (due ${when.name})`);
    this._ponySay(m, 'We\'re having a foal!', true);
    this._petsMemo = null; this._townsChanged();
  },
  /** The foal is born at home. Returns it. */
  _foalBirth(m, f, day = Seasons.at(this.tick).day) {
    delete m.due;
    const t = this._ensureTowns()[m.town.id], h = Towns.home(this.map, m.town.house), owner = m.owner;
    const look = this._foalLook(m, f), { type, crossed } = this._foalKind(m, f, look);
    const x = h ? h.doorX : m.x, y = h ? h.doorY + 0.6 : m.y + 0.6;
    const foal = this.animals.release(type, x, y, owner, undefined, { level: 1, variant: 0 });
    if (!foal) return null;
    foal.look = look; foal.leashed = false; foal.follow = false; foal.stay = false; foal.roam = false; foal.main = false;
    foal.born = day; foal.bday = ((day % Life.yearDays()) + Life.yearDays()) % Life.yearDays(); foal.lifeStage = 'foal';
    foal.mother = m.id; foal.father = f.id; foal.belly = NEEDS.start;
    foal.town = { id: m.town.id, house: '' };
    const occ = t ? this._wedOccupancy(t) : null;
    if (h && occ && (occ.used[h.key] || 0) < h.beds) foal.town.house = h.key;                        // (no bed after all: it sleeps by its parents' door)
    foal.home = h ? { x: h.doorX, y: h.doorY } : { x: m.x, y: m.y };
    foal.young = Family.size(0);
    const name = Stable.nameOf(foal), sex = PonyLook.sexOf(foal.look), info = PonyLook.sexInfo(sex);
    if (typeof Pedigree !== 'undefined') foal.ped = Pedigree.foalNode(() => this.rng(), m, f, name, sex, PonyVariants[look[4] | 0].id);
    if (this.players[owner]) this._remember(owner, foal);
    m.foalD = f.foalD = day;
    for (const p of [m, f]) {                                                                       // (the birth on the calendar: townFriends.js milestones)
      const when = Seasons.at(this.tick), list = p.mile || (p.mile = []);
      list.push({ s: when.index, y: when.year, d: when.dayInSeason, k: 'foal', w: name });
      if (typeof BOND !== 'undefined' && list.length > BOND.miles) list.splice(0, list.length - BOND.miles);
    }
    const na = Stable.nameOf(m), nb = Stable.nameOf(f), kind = AnimalDefs[type].name;
    for (const id of new Set([m.owner, f.owner])) if (id && this.players[id]) this._notice(id, `\u{1F476} A foal is born! ${na} and ${nb} welcome ${name} ${info.symbol} (${kind})${crossed ? ': a new kind of pony!' : ''}${t ? ' in ' + t.name : ''}`);
    if (t && this._townNote) this._townNote(t.id, `${name} was born to ${na} and ${nb}`);
    this._ponySay(m, FOAL.hello[Math.floor(this._rand() * FOAL.hello.length)].replace('{x}', name), true);
    this.pendingEvents.push({ type: 'foalBorn', to: owner, animal: foal.id, x: foal.x, y: foal.y, name });
    this._petsMemo = null; this._townsChanged();
    return foal;
  },

  /* ------------------------------------------------ family life (townLife.js asks) ------------------------------------------------ */
  /** The parent who walks a young pony to school: its mother if she is a grown-up in town, else its father. */
  _foalWalker(kid) {
    for (const p of [this._foalParent(kid, 'mother'), this._foalParent(kid, 'father')]) if (p && p.town && kid.town && p.town.id === kid.town.id && Life.stageOf(p, this.tick).id === 'adult' && !(p.work && p.work.job === 'guard')) return p;
    return null;
  },
  /** Is it the school run now (a school day, the hours of FOAL.walk)? */
  _foalRunHours() { const h = DayCycle.hourAt(this.tick); return h >= FOAL.walk[0] && h < FOAL.walk[1] && !Life.restDay(Seasons.at(this.tick).day); },
  /** The young ponies this parent is walking to school now ([] if none). */
  _foalRunKids(p) {
    if (!p.town || !this._foalRunHours()) return [];
    return this._foalKids(p).filter(k => Life.stageOf(k, this.tick).id === 'child' && this._foalWalker(k) === p);
  },
  /** A block for the family: 'schoolrun' (a parent and its young ones on the way to school), else ''. */
  _foalBlock(a) {
    if (!a.town || !this._foalRunHours()) return '';
    const stage = Life.stageOf(a, this.tick).id;
    if (stage === 'child') return this._foalWalker(a) ? 'schoolrun' : '';
    if (stage === 'adult') return this._foalRunKids(a).length ? 'schoolrun' : '';
    return '';
  },
  /** Where a family block takes a pony (or a foal's play): { x, y, r } or null. */
  _foalSpot(a, b) {
    const t = this._ensureTowns()[a.town.id];
    if (!t) return null;
    const school = { x: t.x + 3, y: t.y - 3, r: 2.2 }, stage = Life.stageOf(a, this.tick).id;
    if (b === 'schoolrun') {
      if (stage === 'adult') return school;
      const p = this._foalWalker(a);
      if (!p || Math.hypot(p.x - school.x, p.y - school.y) < 3) return school;                      // (nearly there: into the schoolyard)
      return { x: p.x - 0.8, y: p.y + 0.5, r: 0.6 };
    }
    if (stage === 'foal' && b !== 'sleep') {                                                          // (a foal stays by its mother while she is in town)
      const p = [this._foalParent(a, 'mother'), this._foalParent(a, 'father')].find(q => q && q.town && q.town.id === a.town.id && !q.inside && Math.hypot(q.x - t.x, q.y - t.y) <= t.r + 6);
      if (p) { const s = Life.seed(a.id + ':' + Math.floor(this.tick / secondsToTicks(8))), ang = (s % 628) / 100; return { x: p.x + Math.cos(ang) * FOAL.follow, y: p.y + Math.sin(ang) * FOAL.follow * 0.7, r: 0.5, mom: p }; }
    }
    return null;
  },
  /** At the schoolyard: the walking parent says goodbye to each young one (once a day). */
  _foalBye(p) {
    const day = Seasons.at(this.tick).day;
    if (p.byeD === day) return;
    const kids = this._foalRunKids(p).filter(k => Math.hypot(k.x - p.x, k.y - p.y) < 3);
    if (!kids.length) return;
    p.byeD = day;
    const k = kids[0], [l1, l2] = FOAL.bye[Math.floor(this._rand() * FOAL.bye.length)], names = kids.map(x => Stable.nameOf(x));
    this._ponySay(p, l1.replace('{x}', Birthdays.names(names)), true);
    const reply = l2.replace('{p}', Family.call(p));
    if (this.chatQueue) this.chatQueue.push({ id: k.id, text: reply, at: this.tick + secondsToTicks(CHATTER.reply) }); else this._ponySay(k, reply, true);
  },
  /** What the Town window says a pony of a family is doing on the school run, or ''. */
  _foalLabel(a, b) {
    if (b !== 'schoolrun') return '';
    if (Life.stageOf(a, this.tick).id === 'adult') return `Walking ${Birthdays.names(this._foalRunKids(a).map(x => Stable.nameOf(x)))} to school`;
    const p = this._foalWalker(a); return p ? `Walking to school with ${Family.call(p)}` : 'Off to school';
  },

  /** A family dinner (townNeeds.js _needsEat): a young pony whose parent cooked tonight shares the family pot. Returns the fill, or 0. */
  _foalShare(a, meal) {
    if (meal !== 'dinner' || !Family.young(a, this.tick) || !a.town || !a.town.house) return 0;
    const key = this._needsHours === undefined ? 0 : Math.floor(this._needsHours / 24);
    const p = [this._foalParent(a, 'mother'), this._foalParent(a, 'father')].find(q => q && q.town && q.town.house === a.town.house && q.potD === key && q.pot > 0);
    if (!p) return 0;
    const fill = p.pot * FOAL.share;
    a.belly = Math.min(NEEDS.max, (a.belly === undefined ? NEEDS.start : a.belly) + fill);
    return fill;
  },
  /** A parent cooked dinner: the pot is there for the young ones. */
  _foalCooked(a, fill) {
    if (!this._foalKids(a).length) return;
    a.potD = this._needsHours === undefined ? 0 : Math.floor(this._needsHours / 24); a.pot = fill;
  },

  /* ------------------------------------------------ for the clients ------------------------------------------------ */
  /** A pony's family, for the Pony Book and the Town window: { mom, dad, kids: [names], due: date } (only what it has), or undefined. */
  _foalFamily(a) {
    const mom = this._foalParent(a, 'mother'), dad = this._foalParent(a, 'father');
    const kids = Object.values(this.animals.animals).filter(x => x.mother === a.id || x.father === a.id).map(x => Stable.nameOf(x));
    const sp = a.spouse && this.animals.animals[a.spouse], due = a.due || (sp && sp.due);
    if (!mom && !dad && !kids.length && !due) return undefined;
    const out = {};
    if (mom) out.mom = Stable.nameOf(mom);
    if (dad) out.dad = Stable.nameOf(dad);
    if (kids.length) out.kids = kids;
    if (due && typeof Households !== 'undefined') out.due = Households.dateOf(due);
    return out;
  },
  /** A town's families for the Town window: [{ a, b, kids: [names], due }] of its married couples with foals or one on the way. */
  _foalSummary(t) {
    const out = [], seen = new Set();
    for (const m of Object.values(this.animals.animals)) {
      if (!m.spouse || !m.town || m.town.id !== t.id || seen.has(m.id)) continue;
      const f = this.animals.animals[m.spouse]; if (!f) continue;
      seen.add(m.id); seen.add(f.id);
      const kids = Object.values(this.animals.animals).filter(x => x.town && x.town.id === t.id && (x.mother === m.id || x.father === m.id || x.mother === f.id || x.father === f.id)).map(x => Stable.nameOf(x));
      const due = m.due || f.due;
      if (kids.length || due) out.push({ a: Stable.nameOf(m), b: Stable.nameOf(f), kids, due: due ? Households.dateOf(due).name : undefined });
    }
    return out;
  }
});
