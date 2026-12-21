'use strict';
/* BEHAVIOUR - shifter: a Shapeshifter of a weekly attack (shared/shapeshifterSystem.js). `a.raid` = { phase 'in' | 'out', tgt (set by the attack), home, loot, foe }.
 *   disguised (a.look is a pony's look): it ambles in like a stranger pony to its target (one of the town's stockpiles), steals (system.raidSteal) and walks off.
 *              It does not fight. A player within SHIFT.unmask tiles, a guard pony within SHIFT.guardSees, or a blow unmasks it (system.shiftReveal).
 *   unmasked   it fights: whoever hit it, else the nearest player within `hunt`, and the pony fighting it. With no one to fight it goes on stealing, and runs home with its loot. */
Behaviors.register({
  id: 'shifter',
  think(sys, a, def, humans, dt) {
    const r = a.raid;
    if (!r) { Behaviors.get('timid').think(sys, a, def, humans, dt); return; }
    a.attackT = Math.max(0, (a.attackT || 0) - dt);
    if (a.look && (a.hurt || (sys.shiftSeen && sys.shiftSeen(a, humans)))) { if (sys.shiftReveal) sys.shiftReveal(a); }
    if (!a.look) {                                                                       // unmasked: it fights
      const pony = r.foe && sys.animals[r.foe];
      if (pony && pony.fighting === a.id && Math.hypot(pony.x - a.x, pony.y - a.y) < 1.4) {
        sys._steerAlong(a, 0, 0, 0); a.state = 'chase'; a.facing = Math.atan2(pony.y - a.y, pony.x - a.x);
        if (a.attackT <= 0) { a.attackT = def.attack.cooldown; pony.hp = Math.max(1, pony.hp - def.attack.damage); sys.emit({ type: 'bite', x: pony.x, y: pony.y, tx: pony.x, ty: pony.y, kind: 'shifter' }); }
        return;
      }
      let foe = null, fd = def.hunt;
      for (const h of humans) { if (h.hp <= 0) continue; const d = Math.hypot(h.x - a.x, h.y - a.y); if (d < fd) { foe = h; fd = d; } }
      if (foe && (a.hurt || r.phase === 'in')) { Behaviors.get('predator').attack(sys, a, def, foe, fd); return; }
      if (!foe) a.hurt = false;
    }
    const goal = r.phase === 'out' ? r.home : r.tgt;
    if (!goal) { a.state = 'idle'; sys._steerAlong(a, 0, 0, 0); return; }
    const d = Math.hypot(goal.x - a.x, goal.y - a.y);
    if (d < 1.3) { if (r.phase === 'in') { if (sys.raidSteal) sys.raidSteal(a); } else r.gone = true; sys._steerAlong(a, 0, 0, 0); return; }
    a.state = a.look ? 'idle' : 'chase';
    sys._steerTo(a, goal, a.look ? def.wanderSpeed : r.phase === 'out' ? def.fleeSpeed : def.chaseSpeed);
  }
});
