'use strict';
/* SHARED (server) - WAGES, THE TREASURY AND THE BANK (docs/AUTONOMOUS_TOWNS_ROADMAP.md, M3). All money here is COPPER (coins.js: 100 copper = 1 gold).
 *  - Every town has a TREASURY (`town.treasury`, saved with the town; a new or older town starts with BANK.start). It is filled by:
 *      players' deposits (Town window), a share of what players spend in the town's shops (BANK.shopShare), and what its ponies pay at the market (townMarket.js).
 *  - WAGES: a town pony is paid for its work from its town's treasury: BANK.wage copper for each piece of work it is credited with (the same count
 *    that grows its profession, craftLevels.js _proGain), x(1 + BANK.levelBonus per level above Novice). No money in the treasury: it works on unpaid
 *    (a cosy game), but unpaid ponies make the town less happy (townSystem.js).
 *  - A pony's coins: `a.purse` in its pocket, `a.savings` in the bank (both saved with it).
 *  - THE BANK (a building, StructureDefs.bank, Hamlet tier): with one in town, each evening every pony puts what it has above BANK.pocket into savings;
 *    each morning savings earn BANK.interest (paid from the treasury, if it can). Without a bank ponies keep everything in their pocket.
 *  - Players: deposit coins from their purse into any town's treasury; withdraw from a town that has a Bank (it is your kingdom's money).
 *  - Each town keeps a 7-day ledger: `town.ledger = [{ day, wages, income, interest, unpaid }]`, newest last. */
const BANK = Object.freeze({ start: 500, wage: 1, levelBonus: 0.5, pocket: 30, interest: 0.01, shopShare: 0.5, depositHour: 20, interestHour: 7, days: 7, maxDeposit: 1e9 });

const TownBank = {
  /** A town's bank building (the first one inside it), or null. `banks`: TownBank.banks(map), when it was already looked up for several towns. */
  bankOf(map, t, banks = TownBank.banks(map)) {
    for (const b of banks) if (Math.hypot(b.tx + 1.5 - t.x, b.ty + 1.5 - t.y) <= t.r) return { key: b.key, tx: b.tx, ty: b.ty };
    return null;
  },
  /** Every bank building on the map: [{ key, tx, ty }] (one walk over the buildings, not one per town). */
  banks(map) {
    const out = [], built = map.built || {};
    for (const k in built) if (baseType(built[k].c) === 'bank') out.push({ key: k, tx: keyTileX(k), ty: keyTileY(k) });
    return out;
  },
  /** A saved ledger: at most BANK.days rows of whole numbers. */
  sanitizeLedger(q) {
    if (!Array.isArray(q)) return null;
    const I = v => (Number.isFinite(v) ? Math.max(0, Math.min(1e12, Math.round(v))) : 0);
    const out = q.slice(-BANK.days).filter(r => r && typeof r === 'object' && Number.isFinite(r.day)).map(r => ({ day: Math.round(r.day), wages: I(r.wages), income: I(r.income), interest: I(r.interest), unpaid: I(r.unpaid), sales: I(r.sales), free: I(r.free), seeds: I(r.seeds), livestock: I(r.livestock), animals: I(r.animals) }));
    return out.length ? out : null;
  },
  money: c => (!(c >= 1) ? '0 copper' : typeof Coins !== 'undefined' ? Coins.format(Math.round(c)) : Math.round(c) + 'c')
};

if (typeof GameServer !== 'undefined') Object.assign(GameServer.prototype, {
  /** A town's treasury, made if it has none. */
  _treasury(t) { if (!Number.isFinite(t.treasury)) t.treasury = BANK.start; return t.treasury; },
  /** Today's row of a town's ledger. */
  _ledgerToday(t) {
    const day = Seasons.at(this.tick).day, L = t.ledger || (t.ledger = []);
    let row = L[L.length - 1];
    if (!row || row.day !== day) { row = { day, wages: 0, income: 0, interest: 0, unpaid: 0, sales: 0, free: 0, seeds: 0, livestock: 0, animals: 0 }; L.push(row); while (L.length > BANK.days) L.shift(); }
    return row;
  },
  /** Pay a town pony for `n` pieces of work (craftLevels.js _proGain calls this). */
  _bankWage(a, n, job) {
    if (!a || !a.town || !(n > 0)) return;
    const t = this._ensureTowns()[a.town.id];
    if (!t) return;
    const lv = typeof Levels !== 'undefined' && job ? Levels.pro(a, job) : 1;
    const pay = Math.max(1, Math.round(BANK.wage * n * (1 + BANK.levelBonus * (lv - 1))));
    const row = this._ledgerToday(t);
    if (this._treasury(t) >= pay) { t.treasury -= pay; a.purse = (a.purse || 0) + pay; row.wages += pay; a.unpaidDay = undefined; }
    else { row.unpaid += pay; a.unpaidDay = row.day; }
    if (this._townDirty) this._townDirty(t.id); else this.townsDirty = true;                // (only this town's summary changes: townSystem.js)
  },
  /** Money into a town's treasury from outside (a shop sale, a deposit). */
  _treasuryIn(t, copper) {
    if (!t || !(copper > 0)) return;
    this._treasury(t); t.treasury = Math.min(1e12, t.treasury + Math.round(copper));
    this._ledgerToday(t).income += Math.round(copper);
    this._townsChanged();
  },
  /** The town a shop or a spot belongs to: the one whose ring holds it. */
  _townAtSite(site) {
    if (!site || !Number.isFinite(site.x0)) return null;
    const x = (site.x0 + site.x1 + 1) / 2, y = (site.y0 + site.y1 + 1) / 2;
    return Object.values(this._ensureTowns()).find(t => Math.hypot(t.x - x, t.y - y) <= t.r) || null;
  },
  /** A player bought something at a shop: the town it stands in takes its share (shopSystem.js). */
  _bankShopSale(site, copper) { const t = this._townAtSite(site); if (t) this._treasuryIn(t, copper * BANK.shopShare); },

  /** Once a second: the evening deposit and the morning interest, in towns with a Bank. */
  _bankTick() {
    if (this.tick % secondsToTicks(1)) return;
    const S = Seasons.at(this.tick), hour = DayCycle.hourAt(this.tick), banks = this._bankList();
    for (const t of Object.values(this._ensureTowns())) {
      this._treasury(t);
      const bank = TownBank.bankOf(this.map, t, banks);
      if (!bank) continue;
      if (hour >= BANK.depositHour && t.depositDay !== S.day) { t.depositDay = S.day; this._bankDeposits(t); }
      if (hour >= BANK.interestHour && hour < BANK.depositHour && t.interestDay !== S.day) { t.interestDay = S.day; this._bankInterest(t); }
    }
  },
  /** The map's banks, looked up again only when something is built or taken down (map.builtRev: buildSystem.js): the bank tick and every town's summary ask. */
  _bankList() { const m = this._banksMemo, rev = this.map.builtRev || 0; return m && m.rev === rev && m.built === this.map.built ? m.banks : (this._banksMemo = { rev, built: this.map.built, banks: TownBank.banks(this.map) }).banks; },
  _bankResidents(t) { return this.animals.all().filter(a => a.owner && a.town && a.town.id === t.id); },
  /** Evening: every resident banks what it has above its pocket money. */
  _bankDeposits(t) {
    let n = 0;
    for (const a of this._bankResidents(t)) { const over = (a.purse || 0) - BANK.pocket; if (over > 0) { a.purse -= over; a.savings = (a.savings || 0) + over; n++; } }
    if (n) this.townsDirty = true;
    return n;
  },
  /** Morning: savings earn interest, paid from the treasury while it has the money. */
  _bankInterest(t) {
    let paid = 0;
    for (const a of this._bankResidents(t)) {
      const due = Math.floor((a.savings || 0) * BANK.interest);
      if (due < 1 || this._treasury(t) < due) continue;
      t.treasury -= due; a.savings += due; paid += due;
    }
    if (paid) { this._ledgerToday(t).interest += paid; this.townsDirty = true; }
    return paid;
  },

  /** A player's treasury command: { town, op: 'deposit' | 'withdraw', copper }. */
  _townBank(id, cmd) {
    const t = cmd && this._ensureTowns()[cmd.town], inv = this.inventories[id];
    if (!t || !inv || inv.purse === null) return;
    const copper = Math.floor(+cmd.copper);
    if (!(copper > 0) || copper > BANK.maxDeposit) return;
    if (cmd.op === 'deposit') {
      if (inv.purse < copper) { this._notice(id, 'You do not have that much in your purse'); return; }
      inv.purse = inv.purse - copper; this.inventoryRev[id]++;
      this._treasuryIn(t, copper);
      this._notice(id, `You put ${TownBank.money(copper)} into ${t.name}'s treasury: it pays the ponies' wages`);
    } else if (cmd.op === 'withdraw') {
      if (!TownBank.bankOf(this.map, t)) { this._notice(id, `${t.name} needs a Bank before you can take money out`); return; }
      const take = Math.min(copper, this._treasury(t));
      if (take < 1) { this._notice(id, 'The treasury is empty'); return; }
      if (inv.purse + take > Coins.MAX_TOTAL) { this._notice(id, 'Your coin purse is full'); return; }
      t.treasury -= take; inv.purse = inv.purse + take; this.inventoryRev[id]++;
      this._notice(id, `You took ${TownBank.money(take)} from ${t.name}'s treasury`);
    } else return;
    this._townsChanged();
  },

  /** For the town summary: the treasury, the bank, savings, today's and the week's money. */
  _bankSummary(t, list) {
    const row = this._ledgerToday(t), week = (t.ledger || []).slice(-BANK.days);
    const sum = k => week.reduce((n, r) => n + r[k], 0);
    return { treasury: Math.round(this._treasury(t)), bank: !!TownBank.bankOf(this.map, t, this._bankList()), savings: list.reduce((n, a) => n + (a.savings || 0), 0), pockets: list.reduce((n, a) => n + (a.purse || 0), 0),
      today: { wages: row.wages, income: row.income, interest: row.interest, unpaid: row.unpaid, sales: row.sales || 0, free: row.free || 0 }, week: { wages: sum('wages'), income: sum('income'), interest: sum('interest'), unpaid: sum('unpaid'), sales: week.reduce((n, r) => n + (r.sales || 0), 0) },
      ledger: week.map(r => [r.day, r.wages, r.income]) };
  }
});
