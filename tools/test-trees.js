'use strict';
/* TOOLS - trees grow in GROVES (terrainGenerator.js: hasTree, TERRAIN.grove*):  node tools/test-trees.js
 * a bit under 4% of grass carries a tree, most trees touch another (they stand in bunches), most 5 x 5 blocks of meadow have none, and the same seed
 * always grows the same trees. */
const assert = require('assert');
const { run } = require('./headless')();
let passed = 0, failed = 0;
const test = (name, fn) => { try { fn(); passed++; console.log('  ok   ' + name); } catch (e) { failed++; console.log('  FAIL ' + name + '\n       ' + String(e.stack || e).split('\n').slice(0, 4).join('\n       ')); } };

const stats = JSON.parse(run(`(() => {
  const tot = { grass: 0, trees: 0, withNb: 0, blocks: 0, empty: 0, forestGrass: 0, forestTrees: 0 };
  for (const seed of [1337, 4242, 9]) {
    const T = new TerrainGenerator(seed), N = 200, x0 = -100, y0 = -100, grass = new Uint8Array(N * N), tree = new Uint8Array(N * N), forest = new Uint8Array(N * N);
    for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) { const t = T.tile(x0 + i, y0 + j); if (t === TILE.GRASS) { grass[j * N + i] = 1; if (T.hasTree(x0 + i, y0 + j, t)) tree[j * N + i] = 1; if (T.biomeAt(x0 + i, y0 + j, t) === 'forest') forest[j * N + i] = 1; } }
    for (let j = 1; j < N - 1; j++) for (let i = 1; i < N - 1; i++) { const c = j * N + i; if (!grass[c]) continue; tot.grass++; if (forest[c]) { tot.forestGrass++; if (tree[c]) tot.forestTrees++; }
      if (tree[c]) { tot.trees++; let nb = 0; for (let dj = -1; dj <= 1; dj++) for (let di = -1; di <= 1; di++) if ((di || dj) && tree[c + dj * N + di]) nb++; if (nb) tot.withNb++; } }
    for (let j = 0; j + 5 <= N; j += 5) for (let i = 0; i + 5 <= N; i += 5) { let g = 0, t = 0; for (let dj = 0; dj < 5; dj++) for (let di = 0; di < 5; di++) { g += grass[(j + dj) * N + i + di]; t += tree[(j + dj) * N + i + di]; } if (g >= 20) { tot.blocks++; if (!t) tot.empty++; } }
  }
  return JSON.stringify(tot); })()`));

test('trees are not dense: a few percent of grass, forests the most', () => {
  const pct = stats.trees / stats.grass * 100, forest = stats.forestTrees / Math.max(1, stats.forestGrass) * 100;
  assert(pct > 1.5 && pct < 4.5, 'all grass: ' + pct.toFixed(1) + '%');
  assert(forest > pct, 'forests are denser than the rest: ' + forest.toFixed(1) + '% vs ' + pct.toFixed(1) + '%');
  assert(forest < 10, 'but not a wall: ' + forest.toFixed(1) + '%');
});
test('trees stand in bunches: most touch another, and most patches of meadow have none', () => {
  const together = stats.withNb / stats.trees * 100, empty = stats.empty / stats.blocks * 100;
  assert(together > 70, together.toFixed(0) + '% of trees touch another');
  assert(empty > 65, empty.toFixed(0) + '% of 5 x 5 meadow blocks have no tree');
});
test('the same seed grows the same trees', () => {
  assert.strictEqual(run(`(() => { const a = new TerrainGenerator(77), b = new TerrainGenerator(77); let n = 0, same = 0; for (let y = 0; y < 60; y++) for (let x = 0; x < 60; x++) { const t = a.tile(x, y); if (t !== TILE.GRASS) continue; n++; if (a.hasTree(x, y, t) === b.hasTree(x, y, t)) same++; } return n === same && n > 500; })()`), true);
});
console.log(passed + ' passed' + (failed ? ', ' + failed + ' FAILED' : ''));
process.exit(failed ? 1 : 0);
