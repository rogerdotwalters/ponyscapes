'use strict';
/* BEHAVIOUR - timid: wander, come to food held out, bolt from anyone it notices (AnimalSenses: its level against your Dexterity and Animal Friendship). Rabbits, deer, sheep, elk.
 * WILD PONIES are curious instead: they never bolt from you, they stop and look (a friend trots up); only a fright (a missed lasso, a hit) sends one off. */
Behaviors.register({
  id: 'timid',
  think(sys, a, def, humans, dt) {
    let threat = null, threatDist = Infinity, lured = null, luredDist = Infinity, luredBy = null, curious = null, curiousDist = Infinity;
    const trusting = (a.trustT = Math.max(0, (a.trustT || 0) - dt)) > 0;                   // it saw food a moment ago: only a charging player spooks it
    for (const h of humans) {
      const d = Math.hypot(h.x - a.x, h.y - a.y);
      const lure = lureFor(def, h.held, h.lv, h.buffs);
      if (lure && d < lure.radius) {                                                          // food held out: come closer
        if (d < luredDist) { lured = h; luredDist = d; luredBy = lure; }
        continue;
      }
      if (def.pony && !a.owner) { if (d < (curious ? curiousDist : 7)) { curious = h; curiousDist = d; } continue; }   // a wild pony never bolts from you: it stops to look (and a friend trots up)
      if (a.isFriendOf(h.id)) continue;                                                       // a friend (one whole heart or more) does not make it bolt
      if (trusting) continue;
      const notice = AnimalSenses.range(a, def, h);                                         // its senses (by level) against your Dexterity and Animal Friendship
      if (d < notice && d < threatDist) { threat = h; threatDist = d; }
    }
    if (threat) { a.state = 'flee'; a.fleeT = def.fleeSeconds; a.fx = a.x - threat.x; a.fy = a.y - threat.y; a.fleeFrom = threat.id; a.trustT = 0; }
    else if (lured && a.state !== 'flee') {
      a.state = 'lured'; a.trustT = luredBy.trust;
      sys._steerTo(a, lured, luredDist > LURE_STOP ? def.wanderSpeed * luredBy.approach : 0);
      return;
    }
    else if (trusting && a.state === 'lured') { sys._steerAlong(a, 0, 0, 0); return; }     // stand still and wait for you
    else if (curious && a.state !== 'flee') {                                                  // a wild pony looks at you; a friend comes up to say hello
      a.state = 'idle'; a.facing = Math.atan2(curious.y - a.y, curious.x - a.x);
      sys._steerTo(a, curious, a.isFriendOf(curious.id) && curiousDist > 1.6 ? def.wanderSpeed * 1.2 : 0);
      return;
    }
    else if (a.state === 'flee' && (a.fleeT -= dt) <= 0) { a.state = 'idle'; a.timer = 1 + sys.rng() * 2; a.hurt = false; }
    else if (a.state === 'lured') { a.state = 'idle'; a.timer = 1.5; }

    const flee = def.pony ? PonySpeed.flee(a.type, a.level) : AnimalSenses.flee(def, a.level);            // a wild pony runs at its kind's speed for its level: outrun it to catch it
    if (a.state === 'flee') {                                                                  // run from whoever spooked it, down the flee map round them (crowdAI.js)
      const from = humans.find(h => h.id === a.fleeFrom), speed = flee * (a.hurt ? HURT_SPEED_FACTOR : 1);
      if (from) sys._steerFrom(a, from, speed); else sys._steerAlong(a, a.fx, a.fy, speed);
      return;
    }
    sys._wander(a, def, dt);
  }
});
