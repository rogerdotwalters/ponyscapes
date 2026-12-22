'use strict';
/* CLIENT - the things of a pony adventure lying on the ground (adventureSystem.js): a picture standing on a soft glowing ring that bobs
 * gently, so small players can see what to walk into. A thing that was used shows its "done" picture with a burst of light. */
const AdventureSprites = {
  draw(ctx, item, now) {
    const o = item.o, L = Adventures.LOOKS[o.look] || ['\u2728', '', '#ffffff'], big = !!L[3], gx = item.gx, gy = item.gy;
    if (o.done && !big) return;                                                    // (picked up: gone)
    if (typeof ctx.cut === 'function') ctx.cut();
    const t = now / 1000, bob = Math.sin(t * 2.6 + gx * 0.05) * (big ? 1 : 3), pulse = 0.5 + 0.5 * Math.sin(t * 3.2 + gy * 0.07), r = big ? 24 : 15;
    ctx.save();
    ctx.globalAlpha = 0.35 + 0.3 * pulse;                                          // the glowing ring on the ground
    ctx.fillStyle = L[2]; ctx.beginPath(); ctx.ellipse(gx, gy, r + 6 * pulse, (r + 6 * pulse) * 0.45, 0, 0, Math.PI * 2); ctx.fill();
    ctx.globalAlpha = 1; ctx.fillStyle = 'rgba(0,0,0,.22)'; ctx.beginPath(); ctx.ellipse(gx, gy, r * 0.7, r * 0.3, 0, 0, Math.PI * 2); ctx.fill();
    const pic = o.done && L[3] ? L[3] : L[0], size = big ? 40 : 26, box = size + 20;
    ctx.restore(); ctx.save();
    SpriteCache.stamp(ctx, `adv|${pic}|${size}`, box, box, box / 2, box - 6, g2 => {          // (the picture is painted once, then stamped: the same in every drawing backend)
      const c = g2.ctx; c.shadowColor = L[2]; c.shadowBlur = 8;
      c.font = `${size}px "Apple Color Emoji","Segoe UI Emoji","Noto Color Emoji",sans-serif`; c.textAlign = 'center'; c.textBaseline = 'alphabetic'; c.fillText(pic, 0, -2);
    }, gx, gy - 4 + bob);
    if (o.done) { ctx.shadowBlur = 0; ctx.globalAlpha = 0.6 * pulse; ctx.strokeStyle = '#fff6c0'; ctx.lineWidth = 3; for (let i = 0; i < 8; i++) { const a = i / 8 * Math.PI * 2 + t; ctx.beginPath(); ctx.moveTo(gx + Math.cos(a) * 26, gy - 22 + Math.sin(a) * 18); ctx.lineTo(gx + Math.cos(a) * 36, gy - 22 + Math.sin(a) * 25); ctx.stroke(); } }
    ctx.restore();
    if (typeof ctx.cut === 'function') ctx.cut();
  },
};
