'use strict';
/* CLIENT - the crafting window. Two halves:
 *   LEFT   category tabs (All, Ready, Tools, Building, Cooking, Wear, Materials), a search box and a grid of big recipe tiles. A tile is lit when you
 *          can make it now, marked when only the station is missing, dimmed when ingredients or tools are. Ready ones come first.
 *   RIGHT  the recipe picked: a big picture of what it makes, every ingredient with a have / need bar (your pack plus the stockpiles linked to the
 *          table), the tools you must carry, the station to stand by, how many to make (1, +, -, Max) and one big Craft button.
 * Everything is a big button, so it works as well with a controller's D-pad  as with a mouse or a finger.
 * The server re-checks everything: crafting n at once is n ordinary craft commands. */
const CRAFT_TABS = [['all', '\u{1F4DA} All'], ['ready', '\u2728 Ready'], ['tools', '\u{1F528} Tools'], ['build', '\u{1F3E0} Build'], ['cook', '\u{1F373} Cook'], ['wear', '\u{1F457} Wear'], ['materials', '\u{1F9F1} Stuff']];
const CRAFT_MAX_BATCH = 20;

/** Which tab a recipe belongs to (by what it makes). */
function craftCategory(recipe) {
  const out = ItemDefs[recipe.outputs[0].item] || {};
  if (out.food && stationList(recipe).some(s => COOK_STATIONS.includes(s))) return 'cook';
  if (out.tool) return 'tools';
  if (out.placeable) return 'build';
  if (out.equip || out.bag) return 'wear';
  return 'materials';
}
/** One line about what the made thing is for. */
function craftBlurb(itemId) {
  const d = ItemDefs[itemId]; if (!d) return '';
  if (d.tool) return `Tool · ${toolVerb(itemId)}`;
  if (d.placeable) return StationNames[itemId] ? 'Station · stand by it to craft more' : 'Building piece · place it in the world';
  if (d.food) return `Food · ${d.food.hunger ? '+' + d.food.hunger + ' hunger' : ''}${d.food.thirst ? ' +' + d.food.thirst + ' thirst' : ''}`.replace(/· $/, '');
  if (d.drink) return 'Drink';
  if (d.equip) return `Wardrobe · ${d.equip.slot}${d.equip.power ? ' · power +' + Math.round(d.equip.power * 100) + '%' : ''}${d.equip.def ? ' · defence ' + d.equip.def : ''}`;
  if (d.bag) return `Bag · ${d.bag.slots} slots`;
  return 'Material';
}
const craftEsc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

class CraftingUI {
  constructor({ panel, list, closeButton, game }) {
    this.panel = panel; this.list = list; this.game = game; this.sinceRefresh = 0;
    this.tab = 'all'; this.query = ''; this.selected = null; this.count = 1; this.order = [];
    this.recipes = Object.values(RecipeDefs);
    list.classList.add('cfRoot');
    list.innerHTML =
      `<div class="cfTabs">${CRAFT_TABS.map(([id, name]) => `<button data-cftab="${id}" tabindex="-1">${name}<i></i></button>`).join('')}</div>` +
      '<div class="cfMain"><div class="cfLeft"><input class="cfSearch" type="search" placeholder="\u{1F50D} Find" autocomplete="off" spellcheck="false"><div class="cfGrid"></div></div>' +
      '<div class="cfDetail"></div></div>';
    this.grid = list.querySelector('.cfGrid'); this.detail = list.querySelector('.cfDetail'); this.search = list.querySelector('.cfSearch');
    this.tiles = new Map();
    for (const recipe of this.recipes) {
      const out = recipe.outputs[0], el = document.createElement('button');
      el.className = 'cfTile'; el.tabIndex = -1; el.dataset.recipe = recipe.id; el.title = recipe.name;
      el.innerHTML = `<img alt="" src="${ItemIcons.url(out.item)}">${out.count > 1 ? `<span class="cfQty">×${out.count}</span>` : ''}<span class="cfName">${craftEsc(recipe.name)}</span><span class="cfMark"></span>`;
      this.tiles.set(recipe.id, { el, recipe, category: craftCategory(recipe) });
    }
    list.addEventListener('click', e => this._click(e));
    this.search.addEventListener('input', () => { this.query = this.search.value.trim().toLowerCase(); this._layoutGrid(); });
    this.search.addEventListener('keydown', e => { e.stopPropagation(); if (e.key === 'Escape' || e.key === 'Enter') this.search.blur(); });   // (typing here is not playing: Q, digits and WASD stay in the box)
    closeButton.addEventListener('click', () => this.close());
    game.events.on('inventoryChanged', () => this.isOpen && this.refresh());
    game.events.on('stockpilesChanged', () => this.isOpen && this.refresh());
  }

  get isOpen() { return !this.panel.hidden; }
  open() { this.panel.hidden = false; this.refresh(true); }
  close() { this.panel.hidden = true; this.search.blur(); }

  /** Stations come and go as you walk around, so while the panel is open it re-checks a few times a second. */
  tick(frameMs) { if (this.isOpen && (this.sinceRefresh += frameMs) > 250) { this.sinceRefresh = 0; this.refresh(); } }

  _click(e) {
    const tab = e.target.closest('[data-cftab]');
    if (tab) { this.tab = tab.dataset.cftab; this.refresh(true); return; }
    const tile = e.target.closest('.cfTile');
    if (tile) { if (this.selected !== tile.dataset.recipe) { this.selected = tile.dataset.recipe; this.count = 1; } this.refresh(); return; }
    const act = e.target.closest('[data-cf]');
    if (!act || act.disabled) return;
    const max = this.state && this.state.max || 0;
    switch (act.dataset.cf) {
      case 'less': this.count = Math.max(1, this.count - 1); break;
      case 'more': this.count = Math.min(Math.max(1, max), this.count + 1); break;
      case 'max': this.count = Math.max(1, max); break;
      case 'craft': {
        const n = Math.min(this.count, max);
        for (let i = 0; i < n; i++) this.game.craft(this.selected);
        this.count = 1;
        break;
      }
    }
    this._renderDetail();
  }

  /** What you have to craft with right now: { inventory (the lasso in its slot counts), supply, stations }. */
  _world() {
    const stations = this.game.nearbyStations(), supply = this.game.nearbySupply();     // a crafting table pulls from the stockpiles linked to it
    const lasso = this.game.gear && this.game.gear.lasso, inventory = lasso ? this.game.inventory.clone() : this.game.inventory;
    if (lasso) inventory.add(lasso, 1);                                                 // the lasso in its slot counts too (the next lasso is made from it)
    return { stations, supply, inventory };
  }
  /** 'ready' | 'station' (only the station is missing) | 'missing' (ingredients or tools). */
  _status(recipe, w) {
    if (CraftingSystem.canCraft(w.inventory, recipe, w.stations, w.supply)) return 'ready';
    const hasStuff = CraftingSystem.hasIngredients(w.inventory, recipe, w.supply) && CraftingSystem.hasTools(w.inventory, recipe);
    return hasStuff && !CraftingSystem.hasStation(recipe, w.stations) ? 'station' : 'missing';
  }
  /** How many you could make in a row (up to CRAFT_MAX_BATCH). */
  _maxCount(recipe, w) {
    if (!CraftingSystem.canCraft(w.inventory, recipe, w.stations, w.supply)) return 0;
    const inv = w.inventory.clone(), supply = w.supply.clone();
    let n = 0;
    while (n < CRAFT_MAX_BATCH && CraftingSystem.canCraft(inv, recipe, w.stations, supply)) { CraftingSystem._apply(inv, recipe, supply); n++; }
    return n;
  }

  /** Re-check every recipe; `resort`: put the tiles in order again (only on opening / a new tab, so a pad's pointer does not lose its place). */
  refresh(resort = false) {
    if (!this.isOpen) return;
    const w = this.world = this._world(), counts = { all: 0, ready: 0 };
    for (const t of this.tiles.values()) {
      t.status = this._status(t.recipe, w);
      t.el.classList.toggle('ready', t.status === 'ready'); t.el.classList.toggle('station', t.status === 'station'); t.el.classList.toggle('missing', t.status === 'missing');
      t.el.classList.toggle('on', t.recipe.id === this.selected);
      counts.all++; counts[t.category] = (counts[t.category] || 0) + 1; if (t.status === 'ready') counts.ready++;
    }
    for (const b of this.list.querySelectorAll('[data-cftab]')) {
      const id = b.dataset.cftab; b.classList.toggle('on', id === this.tab); b.querySelector('i').textContent = counts[id] ? counts[id] : '';
      b.hidden = !counts[id] && id !== 'all' && id !== 'ready';
    }
    if (resort || !this.order.length) {
      const rank = { ready: 0, station: 1, missing: 2 };
      this.order = [...this.tiles.values()].sort((a, b) => rank[a.status] - rank[b.status] || a.recipe.name.localeCompare(b.recipe.name)).map(t => t.recipe.id);
    }
    this._layoutGrid();
  }

  /** Which tiles show (tab + search), in the kept order; the first one is picked if nothing is. */
  _layoutGrid() {
    const q = this.query, shown = [];
    for (const id of this.order) {
      const t = this.tiles.get(id);
      const inTab = this.tab === 'all' || (this.tab === 'ready' ? t.status === 'ready' : t.category === this.tab);
      const hit = !q || t.recipe.name.toLowerCase().includes(q) || t.recipe.ingredients.some(i => ItemDefs[i.item] && ItemDefs[i.item].name.toLowerCase().includes(q));
      if (inTab && hit) shown.push(t);
    }
    const want = shown.map(t => t.recipe.id).join(',');
    if (want !== this.shownKey) {
      this.shownKey = want;
      this.grid.replaceChildren(...shown.map(t => t.el));
      if (!shown.length) this.grid.innerHTML = `<div class="cfNone">${this.tab === 'ready' ? 'Nothing you can make right here yet. Gather more, or stand by a station.' : 'No recipe matches.'}</div>`;
    }
    if (!this.selected || !shown.some(t => t.recipe.id === this.selected)) { this.selected = shown.length ? shown[0].recipe.id : null; this.count = 1; for (const t of this.tiles.values()) t.el.classList.toggle('on', t.recipe.id === this.selected); }
    this._renderDetail();
  }

  /** The right half: the picked recipe in full. */
  _renderDetail() {
    const recipe = this.selected && RecipeDefs[this.selected], w = this.world;
    if (!recipe || !w) { this.detail.innerHTML = '<div class="cfNone">Pick a recipe.</div>'; this.state = null; this.detailKey = ''; return; }
    const out = recipe.outputs[0], max = this._maxCount(recipe, w), status = this._status(recipe, w);
    this.count = clamp(this.count, 1, Math.max(1, max));
    this.state = { max, status };
    const rows = recipe.ingredients.map(ing => {
      const have = CraftingSystem.available(w.inventory, ing.item, w.supply), stored = w.supply.count(ing.item), need = ing.count * this.count;
      const ok = have >= need, pct = Math.min(100, Math.round(have / need * 100));
      return `<div class="cfNeed${ok ? '' : ' short'}"><img alt="" src="${ItemIcons.url(ing.item)}"><div class="cfNeedTxt"><span>${craftEsc(ItemDefs[ing.item] ? ItemDefs[ing.item].name : ing.item)}${stored ? ' <small>(stockpiles: ' + stored + ')</small>' : ''}</span><div class="cfBar"><i style="width:${pct}%"></i></div></div><b>${have}/${need}</b></div>`;
    }).join('');
    const tools = recipe.tools.map(t => { const has = w.inventory.has(t, 1); return `<div class="cfNeed tool${has ? '' : ' short'}"><img alt="" src="${ItemIcons.url(t)}"><div class="cfNeedTxt"><span>${craftEsc(ItemDefs[t] ? ItemDefs[t].name : t)}</span><small>\u{1F6E0}\uFE0F tool</small></div><b>${has ? '✓' : '✗'}</b></div>`; }).join('');
    const need = stationList(recipe), stationOk = CraftingSystem.hasStation(recipe, w.stations);
    const where = need.length ? `<div class="cfWhere${stationOk ? '' : ' short'}">${stationOk ? '\u2705' : '\u{1F6B6} Go to a'} ${need.map(id => StationNames[id] || id).join(' or ')}</div>` : '<div class="cfWhere">\u270B By hand</div>';
    const why = status === 'ready' ? '' : status === 'station' ? '\u{1F6B6} Go to the table!' : !CraftingSystem.hasTools(w.inventory, recipe) ? '\u{1F6E0}\uFE0F Needs a tool' : !CraftingSystem.hasIngredients(w.inventory, recipe, w.supply) ? '\u{1F9FA} Needs more things' : '\u{1F392} Bag is full';
    const key = [recipe.id, this.count, max, status, rows, tools, where].join('|');
    if (key === this.detailKey) return;
    this.detailKey = key;
    this.detail.innerHTML =
      `<div class="cfBody"><div class="cfHead"><div class="cfBig"><img alt="" src="${ItemIcons.url(out.item)}">${out.count > 1 ? `<span class="cfQty">×${out.count}</span>` : ''}</div>` +
      `<div><div class="cfTitle">${craftEsc(recipe.name)}</div><div class="cfBlurb">${craftEsc(craftBlurb(out.item))}</div>${where}</div></div>` +
      `<div class="cfNeeds">${rows}${tools}</div></div>` +
      `<div class="cfFoot"><div class="cfCount"><button data-cf="less" tabindex="-1"${this.count <= 1 ? ' disabled' : ''}>−</button><span>${this.count}</span><button data-cf="more" tabindex="-1"${this.count >= max ? ' disabled' : ''}>+</button><button data-cf="max" tabindex="-1"${max > 1 && this.count < max ? '' : ' disabled'}>Max${max > 1 ? ' ' + max : ''}</button></div>` +
      `<button class="cfCraft craftBtn" data-cf="craft" tabindex="-1"${max > 0 ? '' : ' disabled'}>Craft${this.count > 1 ? ' ×' + this.count : ''}${out.count * this.count > 1 ? ` <small>(makes ${out.count * this.count})</small>` : ''}</button>` +
      (why ? `<div class="cfWhy">${why}</div>` : '') + '</div>';
  }
}
