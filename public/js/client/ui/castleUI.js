'use strict';
/* CLIENT - the castle, fixed up room by room (castleWork.js). Inside a castle room:
 *   not fixed yet   a big button: "💎 Fix this room" (one Pony Crystal; quests give them). With none, it says where they come from.
 *   fixed           a "+" floats over every piece of furniture the room still lacks; tap one to build it again (a plank or two).
 * A little badge shows how many of the castle's rooms are done. */
const CastleUI = (() => {
  let game = null, camera = null, bar = null, layer = null, plusKey = '', raf = 0, quietAt = -1e9;
  const pluses = new Map();

  /** The castle room we stand in: its key, or ''. */
  function roomKey() {
    const g = Grids.parse(game.grid); if (!g || g.kind !== 'room') return '';
    const site = BuildingSites.list[g.site]; if (!site || site.id !== 'castle') return '';
    return Grids.roomKeys(site)[g.n === undefined ? 0 : g.n] || '';
  }
  const crystals = () => (game.inventory ? game.inventory.count('pony_crystal') : 0);

  function build() {
    bar = document.createElement('div'); bar.id = 'castleBar'; bar.hidden = true;
    bar.innerHTML = '<div class="cbCount"></div><button type="button" class="cbFix"></button><div class="cbHint" hidden></div>';
    bar.querySelector('.cbFix').addEventListener('click', () => {
      if (crystals() < 1) { hint('\u{1F48E} Finish quests with your pony friends to earn Pony Crystals!'); return; }
      game.castleRestore();
    });
    layer = document.createElement('div'); layer.id = 'castlePluses';
    document.body.append(layer, bar);
  }
  function hint(text) { const h = bar.querySelector('.cbHint'); h.textContent = text; h.hidden = false; clearTimeout(hint.t); hint.t = setTimeout(() => { h.hidden = true; }, 4500); }

  /** Put the bar and the "+" buttons right for where we are. */
  function refresh() {
    const key = roomKey();
    bar.hidden = !key;
    if (!key) { setPluses('', []); return; }
    const done = CastleWork.restored(key), name = (CastleRooms.MODULES[key] && CastleRooms.MODULES[key].name) || 'Room';
    bar.querySelector('.cbCount').textContent = `\u{1F3F0} ${CastleWork.count()} / ${CastleWork.total()} rooms fixed`;
    const fix = bar.querySelector('.cbFix');
    fix.hidden = done;
    fix.innerHTML = `<span class="cbGem">\u{1F48E}</span> Fix the ${name} <small>(${crystals()} \u{1F48E})</small>`;
    fix.classList.toggle('cbNone', crystals() < 1);
    setPluses(done ? key : '', done ? CastleWork.spots(key) : []);
    if (done && !CastleWork.spots(key).length) bar.querySelector('.cbCount').textContent += ' \u2728';
  }
  function setPluses(key, spots) {
    const sig = key + ':' + spots.map(s => s.i).join(',');
    if (sig === plusKey) return;
    plusKey = sig; layer.textContent = ''; pluses.clear();
    for (const s of spots) {
      const b = document.createElement('button'); b.type = 'button'; b.className = 'castlePlus';
      const [[item, n]] = CastleWork.cost(s.id);
      b.innerHTML = `+<small>${n}\u{1FAB5}</small>`; b.title = `Build the ${s.name}`; b.setAttribute('aria-label', `Build the ${s.name}`);
      b.addEventListener('click', e => {
        e.stopPropagation();
        if (game.inventory && game.inventory.count(item) < n) { hint(`\u{1FAB5} The ${s.name} needs ${n} plank${n > 1 ? 's' : ''}`); return; }
        game.castleBuild(s.i);
      });
      b.addEventListener('pointerdown', e => e.stopPropagation());
      layer.append(b); pluses.set(s.i, { b, s });
    }
  }
  /** Every frame: each "+" sits over its piece's spot on the screen. */
  function place() {
    raf = requestAnimationFrame(place);
    if (!pluses.size || !camera) return;
    const now = performance.now();
    if (!(now - quietAt < 250)) { quietAt = now; const hidden = !!(typeof Quiet !== 'undefined' && Quiet.window()); if (layer.hidden !== hidden) layer.hidden = hidden; }   // (is a window open? a DOM measure, so a few times a second, not every frame)
    if (layer.hidden) return;
    const canvas = document.getElementById('game'), r = canvas ? canvas.getBoundingClientRect() : { left: 0, top: 0 };
    for (const { b, s } of pluses.values()) {
      const wx = s.x + s.w / 2, wy = s.y + s.h / 2;
      const x = r.left + (isoX(wx, wy) - camera.x + camera.w / 2) * camera.zoom, y = r.top + (isoY(wx, wy) - 10 - camera.y + camera.h / 2) * camera.zoom;
      const t = `translate(${Math.round(x)}px, ${Math.round(y)}px) translate(-50%, -50%)`;
      if (b._t !== t) { b._t = t; b.style.transform = t; }                               // (standing still: nothing written)
    }
  }

  return {
    attach(g, cam) {
      game = g; camera = cam; build();
      for (const ev of ['castleChanged', 'inventoryChanged', 'gridChanged', 'enteredBuilding', 'leftBuilding']) g.events.on(ev, () => setTimeout(refresh, 0));
      g.events.on('castleRoom', e => { if (e.key === roomKey()) setTimeout(refresh, 0); });
      setInterval(refresh, 1000);                                                          // (and now and then, whatever happened)
      place();
    },
    refresh: () => refresh()
  };
})();
