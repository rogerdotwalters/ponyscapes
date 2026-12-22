'use strict';
/* CLIENT - the menus wear YOUR pony's colours. The windows' wood, frame and title colours (the CSS variables --oak, --deep, --gold, --brass and
 * the kid cards' --pony-a / --pony-b / --pony-tint) are worked out from your pony's mane (its main colour; the coat if the mane is grey or white):
 * the same hue, at fixed lightness for each part, so the text always stays easy to read whatever colour your pony is. Changes as soon as you
 * restyle your pony. */
const PlayerTheme = (() => {
  const hex = c => { const n = parseInt(String(c).slice(1), 16); return [(n >> 16) & 255, (n >> 8) & 255, n & 255]; };
  function hsl(c) {
    const [r, g, b] = hex(c).map(v => v / 255), mx = Math.max(r, g, b), mn = Math.min(r, g, b), l = (mx + mn) / 2, d = mx - mn;
    if (!d) return [0, 0, l];
    const s = d / (1 - Math.abs(2 * l - 1));
    const h = mx === r ? ((g - b) / d) % 6 : mx === g ? (b - r) / d + 2 : (r - g) / d + 4;
    return [(h * 60 + 360) % 360, s, l];
  }
  const css = (h, s, l) => `hsl(${Math.round(h)} ${Math.round(s * 100)}% ${Math.round(l * 100)}%)`;
  /** The theme for a pony: { vars } (null colours give the old wooden look). */
  function themeOf(pony) {
    if (!pony) return null;
    const chroma = c => { const v = hex(c); return (Math.max(...v) - Math.min(...v)) / 255; };
    const body = [pony.coat, ...(pony.mane || [])].filter(c => typeof c === 'string' && c[0] === '#');
    const extra = [pony.markColor, pony.eye].filter(c => typeof c === 'string' && c[0] === '#');
    if (!body.length) return null;
    // the most colourful of its mane and coat (the coat, most of what you see, wins a near tie); a grey pony takes its cutie mark's or eyes' colour
    let best = body[0]; for (const c of body) if (chroma(c) > chroma(best) + 0.03) best = c;
    if (chroma(best) < 0.08) for (const c of extra) if (chroma(c) > chroma(best)) best = c;
    const main = hsl(best), others = [...body, ...extra].filter(c => c !== best).map(hsl);
    const second = others.find(c => c[1] > 0.22 && Math.abs(c[0] - main[0]) > 25) || main;
    const grey = chroma(best) < 0.06;
    const h = main[0], s = grey ? 0.06 : Math.min(0.62, Math.max(0.35, main[1])), h2 = second[0], s2 = Math.min(0.7, Math.max(0.2, second[1]));
    const w = grey ? 0.06 : Math.min(0.5, Math.max(0.3, s * 0.7));
    return {
      '--oak': css(h, w, 0.21), '--oakTop': css(h, w, 0.28), '--oakBot': css(h, w, 0.14), '--deep': css(h, w, 0.08),
      '--gold': css(h, Math.max(0.5, s), 0.6), '--brass': css(h, Math.max(0.55, s), 0.82), '--parch': css(h, 0.35, 0.92),
      '--pony-a': css(h, Math.max(0.5, s), 0.58), '--pony-b': css(h2, Math.max(0.5, s2), 0.62), '--pony-tint': css(h, Math.max(0.45, s), 0.95), '--pony-tint2': css(h, Math.max(0.45, s), 0.88),
    };
  }
  let key = '';
  function apply(game) {
    const me = game.local, ap = me && me.appearance, k = ap ? ap.join() : '';
    if (k === key) return;
    key = k;
    const t = ap && typeof CharacterLook !== 'undefined' ? themeOf(CharacterLook.describe(ap).pony) : null, root = document.documentElement.style;
    for (const v of ['--oak', '--oakTop', '--oakBot', '--deep', '--gold', '--brass', '--parch', '--pony-a', '--pony-b', '--pony-tint', '--pony-tint2']) { if (t && t[v]) root.setProperty(v, t[v]); else root.removeProperty(v); }
    document.body.classList.toggle('ponytheme', !!t);
  }
  return {
    themeOf,
    /** Keep the menus in the colours of the player's pony (checked twice a second: restyling your pony changes them at once). */
    watch(game) { apply(game); setInterval(() => apply(game), 500); },
  };
})();
