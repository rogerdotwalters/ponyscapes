'use strict';
/* SHARED - FRIENDSHIPS AND COURTSHIP (docs/AUTONOMOUS_TOWNS_ROADMAP.md, M8).
 *  - BOND: every pair of ponies of a town has a bond (a.pals[id], the same both ways, 0 to FRIENDS.max). It grows by one an hour they spend
 *    together: working the same job (ponyFlavour.js), chatting in the square in their free time (each free pony finds someone to talk to every
 *    hour, an old friend more often than a stranger), playing together (foals and young ponies), and eating dinner in the same home.
 *  - LEVELS: Acquaintance, Friend, Best friend (FRIENDS.best: they work faster together, ponyFlavour.js). A grown mare and stallion with a bond of
 *    BOND.sweet become SWEETHEARTS (a.heart, both ways) if neither is married (a.spouse) or already has a sweetheart and they are not close
 *    family (kinship below BOND.kin, from their pedigrees). A new friend, best friend or sweetheart is said in a speech bubble, and it goes
 *    on the calendar (a.mile: the pony's last BOND.miles milestones); best friends and sweethearts also tell you and the town.
 *  - DATES: sweethearts spend their free time together on a date every rest day, and some weekday evenings: a picnic on the grass, a walk round
 *    town, or the sunset in the square. A date hour grows their bond too.
 *  - HANGING OUT: friends (and best friends) who are free at the same time go and stand together in a little circle in the square, facing each
 *    other, instead of each wandering on its own (foals at play too). Friends of friends join the same circle (up to HANG.most), so a group
 *    of friends gathers in one place. The Town window says "Hanging out with Pip".
 *  - SAVES: bonds and sweethearts are saved by each pony's pedigree id (a.ped, which survives a reload), not its animal id (which does not). */
const BOND = Object.freeze({
  levels: Object.freeze([
    Object.freeze({ id: 'acquaintance', at: 1, name: 'Acquaintance', icon: '\u{1F44B}' }),
    Object.freeze({ id: 'friend', at: 6, name: 'Friend', icon: '\u{1F60A}' }),
    Object.freeze({ id: 'best', at: FRIENDS.best, name: 'Best friend', icon: '\u{1F91D}' })
  ]),
  sweet: 20,              // bond for two grown, single ponies to become sweethearts
  kin: 0.0625,            // kinship of first cousins: family this close never courts
  miles: 8,               // milestones a pony remembers (its calendar notes)
  dateChance: 0.4,        // a weekday evening's chance of a date (every rest day is one)
  talk: 0.15,             // the chance a free-time chat is said aloud
  dates: Object.freeze({
    picnic: Object.freeze({ name: 'a picnic', icon: '\u{1F9FA}', says: ['What a lovely picnic!', 'I packed your favourite!', 'Pass the sandwiches?'] }),
    walk: Object.freeze({ name: 'a walk round town', icon: '\u{1F338}', says: ['Such a nice evening for a walk.', 'Look at the flowers!', 'Let\'s go this way!'] }),
    sunset: Object.freeze({ name: 'the sunset in the square', icon: '\u{1F305}', says: ['Look at that sunset...', 'The sky is so pretty tonight.', 'I\'m glad I\'m here with you.'] })
  })
});

const HANG = Object.freeze({ most: 6, every: 2 });        // the biggest circle of friends; how often (seconds) the circles are worked out again

const Friends = {
  /** The bond level (a BOND.levels entry) of a bond number, or null for strangers. */
  level(n) { let l = null; for (const q of BOND.levels) if (n >= q.at) l = q; return l; },
  /** What `b` is to `a`: 'sweetheart', a level id, or ''. */
  relation(a, b) { if (!a || !b) return ''; if (a.heart === b.id) return 'sweetheart'; const l = Friends.level((a.pals || {})[b.id] || 0); return l ? l.id : ''; },
  pairKey: (a, b) => (a.id < b.id ? a.id + '|' + b.id : b.id + '|' + a.id),
  /** A save's bonds { pedigree id: bond }, kept to sane ids and numbers. */
  sanePals(v) {
    if (!v || typeof v !== 'object') return undefined;
    const out = {}; let n = 0;
    for (const [k, x] of Object.entries(v)) { if (n >= 64 || !/^[a-z0-9]{1,20}$/i.test(k) || !Number.isFinite(x) || x <= 0) continue; out[k] = Math.min(FRIENDS.max, Math.round(x)); n++; }
    return n ? out : undefined;
  },
  saneMiles(v) {
    if (!Array.isArray(v)) return undefined;
    const out = v.slice(-BOND.miles).filter(m => m && ['friend', 'best', 'sweetheart', 'engaged', 'married', 'foal'].includes(m.k)).map(m => ({ s: Math.max(0, Math.min(3, m.s | 0)), y: Math.max(1, m.y | 0), d: Math.max(1, Math.min(99, m.d | 0)), k: m.k, w: String(m.w || '').slice(0, 24) }));
    return out.length ? out : undefined;
  }
};

if (typeof GameServer !== 'undefined') Object.assign(GameServer.prototype, {
  /** Two ponies spent an hour together (`why`: 'work', 'chat', 'play', 'dinner', 'date'): their bond grows, with its milestones. Returns it. */
  _bondUp(a, b, why = 'work') {
    if (!a || !b || a === b) return 0;
    const pa = a.pals || (a.pals = {}), pb = b.pals || (b.pals = {}), was = pa[b.id] || 0, n = Math.min(FRIENDS.max, was + 1);
    pa[b.id] = n; pb[a.id] = n;
    const l0 = Friends.level(was), l1 = Friends.level(n);
    if (l1 && l1 !== l0) this._friendsMilestone(a, b, l1.id);
    if (n >= BOND.sweet && a.heart !== b.id && this._friendsCanCourt(a, b)) this._friendsCourt(a, b);
    return n;
  },
  /** Can these two become sweethearts? A mare and a stallion, both grown, of one town, neither married nor courting already, and not close family. */
  _friendsCanCourt(a, b) {
    if (!a.town || !b.town || a.town.id !== b.town.id || a.heart || b.heart || a.spouse || b.spouse) return false;
    const grown = x => { const s = Life.stageOf(x, this.tick).id; return s === 'adult' || s === 'elder'; };
    if (!grown(a) || !grown(b)) return false;
    if (!a.look || !b.look || PonyLook.sexOf(a.look) === PonyLook.sexOf(b.look)) return false;            // (a mare and a stallion)
    return this._friendsKin(a, b) < BOND.kin;
  },
  /** Kinship of two ponies from their pedigrees (0 for strangers). */
  _friendsKin(a, b) {
    if (typeof Pedigree === 'undefined') return 0;
    const pa = Pedigree.ensure(a), pb = Pedigree.ensure(b), g = Pedigree.graph(pa, pb);
    return Pedigree.kinship(g, pa[Pedigree.U], pb[Pedigree.U]);
  },
  _friendsCourt(a, b) {
    a.heart = b.id; b.heart = a.id;
    a.heartD = b.heartD = Seasons.at(this.tick).day;                                                  // (when they began courting: townFamily.js)
    this._friendsMilestone(a, b, 'sweetheart');
  },
  /** A new friend, best friend or sweetheart: a speech bubble, a calendar note for both, and news for the bigger ones. */
  _friendsMilestone(a, b, k) {
    const na = Stable.nameOf(a), nb = Stable.nameOf(b), when = Seasons.at(this.tick);
    for (const [x, other] of [[a, nb], [b, na]]) {
      const m = x.mile || (x.mile = []);
      m.push({ s: when.index, y: when.year, d: when.dayInSeason, k, w: other });
      if (m.length > BOND.miles) m.splice(0, m.length - BOND.miles);
    }
    this._petsMemo = null;
    const tell = text => { for (const id of new Set([a.owner, b.owner])) if (id && this.players[id]) this._notice(id, text); };
    if (k === 'friend') this._ponySay(a, `${nb} is my friend now!`, true);
    else if (k === 'best') {
      tell(`\u{1F91D} ${na} and ${nb} are best friends now! They work faster together`);
      if (a.town && this._townNote) this._townNote(a.town.id, `${na} and ${nb} became best friends`);
      this._ponySay(a, `${nb} is my best friend!`, true);
    } else if (k === 'sweetheart') {
      tell(`\u{1F495} ${na} and ${nb} are sweethearts!`);
      if (a.town && this._townNote) this._townNote(a.town.id, `${na} and ${nb} are sweethearts`);
      this._ponySay(a, `\u{1F495} I really like you, ${nb}...`, true);
      if (this.chatQueue) this.chatQueue.push({ id: b.id, text: `\u{1F495} I really like you too, ${na}!`, at: this.tick + secondsToTicks(CHATTER.reply) });
      else this._ponySay(b, `\u{1F495} I really like you too, ${na}!`, true);
    } else if (k === 'engaged') {
      this._ponySay(a, `\u{1F48D} ${nb}, will you marry me?`, true);
      if (this.chatQueue) this.chatQueue.push({ id: b.id, text: `Yes! Yes, ${na}!`, at: this.tick + secondsToTicks(CHATTER.reply) });
      else this._ponySay(b, `Yes! Yes, ${na}!`, true);
    }
  },

  /** Town ponies who are not asleep, away or in a stall: { town id: [pony] }. */
  _friendsTowns() {
    const out = {};
    for (const a of Object.values(this.animals.animals)) {
      if (!a.town || !a.owner || !a.look || a.stall || (this.animals.away && this.animals.away[a.id])) continue;
      (out[a.town.id] || (out[a.town.id] = [])).push(a);
    }
    return out;
  },
  /** Every game hour (from ponyFlavour.js _flavourTick): free-time chats and play, dinner together, and dates. */
  _friendsHour(hour) {
    for (const list of Object.values(this._friendsTowns())) {
      for (const a of list) if (a.heart) { const b = this.animals.animals[a.heart]; if (!b || !b.town || b.town.id !== a.town.id || !b.look || PonyLook.sexOf(b.look) === PonyLook.sexOf(a.look)) { delete a.heart; delete a.wed; } }
      const groups = { free: [], play: [], dinner: {} }, done = new Set();
      for (const a of list) {
        const blk = this._lifeBlock(a);
        if (blk === 'dinner' && a.town.house) (groups.dinner[a.town.house] || (groups.dinner[a.town.house] = [])).push(a);
        else if (blk === 'play') groups.play.push(a);
        else if (blk === 'free' && !this._lifeShopping(a, blk)) {
          const d = this._friendsDate(a);
          if (!d) { groups.free.push(a); continue; }
          const b = d.with, key = Friends.pairKey(a, b);
          if (done.has(key)) continue;
          done.add(key); this._bondUp(a, b, 'date');
          if (this._wedPropose && this._wedPropose(a, b)) continue;                                   // (a proposal: townFamily.js)
          if (this._rand() < 0.5) this._ponySay(this._rand() < 0.5 ? a : b, d.date.says[Math.floor(this._rand() * d.date.says.length)]);
        }
      }
      if (hour === 20 || Math.floor(hour) === 20) for (const home of Object.values(groups.dinner)) for (let i = 0; i < home.length; i++) for (let j = i + 1; j < home.length; j++) this._bondUp(home[i], home[j], 'dinner');
      for (const [g, why] of [[groups.free, 'chat'], [groups.play, 'play']]) this._friendsChats(g, why, done);
    }
  },
  /** Ponies in the square find someone to talk to (or play with): an old friend more often than a stranger. */
  _friendsChats(group, why, done) {
    if (group.length < 2) return;
    const order = group.slice().sort(() => this._rand() - 0.5);
    for (const a of order) {
      const others = group.filter(b => b !== a && !done.has(Friends.pairKey(a, b)));
      if (!others.length) continue;
      const w = others.map(b => 1 + ((a.pals || {})[b.id] || 0)), total = w.reduce((s, x) => s + x, 0);
      let r = this._rand() * total, b = others[others.length - 1];
      for (let i = 0; i < others.length; i++) { r -= w[i]; if (r <= 0) { b = others[i]; break; } }
      done.add(Friends.pairKey(a, b));
      const n = this._bondUp(a, b, why);
      if (this._rand() < BOND.talk && this._chatConverse && why !== 'play' && !(a.chatQuietT > this.tick) && !(b.chatQuietT > this.tick)) { this._chatConverse(a, b); continue; }   // (a real conversation: ponyChatter.js)
      if (this._rand() < BOND.talk) {
        const nb = Stable.nameOf(b), l = Friends.level(n);
        const say = why === 'play' ? [`Tag, you're it, ${nb}!`, `Let's play, ${nb}!`] : !l || l.id === 'acquaintance' ? [`Nice to meet you, ${nb}!`, `Hi there, ${nb}!`] : l.id === 'friend' ? [`How was your day, ${nb}?`, `Good to see you, ${nb}!`] : [`${nb}, you're the best!`, `There you are, ${nb}!`];
        this._ponySay(a, say[Math.floor(this._rand() * say.length)]);
      }
    }
  },

  /** A pony's date right now, or null: { with: its sweetheart, kind, date: BOND.dates entry, spot: where it stands }. Both must be free. */
  _friendsDate(a) {
    if (!a.heart || !a.town) return null;
    const b = this.animals.animals[a.heart];
    if (!b || !b.town || b.town.id !== a.town.id || b.stall) return null;
    for (const x of [a, b]) { const blk = this._lifeBlock(x); if (blk !== 'free' || this._lifeShopping(x, blk)) return null; }
    const day = Seasons.at(this.tick).day, key = Friends.pairKey(a, b), s = Life.seed(key + ':' + day);
    if (!Life.restDay(day) && (s % 100) >= BOND.dateChance * 100) return null;
    const kinds = Object.keys(BOND.dates), kind = kinds[(s >>> 8) % kinds.length];
    const t = this._ensureTowns()[a.town.id];
    if (!t) return null;
    const at = this._friendsDateSpot(t, kind, key, day, s), side = a.id < b.id ? -0.6 : 0.6;
    return { with: b, kind, date: BOND.dates[kind], spot: { x: at.x + side, y: at.y, r: 0.8 } };
  },
  /** Where a couple's date is today: a patch of open grass for a picnic, a point that moves round town for a walk, the square for the sunset. */
  _friendsDateSpot(t, kind, key, day, s) {
    if (kind === 'walk') { const ang = (s % 628) / 100 + Math.floor(this.tick / secondsToTicks(20)) * 0.8; return { x: t.x + Math.cos(ang) * 8, y: t.y + Math.sin(ang) * 8 }; }
    if (kind === 'sunset') return { x: t.x + 0.5, y: t.y + 2 };
    const memo = this._datePlaces || (this._datePlaces = {}), mk = key + ':' + day;
    if (memo[mk]) return memo[mk];
    const ang = (s % 628) / 100, d = Math.max(6, Math.min(14, t.r * 0.35)), cx = Math.round(t.x + Math.cos(ang) * d), cy = Math.round(t.y + Math.sin(ang) * d);
    let spot = { x: t.x + 0.5, y: t.y + 2 };
    search: for (let r = 0; r < 8; r++) for (let y = cy - r; y <= cy + r; y++) for (let x = cx - r; x <= cx + r; x++) {
      if (Math.max(Math.abs(x - cx), Math.abs(y - cy)) !== r) continue;
      if (this.map.tile(x, y) === TILE.GRASS && PileSpots.clear(this.map, x, y) && PileSpots.clear(this.map, x - 1, y) && PileSpots.clear(this.map, x + 1, y)) { spot = { x: x + 0.5, y: y + 0.5 }; break search; }
    }
    for (const k of Object.keys(memo)) if (!k.endsWith(':' + day)) delete memo[k];
    return (memo[mk] = spot);
  },
  /** Friends hanging out: the spot a free pony stands at in its circle of friends ({ x, y, r, face, with }), or null with no friend free. The
   *  circle is everyone joined by friendship who is free (or playing) now, worked out once for all of them every HANG.every seconds; it stands
   *  round the square spot of its first member, in id order. */
  _friendsHang(a, b) {
    if (!a.pals || !a.town) return null;
    const slot = Math.floor(this.tick / secondsToTicks(HANG.every)), memo = this._hangMemo && this._hangMemo.slot === slot ? this._hangMemo : (this._hangMemo = { slot, at: {} });
    if (a.id in memo.at) return memo.at[a.id];
    const A = this.animals.animals, away = this.animals.away || {}, friend = BOND.levels[1].at;
    const freeNow = x => {
      if (!x || !x.town || x.town.id !== a.town.id || !x.look || x.stall || away[x.id]) return false;
      const blk = this._lifeBlock(x);
      if (blk !== b || this._lifeShopping(x, blk)) return false;
      return !(x.heart && this._friendsDate && this._friendsDate(x));                                   // (sweethearts on a date go off on their own)
    };
    const crew = [a], seen = new Set([a.id]);
    for (let k = 0; k < crew.length && crew.length < HANG.most; k++)
      for (const [id, n] of Object.entries(crew[k].pals || {})) {
        if (n < friend || seen.has(id)) continue;
        seen.add(id); const x = A[id];
        if (freeNow(x)) { crew.push(x); if (crew.length >= HANG.most) break; }
      }
    if (crew.length < 2) { memo.at[a.id] = null; return null; }
    crew.sort((p, q) => (p.id < q.id ? -1 : 1));
    const t = this._ensureTowns()[a.town.id];
    if (!t) { for (const x of crew) memo.at[x.id] = null; return null; }
    const c = this._lifeSquareSpot(crew[0], t), n = crew.length, r = 0.75 + 0.18 * n;
    crew.forEach((x, i) => {
      const ang = (i / n) * Math.PI * 2 + 0.4, best = crew.filter(y => y !== x).sort((p, q) => ((x.pals || {})[q.id] || 0) - ((x.pals || {})[p.id] || 0))[0];
      if (!(x.id in memo.at)) memo.at[x.id] = { x: c.x + Math.cos(ang) * r, y: c.y + Math.sin(ang) * r * 0.75, r: 0.45, face: { x: c.x, y: c.y }, with: best };
    });
    return memo.at[a.id];
  },
  /** "Hanging out with Pip", or ''. */
  _friendsHangLabel(a, b = this._lifeBlock(a)) {
    if (b !== 'free' && b !== 'play') return '';
    const g = this._friendsHang(a, b);
    return g && g.with ? `\u{1F60A} Hanging out with ${Stable.nameOf(g.with)}` : '';
  },
  /** "On a date with Honeydew: a picnic", or ''. */
  _friendsDateLabel(a) {
    const d = this._friendsDate(a);
    return d ? `${d.date.icon} On a date with ${Stable.nameOf(d.with)}: ${d.date.name}` : '';
  },

  /** For a pony's card: its sweetheart's name, and its friends' names (best friends come from _bestFriends). */
  _friendsOf(a) {
    const friends = [];
    for (const [id, n] of Object.entries(a.pals || {})) { const l = Friends.level(n), b = this.animals.animals[id]; if (b && l && l.id === 'friend') friends.push(Stable.nameOf(b)); }
    const h = a.heart && this.animals.animals[a.heart];
    const sp = a.spouse && (this.animals.animals[a.spouse] || (this.animals.away || {})[a.spouse]);
    const wed = a.wed && typeof Households !== 'undefined' ? Households.dateOf(a.wed) : null;
    return { heart: h ? Stable.nameOf(h) : '', spouse: sp ? Stable.nameOf(sp) : '', wed: wed || undefined, friends, miles: a.mile || undefined, date: (this._friendsDate(a) || {}).kind || '' };
  },
  /** The Town window's friendships: pairs of friends and best friends, and the sweethearts (on a date now or not). */
  _friendsSummary(t) {
    const list = this._friendsTowns()[t.id] || [], ids = new Set(list.map(a => a.id)), seen = new Set();
    let friends = 0, best = 0;
    const couples = [];
    for (const a of list) for (const [id, n] of Object.entries(a.pals || {})) {
      if (!ids.has(id)) continue;
      const b = this.animals.animals[id], key = Friends.pairKey(a, b);
      if (seen.has(key)) continue;
      seen.add(key);
      const l = Friends.level(n);
      if (a.heart === id) couples.push({ a: Stable.nameOf(a), b: Stable.nameOf(b), date: (this._friendsDate(a) || {}).kind || '' });
      else if (l && l.id === 'best') best++;
      else if (l && l.id === 'friend') friends++;
    }
    return { friends, best, couples };
  },

  /* ------------------------------------------------ saves ------------------------------------------------ */
  /** Before a save: every pony in a friendship has a pedigree id to be saved by. */
  _friendsPrepSave() {
    if (typeof Pedigree === 'undefined') return;
    for (const a of Object.values(this.animals.animals)) {
      if (!a.pals && !a.heart && !a.spouse && !a.mother && !a.father) continue;
      Pedigree.ensure(a);
      for (const k of ['mother', 'father']) { const p = a[k] && (this.animals.animals[a[k]] || (this.animals.away || {})[a[k]]); if (p && p.look) Pedigree.ensure(p); }
      const sp = a.spouse && (this.animals.animals[a.spouse] || (this.animals.away || {})[a.spouse]); if (sp && sp.look) Pedigree.ensure(sp);
      for (const id of Object.keys(a.pals || {})) { const b = this.animals.animals[id]; if (b && b.look) Pedigree.ensure(b); }
    }
  },
  /** A pony's bonds and sweetheart for its save, by pedigree id. */
  _friendsSave(a) {
    const fam = {};                                                                                   // (a family: townFoals.js)
    if (a.due) fam.due = a.due;
    if (Number.isFinite(a.foalD)) fam.foalD = a.foalD;
    if (Number.isFinite(a.bday)) fam.bday = a.bday;
    if (typeof Pedigree === 'undefined' || (!a.pals && !a.heart && !a.mile && !a.spouse && !a.mother && !a.father)) return fam;
    const uid = b => (b && Array.isArray(b.ped) ? b.ped[Pedigree.U] : null), out = {};
    const pals = {};
    for (const [id, n] of Object.entries(a.pals || {})) { const u = uid(this.animals.animals[id]); if (u) pals[u] = n; }
    if (Object.keys(pals).length) out.palsU = pals;
    const h = a.heart && uid(this.animals.animals[a.heart]);
    if (h) out.heartU = h;
    if (h && Number.isFinite(a.heartD)) out.heartD = a.heartD;
    if (h && a.wed) out.wed = a.wed;
    const sp = a.spouse && uid(this.animals.animals[a.spouse] || (this.animals.away || {})[a.spouse]);
    if (sp) out.spouseU = sp;
    if (a.mile && a.mile.length) out.mile = a.mile;
    for (const k of ['mother', 'father']) { const u = a[k] && uid(this.animals.animals[a[k]] || (this.animals.away || {})[a[k]]); if (u) out[k + 'U'] = u; }
    return Object.assign(out, fam);
  },
  /** After the ponies are back: their bonds and sweethearts, from pedigree ids to today's animal ids. `list` is [[pony, its save]]. */
  _friendsRestore(list) {
    if (typeof Pedigree === 'undefined') return;
    const byUid = {};
    for (const a of Object.values(this.animals.animals)) if (Array.isArray(a.ped)) byUid[a.ped[Pedigree.U]] = a;
    for (const a of Object.values(this.animals.away || {})) if (Array.isArray(a.ped) && !byUid[a.ped[Pedigree.U]]) byUid[a.ped[Pedigree.U]] = a;
    for (const [a, q] of list) {
      if (q.palsU) for (const [u, n] of Object.entries(q.palsU)) { const b = byUid[u]; if (b && b !== a) (a.pals || (a.pals = {}))[b.id] = n; }
      if (q.heartU && byUid[q.heartU] && byUid[q.heartU] !== a) { a.heart = byUid[q.heartU].id; if (Number.isFinite(q.heartD)) a.heartD = q.heartD; if (q.wed) a.wed = q.wed; }
      if (q.spouseU && byUid[q.spouseU] && byUid[q.spouseU] !== a) a.spouse = byUid[q.spouseU].id;
      for (const k of ['mother', 'father']) if (q[k + 'U'] && byUid[q[k + 'U']] && byUid[q[k + 'U']] !== a) a[k] = byUid[q[k + 'U']].id;
      if (q.due) a.due = q.due;
      if (Number.isFinite(q.foalD)) a.foalD = q.foalD;
      if (Number.isFinite(q.bday)) a.bday = q.bday;
    }
  }
});
