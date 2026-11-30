'use strict';
/* CLIENT - the Wii Remote. It has no sticks and only eleven buttons, so it is turned into the Switch-layout pad the rest of the game already knows
 * (gamepadInput.js / gamepadActions.js): the + pad walks, and one button is a SHIFT that, held, turns the + pad into the tool / target steps and the
 * other buttons into the rest of the layout. Tap the shift button alone: the next tool (the big tool wheel shows it: toolWheelUI.js).
 *
 *   SIDEWAYS (like an NES pad: + pad under the left thumb, 1 and 2 under the right; the default)
 *     + pad   walk                         2  talk / enter / pet (A)          1  pick / feed / board (B)        B (trigger)  use the tool (ZR)
 *     A       tap: next tool; hold: SHIFT  -  map                             +  bag                            HOME         menu
 *     A held  + pad left / right: step through the tools, up / down: step through the things around you
 *             2 mount (X)   1 untie / leash (Y)   B pony power (ZL)   + stall / town (R)   - fly (L)   HOME journal
 *   POINTING (upright, aiming at the screen: the pointer is the mouse, so pointing and A on a thing works like a click)
 *     + pad   walk          A  talk / enter / pet          B (trigger)  use the tool       1  pick / feed     2  untie / leash     + bag   HOME menu
 *     -       tap: next tool; hold: SHIFT (A mount, B pony power, 1 stall / town, 2 fly, + map, HOME journal, + pad tools and targets)
 *   In a window  + pad jumps between buttons, the talk button clicks, the pick button goes back; hold SHIFT and the + pad scrolls.
 *
 * Which raw button is which depends on how the remote is connected (Linux's hid-wiimote, a Bluetooth HID driver, a sensor-bar adapter...), so
 * there is a preset per known layout and a set-up that learns them one press at a time (Menu > Options > Controller). Kept in this browser. */
const WII_STORAGE_KEY = 'ponyscapes.wii.v1';
const WII_BUTTONS = ['TWO', 'ONE', 'A', 'B', 'UP', 'DOWN', 'LEFT', 'RIGHT', 'PLUS', 'MINUS', 'HOME'];
const WII_NAMES = { UP: '▲', DOWN: '▼', LEFT: '◀', RIGHT: '▶', A: 'A', B: 'B', ONE: '1', TWO: '2', PLUS: '+', MINUS: '−', HOME: '⌂', DPAD: '✚' };
/** What the set-up asks for (held upright, as printed on the remote). */
const WII_LEARN_TEXT = {
  TWO: 'the 2 button', ONE: 'the 1 button', A: 'the big A button', B: 'the B trigger underneath', UP: 'UP on the + pad (toward the pointer end)',
  DOWN: 'DOWN on the + pad', LEFT: 'LEFT on the + pad', RIGHT: 'RIGHT on the + pad', PLUS: 'the + button', MINUS: 'the − button', HOME: 'the HOME button'
};
/** Raw layouts: a button index, or 'a<axis>+' / 'a<axis>-' (an axis pushed past half way), or 'h<axis>:<value>' (a hat switch reading that value). */
const WII_PRESETS = {
  /* Linux hid-wiimote (the kernel's own driver), keys in the order the joystick layer numbers them: BTN_1, BTN_2, BTN_A, BTN_B, BTN_MODE, then
   * KEY_NEXT (+), KEY_PREVIOUS (-), then the + pad as cursor keys (up, left, right, down). */
  linux: { ONE: 0, TWO: 1, A: 2, B: 3, HOME: 4, PLUS: 5, MINUS: 6, UP: 7, LEFT: 8, RIGHT: 9, DOWN: 10 },
  /* a driver that reports the "standard" mapping: the + pad on 12-15, the face buttons on 0-3, - and + on 8 and 9, HOME on 16 */
  standard: { A: 0, B: 1, ONE: 2, TWO: 3, MINUS: 8, PLUS: 9, UP: 12, DOWN: 13, LEFT: 14, RIGHT: 15, HOME: 16 }
};
const WII_GRIPS = {
  sideways: {
    name: 'Sideways (like a classic pad)', rotate: true, shift: 'A',
    base: { TWO: 'A', ONE: 'B', B: 'ZR', PLUS: 'LS', MINUS: 'MINUS', HOME: 'PLUS' },
    shifted: { TWO: 'X', ONE: 'Y', B: 'ZL', PLUS: 'R', MINUS: 'L', HOME: 'RS' }
  },
  pointer: {
    name: 'Pointing at the screen', rotate: false, shift: 'MINUS',
    base: { A: 'A', B: 'ZR', ONE: 'B', TWO: 'Y', PLUS: 'LS', HOME: 'PLUS' },
    shifted: { A: 'X', B: 'ZL', ONE: 'R', TWO: 'L', PLUS: 'MINUS', HOME: 'RS' }
  }
};
/** Held sideways (+ pad on the left) the remote's "up" points left on the screen: screen direction -> the + pad button that means it. */
const WII_SIDEWAYS = { UP: 'RIGHT', DOWN: 'LEFT', LEFT: 'UP', RIGHT: 'DOWN' };
const WII_UPRIGHT = { UP: 'UP', DOWN: 'DOWN', LEFT: 'LEFT', RIGHT: 'RIGHT' };
const WII_ID = /wii|rvl-cnt|nintendo rvl|057e[^0-9a-f]*(0306|0330)|vendor: 057e product: (0306|0330)/i;

const WiiRemote = {
  settings: { mode: 'auto', grip: 'sideways', map: null, bigTools: 'auto' },      // mode: auto (by the pad's name) | on (treat any pad as a remote) | off
  learning: null,                                  // the set-up in progress: { step, map, baseline, waitRelease, onChange }
  shiftHeld: false,                                // (read by the tool wheel)
  _shift: { down: false, used: false },

  /** Is this pad a Wii Remote (by its name, or because the player said so)? */
  matches(pad) {
    if (!pad || this.settings.mode === 'off') return false;
    return this.settings.mode === 'on' || WII_ID.test(pad.id || '');
  },
  grip() { return WII_GRIPS[this.settings.grip] || WII_GRIPS.sideways; },
  /** The raw layout for this pad: the learned one, else a preset by what the browser reports. */
  mapFor(pad) {
    if (this.settings.map) return this.settings.map;
    return pad && pad.mapping === 'standard' ? WII_PRESETS.standard : WII_PRESETS.linux;
  },
  /** Should the tool bar and the tool wheel be big? (auto: while a remote is in use) */
  wantsBigTools(padInUse) { const b = this.settings.bigTools; return b === 'on' || (b === 'auto' && !!padInUse); },

  /** Is this raw entry held on the pad? */
  _held(pad, entry) {
    if (typeof entry === 'number') { const b = pad.buttons[entry]; return !!b && (b.pressed || b.value > 0.5); }
    if (typeof entry !== 'string') return false;
    let m = /^a(\d+)([+-])$/.exec(entry);
    if (m) { const v = pad.axes[+m[1]] || 0; return m[2] === '+' ? v > 0.5 : v < -0.5; }
    m = /^h(\d+):(-?[\d.]+)$/.exec(entry);
    if (m) { const v = pad.axes[+m[1]]; return typeof v === 'number' && Math.abs(v - Number(m[2])) < 0.1; }
    return false;
  },
  /** The physical buttons held right now. */
  rawHeld(pad) {
    const map = this.mapFor(pad), out = new Set();
    for (const name of WII_BUTTONS) if (map[name] !== undefined && this._held(pad, map[name])) out.add(name);
    return out;
  },

  /** The remote's buttons as the Switch-layout pad: { down: Set of virtual names, left: stick, shift }.
   *  `menu`: a window is open (the + pad then jumps between buttons instead of walking). */
  translate(pad, menu) {
    const raw = this.rawHeld(pad), grip = this.grip(), dirs = grip.rotate ? WII_SIDEWAYS : WII_UPRIGHT, down = new Set();
    const s = this._shift, shift = raw.has(grip.shift);
    /* a TAP of the shift button (pressed and let go with nothing else pressed meanwhile) steps to the next tool */
    if (shift && !s.down) { s.down = true; s.used = false; }
    let tap = false;
    if (!shift && s.down) { s.down = false; tap = !s.used; }
    for (const b of raw) if (b !== grip.shift) s.used = s.used || shift;
    this.shiftHeld = shift && !menu;

    const sx = (raw.has(dirs.RIGHT) ? 1 : 0) - (raw.has(dirs.LEFT) ? 1 : 0), sy = (raw.has(dirs.DOWN) ? 1 : 0) - (raw.has(dirs.UP) ? 1 : 0);
    let left = { x: 0, y: 0, mag: 0 };
    const stick = () => { const m = Math.hypot(sx, sy); return m ? { x: sx / m, y: sy / m, mag: 1 } : { x: 0, y: 0, mag: 0 }; };
    const map = shift ? grip.shifted : grip.base;
    for (const b of raw) { if (b === grip.shift || WII_SIDEWAYS[b]) continue; const v = map[b] || (shift ? grip.base[b] : null); if (v) down.add(v); }
    if (menu) {
      if (shift) { down.add('L'); left = stick(); }                                  // hold SHIFT in a window: the + pad scrolls the list / pans the map
      else for (const d of ['UP', 'DOWN', 'LEFT', 'RIGHT']) if (raw.has(dirs[d])) down.add(d);
    } else if (shift) {
      for (const d of ['UP', 'DOWN', 'LEFT', 'RIGHT']) if (raw.has(dirs[d])) down.add(d);   // the steps: left / right a tool, up / down a target
    } else left = stick();
    if (tap && !menu) down.add('RIGHT');                                             // (a one-frame press: GamepadActions steps to the next tool)
    return { down, left, shift };
  },

  /** How a Switch-layout button is printed for the remote: "2", "A+1", "✚"... */
  label(name) {
    const grip = this.grip(), sh = WII_NAMES[grip.shift], combo = b => sh + '+' + (b === 'PLUS' ? '(+)' : WII_NAMES[b]);
    if (name === 'LSTICK') return WII_NAMES.DPAD;
    if (name === 'RSTICK') return 'Pointer';
    if (name === 'DPAD') return sh + '+' + WII_NAMES.DPAD;
    if (name === 'UPDOWN') return sh + '+▲▼';
    if (['UP', 'DOWN', 'LEFT', 'RIGHT'].includes(name)) return sh + '+' + WII_NAMES[name];
    const find = m => Object.keys(m).find(k => m[k] === name);
    const base = find(grip.base); if (base) return WII_NAMES[base];
    const shifted = find(grip.shifted); if (shifted) return combo(shifted);
    return name;
  },
  /** The Controller tab's list for the remote: [[buttons, what it does]]. */
  layoutRows() {
    const g = this.grip(), sh = WII_NAMES[g.shift], what = { A: 'Talk · Enter · Pet (in a window: click)', B: 'Pick · Feed · Board (in a window: back)', X: 'Mount / dismount', Y: 'Untie / leash', ZR: 'Use the tool in hand', ZL: 'Pony power', R: 'Stall menu / Town', L: 'Fly / land', MINUS: 'Map', PLUS: 'Menu', LS: 'Bag', RS: 'Journal' };
    const rows = [[WII_NAMES.DPAD, 'Walk (in a window: jump between buttons)'], [sh + ' (tap)', 'Next tool'], [sh + ' + ◀ ▶', 'Step through the tools (big tool wheel)'], [sh + ' + ▲ ▼', 'Step through the things around you']];
    for (const [b, v] of Object.entries(g.base)) rows.push([WII_NAMES[b], what[v] || v]);
    for (const [b, v] of Object.entries(g.shifted)) rows.push([sh + ' + ' + WII_NAMES[b], what[v] || v]);
    rows.push([sh + ' + ' + WII_NAMES.DPAD + ' (in a window)', 'Scroll the list / pan the map']);
    return rows;
  },

  /* ---------------------------------------------------------------- the set-up: learn the buttons one press at a time */

  startLearning(onChange) { this.learning = { step: 0, map: {}, baseline: null, waitRelease: true, onChange }; if (onChange) onChange(); },
  stopLearning() { this.learning = null; },
  skipStep() { const L = this.learning; if (!L) return; L.step++; L.waitRelease = true; this._learnDone(); },
  learnPrompt() { const L = this.learning; return L && L.step < WII_BUTTONS.length ? WII_LEARN_TEXT[WII_BUTTONS[L.step]] : ''; },
  learnProgress() { const L = this.learning; return L ? `${Math.min(L.step + 1, WII_BUTTONS.length)} / ${WII_BUTTONS.length}` : ''; },
  /** Called with the raw pad every frame while learning: the first new button or axis is taken for the button asked for. */
  feed(pad) {
    const L = this.learning; if (!L) return;
    if (!L.baseline) L.baseline = pad.axes.slice();
    const hit = this._anyInput(pad, L.baseline, Object.values(L.map));
    if (L.waitRelease) { if (!hit) L.waitRelease = false; return; }                // (let go of the last one first)
    if (!hit) return;
    L.map[WII_BUTTONS[L.step]] = hit; L.step++; L.waitRelease = true;
    this._learnDone();
  },
  _learnDone() {
    const L = this.learning;
    if (L.step >= WII_BUTTONS.length) { this.settings.map = L.map; this.learning = null; this.save(); }
    if (L.onChange) L.onChange();
  },
  /** The first pressed button / moved axis on this pad that is not already taken, as a raw entry; or null. */
  _anyInput(pad, baseline, taken) {
    for (let i = 0; i < pad.buttons.length; i++) { const b = pad.buttons[i]; if (b && (b.pressed || b.value > 0.5) && !taken.includes(i)) return i; }
    for (let i = 0; i < pad.axes.length; i++) {
      const v = pad.axes[i], b0 = baseline[i] || 0;
      if (Math.abs(v - b0) < 0.5) continue;
      const entry = Math.abs(b0) < 0.2 && Math.abs(v) > 0.5 ? 'a' + i + (v > 0 ? '+' : '-') : 'h' + i + ':' + v.toFixed(3);
      if (!taken.includes(entry)) return entry;
    }
    return null;
  },
  resetMap() { this.settings.map = null; this.save(); },
  setMode(mode) { if (['auto', 'on', 'off'].includes(mode)) { this.settings.mode = mode; this.save(); } },
  setGrip(grip) { if (WII_GRIPS[grip]) { this.settings.grip = grip; this.save(); } },
  setBigTools(v) { if (['auto', 'on', 'off'].includes(v)) { this.settings.bigTools = v; this.save(); } },

  load() {
    try {
      const raw = JSON.parse(localStorage.getItem(WII_STORAGE_KEY) || 'null');
      if (!raw || typeof raw !== 'object') return;
      if (['auto', 'on', 'off'].includes(raw.mode)) this.settings.mode = raw.mode;
      if (WII_GRIPS[raw.grip]) this.settings.grip = raw.grip;
      if (['auto', 'on', 'off'].includes(raw.bigTools)) this.settings.bigTools = raw.bigTools;
      if (raw.map && typeof raw.map === 'object') {
        const map = {};
        for (const b of WII_BUTTONS) { const e = raw.map[b]; if (typeof e === 'number' || (typeof e === 'string' && /^(a\d+[+-]|h\d+:-?[\d.]+)$/.test(e))) map[b] = e; }
        this.settings.map = Object.keys(map).length ? map : null;
      }
    } catch (e) { /* nothing saved (or storage is blocked): the defaults */ }
  },
  save() {
    try { localStorage.setItem(WII_STORAGE_KEY, JSON.stringify(this.settings)); } catch (e) { /* kept for this visit only */ }
    if (this.onSettings) this.onSettings();
  }
};
WiiRemote.load();
