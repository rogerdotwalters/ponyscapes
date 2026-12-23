'use strict';
/* SHARED - CROWD AI for animals: weighted movement instead of pathfinding, flocking when the screen gets busy, a navigation FIELD kept around each
 * player, and one FIFO queue for every expensive job so they never stack up in one tick.
 *
 *   WEIGHTED MOVEMENT   An animal does not plan a route to walk. Each tick it has a wish (a direction and a speed: AnimalSystem._steerAlong) and
 *                       weighs a ring of CROWD.DIRS directions against it: interest (how close to the wish), danger (a tree, a wall, water a short way
 *                       along it), momentum (the way it was already going) and, once it has hugged a wall, the side it chose (so it does not dither).
 *                       When the wished-for way is clear nothing is weighed at all: one probe and it goes.
 *   PLAYER FIELDS       A Dijkstra map of the ground around each player (CROWD.FIELD_RADIUS tiles), shared by every animal near them: run DOWN it to
 *                       reach the player round obstacles (a pony following you, a wolf hunting you, a deer coming for your apple), run DOWN its
 *                       FLEE version to get away without bolting into a dead end. One field per player instead of one path per animal; it is rebuilt
 *                       only when the player has moved CROWD.FIELD_REBUILD_MOVE tiles or it is CROWD.FIELD_MAX_AGE seconds old, and only while some
 *                       animal is using it.
 *   FLOCKING            When more than CROWD.FLOCK_THRESHOLD animals are active on a grid, each group (a herd: same home; your followers: same owner;
 *                       else neighbours on the same CROWD.FLOCK_CELL cell) gets ONE leader. The leader reads the field / its path; the rest steer by
 *                       boids rules (their own wish, the leader's heading, the group's centre) and never ask for a path.
 *   PATHS (A*)          Only for what the field cannot answer (the target is outside it, or the animal is stuck behind something on a long walk), only
 *                       for a leader (or anyone, when it is quiet), at most once per CROWD.PATH_COOLDOWN seconds per animal, and only through the queue.
 *   THE QUEUE           AIJobQueue: first in, first out, CROWD.JOBS_PER_TICK jobs a tick, one job per key (asking again while queued does nothing).
 * Nothing here changes a game rule: it only decides which way an animal faces when it moves. */
const CROWD = Object.freeze({
  DIRS: 16,                     // directions weighed by weighted movement
  PROBE_DIST: 0.9,              // how far ahead (tiles) a direction is checked for danger
  PROBE_EVERY: 0.2,             // seconds a danger ring is reused (followers in a flock: twice that)
  SIDE_MEMORY: 1.2,             // seconds an animal keeps hugging the same side of an obstacle
  FIELD_RADIUS: 18,             // a player field covers (2R+1)^2 tiles round them
  FIELD_REBUILD_MOVE: 1.5,      // ...rebuilt when they have moved this far
  FIELD_MAX_AGE: 3,             // ...or it is this old (a door opened, a fence went up)
  FIELD_IDLE_DROP: 5,           // dropped when no animal asked for it for this long
  FLEE_K: 1.3,                  // how strongly a flee map prefers "farther" over "shorter" (more than 1: it does not run into a corner)
  JOBS_PER_TICK: 2,             // jobs drained from the queue every tick
  PATH_COOLDOWN: 3,             // seconds between path requests for one animal (plus a little jitter)
  PATH_MAX_AGE: 6,              // a path is followed for at most this long
  FLOCK_THRESHOLD: 12,          // more active animals than this on one grid: flocking
  FLOCK_CELL: 8,                // loose animals group by this cell size
  MAX_LEADERS: 10               // at most this many leaders per grid use fields and paths (the busiest groups first); everyone else flocks
});
const SQRT2 = Math.SQRT2;
const FIELD_STEPS = [[1, 0, 1], [-1, 0, 1], [0, 1, 1], [0, -1, 1], [1, 1, SQRT2], [1, -1, SQRT2], [-1, 1, SQRT2], [-1, -1, SQRT2]];
const CROWD_RING = Array.from({ length: CROWD.DIRS }, (_, k) => { const t = k / CROWD.DIRS * Math.PI * 2; return [Math.cos(t), Math.sin(t)]; });

/** First in, first out. `push(key, run)` queues a job unless one with that key is already waiting; `drain()` runs the oldest few. */
class AIJobQueue {
  constructor(perTick = CROWD.JOBS_PER_TICK) { this.perTick = perTick; this.items = []; this.head = 0; this.keys = new Set(); this.ran = 0; this.skipped = 0; }
  get length() { return this.items.length - this.head; }
  has(key) { return this.keys.has(key); }
  push(key, run) {
    if (this.keys.has(key)) { this.skipped++; return false; }
    this.keys.add(key); this.items.push({ key, run });
    return true;
  }
  drain(n = this.perTick) {
    let done = 0;
    while (done < n && this.head < this.items.length) {
      const job = this.items[this.head]; this.items[this.head++] = null;
      this.keys.delete(job.key);
      job.run(); done++; this.ran++;
    }
    if (this.head > 32 && this.head * 2 > this.items.length) { this.items = this.items.slice(this.head); this.head = 0; }
    return done;
  }
}

/** A min-heap of (priority, cell index) with lazy deletion: plain arrays, reused between builds. */
class CellHeap {
  constructor() { this.p = []; this.v = []; }
  get size() { return this.p.length; }
  clear() { this.p.length = 0; this.v.length = 0; }
  push(pri, val) {
    const p = this.p, v = this.v; let c = p.length; p.push(pri); v.push(val);
    while (c > 0) { const up = (c - 1) >> 1; if (p[up] <= pri) break; p[c] = p[up]; v[c] = v[up]; c = up; }
    p[c] = pri; v[c] = val;
  }
  pop() {
    const p = this.p, v = this.v, top = v[0], lp = p.pop(), lv = v.pop(), n = p.length;
    if (n) {
      let i = 0;
      for (;;) {
        const l = 2 * i + 1, r = l + 1; let m = i, mp = lp;
        if (l < n && p[l] < mp) { m = l; mp = p[l]; }
        if (r < n && p[r] < mp) m = r;
        if (m === i) break;
        p[i] = p[m]; v[i] = v[m]; i = m;
      }
      p[i] = lp; v[i] = lv;
    }
    return top;
  }
}
const FIELD_HEAP = new CellHeap();

/** A Dijkstra map of the ground round one point: dist[] is the walking distance (tiles) to it, 8-way, no corner cutting, walls on tile edges respected. */
class NavField {
  constructor(map, x, y, radius = CROWD.FIELD_RADIUS) {
    const R = radius, N = 2 * R + 1, size = N * N;
    this.map = map; this.grid = map.grid || ''; this.R = R; this.N = N; this.x = x; this.y = y;
    this.ox = Math.floor(x) - R; this.oy = Math.floor(y) - R;
    const open = new Uint8Array(size), built = new Uint8Array(size), anyBuilt = map.built || {};
    for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
      const tx = this.ox + i, ty = this.oy + j;
      open[j * N + i] = navBlocked(map, tx, ty) ? 0 : 1;
      if (anyBuilt[tileKey(tx, ty)]) built[j * N + i] = 1;                                   // (only a tile with something built on it can have a wall on an edge)
    }
    const src = R * N + R; open[src] = 1;                                                    // (where the player stands always counts as ground)
    /* which of the 8 steps each cell may take: bit k = FIELD_STEPS[k] (computed once, reused by the flee map) */
    const adj = new Uint8Array(size), orth = (i, j, dx, dy) => {
      const ni = i + dx, nj = j + dy;
      if (ni < 0 || nj < 0 || ni >= N || nj >= N || !open[nj * N + ni]) return false;
      return !(built[j * N + i] || built[nj * N + ni]) || !edgeBlocked(map, this.ox + i, this.oy + j, dx, dy);
    };
    for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
      const c = j * N + i; if (!open[c]) continue;
      let bits = 0;
      for (let k = 0; k < 4; k++) if (orth(i, j, FIELD_STEPS[k][0], FIELD_STEPS[k][1])) bits |= 1 << k;
      for (let k = 4; k < 8; k++) {
        const dx = FIELD_STEPS[k][0], dy = FIELD_STEPS[k][1];
        if ((bits & (1 << (dx > 0 ? 0 : 1))) && (bits & (1 << (dy > 0 ? 2 : 3))) && orth(i + dx, j, 0, dy) && orth(i, j + dy, dx, 0)) bits |= 1 << k;
      }
      adj[c] = bits;
    }
    this.open = open; this.adj = adj; this.offsets = FIELD_STEPS.map(([dx, dy]) => dy * N + dx);
    this.dist = new Float32Array(size).fill(Infinity);
    this.dist[src] = 0;
    this._relax(this.dist, [src]);
    this.fleeMap = null;
  }

  _relax(arr, seeds) {
    const heap = FIELD_HEAP, adj = this.adj, off = this.offsets; heap.clear();
    for (const s of seeds) heap.push(arr[s], s);                                         // (arr[] values are already Float32-rounded)
    while (heap.size) {
      const pri = heap.p[0], c = heap.pop();
      if (pri > arr[c]) continue;                                                          // (a stale entry)
      const bits = adj[c];
      for (let k = 0; k < 8; k++) {
        if (!(bits & (1 << k))) continue;
        const n = c + off[k], nd = Math.fround(pri + FIELD_STEPS[k][2]);              // (rounded as the Float32Array stores it, or it would look stale)
        if (nd < arr[n]) { arr[n] = nd; heap.push(nd, n); }
      }
    }
  }

  /** The flee map (made the first time an animal runs from this player): -FLEE_K x distance, relaxed again, so "downhill" leads away AND out of corners. */
  flee() {
    if (this.fleeMap) return this.fleeMap;
    const d = this.dist, f = new Float32Array(d.length).fill(Infinity), seeds = [];
    for (let c = 0; c < d.length; c++) if (d[c] < Infinity) { f[c] = -CROWD.FLEE_K * d[c]; seeds.push(c); }
    this._relax(f, seeds);
    return (this.fleeMap = f);
  }

  /** The cell of a world point, or -1 outside the field. */
  cell(x, y) {
    const i = Math.floor(x) - this.ox, j = Math.floor(y) - this.oy;
    return i < 0 || j < 0 || i >= this.N || j >= this.N ? -1 : j * this.N + i;
  }
  covers(x, y) { const c = this.cell(x, y); return c >= 0 && this.dist[c] < Infinity; }

  /** Which way to go from (x, y) to get lower on `arr`: a unit vector, or null (off the field, unreachable, or already at the bottom). */
  _descend(arr, x, y) {
    const c = this.cell(x, y);
    if (c < 0 || !(arr[c] < Infinity)) return null;
    let best = arr[c], bn = -1;
    const bits = this.adj[c];
    for (let k = 0; k < 8; k++) if (bits & (1 << k)) { const n = c + this.offsets[k]; if (arr[n] < best) { best = arr[n]; bn = n; } }
    if (bn < 0) return null;
    const tx = this.ox + bn % this.N + 0.5 - x, ty = this.oy + Math.floor(bn / this.N) + 0.5 - y, d = Math.hypot(tx, ty) || 1;
    return { x: tx / d, y: ty / d };
  }
  /** Toward the player round obstacles: null when the straight line is (about) the shortest way, so the animal just goes straight. */
  toward(x, y) {
    const c = this.cell(x, y);
    if (c < 0 || !(this.dist[c] < Infinity)) return null;
    const straight = Math.hypot(Math.floor(x) - Math.floor(this.x), Math.floor(y) - Math.floor(this.y));
    if (this.dist[c] <= straight * 1.1 + 0.6) return null;
    return this._descend(this.dist, x, y);
  }
  /** Away from the player, along the flee map. */
  away(x, y) { return this.covers(x, y) ? this._descend(this.flee(), x, y) : null; }
}

/** The crowd: player fields, the job queue, flock groups and leaders, weighted movement. One per AnimalSystem. */
class CrowdAI {
  constructor(sys) {
    this.sys = sys; this.queue = new AIJobQueue();
    this.fields = new Map();                      // player id -> { field, wanted (seconds since asked), age }
    this.groups = new Map();                      // group key -> { members, leader, cx, cy, vx, vy }
    this.leaderOf = new Map();                    // group key -> the id that led it last tick (a leader stays leader while it is in the group)
    this.crowded = {};                            // grid -> more than FLOCK_THRESHOLD active animals there this tick
    this.time = 0;
    this.stats = { fields: 0, fieldBuilds: 0, paths: 0, leaders: 0, flocking: 0, queue: 0 };
  }

  /* ---------------------------------------------------------------- every tick */

  /** Before anyone thinks: age the fields, group the active animals and choose the leaders. */
  plan(active, humans, dt) {
    this.time += dt;
    for (const [id, f] of this.fields) {
      f.wanted += dt; f.age += dt;
      if (f.wanted > CROWD.FIELD_IDLE_DROP || !humans.some(h => h.id === id)) this.fields.delete(id);
    }
    const perGrid = {};
    for (const a of active) perGrid[gridOf(a)] = (perGrid[gridOf(a)] || 0) + 1;
    this.crowded = {};
    for (const g in perGrid) this.crowded[g] = perGrid[g] > CROWD.FLOCK_THRESHOLD;
    this.groups.clear();
    let flocking = 0;
    for (const a of active) {
      a._leader = true; a._group = null;
      if (!this.crowded[gridOf(a)] || a.captor || a.stall || a.leashed) continue;              // (on a rope or in a pen: the rope and the pen steer it)
      if (a.work || a.town || a.party || a.trade) continue;                                     // (a pony with somewhere to be goes its own way: never pulled along by a flock)
      const key = this._groupKey(a);
      let g = this.groups.get(key);
      if (!g) this.groups.set(key, g = { key, members: [], leader: null, cx: 0, cy: 0, vx: 0, vy: 0 });
      g.members.push(a); a._group = g;
    }
    const byGrid = {};
    for (const g of this.groups.values()) {
      const n = g.members.length, last = this.leaderOf.get(g.key);
      for (const a of g.members) { g.cx += a.x / n; g.cy += a.y / n; }
      g.leader = (last && g.members.find(a => a.id === last)) || g.members.reduce((b, a) => (a.id < b.id ? a : b));
      (byGrid[gridOf(g.leader)] = byGrid[gridOf(g.leader)] || []).push(g);
    }
    this.leaderOf.clear();
    let leaders = 0;
    for (const grid in byGrid) {                                                                // the biggest groups get the leaders; past MAX_LEADERS a group has none (they all just flock)
      const list = byGrid[grid].sort((p, q) => q.members.length - p.members.length);
      list.forEach((g, i) => {
        if (i >= CROWD.MAX_LEADERS) g.leader = null;
        else { this.leaderOf.set(g.key, g.leader.id); leaders++; g.vx = g.leader.vx || 0; g.vy = g.leader.vy || 0; }
        for (const a of g.members) if (a !== g.leader) { a._leader = false; flocking++; }
      });
    }
    this.stats.leaders = leaders; this.stats.flocking = flocking; this.stats.fields = this.fields.size;
  }
  _groupKey(a) {
    if (a.owner && ponyFollows(a)) return 'o:' + a.owner;                                         // your followers move as one string
    if (a.nodeId) return 'n:' + a.nodeId;                                                         // a herd: the animals of one home
    return 'c:' + gridOf(a) + ':' + Math.floor(a.x / CROWD.FLOCK_CELL) + ',' + Math.floor(a.y / CROWD.FLOCK_CELL);
  }
  /** After everyone moved: run the oldest queued jobs (field builds, paths). */
  finish() { this.queue.drain(); this.stats.queue = this.queue.length; }

  /* ---------------------------------------------------------------- player fields */

  /** The field round this player (null until the first one is built: the animal goes straight meanwhile). Asking keeps it alive and fresh. */
  fieldFor(h) {
    if (!h || h.id === undefined) return null;                                                   // (a bare point, like a raider's target: no shared field, it asks for a path)
    let f = this.fields.get(h.id);
    if (!f) this.fields.set(h.id, f = { field: null, wanted: 0, age: Infinity });
    f.wanted = 0;
    const field = f.field, map = this.sys.mapOf(h);
    const stale = !field || field.map !== map || f.age > CROWD.FIELD_MAX_AGE || Math.hypot(h.x - field.x, h.y - field.y) > CROWD.FIELD_REBUILD_MOVE;
    if (stale) this.queue.push('field:' + h.id, () => {
      const live = this.fields.get(h.id); if (!live) return;
      live.field = new NavField(this.sys.mapOf(h), h.x, h.y); live.age = 0; this.stats.fieldBuilds++;
    });
    return field && field.map === map ? field : null;
  }

  /* ---------------------------------------------------------------- paths (the few) */

  /** Ask for an A* path to (gx, gy): through the queue, at most once per cooldown. The answer lands on a.nav. */
  requestPath(a, gx, gy) {
    if (this.time < (a._pathAt || 0)) return false;
    a._pathAt = this.time + CROWD.PATH_COOLDOWN + this.sys.rng() * 1.5;
    return this.queue.push('path:' + a.id, () => {
      if (!this.sys.animals[a.id]) return;
      const pts = findPath(this.sys.mapOf(a), a.x, a.y, gx, gy);
      this.stats.paths++;
      let len = 0; if (pts) for (let i = 1; i < pts.length; i++) len += Math.hypot(pts[i].x - pts[i - 1].x, pts[i].y - pts[i - 1].y);
      a.nav = pts && pts.length ? Object.assign(makeNav(pts), { gx, gy, until: this.time + Math.max(CROWD.PATH_MAX_AGE, len / 1.2) }) : null;   // (a long way is followed long enough to walk it)
    });
  }
  /** Follow a.nav if it is still about the goal: a unit vector, or null (none, done, stale). */
  _followPath(a, gx, gy) {
    const nav = a.nav;
    if (!nav) return null;
    if (this.time > nav.until || (gx !== undefined && Math.hypot(nav.gx - gx, nav.gy - gy) > 3)) { a.nav = null; return null; }
    const step = steerAlongPath(nav, a.x, a.y, TICK_DT);
    if (step.done) { a.nav = null; return null; }
    const d = Math.hypot(step.moveX, step.moveY) || 1;
    return { x: step.moveX / d, y: step.moveY / d };
  }

  /* ---------------------------------------------------------------- one animal's wish, weighed */

  /** Turn this tick's wish (a._wx, a._wy at a._spd: AnimalSystem._steerAlong) into the direction it really takes: the field or a path for a goal,
   *  the flock for a follower, then weighted movement round whatever is in the way. */
  refine(a, def, dt) {
    const speed = a._spd || 0;
    if (!(speed > 0)) { a._side = 0; return; }
    let ux = a._wx, uy = a._wy;
    const goal = a.goal, g = a._group, follower = g && !a._leader && g.members.length > 1;
    if (goal && !follower) {                                                                    // a leader (or anyone, when it is quiet) reads the map round the player
      const f = this.fieldFor(goal.who);
      const dir = f ? (goal.flee ? f.away(a.x, a.y) : f.toward(a.x, a.y)) : null;
      if (dir) { ux = dir.x; uy = dir.y; a.nav = null; }
      else if (!goal.flee && (!f || !f.covers(a.x, a.y)) && Math.hypot(goal.who.x - a.x, goal.who.y - a.y) > 4) {   // out of the field's reach: the few ask for a path
        const p = this._followPath(a, goal.who.x, goal.who.y) || (this.requestPath(a, goal.who.x, goal.who.y), null);
        if (p) { ux = p.x; uy = p.y; }
      }
    } else if (!goal && a.nav && !follower) {                                                   // a long walk (home, back to its herd) on a path it asked for
      const p = this._followPath(a); if (p) { ux = p.x; uy = p.y; }
    }
    if (follower) [ux, uy] = this._flock(a, g, ux, uy);
    if (!def.flies) [ux, uy] = this._weigh(a, def, ux, uy, dt, follower);                       // (a flier goes over trees, walls and water: nothing to steer round)
    a._wx = ux; a._wy = uy;
  }

  /** Boids: its own wish, the leader's heading (alignment), the group's middle (cohesion). Separation is AnimalSystem._separate's soft push. */
  _flock(a, g, ux, uy) {
    let x = ux, y = uy;
    const lead = g.leader;
    if (lead) {
      const lv = Math.hypot(g.vx, g.vy);
      if (lv > 0.2) { x += g.vx / lv * 0.8; y += g.vy / lv * 0.8; }                            // the way the leader goes
      const lx = lead.x - a.x, ly = lead.y - a.y, ld = Math.hypot(lx, ly);
      if (ld > 2.5) { x += lx / ld * 0.6; y += ly / ld * 0.6; }                                 // ...and do not lose it round a corner
    }
    const cx = g.cx - a.x, cy = g.cy - a.y, cd = Math.hypot(cx, cy);
    if (cd > 1.5) { const k = Math.min(0.5, (cd - 1.5) * 0.15); x += cx / cd * k; y += cy / cd * k; }
    const d = Math.hypot(x, y);
    return d > 1e-6 ? [x / d, y / d] : [ux, uy];
  }

  /** Weighted movement: keep the wish if its way is clear; else score CROWD.DIRS directions (interest - danger + momentum + the chosen side). */
  _weigh(a, def, ux, uy, dt, follower) {
    const map = this.sys.mapOf(a), r = def.radius, P = CROWD.PROBE_DIST;
    if (!circleBlocked(map, a.x + ux * P, a.y + uy * P, r)) { a._sideT = Math.max(0, (a._sideT || 0) - dt); if (!(a._sideT > 0)) a._side = 0; return [ux, uy]; }
    a._probeT = (a._probeT || 0) - dt;
    if (!a._danger || a._probeT <= 0 || Math.hypot(a.x - a._probeX, a.y - a._probeY) > 0.35) {
      const danger = a._danger || (a._danger = new Uint8Array(CROWD.DIRS));
      for (let k = 0; k < CROWD.DIRS; k++) danger[k] = circleBlocked(map, a.x + CROWD_RING[k][0] * P, a.y + CROWD_RING[k][1] * P, r) ? 1 : 0;
      a._probeT = CROWD.PROBE_EVERY * (follower ? 2 : 1); a._probeX = a.x; a._probeY = a.y;
    }
    const sp = Math.hypot(a.vx || 0, a.vy || 0), hx = sp > 0.1 ? a.vx / sp : 0, hy = sp > 0.1 ? a.vy / sp : 0;
    let best = -Infinity, bk = -1;
    for (let k = 0; k < CROWD.DIRS; k++) {
      const [dx, dy] = CROWD_RING[k];
      let score = dx * ux + dy * uy + 0.2 * (dx * hx + dy * hy) - (a._danger[k] ? 3 : 0);
      const prev = a._danger[(k + CROWD.DIRS - 1) % CROWD.DIRS], next = a._danger[(k + 1) % CROWD.DIRS];
      if (prev || next) score -= 0.25;                                                          // (a gap right beside a tree: keep a little off it)
      const side = Math.sign(ux * dy - uy * dx);
      if (a._side && side === a._side) score += 0.35;                                           // keep to the side it already chose
      if (score > best) { best = score; bk = k; }
    }
    if (bk < 0 || a._danger[bk]) return [ux, uy];                                               // boxed in: push on (resolveCollisions slides it)
    const [dx, dy] = CROWD_RING[bk];
    if (!a._side) { a._side = Math.sign(ux * dy - uy * dx) || 1; }
    a._sideT = CROWD.SIDE_MEMORY;
    return [dx, dy];
  }
}
