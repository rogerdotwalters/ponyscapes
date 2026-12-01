#!/usr/bin/env node
/* TOOLS - hitch test for FAST TRAVEL in the browser: opens the game solo in headless Chromium, mounts a level-99 pegasus (about 11 tiles a second), holds the
 * move key for a while and reports the frame times and every main-thread task over 50 ms (the freezes you feel). Standing still has none; riding used to have
 * a 55 ms one every few tiles (the mini map repainting its terrain image: see MapUI._terrain), and should have none now.
 *   NODE_PATH=/opt/node-tools/node_modules node tools/bench-ride.js [--secs 15] [--level 99] [--base http://localhost:8123] [--key KeyD]
 * Needs the game served from ./public (python3 -m http.server 8123 -d public). Headless Chromium has no GPU: compare runs with each other. */
const { chromium } = require('playwright');
const arg = (k, d) => { const i = process.argv.indexOf('--' + k); return i > 0 ? process.argv[i + 1] : d; };
const base = arg('base', 'http://localhost:8123'), secs = +arg('secs', 15), level = +arg('level', 99), key = arg('key', 'KeyD');
(async () => {
  const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
  const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
  const errors = []; page.on('pageerror', e => errors.push(String(e)));
  await page.goto(base + '/index.html?solo=1&renderer=canvas'); await page.waitForTimeout(5000);
  await page.evaluate(() => { const step = GameServer.prototype.step; GameServer.prototype.step = function (...a) { window.__S = this; return step.apply(this, a); }; });
  await page.waitForTimeout(400);
  const mounted = await page.evaluate(level => {                                   // (a test aid: the level requirement for riding is waived)
    const S = window.__S, id = Object.keys(S.players)[0], p = S.players[id];
    const pony = S.animals.release('pony_pegasus', p.x + 1, p.y, id, undefined, { level }); pony.leashed = false; AnimalLevels.rideLevel = () => 0; S._mount(id, p, pony);
    window.__id = id; window.__lt = []; window.__fr = [];
    try { new PerformanceObserver(l => { for (const e of l.getEntries()) window.__lt.push(Math.round(e.duration)); }).observe({ entryTypes: ['longtask'] }); } catch (e) {}
    let last = performance.now(); (function f(t) { window.__fr.push(t - last); last = t; requestAnimationFrame(f); })(last);
    return !!p.mount;
  }, level);
  await page.waitForTimeout(800); await page.evaluate(() => { window.__lt = []; window.__fr = []; });
  await page.keyboard.down(key); await page.waitForTimeout(secs * 1000); await page.keyboard.up(key);
  const r = await page.evaluate(() => {
    const f = window.__fr.slice(3).sort((a, b) => a - b), p = window.__S.players[window.__id];
    return { frames: f.length, avgMs: +(f.reduce((s, x) => s + x, 0) / f.length).toFixed(1), p99Ms: +f[Math.floor(f.length * 0.99)].toFixed(1), worstMs: Math.round(f[f.length - 1]), framesOver33: f.filter(x => x > 33).length, longTasksOver50: window.__lt.length, longTaskMs: window.__lt.slice(0, 8), rodeTo: [Math.round(p.x), Math.round(p.y)] };
  });
  console.log(JSON.stringify(Object.assign({ mounted }, r, { errors })));
  await browser.close();
})();
