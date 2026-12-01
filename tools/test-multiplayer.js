#!/usr/bin/env node
'use strict';
/* TOOLS - END-TO-END multiplayer test: real browsers (one per device) playing together through the real relay Worker, with the network cut and stalled in between.
 *   terminal 1:  npx wrangler dev -c relay/wrangler.toml --port 8787        (the relay, which also serves the game)
 *   terminal 2:  NODE_PATH=/opt/node-tools/node_modules node tools/test-multiplayer.js [--relay http://localhost:8787]      (needs Playwright; takes about two minutes)
 * It checks: joining and staying in step; a friend's dropped connection (they come back by themselves); a friend whose network vanished without a goodbye not blocking their own
 * return; the host's dropped connection (the host takes the SAME room back and the friends return); a silent host (the friend says so, and recovers or gives up and rejoins); a jammed
 * uplink (snapshots are held back and the friend is in step again after); everyone cut at once; and a full room of four surviving all of it. */
const { chromium } = require('playwright');
const { startProxy } = require('./netproxy.js');
const arg = (k, d) => { const i = process.argv.indexOf('--' + k); return i > 0 ? process.argv[i + 1] : d; };
const relay = new URL(arg('relay', 'http://localhost:8787')), proxy = startProxy(+relay.port || 80, 8799), BASE = 'http://localhost:8799';
const LOOK = JSON.stringify([1, 2, 3, 1, 4, 2]), wait = ms => new Promise(r => setTimeout(r, ms));
let passed = 0, failed = 0;
const check = (name, ok, detail = '') => { if (ok) { passed++; console.log('  ok   ' + name); } else { failed++; console.log('  FAIL ' + name + (detail ? '\n       ' + detail : '')); } };

async function device(browser, name) {
  const ctx = await browser.newContext({ viewport: { width: 800, height: 450 } });
  await ctx.addInitScript(([name, look]) => {
    try { localStorage.setItem('ponyscapes.name', name); localStorage.setItem('ponyscapes.character', look); localStorage.setItem('ponyscapes.key', 'K' + name + 'x'.repeat(12)); localStorage.setItem('ponyscapes.padIntro.v1', '1'); } catch (e) { /* storage blocked */ }
    window.__socks = []; const WS = window.WebSocket; window.WebSocket = function (...a) { const w = new WS(...a); window.__socks.push(w); return w; }; window.WebSocket.prototype = WS.prototype; Object.assign(window.WebSocket, { CONNECTING: 0, OPEN: 1, CLOSING: 2, CLOSED: 3 });
    const iv = setInterval(() => {
      if (typeof ClientGame !== 'undefined' && !window.__h1) { window.__h1 = 1; const o = ClientGame.prototype.streamWorld; ClientGame.prototype.streamWorld = function (...a) { window.__G = this; return o.apply(this, a); }; }
      if (typeof GameServer !== 'undefined' && !window.__h2) { window.__h2 = 1; const o = GameServer.prototype.step; GameServer.prototype.step = function (...a) { window.__S = this; return o.apply(this, a); }; }
      if (window.__h1 && window.__h2) clearInterval(iv);
    }, 5);
  }, [name, LOOK]);
  const page = await ctx.newPage(), d = { name, ctx, page, errs: [], frames: 0 };
  page.on('pageerror', e => d.errs.push(String(e.message || e)));
  page.on('websocket', ws => ws.on('framereceived', () => { d.frames++; }));
  return d;
}
async function host(d) {
  await d.page.goto(BASE + '/?_=' + Math.random()); await d.page.waitForSelector('#lobbyPlay', { state: 'visible', timeout: 30000 });
  await d.page.click('#lobbyPlay'); await d.page.click('#lobbyHost'); await d.page.waitForSelector('#hostStart', { state: 'visible' }); await d.page.click('#hostStart');
  await d.page.waitForFunction(() => window.__G && window.__G.local, null, { timeout: 40000 });
  d.code = await d.page.evaluate(() => (/room=([A-Z0-9]{5})/.exec(window.__socks[window.__socks.length - 1].url) || [])[1]); return d.code;
}
async function join(d, code, timeout = 40000) {
  await d.page.goto(BASE + '/?join=' + code + '&_=' + Math.random()); await d.page.waitForSelector('#joinGo', { state: 'visible', timeout: 30000 }); await d.page.click('#joinGo');
  try { await d.page.waitForFunction(() => window.__G && window.__G.local, null, { timeout }); return true; } catch (e) { return false; }
}
const back = async (d, ms = 60000) => { try { await d.page.waitForFunction(() => !window.__old && window.__G && window.__G.local, null, { timeout: ms }); return true; } catch (e) { return false; } };
const mark = (d, v) => d.page.evaluate(v => { window.__old = v; }, v);
const roster = d => d.page.evaluate(() => Object.keys(window.__S.players).sort().join(','));
const seen = d => d.page.evaluate(() => { const v = window.__G.getRenderState(1), o = {}; for (const id in v.players) o[id] = [+v.players[id].x.toFixed(1), +v.players[id].y.toFixed(1)]; return o; });
const banner = d => d.page.evaluate(() => { const e = document.getElementById('netBanner'); return e && !e.hidden ? e.textContent : ''; });

(async () => {
  const browser = await chromium.launch();
  const H = await device(browser, 'Hosty'), A = await device(browser, 'Aya'), B = await device(browser, 'Bo'), C = await device(browser, 'Cy');
  const code = await host(H);
  check('the host opens a room', /^[A-Z0-9]{5}$/.test(code), String(code));
  check('friends join', (await join(A, code)) && (await join(B, code)) && (await join(C, code)));
  check('a fifth player is refused (four at most)', !(await join(await device(browser, 'Extra'), code, 8000)));
  await wait(1500);
  check('everybody is in the world', (await roster(H)) === 'p1,p2,p3,p4', await roster(H));

  await A.page.keyboard.down('KeyD'); await wait(3000); await A.page.keyboard.up('KeyD'); await wait(1000);
  const truth = await H.page.evaluate(() => { const p = window.__S.players.p2; return [p.x, p.y]; }), mine = (await seen(B))['p2'];
  check('a friend\'s movement reaches the host and the others in step', Math.hypot(mine[0] - truth[0], mine[1] - truth[1]) < 1.5, JSON.stringify([mine, truth]));

  for (const d of [A, B, C]) await mark(d, 1);
  proxy.cut('client');
  const backAll = await Promise.all([A, B, C].map(d => back(d)));
  check('three friends cut off at once all come back by themselves', backAll.every(Boolean) && (await roster(H)) === 'p1,p2,p3,p4', JSON.stringify({ backAll, roster: await roster(H) }));
  for (const d of [A, B, C]) { await mark(d, 0); }
  await wait(2000);

  await mark(A, 1); await mark(B, 1); await mark(C, 1); proxy.cut('host');
  const back3 = await Promise.all([A, B, C].map(d => back(d, 90000)));
  const sameRoom = await H.page.evaluate(() => /room=([A-Z0-9]{5})/.exec(window.__socks[window.__socks.length - 1].url)[1]);
  check('the host cut off takes the SAME room back and every friend returns', back3.every(Boolean) && sameRoom === code && (await roster(H)) === 'p1,p2,p3,p4', JSON.stringify({ back3, sameRoom, code, roster: await roster(H) }));
  for (const d of [A, B, C]) await mark(d, 0);

  await mark(C, 1); proxy.stall('host'); await wait(6500);
  const said = await banner(C); proxy.stall('host', false); await wait(3000);
  check('a silent host: the friend says so, and carries on when it recovers (no reload)', /host/i.test(said) && (await banner(C)) === '' && (await C.page.evaluate(() => window.__old === 1)), said);
  await mark(C, 1); proxy.stall('host');
  const gaveUp = await C.page.waitForFunction(() => window.__old !== 1, null, { timeout: 60000 }).then(() => true, () => false);
  proxy.stall('host', false);
  check('a host silent for good: the friend gives up on it after ~25 s and rejoins when it answers', gaveUp && (await back(C, 60000)), String(gaveUp));
  await mark(C, 0);

  await H.page.evaluate(() => { const d = Object.getOwnPropertyDescriptor(RelayConnection.prototype, 'buffered'); window.__bufd = d; Object.defineProperty(RelayConnection.prototype, 'buffered', { get() { return 400000; }, configurable: true }); });
  const f0 = B.frames; await wait(4000); const jam = B.frames - f0;
  await H.page.evaluate(() => { Object.defineProperty(RelayConnection.prototype, 'buffered', window.__bufd); });
  await H.page.keyboard.down('KeyA'); await wait(2000); await H.page.keyboard.up('KeyA'); await wait(1500);
  const hp = await H.page.evaluate(() => { const p = window.__S.players.p1; return [p.x, p.y]; }), sp = (await seen(B))['p1'];
  check('a jammed uplink holds snapshots back (' + jam + ' frames in 4 s, normally ~60) and the friend is in step after', jam < 20 && Math.hypot(sp[0] - hp[0], sp[1] - hp[1]) < 1.5, JSON.stringify({ jam, sp, hp }));

  const errs = [H, A, B, C].flatMap(d => d.errs.filter(e => !/GL Driver|ReadPixels|WebSocket connection|Invalid frame/.test(e)));
  check('no page errors', errs.length === 0, errs.slice(0, 3).join(' | '));
  proxy.close(); await browser.close();
  console.log(passed + ' passed' + (failed ? ', ' + failed + ' FAILED' : ''));
  process.exit(failed ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
