'use strict';
/* CLIENT - purely visual feedback driven by server events: wood chips, falling leaves, floating "+2 Log", tree shake. */
const SHAKE_MS = 320, SHAKE_PIXELS = 5;
const CHIP_COLORS = ['#c9a06a', '#8a5a33', '#b58a55'], LEAF_COLORS = ['#468a40', '#5ea24a', '#3f7a3a'], DUST_COLORS = ['#d8cfb8', '#b9ae92', '#e9e2d0'], GOLD_COLORS = ['#ffe08a', '#ffc94a', '#fff2c2'], HEART_COLORS = ['#ff7ab6', '#ffd1e8', '#ff9ec7', '#fff3b0'], FUR_COLORS = ['#e8dcc4', '#b79a72', '#8d6a45'], SPLASH_COLORS = ['#e8f6ff', '#9fd0f2', '#5aa6dc'], WOOL_COLORS = ['#ffffff', '#f2efe6', '#e6e1d3'];

/** What each lasso leaves behind as it flies (`trail`: particles a frame) and where the loop lands (`land`). `g`: gravity on them (negative: they rise), `speed`: how far they scatter,
 *  `size`, `life`: seconds. Colours cycle in order for the rainbow so its trail reads as stripes. */
const LASSO_FX = {
  leash:           { colors: ['#c9a874', '#a8844f'], trail: 0, land: 4, g: 1 },
  lasso_silk:      { colors: ['#ffffff', '#e8b8d8', '#cfc3e6'], trail: 1, land: 8, g: 0.2 },
  lasso_gold:      { colors: ['#fff1b8', '#f2c94c', '#ffffff'], trail: 1, land: 10, g: 0.3, speed: 0.7 },
  lasso_star:      { colors: ['#ffffff', '#36c8ee', '#9a4ae0', '#f2c230'], trail: 2, land: 14, g: -0.2, speed: 0.8 },
  lasso_red:       { colors: ['#d8382f', '#ff9a8c', '#ffffff'], trail: 1, land: 8, g: 0.5 },
  lasso_blue:      { colors: ['#2f6fd8', '#8cc4ff', '#ffffff'], trail: 1, land: 8, g: 0.5 },
  lasso_yellow:    { colors: ['#f2c82c', '#fff3a8', '#ffffff'], trail: 1, land: 8, g: 0.5 },
  lasso_flower:    { colors: ['#f08cc0', '#fff3a8', '#ffffff', '#a8e08c'], trail: 2, land: 12, g: 0.25, speed: 0.6, size: 3.2, life: 1 },       // petals drifting down
  lasso_candy:     { colors: ['#e8386a', '#ffffff', '#7ad8f2', '#ffd6e6'], trail: 2, land: 14, g: 0.6, size: 3 },                              // sprinkles
  lasso_water:     { colors: ['#3aa6e0', '#7ad8f2', '#e8fbff', '#bfe9f7'], trail: 3, land: 18, g: 1.6, speed: 1.1, life: 0.7 },                  // drops and a splash
  lasso_jungle:    { colors: ['#2f8a3a', '#4aa84a', '#7ad06a', '#c4a04a'], trail: 2, land: 12, g: 0.5, size: 3.4 },                            // leaves
  lasso_fire:      { colors: ['#ff4a1c', '#ff8a1c', '#ffd23a', '#fff1a0'], trail: 4, land: 22, g: -0.6, speed: 0.9, size: 2.6, life: 0.8 },     // embers rising
  lasso_cloud:     { colors: ['#ffffff', '#eaf2fb', '#b8d4f0'], trail: 2, land: 12, g: -0.15, speed: 0.4, size: 4.2, life: 1.1 },               // soft puffs
  lasso_crystal:   { colors: ['#ffffff', '#9ad8f2', '#c8a6f2', '#e8f8ff'], trail: 3, land: 16, g: 0.1, speed: 0.6, size: 2.4, life: 1.1 },      // glints that hang in the air
  lasso_ponytail:  { colors: ['#e8a0c8', '#ffd6ea', '#b080e0', '#8a4aa8'], trail: 2, land: 12, g: -0.1, speed: 0.5, size: 3, life: 1 },         // wisps of hair
  lasso_lightning: { colors: ['#ffffff', '#f2e23a', '#7a8aff', '#cfe3ff'], trail: 5, land: 24, g: 0, speed: 2, size: 2, life: 0.3 },            // quick crackling sparks
  lasso_sun:       { colors: ['#fff8c4', '#ffe23a', '#f2a81c', '#ff8a1c'], trail: 3, land: 20, g: -0.3, speed: 0.9, size: 3, life: 0.9 },       // golden rays
  lasso_harmony:   { colors: ['#f08cc0', '#d8a8f2', '#7ad8f2', '#fff3a8'], trail: 3, land: 18, g: -0.2, speed: 0.7, size: 3, life: 1 },
  lasso_rainbow:   { colors: ['#e8384a', '#f28a2a', '#f2e23a', '#4ac84a', '#3a8af2', '#9a4ae0'], trail: 3, land: 28, g: 0, speed: 0.3, size: 3.4, life: 1.2, ordered: true }   // a rainbow trail
};
class Effects {
  /** A big round counting number rising from where something was found or shooed, in its own colour, with its word under it (numbers.js). */
  static drawCount(ctx, f) {
    const life = 2.4, pop = Math.min(1, f.age / 0.18), scale = pop < 1 ? 0.4 + pop * 0.9 : 1.3 - Math.min(0.3, (f.age - 0.18) * 1.5), y = f.y - f.age * 16;
    const n = parseInt(f.text, 10), col = Number.isFinite(n) ? Numbers.color(n) : '#ffb400';
    ctx.save(); ctx.globalAlpha = Math.min(1, (life - f.age) * 1.6);
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.lineJoin = 'round';
    ctx.font = `600 ${Math.round(38 * scale)}px Fredoka, Nunito, sans-serif`; ctx.lineWidth = 7; ctx.strokeStyle = '#ffffff'; ctx.strokeText(f.text, f.x, y);
    ctx.fillStyle = col; ctx.fillText(f.text, f.x, y);
    if (f.sub) { ctx.font = '800 15px Nunito, sans-serif'; ctx.lineWidth = 4; ctx.strokeText(f.sub, f.x, y + 28 * scale); ctx.fillStyle = '#5a3d22'; ctx.fillText(f.sub, f.x, y + 28 * scale); }
    ctx.restore();
  }
  constructor(bus, game) {
    this.game = game; this.arrows = []; this.rings = []; this.ropes = []; this.particles = []; this.floaters = []; this.shakeStart = {}; this.power = new PowerFx(game);
    game.events.on('chop', e => this._onChop(e));
    game.events.on('fell', e => this._onFell(e));
    game.events.on('pressed', e => { const c = e.color || '#7b45c4'; this._burst(e.x, e.y, 12, [c, c, '#ffffff'], 14); });   // a splash of the dye's colour at the press
    game.events.on('caughtBunny', e => { this._burst(e.x, e.y, 12, ['#ffffff', '#ffc4dc', '#f2e6d8'], 10); this._float(e, 'Caught!'); });   // a town event: Bunny Catching Day
    game.events.on('foalBorn', e => { if (e.grid) return; this._burst(e.x, e.y, 18, ['#ff9ad5', '#ffd6f5', '#ffffff', '#b8f0ff'], 22); this._float(e, 'A foal!'); });   // a foal born (in town: townFoals.js; in a stall: stableSystem.js)
    game.events.on('splash', e => this._burst(e.x, e.y, 8, SPLASH_COLORS, 5));
    const MAGIC = ['#ff9ad5', '#c9a0ff', '#8fe6ff', '#ffffff', '#fff27a'];                                         // pony adventures (adventureSystem.js):
    game.events.on('advZap', e => { for (let i = 1; i <= 4; i++) this._burst(e.x + (e.tx - e.x) * i / 4, e.y + (e.ty - e.y) * i / 4, 3, MAGIC, 6); });   // a pony's magic zap,
    game.events.on('advPop', e => { this._burst(e.x, e.y, e.big ? 26 : 12, MAGIC, e.big ? 26 : 14); if (!e.big) this._floatAt(e.x, e.y, String(e.got), 'count', Numbers.word(e.got) + (e.got === e.need ? '!' : '')); });   // a thing picked up or shooed: its number, big, with its word,
    game.events.on('advUse', e => this._burst(e.x, e.y, 18, MAGIC, 20));
    game.events.on('advJoin', e => { this._burst(e.x, e.y, 14, ['#ffd24a', '#ffffff', '#ff9ad5'], 16); this._floatAt(e.x, e.y, '+1', 'count', 'friend!'); });   // a friend joining,
    game.events.on('advChoice', e => this._burst(e.x, e.y, 10, ['#ffd24a', '#ffffff'], 12));
    game.events.on('advDone', e => { if (e.to !== game.myId) return; this._burst(e.x, e.y, 34, MAGIC, 30); this._floatAt(e.x, e.y, '\u2B50', 'count', 'Hooray!'); });   // and home again                                   // a pony's catch on Fishing Day
    game.events.on('shear', e => { this._burst(e.x, e.y, 14, WOOL_COLORS, 16); this._float(Object.assign({ to: e.by }, e), 'Snip!'); });   // a puff of fluff; the tufts land a moment later
    game.events.on('grassCut', e => this._burst(e.x, e.y, 4 + e.level * 4, ['#5f9a3c', '#7fb24f', '#d9c48a', '#3f6a2c'], 6 + e.level * 4));   // clippings fly (grass.js)
    game.events.on('till', e => this._burst(e.x, e.y, 10, ['#7a5233', '#9c7048', '#5a3b22'], 10));              // clods fly from the hoe (farming.js)
    game.events.on('cutieMark', e => { this._burst(e.x, e.y, 30, ['#fff3b0', '#ffd6f5', '#b8f0ff', '#ffffff', '#ffe066'], 30); this._burst(e.x, e.y, 14, ['#ff9ad5', '#9ad8ff'], 44); });   // a cutie mark appears (ponyFlavour.js)
    game.events.on('rainCloud', e => { this._burst(e.x, e.y, 6, ['#e8eef6', '#c9d6e6', '#ffffff'], 48); this._burst(e.x, e.y, 10, SPLASH_COLORS, 6); });                       // a Weather pony's little rain cloud
    game.events.on('watered', e => this._burst(e.x, e.y, 8, SPLASH_COLORS, 5));
    game.events.on('planted', e => this._burst(e.x, e.y, 6, ['#5fae4e', '#8fd06e', '#7a5a33'], 8));
    game.events.on('harvested', e => this._burst(e.x, e.y, 14, [e.color || '#e59a2e', '#5fae4e', '#fff2b0'], 16));
    game.events.on('cut', e => { this.shakeStart[e.key] = performance.now(); this._burst(e.x, e.y, 16, LEAF_COLORS, 14); });        // a bush cut down with the hedge cutter (hedges.js)
    game.events.on('trim', e => { this.shakeStart[e.key] = performance.now(); this._burst(e.x, e.y, 12, LEAF_COLORS, 22); });        // a hedge trimmed into a new shape
    game.events.on('dugHedge', e => { this._burst(e.x, e.y, 10, DUST_COLORS, 10); this._burst(e.x, e.y, 6, LEAF_COLORS, 12); });
    game.events.on('strike', e => { this._burst(e.x, e.y, 26, ['#ffffff', '#cfe3ff', '#ffe9a0', '#7fa8ff'], 22); this._burst(e.x, e.y, 10, DUST_COLORS, 6); });   // lightning hits (weather.js)
    game.events.on('burn', e => { this._burst(e.x, e.y, 3, ['#ff9a2a', '#ffd24a', '#ff5a1a'], 8); this._burst(e.x, e.y, 1, ['#6b6b72', '#8a8a92'], 22); });   // the little fire it leaves
    game.events.on('gain', e => this._onGain(e));
    game.events.on('born', e => this._onBorn(e));                                                    // a baby in a pen; a mutation sparkles (animalBarns.js, morphs.js)
    game.events.on('standSale', e => this._onStandSale(e));                                         // the Farm Stand sold something: coins pop up from its counter (farmStand.js)
    game.events.on('pick', e => { if (e.prop === 'bush') this.shakeStart[e.key] = performance.now(); this._burst(e.x, e.y, 9, e.prop === 'stone' ? DUST_COLORS : LEAF_COLORS, 12); });   // (a picked bush shakes like a chopped tree)
    game.events.on('eat', e => this._float(e, e.hunger > 0 ? `Yum! +${e.hunger} hunger` : 'Yum!'));
    game.events.on('drink', e => this._float(e, `+${e.thirst} thirst`));
    game.events.on('fill', e => this._float(e, 'Jug filled'));
    game.events.on('arrow', e => this.arrows.push({ x0: isoX(e.x0, e.y0), y0: isoY(e.x0, e.y0) - 24, x1: isoX(e.x1, e.y1), y1: isoY(e.x1, e.y1) - 14, age: 0 }));
    game.events.on('fish', e => { this._burst(e.x, e.y, 10, SPLASH_COLORS, 6); this._float(e, 'Caught a fish!'); });
    game.events.on('hurt', e => this._float(e, `-${e.amount} hp`));
    game.events.on('died', e => this._float(e, 'Knocked out! Back at the village'));
    game.events.on('downed', e => this._float(e, 'Down! Eat a snack to get up sooner'));
    game.events.on('snack', e => this._float(e, `Yum! -${e.seconds}s  +${e.hp} hp`));
    game.events.on('revived', e => this._float(e, e.by ? 'Picked up!' : 'Back on your feet'));
    game.events.on('lifted', e => this._float(e, 'Picked them up!'));
    const SLIME = ['#5fbf6a', '#8fe08a', '#3a8f4a', '#c4f5b8'];
    game.events.on('slimePuff', e => this._burst(e.x, e.y, 10, SLIME, 8));                                    // a slime wells up out of the floor
    game.events.on('slimeLand', e => this._burst(e.x, e.y, 8, SLIME, 4));                                      // a small slime splashes down
    game.events.on('slimeLeap', e => this._burst(e.x, e.y, 14, SLIME, 6));                                    // the Slime King pushes off
    game.events.on('slimeWindup', e => this.rings.push({ x: e.x, y: e.y, r: e.r, age: 0, life: e.seconds }));       // a red ring on the floor where he will land (slimeking.js)
    game.events.on('slimeSlam', e => { this._burst(e.x, e.y, 36, SLIME, 14); this._burst(e.x, e.y, 16, DUST_COLORS, 6); this.rings.push({ x: e.x, y: e.y, r: e.r, age: 0, life: 0.5, wave: true }); });   // the landing: slime and dust fly, a shock ring spreads
    game.events.on('apple', e => { this._burst(e.x, e.y, 8, HEART_COLORS, 22); this._float(e, e.healed ? `Pony +${e.healed} hp` : 'Yum!'); });      // an apple for your pony (appleSystem.js)
    game.events.on('healed', e => this._float(e, `+${e.amount} hp`));
    game.events.on('loot', e => this._float(e, 'Chest opened!'));
    game.events.on('tradeDone', e => this._float(e, 'Trade complete'));
    game.events.on('bite', e => this._burst(e.x, e.y, 8, ['#4a3a5a', '#2b2233', '#a24a4a'], 12));
    game.events.on('friend', ev => {                                                                           // hearts pop up when you make friends (a colour burst when you level up)
      const info = Friendship.info(ev.level), up = ev.up, loss = ev.gain < 0;
      this._float(ev, up ? `${info.name}!` : loss ? `\u2665 ${ev.gain}` : `\u2665 +${ev.gain}`);
      this._burst(ev.x, ev.y, up ? 24 : loss ? 4 : 8, loss ? ['#9aa7b5'] : up ? [info.color, '#ffffff', info.color] : [info.color, '#ffd6e8'], up ? 30 : 24);
    });
    game.events.on('fly', ev => this._burst(ev.x, ev.y, 12, ['#ffffff', '#bfe8ff', '#fff2b0'], 14));            // feathers and sparkles at take-off
    game.events.on('landed', ev => this._burst(ev.x, ev.y, 9, ['#d8cba8', '#efe6cc', '#b9ad8a'], 6));          // a puff of dust on landing
    game.events.on('breath', e => { for (let i = 0; i < 4; i++) this._burst(e.x + (e.tx - e.x) * (0.25 + i * 0.22), e.y + (e.ty - e.y) * (0.25 + i * 0.22), 5, ['#ff9a2a', '#ffd24a', '#ff5a1a'], 10); });
    game.events.on('hit', e => this._burst(e.x, e.y, 7, FUR_COLORS, 14));
    game.events.on('kill', e => this._burst(e.x, e.y, 16, FUR_COLORS, 14));
    game.events.on('shiftReveal', e => { this._burst(e.x, e.y, 26, ['#6a3a9a', '#3b2a5a', '#9dff6a', '#c9a6ff'], 30); this._float(e, 'Shapeshifter!'); });   // unmasked: a puff of violet smoke (shapeshifterSystem.js)
    game.events.on('tamed', e => { this._burst(e.x, e.y, 14, HEART_COLORS, 26); this._float(e, `Tamed ${this._petName(e)}!`); });
    game.events.on('legend', e => {                                                                                 // a legendary pony arrives (the host's Dev settings): fountains of sparkles in its colours
      const V = PonyVariantTable.get(e.id), c = (V && V.card) || {}, cols = [c.color || '#ffd54f', c.color2 || '#ffffff', '#ffffff', '#fff3b0'];
      this._burst(e.x, e.y, 36, cols, 34); this._burst(e.x, e.y, 18, GOLD_COLORS, 54); this._float(e, `\u2605 ${V ? V.name : 'Legend'} \u2605`);
    });
    game.events.on('untied', e => this._float(e, 'Untied'));
    game.events.on('carried', e => { this._burst(e.x, e.y, 6, HEART_COLORS, 12); this._float(e, 'Picked up'); });
    game.events.on('released', e => { this._burst(e.x, e.y, 8, HEART_COLORS, 12); this._float(e, 'Released'); });
    game.events.on('lasso', e => this.ropes.push({ x0: isoX(e.x0, e.y0), y0: isoY(e.x0, e.y0) - 22, x1: isoX(e.x1, e.y1), y1: isoY(e.x1, e.y1) - 16, hit: e.hit, look: lassoLook(e.item), fx: LASSO_FX[e.item] || null, age: 0 }));
    game.events.on('roundup', e => this._onRoundup(e));
    game.events.on('caught', e => this._burst(e.x, e.y, 12, HEART_COLORS, 24));        // (the server's notice already says what to do next)
    game.events.on('fed', e => { this._burst(e.x, e.y, 10, HEART_COLORS, 26); this._float(e, `Fed ${e.have}/${e.need}`); });
    game.events.on('letGo', e => { this._burst(e.x, e.y, 8, DUST_COLORS, 12); this._float(e, 'It ran off'); });
        game.events.on('xp', e => this._float(e, `+${e.amount} ${SkillDefs[e.skill].name} XP`, 'xp'));
    game.events.on('levelup', e => { this._float(e, `${e.name} level ${e.level}!`, 'levelup'); this._burst(this.game.local.x, this.game.local.y, 14, GOLD_COLORS, 40); });
    game.events.on('treasure', e => { this._burst(e.x, e.y, 30, GOLD_COLORS, 22); this._float(e, 'Treasure!', 'levelup'); });
    game.events.on('opened', e => this._float(e, 'The bottle holds a map'));
    game.events.on('mapAdded', e => this._float(e, e.kind === 'dungeon' ? `A cave in ${e.ringName} is marked on your map` : 'Map added to your journal'));
    game.events.on('mounted', e => this._float(e, 'Giddy up!'));
    game.events.on('ponyLevel', e => this._burst(e.x, e.y, 22, GOLD_COLORS, 34));                      // (the notice says the new level and speed)
    game.events.on('groomed', e => { this._burst(e.x, e.y, 10, ['#fff6d8', '#ffd1e8', '#e8dcc4'], 20); this._float(e, `${e.name} looks lovely`); });
    game.events.on('dropped', e => { const def = ItemDB.get(e.item); this._float(e, `Dropped ${e.count} ${def ? def.name : e.item}`); });
    game.events.on('destroyed', e => { const def = ItemDB.get(e.item); this._float(e, `Destroyed ${e.count} ${def ? def.name : e.item}`); });
    game.events.on('enteredBuilding', e => this._float(e, e.name));
    game.events.on('mainPony', e => { this._burst(e.x, e.y, 18, GOLD_COLORS, 26); this._float(e, `\u2605 ${e.name}: your main pony`); });
    game.events.on('tracked', e => { this._burst(e.x, e.y, 16, ['#9fe3ff', '#e6fbff', '#ffe08a'], 18); this._float(e, 'You can follow the trail now'); });
    game.events.on('gave', e => { this._burst(e.x, e.y, 14, HEART_COLORS, 24); this._float(e, 'Thank you!'); });                                     // the building's name as you step in
    game.events.on('built', e => this._onBuilt(e));
    game.events.on('demolished', e => this._onBuilt(e, true));
    game.events.on('notice', e => { if (typeof Quiet === 'undefined' || Quiet.notice(game, e)) this._float(e, e.text); });   // (far-off bookkeeping, and other news during a quest, stay quiet: quiet.js)
    game.events.on('ability', e => this._onAbility(e));
    game.events.on('deposit', e => { this._burst(e.x, e.y, 10, DUST_COLORS, 16); this._float(e, 'Delivered ' + Object.entries(e.moved).map(([item, n]) => `${n} ${ItemDefs[item] ? ItemDefs[item].name : item}`).join(', ') + (e.full ? ' (now full)' : '')); });
    game.events.on('upgraded', e => { this._burst(e.tx + 0.5, e.ty + 0.5, 22, GOLD_COLORS, 30); if (e.by === this.game.myId) this._float({ to: e.by }, `${e.name} is now level ${e.level}!`, 'levelup'); });
  }

  /** The Round-Up (roundupSystem.js): a sheep tied up, calmed, a rope cut or snapped, a sheep stolen. */
  _onRoundup(e) {
    if (e.x === undefined) return;
    if (e.ev === 'tied') { this._burst(e.x, e.y, 16, GOLD_COLORS, 24); this._float(e, 'Tied up!', 'levelup'); }
    else if (e.ev === 'calm') { this._burst(e.x, e.y, 8, HEART_COLORS, 20); this._float(e, 'Calm'); }
    else if (e.ev === 'snap') { this._burst(e.x, e.y, 8, DUST_COLORS, 14); this._float(e, 'Snap!'); }
    else if (e.ev === 'cut') { this._burst(e.x, e.y, 10, DUST_COLORS, 16); this._float(e, 'Cut!'); }
    else if (e.ev === 'stolen') { this._burst(e.x, e.y, 10, ['#ffe08a', '#ffffff', '#ffb04a'], 18); this._float(e, 'Stolen!'); }
    else if (e.ev === 'untied') { this._burst(e.x, e.y, 8, DUST_COLORS, 14); this._float(e, 'Untied!'); }
  }

  /** A pony power: its own picture for every effect it is made of (powerFx.js), and its name above the rider. */
  _onAbility(e) {
    const ability = abilityDef(e.ability);
    if (!ability) return;
    this.power.add(e);
    if (e.by === this.game.myId) this._float({ to: e.by }, ability.glyph + ' ' + ability.name);
  }

  treeShakeX(treeIndex, now, sway = 4) {
    const age = now - (this.shakeStart[treeIndex] || -Infinity);
    return (age < SHAKE_MS ? Math.sin(age * 0.06) * SHAKE_PIXELS * (1 - age / SHAKE_MS) : 0) + this.sway(treeIndex, now, sway);   // (a chopped tree shakes; in a wind they all lean and flutter)
  }
  /** Something walked into a bush: it shakes (once its last shake has mostly died down) and a leaf or two drops. */
  rustle(key, x, y) {
    const now = performance.now();
    if (now - (this.shakeStart[key] || -Infinity) < SHAKE_MS * 0.8) return;
    this.shakeStart[key] = now; this._burst(x, y, 3, LEAF_COLORS, 16);
  }
  /** How far something rooted in the ground leans in the wind right now (whole pixels; 0 in a calm). */
  sway(key, now, amount) { return this.weather ? this.weather.sway(key, now, amount) : 0; }

  _petName(e) {
    const a = this.game.latestAnimals()[e.id], def = AnimalDefs[e.animal];
    return a && a.look ? PonyLook.describe(a.look).name : (def ? def.name : 'it');
  }

  _onChop(e) { this.shakeStart[e.key] = performance.now(); this._burst(e.x, e.y, 7, CHIP_COLORS, 34); }
  /** A felled tree topples away from the woodcutter; when it lands: leaves, dust and chips where the crown hits, and it breaks into logs. */
  _onFell(e) {
    this.falls = this.falls || {};
    this.falls[e.key] = { start: performance.now(), side: e.side || 1, x: e.x, y: e.y, landed: false };
    this._burst(e.x, e.y, 8, CHIP_COLORS, 14);
  }
  /** Where a falling tree is: { angle, alpha }, or null once it has broken into logs. */
  fall(key, now) {
    const f = this.falls && this.falls[key]; if (!f) return null;
    const t = (now - f.start) / (TreeDef.fallSeconds * 1000);
    if (t >= 1 && !f.landed) {                                               // the crash
      f.landed = true; const d = 1.4, wx = f.x + f.side / Math.SQRT2 * d, wy = f.y - f.side / Math.SQRT2 * d;
      this._burst(wx, wy, 22, LEAF_COLORS, 40); this._burst(wx, wy, 12, DUST_COLORS, 10); this._burst(wx, wy, 10, CHIP_COLORS, 16);
    }
    if (t >= 1.35) { delete this.falls[key]; return null; }
    return { angle: f.side * (Math.PI / 2 - 0.12) * Math.min(1, t) * Math.min(1, t), alpha: t < 1 ? 1 : 1 - (t - 1) / 0.35 };   // (gravity: slow at first, then fast)
  }
  _onBuilt(e, demolished) { this._burst(e.tx + 0.5, e.ty + 0.5, demolished ? 12 : 9, demolished ? CHIP_COLORS : DUST_COLORS, 22); }
  _onGain(e) { const def = ItemDB.get(e.item); this._float(e, `+${e.count} ${def ? def.name : e.item}`); }

  /** The Farm Stand sold something: a few pixel coins hop up off its counter, spinning, and its price floats up. A gold coin for each whole gold coin
   *  of the price (up to five), else silver ones. */
  _onStandSale(e) {
    const price = e.price || 0, gold = Math.floor(price / 100), n = Math.max(1, Math.min(5, gold || Math.round(price / 20))), x = isoX(e.x, e.y), y = isoY(e.x, e.y) - 34;
    this.coins = this.coins || [];
    for (let i = 0; i < n; i++) {
      const side = n > 1 ? i / (n - 1) - 0.5 : 0;
      this.coins.push({ x: x + side * 14, y, vx: side * 70 + (Math.random() - 0.5) * 24, vy: -200 - Math.random() * 50, age: -i * 0.07, life: 1.1, spin: 10 + Math.random() * 6, a: Math.random() * 6.28, gold: i < gold });
    }
    if (price > 0) this._floatAt(e.x, e.y - 0.3, 'Sold! +' + Coins.format(price), 'coin');
  }

  /** A baby is born in a pen: a puff of hearts. A mutation gets more: a burst in its colour and gold, pixel stars twinkling around it for a few
   *  seconds, and 'Rare!' floating up. */
  _onBorn(e) {
    this._burst(e.x, e.y, 10, ['#ff9ad5', '#ffd6f5', '#ffffff'], 12);
    if (!e.mutated) return;
    const q = typeof Morphs !== 'undefined' ? Morphs.get(e.animal, e.morph) : null, col = (q && q.color) || '#ffd84a';
    this._burst(e.x, e.y, 26, [col, col, '#ffe066', '#ffffff'], 28);
    this._burst(e.x, e.y, 12, ['#fff3b0', '#ffffff'], 44);
    const x = isoX(e.x, e.y), y = isoY(e.x, e.y) - 14;
    this.twinkles = this.twinkles || [];
    for (let i = 0; i < 18; i++) {
      const a = Math.random() * 6.28, r = 10 + Math.random() * 26;
      this.twinkles.push({ x: x + Math.cos(a) * r, y: y + Math.sin(a) * r * 0.7 - 6, age: -Math.random() * 1.6, life: 0.7 + Math.random() * 0.4, size: Math.random() < 0.4 ? 4 : 3, col: i % 3 ? '#fff6c0' : col });
    }
    this._floatAt(e.x, e.y - 0.4, '\u2728 Rare! \u2728', 'count', q ? q.name : 'mutation');
  }

  /** A four-pointed pixel star at (x, y) in whole art pixels: arms `size` long, grown then shrunk over its life by k (0..1..0). */
  _pixelStar(ctx, x, y, size, k, col) {
    const P = typeof PixelDecor !== 'undefined' ? PixelDecor.ART : 1.5, n = Math.round(size * k), ox = Math.round(x / P) * P, oy = Math.round(y / P) * P;
    ctx.fillStyle = col; ctx.fillRect(ox - n * P, oy, (2 * n + 1) * P, P); ctx.fillRect(ox, oy - n * P, P, (2 * n + 1) * P);
    ctx.fillStyle = '#ffffff'; ctx.fillRect(ox, oy, P, P);
  }

  /** A spinning pixel coin, centred at (x, y), drawn in whole art pixels: it narrows to its edge and widens again as it turns. */
  _pixelCoin(ctx, x, y, angle, gold, alpha) {
    const P = typeof PixelDecor !== 'undefined' ? PixelDecor.ART : 1.5, R = 4, c = Math.cos(angle), w = Math.abs(c);
    const pal = gold ? { edge: '#8a5a10', body: '#f2c230', light: '#fff0a0', dark: '#c98a18' } : { edge: '#5e6672', body: '#c9d1dc', light: '#ffffff', dark: '#98a2b0' };
    const ox = Math.round(x / P) * P, oy = Math.round(y / P) * P;
    ctx.globalAlpha = alpha;
    for (let dy = -R; dy <= R; dy++) {
      const half = Math.max(0.5, Math.sqrt(R * R - dy * dy) * w), hw = Math.round(half);
      ctx.fillStyle = pal.edge; ctx.fillRect(ox - (hw + (w < 0.3 ? 0 : 1)) * P, oy + dy * P, (2 * hw + (w < 0.3 ? 1 : 2)) * P, P);
      if (Math.abs(dy) === R || w < 0.3) continue;
      ctx.fillStyle = pal.body; ctx.fillRect(ox - hw * P, oy + dy * P, 2 * hw * P, P);
      if (hw >= 2) { ctx.fillStyle = c > 0 ? pal.light : pal.dark; ctx.fillRect(ox - (hw - 1) * P, oy + dy * P, P, P); ctx.fillStyle = c > 0 ? pal.dark : pal.light; ctx.fillRect(ox + (hw - 2) * P, oy + dy * P, P, P); }   // lit on the side turned to the light
    }
    if (w > 0.6) { ctx.fillStyle = pal.dark; ctx.fillRect(ox - P, oy - P, 2 * P, 2 * P); ctx.fillStyle = pal.light; ctx.fillRect(ox - P, oy - P, P, P); }   // the stamp in its middle
    ctx.globalAlpha = 1;
  }

  /** Floating text above the local player, only for events addressed to us. */
  /** A floating word at a spot in the world (not over your own head): `count` is a big round number for counting (adventures). */
  _floatAt(x, y, text, style = '', sub = '') { this.floaters.push({ x: isoX(x, y), y: isoY(x, y) - 30, age: 0, text, style, sub }); }
  _float(e, text, style = '') {
    if (e.to !== this.game.myId) return;
    const me = this.game.local;
    const stacked = this.floaters.filter(f => f.age < 0.6).length;          // stack messages that arrive together
    this.floaters.push({ x: isoX(me.x, me.y), y: isoY(me.x, me.y) - 62 - stacked * 18, age: 0, text, style });
  }

  /** A lasso's trail and landing sparkle at a screen point (see LASSO_FX). `n` counts up the rainbow's colours. */
  _lassoSparks(x, y, count, f, n = 0) {
    const speed = f.speed || 1;
    for (let i = 0; i < count; i++) {
      const a = Math.random() * Math.PI * 2, s = (0.3 + Math.random()) * 60 * speed;
      this.particles.push({
        x: x + (Math.random() - 0.5) * 6, y: y + (Math.random() - 0.5) * 6, vx: Math.cos(a) * s, vy: Math.sin(a) * s - 30 * speed, g: f.g === undefined ? 1 : f.g, age: 0,
        life: (f.life || 0.6) * (0.7 + Math.random() * 0.6), size: (f.size || 2.5) * (0.7 + Math.random() * 0.6), color: f.ordered ? f.colors[(n + i) % f.colors.length] : f.colors[(Math.random() * f.colors.length) | 0]
      });
    }
  }

  _burst(worldX, worldY, count, colors, height) {
    const x = isoX(worldX, worldY), y = isoY(worldX, worldY) - height;
    for (let i = 0; i < count; i++) {
      this.particles.push({
        x, y, vx: (Math.random() - 0.5) * 120, vy: -40 - Math.random() * 90, age: 0, life: 0.5 + Math.random() * 0.4,
        size: 2 + Math.random() * 2.5, color: colors[(Math.random() * colors.length) | 0]
      });
    }
  }

  /** Move the particles on by dt seconds (draw() and the Pixi backend both do this, then draw them their own way). */
  advanceParticles(dt) {
    this.particles = this.particles.filter(p => (p.age += dt) < p.life);
    const push = this.weather ? this.weather.windX() * 260 : 0;                                       // the wind carries chips, leaves and splashes sideways
    for (const p of this.particles) { p.vy += 320 * (p.g === undefined ? 1 : p.g) * dt; p.vx += push * dt; p.x += p.vx * dt; p.y += p.vy * dt; }
  }

  draw(g, frameMs) {
    const ctx = g.ctx, dt = frameMs / 1000;
    this.advanceParticles(dt);
    for (const p of this.particles) { ctx.globalAlpha = 1 - p.age / p.life; ctx.fillStyle = p.color; ctx.fillRect(p.x, p.y, p.size, p.size); }
    ctx.globalAlpha = 1;
    this.drawStrokes(g, dt);
  }

  /** Arrows, lassos and floating text (everything but the particles). `floaters` false: not the floating text (the Pixi backend draws each on its own: drawFloater). */
  drawStrokes(g, dt, floaters = true) {
    const ctx = g.ctx;
    if (this.coins && this.coins.length) {                                                            // the Farm Stand's coins (_onStandSale)
      this.coins = this.coins.filter(c => (c.age += dt) < c.life);
      for (const c of this.coins) {
        if (c.age < 0) continue;
        c.vy += 420 * dt; c.x += c.vx * dt; c.y += c.vy * dt; c.a += c.spin * dt;
        this._pixelCoin(ctx, c.x, c.y, c.a, c.gold, Math.min(1, (c.life - c.age) / 0.35));
      }
    }
    if (typeof CareGamesUI !== 'undefined') CareGamesUI.draw(ctx);                                  // ponies you just looked after sparkle (careGamesUI.js)
    if (typeof HelperFriend !== 'undefined') HelperFriend.draw(ctx, dt, this);                     // Puff the baby dragon and the way to her idea (helperFriend.js)
    if (this.twinkles && this.twinkles.length) {                                                      // a mutation's twinkling stars (_onBorn)
      this.twinkles = this.twinkles.filter(t => (t.age += dt) < t.life);
      for (const t of this.twinkles) if (t.age >= 0) this._pixelStar(ctx, t.x, t.y, t.size, Math.sin(Math.PI * t.age / t.life), t.col);
    }
    this.arrows = this.arrows.filter(a => (a.age += dt) < 0.28);          // an arrow in flight: a short bright streak
    for (const a of this.arrows) {
      const t = Math.min(1, a.age / 0.18), hx = a.x0 + (a.x1 - a.x0) * t, hy = a.y0 + (a.y1 - a.y0) * t, tx = a.x0 + (a.x1 - a.x0) * Math.max(0, t - 0.25), ty = a.y0 + (a.y1 - a.y0) * Math.max(0, t - 0.25);
      ctx.strokeStyle = 'rgba(255,245,210,.95)'; ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(tx, ty); ctx.lineTo(hx, hy); ctx.stroke();
    }
    this.ropes = this.ropes.filter(r => (r.age += dt) < 0.7);                                       // a thrown lasso: a rope flying out with a loop that closes on a catch
    for (const r of this.ropes) {                                                                          // drawn in chunky 2px "pixels" like the lasso icon: a thick braided loop, its ring (honda), and the end trailing behind
      const P = 2, t = Math.min(1, r.age / 0.28), look = r.look, flying = r.age < 0.28, settle = flying ? 1 : Math.max(0, 1 - (r.age - 0.28) * 4);
      const dxr = r.x1 - r.x0, dyr = r.y1 - r.y0, len = Math.hypot(dxr, dyr) || 1, nx = -dyr / len, ny = dxr / len;
      const wave = (u, ph) => Math.sin(u * 9 - r.age * 38 + ph) * 5 * settle * u;                        // the rope waves through the air, settling once it lands
      const at = u => { const k = u * t, w = wave(u, 0); return [r.x0 + dxr * k + nx * w, r.y0 + dyr * k + ny * w - Math.sin(k * Math.PI) * 14]; };
      const stamp = (x, y, size, c) => { ctx.fillStyle = c; ctx.fillRect(Math.round(x / P) * P - size / 2, Math.round(y / P) * P - size / 2, size, size); };
      const strand = (pts, w) => {                                                                       // a braided rope: dark outline, body, light twists
        for (const [size, col] of [[w + 2, look.dark], [w, look.rope]]) for (const [x, y] of pts) stamp(x, y, size, col);
        pts.forEach(([x, y], i) => { if (i % 4 < 2 && !(look.worn && i % 7 === 3)) stamp(x, y, w - 2, look.bands ? look.bands[(i >> 2) % look.bands.length] : look.braid); });
      };
      const dense = (n, f) => Array.from({ length: n + 1 }, (_, i) => f(i / n));
      if (look && r.fx) {                                                                                    // the lasso's own sparkle: a trail while it flies, a burst where the loop lands
        const f = r.fx, [hx0, hy0] = at(1);
        if (flying) this._lassoSparks(hx0, hy0, f.trail, f, (r.n = (r.n || 0) + f.trail));
        else if (!r.landed) { r.landed = true; this._lassoSparks(hx0, hy0, r.hit ? f.land : Math.ceil(f.land / 3), f); }
      }
      const [x, y] = at(1), rad = r.hit && !flying ? Math.max(5, 13 - (r.age - 0.28) * 30) : 13, spin = flying ? Math.sin(r.age * 22) * 0.35 : 0;
      const ringAt = -2.2 + spin, hx = x + Math.cos(ringAt) * rad, hy = y + Math.sin(ringAt) * rad * 0.62;
      const tail = (col, side) => dense(10, u => { const w = Math.sin(u * 6 - r.age * 30 + side) * 2.5 * settle; return [hx - u * 13 - side * 2 * u, hy + u * 9 + w]; });
      if (look.tails) { for (const [i, c] of look.tails.entries()) { const pts = tail(c, i); for (const [px, py] of pts) stamp(px, py, 5, look.dark); for (const [px, py] of pts) stamp(px, py, 3, c); } }
      strand(dense(30, u => at(u)), 3);                                                                  // the rope itself, flying out from the thrower
      strand(dense(46, u => { const a = ringAt + 0.25 + u * (Math.PI * 2 - 0.25); return [x + Math.cos(a) * rad, y + Math.sin(a) * rad * 0.62]; }), 4);   // the loop (flattened to the ground plane)
      if (!look.tails) for (const [px, py] of tail(look.rope, 0)) { stamp(px, py, 4, look.dark); stamp(px, py, 2, look.rope); }                // plain rope end for the simple lassos
      for (const [ox, oy] of [[-2, 0], [2, 0], [0, -2], [0, 2], [-2, -2], [2, 2], [-2, 2], [2, -2]]) stamp(hx + ox, hy + oy, 2, look.dark);       // the ring: dark rim round a bright centre
      stamp(hx, hy, 2, look.honda); stamp(hx - 1, hy - 1, 2, '#ffffff');
    }
    this.rings = this.rings.filter(r => (r.age += dt) < r.life);                                           // the Slime King's landing marks: a ring that fills as the jump nears, and the shock ring after
    for (const r of this.rings) {
      const cx = isoX(r.x, r.y), cy = isoY(r.x, r.y), t = r.age / r.life, k = TILE_HALF_W * Math.SQRT2;
      ctx.beginPath();
      if (r.wave) { ctx.ellipse(cx, cy, r.r * k * (0.3 + 0.7 * t), r.r * k * (0.3 + 0.7 * t) / 2, 0, 0, Math.PI * 2); ctx.strokeStyle = `rgba(190,255,170,${(0.8 * (1 - t)).toFixed(2)})`; ctx.lineWidth = 4 * (1 - t) + 1; ctx.stroke(); }
      else {
        ctx.ellipse(cx, cy, r.r * k, r.r * k / 2, 0, 0, Math.PI * 2); ctx.strokeStyle = 'rgba(255,70,50,.85)'; ctx.lineWidth = 3; ctx.stroke();
        ctx.beginPath(); ctx.ellipse(cx, cy, r.r * k * t, r.r * k * t / 2, 0, 0, Math.PI * 2); ctx.fillStyle = `rgba(255,70,50,${(0.12 + 0.28 * t).toFixed(2)})`; ctx.fill();
      }
    }
    this.power.draw(ctx, dt);                                                                               // the pony powers (powerFx.js), under the floating text
    if (!floaters) return;
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    for (const f of this.advanceFloaters(dt)) this.drawFloater(ctx, f);
    ctx.globalAlpha = 1;
  }

  /** Age the floating text by dt seconds, drop what has faded: the list left. */
  advanceFloaters(dt) { return (this.floaters = this.floaters.filter(f => (f.age += dt) < (f.style === 'levelup' || f.style === 'count' ? 2.4 : 1.4))); }

  /** Where a floating text is now: [x, y] (it rises as it ages). */
  floaterAt(f) { return [f.x, f.y - f.age * (f.style === 'count' ? 16 : f.style === 'levelup' ? 18 : 26)]; }          // (a count: as in drawCount)

  /** One floating text. */
  drawFloater(ctx, f) {
    if (f.style === 'count') { Effects.drawCount(ctx, f); return; }
    const life = f.style === 'levelup' ? 2.4 : 1.4, [x, y] = this.floaterAt(f);
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.font = f.style === 'levelup' ? 'bold 20px Nunito, "Trebuchet MS", sans-serif' : f.style === 'xp' ? '600 11px Nunito, "Trebuchet MS", sans-serif' : 'bold 14px Nunito, "Trebuchet MS", sans-serif';
    ctx.globalAlpha = Math.min(1, (life - f.age) * 2);
    ctx.lineWidth = 3; ctx.strokeStyle = 'rgba(10,18,28,.8)'; ctx.strokeText(f.text, x, y);
    ctx.fillStyle = f.style === 'levelup' ? '#ffd24a' : f.style === 'xp' ? '#bfe3ff' : '#ffe9a8'; ctx.fillText(f.text, x, y);
    ctx.globalAlpha = 1;
  }
}
