'use strict';
/* CLIENT - the adventure card: while a pony adventure is under way (adventureSystem.js) a small card at the top of the screen says, in a few
 * words and pictures, what to do now: follow the pony, find the shiny things (with stars for each one found), shoo the creatures, watch, or
 * choose (big answer buttons, for the player who started it). A dot for each part of the story, and a small ✖ to stop. */
class AdventureUI {
  constructor({ game }) {
    this.game = game; this.sure = 0; this.key = '';
    const el = this.el = document.createElement('div');
    el.id = 'advCard'; el.hidden = true;
    document.body.appendChild(el);
    el.addEventListener('click', e => {
      const b = e.target.closest('button'); if (!b) return;
      if (b.dataset.k !== undefined) { game.townCmd('advChoose', { k: +b.dataset.k }); b.disabled = true; return; }
      if (b.dataset.stop !== undefined) {
        if (performance.now() - this.sure < 2500) { game.townCmd('advStop', {}); this.sure = 0; return; }
        this.sure = performance.now(); b.textContent = 'Stop?'; setTimeout(() => { if (b.isConnected) b.textContent = '\u2716'; }, 2500);
      }
    });
    game.events.on('adventureChanged', () => this.render());
  }

  static lookName(look) { const L = Adventures.LOOKS[look]; return L ? L[1] : 'things'; }
  static lookPic(look, done) { const L = Adventures.LOOKS[look]; return L ? (done && L[3] ? L[3] : L[0]) : '\u2728'; }
  static npcName(id) { const n = Npcs.get(id); return n ? n.name.replace(/^Princess /, '') : 'your friend'; }

  /** The words for the step under way: [picture, words]. */
  static line(a, mine) {
    const s = a.step, lead = AdventureUI.npcName(a.giver);
    if (!s) return ['\u2728', 'Here we go!'];
    if (a.waiting && s.do !== 'choose') return ['\u{1F44B}', `${lead} is waiting for you!`];
    switch (s.do) {
      case 'meet': return ['\u{1F44B}', `Go with ${lead} to find ${AdventureUI.npcName(s.who)}`];
      case 'go': return ['\u{1F43E}', `Follow ${lead}!`];
      case 'home': return ['\u{1F3E0}', 'Walk home together'];
      case 'find': return [AdventureUI.lookPic(s.look), `Find the ${AdventureUI.lookName(s.look)}!`];
      case 'shoo': return ['\u{1F4A8}', `Shoo the ${(AnimalDefs[s.foe] ? AnimalDefs[s.foe].name.toLowerCase() : 'slime').replace(/^vampire /, '')}s!`];
      case 'use': return [AdventureUI.lookPic(s.look), `Watch ${AdventureUI.npcName(s.by || a.giver)} use ${AdventureUI.lookName(s.look)}`];
      case 'choose': return ['\u{1F914}', mine ? s.q : `${s.q} (your friend is choosing)`];
    }
    return ['\u2728', ''];
  }

  render() {
    const a = this.game.adventure, el = this.el;
    document.body.classList.toggle('adv', !!(a && a.on));
    if (!a || !a.on) { el.hidden = true; this.key = ''; return; }
    const mine = a.owner === this.game.myId, s = a.step;
    const key = JSON.stringify([a.id, a.n, a.pause, a.got, a.need, a.waiting, a.choice, mine]);
    if (key === this.key) return;
    this.key = key; el.hidden = false;
    const [pic, words] = AdventureUI.line(a, mine);
    const dots = Array.from({ length: a.steps }, (_, i) => `<i class="${i < a.n || (i === a.n && a.pause) ? 'on' : i === a.n ? 'now' : ''}"></i>`).join('');
    let extra = '';
    if (s && (s.do === 'find' || s.do === 'shoo') && a.need) extra = `<div class="advCount">${Array.from({ length: a.need }, (_, i) => `<span class="${i < a.got ? 'on' : ''}">${i < a.got ? (s.do === 'find' ? AdventureUI.lookPic(s.look) : '\u2B50') : '\u26AA'}</span>`).join('')}</div>`;
    if (s && s.do === 'choose' && mine && a.choice < 0 && !a.pause) extra = `<div class="advChoices">${s.options.map((o, k) => `<button data-k="${k}">${o}</button>`).join('')}</div>`;
    el.innerHTML = `<div class="advTop"><span class="advIcon">${a.icon}</span><span class="advTitle">${a.title}</span><span class="advPartNo">Part ${a.chapter}/${a.of}</span>${mine ? '<button class="advStop" data-stop title="Stop the adventure">\u2716</button>' : ''}</div>`
      + `<div class="advDots">${dots}</div><div class="advNow${a.waiting ? ' wait' : ''}"><span class="advPic">${pic}</span><span>${words}</span></div>${extra}`;
  }
}
