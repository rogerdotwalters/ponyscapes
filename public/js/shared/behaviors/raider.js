'use strict';
/* BEHAVIOUR - raider: a Vampire Fruit Bat of a bat raid (shared/raidSystem.js). `a.raid` = { phase 'in' | 'out', tgt (set by the raid), home, loot, foe }.
 *   in    it flies straight for its target (the town's Granary or an apple tree) and, once there, steals (system.raidSteal)
 *   out   it flies back the way it came with its loot (the raid takes it away there)
 * On the way it nips a player it flies past; one who HITS it, it turns on until they get away. It bites back at the pony fighting it. Torches and campfires scare it off for a moment. A bat with no raid (a test, an old one) is just nocturnal. */
Behaviors.register({
  id: 'raider',
  think(sys, a, def, humans, dt) {
    const r = a.raid;
    if (!r) { Behaviors.get('nocturnal').think(sys, a, def, humans, dt); return; }
    a.attackT = Math.max(0, (a.attackT || 0) - dt);
    if (this.fleeFire(sys, a, def, dt)) return;
    let foe = null, fd = def.hunt;
    for (const h of humans) { if (h.hp <= 0) continue; const d = Math.hypot(h.x - a.x, h.y - a.y); if (d < fd) { foe = h; fd = d; } }
    if (foe && a.hurt) { Behaviors.get('predator').attack(sys, a, def, foe, fd); return; }               // hit it, and it turns on you (until you get away)
    if (!foe) a.hurt = false;
    if (foe && fd <= def.attack.range && a.attackT <= 0) {                                               // otherwise it only nips you in passing, and flies on
      a.attackT = def.attack.cooldown; sys.damagePlayer(foe.id, def.attack.damage * AnimalLevels.damageFactor(a.level)); sys.emit({ type: 'bite', x: a.x, y: a.y, tx: foe.x, ty: foe.y, kind: 'bat' });
    }
    const pony = r.foe && sys.animals[r.foe];
    if (pony && pony.fighting === a.id && Math.hypot(pony.x - a.x, pony.y - a.y) < 1.2) {         // (a pony's buck reaches 1.5: raidSystem.js)                         // the pony bucking at it: bite back (never below 1 hp)
      sys._steerAlong(a, 0, 0, 0); a.state = 'chase'; a.facing = Math.atan2(pony.y - a.y, pony.x - a.x);
      if (a.attackT <= 0) { a.attackT = def.attack.cooldown; pony.hp = Math.max(1, pony.hp - def.attack.damage); sys.emit({ type: 'bite', x: pony.x, y: pony.y, tx: pony.x, ty: pony.y, kind: 'bat' }); }
      return;
    }
    const goal = r.phase === 'out' ? r.home : r.tgt;
    if (!goal) { a.state = 'idle'; sys._steerAlong(a, Math.cos(sys.getTick() / 9 + a.x), Math.sin(sys.getTick() / 9 + a.y), def.wanderSpeed); return; }   // (circling, waiting for a target)
    const dx = goal.x - a.x, dy = goal.y - a.y, d = Math.hypot(dx, dy);
    a.state = 'chase';
    if (d < (r.phase === 'in' ? 1.1 : 0.7)) { if (r.phase === 'in') { if (sys.raidSteal) sys.raidSteal(a); } else r.gone = true; sys._steerAlong(a, 0, 0, 0); return; }   // (a stockpile is solid: a bat can only come up beside it)
    const laden = Object.keys(r.loot || {}).length > 0;                                 // weighed down by stolen apples: slow enough to catch
    sys._steerAlong(a, dx, dy, r.phase === 'out' ? (laden ? def.wanderSpeed : def.fleeSpeed) : def.chaseSpeed);
  },
  /** Torches and campfires scare it off for a moment (a glowing pony does not: it would never reach the Granary past the defenders). */
  fleeFire(sys, a, def, dt) {
    let src = null, worst = 0;
    for (const L of sys.getLights()) { if (L.kind === 'pony') continue; const depth = L.radius + 1.5 - Math.hypot(a.x - L.x, a.y - L.y); if (depth > worst) { worst = depth; src = L; } }
    if (src) { a.state = 'flee'; a.lightFleeT = 1; a.fx = a.x - src.x; a.fy = a.y - src.y; }
    else if (!(a.lightFleeT > 0)) return false;
    else a.lightFleeT -= dt;
    sys._steerAlong(a, a.fx, a.fy, def.fleeSpeed);
    return true;
  }
});
