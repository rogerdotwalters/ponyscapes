'use strict';
/* SHARED - THE ROAD ROUTE (a GPS for young players): the way to a far place along the stone roads (layers/highways.js) and through the towns' own
 * paving, rather than straight across the land. No turn-by-turn: just a path to follow (the client draws it: waypointOverlay.js on the game screen,
 * mapUI.js on the Map).
 *   RoadRoute.find(terrain, from, to)  -> [[x, y] tile centres from you to the place] or null (too close for a route, or no way found: go straight)
 * A path search over the tiles: a road or paving costs 1, open land 4 (more by water and cliffs, as the roads themselves were laid), so the way
 * keeps to the roads and only leaves them at the ends. The land's costs are kept between searches. */
const ROAD_ROUTE = Object.freeze({ minDist: 24, offRoad: 3, maxNodes: 160000, weight: 1.15, near: 2, memo: 600000 });
const RoadRoute = (() => {
  let memo = new Map(), memoOf = null;
  const K = (x, y) => (y + 32768) * 65536 + (x + 32768);
  function cost(H, x, y) {
    if (H.has(x, y)) return 1;
    const k = K(x, y); let c = memo.get(k);
    if (c === undefined) { const l = H._land(x, y); c = l === Infinity ? Infinity : l <= HIGHWAY.paved + 1e-6 ? 1 : l + ROAD_ROUTE.offRoad; memo.set(k, c); }
    return c;
  }
  /** Fewer points: only where the way turns (the drawn path stays smooth and cheap). */
  function simplify(pts, eps = 0.9) {
    if (pts.length < 3) return pts;
    const keep = new Array(pts.length).fill(false); keep[0] = keep[pts.length - 1] = true;
    const stack = [[0, pts.length - 1]];
    while (stack.length) {
      const [a, b] = stack.pop(); let best = -1, bd = eps;
      const [ax, ay] = pts[a], [bx, by] = pts[b], L = Math.hypot(bx - ax, by - ay) || 1;
      for (let i = a + 1; i < b; i++) { const d = Math.abs((bx - ax) * (ay - pts[i][1]) - (ax - pts[i][0]) * (by - ay)) / L; if (d > bd) { bd = d; best = i; } }
      if (best >= 0) { keep[best] = true; stack.push([a, best], [best, b]); }
    }
    return pts.filter((_, i) => keep[i]);
  }
  function find(terrain, from, to) {
    const H = terrain && terrain.highways; if (!H || !H.has) return null;
    if (memoOf !== H || memo.size > ROAD_ROUTE.memo) { memo = new Map(); memoOf = H; }
    const sx = Math.floor(from.x), sy = Math.floor(from.y), tx = Math.floor(to.x), ty = Math.floor(to.y);
    if (Math.hypot(tx - sx, ty - sy) < ROAD_ROUTE.minDist) return null;
    const goals = new Set(); for (let dy = -ROAD_ROUTE.near; dy <= ROAD_ROUTE.near; dy++) for (let dx = -ROAD_ROUTE.near; dx <= ROAD_ROUTE.near; dx++) goals.add(K(tx + dx, ty + dy));
    const h = (x, y) => (Math.abs(tx - x) + Math.abs(ty - y)) * ROAD_ROUTE.weight;
    const g = new Map(), prev = new Map(), heap = [];
    const push = (f, k, x, y) => { heap.push([f, k, x, y]); let i = heap.length - 1; while (i > 0) { const p = (i - 1) >> 1; if (heap[p][0] <= heap[i][0]) break; [heap[p], heap[i]] = [heap[i], heap[p]]; i = p; } };
    const pop = () => { const top = heap[0], last = heap.pop(); if (heap.length) { heap[0] = last; let i = 0; for (;;) { const l = 2 * i + 1, r = l + 1; let m = i; if (l < heap.length && heap[l][0] < heap[m][0]) m = l; if (r < heap.length && heap[r][0] < heap[m][0]) m = r; if (m === i) break; [heap[m], heap[i]] = [heap[i], heap[m]]; i = m; } } return top; };
    const k0 = K(sx, sy); g.set(k0, 0); push(h(sx, sy), k0, sx, sy);
    let n = 0;
    while (heap.length && n++ < ROAD_ROUTE.maxNodes) {
      const [, k, x, y] = pop();
      if (goals.has(k)) {
        const path = []; for (let q = k; q !== undefined; q = prev.get(q)) path.push([(q % 65536) - 32768 + 0.5, Math.floor(q / 65536) - 32768 + 0.5]);
        path.reverse(); path[0] = [from.x, from.y]; path.push([to.x, to.y]);
        return simplify(path);
      }
      const gk = g.get(k);
      for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const nx = x + dx, ny = y + dy, nk = K(nx, ny), c = goals.has(nk) ? 1 : cost(H, nx, ny);
        if (c === Infinity) continue;
        const ng = gk + c;
        if (ng < (g.has(nk) ? g.get(nk) : Infinity)) { g.set(nk, ng); prev.set(nk, k); push(ng + h(nx, ny), nk, nx, ny); }
      }
    }
    return null;
  }
  /** How much of a route is on the roads (0..1), for tests. */
  function onRoad(terrain, path) {
    let road = 0, all = 0;
    for (let i = 1; i < path.length; i++) { const [ax, ay] = path[i - 1], [bx, by] = path[i], L = Math.ceil(Math.hypot(bx - ax, by - ay)); for (let s = 0; s < L; s++) { const x = Math.floor(ax + (bx - ax) * s / L), y = Math.floor(ay + (by - ay) * s / L); all++; if (terrain.highways.has(x, y) || cost(terrain.highways, x, y) === 1) road++; } }
    return all ? road / all : 0;
  }
  return { find, simplify, onRoad };
})();
