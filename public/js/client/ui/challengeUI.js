'use strict';
/* CLIENT - the daily challenges window (data/challenges.js, shared/challengeSystem.js), made for a 4 year old: the Menu's Puzzles (🌟) opens
 * today's puzzles as big picture cards. Each puzzle:
 *   spell  a big picture, a box for each letter (the letter shown faintly inside, to match), and letter tiles: tap them in order. A right letter
 *          jumps into its box in its alphabet colour and is said out loud; a wrong one wiggles.
 *   count  the pictures in a row: tap each to count it (its number pops up on it, in its colour), then tap the number.
 *   add    pictures + pictures = ?   next   1 2 3 ?
 * BONUS ROUND (after a puzzle is solved): a new one of the same kind with fewer helpers (no faint letters, two extra tiles, no tap-to-count
 * numbers, no numbers under the pictures, no number words, counting down) for more coins.
 * A right answer pays coins (the server checks it); a wrong one just wiggles: try again. 🔊 says the puzzle; everything is also read out loud. */
class ChallengeUI {
  constructor({ game }) {
    this.game = game; this.open = false; this.cur = -1; this.isBonus = false; this.spelled = ''; this.tapped = new Set();
    const el = this.el = document.createElement('div');
    el.id = 'chWin'; el.hidden = true;
    document.body.appendChild(el);
    this.btn = document.getElementById('btnDaily');
    if (this.btn) this.btn.addEventListener('click', e => { e.stopPropagation(); this.toggle(); });
    el.addEventListener('pointerdown', e => e.stopPropagation());
    const safe = (fn, what) => (...args) => { try { fn.apply(this, args); } catch (err) { console.error('Puzzles: ' + what, err); this._recover(); } };   // (a bad puzzle never takes the game down)
    el.addEventListener('click', safe(this._click, 'tap'));
    game.events.on('challengesChanged', safe(() => { this._badge(); if (this.open) this.render(); }, 'update'));
    game.events.on('chResult', safe(e => { if (e.to === game.myId) this._result(e); }, 'result'));
    window.addEventListener('keydown', e => { if (this.open && e.key === 'Escape') this.close(); });
  }

  get data() { return this.game.challenges; }
  toggle() { if (this.open) this.close(); else this.show(); }
  show() { try { this._show(); } catch (err) { console.error('Puzzles: open', err); this._recover(); } }
  _show() { if (typeof enterFullscreen === 'function' && matchMedia('(pointer:coarse)').matches) enterFullscreen(); this.open = true; this.cur = -1; this.isBonus = false; this.el.hidden = false; this.render(); this.say('Pick a puzzle!'); }
  close() { this.open = false; this.el.hidden = true; }
  /** After an error: back to the list of puzzles, or closed if even that cannot be drawn. */
  _recover() {
    this.cur = -1; this.isBonus = false; this.spelled = ''; this.tapped = new Set();
    try { if (this.open) this.render(); } catch (e) { this.close(); }
  }

  say(text) {
    if (typeof speechSynthesis === 'undefined' || !text) return;
    if (typeof ReadAloud !== 'undefined') ReadAloud.say(text, { now: true, force: true });       // (the same natural voice as everything else: readAloud.js)
  }
  _badge() {
    const d = this.data; if (!this.btn || !d) return;
    const left = d.done.filter(x => !x).length;
    this.btn.innerHTML = `\u{1F31F} ABC${left ? `<b class="chBadge" style="background:${Numbers.color(left)}">${left}</b>` : ''}`;
    this.btn.classList.toggle('chAll', !left);
  }

  static kindIcon(ch) { return { spell: '\u{1F524}', count: '\u{1F522}', add: '\u2795', next: '\u27A1\uFE0F', match: '\u{1F520}' }[ch.kind] || '\u2B50'; }
  static pics(pic, n, cls = '') { return Array.from({ length: n }, (_, i) => `<span class="chPic ${cls}" data-i="${i}">${pic}</span>`).join(''); }
  static num(n) { return `<b class="chNum" style="color:${Numbers.color(n)}">${n}</b>`; }

  render() {
    const d = this.data, el = this.el;
    if (!d) { el.innerHTML = '<div class="chCard scrollable"><p>\u2728 One moment...</p></div>'; return; }
    const doneN = d.done.filter(Boolean).length, total = d.list.length;
    const head = `<div class="chHead"><span>\u{1F31F} Today\u2019s puzzles</span><span class="chStars">${d.done.map(x => x ? '\u2B50' : '\u2606').join('')}</span><button class="chClose" data-close title="Close">\u2716</button></div>`;
    if (this.cur < 0) {
      const cards = d.list.map((ch, k) => {
        const face = ch.kind === 'spell' ? ch.pic : ch.kind === 'count' ? ch.pic : ch.kind === 'add' ? `${ch.pic}+${ch.pic}` : ch.kind === 'match' ? 'Aa' : '1 2 3';
        return `<button class="chPick${d.done[k] ? ' done' : ''}" data-pick="${k}"><span class="chPickNo" style="background:${Numbers.color(k + 1)}">${k + 1}</span><span class="chFace">${face}</span>`
          + `<span class="chKind">${ChallengeUI.kindIcon(ch)} ${ch.kind === 'spell' || ch.kind === 'match' ? 'ABC' : '123'}</span>${d.done[k] ? `<span class="chTick">\u2705${d.bonusDone && d.bonusDone[k] ? '\u{1F31F}' : ''}</span>` : `<span class="chPay"><img alt="" src="${ItemIcons.url('gold_coin')}">${d.reward}</span>`}</button>`;
      }).join('');
      const bonusLeft = d.bonusList ? d.done.filter((x, k) => x && !d.bonusDone[k]).length : 0;
      el.innerHTML = `<div class="chCard scrollable">${head}<div class="chGrid">${cards}</div>`
        + (bonusLeft ? `<div class="chFoot chBonusNote">\u{1F31F} ${bonusLeft} bonus round${bonusLeft > 1 ? 's' : ''} ready: tap a \u2705 puzzle!</div>` : '')
        + `<div class="chFoot">${doneN === total ? '\u{1F389} All done today! New puzzles tomorrow.' : `Do all ${Numbers.word(total)} for <img alt="" src="${ItemIcons.url('gold_coin')}"> ${d.bonus} more!`}</div></div>`;
      return;
    }
    const B = this.isBonus, ch = B ? d.bonusList[this.cur] : d.list[this.cur], solved = B ? d.bonusDone[this.cur] : d.done[this.cur];
    let body = '';
    if (ch.kind === 'spell') {
      const boxes = [...ch.word].map((L, i) => i < this.spelled.length || solved ? `<span class="chBox full" style="color:${NameArt.letterColor(L)}">${L}</span>` : `<span class="chBox${i === this.spelled.length ? ' now' : ''}">${B ? '' : `<i>${L}</i>`}</span>`).join('');
      const used = {}; for (const L of this.spelled) used[L] = (used[L] || 0) + 1;
      const tiles = ch.tiles.map((L, i) => { const gone = used[L] > 0 && !!(used[L]--); return `<button class="chTile${gone || solved ? ' gone' : ''}" data-tile="${L}" data-ti="${i}" style="--lc:${NameArt.letterColor(L)}">${L}</button>`; }).join('');
      body = `<div class="chBig">${ch.pic}</div><div class="chBoxes">${boxes}</div><div class="chTiles">${tiles}</div>`;
    } else {
      let show = '';
      if (ch.kind === 'count' && B) show = `<div class="chRow">${ChallengeUI.pics(ch.pic, ch.n)}</div><div class="chHint">\u{1F440} Count them in your head!</div>`;
      else if (ch.kind === 'count') show = `<div class="chRow tap">${[...Array(ch.n)].map((_, i) => `<span class="chPic tap${this.tapped.has(i) ? ' on' : ''}" data-i="${i}">${ch.pic}${this.tapped.has(i) ? `<b style="background:${Numbers.color([...this.tapped].indexOf(i) + 1)}">${[...this.tapped].indexOf(i) + 1}</b>` : ''}</span>`).join('')}</div><div class="chHint">\u{1F446} Tap each one to count!</div>`;
      if (ch.kind === 'add') show = `<div class="chSum"><span class="chGroup">${ChallengeUI.pics(ch.pic, ch.a)}${B ? '' : `<em>${ChallengeUI.num(ch.a)}</em>`}</span><b class="chOp">+</b><span class="chGroup">${ChallengeUI.pics(ch.pic, ch.b)}${B ? '' : `<em>${ChallengeUI.num(ch.b)}</em>`}</span><b class="chOp">=</b><b class="chQ">${solved ? ChallengeUI.num(ch.answer) : '?'}</b></div>`;
      if (ch.kind === 'next') show = `<div class="chSeq">${ch.seq.map(n => `<span class="chSeqN" style="background:${Numbers.color(n)}">${n}</span>`).join('')}<span class="chSeqN q">${solved ? ch.answer : '?'}</span></div>`;
      if (ch.kind === 'match') show = `<div class="chBig chLetter" style="color:${ch.plain ? '#8a5ad6' : NameArt.letterColor(ch.show)}">${ch.show}</div>`;
      const opts = ch.kind === 'match' ? `<div class="chOpts">${ch.options.map(L => `<button class="chOpt chLet" data-opt="${L}" style="--nc:${ch.plain ? '#8a5ad6' : NameArt.letterColor(L)}"${solved ? ' disabled' : ''}>${L}</button>`).join('')}</div>`
        : `<div class="chOpts">${ch.options.map(n => `<button class="chOpt" data-opt="${n}" style="--nc:${Numbers.color(n)}"${solved ? ' disabled' : ''}>${n}${B ? '' : `<small>${Numbers.word(n)}</small>`}</button>`).join('')}</div>`;
      body = show + opts;
    }
    const bonusBtn = !B && solved && d.bonusList && !d.bonusDone[this.cur] ? `<button class="chNext chBonusBtn" data-bonus>\u{1F31F} Bonus round! <small>+${d.bonusReward} <img alt="" src="${ItemIcons.url('gold_coin')}"></small></button>` : '';
    el.innerHTML = `<div class="chCard scrollable${B ? ' bonus' : ''}">${head}${B ? '<div class="chBonusTag">\u{1F31F} BONUS ROUND \u00B7 fewer hints!</div>' : ''}<div class="chAsk"><button class="chBack" data-back title="Back">\u2B05\uFE0F</button><span>${ch.ask}</span><button class="chSay" data-say title="Say it">\u{1F50A}</button></div>${body}`
      + (solved ? `<div class="chWin">\u{1F389} ${B ? 'Super star!' : 'Well done!'}</div>${bonusBtn}<button class="chNext${bonusBtn ? ' alt' : ''}" data-back>\u2B50 More puzzles</button>` : '') + '</div>';
  }

  _open(k, bonus) {
    if (bonus === undefined) bonus = this.isBonus;
    const d = this.data;
    if (!bonus && d.done[k] && d.bonusList && !d.bonusDone[k] && this.cur !== k) bonus = true;       // a solved puzzle opens its bonus round
    this.cur = k; this.isBonus = !!bonus; this.spelled = ''; this.tapped = new Set(); this.render();
    this._speak(bonus ? d.bonusList[k] : d.list[k]);
  }
  /** Say the puzzle out loud (a bonus round says less: no spelling out the letters). */
  _speak(ch) {
    if (ch.bonus) { this.say(ch.kind === 'spell' ? `Bonus round! Spell ${ch.word.toLowerCase()}` : `Bonus round! ${ch.kind === 'next' ? ch.seq.join(', ') + '. ' : ''}${ch.ask}`); return; }
    this.say(ch.kind === 'spell' ? `Spell ${ch.word.toLowerCase()}. ${[...ch.word].join(', ')}` : ch.kind === 'next' ? `${ch.seq.join(', ')}. What comes next?` : ch.kind === 'add' ? `${ch.a} plus ${ch.b}. ${ch.ask}` : ch.ask);
  }
  _wiggle(b) { b.classList.remove('wiggle'); void b.offsetWidth; b.classList.add('wiggle'); }

  _click(e) {
    const b = e.target.closest('button, .chPic.tap'); if (!b) { if (e.target === this.el) this.close(); return; }
    const d = this.data; if (!d) return;
    if (b.dataset.close !== undefined) { this.close(); return; }
    if (b.dataset.back !== undefined) { this.cur = -1; this.isBonus = false; this.render(); return; }
    if (b.dataset.pick !== undefined) { this.cur = -1; this._open(+b.dataset.pick, false); return; }
    if (b.dataset.bonus !== undefined) { this._open(this.cur, true); return; }
    const B = this.isBonus, ch = B ? d.bonusList[this.cur] : d.list[this.cur]; if (!ch) return;
    if (b.dataset.say !== undefined) { this._speak(ch); return; }
    if (B ? d.bonusDone[this.cur] : d.done[this.cur]) return;
    if (b.dataset.tile !== undefined) {                                          // a letter tile: the right next letter fills its box
      const L = b.dataset.tile, want = ch.word[this.spelled.length];
      if (L !== want) { this._wiggle(b); this.say(B ? `${L}. Try again!` : `${L}. Try again! Find ${want}`); return; }
      this.spelled += L; this.render(); this.say(L);
      if (this.spelled === ch.word) { this.say(`${[...ch.word].join(' ')}. ${ch.word.toLowerCase()}!`); this.game.townCmd('chAnswer', { k: this.cur, answer: this.spelled, bonus: B }); }
      return;
    }
    if (b.classList.contains('chPic')) {                                         // counting: each picture tapped gets the next number
      const i = +b.dataset.i; if (this.tapped.has(i)) return;
      this.tapped.add(i); this.render(); this.say(Numbers.word(this.tapped.size)); return;
    }
    if (b.dataset.opt !== undefined) {
      if (ch.kind === 'match') {
        const L = b.dataset.opt;
        if (L !== ch.answer) { this._wiggle(b); this.say(`${L}. Try again!`); return; }
        this.game.townCmd('chAnswer', { k: this.cur, answer: L, bonus: B }); this.say(`Yes! Big ${ch.answer.toUpperCase()}, little ${ch.answer.toLowerCase()}!`); b.classList.add('right'); return;
      }
      const n = +b.dataset.opt;
      if (n !== ch.answer) { this._wiggle(b); this.say(`${n}? Let\u2019s count again!`); return; }
      this.game.townCmd('chAnswer', { k: this.cur, answer: n, bonus: B }); this.say(`${n}! ${Numbers.word(n)}!`);
      b.classList.add('right');
    }
  }

  _result(e) {
    if (!e.ok) return;
    if (e.coins) {
      const pop = document.createElement('div'); pop.className = 'chCoinPop';
      pop.innerHTML = `<img alt="" src="${ItemIcons.url('gold_coin')}"> +${e.coins}${e.all ? '<small>\u{1F389} All done!</small>' : e.bonus ? '<small>\u{1F31F} Bonus!</small>' : ''}`;
      document.body.appendChild(pop); setTimeout(() => pop.remove(), 2200);
      setTimeout(() => this.say(e.all ? `You did them all! ${e.coins} coins!` : `${e.coins} coins!`), 1300);
    }
  }
}
