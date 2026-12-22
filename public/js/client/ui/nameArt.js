'use strict';
/* CLIENT - pony names for young readers: the CAPITAL letter of every word (the P and the C of "Princess Celestia") is drawn bigger, in a round
 * bubbly font (Fredoka), in the pony's own colours (their mane first, then their coat), with a white outline. Used by the name tags over the
 * villagers (renderer.js), the talk window's title, the adventure card and the story page. Colours that would be too pale to read on a light
 * tag are made deeper. */
const NameArt = (() => {
  const cache = new Map();
  const hex = c => { const n = parseInt(c.slice(1), 16); return [(n >> 16) & 255, (n >> 8) & 255, n & 255]; };
  const toHex = ([r, g, b]) => '#' + [r, g, b].map(v => Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, '0')).join('');
  const lum = ([r, g, b]) => (0.299 * r + 0.587 * g + 0.114 * b) / 255;
  /** A colour deep enough to read on a pale tag (a pale one is darkened, keeping its hue). */
  function readable(c) {
    let rgb = hex(c);
    for (let i = 0; i < 12 && lum(rgb) > 0.58; i++) rgb = rgb.map(v => v * 0.86);
    return toHex(rgb);
  }
  const FALLBACK = ['#e0559a', '#7a5cd6', '#2f9fd6', '#e8822a', '#3aa55a'];
  const LETTERS = ['#e84a5f', '#f28c28', '#d9a400', '#3fae4a', '#2f8fe0', '#8a5ad6', '#e85aa8', '#18a8a0'];
  return {
    INITIAL_FONT: '600 {s}px Fredoka, Nunito, "Trebuchet MS", sans-serif',
    /** The colours for a pony's capital letters (from a villager's NPC type). */
    colors(npcType) {
      if (cache.has(npcType)) return cache.get(npcType);
      const def = typeof Npcs !== 'undefined' && Npcs.get(npcType), V = def && def.pony && typeof PonyVariantTable !== 'undefined' ? PonyVariantTable.get(def.pony) : null;
      const raw = V ? [...(V.manes && V.manes[0] || []), ...(V.coats || [])] : [];
      const out = [];
      for (const c of raw) { if (typeof c !== 'string' || c[0] !== '#') continue; const r = readable(c); if (!out.some(o => { const a = hex(o), b = hex(r); return Math.abs(a[0] - b[0]) + Math.abs(a[1] - b[1]) + Math.abs(a[2] - b[2]) < 60; })) out.push(r); }
      const res = out.length ? out : FALLBACK;
      cache.set(npcType, res);
      return res;
    },
    /** The colours for a player's pony's capital letters, from its look (mane first, then coat). */
    lookColors(look) {
      if (!look || typeof PonyLook === 'undefined') return FALLBACK;
      const key = 'L' + look.join(',');
      if (cache.has(key)) return cache.get(key);
      let d = null; try { d = PonyLook.describe(look); } catch (e) { d = null; }
      const raw = d ? [...(Array.isArray(d.mane) ? d.mane : []), d.coat] : [];
      const out = [];
      for (const c of raw) { if (typeof c !== 'string' || c[0] !== '#') continue; const r = readable(c); if (!out.some(o => { const x = hex(o), y = hex(r); return Math.abs(x[0] - y[0]) + Math.abs(x[1] - y[1]) + Math.abs(x[2] - y[2]) < 60; })) out.push(r); }
      const res = out.length ? out : FALLBACK;
      if (cache.size > 400) cache.clear();
      cache.set(key, res);
      return res;
    },
    /** Alphabet-block colours for the capitals of any other words (items, places): A red, B orange, C yellow... the same letter always the same colour. */
    letterColor(ch) { const i = (String(ch).toUpperCase().charCodeAt(0) - 65); return LETTERS[((i % LETTERS.length) + LETTERS.length) % LETTERS.length]; },
    /** Any words as html with big round capitals in alphabet colours. */
    word(text) {
      const esc = t => t.replace(/[&<>"]/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[ch]));
      const parts = NameArt.parts(text, ['#000']);
      return `<span class="pname">` + parts.map(p => (p.cap ? `<b class="ini" style="color:${NameArt.letterColor(p.cap)}">${esc(p.cap)}</b>` : '') + esc(p.rest) + (p.space ? ' ' : '')).join('') + '</span>';
    },
    /** A player's pony's name as html, coloured from its look. */
    htmlLook(name, look) { return NameArt.html(name, null, NameArt.lookColors(look)); },
    /** A name split into its words: [{ cap, rest, color }] (a word with no capital first letter has cap ''). */
    parts(name, colors) {
      const words = String(name || '').split(' ').filter(Boolean);
      return words.map((w, i) => { const first = w[0], cap = first && first !== first.toLowerCase() ? first : ''; return { cap, rest: cap ? w.slice(1) : w, color: colors[i % colors.length], space: i < words.length - 1 }; });
    },
    /** The name as html: each capital in a <b class="ini"> of its colour. */
    html(name, npcType, colors) {
      const esc = s => s.replace(/[&<>"]/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[ch]));
      return `<span class="pname">` + NameArt.parts(name, colors || NameArt.colors(npcType)).map(p => (p.cap ? `<b class="ini" style="color:${p.color}">${esc(p.cap)}</b>` : '') + esc(p.rest) + (p.space ? ' ' : '')).join('') + '</span>';
    },
    /** Canvas: how wide the name is (`small`: the size of the other letters). */
    width(name, npcType, small, measure) {
      const big = Math.round(small * 1.45), capF = NameArt.INITIAL_FONT.replace('{s}', big), restF = `800 ${small}px Nunito, "Trebuchet MS", sans-serif`;
      let w = 0;
      for (const p of NameArt.parts(name, NameArt.colors(npcType))) w += (p.cap ? measure(capF, p.cap) + 1 : 0) + measure(restF, p.rest + (p.space ? ' ' : ''));
      return w;
    },
    /** Canvas: draw the name centred at (x, baseline y). `rest` is the colour of the other letters. */
    draw(c, name, npcType, x, y, small, rest) {
      const big = Math.round(small * 1.45), capF = NameArt.INITIAL_FONT.replace('{s}', big), restF = `800 ${small}px Nunito, "Trebuchet MS", sans-serif`;
      const parts = NameArt.parts(name, NameArt.colors(npcType)), m = (f, t) => { c.font = f; return c.measureText(t).width; };
      let w = 0; for (const p of parts) w += (p.cap ? m(capF, p.cap) + 1 : 0) + m(restF, p.rest + (p.space ? ' ' : ''));
      let cx = x - w / 2;
      c.save(); c.textAlign = 'left'; c.textBaseline = 'alphabetic'; c.lineJoin = 'round';
      for (const p of parts) {
        if (p.cap) { c.font = capF; c.lineWidth = 3.5; c.strokeStyle = '#ffffff'; c.strokeText(p.cap, cx, y + 1); c.fillStyle = p.color; c.fillText(p.cap, cx, y + 1); cx += c.measureText(p.cap).width + 1; }
        c.font = restF; c.fillStyle = rest; const t = p.rest + (p.space ? ' ' : ''); c.fillText(t, cx, y); cx += c.measureText(t).width;
      }
      c.restore();
    },
  };
})();
