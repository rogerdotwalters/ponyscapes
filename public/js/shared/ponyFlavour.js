/*
 * SHARED - town ponies' little stories (milestone 10): cutie marks earned by working, friendship pairs, and the weather team.
 *
 *   Cutie marks   some newcomers arrive as blank flanks (a.mk = 'blank'). A blank flank that works a job for MARKS.hours game hours
 *                 has a chance each hour to find its talent: its cutie mark appears (a.mk = a mark that suits the job), with a sparkle,
 *                 a notice and a line in the morning report. A pony whose mark suits its job (earned or born with it) works faster.
 *   Friends       ponies of a town who work the same job grow closer every hour they both work (a.pals[id], both ways). At
 *                 FRIENDS.best they are best friends (a notice), and each works FRIENDS.bonus faster while the other is working the same job.
 *   Weather team  the Weather job, for pegasi: rain clouds over their town's fields, watering every unwatered plot of a field at once.
 *
 * Mixed into GameServer; loads after workSystem.js (WorkJobs, Makers).
 */
'use strict';

const MARKS = Object.freeze({ hours: 10, chance: 0.3, blank: 0.3, bonus: 1.5, school: 1.5 });   // (school: Starlight Glimmer's Friendship School in Meadowbrook, data/npcs/starlight_glimmer.js)
const FRIENDS = Object.freeze({ best: 12, max: 30, bonus: 1.1 });
/** The marks that suit each job (the first ones are the likeliest to appear on a blank flank). */
const JOB_MARKS = Object.freeze({
  wood: ['saw', 'leaf'], gather: ['flower', 'butterflies', 'leaf'], apples: ['apples', 'apple'], rocks: ['gem', 'anvil'],
  farm: ['wheat', 'leaf', 'flower'], build: ['anvil', 'saw'], guard: ['shield', 'star'], helper: ['heart', 'star'],
  balloons: ['balloons', 'sprinkles', 'note'], sew: ['gems', 'sparkle', 'flower'], craft: ['bread', 'saw', 'anvil'], ranch: ['heart', 'leaf', 'flower'], weather: ['cloud', 'bolt', 'drop', 'sun']
});

const CutieMarks = {
  /** The mark a pony shows: an earned one, 'blank', or the one it was born with. */
  of(a) {
    if (a.mk) return a.mk;
    try { return PonyLook.describe(a.look).mark; } catch (e) { return null; }
  },
  /** Does its mark suit this job? */
  suits(a, job) { const m = CutieMarks.of(a); return !!m && m !== 'blank' && (JOB_MARKS[job] || []).includes(m); },
  /** The mark a blank flank finds at a job (from its id, so the same pony always finds the same one). */
  pick(a, job) { const list = JOB_MARKS[job] || ['star']; let h = 0; for (const c of String(a.id)) h = (h * 31 + c.charCodeAt(0)) >>> 0; return list[h % Math.min(2, list.length)]; },
  /** Words for a mark. */
  word: { saw: 'a saw', leaf: 'a leaf', flower: 'a flower', butterflies: 'butterflies', apples: 'three apples', apple: 'an apple', gem: 'a gem', anvil: 'an anvil', wheat: 'a sheaf of wheat', shield: 'a shield', star: 'a star', heart: 'a heart', balloons: 'balloons', sprinkles: 'sprinkles', note: 'a music note', gems: 'gems', sparkle: 'a sparkle', bread: 'a loaf of bread', cloud: 'a cloud', bolt: 'a lightning bolt', drop: 'a raindrop', sun: 'a sun' }
};

/** Every job's talent marks (workSystem.js Makers.talented reads TALENT). */
for (const [job, marks] of Object.entries(JOB_MARKS)) if (!Makers.TALENT[job]) Makers.TALENT[job] = marks;

Object.assign(GameServer.prototype, {
  /** How much faster a pony works for its mark and its friends (workSystem.js _workPace). */
  _flavourSpeed(a) {
    const job = a.work && a.work.job;
    if (!job) return 1;
    let s = CutieMarks.suits(a, job) ? MARKS.bonus : 1;
    if (a.pals) for (const [id, n] of Object.entries(a.pals)) {
      if (n < FRIENDS.best) continue;
      const b = this.animals.animals[id];
      if (b && b.work && b.work.job === job && b.town && a.town && b.town.id === a.town.id) { s *= FRIENDS.bonus; break; }
    }
    return s;
  },
  /** Every game hour: blank flanks at work move toward their mark; ponies working the same job in a town grow closer. */
  _flavourTick() {
    if (this.tick % secondsToTicks(1)) return;
    const hour = Math.floor(DayCycle.hourAt(this.tick)), day = Seasons.at(this.tick).day, stamp = day * 24 + hour;
    if (this.flavourHour === stamp) return;
    const first = this.flavourHour === undefined; this.flavourHour = stamp;
    if (first) return;
    const workers = Object.values(this.animals.animals).filter(a => a.owner && a.work && !a.stall && a.town && !(this._workNight() && a.work.job !== 'guard'));
    for (const a of workers) if (a.mk === 'blank') this._markHour(a);
    const byJob = {};
    for (const a of workers) (byJob[a.town.id + '|' + a.work.job] || (byJob[a.town.id + '|' + a.work.job] = [])).push(a);
    for (const list of Object.values(byJob)) for (let i = 0; i < list.length; i++) for (let j = i + 1; j < list.length; j++) this._palUp(list[i], list[j]);
  },
  /** An hour's work for a blank flank. */
  _markHour(a) {
    const job = a.work.job, h = a.mkH || (a.mkH = {});
    h[job] = (h[job] || 0) + 1;
    const school = a.town && a.town.id === 'meadows' && Npcs.get('starlight_glimmer') ? MARKS.school : 1;      // Meadowbrook's ponies learn sooner at Starlight's school
    if (h[job] < MARKS.hours / school || this._rand() >= MARKS.chance * school) return;
    this._earnMark(a, job);
  },
  /** Its cutie mark appears. */
  _earnMark(a, job) {
    const mark = CutieMarks.pick(a, job), name = Stable.nameOf(a);
    a.mk = mark; delete a.mkH; this._petsMemo = null;
    let sex = 'f'; try { sex = PonyLook.describe(a.look).sex; } catch (e) { /* (a pony with no look) */ }
    const text = `\u{1F31F} ${name} got ${sex === 'm' ? 'his' : 'her'} cutie mark: ${CutieMarks.word[mark] || mark}! ${sex === 'm' ? 'He' : 'She'} works faster as a ${WorkJobs[job].name} now`;
    if (a.owner && this.players[a.owner]) this._notice(a.owner, text);
    if (a.town && this._townNote) this._townNote(a.town.id, `${name} got a cutie mark (${CutieMarks.word[mark] || mark})`);
    this.pendingEvents.push({ type: 'cutieMark', x: a.x, y: a.y, mark, id: a.id });
    this._ponySay(a, 'I found my special talent!', true);
  },
  /** Two ponies worked an hour side by side. */
  _palUp(a, b) {
    const pa = a.pals || (a.pals = {}), pb = b.pals || (b.pals = {}), n = Math.min(FRIENDS.max, (pa[b.id] || 0) + 1);
    pa[b.id] = n; pb[a.id] = n;
    if (n === FRIENDS.best) {
      const text = `\u{1F91D} ${Stable.nameOf(a)} and ${Stable.nameOf(b)} are best friends now! They work faster together`;
      for (const id of new Set([a.owner, b.owner])) if (id && this.players[id]) this._notice(id, text);
      if (a.town && this._townNote) this._townNote(a.town.id, `${Stable.nameOf(a)} and ${Stable.nameOf(b)} became best friends`);
      this._ponySay(a, `${Stable.nameOf(b)} is my best friend!`, true);
    }
  },
  /** A pony's best friends' names (for its card). */
  _bestFriends(a) {
    return Object.entries(a.pals || {}).filter(([, n]) => n >= FRIENDS.best).map(([id]) => this.animals.animals[id]).filter(Boolean).map(b => Stable.nameOf(b));
  },
  _rand() { return Math.random(); },

  /* ------------------------------------------------ the weather team ------------------------------------------------ */
  /** For a Weather pony (workSystem.js _workFindAs): the nearest field of its town with a plot that wants water today. */
  _weatherFind(a, S, free) {
    const today = this._today(), R = S.r;
    let best = null, bd = Infinity;
    for (const [key, field] of Object.entries(this.map.farm || {})) {
      if (!Farming.isKey(key)) continue;
      const [tx, ty] = key.slice(1).split(',').map(Number);
      if (Math.hypot(tx + 0.5 - S.x, ty + 0.5 - S.y) > R) continue;
      if (!field.cells.some(p => p.c && p.w !== today && !p.dead)) continue;
      const k = 'r' + key, d = Math.hypot(tx + 0.5 - a.x, ty + 0.5 - a.y);
      if (free(k) && d < bd) { bd = d; best = { k, x: tx + 0.5, y: ty + 0.5, r: 1.2, tx, ty, kind: 'rain', field: key }; }
    }
    return best || (Object.keys(this.map.farm || {}).some(k => Farming.isKey(k)) ? 'The fields have had their rain' : 'No fields in town to rain on');
  },
  /** A go of rain: after a few, every plot of the field is watered. */
  _weatherDo(a, t, offscreen) {
    const w = a.work, field = (this.map.farm || {})[t.field];
    if (!field) return true;
    w.rain = (w.rain || 0) + (offscreen ? 3 : 1);
    if (!offscreen) this.pendingEvents.push({ type: 'rainCloud', x: t.x, y: t.y });
    if (w.rain < 3) return false;
    w.rain = 0;
    const today = this._today();
    let n = 0;
    for (const p of field.cells) if (p.c && p.w !== today && !p.dead) { p.w = today; n++; }
    field.idle = 0;
    if (n && this._proGain) this._proGain(a, 2);
    if (n && !offscreen) this.pendingEvents.push({ type: 'watered', x: t.x, y: t.y });
    return true;
  }
});
