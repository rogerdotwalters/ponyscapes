'use strict';
/* CLIENT - button ICONS for the controller prompts: instead of a letter in a box, a small drawing of where the button is.
 *   face button (A B X Y)    the four buttons in their diamond, the one meant lit gold (with its printed letter); the others dim
 *   shoulder (L R ZL ZR)     the top of the pad seen from the front: the bumper above, the trigger below it and in front, on the correct side; the one meant lit
 *   D-pad                    the cross, the arm meant lit (all four for the whole pad, up / down together for the step buttons)
 *   sticks                   a stick with an arrow (a click in is a stick with a dot)
 *   + - HOME                 the round button with its mark
 * padIcon(name, pad) returns an inline <svg>; `pad.label(name)` supplies the printed letters of the pad in use (Switch, Xbox, PlayStation). */
const PAD_ICON = { on: '#f2cf7a', onInk: '#2a170c', off: '#5d6270', body: '#30343e', line: '#14100b', light: '#e9ecf3' };

const padIconEsc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

/** The four face buttons; `lit` is the one to light (A right, B bottom, X top, Y left: positional, like the Switch pad). */
function padFaceIcon(lit, pad) {
  const at = { X: [16, 7], Y: [6, 16], A: [26, 16], B: [16, 25] };
  const dots = Object.entries(at).map(([b, [x, y]]) => {
    const on = b === lit;
    return `<circle cx="${x}" cy="${y}" r="5.2" fill="${on ? PAD_ICON.on : PAD_ICON.off}" stroke="${PAD_ICON.line}" stroke-width="1.4"/>` +
      (on ? `<text x="${x}" y="${y + 3.4}" text-anchor="middle" font-size="9.5" font-weight="700" font-family="Georgia,serif" fill="${PAD_ICON.onInk}">${padIconEsc(pad.label(b))}</text>` : '');
  }).join('');
  return `<svg viewBox="0 0 32 32" width="30" height="30">${dots}</svg>`;
}

/** A shoulder: bumper (L / R) on top, trigger (ZL / ZR) below and in front. The left one leans left, the right one is its mirror. */
function padShoulderIcon(name, pad) {
  const right = name === 'R' || name === 'ZR', trigger = name === 'ZL' || name === 'ZR', f = on => (on ? PAD_ICON.on : PAD_ICON.off);
  const art = '<rect x="1.5" y="2" width="41" height="28" rx="6" fill="' + PAD_ICON.body + '" stroke="' + PAD_ICON.line + '" stroke-width="1.2"/>' +
    `<path d="M5 12 Q5 4.5 13 4.5 H41 V12 Z" fill="${f(!trigger)}" stroke="${PAD_ICON.line}" stroke-width="1.4" stroke-linejoin="round"/>` +                    // the bumper: on top, rounded on the OUTER side (the left for L)
    `<path d="M14 15.5 H41 V28.5 H14 Q3 28.5 3 22 Q3 15.5 14 15.5 Z" fill="${f(trigger)}" stroke="${PAD_ICON.line}" stroke-width="1.4" stroke-linejoin="round"/>`;   // the trigger: below and in front, swelling toward the outside
  const text = `<text x="${right ? 21 : 23}" y="${trigger ? 25 : 10.6}" text-anchor="middle" font-size="${trigger ? 9 : 6.5}" font-weight="700" font-family="Georgia,serif" fill="${PAD_ICON.onInk}">${padIconEsc(pad.label(name))}</text>`;   // (outside the mirror: letters never read backwards)
  return `<svg viewBox="0 0 44 32" width="40" height="29">${right ? '<g transform="translate(44 0) scale(-1 1)">' : '<g>'}${art}</g>${text}</svg>`;
}

/** The cross; `arms` lists the arms to light ('UP' 'DOWN' 'LEFT' 'RIGHT'). */
function padDpadIcon(arms) {
  const arm = (k, x, y, w, h) => `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="2" fill="${arms.includes(k) ? PAD_ICON.on : PAD_ICON.off}" stroke="${PAD_ICON.line}" stroke-width="1.3"/>`;
  return `<svg viewBox="0 0 32 32" width="30" height="30">${arm('UP', 11, 2, 10, 13)}${arm('DOWN', 11, 17, 10, 13)}${arm('LEFT', 2, 11, 13, 10)}${arm('RIGHT', 17, 11, 13, 10)}<rect x="11" y="11" width="10" height="10" fill="${PAD_ICON.off}" stroke="${PAD_ICON.line}" stroke-width="1.3"/></svg>`;
}

/** A stick: a ring and a cap; `press` puts a dot on it (click it in), `which` leans an arrow on its side. */
function padStickIcon(which, press) {
  const cx = which === 'R' ? 17 : 15;
  return `<svg viewBox="0 0 32 32" width="30" height="30"><circle cx="16" cy="16" r="13" fill="${PAD_ICON.body}" stroke="${PAD_ICON.line}" stroke-width="1.4"/>` +
    `<circle cx="16" cy="16" r="8.5" fill="${press ? PAD_ICON.on : PAD_ICON.off}" stroke="${PAD_ICON.line}" stroke-width="1.4"/>` +
    (press ? `<circle cx="16" cy="16" r="2.6" fill="${PAD_ICON.onInk}"/>` : `<path d="M16 9.5 L16 22.5 M9.5 16 L22.5 16" stroke="${PAD_ICON.onInk}" stroke-width="1.6" opacity=".6"/>`) +
    `<text x="${cx}" y="30.5" text-anchor="middle" font-size="7" font-weight="700" font-family="Georgia,serif" fill="${PAD_ICON.light}">${which}</text></svg>`;
}

/** + and -, HOME: the small round button with its mark. */
function padRoundIcon(mark) {
  const glyph = mark === 'PLUS' ? '<path d="M10 16 H22 M16 10 V22" stroke="' + PAD_ICON.onInk + '" stroke-width="2.6" stroke-linecap="round"/>'
    : mark === 'MINUS' ? '<path d="M10 16 H22" stroke="' + PAD_ICON.onInk + '" stroke-width="2.6" stroke-linecap="round"/>'
    : '<path d="M9 17 L16 10 L23 17 M11 16 V23 H21 V16" fill="none" stroke="' + PAD_ICON.onInk + '" stroke-width="2.2" stroke-linejoin="round" stroke-linecap="round"/>';
  return `<svg viewBox="0 0 32 32" width="30" height="30"><circle cx="16" cy="16" r="12.5" fill="${PAD_ICON.on}" stroke="${PAD_ICON.line}" stroke-width="1.5"/>${glyph}</svg>`;
}

/** The icon for a Switch-layout button name, as <span class="padIc" title="..."><svg></svg></span>. */
function padIcon(name, pad) {
  let svg;
  if ('ABXY'.includes(name) && name.length === 1) svg = padFaceIcon(name, pad);
  else if (/^(L|R|ZL|ZR)$/.test(name)) svg = padShoulderIcon(name, pad);
  else if (name === 'DPAD') svg = padDpadIcon(['UP', 'DOWN', 'LEFT', 'RIGHT']);
  else if (name === 'UPDOWN') svg = padDpadIcon(['UP', 'DOWN']);
  else if (['UP', 'DOWN', 'LEFT', 'RIGHT'].includes(name)) svg = padDpadIcon([name]);
  else if (name === 'LSTICK') svg = padStickIcon('L', false);
  else if (name === 'RSTICK') svg = padStickIcon('R', false);
  else if (name === 'LS') svg = padStickIcon('L', true);
  else if (name === 'RS') svg = padStickIcon('R', true);
  else if (name === 'PLUS' || name === 'MINUS' || name === 'HOME') svg = padRoundIcon(name);
  else return `<span class="padIc text" title="${padIconEsc(pad.label(name))}">${padIconEsc(pad.label(name))}</span>`;
  return `<span class="padIc ${name.length > 1 && /^(L|R|ZL|ZR)$/.test(name) ? 'wide' : ''}" title="${padIconEsc(pad.label(name))}">${svg}</span>`;
}
