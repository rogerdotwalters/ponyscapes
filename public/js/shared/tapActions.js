'use strict';
/* SERVER-SIDE - what a click or tap on a person or an animal does (the client works out WHAT was clicked and sends the id; the server checks it
 * is really within reach and decides). Added to GameServer.
 *   talkTo     a villager: they say hello (the client opens the dialogue window first when they have a shop or something to offer)
 *   animalAct  an animal: feed it (what you hold), give it what it asks for, feed a caught pony its apple, else pet it */
const TAP_TALK_SLACK = 0.6;
const FEED_REACH = 3.5;                           // tiles: how far a pony can be from you when you feed it (a tap, or food dragged from the bag onto it)                       // a little more than the talking reach: the villager may be walking
Object.assign(GameServer.prototype, {
  _talkTo(id, npcId, act = 'talk') {
    const p = this.players[id], npc = typeof npcId === 'string' ? this.npcs.visible()[npcId] : null;
    if (!p || !npc || !sameGrid(npc, p)) return;
    if (Math.hypot(npc.x - p.x, npc.y - p.y) > CONFIG.sim.friendship.reach + TAP_TALK_SLACK) { this._notice(id, `Get closer to talk to ${npc.name}`); return; }
    if (act === 'gift') { if (p.held) this.friendship.act(id, npc, 'gift', p.held); return; }
    const result = this.friendship.act(id, npc, 'talk');
    this.quests.onTalk(id, npc);                                                       // (a quest may be waiting for someone to speak to them)
    if (!result || result.cooling) this.npcs.speak(npc, npc.lineFor(id, p.name || 'friend'));        // (hearts come once in a while; a hello is always answered)
  },

  _animalAct(id, animalId, act) {
    const p = this.players[id], a = typeof animalId === 'string' ? this.animals.animals[animalId] : null;
    if (!p || !a || a.game || !sameGrid(a, p) || p.boat) return;                          // (a minigame's sheep are for the lasso only)
    const def = AnimalDefs[a.type], reach = CONFIG.sim.friendship.petReach + def.radius + 0.3, held = p.held, inventory = this.inventories[id];
    if (Math.hypot(a.x - p.x, a.y - p.y) > reach) { this._notice(id, `Get closer to the ${def.name.toLowerCase()}`); return; }
    if (a.captor === id) { if (ItemDB.isApple(held)) this._feedPony(id, a); else this._notice(id, 'Hold an apple to feed it'); return; }
    if (act === 'feed' && a.owner === id && def.pony && held && (ItemDB.isApple(held) || (ItemDefs[held] && ItemDefs[held].food))) { this._feedPonyItem(id, a.id, -1); return; }   // your own pony: the food in your hand (an apple heals it too)
    if (held && Wants.accepts(a, held) && InteractionHandlers.give) { InteractionHandlers.give(this, id, p, { animal: a }); return; }
    if (!canBefriendAnimal(a.type) || a.rider) return;
    const food = held && inventory.has(held, 1) && ItemDefs[held] && ItemDefs[held].food;
    let mood = 'pet';
    if (act === 'feed' && food) { const r = this._treat(id, p, { animal: a }); mood = r ? 'feed' : 'refuse'; }                 // (a disliked treat says so itself)
    else this.friendship.act(id, a, 'pet');
    this.pendingEvents.push({ type: 'animalReact', to: id, id: a.id, x: a.x, y: a.y, mood });       // the animal answers (client: a call that suits it)
  },

  /** Food for a pony: a tap with food in hand (slot -1: what you hold), or a stack dragged from the bag onto it (its bag slot). Your own pony: an apple
   *  heals it and fills it up (appleSystem.js); any other food fills its belly and makes it fonder of you. A wild pony on your lasso: its apple gentles it. */
  _feedPonyItem(id, animalId, slot) {
    const p = this.players[id], inventory = this.inventories[id], a = typeof animalId === 'string' ? this.animals.animals[animalId] : null;
    if (!p || !a || !inventory || !sameGrid(a, p) || p.boat || p.down > 0 || p.asleep) return;
    const item = Number.isInteger(slot) && slot >= 0 && slot < inventory.size ? inventory.itemIdAt(slot) : p.held;
    if (!item || !ItemDefs[item] || !inventory.has(item, 1)) return;
    const def = AnimalDefs[a.type], name = a.look ? Stable.nameOf(a) : def.name, apple = ItemDB.isApple(item), food = !!ItemDefs[item].food;
    if (Math.hypot(a.x - p.x, a.y - p.y) > FEED_REACH + def.radius) { this._notice(id, `Get closer to feed ${name}`); return; }
    if (!apple && !food) { this._notice(id, `${name} cannot eat a ${ItemDefs[item].name.toLowerCase()}`); return; }
    const was = p.held; p.held = item;                                                  // (the feeding code works on what is in hand)
    try {
      if (a.captor === id) { if (apple) this._feedPony(id, a); else this._notice(id, 'It only calms down for apples'); return; }
      if (a.owner !== id || !def.pony) { if (canBefriendAnimal(a.type)) { const r = this._treat(id, p, { animal: a }); this.pendingEvents.push({ type: 'animalReact', to: id, id: a.id, x: a.x, y: a.y, mood: r ? 'feed' : 'refuse' }); } return; }
      const care = PonyCare.isOn(this), C = care ? PonyCare.cfg() : null, hungry = care && PonyCare.ensure(a).hunger < C.hunger.max - 10;
      if (apple && (a.hp < a.maxHp || hungry || AppleRules.special(item))) { this._giveApple(id, item, a); this.pendingEvents.push({ type: 'animalReact', to: id, id: a.id, x: a.x, y: a.y, mood: 'feed' }); return; }
      const r = this._treat(id, p, { animal: a });                                    // a treat: friendship and pony XP (it eats it, unless it has had enough)
      if (!r) { this.pendingEvents.push({ type: 'animalReact', to: id, id: a.id, x: a.x, y: a.y, mood: 'refuse' }); return; }
      if (r.cooling) { if (!hungry) return; inventory.remove(item, 1); this.inventoryRev[id]++; }   // (too soon for more friendship, but a hungry pony still eats)
      if (care) a.hunger = Math.min(C.hunger.max, a.hunger + C.appleFood);
      this.pendingEvents.push({ type: 'animalReact', to: id, id: a.id, x: a.x, y: a.y, mood: 'feed' });
    } finally { p.held = was; }
  }
});
