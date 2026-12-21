/*
 * SHARED - levels for professions and buildings.
 *
 * A pony gets better at its job by doing it. Every log carried home, every loaf baked, every field rained on and every bat bucked is
 * experience in that profession (a.pro = { job: xp }), and a pony works harder for an owner it loves: the closer your friendship, the
 * more each piece of work counts. A wrapped present or a snack while it works cheers it on too. Each level makes it 10% faster at that
 * job: 1 Novice, 2 Apprentice, 3 Skilled, 4 Expert, 5 Master.
 *
 * Buildings level up with the ponies who work there. A workshop (Sawmill, Bakery, Cider Mill, Workshop) grows with everything made in
 * it, faster with a skilled Artisan: it needs fewer goes per batch, at Expert it sometimes makes an extra one, and its finer recipes
 * open as it grows. A village shop with a keeper (the Bakery, the Smithy, the General Store) grows with what you buy there, the gifts
 * you give its keeper and your friendship with them: a better shop sells more, and the General Store pays more for what you sell.
 * Building experience lives on the world map (map.craftXp = { key: xp }, saved with the stockpiles): 'w<tile key>' for a town
 * workshop, 's:<building id>' for a village shop.
 *
 * Mixed into GameServer; loads after workshopSystem.js, shopSystem.js, appleHarvest.js.
 */
'use strict';

const LEVELS = Object.freeze({
  names: Object.freeze(['Novice', 'Apprentice', 'Skilled', 'Expert', 'Master']),
  pro: Object.freeze([0, 25, 75, 175, 375]),          // profession experience for each level
  hall: Object.freeze([0, 40, 120, 280, 600]),        // building experience for each level
  speed: 0.1,                                         // a pony works 10% faster per profession level above Novice
  bond: 0.05, bondMax: 2,                             // each friendship level with its owner adds 5% to what its work counts (at most double)
  gift: 10, birthday: 25, snack: 3,                   // profession experience for a present, a birthday present, a snack while working
  extra: 0.25,                                        // an Expert workshop's chance of an extra batch
  artisan: 0.25,                                      // each Artisan profession level adds 25% to what the workshop learns
  buy: 1,                                             // shop experience per silver coin spent (times your friendship with the keeper)
  gifts: Object.freeze({ loved: 8, liked: 4, neutral: 2, disliked: 0 }),
  friend: 10,                                         // shop experience when you become closer friends with its keeper
  sell: 0.05                                          // the General Store pays 5% more per level above Novice
});

const Levels = {
  /** The level (1..5) for `xp` on a table (LEVELS.pro or LEVELS.hall). */
  of(xp, table) { let lv = 1; for (let i = 1; i < table.length; i++) if ((+xp || 0) >= table[i]) lv = i + 1; return lv; },
  name: lv => LEVELS.names[Math.max(1, Math.min(LEVELS.names.length, lv)) - 1],
  /** { lv, name, xp, next (xp for the next level, or null at the top) }. */
  progress(xp, table) { const lv = Levels.of(xp, table); return { lv, name: Levels.name(lv), xp: Math.floor(+xp || 0), next: lv < table.length ? table[lv] : null }; },
  /** How much a friendship level multiplies experience. */
  bondMul: level => Math.min(LEVELS.bondMax, 1 + LEVELS.bond * (Math.max(1, level || 1) - 1)),
  /** A pony's level in a job. */
  pro: (a, job) => Levels.of(a && a.pro ? a.pro[job] : 0, LEVELS.pro),
  speed: (a, job) => 1 + LEVELS.speed * (Levels.pro(a, job) - 1),
  /** A building's experience and level on the world map. */
  hallXp: (map, key) => (map && map.craftXp && map.craftXp[key]) || 0,
  hall: (map, key) => Levels.of(Levels.hallXp(map, key), LEVELS.hall),
  /** The key of a village shop site (null for the wagon, the stand, or a building that sells nothing). */
  shopKey: site => site && site.def && site.def.id && Array.isArray(site.def.shop) && typeof site.index === 'number' ? 's:' + site.def.id : null,
  /** The NPC def that keeps a village shop (by `works`), or null. */
  keeper(site) {
    if (!site || !site.def || typeof Npcs === 'undefined') return null;
    return Npcs.all().find(d => d && d.works === site.def.id) || null;
  },
  /** A saved profession record, cleaned: { job: xp } for real jobs. */
  sanitizePro(v) {
    if (!v || typeof v !== 'object' || Array.isArray(v) || typeof WorkJobs === 'undefined') return undefined;
    const out = {};
    for (const [job, xp] of Object.entries(v)) if (WorkJobs[job] && Number.isFinite(xp) && xp > 0) out[job] = Math.min(1e6, Math.round(xp * 10) / 10);
    return Object.keys(out).length ? out : undefined;
  },
  /** Saved building experience, cleaned. */
  sanitizeHall(v) {
    const out = {};
    if (v && typeof v === 'object' && !Array.isArray(v)) for (const [k, xp] of Object.entries(v).slice(0, 400)) if ((/^w-?\d{1,16}$/.test(k) || /^s:[a-z0-9_]{1,40}$/.test(k)) && Number.isFinite(xp) && xp > 0) out[k] = Math.min(1e7, Math.round(xp * 10) / 10);
    return out;
  }
};

Object.assign(GameServer.prototype, {
  /** Profession experience for a working pony: `n` pieces of work, counted up by its owner's friendship. */
  _proGain(a, n, job) {
    job = job || (a && a.work && a.work.job);
    if (!a || !a.owner || !job || !WorkJobs[job] || !(n > 0)) return;
    const bond = a.bond ? a.bond(a.owner) : null, pro = a.pro || (a.pro = {});
    const before = Levels.of(pro[job], LEVELS.pro);
    pro[job] = Math.round(((pro[job] || 0) + n * Levels.bondMul(bond && bond.level)) * 10) / 10;
    if (this._bankWage) this._bankWage(a, n, job);                                              // (and it is paid for the work: townBank.js)
    const after = Levels.of(pro[job], LEVELS.pro);
    if (after > before) {
      const name = Stable.nameOf(a), word = Levels.name(after);
      this._notice(a.owner, `\u2B50 ${name} is now ${/^[AEIOU]/.test(word) ? 'an' : 'a'} ${word} ${WorkJobs[job].name}: ${Math.round(LEVELS.speed * (after - 1) * 100)}% faster at it`);
      this._ponySay(a, `I'm getting good at this! ${word} ${WorkJobs[job].name}!`, true);
      this.pendingEvents.push({ type: 'proLevel', to: a.owner, id: a.id, job, lv: after, x: a.x, y: a.y });
      this.pendingEvents.push({ type: 'animalReact', to: a.owner, id: a.id, x: a.x, y: a.y, mood: 'pet' });
    }
    this._petsMemo = null;
  },
  /** Building experience: a level-up is told to everyone. */
  _hallGain(key, n, name) {
    if (!key || !(n > 0)) return;
    const xp = this.map.craftXp || (this.map.craftXp = {}), before = Levels.of(xp[key], LEVELS.hall);
    xp[key] = Math.round(((xp[key] || 0) + n) * 10) / 10;
    const after = Levels.of(xp[key], LEVELS.hall);
    if (after > before && name) for (const h of this.humanIds()) this._notice(h, `\u{1F3C5} ${name} is now level ${after} (${Levels.name(after)})`);
    this.stockRev++;
  },
  /** A shopper spent `copper` at a village shop: experience by the silver, times their friendship with its keeper. */
  _shopGain(id, site, copper) {
    const key = Levels.shopKey(site);
    if (!key || !(copper > 0)) return;
    const keeper = Levels.keeper(site), npc = keeper && this.npcs.npcs['n_' + keeper.id];
    const bond = npc && npc.bond ? npc.bond(id) : null;
    this._hallGain(key, LEVELS.buy * copper / Coins.value('silver_coin') * Levels.bondMul(bond && bond.level), site.def.name);
  },
  /** Something friendly done for a shop's keeper (friendshipSystem.js act): a gift, or becoming closer friends. */
  _keeperGain(being, act, itemId, ups) {
    const works = being && being.def && being.def.works;
    if (!works) return;
    const site = BuildingSites.list.find(s => s.id === works), key = Levels.shopKey(site);
    if (!key) return;
    let n = 0;
    if (act === 'gift' && itemId) n += LEVELS.gifts[being.opinionOf(itemId)] || 0;
    if (ups > 0) n += LEVELS.friend * ups;
    this._hallGain(key, n, site.def.name);
  }
});
