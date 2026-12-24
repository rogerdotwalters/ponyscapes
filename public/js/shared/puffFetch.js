'use strict';
/* SHARED - PUFF FETCHES: now and then, when your pony needs something, Puff the helper dragon (helperFriend.js) flies off to find it and comes back
 * with it a few seconds later: apples when you have ponies and no apples left for them (or are hurt, or hungry), a jug of water when you are thirsty
 * (hunger and thirst only when they are switched on), torches when it is dark and you have none.
 * Not every time (it is a treat, not a vending machine): at most once every few minutes for each player, and only some of the times it could.
 * Events: { type: 'puffFetch', to, item, phase: 'go' } when she sets off, then { ..., phase: 'back', count } when she drops it in your bag. */
const PUFF_FETCH = Object.freeze({ every: 4, gap: 240, chance: 0.35, away: 7 });     // checked every 4 s; at least 240 s apart; 35% of the times she could; 7 s away

Object.assign(GameServer.prototype, {
  /** What your pony needs most right now, as [item, count], or null. */
  _puffNeed(id, p) {
    const inventory = this.inventories[id], S = CONFIG.sim;
    if (!inventory || p.asleep || p.down > 0) return null;
    const has = item => inventory.count(item) > 0;
    if (S.vitals && p.thirst !== undefined && p.thirst < S.thirst.max * 0.35 && !has('jug_water')) return ['jug_water', 1];
    if (S.vitals && p.hunger !== undefined && p.hunger < S.hunger.max * 0.35 && !Object.keys(ItemDefs).some(i => ItemDefs[i].food && ItemDefs[i].food.hunger > 0 && has(i))) return ['apple', 2];
    if (p.maxHp && p.hp < p.maxHp * 0.5 && !has('apple')) return ['apple', 2];
    if (!has('apple') && Object.values(this.animals.animals).some(a => a.owner === id && AnimalDefs[a.type] && AnimalDefs[a.type].pony)) return ['apple', 3];   // apples for your ponies (the Apple button: appleSystem.js)
    if (!gridOf(p) && LightSources.isDark(this.tick) && !has('torch') && p.held !== 'torch') return ['torch', 2];
    return null;
  },
  _puffFetchTick() {
    if (this.tick % Math.round(PUFF_FETCH.every / TICK_DT)) return;
    const st = this._puffFetch || (this._puffFetch = {});
    for (const id in this.inputQueues) {
      const p = this.players[id], me = st[id] || (st[id] = { next: this.tick + Math.round(60 / TICK_DT), busy: false });
      if (!p || me.busy || this.tick < me.next) continue;
      if (this.adventures && this.adventures.cur && this.adventures.cur.owner === id) continue;       // (not during a quest)
      const need = this._puffNeed(id, p);
      if (!need || this.rng() > PUFF_FETCH.chance) continue;
      const [item, count] = need;
      me.busy = true;
      this.pendingEvents.push({ type: 'puffFetch', to: id, item, phase: 'go' });
      this.later.push({ at: this.tick + Math.round(PUFF_FETCH.away / TICK_DT), fn: () => {
        me.busy = false; me.next = this.tick + Math.round(PUFF_FETCH.gap / TICK_DT);
        const inventory = this.inventories[id]; if (!inventory || !this.players[id]) return;
        const left = inventory.add(item, count);
        if (left >= count) { this._notice(id, 'Puff found something for you, but your bag is full'); return; }
        this.inventoryRev[id]++;
        this.pendingEvents.push({ type: 'puffFetch', to: id, item, count: count - left, phase: 'back' });
      } });
    }
  }
});
