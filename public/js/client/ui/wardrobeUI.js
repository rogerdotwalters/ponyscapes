'use strict';
/* CLIENT - the Wardrobe panel: the three things you wear (crown, outfit, cape), the lasso slot (L throws it), the bag slot (your bag: always one;
 * wear a bigger one to swap), and everything in your bag you could put on or slot in. Better lassos (crafted from the one before) catch rarer ponies. */
const WARDROBE_LABELS = { crown: 'Crown', outfit: 'Outfit', cape: 'Cape', lasso: 'Lasso', hoe: 'Hoe', sword: 'Sword', rod: 'Fishing rod', axe: 'Axe', bag: 'Bag' };

class WardrobeUI {
  constructor({ panel, body, closeButton, game }) {
    this.panel = panel; this.body = body; this.game = game; this.view = 'gear';            // the Character window's tabs: gear (tools, clothes, bag), stats (attributes), skills
    closeButton.addEventListener('click', () => this.close());
    for (const ev of ['progressChanged', 'levelup']) game.events.on(ev, () => this.isOpen && this.view !== 'gear' && this.refresh());
    game.events.on('gearChanged', () => this.isOpen && this.refresh());
    game.events.on('inventoryChanged', () => this.isOpen && this.refresh());
    body.addEventListener('click', e => this._onClick(e));
  }
  get isOpen() { return !this.panel.hidden; }
  open() { this.panel.hidden = false; this.refresh(); }
  close() { this.panel.hidden = true; }

  _onClick(e) {
    const el = e.target.closest('[data-unequip],[data-equip]');
    if (!el) return;
    if (el.dataset.unequip) this.game.unequip(el.dataset.unequip);
    else this.game.equip(Number(el.dataset.equip));
  }

  /** Which tab of the Character window: 'gear' | 'stats' | 'skills'. */
  setView(view) { this.view = view; if (this.isOpen) this.refresh(); }

  /** The base stats: who you are, and the attributes every skill trains under the surface. */
  _renderStats() {
    const g = this.game, lv = g.local.lv || defaultLevels(), xp = g.progress || { s: {}, a: {} }, E = LobbyUI.escape;
    const bar = points => `<div class="bar"><i style="width:${Math.round(100 * Skills.progress(points).fraction)}%"></i></div>`;
    const attrs = Object.keys(AttributeDefs).map(k => {
      const d = AttributeDefs[k];
      return `<div class="arow" title="${d.effect}"><span class="aname">${d.short}</span><span class="alvl">${lv.a[k]}</span>${bar((xp.a || {})[k] || 0)}<span class="aeff">${d.effect}</span></div>`;
    }).join('');
    const total = Object.values(lv.s).reduce((a, b) => a + b, 0);
    this.body.innerHTML = `<div class="jsum"><b>${E(g.local.name || 'You')}</b> &middot; health ${Math.ceil(g.local.hp)} / ${g.local.maxHp} &middot; total skill level <b>${total}</b></div>` +
      `<div class="jhead">Attributes <small>every skill trains these under the surface</small></div><div class="jattrs">${attrs}</div>`;
  }

  /** Every skill with its level and progress, and the attributes it trains. */
  _renderSkills() {
    const g = this.game, lv = g.local.lv || defaultLevels(), xp = g.progress || { s: {}, a: {} };
    const bar = points => `<div class="bar"><i style="width:${Math.round(100 * Skills.progress(points).fraction)}%"></i></div>`;
    const skills = Object.keys(SkillDefs).map(k => {
      const d = SkillDefs[k], points = (xp.s || {})[k] || 0, pr = Skills.progress(points);
      const tags = Object.entries(d.attrs).map(([a, share]) => `<b>${AttributeDefs[a].short}</b> ${Math.round(share * 100)}%`).join(' &middot; ');
      return `<div class="srow"><span class="sglyph">${SKILL_GLYPH[k] || '*'}</span><span class="sname">${d.name}</span><span class="slvl">${lv.s[k]}</span>${bar(points)}` +
             `<span class="sxp">${pr.need ? `${pr.into} / ${pr.need} xp` : 'max'}</span><span class="stags">trains ${tags}</span></div>`;
    }).join('');
    this.body.innerHTML = `<div class="jhead">Skills <small>use a skill to level it up</small></div><div class="jskills">${skills}</div>`;
  }

  refresh() {
    for (const b of this.panel.querySelectorAll('.panTabs button')) b.classList.toggle('on', b.dataset.go === this.view);
    if (this.view === 'stats') { this._renderStats(); return; }
    if (this.view === 'skills') { this._renderSkills(); return; }
    const g = this.game, gear = g.gear, appearance = g.local && g.local.appearance;
    const slotHtml = name => {
      const item = gear[name], icon = item ? `<img alt="" src="${ItemIcons.url(item)}">` : '';
      return `<button class="gslot${item ? ' filled' : ''}" ${item ? `data-unequip="${name}"` : ''} title="${item ? 'Take off ' + ItemDefs[item].name : 'Empty'}">${icon}<span>${WARDROBE_LABELS[name]}</span></button>`;
    };
    const wearable = [];
    g.inventory.slots.forEach((s, i) => { if (s && Wardrobe.slotFor(s.id)) wearable.push({ i, id: s.id, fits: Wardrobe.fits(s.id, appearance) }); });
    this.body.innerHTML =
      `<div class="gtitle">\u{1F6E0}\uFE0F Tools</div><div class="ggrid">${ToolSlots.map(slotHtml).join('')}</div>` +
      `<div class="gpreview"><canvas id="wardrobePreview" width="120" height="152"></canvas><div><div class="gsum">${WardrobeUI.worn(gear)}</div><small class="gwho">${PLAYER_PONY.on ? (L => CharacterPalette.ponyKinds[L.pony.kind] + (L.princess ? ' mare' : ' stallion'))(CharacterLook.describe(appearance)) : CharacterLook.describe(appearance).body}${gear.cape ? ` &middot; Power ${Math.round(Wardrobe.power(gear) * 100)}% &middot; Def ${Wardrobe.def(gear)} (${Math.round(Wardrobe.damageReduction(gear) * 100)}% less damage)` : ''}</small></div></div>` +
      `<div class="ggrid">${WardrobeSlots.concat('bag').map(slotHtml).join('')}</div>` +
      `<small class="gwho">${WardrobeUI.lassoLine(gear.lasso)} ${WardrobeUI.bagLine(gear.bag)}</small>` +
      `<div class="gwho">\u{1F457} Your clothes are in the <b>wardrobe at home</b>${Closet.total(g.closet) ? ` (${Closet.total(g.closet)})` : ''}: change there.</div>` +
      `<div class="gtitle">In your bag</div>` +
      (wearable.length ? wearable.map(w => `<div class="grow"><img alt="" src="${ItemIcons.url(w.id)}"><span>${ItemDefs[w.id].name}<small>${WardrobeUI.describe(w.id, gear)}</small></span>${w.fits ? `<button data-equip="${w.i}">${ItemDB.getLasso(w.id) ? 'Equip' : Bags.isPlayerBag(w.id) ? 'Swap bag' : Wardrobe.isToolSlot(Wardrobe.slotFor(w.id)) ? 'Equip' : 'Wear'}</button>` : '<em>not for you</em>'}</div>`).join('') : '<div class="gnone">Nothing to wear or equip yet. Make crowns, dresses, garb and capes at a crafting table; buy tools at the shops.</div>');
  }
  /** Draw the character as they look right now, slowly turning so every side of the outfit and cape shows. Driven by the main frame loop (like the other panels). */
  tick(frameMs) {
    if (this.panel.hidden !== false) return;
    const canvas = this.body.querySelector('#wardrobePreview'); if (!canvas || typeof canvas.getContext !== 'function') return;
    const now = performance.now();
    renderCharacterPortrait(canvas, this.game.local.appearance, Math.PI / 4 + Math.sin(now / 1100) * 1.9, now, this.game.gear);
  }
  /** One line under an item in the pack: which slot, and who may wear it (or what a lasso can catch). */
  static describe(id, gear) {
    const lasso = ItemDB.getLasso(id);
    if (Bags.isPlayerBag(id)) return `Bag &middot; ${Bags.slots(id)} slots (yours: ${Bags.slots((gear && gear.bag) || CONFIG.sim.inventory.starterBag)})`;
    if (lasso) return `Lasso &middot; ${WardrobeUI.lassoStats(id)} &middot; ${WardrobeUI.catches(lasso.tier)}${WardrobeUI.special(id)}`;
    const tool = ItemDB.getTool(id), slot = Wardrobe.slotFor(id);
    if (tool && Wardrobe.isToolSlot(slot)) return `${WARDROBE_LABELS[slot]} slot &middot; reach ${tool.reach}${tool.damage ? ` &middot; damage ${tool.damage}` : ''} &middot; swing ${tool.swingTime.toFixed(2)}s`;
    return `${WARDROBE_LABELS[ItemDefs[id].equip.slot]} &middot; ${Wardrobe.forWhom(id)}${WardrobeUI.stats(id)}`;
  }
  /** A lasso's numbers: how far it reaches, how quick the cast is, and its bonus to the catch chance. */
  static lassoStats(id) {
    const lasso = ItemDB.getLasso(id), tool = ItemDB.getTool(id);
    return `reach ${tool ? tool.reach : '?'} &middot; cast ${tool ? tool.swingTime.toFixed(2) : '?'}s${lasso.chance ? ` &middot; +${Math.round(lasso.chance * 100)}% catch` : ''}`;
  }
  /** The ponies a lasso of this tier holds: every kind whose lassoTier is no higher. */
  static catches(tier) {
    const kinds = Object.values(AnimalDefs).filter(d => d.pony && (d.lassoTier || 1) <= tier && !d.lassoNeeds).map(d => d.name);
    return kinds.length ? 'holds ' + kinds.join(', ') : 'tier ' + tier;
  }
  /** The late-game ponies only this lasso catches (the Rainbow Lasso catches them all). */
  static special(id) {
    const kinds = Object.values(AnimalDefs).filter(d => d.pony && d.lassoNeeds && ItemDB.lassoHolds(id, d)).map(d => d.name);
    return kinds.length ? ` &middot; also ${id === 'lasso_rainbow' ? 'every ' : ''}${kinds.join(', ')}` : '';
  }
  static bagLine(item) {
    return item && ItemDefs[item] ? `Your ${ItemDefs[item].name} holds ${Bags.slots(item)} things, on top of ${Bags.BELT} pocket slots: buy a bigger bag at the General Store or craft one.` : '';
  }
  static lassoLine(item) {
    const lasso = item && ItemDB.getLasso(item);
    return lasso ? `L throws your ${ItemDefs[item].name}: it ${WardrobeUI.catches(lasso.tier)}. Craft a better one at a crafting table, or buy one from the lasso dealer in the stable, to catch rarer ponies.` : 'No lasso in the lasso slot: Equip one from your pack (L throws it).';
  }
  /** A cape's two stats, in words: Power (multiplies a pony's ability) and Def (soaks damage). */
  static stats(id) { const e = ItemDefs[id].equip; return e.slot === 'cape' ? ` &middot; Power +${Math.round(e.power * 100)}% &middot; Def ${e.def}` : ''; }
  static worn(gear) { const names = WardrobeSlots.map(s => gear[s] ? ItemDefs[gear[s]].name : null).filter(Boolean); return names.length ? 'Wearing ' + names.join(', ') : 'Wearing nothing special'; }
}
