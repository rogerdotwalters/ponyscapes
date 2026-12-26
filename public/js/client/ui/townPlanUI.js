'use strict';
/* CLIENT - the TOWN PLAN window (Menu > Plan; rules in shared/townPlan.js). The town from above: grass, water, roads, the ponies' paths, fields, trees,
 * the village's own buildings (they stay put: a little lock) and every building you built or planned there. HOLD a building and DRAG it: a ghost
 * follows your finger, green where it fits and red (with the reason underneath) where it does not. Let go on green and it moves there; the ponies
 * then pull up the town's paths and lay new ones to every door. */
const TownPlanUI = (() => {
  let game = null, panel = null, canvas = null, ctx = null, hint = null, tabs = null, town = null, view = null, drag = null, raf = 0, pending = null;
  const COLORS = { grass: '#8fc46a', grass2: '#86bb62', water: '#5aa9e0', road: '#b9b2a4', path: '#e2c98f', field: '#9a6a3f', tree: '#3f7d3a', rock: '#8d8a86' };
  const KIND_COLORS = [['home', '#f2a7c3'], ['stockpile', '#d9b26a'], ['workshop', '#9fc5f0'], ['', '#c9b6e8']];
  const say = (text, warn) => { hint.textContent = text; hint.classList.toggle('warn', !!warn); };
  const HELP = 'Hold a building and drag it to a new place. The ponies lay new paths to every door.';
  const map = () => game.worldMap || game.map;

  const api = {
    get isOpen() { return !!panel && !panel.hidden; },
    attach(g) {
      game = g;
      panel = document.createElement('div'); panel.id = 'townPlanPanel'; panel.hidden = true;
      panel.innerHTML = '<div class="tpHead"><span class="tpTitle">\u{1F4D0} Town Plan</span><button class="tpClose" aria-label="Close">\u2715</button></div>' +
        '<div class="tpTabs"></div><div class="tpStage"><canvas></canvas></div><p class="tpHint"></p>';
      document.body.appendChild(panel);
      canvas = panel.querySelector('canvas'); ctx = canvas.getContext('2d'); hint = panel.querySelector('.tpHint'); tabs = panel.querySelector('.tpTabs');
      panel.querySelector('.tpClose').addEventListener('click', () => api.close());
      tabs.addEventListener('change', e => { const v = e.target.value, t = v && map().towns[v]; if (t) { town = t; api._tabs(); api._fit(); } });
      canvas.addEventListener('pointerdown', e => api._down(e)); canvas.addEventListener('pointermove', e => api._move(e));
      canvas.addEventListener('pointerup', e => api._up(e, false)); canvas.addEventListener('pointercancel', e => api._up(e, true));
      addEventListener('keydown', e => { if (e.key === 'Escape' && api.isOpen) { e.stopPropagation(); api.close(); } }, true);
      addEventListener('resize', () => { if (api.isOpen) api._fit(); });
      for (const ev of ['builtChanged', 'floorsChanged', 'stockpilesChanged']) g.events.on(ev, () => { api._dirty = true; });
      g.events.on('sitesMoved', () => { api._dirty = true; });
      g.events.on('planMoved', e => { if (e && e.to === g.myId) { pending = null; say(e.laid ? `\u2728 Moved! The ponies laid ${e.laid} new path tiles.` : '\u2728 Moved!'); } });
      g.events.on('notice', e => { if (api.isOpen && pending && e && e.to === g.myId && e.text) { pending = null; say(e.text, true); } });
    },
    open() {
      const m = map(), me = game.local, towns = Object.values((m && m.towns) || {});
      if (!towns.length || !me) return;
      town = Towns.at(m, me.x, me.y) || towns.sort((a, b) => Math.hypot(a.x - me.x, a.y - me.y) - Math.hypot(b.x - me.x, b.y - me.y))[0];
      panel.hidden = false; api._tabs(); api._fit(); say(HELP);
      if (!raf) raf = requestAnimationFrame(api._frame);
    },
    close() { if (panel) panel.hidden = true; drag = null; pending = null; cancelAnimationFrame(raf); raf = 0; },
    _tabs() {
      const list = Object.values(map().towns || {}).filter(t => t.id === town.id || TownPlan.pieces(map(), t).some(q => !q.fixed));   // (only towns with something of yours to move)
      tabs.hidden = list.length < 2;
      tabs.innerHTML = '<label>\u{1F3D8}\uFE0F Town: <select>' + list.map(t => `<option value="${t.id}"${t.id === town.id ? ' selected' : ''}>${t.name}</option>`).join('') + '</select></label>';
      panel.querySelector('.tpTitle').textContent = '\u{1F4D0} ' + town.name;
    },
    /** The view: a square round the town, whole pixels per tile, as big as the window allows. */
    _fit() {
      const stage = panel.querySelector('.tpStage'), r = Math.ceil(town.r) + 2, n = r * 2 + 1;
      const px = Math.max(4, Math.floor(Math.min(stage.clientWidth || 600, stage.clientHeight || 600) / n)), dpr = devicePixelRatio || 1;
      canvas.style.width = canvas.style.height = n * px + 'px'; canvas.width = canvas.height = Math.round(n * px * dpr);
      view = { x0: Math.floor(town.x) - r, y0: Math.floor(town.y) - r, n, px, dpr };
      api._ground();
    },
    /** The ground is drawn once into its own canvas (it only changes when buildings or paths do). */
    _ground() {
      const m = map(), { x0, y0, n } = view, g = document.createElement('canvas'); g.width = g.height = n;
      const c = g.getContext('2d'), img = c.createImageData(n, n), hex = h => [parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16)];
      const farm = m.farm || {};
      for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
        const x = x0 + i, y = y0 + j, k = tileKey(x, y);
        let col = (x + y) % 2 ? COLORS.grass : COLORS.grass2;
        if (isWaterTile(m.tile(x, y))) col = COLORS.water;
        else if (m.floors[k] === PATHS.type) col = COLORS.path;
        else if (Roads.at(m, x, y)) col = COLORS.road;
        else if (farm['f' + x + ',' + y] || farm['g' + x + ',' + y] || farm['h' + x + ',' + y]) col = COLORS.field;
        else if (m.propAt(x, y) || m.objAt(x, y) !== OBJ.NONE) col = m.objAt(x, y) === OBJ.NONE ? COLORS.tree : COLORS.rock;
        const [r, gg, b] = hex(col), o = (j * n + i) * 4; img.data[o] = r; img.data[o + 1] = gg; img.data[o + 2] = b; img.data[o + 3] = 255;
      }
      c.putImageData(img, 0, 0); view.ground = g;
    },
    _pieces() { return TownPlan.pieces(map(), town); },
    /** A building's picture (its item icon), loaded once. */
    _pic(type) {
      api._pics = api._pics || {}; if (type in api._pics) return api._pics[type];
      const id = ItemDefs[type] ? type : ItemDefs[String(type).replace(/_part$/, '')] ? String(type).replace(/_part$/, '') : null;
      if (!id || typeof ItemIcons === 'undefined') return (api._pics[type] = null);
      const img = new Image(); img.src = ItemIcons.url(id); return (api._pics[type] = img);
    },
    _tileAt(e) { const r = canvas.getBoundingClientRect(); return { x: view.x0 + (e.clientX - r.left) / view.px, y: view.y0 + (e.clientY - r.top) / view.px }; },
    _down(e) {
      e.preventDefault(); const t = api._tileAt(e);
      const p = api._pieces().filter(q => t.x >= q.tx && t.x < q.tx + q.w && t.y >= q.ty && t.y < q.ty + q.h).sort((a, b) => a.fixed - b.fixed)[0];
      if (!p) return;
      if (p.fixed) { say(`\u{1F512} ${p.lock || p.name + ' stays where it is'}.`, true); return; }
      canvas.setPointerCapture(e.pointerId);
      drag = { piece: p, ox: t.x - p.tx, oy: t.y - p.ty, tx: p.tx, ty: p.ty, start: performance.now(), sx: e.clientX, sy: e.clientY, live: false, ok: null };
      say(`Drag the ${p.name.toLowerCase()} to a new place.`);
    },
    _move(e) {
      if (!drag) return;
      if (!drag.live && Math.hypot(e.clientX - drag.sx, e.clientY - drag.sy) < 6 && performance.now() - drag.start < 250) return;
      drag.live = true;
      const t = api._tileAt(e); drag.tx = Math.round(t.x - drag.ox); drag.ty = Math.round(t.y - drag.oy);
      drag.ok = TownPlan.canMove(map(), town, drag.piece, drag.tx, drag.ty);
      if (drag.tx === drag.piece.tx && drag.ty === drag.piece.ty) say(`Drag the ${drag.piece.name.toLowerCase()} to a new place.`);
      else say(drag.ok.ok ? '\u2705 It fits here! Let go to move it.' : '\u274C ' + drag.ok.reason, !drag.ok.ok);
    },
    _up(e, cancelled) {
      const d = drag; drag = null; if (!d) return;
      if (cancelled || !d.live || (d.tx === d.piece.tx && d.ty === d.piece.ty)) { say(HELP); return; }
      if (!d.ok || !d.ok.ok) { say(d.ok ? '\u274C ' + d.ok.reason : HELP, !!d.ok); return; }
      pending = { key: d.piece.key, tx: d.tx, ty: d.ty, piece: d.piece, at: performance.now() };
      game.townPlanMove(d.piece.key, d.tx, d.ty, d.piece.plan, town.id);
      say('Moving...');
    },
    _color(p) { const t = p.type || ''; return (KIND_COLORS.find(([k]) => k && (t.includes(k) || (k === 'home' && StructureDefs[t] && StructureDefs[t].beds))) || KIND_COLORS[3])[1]; },
    _frame() {
      if (!api.isOpen) { raf = 0; return; }
      raf = requestAnimationFrame(api._frame);
      const m = map(); if (!m || !view) return;
      if (api._seen !== m.built || api._seenFloors !== m.floors || api._dirty) { api._seen = m.built; api._seenFloors = m.floors; api._dirty = false; api._ground(); }   // (redrawn when the buildings or paths change)
      if (pending && performance.now() - pending.at > 4000) pending = null;
      const { px, dpr, x0, y0 } = view, c = ctx, P = px * dpr;
      c.setTransform(1, 0, 0, 1, 0, 0); c.imageSmoothingEnabled = false;
      c.drawImage(view.ground, 0, 0, canvas.width, canvas.height);
      const box = (q, x, y, fill, stroke, dash) => {
        const X = (x - x0) * P, Y = (y - y0) * P, W = q.w * P, H = q.h * P;
        c.fillStyle = fill; c.fillRect(X + 1, Y + 1, W - 2, H - 2);
        c.setLineDash(dash ? [P * 0.4, P * 0.3] : []); c.lineWidth = Math.max(1, P * 0.12); c.strokeStyle = stroke; c.strokeRect(X + 1, Y + 1, W - 2, H - 2); c.setLineDash([]);
        return { X, Y, W, H };
      };
      const label = (q, b, text) => {
        const size = Math.max(9, Math.min(P * 0.9, b.W / Math.max(4, text.length) * 1.7)); c.font = `600 ${size}px Nunito, sans-serif`; c.textAlign = 'center'; c.textBaseline = 'middle';
        c.fillStyle = '#2a1c14'; c.fillText(text, b.X + b.W / 2, b.Y + b.H / 2);
      };
      for (const q of api._pieces()) {
        if (drag && drag.live && q.key === drag.piece.key && q.plan === drag.piece.plan) { box(q, q.tx, q.ty, 'rgba(255,255,255,.25)', 'rgba(255,255,255,.6)', true); continue; }
        if (q.fixed) { const b = box(q, q.tx, q.ty, '#d8cbb4', '#6b5a44'); if (b.W > 18) label(q, b, '\u{1F512}'); continue; }
        if (q.site !== undefined) { const b = box(q, q.tx, q.ty, '#f3dcae', '#6b4a24'); if (b.W > 18) label(q, b, '\u{1F3E0}'); continue; }   // (a village building a grown town can move)
        const b = box(q, q.tx, q.ty, q.plan ? 'rgba(255,255,255,.55)' : api._color(q), '#2a1c14', q.plan);
        const pic = api._pic(q.type), s = Math.min(b.W, b.H) * 0.8;
        if (pic && pic.complete && pic.naturalWidth && s >= 10) { c.globalAlpha = q.plan ? 0.6 : 1; c.drawImage(pic, b.X + (b.W - s) / 2, b.Y + (b.H - s) / 2, s, s); c.globalAlpha = 1; }
        else if (q.w * px >= 22) label(q, b, q.name.split(' ').slice(-1)[0]);
      }
      if (drag && drag.live) { const q = drag.piece, ok = drag.ok && drag.ok.ok; box(q, drag.tx, drag.ty, ok ? 'rgba(90,200,110,.75)' : 'rgba(230,80,80,.7)', ok ? '#1f6b2e' : '#7a1a1a'); }
      const me = game.local;
      if (me) { c.fillStyle = '#ffffff'; c.beginPath(); c.arc((me.x - x0) * P, (me.y - y0) * P, Math.max(3, P * 0.45), 0, 6.283); c.fill(); c.strokeStyle = '#d0408a'; c.lineWidth = 2; c.stroke(); }   // (you)
    }
  };
  return api;
})();
