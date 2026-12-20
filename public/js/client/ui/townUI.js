'use strict';
/* CLIENT - the Town window (T), in four tabs:
 *   Overview  what the town has at a glance: workers by job, projects under way, what is stored, and what to do next
 *   Ponies    every pony of yours with its job (Woodcutter / Gatherer / Farmer / Builder / none) and what it is doing right now
 *   Build     building projects: plan one near you, see what it still needs, hand over what you carry, call it off
 *   Storage   what you can carry, every stockpile (take things out when you stand at it), upgradable buildings
 * The server decides everything (workSystem.js, stockpiles.js); this only shows it and sends what you click. */
const TOWN_TABS = [['overview', 'Overview'], ['ponies', 'Ponies'], ['build', 'Build'], ['storage', 'Storage']];
class TownUI {
  constructor({ panel, body, closeButton, game }) {
    this.panel = panel; this.body = body; this.game = game; this.since = 0; this.signature = ''; this.tab = 'overview';
    closeButton.addEventListener('click', () => this.close());
    body.addEventListener('click', e => {
      const b = e.target.closest('button[data-act]');
      if (!b || b.disabled) return;
      const d = b.dataset, tx = Number(d.tx), ty = Number(d.ty), g = this.game;
      if (d.act === 'tab') { this.tab = d.tab; this.refresh(); return; }
      if (d.act === 'take') g.takeFromStockpile(tx, ty, d.item, Number(d.count));
      else if (d.act === 'upgrade') g.upgradeBuilding(tx, ty);
      else if (d.act === 'job') g.ponyJob(d.animal, d.job);
      else if (d.act === 'plan') this._plan(d.type);
      else if (d.act === 'deliver') g.townCmd('townDeliver', { key: d.key });
      else if (d.act === 'cancel') g.townCmd('townCancel', { key: d.key });
    });
    for (const ev of ['stockpilesChanged', 'inventoryChanged', 'builtChanged', 'petsChanged']) game.events.on(ev, () => this.isOpen && this._refreshSoon());
  }
  get isOpen() { return !this.panel.hidden; }
  open() { this.panel.hidden = false; this.refresh(); }
  close() { this.panel.hidden = true; }
  /** You walk about while it is open, so it re-checks now and then (rebuilding only when something shown changed). */
  tick(frameMs) { if (this.isOpen && (this.since += frameMs) > 400) { this.since = 0; this._refreshSoon(); } }

  /** Plan a building on the nearest free spot round you (the server checks it again). */
  _plan(type) {
    const g = this.game, me = g.local, map = g.map, cx = Math.floor(me.x), cy = Math.floor(me.y);
    for (let r = 2; r <= 7; r++) for (let dy = -r; dy <= r; dy++) for (let dx = -r; dx <= r; dx++) {
      if (Math.max(Math.abs(dx), Math.abs(dy)) !== r) continue;
      const tx = cx + dx, ty = cy + dy;
      if (BuildSystem.canPlace(map, tx, ty, 'c', [me], null, type).ok && !Projects.overlaps(map, type, tx, ty)) { g.townCmd('townBuild', { structure: type, tx, ty }); return; }
    }
    g.events.emit('notice', { to: g.myId, text: 'No room for a ' + StructureDefs[type].name.toLowerCase() + ' here: find a clear spot' });
  }

  _model() {
    const g = this.game, map = g.map, me = g.local, near = STATION_RANGE + 0.5;
    const piles = Stockpiles.list(map, me).map(p => Object.assign(p, { near: p.dist <= near }));
    const buildings = Buildings.list(map, me).map(b => Object.assign(b, { afford: b.next ? Buildings.afford(map, b.key, g.inventory, b.next.cost) : [] }));
    const usage = Carry.usage(g.inventory, me.carryStacks);
    const ponies = g.pets.filter(p => !p.gentling && AnimalDefs[p.type] && AnimalDefs[p.type].pony)
      .map(p => ({ id: p.id, name: p.look ? PonyLook.describe(p.look).name : AnimalDefs[p.type].name, job: p.job || '', st: p.jobSt || '', main: !!p.main, stalled: !!p.stalled, follow: !!p.follow, stay: !!p.stay, dist: Math.round(Math.hypot(p.x - me.x, p.y - me.y)) }));
    const projects = Projects.list(map, me).map(p => Object.assign(p, { progress: Math.round(p.progress * 100) / 100, carry: Object.keys(p.missing).some(i => g.inventory.count(i) > 0) }));
    const types = Projects.types().map(t => ({ type: t, name: StructureDefs[t].name, need: Projects.needOf(t) }));
    return { tab: this.tab, piles, buildings, usage, ponies, projects, types, con: Skills._a(me.lv, 'constitution'), companions: me.companions | 0, carryBuff: (me.buffs && me.buffs.carry) | 0 };
  }
  _sig(model) { return JSON.stringify(model, (k, v) => (k === 'dist' ? Math.round(v) : v)); }
  _refreshSoon() { const model = this._model(), sig = this._sig(model); if (sig !== this.signature) this.refresh(model, sig); }

  refresh(model = this._model(), sig = null) {
    this.signature = sig || this._sig(model);
    const tabs = '<div class="ttabs">' + TOWN_TABS.map(([id, label]) => `<button data-act="tab" data-tab="${id}" class="${id === this.tab ? 'on' : ''}">${label}${id === 'ponies' && model.ponies.some(p => p.job) ? ` <small>${model.ponies.filter(p => p.job).length}</small>` : ''}${id === 'build' && model.projects.length ? ` <small>${model.projects.length}</small>` : ''}</button>`).join('') + '</div>';
    const pane = { overview: () => this._overview(model), ponies: () => this._ponies(model), build: () => this._build(model), storage: () => this._storage(model) }[this.tab]();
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
    const jobs = Object.values(WorkJobs).map(j => `<div class="tstat"><span class="tbig">${j.icon}</span><b>${byJob[j.id] || 0}</b><small>${j.name}s</small></div>`).join('');
    const stored = {}; for (const p of m.piles) stored[p.resource] = (stored[p.resource] || 0) + p.total;
    const store = Object.entries(ResourceTypes).map(([r, def]) => `<div class="tstat"><b>${stored[r] || 0}</b><small>${def.name}</small></div>`).join('');
    const idle = m.ponies.filter(p => !p.job && !p.main && !p.stalled).length;
    const tips = [];
    if (!m.piles.some(p => p.resource === 'produce')) tips.push('Build a <b>Granary</b> (Build tab): gatherers and farmers store food and seeds in it.');
    if (idle) tips.push(`${idle} ${idle === 1 ? 'pony has' : 'ponies have'} no job: give ${idle === 1 ? 'it' : 'them'} one in the <b>Ponies</b> tab.`);
    if (m.projects.length && !byJob.build) tips.push('Projects need a <b>Builder</b> pony (or deliver the materials yourself).');
    if (!m.ponies.length) tips.push('Tame a pony to have help in town: workers chop, gather, farm and build.');
    const proj = m.projects.map(p => `<div class="tprow">${this._icon(StructureDefs[p.type].refundItemId)}<span>${p.name}</span>${this._bar(p.progress)}</div>`).join('');
    return `<div class="ttitle">Workers</div><div class="tstats">${jobs}</div>` +
      `<div class="ttitle">Stored</div><div class="tstats">${store}</div>` +
      (proj ? `<div class="ttitle">Under construction</div>${proj}` : '') +
      (tips.length ? `<div class="ttitle">Next steps</div><ul class="ttips">${tips.map(t => `<li>${t}</li>`).join('')}</ul>` : '') +
      '<div class="tsub thelp">A worker works round the spot where it got its job, takes what it makes to the stockpiles nearby, and sleeps at night. It keeps working while you are away.</div>';
  }
  _bar(f) { return `<div class="tbar"><i style="width:${Math.round(100 * f)}%"></i><span>${Math.round(100 * f)}%</span></div>`; }

  _ponies(m) {
    if (!m.ponies.length) return '<div class="tempty">You have no ponies yet.</div>';
    return '<div class="tsub thelp">A job is done round the spot where the pony stands now: walk your pony (or find it) where the work is first.</div>' + m.ponies.map(p => {
      const btn = (job, label, title) => `<button data-act="job" data-animal="${p.id}" data-job="${job}" class="${p.job === job ? 'on' : ''}" title="${title}" ${p.main || p.stalled ? 'disabled' : ''}>${label}</button>`;
      const st = p.main ? 'Your main pony: it goes where you go' : p.stalled ? 'In the stable' : p.job ? WorkJobs[p.job].name + ' · ' + (p.st || '…') : p.follow ? 'Following you' : p.stay ? 'Staying put' : 'Free';
      return `<div class="tcard tpony"><div class="thead"><b>${p.name}</b><span class="tsub">${p.dist} tiles away</span></div><div class="tsub tst">${st}</div>` +
        `<div class="tjobs">${Object.values(WorkJobs).map(j => btn(j.id, j.icon + ' ' + j.name, j.verb)).join('')}${p.job ? btn('', '✕ Stop', 'No job') : ''}</div></div>`;
    }).join('');
  }

  _build(m) {
    const active = m.projects.map(p => {
      const near = p.dist <= 6, missing = Object.keys(p.missing).length;
      return `<div class="tcard"><div class="thead">${this._icon(StructureDefs[p.type].refundItemId)}<div><b>${p.name}</b><div class="tsub">${Math.round(p.dist)} tiles away · ${missing ? 'needs materials' : p.work < p.workNeed ? 'being built' : 'almost done'}</div></div></div>` +
        this._bar(p.progress) + `<div class="titems">${this._chips(p.need, p.have)}</div>` +
        `<div class="tbtns"><button class="tup" data-act="deliver" data-key="${p.key}" ${near && p.carry ? '' : 'disabled'} title="${near ? '' : 'Walk up to it'}">Deliver from bag</button><button class="tup tno" data-act="cancel" data-key="${p.key}">Call off</button></div></div>`;
    }).join('');
    const plans = m.types.map(t => `<div class="tcard tplan"><div class="thead">${this._icon(StructureDefs[t.type].refundItemId)}<b>${t.name}</b><button class="tup" data-act="plan" data-type="${t.type}">Plan here</button></div><div class="titems">${this._chips(t.need)}</div></div>`).join('');
    return (active ? `<div class="ttitle">Projects</div>${active}` : '<div class="tempty">No projects yet. Plan one below: a blueprint appears next to you, and Builder ponies fetch what it needs from the stockpiles within ' + TOWN_RANGE + ' tiles.</div>') +
      `<div class="ttitle">Plan a building <small>it goes on the nearest clear spot round you</small></div><div class="tplans">${plans}</div>`;
  }

  _storage(model) {
    const icon = id => this._icon(id);
    const carry = Object.entries(model.usage).map(([r, u]) => `<span class="${u.used >= u.limit ? 'full' : ''}">${ResourceTypes[r].name} <b>${u.used}/${u.limit}</b></span>`).join('');
    const why = `Constitution ${model.con}` + (model.companions ? ` + ${Math.min(CONFIG.sim.carry.maxPonyBonus, model.companions * CONFIG.sim.carry.perPony)} for ponies with you` : '') + (model.carryBuff ? ` + ${model.carryBuff} Pack Pony` : '');
    const carryHtml = `<div class="tcarry"><div class="ttitle">Stacks you can carry</div><div class="tstacks">${carry}</div><small>${why}. Lead or ride a pony to carry more; deliver the rest to a stockpile (stand at it, press F).</small></div>`;
    const pileCards = model.piles.map(p => {
      const items = Object.entries(p.items).filter(([, n]) => n > 0);
      const takes = p.near ? items.map(([id, n]) => {
        const stack = Math.min(n, ItemDB.maxStack(id));
        return `<span class="ttake">${icon(id)}<b>${n}</b><button data-act="take" data-tx="${p.tx}" data-ty="${p.ty}" data-item="${id}" data-count="10" ${n < 1 ? 'disabled' : ''}>Take ${Math.min(10, n)}</button><button data-act="take" data-tx="${p.tx}" data-ty="${p.ty}" data-item="${id}" data-count="${stack}">Stack</button></span>`;
      }).join('') : items.map(([id, n]) => `<span class="tchip">${icon(id)}<b>${n}</b></span>`).join('');
      return `<div class="tcard"><div class="thead">${icon(p.type)}<div><b>${StructureDefs[p.type].name}</b> <span class="tlv">Lv ${p.level}/${p.maxLevel}</span><div class="tsub">${p.near ? 'You are here' : Math.round(p.dist) + ' tiles away'}</div></div></div>` +
        `<div class="tbar"><i style="width:${Math.round(100 * p.total / Math.max(1, p.capacity))}%"></i><span>${p.total} / ${p.capacity}</span></div>` +
        `<div class="titems">${takes || '<span class="tsub">Empty</span>'}</div>${!p.near && items.length ? '<div class="tsub">Walk up to it to take things out.</div>' : ''}</div>`;
    }).join('');
    const pilesHtml = '<div class="ttitle">Stockpiles</div>' + (pileCards || '<div class="tempty">No stockpiles yet. Plan one in the Build tab, or craft one at a crafting table.</div>');
    const buildingCards = model.buildings.map(b => {
      const cost = b.next ? b.afford.map(c => `<span class="tchip ${c.have < c.count ? 'missing' : ''}">${icon(c.item)}<b>${c.have}/${c.count}</b></span>`).join('') : '';
      const ok = b.next && b.afford.every(c => c.have >= c.count);
      return `<div class="tcard"><div class="thead">${icon(StructureDefs[b.type].refundItemId)}<div><b>${b.name}</b> <span class="tlv">Lv ${b.level}/${b.maxLevel}</span><div class="tsub">${b.perk} &middot; ${Math.round(b.dist)} tiles away</div></div></div>` +
        (b.next ? `<div class="tnext">Level ${b.next.level}: ${b.next.perk}</div><div class="titems">${cost}</div><button class="tup" data-act="upgrade" data-tx="${b.tx}" data-ty="${b.ty}" ${ok ? '' : 'disabled'}>Upgrade</button>` : '<div class="tsub">Fully upgraded</div>') + '</div>';
    }).join('');
    const buildingsHtml = '<div class="ttitle">Buildings <small>upgrades use the stockpiles within ' + TOWN_RANGE + ' tiles, then your pack</small></div>' + (buildingCards || '<div class="tempty">Nothing to upgrade yet.</div>');
    return carryHtml + pilesHtml + buildingsHtml;
  }
}
