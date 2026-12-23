'use strict';
/* CLIENT - what a town event looks like (shared/townEvents.js): its decorations round the spot, and what a pony holds while it is there
 * (a cone, a slice of pizza, a fishing rod, a trowel). The renderer asks EventSprites.items(event) for depth-sorted items and draws each with
 * EventSprites.draw; AnimalSprite draws a pony's prop with EventSprites.prop. */
const EventSprites = (() => {
  const PALETTE = {
    farm_day: ['#8fd17a', '#ffd54f', '#e8a04a', '#6fbf5f', '#fff1a8'],
    bunny_day: ['#ffffff', '#ffc4dc', '#ff9a3a', '#8fd17a', '#ffe3ef'],
    ice_cream_day: ['#ffc8dc', '#fff4e6', '#9fe0e6', '#c8a2f0', '#ffd6a5'],
    game_day: ['#ff4d4d', '#ffd54f', '#5fb6f0', '#8fd17a', '#ffffff'],
    fishing_day: ['#5fb6f0', '#ffffff', '#2f63b8', '#ffd54f', '#9fe0e6'],
    pizza_day: ['#e04a2a', '#ffffff', '#4caf50', '#ffd76a', '#e04a2a'],
    skating_day: ['#ffffff', '#9fe0e6', '#e04a4a', '#ffd54f', '#5fb6f0']
  };
  let cache = null;

  /** The decorations of an event: [{ kind: 'eventDeco', what, depth, gx, gy, ... }]. While the ponies set up they appear one by one. */
  function items(E) {
    const key = `${E.id}|${E.x}|${E.y}|${E.deco}|${E.phase}`;
    if (cache && cache.key === key) return cache.list;
    const cols = PALETTE[E.id] || PALETTE.game_day, R = (E.r || 4) + 0.3;
    const at = (x, y, what, extra) => Object.assign({ kind: 'eventDeco', what, ev: E.id, cols, depth: x + y, gx: isoX(x, y), gy: isoY(x, y) }, extra || {});
    const all = [];
    if (E.id !== 'fishing_day' && E.id !== 'game_day') {                                                   // bunting on four poles round the spot
      const n = Math.max(4, Math.round(R * Math.PI * 2 / 5));                                            // (a pole every five tiles or so: a big green gets a ring of them)
      const poles = Array.from({ length: n }, (_, i) => { const a = Math.PI / 4 + i * Math.PI * 2 / n; return [E.x + Math.cos(a) * R, E.y + Math.sin(a) * R]; });
      poles.forEach(([x, y], i) => { const [nx, ny] = poles[(i + 1) % n]; all.push(at(x, y, 'pole', { nx: isoX(nx, ny), ny: isoY(nx, ny), seed: i })); });
    }
    switch (E.id) {
      case 'farm_day':
        all.push(at(E.x - 1.6, E.y + 0.4, 'hay'), at(E.x + 0.4, E.y - 1.6, 'hay', { seed: 1 }), at(E.x + 1.4, E.y + 1.4, 'crates'), at(E.x, E.y, 'scarecrow'));
        break;
      case 'bunny_day':
        all.push(at(E.x, E.y, 'carrots'), at(E.x - 2, E.y + 1.2, 'burrow'), at(E.x + 1.6, E.y - 1.8, 'burrow', { seed: 1 }));
        break;
      case 'ice_cream_day':
        all.push(at(E.x, E.y, 'cart'), at(E.x - 2.2, E.y + 1.4, 'bench'), at(E.x + 1.4, E.y - 2.2, 'bench', { seed: 1 }));
        break;
      case 'pizza_day':
        all.push(at(E.x - 2.6, E.y - 2.6, 'oven'));
        for (let i = -2; i <= 2; i++) all.push(at(E.x + i * 0.8, E.y - i * 0.16, 'table', { seed: i + 2, end: i === -2 ? -1 : i === 2 ? 1 : 0 }));
        break;
      case 'game_day': {
        const half = Math.min(8, Math.max(2.5, (E.r || 4) - 0.6));
        all.push(at(E.x - half, E.y - 1.6, 'flag', { side: 'start' }), at(E.x + half, E.y - 1.6, 'flag', { side: 'finish' }));
        for (let i = 0; i < 6; i++) all.push(at(E.x - half, E.y - 1.4 + i * 0.6, 'line', { side: 'start' }), at(E.x + half, E.y - 1.4 + i * 0.6, 'line', { side: 'finish' }));
        all.push(at(E.x, E.y + 2.9, 'podium'));
        break;
      }
      case 'fishing_day':
        all.push(at(E.x, E.y, 'sign'), at(E.x + 0.8, E.y + 0.4, 'bucket'));
        break;
      case 'skating_day': {                                                                                 // the rink lies flat under everything round it
        const r = E.rink || R * 0.7, pts = [];
        for (let i = 0; i < 40; i++) { const a = i / 40 * Math.PI * 2; pts.push([isoX(E.x + Math.cos(a) * r, E.y + Math.sin(a) * r) - isoX(E.x, E.y), isoY(E.x + Math.cos(a) * r, E.y + Math.sin(a) * r) - isoY(E.x, E.y)]); }
        all.push(Object.assign(at(E.x, E.y, 'rink', { pts }), { depth: E.x + E.y - r * 2 - 2 }));
        const o = r + 1.2;
        all.push(at(E.x + o * 0.7, E.y - o * 0.7, 'cocoa'), at(E.x - o * 0.7, E.y + o * 0.7, 'snowpony'), at(E.x - o, E.y - 0.3, 'bench'), at(E.x + 0.3, E.y + o, 'bench', { seed: 1 }));
        break;
      }
    }
    const list = all.slice(0, E.phase === 'party' ? all.length : Math.max(1, Math.ceil((E.deco || 0) * all.length)));
    cache = { key, list };
    return list;
  }

  /** One decoration. */
  function draw(c, d, now) {
    const x = d.gx, y = d.gy, cols = d.cols;
    if (typeof c.cut === 'function') c.cut();
    const shadow = (w, h = w * 0.35) => { c.fillStyle = 'rgba(0,0,0,.18)'; c.beginPath(); c.ellipse(x, y, w, h, 0, 0, Math.PI * 2); c.fill(); };
    switch (d.what) {
      case 'pole': {
        shadow(5);
        c.fillStyle = '#7a4f2c'; c.fillRect(x - 1.5, y - 38, 3, 38); c.fillStyle = cols[1]; c.beginPath(); c.arc(x, y - 39, 2.5, 0, Math.PI * 2); c.fill();
        const x2 = d.nx, y2 = d.ny - 36, x1 = x, y1 = y - 36, mx = (x1 + x2) / 2, my = (y1 + y2) / 2 + 12;
        c.strokeStyle = '#ffffff'; c.lineWidth = 1; c.beginPath(); c.moveTo(x1, y1); c.quadraticCurveTo(mx, my, x2, y2); c.stroke();
        for (let i = 1; i < 12; i++) {
          const t = i / 12, px = (1 - t) * (1 - t) * x1 + 2 * (1 - t) * t * mx + t * t * x2, py = (1 - t) * (1 - t) * y1 + 2 * (1 - t) * t * my + t * t * y2, sw = Math.sin(now / 300 + i + d.seed) * 1.5;
          c.fillStyle = cols[(i + d.seed) % cols.length]; c.beginPath(); c.moveTo(px - 3, py); c.lineTo(px + 3, py); c.lineTo(px + sw, py + 6); c.closePath(); c.fill();
        }
        break;
      }
      case 'hay':
        shadow(14);
        c.fillStyle = '#d9b44a'; c.fillRect(x - 12, y - 14, 24, 13); c.fillStyle = '#f2d46a'; c.fillRect(x - 12, y - 14, 24, 3);
        c.fillStyle = '#b08a2e'; c.fillRect(x - 12, y - 4, 24, 3); c.fillStyle = '#8a5a32'; c.fillRect(x - 5, y - 14, 2, 13); c.fillRect(x + 4, y - 14, 2, 13);
        break;
      case 'crates':
        shadow(14);
        for (const [ox, col] of [[-7, '#e8572a'], [6, '#8fd17a']]) {
          c.fillStyle = '#a8763f'; c.fillRect(x + ox - 6, y - 10, 12, 9); c.fillStyle = '#7a5230'; c.fillRect(x + ox - 6, y - 4, 12, 1.5);
          c.fillStyle = col; for (let i = 0; i < 3; i++) { c.beginPath(); c.arc(x + ox - 3.5 + i * 3.5, y - 11, 2.2, 0, Math.PI * 2); c.fill(); }
        }
        break;
      case 'scarecrow':
        shadow(8);
        c.fillStyle = '#7a4f2c'; c.fillRect(x - 1, y - 34, 2, 34); c.fillRect(x - 11, y - 26, 22, 2);
        c.fillStyle = '#5fb6f0'; c.fillRect(x - 6, y - 28, 12, 11); c.fillStyle = '#e8572a'; c.fillRect(x - 6, y - 18, 12, 2);
        c.fillStyle = '#f2d29a'; c.beginPath(); c.arc(x, y - 33, 4.5, 0, Math.PI * 2); c.fill();
        c.fillStyle = '#c8863a'; c.fillRect(x - 7, y - 38, 14, 2); c.fillRect(x - 4, y - 42, 8, 4);
        c.fillStyle = '#d9b44a'; for (const s of [-1, 1]) c.fillRect(x + s * 11 - 1, y - 27, 2, 4);
        break;
      case 'carrots':
        shadow(12);
        c.fillStyle = '#a8763f'; c.beginPath(); c.ellipse(x, y - 6, 11, 6, 0, 0, Math.PI * 2); c.fill(); c.fillStyle = '#7a5230'; c.fillRect(x - 11, y - 7, 22, 2);
        for (let i = 0; i < 5; i++) { const cx = x - 7 + i * 3.5; c.fillStyle = '#ff9a3a'; c.beginPath(); c.moveTo(cx - 1.5, y - 9); c.lineTo(cx + 1.5, y - 9); c.lineTo(cx, y - 2); c.fill(); c.fillStyle = '#6fbf5f'; c.fillRect(cx - 1, y - 13, 2, 4); }
        break;
      case 'burrow':
        c.fillStyle = '#7a5a3a'; c.beginPath(); c.ellipse(x, y, 9, 4, 0, 0, Math.PI * 2); c.fill(); c.fillStyle = '#2a1c10'; c.beginPath(); c.ellipse(x, y, 5.5, 2.4, 0, 0, Math.PI * 2); c.fill();
        break;
      case 'cart': {
        shadow(18);
        c.fillStyle = '#4a4a5a'; for (const s of [-1, 1]) { c.beginPath(); c.arc(x + s * 10, y - 4, 4, 0, Math.PI * 2); c.fill(); }
        c.fillStyle = '#fff4e6'; c.fillRect(x - 15, y - 20, 30, 14); c.fillStyle = cols[0]; for (let i = 0; i < 5; i++) c.fillRect(x - 15 + i * 6, y - 20, 3, 14);
        c.fillStyle = '#8a5a32'; c.fillRect(x - 1, y - 46, 2, 26);
        for (let i = 0; i < 6; i++) { c.fillStyle = i % 2 ? '#ffffff' : cols[0]; c.beginPath(); c.moveTo(x, y - 52); c.lineTo(x - 22 + i * 7.3, y - 40); c.lineTo(x - 22 + (i + 1) * 7.3, y - 40); c.closePath(); c.fill(); }
        for (let i = 0; i < 3; i++) { c.fillStyle = cols[i + 1]; c.beginPath(); c.arc(x - 8 + i * 8, y - 23, 3, 0, Math.PI * 2); c.fill(); }   // scoops on the counter
        break;
      }
      case 'bench':
        shadow(12);
        c.fillStyle = '#a8763f'; c.fillRect(x - 12, y - 9, 24, 3); c.fillRect(x - 12, y - 15, 24, 2); c.fillStyle = '#7a5230'; c.fillRect(x - 10, y - 9, 2, 8); c.fillRect(x + 8, y - 9, 2, 8);
        break;
      case 'oven': {
        shadow(16);
        c.fillStyle = '#b5482e'; c.beginPath(); c.ellipse(x, y - 12, 16, 15, 0, Math.PI, 0); c.fill(); c.fillRect(x - 16, y - 12, 32, 10);
        c.fillStyle = '#8a3220'; for (let i = 0; i < 4; i++) c.fillRect(x - 16, y - 10 + i * 0, 32, 1);
        c.fillStyle = '#2a1410'; c.beginPath(); c.ellipse(x, y - 8, 7, 7, 0, Math.PI, 0); c.fill(); c.fillRect(x - 7, y - 8, 14, 5);
        const f = Math.sin(now / 90) > 0;                                                                   // the fire inside
        c.fillStyle = f ? '#ffd54f' : '#ff9a3a'; c.beginPath(); c.ellipse(x, y - 5, 4, 3 + (f ? 1 : 0), 0, 0, Math.PI * 2); c.fill();
        c.fillStyle = '#7a7a7a'; c.fillRect(x + 6, y - 34, 4, 8);
        c.fillStyle = 'rgba(220,220,220,.5)'; c.beginPath(); c.arc(x + 8 + Math.sin(now / 400) * 2, y - 38 - (now / 60 % 8), 3, 0, Math.PI * 2); c.fill();
        break;
      }
      case 'table': {
        c.fillStyle = 'rgba(0,0,0,.15)'; c.fillRect(x - 13, y - 1, 26, 4);
        c.fillStyle = '#8a5a32'; if (d.end) c.fillRect(x + d.end * 10 - 1, y - 10, 2, 10);
        c.fillStyle = '#ffffff'; c.beginPath(); c.moveTo(x - 13, y - 12); c.lineTo(x + 13, y - 15); c.lineTo(x + 13, y - 9); c.lineTo(x - 13, y - 6); c.fill();
        c.fillStyle = '#e04a2a'; for (let i = 0; i < 4; i++) c.fillRect(x - 13 + i * 6.5, y - 12 - i * 0.75, 3.2, 6);                 // the checked cloth
        c.fillStyle = '#f2c46a'; c.beginPath(); c.ellipse(x, y - 13, 7, 3, 0, 0, Math.PI * 2); c.fill();                           // a pizza
        c.fillStyle = '#ffd76a'; c.beginPath(); c.ellipse(x, y - 13.3, 5.6, 2.3, 0, 0, Math.PI * 2); c.fill();
        c.fillStyle = '#b0282e'; for (const [ox, oy] of [[-2.5, 0], [2, -0.6], [0, 0.8]]) { c.beginPath(); c.arc(x + ox, y - 13 + oy, 1, 0, Math.PI * 2); c.fill(); }
        break;
      }
      case 'flag': {
        shadow(4);
        c.fillStyle = '#7a4f2c'; c.fillRect(x - 1, y - 36, 2, 36);
        const wave = Math.sin(now / 200) * 2;
        if (d.side === 'finish') { for (let i = 0; i < 4; i++) for (let j = 0; j < 3; j++) { c.fillStyle = (i + j) % 2 ? '#ffffff' : '#1c1410'; c.fillRect(x + 1 + i * 4, y - 36 + j * 4 + (i ? wave * i / 4 : 0), 4, 4); } }
        else { c.fillStyle = '#4caf50'; c.beginPath(); c.moveTo(x + 1, y - 36); c.lineTo(x + 16, y - 31 + wave); c.lineTo(x + 1, y - 25); c.fill(); }
        break;
      }
      case 'line':
        c.fillStyle = d.side === 'finish' ? 'rgba(255,255,255,.85)' : 'rgba(255,255,255,.6)'; c.beginPath(); c.moveTo(x - 6, y - 3); c.lineTo(x + 6, y + 3); c.lineTo(x + 7, y + 2); c.lineTo(x - 5, y - 4); c.fill();
        break;
      case 'podium':
        shadow(18);
        for (const [ox, h, col, n] of [[-11, 8, '#c0c0c8', '2'], [0, 13, '#f2c94c', '1'], [11, 5, '#cd7f32', '3']]) {
          c.fillStyle = col; c.fillRect(x + ox - 5.5, y - h, 11, h); c.fillStyle = 'rgba(255,255,255,.35)'; c.fillRect(x + ox - 5.5, y - h, 11, 2);
          c.fillStyle = '#3a2a10'; c.font = 'bold 7px sans-serif'; c.textAlign = 'center'; c.fillText(n, x + ox, y - h + 8);
        }
        break;
      case 'sign':
        shadow(6);
        c.fillStyle = '#7a4f2c'; c.fillRect(x - 1, y - 26, 2, 26); c.fillStyle = '#c8a06a'; c.fillRect(x - 12, y - 32, 24, 12); c.fillStyle = '#8a6a3a'; c.fillRect(x - 12, y - 21, 24, 1.5);
        c.fillStyle = '#2f63b8'; c.beginPath(); c.ellipse(x - 1, y - 26, 6, 3, 0, 0, Math.PI * 2); c.fill(); c.beginPath(); c.moveTo(x + 4, y - 26); c.lineTo(x + 9, y - 29); c.lineTo(x + 9, y - 23); c.fill();
        c.fillStyle = '#ffffff'; c.fillRect(x - 4, y - 27, 1.5, 1.5);
        break;
      case 'rink': {
        const P = d.pts;
        c.fillStyle = '#f4f8fc'; c.beginPath(); P.forEach(([px, py], i) => { const s = 1.12; i ? c.lineTo(x + px * s, y + py * s) : c.moveTo(x + px * s, y + py * s); }); c.closePath(); c.fill();   // a rim of snow
        const grd = c.createLinearGradient(x - 60, y - 30, x + 60, y + 30); grd.addColorStop(0, '#d6f2fb'); grd.addColorStop(0.5, '#b4e2f2'); grd.addColorStop(1, '#cdeef9');
        c.fillStyle = grd; c.beginPath(); P.forEach(([px, py], i) => (i ? c.lineTo(x + px, y + py) : c.moveTo(x + px, y + py))); c.closePath(); c.fill();
        c.strokeStyle = 'rgba(255,255,255,.7)'; c.lineWidth = 1;                                           // skate marks and a shine
        for (let k = 0; k < 3; k++) { c.beginPath(); const s = 0.35 + k * 0.18; P.forEach(([px, py], i) => (i ? c.lineTo(x + px * s, y + py * s) : c.moveTo(x + px * s, y + py * s))); c.closePath(); c.stroke(); }
        c.fillStyle = 'rgba(255,255,255,.5)'; c.beginPath(); c.ellipse(x - 14, y - 6, 12, 3, -0.4, 0, Math.PI * 2); c.fill();
        break;
      }
      case 'cocoa': {
        shadow(16);
        c.fillStyle = '#8a5a32'; c.fillRect(x - 14, y - 16, 28, 14); c.fillStyle = '#6a4024'; c.fillRect(x - 14, y - 4, 28, 2);
        c.fillStyle = '#ffffff'; c.fillRect(x - 14, y - 16, 28, 3);
        c.fillStyle = '#7a4f2c'; c.fillRect(x - 13, y - 40, 2, 24); c.fillRect(x + 11, y - 40, 2, 24);
        for (let i = 0; i < 6; i++) { c.fillStyle = i % 2 ? '#ffffff' : '#e04a4a'; c.fillRect(x - 16 + i * 5.4, y - 44, 5.4, 6); }   // a striped awning
        for (let i = 0; i < 3; i++) { c.fillStyle = '#e04a4a'; c.fillRect(x - 9 + i * 7, y - 22, 5, 6); c.fillStyle = '#ffffff'; c.fillRect(x - 9 + i * 7, y - 20, 5, 1); }   // mugs on the counter
        c.fillStyle = 'rgba(230,230,240,.55)'; for (let i = 0; i < 3; i++) { c.beginPath(); c.arc(x - 6.5 + i * 7 + Math.sin(now / 300 + i) * 1.5, y - 25 - (now / 70 + i * 4) % 9, 1.6, 0, Math.PI * 2); c.fill(); }
        break;
      }
      case 'snowpony': {                                                                                    // a snow pony: body, head, carrot nose, scarf
        shadow(10);
        c.fillStyle = '#fbfdff'; c.beginPath(); c.ellipse(x, y - 8, 10, 8, 0, 0, Math.PI * 2); c.fill();
        c.beginPath(); c.ellipse(x + 6, y - 20, 6.5, 6, 0, 0, Math.PI * 2); c.fill();
        c.fillStyle = '#d8e4ee'; c.beginPath(); c.ellipse(x - 2, y - 5, 8, 4, 0, 0, Math.PI); c.fill();
        c.fillStyle = '#ff9a3a'; c.beginPath(); c.moveTo(x + 11, y - 21); c.lineTo(x + 17, y - 19.5); c.lineTo(x + 11, y - 18.5); c.fill();
        c.fillStyle = '#1c1410'; c.fillRect(x + 7, y - 23, 1.6, 1.6);
        c.fillStyle = '#e04a4a'; c.fillRect(x + 1, y - 15, 10, 2.5); c.fillRect(x + 1, y - 15, 2.5, 7);
        c.fillStyle = '#7a4f2c'; c.fillRect(x + 3, y - 28, 1.5, 4); c.fillRect(x + 8, y - 28, 1.5, 4);       // twig ears
        break;
      }
      case 'bucket':
        shadow(6);
        c.fillStyle = '#8a9aa8'; c.beginPath(); c.moveTo(x - 6, y - 10); c.lineTo(x + 6, y - 10); c.lineTo(x + 4.5, y - 1); c.lineTo(x - 4.5, y - 1); c.fill();
        c.fillStyle = '#5fb6f0'; c.beginPath(); c.ellipse(x, y - 10, 6, 2, 0, 0, Math.PI * 2); c.fill();
        c.fillStyle = '#c0c8d0'; c.beginPath(); c.moveTo(x - 2, y - 10); c.lineTo(x + 3, y - 14 + Math.sin(now / 150)); c.lineTo(x + 4, y - 10); c.fill();   // a tail flicking out of it
        break;
    }
  }

  /** What a pony holds at an event, by its head. dir: 'right' | 'left' | 'up' | 'down'; (sx, sy) is the pony's feet on screen. */
  function prop(c, act, dir, sx, sy, now, look, facing) {
    const side = dir === 'left' ? -1 : 1, hx = sx + (dir === 'up' || dir === 'down' ? 6 : side * 15), hy = sy - 22;
    if (act === 'cone') {
      c.fillStyle = '#d9a05a'; c.beginPath(); c.moveTo(hx - 3, hy - 2); c.lineTo(hx + 3, hy - 2); c.lineTo(hx, hy + 6); c.fill();
      c.fillStyle = '#ffc8dc'; c.beginPath(); c.arc(hx, hy - 4, 3.4, 0, Math.PI * 2); c.fill(); c.fillStyle = '#fff4e6'; c.beginPath(); c.arc(hx - 1, hy - 5, 1.2, 0, Math.PI * 2); c.fill();
    } else if (act === 'pizza') {
      c.fillStyle = '#c8863a'; c.beginPath(); c.moveTo(hx - 4, hy - 3); c.lineTo(hx + 4, hy - 4); c.lineTo(hx + side * 1, hy + 5); c.fill();
      c.fillStyle = '#ffd76a'; c.beginPath(); c.moveTo(hx - 3, hy - 2); c.lineTo(hx + 3, hy - 3); c.lineTo(hx + side * 1, hy + 3.5); c.fill();
      c.fillStyle = '#b0282e'; c.fillRect(hx - 1, hy - 1.5, 1.6, 1.6);
    } else if (act === 'fish') {                                                                             // a rod up from its mouth, the line down to a bobber
      const f = Number.isFinite(facing) ? facing : (side > 0 ? 0 : Math.PI), vx = (Math.cos(f) - Math.sin(f)) * 2, vy = Math.cos(f) + Math.sin(f), vl = Math.hypot(vx, vy) || 1;   // (the way it faces, on screen)
      const ux = vx / vl, uy = vy / vl, tipX = hx + ux * 14, tipY = hy - 18 + uy * 4, bob = Math.sin(now / 400) * 1.5, bx = sx + ux * 34, by = sy + uy * 18 - 2 + bob;
      c.strokeStyle = '#7a4f2c'; c.lineWidth = 1.6; c.beginPath(); c.moveTo(hx, hy); c.lineTo(tipX, tipY); c.stroke();
      c.strokeStyle = 'rgba(255,255,255,.75)'; c.lineWidth = 0.7; c.beginPath(); c.moveTo(tipX, tipY); c.quadraticCurveTo(bx, tipY + 6, bx, by); c.stroke();
      c.fillStyle = '#ff4d4d'; c.beginPath(); c.arc(bx, by, 1.8, 0, Math.PI * 2); c.fill(); c.fillStyle = '#ffffff'; c.fillRect(bx - 1.8, by - 0.5, 3.6, 0.8);
    } else if (act === 'skate' || act === 'cocoa') {                                                       // a scarf (its colour from the pony), and a mug on a break
      const k = (look && Array.isArray(look.mane) && look.mane[0]) || '#e04a4a', nx = sx + (dir === 'up' || dir === 'down' ? 0 : side * 9), ny = sy - 17, flap = Math.sin(now / 120) * 2;
      c.fillStyle = act === 'skate' ? '#e04a4a' : k; c.beginPath(); c.ellipse(nx, ny, 5, 2.4, 0, 0, Math.PI * 2); c.fill();
      c.fillStyle = '#ffffff'; c.fillRect(nx - 1, ny - 2, 2, 4);
      c.fillStyle = act === 'skate' ? '#e04a4a' : k; c.beginPath(); c.moveTo(nx - side * 2, ny); c.lineTo(nx - side * 11, ny - 2 + flap); c.lineTo(nx - side * 11, ny + 2 + flap); c.lineTo(nx - side * 2, ny + 3); c.fill();   // its end flies out behind
      if (act === 'skate') { c.fillStyle = '#c0c8d0'; c.fillRect(sx - 12, sy - 1, 9, 1.5); c.fillRect(sx + 3, sy - 1, 9, 1.5); }   // skate blades under its hooves
      else { c.fillStyle = '#e04a4a'; c.fillRect(hx - 2.5, hy - 2, 5, 6); c.fillStyle = '#7a4426'; c.fillRect(hx - 2.5, hy - 2, 5, 1.5); c.fillStyle = 'rgba(230,230,240,.6)'; c.beginPath(); c.arc(hx, hy - 5 - (now / 90 % 4), 1.3, 0, Math.PI * 2); c.fill(); }
    } else if (act === 'cupcake' || act === 'cake') {                                                       // party food (partyFun.js): a cupcake, a slice of cake
      if (act === 'cupcake') { c.fillStyle = '#ff8fbf'; c.beginPath(); c.moveTo(hx - 3, hy - 1); c.lineTo(hx + 3, hy - 1); c.lineTo(hx + 2.2, hy + 3); c.lineTo(hx - 2.2, hy + 3); c.fill(); c.fillStyle = '#ffd1e6'; c.beginPath(); c.ellipse(hx, hy - 2, 3.6, 2.4, 0, 0, Math.PI * 2); c.fill(); c.fillStyle = '#e0283a'; c.beginPath(); c.arc(hx, hy - 4.4, 1.1, 0, Math.PI * 2); c.fill(); }
      else { c.fillStyle = '#ffe3ef'; c.beginPath(); c.moveTo(hx - 4, hy + 2); c.lineTo(hx + 4, hy + 2); c.lineTo(hx + side * 4, hy - 4); c.fill(); c.fillStyle = '#ff6fa8'; c.fillRect(hx - 4, hy - 0.5, 8, 1.4); c.fillStyle = '#fff6fa'; c.beginPath(); c.moveTo(hx - 4, hy - 1); c.lineTo(hx + side * 4, hy - 5); c.lineTo(hx + side * 4, hy - 3.5); c.fill(); }
    } else if (act === 'punch') {
      c.fillStyle = 'rgba(220,235,245,.9)'; c.fillRect(hx - 2.5, hy - 3, 5, 6); c.fillStyle = '#ff6f9c'; c.fillRect(hx - 2.2, hy - 1.5, 4.4, 4.2); c.fillStyle = '#ffffff'; c.fillRect(hx + 1, hy - 7, 0.9, 5);
    } else if (act === 'cookie' || act === 'pie' || act === 'sandwich' || act === 'apple') {
      if (act === 'cookie') { c.fillStyle = '#d9a05a'; c.beginPath(); c.arc(hx, hy, 3.2, 0, Math.PI * 2); c.fill(); c.fillStyle = '#5a3a20'; c.fillRect(hx - 1.4, hy - 1, 1.2, 1.2); c.fillRect(hx + 0.8, hy + 0.4, 1.2, 1.2); }
      else if (act === 'pie') { c.fillStyle = '#d99a4a'; c.beginPath(); c.moveTo(hx - 4, hy + 2); c.lineTo(hx + 4, hy + 2); c.lineTo(hx + side * 3, hy - 3); c.fill(); c.fillStyle = '#b0285a'; c.fillRect(hx - 2, hy, 3, 1.5); }
      else if (act === 'sandwich') { c.fillStyle = '#f3d9a2'; c.beginPath(); c.moveTo(hx - 4, hy + 2); c.lineTo(hx + 4, hy + 2); c.lineTo(hx, hy - 4); c.fill(); c.fillStyle = '#8fd17a'; c.fillRect(hx - 3.4, hy, 6.8, 1); }
      else { c.fillStyle = '#e0283a'; c.beginPath(); c.arc(hx, hy, 3.2, 0, Math.PI * 2); c.fill(); c.fillStyle = '#6a4426'; c.fillRect(hx - 0.5, hy - 5, 1, 2.5); c.fillStyle = '#6fbf5f'; c.fillRect(hx + 0.5, hy - 4.5, 2.5, 1.2); }
    } else if (act === 'ring' || act === 'bag' || act === 'stick') {                                         // playing a party game: a ring to toss, a beanbag, the piñata stick
      const t = Math.sin(now / 220);
      if (act === 'ring') { c.strokeStyle = ['#ff6fa8', '#8fd17a', '#5fb6f0'][Math.floor(now / 1600) % 3]; c.lineWidth = 1.8; c.beginPath(); c.ellipse(hx + side * t * 2, hy - 1 - Math.max(0, t) * 3, 4, 2, 0, 0, Math.PI * 2); c.stroke(); }
      else if (act === 'bag') { c.fillStyle = '#5fb6f0'; c.fillRect(hx - 2.5 + side * t * 2, hy - 2 - Math.max(0, t) * 3, 5, 4); }
      else { const a = -0.6 + t * 0.9; c.strokeStyle = '#c8863a'; c.lineWidth = 2; c.beginPath(); c.moveTo(hx, hy); c.lineTo(hx + side * Math.cos(a) * 14, hy - Math.sin(a) * 14 - 4); c.stroke(); c.fillStyle = '#ff6fa8'; c.fillRect(hx + side * Math.cos(a) * 14 - 1.5, hy - Math.sin(a) * 14 - 5.5, 3, 3); }
    } else if (act === 'card') {                                                                            // a fan of playing cards (the Playroom: homeModules.js)
      const t = Math.floor(now / 1400) % 3;
      for (let i = 0; i < 3; i++) { c.save(); c.translate(hx, hy + 2); c.rotate((i - 1) * 0.35 * side); c.fillStyle = '#ffffff'; c.fillRect(-2.5, -9, 5, 8); c.fillStyle = i === t ? '#e0304f' : '#3a5fc0'; c.fillRect(-1, -7, 2, 2); c.restore(); }
    } else if (act === 'flower') {                                                                          // smelling a flower (the Sunroom)
      const k = Math.sin(now / 500) * 1;
      c.fillStyle = '#4f9a3a'; c.fillRect(hx - 0.6, hy - 2 + k, 1.2, 8);
      for (let i = 0; i < 5; i++) { const a2 = i / 5 * Math.PI * 2; c.fillStyle = '#ff8fc8'; c.beginPath(); c.arc(hx + Math.cos(a2) * 2.4, hy - 3 + k + Math.sin(a2) * 2, 1.8, 0, Math.PI * 2); c.fill(); }
      c.fillStyle = '#ffe066'; c.beginPath(); c.arc(hx, hy - 3 + k, 1.2, 0, Math.PI * 2); c.fill();
    } else if (act === 'dig') {                                                                             // a little trowel, digging
      const t = Math.sin(now / 160) * 2;
      c.strokeStyle = '#7a4f2c'; c.lineWidth = 1.6; c.beginPath(); c.moveTo(hx, hy); c.lineTo(hx + side * 6, hy + 8 + t); c.stroke();
      c.fillStyle = '#9aa3ae'; c.beginPath(); c.moveTo(hx + side * 5, hy + 8 + t); c.lineTo(hx + side * 9, hy + 10 + t); c.lineTo(hx + side * 6, hy + 14 + t); c.fill();
      c.fillStyle = '#6a4a2a'; c.beginPath(); c.ellipse(hx + side * 8, sy, 4, 1.5, 0, 0, Math.PI * 2); c.fill();
    }
  }

  return { items, draw, prop, PALETTE };
})();
