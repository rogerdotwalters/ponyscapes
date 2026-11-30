'use strict';
/* TOOLS - the generic controller mapping (public/js/client/input/padMapping.js) in Node:  node tools/test-padmap.js
 * presets, a hat D-pad, an analog trigger, the press-each-button set-up, and what is kept in storage. */
const assert = require('assert'), fs = require('fs'), path = require('path'), vm = require('vm');
let passed = 0, failed = 0;
const test = (name, fn) => { try { fn(); passed++; console.log('  ok   ' + name); } catch (e) { failed++; console.log('  FAIL ' + name + '\n       ' + String(e.stack || e).split('\n').slice(0, 4).join('\n       ')); } };
const load = (stored) => {
  const store = {}; if (stored) store['ponyscapes.padmap.v1'] = JSON.stringify(stored);
  const ctx = vm.createContext({ localStorage: { getItem: k => (k in store ? store[k] : null), setItem: (k, v) => { store[k] = v; } }, JSON, Math, Object, Number });
  vm.runInContext(fs.readFileSync(path.join(__dirname, '..', 'public/js/client/input/padMapping.js'), 'utf8') + '\n;globalThis.PadMapping = PadMapping;', ctx);
  return { P: ctx.PadMapping, store };
};
const mkPad = (id, mapping, nb, axes) => { const pad = { id, mapping, index: 0, connected: true, buttons: Array.from({ length: nb }, () => ({ pressed: false, value: 0 })), axes: axes.slice() }; pad.press = (i, on) => { pad.buttons[i].pressed = on; pad.buttons[i].value = on ? 1 : 0; }; return pad; };
const names = set => [...set].sort().join(',');

test('a "standard" pad reads the usual layout', () => {
  const { P } = load(), pad = mkPad('Xbox 360 Controller', 'standard', 17, [0, 0, 0, 0]);
  pad.press(1, true); pad.press(9, true); pad.press(14, true); pad.axes[0] = 0.8; pad.axes[3] = -0.6;
  const r = P.read(pad);
  assert.strictEqual(names(r.down), 'A,LEFT,PLUS');
  assert.strictEqual(r.left.x, 0.8); assert.strictEqual(r.right.y, -0.6);
  assert.strictEqual(P.isGuess(pad), false);
});

test('a Switch-style pad that is not "standard" gets the Switch preset and a hat D-pad', () => {
  const { P } = load(), pad = mkPad('Performance Designed Products Rock Candy (Vendor: 0e6f Product: 0187)', '', 14, [0, 0, 0, 0, 0, 0, 0, 0, 0, 1.286]);
  assert.strictEqual(P.isGuess(pad), true);
  pad.press(0, true); pad.press(9, true);
  assert.strictEqual(names(P.read(pad).down), 'B,PLUS');
  pad.press(0, false); pad.press(9, false);
  for (const [v, want] of [[-1, 'UP'], [-0.429, 'RIGHT'], [0.143, 'DOWN'], [0.714, 'LEFT'], [-0.714, 'RIGHT,UP'], [1.286, '']]) { pad.axes[9] = v; assert.strictEqual(names(P.read(pad).down), want, 'hat ' + v); }
});

test('set-up learns scrambled buttons, a hat, an analog trigger and the sticks', () => {
  const { P, store } = load(), pad = mkPad('Mystery Pad', '', 8, [0, 0, 0, 0, -1, 0, 1.286]);
  let changes = 0; P.startLearning(pad, () => changes++); P.feed(pad);                       // (a frame of nothing pressed: the set-up first waits for everything to be let go)
  const press = fn => { fn(true); P.feed(pad); fn(false); P.feed(pad); };                    // press, let go
  const btn = i => press(on => pad.press(i, on)), axis = (i, v, rest) => press(on => { pad.axes[i] = on ? v : rest; });
  btn(7); btn(6); btn(5); btn(4);                                                           // A B X Y
  btn(3); btn(2);                                                                           // L R
  axis(4, 1, -1); btn(1);                                                                   // ZL on an analog trigger axis (rests at -1), ZR a button
  btn(0);                                                                                   // MINUS
  for (let i = 0; i < 3; i++) { P.skipStep(); P.feed(pad); }                                // PLUS (this pad has none), LS, RS
  for (const v of [-1, 0.143, 0.714, -0.429]) axis(6, v, 1.286);                            // the hat: UP DOWN LEFT RIGHT
  for (const i of [2, 3, 0, 1]) axis(i, 0.9, 0);                                            // LX LY RX RY
  assert.strictEqual(P.learning, null, 'finished');
  const m = P.settings.maps['Mystery Pad'];
  assert.strictEqual(JSON.stringify(m.buttons), JSON.stringify({ A: 7, B: 6, X: 5, Y: 4, L: 3, R: 2, ZL: 't4', ZR: 1, MINUS: 0, UP: 'h6:-1.000', DOWN: 'h6:0.143', LEFT: 'h6:0.714', RIGHT: 'h6:-0.429' }));
  assert.strictEqual(JSON.stringify(m.axes), JSON.stringify({ LX: 2, LY: 3, RX: 0, RY: 1 }));
  assert(changes > 5 && store['ponyscapes.padmap.v1'], 'saved');
  pad.press(7, true); pad.axes[4] = 1; pad.axes[6] = 0.714; pad.axes[2] = 0.7;
  const r = P.read(pad);
  assert.strictEqual(names(r.down), 'A,LEFT,ZL'); assert.strictEqual(r.left.x, 0.7);
  assert.strictEqual(P.isGuess(pad), false);
});

test('what is kept is checked on the way back in; bad entries are dropped', () => {
  const { P } = load({ bigTools: 'on', maps: { 'Pad X': { buttons: { A: 3, B: 'zzz', X: 'a2+', Y: 'h9:0.5', ZL: 't4', FAKE: 1 }, axes: { LX: 5, LY: 99 } }, 'Bad': 5 } });
  assert.strictEqual(P.settings.bigTools, 'on');
  assert.strictEqual(JSON.stringify(P.settings.maps['Pad X'].buttons), JSON.stringify({ A: 3, X: 'a2+', Y: 'h9:0.5', ZL: 't4' }));
  assert.strictEqual(JSON.stringify(P.settings.maps['Pad X'].axes), JSON.stringify({ LX: 5 }));
  assert.strictEqual(P.settings.maps['Bad'], undefined);
});

test('the big tool bar follows the setting', () => {
  const { P } = load();
  assert.strictEqual(P.wantsBigTools(true), true); assert.strictEqual(P.wantsBigTools(false), false);
  P.setBigTools('on'); assert.strictEqual(P.wantsBigTools(false), true);
  P.setBigTools('off'); assert.strictEqual(P.wantsBigTools(true), false);
});

console.log(passed + ' passed' + (failed ? ', ' + failed + ' FAILED' : ''));
process.exit(failed ? 1 : 0);
