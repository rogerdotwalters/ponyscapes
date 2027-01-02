'use strict';
/* CLIENT - the hunger / thirst bars and the clock. Bars turn orange when low and red + pulsing at zero. */
class VitalBar {
  /** @param {{root, fill, label, config:{max,lowThreshold}, words:{ok,low,empty}}} opts */
  constructor({ root, fill, label, config, words }) { Object.assign(this, { root, fill, label, config, words }); this.shown = -1; }

  update(value, mode = 'normal') {
    const resting = mode === 'resting';                                            // (a bar can show 'Resting...' in blue)
    if (resting) mode = 'normal';
    const key = Math.ceil(value) + '/' + this.config.max + mode + resting;
    if (key === this.shown) return;
    this.shown = key;
    this.root.classList.toggle('resting', resting);
    this.root.style.display = mode === 'off' ? 'none' : '';                        // 'off' hides the bar
    this.root.classList.toggle('superficial', mode === 'cosmetic');               // 'superficial' shows it, dashed: it never hurts
    const { max, lowThreshold } = this.config;
    this.fill.style.width = (100 * value / max) + '%';
    const hurts = (CONFIG.sim.vitalModes[mode] || CONFIG.sim.vitalModes.normal).penalty;
    this.root.classList.toggle('low', value > 0 && value <= lowThreshold);
    this.root.classList.toggle('starving', value <= 0 && hurts);
    this.label.textContent = resting ? 'Resting...' : value <= 0 ? this.words.empty : value <= lowThreshold ? this.words.low : this.words.ok;
  }
}

const CALENDAR_FOLD_KEY = 'ponyscapes.calendarFolded';
/** The season bar at the top: the season's name and icon, the day in it, a bar that fills as it passes (a notch per day), and a word when a new one begins. */
class SeasonUI {
  /** The date card (a grid of 2 columns x 3 rows): the season across the top; the calendar across the middle, a week of seven boxes three times over, one box
   *  for every day of the season (the days gone by are filled, today is lit); the time of day (picture and name) and today's weather side by side below. */
  constructor({ root, game }) {
    this.root = root; this.game = game || null; this.shown = ''; this.season = null; this.cells = []; this.cellsFor = 0; this.info = null; this.openDay = 0; this.bdays = {};
    const head = root.querySelector('.sbHead');
    if (head && !head.querySelector('.sbFold')) { const f = document.createElement('span'); f.className = 'sbFold'; f.textContent = '\u25BE'; head.appendChild(f); }
    try { const k = localStorage.getItem(CALENDAR_FOLD_KEY); if (k === '1' || (k === null && innerHeight < 520)) root.classList.add('folded'); } catch (e) { /* shown */ }   // (folded to start with on a little screen)
    if (head) head.addEventListener('click', () => this.fold(!root.classList.contains('folded')));          // tap the season's name: the calendar folds away (or comes back)
    const cal = root.querySelector('.sbCal');
    if (cal) cal.addEventListener('click', e => { const c = e.target.closest('i[data-day]'); if (c) this.showDay(+c.dataset.day); });
    if (game && game.events) {
      game.events.on('petsChanged', () => { this.dayKey = ''; if (this.openDay) this._refreshEvent(); });   // (a pony's birthday shows once the server has sent it)
      game.events.on('inventoryChanged', () => { if (this.openDay) this._refreshEvent(); });
      game.events.on('gridChanged', () => { if (this.openDay) this._refreshEvent(); });
    }
  }
  /** Fold the calendar away (just the season, the time and the weather stay) or show it; remembered in this browser. */
  fold(on) {
    this.root.classList.toggle('folded', !!on);
    const f = this.root.querySelector('.sbFold'); if (f) f.textContent = on ? '\u25B8' : '\u25BE';
    if (on) this.closeEvent();
    try { localStorage.setItem(CALENDAR_FOLD_KEY, on ? '1' : '0'); } catch (e) { /* this visit only */ }
  }
  /** Your ponies' birthdays this season: { day: [pet, ...] } (pets from the server, each with its birthday: partySystem.js). */
  _birthdays(info) {
    const out = {}, pets = this.game ? this.game.pets || [] : [];
    for (const p of pets) if (p.birthday && !p.gentling && p.birthday.season === info.index) (out[p.birthday.day] = out[p.birthday.day] || []).push(p);
    return out;
  }
  /** Friendship milestones of your ponies this season (townFriends.js): { day: [{ k, a, b }] }, each pair once. */
  _miles(info) {
    const out = {}, seen = new Set(), pets = this.game ? this.game.pets || [] : [];
    for (const p of pets) for (const m of (p.bonds && p.bonds.miles) || []) {
      if (m.s !== info.index || m.y !== info.year) continue;
      const a = SeasonUI.petName(p), key = m.d + ':' + m.k + ':' + (m.k === 'foal' ? m.w : [a, m.w].sort().join('|'));   // (a foal's birth once, not once a parent)
      if (seen.has(key)) continue;
      seen.add(key); (out[m.d] = out[m.d] || []).push({ k: m.k, a, b: m.w });
    }
    for (const p of pets) {                                                                         // a wedding to come (townFamily.js)
      const w = p.bonds && p.bonds.wed;
      if (!w || w.s !== info.index || w.y !== info.year || !p.bonds.heart) continue;
      const a = SeasonUI.petName(p), key = w.d + ':wedding:' + [a, p.bonds.heart].sort().join('|');
      if (seen.has(key)) continue;
      seen.add(key); (out[w.d] = out[w.d] || []).push({ k: 'wedding', a, b: p.bonds.heart });
    }
    for (const p of pets) {                                                                         // a foal on the way (townFoals.js)
      const d = p.fam && p.fam.due;
      if (!d || d.s !== info.index || d.y !== info.year || !p.bonds || !p.bonds.spouse) continue;
      const a = SeasonUI.petName(p), key = d.d + ':due:' + [a, p.bonds.spouse].sort().join('|');
      if (seen.has(key)) continue;
      seen.add(key); (out[d.d] = out[d.d] || []).push({ k: 'due', a, b: p.bonds.spouse });
    }
    return out;
  }
  static mileText(m) { return m.k === 'foal' ? `\u{1F476} ${m.b} was born` : m.k === 'due' ? `\u{1F37C} ${m.a} and ${m.b}'s foal is due` : m.k === 'wedding' ? `\u{1F492} ${m.a} and ${m.b}'s wedding` : m.k === 'married' ? `\u{1F48D} ${m.a} and ${m.b} got married` : m.k === 'engaged' ? `\u{1F48D} ${m.a} and ${m.b} got engaged` : m.k === 'sweetheart' ? `\u{1F495} ${m.a} and ${m.b} became sweethearts` : m.k === 'best' ? `\u{1F91D} ${m.a} and ${m.b} became best friends` : `\u{1F60A} ${m.a} and ${m.b} became friends`; }
  update(info, weather) {
    this.info = info;
    const s = info.season, day = `${s.id}|${info.index}|${info.day}|${info.dayInSeason}|${info.length}|${info.year}|${weather ? weather.t : ''}`;
    if (day === this.dayKey) return;                                                 // (same day, same sky, no new pets list: nothing to look at again)
    this.dayKey = day;
    this.miles = this._miles(info);
    const bdays = this._birthdays(info), bkey = Object.keys(bdays).map(d => d + ':' + bdays[d].map(SeasonUI.petName).join('.')).join(',') + '|' + Object.keys(this.miles).map(d => d + ':' + this.miles[d].map(SeasonUI.mileText).join('.')).join(',');   // (the names too: they are in the day boxes' titles)
    const text = `${day}|${bkey}`;
    this.bdays = bdays;
    const hk = info.index + ':' + info.length; if (hk !== this.holidaysFor) { this.holidaysFor = hk; this.holidays = typeof Holidays !== 'undefined' ? Holidays.season(info.index, info.length) : {}; }      // the town events of this season (townEvents.js)
    if (text === this.shown) return;
    this.shown = text;
    const els = this.els || (this.els = {}), q = sel => els[sel] || (els[sel] = this.root.querySelector(sel)), put = (el, k, v) => { if (el[k] !== v) el[k] = v; };   // (writes only what changed: this runs again each time the pets list comes in)
    if (this.root.style.getPropertyValue('--season') !== s.color) this.root.style.setProperty('--season', s.color);
    put(q('.sbIcon'), 'textContent', s.icon); put(q('.sbName'), 'textContent', s.name);
    const sky = weather && Weather.TYPES[weather.t], sbw = q('.sbWeather'); put(sbw, 'textContent', sky ? sky.icon : ''); put(sbw.parentNode, 'title', sky ? sky.name : '');      // today's weather
    put(q('.sbDate'), 'textContent', SeasonUI.dayName(info.dayInSeason, info.day % 7) + (typeof Life !== 'undefined' && Life.restDay(info.day) ? ' · Rest day' : ''));
    put(this.root, 'title', `${s.name}, day ${info.dayInSeason} of ${info.length}, year ${info.year}`);
    this._calendar(info);
    if (this.season && this.season !== s.id) {                                       // a new season: say so for a moment
      const news = q('.sbNews'); news.hidden = false; news.textContent = `${s.icon} ${s.name} has begun!`;
      news.style.animation = 'none'; void news.offsetWidth; news.style.animation = '';
    }
    this.season = s.id;
  }
  /** "Monday the 1st". The weekdays run on through every season and year without a break (day 1 of the world is a Monday), so a season that ends on a Friday
   *  is followed by one that begins on a Saturday. */
  static dayName(day, weekday) {
    const week = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'], mod100 = day % 100, mod10 = day % 10;
    const suffix = mod100 >= 11 && mod100 <= 13 ? 'th' : mod10 === 1 ? 'st' : mod10 === 2 ? 'nd' : mod10 === 3 ? 'rd' : 'th';
    return `${week[weekday % 7]} the ${day}${suffix}`;
  }
  /** One box per day, a week of seven to a row (Monday first): the season's first day sits in the column of its weekday, so the columns are always the same weekdays.
   *  Boxes before the first day and after the last stay blank. Always at least three rows. */
  _calendar(info) {
    const cal = this.root.querySelector('.sbCal'), offset = (((info.day - info.dayInSeason + 1) % 7) + 7) % 7;
    const rows = Math.max(3, Math.ceil((offset + info.length) / 7)), count = rows * 7, key = `${count}:${offset}:${info.length}`;
    if (this.cellsFor !== key) {
      cal.innerHTML = ''; this.cells = [];
      cal.style.setProperty('--rows', rows);
      for (let i = 0; i < count; i++) { const c = document.createElement('i'), day = i - offset + 1; c.textContent = day >= 1 && day <= info.length ? day : ''; cal.appendChild(c); this.cells.push(c); }       // (each box wears its day number)
      this.cellsFor = key;
    }
    this.cells.forEach((c, i) => {
      const day = i - offset + 1, b = this.bdays[day], m = (this.miles || {})[day], h = (this.holidays || {})[day];
      const cls = (day < 1 || day > info.length ? 'blank' : day < info.dayInSeason ? 'past' : day === info.dayInSeason ? 'today' : '') + (b && day >= 1 ? ' bday' : '') + (m && !b && day >= 1 ? (m.some(q => q.k === 'wedding' || q.k === 'married') ? ' mile wed' : ' mile') : '') + (h && !b && !m ? ' ev' : '');
      if (c.className !== cls) c.className = cls;                                                  // (only what changed is written: no restyle when nothing did)
      const ico = h && !b && !m ? h[0].icon : undefined; if (c.dataset.ico !== ico) { if (ico === undefined) delete c.dataset.ico; else c.dataset.ico = ico; }
      const dd = day >= 1 && day <= info.length ? String(day) : undefined; if (c.dataset.day !== dd) { if (dd === undefined) delete c.dataset.day; else c.dataset.day = dd; }
      const title = [...(h || []).map(e => e.icon + ' ' + e.name), b ? '\u{1F382} ' + b.map(p => SeasonUI.petName(p)).join(', ') : '', ...(m || []).map(SeasonUI.mileText)].filter(Boolean).join('\n');
      if (c.title !== title) c.title = title;
    });
  }
  static petName(p) { return p.look ? PonyLook.describe(p.look).name : (AnimalDefs[p.type] || { name: 'Pony' }).name; }
  /** Tap a day: what happens on it (the birthdays of your ponies: name and picture; how far off it is; a present to wrap at home). */
  showDay(day) {
    if (this.openDay === day) { this.closeEvent(); return; }
    this.openDay = day; this._refreshEvent();
  }
  closeEvent() { this.openDay = 0; this.eventHtml = ''; const el = document.getElementById('calEvent'); if (el) el.hidden = true; }
  _refreshEvent() {
    const info = this.info, g = this.game, day = this.openDay;
    if (!info || !day) return;
    let el = document.getElementById('calEvent');
    if (!el) {
      el = document.createElement('div'); el.id = 'calEvent'; document.body.appendChild(el);
      el.addEventListener('click', e => {
        if (e.target.closest('.ceClose')) { this.closeEvent(); return; }
        const w = e.target.closest('button[data-wrap]'); if (w && g) g.wrapGift(+w.dataset.wrap);
      });
    }
    const r = this.root.getBoundingClientRect();
    el.style.left = Math.round(r.left) + 'px'; el.style.top = Math.round(r.bottom + 6) + 'px';
    const pets = this.bdays[day] || [], esc = t => String(t).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
    const diff = day - info.dayInSeason, when = diff === 0 ? '<b class="ceToday">Today!</b>' : diff > 0 ? `in ${diff} day${diff === 1 ? '' : 's'}` : `${-diff} day${diff === -1 ? '' : 's'} ago`;
    const title = `${info.season.icon} ${SeasonUI.dayName(day, (info.day + diff) % 7)}`;
    let body = '';
    const hol = (this.holidays || {})[day] || [], holHtml = hol.map(e => `<div class="ceHoliday"><b>${e.icon} ${esc(e.name)}</b> <span class="ceWhen">${when}</span><p>${esc(e.blurb)}${e.id === 'apple_harvest' ? '' : ` From ${EVENT_HOURS.start}:00 to ${EVENT_HOURS.end}:00 in every town with ponies of yours.`}</p></div>`).join('');
    const miles = (this.miles || {})[day] || [], mileHtml = holHtml + miles.map(m => `<p class="ceMile">${esc(SeasonUI.mileText(m))}</p>`).join('');
    if (!pets.length) body = mileHtml || `<p class="ceNone">Nothing planned${diff === 0 ? ' today' : ''}.</p>`;
    else {
      const towns = (g && g.map && g.worldMap && g.worldMap.townInfo) || (g && g.map && g.map.townInfo) || {};
      body = pets.map((p, i) => `<div class="cePony"><canvas class="cePic" width="92" height="80" data-i="${i}"></canvas><div><div class="ceName">\u{1F382} ${esc(SeasonUI.petName(p))}'s birthday</div><div class="ceWhen">${when}</div>` +
        `<div class="ceParty">${diff === 0 ? 'A party ' + (p.town && towns[p.town] ? 'in ' + esc(towns[p.town].name) + ' ' : 'in town ') + 'from 16:00 to 19:00: go and dance!' : 'A party in its town, from 16:00 to 19:00.'}</div></div></div>`).join('');
      body += mileHtml + this._giftHtml(g);
    }
    const html = `<div class="ceHead"><b>${title}</b><button class="ceClose" aria-label="Close">\u00d7</button></div>${body}`;
    if (html === this.eventHtml && !el.hidden) return;                          // (unchanged: never rebuild the buttons under a finger)
    this.eventHtml = html; el.innerHTML = html;
    el.querySelectorAll('canvas.cePic').forEach(c => { const p = pets[+c.dataset.i]; if (p && typeof renderAnimalPortrait === 'function') renderAnimalPortrait(c, p.type, p.look); });
    el.hidden = false;
  }
  /** The present part: how many you have wrapped, and (at home, with paper) what in your bag you could wrap. */
  _giftHtml(g) {
    if (!g || !g.inventory) return '';
    const inv = g.inventory, wrapped = inv.count('wrapped_gift'), paper = inv.count('wrapping_paper'), home = Gifts.isHome(g.map);
    let out = `<div class="ceGift"><div class="ceGiftHead">\u{1F381} Presents</div>`;
    if (wrapped) out += `<p>You have ${wrapped} wrapped present${wrapped === 1 ? '' : 's'}: on the day, drag one onto the birthday pony (or tap it with the present in hand).</p>`;
    if (!home) out += `<p>Wrap a present <b>at home</b>: go inside your house with Wrapping Paper${paper ? ` (you have ${paper})` : ' (the General Store sells it)'}.</p>`;
    else if (!paper) out += '<p>You need Wrapping Paper to wrap a present: the General Store sells it, or make it from string and pink dye.</p>';
    else {
      const seen = new Set(), btns = [];
      for (let i = 0; i < inv.size; i++) { const id = inv.itemIdAt(i); if (!id || seen.has(id) || !Gifts.wrappable(id)) continue; seen.add(id); btns.push(`<button data-wrap="${i}" title="Wrap the ${ItemDefs[id].name}">${ItemDefs[id].name}</button>`); }
      out += `<p>Wrap something from your bag (${paper} sheet${paper === 1 ? '' : 's'} of paper):</p><div class="ceWrap">${btns.join('') || '<i>Your bag is empty</i>'}</div>`;
    }
    return out + '</div>';
  }
}

/** The time of day as a picture, not a number: the sun climbing and setting, the moon at night (next to the season bar).
 *  Phases follow the day length on the Admin page (dawn and dusk from GameSettings.dayHours). */
const DayPhases = (() => {
  const LIST = [
    { id: 'predawn',  name: 'Pre-Dawn',        art: 'moon',  color: '#f2c94c' },
    { id: 'morning',  name: 'Morning',         art: 'rise',  color: '#f2c94c' },
    { id: 'noon',     name: 'Noon',            art: 'sun',   color: '#f5c242', ray: '#e8862a' },
    { id: 'highnoon', name: 'High Noon',       art: 'blaze', color: '#f8d548' },
    { id: 'evening',  name: 'Evening',         art: 'sun',   color: '#ee8a2e', ray: '#e0762e' },
    { id: 'glow',     name: "Sun's Last Glow", art: 'rise',  color: '#d8433a' },
    { id: 'night',    name: 'Night',           art: 'night', color: '#e8e0b0' }
  ];
  /** The phase at an hour (0..24). */
  function at(hour) {
    const { dawn, dusk } = GameSettings.dayHours(), mid = (dawn + dusk) / 2, h = hour;
    const id = h >= dawn - 2.5 && h < dawn ? 'predawn' : h >= dawn && h < mid - 2 ? 'morning' : h >= mid - 2 && h < mid - 0.5 ? 'noon'
      : h >= mid - 0.5 && h < mid + 1.25 ? 'highnoon' : h >= mid + 1.25 && h < dusk - 1 ? 'evening' : h >= dusk - 1 && h < dusk + 1.25 ? 'glow' : 'night';
    return LIST.find(p => p.id === id);
  }
  /** Paints a phase's 20 x 20 pixel icon into a canvas (drawn scaled up with hard edges by CSS). */
  function paint(canvas, ph) {
    const g = canvas.getContext('2d'), N = 20, C = 10; canvas.width = N; canvas.height = N; g.clearRect(0, 0, N, N);
    const px = (x, y, c) => { g.fillStyle = c; g.fillRect(x, y, 1, 1); }, { shade, light } = PixelCharacter.util;
    const disc = (cx, cy, r, fill, cut) => { for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) { const d = Math.hypot(x + 0.5 - cx, y + 0.5 - cy); if (d <= r && (!cut || cut(x, y))) px(x, y, fill(x, y, d)); } };
    const rays = (cx, cy, r, col, dirs) => { for (const a of dirs) { const dx = Math.cos(a), dy = Math.sin(a); for (let k = 0; k < 2; k++) px(Math.round(cx - 0.5 + dx * (r + 2 + k)), Math.round(cy - 0.5 + dy * (r + 2 + k)), col); } };
    const all8 = [0, 1, 2, 3, 4, 5, 6, 7].map(i => i * Math.PI / 4);
    if (ph.art === 'moon' || ph.art === 'night') {                                             // a crescent
      disc(C - 1, C, 6.5, (x, y) => (x < C - 4 ? light(ph.color, 0.2) : ph.color), (x, y) => Math.hypot(x + 0.5 - (C + 2.5), y + 0.5 - (C - 2)) > 5.6);
      if (ph.art === 'night') for (const [x, y] of [[15, 4], [16, 12], [13, 16]]) { px(x, y, '#ffffff'); }
    } else if (ph.art === 'rise') {                                                          // half a sun on the horizon, rays above
      disc(C, 13, 6, (x, y) => (y < 10 ? light(ph.color, 0.18) : ph.color), (x, y) => y < 13);
      rays(C, 13, 6, ph.color, [-Math.PI / 2, -Math.PI / 4, -3 * Math.PI / 4, -Math.PI / 8 * 7 + Math.PI, -Math.PI / 8 * 9 + Math.PI].slice(0, 3));
      for (const s of [-1, 1]) for (let k = 0; k < 2; k++) px(C - 0.5 + s * (9 + k) | 0, 12, ph.color);
    } else if (ph.art === 'sun') {                                                           // a round sun with rays all round
      disc(C, C, 5.2, (x, y, d) => (d > 4.2 ? shade(ph.color, 0.9) : ph.color));
      rays(C, C, 5.2, ph.ray || ph.color, all8);
    } else {                                                                                 // high noon: big and blazing, white-hot in the middle
      disc(C, C, 6, (x, y, d) => (d < 2 ? '#fffbe0' : d < 3.6 ? '#fff0a0' : d > 5 ? shade(ph.color, 0.9) : ph.color));
      rays(C, C, 6, ph.color, all8);
    }
  }
  return { LIST, at, paint };
})();

class ClockUI {
  constructor({ root }) { this.root = root; this.shown = ''; this.canvas = root.querySelector('canvas'); this.label = root.querySelector('.sbPhase'); }
  update(hour) {
    const ph = DayPhases.at(hour);
    if (ph.id === this.shown) return;
    this.shown = ph.id; DayPhases.paint(this.canvas, ph);
    this.label.textContent = ph.name; this.root.dataset.phase = ph.id; this.root.title = ph.name;
  }
}
