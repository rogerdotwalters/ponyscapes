'use strict';
/* TOOLS - THE DRAGON IMAGE PIPELINE:  node tools/dragon-pipeline.js [previewDir]
 * Spike and Puff start as hi-res vector illustrations (SVG, drawn below, eight times the sprite size) and are turned into pixel sprites at the
 * ponies' pixel size:
 *   1. ART      each frame is an SVG: curved silhouettes, layered cel shading lit from the upper left (shadow, mid, base, a lit rim, highlights),
 *               every part stroked in a darker shade of its own colour, details (belly plates, claws, lashes, a bow, wing bones)
 *   2. RENDER   Chromium (Playwright) rasterises it with crisp edges. Colours in the art are KEYS, not colours: each one says "material m,
 *               tone t" (scales, belly, spines, eye, iris, ink, shine, claw, bow, wing...; tone 1 highlight .. 5 deep shadow, 6 outline)
 *   3. REDUCE   every 8 x 8 block becomes one pixel: mostly empty blocks are dropped, otherwise the key that wins, where small, important
 *               things (ink, shines, claws, outlines, the iris) weigh more than big areas so eyes and claws survive the shrink
 *   4. CLEAN    a pixel touching empty space becomes its material's outline (as the ponies are outlined); lone pixels are removed
 *   5. EMIT     public/js/client/render/dragonSprites.js: each frame as rows of two-letter codes (material letter + tone digit, '..' empty).
 *               dragonArt.js paints them in a palette, so Puff can be any colour.
 * Run it again after changing the art; it overwrites dragonSprites.js. */
const fs = require('fs'), path = require('path');
const { chromium } = require('playwright');

const MATS = 'SFBGEIKWCRNnTPM';      // scales, far scales, belly, spines, eye white, iris, ink, shine, claw/horn, bow, wing, far wing, wing bone, blush, mouth
const UP = 8;
const key = (m, t) => { const i = MATS.indexOf(m); return `rgb(${8 + i * 16},${10 + t * 35},123)`; };
const E = (cx, cy, rx, ry) => `M${cx - rx},${cy} a${rx},${ry} 0 1,0 ${2 * rx},0 a${rx},${ry} 0 1,0 ${-2 * rx},0 Z`;
/** A spine / frill: a fat leaf from a base point, `len` long at angle `ang` (degrees), `w` wide. */
function spineD(x, y, len, ang, w) {
  const a = ang * Math.PI / 180, ux = Math.cos(a), uy = Math.sin(a), nx = -uy * w / 2, ny = ux * w / 2, tx = x + ux * len, ty = y + uy * len;
  return `M${x - nx},${y - ny} Q${x - nx * 0.9 + ux * len * 0.55},${y - ny * 0.9 + uy * len * 0.55} ${tx},${ty} Q${x + nx * 0.9 + ux * len * 0.55},${y + ny * 0.9 + uy * len * 0.55} ${x + nx},${y + ny} Q${x - ux * w * 0.35},${y - uy * w * 0.35} ${x - nx},${y - ny} Z`;
}
let clipN = 0;
/** One shaded part: deep shadow, shadow, a lit rim and the base colour as copies of the shape shifted towards the light, then highlight spots,
 *  all inside the shape; then its outline. o: { s (shading offset), hl: [[cx, cy, rx, ry]], sw (outline width), rim, noLine, clip } */
function part(d, m, o = {}) {
  const id = 'c' + (++clipN), s = o.s === undefined ? 2.2 : o.s, rim = o.rim === undefined ? 1 : o.rim;
  const clip = o.clip ? `<clipPath id="${id}o"><path d="${o.clip}"/></clipPath>` : '';
  let g = `${clip}<clipPath id="${id}"><path d="${d}"/></clipPath><g ${o.clip ? `clip-path="url(#${id}o)"` : ''}><g clip-path="url(#${id})">`;
  g += `<path d="${d}" fill="${key(m, 5)}"/>`;
  g += `<path d="${d}" fill="${key(m, 4)}" transform="translate(${-s * 0.5},${-s * 0.7})"/>`;
  g += `<path d="${d}" fill="${key(m, 2)}" transform="translate(${-s * 1.25},${-s * 1.6})"/>`;
  g += `<path d="${d}" fill="${key(m, 3)}" transform="translate(${-s * 1.25 + rim},${-s * 1.6 + rim})"/>`;
  for (const [cx, cy, rx, ry] of o.hl || []) g += `<path d="${E(cx, cy, rx, ry)}" fill="${key(m, 2)}"/><path d="${E(cx - rx * 0.15, cy - ry * 0.15, rx * 0.5, ry * 0.5)}" fill="${key(m, 1)}"/>`;
  g += (o.extra || '') + '</g>';
  if (!o.noLine) g += `<path d="${d}" fill="none" stroke="${key(m, 6)}" stroke-width="${o.sw || 2.2}" stroke-linejoin="round"/>`;
  return g + '</g>';
}
const flatPart = (d, m, t, o = {}) => `<path d="${d}" fill="${key(m, t)}"${o.line ? ` stroke="${key(o.lineM || m, 6)}" stroke-width="${o.line}"` : ''}/>`;
const line = (d, m, t, w) => `<path d="${d}" fill="none" stroke="${key(m, t)}" stroke-width="${w}" stroke-linecap="round" stroke-linejoin="round"/>`;
const svg = (W, H, unit, body) => `<svg xmlns="http://www.w3.org/2000/svg" width="${W * UP}" height="${H * UP}" viewBox="0 0 ${W / unit} ${H / unit}" shape-rendering="crispEdges">${body}</svg>`;

/** A big glossy eye: white, an iris darker at the top and lighter at the bottom, the pupil, a big and a small shine. */
function eye(cx, cy, rx, ry, face, lashes) {
  if (face === 'blink') return line(`M${cx - rx},${cy + 1} Q${cx},${cy + ry * 0.62} ${cx + rx},${cy + 1}`, 'K', 3, 1.8) + (lashes ? line(`M${cx + rx - 0.4},${cy + 1.2} L${cx + rx + 2.4},${cy - 0.2}`, 'K', 3, 1.1) + line(`M${cx + rx - 1.6},${cy + 2.6} L${cx + rx + 1.4},${cy + 2.8}`, 'K', 3, 1.1) : '');
  if (face === 'happy') return line(`M${cx - rx},${cy + 1.5} Q${cx},${cy - ry * 0.85} ${cx + rx},${cy + 1.5}`, 'K', 3, 2);
  const ix = cx + rx * 0.22, iy = cy + ry * 0.12, irx = rx * 0.74, iry = ry * 0.76, id = 'ir' + (++clipN);
  let g = `<path d="${E(cx, cy, rx, ry)}" fill="${key('E', 3)}" stroke="${key('K', 3)}" stroke-width="1.5"/>`;
  g += `<clipPath id="${id}"><path d="${E(ix, iy, irx, iry)}"/></clipPath><g clip-path="url(#${id})"><rect x="${ix - irx}" y="${iy - iry}" width="${2 * irx}" height="${2 * iry}" fill="${key('I', 3)}"/>` +
       `<rect x="${ix - irx}" y="${iy - iry}" width="${2 * irx}" height="${iry * 0.5}" fill="${key('I', 4)}"/><rect x="${ix - irx}" y="${iy + iry * 0.45}" width="${2 * irx}" height="${iry}" fill="${key('I', 2)}"/></g>`;
  g += `<path d="${E(ix, iy, irx, iry)}" fill="none" stroke="${key('K', 3)}" stroke-width="0.9"/>`;
  g += `<path d="${E(cx + rx * 0.32, iy, rx * 0.3, ry * 0.36)}" fill="${key('K', 3)}"/>`;
  g += `<path d="${E(cx - rx * 0.12, cy - ry * 0.4, Math.max(1.3, rx * 0.32), Math.max(1.4, ry * 0.27))}" fill="${key('W', 3)}"/><path d="${E(cx + rx * 0.58, cy + ry * 0.6, 0.95, 0.95)}" fill="${key('W', 3)}"/>`;
  g += line(`M${cx - rx * 0.9},${cy - ry * 0.55} Q${cx},${cy - ry * 1.18} ${cx + rx * 0.95},${cy - ry * 0.6}`, 'K', 3, 1.2);       // (the upper lid, a little heavier)
  if (lashes) g += line(`M${cx + rx * 0.7},${cy - ry * 0.75} L${cx + rx + 1.8},${cy - ry * 1.05}`, 'K', 3, 1.1) + line(`M${cx + rx * 0.92},${cy - ry * 0.42} L${cx + rx + 2.4},${cy - ry * 0.52}`, 'K', 3, 1.1);
  return g;
}

/* ---- SPIKE: 46 x 58 pixels, half a design unit each; feet on y = 112 ---- */
function spikeSVG(state) {
  clipN = 0;
  const step = state === 'step', b = step ? -2 : 0, lx = step ? 6 : 0, fx = step ? -5 : 0, lift = step ? 3 : 0;
  const T = (x, y) => `${x},${y + b}`;
  let g = '';
  // the tail, curling up behind, with a green spade
  g += part(`M${T(34, 88)} C${T(24, 97)} ${T(13, 105)} ${T(4, 101)} C${T(-2, 98)} ${T(-1, 86)} ${T(6, 82)} C${T(9, 80)} ${T(13, 81)} ${T(13, 85)} C${T(9, 86)} ${T(7, 90)} ${T(10, 93)} C${T(15, 97)} ${T(24, 90)} ${T(31, 81)} Z`, 'S', { hl: [[6, 86 + b, 2, 1.6]] });
  g += part(spineD(7, 81 + b, 10, -100, 8), 'G', { s: 1.2 }) + part(spineD(5, 84 + b, 8, -155, 7), 'G', { s: 1.2 });
  // the far leg and arm
  g += part(E(31 + fx, 97 + b, 8, 9), 'F') + part(`M${27 + fx},109 C${27 + fx},104 ${36 + fx},103 ${42 + fx},105 C${45 + fx},106 ${45 + fx},110 ${42 + fx},111 L${29 + fx},111 C${27 + fx},111 ${27 + fx},110 ${27 + fx},109 Z`, 'F', { s: 1.2 });
  g += part(`M${T(36, 66)} C${T(33, 70)} ${T(29, 75)} ${T(28, 81)} C${T(30, 84)} ${T(34, 83)} ${T(35, 79)} C${T(36, 75)} ${T(39, 71)} ${T(41, 68)} Z`, 'F', { s: 1.2 });
  // spines down the back, frills behind the head
  for (const [x, y, a] of [[27, 56, -150], [24, 65, -165], [23, 75, 180], [25, 85, 168]]) g += part(spineD(x, y + b, 12, a, 10), 'G', { s: 1.4 });
  for (const [x, y, a] of [[35, 32, -158], [34, 41, 176]]) g += part(spineD(x, y + b, 15, a, 12), 'G', { s: 1.6 });
  // the body, a round pear
  const body = `M${T(40, 56)} C${T(52, 56)} ${T(58, 66)} ${T(58, 80)} C${T(58, 92)} ${T(51, 99)} ${T(41, 99)} C${T(30, 99)} ${T(23, 91)} ${T(23, 79)} C${T(23, 66)} ${T(29, 56)} ${T(40, 56)} Z`;
  g += part(body, 'S', { hl: [[33, 65 + b, 4.5, 6]], s: 3 });
  // the belly, in plates
  const belly = `M${T(46, 63)} C${T(54, 65)} ${T(57.5, 73)} ${T(57.5, 82)} C${T(57.5, 92)} ${T(52, 97.5)} ${T(46, 97.5)} C${T(40, 97.5)} ${T(37, 90)} ${T(37, 81)} C${T(37, 72)} ${T(40, 63)} ${T(46, 63)} Z`;
  g += part(belly, 'B', { clip: body, s: 2, extra: [70, 76, 82, 88, 94].map(y => line(`M${T(36, y)} Q${T(47, y + 2)} ${T(58, y - 0.5)}`, 'B', 5, 1.3)).join('') });
  // the near leg: thigh, foot, three claws
  g += part(E(45 + lx, 95 + b, 10, 10), 'S', { hl: [[41 + lx, 90 + b, 3.5, 3]], s: 2.4 });
  g += part(`M${40 + lx},${106 - lift} C${42 + lx},${101 - lift} ${52 + lx},${101 - lift} ${58 + lx},${103 - lift} C${62 + lx},${104 - lift} ${62 + lx},${109 - lift} ${58 + lx},${110 - lift} L${42 + lx},${110 - lift} C${39 + lx},${110 - lift} ${39 + lx},${108 - lift} ${40 + lx},${106 - lift} Z`, 'S', { s: 1.4 });
  for (const [x, y] of [[59.6, 108.2], [56.6, 109.6], [53.6, 110]]) g += flatPart(E(x + lx, y - lift, 1.6, 1.4), 'C', 2, { line: 0.6 });
  // the near arm and its clawed hand, held up
  g += part(`M${T(47, 62)} C${T(54, 63)} ${T(60, 68)} ${T(62.5, 74)} C${T(63.5, 78)} ${T(60, 80)} ${T(58, 78)} C${T(56, 74)} ${T(52, 71)} ${T(46, 70)} Z`, 'S', { s: 1.6, hl: [[53, 65 + b, 3, 1.4]] });
  g += part(E(62, 78 + b, 4.6, 4.2), 'S', { s: 1.2 });
  for (const [x, y] of [[66.6, 78.4], [65.6, 81.6]]) g += flatPart(E(x, y + b, 1.5, 1.3), 'C', 2, { line: 0.6 });
  // spines on the head, then the head with its snout
  for (const [x, y, a] of [[46, 26, -100], [39, 27, -125], [33, 32, -148]]) g += part(spineD(x, y + b, 13, a, 11), 'G', { s: 1.5 });
  const head = `M${T(50, 25)} C${T(61, 25)} ${T(68, 32)} ${T(69, 40)} C${T(76, 40)} ${T(80.5, 44)} ${T(80.5, 49)} C${T(80.5, 55)} ${T(74, 58.5)} ${T(66, 58.5)} C${T(60, 58.5)} ${T(56, 59.5)} ${T(50, 59.5)} C${T(38, 59.5)} ${T(31, 51)} ${T(31, 42)} C${T(31, 32)} ${T(39, 25)} ${T(50, 25)} Z`;
  g += part(head, 'S', { s: 3, hl: [[45, 32 + b, 7, 3.6], [71, 43.5 + b, 4.5, 1.8]], extra: `<path d="${E(71, 52.5 + b, 6.5, 3.2)}" fill="${key('S', 2)}"/>` + line(`M${T(37, 50)} Q${T(42, 55)} ${T(49, 56)}`, 'S', 5, 1.2) });
  g += eye(57, 38 + b, 6.8, 8.8, state === 'blink' ? 'blink' : 'open', false);
  g += line(`M${T(49.5, 28.4)} Q${T(54, 26.4)} ${T(58.6, 27.6)}`, 'S', 6, 1.5);                          // a brow
  g += line(`M${T(62.5, 54)} Q${T(69, 58.2)} ${T(75.5, 54)}`, 'S', 6, 1.5);                              // a wide grin
  g += flatPart(`M${T(68.6, 56.4)} L${T(71, 56.6)} L${T(69.9, 59.4)} Z`, 'W', 3);                        // one little fang
  g += flatPart(E(76, 45 + b, 1.1, 0.9), 'S', 6);                                                       // the nostril
  return svg(46, 58, 0.5, g);
}

/* ---- PUFF: 46 x 46 pixels, 0.6 of a design unit each; her centre at (46, 44) ---- */
function puffSVG(flap, face) {
  clipN = 0;
  let g = '';
  const wing = (dx, dy, mem, far) => {
    const P = (x, y) => `${x + dx},${y + dy}`;
    const up = flap;
    const d = up ? `M${P(38, 46)} L${P(28, 18)} L${P(18, 3)} Q${P(18, 12)} ${P(15, 18)} Q${P(10, 10)} ${P(5, 13)} Q${P(9, 22)} ${P(12, 28)} Q${P(6, 26)} ${P(3, 30)} Q${P(12, 39)} ${P(22, 40)} Q${P(28, 46)} ${P(32, 51)} Z`
                 : `M${P(38, 46)} L${P(22, 45)} L${P(3, 39)} Q${P(9, 45)} ${P(12, 48)} Q${P(5, 50)} ${P(3, 55)} Q${P(9, 57)} ${P(13, 58)} Q${P(10, 62)} ${P(13, 66)} Q${P(19, 60)} ${P(24, 60)} Q${P(28, 59)} ${P(32, 57)} Z`;
    let w = part(d, mem, { s: 2, rim: 1.2 });
    const elbow = up ? [28 + dx, 18 + dy] : [22 + dx, 45 + dy], tips = up ? [[18, 3], [5, 13], [3, 30]] : [[3, 39], [3, 55], [13, 66]];
    const bone = far ? 'n' : 'T';
    w += line(`M${P(38, 46)} Q${(38 + dx + elbow[0]) / 2 - 1},${(46 + dy + elbow[1]) / 2 - 1} ${elbow[0]},${elbow[1]}`, bone, 6, 3.4) + line(`M${P(38, 46)} Q${(38 + dx + elbow[0]) / 2 - 1},${(46 + dy + elbow[1]) / 2 - 1} ${elbow[0]},${elbow[1]}`, bone, 2, 1.8);
    for (const [x, y] of tips) w += line(`M${elbow[0]},${elbow[1]} L${x + dx},${y + dy}`, bone, far ? 5 : 4, 1.3);
    w += flatPart(E(elbow[0], elbow[1], 1.8, 1.8), bone, 2, { line: 0.7 });
    return w;
  };
  g += wing(9, -3, 'n', true);
  // the tail, curling under her, a heart at its tip
  g += part(`M34,62 C26,70.5 14,72.5 9,64.5 C6,59 9,53 13.5,53 C15.5,55 14.5,57 13.5,58 C12,61.5 16.5,65.5 21.5,63.5 C26,61.5 30,58.5 32,56 Z`, 'S', { s: 1.6 });
  g += part(`M12.5,55.5 C8.6,52.4 7.6,49 10.4,47.8 C11.5,47.4 12.3,48.1 12.5,48.9 C12.7,48.1 13.5,47.4 14.6,47.8 C17.4,49 16.4,52.4 12.5,55.5 Z`, 'N', { s: 1, sw: 1.6 });
  g += part(E(49, 71, 4.4, 3.7), 'F', { s: 1.2 });
  g += wing(0, 0, 'N', false);
  // the body, round and soft, a pale tummy in plates
  const body = E(42, 58, 13.5, 13);
  g += part(body, 'S', { s: 2.6, hl: [[36.5, 51, 4.5, 3.6]] });
  g += part(E(47, 61, 8.5, 10), 'B', { clip: body, s: 1.6, extra: [55, 60, 65, 70].map(y => line(`M38,${y} Q47,${y + 1.6} 57,${y - 0.4}`, 'B', 5, 1.1)).join('') });
  g += part(E(41, 71, 4.6, 3.9), 'S', { s: 1.2 });                                                          // the near foot
  g += flatPart(E(44, 72.6, 1, 0.8), 'C', 2) + flatPart(E(41.6, 73.6, 1, 0.8), 'C', 2);                    // (two tiny toes)
  g += part(`M49.5,53.5 C54,54.5 57,57.5 58.3,61 C58.8,63.3 56.6,64.4 55.5,62.6 C54.4,60.2 52,58.3 48.8,58.2 Z`, 'S', { s: 1 }) + part(E(57.6, 62.6, 2.7, 2.5), 'S', { s: 0.8 });
  // frills behind her cheek, her horns, her head
  for (const [x, y, a] of [[34, 30, -165], [34, 38, 170]]) g += part(spineD(x, y, 10, a, 8.5), 'N', { s: 1.2 });
  g += part(`M40.5,24.5 Q35.5,17 36.2,10.2 Q42.5,14.5 45.5,21.5 Z`, 'C', { s: 1.2, sw: 1.6 }) + part(`M49,21.5 Q49.8,14 51.6,8.6 Q55.6,14.6 55.4,22.4 Z`, 'C', { s: 1.2, sw: 1.6 });
  const head = `M48,20.5 C58,20.5 64,26 65,33 C69,33.5 71.2,36.5 71.2,40 C71.2,44.5 67,47.2 62,47.2 C59,48.2 54,49.6 48,49.6 C38,49.6 31.4,43 31.4,35 C31.4,26.5 38,20.5 48,20.5 Z`;
  g += part(head, 'S', { s: 2.6, hl: [[42.5, 27, 6, 3.2], [63.5, 36, 3.4, 1.7]] });
  g += flatPart(E(59.4, 44, 3.6, 2.2), 'P', 3);                                                            // a rosy cheek
  // the bow: two loops, their shadowed insides, two tails and a knot
  for (const s of [-1, 1]) {
    g += part(`M47,18.5 C${47 + s * 4},13 ${47 + s * 11},12.6 ${47 + s * 11.6},17.8 C${47 + s * 11.6},23.2 ${47 + s * 4},23 47,18.5 Z`, 'R', { s: 1.4, sw: 1.6 });
    g += flatPart(E(47 + s * 6.6, 18.2, 1.9, 1.5), 'R', 5);
    g += part(`M${47 + s * 1.5},20 L${47 + s * 5},26.8 L${47 + s * 1.2},25.6 Z`, 'R', { s: 0.8, sw: 1.3 });
  }
  g += part(E(47, 18.8, 2.7, 3), 'R', { s: 0.8, sw: 1.4 });
  g += eye(53, 32, 5.6, 7.2, face, true);
  if (face === 'happy') g += flatPart(`M62.4,44 Q65.6,49.6 69.2,44.4 Z`, 'M', 3, { line: 1, lineM: 'S' });
  else g += line(`M63,44.6 Q65.6,46.6 68.2,44.8`, 'S', 6, 1.3);
  g += flatPart(E(69.5, 37.5, 0.9, 0.75), 'S', 6);
  return svg(46, 46, 0.6, g);
}

/* ---- the pipeline ---- */
async function main() {
  const preview = process.argv[2] || '';
  const frames = { spike: {}, puff: {} };
  for (const st of ['stand', 'blink', 'step']) frames.spike[st] = { svg: spikeSVG(st), w: 46, h: 58, ground: 56 };
  for (const flap of [1, 0]) for (const face of ['open', 'blink', 'happy']) frames.puff[(flap ? 'up' : 'down') + '.' + face] = { svg: puffSVG(!!flap, face), w: 46, h: 46, cx: 28, cy: 26 };
  const browser = await chromium.launch(), page = await browser.newPage();
  await page.setContent('<html><body></body></html>');
  const out = { spike: {}, puff: {} };
  for (const who of ['spike', 'puff']) for (const [name, f] of Object.entries(frames[who])) {
    const rows = await page.evaluate(async ({ svgText, w, h, UP, MATS }) => {
      const img = new Image(); img.src = 'data:image/svg+xml;base64,' + btoa(svgText); await img.decode();
      const c = document.createElement('canvas'); c.width = w * UP; c.height = h * UP; const g = c.getContext('2d'); g.imageSmoothingEnabled = false; g.drawImage(img, 0, 0);
      const data = g.getImageData(0, 0, c.width, c.height).data;
      const decode = (r, gg, b) => { if (Math.abs(b - 123) > 6) return null; const m = Math.round((r - 8) / 16), t = Math.round((gg - 10) / 35); if (m < 0 || m >= MATS.length || t < 1 || t > 6) return null; if (Math.abs(8 + m * 16 - r) > 5 || Math.abs(10 + t * 35 - gg) > 8) return null; return MATS[m] + t; };
      const weight = k => (k[1] === '6' ? 2.4 : 1) * ({ K: 1.7, W: 3.2, C: 2.6, I: 1.4, E: 2.2, P: 0.8, M: 1.6 }[k[0]] || 1);
      const grid = [];
      for (let y = 0; y < h; y++) { const row = []; for (let x = 0; x < w; x++) {
        const count = {}; let solid = 0, small = 0;
        for (let dy = 0; dy < UP; dy++) for (let dx = 0; dx < UP; dx++) {
          const i = ((y * UP + dy) * c.width + x * UP + dx) * 4; if (data[i + 3] < 128) continue;
          const k = decode(data[i], data[i + 1], data[i + 2]); if (!k) continue; solid++; count[k] = (count[k] || 0) + 1; if ('KWC'.includes(k[0])) small++;
        }
        if (solid < UP * UP * 0.36 && small < UP * UP * 0.16) { row.push('..'); continue; }
        let best = '..', bs = -1; for (const k in count) { const s = count[k] * weight(k); if (s > bs) { bs = s; best = k; } }
        row.push(best);
      } grid.push(row); }
      // clean: lone pixels go; a pixel on the silhouette takes its material's outline tone (ink stays ink, shines and blush stay as they are)
      const at = (x, y) => (x < 0 || y < 0 || x >= w || y >= h) ? '..' : grid[y][x];
      for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (grid[y][x] !== '..' && [[1, 0], [-1, 0], [0, 1], [0, -1]].every(([a, b]) => at(x + a, y + b) === '..')) grid[y][x] = '..';
      const out = grid.map(r => r.slice());
      for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
        const k = grid[y][x]; if (k === '..' || 'KWP'.includes(k[0])) continue;
        if ([[1, 0], [-1, 0], [0, 1], [0, -1]].some(([a, b]) => at(x + a, y + b) === '..')) out[y][x] = (k[0] === 'E' ? 'K3' : k[0] + '6');
      }
      return out.map(r => r.join(''));
    }, { svgText: f.svg, w: f.w, h: f.h, UP, MATS });
    out[who][name] = Object.assign({ w: f.w, h: f.h, rows }, f.ground !== undefined ? { ground: f.ground } : { cx: f.cx, cy: f.cy });
    if (preview) {
      fs.mkdirSync(preview, { recursive: true });
      const png = await page.evaluate(async svgText => { const img = new Image(); img.src = 'data:image/svg+xml;base64,' + btoa(svgText); await img.decode(); const c = document.createElement('canvas'); c.width = img.width; c.height = img.height; c.getContext('2d').drawImage(img, 0, 0); return c.toDataURL(); }, f.svg);
      fs.writeFileSync(path.join(preview, `${who}-${name}-hires.png`), Buffer.from(png.split(',')[1], 'base64'));
    }
  }
  await browser.close();
  const file = path.join(__dirname, '..', 'public', 'js', 'client', 'render', 'dragonSprites.js');
  const body = JSON.stringify(out, null, 0).replace(/\],"/g, '],\n  "').replace(/"rows":\[/g, '"rows":[\n    ').replace(/","/g, '",\n    "');
  fs.writeFileSync(file, `'use strict';\n/* CLIENT - GENERATED by tools/dragon-pipeline.js (do not edit by hand: change the art there and run it again). Spike's and Puff's\n * frames as pixel rows: two letters a pixel, a material (${MATS}) and a tone (1 highlight .. 5 deep shadow, 6 outline), '..' empty.\n * dragonArt.js paints them. */\nconst DragonSprites = ${body};\n`);
  console.log('wrote', path.relative(process.cwd(), file), Object.keys(out.spike).length + Object.keys(out.puff).length, 'frames');
}
main().catch(e => { console.error(e); process.exit(1); });
