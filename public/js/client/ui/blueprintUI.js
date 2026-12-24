'use strict';
/* CLIENT - the panel on a blueprint being placed (clientGame.js planStart): it floats under the building and moves with it.
 *   ▲ ▼ ◀ ▶   move it a tile at a time, the way the arrow points on the screen (the arrow keys too)
 *   ⟲ ⟳       turn it: its door to the left or right front face (Q / E)
 *   Build     lay it where it is (Enter); it is green where it can go, red where it cannot (on a road or path, in another building, too far)
 *   ✕         put it away (Escape)
 * Screen directions on the iso grid: up is one tile north-west (-1, -1), right one tile north-east (+1, -1), and so on. */
const BLUEPRINT_MOVES = Object.freeze({ up: [-1, -1], down: [1, 1], left: [-1, 1], right: [1, -1] });

class BlueprintUI {
  constructor({ game, camera }) {
    this.game = game; this.camera = camera;
    const el = this.el = document.createElement('div');
    el.id = 'bpPanel'; el.hidden = true;
    el.innerHTML = `<div class="bpName"></div><div class="bpWhy"></div>
      <div class="bpPad"><span></span><button data-bp="up" title="Move up (Up arrow)">\u25B2</button><span></span>
        <button data-bp="left" title="Move left (Left arrow)">\u25C0</button><button data-bp="build" class="bpBuild" title="Build here (Enter)">Build</button><button data-bp="right" title="Move right (Right arrow)">\u25B6</button>
        <button data-bp="turnL" title="Turn left (Q)">\u27F2</button><button data-bp="down" title="Move down (Down arrow)">\u25BC</button><button data-bp="turnR" title="Turn right (E)">\u27F3</button></div>
      <button data-bp="cancel" class="bpX" title="Put it away (Escape)">\u2715</button>`;
    document.body.appendChild(el);
    const act = k => {
      const g = this.game;
      if (BLUEPRINT_MOVES[k]) g.planMove(...BLUEPRINT_MOVES[k]);
      else if (k === 'turnL' || k === 'turnR') g.planTurn();
      else if (k === 'build') g.planBuild();
      else if (k === 'cancel') g.planCancel();
      this.sig = '';
    };
    el.addEventListener('pointerdown', e => { const b = e.target.closest('button[data-bp]'); if (!b) return; e.preventDefault(); e.stopPropagation(); act(b.dataset.bp); });
    for (const t of ['click', 'pointerup', 'touchstart', 'mousedown']) el.addEventListener(t, e => e.stopPropagation());
    window.addEventListener('keydown', e => {                                                     // (before the movement keys: capture)
      if (!this.game.blueprint || /INPUT|TEXTAREA|SELECT/.test((document.activeElement || {}).tagName || '')) return;
      const k = { ArrowUp: 'up', ArrowDown: 'down', ArrowLeft: 'left', ArrowRight: 'right', KeyQ: 'turnL', KeyE: 'turnR', Enter: 'build', NumpadEnter: 'build', Escape: 'cancel' }[e.code];
      if (!k) return;
      e.preventDefault(); e.stopImmediatePropagation();
      act(k);
    }, true);
  }

  /** Every frame: show, fill and place the panel under the blueprint. */
  draw() {
    const g = this.game, b = g.blueprint;
    if (!b || g.grid) { if (!this.el.hidden) this.el.hidden = true; return; }
    const type = g.planType(), def = StructureDefs[type], [w, h] = def.size || [1, 1], check = g.planCheck();
    const sig = `${type}|${b.tx}|${b.ty}|${check.ok}|${check.reason}`;
    if (sig !== this.sig) {
      this.sig = sig;
      this.el.querySelector('.bpName').textContent = `\u{1F4D0} ${def.name}` + (b.key ? ' (moving)' : '');
      this.el.querySelector('.bpWhy').textContent = check.ok ? 'Clear: tap Build to lay it here' : check.reason;
      this.el.classList.toggle('bad', !check.ok);
      if (!check.ok && check.reason && check.reason !== this.saidWhy && typeof ReadAloud !== 'undefined') ReadAloud.hint(check.reason);
      this.saidWhy = check.ok ? '' : check.reason;
      this.el.querySelector('.bpBuild').disabled = !check.ok;
      for (const t of this.el.querySelectorAll('[data-bp^="turn"]')) t.disabled = !StructureDefs[b.type + '_e'];
    }
    const cam = this.camera, z = cam.zoom, x = b.tx + w, y = b.ty + h;                              // (under the building's front corner)
    const sx = (isoX(x, y) - cam.x + cam.w / 2) * z, sy = (isoY(x, y) - cam.y + cam.h / 2) * z;
    const W = this.el.offsetWidth || 170, H = this.el.offsetHeight || 150;
    this.el.style.left = Math.round(Math.max(6, Math.min(innerWidth - W - 6, sx - W / 2))) + 'px';
    this.el.style.top = Math.round(Math.max(60, Math.min(innerHeight - H - 96, sy + 8))) + 'px';
    if (this.el.hidden) this.el.hidden = false;
  }
}
