'use strict';
/* CLIENT - the GENERIC controller mapping. Whatever the pad is, what the game reads is the Switch layout (gamepadInput.js): this turns the pad's raw
 * buttons and axes into those names, through a table:   Switch button name -> raw entry,   and   LX / LY / RX / RY -> an axis number.
 *   raw entry: a button number (3), 't4' an axis pushed past the middle (an analog trigger resting at -1), 'a5+' / 'a5-' an axis pushed past half way,
 *   'h9:0.714' a hat axis reading that value (a D-pad reported as one axis).
 * THE TABLE comes from: what you set up for this pad (Menu > Options > Controller > Set up this controller: press each button when asked; kept in this browser
 * by the pad's name), else a preset (the browser's "standard" mapping, or the usual layout of a Switch-style pad that is not "standard"), else the standard one.
 * Nothing about a particular controller is assumed beyond that, so a pad the game has never seen can always be set up in about a minute. */
const PAD_MAP_KEY = 'ponyscapes.padmap.v1';
/** What set-up asks for, in order: [name, kind] (button: press it; stick: push it all the way right / down). */
const PAD_LEARN_STEPS = [['A', 'button'], ['B', 'button'], ['X', 'button'], ['Y', 'button'], ['L', 'button'], ['R', 'button'], ['ZL', 'button'], ['ZR', 'button'],
  ['MINUS', 'button'], ['PLUS', 'button'], ['LS', 'button'], ['RS', 'button'], ['UP', 'button'], ['DOWN', 'button'], ['LEFT', 'button'], ['RIGHT', 'button'],
  ['LX', 'stick'], ['LY', 'stick'], ['RX', 'stick'], ['RY', 'stick']];
const PAD_LEARN_TEXT = { LX: 'Push the LEFT stick all the way to the RIGHT', LY: 'Push the LEFT stick all the way DOWN', RX: 'Push the RIGHT stick all the way to the RIGHT', RY: 'Push the RIGHT stick all the way DOWN' };
const PAD_BUTTON_TEXT = { A: 'A (right face button)', B: 'B (bottom face button)', X: 'X (top face button)', Y: 'Y (left face button)', L: 'L (the upper left shoulder button)', R: 'R (the upper right shoulder button)', ZL: 'ZL (the left trigger)', ZR: 'ZR (the right trigger)', MINUS: '− (minus)', PLUS: '+ (plus)', LS: 'the left stick: click it in', RS: 'the right stick: click it in', UP: 'D-pad UP', DOWN: 'D-pad DOWN', LEFT: 'D-pad LEFT', RIGHT: 'D-pad RIGHT' };

const PadMapping = {
  settings: { maps: {}, bigTools: 'auto', offered: {} },       // maps: pad id -> { buttons, axes }; bigTools: auto (while a controller is in use) | on | off; offered: pad ids the set-up was already offered for
  learning: null,                                              // { step, buttons, axes, baseline, wait, pad, onChange }
  onSettings: null,

  /** The table for this pad. */
  tableFor(pad) {
    const saved = this.settings.maps[pad.id];
    if (saved) return saved;
    if (pad.mapping === 'standard') return this.preset('standard');
    return this.preset(/057e|0e6f|20d6|0f0d|switch|nintendo|pdp|hori|poweratp/i.test(pad.id || '') ? 'switchHid' : 'standard');
  },
  /** Is this pad one the game is only guessing about (not "standard" and nothing set up)? */
  isGuess(pad) { return !!pad && pad.mapping !== 'standard' && !this.settings.maps[pad.id]; },
  preset(name) {
    if (name === 'switchHid') return { buttons: { B: 0, A: 1, Y: 2, X: 3, L: 4, R: 5, ZL: 6, ZR: 7, MINUS: 8, PLUS: 9, LS: 10, RS: 11 }, axes: { LX: 0, LY: 1, RX: 2, RY: 3 }, hat: true };
    return { buttons: { B: 0, A: 1, Y: 2, X: 3, L: 4, R: 5, ZL: 6, ZR: 7, MINUS: 8, PLUS: 9, LS: 10, RS: 11, UP: 12, DOWN: 13, LEFT: 14, RIGHT: 15 }, axes: { LX: 0, LY: 1, RX: 2, RY: 3 } };
  },

  _held(pad, entry) {
    if (typeof entry === 'number') { const b = pad.buttons[entry]; return !!b && (b.pressed || b.value > 0.5); }
    if (typeof entry !== 'string') return false;
    let m = /^t(\d+)$/.exec(entry);
    if (m) return (pad.axes[+m[1]] || 0) > 0;
    m = /^a(\d+)([+-])$/.exec(entry);
    if (m) { const v = pad.axes[+m[1]] || 0; return m[2] === '+' ? v > 0.5 : v < -0.5; }
    m = /^h(\d+):(-?[\d.]+)$/.exec(entry);
    if (m) { const v = pad.axes[+m[1]]; return typeof v === 'number' && Math.abs(v - Number(m[2])) < 0.12; }
    return false;
  },

  /** The pad as the Switch layout: { down: Set of button names, left: {x, y}, right: {x, y} } (raw sticks, before the dead zone). */
  read(pad) {
    const t = this.tableFor(pad), down = new Set();
    for (const name in t.buttons) if (this._held(pad, t.buttons[name])) down.add(name);
    if (t.hat) this._hat(pad, down);
    const ax = i => (typeof i === 'number' ? pad.axes[i] || 0 : 0), a = t.axes || {};
    return { down, left: { x: ax(a.LX), y: ax(a.LY) }, right: { x: ax(a.RX), y: ax(a.RY) } };
  },
  /** A D-pad that a pad reports as one hat axis: eight values, one per direction. */
  _hat(pad, down) {
    if (pad.mapping === 'standard' || this.settings.maps[pad.id]) return;
    const v = pad.axes[pad.axes.length - 1];                                 // (the hat is the last axis; resting it reads about 1.29, outside -1..1)
    if (pad.axes.length < 6 || typeof v !== 'number' || v > 1.05 || v < -1.05) return;
    const k = Math.round((v + 1) * 3.5);                                     // -1 .. 1 in steps of 2/7: up, up-right, right, down-right, down, down-left, left, up-left
    if (Math.abs(v - (k / 3.5 - 1)) > 0.05) return;
    if (k === 7 || k === 0 || k === 1) down.add('UP');
    if (k === 1 || k === 2 || k === 3) down.add('RIGHT');
    if (k === 3 || k === 4 || k === 5) down.add('DOWN');
    if (k === 5 || k === 6 || k === 7) down.add('LEFT');
  },

  /* ---------------------------------------------------------------- set-up: learn each button as it is pressed */

  startLearning(pad, onChange) {
    this.learning = { step: 0, buttons: {}, axes: {}, baseline: pad ? pad.axes.slice() : [], wait: true, pad: pad ? pad.id : '', onChange };
    if (onChange) onChange();
  },
  stopLearning() { const L = this.learning; this.learning = null; if (L && L.onChange) L.onChange(); },
  skipStep() { const L = this.learning; if (!L) return; L.step++; L.wait = true; this._advanced(); },
  /** The step being asked for: { name, kind, text } or null. */
  current() { const L = this.learning; if (!L || L.step >= PAD_LEARN_STEPS.length) return null; const [name, kind] = PAD_LEARN_STEPS[L.step]; return { name, kind, text: kind === 'stick' ? PAD_LEARN_TEXT[name] : 'Press ' + PAD_BUTTON_TEXT[name], n: L.step + 1, of: PAD_LEARN_STEPS.length }; },
  /** Called with the raw pad every frame while learning. */
  feed(pad) {
    const L = this.learning; if (!L || !pad) return;
    if (!L.baseline.length) L.baseline = pad.axes.slice();
    const cur = this.current(); if (!cur) return;
    const hit = cur.kind === 'stick' ? this._stickAxis(pad, L) : this._anyInput(pad, L);
    if (L.wait) { if (hit === null || hit === undefined) L.wait = false; return; }       // (let go of the last one first)
    if (hit === null || hit === undefined) return;
    if (cur.kind === 'stick') L.axes[cur.name] = hit; else L.buttons[cur.name] = hit;
    L.step++; L.wait = true; this._advanced();
  },
  _advanced() {
    const L = this.learning;
    if (L.step >= PAD_LEARN_STEPS.length) {
      const hasStick = Object.keys(L.axes).length > 0, base = this.preset('standard');
      this.settings.maps[L.pad] = { buttons: L.buttons, axes: hasStick ? L.axes : base.axes };
      this.learning = null; this.save();
    }
    if (L.onChange) L.onChange();
  },
  /** The first pressed button / moved axis that is not already taken, as a raw entry; or null. */
  _anyInput(pad, L) {
    const taken = Object.values(L.buttons);
    for (let i = 0; i < pad.buttons.length; i++) { const b = pad.buttons[i]; if (b && (b.pressed || b.value > 0.5) && !taken.includes(i)) return i; }
    for (let i = 0; i < pad.axes.length; i++) {
      const v = pad.axes[i], b0 = L.baseline[i] || 0;
      if (Math.abs(v - b0) < 0.5) continue;
      let entry;
      if (b0 < -0.9 && v > -0.4) entry = 't' + i;                                        // an analog trigger resting at -1
      else if (Math.abs(b0) < 0.2 && Math.abs(v) > 0.5) entry = 'a' + i + (v > 0 ? '+' : '-');
      else entry = 'h' + i + ':' + v.toFixed(3);                                         // a hat: one value per direction
      if (!taken.includes(entry)) return entry;
    }
    return null;
  },
  /** The axis pushed furthest from where it rested (and not one a button already uses): its number; or null. */
  _stickAxis(pad, L) {
    let best = null, bd = 0.6;
    const used = Object.values(L.axes), hats = Object.values(L.buttons).map(e => (typeof e === 'string' ? +/\d+/.exec(e)[0] : -1));
    for (let i = 0; i < pad.axes.length; i++) {
      const d = Math.abs(pad.axes[i] - (L.baseline[i] || 0));
      if (d > bd && !used.includes(i) && !hats.includes(i)) { bd = d; best = i; }
    }
    return best;
  },

  forget(pad) { if (pad) { delete this.settings.maps[pad.id]; this.save(); } },
  setBigTools(v) { if (['auto', 'on', 'off'].includes(v)) { this.settings.bigTools = v; this.save(); } },
  wantsBigTools(padInUse) { const b = this.settings.bigTools; return b === 'on' || (b === 'auto' && !!padInUse); },
  markOffered(pad) { if (pad) { this.settings.offered[pad.id] = 1; this.save(); } },

  load() {
    try {
      const raw = JSON.parse(localStorage.getItem(PAD_MAP_KEY) || 'null');
      if (!raw || typeof raw !== 'object') return;
      if (['auto', 'on', 'off'].includes(raw.bigTools)) this.settings.bigTools = raw.bigTools;
      if (raw.offered && typeof raw.offered === 'object') for (const k in raw.offered) if (typeof k === 'string' && k.length < 200) this.settings.offered[k] = 1;
      const ok = e => typeof e === 'number' || (typeof e === 'string' && /^(t\d+|a\d+[+-]|h\d+:-?[\d.]+)$/.test(e));
      for (const id in raw.maps || {}) {
        const m = raw.maps[id], buttons = {}, axes = {};
        if (!m || typeof m !== 'object' || id.length > 200) continue;
        for (const [name] of PAD_LEARN_STEPS) { if (m.buttons && ok(m.buttons[name])) buttons[name] = m.buttons[name]; if (m.axes && Number.isInteger(m.axes[name]) && m.axes[name] >= 0 && m.axes[name] < 16) axes[name] = m.axes[name]; }
        this.settings.maps[id] = { buttons, axes: Object.keys(axes).length ? axes : this.preset('standard').axes };
      }
    } catch (e) { /* nothing saved (or storage is blocked): the presets */ }
  },
  save() {
    try { localStorage.setItem(PAD_MAP_KEY, JSON.stringify(this.settings)); } catch (e) { /* kept for this visit only */ }
    if (this.onSettings) this.onSettings();
  }
};
PadMapping.load();
