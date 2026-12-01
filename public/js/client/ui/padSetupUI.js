'use strict';
/* CLIENT - the controller SET-UP banner (padMapping.js). Two states, at the top middle of the screen above everything else:
 *   OFFER   a controller the browser does not know (its layout is only guessed) was just connected: "Set up this controller?"  [Set up] [Not now]
 *   ASKING  the set-up is running: the icon of the button to press (or the stick to push), "n / 20", [Skip] [Cancel]; a line below shows what the pad
 *           reports right now ("button 3, axis 9 = 0.71"), which is also the quickest way to see whether the browser sees the pad at all.
 * It is plain mouse-clickable buttons: nothing on the controller is needed to start or leave it. */
class PadSetupUI {
  constructor({ pad, bus }) {
    this.pad = pad; this.offer = false; this.key = '';
    const el = this.el = document.createElement('div');
    el.id = 'padSetup'; el.hidden = true;
    document.body.appendChild(el);
    el.addEventListener('click', e => {
      const b = e.target.closest('button[data-ps]'); if (!b) return;
      const act = b.dataset.ps;
      if (act === 'start') { this.offer = false; PadMapping.markOffered(pad.raw); this.start(); }
      else if (act === 'later') { this.offer = false; PadMapping.markOffered(pad.raw); }
      else if (act === 'skip') PadMapping.skipStep();
      else if (act === 'cancel') PadMapping.stopLearning();
      this.key = ''; this.update();
    });
    bus.on('padPicked', raw => { if (PadMapping.isGuess(raw) && !PadMapping.settings.offered[raw.id]) { this.offer = true; this.key = ''; } });
  }
  start() { PadMapping.startLearning(this.pad.raw, () => { this.key = ''; }); }

  /** Once per frame. */
  update() {
    const asking = !!PadMapping.learning, show = asking || this.offer;
    if (this.el.hidden === show) this.el.hidden = !show;
    if (!show) return;
    const cur = PadMapping.current(), raw = this.pad.raw;
    const live = asking && raw ? this._live(raw) : '';
    const key = (asking ? 'a' + (cur ? cur.n : 'x') : 'o') + '|' + this.pad.family;
    if (key !== this.key) {
      this.key = key;
      if (asking && cur) {
        const icon = cur.kind === 'stick' ? padIcon(cur.name[0] === 'L' ? 'LSTICK' : 'RSTICK', this.pad) : padIcon(cur.name, this.pad);
        this.el.innerHTML = `<div class="psRow"><div class="psIcon">${icon}</div><div class="psTxt"><b>${padEscape(cur.text)}</b><small>${cur.n} / ${cur.of} · skip anything your controller does not have</small></div>` +
          '<div class="psBtns"><button data-ps="skip" tabindex="-1">Skip</button><button data-ps="cancel" tabindex="-1">Cancel</button></div></div><div class="psLive"></div>';
      } else this.el.innerHTML = '<div class="psRow"><div class="psTxt"><b>New controller</b><small>The browser does not know this one, so some buttons may be wrong. Set it up by pressing each button once?</small></div>' +
        '<div class="psBtns"><button data-ps="start" tabindex="-1">Set up</button><button data-ps="later" tabindex="-1">Not now</button></div></div>';
    }
    const l = this.el.querySelector('.psLive'); if (l && l.textContent !== live) l.textContent = live;
  }
  /** What the pad reports right now: pressed buttons and axes that have moved. */
  _live(raw) {
    const out = [];
    raw.buttons.forEach((b, i) => { if (b && (b.pressed || b.value > 0.5)) out.push('button ' + i); });
    raw.axes.forEach((v, i) => { if (Math.abs(v) > 0.5 && Math.abs(v) <= 1.05) out.push('axis ' + i + ' = ' + v.toFixed(2)); });
    return out.length ? 'The pad reports: ' + out.join(', ') : 'The pad reports: nothing pressed';
  }
}
