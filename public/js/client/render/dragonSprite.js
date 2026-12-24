'use strict';
/* CLIENT - SPIKE, drawn as a little standing dragon in chunky pixels (he is a villager with `dragon: true`: data/npcs/spike.js, renderer.js): purple
 * scales, a lime-green tummy, green spines and ear frills, big green eyes, a curly tail. He bobs as he walks and blinks now and then. */
const DragonSprite = (() => {
  const PAL = { o: '#2b1840', P: '#9b6bd6', L: '#c4a0ee', D: '#6c44a8', G: '#3fbf5f', g: '#8ee89a', B: '#c8f08a', b: '#9ccf5e', s: '#ffffff', k: '#2f9e4a', n: '#3a2350', w: '#ffffff' };
  const BODY = [                       // 16 x 18, facing right (screen right); the eyes are part of it
    '.....oGo........',
    '....oGGGoo......',
    '...oPPPPPPoo....',
    '..oGPPPPPPPPo...',
    '..oPPPPPPPsssPo.',
    '.oGPPPPPPsskkPo.',
    '..oPPPPPPPskkPPo',
    '..oGPPPPPPPPPPPo',
    '...oPPPLLLLLLLno',
    '...GoPPPPPwPPoo.',
    '..GoPPPBBBBPo...',
    '..oPPPBBBBBPPo..',
    '.oDoPPBBbBBPLPo.',
    'oDo.oPBBbBBPPo..',
    'oDDooPPBBBPPo...',
    '.oDGoPPPoPPPo...',
    '..oooPPo.oPPo...',
    '....ooo...ooo...'
  ];
  const BLINK = { 4: '..oPPPPPPPPPPPo.', 5: '.oGPPPPPPPPPPPo.', 6: '..oPPPPPPPoooPPo' };
  const STEP = { 16: '..oooPPo..oPPo..', 17: '....ooo....ooo..' };   // the other foot forward
  return {
    /** Spike standing (or walking) with his feet at (x, y) in world pixels. `q`: one of his pixels. */
    draw(ctx, x, y, now, { walk = false, left = false, q = 3 * (typeof DragonArt !== 'undefined' ? 1.25 * 52 / 64 : 1) } = {}) {
      const W = 16, H = 18, step = walk && Math.floor(now / 160) % 2 === 1, bob = walk ? (step ? q : 0) : (Math.sin(now / 600) > 0.6 ? q : 0) * 0;
      const blink = !walk && now % 4200 < 150;
      const ox = Math.round(x - W * q / 2), oy = Math.round(y - H * q - bob);
      ctx.fillStyle = 'rgba(0,0,0,.22)'; ctx.beginPath(); ctx.ellipse(x, y - 1, 7 * q, 2.2 * q, 0, 0, Math.PI * 2); ctx.fill();
      const state = step ? 'step' : blink ? 'blink' : 'stand';
      if (typeof DragonArt !== 'undefined') {                                                 // painted as the ponies are, at their pixel size (dragonArt.js)
        const art = DragonArt.spike(state), cv = left ? DragonArt.flip(art.canvas) : art.canvas, s = q / 3;
        const was = ctx.imageSmoothingEnabled; ctx.imageSmoothingEnabled = false;
        ctx.drawImage(cv, Math.round(x - cv.width * s / 2), Math.round(y - art.ground * s - bob), cv.width * s, cv.height * s); ctx.imageSmoothingEnabled = was;
        return;
      }
      for (let r = 0; r < H; r++) {
        const row = (step && STEP[r]) || (blink && BLINK[r]) || BODY[r];
        for (let c = 0; c < W; c++) {
          const col = PAL[row[c]]; if (!col) continue;
          ctx.fillStyle = col; ctx.fillRect(left ? ox + (W - 1 - c) * q : ox + c * q, oy + r * q, q, q);
        }
      }
    }
  };
})();
