'use strict';
/* CLIENT - the Town window (T), in four tabs:
 *   Overview  what the town has at a glance: workers by job, projects under way, what is stored, and what to do next
 *   Towns     every town: its tier, residents and beds, happiness, and each home with who lives there (townSystem.js)
 *   Ponies    every pony of yours with its job (Woodcutter / Gatherer / Farmer / Builder / Guard / Helper / none) and what it is doing right now
 *   Build     building projects: plan one near you, see what it still needs, hand over what you carry, call it off
 *   Storage   what you can carry, every stockpile (take things out when you stand at it), upgradable buildings
 * The server decides everything (workSystem.js, stockpiles.js); this only shows it and sends what you click. */
const TOWN_TABS = [['overview', 'Today', '\u2B50'], ['towns', 'Towns', '\u{1F3D8}\uFE0F'], ['ponies', 'Ponies', '\u{1F434}'], ['build', 'Build', '\u{1F528}'], ['storage', 'Storage', '\u{1F4E6}']];
class TownUI {
  constructor({ panel, body, closeButton, game }) {
    this.panel = panel; this.body = body; this.game = game; this.since = 0; this.signature = ''; this.tab = 'overview'; this.picks = {}; this.openSec = {};
    closeButton.addEventListener('click', () => this.close());
    const help = panel.querySelector('.helpbtn'); if (help) help.addEventListener('click', () => panel.classList.toggle('showhelp'));   // (the long tips are hidden until asked for)
    body.addEventListener('click', e => {
      const pk = e.target.closest('button[data-pick]');                                         // a picture button in a picker (instead of a dropdown)
      if (pk && !pk.disabled) {
        const w = pk.closest('.tpick'), v = pk.dataset.pick; this.picks[w.dataset.key] = v; w.querySelector('input').value = v;
        for (const x of w.querySelectorAll('button[data-pick]')) x.classList.toggle('on', x === pk);
        if (w.dataset.home) { this.homeOpen = null; setTimeout(() => this.refresh(), 0); const [town, house] = v === 'none' ? ['', ''] : v.split('|'); this.game.townCmd('townJoin', { animal: w.dataset.home, town, house: house || '' }); }
        return;
      }
      const sp = e.target.closest('button[data-step]');                                         // a − / + stepper (instead of a number box)
      if (sp) {
        const w = sp.closest('.tstep'), inp = w.querySelector('input'), d = w.dataset, step = +d.step, n = (+inp.value || 0) + (+sp.dataset.step) * step;
        inp.value = Math.max(+d.min, Math.min(+d.max, Math.round(n / step) * step)); this.picks[d.key] = inp.value; return;
      }
      const b = e.target.closest('button[data-act]');
      if (!b || b.disabled) return;
      const d = b.dataset, tx = Number(d.tx), ty = Number(d.ty), g = this.game;
      if (d.act === 'tab') { this.tab = d.tab; this.refresh(); return; }
      if (d.act === 'take') g.takeFromStockpile(tx, ty, d.item, Number(d.count));
      else if (d.act === 'upgrade') g.upgradeBuilding(tx, ty);
      else if (d.act === 'job') { g.ponyJob(d.animal, d.job); this.jobOpen = null; }                 // (picked: the job list folds away again)
      else if (d.act === 'townOpen') { this.townOpen = d.town; this.refresh(); this.body.scrollTop = 0; return; }
      else if (d.act === 'homeOpen') { this.homeOpen = this.homeOpen === d.animal ? null : d.animal; this.refresh(); return; }
      else if (d.act === 'jobOpen') { this.jobOpen = this.jobOpen === d.animal ? null : d.animal; this.refresh(); return; }
      else if (d.act === 'call') g.ponyCall(d.animal);                                           // a known pony, away: it comes back to you
      else if (d.act === 'main') g.makeMainPonyOf(d.animal);
      else if (d.act === 'movein') g.townCmd('townJoin', { animal: d.animal, town: d.town, house: '' });      // tap a pony on a town's card: it moves in (a free bed, or it camps)
      else if (d.act === 'moveall') for (const id of d.animals.split(',')) g.townCmd('townJoin', { animal: id, town: d.town, house: '' });
      else if (d.act === 'moveout') g.townCmd('townJoin', { animal: d.animal, town: '', house: '' });
      else if (d.act === 'plan') this._plan(d.type);
      else if (d.act === 'deliver') g.townCmd('townDeliver', { key: d.key });
      else if (d.act === 'cancel') { if (this.stopArmed === d.key) { this.stopArmed = null; g.townCmd('townCancel', { key: d.key }); } else { this.stopArmed = d.key; clearTimeout(this.stopT); this.stopT = setTimeout(() => { this.stopArmed = null; this.refresh(); }, 3000); this.refresh(); } return; }   // (Stop asks "Sure?" first)
      else if (d.act === 'bview') { this.buildView = d.v; this.refresh(); return; }
      else if (d.act === 'bcat') { this.buildCat = d.c; this.refresh(); return; }
      else if (d.act === 'movePlan') { g.planEdit(d.key); if (g.blueprint) this.close(); }             // move or turn a blueprint nothing was brought to yet (blueprintUI.js)
      else if (d.act === 'orderToggle' || d.act === 'orderRemove') g.townCmd('townOrder', { town: d.town, id: d.id, op: d.act === 'orderToggle' ? 'toggle' : 'remove' });     // a town's standing orders (townOrders.js)
      else if (d.act === 'routeToggle' || d.act === 'routeRemove') g.townCmd('townRoute', { town: d.town, id: d.id, op: d.act === 'routeToggle' ? 'toggle' : 'remove' });   // trade routes (townTrade.js)
      else if (d.act === 'craftToggle' || d.act === 'craftRemove') g.townCmd('townCraft', { town: d.town, id: d.id, op: d.act === 'craftToggle' ? 'toggle' : 'remove' });   // workshop queues (workshopSystem.js)
      else if (d.act === 'shelfTake') g.townCmd('townShelf', { town: d.town, item: d.item, count: Number(d.count) });
      else if (d.act === 'craftAdd') {
        const f = b.closest('.tcraftadd'), v = n => f.querySelector(`[name="${n}"]`).value;
        g.townCmd('townCraft', { town: d.town, at: d.at, op: 'add', recipe: v('recipe'), n: Math.max(1, Math.round(+v('n')) || 1), keep: v('mode') === 'keep' });
      }
      else if (d.act === 'bankIn' || d.act === 'bankOut') {                                     // the treasury (townBank.js): an amount in gold
        const f = b.closest('.tbankadd'), gold = Math.max(0, +f.querySelector('[name="gold"]').value || 0);
        if (gold > 0) g.townCmd('townBank', { town: d.town, op: d.act === 'bankIn' ? 'deposit' : 'withdraw', copper: Math.round(gold * 100) });
      }
      else if (d.act === 'ranchBuy') g.townCmd('townRanch', { town: d.town, op: 'buy', kind: d.kind });   // livestock for the pasture (townRanch.js)
      else if (d.act === 'townGrow') g.townCmd('townRoute', { town: d.town, op: 'grow' });
      else if (d.act === 'routeAdd') {
        const f = b.closest('.trouteadd'), v = n => f.querySelector(`[name="${n}"]`).value;
        g.townCmd('townRoute', { town: d.town, op: 'add', to: v('to'), goods: v('goods'), count: Math.max(1, Math.round(+v('count')) || 1) });
      }
      else if (d.act === 'orderAdd') {
        const f = b.closest('.torderadd'), v = n => f.querySelector(`[name="${n}"]`).value;
        g.townCmd('townOrder', { town: d.town, op: 'add', kind: v('kind'), goods: v('goods'), count: Math.max(1, Math.round(+v('count')) || 1) });
      }
    });
    body.addEventListener('pointerdown', () => { this.pressed = performance.now(); });         // (a finger or mouse is down: do not rebuild under it, or the tap is lost)
    for (const ev of ['pointerup', 'pointercancel']) body.addEventListener(ev, () => { this.pressed = performance.now() - 1200; });
    body.addEventListener('toggle', e => { const d = e.target; if (d && d.dataset && d.dataset.sec) this.openSec[d.dataset.sec] = d.open; }, true);   // (drawers stay open or shut across rebuilds)
    for (const ev of ['stockpilesChanged', 'inventoryChanged', 'builtChanged', 'petsChanged']) game.events.on(ev, () => this.isOpen && this._refreshSoon());
  }
  /** A distance in steps that change less often (exact near you, by fives further off): the window then rebuilds less while ponies walk about. */
  static roughDist(d) { return d < 10 ? Math.round(d) : Math.round(d / 5) * 5; }
  get isOpen() { return !this.panel.hidden; }
  open() { this.panel.hidden = false; this.refresh(); }
  close() { this.panel.hidden = true; }
  /** You walk about while it is open, so it re-checks now and then (rebuilding only when something shown changed). */
  tick(frameMs) { if (this.isOpen && (this.since += frameMs) > 400) { this.since = 0; this._refreshSoon(); } }

  /** Plan a building on the nearest free spot round you (the server checks it again). */
  /** A town event today (townEvents.js): what it is, the race or the best catchers so far. */
  /** A pony's family in its card (townFoals.js): its parents, its foals, a foal on the way. */
  _famLine(p) {
    const F = p.fam;
    if (!F) return '';
    const par = F.mom || F.dad ? `<div class="tsub tmark">\u{1F46A} ${p.life && ['foal', 'child'].includes(p.life.stage) ? 'Foal' : 'Child'} of ${[F.mom, F.dad].filter(Boolean).join(' &amp; ')}</div>` : '';
    const kids = F.kids && F.kids.length ? `<div class="tsub tmark">\u{1F476} ${F.kids.length === 1 ? 'Foal' : 'Foals'}: ${F.kids.join(', ')}</div>` : '';
    const due = F.due ? `<div class="tsub tmark">\u{1F37C} A foal on the way: due ${F.due.name}</div>` : '';
    return par + kids + due;
  }
  _eventLine(t) {
    const E = t.event, ev = E && typeof Holidays !== 'undefined' ? Holidays.get(E.id) : null;
    if (!ev) return '';
    const who = n => (String(n).startsWith('p:') ? (String(n).slice(2) === this.game.myId ? 'You' : 'A player') : n);
    const when = E.phase === 'party' ? 'on now' : E.phase === 'setup' ? 'getting ready' : `today at ${EVENT_HOURS.start}:00`;
    const unit = { bunny_day: ['bunny', 'bunnies'], fishing_day: ['fish', 'fish'], game_day: ['win', 'wins'], skating_day: ['lap', 'laps'] }[E.id];
    const board = unit && E.board && E.board.length ? ` Best: ${E.board.slice(0, 3).map(([n, k]) => `${who(n)} ${k} ${unit[k === 1 ? 0 : 1]}`).join(', ')}.` : '';
    const race = E.race && E.phase === 'party' ? ` ${E.race.ph === 'line' ? `Race ${E.race.n} is lining up: stand by the start flag!` : E.race.ph === 'go' ? `Race ${E.race.n} is on!` : E.race.win ? `${who(E.race.win)} won race ${E.race.n}.` : ''}` : '';
    const where = E.venue && typeof PartyVenues !== 'undefined' ? `${PartyVenues.where(E.venue)} ` : '';
    return `<div class="tsub tparty">${ev.icon} <b>${ev.name}</b> ${where}${when} (${EVENT_HOURS.start}:00-${EVENT_HOURS.end}:00). ${ev.blurb}${race}${board}</div>`;
  }
  /** Plan a building: its blueprint appears near you, to move with the arrows, turn, and Build where it should go (blueprintUI.js). */
  _plan(type) {
    const g = this.game;
    g.planStart(type);
    if (g.blueprint) this.close();
  }

  _model() {
    const g = this.game, map = g.map, me = g.local, near = STATION_RANGE + 0.5;
    const piles = Stockpiles.list(map, me).map(p => Object.assign(p, { near: p.dist <= near }));
    const buildings = Buildings.list(map, me).map(b => Object.assign(b, { afford: b.next ? Buildings.afford(map, b.key, g.inventory, b.next.cost) : [] }));
    const usage = Carry.usage(g.inventory, me.carryStacks);
    const ponies = g.pets.filter(p => !p.gentling && AnimalDefs[p.type] && AnimalDefs[p.type].pony)
      .map(p => ({ id: p.id, look: p.look || null, name: p.look ? PonyLook.describe(p.look).name : AnimalDefs[p.type].name, job: p.job || '', st: p.jobSt || '', main: !!p.main, birthday: p.birthday ? p.birthday.name : '', bdToday: !!(p.birthday && p.birthday.today), stalled: !!p.stalled, away: !!p.away, follow: !!p.follow, stay: !!p.stay, town: p.town || '', house: p.house || '', inside: !!p.inside, type: p.type, mk: p.mk || '', mkH: p.mkH || 0, pro: p.pro || null, pals: p.pals || [], bonds: p.bonds, fam: p.fam || null, life: p.life || null, dist: TownUI.roughDist(Math.hypot(p.x - me.x, p.y - me.y)) }));
    const projects = Projects.list(map, me).map(p => Object.assign(p, { progress: Math.round(p.progress * 100) / 100, carry: Object.keys(p.missing).some(i => g.inventory.count(i) > 0) }));
    const types = Projects.types().map(t => ({ type: t, name: StructureDefs[t].name, need: Projects.needOf(t) }));
    const here = Towns.at(map, me.x, me.y), towns = Object.values(map.townInfo || {}).map(t => Object.assign({}, t, { dist: Math.round(Math.hypot(t.x - me.x, t.y - me.y)), here: !!here && here.id === t.id })).sort((a, b) => a.dist - b.dist);
    return { tab: this.tab, towns, piles, buildings, usage, ponies, projects, types, con: Skills._a(me.lv, 'constitution'), companions: me.companions | 0, carryBuff: (me.buffs && me.buffs.carry) | 0 };
  }
  _sig(model) { return JSON.stringify(model); }
  _refreshSoon() {
    const f = document.activeElement;
    if (f && f.tagName === 'SELECT' && this.body.contains(f)) return;                       // (never rebuild under an open picker: it would snap shut)
    if (performance.now() - (this.pressed || -1e9) < 1500) return;                         // (nor under a tap that has not finished)
    const model = this._model(), sig = this._sig(model); if (sig !== this.signature) this.refresh(model, sig);
  }

  refresh(model = this._model(), sig = null) {
    this.signature = sig || this._sig(model);
    const tabs = '<div class="ttabs">' + TOWN_TABS.map(([id, label, icon]) => `<button data-act="tab" data-tab="${id}" class="${id === this.tab ? 'on' : ''}"><span class="tti">${icon}</span>${label}${id === 'ponies' && model.ponies.some(p => p.job) ? ` <small>${model.ponies.filter(p => p.job).length}</small>` : ''}${id === 'build' && model.projects.length ? ` <small>${model.projects.length}</small>` : ''}</button>`).join('') + '</div>';
    const pane = { towns: () => this._towns(model), overview: () => this._overview(model), ponies: () => this._ponies(model), build: () => this._build(model), storage: () => this._storage(model) }[this.tab]();
    const keep = this.body.scrollTop;
    this.body.innerHTML = tabs + '<div class="tpane">' + pane + '</div>';
    this.body.scrollTop = keep;
  }

  _icon(id) { return `<img alt="" src="${ItemIcons.url(id)}">`; }
  _chips(counts, have = null) {
    return Object.entries(counts).map(([id, n]) => `<span class="tchip ${have && (have[id] || 0) < n ? 'missing' : ''}" title="${(ItemDefs[id] || {}).name || id}">${this._icon(id)}<b>${have ? (have[id] || 0) + '/' : ''}${n}</b></span>`).join('');
  }

  _overview(m) {
    const byJob = {}; for (const p of m.ponies) if (p.job) byJob[p.job] = (byJob[p.job] || 0) + 1;
    const many = n => /y$/.test(n) && !/[aeiou]y$/.test(n) ? n.slice(0, -1) + 'ies' : /Pony$/.test(n) ? n.replace(/Pony$/, 'Ponies') : n + 's';
    const jobs = Object.values(WorkJobs).filter(j => byJob[j.id]).map(j => `<div class="tstat"><span class="tface">${j.icon}</span><b>${byJob[j.id]}</b><small>${byJob[j.id] === 1 ? j.name : many(j.name)}</small></div>`).join('')
      || '<button class="tkb tkwide" data-act="tab" data-tab="ponies"><span class="tpi">\u{1F434}</span>No workers yet: give a pony a job!</button>';
    const stored = {}; for (const p of m.piles) stored[p.resource] = (stored[p.resource] || 0) + p.total;
    const STORE_ICONS = { wood: '\u{1FAB5}', stone: '\u{1FAA8}', clay: '\u{1F9F1}', produce: '\u{1F955}', bat: '\u{1F987}', silo: '\u{1F34E}', craft: '\u{1F9F6}' };
    const store = Object.entries(ResourceTypes).filter(([r]) => stored[r] || ['wood', 'stone', 'produce'].includes(r)).map(([r, def]) => `<div class="tstat"><span class="tface">${STORE_ICONS[r] || '\u{1F4E6}'}</span><b>${stored[r] || 0}</b><small>${def.name.replace(/^Apples for the bats$/, 'Bat apples').replace(/^Apples in the silo$/, 'Silo')}</small></div>`).join('');
    const idle = m.ponies.filter(p => !p.job && !p.main && !p.stalled).length;
    const tips = [];                                                               // [icon, words, the tab it takes you to]
    if (!m.piles.some(p => p.resource === 'produce')) tips.push(['\u{1F3DA}\uFE0F', 'Build a <b>Granary</b> for food', 'build']);
    if (idle) tips.push(['\u{1F634}', `${idle} ${idle === 1 ? 'pony needs' : 'ponies need'} a job`, 'ponies']);
    if (m.projects.length && !byJob.build) tips.push(['\u{1F528}', 'Give a pony the <b>Builder</b> job', 'ponies']);
    if (m.ponies.length > 1 && !byJob.balloons) tips.push(['\u{1F388}', 'A <b>Balloon Maker</b> makes parties fun', 'ponies']);
    if (!m.ponies.length) tips.push(['\u{1F434}', 'Tame a pony to help in town', '']);
    const proj = m.projects.map(p => `<button class="tprow tprowb" data-act="tab" data-tab="build">${this._icon(StructureDefs[p.type].refundItemId)}<span>${p.name}</span>${this._bar(p.progress)}</button>`).join('');
    const H = (icon, t) => `<div class="ttitle tktitle"><span class="tpi">${icon}</span>${t}</div>`;
    return (tips.length ? H('\u2B50', 'To do') + `<div class="tktips">${tips.map(([i, t, tab]) => tab ? `<button class="tktip" data-act="tab" data-tab="${tab}"><span class="tpi">${i}</span><span>${t}</span><span class="tkgo">\u25B6</span></button>` : `<div class="tktip"><span class="tpi">${i}</span><span>${t}</span></div>`).join('')}</div>` : '') +
      H('\u{1F477}', 'Workers') + `<div class="tstats">${jobs}</div>` +
      H('\u{1F4E6}', 'Stored') + `<div class="tstats">${store}</div>` +
      (proj ? H('\u{1F3D7}\uFE0F', 'Being built') + proj : '') +
      '<div class="tsub thelp">A worker works round the spot where it got its job, takes what it makes to the stockpiles nearby, and sleeps at night. It keeps working while you are away.</div>';
  }
  _towns(m) {
    if (!m.towns.length) return '<div class="tempty">No towns yet.</div>';
    const names = {}; for (const p of m.ponies) names[p.id] = p.name;
    const face = h => h >= 75 ? '\u{1F60A}' : h >= 50 ? '\u{1F642}' : h >= 30 ? '\u{1F610}' : '\u{1F61F}';
    const chip = (p, act, town, label) => `<button class="tpchip" data-act="${act}" data-animal="${p.id}" data-town="${town}" title="${act === 'movein' ? 'Move ' + p.name + ' in' : 'Move ' + p.name + ' out'}">${label}</button>`;
    const openId = this.townOpen !== undefined ? this.townOpen : ((m.towns.find(t => t.here) || m.towns[0]).id);   // one town is open at a time: the one you stand in, at first
    return m.towns.map(t => {
      if (t.id !== openId) return `<button class="tcard tktown" data-act="townOpen" data-town="${t.id}"><b>${NameArt.word(t.name)}</b><span class="tkts"><span>\u{1F434} ${t.residents}</span><span>\u{1F6CF}\uFE0F ${t.beds}</span><span>\u{1F955} ${t.food}</span><span>${face(t.happy)}</span></span><span class="tkgo">\u25BC</span></button>`;
      const homes = t.homes.map(h => `<div class="thomerow">${this._icon(h.type)}<span><b>${h.family ? h.family + '\u2019s ' + StructureDefs[h.type].name : StructureDefs[h.type].name}</b> <span class="tsub">${h.who.length}/${h.beds} beds${h.who.length ? ` \u00B7 \u{1F9FA} ${h.pantry || 0}` : ''}</span><br><span class="tsub">${h.who.map(id => names[id] || 'a pony').join(', ') || 'Nobody lives here yet'}</span></span></div>`).join('');
      const pw = t.party && t.party.venue && typeof PartyVenues !== 'undefined' ? ` ${PartyVenues.icon(t.party.venue)} ${t.party.venue === 'home' ? (t.party.host === this.game.myId ? 'at your home' : 'at a friend\'s home') : PartyVenues.where(t.party.venue)}` : '';   // where it is (partyVenues.js)
      const party = t.party && t.party.wedding ? `<div class="tsub tparty">\u{1F492} ${t.party.phase === 'party' ? 'A wedding now' : t.party.phase === 'setup' ? 'Getting ready for a wedding' : 'A wedding today at ' + PARTY.start + ':00'}${pw}: ${Birthdays.names(t.party.who)} \u{1F382}</div>`
        : t.party && t.party.festival ? `<div class="tsub tparty">\u{1F34E} ${t.party.phase === 'party' ? 'The Apple Harvest Festival is on now' : t.party.phase === 'setup' ? 'Setting up the Apple Harvest Festival' : 'The Apple Harvest Festival today at ' + PARTY.start + ':00'} \u{1F389}</div>` : t.party ? `<div class="tsub tparty">\u{1F389} ${t.party.phase === 'party' ? 'Party now' : t.party.phase === 'setup' ? 'Setting up a party' : 'Party today at ' + PARTY.start + ':00'}${pw}: ${Birthdays.names(t.party.who)}'s birthday \u{1F382}</div>` : '';
      const bt = t.bats || (((this.game.worldMap || this.game.map).townInfo || {})[t.id] || {}).bats;       // the Apple Kingdom's Fruit Bat Trough (fruitBatSystem.js)
      const bats = bt ? `<div class="tsub tbats${bt.apples < bt.cap ? ' low' : ''}">\u{1F987} Fruit Bat Trough <b>${bt.apples}/${bt.cap}</b> \u{1F34E}${bt.hungry ? ' \u26A0\uFE0F Bats tonight!' : bt.apples < bt.cap ? ' Fill it before dark!<span class="thelp"> If it is not full by dark, the bats swarm the orchard. Apple Pickers fill it first.</span>' : ' \u2705 Full'}</div>` : '';
      const ar = t.arrive, arrive = ar ? `<div class="tsub tarrive${ar.perDay ? '' : ' low'}">\u{1F496} <b>${ar.health}%</b> ${ar.word} \u00B7 ${!ar.room ? '\u{1F6CF}\uFE0F Needs a free bed<span class="thelp"> No new ponies come without a free bed: build a Pony Cottage.</span>' : ar.perDay ? '\u{1F434} New ponies coming<span class="thelp"> (about ' + (ar.perDay >= 1 ? ar.perDay.toFixed(ar.perDay % 1 ? 1 : 0) + ' a day' : 'one every ' + Math.round(1 / ar.perDay) + ' days') + ')</span>' : '\u{1F61F} Too unhappy for new ponies<span class="thelp"> Beds, food in the Granary and homes help.</span>'}</div>` : '';
      const camping = t.residents - t.bedded, mine = m.ponies.filter(p => p.town === t.id), can = m.ponies.filter(p => p.town !== t.id && !p.main && !p.stalled);
      const living = mine.length ? `<div class="tpchips"><span class="tsub">\u{1F3E0}</span>${mine.map(p => chip(p, 'moveout', '', p.name + ' \u2715')).join('')}</div>` : '';
      const movein = can.length ? `<div class="tpchips"><span class="tsub">\u2795 Move in</span>${can.map(p => chip(p, 'movein', t.id, '+ ' + p.name + (p.away ? ' (away)' : p.town ? ' (' + ((m.towns.find(q => q.id === p.town) || {}).name || 'another town') + ')' : ''))).join('')}` +
        (can.length > 1 ? `<button class="tpchip tall" data-act="moveall" data-town="${t.id}" data-animals="${can.filter(p => !p.town).map(p => p.id).join(',')}" ${can.some(p => !p.town) ? '' : 'disabled'}>+ All without a town</button>` : '') + '</div>' : '';
      return `<div class="tcard"><div class="thead"><b>${NameArt.word(t.name)}</b> <span class="tlv">${t.tierName}</span><span class="tsub">${t.here ? '\u{1F4CD} Here' : ''}</span></div>` +
        `<div class="tstats"><div class="tstat"><b>${t.residents}</b><small>Ponies</small></div><div class="tstat"><b>${t.beds}</b><small>Beds</small></div><div class="tstat"><b>${t.food}</b><small>Food</small></div><div class="tstat"><span class="tface">${face(t.happy)}</span><small>${t.happy}% happy</small></div></div>` +
        (t.shift ? `<div class="tsub tshift">\u26A0 ${t.shift.phase === 'live' ? 'Shapeshifters are here! Walk up to strangers to unmask them' : 'Shapeshifters tonight at ' + t.shift.at + ':00<span class="thelp"> Guard ponies see through their disguise.</span>'}</div>` : '') + arrive + party + this._eventLine(t) + (t.harvest && !t.harvest.past && !t.party ? `<div class="tsub">\u{1F34E} Apple Silo: ${t.harvest.have}/${t.harvest.need} apples for the Apple Harvest Festival${t.harvest.today ? ' (today!)' : ` (the last day of autumn)`}</div>` : '') + bats + (t.next ? `<div class="tsub thelp">${t.next.name} at ${t.next.residents} ponies living here${t.next.name === 'Hamlet' ? ': unlocks the Family House' : ''}.</div>` : '') +
        (camping > 0 ? `<div class="tsub tcamp">\u26FA ${camping} ${camping === 1 ? 'pony needs' : 'ponies need'} a bed<span class="thelp"> Ponies without a bed camp: they work slower and are less happy. Plan a Pony Cottage.</span></div>` : '') +
        this._orders(t) + this._money(t) + this._ranch(t) + this._friends(t) + this._workshops(t) + this._trade(t, m.towns) + this._yesterday(t.report) +
        TownUI.prototype._drawer.call(this, t, 'homes', '\u{1F3E0}', 'Homes', t.homes.length || '', (homes || '<div class="tsub">\u{1F3E0} No homes yet<span class="thelp"> Plan a Pony Cottage in the Build tab while you stand in town.</span></div>') + living + movein) + '</div>';
    }).join('') + '<div class="tsub thelp">New ponies arrive by themselves in healthy towns with a free bed (wild ponies cannot be lassoed). Tap a pony under <b>Move in</b> to move it into that town (it takes a free bed, or camps), or tap a pony in the world and press \u{1F3E0} <b>Live here</b> while you stand in a town. A town pony with a job works all over its town. Ponies sleep in their homes at night. Found a new town with a <b>Friendship Banner</b> (Build tab), at least ' + FOUND_GAP + ' tiles from any other.</div>';
  }
  /** Friendships in town (townFriends.js): pairs of friends and best friends, and the sweethearts (and their date, if they are on one). */
  _friends(t) {
    const F = t.friends;
    const W = t.weddings || { married: [], engaged: [] };
    if (!F || typeof BOND === 'undefined' || !(F.friends || F.best || F.couples.length || W.married.length || W.engaged.length)) return '';
    const date = k => (k && BOND.dates[k] ? ` <span class="tsub">(${BOND.dates[k].icon} on ${BOND.dates[k].name})</span>` : '');
    const fam = (t.families || []), famOf = c => fam.find(f => (f.a === c.a && f.b === c.b) || (f.a === c.b && f.b === c.a));   // (their foals: townFoals.js)
    const kidsOf = c => { const f = famOf(c); return f ? (f.kids.length ? `: \u{1F476} ${f.kids.join(', ')}` : '') + (f.due ? ` · \u{1F37C} a foal due ${f.due}` : '') : ''; };
    const couples = W.married.map(c => `<span class="tsub">\u{1F48D} ${c.a} &amp; ${c.b}, married${kidsOf(c)}</span>`).join('') +
      W.engaged.map(c => `<span class="tsub">\u{1F492} ${c.a} &amp; ${c.b}: wedding on ${c.on}</span>`).join('') +
      F.couples.filter(c => !W.engaged.some(e => (e.a === c.a && e.b === c.b) || (e.a === c.b && e.b === c.a))).map(c => `<span class="tsub">\u{1F495} ${c.a} &amp; ${c.b}${date(c.date)}</span>`).join('');
    const pairs = [F.best ? `${F.best} pair${F.best === 1 ? '' : 's'} of best friends` : '', F.friends ? `${F.friends} pair${F.friends === 1 ? '' : 's'} of friends` : ''].filter(Boolean).join(' · ');
    return TownUI.prototype._drawer.call(this, t, 'friends', '\u{1F91D}', 'Friends', '', `<div class="tordermeta">${couples}${pairs ? `<span class="tsub">${pairs}</span>` : ''}` +
      `<span class="tsub thelp">Ponies grow closer working together, chatting in their free time and eating dinner at home. A grown, single mare and stallion who are close friends become sweethearts and go on dates. Sweethearts who grow very close get engaged and marry a few days later, with a party, a cake from the Bakery and a Family House of their own (the town plans one if it has a Builder).</span></div>`);
  }
  /** A town's pastures and livestock (townRanch.js): what lives there, produce waiting, strays, and Buy buttons. */
  _ranch(t) {
    const R = t.ranch;
    if (!R || typeof RANCH === 'undefined') return '';
    if (!R.pens) return TownUI.prototype._drawer.call(this, t, 'ranch', '\u{1F411}', 'Ranch', '', `<div class="tsub">No pasture yet<span class="thelp">. Fence in an area in town (fences and a shut gate) with tame sheep, goats or hens inside, and it becomes a pasture. A Rancher feeds them and collects eggs, wool and milk.</span></div>`);
    const day = (k, n) => `${n} ${n === 1 ? k.name.toLowerCase() : k.name.toLowerCase() + (/s$|ep$/.test(k.name.toLowerCase()) ? '' : 's')}`;
    const rows = Object.entries(R.kinds).map(([type, x]) => { const k = RANCH.kinds[type]; return `<span class="tsub">${day(k, x.n)}${x.young ? ` (${x.young} ${k.young.toLowerCase()}${x.young === 1 ? '' : 's'})` : ''}${x.carrying ? `, ${x.carrying} expecting` : ''}${x.ready ? `, ${x.ready} ${ItemDefs[k.item].name.toLowerCase()} to collect` : ''}${x.hungry ? `, <b class="tbad">${x.hungry} unfed today</b>` : ''}</span>`; }).join('');
    const room = R.area - R.units;
    const buy = Object.entries(RANCH.kinds).map(([type, k]) => `<button class="tup" data-act="ranchBuy" data-town="${t.id}" data-kind="${type}" ${room < k.space ? 'disabled title="No room in the pastures"' : `title="Paid from the treasury"`}>Buy a ${k.name.toLowerCase()} (${TownBank.money(k.buy)})</button>`).join('');
    const notes = [`${R.pens} pasture${R.pens === 1 ? '' : 's'}, room for ${Math.max(0, room)} more tiles of animals`, R.grazing ? `${R.grazing} with grass enough to graze` : '', R.sheltered ? `${R.sheltered} sheltered by a Barn or stable` : 'no shelter (no produce in winter without a Barn beside the pasture)',
      R.ranchers ? `${R.ranchers} Rancher${R.ranchers === 1 ? '' : 's'}` : '<b class="tbad">no Rancher: give a pony the Rancher job</b>', R.strays ? `<b class="tbad">${R.strays} strayed out</b>` : ''].filter(Boolean).join(' \u00B7 ');
    return TownUI.prototype._drawer.call(this, t, 'ranch', '\u{1F411}', 'Ranch', R.strays ? '\u26A0\uFE0F' : '', `<div class="tordermeta">${rows || '<span class="tsub">The pastures are empty.</span>'}${R.ranchers ? '' : '<span class="tsub"><b class="tbad">\u{1F411} Needs a Rancher pony</b></span>'}${R.strays ? `<span class="tsub"><b class="tbad">\u26A0\uFE0F ${R.strays} ran away</b></span>` : ''}<span class="tsub thelp">${notes}</span></div><div class="tbankadd">${buy}</div>`, !!R.strays);
  }
  /** A town's money (townBank.js): the treasury that pays wages, the Bank and the ponies' savings, today and the week. */
  _money(t) {
    const M = t.money;
    if (!M || typeof TownBank === 'undefined') return '';
    const c = TownBank.money, w = M.week, d = M.today;
    const unpaid = d.unpaid ? `<div class="tsub"><b class="tbad">\u26A0\uFE0F The treasury is empty: put coins in!</b><span class="thelp"> Ponies worked unpaid today (${c(d.unpaid)} owed).</span></div>` : '';
    const bank = M.bank ? `<span class="tsub">\u{1F3E6} Saved <b>${c(M.savings)}</b><span class="thelp"> (and ${c(M.pockets)} in their pockets); savings earn ${Math.round(BANK.interest * 100)}% a day</span></span>`
      : `<span class="tsub thelp">No Bank yet: ponies keep their ${c(M.pockets)} in their pockets. A Bank (Build tab, a Hamlet) keeps their savings and pays interest.</span>`;
    const add = `<div class="tbankadd tform">${this._step('gold|' + t.id, 'gold', 5, 1, 999, 1)}<span class="tsub">\u{1FA99}</span><button class="tup tgo" data-act="bankIn" data-town="${t.id}" title="From your purse into the treasury">\u2795 Put in</button>` +
      `<button class="tup" data-act="bankOut" data-town="${t.id}" ${M.bank ? '' : 'disabled title="Needs a Bank"'}>\u2796 Take out</button></div>`;
    const K = t.market, mk = K && K.prices.length ? `<span class="tsub thelp">\u{1F6D2} Market${K.factor >= 1.5 ? ' (food is dear: the Granary is low)' : K.factor <= 0.8 ? ' (food is cheap: plenty in store)' : ''}: ${K.prices.map(([i, p]) => `${ItemDefs[i] ? ItemDefs[i].name : i} ${c(p)}`).join(', ')}</span>` : '';
    return TownUI.prototype._drawer.call(this, t, 'money', '\u{1F4B0}', 'Treasury', c(M.treasury), `<div class="tordermeta"><span class="tsub">\u{1F4C8} Today +${c(d.income)} \u00B7 \u{1F4B8} wages ${c(d.wages)}</span><span class="tsub thelp">Today: market ${c(d.sales)}${d.interest ? `, interest ${c(d.interest)}` : ''}${d.seeds ? `, seeds ${c(d.seeds)}` : ''}${d.livestock ? `, animals sold ${c(d.livestock)}` : ''}${d.animals ? `, animals bought ${c(d.animals)}` : ''}${d.free ? `, ${d.free} free meal${d.free === 1 ? '' : 's'} for ponies with no money` : ''}. This week: wages ${c(w.wages)}, income ${c(w.income)}</span>${bank}${mk}</div>` +
      unpaid + add, !!d.unpaid);
  }
  /** A town's standing orders ("keep 20 food in the Granary") and tasks ("deliver 30 wood"): idle residents volunteer for them (townOrders.js). */
  _orders(t) {
    if (typeof TownGoods === 'undefined') return '';
    const g = id => TownGoods[id] || { icon: '?', name: id };
    const rows = (t.orders || []).map(o => `<div class="torder${o.on ? '' : ' off'}${o.open ? '' : ' met'}"><span>${g(o.goods).icon} ${o.kind === 'deliver' ? 'Deliver' : 'Keep'} <b>${o.count}</b> ${g(o.goods).name}</span>${this._bar(Math.min(1, o.have / o.count))}<small>${o.have}/${o.count}${o.open ? '' : ' \u2713'}</small>` +
      `<button data-act="orderToggle" data-town="${t.id}" data-id="${o.id}" title="${o.on ? 'Pause' : 'Resume'}">${o.on ? '\u23F8' : '\u25B6'}</button><button data-act="orderRemove" data-town="${t.id}" data-id="${o.id}" title="Remove">\u2715</button></div>`).join('');
    const K = 'order|' + t.id + '|';
    const add = (t.orders || []).length < ORDERS.max ? `<div class="torderadd tform">${this._pick(K + 'kind', 'kind', [{ v: 'keep', html: '\u{1F3EA} Keep', title: 'Always keep this many in store' }, { v: 'deliver', html: '\u{1F69A} Once', title: 'Bring this many once' }], 'keep')}` +
      `${this._goodsPick(K + 'goods')}${this._step(K + 'count', 'count', 20, 5, ORDERS.maxCount, 5)}<button class="tup tgo" data-act="orderAdd" data-town="${t.id}">\u2795 Add</button></div>` : '';
    const speed = t.speed ? `<span class="tsub">\u26A1 Speed <b>${Math.round(t.speed * 100)}%</b><span class="thelp"> (happier ponies work faster)</span></span>` : '';
    const mealName = { breakfast: 'Breakfast', lunch: 'Lunch', dinner: 'Dinner' }[t.meals && t.meals.meal] || 'Lunch';
    const meal = (t.meals ? `<span class="tsub">${mealName}: ${t.meals.ate} ate${t.meals.missed ? `, <b class="tbad">${t.meals.missed} went hungry</b>` : ''}</span>` : `<span class="tsub thelp">\u{1F37D}\uFE0F Meals at 6:30, ${MEALS.hour}:00 and 20:00 (home pantries, then the Granary)</span>`) +
      (t.belly !== null && t.belly !== undefined ? ` <span class="tsub">\u{1F37D} Bellies ${t.belly}%${t.hungry ? `, <b class="tbad">${t.hungry} hungry</b>` : ''}</span>` : '') + this._dinnerLine(t) + this._farmLine(t);
    return TownUI.prototype._drawer.call(this, t, 'orders', '\u{1F4CB}', 'Orders', (t.orders || []).length || '', `${rows || '<div class="tsub">No orders yet<span class="thelp">. Idle ponies volunteer to fill them.</span></div>'}${add}<div class="tordermeta">${speed}${meal}</div>`);
  }
  /** Trade routes: goods sent to another town every morning; and whether the town plans its own cottages (townTrade.js). */
  _trade(t, towns) {
    if (typeof TRADE === 'undefined') return '';
    const g = id => TownGoods[id] || { icon: '?', name: id }, others = towns.filter(o => o.id !== t.id);
    const rows = (t.routes || []).map(r => `<div class="torder${r.on ? '' : ' off'}"><span>${g(r.goods).icon} <b>${r.count}</b> ${g(r.goods).name} \u2192 ${r.toName}</span><small>${TRADE.hour}:00</small>` +
      `<button data-act="routeToggle" data-town="${t.id}" data-id="${r.id}" title="${r.on ? 'Pause' : 'Resume'}">${r.on ? '\u23F8' : '\u25B6'}</button><button data-act="routeRemove" data-town="${t.id}" data-id="${r.id}" title="Remove">\u2715</button></div>`).join('');
    const road = (t.road || []).map(h => `<div class="tsub">\u{1F69A} ${h.name} ${h.back ? 'is walking home from ' + h.to : 'is taking ' + h.n + ' ' + g(h.goods).name.toLowerCase() + ' to ' + h.to}</div>`).join('');
    const open = t.tier >= TRADE.tier, add = !others.length ? '<div class="tsub">\u{1F3D8}\uFE0F Needs a second town<span class="thelp"> (plant a Friendship Banner to found one)</span></div>' : !open ? `<div class="tsub">\u{1F512} Opens at ${TownTiers[TRADE.tier].residents} ponies<span class="thelp"> (when ${t.name} is a ${TownTiers[TRADE.tier].name})</span></div>` :
      (t.routes || []).length < TRADE.max ? `<div class="torderadd trouteadd tform"><span class="tsub">\u{1F69A} Send</span>${this._goodsPick('route|' + t.id + '|goods')}${this._step('route|' + t.id + '|count', 'count', 20, 5, TRADE.maxCount, 5)}` +
      `<span class="tsub">to</span>${this._pick('route|' + t.id + '|to', 'to', others.map(o => ({ v: o.id, html: '\u{1F3D8}\uFE0F ' + o.name })), others[0].id)}<button class="tup tgo" data-act="routeAdd" data-town="${t.id}">\u2795 Add</button></div>` : '';
    const grow = `<div class="tgrow"><button data-act="townGrow" data-town="${t.id}" class="${t.grow ? 'on' : ''}">\u{1F3E0} Ponies build homes: <b>${t.grow ? 'On' : 'Off'}</b></button><span class="tsub">${t.growing ? '\u{1F528} ' + t.growing : ''}<span class="thelp">${t.grow ? 'When ponies camp and the town has a Builder, they plan a cottage themselves' : 'You plan the homes'}</span></span></div>`;
    return TownUI.prototype._drawer.call(this, t, 'trade', '\u{1F69A}', 'Trade', (t.routes || []).length || '', `${rows}${road}${add}${grow}`);
  }
  /** The town's workshops: what each is doing, its queue, a form to queue more, and the shelf of things no stockpile holds (workshopSystem.js). */
  _workshops(t) {
    if (typeof WORKSHOPS === 'undefined' || (!(t.shops || []).length && !t.shelf)) return '';
    const name = id => (ItemDefs[id] || { name: id }).name, list = o => Object.entries(o).map(([i, n]) => `${n} ${name(i)}`).join(' + ');
    const shops = (t.shops || []).map(s => {
      const rows = (t.crafts || []).filter(q => q.at === s.key).map(q => `<div class="torder${q.on ? '' : ' off'}"><span>${q.keep ? 'Keep' : 'Make'} <b>${q.n}</b> ${q.name}</span>${this._bar(Math.min(1, q.have / q.n))}<small>${q.have}/${q.n}</small>` +
        `<button data-act="craftToggle" data-town="${t.id}" data-id="${q.id}" title="${q.on ? 'Pause' : 'Resume'}">${q.on ? '\u23F8' : '\u25B6'}</button><button data-act="craftRemove" data-town="${t.id}" data-id="${q.id}" title="Remove">\u2715</button></div>`).join('');
      const K = 'craft|' + t.id + '|' + s.key + '|', first = r => Object.keys(r.make || {})[0];
      const recipes = s.recipes.map(r => ({ v: r.id, off: r.open === false, title: r.open === false ? `Opens at level ${r.lv}` : `${list(r.use)} \u2192 ${list(r.make)}`, html: `${first(r) && ItemDefs[first(r)] ? this._icon(first(r)) : ''}<small>${r.open === false ? '\u{1F512} ' : ''}${r.name}</small>` }));
      const add = (t.crafts || []).length < CRAFTS.max && s.recipes.length ? `<div class="torderadd tcraftadd tform">${this._pick(K + 'recipe', 'recipe', recipes, '')}` +
        `${this._pick(K + 'mode', 'mode', [{ v: 'make', html: '\u{1F528} Make', title: 'Make this many' }, { v: 'keep', html: '\u{1F3EA} Keep', title: 'Always keep this many' }], 'make')}${this._step(K + 'n', 'n', 10, 1, CRAFTS.maxCount, 1)}<button class="tup tgo" data-act="craftAdd" data-town="${t.id}" data-at="${s.key}">\u2795 Add</button></div>` : '';
      const lv = s.lv ? `<div class="tsub tlvrow">\u{1F3C5} Level ${s.lv.lv}${s.lv.next ? ` ${this._bar(Math.min(1, s.lv.xp / s.lv.next))}` : ' \u2B50'}<span class="thelp"> ${s.lv.name} · ${s.goes} go${s.goes === 1 ? '' : 'es'} a batch${s.lv.lv >= 4 ? ' · sometimes makes extra' : ''}</span></div>` : '';
      return `<div class="tshop"><div class="tshophead">${s.icon} <b>${s.name}</b> <span class="tsub">${s.now}</span></div>${lv}${rows}${add}</div>`;
    }).join('');
    const shelf = t.shelf ? `<div class="tshelf"><span class="tsub">\u{1F4E6}</span>${Object.entries(t.shelf).map(([i, n]) => `<span class="ttake">${this._icon(i)}<b>${n}</b><button data-act="shelfTake" data-town="${t.id}" data-item="${i}" data-count="${n}" ${t.here ? '' : 'disabled title="Walk to the town"'}>Take</button></span>`).join('')}</div>` : '';
    const hint = (t.shops || []).length && !t.artisans ? '<div class="tsub tcamp">\u{1F6E0}\uFE0F Needs an <b>Artisan</b> pony</div>' : '';
    return TownUI.prototype._drawer.call(this, t, 'shops', '\u{1F6E0}\uFE0F', 'Workshops', (t.shops || []).length || '', `${shops}${hint}${shelf}`);
  }
  /** Yesterday in a town: made, eaten, arrived, what happened (townOrders.js _morningReport). */
  _yesterday(r) {
    if (!r) return '';
    return `<details class="tyesterday tdrawer"><summary><span class="tdi">\u{1F4DC}</span><span class="tdt">Yesterday</span></summary><div class="tdin">${TownReport.html(r)}</div></details>`;
  }
  /** Where a pony lives: a button per town (it takes a free bed there, or camps), or none. */
  _homePicker(p, m) {
    if (p.main || p.stalled) return '';
    if (this.homeOpen !== p.id) return `<button class="tkb tkhome" data-act="homeOpen" data-animal="${p.id}" title="Pick the town it lives in"><span class="tpi">\u{1F69A}</span>Move<span class="tkgo">\u25BC</span></button>`;   // (the list of towns folds away: one button)
    const opts = [{ v: 'none', html: '\u{1F6AB} None', title: 'No town' }, ...m.towns.map(t => ({ v: t.id + '|', html: `\u{1F3E0} ${t.name}`, title: `Live in ${t.name}` }))];
    const cur = p.town ? p.town + '|' : 'none'; (this.picks || (this.picks = {}))['home|' + p.id] = cur;
    return this._pick('home|' + p.id, 'home', opts, cur, `data-home="${p.id}"`);
  }
  /** A row of picture buttons (one is on), with a hidden input of the picked value: a dropdown a small child can use. */
  _pick(key, name, opts, def, extra = '') {
    const picks = this.picks || (this.picks = {}), ok = o => o && !o.off, saved = opts.find(o => o.v === picks[key]);
    const cur = ok(saved) ? saved.v : ok(opts.find(o => o.v === def)) ? def : ((opts.find(ok) || opts[0] || {}).v || '');
    return `<span class="tpick" data-key="${key}" ${extra}><input type="hidden" name="${name}" value="${cur}">${opts.map(o => `<button type="button" data-pick="${o.v}" class="${o.v === cur ? 'on' : ''}" ${o.off ? 'disabled' : ''} title="${o.title || ''}">${o.html}</button>`).join('')}</span>`;
  }
  /** A number with big − and + buttons: a number box a small child can use. */
  _step(key, name, def, min, max, step = 1) {
    const picks = this.picks || (this.picks = {}), v = picks[key] !== undefined ? picks[key] : def;
    return `<span class="tstep" data-key="${key}" data-min="${min}" data-max="${max}" data-step="${step}"><button type="button" data-step="-1">\u2212</button><input name="${name}" value="${v}" readonly><button type="button" data-step="1">+</button></span>`;
  }
  /** A section of a town's card as a drawer: a picture title to tap, shut until opened. */
  _drawer(t, key, icon, title, badge, inner, open = false) {
    if (!inner) return '';
    const sec = this.openSec || {}, k = t.id + '|' + key, on = sec[k] !== undefined ? sec[k] : open;   // (works on a bare object too: the tests call it so)
    return `<details class="tdrawer" data-sec="${k}" ${on ? 'open' : ''}><summary><span class="tdi">${icon}</span><span class="tdt">${title}</span>${badge ? `<span class="tdb">${badge}</span>` : ''}</summary><div class="tdin">${inner}</div></details>`;
  }
  _goodsPick(key, def = 'food') { return this._pick(key, 'goods', Object.values(TownGoods).map(x => ({ v: x.id, html: `<span class="tpi">${x.icon}</span><small>${x.name}</small>`, title: x.name })), def); }
  _bar(f, label = Math.round(100 * f) + "%") { return `<div class="tbar"><i style="width:${Math.round(100 * f)}%"></i><span>${label}</span></div>`; }

  /** A pony's profession level in its job (and its other trades), craftLevels.js. */
  /** How last night's dinner went: home-cooked dishes, favourites, treats (townKitchen.js). */
  _dinnerLine(t) {
    const d = t.dinner;
    if (!d || !d.ate) return '';
    const dishes = d.dishes.map(([n, c]) => c > 1 ? `${n} \u00D7${c}` : n).join(', ');
    return ` <span class="tsub">\u{1F372} Last dinner: ${d.cooked} home-cooked${dishes ? ` (${dishes})` : ''}${d.loved ? `, ${d.loved} had their favourite` : ''}${d.desserts ? `, ${d.desserts} had a treat after` : ''}</span>`;
  }
  /** What the fields grow this season, the Greenhouse, winter (townFarm.js). */
  _farmLine(t) {
    const f = t.farm;
    if (!f || !f.fields) return '';
    const crops = f.crops.map(([n, k]) => k > 1 ? `${n} \u00D7${k}` : n).join(', ');
    const glass = f.under ? ` \u00B7 ${f.under} under glass` : '';
    return ` <span class="tsub">\u{1F33E} Fields (${f.fields}): ${f.idle ? 'nothing grows in winter, so the Farmers help elsewhere. A Greenhouse keeps fields growing all year' : crops ? `${f.season} plan: ${crops}` : 'no plan yet'}${glass}</span>`;
  }
  /** A pony's cooking: level and favourite dish (townKitchen.js). */
  _cookLine(L) {
    const c = L && L.cook;
    if (!c) return '';
    return `<div class="tsub tmark">\u{1F373} Cook: ${c.name} (level ${c.lv})${c.next ? ` \u00B7 ${c.xp}/${c.next}` : ''} \u00B7 favourite dish: ${c.fav}</div>`;
  }
  _proLine(p) {
    if (typeof Levels === 'undefined' || (!p.job && !p.pro)) return '';
    const pro = p.pro || {}, cur = p.job ? Levels.progress(pro[p.job] || 0, LEVELS.pro) : null;
    const now = cur ? `\u{1F3C5} ${WorkJobs[p.job].name}: ${cur.name} (level ${cur.lv})${cur.next ? ` · ${cur.xp}/${cur.next}` : ''}${cur.lv > 1 ? ` · ${Math.round(LEVELS.speed * (cur.lv - 1) * 100)}% faster` : ''}` : '';
    const other = Object.entries(pro).filter(([j, xp]) => j !== p.job && WorkJobs[j] && Levels.of(xp, LEVELS.pro) > 1).map(([j, xp]) => `${WorkJobs[j].name} ${Levels.name(Levels.of(xp, LEVELS.pro))}`);
    return now || other.length ? `<div class="tsub tmark">${now}${other.length ? (now ? ' · ' : '\u{1F3C5} ') + 'Also: ' + other.join(', ') : ''}</div>` : '';
  }
  _ponies(m) {
    if (!m.ponies.length) return '<div class="tempty">You have no ponies yet.</div>';
    const here = m.ponies.filter(p => !p.away), away = m.ponies.filter(p => p.away);
    const awayCards = away.map(p => `<div class="tcard tpony taway"><div class="thead"><b>${p.look ? NameArt.htmlLook(p.name, p.look) : NameArt.word(p.name)}</b><span class="tsub">Away</span></div><div class="tsub tst">\u{1F3E1} Gone home</div>` +
      `<div class="thome"><span>\u{1F3E0}</span>${this._homePicker(p, m)}</div><div class="tjobs"><button data-act="call" data-animal="${p.id}" title="It comes back to you and follows">\u{1F4E3} Call back</button></div></div>`).join('');
    return '<div class="tsub thelp">A pony that lives in a town works all over that town. Any other pony works round the spot where it stands when it gets the job. A \u{1F9ED} Helper does whatever the town needs most. A pony left on its own (not following, no town or job) goes home after a while: it waits under Known ponies.</div>' + here.map(p => {
      const wingless = !AnimalDefs[p.type].wings;
      const L0 = p.life, noWork = L0 && L0.stage !== 'adult';                                                          // (foals, young ponies and elders do not work: townLife.js)
      const btn = (job, label, title) => `<button data-act="job" data-animal="${p.id}" data-job="${job}" class="${p.job === job ? 'on' : ''}" title="${noWork && job ? (L0.stage === 'elder' ? 'Retired' : 'Too young to work') : job && WorkJobs[job].wings && wingless ? 'Only a pegasus can bring rain' : title}" ${p.main || p.stalled || (job && noWork) || (job && WorkJobs[job].wings && wingless) ? 'disabled' : ''}>${label}</button>`;
      const story = (p.mk === 'blank' ? `<div class="tsub tmark">\u2728 Blank flank: ${p.job ? `${p.mkH}/${MARKS.hours} hours as a ${WorkJobs[p.job].name}, then it may find its cutie mark` : 'give it a job to find its cutie mark'}</div>` : p.mk && typeof CutieMarks !== 'undefined' ? `<div class="tsub tmark">\u{1F31F} Earned its cutie mark: ${CutieMarks.word[p.mk] || p.mk}</div>` : '') +
        (p.bonds && p.bonds.spouse ? `<div class="tsub tmark">\u{1F48D} Married to ${p.bonds.spouse}</div>` : '') + this._famLine(p) +
        (p.bonds && p.bonds.heart && p.bonds.wed ? `<div class="tsub tmark">\u{1F492} Engaged to ${p.bonds.heart}: the wedding is on ${p.bonds.wed.name}</div>` : '') +
        (p.bonds && p.bonds.heart && !p.bonds.wed ? `<div class="tsub tmark">\u{1F495} Sweetheart: ${p.bonds.heart}${p.bonds.date && typeof BOND !== 'undefined' && BOND.dates[p.bonds.date] ? ` · ${BOND.dates[p.bonds.date].icon} on ${BOND.dates[p.bonds.date].name} now` : ''}</div>` : '') +
        (p.pals.length ? `<div class="tsub tmark">\u{1F91D} Best friends: ${p.pals.join(', ')}</div>` : '') +
        (p.bonds && p.bonds.friends.length ? `<div class="tsub tmark">\u{1F60A} Friends: ${p.bonds.friends.join(', ')}</div>` : '') + this._proLine(p) + (p.life && p.life.stage === 'adult' ? this._cookLine(p.life) : '');
      const L = p.life;
      const st = p.main ? '\u2B50 Your pony' : p.stalled ? '\u{1F434} In the stable' : p.job ? WorkJobs[p.job].name + ' · ' + (p.st || '…') : p.follow ? 'Following you' : p.stay ? 'Staying put' : L && L.act ? L.act : 'Free';
      const age = L ? ` · ${L.stageName}, ${Math.floor(L.age)} yr${Math.floor(L.age) === 1 ? '' : 's'}` : '';
      const coins = L && (L.purse || L.savings) && typeof TownBank !== 'undefined' ? ` · \u{1F4B0} ${TownBank.money(L.purse)}${L.savings ? ` (+${TownBank.money(L.savings)} saved)` : ''}` : '';
      const belly = L && L.belly !== undefined ? ` · ${L.belly < 35 ? '<b class="tbad">' + TownNeeds.word(L.belly) + '</b>' : TownNeeds.word(L.belly)}` : '';
      const town = p.town && m.towns.find(t => t.id === p.town), home = town && p.house && town.homes.find(h => h.key === p.house);
      const where = town ? `${town.name} · ${home ? StructureDefs[home.type].name + (p.inside ? ' (asleep inside)' : '') : 'camping'}` : 'No town';
      return `<div class="tcard tpony${this.jobOpen === p.id ? ' open' : ''}"><div class="thead"><b>${p.look ? NameArt.htmlLook(p.name, p.look) : NameArt.word(p.name)}</b>${p.bdToday ? ' <span class="tlv">\u{1F382} Birthday today!</span>' : ''}</div><div class="tsub tst">${st}${age}${belly}${coins}${p.birthday ? ` · \u{1F382} ${p.birthday}` : ''}</div>` + story +
        `<div class="thome"><span>\u{1F3E0} ${where}</span>${this._homePicker(p, m)}</div>` +
        (p.main || p.stalled || noWork ? '' : `<button class="tkb tkjob${this.jobOpen === p.id ? ' on' : ''}" data-act="jobOpen" data-animal="${p.id}"><span class="tpi">${p.job ? WorkJobs[p.job].icon : '\u{1F4BC}'}</span>${p.job ? WorkJobs[p.job].name : 'Pick a job'}<span class="tkgo">${this.jobOpen === p.id ? '\u25B2' : '\u25BC'}</span></button>`) +
        (this.jobOpen === p.id || p.main || p.stalled ? `<div class="tjobs">${p.main || p.stalled ? '' : Object.values(WorkJobs).map(j => btn(j.id, `<span class="tpi">${j.icon}</span><small>${j.name}</small>`, j.verb)).join('')}${p.job ? btn('', '<span class="tpi">\u274C</span><small>Stop</small>', 'No job') : ''}${p.main || p.stalled ? '' : `<button data-act="main" data-animal="${p.id}" title="Make it your main pony: it always goes where you go"><span class="tpi">\u2B50</span><small>Main</small></button>`}</div>` : '') + '</div>';
    }).join('') + (away.length ? `<div class="tsec">Known ponies (away) · ${away.length}</div>` + awayCards : '');
  }

  /** The Build tab, for little builders: two big buttons (Build new / Building now), picture groups of buildings (Homes, Farm, Storage, Make,
   *  Shops, Fun), and big picture tiles. Tap a tile: its blueprint appears next to you. A building under way shows a fat progress bar, what it
   *  still needs as pictures, and big Give / Move / Stop buttons (Stop asks "Sure?" first). */
  _build(m) {
    const g = this.game, view = this.buildView || (this.buildView = m.projects.some(p => p.dist <= 6) ? 'now' : 'new');
    const seg = `<div class="tbview"><button data-act="bview" data-v="new" class="${view === 'new' ? 'on' : ''}"><span class="tpi">\u{1F195}</span>Build new</button>` +
      `<button data-act="bview" data-v="now" class="${view === 'now' ? 'on' : ''}"><span class="tpi">\u{1F528}</span>Building now${m.projects.length ? ` <span class="tdb">${m.projects.length}</span>` : ''}</button></div>`;
    if (view === 'now') {
      const cards = m.projects.map(p => {
        const near = p.dist <= 6, missing = Object.keys(p.missing).length;
        const state = missing ? ['\u{1F9FA}', p.repair ? 'Needs fixing' : 'Needs things'] : p.work < p.workNeed ? ['\u{1F528}', 'Building!'] : ['\u2728', 'Almost done!'];
        const moved = p.fixed || Object.values((g.map.projects[p.key] || {}).have || {}).some(n => n > 0) || (g.map.projects[p.key] || {}).work > 0;
        const armed = this.stopArmed === p.key;
        return `<div class="tcard tproj tkproj"><div class="tkhead">${this._icon(StructureDefs[p.type].refundItemId)}<div><b>${p.repair ? '\u{1FA79} ' : ''}${p.name}</b><div class="tkstate"><span class="tpi">${state[0]}</span>${state[1]}${near ? ' \u00B7 \u{1F4CD} Here' : ` \u00B7 \u{1F43E} ${Math.round(p.dist)} steps`}</div></div></div>` +
          this._bar(p.progress) + `<div class="titems">${this._chips(p.need, p.have)}</div>` +
          `<div class="tkbtns"><button class="tkb tkgive" data-act="deliver" data-key="${p.key}" ${near && p.carry ? '' : 'disabled'} title="${near ? 'Give what you carry' : 'Walk up to it first'}">${near ? '<span class="tpi">\u{1F392}</span>Give' : '<span class="tpi">\u{1F43E}</span>Walk there'}</button>` +
          (moved ? '' : `<button class="tkb" data-act="movePlan" data-key="${p.key}" title="Move or turn it"><span class="tpi">\u2725</span>Move</button>`) +
          (p.fixed ? '' : `<button class="tkb tkstop${armed ? ' armed' : ''}" data-act="cancel" data-key="${p.key}" title="Call it off"><span class="tpi">${armed ? '\u2753' : '\u2716'}</span>${armed ? 'Sure?' : 'Stop'}</button>`) + '</div></div>';
      }).join('');
      return seg + (cards || `<div class="tkempty"><span class="tpi">\u{1F3D7}\uFE0F</span><b>Nothing being built yet</b><button class="tkb tkgive" data-act="bview" data-v="new"><span class="tpi">\u{1F195}</span>Build something!</button></div>`) +
        '<div class="tsub thelp">Builder ponies fetch what a building needs from the stockpiles within ' + TOWN_RANGE + ' tiles. You can bring things too: walk up and press Give.</div>';
    }
    const groups = TownUI.BUILD_GROUPS, of = t => (groups.find(q => q.types.includes(t)) || groups[groups.length - 1]).id;
    const shown = groups.filter(q => m.types.some(t => of(t.type) === q.id));
    const cat = shown.some(q => q.id === this.buildCat) ? this.buildCat : (shown[0] || groups[0]).id;
    const tabs = '<div class="tbcats">' + shown.map(q => `<button data-act="bcat" data-c="${q.id}" class="${q.id === cat ? 'on' : ''}"><span class="tpi">${q.icon}</span>${q.name}</button>`).join('') + '</div>';
    const tiles = m.types.filter(t => of(t.type) === cat).map(t => `<button class="tplantile" data-act="plan" data-type="${t.type}" title="Plan a ${t.name} next to you">${this._icon(StructureDefs[t.type].refundItemId)}<b>${t.name}</b><span class="titems">${this._chips(t.need)}</span></button>`).join('');
    return seg + tabs + `<div class="tplantiles">${tiles}</div><div class="tsub thelp">Tap one: its blueprint appears right next to you. Move it with the arrows, then Build.</div>`;
  }
  static get BUILD_GROUPS() {
    return [
      { id: 'homes', icon: '\u{1F3E0}', name: 'Homes', types: ['pony_cottage', 'family_house', 'stable'] },
      { id: 'farm', icon: '\u{1F33E}', name: 'Farm', types: ['barn', 'greenhouse', 'stockpile_food', 'stockpile_silo', 'stockpile_bat'] },
      { id: 'store', icon: '\u{1F4E6}', name: 'Storage', types: ['stockpile_wood', 'stockpile_stone', 'stockpile_clay', 'stockpile_craft'] },
      { id: 'make', icon: '\u{1F528}', name: 'Make', types: ['crafting_table', 'clay_furnace', 'sawmill', 'workshop'] },
      { id: 'shops', icon: '\u{1F3EA}', name: 'Shops', types: ['bakery', 'cider_mill', 'bank'] },
      { id: 'fun', icon: '\u{1F389}', name: 'Fun', types: ['friendship_banner', 'campfire'] },
      { id: 'more', icon: '\u2795', name: 'More', types: [] }
    ];
  }

  _storage(model) {
    const icon = id => this._icon(id), T = { id: 'tab' }, D = (key, ic, title, badge, inner, open) => TownUI.prototype._drawer.call(this, T, key, ic, title, badge, inner, open);
    const RI = { wood: '\u{1FAB5}', stone: '\u{1FAA8}', clay: '\u{1F9F1}', produce: '\u{1F955}', bat: '\u{1F987}', silo: '\u{1F34E}', craft: '\u{1F9F6}' };
    const carry = Object.entries(model.usage).map(([r, u]) => `<span class="tchip${u.used >= u.limit ? ' missing' : ''}" title="${ResourceTypes[r].name}"><span class="tpi">${RI[r] || '\u{1F4E6}'}</span><b>${u.used}/${u.limit}</b></span>`).join('');
    const why = `Constitution ${model.con}` + (model.companions ? ` + ${Math.min(CONFIG.sim.carry.maxPonyBonus, model.companions * CONFIG.sim.carry.perPony)} for ponies with you` : '') + (model.carryBuff ? ` + ${model.carryBuff} Pack Pony` : '');
    const carryHtml = D('carry', '\u{1F392}', 'You can carry', '', `<div class="titems">${carry}</div><div class="tsub thelp">Stacks of each: ${why}. Lead a pony to carry more; take the rest to a stockpile (stand at it, press F).</div>`);
    const pileCards = model.piles.slice().sort((a, b) => (b.near ? 1 : 0) - (a.near ? 1 : 0) || a.dist - b.dist).map(p => {
      if (!p.near) return `<div class="tprow tkpile">${icon(p.type)}<span>${StructureDefs[p.type].name}</span>${this._bar(p.total / Math.max(1, p.capacity), `${p.total}/${p.capacity}`)}</div>`;   // (far away: one row; walk there to take things)
      const items = Object.entries(p.items).filter(([, n]) => n > 0);
      const takes = p.near ? items.map(([id, n]) => {
        const stack = Math.min(n, ItemDB.maxStack(id));
        return `<span class="ttake">${icon(id)}<b>${n}</b><button data-act="take" data-tx="${p.tx}" data-ty="${p.ty}" data-item="${id}" data-count="10" ${n < 1 ? 'disabled' : ''} title="Take ${Math.min(10, n)}">\u270B ${Math.min(10, n)}</button><button data-act="take" data-tx="${p.tx}" data-ty="${p.ty}" data-item="${id}" data-count="${stack}" title="Take a stack">\u270B ${stack}</button></span>`;
      }).join('') : items.map(([id, n]) => `<span class="tchip">${icon(id)}<b>${n}</b></span>`).join('');
      return `<div class="tcard"><div class="thead">${icon(p.type)}<div><b>${StructureDefs[p.type].name}</b> ${TownUI.stars(p.level, p.maxLevel)}<div class="tsub">${p.near ? '\u{1F4CD} Here' : ''}<span class="thelp">${p.near ? '' : Math.round(p.dist) + ' tiles away'}</span></div></div></div>` +
        `<div class="tbar"><i style="width:${Math.round(100 * p.total / Math.max(1, p.capacity))}%"></i><span>${p.total} / ${p.capacity}</span></div>` +
        `<div class="titems">${takes || '<span class="tsub">Empty</span>'}</div>${!p.near && items.length ? '<div class="tsub">\u{1F6B6} Walk there to take things</div>' : ''}</div>`;
    }).join('');
    const pilesHtml = D('piles', '\u{1F4E6}', 'Stockpiles', model.piles.length || '', pileCards || '<div class="tempty">No stockpiles yet<span class="thelp">. Plan one in the Build tab, or craft one at a crafting table.</span></div>', true);
    let canUp = 0;
    const buildingCards = model.buildings.map(b => {
      const cost = b.next ? b.afford.map(c => `<span class="tchip ${c.have < c.count ? 'missing' : ''}">${icon(c.item)}<b>${c.have}/${c.count}</b></span>`).join('') : '';
      const ok = b.next && b.afford.every(c => c.have >= c.count); if (ok) canUp++;
      return `<div class="tcard"><div class="thead">${icon(StructureDefs[b.type].refundItemId)}<div><b>${b.name}</b> ${TownUI.stars(b.level, b.maxLevel)}<div class="tsub">${b.perk}<span class="thelp"> &middot; ${Math.round(b.dist)} tiles away</span></div></div></div>` +
        (b.next ? `<div class="tnext">\u2B06\uFE0F ${b.next.perk}</div><div class="titems">${cost}</div><button class="tup${ok ? ' tgo' : ''}" data-act="upgrade" data-tx="${b.tx}" data-ty="${b.ty}" ${ok ? '' : 'disabled'}>\u2B06\uFE0F Upgrade</button>` : '<div class="tsub">\u2B50 Top level</div>') + '</div>';
    }).join('');
    const buildingsHtml = D('ups', '\u2B06\uFE0F', 'Upgrades', canUp ? canUp + ' \u2728' : '', `<div class="tsub thelp">Upgrades use the stockpiles within ${TOWN_RANGE} tiles, then your pack.</div>` + (buildingCards || '<div class="tempty">Nothing to upgrade yet.</div>'));
    return pilesHtml + buildingsHtml + carryHtml;
  }
  /** A level as stars: filled for each level reached, hollow for the ones still to come. */
  static stars(lv, max) { return `<span class="tstars" title="Level ${lv} of ${max}">${'\u2605'.repeat(Math.max(0, lv))}<i>${'\u2606'.repeat(Math.max(0, max - lv))}</i></span>`; }
}
