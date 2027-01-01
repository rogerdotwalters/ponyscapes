'use strict';
/* DIAGNOSE LOW FRAME RATES: opens the game in headless Chromium, lets it settle, then times one stretch of play and says where each frame's
 * time goes: the server simulation (each system of GameServer.step on its own), snapshots, every step of drawing (ground, grass, sorting,
 * sprites, lighting, weather, effects, the GPU hand-off), the per-frame UI updates, the browser's own work (style, layout), and what is left:
 * time the main thread waits (GPU / compositor / vsync) or idles.
 *
 *   node tools/diag-frames.js                          the default set of scenarios (see SCENARIOS)
 *   node tools/diag-frames.js --ponies 30 --throttle 4 --renderer pixi --seconds 6 --rain
 *   options: --ponies N  extra ponies around you   --throttle K  CPU slowed K times (4 is about a phone)   --renderer pixi|canvas
 *            --seconds S  how long to measure       --warm S  settle time first   --rain  force a downpour   --size WxH  viewport (844x390)
 *            --norender  skip drawing the world (what is left is the cost of everything else)   --url  use a running server instead
 *
 * Headless Chromium draws WebGL in software (SwiftShader), so GPU work lands on the CPU here: a real phone or computer does it on its GPU.
 * Read "GPU hand-off" and "waiting" with that in mind. Not a test (not run by the suite). */
const http = require('http'), fs = require('fs'), path = require('path');
const { chromium } = require('playwright');

const SCENARIOS = [
  { name: 'empty scene, full speed', ponies: 0, throttle: 1 },
  { name: 'empty scene, phone speed (4x)', ponies: 0, throttle: 4 },
  { name: '30 ponies, phone speed (4x)', ponies: 30, throttle: 4 },
  { name: '30 ponies, 4x, rain', ponies: 30, throttle: 4, rain: true },
  { name: '30 ponies, 4x, world not drawn', ponies: 30, throttle: 4, norender: true },
  { name: '30 ponies, 4x, canvas renderer', ponies: 30, throttle: 4, renderer: 'canvas' },
];

function args() {
  const a = process.argv.slice(2), o = {};
  for (let i = 0; i < a.length; i++) {
    const k = a[i].replace(/^--/, ''), v = a[i + 1];
    if (['rain', 'norender'].includes(k)) o[k] = true; else { o[k] = isNaN(+v) ? v : +v; i++; }
  }
  return o;
}

/** A tiny static server for public/ on a free port. */
function serve() {
  const root = path.join(__dirname, '..', 'public'), types = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.png': 'image/png', '.json': 'application/json', '.webmanifest': 'application/json', '.svg': 'image/svg+xml', '.woff2': 'font/woff2', '.mp3': 'audio/mpeg', '.ogg': 'audio/ogg', '.wav': 'audio/wav' };
  const server = http.createServer((req, res) => {
    const p = path.join(root, decodeURIComponent(req.url.split('?')[0]).replace(/\/$/, '/index.html'));
    if (!p.startsWith(root)) { res.writeHead(403); return res.end(); }
    fs.readFile(p, (err, data) => { if (err) { res.writeHead(404); return res.end(); } res.writeHead(200, { 'Content-Type': types[path.extname(p)] || 'application/octet-stream' }); res.end(data); });
  });
  return new Promise(r => server.listen(0, '127.0.0.1', () => r({ url: 'http://127.0.0.1:' + server.address().port, close: () => server.close() })));
}

/* ---- runs in the page: wraps the game's functions with timers ---- */
function instrument() {
  const T = window.__diag = { t: {}, n: {}, frames: [], on: false };
  const wrap = (obj, name, label) => {
    const f = obj && obj[name]; if (typeof f !== 'function' || f.__diag) return;
    const g = function () { if (!T.on) return f.apply(this, arguments); const t0 = performance.now(); try { return f.apply(this, arguments); } finally { const d = performance.now() - t0; T.t[label] = (T.t[label] || 0) + d; T.n[label] = (T.n[label] || 0) + 1; } };
    g.__diag = true; obj[name] = g;
  };
  const P = window.ponyscapes, S = P.adapter.server, R = P.renderer, G = P.game;
  // the frame itself (GameLoop: ticks of prediction, then the render callback)
  const GL = GameLoop.prototype, frame = GL._frame;
  GL._frame = function (now) {
    if (!T.on) return frame.call(this, now);
    const t0 = performance.now(); frame.call(this, now); const t1 = performance.now();
    T.frames.push({ at: now, js: t1 - t0 });
  };
  wrap(GL, 'onTick', 'client: predict (input ticks)');
  // the server, as the solo adapter pumps it, and each system its step() calls
  wrap(P.adapter, '_pump', 'server: pump (all ticks this frame)');
  wrap(P.adapter, '_sendSnapshot', 'server: snapshot build + copy');
  const src = S.step.toString(), own = new Set(), sub = new Set();
  for (const m of src.matchAll(/this\.(\w+)\(/g)) own.add(m[1]);
  for (const m of src.matchAll(/this\.(\w+)\.(\w+)\(/g)) sub.add(m[1] + '.' + m[2]);
  for (const k of own) if (k !== 'mapOf' && k !== '_humans') wrap(S, k, 'sim: ' + k);
  for (const k of sub) { const [o, m] = k.split('.'); if (S[o] && typeof S[o][m] === 'function' && !['get', 'ids', 'filter'].includes(m)) wrap(S[o], m, 'sim: ' + k); }
  wrap(S, 'step', 'server: step (total)');
  // the client
  wrap(G, 'getRenderState', 'client: getRenderState (interpolation)');
  wrap(G, 'streamWorld', 'client: streamWorld (chunks)');
  wrap(G, 'applySnapshot', 'client: applySnapshot');
  wrap(G, 'onSnapshot', 'client: onSnapshot');
  // drawing
  wrap(R, 'render', 'draw: render (total)');
  wrap(TerrainRenderer, 'draw', 'draw: ground (TerrainRenderer.draw)');
  wrap(GrassRenderer, 'draw', 'draw: grass');
  for (const k of ['_sortedWorldItems', '_drawWorld', '_drawBuildingNames', '_drawLighting', '_drawBatsLit', '_drawWeather', '_drawEffects', '_drawTapMarker', '_endFrame'])
    wrap(R, k, 'draw: ' + k);
  if (R.app && R.app.renderer) wrap(R.app, 'render', 'draw: app.render (Pixi GPU hand-off)');
  if (R.atlas) wrap(R.atlas, 'flush', 'draw: texture uploads (atlas)');
  if (R.stamps) { wrap(R.stamps, 'flush', 'draw: texture uploads (stamps)'); }
  if (P.waypoints) wrap(P.waypoints, 'draw', 'ui: waypoint overlay');
  // inside the Pixi world pass (_drawWorld): each item's drawing code runs into a recorder, the recording is looked up (or made) as a stamp, placed as a sprite
  wrap(R, '_drawItem', 'draw:  · item drawing code (into the recorder)');
  const di = R._drawItem;                                                             // ... and the same split by kind of item (animal:pony, npc, structure...)
  R._drawItem = function (item, now) {
    if (!T.on) return di.call(this, item, now);
    const t0 = performance.now(); try { return di.call(this, item, now); }
    finally { const k = 'kind: ' + item.kind + (item.kind === 'animal' && item.animal ? ':' + (AnimalDefs[item.animal.type] && AnimalDefs[item.animal.type].pony ? 'pony' : item.animal.type) : ''); T.t[k] = (T.t[k] || 0) + performance.now() - t0; T.n[k] = (T.n[k] || 0) + 1; }
  };
  wrap(R, '_placeStamp', 'draw:  · place stamp sprites');
  wrap(R, '_placeFigure', 'draw:  · place figure sprites (ponies)');
  if (R.recorder) { wrap(R.recorder, 'begin', 'draw:  · recorder begin'); wrap(R.recorder, 'end', 'draw:  · recorder end'); }
  if (R.stamps) wrap(R.stamps, 'stamp', 'draw:  · stamp lookup / make');
  if (window.PixelPony) { wrap(PixelPony, 'draw', 'draw:  · PixelPony.draw'); }
  if (R.itemPool) { wrap(R.itemPool, 'place', 'draw:  · sprite pool place'); wrap(Object.getPrototypeOf(R.itemPool), 'end', 'draw:  · sprite pools end (hide unused)'); }
  return Object.keys(T).length;
}

async function scenario(base, o) {
  const [w, h] = String(o.size || '844x390').split('x').map(Number);
  const b = await chromium.launch(), page = await b.newPage({ viewport: { width: w, height: h } }), errors = [];
  page.on('pageerror', e => errors.push(e.message));
  await page.goto(base + '/?solo=1&hour=11' + (o.renderer === 'canvas' ? '&renderer=canvas' : ''));
  await page.waitForFunction(() => window.ponyscapes && ponyscapes.game && ponyscapes.game.local, null, { timeout: 90000 });
  await page.waitForFunction(() => { const l = document.getElementById('loading'); return !l || l.hidden || getComputedStyle(l).display === 'none'; }, null, { timeout: 90000 });
  await page.evaluate(({ ponies, rain, norender }) => {
    const S = ponyscapes.adapter.server, me = S.players[ponyscapes.game.myId], ts = Object.keys(AnimalDefs).filter(t => AnimalDefs[t].pony);
    for (let i = 0; i < ponies; i++) { const a = (i / ponies) * 6.28, r = 3 + (i % 4); S.animals.spawn(ts[i % ts.length], me.x + Math.cos(a) * r, me.y + Math.sin(a) * r); }
    if (S.weather && S.weather.force) S.weather.force(rain ? 'downpour' : 'clear');
    if (norender) ponyscapes.renderer.render = () => {};
  }, { ponies: o.ponies || 0, rain: !!o.rain, norender: !!o.norender });
  await page.evaluate(instrument);
  await page.waitForTimeout((o.warm || 12) * 1000);
  const cdp = await page.context().newCDPSession(page);
  await cdp.send('Performance.enable');
  if (o.throttle > 1) await cdp.send('Emulation.setCPUThrottlingRate', { rate: o.throttle });
  await page.waitForTimeout(1500);
  const m0 = Object.fromEntries((await cdp.send('Performance.getMetrics')).metrics.map(m => [m.name, m.value]));
  await page.evaluate(() => { const T = window.__diag; T.t = {}; T.n = {}; T.frames = []; T.on = true; T.start = performance.now(); });
  await page.waitForTimeout((o.seconds || 6) * 1000);
  const r = await page.evaluate(() => { const T = window.__diag; T.on = false; return { t: T.t, n: T.n, frames: T.frames, wall: performance.now() - T.start, animals: Object.keys(ponyscapes.game.latestAnimals()).length }; });
  const m1 = Object.fromEntries((await cdp.send('Performance.getMetrics')).metrics.map(m => [m.name, m.value]));
  const trace = await traceOf(cdp, page, 3000);
  await b.close();
  const d = k => ((m1[k] || 0) - (m0[k] || 0)) * 1000;                               // (seconds -> ms over the stretch)
  return { r, trace, browser: { task: d('TaskDuration'), script: d('ScriptDuration'), layout: d('LayoutDuration'), style: d('RecalcStyleDuration') }, errors };
}

/** A browser trace of `ms`: where the page's main thread and the GPU process spend their time (ms per second of play). */
async function traceOf(cdp, page, ms) {
  const events = [], done = new Promise(r => cdp.once('Tracing.tracingComplete', r));
  cdp.on('Tracing.dataCollected', d => events.push(...d.value));
  await cdp.send('Tracing.start', { traceConfig: { includedCategories: ['devtools.timeline', 'disabled-by-default-devtools.timeline', 'v8', 'gpu', 'toplevel', 'cc', 'blink', 'disabled-by-default-v8.gc'] } });
  await page.waitForTimeout(ms); await cdp.send('Tracing.end'); await done;
  const threads = {}; for (const e of events) if (e.name === 'thread_name') threads[e.pid + ':' + e.tid] = e.args.name;
  const sum = (th, names) => { let t = 0; for (const e of events) if (e.ph === 'X' && e.dur && threads[e.pid + ':' + e.tid] === th && names.includes(e.name)) t += e.dur; return t / 1000 / (ms / 1000); };
  const busy = th => { const evs = events.filter(e => e.ph === 'X' && e.dur && threads[e.pid + ':' + e.tid] === th).sort((a, b) => a.ts - b.ts); let end = -1, t = 0; for (const e of evs) if (e.ts >= end) { t += e.dur; end = e.ts + e.dur; } else if (e.ts + e.dur > end) { t += e.ts + e.dur - end; end = e.ts + e.dur; } return t / 1000 / (ms / 1000); };
  return {
    main: busy('CrRendererMain'), gpu: busy('CrGpuMain'),
    frameJs: sum('CrRendererMain', ['FireAnimationFrame']), timers: sum('CrRendererMain', ['TimerFire']),
    readback: sum('CrRendererMain', ['GLES2::ReadPixels']), commit: sum('CrRendererMain', ['Commit']),
    gc: sum('CrRendererMain', ['MajorGC', 'MinorGC', 'V8.GC_SCAVENGER', 'V8.GC_MARK_COMPACTOR']), paint: sum('CrRendererMain', ['Paint', 'PaintImage']),
    style: sum('CrRendererMain', ['UpdateLayoutTree', 'RecalcStyle']), layout: sum('CrRendererMain', ['Layout']),
  };
}

function report(name, o, { r, browser, trace, errors }) {
  const F = r.frames, n = F.length, wall = r.wall, fps = n / wall * 1000;
  const gaps = F.slice(1).map((f, i) => f.at - F[i].at).sort((a, b) => a - b), q = p => gaps.length ? gaps[Math.min(gaps.length - 1, Math.floor(gaps.length * p))] : 0;
  const js = F.reduce((s, f) => s + f.js, 0), per = v => (v / Math.max(1, n)).toFixed(2).padStart(7);
  const pump = r.t['server: pump (all ticks this frame)'] || 0;
  console.log(`\n=== ${name}  (ponies ${o.ponies || 0}, CPU ${o.throttle || 1}x, ${o.renderer || 'pixi'}${o.rain ? ', rain' : ''}${o.norender ? ', world NOT drawn' : ''}; ${r.animals} animals in the snapshot)`);
  console.log(`fps ${fps.toFixed(1)}   frame ms: median ${q(0.5).toFixed(0)}, p95 ${q(0.95).toFixed(0)}, worst ${q(1).toFixed(0)}`);
  console.log(`per frame (ms, averaged over ${n} frames):`);
  const rows = [
    ['game loop callback (rAF: predict + render + UI)', js],
    ['server pump (solo server, on its own timer)', pump],
    ['browser: style recalc', browser.style], ['browser: layout', browser.layout],
    ['main thread busy in total (all tasks)', browser.task],
    ['left over: waiting on GPU/compositor or idle', Math.max(0, wall - browser.task)],
  ];
  for (const [k, v] of rows) console.log(`  ${per(v)}  ${k}`);
  if (trace) {
    const k = fps > 0 ? 1 / fps : 0, f = v => (v * k).toFixed(2).padStart(7);                                  // (ms per second -> ms per frame)
    console.log('  browser trace (ms per frame):');
    console.log(`  ${f(trace.main)}  main thread busy`);
    console.log(`  ${f(trace.frameJs)}    game frame code (requestAnimationFrame)`);
    console.log(`  ${f(trace.timers)}    timers (the solo server's pump, UI intervals)`);
    console.log(`  ${f(trace.readback)}    WAITING for the GPU process to finish the frame (ReadPixels: software compositing reads the WebGL picture back)`);
    console.log(`  ${f(Math.max(0, trace.commit - trace.readback))}    compositor commit (other)`);
    console.log(`  ${f(trace.gc)}    garbage collection`);
    console.log(`  ${f(trace.style + trace.layout + trace.paint)}    page style, layout, paint (the HTML UI)`);
    console.log(`  ${f(trace.gpu)}  GPU process busy (software WebGL here; a real GPU does this in hardware)`);
  }
  const keys = Object.keys(r.t).sort((a, b) => r.t[b] - r.t[a]);
  const drawn = keys.filter(k => k.startsWith('draw:') || k.startsWith('client:') || k.startsWith('ui:')), kinds = keys.filter(k => k.startsWith('kind:'));
  const sim = keys.filter(k => k.startsWith('server:') || k.startsWith('sim:'));
  console.log('  drawing and client (ms per frame, calls per frame):');
  for (const k of drawn) console.log(`    ${per(r.t[k])}  ${(r.n[k] / Math.max(1, n)).toFixed(1).padStart(5)}x  ${k.replace(/^\w+: /, '')}`);
  const rendered = r.t['draw: render (total)'] || 0, accounted = rendered + (r.t['client: getRenderState (interpolation)'] || 0) + (r.t['client: streamWorld (chunks)'] || 0) + (r.t['ui: waypoint overlay'] || 0) + (r.t['client: predict (input ticks)'] || 0);
  console.log(`    ${per(Math.max(0, js - accounted))}         everything else in the loop (per-frame UI updates, sounds, minimap, buttons)`);
  if (kinds.length) { console.log('  item drawing code by kind (ms per frame, items per frame):'); for (const k of kinds.slice(0, 10)) console.log(`    ${per(r.t[k])}  ${(r.n[k] / Math.max(1, n)).toFixed(1).padStart(5)}x  ${k.slice(6)}`); }
  console.log('  server (ms per frame; the top systems):');
  for (const k of sim.slice(0, 14)) console.log(`    ${per(r.t[k])}  ${(r.n[k] / Math.max(1, n)).toFixed(1).padStart(5)}x  ${k.replace(/^\w+: /, '')}`);
  if (errors.length) console.log('  page errors:', errors.slice(0, 3).join(' | '));
  return { name, readback: trace ? trace.readback / Math.max(fps, 1e-9) : 0, fps, median: q(0.5), p95: q(0.95), loop: js / Math.max(1, n), pump: pump / Math.max(1, n), busy: browser.task / Math.max(1, n), frame: wall / Math.max(1, n), render: rendered / Math.max(1, n), gpu: (r.t['draw: app.render (Pixi GPU hand-off)'] || 0) / Math.max(1, n) };
}

(async () => {
  const o = args(), own = o.url ? null : await serve(), base = o.url || own.url;
  const list = Object.keys(o).some(k => k !== 'url') ? [Object.assign({ name: 'custom' }, o)] : SCENARIOS;
  const sum = [];
  for (const s of list) sum.push(report(s.name, s, await scenario(base, Object.assign({}, o, s))));
  console.log('\n=== summary (ms per frame) ===');
  console.log('  fps  frame   loop   draw  server  GPU-wait   scenario');
  for (const s of sum) console.log(`${s.fps.toFixed(1).padStart(5)} ${s.frame.toFixed(0).padStart(6)} ${s.loop.toFixed(1).padStart(6)} ${s.render.toFixed(1).padStart(6)} ${s.pump.toFixed(1).padStart(7)} ${s.readback.toFixed(1).padStart(9)}   ${s.name}`);
  console.log('(loop = the game frame code, draw = the part of it that draws the world, server = the solo server, GPU-wait = the main thread waiting for software WebGL)');
  if (own) own.close();
})().catch(e => { console.error(e); process.exit(1); });
