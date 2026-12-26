'use strict';
/* CLIENT - PONY CARE GAMES: four little games with one of your own ponies, for players of 4 to 6 (server side: shared/careGames.js).
 * Stand beside one of your ponies and a big "Care" button comes up at the bottom left; it opens a window with your pony, big, and four picture
 * buttons:
 *   Bath    the pony is muddy: rub the mud off with the sponge (bubbles!), then press and hold to rinse with the shower.
 *   Brush   tangles in the mane and tail: brush each one away (it shrinks and sparkles), then a shine sweeps over the pony.
 *   Snack   a thought bubble shows the food your pony wants: drag that food (or tap it) to its mouth. Three in a row, counted out loud;
 *           the wrong food gets a gentle "Not that one!". Pretend food: nothing is taken from your bag.
 *   Bows    pick a colour and a kind (bow, star, flower) and tap your pony to put it on; tap one again to take it off. The server keeps them on the
 *           pony (saved with it) and the pony wears them in the world, for everyone to see (drawWorldBows).
 * Every step is said out loud (readAloud.js). Finishing a game: confetti, a star, a sticker (stickers.js), and the server makes the pony fonder of
 * you and happy to say so; your pony sparkles in the world for a minute afterwards (drawn from Effects.drawStrokes). */
const CareGamesUI = (() => {
  const W = 480, H = 340, PW = 200, PH = 170, K = 2;                                  // the stage, and the pony picture (drawn at K times)
  const GAMES = [
    { id: 'bath', icon: '\u{1F6C1}', name: 'Bath' },
    { id: 'brush', icon: null, name: 'Brush' },                                        // (drawn: the hair pick emoji is missing on many tablets)
    { id: 'snack', icon: '\u{1F955}', name: 'Snack' },
    { id: 'bows', icon: '\u{1F380}', name: 'Bows' }
  ];
  const FOODS = [
    { id: 'apple', e: '\u{1F34E}', name: 'apple' }, { id: 'carrot', e: '\u{1F955}', name: 'carrot' }, { id: 'strawberry', e: '\u{1F353}', name: 'strawberry' },
    { id: 'banana', e: '\u{1F34C}', name: 'banana' }, { id: 'pear', e: '\u{1F350}', name: 'pear' }
  ];
  const BOW_COLORS = CareGames.COLORS;                                                 // (the same lists as the server keeps: shared/careGames.js)
  const BOW_KINDS = [{ id: 'bow', e: '\u{1F380}' }, { id: 'star', e: '\u2B50' }, { id: 'flower', e: '\u{1F338}' }];
  const COUNT = ['One!', 'Two!', 'Three!'];
  /** A little pixel hairbrush: a pink back with cream bristles and a wooden handle (O outline, P pink, B bristle, W/w wood). */
  const BRUSH = ['......OOOO..', '.....OPPPPO.', '....OPBPBPPO', '....OPPBPBPO', '....OPBPBPPO', '.....OPBPBO.', '...OWOPPPO..', '..OWwOOOO...', '.OWwO.......', 'OWwO........', 'OwO.........', 'OO..........'];
  const BRUSH_COL = { O: '#3a2a1a', P: '#ff8fc0', B: '#fff4d6', W: '#d08a48', w: '#8a4f22' };
  const brushSvg = (() => { let r = ''; BRUSH.forEach((row, y) => [...row].forEach((ch, x) => { if (ch !== '.') r += `<rect x="${x}" y="${y}" width="1.02" height="1.02" fill="${BRUSH_COL[ch]}"/>`; })); return `<svg class="cgPix" viewBox="0 0 12 12" width="1em" height="1em" shape-rendering="crispEdges" aria-hidden="true">${r}</svg>`; })();

  let worn = [], game = null, btn = null, panel = null, stage = null, ctx = null, pony = null, near = null, raf = 0;
  let pixels = null, maneMask = null, pic = null, mask = null, box = null, head = null, mouth = null;                  // the pony picture and where its parts are (stage px)
  let cur = null, st = null, doneNow = {}, confetti = [], sparkles = [], bubbles = [], drops = [], lastT = 0, ptr = null, bowPick = { color: BOW_COLORS[0], kind: 'bow' };
  const sparkleUntil = {};
  const now = () => performance.now();
  const say = (t, force) => { if (typeof ReadAloud !== 'undefined') ReadAloud.say(t, { now: true, force: !!force, hint: true }); };
  const art = w => (/^[aeiou]/i.test(w) ? 'an ' : 'a ') + w;
  const rnd = (a, b) => a + Math.random() * (b - a);
  const nameOf = a => (a && a.look && typeof PonyLook !== 'undefined' ? PonyLook.describe(a.look).name : 'your pony');

  /* ---- little sounds (a quiet chime, a pop, a munch), made on the spot ---- */
  const snd = {
    chime(n = 0) { try { const c = Sfx.ready(); if (!c) return; const f = 660 * Math.pow(1.122, n); Sfx.tone(c, { from: f, to: f, len: 0.18, gain: 0.12, type: 'triangle' }); Sfx.tone(c, { at: 0.08, from: f * 1.5, to: f * 1.5, len: 0.2, gain: 0.08, type: 'sine' }); } catch (e) { /* (quiet) */ } },
    pop() { try { const c = Sfx.ready(); if (c) Sfx.tone(c, { from: 900, to: 1400, len: 0.05, gain: 0.07, type: 'sine' }); } catch (e) { /* (quiet) */ } },
    munch() { try { const c = Sfx.ready(); if (!c) return; for (let i = 0; i < 3; i++) Sfx.puff(c, { at: i * 0.13, len: 0.07, freq: 700 + i * 90, gain: 0.18 }); } catch (e) { /* (quiet) */ } },
    no() { try { const c = Sfx.ready(); if (c) Sfx.tone(c, { from: 330, to: 250, len: 0.25, gain: 0.08, type: 'triangle' }); } catch (e) { /* (quiet) */ } },
    yay() { [0, 2, 4, 7].forEach((n, i) => setTimeout(() => snd.chime(n), i * 110)); }
  };

  /* ---- the pony picture: drawn once per pony, with a mask of where it is ---- */
  function makePicture(a) {
    const c = document.createElement('canvas'); c.width = PW; c.height = PH;
    try { renderAnimalPortrait(c, a.type, a.look, 'right'); } catch (e) { /* a blank picture */ }
    const d = c.getContext('2d').getImageData(0, 0, PW, PH).data;
    pixels = d; mask = new Uint8Array(PW * PH); let x0 = PW, y0 = PH, x1 = 0, y1 = 0;
    for (let y = 0; y < PH; y++) for (let x = 0; x < PW; x++) if (d[(y * PW + x) * 4 + 3] > 140) { mask[y * PW + x] = 1; if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
    if (x1 < x0) { x0 = 40; y0 = 30; x1 = 160; y1 = 150; }
    const ox = (W - PW * K) / 2, oy = H - PH * K - 6;
    const toStage = (x, y) => ({ x: ox + x * K, y: oy + y * K });
    box = { x0: ox + x0 * K, y0: oy + y0 * K, x1: ox + x1 * K, y1: oy + y1 * K, ox, oy };
    let hx = x1, hy = y0;                                                               // the head: the top of the front third; the mouth: the front-most point of it
    for (let y = y0; y < y0 + (y1 - y0) * 0.55; y++) for (let x = x1; x > x0 + (x1 - x0) * 0.55; x--) if (mask[y * PW + x]) { if (x >= hx - 1 && y > hy) { hx = x; hy = y; } break; }
    let mx = x0, my = y0;
    for (let y = y0; y < y0 + (y1 - y0) * 0.6; y++) for (let x = x1; x > x0; x--) if (mask[y * PW + x]) { if (x > mx) { mx = x; my = y; } break; }
    let top = { x: x1, y: y0 };
    for (let x = x1; x > x0 + (x1 - x0) * 0.5; x--) for (let y = y0; y < y1; y++) if (mask[y * PW + x]) { if (y < top.y + 1 || top.x === x1) { if (y <= top.y) top = { x, y }; } break; }
    head = toStage(top.x - 6, top.y + 10); mouth = toStage(mx - 2, my + 3);
    const hist = new Map();                                                            // the coat: the commonest colour; the mane and tail: bright pixels far from it
    for (let i = 0; i < PW * PH; i++) if (mask[i]) { const k = ((d[i * 4] >> 4) << 8) | ((d[i * 4 + 1] >> 4) << 4) | (d[i * 4 + 2] >> 4); hist.set(k, (hist.get(k) || 0) + 1); }
    let coatK = 0, n = -1; for (const [k, v] of hist) if (v > n) { n = v; coatK = k; }
    const cr = ((coatK >> 8) & 15) * 16 + 8, cg = ((coatK >> 4) & 15) * 16 + 8, cb = (coatK & 15) * 16 + 8;
    maneMask = new Uint8Array(PW * PH);
    for (let i = 0; i < PW * PH; i++) if (mask[i]) { const r = d[i * 4], g = d[i * 4 + 1], b = d[i * 4 + 2]; if (Math.abs(r - cr) + Math.abs(g - cg) + Math.abs(b - cb) > 110 && r + g + b > 180 && Math.max(r, g, b) - Math.min(r, g, b) > 60) maneMask[i] = 1; }   // (colourful: not the coat's grey shading)
    pic = c;
  }
  const onMane = (sx, sy) => { if (!box || !maneMask) return false; const x = Math.floor((sx - box.ox) / K), y = Math.floor((sy - box.oy) / K); return x >= 0 && y >= 0 && x < PW && y < PH && !!maneMask[y * PW + x]; };
  const colourAt = (sx, sy) => { const x = Math.floor((sx - box.ox) / K), y = Math.floor((sy - box.oy) / K), i = (y * PW + x) * 4; return pixels && x >= 0 && y >= 0 && x < PW && y < PH ? [pixels[i], pixels[i + 1], pixels[i + 2]] : [140, 110, 160]; };
  const onPony = (sx, sy) => { if (!box) return false; const x = Math.floor((sx - box.ox) / K), y = Math.floor((sy - box.oy) / K); return x >= 0 && y >= 0 && x < PW && y < PH && !!mask[y * PW + x]; };
  /** n points on the pony, inside part of its box (fx0..fx1, fy0..fy1 as fractions), spread apart. */
  function spots(n, fx0, fx1, fy0, fy1, gap = 36, test = onPony) {
    const out = [];
    for (let tries = 0; tries < 900 && out.length < n; tries++) {
      const x = rnd(box.x0 + (box.x1 - box.x0) * fx0, box.x0 + (box.x1 - box.x0) * fx1), y = rnd(box.y0 + (box.y1 - box.y0) * fy0, box.y0 + (box.y1 - box.y0) * fy1);
      if (!test(x, y) || out.some(p => Math.hypot(p.x - x, p.y - y) < gap)) continue;
      out.push({ x, y });
    }
    return out;
  }

  /* ---- the games ---- */
  const START = {
    bath() { st = { phase: 'scrub', mud: spots(6, 0.08, 0.92, 0.25, 0.85, 44).map(p => Object.assign(p, { r: rnd(20, 28), left: 1, seed: Math.random() * 99 })), rinse: 0 }; say(`${nameOf(pony)} is all muddy! Rub the mud away with the sponge.`); },
    brush() { const knot = p => Object.assign(p, { left: 1, seed: Math.random() * 99, col: colourAt(p.x, p.y) }); st = { phase: 'brush', knots: spots(5, 0, 1, 0, 1, 34, onMane).map(knot), shine: -1 }; if (st.knots.length < 3) st.knots = spots(5, 0, 1, 0, 0.5, 30).map(knot); say(`Oh no, tangles! Brush them all away.`); },
    snack() { st = { phase: 'want', eaten: [], want: FOODS[Math.floor(Math.random() * FOODS.length)], tray: [], drag: null, chomp: 0, shake: 0, fly: null }; layTray(); say(`${nameOf(pony)} is hungry! What does ${nameOf(pony)} want? Give it ${art(st.want.name)}.`); },
    bows() { st = { phase: 'dress', list: worn }; say('Pick a colour, then tap your pony to put on a bow!'); }
  };
  function layTray() { const n = FOODS.length; st.tray = FOODS.map((f, i) => ({ f, x: 70 + i * ((W - 140) / (n - 1)), y: 0, home: 0 })); }

  function finish() {
    if (!cur || !st || st.phase === 'done') return;
    st.phase = 'done'; st.doneAt = now();
    doneNow[cur] = true;
    for (let i = 0; i < 70; i++) confetti.push({ x: W / 2 + rnd(-40, 40), y: H * 0.4, vx: rnd(-220, 220), vy: rnd(-380, -120), c: ['#ff5fa2', '#ffe14d', '#5fd16a', '#4dafff', '#a46bff', '#ffb020'][i % 6], r: rnd(0, 6.28), life: rnd(1.4, 2.2) });
    snd.yay();
    say(['Hooray! You did it!', 'Wow, great job!', `${nameOf(pony)} loves you!`][Math.floor(Math.random() * 3)]);
    if (game && pony) game.careGame(pony.id, cur);
    if (typeof Stickers !== 'undefined') Stickers.award('care_' + cur);
    render();
  }

  /* ---- pointer: rub, brush, drag food, place bows ---- */
  function local(e) { const r = stage.getBoundingClientRect(); return { x: (e.clientX - r.left) * (W / r.width), y: (e.clientY - r.top) * (H / r.height) }; }
  function down(e) {
    if (!st) return; e.preventDefault(); try { stage.setPointerCapture(e.pointerId); } catch (err) { /* (fine) */ }
    const p = local(e); ptr = { x: p.x, y: p.y, down: true, at: now(), sx: p.x, sy: p.y }; lastAct = now();
    if (cur === 'snack' && st.phase === 'want' && !st.fly) { const t = st.tray.find(t => Math.hypot(t.x - p.x, trayY() - p.y) < 34); if (t) st.drag = { t, x: p.x, y: p.y }; }
    if (cur === 'bows' && st.phase === 'dress') placeBow(p);
  }
  function move(e) {
    if (!st) return; const p = local(e);
    const was = ptr || { x: p.x, y: p.y }, d = Math.hypot(p.x - was.x, p.y - was.y);
    ptr = Object.assign(ptr || {}, { x: p.x, y: p.y });
    if (!ptr.down) return;
    lastAct = now();
    if (cur === 'bath' && st.phase === 'scrub') {
      for (const m of st.mud) if (m.left > 0 && Math.hypot(m.x - p.x, m.y - p.y) < m.r + 22) {
        m.left -= d / 140; if (Math.random() < 0.5) bubbles.push({ x: p.x + rnd(-14, 14), y: p.y + rnd(-10, 10), r: rnd(4, 10), vy: rnd(-30, -10), life: rnd(1.5, 3) });
        if (m.left <= 0) { m.left = 0; snd.pop(); for (let i = 0; i < 6; i++) bubbles.push({ x: m.x + rnd(-12, 12), y: m.y + rnd(-8, 8), r: rnd(5, 11), vy: rnd(-40, -10), life: rnd(2, 3.5) }); }
      }
      if (st.mud.every(m => m.left <= 0)) { st.phase = 'rinse'; say('Bubbles everywhere! Now press and hold to rinse.'); }
    } else if (cur === 'brush' && st.phase === 'brush') {
      for (const k of st.knots) if (k.left > 0 && Math.hypot(k.x - p.x, k.y - p.y) < 30) {
        k.left -= d / 140; if (Math.random() < 0.4) sparkles.push({ x: p.x + rnd(-10, 10), y: p.y + rnd(-10, 10), life: 0.7, t: 0 });
        if (k.left <= 0) { k.left = 0; snd.chime(st.knots.filter(q => q.left <= 0).length); for (let i = 0; i < 8; i++) sparkles.push({ x: k.x + rnd(-16, 16), y: k.y + rnd(-14, 14), life: rnd(0.6, 1.2), t: 0 }); }
      }
      if (st.knots.every(k => k.left <= 0)) { st.phase = 'shine'; st.shine = 0; say('So soft and shiny!'); }
    } else if (cur === 'snack' && st.drag) { st.drag.x = p.x; st.drag.y = p.y; }
  }
  function up(e) {
    if (!st || !ptr) return; const p = local(e);
    if (cur === 'snack' && st.phase === 'want') {
      if (st.drag) { const t = st.drag.t, moved = Math.hypot(p.x - ptr.sx, p.y - ptr.sy) > 12; if (!moved || Math.hypot(p.x - mouth.x, p.y - mouth.y) < 70) offer(t.f, st.drag.x, st.drag.y); st.drag = null; }
    }
    ptr.down = false;
    if (e.pointerType && e.pointerType !== 'mouse') ptr = null;                         // (a finger lifted is gone: no see-through bow left where it was)
  }
  const trayY = () => H - 30;
  /** A food to the pony: it flies to the mouth, then is eaten (the right one) or turned down (the wrong one). */
  function offer(f, x, y) { st.fly = { f, x, y, t: 0 }; }
  function landed(f) {
    if (f.id === st.want.id) {
      st.eaten.push(f); st.chomp = 0.9; snd.munch();
      say(`${COUNT[st.eaten.length - 1] || ''} Yum!`);
      for (let i = 0; i < 10; i++) sparkles.push({ x: mouth.x + rnd(-10, 10), y: mouth.y + rnd(-6, 10), life: rnd(0.4, 0.9), t: 0, crumb: true });
      if (st.eaten.length >= 3) setTimeout(finish, 900);
      else { let next; do next = FOODS[Math.floor(Math.random() * FOODS.length)]; while (next.id === st.want.id && Math.random() < 0.7); st.want = next; setTimeout(() => { if (st && st.phase === 'want') say(`Now ${nameOf(pony)} wants ${art(st.want.name)}!`); }, 1100); }
    } else { st.shake = 0.8; snd.no(); say(`Not that one! ${nameOf(pony)} wants ${art(st.want.name)}.`); }
  }
  function placeBow(p) {
    const hit = st.list.findIndex(b => Math.hypot(b.x - p.x, b.y - p.y) < 20);
    if (hit >= 0) { st.list.splice(hit, 1); snd.pop(); saveBows(); render(); return; }
    if (!onPony(p.x, p.y) && !onPony(p.x, p.y + 8)) { return; }
    if (st.list.length >= 6) { say('That is lots of bows! Tap one to take it off.'); return; }
    st.list.push({ x: Math.round(p.x), y: Math.round(p.y), color: bowPick.color, kind: bowPick.kind }); snd.chime(st.list.length);
    for (let i = 0; i < 6; i++) sparkles.push({ x: p.x + rnd(-12, 12), y: p.y + rnd(-12, 12), life: 0.7, t: 0 });
    saveBows(); render();
    if (st.list.length === 2) say('So pretty! Press the big tick when you are done.');
  }
  const S = PH / 70;                                                                 // renderAnimalPortrait's scale: the pony's own pixels -> picture pixels
  const toLocal = (x, y) => ({ x: Math.round(((x - box.ox) / K - (PW / 2 - 2 * S)) / S), y: Math.round(((y - box.oy) / K - (PH - 6 * S)) / S) });
  const toStageXY = (x, y) => ({ x: box.ox + (x * S + PW / 2 - 2 * S) * K, y: box.oy + (y * S + PH - 6 * S) * K });
  /** The pony's bows from the server (in its own pixels) as stage points. */
  function loadBows(a) { return (Array.isArray(a.bows) ? a.bows : []).map(([x, y, c, k]) => Object.assign(toStageXY(x, y), { color: CareGames.COLORS[c] || CareGames.COLORS[0], kind: CareGames.KINDS[k] || 'bow' })); }
  let saveTimer = 0;
  /** Send the bows to the server (a moment after the last change), so the pony wears them in the world. */
  function saveBows() { clearTimeout(saveTimer); const id = pony.id, list = worn.map(b => { const q = toLocal(b.x, b.y); return [q.x, q.y, Math.max(0, CareGames.COLORS.indexOf(b.color)), Math.max(0, CareGames.KINDS.indexOf(b.kind))]; }); saveTimer = setTimeout(() => { if (game && game.ponyBows) game.ponyBows(id, list); }, 300); }

  /* ---- drawing (one frame) ---- */
  let tgt = null;                                                                     // (drawing a bow into the world instead of the stage)
  function px(x, y, w, h, c) { const g = tgt || ctx; g.fillStyle = c; g.fillRect(Math.round(x), Math.round(y), w, h); }
  function drawBow(b, s = 1) {
    const x = Math.round(b.x), y = Math.round(b.y), P = 3 * s, c = b.color, dk = shade(c, 0.7);
    if (b.kind === 'star') {
      const rows = [[0, 0], [-1, 1], [-4, 4], [-3, 3], [-2, 2], [-3, 3], [-4, -2, 2, 4]];
      rows.forEach((r, i) => { for (let k = 0; k < r.length; k += 2) { px(x + (r[k] - 1) * P, y + (i - 3) * P, (r[k + 1] - r[k] + 3) * P, P, '#3a2a1a'); } });
      rows.forEach((r, i) => { for (let k = 0; k < r.length; k += 2) px(x + r[k] * P, y + (i - 3) * P, (r[k + 1] - r[k] + 1) * P, P, i < 3 ? c : dk); });
      return;
    }
    if (b.kind === 'flower') {
      for (const [dx, dy] of [[-2, 0], [2, 0], [0, -2], [0, 2]]) { px(x + (dx - 1.5) * P, y + (dy - 1.5) * P, 3 * P, 3 * P, '#3a2a1a'); }
      for (const [dx, dy] of [[-2, 0], [2, 0], [0, -2], [0, 2]]) px(x + (dx - 1) * P, y + (dy - 1) * P, 2 * P, 2 * P, c);
      px(x - P, y - P, 2 * P, 2 * P, '#ffe14d'); return;
    }
    const BOW = ['DD.....DD', 'DCD...DCD', 'DCWDKDCCD', 'DCCKKKCCD', 'DCCDKDCCD', 'DCD.T.DCD', 'DD.T.T.DD', '...T.T...', '..T...T..'];   // a ribbon bow, in cells
    const cols = { D: dk, C: c, W: '#ffffff', K: dk, T: dk }, x0 = x - 4.5 * P, y0 = y - 3.5 * P;
    BOW.forEach((row, r) => [...row].forEach((ch, q) => { if (ch !== '.') px(x0 + (q - 0.5) * P, y0 + (r - 0.5) * P, 2 * P, 2 * P, '#3a2a1a'); }));   // the outline: every cell, a little bigger, in brown
    BOW.forEach((row, r) => [...row].forEach((ch, q) => { if (ch !== '.') px(x0 + q * P, y0 + r * P, P, P, cols[ch]); }));
  }
  /** The pixel brush with its bristles at (x, y). */
  function drawBrush(x, y, a) { const P = 3; ctx.globalAlpha = a; BRUSH.forEach((row, r) => [...row].forEach((ch, q) => { if (ch !== '.') px(x + (q - 7) * P, y + (r - 3) * P, P, P, BRUSH_COL[ch]); })); ctx.globalAlpha = 1; }

  /* ---- hints: rings round what to touch, a bouncing arrow, and a see-through hand (or sponge, or brush) showing how, once the child has
   *      stopped for a moment ---- */
  let lastAct = 0;
  const idle = () => now() - lastAct > 1300;
  function ring(x, y, r, T, strong) {
    const k = (Math.sin(T * 5) + 1) / 2;
    ctx.save(); ctx.globalAlpha = strong ? 1 : 0.45; ctx.setLineDash([8, 6]); ctx.lineDashOffset = -T * 30;
    ctx.lineWidth = strong ? 6 : 4; ctx.strokeStyle = 'rgba(255,255,255,.95)'; ctx.beginPath(); ctx.arc(x, y, r + k * 5, 0, 6.283); ctx.stroke();
    ctx.lineWidth = 3; ctx.strokeStyle = '#ffb800'; ctx.stroke(); ctx.restore();
  }
  const ARROW = ['..XXX..', '..XXX..', '..XXX..', 'XXXXXXX', '.XXXXX.', '..XXX..', '...X...'];
  /** A chunky pink arrow bouncing towards (x, y): from above, or from below when the spot is near the top. */
  function arrow(x, y, T, gap = 18) {
    const P = 5, up = y - gap - 7 * P - 10 < 0, b = Math.abs(Math.sin(T * 5)) * 8, tipY = up ? y + gap + b : y - gap - b;
    const cell = (q, r) => ({ x: x + (q - 3) * P, y: up ? tipY + (6 - r) * P : tipY - (6 - r) * P - P });
    ARROW.forEach((row, r) => [...row].forEach((ch, q) => { if (ch === 'X') { const c = cell(q, r); px(c.x - 3, c.y - 3, P + 6, P + 6, '#ffffff'); } }));
    ARROW.forEach((row, r) => [...row].forEach((ch, q) => { if (ch === 'X') { const c = cell(q, r); px(c.x, c.y, P, P, q <= 2 && r < 4 ? '#ffd0e6' : '#ff4f9a'); } }));
  }
  /** The pointing hand, see-through, with its fingertip at (x, y). */
  const hand = (x, y, a = 0.75) => { ctx.globalAlpha = a; emoji('\u{1F446}', x + 4, y + 18, 34); ctx.globalAlpha = 1; };
  /** A dotted path of marching dots from a to b over a hump, with an arrowhead at b (food to the mouth). */
  function path(ax, ay, bx, by, T) {
    const cx = (ax + bx) / 2, cy = Math.min(ay, by) - 70, at = k => ({ x: (1 - k) * (1 - k) * ax + 2 * (1 - k) * k * cx + k * k * bx, y: (1 - k) * (1 - k) * ay + 2 * (1 - k) * k * cy + k * k * by });
    const off = (T * 0.6) % (1 / 14);
    for (let k = off; k < 0.88; k += 1 / 14) { const p = at(k); px(p.x - 6, p.y - 6, 12, 12, '#ffffff'); px(p.x - 4, p.y - 4, 8, 8, '#ff4f9a'); }
    const p1 = at(0.86), p2 = at(1), ang = Math.atan2(p2.y - p1.y, p2.x - p1.x);
    ctx.save(); ctx.translate(p2.x, p2.y); ctx.rotate(ang); ctx.beginPath(); ctx.moveTo(6, 0); ctx.lineTo(-18, -14); ctx.lineTo(-18, 14); ctx.closePath();
    ctx.lineWidth = 4; ctx.strokeStyle = '#ffffff'; ctx.stroke(); ctx.fillStyle = '#ff4f9a'; ctx.fill(); ctx.restore();
    return at;
  }
  function drawHints(T) {
    if (!st || !cur || st.phase === 'done') return;
    const quiet = idle() && !(ptr && ptr.down);
    if (cur === 'bath' && st.phase === 'scrub') {
      const left = st.mud.filter(m => m.left > 0), m = left[0]; left.forEach(q => ring(q.x, q.y, q.r + 8, T, q === m));
      if (m && quiet) { arrow(m.x, m.y, T, m.r + 16); ctx.globalAlpha = 0.7; emoji('\u{1F9FD}', m.x + Math.sin(T * 9) * 16, m.y, 34); ctx.globalAlpha = 1; }
    } else if (cur === 'bath' && st.phase === 'rinse' && !(ptr && ptr.down)) {
      const cx = (box.x0 + box.x1) / 2, cy = (box.y0 + box.y1) / 2;
      ring(cx, cy, 34, T, true); if (quiet) { arrow(cx, cy, T, 44); const push = (Math.sin(T * 4) + 1) / 2; hand(cx, cy + push * 6, 0.6 + push * 0.3); }
    } else if (cur === 'brush' && st.phase === 'brush') {
      const left = st.knots.filter(k => k.left > 0), k = left[0]; left.forEach(q => ring(q.x, q.y, 24, T, q === k));
      if (k && quiet) { arrow(k.x, k.y, T, 32); drawBrush(k.x + Math.sin(T * 8) * 14, k.y + Math.cos(T * 8) * 4, 0.7); }
    } else if (cur === 'snack' && st.phase === 'want' && !st.drag && !st.fly) {
      const t = st.tray.find(q => q.f.id === st.want.id); if (!t) return;
      ring(t.x, trayY(), 28, T, true);
      if (quiet) { const at = path(t.x, trayY() - 30, mouth.x + 8, mouth.y, T); ring(mouth.x, mouth.y, 20, T, false); const k = (T * 0.5) % 1, p = at(k); hand(p.x, p.y, 0.4 + 0.4 * Math.sin(k * Math.PI)); }
    } else if (cur === 'bows' && st.phase === 'dress' && !st.list.length) {
      if (!st.hintAt) st.hintAt = spots(1, 0.55, 0.85, 0.05, 0.35)[0] || { x: (box.x0 + box.x1) / 2, y: (box.y0 + box.y1) / 2 };
      const h = st.hintAt; ring(h.x, h.y, 22, T, true); if (quiet) { arrow(h.x, h.y, T, 30); const tap = (Math.sin(T * 5) + 1) / 2; hand(h.x, h.y + tap * 5, 0.5 + tap * 0.4); }
    }
  }
  function shade(hex, k) { const n = parseInt(hex.slice(1), 16); const r = Math.round(((n >> 16) & 255) * k), g = Math.round(((n >> 8) & 255) * k), b = Math.round((n & 255) * k); return `rgb(${r},${g},${b})`; }
  function emoji(e, x, y, size) { ctx.font = `${size}px "Apple Color Emoji","Segoe UI Emoji","Noto Color Emoji",sans-serif`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText(e, x, y); }
  function mudBlob(m) {
    if (m.left <= 0) return;
    const a = Math.min(1, m.left * 1.4), P = 4;
    ctx.globalAlpha = a;
    for (let i = 0; i < 9; i++) { const ang = m.seed + i * 0.7, rr = m.r * (0.4 + 0.6 * ((Math.sin(m.seed * 3 + i * 1.9) + 1) / 2)) * (0.5 + m.left * 0.5); const bx = m.x + Math.cos(ang) * rr * 0.6, by = m.y + Math.sin(ang) * rr * 0.45; px(Math.round(bx / P) * P - P * 2, Math.round(by / P) * P - P * 2, P * 4, P * 3, i % 3 ? '#7a5230' : '#5e3d22'); }
    px(Math.round(m.x / P) * P - P, Math.round(m.y / P) * P - P * 2, P * 2, P, '#9a6c42');
    ctx.globalAlpha = 1;
  }
  function knot(k, t) {
    if (k.left <= 0) return;
    const s = 0.4 + 0.6 * k.left, wig = Math.sin(t * 8 + k.seed) * 1.5;
    ctx.strokeStyle = '#3a2a1a'; ctx.lineWidth = 6; ctx.lineCap = 'round'; ctx.lineJoin = 'round'; ctx.beginPath();
    for (let i = 0; i <= 28; i++) { const a = i / 28 * Math.PI * 5 + k.seed, r = (3 + i * 0.6) * s * (1 + 0.35 * Math.sin(i * 2.1 + k.seed)); const x = k.x + Math.cos(a) * r + wig, y = k.y + Math.sin(a) * r * 0.8; i ? ctx.lineTo(x, y) : ctx.moveTo(x, y); }
    ctx.stroke(); const [r, g, b] = k.col || [140, 110, 160]; ctx.strokeStyle = `rgb(${r * 0.72 | 0},${g * 0.72 | 0},${b * 0.72 | 0})`; ctx.lineWidth = 3; ctx.stroke();
  }
  function frame() {
    raf = 0; if (!panel || panel.style.display === 'none') return;
    const t = now(), dt = Math.min(0.05, (t - (lastT || t)) / 1000); lastT = t;
    const T = t / 1000;
    ctx.clearRect(0, 0, W, H);
    const bg = ctx.createLinearGradient(0, 0, 0, H); bg.addColorStop(0, cur === 'bath' ? '#d8f0ff' : '#fff1f7'); bg.addColorStop(1, cur === 'bath' ? '#b8e2fa' : '#ffe0ec');
    ctx.fillStyle = bg; ctx.fillRect(0, 0, W, H);
    ctx.fillStyle = cur === 'bath' ? 'rgba(255,255,255,.6)' : 'rgba(120,200,110,.35)'; ctx.beginPath(); ctx.ellipse(W / 2, H - 22, 190, 22, 0, 0, 6.283); ctx.fill();   // a tub's water or a patch of grass
    if (!st) { requestAnimationFrame(frame); return; }
    let bob = 0, sway = 0;
    if (cur === 'snack') { if (st.chomp > 0) { st.chomp -= dt; bob = Math.abs(Math.sin(st.chomp * 18)) * 4; } if (st.shake > 0) { st.shake -= dt; sway = Math.sin(st.shake * 30) * 5; } }
    if (st.phase === 'done') bob = Math.abs(Math.sin(T * 7)) * 6;
    ctx.imageSmoothingEnabled = false;
    if (pic) ctx.drawImage(pic, box.ox + sway, box.oy - bob, PW * K, PH * K);
    ctx.save(); ctx.translate(sway, -bob);
    if (cur === 'bath') st.mud && st.mud.forEach(mudBlob);
    if (cur === 'brush') st.knots && st.knots.forEach(k => knot(k, T));
    worn.forEach(b => drawBow(b));
    ctx.restore();
    if (cur === 'brush' && st.phase === 'shine') {                                       // a white shine sweeps over the pony, then it is done
      st.shine += dt * 1.3; const sx = box.x0 - 60 + (box.x1 - box.x0 + 120) * st.shine;
      ctx.save(); ctx.beginPath(); ctx.rect(box.x0, box.y0, box.x1 - box.x0, box.y1 - box.y0); ctx.clip();
      ctx.globalAlpha = 0.55; ctx.fillStyle = '#ffffff'; ctx.beginPath(); ctx.moveTo(sx, box.y0); ctx.lineTo(sx + 24, box.y0); ctx.lineTo(sx - 16, box.y1); ctx.lineTo(sx - 40, box.y1); ctx.fill(); ctx.restore(); ctx.globalAlpha = 1;
      if (st.shine >= 1) finish();
    }
    if (cur === 'bath' && st.phase === 'rinse') {                                        // the shower: hold to rinse
      emoji('\u{1F6BF}', W / 2 + 40, 28, 40);
      if (ptr && ptr.down) { st.rinse += dt / 2.2; for (let i = 0; i < 4; i++) drops.push({ x: rnd(box.x0, box.x1), y: 40, vy: rnd(380, 520), life: 1 }); for (const b of bubbles) b.life -= dt * 2; }
      ctx.fillStyle = '#fff'; ctx.fillRect(W / 2 - 80, 56, 160, 12); ctx.fillStyle = '#4dafff'; ctx.fillRect(W / 2 - 78, 58, 156 * Math.min(1, st.rinse), 8);
      if (st.rinse >= 1) { st.phase = 'sparkle'; for (let i = 0; i < 24; i++) sparkles.push({ x: rnd(box.x0, box.x1), y: rnd(box.y0, box.y1), life: rnd(0.8, 1.6), t: 0 }); setTimeout(finish, 700); }
    }
    for (let i = drops.length - 1; i >= 0; i--) { const d = drops[i]; d.y += d.vy * dt; d.life -= dt; if (d.y > H - 20 || d.life <= 0) { drops.splice(i, 1); continue; } px(d.x, d.y, 3, 8, '#4dafff'); px(d.x, d.y, 2, 3, '#d8f0ff'); }
    for (let i = bubbles.length - 1; i >= 0; i--) {
      const b = bubbles[i]; b.y += b.vy * dt; b.life -= dt; if (b.life <= 0) { bubbles.splice(i, 1); continue; }
      ctx.globalAlpha = Math.min(1, b.life); ctx.fillStyle = 'rgba(255,255,255,.65)'; ctx.strokeStyle = 'rgba(120,180,230,.9)'; ctx.lineWidth = 1.5;
      ctx.beginPath(); ctx.arc(b.x, b.y, b.r, 0, 6.283); ctx.fill(); ctx.stroke(); px(b.x - b.r * 0.45, b.y - b.r * 0.5, 3, 3, '#ffffff'); ctx.globalAlpha = 1;
    }
    for (let i = sparkles.length - 1; i >= 0; i--) {
      const s = sparkles[i]; s.t += dt; if (s.t >= s.life) { sparkles.splice(i, 1); continue; }
      const k = 1 - s.t / s.life, P = 2;
      if (s.crumb) { px(s.x, s.y + s.t * 40, 3, 3, '#c98a3a'); continue; }
      ctx.globalAlpha = k; px(s.x - P * 2, s.y, P * 5, P, '#fff6a0'); px(s.x, s.y - P * 2, P, P * 5, '#fff6a0'); px(s.x, s.y, P, P, '#ffffff'); ctx.globalAlpha = 1;
    }
    if (cur === 'snack') drawSnack(T, dt, bob, sway);
    drawHints(T);
    if (cur === 'bath' && st.phase === 'scrub' && ptr) emoji('\u{1F9FD}', ptr.x, ptr.y, 34);
    if (cur === 'brush' && st.phase === 'brush' && ptr) drawBrush(ptr.x, ptr.y, 1);
    if (cur === 'bows' && ptr && !ptr.down) { ctx.globalAlpha = 0.5; drawBow({ x: ptr.x, y: ptr.y, color: bowPick.color, kind: bowPick.kind }); ctx.globalAlpha = 1; }
    for (let i = confetti.length - 1; i >= 0; i--) { const c = confetti[i]; c.vy += 500 * dt; c.x += c.vx * dt; c.y += c.vy * dt; c.r += dt * 8; c.life -= dt; if (c.life <= 0) { confetti.splice(i, 1); continue; } ctx.save(); ctx.translate(c.x, c.y); ctx.rotate(c.r); ctx.fillStyle = c.c; ctx.fillRect(-4, -2, 8, 4); ctx.restore(); }
    if (st.phase === 'done') { ctx.globalAlpha = Math.min(1, (t - st.doneAt) / 300); emoji('\u2B50', W / 2, 60 + Math.sin(T * 4) * 4, 54); ctx.globalAlpha = 1; }
    raf = requestAnimationFrame(frame);
  }
  function drawSnack(T, dt, bob, sway) {
    // the thought bubble with the food it wants
    if (st.phase === 'want' || st.phase === 'done') {
      const bx = Math.min(W - 60, head.x + 60), by = Math.max(54, head.y - 50);
      ctx.fillStyle = '#ffffff'; ctx.strokeStyle = '#e0b8cc'; ctx.lineWidth = 3;
      ctx.beginPath(); ctx.arc(bx, by, 36, 0, 6.283); ctx.fill(); ctx.stroke();
      ctx.beginPath(); ctx.arc(bx - 34, by + 38, 9, 0, 6.283); ctx.fill(); ctx.stroke(); ctx.beginPath(); ctx.arc(bx - 48, by + 52, 5, 0, 6.283); ctx.fill(); ctx.stroke();
      if (st.phase === 'want') emoji(st.want.e, bx, by + 2 + Math.sin(T * 3) * 2, 40);
    }
    // three plates: what it has eaten
    for (let i = 0; i < 3; i++) { const x = 34 + i * 50, y = 34; ctx.fillStyle = '#fff'; ctx.strokeStyle = '#e0b8cc'; ctx.lineWidth = 3; ctx.beginPath(); ctx.arc(x, y, 20, 0, 6.283); ctx.fill(); ctx.stroke(); if (st.eaten[i]) emoji(st.eaten[i].e, x, y + 1, 26); else { ctx.fillStyle = '#e8d4de'; ctx.font = '900 18px sans-serif'; ctx.textAlign = 'center'; ctx.fillText(String(i + 1), x, y + 1); } }
    // the tray, the food in the hand, the food in the air
    ctx.fillStyle = 'rgba(255,255,255,.85)'; ctx.beginPath(); ctx.roundRect ? ctx.roundRect(30, trayY() - 30, W - 60, 56, 18) : ctx.rect(30, trayY() - 30, W - 60, 56); ctx.fill();
    for (const t of st.tray) if (!(st.drag && st.drag.t === t)) emoji(t.f.e, t.x, trayY() + Math.sin(T * 2 + t.x) * 1.5, 38);
    if (st.drag) emoji(st.drag.t.f.e, st.drag.x, st.drag.y, 46);
    if (st.fly) {
      const f = st.fly; f.t += dt * 2.6; const k = Math.min(1, f.t), x = f.x + (mouth.x - f.x) * k, y = f.y + (mouth.y - f.y) * k - Math.sin(k * Math.PI) * 50;
      emoji(f.f.e, x + sway, y - bob, 44 - k * 14);
      if (k >= 1) { const food = f.f; st.fly = null; landed(food); }
    }
  }

  /* ---- the window and the button ---- */
  function render() {
    if (!panel) return;
    const tabs = GAMES.map(g => `<button class="cgTab${g.id === cur ? ' on' : ''}${doneNow[g.id] ? ' done' : ''}" data-game="${g.id}"><span class="cgIcon">${g.icon || brushSvg}</span><span>${g.name}</span>${doneNow[g.id] ? '<i>\u2714</i>' : ''}</button>`).join('');
    const bowBar = cur === 'bows' ? `<div class="cgBows">${BOW_COLORS.map(c => `<button class="cgSw${c === bowPick.color ? ' on' : ''}" data-color="${c}" style="--c:${c}" aria-label="colour"></button>`).join('')}<span class="cgSep"></span>${BOW_KINDS.map(k => `<button class="cgKind${k.id === bowPick.kind ? ' on' : ''}" data-kind="${k.id}">${k.e}</button>`).join('')}<button class="cgDone" data-act="bowsDone"${st && st.list && st.list.length && st.phase !== 'done' ? '' : ' disabled'}>\u2714</button></div>` : '';
    const again = st && st.phase === 'done' ? `<button class="cgAgain" data-act="again">\u{1F504} Again!</button>` : '';
    panel.querySelector('.cgTabs').innerHTML = tabs;
    panel.querySelector('.cgUnder').innerHTML = bowBar + again;
    panel.querySelector('.cgName').textContent = nameOf(pony);
    panel.querySelector('.cgPick').hidden = !!cur;
    panel.classList.toggle('cgWait', !cur);                                              // (the game buttons glow until one is picked)
    const tick = panel.querySelector('.cgDone'); if (tick) tick.classList.toggle('cgGlow', !tick.disabled && st.list.length >= 2);
  }
  function choose(id) {
    cur = id; confetti = []; sparkles = []; bubbles = []; drops = []; ptr = null; lastAct = now() - 700;
    if (START[id]) START[id]();
    render(); if (!raf) raf = requestAnimationFrame(frame);
  }

  const api = {
    GAMES, FOODS,
    get isOpen() { return !!panel && panel.style.display !== 'none'; },
    attach(g) {
      game = g;
      btn = document.createElement('button'); btn.id = 'careBtn'; btn.hidden = true; btn.type = 'button';
      btn.innerHTML = '<span class="cbArt"></span><span class="cbText">\u{1F496} Care</span>';
      btn.addEventListener('click', e => { e.stopPropagation(); api.open(near); });
      document.body.appendChild(btn);
      panel = document.createElement('div'); panel.id = 'carePanel'; panel.style.display = 'none';
      panel.innerHTML = '<div class="cgHead"><span class="cgName"></span><button class="cgClose" aria-label="Close">\u2715</button></div><div class="cgTabs"></div>' +
        `<div class="cgStageWrap"><canvas class="cgStage" width="${W}" height="${H}"></canvas><div class="cgPick"><span class="cgPickArrow"></span> Pick a game!</div></div><div class="cgUnder"></div>`;
      document.body.appendChild(panel);
      stage = panel.querySelector('.cgStage'); ctx = stage.getContext('2d');
      stage.addEventListener('pointerdown', down); stage.addEventListener('pointermove', move); stage.addEventListener('pointerup', up); stage.addEventListener('pointercancel', up);
      stage.addEventListener('pointerleave', () => { if (ptr && !ptr.down) ptr = null; });
      panel.addEventListener('click', e => {
        if (e.target.closest('.cgClose')) { api.close(); return; }
        const tab = e.target.closest('[data-game]'); if (tab) { choose(tab.dataset.game); return; }
        const sw = e.target.closest('[data-color]'); if (sw) { bowPick.color = sw.dataset.color; render(); snd.pop(); return; }
        const kd = e.target.closest('[data-kind]'); if (kd) { bowPick.kind = kd.dataset.kind; render(); snd.pop(); return; }
        const act = e.target.closest('[data-act]'); if (!act) return;
        if (act.dataset.act === 'bowsDone') finish();
        if (act.dataset.act === 'again') choose(cur);
      });
      g.events.on('ponyCared', e => { if (e && e.id) sparkleUntil[e.id] = now() + 60000; });
      setInterval(() => api.tick(), 300);
    },
    /** The button: one of your ponies right beside you (and nothing else open). */
    tick() {
      if (!game || !btn || !game.local || !game.latestAnimals) return;
      const L = game.local; let best = null, bd = near ? 4.5 : 2.6;                       // (once shown it stays until you walk well away: no flicker as your pony trots about)
      for (const a of Object.values(game.latestAnimals())) {
        if (!a || a.owner !== game.myId || a.away || !AnimalDefs[a.type] || !AnimalDefs[a.type].pony) continue;
        const d = Math.hypot(a.x - L.x, a.y - L.y); if (d < bd) { bd = d; best = a; }
      }
      const busy = api.isOpen || (api.panels && api.panels.anyOpen()) || [...document.querySelectorAll('[id$="Panel"]:not([hidden]), #lobby:not([hidden])')].some(el => el.offsetParent !== null && el.getBoundingClientRect().width > 40);
      if (best && (!near || near.id !== best.id)) { const c = document.createElement('canvas'); c.width = 46; c.height = 40; try { renderAnimalPortrait(c, best.type, best.look); } catch (e) { /* (no picture) */ } const art = btn.querySelector('.cbArt'); art.innerHTML = ''; art.appendChild(c); }
      near = best;
      if (!best) { if (!api.goneAt) api.goneAt = now(); } else api.goneAt = 0;
      if (!best && near && now() - api.goneAt < 2500) best = near;                         // (a moment's grace before it hides)
      const moved = !api.lastPos || Math.hypot(L.x - api.lastPos.x, L.y - api.lastPos.y) > 0.05; api.lastPos = { x: L.x, y: L.y };
      if (moved) api.stillAt = now();
      const settled = now() - (api.stillAt || 0) > 1200;                                   // (it pops up only once you stop beside your pony, not as you walk past)
      btn.hidden = !best || busy || (typeof Quiet !== 'undefined' && Quiet.quest(game)) || (btn.hidden && !settled);
      if (!btn.hidden) {                                                                   // (with the touch stick down there, sit just above the item bar instead)
        const joy = document.getElementById('joyZone'), bar = document.getElementById('toolbar'), touch = joy && joy.offsetWidth && !document.getElementById('touchUI').hidden;
        const r = touch && bar && bar.getBoundingClientRect();
        if (r && r.width) { btn.style.left = Math.round(r.left) + 'px'; btn.style.bottom = Math.round(innerHeight - r.top + 8) + 'px'; } else { btn.style.left = btn.style.bottom = ''; }
      }
      if (api.isOpen && pony) { const a = game.latestAnimals()[pony.id]; if (!a || Math.hypot(a.x - L.x, a.y - L.y) > 6) api.close(); }
    },
    open(a) {
      if (!a || !panel) return;
      pony = a; doneNow = {}; cur = null; st = null;
      makePicture(a);
      worn = loadBows((game.latestAnimals && game.latestAnimals()[a.id]) || a); st = { phase: 'idle' };
      panel.style.display = ''; render(); lastT = 0;
      if (!raf) raf = requestAnimationFrame(frame);
      say(`Let's look after ${nameOf(a)}! Pick a game.`);
    },
    close() { if (panel) panel.style.display = 'none'; cur = null; st = null; },
    /** A pony's bows in the world (world px; called by AnimalSprite after it draws a pony). Seen from the side they sit where they were put
     *  (mirrored facing left); from the front or back they gather towards the middle. */
    drawWorldBows(c, animal, dir, sx, sy) {
      if (!Array.isArray(animal.bows) || !animal.bows.length) return;
      const P = 1.25 / 3, side = dir === 'left' ? -1 : dir === 'right' ? 1 : 0;
      tgt = c;
      try { for (const [x, y, ci, ki] of animal.bows) drawBow({ x: sx + (side ? side * x : x * 0.3), y: sy + y, color: CareGames.COLORS[ci] || CareGames.COLORS[0], kind: CareGames.KINDS[ki] || 'bow' }, P); }
      finally { tgt = null; }
    },
    /** Ponies you have just looked after sparkle in the world (world px; called from Effects.drawStrokes). */
    draw(c) {
      if (!game || !game.latestAnimals) return;
      const t = now();
      for (const id in sparkleUntil) {
        if (sparkleUntil[id] < t) { delete sparkleUntil[id]; continue; }
        const a = game.latestAnimals()[id]; if (!a) continue;
        const x = isoX(a.x, a.y), y = isoY(a.x, a.y), P = 2;
        for (let i = 0; i < 4; i++) {
          const k = ((t / 900) + i / 4) % 1, ang = i * 1.7 + Math.floor(t / 900 + i / 4) * 2.3, sx = x + Math.cos(ang) * 22, sy = y - 26 + Math.sin(ang) * 14 - k * 18;
          c.globalAlpha = Math.sin(k * Math.PI); c.fillStyle = '#fff6a0'; c.fillRect(Math.round(sx) - 2 * P, Math.round(sy), 5 * P, P); c.fillRect(Math.round(sx), Math.round(sy) - 2 * P, P, 5 * P);
          c.fillStyle = '#ffffff'; c.fillRect(Math.round(sx), Math.round(sy), P, P);
        }
        c.globalAlpha = 1;
      }
    }
  };
  return api;
})();
