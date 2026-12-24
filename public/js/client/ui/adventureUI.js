'use strict';
/* CLIENT - the adventure card, made for young players (4 and up): while a pony adventure is under way (adventureSystem.js) a card at the top of
 * the screen says, with one short line and a big picture, what to do now: follow the pony, find the shiny things, shoo the creatures, watch, or
 * choose (big answer buttons, for the player who started it).
 *   NUMBERS to learn by: the steps are numbered circles; the things to find are counting circles, each in its number's colour (numbers.js),
 *   lit with the picture once found, and the count is written big with its word ("3 three, of 5"). At the end the coins are counted out in tens
 *   (10, 20, 30...).
 *   NAMES: the ponies' names have their capital letters big, round and in the pony's colours (nameArt.js).
 *   🔊 reads the card out loud (and, once switched on, every new step); ✖ stops (tap twice). */
const ADV_READ_KEY = 'ponyscapes.readAloud.v1';
class AdventureUI {
  constructor({ game }) {
    this.game = game; this.sure = 0; this.key = ''; this.spoken = '';
    try { this.read = localStorage.getItem(ADV_READ_KEY) === '1'; } catch (e) { this.read = false; }
    const el = this.el = document.createElement('div');
    el.id = 'advCard'; el.className = 'scrollable'; el.hidden = true;                          // (scrollable: a short phone screen scrolls it)
    document.body.appendChild(el);
    const done = this.doneEl = document.createElement('div');
    done.id = 'advDone'; done.className = 'scrollable'; done.hidden = true;
    document.body.appendChild(done);
    done.addEventListener('click', e => { if (e.target.closest('button')) this._closeDone(); });
    el.addEventListener('click', e => {
      const b = e.target.closest('button'); if (!b) return;
      if (b.dataset.k !== undefined) { game.townCmd('advChoose', { k: +b.dataset.k }); b.disabled = true; return; }
      if (b.dataset.say !== undefined) { this.read = !this.read; try { localStorage.setItem(ADV_READ_KEY, this.read ? '1' : '0'); } catch (e2) {} b.classList.toggle('on', this.read); this.speak(this.lastText, true); return; }
      if (b.dataset.stop !== undefined) {
        if (performance.now() - this.sure < 2500) { game.townCmd('advStop', {}); this.sure = 0; return; }
        this.sure = performance.now(); b.textContent = 'Stop?'; setTimeout(() => { if (b.isConnected) b.textContent = '\u2716'; }, 2500);
      }
    });
    game.events.on('adventureChanged', () => this.render());
    game.events.on('advDone', e => { if (e.to === game.myId) this.showDone(e); });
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
      case 'stock': return ['\u{1F3E0}', 'Follow your friend and carry it all to the town!'];
      case 'supply': return ['\u{1F528}', 'Follow your friend to the building!'];
      case 'cheer': return ['\u{1F490}', 'Give the flowers to the ponies!'];
      case 'end': return ['\u2B50', 'You did it!'];
    }
    return ['\u2728', ''];
  }

  /** The line as html: the ponies' names with their big coloured capitals. */
  static lineHtml(words, a) {
    const esc = t => t.replace(/[&<>"]/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[ch]));
    let html = esc(words);
    const ids = [a.giver, a.step && a.step.who, a.step && a.step.by].filter(Boolean);
    for (const id of [...new Set(ids)]) { const nm = AdventureUI.npcName(id); if (nm && html.includes(nm)) html = html.split(nm).join(NameArt.html(nm, id)); }
    return html;
  }

  /** Read words out loud (the browser's own voice), for players who cannot read yet. */
  speak(text, force) {
    if (!text || (!this.read && !force) || typeof speechSynthesis === 'undefined') return;
    const clean = text.replace(/[\u{1F000}-\u{1FFFF}\u2600-\u27BF\uFE0F\u200D]/gu, '').replace(/\s+/g, ' ').trim();
    if (!clean || (!force && clean === this.spoken)) return;
    this.spoken = clean;
    if (typeof ReadAloud !== 'undefined') ReadAloud.say(clean, { now: true, force: true });     // (the same natural voice as everything else: readAloud.js)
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
    const steps = Array.from({ length: a.steps }, (_, i) => `<i class="${i < a.n || (i === a.n && a.pause) ? 'on' : i === a.n ? 'now' : ''}">${i + 1}</i>`).join('');
    let extra = '', say = words;
    if (s && (s.do === 'find' || s.do === 'shoo') && a.need) {
      const p = s.do === 'find' ? AdventureUI.lookPic(s.look) : '\u2B50', g = a.got;
      extra = `<div class="advCount">${Numbers.circles(a.need, g, p)}</div>`
        + `<div class="advSum"><b class="nbig" style="color:${Numbers.color(g)}">${g}</b> <span class="nword">${Numbers.word(g)}</span> <span class="nof">of</span> <b class="nbig" style="color:${Numbers.color(a.need)}">${a.need}</b></div>`;
      if (g) say = `${g}! ` + (g === a.need ? 'All of them!' : words);
    }
    if (s && s.do === 'choose' && mine && a.choice < 0 && !a.pause) extra = `<div class="advChoices">${s.options.map((o, k) => `<button data-k="${k}"><span class="chNum" style="background:${Numbers.color(k + 1)}">${k + 1}</span>${o}</button>`).join('')}</div>`;
    el.innerHTML = `<div class="advTop"><span class="advIcon">${a.icon}</span><span class="advTitle">${a.title}</span><span class="advPartNo" title="Part ${a.chapter} of ${a.of}">${Array.from({ length: a.of }, (_, i) => i < a.chapter ? '\u2B50' : '\u2606').join('')}</span>`
      + `<button class="advSay${this.read ? ' on' : ''}" data-say title="Read it to me">\u{1F50A}</button>${mine ? '<button class="advStop" data-stop title="Stop the adventure">\u2716</button>' : ''}</div>`
      + `<div class="advDots">${steps}</div><div class="advNow${a.waiting ? ' wait' : ''}"><span class="advPic">${pic}</span><span>${AdventureUI.lineHtml(words, a)}</span></div>${extra}`;
    this.lastText = s && s.do === 'choose' && mine && a.choice < 0 ? s.q + ' ' + s.options.map((o, k) => `${k + 1}: ${o}`).join('. ') : say;
    this.speak(this.lastText);
  }

  /** Home again: a big happy card that counts the coins out in tens (10, 20, 30...) and shows the treats. */
  showDone(e) {
    const el = this.doneEl, coins = e.coins || 0, tens = Math.floor(coins / 10), ones = coins % 10, icon = id => `<img alt="" src="${ItemIcons.url(id)}">`;
    let stacks = '';
    for (let i = 1; i <= tens; i++) stacks += `<span class="dStack" style="animation-delay:${0.35 * i}s"><span class="dCoins">${icon('gold_coin').repeat(3)}</span><b style="color:${Numbers.color(i)}">${i * 10}</b></span>`;
    if (ones) stacks += `<span class="dStack" style="animation-delay:${0.35 * (tens + 1)}s"><span class="dCoins">${icon('gold_coin')}</span><b>+${ones}</b></span>`;
    const items = (e.items || []).filter(([id]) => ItemDefs[id]).map(([id, n]) => `<span class="dItem">${icon(id)}<b style="color:${Numbers.color(n)}">${n}</b> ${ItemDefs[id].name}</span>`).join('');
    el.innerHTML = `<div class="dHead">${e.icon || '\u2B50'} Hooray!</div><div class="dTitle">${e.title}</div>`
      + (coins ? `<div class="dLabel">Count the coins by tens!</div><div class="dStacks">${stacks}</div><div class="dTotal"><b>${coins}</b> coins <span class="nword">${Numbers.word(coins)}</span></div>` : '')
      + (items ? `<div class="dItems">${items}</div>` : '') + `<button class="dOk">\u{1F496} Yay!</button>`;
    el.hidden = false;
    this.speak(`Hooray! You got ${coins} coins! ` + (tens ? Array.from({ length: tens }, (_, i) => (i + 1) * 10).join(', ') + (ones ? ', and ' + ones + ' more' : '') : ''), true);
    clearTimeout(this.doneT); this.doneT = setTimeout(() => this._closeDone(), 4000 + tens * 900);
  }
  _closeDone() { this.doneEl.hidden = true; clearTimeout(this.doneT); }
}
